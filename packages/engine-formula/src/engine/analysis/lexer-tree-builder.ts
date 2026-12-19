/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { IRange, Nullable } from '@univerjs/core';
import type { IDirtyUnitDefinedNameMap, IExprTreeNode, ISuperTable } from '../../basics/common';
import type { IFunctionNames } from '../../basics/function';
import type { IDefinedNamesServiceParam } from '../../services/defined-names.service';
import type { ISequenceArray, ISequenceNode } from '../utils/sequence';
import {
    AbsoluteRefType,
    Disposable,
    isValidRange,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    moveRangeByOffset,
    Tools,
} from '@univerjs/core';
import { FormulaAstLRU } from '../../basics/cache-lru';
import { ERROR_TYPE_COUNT_ARRAY, ERROR_TYPE_SET, ErrorType } from '../../basics/error-type';
import { normalizeFunctionToken } from '../../basics/function';
import { isFormulaLexerToken, isTokenCannotBeAtEnd, isTokenCannotPrecedeSuffixToken } from '../../basics/match-token';
import {
    isReferenceString,
    regexTestReferenceTableAllColumn,
    regexTestReferenceTableMultipleColumn,
    regexTestReferenceTableSingleColumn,
    regexTestReferenceTableTitleOnlyAnyHash,
    regexTestSingeRange,
    regexTestSingleColumn,
    regexTestSingleRow,
} from '../../basics/regex';
import {
    matchToken,
    OPERATOR_TOKEN_PRIORITY,
    OPERATOR_TOKEN_SET,
    operatorToken,
    prefixToken,
    SUFFIX_TOKEN_SET,
    suffixToken,
} from '../../basics/token';
import {
    DEFAULT_TOKEN_CUBE_FUNCTION_NAME,
    DEFAULT_TOKEN_LAMBDA_FUNCTION_NAME,
    DEFAULT_TOKEN_LET_FUNCTION_NAME,
    DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER,
    DEFAULT_TOKEN_TYPE_PARAMETER,
    DEFAULT_TOKEN_TYPE_ROOT,
} from '../../basics/token-type';
import { FUNCTION_NAMES_LOOKUP } from '../../functions/lookup/function-names';
import { NEW_EXCEL_FUNCTIONS } from '../../functions/new-excel-functions';
import { getLambdaParameterDeclaration, normalizeLambdaVariable } from '../utils/function-definition';
import {
    isReferenceStringWithEffectiveColumn,
    replaceRefPrefixString,
    serializeRangeToRefString,
    splitTableStructuredRef,
} from '../utils/reference';
import { deserializeRangeWithSheetWithCache } from '../utils/reference-cache';
import { generateStringWithSequence, sequenceNodeType } from '../utils/sequence';
import { LexerNode } from './lexer-node';

enum bracketType {
    NORMAL,
    FUNCTION,
    LAMBDA,
}

enum NewExcelFunctionNodeType {
    NORMAL,
    LET,
    LAMBDA,
    ROOT,
    PARAMETER,
    LAMBDA_PARAMETER,
    FUNCTION,
    SUFFIX,
    COLON,
    MINUS,
    OTHER,
}

const FORMULA_CACHE_LRU_COUNT = 2000;

function isTrimRangeEndpoint(token: string): boolean {
    return regexTestSingeRange(token) || regexTestSingleColumn(token) || regexTestSingleRow(token);
}

function getTrimRangeSeparator(token: string): string | undefined {
    return token.includes('.') ? token.slice(token.lastIndexOf('!') + 1).match(/\.:\.?|:\./)?.[0] : undefined;
}

function preserveTrimRangeSeparator(original: string, moved: string): string {
    const separator = getTrimRangeSeparator(original);
    if (!separator) {
        return moved;
    }
    const referenceStart = moved.lastIndexOf('!') + 1;
    const colon = moved.indexOf(':', referenceStart);
    return colon === -1
        ? `${moved}${separator}${moved.slice(referenceStart)}`
        : `${moved.slice(0, colon)}${separator}${moved.slice(colon + 1)}`;
}

export const FormulaSequenceNodeCache = new FormulaAstLRU<Array<string | ISequenceNode>>(FORMULA_CACHE_LRU_COUNT);

interface IInjectDefinedNameParam {
    unitId: Nullable<string>;
    sheetId?: Nullable<string>;
    refOffsetX: number;
    refOffsetY: number;
    hasFunction(functionToken: IFunctionNames): boolean;
    getValueByName(unitId: string, name: string, sheetId?: Nullable<string>): Nullable<IDefinedNamesServiceParam>;
    getDirtyDefinedNameMap(): IDirtyUnitDefinedNameMap;
    getSheetName: (unitId: string, sheetId: string) => string;
}

export class LexerTreeBuilder extends Disposable {
    private _currentLexerNode: LexerNode = new LexerNode();

    private _upLevel = 0;

    private _segment = '';

    private _bracketState: bracketType[] = []; // ()

    private readonly _rangeEndpointBracketLevels: number[] = [];

    private _squareBracketState: number = 0;

    private _bracesState = 0; // {}

    private _singleQuotationState = 0; // ''

    private _doubleQuotationState = 0; // ""

    private _lambdaState = false; // Lambda

    private _colonState = false; // :

    private _formulaErrorCount = 0;

    private _tableBracketState = false; // Table3[[#All],[Column1]:[Column2]]

    private _hasNewExcelFunction = false;

    private _lambdaFunctionParameterSet = new Set<string>();

    private _xlpmPrefix = '_xlpm.';
    private _xlfnPrefix = '_xlfn.';

    private _resetPrefix() {
        this._xlpmPrefix = '_xlpm.';
        this._xlfnPrefix = '_xlfn.';
    }

    private _clearPrefix() {
        this._xlpmPrefix = '';
        this._xlfnPrefix = '';
    }

    override dispose(): void {
        this._resetTemp();

        this._currentLexerNode.dispose();
    }

    getUpLevel() {
        return this._upLevel;
    }

    isColonClose() {
        return this._colonState === false;
    }

    isColonOpen() {
        return this._colonState === true;
    }

    isDoubleQuotationClose() {
        return this._doubleQuotationState === 0;
    }

    isLambdaOpen() {
        return this._lambdaState === true;
    }

    isLambdaClose() {
        return this._lambdaState === false;
    }

    isSingleQuotationClose() {
        return this._singleQuotationState === 0;
    }

    isBracesClose() {
        return this._bracesState === 0;
    }

    isBracketClose() {
        return this._bracketState.length === 0;
    }

    isSquareBracketClose() {
        return this._squareBracketState === 0;
    }

    getCurrentLexerNode() {
        return this._currentLexerNode;
    }

    getFunctionAndParameter(formulaString: string, strIndex: number) {
        const current = this._getCurrentParamIndex(formulaString, strIndex);

        if (current == null || current === ErrorType.VALUE) {
            return;
        }

        const lexerNode = current[0];

        if (typeof lexerNode === 'string') {
            return;
        }

        let parent = lexerNode.getParent();

        let children = lexerNode;

        while (parent) {
            const token = parent.getToken();
            if (
                token !== DEFAULT_TOKEN_TYPE_PARAMETER &&
                !isFormulaLexerToken(token) &&
                parent.getStartIndex() !== -1
            ) {
                const paramIndex = parent.getChildren().indexOf(children);

                return {
                    functionName: token,
                    paramIndex,
                };
            }

            children = parent;
            parent = parent.getParent();
        }
    }

    /**
     * Estimate the number of right brackets that need to be automatically added to the end of the formula.
     * @param formulaString
     */
    checkIfAddBracket(formulaString: string) {
        let lastBracketCount = 0;
        let lastIndex = formulaString.length - 1;
        let lastString = formulaString[lastIndex];
        /**
         * Determine how many close brackets are at the end, and estimate how many functions need to automatically add close brackets.
         */
        while ((lastString === matchToken.CLOSE_BRACKET || lastString === ' ') && lastIndex >= 0) {
            if (lastString === matchToken.CLOSE_BRACKET) {
                lastBracketCount++;
            }
            lastString = formulaString[--lastIndex];
        }

        const current = this._getCurrentParamIndex(formulaString, formulaString.length - 2);

        if (current == null || current === ErrorType.VALUE) {
            return 0;
        }

        const lexerNode = current[0];

        if (typeof lexerNode === 'string') {
            return 0;
        }

        let parent = lexerNode.getParent();
        let bracketCount = 0;

        if (current[1] === matchToken.OPEN_BRACKET) {
            bracketCount++;
        }

        /**
         * Perform an upward search on the syntax tree to see how many layers the function is nested.
         * For each layer passed, subtract the estimated number of right brackets,
         * ultimately obtaining the number of right brackets that need to be completed.
         */
        while (parent) {
            const token = parent.getToken();
            if (
                token !== DEFAULT_TOKEN_TYPE_PARAMETER &&
                token !== matchToken.COLON &&
                parent.getStartIndex() !== -1 &&
                token.toUpperCase() !== DEFAULT_TOKEN_LAMBDA_FUNCTION_NAME
            ) {
                if (lastBracketCount === 0) {
                    bracketCount += 1;
                } else {
                    lastBracketCount--;
                }
            }

            parent = parent.getParent();
        }

        return bracketCount;
    }

    sequenceNodesBuilder(formulaString: string) {
        const sequenceNodesCache = FormulaSequenceNodeCache.get(formulaString);
        if (sequenceNodesCache) {
            return [...sequenceNodesCache];
        }

        const sequenceArray = this._getSequenceArray(formulaString);
        if (sequenceArray.length === 0) {
            return;
        }

        const newSequenceNodes = this.getSequenceNode(sequenceArray);

        // let sequenceString = '';
        // for (const node of newSequenceNodes) {
        //     if (typeof node === 'string') {
        //         sequenceString += node;
        //     } else {
        //         sequenceString += node.token;
        //     }
        // }
        // console.log('sequenceString', sequenceString);

        FormulaSequenceNodeCache.set(formulaString, [...newSequenceNodes]);

        return newSequenceNodes;
    }

    convertRefersToAbsolute(formulaString: string, startAbsoluteRefType: AbsoluteRefType, endAbsoluteRefType: AbsoluteRefType, currentSheetName: string = '') {
        const nodes = this.sequenceNodesBuilder(formulaString);
        if (nodes == null) {
            return formulaString;
        }

        let prefixToken = '';
        if (formulaString.substring(0, 1) === operatorToken.EQUALS) {
            prefixToken = operatorToken.EQUALS;
        }

        for (let i = 0, len = nodes.length; i < len; i++) {
            const node = nodes[i];
            if (typeof node === 'string') {
                continue;
            }

            if (node.nodeType === sequenceNodeType.REFERENCE) {
                const { token, endIndex } = node;
                const sequenceGrid = deserializeRangeWithSheetWithCache(token);
                if (sequenceGrid == null) {
                    continue;
                }

                const { range, sheetName, unitId } = sequenceGrid;

                const newRange = {
                    ...range,
                    startAbsoluteRefType,
                    endAbsoluteRefType,
                };

                const newToken = preserveTrimRangeSeparator(token, serializeRangeToRefString({
                    range: newRange,
                    unitId,
                    sheetName: sheetName || currentSheetName,
                }));

                const minusCount = newToken.length - token.length;

                nodes[i] = {
                    ...node,
                    token: newToken,
                    endIndex: endIndex + minusCount,
                };

                /**
                 * Adjust the start and end indexes of the subsequent nodes.
                 */
                for (let j = i + 1; j < len; j++) {
                    const nextNode = nodes[j];
                    if (typeof nextNode === 'string') {
                        continue;
                    }

                    nextNode.startIndex += minusCount;
                    nextNode.endIndex += minusCount;
                }
            }
        }

        return `${prefixToken}${generateStringWithSequence(nodes)}`;
    }

    moveFormulaRefOffset(formulaString: string, refOffsetX: number, refOffsetY: number, ignoreAbsolute = false) {
        const sequenceNodes = this.sequenceNodesBuilder(formulaString);

        if (sequenceNodes == null) {
            return formulaString;
        }

        const newSequenceNodes: Array<string | ISequenceNode> = [];

        for (let i = 0, len = sequenceNodes.length; i < len; i++) {
            const node = sequenceNodes[i];
            if (typeof node !== 'string' && node.nodeType === sequenceNodeType.STRING) {
                // The lexer decodes doubled quotes; serializing a formula must escape them again.
                newSequenceNodes.push({ ...node, token: `"${node.token.slice(1, -1).replace(/"/g, '""')}"` });
                continue;
            }
            if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                newSequenceNodes.push(node);
                continue;
            }

            const { token } = node;

            const sequenceGrid = deserializeRangeWithSheetWithCache(token);

            const { sheetName, unitId: sequenceUnitId } = sequenceGrid;

            let newRange: IRange = sequenceGrid.range;

            if (!ignoreAbsolute && newRange.startAbsoluteRefType === AbsoluteRefType.ALL && newRange.endAbsoluteRefType === AbsoluteRefType.ALL) {
                newSequenceNodes.push(node);
                continue;
            } else {
                newRange = moveRangeByOffset(newRange, refOffsetX, refOffsetY, ignoreAbsolute);
            }

            let newToken = '';
            if (isValidRange(newRange)) {
                newToken = preserveTrimRangeSeparator(token, serializeRangeToRefString({
                    range: newRange,
                    unitId: sequenceUnitId,
                    sheetName,
                }));
            } else {
                newToken = ErrorType.REF;
            }

            newSequenceNodes.push({
                ...node,
                token: newToken,
            });
        }

        return `=${generateStringWithSequence(newSequenceNodes)}`;
    }

    /**
     * univer-pro/issues/1684
     * =sum({}{})
     */
    private _formulaSpellCheck(): boolean {
        if (this._currentLexerNode.getChildren().length === 0) {
            return true;
        }
        const children = this._currentLexerNode.getChildren();
        const preceding = children[children.length - 1];
        if (typeof preceding === 'string' && OPERATOR_TOKEN_SET.has(preceding.trim())) {
            return true;
        }
        const node = children[0];
        if (node instanceof LexerNode) {
            return true;
        }

        if (
            OPERATOR_TOKEN_SET.has(node)
            || SUFFIX_TOKEN_SET.has(node)
            || node === prefixToken.AT
            || node === matchToken.COMMA
            || node === matchToken.COLON
            || node === matchToken.OPEN_BRACKET
        ) {
            return true;
        }

        return false;
    }

    // eslint-disable-next-line complexity
    getSequenceNode(sequenceArray: ISequenceArray[]): (string | ISequenceNode)[] {
        const sequenceNodes: Array<ISequenceNode | string> = [];

        let maybeString = false;

        for (let i = 0, len = sequenceArray.length; i < len; i++) {
            const item = sequenceArray[i];

            const preItem = sequenceArray[i - 1];

            const { segment, currentString } = item;

            if (currentString === matchToken.DOUBLE_QUOTATION) {
                maybeString = true;
            }

            if ((segment !== '' || i === 0) && i !== len - 1) {
                sequenceNodes.push(currentString);
                continue;
            }

            let preSegment = preItem?.segment || '';

            const startIndex = i - preSegment.length;

            let endIndex = i - 1;

            const deleteEndIndex = i - 1;

            if (i === len - 1 && this._isLastMergeString(currentString)) {
                preSegment += currentString;

                endIndex += 1;
            }

            if (preSegment === '' || OPERATOR_TOKEN_PRIORITY.has(preSegment)) {
                sequenceNodes.push(currentString);
                continue;
            }

            const preSegmentTrim = preSegment.trim();

            const preSegmentNotPrefixToken = replaceRefPrefixString(preSegmentTrim);

            if (maybeString === true && preSegmentTrim[preSegmentTrim.length - 1] === matchToken.DOUBLE_QUOTATION && preSegmentTrim[0] !== matchToken.OPEN_BRACES) {
                maybeString = false;
                this._processPushSequenceNode(sequenceNodes, sequenceNodeType.STRING, preSegment, startIndex, endIndex, deleteEndIndex);
            } else if (regexTestSingeRange(preSegmentNotPrefixToken) && isReferenceStringWithEffectiveColumn(preSegmentNotPrefixToken)) {
                this._processPushSequenceNode(sequenceNodes, sequenceNodeType.REFERENCE, preSegment, startIndex, endIndex, deleteEndIndex);
            } else if (Tools.isStringNumber(preSegmentTrim)) {
                this._processPushSequenceNode(sequenceNodes, sequenceNodeType.NUMBER, preSegment, startIndex, endIndex, deleteEndIndex);
            } else if (preSegmentTrim.length > 0) {
                this._processPushSequenceNode(sequenceNodes, sequenceNodeType.FUNCTION, preSegment, startIndex, endIndex, deleteEndIndex);
            }

            if (i !== len - 1 || !this._isLastMergeString(currentString)) {
                sequenceNodes.push(currentString);
            }
        }

        return this._mergeSequenceNodeReference(sequenceNodes);
    }

    private _processPushSequenceNode(sequenceNodes: (string | ISequenceNode)[], nodeType: sequenceNodeType, token: string, startIndex: number, endIndex: number, deleteEndIndex: number) {
        this._pushSequenceNode(
            sequenceNodes,
            {
                nodeType,
                token,
                startIndex,
                endIndex,
            },
            deleteEndIndex
        );
    }

    private _getCurrentParamIndex(formulaString: string, index: number) {
        return this._nodeMaker(formulaString, undefined, index);
    }

    private _isLastMergeString(str: string) {
        return str === matchToken.DOUBLE_QUOTATION || Tools.isStringNumber(str) || !isFormulaLexerToken(str);
    }

    /**
     * Merge array and handle ref operations
     *
     */
    private _mergeSequenceNodeReference(sequenceNodes: Array<string | ISequenceNode>): (string | ISequenceNode)[] {
        const newSequenceNodes: Array<string | ISequenceNode> = [];

        const sequenceNodesCount = sequenceNodes.length;

        let i = 0;
        while (i < sequenceNodesCount) {
            const node = sequenceNodes[i];

            if (typeof node === 'string') {
                const preNode = sequenceNodes[i - 1];
                if (
                    node.trim() === matchToken.CLOSE_BRACES &&
                    preNode != null &&
                    typeof preNode !== 'string' &&
                    preNode.nodeType === sequenceNodeType.FUNCTION
                ) {
                    /**
                     * Solving the merging issue of ['{1,2,3;4,5,6;7,8,10', '}']
                     */
                    const firstChar = preNode.token.trim().substring(0, 1);

                    if (firstChar === matchToken.OPEN_BRACES) {
                        preNode.nodeType = sequenceNodeType.ARRAY;
                        preNode.token += node;
                        preNode.endIndex += node.length;
                        i++;
                        continue;
                    }
                }
                newSequenceNodes.push(node);
            } else {
                const leading = sequenceNodes[i + 1] === '.';
                const colon = i + 1 + Number(leading);
                if (sequenceNodes[colon] === matchToken.COLON) {
                    const trailing = sequenceNodes[colon + 1] === '.';
                    const right = colon + 1 + Number(trailing);
                    const endpoint = sequenceNodes[right];
                    if (endpoint && typeof endpoint !== 'string' &&
                        isReferenceStringWithEffectiveColumn(`${node.token}:${endpoint.token}`.trim())) {
                        node.nodeType = sequenceNodeType.REFERENCE;
                        node.token += `${leading ? '.' : ''}:${trailing ? '.' : ''}${endpoint.token}`;
                        node.endIndex = endpoint.endIndex;
                        i = right;
                    }
                }

                newSequenceNodes.push(node);
            }

            i++;
        }

        return this._minusSplitSequenceNode(newSequenceNodes);
    }

    /**
     * =-A1  Separate the negative sign from the ref string.
     */
    private _minusSplitSequenceNode(sequenceNodes: Array<string | ISequenceNode>): (string | ISequenceNode)[] {
        // After the while loop, process nodes to split '-@A1:B10' or '@-A1:B10' into operators and 'A1:B10'
        const finalSequenceNodes: Array<string | ISequenceNode> = [];
        for (const node of sequenceNodes) {
            if (typeof node !== 'string') {
                const token = node.token;
                // Use a regular expression to match leading whitespace and operators '-', '@'
                const match = token.match(/^(\s*([-@+]\s*)+)(.*)$/); // Captures leading whitespace and operators, then the rest
                if (match) {
                    const operatorPart = match[1]; // Includes leading whitespace and operators
                    const referencePart = match[3]; // The rest of the token after operators

                    if (isReferenceStringWithEffectiveColumn(referencePart.trim()) ||
                        (node.nodeType === sequenceNodeType.REFERENCE && getTrimRangeSeparator(referencePart))) {
                        // The referencePart is a valid reference
                        // Calculate the length of the operator part
                        const operatorLength = operatorPart.length;
                        const operatorStart = node.startIndex;
                        const operatorEnd = node.startIndex + operatorLength - 1;

                        // Create an operator node for operatorPart
                        const operatorNode: ISequenceNode = {
                            nodeType: sequenceNodeType.NORMAL, // Use appropriate nodeType for operators
                            token: operatorPart,
                            startIndex: operatorStart,
                            endIndex: operatorEnd,
                        };

                        // Create a reference node for referencePart
                        const refNode: ISequenceNode = {
                            nodeType: sequenceNodeType.REFERENCE,
                            token: referencePart,
                            startIndex: operatorEnd + 1,
                            endIndex: node.endIndex,
                        };

                        finalSequenceNodes.push(operatorNode);
                        finalSequenceNodes.push(refNode);
                        continue;
                    }
                }
            }
            finalSequenceNodes.push(node);
        }

        return finalSequenceNodes;
    }

    private _pushSequenceNode(
        sequenceNodes: Array<ISequenceNode | string>,
        node: ISequenceNode,
        deleteEndIndex: number
    ) {
        const segmentCount = deleteEndIndex - node.startIndex + 1;
        sequenceNodes.splice(sequenceNodes.length - segmentCount, segmentCount, node);
    }

    nodeMakerTest(formulaString: string) {
        return this._nodeMaker(formulaString);
    }

    treeBuilder(
        formulaString: string,
        transformSuffix = true,
        injectDefinedNameParam?: IInjectDefinedNameParam
    ) {
        this._resetCurrentLexerNode();
        this._currentLexerNode.setToken(DEFAULT_TOKEN_TYPE_ROOT);
        const sequenceArray: ISequenceArray[] = [];

        let state = this._nodeMaker(formulaString, sequenceArray, undefined, transformSuffix, injectDefinedNameParam);

        if (state === ErrorType.VALUE || sequenceArray.length === 0) {
            return state;
        }

        let currentHasDefinedName = false;

        let currentSequenceString = '';

        let currentDefinedNames: string[] = [];

        if (injectDefinedNameParam) {
            const { hasDefinedName, sequenceString, definedNames } = this._handleDefinedName(sequenceArray, injectDefinedNameParam);
            currentHasDefinedName = hasDefinedName;
            currentSequenceString = sequenceString;
            currentDefinedNames = definedNames;
        }

        /**
         * If there is a custom name in the formula string,
         * replace the custom name with the corresponding character content and rebuild the formula.
         */
        if (currentHasDefinedName) {
            this._resetCurrentLexerNode();
            this._currentLexerNode.setToken(DEFAULT_TOKEN_TYPE_ROOT);
            state = this._nodeMaker(`=${currentSequenceString}`, undefined, undefined, transformSuffix);
            if (state === ErrorType.VALUE) {
                return state;
            }
        }

        const node = this._getTopNode(this._currentLexerNode);
        if (node) {
            this._currentLexerNode = node;
        }

        if (transformSuffix) {
            const children = this._currentLexerNode.getChildren();
            if (children[0] === matchToken.OPEN_BRACKET && children[children.length - 1] === matchToken.CLOSE_BRACKET) {
                let depth = 0;
                for (let index = 0; index < children.length; index++) {
                    if (children[index] === matchToken.OPEN_BRACKET) {
                        depth++;
                    } else if (children[index] === matchToken.CLOSE_BRACKET && --depth === 0) {
                        if (index === children.length - 1) {
                            this._currentLexerNode.outerParenthesized = true;
                        }
                        break;
                    }
                }
            }
            const isValid = this._suffixExpressionHandler(this._currentLexerNode);
            if (!isValid) {
                return ErrorType.VALUE;
            }
        }

        if (currentHasDefinedName) {
            this._currentLexerNode.setDefinedNames(currentDefinedNames);
        }

        return this._currentLexerNode;
    }

    private _handleDefinedName(sequenceArray: ISequenceArray[], param: IInjectDefinedNameParam, resolvingNames = new Set<string>()): {
        sequenceString: string;
        hasDefinedName: boolean;
        definedNames: string[];
        needsParentheses: boolean;
    } {
        const { unitId, sheetId, hasFunction, getValueByName } = param;

        if (unitId == null) {
            return {
                sequenceString: '',
                hasDefinedName: false,
                definedNames: [],
                needsParentheses: false,
            };
        }

        const sequenceNodes = this.getSequenceNode(sequenceArray);
        const nonEmptyNodeCount = sequenceNodes.reduce((count, item) => (
            typeof item === 'string' && item.trim() === '' ? count : count + 1
        ), 0);
        let sequenceString = '';
        let hasDefinedName = false;
        let needsParentheses = false;
        const definedNames: string[] = [];

        for (let i = 0, len = sequenceNodes.length; i < len; i++) {
            const node = sequenceNodes[i];
            if (typeof node === 'string') {
                sequenceString += node;
                continue;
            }

            const { nodeType, token: tokenRaw } = node;
            let token = tokenRaw;
            if (nodeType === sequenceNodeType.REFERENCE || nodeType === sequenceNodeType.FUNCTION) {
                if (nodeType === sequenceNodeType.FUNCTION) {
                    const nextNode = sequenceNodes[i + 1];
                    const isFunctionCall = typeof nextNode === 'string' && nextNode.trim() === matchToken.OPEN_BRACKET;
                    if (isFunctionCall && hasFunction(tokenRaw.trim().toUpperCase())) {
                        sequenceString += tokenRaw;
                        continue;
                    }
                    token = this._getHasSheetNameDefinedName(tokenRaw, unitId, param);
                }

                const intersection = token.match(/^\s*@\s*/)?.[0] ?? '';
                const definedNameToken = token.slice(intersection.length).trim();
                const definedContent = getValueByName(unitId, definedNameToken, sheetId);
                if (definedContent) {
                    sequenceString += intersection;
                    definedNames.push(definedContent.name);
                    if (resolvingNames.has(definedContent.id)) {
                        // Recursive calls must be evaluated with arguments, not expanded while parsing.
                        sequenceString += nodeType === sequenceNodeType.FUNCTION ? token : ErrorType.NAME;
                        hasDefinedName = true;
                        continue;
                    }
                    const nestedDefinedNameParam = this._handleNestedDefinedName(definedContent, param, resolvingNames);
                    if (nestedDefinedNameParam == null || typeof nestedDefinedNameParam !== 'object') {
                        sequenceString += nestedDefinedNameParam || ErrorType.NAME;
                        hasDefinedName = true;
                    } else {
                        const {
                            sequenceString: nestedSequenceString,
                            definedNames: nestedDefinedNames,
                            needsParentheses: nestedNeedsParentheses,
                        } = nestedDefinedNameParam;
                        const isStandalone = nonEmptyNodeCount === 1 && intersection.length === 0;
                        if (nestedNeedsParentheses && !isStandalone) {
                            sequenceString += `(${nestedSequenceString})`;
                        } else {
                            sequenceString += nestedSequenceString;
                            if (nestedNeedsParentheses && isStandalone) {
                                needsParentheses = true;
                            }
                        }
                        nestedDefinedNames.forEach((name) => {
                            definedNames.push(name);
                        });
                        hasDefinedName = true;
                    }
                } else if (this._checkDefinedNameDirty(definedNameToken, param)) {
                    sequenceString += ErrorType.NAME;
                    hasDefinedName = true;
                    definedNames.push(definedNameToken);
                } else {
                    sequenceString += token;
                }
            } else {
                sequenceString += token;
            }
        }

        return {
            sequenceString,
            hasDefinedName,
            definedNames,
            needsParentheses,
        };
    }

    private _moveDefinedNameRefOffset(formulaString: string, refOffsetX: number, refOffsetY: number) {
        const sequenceNodes = this.sequenceNodesBuilder(formulaString);

        if (sequenceNodes == null) {
            return formulaString;
        }

        return generateStringWithSequence(sequenceNodes.map((node) => {
            if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                return node;
            }

            const sequenceGrid = deserializeRangeWithSheetWithCache(node.token);
            const range = moveRangeByOffset(sequenceGrid.range, refOffsetX, refOffsetY);
            const wrap = (value: number, limit: number) => ((value % limit) + limit) % limit;

            range.startRow = wrap(range.startRow, MAX_ROW_COUNT);
            range.endRow = wrap(range.endRow, MAX_ROW_COUNT);
            range.startColumn = wrap(range.startColumn, MAX_COLUMN_COUNT);
            range.endColumn = wrap(range.endColumn, MAX_COLUMN_COUNT);

            return {
                ...node,
                token: preserveTrimRangeSeparator(node.token, serializeRangeToRefString({
                    range,
                    unitId: sequenceGrid.unitId,
                    sheetName: sequenceGrid.sheetName,
                })),
            };
        }));
    }

    private _getHasSheetNameDefinedName(tokenRaw: string, unitId: string, param: IInjectDefinedNameParam) {
        if (!tokenRaw.includes('!')) {
            return tokenRaw;
        }

        const parts = tokenRaw.split('!');
        if (parts.length !== 2) {
            return tokenRaw;
        }

        const sheetName = parts[0];
        const tokenLike = parts[1].trim();
        const definedContent = param.getValueByName(unitId, tokenLike);
        if (!definedContent) {
            return tokenRaw;
        }

        const definedSheetId = definedContent.localSheetId;
        if (definedSheetId !== undefined) {
            if (definedSheetId === 'AllDefaultWorkbook') {
                return tokenLike;
            }
            const actualSheetName = param.getSheetName(unitId, definedSheetId);
            if (sheetName === actualSheetName) {
                return tokenLike;
            }
        } else {
            return tokenLike;
        }

        return tokenRaw;
    }

    private _isWrappedInOuterParentheses(children: Array<string | LexerNode>): boolean {
        if (children.length < 2 || children[0] !== matchToken.OPEN_BRACKET || children[children.length - 1] !== matchToken.CLOSE_BRACKET) {
            return false;
        }

        let depth = 0;
        for (let index = 0; index < children.length; index++) {
            if (children[index] === matchToken.OPEN_BRACKET) {
                depth++;
            } else if (children[index] === matchToken.CLOSE_BRACKET && --depth === 0) {
                return index === children.length - 1;
            }
        }

        return false;
    }

    private _needsParenthesesForDefinedName(root: Nullable<LexerNode>): boolean {
        const rawChildren = root?.getChildren();
        if (!rawChildren || rawChildren.length === 0) {
            return false;
        }

        const children = rawChildren.filter((child) => child instanceof LexerNode || child.trim() !== '');
        if (children.length === 0) {
            return false;
        }

        if (children.length === 1) {
            const onlyChild = children[0];
            if (onlyChild instanceof LexerNode) {
                const token = onlyChild.getToken().trim();
                return token === prefixToken.MINUS || token === prefixToken.PLUS;
            }
            const trimmed = onlyChild.trim();
            return trimmed.startsWith(prefixToken.MINUS) || trimmed.startsWith(prefixToken.PLUS);
        }

        return !this._isWrappedInOuterParentheses(children);
    }

    private _handleNestedDefinedName(definedContent: IDefinedNamesServiceParam, param: IInjectDefinedNameParam, resolvingNames: Set<string>) {
        const refOffsetX = definedContent.localSheetId === 'AllDefaultWorkbook'
            ? param.refOffsetX - 1
            : param.refOffsetX;
        const refString = definedContent.formulaOrRefString.startsWith('=')
            ? definedContent.formulaOrRefString
            : this._moveDefinedNameRefOffset(definedContent.formulaOrRefString, refOffsetX, param.refOffsetY);
        const sequenceArray: ISequenceArray[] = [];

        const state = this._nodeMaker(refString, sequenceArray, undefined, false, param);

        if (state === ErrorType.VALUE || sequenceArray.length === 0) {
            return state as string;
        }

        const root = this._getTopNode(this._currentLexerNode);
        const hasReferenceUnion = root?.getChildren().some((child) =>
            child instanceof LexerNode && child.getToken() === DEFAULT_TOKEN_TYPE_PARAMETER
        );
        const selfNeedsParentheses = this._needsParenthesesForDefinedName(root);
        resolvingNames.add(definedContent.id);
        try {
            const resolved = this._handleDefinedName(sequenceArray, param, resolvingNames);
            if (hasReferenceUnion) {
                // Keep the comma in the name's reference expression when inserting it into a function argument.
                resolved.sequenceString = `(${resolved.sequenceString})`;
                resolved.needsParentheses = false;
            } else if (selfNeedsParentheses) {
                resolved.needsParentheses = true;
            }
            return resolved;
        } finally {
            resolvingNames.delete(definedContent.id);
        }
    }

    private _checkDefinedNameDirty(token: string, injectDefinedNameParam: IInjectDefinedNameParam) {
        const { getDirtyDefinedNameMap, unitId } = injectDefinedNameParam;
        const definedNameMap = getDirtyDefinedNameMap();
        const executeUnitId = unitId;
        if (executeUnitId != null && definedNameMap[executeUnitId] != null) {
            const names = Object.keys(definedNameMap[executeUnitId]!);
            for (let i = 0, len = names.length; i < len; i++) {
                const name = names[i];
                if (name === token) {
                    return true;
                }
            }
        }

        return false;
    }

    // eslint-disable-next-line complexity
    private _suffixExpressionHandler(lexerNode: LexerNode): boolean {
        const children = lexerNode.getChildren();
        if (!children) {
            return false;
        }
        const childrenCount = children.length;

        const baseStack: Array<string | LexerNode> = []; // S2
        const symbolStack: string[] = []; // S1

        let isChildValid = true;

        for (let i = 0; i < childrenCount; i++) {
            let node = children[i];
            if (children[i + 1] === operatorToken.INTERSECTION) {
                const operand = this._getIntersectionPrefixOperand(node);
                if (operand !== undefined) {
                    symbolStack.push(operatorToken.IMPLICIT_INTERSECTION);
                    if (operand instanceof LexerNode) {
                        operand.setParent(lexerNode);
                    }
                    node = operand;
                }
            }
            if (!(node instanceof LexerNode)) {
                const char = node.trim();
                if (char === '') {
                    continue;
                }

                if (OPERATOR_TOKEN_SET.has(char)) {
                    if (this._expectsOperand(children[i - 1])) {
                        if (char === operatorToken.PLUS) {
                            symbolStack.push(operatorToken.UNARY_PLUS);
                            continue;
                        }
                        if (char === operatorToken.MINUS) {
                            symbolStack.push(operatorToken.UNARY_MINUS);
                            continue;
                        }
                        return false;
                    }
                    while (symbolStack.length > 0) {
                        const lastSymbol = symbolStack[symbolStack.length - 1]?.trim();
                        if (!lastSymbol || lastSymbol === matchToken.OPEN_BRACKET) {
                            break;
                        }

                        const lastSymbolPriority = OPERATOR_TOKEN_PRIORITY.get(lastSymbol);
                        const charPriority = OPERATOR_TOKEN_PRIORITY.get(char);

                        if (lastSymbolPriority === undefined || charPriority === undefined) {
                            break;
                        }

                        if (charPriority >= lastSymbolPriority) {
                            baseStack.push(symbolStack.pop()!);
                        } else {
                            break;
                        }
                    }
                    symbolStack.push(node as string);
                } else if (char === matchToken.OPEN_BRACKET) {
                    symbolStack.push(node as string);
                } else if (char === matchToken.CLOSE_BRACKET) {
                    // =()+9, return error
                    this._processSuffixExpressionCloseBracket(baseStack, symbolStack, children, i);
                } else {
                    // =(1+3)9, return error
                    if (this._checkCloseBracket(children[i - 1])) {
                        return false;
                    }
                    baseStack.push(node as string);
                }
            } else {
                isChildValid = this._suffixExpressionHandler(node as LexerNode);
                baseStack.push(node);
            }
        }

        if (!isChildValid) {
            return false;
        }

        return this._processSuffixExpressionRemain(baseStack, symbolStack, lexerNode);
    }

    private _getIntersectionPrefixOperand(node: LexerNode | string): LexerNode | string | undefined {
        if (node instanceof LexerNode) {
            const children = node.getChildren();
            return node.getToken() === prefixToken.AT && children.length === 1 ? children[0] : undefined;
        }
        const token = node.trim();
        return token.startsWith(prefixToken.AT) && token.length > 1 ? token.slice(1) : undefined;
    }

    private _processSuffixExpressionRemain(baseStack: (string | LexerNode)[], symbolStack: string[], lexerNode: LexerNode): boolean {
        const baseStackLength = baseStack.length;
        const lastBaseStack = baseStack[baseStackLength - 1];
        while (symbolStack.length > 0) {
            const symbol = symbolStack.pop()!;
            if (!(lastBaseStack instanceof LexerNode) && (symbol === matchToken.OPEN_BRACKET || symbol === matchToken.CLOSE_BRACKET)) {
                return false;
            }
            baseStack.push(symbol);
        }
        lexerNode.setChildren(baseStack);
        return true;
    }

    private _processSuffixExpressionCloseBracket(baseStack: (string | LexerNode)[], symbolStack: string[], children: (string | LexerNode)[], i: number) {
        if (this._checkOpenBracket(children[i - 1])) {
            return false;
        }

        // =1+(1*)
        if (this._checkOperator(children[i - 1])) {
            return false;
        }

        while (symbolStack.length > 0) {
            const lastSymbol = symbolStack[symbolStack.length - 1]?.trim();
            if (!lastSymbol) {
                break;
            }

            if (lastSymbol === matchToken.OPEN_BRACKET) {
                symbolStack.pop();
                break;
            }

            baseStack.push(symbolStack.pop()!);
        }
    }

    private _checkCloseBracket(node: Nullable<string | LexerNode>) {
        return node === matchToken.CLOSE_BRACKET || node instanceof LexerNode;
    }

    private _checkOpenBracket(node: Nullable<string | LexerNode>) {
        return node === matchToken.OPEN_BRACKET;
    }

    private _checkOperator(node: Nullable<string | LexerNode>) {
        if (node == null) {
            return false;
        }

        if (node instanceof LexerNode) {
            return false;
        }

        return OPERATOR_TOKEN_SET.has(node);
    }

    private _expectsOperand(preNode: Nullable<string | LexerNode>) {
        if (preNode == null) {
            return true;
        }

        if (!(preNode instanceof LexerNode)) {
            const preChar = preNode.trim();
            if (OPERATOR_TOKEN_SET.has(preChar) || preChar === matchToken.OPEN_BRACKET) {
                return true;
            }
        }

        return false;
    }

    private _resetCurrentLexerNode() {
        this._currentLexerNode = new LexerNode();
    }

    private _resetSegment() {
        this._segment = '';
    }

    private _openBracket(type: bracketType = bracketType.NORMAL) {
        this._bracketState.push(type);
    }

    private _closeBracket() {
        this._bracketState.pop();
        const levels = this._rangeEndpointBracketLevels;
        if (levels[levels.length - 1] === this._bracketState.length) {
            levels.pop();
            this._setParentCurrentLexerNode();
        }
    }

    private _moveTrailingParenthesizedGroup(target: LexerNode) {
        const children = this._currentLexerNode.getChildren();
        let depth = 1;
        for (let index = children.length - 2; index >= 0; index--) {
            const child = children[index];
            if (child === matchToken.CLOSE_BRACKET) {
                depth++;
            } else if (child === matchToken.OPEN_BRACKET && --depth === 0) {
                const group = children.splice(index);
                target.setChildren(group);
                for (const node of group) {
                    if (node instanceof LexerNode) {
                        node.setParent(target);
                    }
                }
                return;
            }
        }
    }

    private _startReferenceUnion(current: number): boolean {
        this._pushNodeToChildren(this._segment);
        this._resetSegment();
        const children = this._currentLexerNode.getChildren();
        let depth = 0;
        let opening = children.length - 1;
        for (; opening >= 0; opening--) {
            const child = children[opening];
            if (child === matchToken.CLOSE_BRACKET) {
                depth++;
            } else if (child === matchToken.OPEN_BRACKET) {
                if (depth === 0) {
                    break;
                }
                depth--;
            }
        }
        if (opening < 0 || opening === children.length - 1) {
            return false;
        }

        const operand = new LexerNode();
        operand.setToken(DEFAULT_TOKEN_TYPE_PARAMETER);
        const [, ...operandChildren] = children.splice(opening);
        operand.setChildren(operandChildren);
        for (const child of operandChildren) {
            if (child instanceof LexerNode) {
                child.setParent(operand);
            }
        }

        const union = new LexerNode();
        union.setToken(DEFAULT_TOKEN_CUBE_FUNCTION_NAME);
        operand.changeToParent(union);
        this._setCurrentLexerNode(union);
        this._changeCurrentBracket(bracketType.FUNCTION);
        this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_PARAMETER, current);
        return true;
    }

    private _isReferenceIntersection(formula: string, current: number, names?: IInjectDefinedNameParam): boolean {
        let operand = formula.slice(current + 1).trimStart();
        const grouped = operand.startsWith(matchToken.OPEN_BRACKET);
        while (operand.startsWith(matchToken.OPEN_BRACKET)) {
            operand = operand.slice(1).trimStart();
        }
        if (!/^(?:[$'\[]|[\p{L}_]|\d+:)/u.test(operand)) {
            return false;
        }

        const left = this._segment.trim();
        if (left !== '') {
            if (grouped && !this.isColonOpen()) {
                if (isReferenceStringWithEffectiveColumn(left) || this._hasLocalRangeName(left)) {
                    return true;
                }
                if (names?.unitId == null || names.hasFunction(left.toUpperCase())) {
                    return false;
                }
                const identifier = this._getHasSheetNameDefinedName(left, names.unitId, names);
                // Preserve the operator before expanding a name into a reference, a formula or another name.
                return names.getValueByName(names.unitId, identifier, names.sheetId) != null;
            }
            return /(?:^|!)\$?[\p{L}_][\p{L}\d_.$]*$/u.test(left) || (this.isColonOpen() && /^\$?\d+$/u.test(left));
        }

        const previous = this._getLastChildCurrent();
        return previous === matchToken.CLOSE_BRACKET ||
            (previous instanceof LexerNode && this._findPreviousToken(formula, current - 1) === matchToken.CLOSE_BRACKET);
    }

    private _hasLocalRangeName(name: string): boolean {
        const variable = normalizeLambdaVariable(name);
        let child = this._currentLexerNode;
        for (let parent = child.getParent(); parent; parent = parent.getParent()) {
            const token = normalizeFunctionToken(parent.getToken().trim().toUpperCase());
            if (token === DEFAULT_TOKEN_LET_FUNCTION_NAME || token === DEFAULT_TOKEN_LAMBDA_FUNCTION_NAME) {
                const children = parent.getChildren();
                const isLet = token === DEFAULT_TOKEN_LET_FUNCTION_NAME;
                const limit = children.indexOf(child) - Number(isLet);
                for (let index = 0; index < limit; index += isLet ? 2 : 1) {
                    const declaration = getLambdaParameterDeclaration(children[index]);
                    if (declaration && normalizeLambdaVariable(declaration) === variable) {
                        return true;
                    }
                }
            }
            child = parent;
        }
        return false;
    }

    private _openSquareBracket() {
        this._squareBracketState += 1;
    }

    private _closeSquareBracket() {
        this._squareBracketState -= 1;
    }

    private _getCurrentBracket() {
        const bracketState = this._bracketState;
        return bracketState[bracketState.length - 1];
    }

    private _changeCurrentBracket(type: bracketType) {
        const bracketState = this._bracketState;
        bracketState[bracketState.length - 1] = type;
    }

    private _openBraces() {
        this._bracesState += 1;
    }

    private _closeBraces() {
        this._bracesState -= 1;
    }

    private _openSingleQuotation() {
        this._singleQuotationState += 1;
    }

    private _closeSingleQuotation() {
        this._singleQuotationState -= 1;
    }

    private _openDoubleQuotation() {
        this._doubleQuotationState += 1;
    }

    private _closeDoubleQuotation() {
        this._doubleQuotationState -= 1;
    }

    private _openLambda() {
        this._lambdaState = true;
    }

    private _closeLambda() {
        this._lambdaState = false;
    }

    private _openColon(upLevel: number) {
        this._upLevel = upLevel;
        this._colonState = true;
    }

    private _closeColon() {
        this._upLevel = 0;
        this._colonState = false;
    }

    private _isTableBracket() {
        return this._tableBracketState;
    }

    private _openTableBracket() {
        this._tableBracketState = true;
    }

    private _closeTableBracket() {
        this._tableBracketState = false;
    }

    private _formalErrorOccurred() {
        this._formulaErrorCount += 1;
    }

    private _hasFormalError() {
        return this._formulaErrorCount > 0;
    }

    private _getLastChildCurrentLexerNode() {
        const children = this._currentLexerNode.getChildren();
        if (children && children.length > 0) {
            const lastNode = children[children.length - 1];
            if (lastNode instanceof LexerNode) {
                return lastNode;
            }
        }
        return false;
    }

    private _getLastChildCurrent() {
        const children = this._currentLexerNode.getChildren();
        if (children && children.length > 0) {
            const lastNode = children[children.length - 1];
            return lastNode;
        }
        return false;
    }

    private _setParentCurrentLexerNode() {
        const parent = this._currentLexerNode.getParent();
        if (parent) {
            this._currentLexerNode = parent;
            return true;
        }

        return false;
    }

    private _setAncestorCurrentLexerNode() {
        const parent = this._currentLexerNode?.getParent();
        let state = false;
        if (parent && parent.getToken() === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
            state = this._leaveLambdaInvocation(parent);
        } else {
            if (parent?.getParent()) {
                const node = this._currentLexerNode.getParent()?.getParent();
                if (node) {
                    this._currentLexerNode = node;
                }
                state = true;
            }
        }

        for (let i = 0; i < this._upLevel; i++) {
            const node = this._currentLexerNode?.getParent();
            if (node) {
                this._currentLexerNode = node;
            }
            if (this._currentLexerNode) {
                state = true;
            } else {
                state = false;
            }
        }

        return state;
    }

    private _leaveLambdaInvocation(group: LexerNode): boolean {
        let node = group.getParent();
        while (node?.getToken() === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
            node = node.getParent();
        }
        const parent = node?.getParent();
        if (!parent) {
            return false;
        }
        this._currentLexerNode = parent;
        return true;
    }

    private _segmentCount() {
        return this._segment.trim().length;
    }

    private _pushSegment(value: string) {
        this._segment += value;
    }

    private _pushNodeToChildren(valueRaw: LexerNode | string, isUnshift = false) {
        let value = valueRaw;
        if (this.isColonOpen()) {
            const wrapper = this._currentLexerNode.getParent()?.getParent()?.getToken();
            if ((wrapper === FUNCTION_NAMES_LOOKUP._TRO_ALL || wrapper === FUNCTION_NAMES_LOOKUP._TRO_LEADING ||
                wrapper === FUNCTION_NAMES_LOOKUP._TRO_TRAILING) &&
                (typeof value !== 'string' || !isTrimRangeEndpoint(value.trim()))) {
                this._formalErrorOccurred();
            }
        }
        if (value !== '') {
            const children = this._currentLexerNode.getChildren();
            if (!(value instanceof LexerNode) && this.isColonOpen()) {
                const subLexerNode_ref = new LexerNode();
                subLexerNode_ref.setToken(value);
                subLexerNode_ref.setParent(this._currentLexerNode);

                value = subLexerNode_ref;
            }
            if (isUnshift) {
                children.unshift(value);
            } else {
                children.push(value);
            }
        }

        if (this.isColonOpen()) {
            this._setAncestorCurrentLexerNode();
            this._closeColon(); /*  */
        }
    }

    private _setCurrentLexerNode(subLexerNode: LexerNode, isUnshift = false) {
        this._pushNodeToChildren(subLexerNode, isUnshift);
        subLexerNode.setParent(this._currentLexerNode);
        this._currentLexerNode = subLexerNode;
    }

    private _newAndPushCurrentLexerNode(token: string, current: number, isUnshift = false) {
        const subLexerNode = new LexerNode();
        subLexerNode.setToken(token);
        subLexerNode.setIndex(current - token.length, current - 1);
        this._setCurrentLexerNode(subLexerNode, isUnshift);
    }

    private _getTopNode(lexerNode: LexerNode) {
        let parentNode: Nullable<LexerNode> = lexerNode;
        while (parentNode?.getParent()) {
            parentNode = parentNode.getParent();
        }
        return parentNode;
    }

    private _removeLastChild() {
        const children = this._currentLexerNode.getChildren();
        children.splice(-1);
    }

    /**
     * fix univer-pro/issues/2447
     * =1/3+
     * =+
     * =sum(A1+)
     */
    private _formulaErrorLastTokenCheck(formulaStringArray: string[], indexRaw: number) {
        const lastToken = this._findPreviousToken(formulaStringArray, indexRaw) || '';
        const isFirstCheck = formulaStringArray.length - 1 === indexRaw;
        if (!isFirstCheck && this._isOperatorToken(lastToken)) {
            return true;
        }

        if (isFirstCheck && isTokenCannotBeAtEnd(lastToken)) {
            return true;
        }

        if (SUFFIX_TOKEN_SET.has(lastToken)) {
            const lastTwoToken = this._findSecondLastNonSpaceToken(formulaStringArray, indexRaw);

            const repeatedPercent = lastToken === suffixToken.PERCENTAGE && lastTwoToken === suffixToken.PERCENTAGE;
            if (!repeatedPercent && (lastTwoToken == null || isTokenCannotPrecedeSuffixToken(lastTwoToken))) {
                return true;
            }
        }

        return false;
    }

    private _findPreviousToken(data: string | string[], indexRaw: number) {
        let index = indexRaw;
        while (index >= 0) {
            const token = data[index];
            if (token !== ' ') {
                return token;
            }
            index--;
        }
    }

    private _findSecondLastNonSpaceToken(data: string[], indexRaw: number): string | null {
        let index = indexRaw;
        let nonSpaceTokenCount = 0;
        while (index >= 0) {
            const token = data[index];
            if (token !== ' ') {
                nonSpaceTokenCount++;
                if (nonSpaceTokenCount === 2) {
                    return token;
                }
            }
            index--;
        }
        return null;
    }

    private _findNextToken(data: string[], indexRaw: number) {
        let index = indexRaw;
        while (index >= 0) {
            const token = data[index];
            if (token !== ' ') {
                return token;
            }
            index++;
        }
    }

    private _unexpectedEndingTokenExcludeOperator(prevString: string) {
        if (
            // OPERATOR_TOKEN_SET.has(prevString) ||
            prevString === matchToken.OPEN_BRACKET ||
            prevString === matchToken.COMMA ||
            prevString === operatorToken.EQUALS ||
            prevString === ''
        ) {
            return true;
        }
        return false;
    }

    private _unexpectedEndingToken(prevString: string) {
        if (
            this._isOperatorToken(prevString) ||
            this._unexpectedEndingTokenExcludeOperator(prevString)
        ) {
            return true;
        }
        return false;
    }

    private _isOperatorToken(prevString: string) {
        if (
            OPERATOR_TOKEN_SET.has(prevString)
        ) {
            return true;
        }
        return false;
    }

    private _getSequenceArray(formulaString: string): ISequenceArray[] {
        const sequenceArray: ISequenceArray[] = [];

        this._nodeMaker(formulaString, sequenceArray);

        return sequenceArray;
    }

    private _resetTemp(): void {
        this._currentLexerNode = new LexerNode();

        this._upLevel = 0;

        this._segment = '';

        this._bracketState = []; // ()

        this._rangeEndpointBracketLevels.length = 0;

        this._squareBracketState = 0;

        this._tableBracketState = false;

        this._bracesState = 0; // {}

        this._singleQuotationState = 0; // ''

        this._doubleQuotationState = 0; // ""

        this._lambdaState = false; // Lambda

        this._colonState = false; // :

        this._formulaErrorCount = 0;
    }

    private _checkErrorState(): boolean {
        if (this._bracketState.length > 0) {
            return true;
        }

        if (this._bracesState > 0) {
            return true;
        }

        if (this._singleQuotationState > 0) {
            return true;
        }

        if (this._doubleQuotationState > 0) {
            return true;
        }

        if (this._hasFormalError()) {
            return true;
        }

        return false;
    }

    private _checkSimilarErrorToken(currentString: string, curRow: number, formulaStringArray: string[]): boolean {
        let cur = curRow;
        if (currentString !== suffixToken.POUND) {
            return true;
        }

        let currentText = formulaStringArray[++cur];

        while (currentText === ' ') {
            currentText = formulaStringArray[++cur];
        }

        return currentText == null || isFormulaLexerToken(currentText);
    }

    private _checkIfErrorObject(cur: number, formulaStringArray: string[]): boolean {
        const errorType = this._findErrorObject(cur, formulaStringArray);
        if (!errorType) {
            return false;
        }

        return true;
    }

    private _findErrorObject(curRaw: number, formulaStringArray: string[]): Nullable<string> {
        for (let i = 0; i < ERROR_TYPE_COUNT_ARRAY.length; i++) {
            const errorTypeCount = ERROR_TYPE_COUNT_ARRAY[i];

            const errorType = formulaStringArray.slice(curRaw, curRaw + errorTypeCount).join('').toUpperCase();

            if (ERROR_TYPE_SET.has(errorType as ErrorType)) {
                return errorType;
            }
        }
    }

    // NOTE@wzhudev: this method is over complex, need to refactor. Using recursive descend to parse the formula string
    // without a standalone lexer phase
    // eslint-disable-next-line max-lines-per-function, complexity
    private _nodeMaker(
        formulaStringRaw: string,
        sequenceArray?: ISequenceArray[],
        matchCurrentNodeIndex?: number,
        parseUnaryMinus = false,
        definedNames?: IInjectDefinedNameParam
    ) {
        // Editor may add a line break at the end of the formula string.
        // Keep internal line breaks because Excel table column names can contain them.
        let formulaString = formulaStringRaw.replace(/(?:\r\n|\r|\n)$/g, ' ');
        if (formulaString.substring(0, 1) === operatorToken.EQUALS) {
            formulaString = formulaString.substring(1);
        }

        const formulaChars = formulaString.split('');
        const charsCount = formulaChars.length;

        this._resetTemp();

        if (this._formulaErrorLastTokenCheck(formulaChars, charsCount - 1)) {
            this._formalErrorOccurred();
        }

        let cur = 0;
        while (cur < charsCount) {
            const currentString = formulaChars[cur];

            if (matchCurrentNodeIndex === cur) {
                return [this._currentLexerNode, currentString];
            }

            if (currentString === suffixToken.POUND &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isBracesClose() &&
                this.isSquareBracketClose() &&
                this._checkIfErrorObject(cur, formulaChars)) {
                const errorType = this._findErrorObject(cur, formulaChars);
                if (errorType == null) {
                    return ErrorType.VALUE;
                }
                this._pushNodeToChildren(errorType);
                for (let i = 0; i < errorType.length; i++) {
                    const curStr = formulaChars[cur];
                    this._pushSegment(curStr);
                    this._addSequenceArray(sequenceArray, curStr, cur);
                    cur++;
                }
                this._resetSegment();
                // this._addSequenceArray(sequenceArray, currentString, cur, isZeroAdded);
                // cur += errorType.length;
                continue;
            } else if (
                currentString === matchToken.OPEN_BRACKET &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isSquareBracketClose()
            ) {
                if (this._segmentCount() > 0 || this.isLambdaOpen()) {
                    if (this.isLambdaClose()) {
                        this._newAndPushCurrentLexerNode(this._segment, cur);
                        this._resetSegment();
                    }

                    this._openBracket(bracketType.FUNCTION);
                    this._closeLambda();

                    const nextCurrentString = formulaChars[cur + 1];
                    if (nextCurrentString && nextCurrentString === matchToken.CLOSE_BRACKET) {
                        // when function has not parameter, return to parentNode , e.g. row()
                        if (this._currentLexerNode.getToken() === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
                            if (formulaChars[cur + 2] === matchToken.OPEN_BRACKET) {
                                this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER, cur + 1, true);
                                this._openLambda();
                            } else if (!this._leaveLambdaInvocation(this._currentLexerNode)) {
                                return ErrorType.VALUE;
                            }
                        } else if (!this._setParentCurrentLexerNode() && cur !== charsCount - 1) {
                            return ErrorType.VALUE;
                        }
                        /**
                         * https://github.com/dream-num/univer/issues/1769
                         * Formula example: =IF(TODAY()>1,"TRUE", "FALSE")
                         * Copy or auto-fill at complex formula get error formula offset
                         */

                        this._addSequenceArray(sequenceArray, currentString, cur);
                        cur++;
                        this._addSequenceArray(sequenceArray, nextCurrentString, cur);
                        cur++;
                        this._closeBracket();
                        continue;
                    } else if (nextCurrentString) {
                        this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_PARAMETER, cur);
                    }
                } else {
                    if (this.isColonOpen()) {
                        // Keep the entire group in the range operand before closing the colon state.
                        this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_PARAMETER, cur);
                        this._rangeEndpointBracketLevels.push(this._bracketState.length);
                    }
                    this._pushNodeToChildren(currentString);
                    this._openBracket(bracketType.NORMAL);
                    this._resetSegment();
                }
            } else if (
                currentString === matchToken.CLOSE_BRACKET &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isSquareBracketClose()
            ) {
                if (this._formulaErrorLastTokenCheck(formulaChars, cur - 1)) {
                    this._formalErrorOccurred();
                }

                this._pushNodeToChildren(this._segment);
                this._resetSegment();
                const currentBracket = this._getCurrentBracket();
                if (currentBracket === bracketType.NORMAL) {
                    this._pushNodeToChildren(currentString);
                } else if (currentBracket === bracketType.FUNCTION) {
                    // function close
                    const nextCurrentString = formulaChars[cur + 1];
                    if (nextCurrentString && nextCurrentString === matchToken.OPEN_BRACKET) {
                        // lambda handler, e.g. =lambda(x,y, x*y*x)(1,2)
                        if (!this._setParentCurrentLexerNode() && cur !== charsCount - 1) {
                            return ErrorType.VALUE;
                        }

                        this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER, cur, true);
                        this._openLambda();
                    } else {
                        if (!this._setAncestorCurrentLexerNode() && cur !== charsCount - 1) {
                            return ErrorType.VALUE;
                        }
                    }
                } else {
                    return ErrorType.VALUE;
                }
                this._closeBracket();
            } else if (
                currentString === matchToken.OPEN_BRACES &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose()
            ) {
                this._pushSegment(currentString);
                this._openBraces();

                if (!this._formulaSpellCheck()) {
                    return ErrorType.VALUE;
                }
            } else if (
                currentString === matchToken.CLOSE_BRACES &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose()
            ) {
                this._pushSegment(currentString);
                this._pushNodeToChildren(this._segment);
                this._resetSegment();
                this._closeBraces();
            } else if (
                currentString === matchToken.OPEN_SQUARE_BRACKET &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose()
            ) {
                if (this._segment.length > 0) {
                    this._openTableBracket();
                }
                this._pushSegment(currentString);
                this._openSquareBracket();
            } else if (
                currentString === matchToken.CLOSE_SQUARE_BRACKET &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose()
            ) {
                this._closeSquareBracket();
                if (this.isSquareBracketClose()) {
                    this._pushSegment(currentString);
                    if (this._isTableBracket()) {
                        this._pushNodeToChildren(this._segment);
                        this._resetSegment();
                    }
                    this._closeTableBracket();
                } else {
                    this._pushSegment(currentString);
                }
            } else if (
                currentString === matchToken.DOUBLE_QUOTATION &&
                this.isSingleQuotationClose() &&
                this.isSquareBracketClose()
            ) {
                if (this.isDoubleQuotationClose()) {
                    this._openDoubleQuotation();
                } else {
                    const nextCurrentString = formulaChars[cur + 1];
                    if (nextCurrentString && nextCurrentString === matchToken.DOUBLE_QUOTATION) {
                        if (!this.isBracesClose()) {
                            this._pushSegment(currentString);
                            this._addSequenceArray(sequenceArray, currentString, cur);
                        }
                        cur++;
                    } else {
                        this._closeDoubleQuotation();
                    }
                }
                // this._pushNodeToChildren(currentString);
                this._pushSegment(currentString);
            } else if (currentString === matchToken.SINGLE_QUOTATION && this.isDoubleQuotationClose()) {
                if (this.isSingleQuotationClose()) {
                    this._openSingleQuotation();

                    // If the current segment is blank, reset the segment.
                    // Process the space before the double single quotes of sheet name.
                    // e.g. = 'dv-test'!C27
                    if (this._segmentCount() === 0) {
                        this._resetSegment();
                    }
                } else {
                    const nextCurrentString = formulaChars[cur + 1];
                    if (nextCurrentString && nextCurrentString === matchToken.SINGLE_QUOTATION) {
                        // handle 'Sheet'1'!A1

                        // Add the first single quotation
                        this._pushSegment(currentString);
                        this._addSequenceArray(sequenceArray, currentString, cur);
                        cur++;

                        // Add the second single quotation
                        this._pushSegment(nextCurrentString);
                        this._addSequenceArray(sequenceArray, nextCurrentString, cur);
                        cur++;
                        continue;
                    } else {
                        this._closeSingleQuotation();
                    }
                }
                // this._pushNodeToChildren(currentString);
                this._pushSegment(currentString);
            } else if (
                currentString === matchToken.COMMA &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isBracesClose() &&
                this.isSquareBracketClose()
            ) {
                if (this._formulaErrorLastTokenCheck(formulaChars, cur - 1)) {
                    this._formalErrorOccurred();
                }

                const currentBracket = this._getCurrentBracket();
                /**
                 * Handle the occurrence of commas, where in the formula,
                 * the comma represents the parameters of the function
                 * [currentBracket == null] is for the situation where [=A1:B1, B5:A10] occurs
                 */
                if (currentBracket === bracketType.FUNCTION || currentBracket == null) {
                    this._pushNodeToChildren(this._segment);
                    this._resetSegment();
                    if (
                        !this._setParentCurrentLexerNode() &&
                        cur !== charsCount - 1 &&
                        currentBracket != null
                    ) {
                        return ErrorType.VALUE;
                    }

                    this._newAndPushCurrentLexerNode(DEFAULT_TOKEN_TYPE_PARAMETER, cur);
                } else if (!this._startReferenceUnion(cur)) {
                    return ErrorType.VALUE;
                }
            } else if (
                currentString === matchToken.COLON &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isBracesClose() &&
                this.isSquareBracketClose()
            ) {
                const trimLeading = formulaChars[cur - 1] === '.';
                const trimTrailing = formulaChars[cur + 1] === '.';
                const leftEnd = cur - Number(trimLeading);
                if (trimLeading) {
                    this._segment = this._segment.slice(0, -1);
                    const previous = sequenceArray?.[sequenceArray.length - 1];
                    if (previous) {
                        previous.segment = '';
                    }
                }

                const subLexerNode_op = new LexerNode();
                subLexerNode_op.setToken(currentString);

                const subLexerNode_left = new LexerNode();
                subLexerNode_left.setToken(DEFAULT_TOKEN_TYPE_PARAMETER);
                subLexerNode_left.setParent(subLexerNode_op);

                const subLexerNode_right = new LexerNode();
                subLexerNode_right.setToken(DEFAULT_TOKEN_TYPE_PARAMETER);
                subLexerNode_right.setParent(subLexerNode_op);

                subLexerNode_op.getChildren().push(subLexerNode_left, subLexerNode_right);

                let subLexerNode_main = subLexerNode_op;
                let upLevel = 0;
                if (trimLeading || trimTrailing) {
                    if (!isTrimRangeEndpoint(replaceRefPrefixString(this._segment.trim()))) {
                        return ErrorType.VALUE;
                    }
                    const trim = new LexerNode();
                    trim.setToken(trimLeading
                        ? (trimTrailing ? FUNCTION_NAMES_LOOKUP._TRO_ALL : FUNCTION_NAMES_LOOKUP._TRO_LEADING)
                        : FUNCTION_NAMES_LOOKUP._TRO_TRAILING);
                    trim.addChildren(subLexerNode_op);
                    subLexerNode_op.setParent(trim);
                    subLexerNode_main = trim;
                    upLevel++;
                }
                if (this._segmentCount() > 0) {
                    // e.g. A1:B5
                    // -@A4:B5
                    let subLexerNode_minus: Nullable<LexerNode>;
                    let subLexerNode_at: Nullable<LexerNode>;
                    let sliceLength = 0;
                    const segmentTrim = this._segment.trim();
                    const lastString = segmentTrim[0];
                    const twoLastString = segmentTrim[1];

                    // new RegExp(prefixToken.MINUS, 'g').test(this._segment)
                    if (lastString === prefixToken.MINUS) {
                        subLexerNode_minus = new LexerNode();
                        subLexerNode_minus.setToken(prefixToken.MINUS);
                        subLexerNode_minus.setIndex(leftEnd - this._segment.length, leftEnd - this._segment.length);
                        sliceLength++;
                    }

                    // new RegExp(prefixToken.AT, 'g').test(this._segment)
                    if (lastString === prefixToken.AT || twoLastString === prefixToken.AT) {
                        subLexerNode_at = new LexerNode();
                        subLexerNode_at.setToken(prefixToken.AT);
                        const startIndex = leftEnd - this._segment.length + sliceLength;
                        subLexerNode_at.setIndex(startIndex, startIndex);

                        if (subLexerNode_minus) {
                            subLexerNode_minus.addChildren(subLexerNode_at);
                            subLexerNode_at.setParent(subLexerNode_minus);
                        }

                        sliceLength++;
                    }

                    if (sliceLength > 0) {
                        this._segment = segmentTrim.slice(sliceLength);
                    }

                    upLevel += sliceLength;

                    if (subLexerNode_at) {
                        subLexerNode_at.addChildren(subLexerNode_main);
                        subLexerNode_main.setParent(subLexerNode_at);
                        if (subLexerNode_at.getParent()) {
                            const node = subLexerNode_at.getParent();
                            if (node) {
                                subLexerNode_main = node;
                            }
                        } else {
                            subLexerNode_main = subLexerNode_at;
                        }
                    } else if (subLexerNode_minus) {
                        subLexerNode_minus.addChildren(subLexerNode_main);
                        subLexerNode_main.setParent(subLexerNode_minus);
                        subLexerNode_main = subLexerNode_minus;
                    }

                    const subLexerNode_ref = new LexerNode();
                    subLexerNode_ref.setToken(this._segment);
                    subLexerNode_ref.setParent(subLexerNode_left);
                    subLexerNode_ref.setIndex(leftEnd - this._segment.length, leftEnd - 1);

                    subLexerNode_left.getChildren().push(subLexerNode_ref);
                    this._resetSegment();
                } else {
                    // e.g. indirect("A5"):B10
                    const lastChildNode = this._getLastChildCurrentLexerNode();
                    if (lastChildNode) {
                        lastChildNode.changeToParent(subLexerNode_left);
                    } else if (this._getLastChildCurrent() === matchToken.CLOSE_BRACKET) {
                        this._moveTrailingParenthesizedGroup(subLexerNode_left);
                    }
                }

                this._setCurrentLexerNode(subLexerNode_main);
                this._currentLexerNode = subLexerNode_right;
                this._openColon(upLevel);
                if (trimTrailing) {
                    this._addSequenceArray(sequenceArray, currentString, cur);
                    this._addSequenceArray(sequenceArray, '.', cur + 1);
                    cur += 2;
                    continue;
                }
            } else if (
                SUFFIX_TOKEN_SET.has(currentString) &&
                this._checkSimilarErrorToken(currentString, cur, formulaChars) &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isSquareBracketClose() &&
                this.isBracesClose()
            ) {
                this._pushNodeToChildren(this._segment);

                // this._pushNodeToChildren(currentString);

                const subLexerNode = new LexerNode();
                subLexerNode.setToken(currentString);
                subLexerNode.setIndex(cur - 1, cur - 1);

                const lastChildNode = this._getLastChildCurrent();
                if (lastChildNode instanceof LexerNode) {
                    lastChildNode.changeToParent(subLexerNode);
                } else if (lastChildNode === matchToken.CLOSE_BRACKET) {
                    this._moveTrailingParenthesizedGroup(subLexerNode);
                } else if (lastChildNode !== false) {
                    subLexerNode.getChildren().push(lastChildNode);
                    this._removeLastChild();
                }

                this._pushNodeToChildren(subLexerNode);
                subLexerNode.setParent(this._currentLexerNode);

                this._resetSegment();
            } else if (
                currentString === ' ' &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isSquareBracketClose() &&
                this.isBracesClose() &&
                this._isReferenceIntersection(formulaString, cur, definedNames)
            ) {
                this._pushNodeToChildren(this._segment);
                this._resetSegment();
                this._pushNodeToChildren(operatorToken.INTERSECTION);
            } else if (
                OPERATOR_TOKEN_SET.has(currentString) &&
                this.isSingleQuotationClose() &&
                this.isDoubleQuotationClose() &&
                this.isSquareBracketClose() &&
                this.isBracesClose()
            ) {
                let trimSegment = this._segment.trim();

                if (currentString === operatorToken.MINUS && (trimSegment === '')) {
                    // negative number
                    const prevString = this._findPreviousToken(formulaChars, cur - 1) || '';
                    if (parseUnaryMinus && this._unexpectedEndingToken(prevString)) {
                        this._pushNodeToChildren(currentString);
                        this._addSequenceArray(sequenceArray, currentString, cur);
                        this._resetSegment();
                        cur++;
                        continue;
                    }
                    const nextString = this._findNextToken(formulaChars, cur + 1) || '';
                    if (this._unexpectedEndingTokenExcludeOperator(prevString) && this._isOperatorToken(nextString)) {
                        this._pushNodeToChildren('0');
                        this._pushNodeToChildren(operatorToken.MINUS);
                        this._addSequenceArray(sequenceArray, currentString, cur);
                        this._resetSegment();
                        cur++;
                        continue;
                    } else if (this._unexpectedEndingToken(prevString)) {
                        if (nextString === operatorToken.PLUS) {
                            this._pushSegment(operatorToken.MINUS);
                            // this._pushSegment(operatorToken.PLUS);
                            this._addSequenceArray(sequenceArray, currentString, cur);
                            this._addSequenceArray(sequenceArray, operatorToken.PLUS, cur + 1);
                            cur += 2;
                            continue;
                        } else {
                            this._pushSegment(operatorToken.MINUS);
                            this._addSequenceArray(sequenceArray, currentString, cur);
                            cur++;
                            continue;
                        }
                    }
                } else if (this._segment.length > 0 && this._isScientificNotation(formulaChars, cur, currentString)) {
                    this._pushSegment(currentString);

                    this._addSequenceArray(sequenceArray, currentString, cur);

                    cur++;
                    continue;
                } else if (this._segment.length > 0 && trimSegment === '') {
                    trimSegment = this._segment;
                } else {
                    this._pushNodeToChildren(this._segment);
                    trimSegment = '';
                }

                if (currentString === operatorToken.LESS_THAN || currentString === operatorToken.GREATER_THAN) {
                    const nextCurrentString = formulaChars[cur + 1];
                    if (nextCurrentString && OPERATOR_TOKEN_SET.has(currentString + nextCurrentString)) {
                        this._pushNodeToChildren(trimSegment + currentString + nextCurrentString);

                        this._resetSegment();
                        this._addSequenceArray(sequenceArray, currentString, cur);
                        cur++;
                        this._addSequenceArray(sequenceArray, nextCurrentString, cur);
                        cur++;
                        continue;
                    } else {
                        this._pushNodeToChildren(trimSegment + currentString);
                    }
                } else {
                    this._pushNodeToChildren(trimSegment + currentString);
                }
                this._resetSegment();
            } else {
                // Do not push a space when the segment is empty, consuming useless spaces here.
                if (this._segment !== '' || currentString !== ' ') {
                    this._pushSegment(currentString);
                }
            }

            this._addSequenceArray(sequenceArray, currentString, cur);
            cur++;
        }

        this._pushNodeToChildren(this._segment);

        if (this._checkErrorState()) {
            return ErrorType.VALUE;
        }
    }

    private _isScientificNotation(formulaStringArray: string[], cur: number, currentString: string) {
        const preTwoChar = formulaStringArray[cur - 2];
        if (preTwoChar && Number.isNaN(Number(preTwoChar))) {
            return false;
        }

        if (!(currentString === operatorToken.MINUS || currentString === operatorToken.PLUS)) {
            return false;
        }

        const nextOneChar = formulaStringArray[cur + 1];
        if (nextOneChar && Number.isNaN(Number(nextOneChar))) {
            return false;
        }

        const preOneChar = formulaStringArray[cur - 1];
        return preOneChar && preOneChar.toUpperCase() === 'E';
    }

    private _addSequenceArray(sequenceArray: ISequenceArray[] | undefined, currentString: string, cur: number) {
        sequenceArray?.push({
            segment: this._segment,
            currentString,
            cur,
            currentLexerNode: this._currentLexerNode,
        });
    }

    getNewFormulaWithPrefix(formulaString: string, hasFunction: (functionToken: IFunctionNames) => boolean): string | null {
        const lexerNode = this.treeBuilder(formulaString, false);
        if (!lexerNode || lexerNode === ErrorType.VALUE || (Array.isArray(lexerNode))) {
            return null;
        }

        const formulaStrings: (string | number | boolean)[] = [];
        this._hasNewExcelFunction = false;
        this._generateNewFunctionString(lexerNode as LexerNode, formulaStrings, hasFunction);

        if (this._hasNewExcelFunction) {
            return `=${formulaStrings.join('')}`;
        }

        return null;
    }

    // eslint-disable-next-line complexity, max-lines-per-function
    private _generateNewFunctionString(lexerNode: LexerNode, formulaStrings: (string | number | boolean)[], hasFunction: (functionToken: IFunctionNames) => boolean) {
        const token = lexerNode.getToken();

        const tokenTrim = token.trim();
        const tokenTrimUpper = tokenTrim.toUpperCase();

        const tokenForFunction = this._clearFunctionString(tokenTrimUpper);
        const isFunctionNode = hasFunction(tokenForFunction);

        let curNodeType = NewExcelFunctionNodeType.NORMAL;

        if (token === DEFAULT_TOKEN_TYPE_ROOT) {
            curNodeType = NewExcelFunctionNodeType.ROOT;
        } else if (token === DEFAULT_TOKEN_TYPE_PARAMETER) {
            curNodeType = NewExcelFunctionNodeType.PARAMETER;
        } else if (token === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
            curNodeType = NewExcelFunctionNodeType.LAMBDA_PARAMETER;
        } else if (NEW_EXCEL_FUNCTIONS.has(tokenForFunction)) {
            formulaStrings.push(`${this._xlfnPrefix}${tokenTrim}`);
            this._hasNewExcelFunction = true;
        } else if (tokenTrimUpper === DEFAULT_TOKEN_LAMBDA_FUNCTION_NAME) {
            formulaStrings.push(`${this._xlfnPrefix}${tokenTrim}`);
            this._hasNewExcelFunction = true;
            curNodeType = NewExcelFunctionNodeType.LAMBDA;
        } else if (tokenTrimUpper === DEFAULT_TOKEN_LET_FUNCTION_NAME) {
            formulaStrings.push(`${this._xlfnPrefix}${tokenTrim}`);
            this._hasNewExcelFunction = true;
            curNodeType = NewExcelFunctionNodeType.LET;
        } else if (tokenTrimUpper === matchToken.COLON) {
            curNodeType = NewExcelFunctionNodeType.COLON;
        } else if (SUFFIX_TOKEN_SET.has(tokenTrimUpper)) {
            curNodeType = NewExcelFunctionNodeType.SUFFIX;
        } else if (tokenTrimUpper === prefixToken.MINUS) {
            // Check if brackets need to be added for minus sign, for example: -(a+b)
            if (this._checkAddBracketForMinus(lexerNode)) {
                curNodeType = NewExcelFunctionNodeType.MINUS;
            }
            formulaStrings.push(token);
        } else {
            formulaStrings.push(token);
            curNodeType = NewExcelFunctionNodeType.OTHER;
        }

        if (isFunctionNode) {
            if (curNodeType !== NewExcelFunctionNodeType.LAMBDA && curNodeType !== NewExcelFunctionNodeType.LET) {
                curNodeType = NewExcelFunctionNodeType.FUNCTION;
            }
            formulaStrings.push('(');
        } else if (curNodeType === NewExcelFunctionNodeType.MINUS) {
            formulaStrings.push('(');
        }

        const children = lexerNode.getChildren();
        const childrenCount = children.length;

        // The first child node of a LAMBDA expression holds the invocation arguments; process it after the parameters and wrap in parentheses. For example: LAMBDA(a,b,a*b)(x,y) -> x,y
        if (curNodeType === NewExcelFunctionNodeType.LAMBDA) {
            const firstChild = children[0];
            let firstIsInputIndex = 0;
            if (firstChild instanceof LexerNode) {
                const firstChildToken = firstChild.getToken();
                if (firstChildToken === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
                    firstIsInputIndex = 1;
                }
            }
            for (let i = firstIsInputIndex; i < childrenCount - 1; i++) {
                const item = children[i];
                if (item instanceof LexerNode) {
                    const varName = item.getChildren()[0];
                    if (typeof varName === 'string') {
                        if (this._lambdaFunctionParameterSet.has(varName)) {
                            console.error(`Lambda parameter name "${varName}" is duplicated.`);
                        }
                        this._lambdaFunctionParameterSet.add(varName);

                        formulaStrings.push(`${this._xlpmPrefix}${varName}`);
                        this._hasNewExcelFunction = true;
                    }
                }
                formulaStrings.push(',');
            }

            this._handleNewFunctionChild(children[childrenCount - 1], formulaStrings, hasFunction);

            if (firstIsInputIndex === 1) {
                formulaStrings.push(')');
                formulaStrings.push('(');
                this._generateNewFunctionString(firstChild as LexerNode, formulaStrings, hasFunction);
                formulaStrings.push(')');
            } else {
                formulaStrings.push(')');
            }
            return;
        } else if (curNodeType === NewExcelFunctionNodeType.LET) {
            // Special handling for LET function: even positions are variable names, odd positions are values or other formulas, and the last one is the expression.
            for (let i = 0; i < childrenCount - 1; i++) {
                const item = children[i];

                if (item instanceof LexerNode && i % 2 === 0) {
                    const varName = item.getChildren()[0];
                    if (typeof varName === 'string') {
                        if (this._lambdaFunctionParameterSet.has(varName)) {
                            console.error(`Let variable name "${varName}" is duplicated.`);
                        }
                        this._lambdaFunctionParameterSet.add(varName);
                        formulaStrings.push(`${this._xlpmPrefix}${varName}`);
                        this._hasNewExcelFunction = true;
                        formulaStrings.push(',');
                        continue;
                    }
                }

                this._handleNewFunctionChild(item, formulaStrings, hasFunction);

                if (item instanceof LexerNode) {
                    const nextItem = children[i + 1];
                    if (nextItem && nextItem instanceof LexerNode) {
                        formulaStrings.push(',');
                    }
                }
            }

            this._handleNewFunctionChild(children[childrenCount - 1], formulaStrings, hasFunction);
            formulaStrings.push(')');
            return;
        } else if (curNodeType === NewExcelFunctionNodeType.COLON) {
            // Special handling for colon nodes: only two children exist, and the colon node is promoted to parent level by the algorithm, so it needs special handling to insert it in the middle
            const firstNode = children[0];
            const secondNode = children[1];

            this._handleNewFunctionChild(firstNode, formulaStrings, hasFunction);
            formulaStrings.push(token);
            this._handleNewFunctionChild(secondNode, formulaStrings, hasFunction);

            return;
        }

        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            this._handleNewFunctionChild(item, formulaStrings, hasFunction);

            if (item instanceof LexerNode) {
                const nextItem = children[i + 1];
                if (nextItem && nextItem instanceof LexerNode) {
                    formulaStrings.push(',');
                }
            }
        }

        if (curNodeType === NewExcelFunctionNodeType.SUFFIX) {
            formulaStrings.push(token);
        }

        if (isFunctionNode) {
            formulaStrings.push(')');
        } else if (curNodeType === NewExcelFunctionNodeType.MINUS) {
            formulaStrings.push(')');
        }
    }

    private _handleNewFunctionChild(item: string | LexerNode, formulaStrings: (string | number | boolean)[], hasFunction: (functionToken: IFunctionNames) => boolean) {
        if (item instanceof LexerNode) {
            this._generateNewFunctionString(item, formulaStrings, hasFunction);
        } else {
            if (this._lambdaFunctionParameterSet.has(item)) {
                formulaStrings.push(`${this._xlpmPrefix}${item}`);
                this._hasNewExcelFunction = true;
            } else {
                formulaStrings.push(item);
            }
        }
    }

    private _clearFunctionString(token: string): string {
        let t = token.trim();
        if (!t) return t;

        const firstChar = t[0];
        if (
            firstChar === prefixToken.AT ||
            firstChar === prefixToken.MINUS ||
            firstChar === prefixToken.PLUS
        ) {
            t = t.slice(1);
        }

        if (!t) return t;

        const lastChar = t[t.length - 1];
        if (SUFFIX_TOKEN_SET.has(lastChar)) {
            t = t.slice(0, -1);
        }

        return t;
    }

    private _checkAddBracketForMinus(node: LexerNode) {
        const childrenFirst = node.getChildren()[0];
        if (!childrenFirst || !(childrenFirst instanceof LexerNode) || node.getChildren().length > 1) {
            return false;
        }
        const children = childrenFirst.getChildren();
        const childrenCount = children.length;

        if (childrenCount === 1) {
            return false;
        }

        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];

            if (!(item instanceof LexerNode) && OPERATOR_TOKEN_SET.has(item)) {
                return true;
            }
        }

        return false;
    }

    private _currentUnitId = '';

    getFormulaExprTree(formulaString: string, unitId: string, hasFunction: (functionToken: IFunctionNames) => boolean, getDefinedNameName: (unitId: string, name: string) => Nullable<IDefinedNamesServiceParam>, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>): IExprTreeNode | null {
        const lexerNode = this.treeBuilder(formulaString, false);
        if (!lexerNode || lexerNode === ErrorType.VALUE || (Array.isArray(lexerNode))) {
            return null;
        }

        this._clearPrefix();
        this._currentUnitId = unitId;
        const newNode = this._generateExprTree(lexerNode as LexerNode, hasFunction, getDefinedNameName, getTable);
        this._currentUnitId = '';
        this._resetPrefix();
        return newNode;
    }

    private _generateExprTree(lexerNodeRoot: LexerNode, hasFunction: (functionToken: IFunctionNames) => boolean, getDefinedNameName: (unitId: string, name: string) => Nullable<IDefinedNamesServiceParam>, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>) {
        const newNode: IExprTreeNode = {
            value: '',
            children: [],
            startIndex: 0,
        };

        let lexerNode = lexerNodeRoot;

        if (lexerNode instanceof LexerNode && (lexerNode.getToken() === DEFAULT_TOKEN_TYPE_ROOT || lexerNode.getToken() === DEFAULT_TOKEN_TYPE_PARAMETER) && lexerNode.getChildren().length === 1) {
            lexerNode = lexerNode.getChildren()[0] as LexerNode;
        }

        if (!(lexerNode instanceof LexerNode)) {
            return this._handleTextNodeForExprTree(lexerNode as string, getDefinedNameName, getTable);
        }

        const children = lexerNode.getChildren();
        const childrenCount = children.length;

        const formulaStrings: (string | number | boolean)[] = [];
        this._generateNewFunctionString(lexerNode, formulaStrings, hasFunction);
        newNode.value = formulaStrings.join('');
        newNode.startIndex = lexerNode.getStartIndex();

        const curNodeType = this._getCurNodeTypeForExprTree(lexerNode);

        if (curNodeType === NewExcelFunctionNodeType.LAMBDA) {
            const firstChild = children[0];

            if (firstChild instanceof LexerNode) {
                const firstChildToken = firstChild.getToken().trim();
                if (firstChildToken !== DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
                    return newNode;
                }
                this._handleLambdaForExprTree(firstChild, newNode, hasFunction, getDefinedNameName, getTable);
            }
            return newNode;
        } else if (curNodeType === NewExcelFunctionNodeType.LET) {
            for (let i = 0; i < childrenCount - 1; i++) {
                const item = children[i];

                if (item instanceof LexerNode && i % 2 === 1) {
                    const itemChildren = item.getChildren();
                    if (itemChildren.length === 1 && !(itemChildren[0] instanceof LexerNode)) {
                        continue;
                    }
                    const childNode = this._generateExprTree(item, hasFunction, getDefinedNameName, getTable);
                    childNode && newNode.children.push(childNode);
                }
            }
            return newNode;
        } else if (curNodeType === NewExcelFunctionNodeType.COLON) {
            // Special handling for colon nodes: only two children exist, and the colon node is promoted to parent level by the algorithm, so it needs special handling to insert it in the middle
            const firstNode = children[0];
            if ((firstNode instanceof LexerNode)) {
                const firstChildNode = firstNode.getChildren()[0];
                if ((firstChildNode instanceof LexerNode)) {
                    newNode.startIndex = firstChildNode.getStartIndex();
                }
            }

            if (this._checkColonNodeForExprTree(lexerNode)) {
                return newNode;
            }
        } else if (curNodeType === NewExcelFunctionNodeType.SUFFIX) {
            const firstNode = children[0];
            if ((firstNode instanceof LexerNode)) {
                const firstChildNode = firstNode.getChildren()[0];
                if ((firstChildNode instanceof LexerNode)) {
                    newNode.startIndex = firstChildNode.getStartIndex();
                }
            }
        }

        this._handleChildrenForExprTree(children, curNodeType, newNode, hasFunction, getDefinedNameName, getTable);

        return newNode;
    }

    private _handleChildrenForExprTree(children: (string | LexerNode)[], curNodeType: NewExcelFunctionNodeType, newNode: IExprTreeNode, hasFunction: (functionToken: IFunctionNames) => boolean, getDefinedNameName: (unitId: string, name: string) => Nullable<IDefinedNamesServiceParam>, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>) {
        for (let i = 0; i < children.length; i++) {
            let item = children[i];
            if (!(item instanceof LexerNode)) {
                const childNode = this._handleTextNodeForExprTree(item, getDefinedNameName, getTable);
                childNode && newNode.children.push(childNode);
                continue;
            }

            const itemChildren = item.getChildren();
            if (itemChildren.length === 1 && !(itemChildren[0] instanceof LexerNode)) {
                const itemChild = itemChildren[0];
                if (!getDefinedNameName(this._currentUnitId, itemChild) && !this._getTableNameFromStructuredRef(itemChild, getTable) && !isReferenceString(itemChild)) {
                    continue;
                }
            }

            if (curNodeType === NewExcelFunctionNodeType.COLON) {
                const refNode = itemChildren[0];
                if (refNode instanceof LexerNode) {
                    const refString = refNode.getToken().trim();
                    if (isReferenceString(refString)) {
                        continue;
                    }
                    item = refNode;
                }
            }

            const childNode = this._generateExprTree(item, hasFunction, getDefinedNameName, getTable);

            childNode && newNode.children.push(childNode);
        }
    }

    private _checkColonNodeForExprTree(item: LexerNode) {
        const itemChildren = item.getChildren();
        if (itemChildren.length < 2) {
            return false;
        }

        const firstChild = itemChildren[0];
        const secondChild = itemChildren[1];
        if (!(firstChild instanceof LexerNode) || !(secondChild instanceof LexerNode)) {
            return false;
        }
        const firstGrandChild = firstChild.getChildren()[0];
        const secondGrandChild = secondChild.getChildren()[0];

        if (!(firstGrandChild instanceof LexerNode) || !(secondGrandChild instanceof LexerNode)) {
            return false;
        }

        const firstChildToken = firstGrandChild.getToken().trim();
        const secondChildToken = secondGrandChild.getToken().trim();

        if (isReferenceString(`${firstChildToken}${matchToken.COLON}${secondChildToken}`)) {
            return true;
        }
        return false;
    }

    private _handleTextNodeForExprTree(item: string, getDefinedNameName: (unitId: string, name: string) => Nullable<IDefinedNamesServiceParam>, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>) {
        const itemTrim = item.trim();
        if ((itemTrim.startsWith('{') && itemTrim.endsWith('}'))
            || getDefinedNameName(this._currentUnitId, itemTrim)
            || this._getTableNameFromStructuredRef(itemTrim, getTable)
            || isReferenceString(itemTrim)) {
            const childNode: IExprTreeNode = {
                value: itemTrim,
                children: [],
                startIndex: -1,
            };
            return childNode;
        }

        return null;
    }

    private _getTableNameFromStructuredRef(token: string, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>) {
        const { tableName } = splitTableStructuredRef(token);
        const isExplicitStructuredReference = token.includes('[') && (
            regexTestReferenceTableAllColumn(token)
            || regexTestReferenceTableSingleColumn(token)
            || regexTestReferenceTableMultipleColumn(token)
            || regexTestReferenceTableTitleOnlyAnyHash(token)
        );
        if (getTable(this._currentUnitId, tableName) || isExplicitStructuredReference) {
            return tableName;
        }
        return null;
    }

    private _handleLambdaForExprTree(firstChild: LexerNode, newNode: IExprTreeNode, hasFunction: (functionToken: IFunctionNames) => boolean, getDefinedNameName: (unitId: string, name: string) => Nullable<IDefinedNamesServiceParam>, getTable: (unitId: string, tableName: string) => Nullable<ISuperTable>) {
        const firstGrandchildren = firstChild.getChildren();

        for (let i = 0; i < firstGrandchildren.length; i++) {
            const item = firstGrandchildren[i];
            if (!(item instanceof LexerNode)) {
                continue;
            }

            const itemChildren = item.getChildren();
            if (itemChildren.length === 1 && !(itemChildren[0] instanceof LexerNode)) {
                continue;
            }

            const childNode = this._generateExprTree(item, hasFunction, getDefinedNameName, getTable);
            childNode && newNode.children.push(childNode);
        }
    }

    private _getCurNodeTypeForExprTree(lexerNode: LexerNode) {
        const token = lexerNode.getToken();
        const tokenTrim = token.trim();
        const tokenTrimUpper = tokenTrim.toUpperCase();
        let curNodeType = NewExcelFunctionNodeType.NORMAL;
        if (token === DEFAULT_TOKEN_TYPE_ROOT) {
            curNodeType = NewExcelFunctionNodeType.ROOT;
        } else if (token === DEFAULT_TOKEN_TYPE_PARAMETER) {
            curNodeType = NewExcelFunctionNodeType.PARAMETER;
        } else if (token === DEFAULT_TOKEN_TYPE_LAMBDA_PARAMETER) {
            curNodeType = NewExcelFunctionNodeType.LAMBDA_PARAMETER;
        } else if (tokenTrimUpper === DEFAULT_TOKEN_LAMBDA_FUNCTION_NAME) {
            curNodeType = NewExcelFunctionNodeType.LAMBDA;
        } else if (tokenTrimUpper === DEFAULT_TOKEN_LET_FUNCTION_NAME) {
            curNodeType = NewExcelFunctionNodeType.LET;
        } else if (tokenTrimUpper === matchToken.COLON) {
            curNodeType = NewExcelFunctionNodeType.COLON;
        } else if (SUFFIX_TOKEN_SET.has(tokenTrimUpper)) {
            curNodeType = NewExcelFunctionNodeType.SUFFIX;
        } else if (tokenTrimUpper === prefixToken.MINUS) {
            // Check if brackets need to be added for minus sign, for example: -(a+b)
            if (this._checkAddBracketForMinus(lexerNode)) {
                curNodeType = NewExcelFunctionNodeType.MINUS;
            }
        } else {
            curNodeType = NewExcelFunctionNodeType.OTHER;
        }

        return curNodeType;
    }
}
