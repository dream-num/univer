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
import type { IConfirmProps } from '@univerjs/design';
import {
    ICommandService,
    IResourceLoaderService,
    IUniverInstanceService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { IDefinedNamesService, UniverFormulaEnginePlugin } from '@univerjs/engine-formula';
import {
    InsertDefinedNameCommand,
    RemoveDefinedNameCommand,
    SetDefinedNameCommand,
    UniverSheetsPlugin,
} from '@univerjs/sheets';
import { ComponentManager, ISidebarService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IDefinedNameInputProps } from '../DefinedNameInput';
import sheetsUiEnUS from '../../../locale/en-US';
import { DefinedNameContainer } from '../DefinedNameContainer';
import { DefinedNameInput } from '../DefinedNameInput';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const first = { id: 'first', name: 'First', formulaOrRefString: 'Core!$A$1' };
const original = { id: 'shared', name: 'DemoNormal', formulaOrRefString: 'Core!$A$19' };
const other = { id: 'shared', name: 'Other4', formulaOrRefString: 'Core!$A$4' };
const draft = { ...original, name: 'MyPendingDraft' };

const Input = vi.fn((props: IDefinedNameInputProps) => <DefinedNameInput {...props} />);
const ConfirmDelete = vi.fn(({ visible, onConfirm }: IConfirmProps) => (
    <div>{visible && <button onClick={onConfirm}>Delete</button>}</div>
));

function renderManager(hideFirst = true) {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: sheetsUiEnUS } });
    const injector = univer.__getInjector();
    univer.registerPlugin(UniverFormulaEnginePlugin, { notExecuteFormula: true });
    univer.registerPlugin(UniverSheetsPlugin);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    injector.add([ComponentManager]);
    const sidebar: Pick<ISidebarService, 'getContainer'> = { getContainer: () => container };
    injector.add([ISidebarService, { useValue: sidebar as ISidebarService }]);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(480);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300);

    const workbooks = ['A', 'B'].map((id) => univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id,
        name: id,
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['core', 'second'],
        sheets: {
            core: { id: 'core', name: 'Core', cellData: {} },
            second: { id: 'second', name: 'Second', cellData: {} },
        },
    }));
    const instance = injector.get(IUniverInstanceService);
    const names = injector.get(IDefinedNamesService);
    instance.focusUnit('A');
    names.registerDefinedName('A', { ...first, hidden: hideFirst });
    names.registerDefinedName('A', { ...original });
    names.registerDefinedName('B', { ...other });
    const execute = vi.spyOn(injector.get(ICommandService), 'executeCommand');

    act(() => root.render(
        <RediContext.Provider value={{ injector }}>
            <DefinedNameContainer DefinedNameInputComponent={Input} ConfirmComponent={ConfirmDelete} />
        </RediContext.Provider>
    ));

    return {
        container,
        names,
        execute,
        workbook: workbooks[0],
        instance,
        focus: (id: string) => act(() => instance.focusUnit(id)),
        reloadWorkbook() {
            // Load a different snapshot under A's ID without an intervening React commit.
            const snapshot = injector.get(IResourceLoaderService).saveUnit<IWorkbookData>('B')!;
            act(() => {
                instance.disposeUnit('A');
                univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, { ...snapshot, id: 'A' });
            });
            expect(instance.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET)).not.toBe(workbooks[0]);
            expect(container.textContent).toContain(other.name);
        },
        nameInput: () => container.querySelector<HTMLInputElement>('input'),
        edit: () => act(() => container.querySelectorAll('a')[hideFirst ? 0 : 2].click()),
        openDelete: () => act(() => container.querySelectorAll('a')[hideFirst ? 1 : 3].click()),
        dispose() {
            act(() => root.unmount());
            container.remove();
            univer.dispose();
        },
    };
}

function typeDraft(input: HTMLInputElement) {
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, draft.name);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe(draft.name);
}

describe('DefinedNameContainer', () => {
    let bed: ReturnType<typeof renderManager>;

    afterEach(() => {
        bed.dispose();
        Input.mockClear();
        ConfirmDelete.mockClear();
        vi.restoreAllMocks();
    });

    it('discards edits across workbooks even when the visible row and name ID match', () => {
        bed = renderManager();
        bed.edit();
        typeDraft(bed.nameInput()!);
        const confirm = Input.mock.lastCall![0].confirm!;
        act(() => {
            bed.instance.focusUnit('B');
            // The workbook has switched, but React hasn't unmounted the previous editor yet.
            confirm(draft);
        });
        expect(bed.nameInput()).toBeNull();
        expect(bed.container.textContent).toContain(other.name);
        act(() => confirm(draft));
        bed.focus('A');
        act(() => confirm(draft));
        expect(bed.nameInput()).toBeNull();
        expect(bed.execute).not.toHaveBeenCalledWith(SetDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueById('A', original.id)).toMatchObject(original);
        expect(bed.names.getValueById('B', other.id)).toMatchObject(other);
    });

    it('discards a pending insertion and rejects its confirmation on another workbook', () => {
        bed = renderManager();
        act(() => bed.container.querySelector('button')!.click());
        typeDraft(bed.nameInput()!);
        const confirm = Input.mock.lastCall![0].confirm!;
        bed.focus('B');
        expect(bed.nameInput()).toBeNull();
        act(() => confirm({ ...draft, id: '' }));
        expect(bed.execute).not.toHaveBeenCalledWith(InsertDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueByName('B', draft.name)).toBeFalsy();
    });

    it('dismisses a pending deletion and rejects stale confirmations for a reused ID', () => {
        bed = renderManager();
        bed.openDelete();
        expect(bed.container.textContent).toContain('Delete');
        const confirm = ConfirmDelete.mock.lastCall![0].onConfirm!;
        bed.focus('B');
        expect(bed.container.textContent).not.toContain('Delete');
        act(() => confirm());
        bed.focus('A');
        act(() => confirm());
        expect(bed.execute).not.toHaveBeenCalledWith(RemoveDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueById('A', original.id)).toMatchObject(original);
        expect(bed.names.getValueById('B', other.id)).toMatchObject(other);
    });

    it('discards an edit when a replacement workbook reuses both the unit ID and the defined name ID', () => {
        bed = renderManager(false);
        bed.edit();
        typeDraft(bed.nameInput()!);
        const confirm = Input.mock.lastCall![0].confirm!;
        bed.reloadWorkbook();
        expect(bed.nameInput()).toBeNull();
        act(() => confirm(draft));
        expect(bed.execute).not.toHaveBeenCalledWith(SetDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueById('A', other.id)).toMatchObject(other);
    });

    it('dismisses the delete dialog when a replacement workbook reuses the same unit ID', () => {
        bed = renderManager(false);
        bed.openDelete();
        expect(bed.container.textContent).toContain('Delete');
        const confirm = ConfirmDelete.mock.lastCall![0].onConfirm!;
        bed.reloadWorkbook();
        expect(bed.container.textContent).not.toContain('Delete');
        act(() => confirm());
        expect(bed.execute).not.toHaveBeenCalledWith(RemoveDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueById('A', other.id)).toMatchObject(other);
    });

    it('discards a new name when a replacement workbook reuses the same unit ID', () => {
        bed = renderManager();
        act(() => bed.container.querySelector('button')!.click());
        typeDraft(bed.nameInput()!);
        const confirm = Input.mock.lastCall![0].confirm!;
        bed.reloadWorkbook();
        expect(bed.nameInput()).toBeNull();
        act(() => confirm({ ...draft, id: '' }));
        expect(bed.execute).not.toHaveBeenCalledWith(InsertDefinedNameCommand.id, expect.anything());
        expect(bed.names.getValueByName('A', draft.name)).toBeFalsy();
    });

    it('keeps the draft while an earlier name changes visibility and the active sheet changes', async () => {
        bed = renderManager(false);
        bed.edit();
        typeDraft(bed.nameInput()!);
        act(() => bed.names.registerDefinedName('A', { ...first, hidden: true }));
        expect(bed.container.textContent).not.toContain(first.name);
        expect(bed.nameInput()?.value).toBe(draft.name);
        act(() => bed.names.registerDefinedName('A', { ...first, hidden: false }));
        expect(bed.container.textContent).toContain(first.name);
        expect(bed.nameInput()?.value).toBe(draft.name);
        act(() => bed.workbook.setActiveSheet(bed.workbook.getSheetBySheetId('second')!));
        expect(bed.nameInput()?.value).toBe(draft.name);
        await act(async () => {
            const buttons = bed.container.querySelectorAll('button');
            buttons[buttons.length - 1].click();
        });
        expect(bed.names.getValueById('A', original.id)).toMatchObject(draft);
        expect(bed.names.getValueById('B', other.id)).toMatchObject(other);
    });

    it('still deletes the confirmed name in the active workbook only', async () => {
        bed = renderManager();
        bed.openDelete();
        await act(async () => {
            bed.container.querySelectorAll('button')[1].click();
        });
        expect(bed.names.getValueById('A', original.id)).toBeFalsy();
        expect(bed.names.getValueById('B', other.id)).toMatchObject(other);
    });
});
