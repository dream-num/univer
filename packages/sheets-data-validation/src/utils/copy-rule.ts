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
} from '@univerjs/engine-formula';
import { EffectRefRangId, getSheetCommandTarget } from '@univerjs/sheets';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { shouldOffsetFormulaByRange } from './formula';

export function copyDataValidationRule(
    accessor: IAccessor,
    source: ISheetDataValidationRule,
    ranges: IRange[],
    sameSheet: boolean
): ISheetDataValidationRule {
    const list = source.type === DataValidationType.LIST || source.type === DataValidationType.LIST_MULTIPLE;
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
export function splitValidationRangesByReference(groups: IRange[][], ref: IRange, anchor: IRange, from: IRange, to: IRange) {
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
    if (!formulas.some((value) => value?.includes('!') && isFormulaString(value))) {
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

// Replaying a cut against edited criteria must use the same anchor and qualifier rules as the original transfer.
export function groupTransferredValidationFormulas(
    lexer: LexerTreeBuilder,
    source: Pick<ISheetDataValidationRule, 'formula1' | 'formula2'>,
    ranges: IRange[],
    context: { fromUnitId: string; sourceSheet?: string; fromRange: IRange; toRange: IRange; perCell: boolean; anchor: IRange },
    transform: (formula: string) => string
) {
    const { fromUnitId, sourceSheet, fromRange, toRange, perCell, anchor } = context;
    const formulas = [source.formula1, source.formula2];
    const sequences = formulas.map((value) => value && isFormulaString(value) ? lexer.sequenceNodesBuilder(value) : null);
    let groups = [ranges];
    if (perCell) {
        for (const node of sequences.flat()) {
            if (!node || typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                continue;
            }
            const ref = deserializeRangeWithSheetWithCache(node.token);
            if (ref.sheetName === sourceSheet && (!ref.unitId || ref.unitId === fromUnitId)) {
                groups = splitValidationRangesByReference(groups, ref.range, anchor, fromRange, toRange);
            }
        }
    }

    return groups.map((group) => {
        const first = Rectangle.sort(group)[0];
        const x = first.startColumn - anchor.startColumn;
        const y = first.startRow - anchor.startRow;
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
                // Qualified addresses expand at the original cell. Local addresses follow the new anchor.
                const qualified = node.token.includes('!');
                const dx = qualified ? x - (toRange.startColumn - fromRange.startColumn) : x;
                const dy = qualified ? y - (toRange.startRow - fromRange.startRow) : y;
                if ((!dx && !dy) || (qualified && !perCell)) {
                    return node;
                }
                return lexer.moveFormulaRefOffset(`=${node.token}`, dx, dy).slice(1);
            });
            return transform(`=${generateStringWithSequence(expanded)}`);
        });
        return { ranges: group, formula1, formula2 };
    });
}
