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
import { beforeEach, describe, expect, it } from 'vitest';
import { ExclusiveRangeService, IExclusiveRangeService } from '../exclusive-range.service';

describe('ExclusiveRangeService', () => {
    let service: IExclusiveRangeService;

    beforeEach(() => {
        const injector = new Injector();
        injector.add([IExclusiveRangeService, { useClass: ExclusiveRangeService }]);
        service = injector.get(IExclusiveRangeService);
    });

    it('tracks ranges reserved by sheet features and reports intersecting groups', () => {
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
        service.addExclusiveRange('book-1', 'sheet-1', 'feature', [
            { groupId: 'group-a', range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 } },
            { groupId: 'group-b', range: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 } },
        ]);

        service.clearExclusiveRangesByGroupId('book-1', 'sheet-1', 'feature', 'group-a');

        expect(service.getExclusiveRanges('book-1', 'sheet-1', 'feature')).toEqual([
            { groupId: 'group-b', range: { startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 } },
        ]);
    });

    it('checks whether a sheet or range intersects registered exclusive ranges', () => {
        const rangeA = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 3 };
        const rangeB = { startRow: 5, endRow: 6, startColumn: 5, endColumn: 6 };

        expect(service.hasExclusiveRange('book-1', 'sheet-1')).toBe(false);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', rangeA)).toBe(false);

        service.addExclusiveRange('book-1', 'sheet-1', 'feature-a', [{ groupId: 'g1', range: rangeA }]);
        expect(service.hasExclusiveRange('book-1', 'sheet-1')).toBe(true);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 })).toBe(true);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 })).toBe(false);

        // Clearing a feature leaves an empty array entry; hasExclusiveRange should skip it
        // and still detect ranges registered under other features.
        service.clearExclusiveRanges('book-1', 'sheet-1', 'feature-a');
        expect(service.hasExclusiveRange('book-1', 'sheet-1')).toBe(false);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', rangeA)).toBe(false);

        service.addExclusiveRange('book-1', 'sheet-1', 'feature-b', [{ groupId: 'g2', range: rangeB }]);
        expect(service.hasExclusiveRange('book-1', 'sheet-1')).toBe(true);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', rangeA)).toBe(false);
        expect(service.hasExclusiveRange('book-1', 'sheet-1', { startRow: 6, endRow: 8, startColumn: 6, endColumn: 8 })).toBe(true);
    });
});
