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

import type { IMutationInfo, IRange } from '@univerjs/core';
import type {
    IInsertColMutationParams,
    IInsertRowMutationParams,
    IMoveRangeMutationParams,
    IRemoveColMutationParams,
    IRemoveRowsMutationParams,
    ISheetCommandSharedParams,
} from '@univerjs/sheets';
import { Rectangle } from '@univerjs/core';
import {
    InsertColMutation,
    InsertRowMutation,
    MoveRangeMutation,
    RemoveColMutation,
    RemoveRowMutation,
} from '@univerjs/sheets';
import type { ITableChange, ITableLayout } from '../types/type';

export interface ITableLayoutSnapshot {
    tableId: string;
    layout: ITableLayout;
}

export type WorkbookRawEvent =
    | {
        kind: 'sheet';
        mutation: IMutationInfo<ISheetCommandSharedParams>;
        /** Table layouts on the mutation's sheet right after that mutation ran. */
        tableLayouts?: readonly ITableLayoutSnapshot[];
        /** Session revision watermark at the moment this mutation was enqueued. */
        revision?: number;
    }
    | {
        kind: 'table';
        change: ITableChange;
        /** Session revision watermark at the moment this Table change was enqueued. */
        revision?: number;
    };

export interface ITableRebuildPair {
    deleteChange: ITableChange;
    addChange: ITableChange;
}

export type AtomicTableOp =
    | {
        kind: 'worksheet-structural';
        sheetId: string;
        mutation: IMutationInfo<ISheetCommandSharedParams>;
        tableChanges: ReadonlyMap<string, ITableChange[]>;
        deletedTables: ReadonlyMap<string, ITableChange>;
        rebuiltTables: ReadonlyMap<string, ITableRebuildPair>;
        layoutsAfter?: readonly ITableLayoutSnapshot[];
        sheetRevision?: number;
        tableRevisions: ReadonlyMap<string, number>;
    }
    | {
        kind: 'table-strip';
        sheetId: string;
        tableId: string;
        change: ITableChange;
        stripMove: IMutationInfo<ISheetCommandSharedParams>;
        movedTables: ReadonlyMap<string, ITableChange>;
        layoutsAfter?: readonly ITableLayoutSnapshot[];
        tableRevision?: number;
        movedTableRevisions: ReadonlyMap<string, number>;
        sheetRevision?: number;
    }
    | {
        kind: 'whole-move';
        fromSheetId: string;
        toSheetId: string;
        mutation: IMutationInfo<ISheetCommandSharedParams>;
        movedTables: ReadonlyMap<string, ITableChange>;
        layoutsAfter?: readonly ITableLayoutSnapshot[];
        movedTableRevisions: ReadonlyMap<string, number>;
        sheetRevision?: number;
    }
    | {
        kind: 'table-only';
        change: ITableChange;
        tableRevision?: number;
    }
    | {
        kind: 'worksheet-only';
        sheetId: string;
        mutation: IMutationInfo<ISheetCommandSharedParams>;
        layoutsAfter?: readonly ITableLayoutSnapshot[];
        sheetRevision?: number;
    };

interface ISheetEventLinks {
    prevOnSheet: Int32Array;
    nextOnSheet: Int32Array;
}

interface IWorksheetOpAccumulator {
    tableChanges: Map<string, ITableChange[]>;
    tableRevisions: Map<string, number>;
    fromWorksheetShift: Map<string, number>;
    deletedTables: Map<string, ITableChange>;
    pendingRebuildDeletes: Map<string, { index: number; change: ITableChange; revision?: number }>;
    rebuiltTables: Map<string, ITableRebuildPair>;
}

const worksheetRowColMutationIds = new Set([
    InsertRowMutation.id,
    InsertColMutation.id,
    RemoveRowMutation.id,
    RemoveColMutation.id,
]);

export function getMutationRange(mutation: IMutationInfo<ISheetCommandSharedParams>): IRange | undefined {
    const params = mutation.params as Partial<
        IInsertRowMutationParams & IInsertColMutationParams & IRemoveRowsMutationParams & IRemoveColMutationParams
    >;
    return params?.range;
}

export function getMoveRangeBounds(mutation: IMutationInfo<ISheetCommandSharedParams>): {
    fromRange: IRange;
    toRange: IRange;
    fromSheet: string;
    toSheet: string;
} | undefined {
    if (mutation.id !== MoveRangeMutation.id) return undefined;
    const params = mutation.params as unknown as IMoveRangeMutationParams;
    if (!params?.fromRange || !params?.toRange || !params.from || !params.to) return undefined;
    return {
        fromRange: params.fromRange,
        toRange: params.toRange,
        fromSheet: params.from.subUnitId,
        toSheet: params.to.subUnitId,
    };
}

function getMoveRangeStripKey(mutation: IMutationInfo<ISheetCommandSharedParams>): string | undefined {
    const move = getMoveRangeBounds(mutation);
    if (!move || move.fromSheet !== move.toSheet) return undefined;
    const { fromRange, toRange, fromSheet } = move;
    const rowDelta = toRange.startRow - fromRange.startRow;
    const colDelta = toRange.startColumn - fromRange.startColumn;
    if (rowDelta !== 0 && colDelta === 0 && fromRange.startColumn === toRange.startColumn && fromRange.endColumn === toRange.endColumn) {
        const start = rowDelta > 0 ? fromRange.startRow : toRange.startRow;
        return `row:${fromSheet}:${fromRange.startColumn}:${fromRange.endColumn}:${start}:${rowDelta}`;
    }
    if (colDelta !== 0 && rowDelta === 0 && fromRange.startRow === toRange.startRow && fromRange.endRow === toRange.endRow) {
        const start = colDelta > 0 ? fromRange.startColumn : toRange.startColumn;
        return `col:${fromSheet}:${fromRange.startRow}:${fromRange.endRow}:${start}:${colDelta}`;
    }
    return undefined;
}

function getTableEditStripKey(
    before: ITableLayout,
    edit: { type: 'insert' | 'remove'; axis: 'row' | 'column'; index: number; count: number }
): string {
    const delta = edit.type === 'insert' ? edit.count : -edit.count;
    return edit.axis === 'row'
        ? `row:${before.subUnitId}:${before.range.startColumn}:${before.range.endColumn}:${edit.index}:${delta}`
        : `col:${before.subUnitId}:${before.range.startRow}:${before.range.endRow}:${edit.index}:${delta}`;
}

function getEventSheetId(ev: WorkbookRawEvent): string | undefined {
    if (ev.kind === 'sheet') {
        const move = getMoveRangeBounds(ev.mutation);
        return move ? move.fromSheet : ev.mutation.params?.subUnitId;
    }
    return ev.change.before?.subUnitId ?? ev.change.after?.subUnitId;
}

function buildSheetEventLinks(events: readonly WorkbookRawEvent[]): ISheetEventLinks {
    const prevOnSheet = new Int32Array(events.length).fill(-1);
    const nextOnSheet = new Int32Array(events.length).fill(-1);
    const lastIdxBySheet = new Map<string, number>();

    for (let i = 0; i < events.length; i++) {
        const sheetId = getEventSheetId(events[i]);
        if (!sheetId) continue;
        const prev = lastIdxBySheet.get(sheetId);
        if (prev !== undefined) {
            prevOnSheet[i] = prev;
            nextOnSheet[prev] = i;
        }
        lastIdxBySheet.set(sheetId, i);
    }

    return { prevOnSheet, nextOnSheet };
}

function recordTableRevision(map: Map<string, number>, tableId: string, revision: number | undefined): void {
    if (revision === undefined) return;
    const prev = map.get(tableId);
    map.set(tableId, prev === undefined ? revision : Math.max(prev, revision));
}

function getMutationSpanCount(mutation: IMutationInfo<ISheetCommandSharedParams>): number {
    const range = getMutationRange(mutation);
    if (!range) return 0;
    const isRow = mutation.id === InsertRowMutation.id || mutation.id === RemoveRowMutation.id;
    return isRow ? range.endRow - range.startRow + 1 : range.endColumn - range.startColumn + 1;
}

function getWorksheetShiftAmount(before: ITableLayout, after: ITableLayout, mutationId: string): number {
    const isRow = mutationId === InsertRowMutation.id || mutationId === RemoveRowMutation.id;
    return isRow
        ? Math.abs(after.range.startRow - before.range.startRow)
        : Math.abs(after.range.startColumn - before.range.startColumn);
}

function getSizingChangeCount(change: ITableChange): number {
    if (change.edit.type === 'insert' || change.edit.type === 'remove') {
        return change.edit.count;
    }
    if (change.edit.type === 'resize' && change.before && change.after) {
        return Math.abs((change.after.range.endRow - change.after.range.startRow) - (change.before.range.endRow - change.before.range.startRow));
    }
    return 0;
}

function matchesWorksheetShift(before: ITableLayout, after: ITableLayout, range: IRange, mutationId: string): boolean {
    const rowShift = after.range.startRow - before.range.startRow;
    if (rowShift > 0 && mutationId === InsertRowMutation.id) {
        return range.startRow <= before.range.startRow && range.endRow - range.startRow + 1 === rowShift;
    }
    if (rowShift < 0 && mutationId === RemoveRowMutation.id) {
        return Math.min(range.endRow + 1, before.range.startRow) - range.startRow === -rowShift;
    }
    const colShift = after.range.startColumn - before.range.startColumn;
    if (colShift > 0 && mutationId === InsertColMutation.id) {
        return range.startColumn <= before.range.startColumn && range.endColumn - range.startColumn + 1 === colShift;
    }
    if (colShift < 0 && mutationId === RemoveColMutation.id) {
        return Math.min(range.endColumn + 1, before.range.startColumn) - range.startColumn === -colShift;
    }
    return false;
}

/** Legacy InsertRow/RemoveRow payloads without rowEdit surface as row-only resize (column edits never used updateRange). */
function matchesLegacyRowResize(before: ITableLayout, after: ITableLayout, range: IRange, mutationId: string): boolean {
    if (mutationId !== InsertRowMutation.id && mutationId !== RemoveRowMutation.id) return false;
    const sameCols = before.range.startColumn === after.range.startColumn && before.range.endColumn === after.range.endColumn;
    const rowDelta = (after.range.endRow - after.range.startRow) - (before.range.endRow - before.range.startRow);
    if (!sameCols || rowDelta === 0) return false;
    const expected = rowDelta > 0 ? InsertRowMutation.id : RemoveRowMutation.id;
    return mutationId === expected
        && range.startRow <= before.range.endRow
        && range.endRow >= before.range.startRow
        && range.endRow - range.startRow + 1 >= Math.abs(rowDelta);
}

function matchesInsertRemoveAxis(
    edit: { type: 'insert' | 'remove'; axis: 'row' | 'column'; index: number; count: number; shiftsCells?: boolean },
    range: IRange,
    mutationId: string
): boolean {
    if (edit.shiftsCells === true) return false;
    const isInsert = edit.type === 'insert';
    const expectedId = edit.axis === 'row'
        ? (isInsert ? InsertRowMutation.id : RemoveRowMutation.id)
        : (isInsert ? InsertColMutation.id : RemoveColMutation.id);
    if (mutationId !== expectedId) return false;
    const isRow = edit.axis === 'row';
    const start = isRow ? range.startRow : range.startColumn;
    const end = isRow ? range.endRow : range.endColumn;
    return start <= edit.index && (edit.type === 'remove' || end >= edit.index) && end - start + 1 >= edit.count;
}

function matchesAxisChange(change: ITableChange, mutation: IMutationInfo<ISheetCommandSharedParams>): boolean {
    const { before, after, edit } = change;
    const range = getMutationRange(mutation);
    if (!before || !after || !range || mutation.params?.subUnitId !== before.subUnitId) return false;

    if (edit.type === 'move' && edit.fromWorksheet) {
        return matchesWorksheetShift(before, after, range, mutation.id);
    }
    if (edit.type === 'insert' || edit.type === 'remove') {
        return matchesInsertRemoveAxis(edit, range, mutation.id);
    }
    return edit.type === 'resize' && matchesLegacyRowResize(before, after, range, mutation.id);
}

function fitsRemainingAxisBudget(
    change: ITableChange,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    fromWorksheetShift: ReadonlyMap<string, number>
): boolean {
    const shift = fromWorksheetShift.get(change.tableId) ?? 0;
    if (shift <= 0) return true;
    // Undo of a straddling RemoveRow/RemoveCol shifts past the restored edge, then prepends rows/cols back above/left.
    if (mutation.id === InsertRowMutation.id || mutation.id === InsertColMutation.id) {
        if (change.edit.type !== 'insert' || !change.before || !change.after) return false;
        return mutation.id === InsertRowMutation.id
            ? change.after.range.startRow < change.before.range.startRow
            : change.after.range.startColumn < change.before.range.startColumn;
    }
    const remaining = getMutationSpanCount(mutation) - shift;
    const delta = getSizingChangeCount(change);
    return remaining > 0 && delta > 0 && delta <= remaining;
}

function matchesWholeTableMove(change: ITableChange, mutation: IMutationInfo<ISheetCommandSharedParams>): boolean {
    if (change.edit.type !== 'move' || change.edit.fromWorksheet || !change.before || !change.after) return false;
    const move = getMoveRangeBounds(mutation);
    if (!move || change.before.subUnitId !== move.fromSheet || change.after.subUnitId !== move.toSheet) return false;
    const rowDelta = move.toRange.startRow - move.fromRange.startRow;
    const colDelta = move.toRange.startColumn - move.fromRange.startColumn;
    return change.after.range.startRow - change.before.range.startRow === rowDelta
        && change.after.range.startColumn - change.before.range.startColumn === colDelta
        && Rectangle.contains(move.fromRange, change.before.range);
}

function overlayLayouts(
    baseLayouts: readonly ITableLayoutSnapshot[] | undefined,
    sheetId: string,
    trailingChanges: readonly ITableChange[]
): readonly ITableLayoutSnapshot[] | undefined {
    if (baseLayouts === undefined) return undefined;
    if (trailingChanges.length === 0) return baseLayouts;

    const byId = new Map<string, ITableLayout>();
    for (const item of baseLayouts) {
        if (item.layout.subUnitId === sheetId) {
            byId.set(item.tableId, item.layout);
        }
    }
    for (const change of trailingChanges) {
        if (change.edit.type === 'delete' || !change.after || change.after.subUnitId !== sheetId) {
            byId.delete(change.tableId);
        } else {
            byId.set(change.tableId, change.after);
        }
    }
    return Array.from(byId, ([tableId, layout]) => ({ tableId, layout }));
}

function appendTableChange(map: Map<string, ITableChange[]>, change: ITableChange): void {
    let list = map.get(change.tableId);
    if (!list) {
        list = [];
        map.set(change.tableId, list);
    }
    list.push(change);
}

function tryAbsorbPrecedingDelete(
    j: number,
    ev: Extract<WorkbookRawEvent, { kind: 'table' }>,
    sheetId: string,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    consumed: Uint8Array,
    acc: IWorksheetOpAccumulator
): boolean {
    const { change } = ev;
    if (change.edit.type !== 'delete' || change.before?.subUnitId !== sheetId) return false;
    const mutRange = getMutationRange(mutation);
    if ((mutation.id === RemoveRowMutation.id || mutation.id === RemoveColMutation.id)
        && mutRange
        && Rectangle.intersects(change.before.range, mutRange)
        && !acc.deletedTables.has(change.tableId)) {
        consumed[j] = 1;
        acc.deletedTables.set(change.tableId, change);
        recordTableRevision(acc.tableRevisions, change.tableId, ev.revision);
        return true;
    }
    if ((mutation.id === InsertRowMutation.id || mutation.id === InsertColMutation.id)
        && !acc.pendingRebuildDeletes.has(change.tableId)) {
        acc.pendingRebuildDeletes.set(change.tableId, { index: j, change, revision: ev.revision });
        return true;
    }
    return false;
}

function collectPrecedingWorksheetCompanions(
    anchorIdx: number,
    sheetId: string,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array,
    acc: IWorksheetOpAccumulator
): void {
    const precedingMoves: ITableChange[] = [];

    for (let j = links.prevOnSheet[anchorIdx]; j !== -1; j = links.prevOnSheet[j]) {
        const ev = events[j];
        if (consumed[j] || ev.kind === 'sheet') break;

        const { change } = ev;
        if (change.edit.type === 'move' && change.edit.fromWorksheet
            && change.before && change.after
            && !acc.fromWorksheetShift.has(change.tableId)
            && matchesAxisChange(change, mutation)) {
            acc.fromWorksheetShift.set(change.tableId, getWorksheetShiftAmount(change.before, change.after, mutation.id));
            recordTableRevision(acc.tableRevisions, change.tableId, ev.revision);
            consumed[j] = 1;
            precedingMoves.push(change);
            continue;
        }
        if (tryAbsorbPrecedingDelete(j, ev, sheetId, mutation, consumed, acc)) {
            continue;
        }
        break;
    }

    for (let k = precedingMoves.length - 1; k >= 0; k--) {
        appendTableChange(acc.tableChanges, precedingMoves[k]);
    }
}

function collectTrailingWorksheetCompanions(
    anchorIdx: number,
    sheetId: string,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array,
    acc: IWorksheetOpAccumulator
): ITableChange[] {
    const hasSizingEdit = new Set<string>();
    const trailingChanges: ITableChange[] = [];

    for (let j = links.nextOnSheet[anchorIdx]; j !== -1; j = links.nextOnSheet[j]) {
        const ev = events[j];
        if (consumed[j] || ev.kind === 'sheet') break;

        const { change } = ev;
        if (change.edit.type === 'add') {
            const pendingDel = acc.pendingRebuildDeletes.get(change.tableId);
            if (pendingDel && change.after?.subUnitId === sheetId) {
                acc.pendingRebuildDeletes.delete(change.tableId);
                consumed[pendingDel.index] = 1;
                consumed[j] = 1;
                acc.rebuiltTables.set(change.tableId, { deleteChange: pendingDel.change, addChange: change });
                recordTableRevision(acc.tableRevisions, change.tableId, pendingDel.revision);
                recordTableRevision(acc.tableRevisions, change.tableId, ev.revision);
                trailingChanges.push(change);
                continue;
            }
            break;
        }
        if (change.edit.type === 'move' && change.edit.fromWorksheet
            && change.before && change.after
            && !acc.fromWorksheetShift.has(change.tableId)
            && matchesAxisChange(change, mutation)) {
            acc.fromWorksheetShift.set(change.tableId, getWorksheetShiftAmount(change.before, change.after, mutation.id));
            recordTableRevision(acc.tableRevisions, change.tableId, ev.revision);
            consumed[j] = 1;
            appendTableChange(acc.tableChanges, change);
            trailingChanges.push(change);
            continue;
        }
        if ((change.edit.type === 'insert' || change.edit.type === 'remove' || change.edit.type === 'resize')
            && !hasSizingEdit.has(change.tableId)
            && matchesAxisChange(change, mutation)
            && fitsRemainingAxisBudget(change, mutation, acc.fromWorksheetShift)) {
            hasSizingEdit.add(change.tableId);
            recordTableRevision(acc.tableRevisions, change.tableId, ev.revision);
            consumed[j] = 1;
            appendTableChange(acc.tableChanges, change);
            trailingChanges.push(change);
            continue;
        }
        break;
    }

    return trailingChanges;
}

function buildWorksheetStructuralOps(
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array
): Map<number, AtomicTableOp> {
    const opsByAnchor = new Map<number, AtomicTableOp>();

    for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (ev.kind !== 'sheet' || !worksheetRowColMutationIds.has(ev.mutation.id)) continue;
        const sheetId = ev.mutation.params?.subUnitId;
        if (!sheetId) continue;

        consumed[i] = 1;
        const acc: IWorksheetOpAccumulator = {
            tableChanges: new Map(),
            tableRevisions: new Map(),
            fromWorksheetShift: new Map(),
            deletedTables: new Map(),
            pendingRebuildDeletes: new Map(),
            rebuiltTables: new Map(),
        };

        collectPrecedingWorksheetCompanions(i, sheetId, ev.mutation, events, links, consumed, acc);
        const trailingChanges = collectTrailingWorksheetCompanions(i, sheetId, ev.mutation, events, links, consumed, acc);

        opsByAnchor.set(i, {
            kind: 'worksheet-structural',
            sheetId,
            mutation: ev.mutation,
            tableChanges: acc.tableChanges,
            deletedTables: acc.deletedTables,
            rebuiltTables: acc.rebuiltTables,
            layoutsAfter: overlayLayouts(ev.tableLayouts, sheetId, trailingChanges),
            sheetRevision: ev.revision,
            tableRevisions: acc.tableRevisions,
        });
    }

    return opsByAnchor;
}

function collectTrailingMovedTables(
    moveIdx: number,
    moveMutation: IMutationInfo<ISheetCommandSharedParams>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array
): { movedTables: Map<string, ITableChange>; movedTableRevisions: Map<string, number> } {
    const movedTables = new Map<string, ITableChange>();
    const movedTableRevisions = new Map<string, number>();

    for (let j = links.nextOnSheet[moveIdx]; j !== -1; j = links.nextOnSheet[j]) {
        const ev = events[j];
        if (consumed[j] || ev.kind === 'sheet') break;
        if (!movedTables.has(ev.change.tableId) && matchesWholeTableMove(ev.change, moveMutation)) {
            consumed[j] = 1;
            movedTables.set(ev.change.tableId, ev.change);
            recordTableRevision(movedTableRevisions, ev.change.tableId, ev.revision);
            continue;
        }
        break;
    }

    return { movedTables, movedTableRevisions };
}

function getOpSheetId(op: AtomicTableOp): string | undefined {
    if (op.kind === 'table-only') {
        return op.change.before?.subUnitId ?? op.change.after?.subUnitId;
    }
    return op.kind === 'whole-move' ? op.fromSheetId : op.sheetId;
}

function pushOp(ops: AtomicTableOp[], lastOpIdxBySheet: Map<string, number>, op: AtomicTableOp): void {
    const idx = ops.length;
    ops.push(op);
    const sheetId = getOpSheetId(op);
    if (sheetId) {
        lastOpIdxBySheet.set(sheetId, idx);
    }
}

function tryUpgradePrecedingLegacyStripOp(
    sheetId: string,
    stripKey: string,
    ev: Extract<WorkbookRawEvent, { kind: 'table' }>,
    ops: AtomicTableOp[],
    lastOpIdxBySheet: ReadonlyMap<string, number>
): boolean {
    const prevIdx = lastOpIdxBySheet.get(sheetId);
    if (prevIdx === undefined) return false;
    const prevOp = ops[prevIdx];
    const isMatchingWorksheet = prevOp.kind === 'worksheet-only' && getMoveRangeStripKey(prevOp.mutation) === stripKey;
    const isMatchingWholeMove = prevOp.kind === 'whole-move'
        && prevOp.fromSheetId === sheetId
        && prevOp.toSheetId === sheetId
        && getMoveRangeStripKey(prevOp.mutation) === stripKey;
    if (!isMatchingWorksheet && !isMatchingWholeMove) return false;

    ops[prevIdx] = {
        kind: 'table-strip',
        sheetId,
        tableId: ev.change.tableId,
        change: ev.change,
        stripMove: prevOp.mutation,
        movedTables: prevOp.kind === 'whole-move' ? prevOp.movedTables : new Map(),
        movedTableRevisions: prevOp.kind === 'whole-move' ? prevOp.movedTableRevisions : new Map(),
        layoutsAfter: overlayLayouts(prevOp.layoutsAfter, sheetId, [ev.change]),
        tableRevision: ev.revision,
        sheetRevision: prevOp.sheetRevision,
    };
    return true;
}

function tryNormalizeTableStripOp(
    i: number,
    ev: Extract<WorkbookRawEvent, { kind: 'table' }>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array,
    ops: AtomicTableOp[],
    lastOpIdxBySheet: Map<string, number>
): boolean {
    const { change } = ev;
    if ((change.edit.type !== 'insert' && change.edit.type !== 'remove')
        || change.edit.shiftsCells === false
        || !change.before) {
        return false;
    }

    const sheetId = change.before.subUnitId;
    const stripKey = getTableEditStripKey(change.before, change.edit);

    // Canonical path (all new shiftsCells: true, and trailing legacy): SetSheetTable -> strip MoveRange.
    const nextIdx = links.nextOnSheet[i];
    if (nextIdx !== -1 && !consumed[nextIdx]) {
        const nextEv = events[nextIdx];
        if (nextEv.kind === 'sheet' && getMoveRangeStripKey(nextEv.mutation) === stripKey) {
            consumed[nextIdx] = 1;
            const { movedTables, movedTableRevisions } = collectTrailingMovedTables(nextIdx, nextEv.mutation, events, links, consumed);
            pushOp(ops, lastOpIdxBySheet, {
                kind: 'table-strip',
                sheetId,
                tableId: change.tableId,
                change,
                stripMove: nextEv.mutation,
                movedTables,
                movedTableRevisions,
                layoutsAfter: overlayLayouts(nextEv.tableLayouts, sheetId, [...movedTables.values()]),
                tableRevision: ev.revision,
                sheetRevision: nextEv.revision,
            });
            return true;
        }
    }

    // Legacy compatibility only (no shiftsCells recorded): preceding MoveRange -> SetSheetTable on historical insert undo.
    return change.edit.shiftsCells === undefined
        && tryUpgradePrecedingLegacyStripOp(sheetId, stripKey, ev, ops, lastOpIdxBySheet);
}

function normalizeTableEvent(
    i: number,
    ev: Extract<WorkbookRawEvent, { kind: 'table' }>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array,
    ops: AtomicTableOp[],
    lastOpIdxBySheet: Map<string, number>
): void {
    if (tryNormalizeTableStripOp(i, ev, events, links, consumed, ops, lastOpIdxBySheet)) {
        return;
    }
    const { change } = ev;
    if (change.edit.type === 'move' && !change.edit.fromWorksheet && change.before && change.after) {
        const nextIdx = links.nextOnSheet[i];
        const nextEv = nextIdx !== -1 && !consumed[nextIdx] ? events[nextIdx] : undefined;
        if (nextEv?.kind === 'sheet' && matchesWholeTableMove(change, nextEv.mutation)) {
            consumed[nextIdx] = 1;
            const move = getMoveRangeBounds(nextEv.mutation)!;
            const movedTableRevisions = new Map<string, number>();
            recordTableRevision(movedTableRevisions, change.tableId, ev.revision);
            pushOp(ops, lastOpIdxBySheet, {
                kind: 'whole-move',
                fromSheetId: move.fromSheet,
                toSheetId: move.toSheet,
                mutation: nextEv.mutation,
                movedTables: new Map<string, ITableChange>([[change.tableId, change]]),
                movedTableRevisions,
                layoutsAfter: overlayLayouts(nextEv.tableLayouts, move.toSheet, [change]),
                sheetRevision: nextEv.revision,
            });
            return;
        }
    }
    pushOp(ops, lastOpIdxBySheet, { kind: 'table-only', change, tableRevision: ev.revision });
}

function normalizeSheetEvent(
    i: number,
    ev: Extract<WorkbookRawEvent, { kind: 'sheet' }>,
    events: readonly WorkbookRawEvent[],
    links: ISheetEventLinks,
    consumed: Uint8Array,
    ops: AtomicTableOp[],
    lastOpIdxBySheet: Map<string, number>
): void {
    const move = getMoveRangeBounds(ev.mutation);
    if (move) {
        const { movedTables, movedTableRevisions } = collectTrailingMovedTables(i, ev.mutation, events, links, consumed);
        if (movedTables.size > 0) {
            pushOp(ops, lastOpIdxBySheet, {
                kind: 'whole-move',
                fromSheetId: move.fromSheet,
                toSheetId: move.toSheet,
                mutation: ev.mutation,
                movedTables,
                movedTableRevisions,
                layoutsAfter: overlayLayouts(ev.tableLayouts, move.toSheet, [...movedTables.values()]),
                sheetRevision: ev.revision,
            });
            return;
        }
        pushOp(ops, lastOpIdxBySheet, {
            kind: 'worksheet-only',
            sheetId: move.fromSheet,
            mutation: ev.mutation,
            layoutsAfter: ev.tableLayouts,
            sheetRevision: ev.revision,
        });
        return;
    }
    const sheetId = ev.mutation.params?.subUnitId;
    if (sheetId) {
        pushOp(ops, lastOpIdxBySheet, {
            kind: 'worksheet-only',
            sheetId,
            mutation: ev.mutation,
            layoutsAfter: ev.tableLayouts,
            sheetRevision: ev.revision,
        });
    }
}

/**
 * Normalizes a workbook-level raw stream of worksheet mutations and Table changes into complete,
 * post-operation-consistent AtomicTableOps in strict O(M) time using same-sheet index links.
 */
export function normalizeWorkbookOps(events: readonly WorkbookRawEvent[]): AtomicTableOp[] {
    if (events.length === 0) return [];

    const links = buildSheetEventLinks(events);
    const consumed = new Uint8Array(events.length);
    const structuralOps = buildWorksheetStructuralOps(events, links, consumed);
    const ops: AtomicTableOp[] = [];
    const lastOpIdxBySheet = new Map<string, number>();

    for (let i = 0; i < events.length; i++) {
        const structural = structuralOps.get(i);
        if (structural) {
            pushOp(ops, lastOpIdxBySheet, structural);
            continue;
        }
        if (consumed[i]) continue;
        consumed[i] = 1;

        const ev = events[i];
        if (ev.kind === 'table') {
            normalizeTableEvent(i, ev, events, links, consumed, ops, lastOpIdxBySheet);
        } else {
            normalizeSheetEvent(i, ev, events, links, consumed, ops, lastOpIdxBySheet);
        }
    }

    return ops;
}
