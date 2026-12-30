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

import type { Injector, IRange, IWorkbookData, Workbook } from '@univerjs/core';
import type { ReactElement } from 'react';
import {
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { ObjectScope, UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import {
    AddRangeProtectionCommand,
    EditStateEnum,
    RangeProtectionRuleModel,
    SetRangeValuesCommand,
    UniverSheetsPlugin,
    ViewStateEnum,
    WorkbookCreateProtectPermission,
    WorksheetProtectionRuleModel,
} from '@univerjs/sheets';
import sheetsEnUS from '@univerjs/sheets/locale/en-US';
import { ISidebarService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNIVER_SHEET_PERMISSION_PANEL } from '../../../../consts/permission';
import enUS from '../../../../locale/en-US';
import { SheetPermissionPanelModel } from '../../../../services/permission/sheet-permission-panel.model';
import { SheetPermissionUserManagerService } from '../../../../services/permission/sheet-permission-user-list.service';
import { PermissionDetailFooterPart } from '../PermissionDetailFooterPart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'permission-footer-unit';
const SHEET_ID = 'sheet-1';
class TestSidebarService {
    readonly sidebarOptions$ = new Subject();
    readonly scrollEvent$ = new Subject<Event>();
    readonly openHistory: unknown[] = [];
    private _container: HTMLElement = document.createElement('div');

    open(params: unknown) {
        this.openHistory.push(params);
        return { dispose(): void {} };
    }

    close(): void {}

    get visible(): boolean {
        return this.openHistory.length > 0;
    }

    get options(): unknown {
        return this.openHistory[this.openHistory.length - 1];
    }

    getContainer(): HTMLElement | undefined {
        return this._container;
    }

    setContainer(element?: HTMLElement): void {
        this._container = element ?? document.createElement('div');
    }

    get width(): number | undefined {
        return undefined;
    }

    setWidth(): void {}
}

function createPermissionFooterTestBed() {
    const univer = new Univer({
        locale: LocaleType.EN_US,
        locales: { [LocaleType.EN_US]: { ...sheetsEnUS, ...enUS } },
    });
    univer.registerPlugin(UniverSheetsPlugin);
    univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: UNIT_ID,
        sheetOrder: [SHEET_ID],
        sheets: { [SHEET_ID]: { id: SHEET_ID, rowCount: 20, columnCount: 10, cellData: {} } },
    });
    const injector = univer.__getInjector();
    injector.get(IUniverInstanceService).focusUnit(UNIT_ID);
    injector.add([ISidebarService, { useClass: TestSidebarService as never }]);
    injector.add([SheetPermissionPanelModel]);
    injector.add([SheetPermissionUserManagerService]);
    const create = vi.spyOn(injector.get(IAuthzIoService), 'create');
    return { injector, create, univer };
}

function renderWithDependencies(element: ReactElement, injector: Injector) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                {element}
            </RediContext.Provider>
        );
    });

    return {
        container,
        root,
        unmount: () => {
            act(() => root.unmount());
            container.remove();
        },
    };
}

function queryByText(container: HTMLElement, text: string): HTMLElement | null {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
        if (node.textContent === text) {
            return node.parentElement;
        }
        node = walker.nextNode();
    }

    return null;
}

function getByText(container: HTMLElement, text: string): HTMLElement {
    const element = queryByText(container, text);
    if (!element) {
        throw new Error(`Text not found: ${text}`);
    }

    return element;
}

function clickConfirm(container: HTMLElement) {
    const confirmText = getByText(container, enUS['sheets-ui'].permission.button.confirm);
    const button = confirmText.closest('button');
    if (!(button instanceof HTMLButtonElement)) {
        throw new TypeError('Confirm button not found');
    }

    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

describe('PermissionDetailFooterPart', () => {
    const disposals: Array<() => void> = [];

    afterEach(() => {
        disposals.splice(0).reverse().forEach((dispose) => dispose());
        vi.restoreAllMocks();
    });

    it('creates range protection with selected editors and returns the sidebar to the list', async () => {
        const { injector, create, univer } = createPermissionFooterTestBed();
        disposals.push(() => univer.dispose());
        const userManager = injector.get(SheetPermissionUserManagerService);
        userManager.setSelectUserList([{ id: 'user-1', subject: undefined, role: UnitRole.Reader }]);
        const range: IRange = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 4 };
        const { container, unmount } = renderWithDependencies(
            <PermissionDetailFooterPart
                permissionId=""
                id="range-rule"
                ranges={[range]}
                desc="Quarterly inputs"
                editState={EditStateEnum.DesignedUserCanEdit}
                viewState={ViewStateEnum.OthersCanView}
            />,
            injector
        );
        disposals.push(unmount);

        await act(async () => {
            clickConfirm(container);
            await Promise.resolve();
        });

        expect(create).toHaveBeenCalledWith({
            selectRangeObject: {
                collaborators: [{ id: 'user-1', subject: undefined, role: UnitRole.Editor }],
                unitID: UNIT_ID,
                name: '',
                scope: {
                    read: ObjectScope.AllCollaborator,
                    edit: ObjectScope.SomeCollaborator,
                },
            },
            objectType: UnitObject.SelectRange,
        });
        const [rule] = injector.get(RangeProtectionRuleModel).getSubunitRuleList(UNIT_ID, SHEET_ID);
        expect(rule).toMatchObject({
            description: 'Quarterly inputs',
            editState: EditStateEnum.DesignedUserCanEdit,
            viewState: ViewStateEnum.OthersCanView,
            ranges: [range],
        });
        expect(rule.permissionId).toBeTruthy();

        const sidebarService = injector.get(ISidebarService) as unknown as TestSidebarService;
        expect(sidebarService.openHistory).toEqual([{
            header: { title: enUS['sheets-ui'].permission.panel.title },
            children: {
                label: UNIVER_SHEET_PERMISSION_PANEL,
                showDetail: false,
            },
            width: 330,
        }]);
    });

    it('converts a full-sheet range into worksheet protection before executing the add command', async () => {
        const { injector, create, univer } = createPermissionFooterTestBed();
        disposals.push(() => univer.dispose());
        const wholeSheetRange: IRange = { startRow: 0, endRow: 19, startColumn: 0, endColumn: 9 };
        const { container, unmount } = renderWithDependencies(
            <PermissionDetailFooterPart
                permissionId=""
                id="sheet-rule"
                ranges={[wholeSheetRange]}
                desc="Whole sheet locked"
                editState={EditStateEnum.OnlyMe}
                viewState={ViewStateEnum.OthersCanView}
            />,
            injector
        );
        disposals.push(unmount);

        await act(async () => {
            clickConfirm(container);
            await Promise.resolve();
        });

        expect(create).toHaveBeenCalledWith({
            worksheetObject: {
                collaborators: [],
                unitID: UNIT_ID,
                name: '',
                strategies: [
                    { role: UnitRole.Editor, action: UnitAction.Edit },
                    { role: UnitRole.Reader, action: UnitAction.View },
                ],
                scope: {
                    read: ObjectScope.AllCollaborator,
                    edit: ObjectScope.OneSelf,
                },
            },
            objectType: UnitObject.Worksheet,
        });
        const rule = injector.get(WorksheetProtectionRuleModel).getRule(UNIT_ID, SHEET_ID);
        expect(rule?.description).toBe('Whole sheet locked');
        expect(rule?.permissionId).toBeTruthy();
        expect(injector.get(RangeProtectionRuleModel).getSubunitRuleList(UNIT_ID, SHEET_ID)).toEqual([]);
    });

    it.each([
        { changed: false, cloned: true },
        { changed: true, cloned: false },
        { changed: true, cloned: true },
    ])('clears history only for policy edits, changed: $changed, cloned ranges: $cloned', async ({ changed, cloned }) => {
        const { injector, univer } = createPermissionFooterTestBed();
        disposals.push(() => univer.dispose());
        const commands = injector.get(ICommandService);
        const target = { unitId: UNIT_ID, subUnitId: SHEET_ID };
        const range = { startRow: 1, endRow: 3, startColumn: 2, endColumn: 4 };
        await commands.executeCommand(AddRangeProtectionCommand.id, {
            ...target,
            rules: [{ ranges: [range], editState: EditStateEnum.OnlyMe, viewState: ViewStateEnum.OthersCanView }],
        });
        const [rule] = injector.get(RangeProtectionRuleModel).getSubunitRuleList(UNIT_ID, SHEET_ID);
        commands.syncExecuteCommand(SetRangeValuesCommand.id, { ...target, range, value: { v: 42 } });
        const history = injector.get(IUndoRedoService);
        expect(history.getUndoRedoStatus(UNIT_ID).undos).toBe(1);
        const { container, unmount } = renderWithDependencies(
            <PermissionDetailFooterPart
                {...rule}
                oldRule={rule}
                ranges={cloned ? [{ ...range }] : rule.ranges}
                viewState={changed ? ViewStateEnum.NoOneElseCanView : rule.viewState}
            />,
            injector
        );
        disposals.push(unmount);
        await act(async () => clickConfirm(container));
        expect(injector.get(ISidebarService).visible).toBe(true);
        expect(history.getUndoRedoStatus(UNIT_ID)).toEqual({ undos: changed ? 0 : 1, redos: 0 });
        const saved = injector.get(RangeProtectionRuleModel).getRule(UNIT_ID, SHEET_ID, rule.id)!;
        if (changed && cloned) {
            expect(saved.viewState).toBe(ViewStateEnum.NoOneElseCanView);
            expect(saved.permissionId).not.toBe(rule.permissionId);
        } else {
            expect(saved.permissionId).toBe(rule.permissionId);
        }
    });

    it('keeps the form open without creating a policy if creation is denied', async () => {
        const { injector, create, univer } = createPermissionFooterTestBed();
        disposals.push(() => univer.dispose());
        injector.get(IPermissionService).updatePermissionPoint(new WorkbookCreateProtectPermission(UNIT_ID).id, false);
        const { container, unmount } = renderWithDependencies(
            <PermissionDetailFooterPart
                permissionId=""
                id="range-rule"
                ranges={[{ startRow: 1, endRow: 3, startColumn: 2, endColumn: 4 }]}
                editState={EditStateEnum.OnlyMe}
                viewState={ViewStateEnum.OthersCanView}
            />,
            injector
        );
        disposals.push(unmount);
        await act(async () => clickConfirm(container));
        expect(create).not.toHaveBeenCalled();
        expect(injector.get(RangeProtectionRuleModel).getSubunitRuleList(UNIT_ID, SHEET_ID)).toEqual([]);
        expect(injector.get(ISidebarService).visible).toBe(false);
    });
});
