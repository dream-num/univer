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

import { createIdentifier, Injector, WithNew } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeviceType, PointerInput } from '../basics/i-events';
import { Vector2 } from '../basics/vector2';
import { Engine } from '../engine';
import { Group } from '../group';
import { Scene } from '../scene';
import { Transformer } from '../scene.transformer';
import { DumbCanvasColorService, ICanvasColorService } from '../services/canvas-color.service';
import { Control } from '../shape/control';
import { Line } from '../shape/line';
import { Rect } from '../shape/rect';
import { ScrollBar } from '../shape/scroll-bar';
import { Viewport } from '../viewport';
import { setupRenderTestEnv } from './render-test-utils';

function createPointerEvent(type: string, offsetX: number, offsetY: number) {
    const event = Object.assign(new PointerEvent(type, {
        bubbles: true,
        button: 0,
        clientX: offsetX,
        clientY: offsetY,
        pointerId: 1,
        pointerType: 'touch',
    }), {
        currentState: null,
        deviceType: DeviceType.Touch,
        inputIndex: PointerInput.LeftClick,
        previousState: null,
    });
    Object.defineProperties(event, {
        offsetX: { value: offsetX },
        offsetY: { value: offsetY },
    });
    return event;
}

let injector: Injector;

function getRenderObject<T, TArgs extends unknown[]>(ctor: new (...args: TArgs) => T, ...args: TArgs): T {
    const instance = createIdentifier<{ object: T }>('RenderTestObject');
    const scope = injector.createChild([
        [ctor, { useFactory: function createRenderInstance() {
            return injector.createInstance<TArgs, [], T>(ctor, ...args);
        } }],
        [instance, {
            // Render objects keep their existing scene or test owner.
            deps: [[WithNew, ctor]],
            useFactory: function exposeRenderObject(object: T) {
                return { object };
            },
        }],
    ]);
    try {
        return scope.get(instance).object;
    } finally {
        scope.dispose();
    }
}

function createTransformerFixture() {
    const engine = getRenderObject(Engine, 'transformer', { elementWidth: 500, elementHeight: 400, dpr: 1 });
    const scene = getRenderObject(Scene, 'transformer', engine, { width: 500, height: 400 });
    const viewport = getRenderObject(Viewport, 'main', scene, { left: 0, top: 0, width: 500, height: 400 });
    const rect = getRenderObject(Rect, 'rect-main', { left: 10, top: 10, width: 100, height: 60 });
    scene.addObject(rect);
    return { engine, scene, rect, viewport };
}

describe('Transformer', () => {
    let env: ReturnType<typeof setupRenderTestEnv>;

    beforeEach(() => {
        env = setupRenderTestEnv();
        injector = new Injector([[ICanvasColorService, { useClass: DumbCanvasColorService }]]);
    });

    afterEach(() => {
        injector.dispose();
        env.restore();
    });

    it.each([0.35, 1, 2])('keeps resize and rotation touch targets in screen pixels at scale %s', (scale) => {
        const engine = getRenderObject(Engine, 'touch-controls-engine', { elementWidth: 1600, elementHeight: 1600, dpr: 1 });
        const scene = getRenderObject(Scene, 'touch-controls-scene', engine);
        const viewport = getRenderObject(Viewport, 'touch-controls-viewport', scene, { left: 0, top: 0, width: 1600, height: 1600 });
        scene.scale(scale, scale);
        const rect = getRenderObject(Rect, 'touch-object', { left: 200, top: 200, width: 400, height: 300 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateEnabled: true });
        try {
            transformer.setSelectedControl(rect);
            for (const key of ['ResizeRB', 'Rotate__']) {
                const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes(key));
                if (!(anchor instanceof Control)) {
                    throw new TypeError(`Missing ${key} control`);
                }
                const artwork = anchor.getState();
                const center = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
                const point = new Vector2(center.x * scale + 20, center.y * scale);
                expect(scene.pick(point, DeviceType.Touch)).toBe(anchor);
                expect(scene.pick(point, DeviceType.Mouse)).not.toBe(anchor);
                expect(anchor.getState()).toEqual(artwork);
            }
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([
        { left: 120, top: 30, angle: 0, scale: 1 },
        { left: 120, top: 66, angle: 0, scale: 1 },
        { left: 120, top: 290, angle: 180, scale: 1 },
        { left: 20, top: 160, angle: 90, scale: 1 },
        { left: 340, top: 180, angle: 270, scale: 1 },
        { left: 120, top: 20, angle: 30, scale: 0.5 },
        { left: 40, top: 20, angle: 15, scale: 2 },
        { left: -80, top: -60, angle: 0, scale: 1 },
    ])('keeps rotation visible and clickable near viewport edges: %j', ({ left, top, angle, scale }) => {
        const engine = getRenderObject(Engine, 'rotation-edge', { elementWidth: 500, elementHeight: 400, dpr: 1 });
        const scene = getRenderObject(Scene, 'rotation-edge', engine);
        const viewport = getRenderObject(Viewport, 'main', scene, { left: 40, top: 20, width: 460, height: 380 });
        scene.scale(scale, scale);
        const rect = getRenderObject(Rect, 'edge-object', { left, top, width: 200, height: 120, angle });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateAnchorPosition: 'top' });
        try {
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('Rotate__'))!;
            const center = viewport.getAbsoluteVector(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2)));
            expect(anchor.visible).toBe(true);
            expect(center.x - 22).toBeGreaterThanOrEqual(viewport.left + 7.9);
            expect(center.y - 22).toBeGreaterThanOrEqual(viewport.top + 7.9);
            expect(center.x + 22).toBeLessThanOrEqual(viewport.left + viewport.width! - 7.9);
            expect(center.y + 22).toBeLessThanOrEqual(viewport.top + viewport.height! - 7.9);
            expect(scene.pick(center, DeviceType.Mouse)).toBe(anchor);
            expect(transformer.isPointOnControl(rect.oKey, center)).toBe(true);
            expect(scene.pick(center, DeviceType.Touch)).toBe(anchor);
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([50, 200])('keeps the handle usable in the pane showing most of a frozen selection at x=%s', (left) => {
        const engine = getRenderObject(Engine, 'frozen', { elementWidth: 600, elementHeight: 400, dpr: 1 });
        const scene = getRenderObject(Scene, 'frozen', engine, { width: 1000, height: 1000 });
        const frozen = getRenderObject(Viewport, 'frozen', scene, { left: 40, top: 30, width: 200, height: 370 });
        const main = getRenderObject(Viewport, 'main', scene, { left: 240, top: 30, width: 360, height: 370 });
        const rect = getRenderObject(Rect, 'frozen-object', { left, top: 35, width: 200, height: 100 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateAnchorPosition: 'top' });
        try {
            transformer.setSelectedControl(rect);
            const viewport = left === 50 ? frozen : main;
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('Rotate__'))!;
            const point = viewport.getAbsoluteVector(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2)));
            expect(point.x - 22).toBeGreaterThanOrEqual(viewport.left + 8);
            expect(point.x + 22).toBeLessThanOrEqual(viewport.left + viewport.width! - 8);
            expect(point.y - 22).toBeGreaterThanOrEqual(viewport.top + 8);
            expect(transformer.isPointOnControl(rect.oKey, point, DeviceType.Touch)).toBe(true);
            if (left === 50) {
                main.updateScrollVal({ viewportScrollY: 200 });
                const clipped = main.getAbsoluteVector(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2)));
                expect(clipped.y).toBeLessThan(0);
                expect(transformer.isPointOnControl(rect.oKey, clipped)).toBe(false);
            }
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('repositions after scrolling and zooming without changing the object or keeping the scene dirty', () => {
        const engine = getRenderObject(Engine, 'rotation-scroll', { elementWidth: 500, elementHeight: 400, dpr: 1 });
        const scene = getRenderObject(Scene, 'rotation-scroll', engine, { width: 1000, height: 1000 });
        const viewport = getRenderObject(Viewport, 'main', scene, { left: 40, top: 20, width: 460, height: 380 });
        const scrollbar = getRenderObject(ScrollBar, viewport);
        const rect = getRenderObject(Rect, 'object', { left: 120, top: 200, width: 200, height: 120 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateAnchorPosition: 'top', rotateIconEnabled: true });
        try {
            transformer.setSelectedControl(rect);
            const initial = rect.getState();
            viewport.scrollToViewportPos({ viewportScrollY: 190 });
            for (const scale of [1, 1.5, 0.75]) {
                scene.scale(scale, scale);
                scene.render();
                const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('Rotate__') && object instanceof Control)!;
                const icon = (anchor.ancestorGroup as Group).getObjects().find((object) => object.oKey.includes('Rotate___ICON'))!;
                const center = viewport.getAbsoluteVector(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2)));
                expect(center.y - 22).toBeGreaterThanOrEqual(viewport.top + 7.9);
                expect(center.y + 22).toBeLessThanOrEqual(viewport.top + viewport.height! - scrollbar.totalSize - 7.9);
                expect(scene.pick(center, DeviceType.Touch)).toBe(anchor);
                const iconCenter = viewport.getAbsoluteVector(icon.ancestorTransform.applyPoint(new Vector2(icon.width / 2, icon.height / 2)));
                expect(iconCenter.x).toBeCloseTo(center.x);
                expect(iconCenter.y).toBeCloseTo(center.y);
                expect(rect.getState()).toEqual(initial);
                expect(scene.isDirty()).toBe(false);
            }
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([1, 2])('rotates from a relocated handle without jumping at scale %s', (scale) => {
        const engine = getRenderObject(Engine, 'rotation-gesture', { elementWidth: 500, elementHeight: 400, dpr: 1 });
        const scene = getRenderObject(Scene, 'rotation-gesture', engine, { width: 500, height: 400 });
        const viewport = getRenderObject(Viewport, 'main', scene, { left: 0, top: 0, width: 500, height: 400 });
        scene.scale(scale, scale);
        const rect = getRenderObject(Rect, 'object', { left: 80, top: 10, width: 100, height: 60 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateAnchorPosition: 'top' });
        try {
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('Rotate__'))!;
            const point = viewport.getAbsoluteVector(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2)));
            const center = new Vector2((rect.left + rect.width / 2) * scale, (rect.top + rect.height / 2) * scale);
            expect(point.y).toBeGreaterThan(rect.top + rect.height);
            anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', point.x, point.y));
            expect(rect.angle).toBe(0);
            const end = new Vector2(center.x - (point.y - center.y), center.y + point.x - center.x);
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', end.x, end.y));
            expect(rect.angle).toBeCloseTo(90);
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', end.x, end.y));
            expect((rect.left + rect.width / 2) * scale).toBe(center.x);
            expect((rect.top + rect.height / 2) * scale).toBe(center.y);
            const relocated = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('Rotate__'))!;
            const finalPoint = viewport.getAbsoluteVector(relocated.ancestorTransform.applyPoint(new Vector2(relocated.width / 2, relocated.height / 2)));
            expect(transformer.isPointOnControl(rect.oKey, finalPoint)).toBe(true);
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('supports bottom rotate control without a connector line', () => {
        const { engine, scene } = createTransformerFixture();
        engine.setActiveScene(scene.sceneKey);

        const rect = scene.getObject('rect-main') as Rect;
        rect.transformerConfig = {
            rotateAnchorPosition: 'bottom',
            rotateLineEnabled: false,
            rotateIconEnabled: true,
        };
        const transformer = getRenderObject(Transformer, scene, {
            rotateEnabled: true,
            resizeEnabled: true,
            borderEnabled: true,
        });

        transformer.setSelectedControl(rect);
        const control = scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
        const controlObjects = control.getObjects();

        expect(controlObjects.some((o) => o.visible && o.oKey.includes('__SpreadsheetTransformerRotateLine__'))).toBe(false);
        expect(controlObjects.some((o) => o.oKey.includes('_ICON_'))).toBe(true);

        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it('renders controls from resolved display geometry without changing the selected object', () => {
        const { engine, scene } = createTransformerFixture();
        engine.setActiveScene(scene.sceneKey);

        const rect = scene.getObject('rect-main');
        if (!(rect instanceof Rect)) {
            throw new TypeError('Fixture should contain the main rectangle');
        }
        rect.transformerConfig = {
            keepRatio: false,
            controlStateResolver: (object) => ({
                ...object.getState(),
                left: object.left - 8,
                top: object.top - 6,
                width: object.width + 24,
                height: object.height + 18,
            }),
        };
        const transformer = getRenderObject(Transformer, scene);

        transformer.setSelectedControl(rect);
        const control = scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`);
        if (!(control instanceof Group)) {
            throw new TypeError('Transformer should create a control group');
        }

        expect(control.getState()).toEqual(expect.objectContaining({
            left: 2,
            top: 4,
            width: 124,
            height: 78,
        }));
        expect(rect.getState()).toEqual(expect.objectContaining({
            left: 10,
            top: 10,
            width: 100,
            height: 60,
        }));

        rect.translate(30, 40);
        transformer.updateControl();
        expect(control.getState()).toEqual(expect.objectContaining({
            left: 22,
            top: 34,
            width: 124,
            height: 78,
        }));

        const resizeAnchor = control.getObjects().find((object) => object.oKey.includes('__SpreadsheetTransformerResizeRB__'));
        if (!resizeAnchor) {
            throw new TypeError('Transformer should create a bottom-right resize anchor');
        }
        resizeAnchor.triggerPointerDown(createPointerEvent('pointerdown', 146, 112));
        scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 186, 137));
        scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 186, 137));
        expect(rect.getState()).toEqual(expect.objectContaining({
            width: 140,
            height: 85,
        }));

        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it('insets the icon inside a small rotate control and matches the connector to its border', () => {
        const { engine, scene } = createTransformerFixture();
        engine.setActiveScene(scene.sceneKey);

        const rect = scene.getObject('rect-main') as Rect;
        rect.transformerConfig = {
            rotateAnchorPosition: 'bottom',
            rotateAnchorOffset: 20,
            rotateLineEnabled: true,
            rotateSize: 14,
            rotateCornerRadius: 4,
            rotateStroke: '#d1d5db',
            rotateIconEnabled: true,
        };
        const transformer = getRenderObject(Transformer, scene, {
            rotateEnabled: true,
            resizeEnabled: true,
            borderEnabled: true,
        });

        transformer.setSelectedControl(rect);
        const control = scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
        const controlObjects = control.getObjects();
        const rotateLine = controlObjects.find((o) => o.oKey.includes('__SpreadsheetTransformerRotateLine__'));
        const rotate = controlObjects.find((o) => o.oKey.includes('__SpreadsheetTransformerRotate__') && !o.oKey.includes('_ICON_')) as Rect;
        const rotateIcon = controlObjects.find((o) => o.oKey.includes('_ICON_')) as Rect;

        expect(rotateLine).toBeInstanceOf(Line);
        if (!(rotateLine instanceof Line)) {
            throw new TypeError('Rotate line should use the Line render primitive');
        }

        expect(rotateLine.stroke).toBe('#d1d5db');
        expect(rotateLine.startX).toBe(rotateLine.endX);
        const center = rotate.transform.applyPoint(new Vector2(rotate.width / 2, rotate.height / 2));
        expect(rotateLine.startX).toBeCloseTo(center.x);
        expect(center.y - rotateLine.endY).toBeCloseTo(rotate.height / 2);
        const iconCenter = rotateIcon.transform.applyPoint(new Vector2(rotateIcon.width / 2, rotateIcon.height / 2));
        expect(iconCenter.x).toBeCloseTo(center.x);
        expect(iconCenter.y).toBeCloseTo(center.y);
        expect(rotate.radius).toBe(4);
        expect(rotateIcon.width).toBe(10);
        expect(rotateIcon.height).toBe(10);

        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it('expands transformer outline symmetrically when border spacing is configured', () => {
        const { engine, scene } = createTransformerFixture();
        const rect = scene.getObject('rect-main') as Rect;
        rect.transformerConfig = {
            borderSpacing: 6,
            borderStrokeWidth: 1,
            anchorStyle: 'canva',
            anchorSize: 8,
        };
        const transformer = getRenderObject(Transformer, scene);

        transformer.setSelectedControl(rect);
        const control = scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
        const controlObjects = control.getObjects();
        const outline = controlObjects.find((o) => o.oKey.includes('__SpreadsheetTransformerOutline__')) as Rect;
        const leftMiddle = controlObjects.find((o) => o.oKey.includes('__SpreadsheetTransformerResizeLM__')) as Rect;

        const outlineMatrix = outline.transform.getMatrix();
        const leftMiddleMatrix = leftMiddle.transform.getMatrix();
        expect(outlineMatrix[4]).toBe(-7);
        expect(leftMiddleMatrix[4] + leftMiddle.width / 2).toBe(outlineMatrix[4]);

        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });
    it.each([
        { key: 'ResizeLT', dx: 300, dy: 300 },
        { key: 'ResizeLB', dx: 300, dy: -300 },
        { key: 'ResizeRT', dx: -300, dy: 300 },
        { key: 'ResizeRB', dx: -300, dy: -300 },
    ])('keeps the opposite corner fixed at minimum size when dragging $key', ({ key, dx, dy }) => {
        const { engine, scene, rect } = createTransformerFixture();
        const transformer = getRenderObject(Transformer, scene, { keepRatio: false });
        try {
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes(key))!;
            const start = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
            const fixedX = dx > 0 ? rect.left + rect.width : rect.left;
            const fixedY = dy > 0 ? rect.top + rect.height : rect.top;
            anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', start.x, start.y));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', start.x + dx, start.y + dy));
            expect(rect.width).toBe(20);
            expect(rect.height).toBe(20);
            expect(dx > 0 ? rect.left + rect.width : rect.left).toBe(fixedX);
            expect(dy > 0 ? rect.top + rect.height : rect.top).toBe(fixedY);
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', start.x, start.y));
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each(['ResizeLT', 'ResizeRB'])('clips a resized object to the content bounds at %s', (key) => {
        const { engine, scene, rect } = createTransformerFixture();
        rect.translate(80, 60);
        const transformer = getRenderObject(Transformer, scene, { keepRatio: false, zeroLeft: 46, zeroTop: 20 });
        try {
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes(key))!;
            const start = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
            const direction = key === 'ResizeLT' ? -1 : 1;
            anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', start.x, start.y));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', start.x + direction * 600, start.y + direction * 600));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', start.x + direction * 600, start.y + direction * 600));
            if (key === 'ResizeLT') {
                expect([rect.left, rect.top, rect.left + rect.width, rect.top + rect.height]).toEqual([46, 20, 180, 120]);
            } else {
                expect([rect.left, rect.top, rect.left + rect.width, rect.top + rect.height]).toEqual([80, 60, 500, 400]);
            }
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([true, false])('respects the move boundary setting %s', (moveBoundaryEnabled) => {
        const { engine, scene, rect } = createTransformerFixture();
        const transformer = getRenderObject(Transformer, scene, { moveBoundaryEnabled });
        const changed = vi.fn();
        const subscription = transformer.changing$.subscribe(changed);
        try {
            transformer.attachTo(rect);
            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 30, 30));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', -70, -70));
            if (moveBoundaryEnabled) {
                expect(rect.left).toBeGreaterThanOrEqual(0);
                expect(rect.top).toBeGreaterThanOrEqual(0);
            } else {
                expect(rect.left).toBe(-90);
                expect(rect.top).toBe(-90);
            }
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', -70, -70));
            transformer.changeNotification();
            expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ objects: new Map([[rect.oKey, rect]]) }));
        } finally {
            subscription.unsubscribe();
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([0.5, 1, 2])('keeps a selection inside scene bounds including the header origin at zoom %s', (scale) => {
        const { engine, scene, rect } = createTransformerFixture();
        scene.scale(scale, scale);
        rect.translate(80, 60);
        const second = getRenderObject(Rect, 'second', { left: 200, top: 150, width: 80, height: 50 });
        scene.addObject(second);
        const transformer = getRenderObject(Transformer, scene, { zeroLeft: 46, zeroTop: 20 });
        try {
            transformer.attachTo(rect);
            transformer.setSelectedControl(rect);
            transformer.setSelectedControl(second);
            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 100 * scale, 80 * scale));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', -500, -500));
            expect([rect.left, rect.top, second.left - rect.left, second.top - rect.top]).toEqual([46, 20, 120, 90]);
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', -500, -500));

            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 70 * scale, 40 * scale));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 2000, 2000));
            expect([second.left + second.width, second.top + second.height]).toEqual([scene.width, scene.height]);
            expect([second.left - rect.left, second.top - rect.top]).toEqual([120, 90]);
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 2000, 2000));
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([30, 60, 90, 270, -90].flatMap((angle) => [0.5, 1, 2].map((scale) => ({ angle, scale }))))(
        'keeps rotated corners inside content bounds at $angle degrees and zoom $scale',
        ({ angle, scale }) => {
            const { engine, scene, rect } = createTransformerFixture();
            scene.scale(scale, scale);
            rect.transformByState({ left: 200, top: 160, width: 160, height: 40, angle });
            const transformer = getRenderObject(Transformer, scene, { zeroLeft: 46, zeroTop: 20 });
            const bounds = () => rect.transform.makeBoundingBoxFromPoints([
                new Vector2(0, 0),
                new Vector2(rect.width, 0),
                new Vector2(rect.width, rect.height),
                new Vector2(0, rect.height),
            ]);
            try {
                transformer.attachTo(rect);
                rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 280 * scale, 180 * scale));
                scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', -1000, -1000));
                scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', -1000, -1000));
                expect(bounds().left).toBeCloseTo(46);
                expect(bounds().top).toBeCloseTo(20);
                rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', (rect.left + rect.width / 2) * scale, (rect.top + rect.height / 2) * scale));
                scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 2000, 2000));
                scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 2000, 2000));
                expect(bounds().left! + bounds().width!).toBeCloseTo(scene.width);
                expect(bounds().top! + bounds().height!).toBeCloseTo(scene.height);
                expect(rect.getState()).toMatchObject({ width: 160, height: 40, angle });
            } finally {
                transformer.dispose();
                scene.dispose();
                engine.dispose();
            }
        }
    );

    it('keeps an oversized object reachable without resizing it', () => {
        const { engine, scene, rect } = createTransformerFixture();
        rect.transformByState({ left: 46, top: 20, width: 800, height: 600 });
        const transformer = getRenderObject(Transformer, scene, { zeroLeft: 46, zeroTop: 20 });
        try {
            transformer.attachTo(rect);
            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 100, 80));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 800, 600));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 800, 600));
            expect([rect.left, rect.top, rect.width, rect.height]).toEqual([46, 20, 800, 600]);
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('allows moving outside the viewport while remaining inside the scene', () => {
        const { engine, scene, rect } = createTransformerFixture();
        scene.transformByState({ width: 2000, height: 2000 });
        const transformer = getRenderObject(Transformer, scene);
        try {
            transformer.attachTo(rect);
            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 30, 30));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 900, 800));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 900, 800));
            expect([rect.left, rect.top]).toEqual([880, 780]);
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('chooses the nearest touch control and leaves mouse, hidden controls and overlays precise', () => {
        const engine = getRenderObject(Engine, 'adjust-hit-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'adjust-hit-scene', engine);
        const viewport = getRenderObject(Viewport, 'adjust-hit-viewport', scene, { left: 0, top: 0, width: 800, height: 800 });
        const object = getRenderObject(Rect, 'object', { left: 0, top: 0, width: 400, height: 300 });
        const a = getRenderObject(Control, 'adjust-a', { left: 100, top: 100, width: 8, height: 8, angle: 45 });
        const b = getRenderObject(Control, 'adjust-b', { left: 120, top: 100, width: 8, height: 8 });
        scene.addObject(object, 1);
        scene.addObjects([a, b], 2);
        scene.attachControl();
        const down = vi.fn();
        const subscription = a.onPointerDown$.subscribeEvent(down);
        try {
            const point = new Vector2(112, 110);
            expect(scene.pick(point, DeviceType.Touch)).toBe(a);
            expect(scene.pick(point, DeviceType.Mouse)).toBe(object);
            engine.getCanvasElement().dispatchEvent(createPointerEvent('pointerdown', point.x, point.y));
            expect(down).toHaveBeenCalledTimes(1);
            engine.getCanvasElement().dispatchEvent(createPointerEvent('pointerup', point.x, point.y));
            a.hide();
            expect(scene.pick(point, DeviceType.Touch)).toBe(b);
            b.evented = false;
            expect(scene.pick(point, DeviceType.Touch)).toBe(object);
            b.evented = true;
            const overlay = getRenderObject(Rect, 'overlay', { left: 100, top: 100, width: 40, height: 40 });
            scene.addObject(overlay, 3);
            expect(scene.pick(point, DeviceType.Touch)).toBe(overlay);
        } finally {
            subscription.unsubscribe();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each([0.5, 1, 2])('keeps all eight crop hit targets usable at scale %s without enlarging their artwork', (scale) => {
        const engine = getRenderObject(Engine, 'crop-hit-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'crop-hit-scene', engine);
        const viewport = getRenderObject(Viewport, 'crop-hit-viewport', scene, { left: 0, top: 0, width: 800, height: 800 });
        scene.scale(scale, scale);
        const crop = getRenderObject(Rect, 'crop-frame', { left: 100, top: 100, width: 400, height: 300, angle: 30 });
        crop.transformerConfig = { isCropper: true, anchorSize: 24, cropAnchorHitSize: 44 };
        const image = getRenderObject(Rect, 'underlying-image', crop.getState());
        scene.addObject(image, 1);
        scene.addObject(crop, 2);
        const transformer = getRenderObject(Transformer, scene);
        try {
            transformer.createControlForCopper(crop);
            transformer.setSelectedControl(image);
            const anchors = scene.getAllObjectsByOrderForPick().filter((object) =>
                object.getLayerIndex() === crop.getLayerIndex() && object.oKey.includes('TransformerResize'));
            expect(anchors).toHaveLength(8);
            for (const anchor of anchors) {
                expect(Math.max(anchor.width, anchor.height)).toBe(24);
                const halfWidth = Math.max(anchor.width, 44 / scale) / 2;
                const halfHeight = Math.max(anchor.height, 44 / scale) / 2;
                const hit = (x: number, y: number) => anchor.isHit(anchor.ancestorTransform.applyPoint(new Vector2(
                    anchor.width / 2 + x,
                    anchor.height / 2 + y
                )));
                expect(hit(halfWidth - 1 / scale, halfHeight - 1 / scale)).toBe(true);
                expect(hit(-halfWidth + 1 / scale, -halfHeight + 1 / scale)).toBe(true);
                expect(hit(halfWidth + 1 / scale, 0)).toBe(false);
                const point = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
                expect(scene.pick(new Vector2(point.x * scale, point.y * scale))).toBe(anchor);
                expect(scene.pick(new Vector2(point.x * scale, point.y * scale), DeviceType.Touch)).toBe(anchor);
            }
        } finally {
            viewport.dispose();
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('keeps desktop crop handles using their precise painted hit areas', () => {
        const engine = getRenderObject(Engine, 'desktop-crop-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'desktop-crop-scene', engine);
        const crop = getRenderObject(Rect, 'desktop-crop-frame', { width: 400, height: 300 });
        crop.transformerConfig = { isCropper: true, anchorSize: 24 };
        scene.addObject(crop);
        const transformer = getRenderObject(Transformer, scene);
        try {
            transformer.createControlForCopper(crop);
            const anchors = scene.getAllObjectsByOrderForPick().filter((object) => object.oKey.includes('TransformerResize'));
            expect(anchors).toHaveLength(8);
            for (const anchor of anchors) {
                expect(anchor.isHit(anchor.ancestorTransform.applyPoint(new Vector2(anchor.width + 4, anchor.height / 2)))).toBe(false);
            }
        } finally {
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each(['takeover', 'pointercancel'])('finishes a move once on %s and releases the scene for viewport gestures', (reason) => {
        const engine = getRenderObject(Engine, 'gesture-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'gesture-scene', engine, { width: 800, height: 800 });
        const viewport = getRenderObject(Viewport, 'gesture-viewport', scene, { left: 0, top: 0, width: 800, height: 800 });
        const rect = getRenderObject(Rect, 'gesture-object', { left: 100, top: 100, width: 100, height: 100 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene);
        const ended = vi.fn();
        const subscription = transformer.changeEnd$.subscribe(ended);
        try {
            transformer.attachTo(rect);
            transformer.setSelectedControl(rect);
            rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 120, 120));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 160, 150));
            if (reason === 'takeover') {
                transformer.finishTransform();
            } else {
                scene.onPointerCancel$.emitEvent(createPointerEvent('pointercancel', 0, 0));
            }
            expect(ended).toHaveBeenCalledTimes(1);
            expect(ended.mock.calls[0][0]).toMatchObject({ offsetX: 160, offsetY: 150 });
            expect(rect.left).toBe(140);
            expect(rect.top).toBe(130);
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 300, 300));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 300, 300));
            transformer.finishTransform();
            expect(ended).toHaveBeenCalledTimes(1);
            expect(rect.left).toBe(140);
            expect(scene.pick(new Vector2(170, 160))).toBe(rect);
        } finally {
            subscription.unsubscribe();
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('releases hover subscriptions with its object subscription', () => {
        const engine = getRenderObject(Engine, 'transformer-engine', { elementWidth: 100, elementHeight: 100, dpr: 1 });
        const scene = getRenderObject(Scene, 'transformer-scene', engine);
        const rect = getRenderObject(Rect, 'transformer-rect', { width: 10, height: 10 });
        const entered = vi.fn();
        const left = vi.fn();
        const transformer = getRenderObject(Transformer, scene, {
            hoverEnabled: true,
            hoverEnterFunc: entered,
            hoverLeaveFunc: left,
        });

        transformer.attachTo(rect);

        rect.onPointerEnter$.emitEvent(createPointerEvent('pointerenter', 5, 5));
        rect.onPointerLeave$.emitEvent(createPointerEvent('pointerleave', 5, 5));
        expect(entered).toHaveBeenCalledTimes(1);
        expect(left).toHaveBeenCalledTimes(1);

        transformer.dispose();

        rect.onPointerEnter$.emitEvent(createPointerEvent('pointerenter', 5, 5));
        rect.onPointerLeave$.emitEvent(createPointerEvent('pointerleave', 5, 5));
        expect(entered).toHaveBeenCalledTimes(1);
        expect(left).toHaveBeenCalledTimes(1);

        rect.dispose();
        scene.dispose();
        engine.dispose();
    });

    it.each(['ResizeRB', 'Rotate__'])('releases %s controls when a pinch takes ownership', (controlKey) => {
        const engine = getRenderObject(Engine, 'control-gesture-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'control-gesture-scene', engine, { width: 800, height: 800 });
        const viewport = getRenderObject(Viewport, 'control-gesture-viewport', scene, { left: 0, top: 0, width: 800, height: 800 });
        const rect = getRenderObject(Rect, 'control-gesture-object', { left: 100, top: 100, width: 100, height: 100 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { rotateEnabled: true });
        const ended = vi.fn();
        const subscription = transformer.changeEnd$.subscribe(ended);
        try {
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes(controlKey));
            if (!anchor) {
                throw new Error(`Missing ${controlKey} control`);
            }
            const initial = rect.getState();
            const point = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
            anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', point.x, point.y));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', point.x + 60, point.y + 40));
            transformer.finishTransform();
            expect(ended).toHaveBeenCalledTimes(1);
            const transformed = rect.getState();
            expect(transformed).not.toEqual(initial);
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 500, 500));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 500, 500));
            expect(ended).toHaveBeenCalledTimes(1);
            expect(rect.getState()).toEqual(transformed);
        } finally {
            subscription.unsubscribe();
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('renders controls on the configured layer without moving the selected object', () => {
        const engine = getRenderObject(Engine, 'transformer-layer-engine', { elementWidth: 100, elementHeight: 100, dpr: 1 });
        const scene = getRenderObject(Scene, 'transformer-layer-scene', engine);
        const rect = getRenderObject(Rect, 'transformer-layer-rect', { width: 10, height: 10 });
        scene.addObject(rect, 2);
        const transformer = getRenderObject(Transformer, scene, {
            borderEnabled: true,
            controlLayerIndex: 4,
        });
        let controlLayerIndex: number | undefined;
        const controlSubscription = transformer.createControl$.subscribe((control) => {
            controlLayerIndex = control.getLayerIndex();
        });

        transformer.setSelectedControl(rect);

        expect(rect.getLayerIndex()).toBe(2);
        expect(controlLayerIndex).toBe(4);

        controlSubscription.unsubscribe();
        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it('restores a missing control when an already selected object is activated again', () => {
        const engine = getRenderObject(Engine, 'transformer-restore-engine', { elementWidth: 100, elementHeight: 100, dpr: 1 });
        const scene = getRenderObject(Scene, 'transformer-restore-scene', engine);
        const rect = getRenderObject(Rect, 'transformer-restore-rect', { width: 10, height: 10 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene);
        const createControl = vi.fn();
        const subscription = transformer.createControl$.subscribe(createControl);

        transformer.setSelectedControl(rect);
        transformer.clearControls();
        transformer.activeAnObject(rect);

        expect(transformer.getSelectedObjectMap().get(rect.oKey)).toBe(rect);
        expect(createControl).toHaveBeenCalledTimes(2);

        subscription.unsubscribe();
        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it.each(['move', 'resize'])('only transforms eligible objects during mixed selection %s and preserves selection events', (gesture) => {
        const engine = getRenderObject(Engine, 'locked-selection-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'locked-selection-scene', engine, { width: 800, height: 800 });
        const viewport = getRenderObject(Viewport, 'locked-selection-viewport', scene, { left: 0, top: 0, width: 800, height: 800 });
        const locked = getRenderObject(Rect, 'locked', { left: 0, top: 0, width: 400, height: 300 });
        locked.transformerConfig = { moveEnabled: false, resizeEnabled: false };
        const editable = getRenderObject(Rect, 'editable', { left: 100, top: 100, width: 100, height: 100 });
        editable.transformerConfig = gesture === 'move' ? { resizeEnabled: false } : { moveEnabled: false };
        scene.addObject(locked);
        scene.addObject(editable);
        const transformer = getRenderObject(Transformer, scene);
        const started = vi.fn();
        const subscription = transformer.changeStart$.subscribe(started);
        const ended = vi.fn();
        const endSubscription = transformer.changeEnd$.subscribe(ended);
        try {
            transformer.attachTo(editable);
            transformer.setSelectedControl(locked);
            transformer.setSelectedControl(editable);
            const previousLocked = locked.getState();
            const previousEditable = { left: editable.left, width: editable.width, height: editable.height };
            if (gesture === 'move') {
                editable.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 120, 120));
            } else {
                const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('ResizeRB'))!;
                const point = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
                anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', point.x, point.y));
            }
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 300, 300));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 300, 300));
            expect(locked.getState()).toEqual(previousLocked);
            if (gesture === 'move') {
                expect(editable.left).toBeGreaterThan(previousEditable.left);
                // The locked object touches the boundary; it must not constrain the editable one.
                editable.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 300, 300));
                scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 40, 40));
                scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 40, 40));
                expect(editable.left).toBeLessThan(previousEditable.left);
            } else {
                expect(editable.width).toBeGreaterThan(previousEditable.width);
                expect(editable.height).toBeGreaterThan(previousEditable.height);
            }
            expect(started.mock.calls[0][0].objects.size).toBe(2);
            expect(ended.mock.calls[0][0].objects.size).toBe(2);
            expect(transformer.getSelectedObjectMap().size).toBe(2);
            expect(locked.getState()).toEqual(previousLocked);
        } finally {
            subscription.unsubscribe();
            endSubscription.unsubscribe();
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each(['move', 'resize'])('does not start a %s gesture when every selected object is locked', (gesture) => {
        const engine = getRenderObject(Engine, 'all-locked-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'all-locked-scene', engine, { width: 800, height: 800 });
        const rect = getRenderObject(Rect, 'all-locked-rect', { left: 100, top: 100, width: 100, height: 100 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene);
        const started = vi.fn();
        const subscription = transformer.changeStart$.subscribe(started);
        try {
            transformer.attachTo(rect);
            transformer.setSelectedControl(rect);
            const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('ResizeRB'))!;
            rect.transformerConfig = { moveEnabled: false, resizeEnabled: false };
            const previous = rect.getState();
            if (gesture === 'move') {
                rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 120, 120));
            } else {
                anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 200, 200));
            }
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 300, 300));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 300, 300));
            expect(rect.getState()).toEqual(previous);
            expect(started).not.toHaveBeenCalled();
            expect(transformer.getSelectedObjectMap().get(rect.oKey)).toBe(rect);
        } finally {
            subscription.unsubscribe();
            transformer.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it.each(['move', 'resize'])('preserves the independent crop %s path outside the ordinary selection', (gesture) => {
        const engine = getRenderObject(Engine, 'crop-lock-engine', { elementWidth: 800, elementHeight: 800, dpr: 1 });
        const scene = getRenderObject(Scene, 'crop-lock-scene', engine, { width: 800, height: 800 });
        const viewport = getRenderObject(Viewport, 'crop-lock-viewport', scene, { width: 800, height: 800 });
        const crop = getRenderObject(Rect, 'crop-lock-frame', { left: 100, top: 100, width: 100, height: 100 });
        crop.transformerConfig = { isCropper: true, moveEnabled: false };
        scene.addObject(crop);
        const transformer = getRenderObject(Transformer, scene);
        try {
            transformer.attachTo(crop);
            transformer.createControlForCopper(crop);
            if (gesture === 'move') {
                crop.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 120, 120));
                scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 160, 160));
                scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 160, 160));
                expect(crop.left).toBe(140);
            } else {
                const anchor = scene.getAllObjectsByOrderForPick().find((object) => object.oKey.includes('ResizeRB'))!;
                const point = anchor.ancestorTransform.applyPoint(new Vector2(anchor.width / 2, anchor.height / 2));
                anchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', point.x, point.y));
                scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', point.x + 40, point.y + 40));
                scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', point.x + 40, point.y + 40));
                expect(crop.width).toBeGreaterThan(100);
            }
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('keeps read-only objects selectable without starting a move gesture', () => {
        const engine = getRenderObject(Engine, 'transformer-readonly-engine', { elementWidth: 100, elementHeight: 100, dpr: 1 });
        const scene = getRenderObject(Scene, 'transformer-readonly-scene', engine);
        const rect = getRenderObject(Rect, 'transformer-readonly-rect', { width: 10, height: 10 });
        rect.transformerConfig = {
            moveEnabled: false,
            resizeEnabled: false,
            rotateEnabled: false,
        };
        const transformer = getRenderObject(Transformer, scene);
        const changeStart = vi.fn();
        const subscription = transformer.changeStart$.subscribe(changeStart);

        transformer.attachTo(rect);
        rect.onPointerDown$.emitEvent({ offsetX: 5, offsetY: 5 } as never);

        expect(transformer.getSelectedObjectMap().get(rect.oKey)).toBe(rect);
        expect(changeStart).not.toHaveBeenCalled();

        subscription.unsubscribe();
        transformer.dispose();
        rect.dispose();
        scene.dispose();
        engine.dispose();
    });

    it('moves an object only on a gesture that starts after selection', () => {
        const engine = getRenderObject(Engine, 'transformer-selection-engine', { elementWidth: 100, elementHeight: 100, dpr: 1 });
        const scene = getRenderObject(Scene, 'transformer-selection-scene', engine);
        const rect = getRenderObject(Rect, 'transformer-selection-rect', { width: 10, height: 10 });
        scene.addObject(rect);
        const transformer = getRenderObject(Transformer, scene, { moveOnlyWhenSelected: true });
        const changeStart = vi.fn();
        const changeStartSubscription = transformer.changeStart$.subscribe(changeStart);
        const reattachSubscription = transformer.createControl$.subscribe(() => transformer.attachTo(rect));

        transformer.attachTo(rect);
        rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 5, 5));
        scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 25, 25));
        scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 25, 25));

        expect(transformer.getSelectedObjectMap().has(rect.oKey)).toBe(false);
        expect(changeStart).not.toHaveBeenCalled();
        expect(rect.left).toBe(0);
        expect(rect.top).toBe(0);

        rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 5, 5));
        scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 5, 5));

        expect(transformer.getSelectedObjectMap().get(rect.oKey)).toBe(rect);

        rect.onPointerDown$.emitEvent(createPointerEvent('pointerdown', 5, 5));
        scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', 25, 25));
        scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', 25, 25));

        expect(changeStart).toHaveBeenCalledTimes(1);
        expect(rect.left).toBe(20);
        expect(rect.top).toBe(20);

        reattachSubscription.unsubscribe();
        changeStartSubscription.unsubscribe();
        transformer.dispose();
        scene.dispose();
        engine.dispose();
    });

    it.each(['unlocked', 'locked'] as const)('honors each selected object keepRatio during multi-selection corner resize when dragging the %s handle', (grabbed) => {
        const engine = getRenderObject(Engine, 'mixed-lock-engine', { elementWidth: 800, elementHeight: 600, dpr: 1 });
        const scene = getRenderObject(Scene, 'mixed-lock-scene', engine, { width: 800, height: 600 });
        const viewport = getRenderObject(Viewport, 'main', scene, { left: 0, top: 0, width: 800, height: 600 });
        const lockedRect = getRenderObject(Rect, 'locked-rect', { left: 40, top: 40, width: 200, height: 140 });
        const unlockedRect = getRenderObject(Rect, 'unlocked-rect', { left: 300, top: 40, width: 200, height: 140 });
        lockedRect.transformerConfig = { keepRatio: true };
        unlockedRect.transformerConfig = { keepRatio: false };
        scene.addObject(lockedRect);
        scene.addObject(unlockedRect);
        const transformer = getRenderObject(Transformer, scene, { keepRatio: true });

        try {
            transformer.setSelectedControl(lockedRect);
            transformer.setSelectedControl(unlockedRect);

            const targetRect = grabbed === 'locked' ? lockedRect : unlockedRect;
            const controlGroup = scene.getObject(`__SpreadsheetTransformer___${targetRect.oKey}`) as Group;
            const rbAnchor = controlGroup.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))!;
            const startX = targetRect.left + targetRect.width;
            const startY = targetRect.top + targetRect.height;

            rbAnchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', startX, startY));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', startX + 40, startY + 4));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', startX + 80, startY + 8));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', startX + 80, startY + 8));

            expect(lockedRect.width).toBeCloseTo(280, 5);
            expect(lockedRect.height).toBeCloseTo(196, 5);
            expect(unlockedRect.width).toBeCloseTo(280, 5);
            expect(unlockedRect.height).toBeCloseTo(148, 5);
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });

    it('keeps a rotated locked object proportional while freely resizing an unlocked sibling in the same selection', () => {
        const engine = getRenderObject(Engine, 'rotated-mixed-engine', { elementWidth: 800, elementHeight: 600, dpr: 1 });
        const scene = getRenderObject(Scene, 'rotated-mixed-scene', engine, { width: 800, height: 600 });
        const viewport = getRenderObject(Viewport, 'main', scene, { left: 0, top: 0, width: 800, height: 600 });
        const rotatedLocked = getRenderObject(Rect, 'rotated-locked', { left: 80, top: 80, width: 200, height: 100, angle: 30 });
        const unlocked = getRenderObject(Rect, 'plain-unlocked', { left: 360, top: 80, width: 200, height: 140, angle: 0 });
        rotatedLocked.transformerConfig = { keepRatio: true };
        unlocked.transformerConfig = { keepRatio: false };
        scene.addObject(rotatedLocked);
        scene.addObject(unlocked);
        const transformer = getRenderObject(Transformer, scene, { keepRatio: true });

        try {
            transformer.setSelectedControl(rotatedLocked);
            transformer.setSelectedControl(unlocked);

            const controlGroup = scene.getObject(`__SpreadsheetTransformer___${unlocked.oKey}`) as Group;
            const rbAnchor = controlGroup.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))!;
            const startX = unlocked.left + unlocked.width;
            const startY = unlocked.top + unlocked.height;

            rbAnchor.onPointerDown$.emitEvent(createPointerEvent('pointerdown', startX, startY));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', startX + 30, startY + 5));
            scene.onPointerMove$.emitEvent(createPointerEvent('pointermove', startX + 60, startY + 12));
            scene.onPointerUp$.emitEvent(createPointerEvent('pointerup', startX + 60, startY + 12));

            expect(rotatedLocked.width / rotatedLocked.height).toBeCloseTo(2, 5);
            expect(rotatedLocked.width).toBeGreaterThan(200);
            expect(unlocked.width).toBeCloseTo(260, 5);
            expect(unlocked.height).toBeCloseTo(152, 5);
        } finally {
            transformer.dispose();
            viewport.dispose();
            scene.dispose();
            engine.dispose();
        }
    });
});
