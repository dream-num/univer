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

import type {
    Dependency,
    IDisposable,
    IDocumentData,
    IRange,
    ISheetDataValidationRule,
    IWorkbookData,
} from '@univerjs/core';
import type { ISelectionWithStyle } from '@univerjs/sheets';
import type { Root } from 'react-dom/client';
import {
    DataValidationErrorStyle,
    DataValidationOperator,
    DataValidationRenderMode,
    DataValidationType,
    ICommandService,
    ILogService,
    LocaleService,
    LocaleType,
    LogLevel,
    set,
    ThemeService,
    toDisposable,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { AddDataValidationMutation } from '@univerjs/data-validation';
import { IEditorService } from '@univerjs/docs-ui';
import { CanvasColorService, ICanvasColorService, IRenderManagerService } from '@univerjs/engine-render';
import { serializeListOptions, UniverSheetsPlugin } from '@univerjs/sheets';
import { SheetDataValidationModel, UniverSheetsDataValidationPlugin } from '@univerjs/sheets-data-validation';
import validationEnUS from '@univerjs/sheets-data-validation/locale/en-US';
import { IMarkSelectionService } from '@univerjs/sheets-ui';
import {
    ComponentManager,
    ContextMenuHostService,
    DesktopSidebarService,
    IconManager,
    IContextMenuHostService,
    IDialogService,
    ILayoutService,
    IPlatformService,
    IShortcutService,
    ISidebarService,
    IUIRuntimeScopeService,
    PlatformService,
    RediContext,
    ShortcutService,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { ComponentsController } from '../../../controllers/components.controller';
import { SheetsDataValidationUIController } from '../../../controllers/ui.controller';
import enUS from '../../../locale/en-US';
import { DataValidationPanelService } from '../../../services/data-validation-panel.service';
import { DataValidationDetail } from '../DataValidationDetail';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'test';
const SUB_UNIT_ID = 'sheet1';

const FIRST_RANGE: IRange = {
    startRow: 0,
    endRow: 1,
    startColumn: 0,
    endColumn: 0,
};

class TestMarkSelectionService {
    addShape(selection: ISelectionWithStyle) {
        return `shape-${selection.range.startRow}`;
    }

    addShapeWithNoFresh(selection: ISelectionWithStyle) {
        return this.addShape(selection);
    }

    removeShape() {
        // The detail tests do not need selection shape state.
    }

    removeAllShapes() {
        // The detail tests do not need selection shape state.
    }

    refreshShapes() {
        // The detail tests do not need selection shape state.
    }

    getShapeMap() {
        return new Map();
    }
}

class TestLayoutService {
    readonly rootContainerElement = document.body;
}

class TestRenderManagerService {
    getRenderUnitById() {
        return undefined;
    }
}

class TestDialogService {
    open(): IDisposable {
        return toDisposable(() => undefined);
    }

    close(): void {}

    closeAll(): void {}

    getDialogs$() {
        return of([]);
    }
}

class TestRangeEditor {
    readonly blur$ = new Subject<void>();
    readonly focus$ = new Subject<void>();
    readonly input$ = new Subject<void>();
    readonly selectionChange$ = new Subject<void>();

    private _data: IDocumentData;
    private readonly _change$ = new Subject<void>();
    private _isFocus = false;

    readonly render = {
        isDisposed: () => true,
        with: () => ({
            getViewModel: () => ({
                getDataModel: () => ({
                    updateDocumentDataPageSize: () => undefined,
                }),
            }),
            getSkeleton: () => ({
                getActualSize: () => ({ actualWidth: 0, actualHeight: 0 }),
            }),
        }),
        scene: {
            transformByState: () => undefined,
            getViewport: () => undefined,
        },
        mainComponent: {
            resize: () => undefined,
            translate: () => undefined,
        },
        components: {
            get: () => undefined,
        },
    };

    constructor(private readonly _editorId: string, initialSnapshot: IDocumentData) {
        this._data = initialSnapshot;
    }

    getEditorId() {
        return this._editorId;
    }

    getDocumentData() {
        return this._data;
    }

    setDocumentData(data: IDocumentData) {
        this._data = data;
        this._change$.next();
    }

    replaceText(text: string) {
        this._data = {
            ...this._data,
            body: {
                ...this._data.body,
                dataStream: `${text}\r\n`,
                textRuns: [],
            },
        };
        this._change$.next();
    }

    getDocumentDataModel() {
        return {
            change$: this._change$.asObservable(),
            getPlainText: () => this._getPlainText(),
        };
    }

    setSelectionRanges() {
        this.selectionChange$.next();
    }

    getSelectionRanges() {
        return [];
    }

    focus() {
        this._isFocus = true;
        this.focus$.next();
    }

    blur() {
        this._isFocus = false;
        this.blur$.next();
    }

    isFocus() {
        return this._isFocus;
    }

    isSheetEditor() {
        return false;
    }

    getBoundingClientRect() {
        return { width: 0, height: 0 };
    }

    private _getPlainText() {
        return this._data.body?.dataStream.replace(/\r\n$/, '') ?? '';
    }
}

class TestEditorService {
    private readonly _editors = new Map<string, TestRangeEditor>();
    private _focusId: string | undefined;

    readonly blur$ = new Subject<void>();
    readonly focus$ = new Subject<{ unitId: string }>();

    register(config: { editorUnitId: string; initialSnapshot: IDocumentData }): IDisposable {
        this._editors.set(config.editorUnitId, new TestRangeEditor(config.editorUnitId, config.initialSnapshot));

        return toDisposable(() => {
            this._editors.delete(config.editorUnitId);
        });
    }

    getEditor(id?: string) {
        return id ? this._editors.get(id) : this.getFocusEditor();
    }

    getAllEditor() {
        return this._editors;
    }

    isEditor(editorUnitId: string) {
        return this._editors.has(editorUnitId);
    }

    getEditorRenderConfig() {
        return null;
    }

    isSheetEditor() {
        return false;
    }

    blur() {
        this._focusId = undefined;
        this.blur$.next();
    }

    focus(editorUnitId: string) {
        this._focusId = editorUnitId;
        this.focus$.next({ unitId: editorUnitId });
    }

    getFocusId() {
        return this._focusId;
    }

    getFocusEditor() {
        return this._focusId ? this._editors.get(this._focusId) : null;
    }
}

function createWorkbookData(): IWorkbookData {
    return {
        id: UNIT_ID,
        appVersion: '3.0.0-alpha',
        sheets: {
            [SUB_UNIT_ID]: {
                id: SUB_UNIT_ID,
                name: 'sheet1',
                cellData: {},
                rowCount: 20,
                columnCount: 20,
            },
        },
        locale: LocaleType.EN_US,
        name: 'test workbook',
        sheetOrder: [SUB_UNIT_ID],
        styles: {},
    };
}

function createDateRule(uid = 'rule-date'): ISheetDataValidationRule {
    return {
        uid,
        type: DataValidationType.DATE,
        ranges: [FIRST_RANGE],
        allowBlank: true,
        bizInfo: {
            showTime: false,
        },
    };
}

function createDateBetweenRule(uid = 'rule-date-between'): ISheetDataValidationRule {
    return {
        ...createDateRule(uid),
        operator: DataValidationOperator.BETWEEN,
        formula1: '2024-01-01',
        formula2: '2024-01-31',
    };
}

function createListRule(uid = 'rule-list'): ISheetDataValidationRule {
    return {
        uid,
        type: DataValidationType.LIST,
        ranges: [FIRST_RANGE],
        formula1: serializeListOptions(['Pending', 'Approved']),
        formula2: '#FDCECE,#DEF6A2',
        renderMode: DataValidationRenderMode.CUSTOM,
        allowBlank: true,
    };
}

function createDetailTestBed(rule: ISheetDataValidationRule) {
    const univer = new Univer();
    const injector = univer.__getInjector();

    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: { ...validationEnUS, ...enUS } });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');

    const themeService = injector.get(ThemeService);
    themeService.setTheme(set(themeService.getCurrentTheme(), 'gray.1000', '#35322b'));

    univer.registerPlugin(UniverSheetsPlugin, { notExecuteFormula: true });
    univer.registerPlugin(UniverSheetsDataValidationPlugin);
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
    injector.get(ILogService).setLogLevel(LogLevel.SILENT);
    ([
        [ComponentManager],
        [IconManager],
        [ComponentsController],
        [SheetsDataValidationUIController],
        [IDialogService, { useClass: TestDialogService }],
        [IEditorService, { useClass: TestEditorService as never }],
        [ICanvasColorService, { useClass: CanvasColorService }],
        [IRenderManagerService, { useClass: TestRenderManagerService as never }],
        [IPlatformService, { useClass: PlatformService }],
        [IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }],
        [IShortcutService, { useClass: ShortcutService }],
        [ILayoutService, { useClass: TestLayoutService as never }],
        [IMarkSelectionService, { useClass: TestMarkSelectionService as never }],
        [IContextMenuHostService, { useClass: ContextMenuHostService }],
        [ISidebarService, { useClass: DesktopSidebarService }],
        [DataValidationPanelService],
    ] as Dependency[]).forEach((dependency) => injector.add(dependency));
    injector.get(ComponentsController);
    injector.get(SheetsDataValidationUIController);

    const commandService = injector.get(ICommandService);
    const sheetDataValidationModel = injector.get(SheetDataValidationModel);
    commandService.syncExecuteCommand(AddDataValidationMutation.id, {
        unitId: UNIT_ID,
        subUnitId: SUB_UNIT_ID,
        rule,
    });

    injector.get(DataValidationPanelService).setActiveRule({
        unitId: UNIT_ID,
        subUnitId: SUB_UNIT_ID,
        rule,
    });

    return {
        univer,
        injector,
        commandService,
        rule,
        panelService: injector.get(DataValidationPanelService),
        sheetDataValidationModel,
    };
}

async function renderDetail(root: Root, testBed: ReturnType<typeof createDetailTestBed>) {
    await act(async () => {
        root.render(
            <RediContext.Provider value={{ injector: testBed.injector }}>
                <DataValidationDetail />
            </RediContext.Provider>
        );
        await Promise.resolve();
    });
}

async function clickElement(element: Element) {
    await act(async () => {
        element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await Promise.resolve();
    });
}

async function selectOption(element: HTMLElement, name: string) {
    // Let the previous popover restore focus before opening the next one.
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        const PointerEventCtor = window.PointerEvent ?? MouseEvent;
        element.dispatchEvent(new PointerEventCtor('pointerdown', { bubbles: true, button: 0 }));
        element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const options = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
    await clickElement(options.find((item) => item.textContent === name)!);
}

async function changeInputValue(input: HTMLInputElement, value: string) {
    await act(async () => {
        const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        valueSetter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await Promise.resolve();
    });
}

async function waitForDebounce() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 1100));
    });
}

function findElementByText(container: HTMLElement, text: string) {
    return Array.from(container.querySelectorAll<HTMLElement>('div'))
        .filter((element) => element.textContent?.includes(text))
        .sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0];
}

function findButtonByText(container: HTMLElement, text: string) {
    return Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((element) => element.textContent?.includes(text))!;
}

describe('DataValidationDetail rule editing', () => {
    let root: Root | undefined;
    let container: HTMLDivElement | undefined;
    let currentTestBed: ReturnType<typeof createDetailTestBed> | undefined;

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        container?.remove();
        currentTestBed?.univer.dispose();
        root = undefined;
        container = undefined;
        currentTestBed = undefined;
    });

    it('commits the last date selection when closing the panel before the debounce finishes', async () => {
        currentTestBed = createDetailTestBed(createDateBetweenRule());
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        const commandListeners = () => (currentTestBed!.commandService as unknown as { _commandExecutedListeners: unknown[] })._commandExecutedListeners.length;
        const initialListenerCount = commandListeners();

        await renderDetail(root, currentTestBed);
        await clickElement(container.querySelector('[data-u-comp="date-picker"]')!);
        await clickElement(findButtonByText(document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!, '15'));

        act(() => root?.unmount());
        root = undefined;

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)?.formula1)
            .toBe('2024-01-15');
        expect(commandListeners()).toBe(initialListenerCount);
    });

    it('restores the latest value when a sheet switch remounts the same active rule', async () => {
        const rule = {
            ...createDateRule(),
            type: DataValidationType.DECIMAL,
            operator: DataValidationOperator.EQUAL,
            formula1: '100',
        };
        currentTestBed = createDetailTestBed(rule);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);
        const input = () => container!.querySelector<HTMLInputElement>('[data-u-comp="input"] input')!;
        await changeInputValue(input(), '42');
        act(() => root!.render(null));
        await renderDetail(root, currentTestBed);

        expect(input().value).toBe('42');
    });

    it('persists the allow-blank checkbox into the active rule setting command', async () => {
        currentTestBed = createDetailTestBed(createDateRule('rule-date-allow-blank'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)?.allowBlank).toBe(true);

        const allowBlankInput = container.querySelector<HTMLInputElement>('[data-u-comp="checkbox"] input')!;

        await clickElement(allowBlankInput);
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)?.allowBlank).toBe(false);
    });

    it.each([DataValidationType.DECIMAL, DataValidationType.WHOLE, DataValidationType.TEXT_LENGTH])(
        'switches from %s to date bounds, flags empty dates and accepts a serial date',
        async (type) => {
            const rule = {
                ...createDateRule(),
                type,
                operator: DataValidationOperator.EQUAL,
                formula1: '100',
            };
            currentTestBed = createDetailTestBed(rule);
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);

            await renderDetail(root, currentTestBed);
            expect(container.querySelector<HTMLInputElement>('[data-u-comp="input"] input')?.value).toBe('100');
            await selectOption(container.querySelector<HTMLElement>('[data-u-comp="select"]')!, 'Date');
            await clickElement(findButtonByText(container, 'Done'));
            expect(container.querySelectorAll('[data-u-comp="date-picker"][aria-invalid="true"]')).toHaveLength(2);

            await clickElement(container.querySelector('button[aria-label="Please input value or formula"]')!);
            await changeInputValue(container.querySelector<HTMLInputElement>('[data-u-comp="input"] input')!, '45293');
            await clickElement(container.querySelector('button[aria-label="Date"]')!);
            expect(container.querySelector('[data-u-comp="date-picker"]')?.textContent).toBe('2024-01-02');
            await selectOption(container.querySelectorAll<HTMLElement>('[data-u-comp="select"]')[1], 'Equal');
            await clickElement(findButtonByText(container, 'Done'));
            expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, rule.uid)).toMatchObject({
                type: DataValidationType.DATE,
                operator: DataValidationOperator.EQUAL,
                formula1: '2024-01-02',
            });
        }
    );

    it('saves the time option and the selected time when confirming immediately', async () => {
        const rule = {
            ...createDateRule(),
            operator: DataValidationOperator.EQUAL,
            formula1: '2024-02-01',
        };
        currentTestBed = createDetailTestBed(rule);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);
        await clickElement(findElementByText(container, 'Advance options'));

        const showTimeInput = container.querySelectorAll<HTMLInputElement>('[data-u-comp="checkbox"] input')[1];

        await clickElement(showTimeInput);
        await clickElement(container.querySelector('[data-u-comp="date-picker"]')!);
        const calendar = document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!;
        await changeInputValue(calendar.querySelector<HTMLInputElement>('input[type="time"]')!, '08:30:00');
        await clickElement(findButtonByText(calendar, '29'));
        await clickElement(findButtonByText(container, 'Done'));

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, rule.uid)).toMatchObject({
            formula1: '2024-02-29 08:30:00',
            bizInfo: { showTime: true },
        });
    });

    it('picks each date bound independently and keeps a formula on the other side', async () => {
        currentTestBed = createDetailTestBed(createDateBetweenRule());
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);
        const pickers = container.querySelectorAll<HTMLButtonElement>('[data-u-comp="date-picker"]');
        expect(Array.from(pickers, (picker) => picker.textContent)).toEqual(['2024-01-01', '2024-01-31']);

        await clickElement(pickers[0]);
        const calendar = document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!;
        expect(calendar.querySelector('[aria-pressed="true"]')?.textContent).toBe('1');
        await clickElement(findButtonByText(calendar, '15'));
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toMatchObject({
            operator: DataValidationOperator.BETWEEN,
            formula1: '2024-01-15',
            formula2: '2024-01-31',
        });

        await clickElement(container.querySelector('button[aria-label="Please input value or formula"]')!);
        await changeInputValue(container.querySelector<HTMLInputElement>('[data-u-comp="input"] input')!, '=TODAY()');
        await clickElement(pickers[1]);
        await clickElement(findButtonByText(document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!, '25'));
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toMatchObject({
            formula1: '=TODAY()',
            formula2: '2024-01-25',
        });
    });

    it('opens a single date picker and preserves time when changing the day', async () => {
        const rule = {
            ...createDateRule(),
            operator: DataValidationOperator.EQUAL,
            formula1: '2024-02-01 12:00:00',
            bizInfo: { showTime: true },
        };
        currentTestBed = createDetailTestBed(rule);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);
        const pickers = container.querySelectorAll<HTMLButtonElement>('[data-u-comp="date-picker"]');
        expect(pickers).toHaveLength(1);
        await clickElement(pickers[0]);
        const calendar = document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!;
        expect(calendar.querySelector<HTMLInputElement>('input[type="time"]')?.value).toBe('12:00:00');
        await clickElement(findButtonByText(calendar, '29'));
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, rule.uid)?.formula1)
            .toBe('2024-02-29 12:00:00');
    });

    it('keeps a saved formula editable until a date is explicitly picked', async () => {
        const rule = {
            ...createDateBetweenRule(),
            formula1: '=TODAY()',
        };
        currentTestBed = createDetailTestBed(rule);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);
        expect(container.querySelector<HTMLInputElement>('[data-u-comp="input"] input')?.value).toBe('=TODAY()');
        await clickElement(container.querySelector('button[aria-label="Date"]')!);
        await clickElement(container.querySelector('[data-u-comp="date-picker"]')!);
        await clickElement(findButtonByText(document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!, '15'));
        await clickElement(findButtonByText(container, 'Done'));

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, rule.uid)).toMatchObject({
            formula1: expect.stringMatching(/^\d{4}-\d{2}-15$/),
            formula2: '2024-01-31',
        });
    });

    it('updates the active rule range after confirming a new apply-to range', async () => {
        currentTestBed = createDetailTestBed(createDateRule('rule-date-range-selector'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        const selectRangeIcon = container.querySelector<SVGElement>('svg')!;
        await clickElement(selectRangeIcon);

        const rangeInput = document.body.querySelector<HTMLInputElement>('[data-u-comp="input"] input')!;
        await changeInputValue(rangeInput, 'B3:C4');
        await clickElement(findButtonByText(document.body, 'rangeSelector.confirm'));
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)?.ranges).toEqual([{
            startRow: 2,
            endRow: 3,
            startColumn: 1,
            endColumn: 2,
        }]);
    });

    it('preserves dropdown choices and colors when switching a list rule to multi-select', async () => {
        currentTestBed = createDetailTestBed(createListRule('rule-list-to-multiple'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        await selectOption(container.querySelector<HTMLElement>('[data-u-comp="select"]')!, 'Dropdown-Multiple');
        expect(Array.from(container.querySelectorAll<HTMLInputElement>('[data-u-comp="input"] input'), (input) => input.value))
            .toEqual(['Pending', 'Approved']);

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toMatchObject({
            type: DataValidationType.LIST_MULTIPLE,
            formula1: serializeListOptions(['Pending', 'Approved']),
            formula2: '#FDCECE,#DEF6A2',
            renderMode: DataValidationRenderMode.CUSTOM,
        });
    });

    it('removes stale date bound inputs after changing validation type to checkbox', async () => {
        currentTestBed = createDetailTestBed(createDateBetweenRule('rule-date-editor-to-checkbox'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        await clickElement(container.querySelector('[data-u-comp="date-picker"]')!);
        await clickElement(findButtonByText(document.querySelector<HTMLElement>('[data-u-comp="calendar"]')!, '15'));

        await selectOption(container.querySelector<HTMLElement>('[data-u-comp="select"]')!, 'Checkbox');

        expect(container.querySelector('[data-u-comp="date-picker"]')).toBeNull();
        expect(container.textContent).toContain('Use custom values within cells');
        await waitForDebounce();
        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toMatchObject({
            type: DataValidationType.CHECKBOX,
            operator: undefined,
            formula1: undefined,
            formula2: undefined,
        });
    });

    it('keeps the switched checkbox rule while saving panel options after a type change', async () => {
        currentTestBed = createDetailTestBed(createDateBetweenRule('rule-date-checkbox-options'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        await selectOption(container.querySelector<HTMLElement>('[data-u-comp="select"]')!, 'Checkbox');
        await clickElement(findElementByText(container, 'Advance options'));
        await clickElement(container.querySelectorAll<HTMLInputElement>('[data-u-comp="radio"] input')[1]);
        await waitForDebounce();

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toMatchObject({
            type: DataValidationType.CHECKBOX,
            operator: undefined,
            formula1: undefined,
            formula2: undefined,
            errorStyle: DataValidationErrorStyle.STOP,
        });
    });

    it('removes the active rule and closes the detail panel from the remove action', async () => {
        currentTestBed = createDetailTestBed(createDateRule('rule-date-remove'));
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await renderDetail(root, currentTestBed);

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toBeDefined();

        await clickElement(findButtonByText(container, 'Remove'));

        expect(currentTestBed.sheetDataValidationModel.getRuleById(UNIT_ID, SUB_UNIT_ID, currentTestBed.rule.uid)).toBeUndefined();
        expect(currentTestBed.panelService.activeRule).toBe(null);
        expect(container.querySelector('[data-u-comp="data-validation-detail"]')).toBe(null);
    });
});
