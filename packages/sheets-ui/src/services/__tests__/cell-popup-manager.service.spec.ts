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
import { describe, expect, it, vi } from 'vitest';
import type { ICellPopupChange } from '../cell-popup-manager.service';
import { SheetCanvasPopManagerService } from '../canvas-pop-manager.service';
import { CellPopupManagerService } from '../cell-popup-manager.service';

function createInjector(canvas: { attachPopupToCell: ReturnType<typeof vi.fn> }) {
    return new Injector([
        [SheetCanvasPopManagerService, { useValue: canvas }],
        [CellPopupManagerService],
    ]);
}

describe('CellPopupManagerService', () => {
    it('does not cache an unattached popup and allows the same cell to be retried', () => {
        const attachPopupToCell = vi.fn().mockReturnValueOnce(null).mockReturnValue({ dispose: vi.fn() });
        const injector = createInjector({ attachPopupToCell });
        const service = injector.get(CellPopupManagerService);
        const location = { unitId: 'book', subUnitId: 'sheet', row: 0, col: 0 };
        const popup = { componentKey: 'note', priority: 1 };
        expect(service.showPopup(location, popup)).toBeUndefined();
        expect(service.getPopups('book', 'sheet', 0, 0, 'horizontal')).toEqual([]);
        const handle = service.showPopup(location, popup);
        expect(service.getPopups('book', 'sheet', 0, 0, 'horizontal')).toEqual([popup]);
        handle?.dispose();
        injector.dispose();
    });

    it('creates/sorts popups and removes them through returned disposables', () => {
        const popupDisposable = { dispose: vi.fn() };
        const sheetPopupService = {
            attachPopupToCell: vi.fn(() => popupDisposable),
        };
        const service = createInjector(sheetPopupService).get(CellPopupManagerService);
        const changes: ICellPopupChange[] = [];
        service.change$.subscribe((change) => changes.push(change));

        const location = { unitId: 'unit-1', subUnitId: 'sheet-1', row: 4, col: 5 };
        const disposeLow = service.showPopup(location, {
            id: 'p-low',
            componentKey: 'component-a',
            priority: 10,
        } as never);
        const disposeHigh = service.showPopup(location, {
            id: 'p-high',
            componentKey: 'component-b',
            priority: 1,
        } as never);

        expect(sheetPopupService.attachPopupToCell).toHaveBeenCalledTimes(1);
        expect(service.getPopups('unit-1', 'sheet-1', 4, 5, 'horizontal').map((p) => p.id)).toEqual(['p-high', 'p-low']);
        expect(changes.at(-1)).toEqual({ ...location, direction: 'horizontal' });

        disposeHigh?.dispose();
        expect(service.getPopups('unit-1', 'sheet-1', 4, 5, 'horizontal').map((p) => p.id)).toEqual(['p-low']);
        expect(popupDisposable.dispose).not.toHaveBeenCalled();

        disposeLow?.dispose();
        expect(service.getPopups('unit-1', 'sheet-1', 4, 5, 'horizontal')).toEqual([]);
        expect(popupDisposable.dispose).toHaveBeenCalledTimes(1);
    });

    it('preserves explicit automatic relayout for dynamic cell popups', () => {
        const sheetPopupService = {
            attachPopupToCell: vi.fn(() => ({ dispose: vi.fn() })),
        };
        const service = createInjector(sheetPopupService).get(CellPopupManagerService);
        const location = { unitId: 'unit-1', subUnitId: 'sheet-1', row: 4, col: 5 };

        service.showPopup(location, {
            componentKey: 'dynamic-popup',
            priority: 1,
            autoRelayout: true,
        } as never);

        expect(sheetPopupService.attachPopupToCell).toHaveBeenCalledWith(
            location.row,
            location.col,
            expect.objectContaining({ autoRelayout: true }),
            location.unitId,
            location.subUnitId
        );
    });

    it('supports vertical and left caches in hidePopup clear logic', () => {
        const horizontalDisposable = { dispose: vi.fn() };
        const verticalDisposable = { dispose: vi.fn() };
        const leftDisposable = { dispose: vi.fn() };
        const sheetPopupService = {
            attachPopupToCell: vi
                .fn()
                .mockReturnValueOnce(horizontalDisposable)
                .mockReturnValueOnce(verticalDisposable)
                .mockReturnValueOnce(leftDisposable),
        };
        const service = createInjector(sheetPopupService).get(CellPopupManagerService);
        const changes: ICellPopupChange[] = [];
        service.change$.subscribe((change) => changes.push(change));

        const location = { unitId: 'unit-2', subUnitId: 'sheet-2', row: 1, col: 2 };
        service.showPopup(location, {
            id: 'h1',
            componentKey: 'h',
            direction: 'horizontal',
            priority: 1,
        } as never);
        service.showPopup(location, {
            id: 'v1',
            componentKey: 'v',
            direction: 'vertical',
            priority: 2,
        } as never);
        service.showPopup(location, {
            id: 'l1',
            componentKey: 'l',
            direction: 'left-center',
            priority: 3,
        } as never);

        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'horizontal').length).toBe(1);
        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'vertical').length).toBe(1);
        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'left-center').length).toBe(1);

        service.hidePopup('unit-2', 'sheet-2', 1, 2);
        expect(horizontalDisposable.dispose).toHaveBeenCalled();
        expect(verticalDisposable.dispose).toHaveBeenCalled();
        expect(leftDisposable.dispose).toHaveBeenCalled();
        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'horizontal')).toEqual([]);
        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'vertical')).toEqual([]);
        expect(service.getPopups('unit-2', 'sheet-2', 1, 2, 'left-center')).toEqual([]);

        // No-op branch.
        service.hidePopup('unit-2', 'sheet-2', 9, 9);

        const directions = changes
            .filter((change) => change.unitId === 'unit-2' && change.subUnitId === 'sheet-2')
            .map((change) => change.direction);
        expect(directions.includes('horizontal')).toBe(true);
        expect(directions.includes('vertical')).toBe(true);
        expect(directions.includes('left-center')).toBe(true);
    });

    it('clears all popups for a workbook unit', () => {
        const disposables = [{ dispose: vi.fn() }, { dispose: vi.fn() }];
        const sheetPopupService = {
            attachPopupToCell: vi
                .fn()
                .mockReturnValueOnce(disposables[0])
                .mockReturnValueOnce(disposables[1]),
        };
        const service = createInjector(sheetPopupService).get(CellPopupManagerService);

        service.showPopup({ unitId: 'unit-3', subUnitId: 'sheet-a', row: 1, col: 1 }, {
            id: 'a',
            componentKey: 'a',
            priority: 1,
        } as never);
        service.showPopup({ unitId: 'unit-3', subUnitId: 'sheet-b', row: 2, col: 2 }, {
            id: 'b',
            componentKey: 'b',
            priority: 1,
        } as never);

        service.hidePopupsForUnit('unit-3');

        expect(disposables[0].dispose).toHaveBeenCalledTimes(1);
        expect(disposables[1].dispose).toHaveBeenCalledTimes(1);
        expect(service.getPopups('unit-3', 'sheet-a', 1, 1, 'horizontal')).toEqual([]);
        expect(service.getPopups('unit-3', 'sheet-b', 2, 2, 'horizontal')).toEqual([]);
    });
});
