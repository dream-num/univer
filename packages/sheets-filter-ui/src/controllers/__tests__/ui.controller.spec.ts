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
import { ContextService, ICommandService, IContextService, Injector, LocaleService } from '@univerjs/core';
import { IRenderManagerService } from '@univerjs/engine-render';
import { SetWorksheetActiveOperation } from '@univerjs/sheets';
import { SheetsFilterService } from '@univerjs/sheets-filter';
import { SheetCanvasPopManagerService, SheetsRenderService } from '@univerjs/sheets-ui';
import { IMenuManagerService, IMessageService, IShortcutService } from '@univerjs/ui';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloseFilterPanelOperation } from '../../commands/operations/sheets-filter.operation';
import { ISheetsFilterPanelService } from '../../services/sheets-filter-panel.service';
import { SheetsFilterUIDesktopController } from '../ui.controller';

class TestCommandService {
    readonly listeners: Array<(commandInfo: ICommandInfo) => void> = [];
    readonly syncExecuteCommand = vi.fn();

    registerCommand() {
        return { dispose: () => {} };
    }

    onCommandExecuted(listener: (commandInfo: ICommandInfo) => void) {
        this.listeners.push(listener);
        return { dispose: () => {} };
    }
}

let injector: Injector;

afterEach(() => {
    injector.dispose();
    vi.restoreAllMocks();
});

function createController() {
    injector = new Injector();
    const commandService = new TestCommandService();
    const panelService = { filterModel: null, terminate: vi.fn() };

    injector.add([Injector, { useValue: injector }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([ISheetsFilterPanelService, { useValue: panelService as never }]);
    injector.add([SheetCanvasPopManagerService, { useValue: { attachPopupToCell: vi.fn() } as never }]);
    injector.add([SheetsFilterService, { useValue: { errorMsg$: of(null) } as never }]);
    injector.add([LocaleService, { useValue: { t: (key: string) => key } as never }]);
    injector.add([IShortcutService, { useValue: { registerShortcut: vi.fn(() => ({ dispose: () => {} })) } as never }]);
    injector.add([ICommandService, { useValue: commandService as never }]);
    injector.add([IMenuManagerService, { useValue: { mergeMenu: vi.fn() } as never }]);
    injector.add([IMessageService, { useValue: { show: vi.fn() } as never }]);
    injector.add([SheetsRenderService, { useValue: { registerSkeletonChangingMutations: vi.fn(() => ({ dispose: () => {} })) } as never }]);
    injector.add([IRenderManagerService, { useValue: { registerRenderModule: vi.fn(() => ({ dispose: () => {} })) } as never }]);
    injector.add([SheetsFilterUIDesktopController]);

    return {
        controller: injector.get(SheetsFilterUIDesktopController),
        commandService,
        panelService,
    };
}

describe('SheetsFilterUIDesktopController', () => {
    it('closes the filter panel when the active sheet changes', () => {
        const { commandService } = createController();

        expect(commandService.listeners).toHaveLength(1);

        commandService.listeners[0]({ id: SetWorksheetActiveOperation.id } as ICommandInfo);

        expect(commandService.syncExecuteCommand).toHaveBeenCalledWith(CloseFilterPanelOperation.id);
    });

    it('keeps the filter panel when the active sheet does not change', () => {
        const { commandService, panelService } = createController();
        panelService.filterModel = { subUnitId: 'sheet-1' } as never;

        commandService.listeners[0]({
            id: SetWorksheetActiveOperation.id,
            params: { unitId: 'unit-1', subUnitId: 'sheet-1' },
        } as ICommandInfo);

        expect(commandService.syncExecuteCommand).not.toHaveBeenCalled();
    });
});
