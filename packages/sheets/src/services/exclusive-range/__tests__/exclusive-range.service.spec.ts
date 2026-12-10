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

import { Injector } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ExclusiveRangeService, IExclusiveRangeService } from '../exclusive-range.service';

describe('ExclusiveRangeService', () => {
    let injector: Injector;

    beforeEach(() => {
        injector = new Injector();
        injector.add([IExclusiveRangeService, { useClass: ExclusiveRangeService }]);
    });

    afterEach(() => injector.dispose());

    it('publishes a complete replacement with deferred notifications and can roll it back', () => {
        const service = injector.get(IExclusiveRangeService);
        const original = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 };
        const next = { startRow: 4, endRow: 5, startColumn: 4, endColumn: 5 };
        service.addExclusiveRange('book', 'sheet', 'feature', [{ groupId: 'a', range: original, readOnly: true }]);
        const observed: unknown[] = [];
        service.exclusiveRangesChange$.subscribe(() => observed.push(service.getExclusiveRanges('book', 'sheet', 'feature')));
        const prepared = service.prepareExclusiveRanges('book', 'sheet', 'feature', [{ groupId: 'b', range: next, readOnly: true }]);
        expect(service.getExclusiveRanges('book', 'sheet', 'feature')?.[0].range).toEqual(original);
        prepared.publish();
        expect(service.getExclusiveRanges('book', 'sheet', 'feature')?.[0].range).toEqual(next);
        expect(observed).toEqual([]);
        prepared.rollback();
        expect(service.getExclusiveRanges('book', 'sheet', 'feature')?.[0].range).toEqual(original);
        prepared.publish();
        prepared.notify();
        expect(observed).toEqual([[{ groupId: 'b', range: next, readOnly: true }]]);
    });

    it('tracks ranges reserved by sheet features and reports intersecting groups', () => {
        const service = injector.get(IExclusiveRangeService);
        const changes: Array<{ unitId: string; subUnitId: string; ranges: unknown[] }> = [];
        service.exclusiveRangesChange$.subscribe((change) => changes.push(change as never));
        const protectedRange = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 };

        service.addExclusiveRange('book-1', 'sheet-1', 'data-validation', [{ groupId: 'rule-1', range: protectedRange }]);

        expect(service.getInterestGroupId([
            { range: { unitId: 'book-1', sheetId: 'sheet-1', startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 } },
        ] as never)).toEqual(['data-validation']);
        expect(changes).toEqual([{ unitId: 'book-1', subUnitId: 'sheet-1', ranges: [protectedRange] }]);
    });

    it('clears only the requested exclusive range group', () => {
        const service = injector.get(IExclusiveRangeService);
        service.addExclusiveRange('book-1', 'sheet-1', 'feature', [
            { groupId: 'group-a', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } },
            { groupId: 'group-b', range: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 } },
        ]);

        service.clearExclusiveRangesByGroupId('book-1', 'sheet-1', 'feature', 'group-a');

        expect(service.getExclusiveRanges('book-1', 'sheet-1', 'feature')).toEqual([
            { groupId: 'group-b', range: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 } },
        ]);
    });
    it.each(['all', 'group'])('publishes the updated registry when clearing %s ranges', (scope) => {
        const service = injector.get(IExclusiveRangeService);
        const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
        const selections = [{ range: { ...range, unitId: 'book', sheetId: 'sheet' }, primary: null, style: null }];
        service.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'report', range, readOnly: true }]);
        let remaining: string[] = ['report'];
        const subscription = service.exclusiveRangesChange$.subscribe(() => {
            remaining = service.getInterestGroupId(selections, true);
        });
        try {
            if (scope === 'all') {
                service.clearExclusiveRanges('book', 'sheet', 'report');
            } else {
                service.clearExclusiveRangesByGroupId('book', 'sheet', 'report', 'report');
            }
            expect(remaining).toEqual([]);
        } finally {
            subscription.unsubscribe();
        }
    });

    it('distinguishes writable feature ownership from read-only output', () => {
        const service = injector.get(IExclusiveRangeService);
        const range = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 };
        service.addExclusiveRange('book', 'sheet', 'table', [{ groupId: 'table', range }]);
        service.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'report', range, readOnly: true }]);
        const selections = [{ range: { ...range, unitId: 'book', sheetId: 'sheet' }, primary: null, style: null }];
        expect(service.getInterestGroupId(selections)).toEqual(['table', 'report']);
        expect(service.getInterestGroupId(selections, true)).toEqual(['report']);
    });
});
