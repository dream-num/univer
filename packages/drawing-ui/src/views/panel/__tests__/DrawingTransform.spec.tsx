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

import type { IDrawingParam, Univer } from '@univerjs/core';
import type { DrawingManagerService } from '@univerjs/drawing';
import type { Root } from 'react-dom/client';
import { DrawingTypeEnum, FOCUSING_PANEL_EDITOR, IContextService } from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch } from '@univerjs/drawing';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DrawingTransform } from '../DrawingTransform';
import {
    createDrawing,
    createDrawingTransformTestBed,
    expectWidthFocusHandoff,
    getNumberInput,
    subUnitId,
    unitId,
} from './drawing-transform-test-bed';

function renderWithRediContext(injector: ReturnType<Univer['__getInjector']>, drawing: IDrawingParam) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                <DrawingTransform transformShow drawings={[drawing]} />
            </RediContext.Provider>
        );
    });

    return { container, root };
}

function getLockRatioInput(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>('[data-u-comp="checkbox"] input')!;
}

function setInputValue(input: HTMLInputElement, value: string) {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    valueSetter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function inputNumberValue(container: HTMLElement, index: number) {
    return Number(getNumberInput(container, index).value);
}

async function waitForDebouncedInput() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
    });
}

describe('DrawingTransform behavior', () => {
    let univer: Univer;
    let drawingManagerService: DrawingManagerService;
    let renderManagerService: ReturnType<typeof createDrawingTransformTestBed>['renderManagerService'];
    let root: Root | undefined;
    let container: HTMLElement | undefined;

    beforeEach(() => {
        ({ univer, drawingManagerService, renderManagerService } = createDrawingTransformTestBed());
    });

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
        }
        container?.remove();
        root = undefined;
        container = undefined;
        univer.dispose();
    });

    it('resizes the focused drawing proportionally while aspect ratio is locked', async () => {
        const drawing = createDrawing('image-1');
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((update) => updates.push(update));

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        setInputValue(getNumberInput(container, 0), '120');
        await waitForDebouncedInput();

        expect(updates).toEqual([[
            {
                unitId,
                subUnitId,
                drawingId: 'image-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                transform: {
                    width: 120,
                    height: 60,
                },
            },
        ]]);
        expect(renderManagerService.transformer.refreshCount).toBe(1);
        expect(renderManagerService.transformer.notificationCount).toBe(1);
    });

    it('resizes only the edited dimension after aspect ratio is unlocked', async () => {
        const drawing = createDrawing('image-1');
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((update) => updates.push(update));

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        act(() => {
            getLockRatioInput(container!).click();
        });

        expect(renderManagerService.transformer.keepRatio).toBe(true);
        expect(updates).toEqual([[
            {
                unitId,
                subUnitId,
                drawingId: 'image-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                locks: {
                    noChangeAspect: false,
                },
            },
        ]]);
        updates.length = 0;

        setInputValue(getNumberInput(container, 0), '120');
        await waitForDebouncedInput();

        expect(updates).toEqual([[
            {
                unitId,
                subUnitId,
                drawingId: 'image-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                transform: {
                    width: 120,
                },
            },
        ]]);
        expect(renderManagerService.transformer.refreshCount).toBe(1);
        expect(renderManagerService.transformer.notificationCount).toBe(1);
    });

    it('restores the persisted aspect ratio lock without changing the shared transformer', () => {
        const drawing = {
            ...createDrawing('image-1'),
            locks: {
                noChangeAspect: false,
            },
        };
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((update) => updates.push(update));

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        expect(getLockRatioInput(container).checked).toBe(false);
        expect(renderManagerService.transformer.keepRatio).toBe(true);

        act(() => {
            getLockRatioInput(container!).click();
        });
        expect(updates).toEqual([[
            expect.objectContaining({
                unitId,
                subUnitId,
                drawingId: 'image-1',
                locks: {
                    noChangeAspect: true,
                },
            }),
        ]]);
    });

    it('applies collaborative aspect ratio lock updates to the panel without changing the shared transformer', () => {
        const drawing = {
            ...createDrawing('image-1'),
            locks: {
                noChangeAspect: false,
            },
        };
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    [drawing.drawingId]: drawing,
                },
                order: [drawing.drawingId],
            },
        });
        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;
        renderManagerService.transformer.keepRatio = false;

        const update = drawingManagerService.getBatchUpdateOp([{
            ...drawing,
            locks: {
                noChangeAspect: true,
            },
        }]);
        act(() => {
            drawingManagerService.applyJson1(unitId, subUnitId, update.redo);
            drawingManagerService.updateNotification(update.objects);
        });

        expect(getLockRatioInput(container).checked).toBe(true);
        expect(renderManagerService.transformer.keepRatio).toBe(false);
    });

    it('emits the requested rotation for the focused drawing', () => {
        const drawing = createDrawing('image-1');
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((update) => updates.push(update));

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        act(() => {
            setInputValue(getNumberInput(container!, 4), '45');
        });

        expect(updates).toEqual([[
            {
                unitId,
                subUnitId,
                drawingId: 'image-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                transform: {
                    angle: 45,
                },
            },
        ]]);
        expect(renderManagerService.transformer.refreshCount).toBe(1);
        expect(renderManagerService.transformer.notificationCount).toBe(1);
    });

    it('disables rotation input for chart drawings', () => {
        const drawing = {
            ...createDrawing('chart-1'),
            drawingType: DrawingTypeEnum.DRAWING_CHART,
        };

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        expect(getNumberInput(container, 4).disabled).toBe(true);
    });

    it('disables rotation input for groups containing chart drawings', () => {
        const group = {
            ...createDrawing('group-1'),
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
        };
        const chart = {
            ...createDrawing('chart-child'),
            drawingType: DrawingTypeEnum.DRAWING_CHART,
            groupId: 'group-1',
        };
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    [group.drawingId]: group,
                    [chart.drawingId]: chart,
                },
                order: [group.drawingId, chart.drawingId],
            },
        });

        const rendered = renderWithRediContext(univer.__getInjector(), group);
        root = rendered.root;
        container = rendered.container;

        expect(getNumberInput(container, 4).disabled).toBe(true);
    });

    it('clamps negative position inputs to the canvas origin', async () => {
        const drawing = createDrawing('image-1');
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((update) => updates.push(update));

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        act(() => {
            setInputValue(getNumberInput(container!, 2), '-30');
        });
        await waitForDebouncedInput();
        act(() => {
            setInputValue(getNumberInput(container!, 3), '-40');
        });
        await waitForDebouncedInput();

        expect(updates).toHaveLength(2);
        expect(updates[0][0]).toMatchObject({
            unitId,
            subUnitId,
            drawingId: 'image-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: {
                left: expect.closeTo(0),
            },
        });
        expect(updates[1][0]).toMatchObject({
            unitId,
            subUnitId,
            drawingId: 'image-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            transform: {
                top: expect.closeTo(0),
            },
        });
    });

    it('syncs transform fields from canvas transformer updates', () => {
        const drawing = createDrawing('image-1');
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    [drawing.drawingId]: drawing,
                },
                order: [drawing.drawingId],
            },
        });

        const rendered = renderWithRediContext(univer.__getInjector(), drawing);
        root = rendered.root;
        container = rendered.container;

        const oKey = getDrawingShapeKeyByDrawingSearch({
            unitId,
            subUnitId,
            drawingId: drawing.drawingId,
        });

        act(() => {
            renderManagerService.transformer.changeEnd$.next({
                objects: new Map([[
                    oKey,
                    {
                        oKey,
                        left: 44,
                        top: 66,
                        width: 180,
                        height: 90,
                        angle: 15,
                    },
                ]]),
            });
        });

        expect(inputNumberValue(container, 0)).toBe(180);
        expect(inputNumberValue(container, 1)).toBe(90);
        expect(inputNumberValue(container, 2)).toBe(44);
        expect(inputNumberValue(container, 3)).toBe(66);
        expect(inputNumberValue(container, 4)).toBe(15);
    });

    it('tracks FOCUSING_PANEL_EDITOR on focus, blur, hide, and unmount without clobbering external focus', () => {
        const drawing = createDrawing('image-focus');
        const injector = univer.__getInjector();
        const contextService = injector.get(IContextService);
        const rendered = renderWithRediContext(injector, drawing);
        root = rendered.root;
        container = rendered.container;

        act(() => {
            getNumberInput(container!, 0).focus();
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(true);

        act(() => {
            getNumberInput(container!, 0).blur();
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(false);

        act(() => {
            getNumberInput(container!, 0).focus();
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(true);

        act(() => {
            root!.render(
                <RediContext.Provider value={{ injector }}>
                    <DrawingTransform transformShow={false} drawings={[drawing]} />
                </RediContext.Provider>
            );
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(false);

        contextService.setContextValue(FOCUSING_PANEL_EDITOR, true);
        act(() => {
            root!.unmount();
        });
        root = undefined;
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(true);
    });

    it.each([false, true])('protects the drawing until the new width field blurs (StrictMode %s)', (strict) => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        expectWidthFocusHandoff(DrawingTransform, univer, root, container, strict);
    });
});
