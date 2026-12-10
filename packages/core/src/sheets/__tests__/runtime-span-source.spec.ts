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

import { afterEach, describe, expect, it } from 'vitest';
import type { IRange } from '../typedef';
import { createCoreTestBed } from './create-core-test-bed';

describe('runtime span source through a real worksheet', () => {
    const cleanup: Array<() => void> = [];

    afterEach(() => {
        cleanup.splice(0).forEach((dispose) => dispose());
    });

    function createWorksheet() {
        const bed = createCoreTestBed();
        cleanup.push(() => bed.univer.dispose());
        return bed.sheet.getActiveSheet()!;
    }

    it('queries runtime merges without adding them to ordinary merge data or snapshots', () => {
        const worksheet = createWorksheet();
        const native = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
        const runtime = { startRow: 2, endRow: 4, startColumn: 3, endColumn: 4 };
        worksheet.setMergeData([native]);
        const spans = worksheet.getSpanModel();
        spans.setRuntimeSpanSource(spans.prepareRuntimeSpans(new Map([['report-a', [runtime]]])));

        expect(worksheet.getMergedCell(3, 4)).toEqual(runtime);
        expect(worksheet.getCellInfoInMergeData(3, 4)).toMatchObject({
            startRow: 2,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
            isMerged: true,
        });
        expect(worksheet.getMergedCellRange(1, 2, 3, 3)).toEqual([runtime]);
        expect(worksheet.isRowContainsMergedCell(3)).toBe(true);
        expect(worksheet.isColumnContainsMergedCell(4)).toBe(true);
        expect(worksheet.getMergeData()).toEqual([native]);
        expect(worksheet.getSnapshot().mergeData).toEqual([native]);
        expect(spans.getMergeDataIndex(3, 4)).toBe(-1);
        expect(spans.getMergeIdentity(3, 4)).not.toBe(spans.getMergeIdentity(0, 0));
        expect(spans.getMergeIdentity(3, 4)).toBe(spans.getMergeIdentity(2, 3));
        expect(spans.getEffectiveMergeData()).toEqual([native, runtime]);
    });

    it('keeps separate owners with coincident local indexes and replaces a warmed range query', () => {
        const worksheet = createWorksheet();
        const spans = worksheet.getSpanModel();
        const a = { startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 };
        const b = { startRow: 4, endRow: 5, startColumn: 1, endColumn: 1 };
        spans.setRuntimeSpanSource(spans.prepareRuntimeSpans(new Map([['a', [a]], ['b', [b]]])));
        expect(spans.getMergeIdentity(2, 1)).not.toBe(spans.getMergeIdentity(4, 1));
        expect(worksheet.getMergedCellRange(2, 1, 5, 1)).toEqual([a, b]);
        spans.setRuntimeSpanSource(spans.prepareRuntimeSpans(new Map([['a', []], ['b', [b]]])));
        expect(worksheet.getMergedCell(2, 1)).toBeNull();
        expect(worksheet.getMergedCellRange(2, 1, 5, 1)).toEqual([b]);
        spans.setRuntimeSpanSource(undefined);
        expect(spans.hasMergedCells()).toBe(false);
    });

    it('does not expand a huge rectangle or retain caller-owned range objects', () => {
        const worksheet = createWorksheet();
        const spans = worksheet.getSpanModel();
        const range = { startRow: 0, endRow: 999999, startColumn: 0, endColumn: 9999 };
        const expected = { ...range };
        const sources = new Map<string, readonly IRange[]>([['large', [range]]]);
        spans.setRuntimeSpanSource(spans.prepareRuntimeSpans(sources));
        range.endRow = 1;
        sources.clear();
        expect(worksheet.getMergedCell(999999, 9999)).toEqual(expected);
        expect(worksheet.getMergedCellRange(999999, 9999, 999999, 9999)).toEqual([expected]);
    });

    it('withdraws a conflicting owner as a whole when native merges change', () => {
        const worksheet = createWorksheet();
        const spans = worksheet.getSpanModel();
        const first = { startRow: 2, endRow: 3, startColumn: 0, endColumn: 0 };
        const second = { startRow: 5, endRow: 6, startColumn: 0, endColumn: 0 };
        const other = { startRow: 8, endRow: 9, startColumn: 0, endColumn: 0 };
        const changes: string[][] = [];
        spans.setRuntimeSpanSource(
            spans.prepareRuntimeSpans(new Map([['a', [first, second]], ['b', [other]]])),
            (owners) => {
                changes.push(owners);
                expect(worksheet.getMergedCell(5, 0)).toBeNull();
                expect(worksheet.getMergedCell(8, 0)).toEqual(other);
            }
        );
        worksheet.setMergeData([{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 }]);
        expect(changes).toEqual([['a']]);
        expect(spans.getRuntimeSpanSources().get('a')).toEqual([]);
        expect(worksheet.getSnapshot().mergeData).toHaveLength(1);
        worksheet.setMergeData([]);
        expect(worksheet.getMergedCell(8, 0)).toEqual(other);
        expect(worksheet.getMergedCell(5, 0)).toBeNull();
    });
});
