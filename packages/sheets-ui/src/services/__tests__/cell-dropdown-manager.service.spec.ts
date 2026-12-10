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

import type { ICommandInfo } from '@univerjs/core';
import { DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY } from '@univerjs/core';
import { SetWorksheetActiveOperation } from '@univerjs/sheets';
import { describe, expect, it, vi } from 'vitest';
import { SheetCellDropdownManagerService } from '../cell-dropdown-manager.service';

function createParam() {
    return {
        location: {
            row: 1,
            col: 2,
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            workbook: {},
            worksheet: {},
        },
        type: 'list',
        props: {
            options: [{ label: 'A', value: 'a' }],
        },
    } as any;
}

function createRenderManager() {
    const canvas = { id: 'canvas' } as any;
    return {
        canvas,
        renderManager: {
            getRenderUnitById: vi.fn((unitId: string) => {
                if (unitId === DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY) {
                    return {
                        engine: {
                            getCanvasElement: () => canvas,
                        },
                    };
                }
                return null;
            }),
        },
    };
}

function createCommandService() {
    const listeners: Array<(commandInfo: ICommandInfo) => void> = [];
    return {
        listeners,
        commandService: {
            onCommandExecuted: vi.fn((listener: (commandInfo: ICommandInfo) => void) => {
                listeners.push(listener);
                return { dispose: vi.fn() };
            }),
        },
    };
}

describe('SheetCellDropdownManagerService', () => {
    it('closes popup through outside click/hideFn', () => {
        const popupDisposable = { dispose: vi.fn() };
        const attachPopupToCell: any = vi.fn(() => popupDisposable);
        const { canvas, renderManager } = createRenderManager();
        const { commandService } = createCommandService();

        const service = new SheetCellDropdownManagerService(
            { attachPopupToCell } as any,
            renderManager as any,
            commandService as any
        );

        const onHide = vi.fn();
        const disposable = service.showDropdown({
            ...createParam(),
            onHide,
        });
        const popupConfig: any = attachPopupToCell.mock.calls[0][2];
        expect(attachPopupToCell).toHaveBeenCalledWith(
            1,
            2,
            expect.objectContaining({
                offset: [0, 3],
                excludeOutside: [canvas],
            }),
            'unit-1',
            'sheet-1'
        );

        popupConfig.onClickOutside();
        expect(popupDisposable.dispose).toHaveBeenCalled();
        expect(onHide).toHaveBeenCalled();

        const disposable2 = service.showDropdown({
            ...createParam(),
            closeOnOutSide: false,
            onHide,
        });
        const popupConfig2: any = attachPopupToCell.mock.calls[1][2];
        popupConfig2.onClickOutside();
        expect(popupDisposable.dispose).toHaveBeenCalledTimes(1);
        popupConfig2.extraProps.hideFn();
        expect(popupDisposable.dispose).toHaveBeenCalledTimes(2);

        disposable.dispose();
        disposable2.dispose();
    });

    it('closes an open dropdown when the active sheet changes', () => {
        const popups: Array<{ dispose: ReturnType<typeof vi.fn> }> = [];
        const attachPopupToCell: any = vi.fn(() => {
            const popup = { dispose: vi.fn() };
            popups.push(popup);
            return popup;
        });
        const { renderManager } = createRenderManager();
        const { listeners, commandService } = createCommandService();

        const service = new SheetCellDropdownManagerService(
            { attachPopupToCell } as any,
            renderManager as any,
            commandService as any
        );

        const disposable = service.showDropdown(createParam());
        expect(popups[0].dispose).not.toHaveBeenCalled();

        listeners.forEach((listener) => listener({ id: SetWorksheetActiveOperation.id } as ICommandInfo));
        expect(popups[0].dispose).toHaveBeenCalledTimes(1);

        // Disposing the returned disposable after the sheet switch must not double-dispose the popup.
        disposable.dispose();
        expect(popups[0].dispose).toHaveBeenCalledTimes(1);
    });

    it('throws when popup cannot be attached', () => {
        const renderManager = { getRenderUnitById: vi.fn(() => null) };
        const { commandService } = createCommandService();

        const attachFailService = new SheetCellDropdownManagerService(
            { attachPopupToCell: vi.fn(() => null) } as any,
            renderManager as any,
            commandService as any
        );
        expect(() => attachFailService.showDropdown(createParam())).toThrowError('cannot show dropdown');
    });
});
