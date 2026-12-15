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

import {
    IAuthzIoService,
    ICommandService,
    ILogService,
    Injector,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
} from '@univerjs/core';
import { ConfigProvider } from '@univerjs/design';
import designEnUS from '@univerjs/design/locale/en-US';
import { WorksheetProtectionPointModel } from '@univerjs/sheets';
import { IDialogService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { SheetPermissionDialog } from '../SheetPermissionDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('does not bind a permission created for a worksheet that is no longer active', async () => {
    let finish!: (id: string) => void;
    const pending = new Promise<string>((resolve) => {
        finish = resolve;
    });
    const create = vi.fn(() => pending);
    const executeCommand = vi.fn();
    const close = vi.fn();
    let active = true;
    const workbook = {
        getUnitId: () => 'workbook',
        getActiveSheet: (allowNull: boolean) => {
            if (active) {
                return { getSheetId: () => 'sheet' };
            }
            if (!allowNull) {
                throw new Error('No active sheet');
            }
            return null;
        },
    };
    const injector = new Injector([
        [LocaleService],
        [WorksheetProtectionPointModel],
        [IAuthzIoService, { useValue: { listCollaborators: async () => [], create } }],
        [ILogService, { useValue: { error: vi.fn() } }],
        [IUniverInstanceService, { useValue: { getCurrentUnitOfType: () => workbook } }],
        [ICommandService, { useValue: { executeCommand } }],
        [IDialogService, { useValue: { close } }],
        [IPermissionService, { useValue: {} }],
    ]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
        await act(async () => root.render(
            <RediContext.Provider value={{ injector }}>
                <ConfigProvider locale={designEnUS.design} mountContainer={container}>
                    <SheetPermissionDialog />
                </ConfigProvider>
            </RediContext.Provider>
        ));
        const confirm = Array.from(container.querySelectorAll('button')).find((button) =>
            button.textContent === enUS['sheets-ui'].permission.button.confirm
        )!;
        await act(async () => confirm.click());
        expect(confirm.disabled).toBe(true);
        expect(close).not.toHaveBeenCalled();

        active = false;
        await act(async () => finish('permission'));
        expect(executeCommand).not.toHaveBeenCalled();
        expect(close).toHaveBeenCalled();
    } finally {
        act(() => root.unmount());
        container.remove();
        injector.dispose();
    }
});
