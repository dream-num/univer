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
import type { ISheetCommandSharedParams } from '@univerjs/sheets';
import {
    InsertColMutation,
    InsertRowMutation,
    MoveRangeMutation,
    RemoveColMutation,
} from '@univerjs/sheets';
import { describe, expect, it } from 'vitest';
import type { ITableChange, ITableLayout } from '../../types/type';
import type { ITableLayoutSnapshot, WorkbookRawEvent } from '../table-range-op';
import type { IBatchNotification, ReferenceState, TableLayoutLookup } from '../table-range-state';
import { normalizeWorkbookOps } from '../table-range-op';
import {
    applyAtomicOp,
    applyTableChange,
    bindTableReference,
    getReferenceRange,
} from '../table-range-state';

const r = (startRow: number, endRow: number, startColumn: number, endColumn: number): IRange => ({
    startRow,
    endRow,
    startColumn,
    endColumn,
});

function reduceBatch(
    initialState: ReferenceState,
    initialLayout: ITableLayout | undefined,
    events: readonly WorkbookRawEvent[],
    findTableLayout: TableLayoutLookup = () => undefined
) {
    let state = initialState;
    let currentLayout = initialLayout;
    const notifications: IBatchNotification[] = [];
    for (const op of normalizeWorkbookOps(events)) {
        const step = applyAtomicOp(state, currentLayout, op, findTableLayout);
        state = step.nextState;
        currentLayout = step.nextLayout;
        if (step.notification) notifications.push(step.notification);
    }
    return { nextState: state, nextLayout: currentLayout, notifications };
}

function layout(
    range: IRange,
    { subUnitId = 's1', showHeader = true, showFooter = false }: { subUnitId?: string; showHeader?: boolean; showFooter?: boolean } = {}
): ITableLayout {
    return {
        subUnitId,
        range,
        bodyRange: {
            startRow: showHeader ? range.startRow + 1 : range.startRow,
            endRow: showFooter ? range.endRow - 1 : range.endRow,
            startColumn: range.startColumn,
            endColumn: range.endColumn,
        },
        showHeader,
        showFooter,
    };
}

const sheetMut = (id: string, params: Record<string, unknown>): IMutationInfo<ISheetCommandSharedParams> => ({
    id,
    params: params as unknown as ISheetCommandSharedParams,
});

const sheetEv = (id: string, range: IRange, subUnitId = 's1'): WorkbookRawEvent => ({
    kind: 'sheet',
    mutation: sheetMut(id, { unitId: 'u1', subUnitId, range }),
});

const moveEv = (fromRange: IRange, toRange: IRange, tableLayouts?: ITableLayoutSnapshot[]): WorkbookRawEvent => ({
    kind: 'sheet',
    mutation: sheetMut(MoveRangeMutation.id, {
        unitId: 'u1',
        from: { subUnitId: 's1', value: {} },
        to: { subUnitId: 's1', value: {} },
        fromRange,
        toRange,
    }),
    ...(tableLayouts ? { tableLayouts } : {}),
});

const tableChange = (
    edit: ITableChange['edit'],
    before?: ITableLayout,
    after?: ITableLayout,
    tableId = 't1'
): ITableChange => ({ unitId: 'u1', tableId, before, after, edit });

const tableEv = (
    edit: ITableChange['edit'],
    before?: ITableLayout,
    after?: ITableLayout,
    tableId = 't1'
): WorkbookRawEvent => ({ kind: 'table', change: tableChange(edit, before, after, tableId) });

describe('table-range-state', () => {
    const baseRange = r(0, 3, 0, 2);

    it('invalidates a sole-column subset when that column is removed instead of rebinding adjacent data', () => {
        const before = layout(r(0, 2, 0, 2));
        const after = layout(r(0, 2, 0, 1));
        const matched = bindTableReference(before, 't1', r(0, 2, 1, 1))!;
        expect(matched.state).toEqual({
            kind: 'table',
            tableId: 't1',
            sheetId: 's1',
            scope: 'subset',
            startOffset: 1,
            endOffset: 1,
            includeHeader: true,
            includeTotals: false,
        });

        const res = applyTableChange(matched.state, tableChange({ type: 'remove', axis: 'column', index: 1, count: 1 }, before, after));
        expect(res.nextState).toEqual({ kind: 'invalid' });
        expect(getReferenceRange(res.nextState, after)).toBeNull();
    });

    it('detaches a subset to ordinary when a resize excludes its column while keeping the cells', () => {
        const before = layout(r(0, 2, 0, 2));
        const after = layout(r(0, 2, 0, 0));
        const matched = bindTableReference(before, 't1', r(0, 2, 1, 1))!;
        const res = applyTableChange(matched.state, tableChange({ type: 'resize' }, before, after));
        expect(res.nextState).toEqual({ kind: 'ordinary', sheetId: 's1', range: r(0, 2, 1, 1) });
    });

    it('preserves distinct includeTotals intent across totals deletion and undo', () => {
        const withFooter = layout(baseRange, { showFooter: true });
        const withoutFooter = layout(r(0, 2, 0, 2), { showFooter: false });
        const withoutTotals = bindTableReference(withFooter, 't1', r(0, 2, 1, 1))!;
        const withTotals = bindTableReference(withFooter, 't1', r(0, 3, 1, 1))!;
        const delEv = tableEv({ type: 'remove', axis: 'row', index: 3, count: 1 }, withFooter, withoutFooter);
        const undoEv = tableEv({ type: 'insert', axis: 'row', index: 3, count: 1 }, withoutFooter, withFooter);

        const delExcl = reduceBatch(withoutTotals.state, withFooter, [delEv]);
        const delIncl = reduceBatch(withTotals.state, withFooter, [delEv]);
        expect(delExcl.notifications).toEqual([]);
        expect(delIncl.notifications.map((n) => [n.before, n.after])).toEqual([[r(0, 3, 1, 1), r(0, 2, 1, 1)]]);

        const undoExcl = reduceBatch(delExcl.nextState, delExcl.nextLayout, [undoEv]);
        const undoIncl = reduceBatch(delIncl.nextState, delIncl.nextLayout, [undoEv]);
        expect(undoExcl.notifications).toEqual([]);
        expect(getReferenceRange(undoExcl.nextState, withFooter)?.range).toEqual(r(0, 2, 1, 1));
        expect(undoIncl.notifications.map((n) => [n.before, n.after])).toEqual([[r(0, 2, 1, 1), r(0, 3, 1, 1)]]);
    });

    it('keeps a data-only reference alive with emptyBody when all data rows are removed and restores on undo', () => {
        const before = layout(r(0, 2, 0, 2));
        const empty = layout(r(0, 0, 0, 2));
        const dataSubset = bindTableReference(before, 't1', r(1, 2, 1, 1))!;
        const dataFull = bindTableReference(before, 't1', r(1, 2, 0, 2))!;
        const withHeader = bindTableReference(before, 't1', r(0, 2, 0, 2))!;
        const removeAll = tableEv({ type: 'remove', axis: 'row', index: 1, count: 2 }, before, empty);
        const restoreAll = tableEv({ type: 'insert', axis: 'row', index: 1, count: 2 }, empty, before);

        // Subset data-only stays alive with range: null + emptyBody: true (no inverted range) and recovers to exact data rows.
        const subsetEmpty = reduceBatch(dataSubset.state, before, [removeAll]);
        expect(subsetEmpty.nextState).toEqual(dataSubset.state);
        expect(subsetEmpty.notifications).toEqual([
            expect.objectContaining({
                before: r(1, 2, 1, 1),
                after: null,
                change: expect.objectContaining({ before: r(1, 2, 1, 1), after: null, emptyBody: true, hasHeader: false, rowIndex: 1 }),
            }),
        ]);
        const subsetRestored = reduceBatch(subsetEmpty.nextState, subsetEmpty.nextLayout, [restoreAll]);
        expect(subsetRestored.nextState).toEqual(dataSubset.state);
        expect(subsetRestored.notifications).toEqual([
            expect.objectContaining({
                before: null,
                after: r(1, 2, 1, 1),
                change: expect.objectContaining({ before: null, after: r(1, 2, 1, 1), hasHeader: false, rowIndex: 1 }),
            }),
        ]);
        expect(subsetRestored.notifications[0].change?.emptyBody).toBeUndefined();

        // Full-width data-only stays alive on empty body and adopts header on subsequent growth.
        const fullEmpty = reduceBatch(dataFull.state, before, [removeAll]);
        expect(fullEmpty.nextState.kind).toBe('table');
        expect(fullEmpty.notifications).toEqual([
            expect.objectContaining({
                before: r(1, 2, 0, 2),
                after: null,
                change: expect.objectContaining({ emptyBody: true, hasHeader: false, isFullWidth: true }),
            }),
        ]);
        const fullRestored = reduceBatch(fullEmpty.nextState, fullEmpty.nextLayout, [restoreAll]);
        expect(fullRestored.notifications).toEqual([
            expect.objectContaining({
                before: null,
                after: r(0, 2, 0, 2),
                change: expect.objectContaining({ previousHasHeader: false, hasHeader: true, isFullWidth: true }),
            }),
        ]);

        // Header-inclusive reference keeps projecting to the header row with emptyBody: true.
        const headerRes = reduceBatch(withHeader.state, before, [removeAll]);
        expect(headerRes.nextState.kind).toBe('table');
        expect(headerRes.notifications).toEqual([
            expect.objectContaining({
                before: r(0, 2, 0, 2),
                after: r(0, 0, 0, 2),
                change: expect.objectContaining({ emptyBody: true, hasHeader: true }),
            }),
        ]);
    });

    it('tracks column edits while a data-only binding is empty and invalidates on sole-column removal, table delete, or out-of-bounds rebuild', () => {
        const before = layout(r(0, 2, 0, 2));
        const empty = layout(r(0, 0, 0, 2));
        const emptyWider = layout(r(0, 0, 0, 3));
        const restoredWider = layout(r(0, 1, 0, 3));
        const subset = bindTableReference(before, 't1', r(1, 2, 1, 1))!;

        // 1) Empty body + insert column before subset (silent offset shift) + add data row -> recovers at shifted column.
        const emptyRes = reduceBatch(subset.state, before, [
            tableEv({ type: 'remove', axis: 'row', index: 1, count: 2 }, before, empty),
            tableEv({ type: 'insert', axis: 'column', index: 0, count: 1 }, empty, emptyWider),
            tableEv({ type: 'insert', axis: 'row', index: 1, count: 1 }, emptyWider, restoredWider),
        ]);
        expect(emptyRes.notifications).toHaveLength(2);
        expect(emptyRes.notifications[0]).toMatchObject({ before: r(1, 2, 1, 1), after: null, change: expect.objectContaining({ emptyBody: true }) });
        expect(emptyRes.notifications[1]).toMatchObject({ before: null, after: r(1, 1, 2, 2), change: expect.objectContaining({ hasHeader: false }) });

        // 2) Sole referenced column deleted while empty -> terminal invalidation without `change`.
        const delColRes = reduceBatch(subset.state, empty, [
            tableEv({ type: 'remove', axis: 'column', index: 1, count: 1 }, empty, layout(r(0, 0, 0, 1))),
        ]);
        expect(delColRes.nextState).toEqual({ kind: 'invalid' });
        expect(delColRes.notifications).toEqual([{ before: null, after: null, subUnitId: 's1' }]);

        // 3) Deleting Table (convert to range) while empty-body data-only -> terminal invalidation without `change`.
        const delTableRes = reduceBatch(subset.state, empty, [tableEv({ type: 'delete' }, empty)]);
        expect(delTableRes.nextState).toEqual({ kind: 'invalid' });
        expect(delTableRes.notifications).toEqual([{ before: null, after: null, subUnitId: 's1' }]);

        // 4) Cross-sheet worksheet move while empty-body still carries `change.emptyBody: true` so watcher is never disposed.
        const movedSheet = reduceBatch(subset.state, empty, [
            tableEv({ type: 'move', fromWorksheet: true }, empty, layout(r(0, 0, 0, 2), { subUnitId: 's2' })),
        ]);
        expect(movedSheet.nextState).toMatchObject({ kind: 'table', sheetId: 's2' });
        expect(movedSheet.notifications).toEqual([
            expect.objectContaining({ before: null, after: null, subUnitId: 's2', change: expect.objectContaining({ emptyBody: true }) }),
        ]);

        // 5) Out-of-bounds subset offsets on an empty Table are truly invalid (not emptyBody).
        expect(getReferenceRange(subset.state, layout(r(0, 0, 0, 0)))).toBeNull();

        // 6) Delete + InsertCol + Add rebuild while empty shifts subset cleanly and invalidates if shifted out of bounds.
        const rebuiltOk = reduceBatch(subset.state, empty, [
            tableEv({ type: 'delete' }, empty),
            sheetEv(InsertColMutation.id, r(0, 9, 0, 0)),
            tableEv({ type: 'add' }, undefined, emptyWider),
        ]);
        expect(rebuiltOk.nextState).toMatchObject({ kind: 'table', scope: 'subset', startOffset: 2, endOffset: 2 });
        const rebuiltOob = reduceBatch(subset.state, empty, [
            tableEv({ type: 'delete' }, empty),
            sheetEv(InsertColMutation.id, r(0, 9, 0, 0)),
            tableEv({ type: 'add' }, undefined, layout(r(0, 0, 0, 1))),
        ]);
        expect(rebuiltOob.nextState).toEqual({ kind: 'invalid' });
        expect(rebuiltOob.notifications).toEqual([{ before: null, after: null, subUnitId: 's1' }]);
    });

    it('emits once when MoveRangeMutation precedes SetSheetTableMutation on table column insert undo', () => {
        const before = layout(r(0, 2, 0, 3));
        const after = layout(r(0, 2, 0, 2));
        const matched = bindTableReference(before, 't1', r(0, 2, 2, 2))!;

        const res = reduceBatch(matched.state, before, [
            moveEv(r(0, 2, 2, 3), r(0, 2, 1, 2)),
            tableEv({ type: 'remove', axis: 'column', index: 1, count: 1 }, before, after),
        ]);

        expect(res.notifications).toHaveLength(1);
        expect(res.notifications[0]).toMatchObject({
            before: r(0, 2, 2, 2),
            after: r(0, 2, 1, 1),
            change: expect.objectContaining({ columnIndex: 1, isFullWidth: false, hasHeader: true }),
        });
    });

    it('emits each non-contiguous span sequentially with its own rowIndex for multi-span undo', () => {
        const l0 = layout(r(0, 2, 0, 2));
        const l1 = layout(r(0, 4, 0, 2));
        const l2 = layout(r(0, 5, 0, 2));
        const matched = bindTableReference(l0, 't1', l0.range)!;

        const res = reduceBatch(matched.state, l0, [
            sheetEv(InsertRowMutation.id, r(1, 2, 0, 9)),
            tableEv({ type: 'insert', axis: 'row', index: 1, count: 2 }, l0, l1),
            sheetEv(InsertRowMutation.id, r(4, 4, 0, 9)),
            tableEv({ type: 'insert', axis: 'row', index: 4, count: 1 }, l1, l2),
        ]);

        expect(res.notifications.map((n) => [n.before?.endRow, n.after?.endRow, n.change?.rowIndex])).toEqual([
            [2, 4, 1],
            [4, 5, 4],
        ]);
    });

    it('coalesces full-table delete + RemoveColMutation into a single null notification', () => {
        const before = layout(r(0, 2, 0, 2));
        const matched = bindTableReference(before, 't1', before.range)!;
        const res = reduceBatch(matched.state, before, [
            tableEv({ type: 'delete' }, before),
            sheetEv(RemoveColMutation.id, r(0, 9, 0, 2)),
        ]);

        expect(res.nextState).toEqual({ kind: 'invalid' });
        expect(res.notifications).toEqual([{ before: before.range, after: null, subUnitId: 's1' }]);
    });

    it('pairs Delete + InsertCol + Add into one rebuild step preserving full width', () => {
        const shrunk = layout(r(0, 2, 0, 1));
        const restored = layout(r(0, 2, 0, 2));
        const matched = bindTableReference(shrunk, 't1', shrunk.range)!;

        const res = reduceBatch(matched.state, shrunk, [
            tableEv({ type: 'delete' }, shrunk),
            sheetEv(InsertColMutation.id, r(0, 9, 0, 0)),
            tableEv({ type: 'add' }, undefined, restored),
        ]);

        expect(res.nextState).toMatchObject({ kind: 'table', tableId: 't1', scope: 'full' });
        expect(res.notifications).toHaveLength(1);
        expect(res.notifications[0]).toMatchObject({
            before: shrunk.range,
            after: restored.range,
            change: expect.objectContaining({ columnIndex: 0, isFullWidth: true, hasHeader: true }),
        });
    });

    it('emits on in-place showHeader toggle even when coordinates stay identical', () => {
        const withHeader = layout(r(0, 2, 0, 2), { showHeader: true });
        const withoutHeader = layout(r(0, 2, 0, 2), { showHeader: false });
        const matched = bindTableReference(withHeader, 't1', withHeader.range)!;

        const res = reduceBatch(matched.state, withHeader, [
            tableEv({ type: 'visibility' }, withHeader, withoutHeader),
        ]);

        expect(res.notifications).toHaveLength(1);
        expect(res.notifications[0]).toMatchObject({
            before: withHeader.range,
            after: withoutHeader.range,
            change: expect.objectContaining({ previousHasHeader: true, hasHeader: false }),
        });
    });

    it('pairs companion strip moves after mid-batch Table attach while ignoring unrelated tables', () => {
        const initial = layout(r(0, 2, 0, 2));
        const wider = layout(r(0, 2, 0, 3));
        const subsetRange = r(0, 2, 2, 2);
        const res = reduceBatch({ kind: 'ordinary', sheetId: 's1', range: subsetRange }, undefined, [
            tableEv({ type: 'add' }, undefined, initial),
            tableEv({ type: 'insert', axis: 'column', index: 1, count: 1 }, initial, wider),
            moveEv(r(0, 2, 1, 2), r(0, 2, 2, 3)),
        ]);

        expect(res.nextState).toMatchObject({ kind: 'table', tableId: 't1', scope: 'subset', startOffset: 3, endOffset: 3 });
        expect(res.notifications).toHaveLength(2);
        expect(res.notifications[1]).toMatchObject({
            before: subsetRange,
            after: r(0, 2, 3, 3),
            change: expect.objectContaining({ columnIndex: 1, isFullWidth: false }),
        });
    });

    it('matches strip MoveRangeMutation by signature even when another mutation sits in between', () => {
        const before = layout(r(0, 2, 0, 2));
        const after = layout(r(0, 2, 0, 3));
        const matched = bindTableReference(before, 't1', r(0, 2, 2, 2))!;

        const res = reduceBatch(matched.state, before, [
            tableEv({ type: 'insert', axis: 'column', index: 1, count: 1, shiftsCells: true }, before, after),
            // Intervening unrelated sheet mutation separates SetSheetTableMutation and MoveRangeMutation.
            sheetEv(InsertRowMutation.id, r(0, 0, 0, 5), 's2'),
            moveEv(r(0, 2, 1, 2), r(0, 2, 2, 3)),
        ]);

        expect(res.notifications).toHaveLength(1);
        expect(res.notifications[0]).toMatchObject({
            before: r(0, 2, 2, 2),
            after: r(0, 2, 3, 3),
            change: expect.objectContaining({ columnIndex: 1, isFullWidth: false }),
        });
    });

    it('keeps an independent MoveRange immediately before a historical preceding Undo strip MoveRange + SetSheetTable', () => {
        const before = layout(r(1, 3, 1, 4));
        const after = layout(r(1, 3, 1, 3));
        const colD = r(1, 3, 3, 3);
        const matched = bindTableReference(before, 't1', colD)!;

        const res = reduceBatch(matched.state, before, [
            // Independent user drag D2:D4 -> C2:C4 shares the same strip signature as the following historical Undo.
            moveEv(colD, r(1, 3, 2, 2), [{ tableId: 't1', layout: before }]),
            // Historical Undo of Table column insert at C (no shiftsCells): preceding strip move + SetSheetTable(remove col C).
            moveEv(r(1, 3, 3, 4), r(1, 3, 2, 3), [{ tableId: 't1', layout: before }]),
            tableEv({ type: 'remove', axis: 'column', index: 2, count: 1 }, before, after),
        ]);

        // First the independent move moves D -> C, then removing C invalidates the reference.
        expect(res.nextState).toEqual({ kind: 'invalid' });
        expect(res.notifications).toHaveLength(2);
        expect(res.notifications[0]).toMatchObject({ before: colD, after: r(1, 3, 2, 2) });
        expect(res.notifications[1]).toMatchObject({ before: r(1, 3, 2, 2), after: null });
    });

    it('keeps an independent MoveRange immediately before a Redo SetSheetTable + trailing strip MoveRange', () => {
        const before = layout(r(1, 3, 1, 3));
        const after = layout(r(1, 3, 1, 4));
        const colC = r(1, 3, 2, 2);
        const matched = bindTableReference(before, 't1', colC)!;

        const res = reduceBatch(matched.state, before, [
            // Independent move C2:C4 -> D2:D4 shares the +1 strip key with the following Redo insert at C.
            moveEv(colC, r(1, 3, 3, 3), [{ tableId: 't1', layout: before }]),
            tableEv({ type: 'insert', axis: 'column', index: 2, count: 1, shiftsCells: true }, before, after),
            moveEv(r(1, 3, 2, 3), r(1, 3, 3, 4), [{ tableId: 't1', layout: after }]),
        ]);

        // First move C -> D, then insert before C shifts D -> E (trailing strip move is consumed, not doubled).
        expect(res.nextState).toMatchObject({ kind: 'table', tableId: 't1', scope: 'subset', startOffset: 3, endOffset: 3 });
        expect(res.notifications).toHaveLength(2);
        expect(res.notifications[0]).toMatchObject({ before: colC, after: r(1, 3, 3, 3) });
        expect(res.notifications[1]).toMatchObject({
            before: r(1, 3, 3, 3),
            after: r(1, 3, 4, 4),
            change: expect.objectContaining({ columnIndex: 2, isFullWidth: false }),
        });
    });

    it('uses an empty contemporaneous tableLayouts snapshot instead of falling back to post-batch tables', () => {
        const laterTable = layout(r(1, 4, 1, 3), { showFooter: true });
        const source = r(1, 4, 5, 7);
        const dest = r(1, 4, 1, 3);

        const res = reduceBatch(
            { kind: 'ordinary', sheetId: 's1', range: source },
            undefined,
            // No Table existed yet at the moment MoveRange executed.
            [moveEv(source, dest, [])],
            () => ({ tableId: 't-later', layout: laterTable })
        );

        expect(res.nextState).toEqual({ kind: 'ordinary', sheetId: 's1', range: dest });
        expect(res.notifications).toEqual([{ before: source, after: dest, subUnitId: 's1' }]);
    });
});
