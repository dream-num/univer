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

import type { IRange, Worksheet } from '@univerjs/core';
import { IUniverInstanceService } from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { ExclusiveRangeService, IExclusiveRangeService } from '../../exclusive-range/exclusive-range.service';
import { createSheetTestBed } from '../../sheet-interceptor/__tests__/create-core-test-bed';
import { SheetInterceptorService } from '../../sheet-interceptor/sheet-interceptor.service';
import { RuntimeSpanService } from '../runtime-span.service';

const first: IRange = { startRow: 2, endRow: 4, startColumn: 1, endColumn: 1 };
const second: IRange = { startRow: 6, endRow: 8, startColumn: 1, endColumn: 1 };

describe('runtime span batch publication', () => {
    const cleanup: Array<() => void> = [];
    afterEach(() => cleanup.splice(0).forEach((dispose) => dispose()));

    function setup() {
        const bed = createSheetTestBed(undefined, [[SheetInterceptorService], [RuntimeSpanService], [IExclusiveRangeService, { useClass: ExclusiveRangeService }]]);
        cleanup.push(() => bed.univer.dispose());
        return { ...bed, worksheet: bed.sheet.getActiveSheet()!, service: bed.get(RuntimeSpanService) };
    }

    it('finishes notification-owned teardown before returning without accepting a reentrant write', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.afterCurrentUpdate(() => service.applyBatch([{ type: 'add', key, ranges: [first] }]));
        let removing = false;
        const subscription = service.changed$.subscribe(() => {
            if (removing) return;
            removing = true;
            expect(worksheet.getMergedCell(7, 1)).toEqual(second);
            expect(service.applyBatch([{ type: 'remove', key }])).toMatchObject({ success: false, reason: 'reentrant-update' });
            service.afterCurrentUpdate(() => service.applyBatch([{ type: 'remove', key }]));
            expect(worksheet.getMergedCell(7, 1)).toEqual(second);
        });
        service.applyBatch([{ type: 'replace', key, ranges: [second] }]);
        subscription.unsubscribe();
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
    });

    it('cannot resurrect source geometry from a completion callback while the service is disposing', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.afterCurrentUpdate(() => service.applyBatch([{ type: 'add', key, ranges: [first] }]));
        let rejected = false;
        service.changed$.subscribe(() => {
            service.afterCurrentUpdate(() => {
                rejected = !service.applyBatch([{ type: 'add', key, ranges: [second] }]).success;
            });
        });
        service.dispose();
        expect(rejected).toBe(true);
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
    });

    it('keeps registration semantics, detached inputs and equivalent updates', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        const input = { ...first };
        expect(service.applyBatch([{ type: 'add', key, ranges: [input] }])).toEqual({ success: true, changed: true });
        input.endRow = 20;
        expect(worksheet.getMergedCell(3, 1)).toEqual(first);
        expect(service.applyBatch([{ type: 'replace', key, ranges: [first] }])).toEqual({ success: true, changed: false });
        expect(service.applyBatch([{ type: 'add', key, ranges: [] }])).toMatchObject({ success: false, reason: 'source-exists' });
        expect(service.applyBatch([{ type: 'replace', key: { worksheet, sourceId: 'missing' }, ranges: [] }])).toMatchObject({ success: false, reason: 'source-missing' });
        expect(service.applyBatch([{ type: 'remove', key }])).toEqual({ success: true, changed: true });
        expect(service.applyBatch([{ type: 'remove', key }])).toEqual({ success: true, changed: false });
        expect(worksheet.getMergedCell(3, 1)).toBeNull();
        expect(worksheet.getSnapshot().mergeData).toEqual([]);
    });

    it('prepares every target before publishing and rejects colliding candidate states', () => {
        const { worksheet, sheet, service } = setup();
        sheet.addWorksheet('other', 1, { id: 'other', rowCount: 100, columnCount: 20 });
        const other = sheet.getSheetBySheetId('other')!;
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        expect(service.applyBatch([
            { type: 'replace', key, ranges: [second] },
            { type: 'add', key: { worksheet: other, sourceId: 'owner' }, ranges: [first, first] },
        ])).toMatchObject({ success: false, reason: 'overlap' });
        expect(worksheet.getMergedCell(3, 1)).toEqual(first);
        expect(other.getMergedCell(3, 1)).toBeNull();
        expect(service.applyBatch([
            { type: 'remove', key },
            { type: 'add', key: { worksheet, sourceId: 'replacement' }, ranges: [first] },
        ])).toMatchObject({ success: true });
        expect(worksheet.getMergedCell(3, 1)).toEqual(first);
    });

    it.each([
        { ...first, startRow: -1 },
        { ...first, endRow: Infinity },
        { ...first, endRow: 1.5 },
        { ...first, startRow: 5 },
        { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 },
        { ...first, endRow: 10000000 },
        { ...first, rangeType: 1 },
    ])('rejects invalid bounds without changing the prior result: %j', (range) => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        expect(service.applyBatch([{ type: 'replace', key, ranges: [range] }])).toMatchObject({ success: false, reason: 'invalid-range' });
        expect(worksheet.getMergedCell(3, 1)).toEqual(first);
    });

    it('notifies only after all sheets and companion content are ready; rejects notification reentry', () => {
        const { worksheet, sheet, service } = setup();
        sheet.addWorksheet('other', 1, { id: 'other', rowCount: 100, columnCount: 20 });
        const other = sheet.getSheetBySheetId('other')!;
        const key = { worksheet, sourceId: 'a' };
        let content = 'old';
        const observed: string[] = [];
        const subscription = service.changed$.subscribe(() => {
            observed.push(content);
            expect(worksheet.getMergedCell(3, 1)).toEqual(first);
            expect(other.getMergedCell(7, 1)).toEqual(second);
            expect(service.applyBatch([{ type: 'remove', key }])).toMatchObject({ success: false, reason: 'reentrant-update' });
        });
        const prepared = service.prepareBatch([
            { type: 'add', key, ranges: [first] },
            { type: 'add', key: { worksheet: other, sourceId: 'b' }, ranges: [second] },
        ]);
        expect(prepared.success).toBe(true);
        if (!prepared.success) throw new Error('Preparation failed');
        expect(worksheet.getMergedCell(3, 1)).toBeNull();
        expect(prepared.commit({ publish: () => {
            content = 'new';
        }, rollback: () => { content = 'old'; } })).toMatchObject({ success: true });
        expect(observed).toEqual(['new']);
        subscription.unsubscribe();
    });

    it('rolls back a failed joint publication and rejects stale prepared batches', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        let content = 'old';
        const prepared = service.prepareBatch([{ type: 'replace', key, ranges: [second] }]);
        if (!prepared.success) throw new Error('Preparation failed');
        expect(prepared.commit({
            publish: () => {
                content = 'partial';
                throw new Error('Publication failed');
            },
            rollback: () => { content = 'old'; },
        })).toMatchObject({ success: false, reason: 'publication-failed' });
        expect(content).toBe('old');
        expect(worksheet.getMergedCell(3, 1)).toEqual(first);
        const stale = service.prepareBatch([{ type: 'replace', key, ranges: [second] }]);
        if (!stale.success) throw new Error('Preparation failed');
        service.applyBatch([{ type: 'remove', key }]);
        expect(stale.commit()).toMatchObject({ success: false, reason: 'stale-preparation' });
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
    });

    it('rejects duplicate keys, native collisions and stale no-op preparations', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        expect(service.applyBatch([{ type: 'add', key, ranges: [] }, { type: 'remove', key }])).toMatchObject({ success: false, reason: 'duplicate-key' });
        worksheet.setMergeData([first]);
        expect(service.applyBatch([{ type: 'add', key, ranges: [first] }])).toMatchObject({ success: false, reason: 'overlap' });
        worksheet.setMergeData([]);
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        const prepared = service.prepareBatch([{ type: 'replace', key, ranges: [first] }]);
        if (!prepared.success) throw new Error('Preparation failed');
        service.applyBatch([{ type: 'replace', key, ranges: [second] }]);
        expect(prepared.commit()).toMatchObject({ success: false, reason: 'stale-preparation' });
    });

    it('withdraws complete owners when sheet capacity shrinks beyond their geometry', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first, second] }]);
        worksheet.setRowCount(5);
        expect(worksheet.getMergedCell(3, 1)).toBeNull();
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
        expect(worksheet.getSpanModel().getRuntimeSpanSources().has('owner')).toBe(true);
    });

    it('protects effective spans through the shared read-only output check', () => {
        const { worksheet, service, get } = setup();
        const key = { worksheet, sourceId: 'owner' };
        const selected = [{ range: { ...first, unitId: worksheet.getUnitId(), sheetId: worksheet.getSheetId() }, primary: null, style: null }];
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        expect(get(IExclusiveRangeService).getInterestGroupId(selected, true)).toHaveLength(1);
        service.applyBatch([{ type: 'remove', key }]);
        expect(get(IExclusiveRangeService).getInterestGroupId(selected, true)).toEqual([]);
    });

    it('clears deleted targets and refuses late writes to an identically named replacement', () => {
        const { worksheet, service, sheet, get } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first] }]);
        const id = worksheet.getSheetId();
        sheet.removeSheet(id);
        expect(worksheet.getMergedCell(3, 1)).toBeNull();
        sheet.addWorksheet(id, 0, { id, rowCount: 100, columnCount: 20 });
        const replacement = sheet.getSheetBySheetId(id)!;
        expect(service.applyBatch([{ type: 'add', key, ranges: [first] }])).toMatchObject({ success: false, reason: 'target-missing' });
        expect(replacement.getMergedCell(3, 1)).toBeNull();
        service.applyBatch([{ type: 'add', key: { worksheet: replacement, sourceId: 'owner' }, ranges: [first] }]);
        get(IUniverInstanceService).disposeUnit(sheet.getUnitId());
        expect(replacement.getMergedCell(3, 1)).toBeNull();
    });

    it('invalidates the complete owner synchronously when committed native geometry changes', () => {
        const { worksheet, service } = setup();
        const key = { worksheet, sourceId: 'owner' };
        service.applyBatch([{ type: 'add', key, ranges: [first, second] }]);
        const invalidated: Worksheet[] = [];
        service.invalidated$.subscribe((event) => {
            invalidated.push(event.worksheet);
            expect(worksheet.getMergedCell(7, 1)).toBeNull();
        });
        worksheet.setMergeData([{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 }]);
        expect(invalidated).toEqual([worksheet]);
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
        expect(worksheet.getSnapshot().mergeData).toHaveLength(1);
        expect(service.applyBatch([{ type: 'replace', key, ranges: [second] }])).toMatchObject({ success: true });
        service.dispose();
        service.dispose();
        expect(worksheet.getMergedCell(7, 1)).toBeNull();
        expect(service.applyBatch([{ type: 'add', key, ranges: [second] }])).toMatchObject({ success: false, reason: 'disposed' });
    });
});
