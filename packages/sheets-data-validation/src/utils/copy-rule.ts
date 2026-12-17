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

import type { IAccessor, IRange, ISheetDataValidationRule, Worksheet } from '@univerjs/core';
import type { ISequenceNode } from '@univerjs/engine-formula';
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
        if (Number.isNaN(ref[key])) {
            continue;
        }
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

// A relative reference can follow the cut for just part of a rule. Partition on the
// source sheet for retained cells and on the destination sheet for transferred cells.
function splitValidationRangesForCut(
    nodes: (ISequenceNode | string | null | undefined)[],
    ranges: IRange[],
    anchor: IRange,
    sheet: Worksheet,
    from: IRange,
    to?: IRange
) {
    let groups = [ranges];
    for (const node of nodes) {
        if (!node || typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
            continue;
        }
        const ref = deserializeRangeWithSheetWithCache(node.token);
        const local = !ref.sheetName && !ref.unitId;
        const onSource = ref.sheetName === sheet.getName() && (!ref.unitId || ref.unitId === sheet.getUnitId());
        if (onSource || (local && (!to || node.token.includes('$')))) {
            groups = splitValidationRangesByReference(groups, ref.range, anchor, from, to ?? from);
        }
    }
    return groups;
}

export function rebaseValidationRule(
    accessor: IAccessor,
    sheet: Worksheet,
    rule: ISheetDataValidationRule,
    ranges: IRange[],
    perCell: boolean,
    cut?: IMoveRangeCommandParams
) {
    const lexer = accessor.get(LexerTreeBuilder);
    const anchor = rule.ranges[0];
    const groups = cut && perCell
        ? splitValidationRangesForCut(
            [rule.formula1, rule.formula2].flatMap((formula) => {
                if (!formula || !isFormulaString(formula)) {
                    return [];
                }
                return lexer.sequenceNodesBuilder(formula) ?? [];
            }),
            ranges,
            anchor,
            sheet,
            cut.fromRange
        )
        : [ranges];

    return groups.map((group) => {
        const sorted = groups.length > 1 ? Rectangle.sort(group) : group;
        const x = sorted[0].startColumn - anchor.startColumn;
        const y = sorted[0].startRow - anchor.startRow;
        const transform = (value?: string) => {
            if (!value || !isFormulaString(value)) {
                return value;
            }
            // Expand at the retained cell before following references into the cut.
            const expanded = perCell && (x || y) ? lexer.moveFormulaRefOffset(value, x, y) : value;
            return cut
                ? accessor.get(FormulaRefRangeService).transformFormulaByEffectCommand(sheet.getUnitId(), sheet.getSheetId(), expanded, {
                    id: EffectRefRangId.MoveRangeCommandId,
                    params: cut,
                })
                : expanded;
        };
        return { ranges: sorted, formula1: transform(rule.formula1), formula2: transform(rule.formula2) };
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
    if (!formulas.some((value) => value && isFormulaString(value) && (isList(source.type) || /[!$]/.test(value)))) {
        return [copyDataValidationRule(accessor, source, ranges, false)];
    }

    const lexer = accessor.get(LexerTreeBuilder);
    const refs = accessor.get(FormulaRefRangeService);
    const perCell = shouldOffsetFormulaByRange(source.type, accessor.get(DataValidatorRegistryService));
    const sourceSheet = getSheetCommandTarget(accessor.get(IUniverInstanceService), {
        unitId: fromUnitId,
        subUnitId: fromSubUnitId,
    })?.worksheet;
    const groups = groupTransferredValidationFormulas(lexer, source, ranges, {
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
    context: { sourceSheet?: Worksheet; fromRange: IRange; toRange: IRange; perCell: boolean; anchor: IRange },
    transform: (formula: string) => string
) {
    const { sourceSheet, fromRange, toRange, perCell, anchor } = context;
    const formulas = [source.formula1, source.formula2];
    const sourceName = sourceSheet?.getName();
    const moveX = toRange.startColumn - fromRange.startColumn;
    const moveY = toRange.startRow - fromRange.startRow;
    const list = isList(source.type);
    const sequences = formulas.map((value) => value && isFormulaString(value) ? lexer.sequenceNodesBuilder(value) : null);
    const groups = perCell && sourceSheet
        ? splitValidationRangesForCut(sequences.flat(), ranges, anchor, sourceSheet, fromRange, toRange)
        : [ranges];

    // Resolve locks and shared dropdown sources on the original sheet. The move
    // transform then redirects only the references fully contained in the cut.
    function qualifySource(token: string, sourceX: number, sourceY: number) {
        if (!sourceName || token.includes('!') || (!list && !token.includes('$'))) {
            return;
        }
        const ref = deserializeRangeWithSheetWithCache(token);
        const range = perCell ? moveRangeByOffset(ref.range, sourceX, sourceY) : ref.range;
        return serializeRangeToRefString({ ...ref, range, sheetName: sourceName });
    }

    return groups.map((group) => {
        const first = Rectangle.sort(group)[0];
        const x = first.startColumn - anchor.startColumn;
        const y = first.startRow - anchor.startRow;
        const sourceX = x - moveX;
        const sourceY = y - moveY;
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
                const sourceRef = qualifySource(node.token, sourceX, sourceY);
                if (sourceRef) {
                    return sourceRef;
                }
                const qualified = node.token.includes('!');
                const dx = qualified ? sourceX : x;
                const dy = qualified ? sourceY : y;
                if ((!dx && !dy) || !perCell) {
                    return node;
                }
                return lexer.moveFormulaRefOffset(`=${node.token}`, dx, dy).slice(1);
            });
            return transform(`=${generateStringWithSequence(expanded)}`);
        });
        return { ranges: group, formula1, formula2 };
    });
}
