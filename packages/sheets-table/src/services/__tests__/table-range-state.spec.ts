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

import type { IRange } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import {
    bindTableReference,
    createTableLayout,
    getReferenceRange,
    projectTableReferenceEdits,
} from '../table-range-state';

const r = (startRow: number, endRow: number, startColumn: number, endColumn: number): IRange => ({
    startRow,
    endRow,
    startColumn,
    endColumn,
});

function layout(
    range: IRange,
    { subUnitId = 's1', showHeader = true, showFooter = false }: { subUnitId?: string; showHeader?: boolean; showFooter?: boolean } = {}
) {
    return createTableLayout(subUnitId, range, showHeader, showFooter);
}

describe('table-range-state', () => {
    it('binds full-width, data-only, headerless, and subset references while rejecting historical 0-data-row tables', () => {
        const normal = layout(r(0, 3, 0, 2));
        expect(bindTableReference(normal, 't1', r(0, 3, 0, 2))?.reference).toEqual({
            tableId: 't1',
            subUnitId: 's1',
            range: r(0, 3, 0, 2),
            headerVisible: true,
            hasHeader: true,
            dataEndRow: 3,
            isFullWidth: true,
        });
        expect(bindTableReference(normal, 't1', r(1, 3, 0, 2))?.reference).toMatchObject({
            hasHeader: false,
            headerVisible: true,
            isFullWidth: true,
        });
        expect(bindTableReference(normal, 't1', r(0, 3, 1, 1))?.state).toEqual({
            kind: 'table',
            tableId: 't1',
            sheetId: 's1',
            scope: 'subset',
            startOffset: 1,
            endOffset: 1,
            includeHeader: true,
            includeTotals: false,
        });

        // Header-only bad snapshot has 0 data rows and must degrade safely to ordinary range.
        const emptySnapshot = layout(r(0, 0, 0, 2), { showHeader: true, showFooter: false });
        expect(bindTableReference(emptySnapshot, 't1', r(0, 0, 0, 2))).toBeUndefined();
        expect(getReferenceRange(
            { kind: 'table', tableId: 't1', sheetId: 's1', scope: 'full', includeHeader: true },
            emptySnapshot
        )).toBeNull();
    });

    it('invalidates a sole-column subset when that column is removed instead of rebinding adjacent data', () => {
        const before = layout(r(0, 2, 0, 2));
        const projection = projectTableReferenceEdits(before, 't1', r(0, 2, 1, 1), [
            { kind: 'remove', axis: 'column', index: 1, count: 1 },
        ]);
        expect(projection).toEqual({
            before: r(0, 2, 1, 1),
            after: null,
            subUnitId: 's1',
            change: { before: r(0, 2, 1, 1), after: null, subUnitId: 's1' },
        });
    });

    it('returns undefined when a resize detaches a subset column without moving or resizing its cells', () => {
        const before = layout(r(0, 2, 0, 2));
        const projection = projectTableReferenceEdits(before, 't1', r(0, 2, 1, 1), [
            { kind: 'resize', newRange: r(0, 2, 0, 0) },
        ]);
        expect(projection).toBeUndefined();
    });

    it('projects column insert/remove, multi-step paste expansion, header toggle, footer toggle, and cross-sheet move', () => {
        const base = layout(r(0, 3, 0, 2));
        expect(projectTableReferenceEdits(base, 't1', r(0, 3, 2, 2), [
            { kind: 'insert', axis: 'column', index: 1, count: 1 },
        ])).toEqual({
            before: r(0, 3, 2, 2),
            after: r(0, 3, 3, 3),
            subUnitId: 's1',
            change: {
                before: r(0, 3, 2, 2),
                after: r(0, 3, 3, 3),
                subUnitId: 's1',
                hasHeader: true,
                previousHasHeader: true,
                isFullWidth: false,
                columnIndex: 1,
            },
        });

        // Multi-step row + column expansion in one command
        expect(projectTableReferenceEdits(base, 't1', r(0, 3, 0, 2), [
            { kind: 'insert', axis: 'row', index: 4, count: 2 },
            { kind: 'insert', axis: 'column', index: 3, count: 1 },
        ])).toEqual({
            before: r(0, 3, 0, 2),
            after: r(0, 5, 0, 3),
            subUnitId: 's1',
            change: {
                before: r(0, 3, 0, 2),
                after: r(0, 5, 0, 3),
                subUnitId: 's1',
                hasHeader: true,
                previousHasHeader: true,
                isFullWidth: true,
                rowIndex: 4,
                columnIndex: 3,
            },
        });

        // In-place showHeader toggle emits even when bounds stay identical
        expect(projectTableReferenceEdits(base, 't1', r(0, 3, 0, 2), [
            { kind: 'visibility', showHeader: false },
        ])).toEqual({
            before: r(0, 3, 0, 2),
            after: r(0, 3, 0, 2),
            subUnitId: 's1',
            change: {
                before: r(0, 3, 0, 2),
                after: r(0, 3, 0, 2),
                subUnitId: 's1',
                hasHeader: false,
                previousHasHeader: true,
                isFullWidth: true,
            },
        });

        // Enabling footer shrinks full-width reference to exclude the totals row
        expect(projectTableReferenceEdits(base, 't1', r(0, 3, 0, 2), [
            { kind: 'visibility', showFooter: true },
        ])).toMatchObject({
            before: r(0, 3, 0, 2),
            after: r(0, 2, 0, 2),
            change: { hasHeader: true, previousHasHeader: true, isFullWidth: true },
        });

        // Cross-sheet move preserves subset offset and updates subUnitId
        expect(projectTableReferenceEdits(base, 't1', r(0, 3, 1, 1), [
            { kind: 'move', toSubUnitId: 's2', toRange: r(2, 5, 4, 6) },
        ])).toMatchObject({
            before: r(0, 3, 1, 1),
            after: r(2, 5, 5, 5),
            subUnitId: 's2',
            change: { subUnitId: 's2', isFullWidth: false, hasHeader: true },
        });
    });

    it('promotes data-only full-width reference to include header when the table grows', () => {
        const before = layout(r(0, 3, 0, 2), { showHeader: true });
        expect(projectTableReferenceEdits(before, 't1', r(1, 3, 0, 2), [
            { kind: 'insert', axis: 'row', index: 4, count: 1 },
        ])).toMatchObject({
            before: r(1, 3, 0, 2),
            after: r(0, 4, 0, 2),
            change: { previousHasHeader: false, hasHeader: true, isFullWidth: true, rowIndex: 4 },
        });
    });
});
