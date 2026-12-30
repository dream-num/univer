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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import {
    createDefaultUser,
    IAuthzIoService,
    IPermissionService,
    IUniverInstanceService,
    LocaleType,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { ConfigProvider } from '@univerjs/design';
import designEnUS from '@univerjs/design/locale/en-US';
import { UnitRole } from '@univerjs/protocol';
import {
    getAllWorksheetPermissionPointByPointPanel,
    UniverSheetsPlugin,
    WorksheetProtectionPointModel,
} from '@univerjs/sheets';
import sheetsEnUS from '@univerjs/sheets/locale/en-US';
import { IDialogService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { SheetPermissionDialog } from '../SheetPermissionDialog';
import '@univerjs/sheets/facade';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const unitId = 'permission-book';
const subUnitId = 'sheet';
const disposals: Array<() => void> = [];

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    disposals.splice(0).forEach((dispose) => dispose());
});

async function setup(wholeSheet = false) {
    const univer = new Univer({
        locale: LocaleType.EN_US,
        locales: { [LocaleType.EN_US]: { ...sheetsEnUS, ...enUS } },
    });
    univer.registerPlugin(UniverSheetsPlugin);
    univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: unitId,
        sheetOrder: [subUnitId],
        sheets: { [subUnitId]: { id: subUnitId, rowCount: 20, columnCount: 10, cellData: {} } },
    });
    const injector = univer.__getInjector();
    const close = vi.fn<IDialogService['close']>();
    injector.add([IDialogService, { useValue: { close } as unknown as IDialogService }]);
    injector.get(IUniverInstanceService).focusUnit(unitId);
    const api = FUniver.newAPI(injector);
    const sheet = api.getActiveWorkbook()!.getActiveSheet();
    const permission = sheet.getWorksheetPermission();
    if (wholeSheet) {
        await permission.protect();
    } else {
        await sheet.getRange('B2:B4').getRangePermission().protect();
    }
    const auth = injector.get(IAuthzIoService);
    const model = injector.get(WorksheetProtectionPointModel);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    disposals.push(() => {
        act(() => root.unmount());
        container.remove();
        univer.dispose();
    });

    let generation = 0;
    const render = async () => {
        vi.useFakeTimers();
        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <ConfigProvider locale={designEnUS.design} mountContainer={container}>
                        <SheetPermissionDialog key={++generation} />
                    </ConfigProvider>
                </RediContext.Provider>
            );
        });
        await act(async () => {
            await vi.runOnlyPendingTimersAsync();
        });
        vi.useRealTimers();
    };
    const toggle = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const button = (text: string) => Array.from(container.querySelectorAll('button')).find((b) => b.textContent === text)!;
    const click = async (text: string) => {
        await act(async () => button(text).click());
    };
    return {
        render,
        toggle,
        click,
        auth,
        injector,
        model,
        close,
        permission,
        point: api.Enum.WorksheetPermissionPoint,
    };
}

describe('SheetPermissionDialog', () => {
    it.each([false, true])('keeps the owner editable on create and update, whole sheet: %s', async (wholeSheet) => {
        const { render, toggle, click, auth, close, model, injector, permission, point } = await setup(wholeSheet);
        const allowed = vi.spyOn(auth, 'allowed');
        const update = vi.spyOn(auth, 'update');
        await render();
        act(() => toggle('Copy').click());
        act(() => toggle('Edit extra object').click());
        await click('Confirm');
        expect(close).toHaveBeenCalledOnce();
        expect(update).not.toHaveBeenCalled();
        const rule = model.getRule(unitId, subUnitId)!;
        expect(allowed.mock.calls.filter(([req]) => req.objectID === rule.permissionId)).toHaveLength(1);

        await render();
        expect(toggle('Copy').checked).toBe(false);
        expect(toggle('Edit extra object').checked).toBe(false);
        act(() => toggle('Copy').click());
        await click('Confirm');
        expect(close).toHaveBeenCalledTimes(2);
        expect(update).toHaveBeenCalledOnce();
        expect(model.getRule(unitId, subUnitId)).toBe(rule);
        expect(permission.getPoint(point.Edit)).toBe(true);
        for (const Point of getAllWorksheetPermissionPointByPointPanel()) {
            expect(injector.get(IPermissionService).getPermissionPoint(new Point(unitId, subUnitId).id)?.value).toBe(true);
        }

        injector.get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
        await vi.waitFor(() => expect(permission.getPoint(point.Copy)).toBe(true));
        expect(permission.getPoint(point.EditExtraObject)).toBe(false);
        expect(permission.getPoint(point.SetCellValue)).toBe(true);
    });

    it('closes immediately and refreshes the current user only after the update completes', async () => {
        const { render, toggle, click, auth, close, permission, point } = await setup(true);
        await permission.setPoint(point.Copy, false);
        const update = auth.update.bind(auth);
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        vi.spyOn(auth, 'update').mockImplementationOnce(async (params) => {
            await pending;
            await update(params);
        });
        await render();
        act(() => toggle('Copy').click());
        await click('Confirm');
        expect(close).toHaveBeenCalledOnce();
        expect(permission.getPoint(point.Copy)).toBe(false);
        finish();
        await vi.waitFor(() => expect(permission.getPoint(point.Copy)).toBe(true));
    });
});
