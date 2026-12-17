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

import type { IAccessor, IRange, ISheetDataValidationRule } from '@univerjs/core';
import type { IMoveRangeCommandParams } from '@univerjs/sheets';
import {
    DataValidationType,
    generateRandomId,
    getIntersectRange,
    isFormulaString,
    IUniverInstanceService,
    moveRangeByOffset,
    Rectangle,
} from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import {
    deserializeRangeWithSheetWithCache,
    generateStringWithSequence,
    LexerTreeBuilder,
    sequenceNodeType,
    serializeRangeToRefString,
} from '@univerjs/engine-formula';
import { EffectRefRangId, getSheetCommandTarget } from '@univerjs/sheets';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { shouldOffsetFormulaByRange } from './formula';

function isList(type: ISheetDataValidationRule['type']) {
    return type === DataValidationType.LIST || type === DataValidationType.LIST_MULTIPLE;
}

export function copyDataValidationRule(
    accessor: IAccessor,
    source: ISheetDataValidationRule,
    ranges: IRange[],
    sameSheet: boolean
): ISheetDataValidationRule {
    const list = isList(source.type);
    const offset = (formula: string | undefined) => {
        if (!formula || !isFormulaString(formula)) {
            return formula;
        }
        const x = ranges[0].startColumn - source.ranges[0].startColumn;
        const y = ranges[0].startRow - source.ranges[0].startRow;
        return accessor.get(LexerTreeBuilder).moveFormulaRefOffset(formula, x, y);
    };
    const translate = list || shouldOffsetFormulaByRange(source.type, accessor.get(DataValidatorRegistryService));
    const formula1 = translate ? offset(source.formula1) : source.formula1;
    // A dropdown shares one source across its cells. A shifted source needs its own rule.
    if (sameSheet && !(list && formula1 !== source.formula1)) {
        return source;
    }
    const formula2 = translate ? offset(source.formula2) : source.formula2;
    return { ...source, uid: generateRandomId(), ranges, formula1, formula2 };
}

// Project the cut boundaries onto the cells whose relative references fall entirely inside the cut.
// A locked endpoint never crosses a boundary as the validated cell changes.
function splitValidationRangesByReference(groups: IRange[][], ref: IRange, anchor: IRange, from: IRange, to: IRange) {
    const next = moveRangeByOffset(ref, 1, 1);
    const bounds = { ...to };
    for (const key of ['startRow', 'endRow', 'startColumn', 'endColumn'] as const) {
        const start = key === 'startRow' || key === 'startColumn';
        if (next[key] !== ref[key]) {
            const origin = key === 'startRow' || key === 'endRow' ? anchor.startRow : anchor.startColumn;
            bounds[key] += origin - ref[key];
        } else if (start ? ref[key] < from[key] : ref[key] > from[key]) {
            return groups;
        } else {
            // A fixed reference inside the cut places no restriction on this host axis.
            bounds[key] = start ? 0 : Number.MAX_SAFE_INTEGER;
        }
    }
    if (bounds.startRow > bounds.endRow || bounds.startColumn > bounds.endColumn) {
        return groups;
    }
    return groups.flatMap((ranges) => {
        const inside: IRange[] = [];
        const outside: IRange[] = [];
        for (const range of ranges) {
            const overlap = getIntersectRange(range, bounds);
            if (overlap) {
                inside.push(overlap);
                outside.push(...Rectangle.subtract(range, overlap));
            } else {
                outside.push(range);
            }
        }
        return inside.length && outside.length ? [inside, outside] : [ranges];
    });
}

export function moveDataValidationRules(
    accessor: IAccessor,
    source: ISheetDataValidationRule,
    ranges: IRange[],
    params: IMoveRangeCommandParams & { fromUnitId: string; toSubUnitId: string }
): ISheetDataValidationRule[] {
    const { fromUnitId, fromSubUnitId, toSubUnitId, fromRange, toRange } = params;
    const formulas = [source.formula1, source.formula2];
    if (!formulas.some((value) => value && isFormulaString(value) && /[!$]/.test(value))) {
        return [copyDataValidationRule(accessor, source, ranges, false)];
    }

    const lexer = accessor.get(LexerTreeBuilder);
    const refs = accessor.get(FormulaRefRangeService);
    const perCell = shouldOffsetFormulaByRange(source.type, accessor.get(DataValidatorRegistryService));
    const sourceSheet = getSheetCommandTarget(accessor.get(IUniverInstanceService), {
        unitId: fromUnitId,
        subUnitId: fromSubUnitId,
    })?.worksheet.getName();
    const groups = groupTransferredValidationFormulas(lexer, source, ranges, {
        fromUnitId,
        sourceSheet,
        fromRange,
        toRange,
        perCell,
        anchor: source.ranges[0],
    }, (formula) => refs.transformFormulaByEffectCommand(fromUnitId, toSubUnitId, formula, {
        id: EffectRefRangId.MoveRangeCommandId,
        params,
    }));
    return groups.map((group) => ({ ...source, uid: generateRandomId(), ...group }));
}

function groupTransferredValidationFormulas(
    lexer: LexerTreeBuilder,
    source: ISheetDataValidationRule,
    ranges: IRange[],
    context: { fromUnitId: string; sourceSheet?: string; fromRange: IRange; toRange: IRange; perCell: boolean; anchor: IRange },
    transform: (formula: string) => string
) {
    const { fromUnitId, sourceSheet, fromRange, toRange, perCell, anchor } = context;
    const formulas = [source.formula1, source.formula2];
    const translateLocal = perCell || isList(source.type);
    const sequences = formulas.map((value) => value && isFormulaString(value) ? lexer.sequenceNodesBuilder(value) : null);
    let groups = [ranges];
    if (perCell) {
        for (const node of sequences.flat()) {
            if (!node || typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                continue;
            }
            const ref = deserializeRangeWithSheetWithCache(node.token);
            const localLock = !ref.sheetName && !ref.unitId && node.token.includes('$');
            if (localLock || (ref.sheetName === sourceSheet && (!ref.unitId || ref.unitId === fromUnitId))) {
                groups = splitValidationRangesByReference(groups, ref.range, anchor, fromRange, toRange);
            }
        }
    }

    return groups.map((group) => {
        const first = Rectangle.sort(group)[0];
        const x = first.startColumn - anchor.startColumn;
        const y = first.startRow - anchor.startRow;
        const sourceX = x - (toRange.startColumn - fromRange.startColumn);
        const sourceY = y - (toRange.startRow - fromRange.startRow);
        const [formula1, formula2] = sequences.map((nodes, index) => {
            if (!nodes) {
                return formulas[index];
            }
            const expanded = nodes.map((node) => {
                if (typeof node === 'string') {
                    return node;
                }
                if (node.nodeType === sequenceNodeType.STRING) {
                    return `"${node.token.slice(1, -1).replace(/"/g, '""')}"`;
                }
                if (node.nodeType !== sequenceNodeType.REFERENCE) {
                    return node;
                }
                const qualified = node.token.includes('!');
                // Locks constrain expansion at the original cell. A cut still moves the referenced cells.
                if (!qualified && sourceSheet && node.token.includes('$')) {
                    const ref = deserializeRangeWithSheetWithCache(node.token);
                    const range = perCell ? moveRangeByOffset(ref.range, sourceX, sourceY) : ref.range;
                    if (Rectangle.contains(fromRange, range)) {
                        return serializeRangeToRefString({ ...ref, range, sheetName: sourceSheet });
                    }
                }
                const dx = qualified ? sourceX : x;
                const dy = qualified ? sourceY : y;
                if ((!dx && !dy) || !(qualified ? perCell : translateLocal)) {
                    return node;
                }
                return lexer.moveFormulaRefOffset(`=${node.token}`, dx, dy).slice(1);
            });
            return transform(`=${generateStringWithSequence(expanded)}`);
        });
        return { ranges: group, formula1, formula2 };
    });
}
