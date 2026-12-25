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

import { describe, expect, it } from 'vitest';
import { SheetsSortService } from '../../services/sheets-sort.service';
import { createSortFacadeTestBed } from './create-sort-facade-test-bed';

describe('FRange.sort', () => {
    it('preserves read-only output and allows sorting a table', () => {
        const { worksheet, checkSortPermissions } = createSortFacadeTestBed();
        checkSortPermissions(() => worksheet.getRange('A1:C6').sort({ column: 0, ascending: false }));
    });

    it('sorts a public Facade range by relative columns even when UI sorting is blocked', () => {
        const { get, getData, worksheet } = createSortFacadeTestBed();
        get(SheetsSortService).registerSortGuard(() => false);

        worksheet.getRange('A1:C6').sort({ column: 1, ascending: true });

        expect(getData(0, 0)?.v).toBe(6);
        expect(getData(0, 1)?.v).toBe(15);
        expect(getData(5, 0)?.v).toBe(1);
        expect(getData(5, 1)?.v).toBe(20);
    });
});
