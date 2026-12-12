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

import type { IDrawingParam } from '@univerjs/core';
import type { Root } from 'react-dom/client';
import { DrawingTypeEnum, LocaleService, LocaleType, Univer } from '@univerjs/core';
import { DrawingManagerService, getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDrawingDefaultKeepRatio, syncDrawingKeepRatio } from '../../../common/drawing-keep-ratio';
import enUS from '../../../locale/en-US';
import { DrawingTransform } from '../DrawingTransform';
import { MobileDrawingTransform } from '../MobileDrawingControls';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class MockTransformer {
    readonly changeStart$ = new Subject<{ objects: Map<string, unknown> }>();
    readonly changing$ = new Subject<{ objects: Map<string, unknown> }>();
    readonly changeEnd$ = new Subject<{ objects: Map<string, unknown> }>();
    keepRatio = true;

    refreshControls() {
        return {
            changeNotification: () => undefined,
        };
    }
}

class MockScene {
    ancestorLeft = 0;
    ancestorTop = 0;
    readonly transformer = new MockTransformer();
    readonly objects = new Map<string, { transformerConfig?: { keepRatio?: boolean } }>();

    getEngine() {
        return {
            activeScene: {
                width: 500,
                height: 400,
            },
        };
    }

    getObject(key: string) {
        return this.objects.get(key);
    }

    getTransformerByCreate() {
        return this.transformer;
    }
}

class MultiUnitRenderManagerService {
    readonly scenes = new Map<string, MockScene>();

    getOrCreateScene(unitId: string): MockScene {
        let scene = this.scenes.get(unitId);
        if (!scene) {
            scene = new MockScene();
            this.scenes.set(unitId, scene);
        }
        return scene;
    }

    getRenderUnitById(unitId: string) {
        const scene = this.scenes.get(unitId);
        return scene ? { scene } : undefined;
    }
}

function createDrawing(unitId: string, subUnitId: string, drawingId: string, overrides: Partial<IDrawingParam> = {}): IDrawingParam {
    return {
        unitId,
        subUnitId,
        drawingId,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        transform: {
            left: 10,
            top: 20,
            width: 100,
            height: 50,
            angle: 0,
        },
        ...overrides,
    };
}

function getLockRatioInput(container: HTMLElement): HTMLInputElement {
    return container.querySelector<HTMLInputElement>('[data-u-comp="checkbox"] input')!;
}

function getNumberInput(container: HTMLElement, index: number): HTMLInputElement {
    return container.querySelectorAll<HTMLInputElement>('[data-u-comp="input"] input')[index];
}

function setInputValue(input: HTMLInputElement, value: string) {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        valueSetter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

async function waitForDebounce() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 350));
    });
}

describe.each([
    { label: 'Desktop DrawingTransform', Component: DrawingTransform },
    { label: 'Mobile MobileDrawingTransform', Component: MobileDrawingTransform },
])('useDrawingLockRatio ($label)', ({ Component }) => {
    let univer: Univer;
    let drawingManagerService: DrawingManagerService;
    let renderManagerService: MultiUnitRenderManagerService;
    let root: Root | undefined;
    let container: HTMLElement | undefined;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
        injector.add([IRenderManagerService, { useClass: MultiUnitRenderManagerService as never }]);

        drawingManagerService = injector.get(IDrawingManagerService) as DrawingManagerService;
        renderManagerService = injector.get(IRenderManagerService) as unknown as MultiUnitRenderManagerService;
    });

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
            root = undefined;
        }
        container?.remove();
        container = undefined;
        univer.dispose();
    });

    function renderPanel(drawing: IDrawingParam) {
        if (!container) {
            container = document.createElement('div');
            document.body.appendChild(container);
            root = createRoot(container);
        }
        act(() => {
            root!.render(
                <RediContext.Provider value={{ injector: univer.__getInjector() }}>
                    <Component transformShow drawings={[drawing]} />
                </RediContext.Provider>
            );
        });
        return container!;
    }

    it('inherits a free scene ratio for numeric edits and when undo arrives before the canvas refresh', async () => {
        const scene = renderManagerService.getOrCreateScene('unit-1');
        scene.transformer.keepRatio = false;
        const image = createDrawing('unit-1', 'sheet-1', 'img-1');
        const imageObject = { transformerConfig: {} };
        scene.objects.set(getDrawingShapeKeyByDrawingSearch(image), imageObject);
        drawingManagerService.registerDrawingData('unit-1', {
            'sheet-1': { data: { 'img-1': image }, order: ['img-1'] },
        });
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((batch) => updates.push(batch));

        const el = renderPanel(image);
        expect(getLockRatioInput(el).checked).toBe(false);
        setInputValue(getNumberInput(el, 0), '150');
        await waitForDebounce();
        expect(updates[0][0].transform).toEqual({ width: 150 });

        const locked = { ...image, locks: { noChangeAspect: true } };
        syncDrawingKeepRatio(imageObject as never, locked);
        const op = drawingManagerService.getBatchUpdateOp([locked]);
        act(() => {
            drawingManagerService.applyJson1(op.unitId, op.subUnitId, op.redo);
            drawingManagerService.updateNotification(op.objects);
        });
        expect(getLockRatioInput(el).checked).toBe(true);
        act(() => {
            drawingManagerService.applyJson1(op.unitId, op.subUnitId, op.undo);
            drawingManagerService.updateNotification(op.objects);
        });
        expect(getLockRatioInput(el).checked).toBe(false);
    });

    it('resolves host default keepRatio across unit switches without stale scene closures', () => {
        const scene1 = renderManagerService.getOrCreateScene('unit-1');
        const scene2 = renderManagerService.getOrCreateScene('unit-2');

        const image1 = createDrawing('unit-1', 'sheet-1', 'img-1');
        const chart2 = createDrawing('unit-2', 'sheet-2', 'chart-2', {
            drawingType: DrawingTypeEnum.DRAWING_CHART,
        });

        scene1.objects.set(getDrawingShapeKeyByDrawingSearch(image1), { transformerConfig: { keepRatio: true } });
        scene2.objects.set(getDrawingShapeKeyByDrawingSearch(chart2), { transformerConfig: { keepRatio: false } });

        drawingManagerService.registerDrawingData('unit-1', {
            'sheet-1': { data: { 'img-1': image1 }, order: ['img-1'] },
        });
        drawingManagerService.registerDrawingData('unit-2', {
            'sheet-2': { data: { 'chart-2': chart2 }, order: ['chart-2'] },
        });

        const el = renderPanel(image1);
        expect(getLockRatioInput(el).checked).toBe(true);

        // Switching focus directly to another unit must read scene2, not stale scene1.
        act(() => {
            drawingManagerService.focusDrawing([{ unitId: 'unit-2', subUnitId: 'sheet-2', drawingId: 'chart-2' }]);
        });
        renderPanel(chart2);
        expect(getLockRatioInput(el).checked).toBe(false);
    });

    it('resyncs lockRatio when drawings prop changes without a subsequent focus$ emission', () => {
        const scene = renderManagerService.getOrCreateScene('unit-1');
        const image = createDrawing('unit-1', 'sheet-1', 'img-1', { locks: { noChangeAspect: true } });
        const chart = createDrawing('unit-1', 'sheet-1', 'chart-1', {
            drawingType: DrawingTypeEnum.DRAWING_CHART,
            locks: { noChangeAspect: false },
        });
        scene.objects.set(getDrawingShapeKeyByDrawingSearch(image), { transformerConfig: { keepRatio: true } });
        scene.objects.set(getDrawingShapeKeyByDrawingSearch(chart), { transformerConfig: { keepRatio: false } });

        const el = renderPanel(image);
        expect(getLockRatioInput(el).checked).toBe(true);

        renderPanel(chart);
        expect(getLockRatioInput(el).checked).toBe(false);
    });

    it('preserves sibling locks, resizes freely after unlock, syncs focus$/update$, and keeps local toggles for non-persisting hosts', async () => {
        const scene = renderManagerService.getOrCreateScene('unit-1');
        const image = createDrawing('unit-1', 'sheet-1', 'img-1', {
            locks: { noMove: true, noChangeAspect: true },
        });
        const chart = createDrawing('unit-1', 'sheet-1', 'chart-1', {
            drawingType: DrawingTypeEnum.DRAWING_CHART,
            transform: { left: 10, top: 20, width: 200, height: 100, angle: 0 },
        });
        const chartObj = { transformerConfig: { keepRatio: false } };
        setDrawingDefaultKeepRatio(chartObj as never, false);
        scene.objects.set(getDrawingShapeKeyByDrawingSearch(image), { transformerConfig: { keepRatio: true } });
        scene.objects.set(getDrawingShapeKeyByDrawingSearch(chart), chartObj);

        drawingManagerService.registerDrawingData('unit-1', {
            'sheet-1': {
                data: { 'img-1': image, 'chart-1': chart },
                order: ['img-1', 'chart-1'],
            },
        });

        let allowCommit = true;
        const updates: IDrawingParam[][] = [];
        drawingManagerService.featurePluginUpdate$.subscribe((batch) => {
            updates.push(batch);
            if (!allowCommit) {
                return;
            }
            const op = drawingManagerService.getBatchUpdateOp(batch);
            drawingManagerService.applyJson1(op.unitId, op.subUnitId, op.redo);
            drawingManagerService.updateNotification(op.objects);
        });

        const el = renderPanel(image);
        expect(getLockRatioInput(el).checked).toBe(true);

        // 1. Committed toggle preserves sibling lock noMove and does not mutate shared transformer.keepRatio.
        act(() => {
            getLockRatioInput(el).click();
        });
        expect(getLockRatioInput(el).checked).toBe(false);
        expect(scene.transformer.keepRatio).toBe(true);
        expect(updates[0]).toEqual([{
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            drawingId: 'img-1',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            locks: { noMove: true, noChangeAspect: false },
        }]);
        updates.length = 0;

        // 2. Width edit while unlocked only updates width.
        setInputValue(getNumberInput(el, 0), '150');
        await waitForDebounce();
        expect(updates[0][0].transform).toEqual({ width: 150 });
        updates.length = 0;

        // 3. Unrelated update$ is ignored; non-persisting hosts (e.g. Docs shape panel) keep toggled local lock so width/height update together.
        act(() => {
            drawingManagerService.updateNotification([{ unitId: 'unit-1', subUnitId: 'sheet-1', drawingId: 'chart-1' }]);
        });
        expect(getLockRatioInput(el).checked).toBe(false);

        allowCommit = false;
        act(() => {
            getLockRatioInput(el).click();
        });
        expect(getLockRatioInput(el).checked).toBe(true);
        updates.length = 0;

        setInputValue(getNumberInput(el, 0), '300');
        await waitForDebounce();
        expect(updates[0][0].transform).toEqual({ width: 300, height: 100 });
        updates.length = 0;

        act(() => {
            getLockRatioInput(el).click();
        });
        expect(getLockRatioInput(el).checked).toBe(false);
        allowCommit = true;
        updates.length = 0;

        // 4. Non-editable drawing manager blocks emitting lock updates entirely.
        drawingManagerService.setDrawingEditable(false);
        act(() => {
            getLockRatioInput(el).click();
        });
        expect(updates).toEqual([]);
        expect(getLockRatioInput(el).checked).toBe(false);
        drawingManagerService.setDrawingEditable(true);

        // 5. Multi-select focus$ is ignored; single focus$ to chart picks up host keepRatio=false and recovers after undo.
        act(() => {
            drawingManagerService.focusDrawing([
                { unitId: 'unit-1', subUnitId: 'sheet-1', drawingId: 'img-1' },
                { unitId: 'unit-1', subUnitId: 'sheet-1', drawingId: 'chart-1' },
            ]);
        });
        expect(getLockRatioInput(el).checked).toBe(false);

        act(() => {
            drawingManagerService.focusDrawing([{ unitId: 'unit-1', subUnitId: 'sheet-1', drawingId: 'chart-1' }]);
        });
        renderPanel(chart);
        expect(getLockRatioInput(el).checked).toBe(false);

        setInputValue(getNumberInput(el, 0), '300');
        await waitForDebounce();
        expect(updates[0][0].transform).toEqual({ width: 300 });

        const lockedChart = { ...chart, locks: { noChangeAspect: true } };
        syncDrawingKeepRatio(chartObj as never, lockedChart);
        drawingManagerService.registerDrawingData('unit-1', {
            'sheet-1': { data: { 'img-1': image, 'chart-1': lockedChart }, order: ['img-1', 'chart-1'] },
        });
        act(() => {
            drawingManagerService.updateNotification([lockedChart]);
        });
        expect(getLockRatioInput(el).checked).toBe(true);

        // Undo in model before canvas sync still recovers host default=false.
        drawingManagerService.registerDrawingData('unit-1', {
            'sheet-1': { data: { 'img-1': image, 'chart-1': chart }, order: ['img-1', 'chart-1'] },
        });
        act(() => {
            drawingManagerService.updateNotification([chart]);
        });
        expect(getLockRatioInput(el).checked).toBe(false);
    });
});
