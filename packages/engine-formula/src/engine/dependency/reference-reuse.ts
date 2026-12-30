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

import type { Ctor, IUnitRange } from '@univerjs/core';
import type { BaseFunction } from '../../functions/base-function';
import type { AstRootNode } from '../ast-node/ast-root-node';
import type { BaseAstNode } from '../ast-node/base-ast-node';
import type { FormulaDependencyTree } from './dependency-tree';
import { Column } from '../../functions/lookup/column';
import { Index } from '../../functions/lookup/index/index';
import { Indirect } from '../../functions/lookup/indirect';
import { Match } from '../../functions/lookup/match';
import { Row } from '../../functions/lookup/row';
import { Vlookup } from '../../functions/lookup/vlookup';
import { Mod } from '../../functions/math/mod';
import { Power } from '../../functions/math/power';
import { Divided } from '../../functions/meta/divided';
import { ExcelFormulaResultMinus } from '../../functions/meta/minus';
import { Multiply } from '../../functions/meta/multiply';
import { ExcelFormulaResultPlus } from '../../functions/meta/plus';
import { ExcelConcatenate } from '../../functions/text/concatenate';
import { FunctionNode } from '../ast-node/function-node';
import { NodeType } from '../ast-node/node-type';
import { OperatorNode } from '../ast-node/operator-node';

// Owned by one sheet's registration pass. Never store these plans on calculation trees.
export interface IInitialReferencePlan {
    node: AstRootNode;
    addresses: BaseAstNode[];
    target: IUnitRange;
    ranges: IUnitRange[];
    positions?: IPositionRanges;
}

export interface IPositionRanges {
    period: number;
    ranges: Map<number, IUnitRange[]>;
}

// These plans assume built-in semantics for addresses and position equivalence.
// A replacement registered by a factory can inherit BaseFunction.isCustom() === false.
const REUSABLE_EXECUTORS = new Map<string, Ctor<BaseFunction>>([
    ['INDIRECT', Indirect],
    ['MOD', Mod],
    ['ROW', Row],
    ['COLUMN', Column],
    ['INDEX', Index],
    ['MATCH', Match],
    ['VLOOKUP', Vlookup],
    ['+', ExcelFormulaResultPlus],
    ['-', ExcelFormulaResultMinus],
    ['*', Multiply],
    ['/', Divided],
    ['&', ExcelConcatenate],
    ['^', Power],
]);

function isReusable(node: BaseAstNode): boolean {
    if (node.getDefinedNames()?.length || node.isAsync() || node.isForcedCalculateFunction()) {
        return false;
    }
    switch (node.nodeType) {
        case NodeType.VALUE:
        case NodeType.REFERENCE:
            return true;
        case NodeType.OPERATOR:
        case NodeType.FUNCTION: {
            const implementation = REUSABLE_EXECUTORS.get(node.getToken());
            if (!implementation || !(node instanceof FunctionNode || node instanceof OperatorNode)) {
                return false;
            }
            if (!node.usesExecutor(implementation)) {
                return false;
            }
            return node.getChildren().every(isReusable);
        }
        case NodeType.UNION:
        case NodeType.PREFIX:
        case NodeType.ROOT:
            return node.getChildren().every(isReusable);
        default:
            return false;
    }
}

function isConstant(node: BaseAstNode): boolean {
    if (node.nodeType === NodeType.VALUE) {
        return true;
    }
    return (node.nodeType === NodeType.OPERATOR || (node.nodeType === NodeType.FUNCTION && node.getToken() === 'MOD')) &&
        node.getChildren().every(isConstant);
}

// Inspect the actual text before the interpreter clears the argument values. R1C1
// permits implicit current coordinates even without brackets, e.g. RC1 and R1C.
export function isAbsoluteIndirect(node: BaseAstNode): boolean {
    if (node.getToken() !== 'INDIRECT' || !node.getChildren().every(isConstant)) {
        return false;
    }
    const [address, style] = node.getChildren();
    const value = address?.getValue();
    const text = value && 'getValue' in value ? value.getValue() : undefined;
    if (typeof text !== 'string') {
        return false;
    }
    if (style == null || style.getToken() === '1') {
        return /^(?:[^!#[\]]+!)?\$?[A-Z]{1,3}\$?[1-9]\d*$/i.test(text);
    }
    return style.getToken() === '0' && /^(?:[^!#[\]]+!)?R[1-9]\d*C[1-9]\d*$/i.test(text);
}

export function initialReferenceKey(formula: string): string {
    if (!formula.includes('MOD(') || formula.includes("'")) {
        return formula;
    }
    // Only the lookup key changes. Keep strings opaque and restrict MOD to small
    // nonnegative integer literals, where its remainder is exact.
    const literals = /"(?:[^"]|"")*"|([=(,+\-*/&])MOD\((\d{1,7}),([1-9]\d{0,6})\)/g;
    return formula.replace(literals, (token, before, n, divisor) => {
        if (!before) {
            return token;
        }
        return `${before}MOD(${Number(n) % Number(divisor)},${divisor})`;
    });
}

function isSpan(node: BaseAstNode): boolean {
    return node.nodeType === NodeType.UNION && node.getToken() === ':' && node.getChildren().length === 2 &&
        node.getChildren().every((child) => child.nodeType === NodeType.REFERENCE);
}

function isColumnVector(node: BaseAstNode): boolean {
    if (!isSpan(node)) {
        return false;
    }
    const columns = node.getChildren().map((child) => /(?:^|!)\$?([A-Z]+)\$?\d+$/.exec(child.getToken())?.[1]);
    return columns[0] != null && columns[0] === columns[1];
}

// Only a strictly positive scalar selector guarantees that INDEX on a column
// returns a single cell. A zero index can return the whole column, making @
// depend on the current row even when two selectors have the same value.
function columnIndexPeriod(index: BaseAstNode): number | undefined {
    const [source, selector] = index.getChildren();
    if (index.getToken() !== 'INDEX' || index.getChildren().length !== 2 || !isColumnVector(source)) {
        return;
    }

    // Exact MATCH on a fixed vector preserves the position equivalence of its key.
    if (selector.getToken() === 'MATCH') {
        const [key, search, mode] = selector.getChildren();
        if (selector.getChildren().length === 3 && isColumnVector(search) && mode.getToken() === '0') {
            return columnIndexPeriod(key);
        }
        return;
    }

    return cyclicSelectorPeriod(selector);
}

function cyclicSelectorPeriod(selector: BaseAstNode): number | undefined {
    // Recognize a bounded, one-based cyclic selector. All other selectors must
    // use the interpreter at the original coordinates.
    const [mod, one] = selector.getChildren();
    if (selector.getToken() !== '+' || one?.getToken() !== '1' || mod.getToken() !== 'MOD' || mod.getChildren().length !== 2) {
        return;
    }
    const [product, period] = mod.getChildren();
    if (product.getToken() !== '*' || period.nodeType !== NodeType.VALUE || !/^[1-9]\d{0,5}$/.test(period.getToken())) {
        return;
    }
    const [row, column] = product.getChildren();
    if (row?.getToken() === 'ROW' && column?.getToken() === 'COLUMN' && !row.getChildren().length && !column.getChildren().length) {
        return Number(period.getToken());
    }
}

function lookupPeriod(node: BaseAstNode): number | undefined {
    const [index] = node.getChildren();
    if (node.nodeType === NodeType.PREFIX && node.getToken() === '@' && index) {
        return columnIndexPeriod(index);
    }
}

function signature(node: BaseAstNode): unknown {
    return [node.nodeType, node.getToken(), node.getChildren().map(signature)];
}

export function positionIndex(tree: FormulaDependencyTree, period: number): number {
    return ((tree.row + 1) * (tree.column + 1)) % period;
}

export function rememberPosition(group: IPositionRanges, index: number, ranges: IUnitRange[]) {
    if (group.ranges.size < 16384) {
        group.ranges.set(index, ranges);
    }
}

export function createReferencePlan(
    tree: FormulaDependencyTree,
    target: IUnitRange,
    references: BaseAstNode[],
    positions: Map<string, IPositionRanges>
): IInitialReferencePlan | undefined {
    const { node, addressFunctionNodes, rangeList } = tree;
    if (!node || !isReusable(node) || references.length !== rangeList.length || rangeList.length > 32) {
        return;
    }

    const plan: IInitialReferencePlan = { node, addresses: addressFunctionNodes, target, ranges: rangeList };
    const computed = references.filter((ref) => ref.nodeType !== NodeType.REFERENCE && !isSpan(ref));
    if (!computed.length) {
        return plan;
    }

    const period = computed.length === 1 && lookupPeriod(computed[0]);
    if (!period) {
        return;
    }
    // Share only the ordered static precedents. The INDIRECT target belongs to
    // the formula plan and is always registered separately for each cell.
    const key = JSON.stringify(references.map(signature));
    let group = positions.get(key);
    if (!group) {
        if (positions.size >= 8) {
            return;
        }
        group = { period, ranges: new Map() };
        positions.set(key, group);
    }
    rememberPosition(group, positionIndex(tree, period), rangeList);
    plan.positions = group;
    return plan;
}
