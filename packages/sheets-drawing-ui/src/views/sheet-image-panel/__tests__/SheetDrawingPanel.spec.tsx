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

import type { DrawingManagerService } from '@univerjs/drawing';
import type { ISheetDrawing, ISheetImage } from '@univerjs/sheets-drawing';
import type { Root } from 'react-dom/client';
import { DrawingTypeEnum, ImageSourceType, LocaleService, LocaleType, RedoCommand, UndoCommand } from '@univerjs/core';
import { IDrawingManagerService } from '@univerjs/drawing';
import { UniverDrawingMobileUIPlugin, UniverDrawingUIPlugin } from '@univerjs/drawing-ui';
import drawingUiEnUS from '@univerjs/drawing-ui/locale/en-US';
import { Image, IRenderManagerService } from '@univerjs/engine-render';
import {
    InsertSheetDrawingCommand,
    ISheetDrawingService,
    SetSheetDrawingCommand,
    SheetDrawingAnchorType,
} from '@univerjs/sheets-drawing';
import { ComponentManager, IconManager, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { createSheetsDrawingUiTestBed } from '../../../__tests__/create-sheets-drawing-ui-test-bed';
import { PreviewSheetImageOpacityOperation } from '../../../commands/operations/preview-sheet-image-opacity.operation';
import sheetsDrawingUiEnUS from '../../../locale/en-US';
import { SheetDrawingPanel } from '../SheetDrawingPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class TestTransformer {
    readonly clearControl$ = new Subject<boolean>();
    readonly changeStart$ = new Subject<{ objects: Map<string, { oKey: string }> }>();
    readonly changing$ = new Subject<{ objects: Map<string, { oKey: string }> }>();
    readonly changeEnd$ = new Subject<{ objects: Map<string, { oKey: string }> }>();
    keepRatio = true;

    refreshControls() {
        return {
            changeNotification: () => undefined,
        };
    }

    debounceRefreshControls() {}
}

class TestScene {
    ancestorLeft = 0;
    ancestorTop = 0;
    readonly image = new Image('test-image', { opacity: 1 });

    constructor(private readonly _transformer: TestTransformer) {}

    getEngine() {
        return {
            activeScene: {
                width: 500,
                height: 400,
            },
        };
    }

    getTransformerByCreate() {
        return this._transformer;
    }

    getTransformer() {
        return this._transformer;
    }

    getObject() {
        return this.image;
    }
}

class TestRenderManagerService {
    readonly transformer = new TestTransformer();
    readonly scene = new TestScene(this.transformer);

    getRenderUnitById() {
        return {
            scene: this.scene,
        };
    }
}

function createSheetDrawing(unitId: string, subUnitId: string, drawingId: string, anchorType: SheetDrawingAnchorType): ISheetDrawing {
    return {
        unitId,
        subUnitId,
        drawingId,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        imageSourceType: ImageSourceType.URL,
        source: `https://example.com/${drawingId}.png`,
        anchorType,
        transform: {
            left: 10,
            top: 20,
            width: 100,
            height: 80,
            angle: 0,
            flipX: false,
            flipY: false,
            skewX: 0,
            skewY: 0,
        },
        sheetTransform: {
            angle: 0,
            flipX: false,
            flipY: false,
            skewX: 0,
            skewY: 0,
            from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
            to: { row: 4, column: 3, rowOffset: 0, columnOffset: 0 },
        },
        axisAlignSheetTransform: {
            angle: 0,
            flipX: false,
            flipY: false,
            skewX: 0,
            skewY: 0,
            from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
            to: { row: 4, column: 3, rowOffset: 0, columnOffset: 0 },
        },
    };
}

describe('SheetDrawingPanel', () => {
    let root: Root | undefined;
    let container: HTMLDivElement | undefined;
    let currentTestBed: ReturnType<typeof createSheetsDrawingUiTestBed> | undefined;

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

    it('applies anchor changes after the image panel receives focused drawings', async () => {
        currentTestBed = createSheetsDrawingUiTestBed(undefined, [
            [IRenderManagerService, { useClass: TestRenderManagerService as never }],
            [IconManager],
            [ComponentManager],
        ]);
        currentTestBed.injector.createInstance(UniverDrawingUIPlugin, {}).onStarting();
        const drawingManagerService = currentTestBed.get(IDrawingManagerService);
        const sheetDrawingService = currentTestBed.get(ISheetDrawingService);
        const drawings = [
            createSheetDrawing(currentTestBed.unitId, currentTestBed.subUnitId, 'drawing-a', SheetDrawingAnchorType.Position),
            createSheetDrawing(currentTestBed.unitId, currentTestBed.subUnitId, 'drawing-b', SheetDrawingAnchorType.Both),
        ];

        await currentTestBed.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: currentTestBed.unitId,
            drawings,
        });

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <SheetDrawingPanel />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await act(async () => {
            drawingManagerService.focusDrawing(drawings.map(({ unitId, subUnitId, drawingId }) => ({ unitId, subUnitId, drawingId })));
            await Promise.resolve();
        });

        const noResizeOrMoveOption = container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[2];

        await act(async () => {
            noResizeOrMoveOption.click();
            await Promise.resolve();
        });

        expect(sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: 'drawing-a',
        })?.anchorType).toBe(SheetDrawingAnchorType.None);
        expect(sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: 'drawing-b',
        })?.anchorType).toBe(SheetDrawingAnchorType.None);
    });

    it.each([true, false])('applies anchor changes with an existing sheet image focus (axis alignment: %s)', async (hasAxisAlignment) => {
        currentTestBed = createSheetsDrawingUiTestBed(undefined, [
            [IRenderManagerService, { useClass: TestRenderManagerService as never }],
            [IconManager],
            [ComponentManager],
        ]);
        currentTestBed.injector.createInstance(UniverDrawingUIPlugin, {}).onStarting();
        const drawingManagerService = currentTestBed.get(IDrawingManagerService);
        const sheetDrawingService = currentTestBed.get(ISheetDrawingService);
        const drawings = [
            createSheetDrawing(currentTestBed.unitId, currentTestBed.subUnitId, 'drawing-a', SheetDrawingAnchorType.None),
        ];
        if (!hasAxisAlignment) {
            Reflect.deleteProperty(drawings[0], 'axisAlignSheetTransform');
        }

        await currentTestBed.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: currentTestBed.unitId,
            drawings,
        });
        drawingManagerService.focusDrawing(drawings.map(({ unitId, subUnitId, drawingId }) => ({ unitId, subUnitId, drawingId })));

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <SheetDrawingPanel />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const resizeAndMoveOption = container.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0];

        await act(async () => {
            resizeAndMoveOption.click();
            await Promise.resolve();
        });

        expect(sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: 'drawing-a',
        })?.anchorType).toBe(SheetDrawingAnchorType.Both);
    });

    it('removes image controls when sheet drawing focus is cleared', async () => {
        currentTestBed = createSheetsDrawingUiTestBed(undefined, [
            [IRenderManagerService, { useClass: TestRenderManagerService as never }],
            [IconManager],
            [ComponentManager],
        ]);
        currentTestBed.injector.createInstance(UniverDrawingUIPlugin, {}).onStarting();
        const drawingManagerService = currentTestBed.get(IDrawingManagerService);
        const drawings = [
            createSheetDrawing(currentTestBed.unitId, currentTestBed.subUnitId, 'drawing-a', SheetDrawingAnchorType.Position),
        ];

        await currentTestBed.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: currentTestBed.unitId,
            drawings,
        });

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <SheetDrawingPanel />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        expect(container.firstElementChild).toBeNull();

        await act(async () => {
            drawingManagerService.focusDrawing(drawings.map(({ unitId, subUnitId, drawingId }) => ({ unitId, subUnitId, drawingId })));
            await Promise.resolve();
        });

        expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(3);

        await act(async () => {
            drawingManagerService.focusDrawing([]);
            await Promise.resolve();
        });

        expect(container.firstElementChild).toBeNull();
    });

    it.each([undefined, 0.4])('supports transparency preview, commit, undo, and redo (imported opacity: %s)', async (opacity) => {
        currentTestBed = createSheetsDrawingUiTestBed(undefined, [
            [IRenderManagerService, { useClass: TestRenderManagerService as never }],
            [IconManager],
            [ComponentManager],
        ]);
        currentTestBed.injector.createInstance(UniverDrawingUIPlugin, {}).onStarting();
        currentTestBed.commandService.registerCommand(PreviewSheetImageOpacityOperation);
        currentTestBed.get(LocaleService).load({ [LocaleType.EN_US]: sheetsDrawingUiEnUS });
        const drawingManagerService = currentTestBed.get(IDrawingManagerService);
        const sheetDrawingService = currentTestBed.get(ISheetDrawingService);
        const renderManagerService = currentTestBed.get(IRenderManagerService) as unknown as TestRenderManagerService;
        const drawing = createSheetDrawing(
            currentTestBed.unitId,
            currentTestBed.subUnitId,
            'drawing-opacity',
            SheetDrawingAnchorType.Position
        );
        if (opacity !== undefined) {
            (drawing as ISheetImage).opacity = opacity;
            Reflect.deleteProperty(drawing, 'axisAlignSheetTransform');
        }
        const initialTransparency = Math.round((1 - (opacity ?? 1)) * 100);

        await currentTestBed.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: currentTestBed.unitId,
            drawings: [drawing],
        });

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <SheetDrawingPanel />
                </RediContext.Provider>
            );
            drawingManagerService.focusDrawing([drawing]);
            await Promise.resolve();
        });

        const transparencyInput = container.querySelector<HTMLInputElement>('input[aria-label="Transparency"]');
        const transparencySlider = container.querySelector<HTMLButtonElement>('[role="slider"][aria-label="Transparency"]');
        expect(transparencyInput?.value).toBe(`${initialTransparency}%`);
        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe(String(initialTransparency));
        const headers = Array.from(container.querySelectorAll('header')).map((header) => header.textContent);
        expect(headers.indexOf('Transparency')).toBeLessThan(headers.indexOf('Anchor Properties'));
        const sliderTrack = container.querySelector<HTMLDivElement>('[data-u-comp="sheet-image-transparency-slider-track"]')!;
        Object.defineProperty(sliderTrack, 'getBoundingClientRect', {
            value: () => ({
                bottom: 6,
                height: 6,
                left: 0,
                right: 100,
                top: 0,
                width: 100,
                x: 0,
                y: 0,
                toJSON: () => ({}),
            }),
        });

        await act(async () => {
            sliderTrack.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 35 }));
            window.dispatchEvent(new MouseEvent('pointermove', { clientX: 65 }));
            await Promise.resolve();
        });

        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe('65');
        expect(renderManagerService.scene.image.opacity).toBe(1);
        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(opacity);

        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 60));
        });

        expect(renderManagerService.scene.image.opacity).toBe(0.35);
        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(opacity);

        await act(async () => {
            window.dispatchEvent(new MouseEvent('pointerup'));
            await Promise.resolve();
        });

        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(0.35);
        expect(transparencyInput?.value).toBe('65%');
        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe('65');

        let commandResult = false;
        await act(async () => {
            commandResult = await currentTestBed!.commandService.executeCommand(UndoCommand.id);
            await Promise.resolve();
        });
        expect(commandResult).toBe(true);
        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(opacity);
        expect(transparencyInput?.value).toBe(`${initialTransparency}%`);
        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe(String(initialTransparency));

        await act(async () => {
            commandResult = await currentTestBed!.commandService.executeCommand(RedoCommand.id);
            await Promise.resolve();
        });
        expect(commandResult).toBe(true);
        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(0.35);
        expect(transparencyInput?.value).toBe('65%');
        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe('65');

        const presetButton = transparencyInput?.parentElement?.parentElement?.querySelector<HTMLButtonElement>('button');
        await act(async () => {
            presetButton?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        const preset80 = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitemradio"]'))
            .find((item) => item.textContent?.trim() === '80%');
        expect(preset80).toBeDefined();

        await act(async () => {
            preset80!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await Promise.resolve();
        });
        expect((sheetDrawingService.getDrawingByParam({
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            drawingId: drawing.drawingId,
        }) as ISheetImage | undefined)?.opacity).toBe(0.2);
        expect(transparencyInput?.value).toBe('80%');
        expect(transparencySlider?.getAttribute('aria-valuenow')).toBe('80');
    });

    it.each([
        { label: 'desktop', createPlugin: (injector: ReturnType<typeof createSheetsDrawingUiTestBed>['injector']) => injector.createInstance(UniverDrawingUIPlugin, {}) },
        { label: 'mobile', createPlugin: (injector: ReturnType<typeof createSheetsDrawingUiTestBed>['injector']) => injector.createInstance(UniverDrawingMobileUIPlugin, {}) },
    ])('protects model and canvas when SetSheetDrawingCommand is rejected and blocks UI toggle when non-editable ($label)', async ({ createPlugin }) => {
        currentTestBed = createSheetsDrawingUiTestBed(undefined, [
            [IRenderManagerService, { useClass: TestRenderManagerService as never }],
            [IconManager],
            [ComponentManager],
        ]);
        const localeService = currentTestBed.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: { ...drawingUiEnUS, ...sheetsDrawingUiEnUS } });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const plugin = createPlugin(currentTestBed.injector);
        plugin.onStarting();

        const drawingManagerService = currentTestBed.get(IDrawingManagerService) as DrawingManagerService;
        const sheetDrawingService = currentTestBed.get(ISheetDrawingService);
        const renderManagerService = currentTestBed.get(IRenderManagerService) as unknown as TestRenderManagerService;
        const drawing = createSheetDrawing(currentTestBed.unitId, currentTestBed.subUnitId, 'drawing-ro', SheetDrawingAnchorType.Position);
        const search = { unitId: drawing.unitId, subUnitId: drawing.subUnitId, drawingId: drawing.drawingId };

        await currentTestBed.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: currentTestBed.unitId,
            drawings: [drawing],
        });

        const sub = drawingManagerService.featurePluginUpdate$.subscribe((params) => {
            currentTestBed!.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
                unitId: currentTestBed!.unitId,
                drawings: params,
            });
        });

        const blockDisposable = drawingManagerService.registerCommandCheck(() => false);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        try {
            await act(async () => {
                drawingManagerService.focusDrawing([search]);
                root!.render(
                    <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                        <SheetDrawingPanel />
                    </RediContext.Provider>
                );
                await Promise.resolve();
            });

            const lockInput = container.querySelector<HTMLInputElement>('[data-u-comp="checkbox"] input')!;
            expect(lockInput).not.toBeNull();
            expect(lockInput.checked).toBe(true);

            // Non-editable manager blocks checkbox toggle before emitting updates.
            drawingManagerService.setDrawingEditable(false);
            await act(async () => {
                lockInput.click();
                await Promise.resolve();
            });
            expect(lockInput.checked).toBe(true);
            expect(sheetDrawingService.getDrawingByParam(search)?.locks?.noChangeAspect).toBeUndefined();
            expect(renderManagerService.scene.image.transformerConfig?.keepRatio).toBeUndefined();
            drawingManagerService.setDrawingEditable(true);

            // Permission denied: SetSheetDrawingCommand rejects mutation so model and canvas stay untouched.
            await act(async () => {
                lockInput.click();
                await Promise.resolve();
            });
            expect(sheetDrawingService.getDrawingByParam(search)?.locks?.noChangeAspect).toBeUndefined();
            expect(renderManagerService.scene.image.transformerConfig?.keepRatio).toBeUndefined();

            expect(lockInput.checked).toBe(true);

            blockDisposable.dispose();
            // The next permitted edit must use the committed ratio without refocusing the drawing.
            const widthInput = container.querySelector<HTMLInputElement>('[data-u-comp="input"] input')!;
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(widthInput, '150');
                widthInput.dispatchEvent(new Event('input', { bubbles: true }));
            });
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 350));
            });
            expect(sheetDrawingService.getDrawingByParam(search)?.transform).toMatchObject({ width: 150, height: 120 });

            await act(async () => {
                lockInput.click();
                await Promise.resolve();
            });
            expect(sheetDrawingService.getDrawingByParam(search)?.locks?.noChangeAspect).toBe(false);
            expect(lockInput.checked).toBe(false);

            await act(async () => {
                expect(await currentTestBed!.commandService.executeCommand(UndoCommand.id)).toBe(true);
                await Promise.resolve();
            });
            expect(sheetDrawingService.getDrawingByParam(search)?.locks).toBeUndefined();
            expect(lockInput.checked).toBe(true);
        } finally {
            sub.unsubscribe();
            blockDisposable.dispose();
        }
    });
});
