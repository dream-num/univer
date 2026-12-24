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

/**
 * @vitest-environment jsdom
 */

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import {
    BooleanNumber,
    CommandType,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    PositionedObjectLayoutType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { AddImageIcon, ChartIcon } from '@univerjs/icons';
import { IconManager, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import enUS from '../../../locale/en-US';
import { ImagePopupMenu } from '../ImagePopupMenu';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cleanups: Array<() => void> = [];

afterEach(async () => {
    cleanups.splice(0).reverse().forEach((dispose) => dispose());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
});

it.each([
    { icon: 'ChartIcon', expectedIcon: 'chart-icon' },
    { icon: 'AddImageIcon', expectedIcon: 'add-image-icon' },
    { icon: undefined, expectedIcon: 'autofill-double-icon' },
])('renders the supplied icon or defaults to $expectedIcon', async ({ icon, expectedIcon }) => {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IconManager]);
    injector.get(IconManager).register({ ChartIcon, AddImageIcon });
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: {} });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const container = document.createElement('div');
    document.body.appendChild(container);
    cleanups.push(() => container.remove());
    const root = createRoot(container);
    cleanups.push(() => act(() => root.unmount()));

    await act(async () => root.render(
        <RediContext.Provider value={{ injector }}>
            <ImagePopupMenu popup={{ extraProps: { menuItems: [], icon } }} />
        </RediContext.Provider>
    ));

    expect(container.querySelector(`svg.univerjs-icon-${expectedIcon}`)).not.toBeNull();
});

it('dismisses the chart type tooltip while the dropdown is open and routes the selected type', async () => {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IconManager]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: { test: { chartType: 'Chart type' } } });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const selected: string[] = [];
    injector.get(ICommandService).registerCommand({
        id: 'test.operation.chart-type',
        type: CommandType.OPERATION,
        handler: (_accessor, params: { type: string }) => {
            selected.push(params.type);
            return true;
        },
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    cleanups.push(() => container.remove());
    const root = createRoot(container);
    cleanups.push(() => act(() => root.unmount()));
    await act(async () => root.render(
        <RediContext.Provider value={{ injector }}>
            <ImagePopupMenu
                popup={{ extraProps: {
                    variant: 'doc-chart-floating-toolbar',
                    menuItems: [{
                        type: 'select',
                        label: 'test.chartType',
                        index: 0,
                        commandId: 'test.operation.chart-type',
                        disable: false,
                        value: 'column',
                        options: [{ value: 'column', label: 'Column chart' }, { value: 'line', label: 'Line chart' }],
                        commandParamsFactory: (type) => ({ type }),
                    }],
                } }}
            />
        </RediContext.Provider>
    ));
    const trigger = container.querySelector<HTMLButtonElement>('button')!;
    const hoverTarget = trigger.parentElement!;
    await act(async () => hoverTarget.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(document.querySelector('[role="tooltip"]')?.textContent).toBe('Chart type');
    await act(async () => trigger.click());
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    await act(async () => hoverTarget.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    const option = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((button) => button.textContent === 'Line chart')!;
    expect(option).toBeDefined();
    await act(async () => option.click());
    expect(selected).toEqual(['line']);
    expect(option.isConnected).toBe(false);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
});

function createDocToolbarDocData(
    layoutType: PositionedObjectLayoutType,
    behindDoc = BooleanNumber.FALSE
): IDocumentData {
    return {
        id: 'doc-toolbar-unit',
        body: {
            dataStream: '\b\r\n',
            customBlocks: [{ startIndex: 0, blockId: 'img-1' }],
        },
        drawings: {
            'img-1': {
                unitId: 'doc-toolbar-unit',
                subUnitId: 'doc-toolbar-unit',
                drawingId: 'img-1',
                layoutType,
                behindDoc,
            } as never,
        },
        drawingsOrder: ['img-1'],
        notes: {
            'note-1': {
                body: {
                    dataStream: '\b\r\n',
                    customBlocks: [{ startIndex: 0, blockId: 'note-img-1' }],
                },
                drawings: {
                    'note-img-1': {
                        unitId: 'doc-toolbar-unit',
                        subUnitId: 'doc-toolbar-unit',
                        drawingId: 'note-img-1',
                        layoutType: PositionedObjectLayoutType.INLINE,
                    } as never,
                },
                drawingsOrder: ['note-img-1'],
            } as never,
        },
        documentStyle: {},
    };
}

it.each([
    { layoutType: PositionedObjectLayoutType.WRAP_TIGHT, label: 'Tight', expectedTriggerLabel: 'Tight', hasReadonlyRow: true },
    { layoutType: PositionedObjectLayoutType.WRAP_THROUGH, label: 'Through', expectedTriggerLabel: 'Through', hasReadonlyRow: true },
    { layoutType: PositionedObjectLayoutType.WRAP_POLYGON, label: 'internal polygon', expectedTriggerLabel: 'Text wrapping', hasReadonlyRow: false },
])('displays imported $label wrapping without mislabeling it as inline and switches only on explicit selection', async ({ layoutType, expectedTriggerLabel, hasReadonlyRow }) => {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IconManager]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    univer.createUnit<IDocumentData, DocumentDataModel>(
        UniverInstanceType.UNIVER_DOC,
        createDocToolbarDocData(layoutType)
    );

    const executed: Array<{ wrappingStyle: string }> = [];
    injector.get(ICommandService).registerCommand({
        id: 'doc.command.update-doc-drawing-wrapping-style',
        type: CommandType.COMMAND,
        handler: (_accessor, params: { wrappingStyle: string }) => {
            executed.push(params);
            const doc = injector.get(IUniverInstanceService).getUnit<DocumentDataModel>(
                'doc-toolbar-unit',
                UniverInstanceType.UNIVER_DOC
            )!;
            doc.getSnapshot().drawings!['img-1'].layoutType = PositionedObjectLayoutType.WRAP_SQUARE;
            return true;
        },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    cleanups.push(() => container.remove());
    const root = createRoot(container);
    cleanups.push(() => act(() => root.unmount()));

    await act(async () => root.render(
        <RediContext.Provider value={{ injector }}>
            <ImagePopupMenu
                popup={{
                    extraProps: {
                        variant: 'doc-floating-toolbar',
                        unitId: 'doc-toolbar-unit',
                        subUnitId: 'doc-toolbar-unit',
                        drawingId: 'img-1',
                        menuItems: [],
                    },
                }}
            />
        </RediContext.Provider>
    ));

    const trigger = container.querySelector<HTMLButtonElement>('button')!;
    expect(trigger.getAttribute('aria-label')).toBe(expectedTriggerLabel);
    expect(trigger.querySelector('svg.univerjs-icon-text-wrap-shape-icon')).not.toBeNull();
    expect(trigger.querySelector('svg.univerjs-icon-wrap-inline-icon')).toBeNull();
    expect(executed).toHaveLength(0);

    await act(async () => trigger.click());
    expect(executed).toHaveLength(0);

    const currentRow = document.querySelector('[aria-current="true"]');
    if (hasReadonlyRow) {
        expect(currentRow?.textContent).toBe(expectedTriggerLabel);
    } else {
        expect(currentRow).toBeNull();
    }
    const optionButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'));
    expect(optionButtons).toHaveLength(5);
    expect(optionButtons.every((button) => button.getAttribute('aria-pressed') === 'false')).toBe(true);

    const squareOption = optionButtons.find((button) => button.textContent === 'Square')!;
    await act(async () => squareOption.click());
    await act(async () => Promise.resolve());

    expect(executed).toEqual([expect.objectContaining({ wrappingStyle: 'wrapSquare' })]);
    expect(trigger.getAttribute('aria-label')).toBe('Square');
    expect(trigger.querySelector('svg.univerjs-icon-wrap-square-icon')).not.toBeNull();
});

it('stays synced with document state, skips no-op clicks, avoids optimistic updates on failure, and handles notes or deleted drawings', async () => {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IconManager]);
    injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
    const drawingManagerService = injector.get(IDrawingManagerService);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const doc = univer.createUnit<IDocumentData, DocumentDataModel>(
        UniverInstanceType.UNIVER_DOC,
        createDocToolbarDocData(PositionedObjectLayoutType.WRAP_SQUARE)
    );

    const executed: string[] = [];
    const commandService = injector.get(ICommandService);
    commandService.registerCommand({
        id: 'doc.command.update-doc-drawing-wrapping-style',
        type: CommandType.COMMAND,
        handler: (_accessor, params: { wrappingStyle: string }) => {
            executed.push(params.wrappingStyle);
            return false;
        },
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    cleanups.push(() => container.remove());
    const root = createRoot(container);
    cleanups.push(() => act(() => root.unmount()));

    const renderToolbar = async (drawingId: string) => {
        await act(async () => root.render(
            <RediContext.Provider value={{ injector }}>
                <ImagePopupMenu
                    popup={{
                        extraProps: {
                            variant: 'doc-floating-toolbar',
                            unitId: 'doc-toolbar-unit',
                            subUnitId: 'doc-toolbar-unit',
                            drawingId,
                            menuItems: [],
                        },
                    }}
                />
            </RediContext.Provider>
        ));
    };

    await renderToolbar('img-1');
    const trigger = container.querySelector<HTMLButtonElement>('button')!;
    expect(trigger.getAttribute('aria-label')).toBe('Square');

    // Clicking the already-active option should be a no-op.
    await act(async () => trigger.click());
    const squareButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))
        .find((button) => button.textContent === 'Square')!;
    expect(squareButton.getAttribute('aria-pressed')).toBe('true');
    await act(async () => squareButton.click());
    expect(executed).toEqual([]);

    // Clicking a different option whose command fails must not leave fake optimistic state.
    await act(async () => trigger.click());
    const behindButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))
        .find((button) => button.textContent === 'Behind text')!;
    await act(async () => behindButton.click());
    await act(async () => Promise.resolve());
    expect(executed).toEqual(['behindText']);
    expect(trigger.getAttribute('aria-label')).toBe('Square');

    // External drawing update (e.g. undo/redo/remote edit) refreshes the toolbar via IDrawingManagerService.update$.
    doc.getSnapshot().drawings!['img-1'].layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
    await act(async () => {
        drawingManagerService.updateNotification([{
            unitId: 'doc-toolbar-unit',
            subUnitId: 'doc-toolbar-unit',
            drawingId: 'img-1',
        }]);
    });
    expect(trigger.getAttribute('aria-label')).toBe('Tight');
    expect(trigger.querySelector('svg.univerjs-icon-text-wrap-shape-icon')).not.toBeNull();

    // Switching target to a note drawing reads from snapshot.notes[seg].drawings.
    await renderToolbar('note-img-1');
    expect(trigger.getAttribute('aria-label')).toBe('In line with text');
    expect(trigger.querySelector('svg.univerjs-icon-wrap-inline-icon')).not.toBeNull();

    // Missing or deleted drawing falls back to neutral title + shape icon instead of Inline.
    await renderToolbar('deleted-img');
    expect(trigger.getAttribute('aria-label')).toBe('Text wrapping');
    expect(trigger.querySelector('svg.univerjs-icon-text-wrap-shape-icon')).not.toBeNull();
    expect(trigger.querySelector('svg.univerjs-icon-wrap-inline-icon')).toBeNull();
});
