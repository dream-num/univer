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
    AbsoluteRefType,
    DataValidationType,
    generateRandomId,
    getIntersectRange,
    isFormulaString,
    isValidRange,
    IUniverInstanceService,
    moveRangeByOffset,
    Range,
    RANGE_TYPE,
    Rectangle,
} from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import {
    deserializeRangeWithSheetWithCache,
    ErrorType,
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
    // Both endpoints must stay inside the cut. A relative endpoint can pass
    // the locked endpoint as a rule expands, so check both limits on each axis.
    for (const [start, end] of [['startRow', 'endRow'], ['startColumn', 'endColumn']] as const) {
        bounds[start] = 0;
        bounds[end] = Number.MAX_SAFE_INTEGER;
        for (const key of [start, end]) {
            if (next[key] === ref[key]) {
                if (ref[key] < from[start] || ref[key] > from[end]) {
                    return groups;
                }
            } else {
                const offset = anchor[start] - ref[key];
                bounds[start] = Math.max(bounds[start], to[start] + offset);
                bounds[end] = Math.min(bounds[end], to[end] + offset);
            }
        }
        if (bounds[start] > bounds[end]) {
            return groups;
        }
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

// Only some cells in a rule may reference the cut. Retained rules can belong to
// any sheet, but unqualified references are local to the rule's original sheet.
function splitValidationRangesForCut(
    nodes: (ISequenceNode | string | null | undefined)[],
    ranges: IRange[],
    anchor: IRange,
    sourceSheet: Worksheet,
    from: IRange,
    context: { owner: Worksheet } | { destination: IRange }
) {
    const to = 'destination' in context ? context.destination : undefined;
    const localToSource = !('owner' in context) || context.owner === sourceSheet;
    let groups = [ranges];
    for (const node of nodes) {
        if (!node || typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
            continue;
        }
        const ref = deserializeRangeWithSheetWithCache(node.token);
        const local = localToSource && !ref.sheetName && !ref.unitId;
        const onSource = ref.sheetName === sourceSheet.getName() && (!ref.unitId || ref.unitId === sourceSheet.getUnitId());
        if (onSource || (local && (!to || node.token.includes('$')))) {
            // The omitted axis of a whole-row or whole-column reference is fixed
            // to the source sheet, independent of the host sheet's dimensions.
            const range = ref.range.rangeType === RANGE_TYPE.COLUMN || ref.range.rangeType === RANGE_TYPE.ROW
                ? { ...ref.range, ...Range.transformRange(ref.range, sourceSheet) }
                : ref.range;
            groups = splitValidationRangesByReference(groups, range, anchor, from, to ?? from);
        }
    }
    return groups;
}

function mapCutReferences(nodes: (string | ISequenceNode)[], transform: (token: string) => string) {
    const expanded = nodes.map((node) => {
        if (typeof node === 'string') {
            return node;
        }
        if (node.nodeType === sequenceNodeType.STRING) {
            return `"${node.token.slice(1, -1).replace(/"/g, '""')}"`;
        }
        return node.nodeType === sequenceNodeType.REFERENCE ? transform(node.token) : node;
    });
    return `=${generateStringWithSequence(expanded)}`;
}

function offsetCutReference(lexer: LexerTreeBuilder, token: string, x: number, y: number, sourceName?: string) {
    if (!sourceName && !x && !y) {
        return token;
    }
    const ref = deserializeRangeWithSheetWithCache(token);
    const range = moveRangeByOffset(ref.range, x, y);
    const flipRows = range.startRow > range.endRow;
    const flipColumns = range.startColumn > range.endColumn;
    if (!flipRows && !flipColumns && !sourceName) {
        return lexer.moveFormulaRefOffset(`=${token}`, x, y).slice(1);
    }
    if (!isValidRange(range)) {
        return ErrorType.REF;
    }
    // Parsing orders the coordinates but keeps the locks in token order.
    // If a relative endpoint passes a fixed one, move the lock with its coordinate.
    const start = range.startAbsoluteRefType ?? AbsoluteRefType.NONE;
    const end = range.endAbsoluteRefType ?? AbsoluteRefType.NONE;
    const normalized = {
        ...range,
        startRow: flipRows ? range.endRow : range.startRow,
        endRow: flipRows ? range.startRow : range.endRow,
        startColumn: flipColumns ? range.endColumn : range.startColumn,
        endColumn: flipColumns ? range.startColumn : range.endColumn,
        startAbsoluteRefType: ((flipRows ? end : start) & AbsoluteRefType.ROW) | ((flipColumns ? end : start) & AbsoluteRefType.COLUMN),
        endAbsoluteRefType: ((flipRows ? start : end) & AbsoluteRefType.ROW) | ((flipColumns ? start : end) & AbsoluteRefType.COLUMN),
    };
    return serializeRangeToRefString({ ...ref, range: normalized, sheetName: sourceName ?? ref.sheetName });
}

export function rebaseValidationRule(
    accessor: IAccessor,
    sheet: Worksheet,
    rule: ISheetDataValidationRule,
    ranges: IRange[],
    perCell: boolean,
    cut?: { sourceSheet: Worksheet; params: IMoveRangeCommandParams }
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
            cut.sourceSheet,
            cut.params.fromRange,
            { owner: sheet }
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
            let expanded = value;
            if (perCell && (x || y)) {
                const nodes = cut && value.includes('$') && value.includes(':') && lexer.sequenceNodesBuilder(value);
                expanded = nodes
                    ? mapCutReferences(nodes, (token) => offsetCutReference(lexer, token, x, y))
                    : lexer.moveFormulaRefOffset(value, x, y);
            }
            return cut
                ? accessor.get(FormulaRefRangeService).transformFormulaByEffectCommand(sheet.getUnitId(), sheet.getSheetId(), expanded, {
                    id: EffectRefRangId.MoveRangeCommandId,
                    params: cut.params,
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
        ? splitValidationRangesForCut(sequences.flat(), ranges, anchor, sourceSheet, fromRange, { destination: toRange })
        : [ranges];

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
            const expanded = mapCutReferences(nodes, (token) => {
                // Locks and shared dropdown sources resolve at the original cell.
                const qualified = token.includes('!');
                const qualify = !qualified && (list || token.includes('$'));
                const dx = perCell ? (qualified || qualify ? sourceX : x) : 0;
                const dy = perCell ? (qualified || qualify ? sourceY : y) : 0;
                return offsetCutReference(lexer, token, dx, dy, qualify ? sourceName : undefined);
            });
            return transform(expanded);
        });
        return { ranges: group, formula1, formula2 };
    });
}
