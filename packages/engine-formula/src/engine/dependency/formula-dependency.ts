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

import type { IRange, IUnitRange, Nullable, Workbook } from '@univerjs/core';
import {
    AbsoluteRefType,
    createIdentifier,
    Disposable,
    Inject,
    IUniverInstanceService,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    RANGE_TYPE,
    Rectangle,
    regexp,
    UniverInstanceType,
} from '@univerjs/core';
import type {
    IDirtyUnitDefinedNameMap,
    IFeatureDirtyRangeType,
    IFormulaData,
    IFormulaDataItem,
    IOtherFormulaData,
    IUnitData,
} from '../../basics/common';
import type { IFormulaDirtyData } from '../../services/current-data.service';
import type { IFeatureCalculationManagerParam } from '../../services/feature-calculation-manager.service';
import type { IAllRuntimeData } from '../../services/runtime.service';
import type { BaseAstNode } from '../ast-node/base-ast-node';
import type { PrefixNode } from '../ast-node/prefix-node';
import type { SuffixNode } from '../ast-node/suffix-node';
import type { ICalcNodeRef, ICompressedSharedFormulaPattern, IDynamicResolver } from '../dependency-engine/types';
import type {
    ISharedFormulaAnalysisResult,
    ISharedFormulaCompressionMetrics,
    ISharedFormulaGroupSummary,
    SharedFormulaFallbackReason,
} from '../shared-formula-group-analyzer';
import type { IExecuteAstNodeData } from '../utils/ast-node-tool';
import type { PreCalculateNodeType } from '../utils/node-type';
import type {
    IFormulaDependencyTree,
    IFormulaDependencyTreeFullJson,
    IFormulaDependencyTreeJson,
    IFormulaDependentsAndInRangeResults,
} from './dependency-tree';
import type { IInitialReferencePlan, IPositionRanges } from './reference-reuse';
import { prefixToken, suffixToken } from '../../basics/token';
import { isExcelDatabaseFunction } from '../../functions/database/database-criteria';
import { FUNCTION_NAMES_LOOKUP } from '../../functions/lookup/function-names';
import { Match } from '../../functions/lookup/match';
import { Offset } from '../../functions/lookup/offset';
import { Row } from '../../functions/lookup/row';
import { FUNCTION_NAMES_META } from '../../functions/meta/function-names';
import { Multiply } from '../../functions/meta/multiply';
import { ExcelFormulaResultPlus } from '../../functions/meta/plus';
import { IFormulaCurrentConfigService } from '../../services/current-data.service';
import { IDependencyManagerService } from '../../services/dependency-manager.service';
import { IFeatureCalculationManagerService } from '../../services/feature-calculation-manager.service';
import { IFunctionService } from '../../services/function.service';
import { IOtherFormulaManagerService } from '../../services/other-formula-manager.service';
import { IFormulaRuntimeService } from '../../services/runtime.service';
import { Lexer } from '../analysis/lexer';
import { LexerTreeBuilder } from '../analysis/lexer-tree-builder';
import { AstTreeBuilder } from '../analysis/parser';
import { NodeType } from '../ast-node/node-type';
import { createAddressDependencyResolver } from '../dependency-engine/helpers';
import { Interpreter } from '../interpreter/interpreter';
import { BaseReferenceObject } from '../reference-object/base-reference-object';
import {
    analyzeSharedFormulaGroups,
    createEmptySharedFormulaCompressionMetrics,
} from '../shared-formula-group-analyzer';
import { generateAstNode } from '../utils/generate-ast-node';
import { getAbsoluteRefTypeWitString } from '../utils/reference';
import { FormulaDependencyTree, FormulaDependencyTreeType, FormulaDependencyTreeVirtual } from './dependency-tree';
import { ReferenceContext } from './reference-context';
import {
    createReferencePlan,
    initialReferenceKey,
    isAbsoluteIndirect,
    positionIndex,
    rememberPosition,
} from './reference-reuse';

export function generateRandomDependencyTreeId(dependencyManagerService: IDependencyManagerService): number {
    const idNum = dependencyManagerService.getLastTreeId() || 0;
    return idNum;
}

export interface IFormulaDependencyGenerator {
    setVisibilityDirtyRanges(ranges: IUnitRange[]): void;
    /** Keep structural dirty information available when a calculation is interrupted. */
    finishReferenceContext?(completed: boolean): void;
    recordCalculationRegionRead?(treeId: number, read: boolean): void;
    generate(isCalculateTreeModel?: boolean): Promise<IFormulaDependencyTree[]>;
    getAllDependencyJson(): Promise<IFormulaDependencyTreeJson[]>;
    getCellDependencyJson(unitId: string, sheetId: string, row: number, column: number): Promise<IFormulaDependencyTreeFullJson | undefined>;
    getRangeDependents(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getRangeDependentsAndInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependentsAndInRangeResults>;
}

export const IFormulaDependencyGenerator = createIdentifier<IFormulaDependencyGenerator>('engine-formula.dependency-generator');

interface IFeatureFormulaDirtyDependency {
    node: ICalcNodeRef;
    dirtyRanges: IUnitRange[];
}

interface IFormulaAstNodeLike {
    isForcedCalculateFunction: () => boolean;
    getChildren: () => IFormulaAstNodeLike[];
    hasDefinedName: (name: string) => boolean;
}

const STATIC_REFERENCE_UNSUPPORTED_FUNCTIONS =
    /\b(?:INDIRECT|LOOKUP|ADDRESS|CELL|INFO|FORMULATEXT|RAND|RANDBETWEEN|NOW|TODAY|D(?:AVERAGE|COUNT|COUNTA|GET|MAX|MIN|PRODUCT|STDEV|STDEVP|SUM|VAR|VARP))\s*\(/i;

const COMPUTED_RANGE_ENDPOINT = /\)\s*:|:\s*(?:@\s*)?(?:[A-Za-z_][A-Za-z0-9_.]*\s*)?\(/;

const INDIRECT_CALL = /\bINDIRECT\s*\(/i;

const CONDITIONAL_AGGREGATE_CALL = /\b(?:SUMIF|AVERAGEIF)\s*\(/gi;

const TRIM_REFERENCE = /\b(?:TRIMRANGE|_TRO_LEADING|_TRO_TRAILING|_TRO_ALL)\s*\(|\.:|:\./i;

// A sheet qualifier and its address must be consumed together. Groups 1–3 are
// the quoted name, bare name and first column. Groups 4–6 describe cells;
// group 7 is the end column of a whole-column reference.
const STATIC_REFERENCE_TOKEN = /(?:(?:'((?:[^']|'')+)'|([A-Za-z0-9_][A-Za-z0-9_. ]*))!)?\$?([A-Z]{1,3})(?:\$?([1-9]\d{0,6})(?::\$?([A-Z]{1,3})\$?([1-9]\d{0,6}))?|:\$?([A-Z]{1,3})(?![A-Za-z0-9_.]))/gi;

export const DIGIT_LEADING_SHEET_REFERENCE = /^\d[^!]*!/;

const STATIC_RANGE_CONTINUATION = new RegExp(`^\\s*:\\s*${STATIC_REFERENCE_TOKEN.source}(?![A-Za-z0-9_.!]|\\s*\\()`, 'i');

const STATIC_ROW_METADATA_REFERENCE = /^(?:(?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_. ]*)!)?\$?[1-9]\d*:\$?[1-9]\d*$/;

const IDENTIFIER_TOKEN = /[A-Za-z_][A-Za-z0-9_.]*/g;

const UNQUOTED_SHEET_REFERENCE = /(^|[(,+\-*/^&=<>])(\p{L}[\p{L}\p{N}_]*)(?=!\$?[A-Za-z]{1,3}(?:\$?[1-9]\d{0,6}(?![\w.])|:))/gu;

const BOOLEAN_LITERAL = /^(?:TRUE|FALSE)$/i;

const STATIC_REFERENCE_METADATA_FUNCTIONS = [
    FUNCTION_NAMES_LOOKUP.ROW,
    FUNCTION_NAMES_LOOKUP.ROWS,
    FUNCTION_NAMES_LOOKUP.COLUMN,
    FUNCTION_NAMES_LOOKUP.COLUMNS,
];

const DIRTY_SUPER_TABLE_PATTERN_CACHE = new WeakMap<Record<string, string>, RegExp | null>();

// Function names are ASCII. An expanded sheet name (e.g. Straße → STRASSE)
// would shift every subsequent index into the original formula.
function uppercaseForFunctionScan(formula: string): string {
    const upper = formula.toUpperCase();
    return upper.length === formula.length ? upper : formula.replace(/[a-z]+/g, (word) => word.toUpperCase());
}

// These calls can now bypass AST evaluation, including in shared formulas.
function needsStaticOffsetChecks(args: string[]): boolean {
    return args[3] === '' || args[4] === '' ||
        (args[0]?.includes(':') && args.length < 5) ||
        DIGIT_LEADING_SHEET_REFERENCE.test(args[0]);
}

function hasNonAsciiToken(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        if (value.charCodeAt(i) > 0x7F) {
            return true;
        }
    }
    return false;
}

function getDirtySuperTableReferencePattern(dirtyTableMap: Record<string, string>): RegExp | null {
    let pattern = DIRTY_SUPER_TABLE_PATTERN_CACHE.get(dirtyTableMap);
    if (pattern !== undefined) {
        return pattern;
    }

    const tableNames = Object.keys(dirtyTableMap).filter((tableName) => tableName.length > 0);
    pattern = tableNames.length > 0
        ? regexp.createRegExpFromSafeFragment(`(^|[^A-Za-z0-9_])${regexp.or(...tableNames)}(\\s*\\[|$|[^A-Za-z0-9_])`, 'i')
        : null;
    DIRTY_SUPER_TABLE_PATTERN_CACHE.set(dirtyTableMap, pattern);
    return pattern;
}

function incStaticProfileCounter(name: string) {
    const target = globalThis as typeof globalThis & {
        __UNIVER_PRO_STATIC_DEP_PROFILE_ENABLED__?: boolean;
        __UNIVER_PRO_STATIC_DEP_PROFILE__?: Record<string, number>;
    };

    if (target.__UNIVER_PRO_STATIC_DEP_PROFILE_ENABLED__ !== true) {
        return;
    }

    target.__UNIVER_PRO_STATIC_DEP_PROFILE__ ??= {};
    target.__UNIVER_PRO_STATIC_DEP_PROFILE__[name] = (target.__UNIVER_PRO_STATIC_DEP_PROFILE__[name] ?? 0) + 1;
}

function pushStaticProfileSample(name: string, formula: string) {
    const target = globalThis as typeof globalThis & {
        __UNIVER_PRO_STATIC_DEP_PROFILE_ENABLED__?: boolean;
        __UNIVER_PRO_STATIC_DEP_SAMPLES__?: Record<string, string[]>;
    };

    if (target.__UNIVER_PRO_STATIC_DEP_PROFILE_ENABLED__ !== true) {
        return;
    }

    target.__UNIVER_PRO_STATIC_DEP_SAMPLES__ ??= {};
    target.__UNIVER_PRO_STATIC_DEP_SAMPLES__[name] ??= [];
    if (target.__UNIVER_PRO_STATIC_DEP_SAMPLES__[name].length < 20) {
        target.__UNIVER_PRO_STATIC_DEP_SAMPLES__[name].push(formula);
    }
}

function nowForProfile() {
    return globalThis.performance?.now?.() ?? Date.now();
}

function recordEngineProfileTiming(name: string, durationMs: number) {
    const target = globalThis as typeof globalThis & {
        __UNIVER_PRO_PROFILE_ENABLED__?: boolean;
        __UNIVER_PRO_ENGINE_PROFILE__?: {
            timings?: Record<string, { count: number; totalMs: number; maxMs: number }>;
            counters?: Record<string, number>;
        };
    };

    if (target.__UNIVER_PRO_PROFILE_ENABLED__ !== true) {
        return;
    }

    target.__UNIVER_PRO_ENGINE_PROFILE__ ??= {};
    target.__UNIVER_PRO_ENGINE_PROFILE__.timings ??= {};
    const timing = target.__UNIVER_PRO_ENGINE_PROFILE__.timings[name] ?? {
        count: 0,
        totalMs: 0,
        maxMs: 0,
    };
    timing.count++;
    timing.totalMs += durationMs;
    timing.maxMs = Math.max(timing.maxMs, durationMs);
    target.__UNIVER_PRO_ENGINE_PROFILE__.timings[name] = timing;
}

function recordEngineProfileCounter(name: string, count = 1) {
    const target = globalThis as typeof globalThis & {
        __UNIVER_PRO_PROFILE_ENABLED__?: boolean;
        __UNIVER_PRO_ENGINE_PROFILE__?: {
            timings?: Record<string, { count: number; totalMs: number; maxMs: number }>;
            counters?: Record<string, number>;
        };
    };

    if (target.__UNIVER_PRO_PROFILE_ENABLED__ !== true) {
        return;
    }

    target.__UNIVER_PRO_ENGINE_PROFILE__ ??= {};
    target.__UNIVER_PRO_ENGINE_PROFILE__.counters ??= {};
    target.__UNIVER_PRO_ENGINE_PROFILE__.counters[name] =
        (target.__UNIVER_PRO_ENGINE_PROFILE__.counters[name] ?? 0) + count;
}

async function profileAsync<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const start = nowForProfile();
    try {
        return await fn();
    } finally {
        recordEngineProfileTiming(name, nowForProfile() - start);
    }
}

function profileSync<T>(name: string, fn: () => T): T {
    const start = nowForProfile();
    try {
        return fn();
    } finally {
        recordEngineProfileTiming(name, nowForProfile() - start);
    }
}

interface ICompressedSharedFormulaRegistrationState {
    group: ISharedFormulaGroupSummary;
    mode: 'compressed' | 'expanded';
    patterns?: ICompressedSharedFormulaPattern[];
    fallbackReason?: SharedFormulaFallbackReason;
}

export interface IFormulaCalculationTree {
    unitId: string;
    subUnitId: string;
    formula: string;
    row: number;
    column: number;
    rowCount: number;
    columnCount: number;
    refOffsetX: number;
    refOffsetY: number;
    formulaId: Nullable<string>;
    featureId: Nullable<string>;
    featureDirtyRanges?: IUnitRange[];
    getDirtyData: IFormulaDependencyTree['getDirtyData'];
    hasDynamicDeps: boolean;
    rangeList?: IUnitRange[];
    type?: FormulaDependencyTreeType;
}

export interface IFormulaCalculationNodeData {
    node: BaseAstNode;
    refOffsetX: number;
    refOffsetY: number;
}

export class FormulaDependencyGenerator extends Disposable implements IFormulaDependencyGenerator {
    // Sheet sizes take part in resolving open-ended references (`A:A`, `A1:`), and the AST
    // cache does not invalidate on a resize, so the resolved ranges are only reusable while
    // every sheet keeps the size it had when they were resolved.
    private readonly _referenceContext = new ReferenceContext();

    constructor(
        @IFormulaCurrentConfigService protected readonly _currentConfigService: IFormulaCurrentConfigService,
        @IFormulaRuntimeService protected readonly _runtimeService: IFormulaRuntimeService,
        @IOtherFormulaManagerService protected readonly _otherFormulaManagerService: IOtherFormulaManagerService,
        @IFeatureCalculationManagerService
        protected readonly _featureCalculationManagerService: IFeatureCalculationManagerService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(Interpreter) private readonly _interpreter: Interpreter,
        @Inject(AstTreeBuilder) protected readonly _astTreeBuilder: AstTreeBuilder,
        @Inject(Lexer) protected readonly _lexer: Lexer,
        @IDependencyManagerService protected readonly _dependencyManagerService: IDependencyManagerService,
        @Inject(LexerTreeBuilder) protected readonly _lexerTreeBuilder: LexerTreeBuilder,
        @IFunctionService private readonly _functionService: IFunctionService
    ) {
        super();

        this._initUnitDispose();
    }

    private _initUnitDispose() {
        this.disposeWithMe(
            this._univerInstanceService.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((workbook) => {
                this._disposeByUnitId(workbook.getUnitId());
            })
        );
    }

    private _disposeByUnitId(unitId: string) {
        this._astTreeBuilder.cacheService.clearUnit(unitId);
        this._dependencyManagerService.clearFormulaDependency(unitId);
        this._dependencyManagerService.clearFeatureFormulaDependency(unitId);
        this._dependencyManagerService.clearOtherFormulaDependency(unitId);
        this._clearCalculationTreeCache(unitId);
    }

    protected _getTreeNode(tree: Pick<IFormulaDependencyTree, 'unitId' | 'subUnitId' | 'formula' | 'row' | 'column' | 'refOffsetX' | 'refOffsetY'>) {
        return generateAstNode(
            tree.unitId,
            tree.formula,
            this._lexer,
            this._astTreeBuilder,
            this._currentConfigService,
            tree.subUnitId,
            tree.column - tree.refOffsetX,
            tree.row - tree.refOffsetY
        );
    }

    /**
     * TODO @DR-Univer: The next step will be to try changing the incoming dirtyRanges to an array, thus avoiding conversion.
     * @param dirtyRanges
     * @returns
     */
    protected _convertDirtyRangesToUnitRange(dirtyRanges: IFeatureDirtyRangeType) {
        const unitRange: IUnitRange[] = [];
        for (const unitId in dirtyRanges) {
            const unitMap = dirtyRanges[unitId];
            for (const subUnitId in unitMap) {
                const ranges = unitMap[subUnitId];
                for (const range of ranges) {
                    unitRange.push({
                        unitId,
                        sheetId: subUnitId,
                        range,
                    });
                }
            }
        }
        return unitRange;
    }

    finishReferenceContext(completed: boolean): void {
        this._referenceContext.finish(completed);
    }

    protected _updateReferenceContext(unitData: IUnitData): boolean {
        return this._referenceContext.update(unitData, (unitId) => this._currentConfigService.getSheetsInfo?.(unitId));
    }

    protected _isReferenceContextAffected(tree: Pick<IFormulaDependencyTree, 'unitId' | 'subUnitId' | 'formula' | 'row' | 'column' | 'rowCount' | 'columnCount' | 'refOffsetX' | 'refOffsetY'>, node?: BaseAstNode): boolean {
        if (this._referenceContext.isSheetSizeChanged(tree.unitId, tree.subUnitId)) {
            const arrayRange = this._currentConfigService.getArrayFormulaRange()?.[tree.unitId]?.[tree.subUnitId]?.[tree.row]?.[tree.column];
            const cell = this._currentConfigService.getUnitData()[tree.unitId]?.[tree.subUnitId]?.cellData.getValue(tree.row, tree.column);
            if (arrayRange || cell?.v === '#SPILL!' || cell?.v === '#REF!') {
                return true;
            }
        }
        this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);
        return this._referenceContext.isAffected(node ?? this._getTreeNode(tree), tree.unitId, tree.subUnitId, tree.refOffsetX, tree.refOffsetY);
    }

    protected _getFirstCellOfRange(ranges: IRange[]) {
        const range = ranges[0];
        return {
            firstRow: range.startRow,
            firstColumn: range.startColumn,
        };
    }

    protected _createVirtualFDtree(tree: FormulaDependencyTree, formulaDataItem: IFormulaDataItem) {
        const { x = 0, y = 0 } = formulaDataItem;
        const virtual = new FormulaDependencyTreeVirtual();
        virtual.treeId = generateRandomDependencyTreeId(this._dependencyManagerService);
        virtual.refTree = tree;
        virtual.refOffsetX = x;
        virtual.refOffsetY = y;

        return virtual;
    }

    private _isPreCalculateNode(node: BaseAstNode) {
        if (node.nodeType === NodeType.UNION) {
            return true;
        }

        if (node.nodeType === NodeType.PREFIX && (node as PrefixNode).getToken() === prefixToken.AT) {
            return true;
        }

        if (node.nodeType === NodeType.SUFFIX && (node as SuffixNode).getToken() === suffixToken.POUND) {
            return true;
        }

        return false;
    }

    private _isStaticReference(node: BaseAstNode): boolean {
        return node.nodeType === NodeType.REFERENCE || (
            node.nodeType === NodeType.UNION && node.getChildren().every((child) => this._isStaticReference(child))
        );
    }

    private _nodeTraversalRef(node: BaseAstNode, result: PreCalculateNodeType[]) {
        const children = node.getChildren();
        const childrenCount = children.length;
        const token = node.getToken();
        const readsReferenceMetadata = node.nodeType === NodeType.FUNCTION && (
            token === FUNCTION_NAMES_LOOKUP.ROW || token === FUNCTION_NAMES_LOOKUP.ROWS ||
            token === FUNCTION_NAMES_LOOKUP.COLUMN || token === FUNCTION_NAMES_LOOKUP.COLUMNS
        );
        const isOffset = node.nodeType === NodeType.FUNCTION && token === FUNCTION_NAMES_LOOKUP.OFFSET;
        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            // Static references only supply coordinates or dimensions to these functions.
            // Expressions and dynamic references can still read cell values while evaluating their arguments.
            if ((readsReferenceMetadata || (isOffset && i === 0)) && this._isStaticReference(item)) {
                continue;
            }
            if (this._isPreCalculateNode(item)) {
                result.push(item as PreCalculateNodeType);
                if (item.nodeType === NodeType.UNION) {
                    for (const unionChildItem of item.getChildren()) {
                        if (!this._isStaticReference(unionChildItem)) {
                            this._nodeTraversalRef(unionChildItem, result);
                        }
                    }
                }
                continue;
            } else if (item.nodeType === NodeType.REFERENCE) {
                result.push(item as PreCalculateNodeType);
            }
            this._nodeTraversalRef(item, result);
        }
    }

    private _nodeTraversalReferenceFunction(node: BaseAstNode, result: BaseAstNode[]) {
        const children = node.getChildren();
        const childrenCount = children.length;
        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            if (item.isAddress()) {
                result.push(item);
                continue;
            }
            this._nodeTraversalReferenceFunction(item, result);
        }
    }

    private async _executeNode(node: BaseAstNode, refOffsetX = 0, refOffsetY = 0): Promise<BaseReferenceObject | null> {
        const nodeData = {
            node,
            refOffsetX,
            refOffsetY,
        };
        const value = this._interpreter.checkAsyncNode(node)
            ? await this._interpreter.executeAsync(nodeData)
            : this._interpreter.execute(nodeData);

        return value instanceof BaseReferenceObject ? value : null;
    }

    /**
     * Calculate the range required for collection in advance,
     * including references and location functions (such as OFFSET, INDIRECT, INDEX, etc.).
     * @param node
     */
    protected async _getRangeListByNode(nodeData: IExecuteAstNodeData): Promise<IUnitRange[]> {
        // ref function in offset indirect INDEX
        const preCalculateNodeList: PreCalculateNodeType[] = [];

        const refOffsetX = nodeData.refOffsetX;
        const refOffsetY = nodeData.refOffsetY;
        const node = nodeData.node;

        if (node == null) {
            return [];
        }

        this._nodeTraversalRef(node, preCalculateNodeList);
        const rangeList: IUnitRange[] = [];

        for (let i = 0, len = preCalculateNodeList.length; i < len; i++) {
            const node = preCalculateNodeList[i];

            const value = await this._executeNode(node, refOffsetX, refOffsetY);

            if (value != null) {
                rangeList.push(...value.toUnitRanges());
            } else if (node.nodeType === NodeType.PREFIX) {
                const intersectionRanges = (node as PrefixNode).getReferenceRanges();
                // A projected cell alone cannot describe a dynamic address. Its
                // runtime target is tracked separately, but its selectors must
                // still invalidate the formula when their inputs change.
                if (intersectionRanges && this._getAddressFunctionNodeList(node).length === 0) {
                    rangeList.push(...intersectionRanges);
                } else {
                    rangeList.push(...await this._getRangeListByNode({ node, refOffsetX, refOffsetY }));
                }
            } else if (node.nodeType === NodeType.SUFFIX && node.getToken() === suffixToken.POUND) {
                // A missing spill anchor can become a formula on a later edit.
                rangeList.push(...await this._getRangeListByNode({ node, refOffsetX, refOffsetY }));
            }

            node.setValue(null);
        }

        return rangeList;
    }

    protected _getAddressFunctionNodeList(node: Nullable<BaseAstNode>) {
        const referenceFunctionList: BaseAstNode[] = [];

        if (node == null) {
            return [];
        }

        this._nodeTraversalReferenceFunction(node, referenceFunctionList);

        return referenceFunctionList;
    }

    /**
     * Calculate the range required for collection in advance,
     * including references and location functions (such as OFFSET, INDIRECT, INDEX, etc.).
     * @param node
     */
    protected async _getRangeListByFunctionRefNode(referenceFunctionList: BaseAstNode[], refOffsetX: number, refOffsetY: number) {
        const rangeList: IUnitRange[] = [];

        for (let i = 0, len = referenceFunctionList.length; i < len; i++) {
            const node = referenceFunctionList[i];
            const address = node.resolveAddressDependencyReferences((argument) => this._executeNode(argument, refOffsetX, refOffsetY));
            if (address) {
                for (const reference of await address) {
                    rangeList.push(...reference.toUnitRanges());
                }
                continue;
            }
            const value = await this._executeNode(node, refOffsetX, refOffsetY);

            const dependencies = node.getAddressDependencyReferences();
            if (dependencies) {
                for (const reference of dependencies) {
                    rangeList.push(...reference.toUnitRanges());
                }
            } else if (value != null) {
                rangeList.push(...value.toUnitRanges());
            }

            node.setValue(null);
        }

        return rangeList;
    }

    private readonly _featureFormulaDirtyDependencies: IFeatureFormulaDirtyDependency[] = [];

    private readonly _calculationTreeCache = new Map<number, IFormulaCalculationTree>();

    private _calculationNodeDataCache = new Map<number, IFormulaCalculationNodeData>();

    private readonly _forcedRecalculationNodeIndices = new Set<number>();

    private _sharedFormulaCompressionMetrics = createEmptySharedFormulaCompressionMetrics();

    private _cacheDependencyTreeModelRangeList = false;

    private _referenceContextChanged = false;
    private _visibilityDirtyRanges?: IUnitRange[];

    setVisibilityDirtyRanges(ranges: IUnitRange[]) {
        this._visibilityDirtyRanges = ranges;
    }

    override dispose(): void {
        super.dispose();
        this._calculationTreeCache.clear();
        this._calculationNodeDataCache = new Map();
        this._featureFormulaDirtyDependencies.length = 0;
        this._forcedRecalculationNodeIndices.clear();
        this._sharedFormulaCompressionMetrics = createEmptySharedFormulaCompressionMetrics();
    }

    recordCalculationRegionRead(index: number, read: boolean): void {
        this._dependencyManagerService.recordCalculationRegionRead(index, read);
    }

    clearCalculatedDirty(nodeIndices: number[]) {
        this._dependencyManagerService.clearCalculatedDirty(nodeIndices);
    }

    clearCachedCalculationNodeData() {
        this._calculationNodeDataCache = new Map();
    }

    clearCachedCalculationTree() {
        this._calculationTreeCache.clear();
    }

    getCachedCalculationNodeData(nodeIndex: number) {
        return this._calculationNodeDataCache.get(nodeIndex);
    }

    getCalculationOrder(circularOnly = false) {
        return this._dependencyManagerService.getCalculationOrder({
            circularOnly,
            detectCycles: true,
        });
    }

    /**
     * Order only the unblocked members, keeping the original graph intact.
     * @internal
     */
    orderCycleRemainder<T>(pending: ReadonlyMap<number, T>): T[] {
        const counts = new Map<number, number>();
        const ready: number[] = [];
        for (const index of pending.keys()) {
            let count = 0;
            this._dependencyManagerService.forEachPrecedentNodeByIndex(index, (precedent) => {
                if (pending.has(precedent)) {
                    count++;
                }
            });
            counts.set(index, count);
            if (count === 0) {
                ready.push(index);
            }
        }

        // Reuse the reverse index instead of copying every edge of a large group.
        for (const index of ready) {
            this._dependencyManagerService.forEachDependentNodeByIndex(index, (dependent) => {
                const count = counts.get(dependent);
                if (count == null) {
                    return;
                }
                counts.set(dependent, count - 1);
                if (count === 1) {
                    ready.push(dependent);
                }
            });
        }
        return ready.map((index) => pending.get(index)!);
    }

    getSharedFormulaCompressionMetrics(): ISharedFormulaCompressionMetrics {
        return this._sharedFormulaCompressionMetrics;
    }

    hasDynamicDepsByIndex(nodeIndex: number) {
        return this._dependencyManagerService.hasDynamicDepsByIndex(nodeIndex);
    }

    refreshDynamicDepsByIndex(nodeIndex: number, resolver: IDynamicResolver) {
        return this._dependencyManagerService.refreshDynamicDepsByIndex(nodeIndex, resolver);
    }

    hasUncalculatedDirtyPrecedentByIndex(
        nodeIndex: number,
        calculatedNodeIndices: ReadonlySet<number>
    ) {
        return this._dependencyManagerService
            .hasUncalculatedDirtyPrecedentByIndex(nodeIndex, calculatedNodeIndices);
    }

    private async _prepareDependencyQuery(): Promise<void> {
        this._featureFormulaDirtyDependencies.length = 0;

        const formulaData = this._currentConfigService.getFormulaData();
        const sharedFormulaAnalysis = analyzeSharedFormulaGroups(formulaData);
        this._sharedFormulaCompressionMetrics = sharedFormulaAnalysis.metrics;

        const otherFormulaData = this._otherFormulaManagerService.getOtherFormulaData();
        const unitData = this._currentConfigService.getUnitData();

        this._cacheDependencyTreeModelRangeList = true;
        try {
            await this._generateTreeListPro(formulaData, otherFormulaData, unitData, sharedFormulaAnalysis);
        } finally {
            this._cacheDependencyTreeModelRangeList = false;
            this._featureFormulaDirtyDependencies.length = 0;
        }
    }

    async getAllDependencyJson(): Promise<IFormulaDependencyTreeJson[]> {
        await this._prepareDependencyQuery();
        return this._getAllDependencyJsonPro(this._calculationTreeCache);
    }

    async getCellDependencyJson(unitId: string, sheetId: string, row: number, column: number) {
        await this._prepareDependencyQuery();
        const manager = this._dependencyManagerService;
        const index = manager.getFormulaDependency(unitId, sheetId, row, column);
        if (index === undefined) {
            return undefined;
        }
        const cache = this._calculationTreeCache;
        const [cell] = this._getAllDependencyJsonPro(cache, [index]);
        if (!cell) {
            return undefined;
        }
        return {
            ...cell,
            children: this._getAllDependencyJsonPro(cache, cell.children),
            parents: this._getAllDependencyJsonPro(cache, cell.parents),
        };
    }

    async getRangeDependents(ranges: IUnitRange[]) {
        await this._prepareDependencyQuery();
        return this._queryRanges(ranges, true, false).dependents;
    }

    async getInRangeFormulas(ranges: IUnitRange[]) {
        await this._prepareDependencyQuery();
        return this._queryRanges(ranges, false, true).inRanges;
    }

    async getRangeDependentsAndInRangeFormulas(ranges: IUnitRange[]) {
        await this._prepareDependencyQuery();
        return this._queryRanges(ranges, true, true);
    }

    private _queryRanges(ranges: IUnitRange[], includeDependents: boolean, includeInRanges: boolean) {
        const cache = this._calculationTreeCache;
        const dependents = new Set<number>();
        const inRanges = new Set<number>();
        const manager = this._dependencyManagerService;
        for (const { unitId, sheetId, range } of ranges) {
            // Whole rows and columns use NaN for the unspecified coordinates in the public API.
            const bounded = {
                unitId,
                sheetId,
                range: {
                    startRow: Number.isFinite(range.startRow) ? range.startRow : 0,
                    endRow: Number.isFinite(range.endRow) ? range.endRow : MAX_ROW_COUNT - 1,
                    startColumn: Number.isFinite(range.startColumn) ? range.startColumn : 0,
                    endColumn: Number.isFinite(range.endColumn) ? range.endColumn : MAX_COLUMN_COUNT - 1,
                },
            };
            if (includeDependents) {
                manager.forEachRangeDependent(bounded, (id) => dependents.add(id));
            }
            if (includeInRanges) {
                manager.forEachFormulaInRange(bounded, (id) => inRanges.add(id));
            }
        }
        return {
            dependents: this._getAllDependencyJsonPro(cache, dependents),
            inRanges: this._getAllDependencyJsonPro(cache, inRanges),
        };
    }

    async generatePro(isCalculateTreeModel = false, circularOnly = false, collectRanges = isCalculateTreeModel) {
        this._featureFormulaDirtyDependencies.length = 0;
        const formulaData = this._currentConfigService.getFormulaData();
        const sharedFormulaAnalysis = profileSync('dependency.analyzeSharedFormulaGroups', () => analyzeSharedFormulaGroups(formulaData));
        this._sharedFormulaCompressionMetrics = sharedFormulaAnalysis.metrics;
        recordEngineProfileCounter('dependency.formulaNodes', sharedFormulaAnalysis.metrics.totalFormulaNodes);
        recordEngineProfileCounter('dependency.sharedFormulaGroups', sharedFormulaAnalysis.groups.length);

        const otherFormulaData = this._otherFormulaManagerService.getOtherFormulaData();

        const clearDependencyTreeCache = this._currentConfigService.getClearDependencyTreeCache();

        const dependencyManagerService = this._dependencyManagerService;

        if (clearDependencyTreeCache != null) {
            Object.keys(clearDependencyTreeCache).forEach((unitId) => {
                if (unitId == null) {
                    return;
                }
                Object.keys(clearDependencyTreeCache[unitId]!).forEach((subUnitId) => {
                    if (subUnitId == null) {
                        return;
                    }

                    dependencyManagerService.clearOtherFormulaDependency(unitId, subUnitId);
                    dependencyManagerService.clearFeatureFormulaDependency(unitId, subUnitId);
                    dependencyManagerService.clearFormulaDependency(unitId, subUnitId);
                    this._clearCalculationTreeCache(unitId, subUnitId);
                });
            });
        }

        const unitData = this._currentConfigService.getUnitData();

        this._cacheDependencyTreeModelRangeList = collectRanges ||
            (this._visibilityDirtyRanges !== undefined && this._currentConfigService.getDirtyRanges().length === 0);
        try {
            await profileAsync('dependency.generateTreeList', () => this._generateTreeListPro(
                formulaData,
                otherFormulaData,
                unitData,
                sharedFormulaAnalysis
            ));
        } finally {
            this._cacheDependencyTreeModelRangeList = false;
        }

        await profileAsync('dependency.markDirtyDependencies', () => this._markDirtyDependenciesPro());

        this._featureFormulaDirtyDependencies.length = 0;

        profileSync('dependency.clearArrayObjectCache', () => this._runtimeService.clearArrayObjectCache());

        const calculationOrderResult = profileSync('dependency.getCalculationOrder', () => dependencyManagerService.getCalculationOrder({
            circularOnly,
            detectCycles: true,
        }));

        const dependencyTree = this._calculationTreeCache;
        if (calculationOrderResult.hasCycle && !this._shouldCacheCellFormulaNodes()) {
            for (const forest of calculationOrderResult.calculationForest) {
                for (const item of forest.plan) {
                    if (item.type === 'cycle') {
                        this._completeCachedCycle(item.nodeIndices, formulaData, unitData);
                    }
                }
            }
        }

        if (isCalculateTreeModel) {
            this._runtimeService.setDependencyTreeModelData(this._getAllDependencyJsonPro(dependencyTree));
        }

        return {
            calculationOrderResult,
            dependencyTree,
        };
    }

    // A warm open may only retain the volatile member. Recover the other
    // members of that cycle without materializing the rest of the workbook.
    private _completeCachedCycle(indices: readonly number[], formulas: IFormulaData, unitData: IUnitData) {
        if (!indices.some((index) => this._forcedRecalculationNodeIndices.has(index))) {
            return;
        }
        for (const index of indices) {
            if (this._calculationTreeCache.has(index)) {
                continue;
            }
            const cell = this._dependencyManagerService.getFormulaCellByIndex(index);
            if (!cell) {
                continue;
            }
            const { unitId, sheetId, row, col } = cell;
            const sheet = formulas[unitId]?.[sheetId];
            const entry = sheet?.[row]?.[col];
            if (!entry) {
                continue;
            }
            const { x = 0, y = 0 } = entry;
            const anchor = entry.si == null ? entry : sheet?.[row - y]?.[col - x];
            if (!anchor?.f || anchor.si !== entry.si) {
                continue;
            }
            const tree = this._createFDtree(unitId, sheetId, row, col, unitData, anchor);
            tree.refOffsetX = x;
            tree.refOffsetY = y;
            this._cacheCalculationTree(index, tree, false, this._dependencyManagerService.hasDynamicDepsByIndex(index));
        }
    }

    /**
     * Generate nodes for the dependency tree, where each node contains all the reference data ranges included in each formula.
     * @param formulaData
     */
    private async _generateTreeListPro(
        formulaData: IFormulaData,
        otherFormulaData: IOtherFormulaData,
        unitData: IUnitData,
        sharedFormulaAnalysis: ISharedFormulaAnalysisResult
    ) {
        this._referenceContextChanged = this._updateReferenceContext(unitData);
        if (this._referenceContextChanged) {
            // Rebind references in place: stable formula cells retain their graph nodes.
            this._forcedRecalculationNodeIndices.clear();
        }

        const formulaDataKeys = Object.keys(formulaData);

        const otherFormulaDataKeys = Object.keys(otherFormulaData);

        // Recalculation can only be triggered after clearing the cache. For example, if a calculation error is reported for a non-existent formula and a custom formula is registered later, all formulas need to be calculated forcibly.
        this._registerFeatureFormulasPro();

        this._dependencyManagerService.reserveFormulaDependencyCapacity(
            Math.max(16, sharedFormulaAnalysis.metrics.totalFormulaNodes),
            Math.max(16, Math.ceil(sharedFormulaAnalysis.metrics.totalFormulaNodes / 2))
        );

        await this._registerFormulasPro(formulaDataKeys, formulaData, unitData, sharedFormulaAnalysis);

        await this._registerOtherFormulasPro(otherFormulaData, otherFormulaDataKeys);
    }

    private _registerFeatureFormulasPro() {
        /**
         * Register the external application relying on 'ref' into the formula system,
         * which can determine the execution timing of the external application
         * registration Executor based on the dependency relationship.
         */
        const featureMap = this._featureCalculationManagerService.getReferenceExecutorMap();
        const registrations: Array<{ featureId: string; params: IFeatureCalculationManagerParam }> = [];
        featureMap.forEach((subUnitMap, _) => {
            subUnitMap.forEach((featureMap, _) => {
                featureMap.forEach((params, featureId) => {
                    const treeId = this._dependencyManagerService.getFeatureFormulaDependency(params.unitId, params.subUnitId, featureId);
                    this._getFeatureFormulaTreePro(featureId, treeId, params);
                    registrations.push({ featureId, params });
                });
            });
        });
        // Bind feature-to-feature edges after collecting every output, regardless of registration order.
        for (const { featureId, params } of registrations) {
            const ownNode = this._dependencyManagerService.getFeatureFormulaDependencyNodePro(params.unitId, params.subUnitId, featureId);
            const nodes = this._getFeatureFormulaDependencyNodes(params.dependencyRanges)
                .filter((node) => node.id !== ownNode.id);
            this._dependencyManagerService.addFeatureFormulaDependency(
                params.unitId,
                params.subUnitId,
                featureId,
                { rangeList: params.dependencyRanges },
                nodes
            );
        }
    }

    private _getFeatureFormulaTreePro(featureId: string, treeId: Nullable<number>, params: IFeatureCalculationManagerParam) {
        const { unitId, subUnitId, dependencyRanges, getDirtyData } = params;
        const treeIdNum = treeId || generateRandomDependencyTreeId(this._dependencyManagerService);
        const FDtree = new FormulaDependencyTree(treeIdNum);

        // FDtree.unitId = unitId;
        // FDtree.subUnitId = subUnitId;

        FDtree.unitId = unitId;
        FDtree.subUnitId = subUnitId;
        // Tree ranges are cleared after selection; preserve the feature's registered inputs.
        FDtree.rangeList = [...dependencyRanges];
        FDtree.getDirtyData = getDirtyData;

        const allDependency = getDirtyData(this._currentConfigService.getDirtyData(true) as IFormulaDirtyData, this._runtimeService.getAllRuntimeData() as IAllRuntimeData);
        const dirtyRanges = this._convertDirtyRangesToUnitRange(allDependency.dirtyRanges);

        FDtree.featureDirtyRanges = dirtyRanges;

        FDtree.featureId = featureId;

        FDtree.type = FormulaDependencyTreeType.FEATURE_FORMULA;

        // FDtree.rangeList = dependencyRanges;

        let nodeIndex = this._dependencyManagerService.getFeatureFormulaDependency(params.unitId, params.subUnitId, featureId);
        let returnIndex: number | undefined;
        if (nodeIndex === undefined || this._referenceContextChanged) {
            nodeIndex = this._dependencyManagerService.addFeatureFormulaDependency(unitId, subUnitId, featureId, FDtree);
            returnIndex = nodeIndex;
        }

        if (dirtyRanges.length > 0) {
            this._featureFormulaDirtyDependencies.push({
                node: this._dependencyManagerService.getFeatureFormulaDependencyNodePro(unitId, subUnitId, featureId),
                dirtyRanges,
            });
        }

        if (this._referenceContextChanged) {
            this._dependencyManagerService.markIndicesChanged([nodeIndex]);
        }

        this._cacheCalculationTree(nodeIndex, FDtree);
        this._releaseDependencyTree(FDtree);

        return returnIndex;
    }

    // eslint-disable-next-line max-lines-per-function
    private async _registerOtherFormulasPro(otherFormulaData: IOtherFormulaData, otherFormulaDataKeys: string[]) {
        /**
         * Register formulas in doc, slide, and other types of applications.
         */
        for (const unitId of otherFormulaDataKeys) {
            const subComponentData = otherFormulaData[unitId];
            if (subComponentData == null) {
                continue;
            }
            const subComponentKeys = Object.keys(subComponentData);
            for (const subUnitId of subComponentKeys) {
                const subFormulaData = subComponentData[subUnitId];
                if (subFormulaData == null) {
                    continue;
                }

                const sheetSize = this._currentConfigService.getSheetRowColumnCount(unitId, subUnitId);
                // A non-sheet other formula uses one virtual result slot at (0, 0).
                const rowCount = sheetSize.rowCount > 0 ? sheetSize.rowCount : 1;
                const columnCount = sheetSize.columnCount > 0 ? sheetSize.columnCount : 1;

                const subFormulaDataKeys = Object.keys(subFormulaData);
                for (const subFormulaDataId of subFormulaDataKeys) {
                    const formulaDataItem = subFormulaData[subFormulaDataId];
                    const { f: formulaString, ranges } = formulaDataItem;
                    const { firstRow, firstColumn } = this._getFirstCellOfRange(ranges);
                    const firstTreeId = generateRandomDependencyTreeId(this._dependencyManagerService);
                    const firstFDtree = new FormulaDependencyTree(firstTreeId);
                    // ROW/COLUMN use sheet coordinates, while results are keyed by range offsets.
                    if (sheetSize.rowCount > 0 && sheetSize.columnCount > 0) {
                        firstFDtree.row = firstRow;
                        firstFDtree.column = firstColumn;
                        firstFDtree.rowCount = rowCount;
                        firstFDtree.columnCount = columnCount;
                    }

                    for (let i = 0; i < ranges.length; i++) {
                        const range = ranges[i];
                        const { startRow, startColumn } = range;
                        let { endRow, endColumn } = range;
                        endRow = Math.min(endRow, rowCount - 1);
                        endColumn = Math.min(endColumn, columnCount - 1);
                        for (let r = startRow; r <= endRow; r++) {
                            for (let c = startColumn; c <= endColumn; c++) {
                                const x = c - firstColumn;
                                const y = r - firstRow;

                                if (x === 0 && y === 0) {
                                    firstFDtree.formula = formulaString;
                                    firstFDtree.unitId = unitId;
                                    firstFDtree.subUnitId = subUnitId;
                                    firstFDtree.formulaId = subFormulaDataId;
                                    firstFDtree.type = FormulaDependencyTreeType.OTHER_FORMULA;

                                    if (!firstFDtree.node) {
                                        await this._initialAstNodeAndRanges(firstFDtree);
                                    }

                                    const featureNodes = this._getFeatureFormulaDependencyNodes(firstFDtree.rangeList);

                                    // External references can become available after this node was cached.
                                    // Replace its precedents with the ranges resolved for this calculation.
                                    const nodeIndex = this._dependencyManagerService.addOtherFormulaDependency(
                                        unitId,
                                        subUnitId,
                                        subFormulaDataId,
                                        firstFDtree,
                                        featureNodes
                                    );

                                    this._cacheCalculationTree(nodeIndex, firstFDtree);
                                    this._syncForcedRecalculationNodeIndex(nodeIndex, firstFDtree);
                                    // this._dependencyManagerService.addFormulaDependencyByDefinedName(firstFDtree);
                                    continue;
                                }

                                const virtual = new FormulaDependencyTreeVirtual();
                                virtual.treeId = generateRandomDependencyTreeId(this._dependencyManagerService);

                                virtual.refTree = firstFDtree;
                                virtual.addressFunctionNodes = firstFDtree.addressFunctionNodes;
                                virtual.refOffsetX = x;
                                virtual.refOffsetY = y;
                                virtual.type = FormulaDependencyTreeType.OTHER_FORMULA;

                                const featureNodes = this._getFeatureFormulaDependencyNodes(virtual.rangeList);

                                const nodeIndex = this._dependencyManagerService.addOtherFormulaDependency(
                                    unitId,
                                    subUnitId,
                                    subFormulaDataId,
                                    virtual,
                                    featureNodes
                                );
                                // this._dependencyManagerService.addFormulaDependencyByDefinedName(virtual);
                                this._cacheCalculationTree(nodeIndex, virtual);
                                this._syncForcedRecalculationNodeIndex(nodeIndex, virtual);
                                this._releaseDependencyTree(virtual);
                            }
                        }
                    }

                    this._releaseDependencyTree(firstFDtree);
                }
            }
        }
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    private async _registerFormulasPro(
        formulaDataKeys: string[],
        formulaData: IFormulaData,
        unitData: IUnitData,
        sharedFormulaAnalysis: ISharedFormulaAnalysisResult = analyzeSharedFormulaGroups(formulaData)
    ) {
        /**
         * Register formulas in the sheet.
         */
        const sharedGroupById = this._createSharedFormulaGroupMap(sharedFormulaAnalysis.groups);
        const dependencyManager = this._dependencyManagerService;
        const cacheCellFormulaNodes = this._shouldCacheCellFormulaNodes();
        const shouldEagerCacheCalculationTrees = cacheCellFormulaNodes ||
            this._hasAnyDirtyMapValue(this._currentConfigService.getDirtyUnitOtherFormulaMap());
        recordEngineProfileCounter(
            shouldEagerCacheCalculationTrees
                ? 'dependency.eagerCalculationTreeCache.enabled'
                : 'dependency.eagerCalculationTreeCache.skipped'
        );

        for (const unitId of formulaDataKeys) {
            const sheetData = formulaData[unitId];
            if (sheetData == null) {
                continue;
            }
            const sheetDataKeys = Object.keys(sheetData);
            for (const sheetId of sheetDataKeys) {
                // const matrixData = new ObjectMatrix(sheetData[sheetId] || {});
                const sIdCache = new Map<string, FormulaDependencyTree>();
                const unchangedOffsetAnchors = new Set<FormulaDependencyTree>();
                const sharedRegistrationStateBySi = new Map<string, ICompressedSharedFormulaRegistrationState>();
                const compressedSharedFormulaIds = new Set<string>();
                const compressedGroupMemberNodeIndices = new Map<string, number[]>();
                const compressedGroupStates: ICompressedSharedFormulaRegistrationState[] = [];

                const rowData = sheetData[sheetId];
                if (rowData == null) {
                    continue;
                }

                const rowDataKeys = Object.keys(rowData);

                const firstPassStart = nowForProfile();
                for (const rowKey of rowDataKeys) {
                    const row = +rowKey;
                    const columnData = rowData[row];
                    if (columnData == null) {
                        continue;
                    }
                    const columnDataKeys = Object.keys(columnData);
                    for (const columnKey of columnDataKeys) {
                        const column = +columnKey;
                        const formulaDataItem = columnData[column];

                        // const formulaString = formulaDataItem.f;
                        if (formulaDataItem == null) {
                            continue;
                        }

                        const { x = 0, y = 0, si } = formulaDataItem;

                        if (!(x === 0 && y === 0 && si != null)) {
                            continue;
                        }

                        const sharedFormulaId = String(si);
                        const FDtree = this._createFDtree(unitId, sheetId, row, column, unitData, formulaDataItem);
                        const groupId = this._createSharedFormulaGroupId(unitId, sheetId, sharedFormulaId);
                        const sharedGroup = sharedGroupById.get(groupId);
                        const compressionState = sharedGroup?.mode === 'candidate'
                            ? await this._analyzeSharedFormulaCompression(FDtree, sharedGroup)
                            : undefined;

                        let nodeIndex: number | undefined;

                        if (compressionState?.mode === 'compressed') {
                            nodeIndex = dependencyManager.addFormulaDependencyNodeOnlyPro(unitId, sheetId, row, column);

                            sharedRegistrationStateBySi.set(sharedFormulaId, compressionState);
                            compressedSharedFormulaIds.add(sharedFormulaId);
                            compressedGroupStates.push(compressionState);
                            const memberNodeIndices = [nodeIndex];
                            memberNodeIndices.push(...dependencyManager.addFormulaDependencyNodeOnlyRangePro(
                                unitId,
                                sheetId,
                                compressionState.group.fillRange!.range,
                                { row, col: column }
                            ));
                            compressedGroupMemberNodeIndices.set(compressionState.group.groupId, memberNodeIndices);
                        } else {
                            if (compressionState?.mode === 'expanded') {
                                sharedRegistrationStateBySi.set(sharedFormulaId, compressionState);
                                this._recordExpandedSharedFormulaGroupMetrics(compressionState);
                            }

                            nodeIndex = dependencyManager.getFormulaDependency(unitId, sheetId, row, column);
                            if (nodeIndex === undefined || this._referenceContextChanged ||
                                this._usesDirtyDefinedName(FDtree) ||
                                this._includeDirtySuperTablePro(unitId, FDtree.formula)) {
                                await this._initialDependencyRanges(FDtree);

                                const featureNodes = this._getFeatureFormulaDependencyNodes(FDtree.rangeList);

                                nodeIndex = dependencyManager.addFormulaDependency(
                                    unitId,
                                    sheetId,
                                    row,
                                    column,
                                    FDtree,
                                    featureNodes
                                );
                                if (FDtree.addressFunctionNodes.length > 0) {
                                    await this._prewarmCachedAddressDependencies(FDtree, nodeIndex, dependencyManager, unitData);
                                }
                            } else {
                                // Static references do not need a new AST; dynamic formulas still use the AST fallback.
                                await this._initialDependencyRanges(FDtree);
                                if (FDtree.addressFunctionNodes.some((node) => node.getToken() === FUNCTION_NAMES_LOOKUP.OFFSET)) {
                                    unchangedOffsetAnchors.add(FDtree);
                                }

                                const featureNodes = this._getFeatureFormulaDependencyNodes(FDtree.rangeList);

                                if (this._includeDirtySuperTablePro(unitId, FDtree.formula)) {
                                    nodeIndex = dependencyManager.addFormulaDependency(
                                        unitId,
                                        sheetId,
                                        row,
                                        column,
                                        FDtree,
                                        featureNodes,
                                        'replace'
                                    );
                                } else if (featureNodes.length > 0) {
                                    nodeIndex = dependencyManager.addFormulaDependency(
                                        unitId,
                                        sheetId,
                                        row,
                                        column,
                                        FDtree,
                                        featureNodes,
                                        'merge'
                                    );
                                }
                            }
                        }

                        sIdCache.set(sharedFormulaId, FDtree);

                        const isForcedRecalculationNode = this._syncForcedRecalculationNodeIndex(nodeIndex, FDtree);
                        if (shouldEagerCacheCalculationTrees || isForcedRecalculationNode) {
                            recordEngineProfileCounter('dependency.calculationTreeCache.normal');
                            this._cacheCalculationTree(nodeIndex, FDtree);
                        }
                    }
                }
                recordEngineProfileTiming('dependency.registerFormulas.sharedAnchorPass', nowForProfile() - firstPassStart);

                // Scope reuse to this sheet and this registration pass. Dirty calculations
                // and shared formula members need their own anchor/offset handling.
                const reuse = cacheCellFormulaNodes
                    ? undefined
                    : {
                        staticRanges: new Map<string, IUnitRange[]>(),
                        plans: new Map<string, IInitialReferencePlan>(),
                        positions: new Map<string, IPositionRanges>(),
                    };
                const arrays = this._currentConfigService.getArrayFormulaRange?.()?.[unitId]?.[sheetId];
                const secondPassStart = nowForProfile();
                for (const rowKey of rowDataKeys) {
                    const row = +rowKey;
                    const columnData = rowData[row];
                    if (columnData == null) {
                        continue;
                    }
                    const columnDataKeys = Object.keys(columnData);
                    for (const columnKey of columnDataKeys) {
                        const column = +columnKey;
                        const formulaDataItem = columnData[column];

                        if (formulaDataItem == null) {
                            continue;
                        }

                        const { x = 0, y = 0, si } = formulaDataItem;

                        if (x === 0 && y === 0 && si != null) {
                            continue;
                        }

                        const sharedFormulaId = si == null ? undefined : String(si);
                        if (!shouldEagerCacheCalculationTrees && sharedFormulaId != null && compressedSharedFormulaIds.has(sharedFormulaId)) {
                            continue;
                        }

                        const compressionState = sharedFormulaId == null ? undefined : sharedRegistrationStateBySi.get(sharedFormulaId);
                        const isCompressedSharedVirtual = compressionState?.mode === 'compressed' && sharedFormulaId != null && sIdCache.has(sharedFormulaId);

                        if (isCompressedSharedVirtual) {
                            if (shouldEagerCacheCalculationTrees) {
                                const nodeIndex = dependencyManager.getFormulaDependency(unitId, sheetId, row, column);
                                const cache = sIdCache.get(sharedFormulaId)!;
                                const { x = 0, y = 0 } = formulaDataItem;

                                if (nodeIndex !== undefined) {
                                    recordEngineProfileCounter('dependency.calculationTreeCache.compressedVirtual');
                                    this._cacheCompressedVirtualCalculationTree(nodeIndex, cache, x, y);
                                    if (this._referenceContextChanged && this._isReferenceContextAffected(this._calculationTreeCache.get(nodeIndex)!)) {
                                        dependencyManager.markIndicesChanged([nodeIndex]);
                                    }
                                }
                            }

                            continue;
                        }

                        let nodeIndex = dependencyManager.getFormulaDependency(unitId, sheetId, row, column);
                        let FDtree: IFormulaDependencyTree;
                        let keepDynamic = false;
                        const sharedFormulaAnchor = sharedFormulaId == null ? undefined : sIdCache.get(sharedFormulaId);

                        if (sharedFormulaAnchor != null) {
                            FDtree = this._createVirtualFDtree(sharedFormulaAnchor, formulaDataItem);
                            FDtree.addressFunctionNodes = sharedFormulaAnchor.addressFunctionNodes;
                        } else {
                            FDtree = this._createFDtree(unitId, sheetId, row, column, unitData, formulaDataItem);
                        }

                        if (nodeIndex === undefined) {
                            const eligible = reuse && sharedFormulaId == null && !FDtree.isVirtual && !arrays?.[row]?.[column] &&
                                FDtree.formula?.length <= 1024;
                            const formula = FDtree.formula;
                            const key = eligible && formula.includes('INDIRECT(') && !/[\[\]#{}]/.test(formula)
                                ? initialReferenceKey(formula)
                                : undefined;
                            const plan = key ? reuse?.plans.get(key) : undefined;
                            if (!FDtree.isVirtual) {
                                const tree = FDtree as FormulaDependencyTree;
                                const ranges = eligible ? reuse.staticRanges.get(formula) : undefined;
                                if (ranges) {
                                    tree.pushRangeList(ranges);
                                } else if (plan) {
                                    await this._reuseInitialPlan(tree, plan);
                                } else {
                                    await this._initialDependencyRanges(tree);
                                    if (eligible && !tree.node && !tree.addressFunctionNodes.length && tree.rangeList.length > 0 &&
                                        tree.rangeList.length <= 32 && reuse.staticRanges.size < 2048 && !/\bOFFSET\s*\(/i.test(formula)) {
                                        reuse.staticRanges.set(formula, tree.rangeList);
                                    }
                                }
                            }

                            const featureNodes = this._getFeatureFormulaDependencyNodes(FDtree.rangeList);

                            nodeIndex = dependencyManager.addFormulaDependency(
                                unitId,
                                sheetId,
                                row,
                                column,
                                FDtree,
                                featureNodes
                            );
                            if (FDtree.addressFunctionNodes.length > 0) {
                                const target = await this._prewarmCachedAddressDependencies(FDtree, nodeIndex, dependencyManager, unitData, plan?.target);
                                if (target && key && reuse && reuse.plans.size < 2048 && FDtree.node) {
                                    const refs: PreCalculateNodeType[] = [];
                                    this._nodeTraversalRef(FDtree.node, refs);
                                    const entry = createReferencePlan(FDtree as FormulaDependencyTree, target, refs, reuse.positions);
                                    if (entry) {
                                        reuse.plans.set(key, entry);
                                    }
                                }
                            }
                        } else {
                            const shouldReplaceSuperTableDependency = this._includeDirtySuperTablePro(unitId, FDtree.formula);
                            const shouldReplaceDefinedNameDependency = this._referenceContextChanged || this._usesDirtyDefinedName(FDtree);
                            const hasDynamicDeps = dependencyManager.hasDynamicDepsByIndex(nodeIndex);
                            // Formula mutations invalidate changed nodes. On value edits keep the follower's
                            // resolved OFFSET target until the selector itself requests a refresh.
                            const shouldReplaceSharedFormulaDependency = sharedFormulaAnchor != null && (
                                !hasDynamicDeps || !unchangedOffsetAnchors.has(sharedFormulaAnchor) ||
                                this._featureFormulaDirtyDependencies.length > 0
                            );
                            if (
                                this._cacheDependencyTreeModelRangeList ||
                                this._featureFormulaDirtyDependencies.length > 0 ||
                                shouldReplaceSuperTableDependency ||
                                shouldReplaceDefinedNameDependency ||
                                // A defined name can hide a volatile function from the formula text.
                                (hasDynamicDeps && (shouldReplaceSharedFormulaDependency ||
                                    FDtree.isVirtual || this._forcedRecalculationNodeIndices.has(nodeIndex)))
                            ) {
                                await this._ensureTreeInitializedForDependencies(FDtree);
                            } else {
                                // The evaluator still needs to refresh runtime references after a lazy parse.
                                keepDynamic = hasDynamicDeps;
                            }

                            const featureNodes = this._getFeatureFormulaDependencyNodes(FDtree.rangeList);

                            if (shouldReplaceSharedFormulaDependency || shouldReplaceSuperTableDependency || shouldReplaceDefinedNameDependency) {
                                nodeIndex = dependencyManager.addFormulaDependency(
                                    unitId,
                                    sheetId,
                                    row,
                                    column,
                                    FDtree,
                                    featureNodes,
                                    'replace'
                                );
                                // Replacing a shared follower clears its resolved target. Reattach
                                // it at the follower's coordinates before marking changed ranges.
                                if (sharedFormulaAnchor &&
                                    FDtree.addressFunctionNodes.some((node) => node.getToken() === FUNCTION_NAMES_LOOKUP.OFFSET)) {
                                    await this._prewarmCachedAddressDependencies(FDtree, nodeIndex, dependencyManager, unitData);
                                }
                            } else if (featureNodes.length > 0) {
                                nodeIndex = dependencyManager.addFormulaDependency(
                                    unitId,
                                    sheetId,
                                    row,
                                    column,
                                    FDtree,
                                    featureNodes,
                                    'merge'
                                );
                            }
                        }

                        const isForcedRecalculationNode = this._syncForcedRecalculationNodeIndex(nodeIndex, FDtree);
                        if (shouldEagerCacheCalculationTrees || isForcedRecalculationNode) {
                            recordEngineProfileCounter('dependency.calculationTreeCache.normal');
                            // Other formulas need the dependency graph, but cell ASTs can be rebuilt on demand.
                            const cacheNodeData = cacheCellFormulaNodes || sharedFormulaId != null || isForcedRecalculationNode;
                            this._cacheCalculationTree(nodeIndex, FDtree, cacheNodeData, keepDynamic);
                        }

                        this._releaseDependencyTree(FDtree);
                    }
                }
                recordEngineProfileTiming('dependency.registerFormulas.virtualPass', nowForProfile() - secondPassStart);

                const compressedGroupStart = nowForProfile();
                for (let i = 0; i < compressedGroupStates.length; i++) {
                    const state = compressedGroupStates[i];
                    if (state.patterns && state.group.fillRange) {
                        dependencyManager.registerCompressedSharedFormulaGroup({
                            groupId: state.group.groupId,
                            fillRange: state.group.fillRange,
                            patterns: state.patterns,
                            memberNodeIndices: compressedGroupMemberNodeIndices.get(state.group.groupId),
                        });

                        this._recordCompressedSharedFormulaGroupMetrics(state);
                    }
                }
                recordEngineProfileTiming('dependency.registerFormulas.compressedGroups', nowForProfile() - compressedGroupStart);

                sIdCache.forEach((tree) => this._releaseDependencyTree(tree));
                sIdCache.clear();
            }
        }
    }

    private _createSharedFormulaGroupMap(groups: ISharedFormulaGroupSummary[]) {
        const map = new Map<string, ISharedFormulaGroupSummary>();

        for (let i = 0; i < groups.length; i++) {
            map.set(groups[i].groupId, groups[i]);
        }

        return map;
    }

    private _createSharedFormulaGroupId(unitId: string, sheetId: string, si: string | number) {
        return [unitId, sheetId, String(si)].join('\0');
    }

    private async _analyzeSharedFormulaCompression(
        anchorTree: FormulaDependencyTree,
        group: ISharedFormulaGroupSummary
    ): Promise<ICompressedSharedFormulaRegistrationState> {
        if (group.fillRange == null) {
            return {
                group,
                mode: 'expanded',
                fallbackReason: 'non-rectangular-fill-range',
            };
        }

        await this._initialDependencyRanges(anchorTree);

        const featureNodes = this._getFeatureFormulaDependencyNodes(anchorTree.rangeList);
        const unsupportedReason = this._getSharedFormulaUnsupportedReason(anchorTree, featureNodes.length);

        if (unsupportedReason) {
            return {
                group,
                mode: 'expanded',
                fallbackReason: unsupportedReason,
            };
        }

        const patterns = this._convertSharedFormulaPatterns(anchorTree);

        if (patterns == null || patterns.length === 0) {
            return {
                group,
                mode: 'expanded',
                fallbackReason: 'unsupported-range-pattern',
            };
        }

        if (this._hasSharedFormulaSelfOverlap(group.fillRange, patterns)) {
            return {
                group,
                mode: 'expanded',
                fallbackReason: 'self-overlap',
            };
        }

        return {
            group,
            mode: 'compressed',
            patterns,
        };
    }

    private _getSharedFormulaUnsupportedReason(
        anchorTree: FormulaDependencyTree,
        featureNodeCount: number
    ): SharedFormulaFallbackReason | undefined {
        if (anchorTree.addressFunctionNodes && anchorTree.addressFunctionNodes.length > 0) {
            return 'unsupported-dynamic-reference';
        }

        if (featureNodeCount > 0) {
            return 'unsupported-range-pattern';
        }

        // Named expressions can hide fixed references, which cannot be shifted
        // with the relative dependency patterns used by compressed groups.
        if (/\$/.test(anchorTree.formula) || (anchorTree.node?.getDefinedNames()?.length ?? 0) > 0) {
            return 'unsupported-range-pattern';
        }

        return undefined;
    }

    private _convertSharedFormulaPatterns(
        anchorTree: FormulaDependencyTree
    ): ICompressedSharedFormulaPattern[] | undefined {
        const patterns: ICompressedSharedFormulaPattern[] = [];
        const seen = new Set<string>();
        const anchorRow = anchorTree.row;
        const anchorCol = anchorTree.column;

        for (let i = 0; i < anchorTree.rangeList.length; i++) {
            const range = anchorTree.rangeList[i];
            if ((range.range.rangeType ?? RANGE_TYPE.NORMAL) !== RANGE_TYPE.NORMAL) {
                return undefined;
            }

            const normalized = this._normalizeSharedFormulaRange(range.range);
            let pattern: ICompressedSharedFormulaPattern;

            if (
                normalized.startRow === normalized.endRow &&
                normalized.startColumn === normalized.endColumn
            ) {
                pattern = {
                    kind: 'cell',
                    unitId: range.unitId,
                    sheetId: range.sheetId,
                    rowDelta: normalized.startRow - anchorRow,
                    colDelta: normalized.startColumn - anchorCol,
                };
            } else {
                pattern = {
                    kind: 'range',
                    unitId: range.unitId,
                    sheetId: range.sheetId,
                    startRowDelta: normalized.startRow - anchorRow,
                    startColDelta: normalized.startColumn - anchorCol,
                    endRowDelta: normalized.endRow - anchorRow,
                    endColDelta: normalized.endColumn - anchorCol,
                };
            }

            const key = JSON.stringify(pattern);
            if (seen.has(key)) {
                continue;
            }

            seen.add(key);
            patterns.push(pattern);
        }

        return patterns;
    }

    private _hasSharedFormulaSelfOverlap(
        fillRange: IUnitRange,
        patterns: ICompressedSharedFormulaPattern[]
    ) {
        for (let i = 0; i < patterns.length; i++) {
            const coverage = this._computeSharedFormulaSourceCoverage(fillRange, patterns[i]);

            if (coverage.unitId !== fillRange.unitId || coverage.sheetId !== fillRange.sheetId) {
                continue;
            }

            if (Rectangle.intersects(coverage.range, fillRange.range)) {
                return true;
            }
        }

        return false;
    }

    private _computeSharedFormulaSourceCoverage(
        fillRange: IUnitRange,
        pattern: ICompressedSharedFormulaPattern
    ): IUnitRange {
        if (pattern.kind === 'cell') {
            return {
                unitId: pattern.unitId,
                sheetId: pattern.sheetId,
                range: this._normalizeSharedFormulaRange({
                    startRow: fillRange.range.startRow + pattern.rowDelta,
                    endRow: fillRange.range.endRow + pattern.rowDelta,
                    startColumn: fillRange.range.startColumn + pattern.colDelta,
                    endColumn: fillRange.range.endColumn + pattern.colDelta,
                }),
            };
        }

        const minRowDelta = Math.min(pattern.startRowDelta, pattern.endRowDelta);
        const maxRowDelta = Math.max(pattern.startRowDelta, pattern.endRowDelta);
        const minColDelta = Math.min(pattern.startColDelta, pattern.endColDelta);
        const maxColDelta = Math.max(pattern.startColDelta, pattern.endColDelta);

        return {
            unitId: pattern.unitId,
            sheetId: pattern.sheetId,
            range: this._normalizeSharedFormulaRange({
                startRow: fillRange.range.startRow + minRowDelta,
                endRow: fillRange.range.endRow + maxRowDelta,
                startColumn: fillRange.range.startColumn + minColDelta,
                endColumn: fillRange.range.endColumn + maxColDelta,
            }),
        };
    }

    private _normalizeSharedFormulaRange(range: IUnitRange['range']) {
        return {
            startRow: Math.min(range.startRow, range.endRow),
            endRow: Math.max(range.startRow, range.endRow),
            startColumn: Math.min(range.startColumn, range.endColumn),
            endColumn: Math.max(range.startColumn, range.endColumn),
        };
    }

    private _recordCompressedSharedFormulaGroupMetrics(
        state: ICompressedSharedFormulaRegistrationState
    ) {
        if (state.mode !== 'compressed' || state.patterns == null) {
            return;
        }

        this._sharedFormulaCompressionMetrics.compressedSharedFormulaGroups++;
        this._sharedFormulaCompressionMetrics.totalVirtualFormulaNodesInCompressedGroups += state.group.virtualFormulaCount;
        this._sharedFormulaCompressionMetrics.skippedExpandedDependencyRegistrationCount += state.group.size * state.patterns.length;
        this._sharedFormulaCompressionMetrics.sharedPatternCount += state.patterns.length;
        this._sharedFormulaCompressionMetrics.sharedSourceCoverageEntryCount += state.patterns.length;
    }

    private _recordExpandedSharedFormulaGroupMetrics(
        state: ICompressedSharedFormulaRegistrationState
    ) {
        if (state.mode !== 'expanded' || state.fallbackReason == null) {
            return;
        }

        this._sharedFormulaCompressionMetrics.expandedSharedFormulaGroups++;
        this._sharedFormulaCompressionMetrics.fallbackReasonCounts[state.fallbackReason] =
            (this._sharedFormulaCompressionMetrics.fallbackReasonCounts[state.fallbackReason] ?? 0) + 1;
    }

    private _shouldCacheCellFormulaNodes() {
        if (this._cacheDependencyTreeModelRangeList || this._referenceContextChanged ||
            this._currentConfigService.isForceCalculate() || this._currentConfigService.getDirtyRanges().length > 0) {
            return true;
        }

        const dirty = this._currentConfigService.getDirtyData();
        if (dirty.dirtyIterationUnits?.length || dirty.dirtyCalculationRegion) {
            return true;
        }

        return this._hasAnyDirtyMapValue(this._currentConfigService.getDirtyNameMap()) ||
            this._hasAnyDirtyMapValue(this._currentConfigService.getDirtyDefinedNameMap()) ||
            this._hasAnyDirtyMapValue(this._currentConfigService.getDirtySuperTableMap?.()) ||
            this._hasAnyDirtyMapValue(this._currentConfigService.getDirtyUnitFeatureMap());
    }

    private _hasAnyDirtyMapValue(value: unknown): boolean {
        if (value == null) {
            return false;
        }

        if (Array.isArray(value)) {
            return value.length > 0;
        }

        if (typeof value !== 'object') {
            return true;
        }

        const entries = Object.values(value as Record<string, unknown>);
        for (let i = 0; i < entries.length; i++) {
            if (this._hasAnyDirtyMapValue(entries[i])) {
                return true;
            }
        }

        return false;
    }

    private async _markDirtyDependenciesPro() {
        const dependencyManager = this._dependencyManagerService;

        if (this._currentConfigService.isForceCalculate()) {
            dependencyManager.markAllDirty();
            return;
        }

        const dirtyRanges = this._currentConfigService.getDirtyRanges();

        if (dirtyRanges.length > 0) {
            dependencyManager.markRangesChanged(dirtyRanges, {
                includeFormulaCells: true,
            });
        }

        if (this._visibilityDirtyRanges !== undefined) {
            // Seed the first pass from visibility-sensitive references. The spill pass already has cell dirties.
            if (dirtyRanges.length === 0) {
                await this._markVisibilityDependencies(dependencyManager, this._visibilityDirtyRanges);
            }
            return;
        }

        dependencyManager.markDirtyFeatureCalculations(this._currentConfigService.getDirtyUnitFeatureMap());
        dependencyManager.markDirtyOtherFormulas(this._currentConfigService.getDirtyUnitOtherFormulaMap());
        dependencyManager.markDirtySheetNames(this._currentConfigService.getDirtyNameMap());
        const dirty = this._currentConfigService.getDirtyData();
        dependencyManager.markIterationSettingsChanged(dirty.dirtyIterationUnits ?? []);
        if ('dirtyCalculationRegion' in dirty && dirty.dirtyCalculationRegion) {
            const indices: number[] = [];
            for (const [index, tree] of this._calculationTreeCache) {
                if (!tree.formula) continue;
                let read = dependencyManager.getCalculationRegionRead(index);
                if (read === undefined) {
                    const node = this._calculationNodeDataCache.get(index)?.node ?? generateAstNode(
                        tree.unitId,
                        tree.formula,
                        this._lexer,
                        this._astTreeBuilder,
                        this._currentConfigService,
                        tree.subUnitId,
                        tree.column - tree.refOffsetX,
                        tree.row - tree.refOffsetY
                    );
                    read = 'mayReadCalculationRegion' in node && typeof node.mayReadCalculationRegion === 'function' && node.mayReadCalculationRegion();
                }
                if (read) indices.push(index);
            }
            dependencyManager.markIndicesChanged(indices);
        }
        this._markForcedRecalculationNodesPro(dependencyManager);

        await this._markDirtyDefinedNameDependenciesPro(dependencyManager);
        this._markDirtySuperTableDependenciesPro(dependencyManager);
    }

    private async _markVisibilityDependencies(dependencyManager: IDependencyManagerService, dirtyRanges: IUnitRange[]) {
        const nodeIndices: number[] = [];
        for (const [nodeIndex, tree] of this._calculationTreeCache) {
            if (!tree.formula || dirtyRanges.length === 0) {
                continue;
            }
            const node = this._calculationNodeDataCache.get(nodeIndex)?.node ?? generateAstNode(
                tree.unitId,
                tree.formula,
                this._lexer,
                this._astTreeBuilder,
                this._currentConfigService,
                tree.subUnitId,
                tree.column,
                tree.row
            );
            const visibilityFunctions: BaseAstNode[] = [];
            this._collectVisibilityFunctions(node, visibilityFunctions);
            for (const visibilityFunction of visibilityFunctions) {
                if (this._getAddressFunctionNodeList(visibilityFunction).length || this._hasVisibilityScopeParameter(visibilityFunction)) {
                    // Dynamic anchors and scoped parameters do not bound the complete reference range.
                    nodeIndices.push(nodeIndex);
                    break;
                }
                const { row, column, rowCount, columnCount, unitId, subUnitId, refOffsetX, refOffsetY } = tree;
                this._runtimeService.setCurrent(row, column, rowCount, columnCount, subUnitId, unitId);
                const references = await this._getRangeListByNode({ node: visibilityFunction, refOffsetX, refOffsetY });
                // LET/LAMBDA parameters may only resolve when their enclosing scope executes.
                if (!references.length || this._rangesIntersectAny(references, dirtyRanges)) {
                    nodeIndices.push(nodeIndex);
                    break;
                }
            }
        }
        dependencyManager.markIndicesChanged(nodeIndices);
    }

    private _collectVisibilityFunctions(node: BaseAstNode, result: BaseAstNode[]): void {
        if (node.needsFilteredOutRows()) {
            result.push(node);
        }
        for (const child of node.getChildren()) {
            this._collectVisibilityFunctions(child, result);
        }
    }

    private _hasVisibilityScopeParameter(node: BaseAstNode): boolean {
        return 'getLambdaParameter' in node || node.getChildren().some((child) => this._hasVisibilityScopeParameter(child));
    }

    private _markForcedRecalculationNodesPro(dependencyManager: IDependencyManagerService) {
        if (this._forcedRecalculationNodeIndices.size === 0) {
            return;
        }

        const nodeIndices: number[] = [];

        this._forcedRecalculationNodeIndices.forEach((nodeIndex) => {
            nodeIndices.push(nodeIndex);
        });

        dependencyManager.markIndicesChanged(nodeIndices);
    }

    private async _markDirtyDefinedNameDependenciesPro(dependencyManager: IDependencyManagerService) {
        const dirtyDefinedNameMap = this._currentConfigService.getDirtyDefinedNameMap();

        if (!this._hasDirtyDefinedNames(dirtyDefinedNameMap)) {
            return;
        }

        const markDirtyNodes: number[] = [];

        for (const [nodeIndex, tree] of this._calculationTreeCache) {
            if (!tree.formula) {
                continue;
            }

            if (tree.formula.length > 0 && this._usesDirtyDefinedName(tree)) {
                markDirtyNodes.push(nodeIndex);
            }
        }

        if (markDirtyNodes.length > 0) {
            dependencyManager.markIndicesChanged(markDirtyNodes);
        }
    }

    private _markDirtySuperTableDependenciesPro(dependencyManager: IDependencyManagerService) {
        const dirtySuperTableMap = this._currentConfigService.getDirtySuperTableMap?.();
        if (!this._hasAnyDirtyMapValue(dirtySuperTableMap)) {
            return;
        }

        const markDirtyNodes: number[] = [];
        for (const [nodeIndex, tree] of this._calculationTreeCache) {
            if (this._includeDirtySuperTablePro(tree.unitId, tree.formula)) {
                markDirtyNodes.push(nodeIndex);
            }
        }

        if (markDirtyNodes.length > 0) {
            dependencyManager.markIndicesChanged(markDirtyNodes);
        }
    }

    private _cacheCalculationTree(
        nodeIndex: number,
        tree: IFormulaDependencyTree,
        cacheNodeData = true,
        keepDynamic = false
    ) {
        const calculationTree: IFormulaCalculationTree = {
            unitId: tree.unitId,
            subUnitId: tree.subUnitId,
            formula: tree.formula,
            row: tree.row,
            column: tree.column,
            rowCount: tree.rowCount,
            columnCount: tree.columnCount,
            refOffsetX: tree.refOffsetX,
            refOffsetY: tree.refOffsetY,
            formulaId: tree.formulaId,
            featureId: tree.featureId,
            featureDirtyRanges: tree instanceof FormulaDependencyTree ? tree.featureDirtyRanges : undefined,
            getDirtyData: tree.getDirtyData,
            hasDynamicDeps: tree.addressFunctionNodes.length > 0 || keepDynamic,
            type: tree.type,
        };

        if (tree.addressFunctionNodes.length > 0 || this._cacheDependencyTreeModelRangeList) {
            calculationTree.rangeList = tree.rangeList;
        }

        const nodeData = cacheNodeData ? tree.nodeData : null;
        if (nodeData?.node != null) {
            this._calculationNodeDataCache.set(nodeIndex, {
                node: nodeData.node,
                refOffsetX: nodeData.refOffsetX,
                refOffsetY: nodeData.refOffsetY,
            });
        } else if (!cacheNodeData) {
            // A preceding dependency query may have populated this entry.
            this._calculationNodeDataCache.delete(nodeIndex);
        }

        this._calculationTreeCache.set(nodeIndex, calculationTree);
    }

    private _cacheCompressedVirtualCalculationTree(
        nodeIndex: number,
        refTree: FormulaDependencyTree,
        refOffsetX: number,
        refOffsetY: number
    ) {
        this._calculationTreeCache.set(nodeIndex, {
            unitId: refTree.unitId,
            subUnitId: refTree.subUnitId,
            formula: refTree.formula,
            row: refTree.row + refOffsetY,
            column: refTree.column + refOffsetX,
            rowCount: refTree.rowCount,
            columnCount: refTree.columnCount,
            refOffsetX,
            refOffsetY,
            formulaId: refTree.formulaId,
            featureId: refTree.featureId,
            getDirtyData: null,
            hasDynamicDeps: false,
            type: refTree.type,
        });

        if (this._cacheDependencyTreeModelRangeList) {
            this._calculationTreeCache.get(nodeIndex)!.rangeList = this._getOffsetRangeList(
                refTree.rangeList,
                refOffsetX,
                refOffsetY
            );
        }

        if (refTree.node != null) {
            this._calculationNodeDataCache.set(nodeIndex, {
                node: refTree.node,
                refOffsetX,
                refOffsetY,
            });
        }
    }

    private _getOffsetRangeList(rangeList: IUnitRange[], refOffsetX: number, refOffsetY: number) {
        if (refOffsetX === 0 && refOffsetY === 0) {
            return rangeList;
        }

        return rangeList.map((unitRange) => ({
            unitId: unitRange.unitId,
            sheetId: unitRange.sheetId,
            range: {
                startRow: unitRange.range.startRow + refOffsetY,
                endRow: unitRange.range.endRow + refOffsetY,
                startColumn: unitRange.range.startColumn + refOffsetX,
                endColumn: unitRange.range.endColumn + refOffsetX,
            },
        }));
    }

    private _getAllDependencyJsonPro(
        dependencyTree: Map<number, IFormulaCalculationTree>,
        indices: Iterable<number> = dependencyTree.keys()
    ): IFormulaDependencyTreeJson[] {
        const dependencyManager = this._dependencyManagerService;
        const results: IFormulaDependencyTreeJson[] = [];

        for (const nodeIndex of indices) {
            const tree = dependencyTree.get(nodeIndex);
            if (!tree) {
                continue;
            }
            const children: number[] = [];
            const parents: number[] = [];

            dependencyManager.forEachPrecedentNodeByIndex(nodeIndex, (precedentNodeIndex) => {
                if (dependencyTree.has(precedentNodeIndex)) {
                    children.push(precedentNodeIndex);
                }
            });

            dependencyManager.forEachDependentNodeByIndex(nodeIndex, (dependentNodeIndex) => {
                if (dependencyTree.has(dependentNodeIndex)) {
                    parents.push(dependentNodeIndex);
                }
            });

            results.push({
                children,
                parents,
                treeId: nodeIndex,
                formula: tree.refOffsetX || tree.refOffsetY
                    ? this._lexerTreeBuilder.moveFormulaRefOffset(tree.formula, tree.refOffsetX, tree.refOffsetY)
                    : tree.formula,
                row: tree.row,
                column: tree.column,
                unitId: tree.unitId,
                subUnitId: tree.subUnitId,
                refOffsetX: tree.refOffsetX,
                refOffsetY: tree.refOffsetY,
                rangeList: tree.rangeList ?? [],
                refTreeId: undefined,
                formulaId: tree.formulaId,
                featureId: tree.featureId,
                type: tree.type ?? this._inferDependencyTreeTypePro(tree),
            });
        }

        return results;
    }

    private _inferDependencyTreeTypePro(tree: IFormulaCalculationTree) {
        if (tree.featureId != null) {
            return FormulaDependencyTreeType.FEATURE_FORMULA;
        }

        if (tree.formulaId != null) {
            return FormulaDependencyTreeType.OTHER_FORMULA;
        }

        return FormulaDependencyTreeType.NORMAL_FORMULA;
    }

    private _clearCalculationTreeCache(unitId: string, subUnitId?: string) {
        for (const [nodeIndex, tree] of this._calculationTreeCache) {
            if (tree.unitId === unitId && (subUnitId === undefined || tree.subUnitId === subUnitId)) {
                this._calculationTreeCache.delete(nodeIndex);
                this._calculationNodeDataCache.delete(nodeIndex);
                this._forcedRecalculationNodeIndices.delete(nodeIndex);
            }
        }
    }

    private _releaseDependencyTree(tree: IFormulaDependencyTree) {
        if (tree instanceof FormulaDependencyTreeVirtual) {
            tree.dispose();
            return;
        }

        const formulaTree = tree as FormulaDependencyTree;
        formulaTree.dispose();
        formulaTree.node = null;
    }

    private _hasDirtyDefinedNames(dirtyDefinedNameMap: IDirtyUnitDefinedNameMap) {
        const unitIds = Object.keys(dirtyDefinedNameMap);

        for (let i = 0; i < unitIds.length; i++) {
            const unitDefinedNameMap = dirtyDefinedNameMap[unitIds[i]];
            if (unitDefinedNameMap == null) {
                continue;
            }

            if (Object.keys(unitDefinedNameMap).length > 0) {
                return true;
            }
        }

        return false;
    }

    private _syncForcedRecalculationNodeIndex(nodeIndex: number, tree: IFormulaDependencyTree) {
        if (this._referenceContextChanged && tree.formula && this._isReferenceContextAffected(tree)) {
            this._dependencyManagerService.markIndicesChanged([nodeIndex]);
        }

        if (!tree.formula) {
            this._forcedRecalculationNodeIndices.delete(nodeIndex);
            return false;
        }

        if (this._hasForcedRecalculationFunction(tree.formula)) {
            this._forcedRecalculationNodeIndices.add(nodeIndex);
            return true;
        }

        if (tree.node && this._detectForcedRecalculationNodePro(tree.node)) {
            this._forcedRecalculationNodeIndices.add(nodeIndex);
            return true;
        } else {
            this._forcedRecalculationNodeIndices.delete(nodeIndex);
            return false;
        }
    }

    private _hasForcedRecalculationFunction(formula: string) {
        return /\b(?:RAND|RANDBETWEEN|NOW|TODAY)\s*\(/i.test(formula);
    }

    private _detectForcedRecalculationNodePro(node: IFormulaAstNodeLike): boolean {
        if (node.isForcedCalculateFunction()) {
            return true;
        }

        const children = node.getChildren();
        for (let i = 0; i < children.length; i++) {
            if (this._detectForcedRecalculationNodePro(children[i])) {
                return true;
            }
        }

        return false;
    }

    private _usesDirtyDefinedName(tree: Pick<IFormulaCalculationTree, 'unitId' | 'subUnitId' | 'formula' | 'column' | 'row' | 'refOffsetX' | 'refOffsetY'>): boolean {
        const dirty = this._currentConfigService.getDirtyDefinedNameMap()[tree.unitId];
        if (!dirty) {
            return false;
        }
        const names = Object.keys(dirty);
        if (!names.length) {
            return false;
        }
        const node = generateAstNode(
            tree.unitId,
            tree.formula,
            this._lexer,
            this._astTreeBuilder,
            this._currentConfigService,
            tree.subUnitId,
            tree.column - tree.refOffsetX,
            tree.row - tree.refOffsetY
        );
        // The parser records every name expanded through a nested or sheet-local alias.
        const formula = tree.formula.toUpperCase();
        return names.some((name) => node.hasDefinedName(name) || formula.includes(name.toUpperCase()));
    }

    private _includeDirtySuperTablePro(unitId: string, formula: string): boolean {
        if (!formula) {
            return false;
        }

        const dirtyTableMap = this._currentConfigService.getDirtySuperTableMap?.()?.[unitId];
        if (dirtyTableMap == null) {
            return false;
        }

        const pattern = getDirtySuperTableReferencePattern(dirtyTableMap);
        // Table selectors can come from a cell, so table mutations must also rebind INDIRECT.
        return pattern != null && (pattern.test(formula) || INDIRECT_CALL.test(formula));
    }

    private async _ensureTreeInitializedForDependencies(tree: IFormulaDependencyTree) {
        if (tree.isVirtual) {
            return;
        }

        const formulaTree = tree as FormulaDependencyTree;
        if (formulaTree.node) {
            return;
        }

        if (!formulaTree.formula) {
            return;
        }

        await this._initialAstNodeAndRanges(formulaTree);
    }

    private _getFeatureFormulaDependencyNodes(ranges: IUnitRange[]): ICalcNodeRef[] {
        if (this._featureFormulaDirtyDependencies.length === 0 || ranges.length === 0) {
            return [];
        }

        const nodes: ICalcNodeRef[] = [];

        for (let i = 0; i < this._featureFormulaDirtyDependencies.length; i++) {
            const dependency = this._featureFormulaDirtyDependencies[i];

            if (this._rangesIntersectAny(ranges, dependency.dirtyRanges)) {
                nodes.push(dependency.node);
            }
        }

        return nodes;
    }

    private _rangesIntersectAny(leftRanges: IUnitRange[], rightRanges: IUnitRange[]): boolean {
        for (let i = 0; i < leftRanges.length; i++) {
            const left = leftRanges[i];

            for (let j = 0; j < rightRanges.length; j++) {
                const right = rightRanges[j];

                if (
                    left.unitId === right.unitId &&
                    left.sheetId === right.sheetId &&
                    Rectangle.intersects(left.range, right.range)
                ) {
                    return true;
                }
            }
        }

        return false;
    }

    private async _prewarmCachedAddressDependencies(
        tree: IFormulaDependencyTree,
        nodeIndex: number,
        dependencies: IDependencyManagerService,
        unitData: IUnitData,
        target?: IUnitRange
    ): Promise<IUnitRange | undefined> {
        if (this._currentConfigService.isForceCalculate()) {
            return;
        }
        if (target) {
            dependencies.refreshDynamicDepsByIndex(nodeIndex, createAddressDependencyResolver([target]), false);
            return;
        }
        const addressReference = tree.addressFunctionNodes.some((node) =>
            node.getToken() === FUNCTION_NAMES_LOOKUP.INDIRECT || node.getToken() === FUNCTION_NAMES_LOOKUP.OFFSET);
        const cachedAggregate = unitData[tree.unitId]?.[tree.subUnitId]?.cellData.getValue(tree.row, tree.column)?.v != null &&
            tree.addressFunctionNodes.some((node) => isExcelDatabaseFunction(node.getToken()) ||
                node.getToken() === 'SUMIF' || node.getToken() === 'AVERAGEIF' || node.getToken() === FUNCTION_NAMES_LOOKUP.LOOKUP);
        if (!addressReference && !cachedAggregate) {
            return;
        }
        this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);
        this._currentConfigService.setExecuteUnitId(tree.unitId);
        this._currentConfigService.setExecuteSubUnitId(tree.subUnitId);
        const nodes = tree.addressFunctionNodes;
        try {
            const ranges = await this._getRangeListByFunctionRefNode(nodes, tree.refOffsetX, tree.refOffsetY);
            dependencies.refreshDynamicDepsByIndex(nodeIndex, createAddressDependencyResolver(ranges), false);
            if (nodes.length === 1 && ranges.length === 1 && isAbsoluteIndirect(nodes[0])) {
                const { range } = ranges[0];
                if (ranges[0].unitId === tree.unitId && range.startRow === range.endRow && range.startColumn === range.endColumn) {
                    return ranges[0];
                }
            }
        } finally {
            nodes.forEach((node) => node.resetCalculationState());
        }
    }

    private async _reuseInitialPlan(tree: FormulaDependencyTree, plan: IInitialReferencePlan) {
        tree.addressFunctionNodes = plan.addresses;
        const { positions, node } = plan;
        if (!positions) {
            tree.pushRangeList(plan.ranges);
            return;
        }

        const index = positionIndex(tree, positions.period);
        const ranges = positions.ranges.get(index);
        if (ranges) {
            tree.pushRangeList(ranges);
            return;
        }

        // The interpreter still resolves every distinct position. Never install the
        // representative AST as this cell's calculation AST.
        this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);
        this._currentConfigService.setExecuteUnitId(tree.unitId);
        this._currentConfigService.setExecuteSubUnitId(tree.subUnitId);
        node.resetCalculationState();
        try {
            const resolved = await this._getRangeListByNode({ node, refOffsetX: 0, refOffsetY: 0 });
            tree.pushRangeList(resolved);
            if (resolved.length === plan.ranges.length) {
                rememberPosition(positions, index, resolved);
            }
        } finally {
            node.resetCalculationState();
        }
    }

    private async _initialAstNodeAndRanges(tree: FormulaDependencyTree) {
        const node = this._initializeAstNode(tree);

        const rangeList = await this._getRangeListByNode({
            node,
            refOffsetX: tree.refOffsetX,
            refOffsetY: tree.refOffsetY,
        });
        (tree as FormulaDependencyTree).pushRangeList(rangeList);
    }

    private _initializeAstNode(tree: FormulaDependencyTree) {
        this._runtimeService.setCurrent(
            tree.row,
            tree.column,
            tree.rowCount,
            tree.columnCount,
            tree.subUnitId,
            tree.unitId
        );

        const node = generateAstNode(
            tree.unitId,
            tree.formula,
            this._lexer,
            this._astTreeBuilder,
            this._currentConfigService,
            tree.subUnitId,
            tree.column,
            tree.row
        );

        tree.node = node;
        tree.addressFunctionNodes = this._getAddressFunctionNodeList(node);
        return node;
    }

    private async _initialDependencyRanges(tree: FormulaDependencyTree) {
        if (tree.node || tree.rangeList.length > 0) {
            return;
        }

        if (this._tryInitialStaticReferenceRanges(tree)) {
            incStaticProfileCounter('static.hit');
            return;
        }

        incStaticProfileCounter('ast.init');
        await this._initialAstNodeAndRanges(tree);
    }

    private _tryInitialStaticReferenceRanges(tree: FormulaDependencyTree) {
        const formula = tree.formula;
        if (!formula || formula.charCodeAt(0) !== 61) {
            incStaticProfileCounter('static.skip.notFormula');
            return false;
        }

        const formulaBody = formula.slice(1);
        if (
            formulaBody.indexOf('[') >= 0 ||
            formulaBody.indexOf(']') >= 0 ||
            formulaBody.indexOf('{') >= 0 ||
            formulaBody.indexOf('}') >= 0 ||
            formulaBody.indexOf('#') >= 0 ||
            STATIC_REFERENCE_UNSUPPORTED_FUNCTIONS.test(formulaBody)
        ) {
            incStaticProfileCounter('static.skip.unsupportedSyntax');
            pushStaticProfileSample('unsupportedSyntax', formula);
            return false;
        }

        let scanText = this._replaceDoubleQuotedStrings(formulaBody);
        if (scanText == null) {
            return false;
        }
        const conditionalCalls = scanText.match(CONDITIONAL_AGGREGATE_CALL);
        const hasOffset = /\bOFFSET\s*\(/i.test(scanText);
        // Only normalize sheet qualifiers in the scanner. Dynamic targets and implicit
        // intersections still need the AST to determine which cells they read.
        if (!conditionalCalls && !hasOffset && scanText.includes('!') && !/['@]/.test(scanText) && hasNonAsciiToken(scanText)) {
            scanText = scanText.replace(UNQUOTED_SHEET_REFERENCE, "$1'$2'");
        }
        const identifierScanText = this._replaceQuotedSheetNames(scanText);
        // Evaluating an endpoint can introduce dependencies between the written references.
        if (COMPUTED_RANGE_ENDPOINT.test(identifierScanText)) {
            return false;
        }
        if (
            hasNonAsciiToken(identifierScanText) ||
            !this._hasOnlyStaticReferenceSafeIdentifiers(identifierScanText)
        ) {
            incStaticProfileCounter('static.skip.identifier');
            pushStaticProfileSample('identifier', formula);
            return false;
        }

        const ranges: IUnitRange[] = [];
        const maybeSheetNameMap = (this._currentConfigService as unknown as {
            getSheetNameMap?: () => Record<string, Record<string, string> | undefined>;
        }).getSheetNameMap?.();
        const sheetNameMap: Record<string, Record<string, string> | undefined> = maybeSheetNameMap ?? {};
        if (conditionalCalls) {
            const calls = ['SUMIF', 'AVERAGEIF'].flatMap((name) =>
                this._extractFunctionCalls(scanText, name));
            if (calls.length !== conditionalCalls.length) {
                return false;
            }
            for (const args of calls) {
                if (args.length !== 3) {
                    continue;
                }
                const source = this._tryParseSingleStaticReference(tree, sheetNameMap, args[0]);
                const target = this._tryParseSingleStaticReference(tree, sheetNameMap, args[2]);
                if (!source || !target ||
                    source.range.startAbsoluteRefType !== source.range.endAbsoluteRefType ||
                    target.range.startAbsoluteRefType !== target.range.endAbsoluteRefType) {
                    return false;
                }
                const endRow = Math.min(MAX_ROW_COUNT - 1, target.range.startRow + source.range.endRow - source.range.startRow);
                const endColumn = Math.min(MAX_COLUMN_COUNT - 1, target.range.startColumn + source.range.endColumn - source.range.startColumn);
                if (endRow > target.range.endRow || endColumn > target.range.endColumn) {
                    ranges.push({ ...target, range: { ...target.range, endRow, endColumn } });
                }
            }
        }
        let hasDynamicOffset = false;
        let dependencyScanText = scanText;
        if (hasOffset) {
            const offsetRanges = this._tryExtractStaticOffsetRanges(tree, sheetNameMap, scanText);
            if (offsetRanges == null) {
                if (!this._hasOnlyStaticOffsetBases(tree, sheetNameMap, scanText)) {
                    incStaticProfileCounter('static.skip.offset');
                    pushStaticProfileSample('offset', formula);
                    return false;
                }

                this._initializeAstNode(tree);
                hasDynamicOffset = true;
                incStaticProfileCounter('static.dynamicOffset');
            } else {
                ranges.push(...offsetRanges);
            }

            dependencyScanText = this._replaceFunctionFirstArguments(
                dependencyScanText,
                FUNCTION_NAMES_LOOKUP.OFFSET
            );
        }

        const lookupCalls = this._extractFunctionCalls(scanText, FUNCTION_NAMES_LOOKUP.VLOOKUP);
        const lookupRanges: IUnitRange[] = [];
        let canNarrowLookup = lookupCalls.length > 0;
        for (const args of lookupCalls) {
            const table = this._tryParseSingleStaticReference(tree, sheetNameMap, args[1] ?? '');
            const index = Number(args[2]);
            if (!table || !/^\s*\d+\s*$/.test(args[2] ?? '') || index < 1 ||
                index > table.range.endColumn - table.range.startColumn + 1) {
                canNarrowLookup = false;
                break;
            }
            lookupRanges.push(
                { ...table, range: { ...table.range, endColumn: table.range.startColumn } },
                { ...table, range: { ...table.range, startColumn: table.range.startColumn + index - 1, endColumn: table.range.startColumn + index - 1 } }
            );
        }
        if (canNarrowLookup) {
            ranges.push(...lookupRanges);
            dependencyScanText = this._replaceFunctionFirstArguments(dependencyScanText, FUNCTION_NAMES_LOOKUP.VLOOKUP, 1);
        }

        // The AST path keeps the cells used to determine a trimmed range's dimensions.
        if (TRIM_REFERENCE.test(scanText)) {
            return false;
        }
        dependencyScanText = this._maskMetadataReferences(tree, sheetNameMap, dependencyScanText);

        // Value references to whole rows need AST resolution; metadata arguments were removed above.
        if (/\$?[1-9]\d*\s*:\s*\$?[1-9]\d*/.test(this._replaceQuotedSheetNames(dependencyScanText))) {
            return false;
        }

        // Preserve the existing column-before-cell registration order.
        const cells: IUnitRange[] = [];
        let separator = dependencyScanText.indexOf('!');
        const hasIntersection = separator >= 0 && identifierScanText.includes('@');
        STATIC_REFERENCE_TOKEN.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = STATIC_REFERENCE_TOKEN.exec(dependencyScanText)) != null) {
            const end = STATIC_REFERENCE_TOKEN.lastIndex;
            if (!this._isStaticReferenceTokenBoundarySafe(dependencyScanText, match.index, end)) {
                continue;
            }

            // A skipped qualifier must never turn a cross-sheet reference into a local one.
            if (separator >= 0 && separator < end) {
                // For digit-leading qualifiers, let the AST select the intersecting
                // cell instead of adding the whole range to the dependency graph.
                if (hasIntersection && DIGIT_LEADING_SHEET_REFERENCE.test(match[0])) {
                    return false;
                }

                // A match starting after ':' may be just the last sheet of a 3D reference.
                if (separator < match.index || this._followsRangeOperator(dependencyScanText, match.index)) {
                    return false;
                }
                separator = dependencyScanText.indexOf('!', end);
            }

            // Another colon after the token can introduce cells outside either scanned endpoint.
            if (this._nextNonSpaceChar(dependencyScanText, end) === ':' && STATIC_RANGE_CONTINUATION.test(dependencyScanText.slice(end))) {
                return false;
            }

            const isColumn = match[7] != null;
            const range = isColumn
                ? this._tryCreateStaticColumnReferenceRange(tree, sheetNameMap, match)
                : this._tryCreateStaticReferenceRange(tree, sheetNameMap, match);
            if (range == null) {
                incStaticProfileCounter('static.skip.referenceParse');
                pushStaticProfileSample('referenceParse', formula);
                return false;
            }

            if (isColumn) {
                ranges.push(range);
            } else {
                cells.push(range);
            }
        }
        if (separator >= 0) {
            return false;
        }
        ranges.push(...cells);

        if (!hasDynamicOffset) {
            tree.addressFunctionNodes = [];
        }
        tree.rangeList.push(...this._dedupeStaticReferenceRanges(ranges));
        return true;
    }

    private _replaceDoubleQuotedStrings(formula: string) {
        if (!formula.includes('"') && !formula.includes("'")) {
            return formula;
        }

        let out = '';
        let start = 0;
        for (let i = 0; i < formula.length; i++) {
            const quote = formula[i];
            if (quote !== '"' && quote !== "'") {
                continue;
            }

            const open = i;
            do {
                i = formula.indexOf(quote, i + 1);
                if (i < 0) {
                    return;
                }
                if (formula[i + 1] !== quote) {
                    break;
                }
                i++;
            } while (i < formula.length);

            if (quote === "'") {
                // Argument splitting cannot treat commas or parentheses in a name as syntax.
                if (formula[i + 1] !== '!' || /[(),]/.test(formula.slice(open, i))) {
                    return;
                }
            } else {
                // Keep the delimiters so a quoted dimension cannot become an omitted argument.
                out += `${formula.slice(start, open + 1)}${' '.repeat(i - open - 1)}"`;
                start = i + 1;
            }
        }
        return start === 0 ? formula : out + formula.slice(start);
    }

    private _replaceQuotedSheetNames(formula: string) {
        if (!formula.includes("'")) {
            return formula;
        }
        return formula.replace(/'(?:(?:[^']|'')+)'(?=!)/g, (match) => ' '.repeat(match.length));
    }

    private _hasOnlyStaticReferenceSafeIdentifiers(formula: string) {
        IDENTIFIER_TOKEN.lastIndex = 0;

        let match: RegExpExecArray | null;
        while ((match = IDENTIFIER_TOKEN.exec(formula)) != null) {
            const token = match[0];
            const start = match.index;
            const end = IDENTIFIER_TOKEN.lastIndex;
            const next = this._nextNonSpaceChar(formula, end);

            if (next === '(' || next === '!' || BOOLEAN_LITERAL.test(token)) {
                continue;
            }

            if (this._looksLikeA1ReferenceAt(formula, start, end)) {
                continue;
            }

            if (this._looksLikeColumnReferencePart(formula, start, end)) {
                continue;
            }

            return false;
        }

        return true;
    }

    private _looksLikeA1ReferenceAt(formula: string, start: number, end: number) {
        const token = formula.slice(start, end);
        const fullTokenMatch = /^([A-Za-z]{1,3})([1-9]\d*)$/.exec(token);
        if (fullTokenMatch && this._columnNameToIndex(fullTokenMatch[1]) !== undefined) {
            return true;
        }

        let pos = end;
        if (formula[pos] === '$') pos++;
        if (!/\d/.test(formula[pos] ?? '')) return false;

        const col = this._columnNameToIndex(token);
        return col !== undefined;
    }

    private _looksLikeColumnReferencePart(formula: string, start: number, end: number) {
        const token = formula.slice(start, end);
        if (this._columnNameToIndex(token) === undefined) return false;

        const prev = formula[start - 1] === '$'
            ? formula[start - 2] ?? ''
            : formula[start - 1] ?? '';
        const next = formula[end] === '$'
            ? formula[end + 1] ?? ''
            : formula[end] ?? '';
        return prev === ':' || next === ':';
    }

    private _isStaticReferenceTokenBoundarySafe(formula: string, start: number, end: number) {
        const prev = formula[start - 1] ?? '';
        const next = formula[end] ?? '';

        if (/[A-Za-z0-9_.]/.test(prev)) return false;
        if (next === '(') return false;
        if (/[A-Za-z0-9_.]/.test(next)) return false;

        return true;
    }

    private _tryCreateStaticReferenceRange(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        match: RegExpExecArray
    ): IUnitRange | undefined {
        const quotedSheetName = match[1]?.replace(/''/g, '\'');
        const sheetName = quotedSheetName ?? match[2];
        const sheetId = sheetName == null
            ? tree.subUnitId
            : sheetNameMap[tree.unitId]?.[sheetName];

        if (!sheetId) {
            return undefined;
        }

        const startColumn = this._columnNameToIndex(match[3]);
        const startRow = Number(match[4]) - 1;
        const endColumn = this._columnNameToIndex(match[5] ?? match[3]);
        const endRow = Number(match[6] ?? match[4]) - 1;
        const absoluteRefTypes = getAbsoluteRefTypeWitString(match[0]);
        const endAbsoluteRefType = absoluteRefTypes.endAbsoluteRefType ?? absoluteRefTypes.startAbsoluteRefType;

        const sheetSize = this._getStaticReferenceSheetSize(tree, sheetId);
        if (
            startColumn === undefined ||
            endColumn === undefined ||
            startRow < 0 ||
            endRow < 0 ||
            Math.max(startRow, endRow) >= sheetSize.rowCount ||
            Math.max(startColumn, endColumn) >= sheetSize.columnCount
        ) {
            return undefined;
        }

        return {
            unitId: tree.unitId,
            sheetId,
            range: {
                startRow: Math.min(startRow, endRow),
                endRow: Math.max(startRow, endRow),
                startColumn: Math.min(startColumn, endColumn),
                endColumn: Math.max(startColumn, endColumn),
                startAbsoluteRefType: absoluteRefTypes.startAbsoluteRefType,
                endAbsoluteRefType,
            },
        };
    }

    private _tryCreateStaticColumnReferenceRange(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        match: RegExpExecArray
    ): IUnitRange | undefined {
        const quotedSheetName = match[1]?.replace(/''/g, '\'');
        const sheetName = quotedSheetName ?? match[2];
        const sheetId = sheetName == null
            ? tree.subUnitId
            : sheetNameMap[tree.unitId]?.[sheetName];

        if (!sheetId) {
            return undefined;
        }

        const startColumn = this._columnNameToIndex(match[3]);
        const endColumn = this._columnNameToIndex(match[7]);
        const absoluteRefTypes = getAbsoluteRefTypeWitString(match[0]);

        if (startColumn === undefined || endColumn === undefined) {
            return undefined;
        }

        const sheetSize = this._getStaticReferenceSheetSize(tree, sheetId);
        if (Math.max(startColumn, endColumn) >= sheetSize.columnCount || sheetSize.rowCount <= 0) {
            return undefined;
        }

        return {
            unitId: tree.unitId,
            sheetId,
            range: {
                startRow: 0,
                endRow: sheetSize.rowCount - 1,
                startColumn: Math.min(startColumn, endColumn),
                endColumn: Math.max(startColumn, endColumn),
                startAbsoluteRefType: absoluteRefTypes.startAbsoluteRefType,
                endAbsoluteRefType: absoluteRefTypes.endAbsoluteRefType,
                rangeType: RANGE_TYPE.COLUMN,
            },
        };
    }

    private _tryExtractStaticOffsetRanges(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        formula: string
    ): IUnitRange[] | undefined {
        const ranges: IUnitRange[] = [];
        const calls = this._extractFunctionCalls(formula, FUNCTION_NAMES_LOOKUP.OFFSET);
        // Every shared target must retain the base reference locks, regardless
        // of the sheet qualifier or which dimensions were supplied.
        const requireMovableTarget = this._currentConfigService.getFormulaData()[tree.unitId]?.[tree.subUnitId]?.[tree.row]?.[tree.column]?.si != null;
        for (const args of calls) {
            // Only built-in executors guarantee the inferred position and size.
            const checkExecutors = requireMovableTarget || needsStaticOffsetChecks(args);
            if (checkExecutors && this._functionService.getExecutor(FUNCTION_NAMES_LOOKUP.OFFSET)?.constructor !== Offset) {
                return;
            }

            const base = this._tryParseSingleStaticReference(tree, sheetNameMap, args[0]);
            if (!base || args.length < 3) {
                return;
            }

            const target = this._tryCreateStaticOffsetRange(tree, sheetNameMap, args, base, checkExecutors);
            if (target == null) {
                return;
            }
            if (requireMovableTarget) {
                // Mixed endpoints and computed arguments can change the extent at each follower.
                const { startAbsoluteRefType, endAbsoluteRefType } = base.range;
                if (startAbsoluteRefType !== endAbsoluteRefType ||
                    args.some((arg, index) => index > 0 && arg !== '' && this._tryParseInteger(arg) == null)) {
                    return;
                }
                target.range.startAbsoluteRefType = startAbsoluteRefType;
                target.range.endAbsoluteRefType = endAbsoluteRefType;
            }
            ranges.push(target);
        }
        return ranges;
    }

    private _hasOnlyStaticOffsetBases(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        formula: string
    ): boolean {
        const calls = this._extractFunctionCalls(formula, FUNCTION_NAMES_LOOKUP.OFFSET);
        return calls.length > 0 && calls.every((args) =>
            this._tryParseSingleStaticReference(tree, sheetNameMap, args[0]) != null
        );
    }

    private _maskMetadataReferences(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        formula: string
    ) {
        if (!/(?:ROW|COLUMN)S?\s*\(/i.test(formula)) {
            return formula;
        }

        let result = formula;
        for (const functionName of STATIC_REFERENCE_METADATA_FUNCTIONS) {
            result = this._replaceFunctionFirstArguments(result, functionName, 0, (argument) => {
                const reference = argument.trim();
                STATIC_REFERENCE_TOKEN.lastIndex = 0;
                const column = STATIC_REFERENCE_TOKEN.exec(reference);
                return (column?.index === 0 && column[7] != null && column[0].length === reference.length)
                    || STATIC_ROW_METADATA_REFERENCE.test(reference)
                    || this._tryParseSingleStaticReference(tree, sheetNameMap, reference) != null;
            });
        }
        return result;
    }

    private _replaceFunctionFirstArguments(
        formula: string,
        functionName: string,
        argumentIndex = 0,
        shouldMask?: (argument: string) => boolean
    ) {
        const upper = uppercaseForFunctionScan(formula);
        const target = functionName.toUpperCase();
        if (!upper.includes(target)) {
            return formula;
        }

        const masked = formula.split('');
        let searchIndex = 0;

        while (searchIndex < formula.length) {
            const functionIndex = upper.indexOf(target, searchIndex);
            if (functionIndex < 0) break;

            const before = formula[functionIndex - 1] ?? '';
            let openIndex = functionIndex + target.length;
            while (formula[openIndex] === ' ') openIndex++;

            if (/[A-Za-z0-9_.]/.test(before) || formula[openIndex] !== '(') {
                searchIndex = functionIndex + target.length;
                continue;
            }

            const closeIndex = this._findMatchingParen(formula, openIndex);
            if (closeIndex < 0) break;

            let depth = 0;
            let argumentStart = openIndex + 1;
            let currentArgument = 0;
            let argumentEnd = closeIndex;
            for (let i = openIndex + 1; i < closeIndex; i++) {
                const char = formula[i];
                if (char === '(') {
                    depth++;
                } else if (char === ')') {
                    depth--;
                } else if (char === ',' && depth === 0) {
                    if (currentArgument === argumentIndex) {
                        argumentEnd = i;
                        break;
                    }
                    currentArgument++;
                    argumentStart = i + 1;
                }
            }

            if (currentArgument === argumentIndex && (shouldMask == null || shouldMask(formula.slice(argumentStart, argumentEnd)))) {
                masked.fill(' ', argumentStart, argumentEnd);
            }
            searchIndex = closeIndex + 1;
        }

        return masked.join('');
    }

    private _tryCreateStaticOffsetRange(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        args: string[],
        base: IUnitRange,
        checkExecutors: boolean
    ): IUnitRange | undefined {
        const rowSpan = this._tryInferOffsetRowSpan(tree, sheetNameMap, args, base);
        const colOffset = this._tryParseInteger(args[2]);
        // Missing arguments inherit each dimension independently, including a blank height before a width.
        const height = args[3]
            ? this._tryInferPositiveInteger(args[3], checkExecutors)
            : base.range.endRow - base.range.startRow + 1;
        const width = args[4]
            ? this._tryInferPositiveInteger(args[4], checkExecutors)
            : base.range.endColumn - base.range.startColumn + 1;

        if (
            rowSpan == null ||
            colOffset == null ||
            height == null ||
            width == null ||
            height < 1 ||
            width < 1
        ) {
            return undefined;
        }

        const sheetSize = this._getStaticReferenceSheetSize(tree, base.sheetId);
        const startRow = base.range.startRow + rowSpan.startOffset;
        const endRow = base.range.startRow + rowSpan.endOffset + height - 1;
        const startColumn = base.range.startColumn + colOffset;
        const endColumn = startColumn + width - 1;

        if (
            startRow < 0 ||
            endRow < startRow ||
            endRow >= sheetSize.rowCount ||
            startColumn < 0 ||
            endColumn < startColumn ||
            endColumn >= sheetSize.columnCount
        ) {
            return undefined;
        }

        const target = {
            unitId: base.unitId,
            sheetId: base.sheetId,
            range: { startRow, endRow, startColumn, endColumn },
        };
        if (rowSpan.startOffset !== rowSpan.endOffset && !this._canBoundOffsetRows(tree, target, height)) {
            return undefined;
        }
        return target;
    }

    private _canBoundOffsetRows(tree: FormulaDependencyTree, target: IUnitRange, height: number): boolean {
        // Multiple rows can extend beyond the table. An unselected row containing
        // the formula would introduce a false self-reference.
        if (height !== 1) {
            return false;
        }

        const { startRow, endRow, startColumn, endColumn } = target.range;
        return target.sheetId !== tree.subUnitId ||
            tree.row < startRow || tree.row > endRow || tree.column < startColumn || tree.column > endColumn;
    }

    private _tryInferOffsetRowSpan(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        offsetArgs: string[],
        base: IUnitRange
    ) {
        const expression = offsetArgs[1];
        const numeric = this._tryParseInteger(expression);
        if (numeric != null) {
            return { startOffset: numeric, endOffset: numeric };
        }

        // Only bound a vertical table from its own anchor. An envelope for a
        // shifted selector can include unrelated dependents and create a cycle.
        const prefix = /^MATCH\s*\(/i.exec(expression);
        if (!prefix || this._functionService.getExecutor(FUNCTION_NAMES_LOOKUP.MATCH)?.constructor !== Match) {
            return undefined;
        }
        const open = prefix[0].length - 1;
        const close = this._findMatchingParen(expression, open);
        if (close < 0 || !/^\s*-\s*1\s*$/.test(expression.slice(close + 1))) {
            return undefined;
        }

        const args = this._splitTopLevelArguments(expression.slice(open + 1, close));
        // Resolve digit-leading qualifiers exactly. Recognizing the sheet name
        // must not add dependencies on unselected rows of a numeric sheet.
        if (DIGIT_LEADING_SHEET_REFERENCE.test(offsetArgs[0]) || DIGIT_LEADING_SHEET_REFERENCE.test(args[1] ?? '')) {
            return undefined;
        }
        const lookup = this._tryParseSingleStaticReference(tree, sheetNameMap, args[1] ?? '');
        if (!lookup || lookup.sheetId !== base.sheetId || lookup.unitId !== base.unitId) {
            return undefined;
        }
        const { startRow, endRow, startColumn, endColumn } = lookup.range;
        if (startRow !== base.range.startRow || startColumn !== base.range.startColumn || startColumn !== endColumn) {
            return undefined;
        }
        return { startOffset: 0, endOffset: endRow - startRow };
    }

    private _tryInferPositiveInteger(expression: string, checkExecutors: boolean) {
        const numeric = this._tryParseInteger(expression);
        if (numeric != null) {
            return numeric;
        }

        // Only infer a bound when the entire expression is a monotone function of ROW.
        const match = /^ROW\s*\(\s*\$?([1-9]\d*)\s*:\s*\$?([1-9]\d*)\s*\)(?:\s*([+*])\s*(\d+))?$/i.exec(expression);
        if (!match) {
            return undefined;
        }
        if (checkExecutors) {
            if (this._functionService.getExecutor(FUNCTION_NAMES_LOOKUP.ROW)?.constructor !== Row) {
                return;
            }
            if (match[3] === '+' &&
                this._functionService.getExecutor(FUNCTION_NAMES_META.PLUS)?.constructor !== ExcelFormulaResultPlus) {
                return;
            }
            if (match[3] === '*' &&
                this._functionService.getExecutor(FUNCTION_NAMES_META.MULTIPLY)?.constructor !== Multiply) {
                return;
            }
        }
        const last = Math.max(Number(match[1]), Number(match[2]));
        if (match[3] === '+') {
            return last + Number(match[4]);
        }
        return match[3] === '*' ? last * Number(match[4]) : last;
    }

    private _tryParseInteger(expression: string) {
        const match = /^\s*-?\d+\s*$/.exec(expression);
        return match == null ? undefined : Number(expression);
    }

    private _tryParseSingleStaticReference(
        tree: FormulaDependencyTree,
        sheetNameMap: Record<string, Record<string, string> | undefined>,
        expression: string
    ): IUnitRange | undefined {
        const normalized = expression.trim();
        STATIC_REFERENCE_TOKEN.lastIndex = 0;
        const match = STATIC_REFERENCE_TOKEN.exec(normalized);

        if (match == null || match[7] != null || match.index !== 0 || STATIC_REFERENCE_TOKEN.lastIndex !== normalized.length) {
            return undefined;
        }

        return this._tryCreateStaticReferenceRange(tree, sheetNameMap, match);
    }

    private _extractFunctionCalls(formula: string, functionName: string): string[][] {
        const calls: string[][] = [];
        const upper = uppercaseForFunctionScan(formula);
        const target = functionName.toUpperCase();
        let searchIndex = 0;

        while (searchIndex < formula.length) {
            const functionIndex = upper.indexOf(target, searchIndex);
            if (functionIndex < 0) {
                break;
            }

            const before = formula[functionIndex - 1] ?? '';
            let openIndex = functionIndex + target.length;
            while (formula[openIndex] === ' ') openIndex++;

            if (/[A-Za-z0-9_.]/.test(before) || formula[openIndex] !== '(') {
                searchIndex = functionIndex + target.length;
                continue;
            }

            const closeIndex = this._findMatchingParen(formula, openIndex);
            if (closeIndex < 0) {
                break;
            }

            calls.push(this._splitTopLevelArguments(formula.slice(openIndex + 1, closeIndex)));
            searchIndex = closeIndex + 1;
        }

        return calls;
    }

    private _findMatchingParen(text: string, openIndex: number) {
        let depth = 0;

        for (let i = openIndex; i < text.length; i++) {
            const char = text[i];

            if (char === '(') {
                depth++;
            } else if (char === ')') {
                depth--;
                if (depth === 0) {
                    return i;
                }
            }
        }

        return -1;
    }

    private _splitTopLevelArguments(text: string) {
        const args: string[] = [];
        let depth = 0;
        let start = 0;

        for (let i = 0; i < text.length; i++) {
            const char = text[i];

            if (char === '(') {
                depth++;
            } else if (char === ')') {
                depth--;
            } else if (char === ',' && depth === 0) {
                args.push(text.slice(start, i).trim());
                start = i + 1;
            }
        }

        args.push(text.slice(start).trim());
        return args;
    }

    private _getStaticReferenceSheetSize(tree: FormulaDependencyTree, sheetId: string) {
        if (sheetId === tree.subUnitId) {
            return {
                rowCount: tree.rowCount,
                columnCount: tree.columnCount,
            };
        }

        const size = this._currentConfigService.getSheetRowColumnCount(tree.unitId, sheetId);
        return {
            rowCount: size.rowCount || tree.rowCount,
            columnCount: size.columnCount || tree.columnCount,
        };
    }

    private _dedupeStaticReferenceRanges(ranges: IUnitRange[]) {
        if (ranges.length < 2) return ranges;

        const seen = new Set<string>();
        const out: IUnitRange[] = [];

        for (let i = 0; i < ranges.length; i++) {
            const range = ranges[i];
            const startAbsoluteRefType = range.range.startAbsoluteRefType ?? AbsoluteRefType.NONE;
            const endAbsoluteRefType = range.range.endAbsoluteRefType ?? startAbsoluteRefType;
            const rangeType = range.range.rangeType ?? RANGE_TYPE.NORMAL;
            const key = `${range.unitId}\0${range.sheetId}\0${range.range.startRow}\0${range.range.endRow}\0${range.range.startColumn}\0${range.range.endColumn}\0${startAbsoluteRefType}\0${endAbsoluteRefType}\0${rangeType}`;

            if (seen.has(key)) {
                continue;
            }

            seen.add(key);
            out.push(range);
        }

        return out;
    }

    private _columnNameToIndex(name: string) {
        let index = 0;

        for (let i = 0; i < name.length; i++) {
            const code = name.charCodeAt(i);
            const upper = code >= 97 && code <= 122 ? code - 32 : code;

            if (upper < 65 || upper > 90) {
                return undefined;
            }

            index = index * 26 + upper - 64;
        }

        const zeroBased = index - 1;
        return zeroBased >= 0 && zeroBased < 16_384 ? zeroBased : undefined;
    }

    private _followsRangeOperator(text: string, start: number): boolean {
        for (let i = start - 1; i >= 0; i--) {
            if (!/\s/.test(text[i])) {
                return text[i] === ':';
            }
        }
        return false;
    }

    private _nextNonSpaceChar(text: string, index: number) {
        for (let i = index; i < text.length; i++) {
            if (text[i] !== ' ') return text[i];
        }

        return '';
    }

    protected _createFDtree(unitId: string, sheetId: string, row: number, column: number, unitData: IUnitData, formulaDataItem: IFormulaDataItem) {
        const { f: formulaString } = formulaDataItem;

        const FDtree = new FormulaDependencyTree(generateRandomDependencyTreeId(this._dependencyManagerService));

        const sheetItem = unitData[unitId][sheetId];

        // const node = generateAstNode(unitId, formulaString, this._lexer, this._astTreeBuilder, this._currentConfigService);

        // FDtree.node = node;
        FDtree.formula = formulaString;
        FDtree.unitId = unitId;
        FDtree.subUnitId = sheetId;
        FDtree.row = row;
        FDtree.column = column;

        // FDtree.refOffsetX = x;
        // FDtree.refOffsetY = y;

        FDtree.rowCount = sheetItem.rowCount;
        FDtree.columnCount = sheetItem.columnCount;

        return FDtree;
    }

    private _getSharedAnchorIndex(tree: IFormulaCalculationTree) {
        if (tree.formulaId != null) {
            return this._dependencyManagerService.getOtherFormulaDependencyAtOffset(tree.unitId, tree.subUnitId, tree.formulaId, 0, 0);
        }
        return this._dependencyManagerService.getFormulaDependency(
            tree.unitId,
            tree.subUnitId,
            tree.row - tree.refOffsetY,
            tree.column - tree.refOffsetX
        );
    }

    /** Materialize the public tree view from the same indexed plan used for execution. */
    async generate(isCalculateTreeModel = false): Promise<IFormulaDependencyTree[]> {
        const { calculationOrderResult, dependencyTree } = await this.generatePro(isCalculateTreeModel, false, true);
        const anchors = new Map<number, FormulaDependencyTree>();
        const materialize = (index: number, record: IFormulaCalculationTree) => {
            let tree = anchors.get(index);
            if (!tree) {
                tree = new FormulaDependencyTree(index);
                Object.assign(tree, record);
                tree.rangeList = record.rangeList ?? [];
                if (record.formula) {
                    tree.node = this.getCachedCalculationNodeData(index)?.node ?? this._getTreeNode(record);
                }
                anchors.set(index, tree);
            }
            return tree;
        };
        const trees: IFormulaDependencyTree[] = [];
        for (const group of calculationOrderResult.calculationForest) {
            for (const item of group.plan) {
                const indices = item.type === 'node' ? [item.nodeIndex] : item.nodeIndices;
                for (const index of indices) {
                    const record = dependencyTree.get(index);
                    if (!record) continue;
                    let tree: IFormulaDependencyTree;
                    const anchorIndex = (record.refOffsetX || record.refOffsetY)
                        ? this._getSharedAnchorIndex(record)
                        : undefined;
                    const anchor = anchorIndex === undefined ? undefined : dependencyTree.get(anchorIndex);
                    if (anchor && anchorIndex !== undefined) {
                        const follower = new FormulaDependencyTreeVirtual();
                        follower.treeId = index;
                        follower.refTree = materialize(anchorIndex, anchor);
                        follower.refOffsetX = record.refOffsetX;
                        follower.refOffsetY = record.refOffsetY;
                        follower.type = record.type ?? FormulaDependencyTreeType.NORMAL_FORMULA;
                        tree = follower;
                    } else {
                        tree = materialize(index, record);
                    }
                    this._dependencyManagerService.forEachPrecedentNodeByIndex(index, (id) => tree.children.add(id));
                    this._dependencyManagerService.forEachDependentNodeByIndex(index, (id) => tree.parents.add(id));
                    tree.cycleGroup = item.type === 'cycle' ? indices.join(',') : undefined;
                    trees.push(tree);
                }
            }
        }
        return trees.reverse();
    }
}
