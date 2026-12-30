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
import { ISheetRowFilteredService, SheetRowFilteredService } from '../sheet-row-filtered.service';

describe('SheetRowFilteredService', () => {
    let service: ISheetRowFilteredService;

    beforeEach(() => {
        const injector = new Injector();
        injector.add([ISheetRowFilteredService, { useClass: SheetRowFilteredService }]);
        service = injector.get(ISheetRowFilteredService);
    });

    it('combines row visibility checks from every filter feature', () => {
        const sheetFilter = service.register((unitId, subUnitId, row) => unitId === 'book-1' && subUnitId === 'sheet-1' && row === 3);
        service.register((unitId, subUnitId, row) => unitId === 'book-1' && subUnitId === 'sheet-1' && row === 4);

        expect(service.getRowFiltered('book-1', 'sheet-1', 3)).toBe(true);
        expect(service.getRowFiltered('book-1', 'sheet-1', 4)).toBe(true);
        expect(service.getRowFiltered('book-1', 'sheet-2', 3)).toBe(false);

        sheetFilter.dispose();
        expect(service.getRowFiltered('book-1', 'sheet-1', 3)).toBe(false);
        expect(service.getRowFiltered('book-1', 'sheet-1', 4)).toBe(true);
    });

    it('tracks callback row-independence and bumps version on register and dispose', () => {
        expect(service.areRowFiltersIndependent?.()).toBe(true);
        const initialVersion = service.getVersion?.() ?? 0;

        const independent = service.register((_u, _s, row) => row === 1, { rowIndependent: true });
        expect(service.areRowFiltersIndependent?.()).toBe(true);
        expect(service.getVersion?.()).toBe(initialVersion + 1);

        const dependent = service.register((_u, _s, row) => row === 3);
        expect(service.areRowFiltersIndependent?.()).toBe(false);
        expect(service.getVersion?.()).toBe(initialVersion + 2);

        dependent.dispose();
        expect(service.areRowFiltersIndependent?.()).toBe(true);
        expect(service.getVersion?.()).toBe(initialVersion + 3);

        // Idempotent second dispose must not bump version again.
        dependent.dispose();
        expect(service.getVersion?.()).toBe(initialVersion + 3);

        independent.dispose();
        expect(service.areRowFiltersIndependent?.()).toBe(true);
        expect(service.getVersion?.()).toBe(initialVersion + 4);
    });
});
