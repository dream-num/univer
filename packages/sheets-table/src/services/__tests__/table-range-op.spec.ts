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
    RemoveRowMutation,
} from '@univerjs/sheets';
import { describe, expect, it } from 'vitest';
import type { ITableChange, ITableLayout } from '../../types/type';
import type { ITableLayoutSnapshot, WorkbookRawEvent } from '../table-range-op';
import { getMoveRangeBounds, normalizeWorkbookOps } from '../table-range-op';

const r = (startRow: number, endRow: number, startColumn: number, endColumn: number): IRange => ({
    startRow,
    endRow,
    startColumn,
    endColumn,
});

function layout(
    range: IRange,
    { subUnitId = 's1', showHeader = true, showFooter = false }: { subUnitId?: string; showHeader?: boolean; showFooter?: boolean } = {}
): ITableLayout {
    return {
        subUnitId,
        range: { ...range },
        bodyRange: {
            startRow: range.startRow + (showHeader ? 1 : 0),
            endRow: range.endRow - (showFooter ? 1 : 0),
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

const rowColEv = (
    id: string,
    range: IRange,
    tableLayouts?: ITableLayoutSnapshot[],
    revision?: number
): WorkbookRawEvent => ({
    kind: 'sheet',
    mutation: sheetMut(id, { unitId: 'u1', subUnitId: 's1', range }),
    ...(tableLayouts ? { tableLayouts } : {}),
    ...(revision !== undefined ? { revision } : {}),
});

const moveEv = (
    fromRange: IRange,
    toRange: IRange,
    tableLayouts?: ITableLayoutSnapshot[],
    revision?: number
): WorkbookRawEvent => ({
    kind: 'sheet',
    mutation: sheetMut(MoveRangeMutation.id, {
        unitId: 'u1',
        from: { subUnitId: 's1', value: {} },
        to: { subUnitId: 's1', value: {} },
        fromRange,
        toRange,
    }),
    ...(tableLayouts ? { tableLayouts } : {}),
    ...(revision !== undefined ? { revision } : {}),
});

const tableEv = (
    tableId: string,
    edit: ITableChange['edit'],
    before?: ITableLayout,
    after?: ITableLayout,
    revision?: number
): WorkbookRawEvent => ({
    kind: 'table',
    change: { unitId: 'u1', tableId, before, after, edit },
    ...(revision !== undefined ? { revision } : {}),
});

describe('normalizeWorkbookOps', () => {
    it('merges RemoveCol with preceding Delete + fromWorksheet Move and trailing SetSheetTable into one op with post-op layoutsAfter', () => {
        const tableA = layout(r(1, 3, 1, 1));
        const tableBBefore = layout(r(5, 7, 1, 3));
        const tableBAfter = layout(r(5, 7, 1, 2));
        const tableCBefore = layout(r(1, 3, 5, 7));
        const tableCAfter = layout(r(1, 3, 4, 6));

        const ops = normalizeWorkbookOps([
            tableEv('A', { type: 'delete' }, tableA),
            tableEv('C', { type: 'move', fromWorksheet: true }, tableCBefore, tableCAfter),
            // Intermediate snapshot at RemoveCol time: A gone, C already shifted, B not shrunk yet.
            rowColEv(RemoveColMutation.id, r(0, 9, 1, 1), [
                { tableId: 'B', layout: tableBBefore },
                { tableId: 'C', layout: tableCAfter },
            ]),
            tableEv('B', { type: 'remove', axis: 'column', index: 1, count: 1, shiftsCells: false }, tableBBefore, tableBAfter),
        ]);

        expect(ops).toHaveLength(1);
        const op = ops[0];
        expect(op.kind).toBe('worksheet-structural');
        if (op.kind !== 'worksheet-structural') return;
        expect([...op.deletedTables.keys()]).toEqual(['A']);
        expect([...op.tableChanges.keys()]).toEqual(['C', 'B']);
        // Post-op layoutsAfter must already show B shrunk (B6:C8), never intermediate B6:D8.
        expect(op.layoutsAfter).toEqual([
            { tableId: 'B', layout: tableBAfter },
            { tableId: 'C', layout: tableCAfter },
        ]);
    });

    it('caps each Table to one sizing change per worksheet-structural op so a following Resize stays separate', () => {
        const before = layout(r(1, 3, 1, 3));
        const afterRemove = layout(r(1, 3, 1, 2));
        const afterResize = layout(r(1, 3, 1, 1));

        const ops = normalizeWorkbookOps([
            rowColEv(RemoveColMutation.id, r(0, 9, 2, 2), [{ tableId: 'T', layout: before }]),
            tableEv('T', { type: 'remove', axis: 'column', index: 2, count: 1, shiftsCells: false }, before, afterRemove),
            tableEv('T', { type: 'resize' }, afterRemove, afterResize),
        ]);

        expect(ops).toHaveLength(2);
        expect(ops[0].kind).toBe('worksheet-structural');
        if (ops[0].kind === 'worksheet-structural') {
            expect(ops[0].tableChanges.get('T')).toHaveLength(1);
            expect(ops[0].layoutsAfter).toEqual([{ tableId: 'T', layout: afterRemove }]);
        }
        expect(ops[1]).toMatchObject({ kind: 'table-only', change: { edit: { type: 'resize' } } });
    });

    it('splits independent MoveRange before Table RemoveCol (shiftsCells: true) into two unambiguous ops', () => {
        const before = layout(r(1, 3, 1, 3));
        const after = layout(r(1, 3, 1, 2));

        const ops = normalizeWorkbookOps([
            moveEv(r(1, 3, 2, 2), r(1, 3, 1, 1), [{ tableId: 'T', layout: before }]),
            tableEv('T', { type: 'remove', axis: 'column', index: 1, count: 1, shiftsCells: true }, before, after),
            moveEv(r(1, 3, 2, 3), r(1, 3, 1, 2), [{ tableId: 'T', layout: after }]),
        ]);

        expect(ops).toHaveLength(2);
        expect(ops[0].kind).toBe('worksheet-only');
        expect(ops[1].kind).toBe('table-strip');
        if (ops[1].kind === 'table-strip') {
            expect(ops[1].tableId).toBe('T');
            expect(getMoveRangeBounds(ops[1].stripMove)?.fromRange).toEqual(r(1, 3, 2, 3));
        }
    });

    it('still pairs historical preceding MoveRange + SetSheetTable (no shiftsCells) into one table-strip op', () => {
        const before = layout(r(1, 3, 1, 4));
        const after = layout(r(1, 3, 1, 3));

        const ops = normalizeWorkbookOps([
            moveEv(r(1, 3, 3, 4), r(1, 3, 2, 3), [{ tableId: 'T', layout: before }]),
            tableEv('T', { type: 'remove', axis: 'column', index: 2, count: 1 }, before, after),
        ]);

        expect(ops).toHaveLength(1);
        expect(ops[0].kind).toBe('table-strip');
        if (ops[0].kind === 'table-strip') {
            expect(ops[0].layoutsAfter).toEqual([{ tableId: 'T', layout: after }]);
        }
    });

    it('pairs Delete + InsertCol + Add into a rebuilt worksheet-structural op while keeping unrelated preceding Delete separate', () => {
        const unrelated = layout(r(7, 9, 5, 6));
        const shrunk = layout(r(1, 3, 1, 2));
        const restored = layout(r(1, 3, 1, 3));

        const ops = normalizeWorkbookOps([
            tableEv('U', { type: 'delete' }, unrelated),
            tableEv('T', { type: 'delete' }, shrunk),
            rowColEv(InsertColMutation.id, r(0, 9, 1, 1), []),
            tableEv('T', { type: 'add' }, undefined, restored),
        ]);

        expect(ops).toHaveLength(2);
        expect(ops[0]).toMatchObject({ kind: 'table-only', change: { tableId: 'U', edit: { type: 'delete' } } });
        expect(ops[1].kind).toBe('worksheet-structural');
        if (ops[1].kind === 'worksheet-structural') {
            expect([...ops[1].rebuiltTables.keys()]).toEqual(['T']);
            expect(ops[1].layoutsAfter).toEqual([{ tableId: 'T', layout: restored }]);
        }
    });

    it('keeps multi-span filtered RemoveRowMutations as distinct sequential worksheet-structural ops', () => {
        const initial = layout(r(1, 5, 1, 3));
        const mid = layout(r(1, 4, 1, 3));
        const final = layout(r(1, 3, 1, 3));

        const ops = normalizeWorkbookOps([
            rowColEv(RemoveRowMutation.id, r(4, 4, 0, 9), [{ tableId: 'T', layout: initial }]),
            tableEv('T', { type: 'remove', axis: 'row', index: 4, count: 1, shiftsCells: false }, initial, mid),
            rowColEv(RemoveRowMutation.id, r(2, 2, 0, 9), [{ tableId: 'T', layout: mid }]),
            tableEv('T', { type: 'remove', axis: 'row', index: 2, count: 1, shiftsCells: false }, mid, final),
        ]);

        expect(ops).toHaveLength(2);
        expect(ops[0].kind).toBe('worksheet-structural');
        expect(ops[1].kind).toBe('worksheet-structural');
    });

    it('keeps a following Table Resize separate after RemoveCol, RemoveRow, or InsertRow translates the Table', () => {
        const before = layout(r(1, 3, 1, 3));
        const cases = [
            { mutId: RemoveColMutation.id, mutRange: r(0, 9, 0, 0), shifted: layout(r(1, 3, 0, 2)), resized: layout(r(1, 3, 0, 1)) },
            { mutId: RemoveRowMutation.id, mutRange: r(0, 0, 0, 9), shifted: layout(r(0, 2, 1, 3)), resized: layout(r(0, 1, 1, 3)) },
            { mutId: InsertRowMutation.id, mutRange: r(0, 0, 0, 9), shifted: layout(r(2, 4, 1, 3)), resized: layout(r(2, 5, 1, 3)) },
        ];
        for (const { mutId, mutRange, shifted, resized } of cases) {
            const ops = normalizeWorkbookOps([
                tableEv('T', { type: 'move', fromWorksheet: true }, before, shifted),
                rowColEv(mutId, mutRange, [{ tableId: 'T', layout: shifted }]),
                tableEv('T', { type: 'resize' }, shifted, resized),
            ]);
            expect(ops).toHaveLength(2);
            expect(ops[0].kind).toBe('worksheet-structural');
            expect(ops[1]).toMatchObject({ kind: 'table-only', change: { edit: { type: 'resize' } } });
        }
    });

    it('preserves distinct per-axis enqueue revisions across normalized atomic ops', () => {
        const before = layout(r(1, 3, 1, 3));
        const after = layout(r(1, 3, 1, 4));
        const ops = normalizeWorkbookOps([
            tableEv('T', { type: 'insert', axis: 'column', index: 2, count: 1, shiftsCells: true }, before, after, 1),
            moveEv(r(1, 3, 2, 3), r(1, 3, 3, 4), [{ tableId: 'T', layout: after }], 2),
        ]);

        expect(ops).toHaveLength(1);
        expect(ops[0]).toMatchObject({ kind: 'table-strip', tableRevision: 1, sheetRevision: 2 });
    });
});
