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

import type { IMutationInfo, IRange, IUnitRangeWithName, Workbook } from '@univerjs/core';
import type { ISequenceNode } from '@univerjs/engine-formula';
import type { EffectRefRangeParams } from '@univerjs/sheets';
import {
    AbsoluteRefType,
    Disposable,
    DisposableCollection,
    getIntersectRange,
    Inject,
    isFormulaString,
    IUniverInstanceService,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    moveRangeByOffset,
    RANGE_TYPE,
    Rectangle,
} from '@univerjs/core';
import {
    deserializeRangeWithSheetWithCache,
    ErrorType,
    generateStringWithSequence,
    LexerTreeBuilder,
    sequenceNodeType,
    serializeRangeToRefString,
} from '@univerjs/engine-formula';
import {
    EffectRefRangId,
    getSheetCommandTarget,
    handleCommonDefaultRangeChangeWithEffectRefCommands,
    handleDefaultRangeChangeWithEffectRefCommands,
    RefRangeService,
} from '@univerjs/sheets';

export type FormulaChangeMap = Record<string, Record<string, Record<string, string>>>;

export type FormulaChangeCallback = (formulaString: string) => {
    redos: IMutationInfo[];
    undos: IMutationInfo[];
};

interface IRangeFormulaMove {
    from: IUnitRangeWithName;
    to: IUnitRangeWithName;
}

export type RangeFormulaChangeCallback = (
    infos: { formulas: string[]; ranges: IRange[] }[],
    commandId: EffectRefRangeParams['id'],
    move?: IRangeFormulaMove
) => {
    redos: IMutationInfo[];
    undos: IMutationInfo[];
};

interface ISheetAddress {
    unitId: string;
    subUnitId: string;
}

interface IEdit {
    command: EffectRefRangeParams;
    source: ISheetAddress;
    destination: ISheetAddress;
    boundaries: IRange[];
    move?: IRangeFormulaMove;
}

interface IRuleGroup {
    ranges: IRange[];
    formulas: string[];
}

interface IReference extends ISheetAddress {
    range: IRange;
}

function sameSheet(a: ISheetAddress, b: ISheetAddress) {
    return a.unitId === b.unitId && a.subUnitId === b.subUnitId;
}

function byPosition(a: IRange, b: IRange) {
    return a.startRow - b.startRow || a.startColumn - b.startColumn;
}

function serializeFormula(nodes: Array<string | ISequenceNode>) {
    return `=${generateStringWithSequence(nodes.map((node) =>
        typeof node !== 'string' && node.nodeType === sequenceNodeType.STRING
            ? { ...node, token: `"${node.token.slice(1, -1).replace(/"/g, '""')}"` }
            : node))}`;
}

function restoreWholeRange(range: IRange, wholeRanges: IRange[], hosts: IRange[], command?: EffectRefRangeParams) {
    const whole = wholeRanges.find((candidate) => Rectangle.equals({ ...candidate, rangeType: range.rangeType }, range));
    if (whole || !command?.params) {
        return whole ?? range;
    }
    if (command.id !== EffectRefRangId.RemoveRowCommandId && command.id !== EffectRefRangId.RemoveColCommandId) {
        return range;
    }
    // At the physical grid limit Excel extends the last surviving formula band to the sheet edge.
    const vertical = command.id === EffectRefRangId.RemoveRowCommandId;
    const end = vertical ? 'endRow' : 'endColumn';
    const start = vertical ? 'startRow' : 'startColumn';
    const last = (vertical ? MAX_ROW_COUNT : MAX_COLUMN_COUNT) - 1;
    const type = vertical ? RANGE_TYPE.COLUMN : RANGE_TYPE.ROW;
    const removed = command.params.range;
    const count = removed[end] - removed[start] + 1;
    if (range[end] === last - count && hosts.some((host) => (host.rangeType === type || host.rangeType === RANGE_TYPE.ALL)
        && host[end] === last && Rectangle.contains(host, range))) {
        return { ...range, [end]: last };
    }
    return range;
}

function wrapsSheetEdge(range: IRange) {
    return range.endRow >= MAX_ROW_COUNT || range.startRow >= MAX_ROW_COUNT
        || range.endColumn >= MAX_COLUMN_COUNT || range.startColumn >= MAX_COLUMN_COUNT;
}

function changeReference(range: IRange, edit: IEdit) {
    const { command } = edit;
    if (command.id === EffectRefRangId.MoveRowsCommandId || command.id === EffectRefRangId.MoveColsCommandId) {
        // Follow endpoints while they stay in order. If a cut carries one past the other,
        // Excel contracts the reference to the surviving cells (A3:A5 minus row 3 becomes A3:A4).
        const first = { ...range, endRow: range.startRow, endColumn: range.startColumn };
        const last = { ...range, startRow: range.endRow, startColumn: range.endColumn };
        const start = handleDefaultRangeChangeWithEffectRefCommands(first, command);
        const end = handleDefaultRangeChangeWithEffectRefCommands(last, command);
        if (!start || !end) {
            return null;
        }
        const crosses = command.id === EffectRefRangId.MoveRowsCommandId
            ? start.startRow > end.endRow
            : start.startColumn > end.endColumn;
        if (crosses) {
            return handleDefaultRangeChangeWithEffectRefCommands(range, command);
        }
        return { ...range, startRow: start.startRow, startColumn: start.startColumn, endRow: end.endRow, endColumn: end.endColumn };
    }
    return handleDefaultRangeChangeWithEffectRefCommands(range, command);
}

function moveHost(host: IRange, owner: ISheetAddress, edit: IEdit) {
    const onSource = sameSheet(owner, edit.source);
    const onDestination = sameSheet(owner, edit.destination);
    if (onSource && onDestination) {
        return handleCommonDefaultRangeChangeWithEffectRefCommands(host, edit.command);
    }
    if ((onSource || onDestination) && edit.command.id === EffectRefRangId.MoveRangeCommandId) {
        // Cross-sheet clipboard hooks transfer source rules to the destination sheet.
        const overwritten = onSource ? edit.command.params!.fromRange : edit.command.params!.toRange;
        return Rectangle.subtract(host, overwritten);
    }
    return [host];
}

function splitHost(host: IRange, anchor: IRange, refs: IReference[], owner: ISheetAddress, edit: IEdit) {
    // Partition old host coordinates where either their position or an unlocked reference endpoint crosses the edit.
    const rows = new Set([host.startRow, host.endRow + 1]);
    const cols = new Set([host.startColumn, host.endColumn + 1]);
    const add = (row: number, col: number) => {
        if (row > host.startRow && row <= host.endRow) {
            rows.add(row);
        }
        if (col > host.startColumn && col <= host.endColumn) {
            cols.add(col);
        }
    };
    for (const boundary of edit.boundaries) {
        if (sameSheet(owner, edit.source) || sameSheet(owner, edit.destination)) {
            add(boundary.startRow, boundary.startColumn);
            add(boundary.endRow + 1, boundary.endColumn + 1);
        }
        for (const ref of refs) {
            if (!sameSheet(ref, edit.source) && !sameSheet(ref, edit.destination)) {
                continue;
            }
            // Each endpoint can cross an edit boundary at a different host. Locked axes never cross.
            const project = (row: number, col: number, lock = AbsoluteRefType.NONE) => {
                const relativeRow = lock === AbsoluteRefType.NONE || lock === AbsoluteRefType.COLUMN;
                const relativeCol = lock === AbsoluteRefType.NONE || lock === AbsoluteRefType.ROW;
                const rowOffset = anchor.startRow - row;
                const colOffset = anchor.startColumn - col;
                if (host.rangeType) {
                    // Relative endpoints on a whole axis can wrap at the worksheet limit.
                    add(relativeRow ? MAX_ROW_COUNT + rowOffset : host.startRow, relativeCol ? MAX_COLUMN_COUNT + colOffset : host.startColumn);
                }
                add(relativeRow ? boundary.startRow + rowOffset : host.startRow, relativeCol ? boundary.startColumn + colOffset : host.startColumn);
                add(relativeRow ? boundary.endRow + 1 + rowOffset : host.startRow, relativeCol ? boundary.endColumn + 1 + colOffset : host.startColumn);
            };
            project(ref.range.startRow, ref.range.startColumn, ref.range.startAbsoluteRefType);
            project(ref.range.endRow, ref.range.endColumn, ref.range.endAbsoluteRefType);
        }
    }
    if (rows.size === 2 && cols.size === 2) {
        return [host];
    }
    const rowStarts = [...rows].sort((a, b) => a - b);
    const colStarts = [...cols].sort((a, b) => a - b);
    const tiles: IRange[] = [];
    for (let i = 1; i < rowStarts.length; i++) {
        for (let j = 1; j < colStarts.length; j++) {
            tiles.push({ startRow: rowStarts[i - 1], endRow: rowStarts[i] - 1, startColumn: colStarts[j - 1], endColumn: colStarts[j] - 1 });
        }
    }
    return tiles;
}

export class FormulaRefRangeService extends Disposable {
    constructor(
        @Inject(RefRangeService) private readonly _refRangeService: RefRangeService,
        @Inject(LexerTreeBuilder) private readonly _lexerTreeBuilder: LexerTreeBuilder,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService
    ) {
        super();
    }

    private _resolveEdit(command: EffectRefRangeParams): IEdit | undefined {
        // Sorting rearranges values. Excel keeps both rule coverage and its reference addresses in place.
        if (!command.params || command.id === EffectRefRangId.ReorderRangeCommandId) {
            return;
        }
        if (command.id === EffectRefRangId.MoveRangeCommandId) {
            const { fromUnitId, fromSubUnitId, toUnitId, toSubUnitId, fromRange, toRange } = command.params;
            const source = getSheetCommandTarget(this._univerInstanceService, { unitId: fromUnitId, subUnitId: fromSubUnitId });
            const destination = getSheetCommandTarget(this._univerInstanceService, { unitId: toUnitId ?? fromUnitId, subUnitId: toSubUnitId ?? fromSubUnitId });
            if (source && destination) {
                const move = {
                    from: { unitId: source.unitId, sheetId: source.subUnitId, sheetName: source.worksheet.getName(), range: fromRange },
                    to: { unitId: destination.unitId, sheetId: destination.subUnitId, sheetName: destination.worksheet.getName(), range: toRange },
                };
                return { source, destination, command, boundaries: [fromRange, toRange], move };
            }
            return;
        }
        if ((command.id === EffectRefRangId.MoveRowsCommandId || command.id === EffectRefRangId.MoveColsCommandId) && command.params.resolvedMove) {
            const { unitId, subUnitId, sourceRange, targetRange } = command.params.resolvedMove;
            const target = getSheetCommandTarget(this._univerInstanceService, { unitId, subUnitId });
            if (!target) {
                return;
            }
            const params = { ...command.params, unitId, subUnitId, fromRange: sourceRange, toRange: targetRange };
            return { source: target, destination: target, command: { ...command, params }, boundaries: [sourceRange, targetRange] };
        }
        const params = command.params;
        const source = getSheetCommandTarget(this._univerInstanceService, 'unitId' in params || 'subUnitId' in params ? params : {});
        if (!source) {
            return;
        }
        const boundaries = 'fromRange' in params ? [params.fromRange, params.toRange] : [params.range];
        return { source, destination: source, command, boundaries };
    }

    private _reference(owner: ISheetAddress, token: string): IReference | undefined {
        const { unitId, sheetName, range } = deserializeRangeWithSheetWithCache(token);
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId || owner.unitId);
        const sheet = sheetName ? workbook?.getSheetBySheetName(sheetName) : workbook?.getSheetBySheetId(owner.subUnitId);
        if (sheet) {
            return { unitId: workbook!.getUnitId(), subUnitId: sheet.getSheetId(), range };
        }
    }

    private _mapReferences(formula: string, transform: (node: ISequenceNode) => ISequenceNode) {
        const nodes = this._lexerTreeBuilder.sequenceNodesBuilder(formula);
        if (!nodes) {
            return formula;
        }
        const result = nodes.map((node) => typeof node !== 'string' && node.nodeType === sequenceNodeType.REFERENCE ? transform(node) : node);
        return result.every((node, i) => node === nodes[i]) ? formula : serializeFormula(result);
    }

    private _transform(owner: ISheetAddress, formula: string, edit: IEdit) {
        return this._mapReferences(formula, (node) => {
            const ref = this._reference(owner, node.token);
            // An unresolved qualifier may point to an unloaded workbook. Keep it and process the other references.
            if (!ref || !sameSheet(ref, edit.source)) {
                return node;
            }
            const parsed = deserializeRangeWithSheetWithCache(node.token);
            let { unitId, sheetName } = parsed;
            const crossSheet = !sameSheet(edit.source, edit.destination);
            if (crossSheet && edit.command.id === EffectRefRangId.MoveRangeCommandId) {
                if (!Rectangle.contains(edit.command.params!.fromRange, ref.range)) {
                    return node;
                }
                const workbook = this._univerInstanceService.getUnit<Workbook>(edit.destination.unitId)!;
                sheetName = sameSheet(owner, edit.destination) ? '' : workbook.getSheetBySheetId(edit.destination.subUnitId)!.getName();
                unitId = owner.unitId === edit.destination.unitId ? '' : edit.destination.unitId;
            }
            const next = changeReference(ref.range, edit);
            if (!next) {
                return { ...node, token: ErrorType.REF };
            }
            if (!crossSheet && Rectangle.equals(next, ref.range)) {
                return node;
            }
            const range = { ...ref.range, startRow: next.startRow, endRow: next.endRow, startColumn: next.startColumn, endColumn: next.endColumn };
            return { ...node, token: serializeRangeToRefString({ range, unitId, sheetName }) };
        });
    }

    /** Rewrite explicit references within the workbook. A null name denotes a sheet deletion. */
    transformFormulaBySheetChange(unitId: string, formula: string, oldName: string, newName: string | null) {
        if (!isFormulaString(formula) || !formula.includes('!')) {
            return formula;
        }
        return this._mapReferences(formula, (node) => {
            const ref = deserializeRangeWithSheetWithCache(node.token);
            if (ref.sheetName !== oldName || (ref.unitId && ref.unitId !== unitId)) {
                return node;
            }
            const token = newName === null ? ErrorType.REF : serializeRangeToRefString({ ...ref, sheetName: newName });
            return { ...node, token };
        });
    }

    transformFormulaByEffectCommand(unitId: string, subUnitId: string, formula: string, command: EffectRefRangeParams) {
        const edit = this._resolveEdit(command);
        return edit ? this._transform({ unitId, subUnitId }, formula, edit) : formula;
    }

    private _references(owner: ISheetAddress, formulas: string[]) {
        const refs: IReference[] = [];
        for (const formula of formulas) {
            if (!isFormulaString(formula)) {
                continue;
            }
            for (const node of this._lexerTreeBuilder.sequenceNodesBuilder(formula) ?? []) {
                if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                    continue;
                }
                const ref = this._reference(owner, node.token);
                if (ref) {
                    refs.push(ref);
                }
            }
        }
        return refs;
    }

    registerFormula(unitId: string, subUnitId: string, formula: string, callback: FormulaChangeCallback, hostRanges?: IRange[]) {
        const disposables = new DisposableCollection();
        const owner = { unitId, subUnitId };
        const update = (command: EffectRefRangeParams) => {
            const edit = this._resolveEdit(command);
            if (!edit || (hostRanges && !hostRanges.some((host) => moveHost(host, owner, edit).length))) {
                return { redos: [], undos: [] };
            }
            return callback(this._transform(owner, formula, edit));
        };
        for (const ref of this._references(owner, [formula])) {
            disposables.add(this._refRangeService.registerRefRange(ref.range, update, ref.unitId, ref.subUnitId));
        }
        return disposables;
    }

    private _offset(formula: string, x: number, y: number) {
        return (x || y) && isFormulaString(formula) ? this._lexerTreeBuilder.moveFormulaRefOffset(formula, x, y) : formula;
    }

    private _expand(formula: string, x: number, y: number, wraps: boolean) {
        if (!wraps || !isFormulaString(formula)) {
            return this._offset(formula, x, y);
        }
        const nodes = this._lexerTreeBuilder.sequenceNodesBuilder(formula);
        if (!nodes) {
            return formula;
        }
        return serializeFormula(nodes.map((node) => {
            if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                return node;
            }
            const parsed = deserializeRangeWithSheetWithCache(node.token);
            const moved = moveRangeByOffset(parsed.range, x, y);
            const r1 = moved.startRow % MAX_ROW_COUNT;
            const r2 = moved.endRow % MAX_ROW_COUNT;
            const c1 = moved.startColumn % MAX_COLUMN_COUNT;
            const c2 = moved.endColumn % MAX_COLUMN_COUNT;
            const range = {
                ...moved,
                startRow: Math.min(r1, r2),
                endRow: Math.max(r1, r2),
                startColumn: Math.min(c1, c2),
                endColumn: Math.max(c1, c2),
            };
            return { ...node, token: serializeRangeToRefString({ ...parsed, range }) };
        }));
    }

    private _key(formulas: string[], anchor: IRange) {
        return JSON.stringify(formulas.map((formula) => this._lexerTreeBuilder.sequenceNodesBuilder(formula)?.map((node) => {
            if (typeof node === 'string' || node.nodeType !== sequenceNodeType.REFERENCE) {
                return typeof node === 'string' ? node : node.token;
            }
            const { range, unitId, sheetName } = deserializeRangeWithSheetWithCache(node.token);
            // Compare signed offsets directly: an address before A1 cannot be serialized as an A1 token.
            const relative = moveRangeByOffset(range, -anchor.startColumn, -anchor.startRow);
            return [unitId, sheetName, relative.startRow, relative.endRow, relative.startColumn, relative.endColumn, range.startAbsoluteRefType, range.endAbsoluteRefType, range.rangeType];
        }) ?? formula));
    }

    private _appendTile(
        tile: IRange,
        next: IRange,
        valuesAt: (row: number, column: number) => string[],
        append: (range: IRange, values: string[]) => void
    ) {
        const values = valuesAt(tile.startRow, tile.startColumn);
        // A deleted interval can clamp a relative endpoint to one address on several
        // adjacent hosts. Such hosts cannot share one relative formula after the edit.
        const splitsAlong = (vertical: boolean) => {
            const dy = vertical ? tile.endRow - tile.startRow : 0;
            const dx = vertical ? 0 : tile.endColumn - tile.startColumn;
            if (!dx && !dy) {
                return false;
            }
            const far = { ...next, startRow: next.startRow + dy, startColumn: next.startColumn + dx };
            const other = valuesAt(tile.startRow + dy, tile.startColumn + dx);
            return this._key(values, next) !== this._key(other, far);
        };
        const splitRows = splitsAlong(true);
        const splitCols = splitsAlong(false);
        if (!splitRows && !splitCols) {
            append(next, values);
            return;
        }
        const height = splitRows ? 1 : tile.endRow - tile.startRow + 1;
        const width = splitCols ? 1 : tile.endColumn - tile.startColumn + 1;
        for (let r = tile.startRow; r <= tile.endRow; r += height) {
            for (let c = tile.startColumn; c <= tile.endColumn; c += width) {
                const startRow = next.startRow + r - tile.startRow;
                const startColumn = next.startColumn + c - tile.startColumn;
                const rect = { startRow, endRow: startRow + height - 1, startColumn, endColumn: startColumn + width - 1 };
                append(rect, valuesAt(r, c));
            }
        }
    }

    private _groups(owner: ISheetAddress, hosts: IRange[], formulas: string[], refs: IReference[], edit: IEdit): IRuleGroup[] {
        // Registration preserves the caller\'s formula anchor. The earliest output tile becomes each new group\'s anchor.
        const anchor = hosts[0];
        const onSource = sameSheet(owner, edit.source);
        const onDestination = sameSheet(owner, edit.destination);
        const byFormula = new Map<string, IRuleGroup>();
        const parts: IRuleGroup[] = [];
        const append = (range: IRange, values: string[]) => {
            const key = this._key(values, range);
            const group = byFormula.get(key);
            if (!group) {
                byFormula.set(key, { formulas: values, ranges: [range] });
            } else if (byPosition(range, group.ranges[0]) < 0) {
                group.formulas = values;
                group.ranges.unshift(range);
            } else {
                group.ranges.push(range);
            }
            parts.push({ formulas: values, ranges: [range] });
        };
        const valuesAt = (oldRow: number, oldColumn: number, wraps = false) => formulas.map((formula) => {
            const expanded = this._expand(formula, oldColumn - anchor.startColumn, oldRow - anchor.startRow, wraps);
            if (!isFormulaString(expanded)) {
                return expanded;
            }
            return this._transform(owner, expanded, edit);
        });

        const wholeRanges: IRange[] = [];
        for (const host of hosts) {
            const typed = Boolean(host.rangeType);
            const wrapsAt = (row: number, column: number) => typed && refs.some(({ range }) =>
                wrapsSheetEdge(moveRangeByOffset(range, column - anchor.startColumn, row - anchor.startRow)));
            const wraps = wrapsAt(host.endRow, host.endColumn);
            const values = (row: number, col: number) => valuesAt(row, col, wraps);
            if (typed) {
                const moved = moveHost(host, owner, edit);
                wholeRanges.push(...moved);
                if (refs.every(({ range }) => range.startAbsoluteRefType === AbsoluteRefType.ALL && range.endAbsoluteRefType === AbsoluteRefType.ALL)) {
                    for (const next of moved) {
                        append(next, values(host.startRow, host.startColumn));
                    }
                    continue;
                }
            }
            for (const tile of splitHost(host, anchor, refs, owner, edit)) {
                // A typed fragment would expand back to the entire axis in the geometry helpers.
                const rectangle = typed ? { ...tile, rangeType: RANGE_TYPE.NORMAL } : tile;
                for (const next of moveHost(rectangle, owner, edit)) {
                    if (wraps && wrapsAt(tile.startRow, tile.startColumn)) {
                        // Excel anchors the wrapped band once. A deleted first address remains #REF! throughout it.
                        append(next, values(tile.startRow, tile.startColumn));
                    } else {
                        this._appendTile(tile, next, values, append);
                    }
                }
            }
        }
        if (onSource) {
            this._inheritInsertedCells(edit.command, hosts, parts.slice(), append);
        }
        return [...byFormula.values()].reverse().map(({ formulas, ranges }) => ({
            formulas,
            ranges: Rectangle.mergeRanges(ranges)
                .map((range) => restoreWholeRange(range, wholeRanges, hosts, onSource && onDestination ? edit.command : undefined))
                .sort(byPosition),
        }));
    }

    private _inheritInsertedCells(command: EffectRefRangeParams, hosts: IRange[], parts: IRuleGroup[], append: (range: IRange, values: string[]) => void) {
        if (command.id !== EffectRefRangId.InsertRowCommandId && command.id !== EffectRefRangId.InsertColCommandId) {
            return;
        }
        const vertical = command.id === EffectRefRangId.InsertRowCommandId;
        const insertion = command.params!.range;
        // Use only surviving pre-edit hosts as inheritance sources.
        for (const host of hosts) {
            const start = vertical ? insertion.startRow : insertion.startColumn;
            if (start <= (vertical ? host.startRow : host.startColumn) || start > (vertical ? host.endRow : host.endColumn)) {
                continue;
            }
            const before = vertical ? { ...host, startRow: start - 1, endRow: start - 1 } : { ...host, startColumn: start - 1, endColumn: start - 1 };
            for (const part of parts) {
                const previous = part.ranges[0];
                const overlap = getIntersectRange(previous, before);
                if (!overlap) {
                    continue;
                }
                const added = vertical ? { ...overlap, startRow: start, endRow: insertion.endRow } : { ...overlap, startColumn: start, endColumn: insertion.endColumn };
                append(added, part.formulas.map((formula) => this._offset(formula, added.startColumn - previous.startColumn, added.startRow - previous.startRow)));
            }
        }
    }

    registerRangeFormula(unitId: string, subUnitId: string, hosts: IRange[], formulas: string[], callback: RangeFormulaChangeCallback) {
        const owner = { unitId, subUnitId };
        const refs = this._references(owner, formulas);
        const disposables = new DisposableCollection();
        const update = (command: EffectRefRangeParams) => {
            const edit = this._resolveEdit(command);
            if (!edit || !hosts.length) {
                return { redos: [], undos: [] };
            }
            return callback(this._groups(owner, hosts, formulas, refs, edit), command.id, edit.move);
        };
        for (const host of hosts) {
            disposables.add(this._refRangeService.registerRefRange(host, update, unitId, subUnitId));
            for (const ref of refs) {
                const first = moveRangeByOffset(ref.range, host.startColumn - hosts[0].startColumn, host.startRow - hosts[0].startRow);
                const last = moveRangeByOffset(ref.range, host.endColumn - hosts[0].startColumn, host.endRow - hosts[0].startRow);
                const envelope = {
                    ...ref.range,
                    startRow: Math.min(first.startRow, first.endRow),
                    startColumn: Math.min(first.startColumn, first.endColumn),
                    endRow: Math.max(last.startRow, last.endRow),
                    endColumn: Math.max(last.startColumn, last.endColumn),
                };
                if (host.rangeType && envelope.endRow >= MAX_ROW_COUNT) {
                    envelope.startRow = 0;
                    envelope.endRow = MAX_ROW_COUNT - 1;
                }
                if (host.rangeType && envelope.endColumn >= MAX_COLUMN_COUNT) {
                    envelope.startColumn = 0;
                    envelope.endColumn = MAX_COLUMN_COUNT - 1;
                }
                disposables.add(this._refRangeService.registerRefRange(envelope, update, ref.unitId, ref.subUnitId));
            }
        }
        return disposables;
    }
}
