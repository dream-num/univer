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

import { describe, expect, it, vi } from 'vitest';
import { CURSOR_TYPE, RENDER_CLASS_TYPE } from '../basics/const';
import { getDrawingGroupState, transformObjectOutOfGroup } from '../basics/group-transform';
import { Vector2 } from '../basics/vector2';
import { DrawingGroupObject } from '../drawing-group';
import { Group } from '../group';
import { Image } from '../shape/image';
import { Rect } from '../shape/rect';

function createContext() {
    return {
        save: vi.fn(),
        restore: vi.fn(),
        transform: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        rect: vi.fn(),
        arc: vi.fn(),
        translate: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        setLineDash: vi.fn(),
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'round',
        lineDashOffset: 0,
        lineJoin: 'round',
        miterLimit: 0,
        shadowColor: '',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        filter: 'none',
    } as any;
}

function createSceneStub(objectMap: Record<string, Rect | undefined>) {
    return {
        classType: RENDER_CLASS_TYPE.SCENE,
        getParent: () => null,
        getObject: (key: string) => objectMap[key],
        removeObject: vi.fn(),
        setCursor: vi.fn(),
    } as any;
}

describe('drawing group', () => {
    it('handles base bound/ancestor transform and child hit detection', () => {
        const parentGroup = new Group('parent');
        parentGroup.transformByState({
            left: 5,
            top: 8,
            width: 200,
            height: 120,
        });

        const drawingGroup = new DrawingGroupObject('drawing-group');
        drawingGroup.transformByState({
            left: 20,
            top: 30,
            width: 120,
            height: 80,
        });
        drawingGroup.setBaseBound({
            left: 10,
            top: 12,
            width: 100,
            height: 60,
        });
        expect(drawingGroup.getBaseBound()).toEqual({
            left: 10,
            top: 12,
            width: 100,
            height: 60,
        });

        const child = new Image('child', {
            left: 10,
            top: 12,
            width: 50,
            height: 40,
        });
        vi.spyOn(child, 'render').mockImplementation(() => child);

        drawingGroup.addObjects(child);
        parentGroup.addObject(drawingGroup);

        const ancestor = drawingGroup.ancestorTransform.getMatrix();
        expect(ancestor).toHaveLength(6);
        expect(ancestor[4]).toBeTypeOf('number');
        expect(ancestor[5]).toBeTypeOf('number');

        expect(drawingGroup.isHit(Vector2.FromArray([40, 50]))).toBe(true);
        expect(drawingGroup.isHit(Vector2.FromArray([1000, 1000]))).toBe(false);
    });

    it('renders children with group-centered transform', () => {
        const drawingGroup = new DrawingGroupObject('drawing-group-render');
        drawingGroup.transformByState({
            left: 10,
            top: 10,
            width: 100,
            height: 60,
        });
        const child = new Rect('render-child', {
            left: 0,
            top: 0,
            width: 10,
            height: 10,
            fill: '#666666',
        });
        const childRenderSpy = vi.spyOn(child, 'render').mockImplementation(() => child);
        drawingGroup.addObject(child);
        drawingGroup.setOuterShadow({
            shadowColor: 'rgba(0, 0, 0, 0.5)',
            shadowBlur: 12,
            shadowOffsetX: 4,
            shadowOffsetY: 0,
        });
        drawingGroup.setGlow({
            color: '#5b9bd5',
            radius: 4,
        });

        const ctx = createContext();
        drawingGroup.render(ctx, {
            cacheBound: { left: 0, top: 0, right: 500, bottom: 500 },
        } as any);

        expect(ctx.transform).toHaveBeenCalled();
        expect(childRenderSpy).toHaveBeenCalled();
        expect(ctx.filter).toContain('drop-shadow(0px 0px 2px #5b9bd5)');
        expect(ctx.shadowColor).toBe('rgba(0, 0, 0, 0.5)');
        expect(ctx.shadowBlur).toBe(12);
        expect(ctx.shadowOffsetX).toBe(4);
    });

    it('maps children of nested drawing groups through the parent rendered bound', () => {
        const outerGroup = new DrawingGroupObject('outer-group');
        outerGroup.transformByState({
            left: 0,
            top: 0,
            width: 500,
            height: 500,
        });
        outerGroup.setBaseBound({
            left: 0,
            top: 0,
            width: 10,
            height: 10,
        });

        const innerGroup = new DrawingGroupObject('inner-group');
        innerGroup.transformByState({
            left: 1,
            top: 1,
            width: 2,
            height: 2,
        });
        innerGroup.setBaseBound({
            left: 100,
            top: 100,
            width: 50,
            height: 50,
        });

        const child = new Rect('nested-child', {
            left: 100,
            top: 100,
            width: 50,
            height: 50,
            fill: '#333333',
        });

        innerGroup.addObject(child);
        outerGroup.addObject(innerGroup);

        expect(innerGroup.getRealBound().width).toBe(100);
        expect(child.getRealBound().width).toBe(100);
    });

    it('maps a rotated child through an anisotropically resized drawing group', () => {
        const drawingGroup = new DrawingGroupObject('rotated-child-group');
        drawingGroup.transformByState({
            left: 10,
            top: 20,
            width: 200,
            height: 100,
        });
        drawingGroup.setBaseBound({
            left: 0,
            top: 0,
            width: 100,
            height: 200,
        });

        const child = new Rect('rotated-child', {
            left: -50,
            top: 50,
            width: 200,
            height: 100,
            angle: 90,
            fill: '#333333',
        });
        drawingGroup.addObject(child);

        const bound = child.getRealBound();
        expect(bound.left).toBeCloseTo(-50, 6);
        expect(bound.top).toBeCloseTo(-100, 6);
        expect(bound.width).toBeCloseTo(100, 6);
        expect(bound.height).toBeCloseTo(200, 6);

        const ungrouped = transformObjectOutOfGroup(
            child.getState(),
            drawingGroup.getState(),
            drawingGroup.width,
            drawingGroup.height,
            drawingGroup.getBaseBound()
        );
        expect(ungrouped.left).toBeCloseTo(bound.left + drawingGroup.left + drawingGroup.width / 2, 6);
        expect(ungrouped.top).toBeCloseTo(bound.top + drawingGroup.top + drawingGroup.height / 2, 6);
        expect(ungrouped.width).toBeCloseTo(bound.width, 6);
        expect(ungrouped.height).toBeCloseTo(bound.height, 6);
    });

    it('encloses and hit-tests rotated children using axis-adjusted drawing group state', () => {
        const img0 = new Image('img-0', { left: 100, top: 100, width: 100, height: 40, angle: 0 });
        const img90 = new Image('img-90', { left: 200, top: 200, width: 200, height: 40, angle: 90 });
        const groupState = getDrawingGroupState(0, 0, [img0.getState(), img90.getState()]);

        const group = new DrawingGroupObject('rotated-hit-group');
        group.setBaseBound({
            left: groupState.left,
            top: groupState.top,
            width: groupState.width,
            height: groupState.height,
        });
        group.transformByState(groupState);
        group.addObjects(img0, img90);

        expect(groupState.width).toBe(220);
        expect(groupState.height).toBe(220);
        // Bottom region of the 90° vertical bar (x: 280..320, y: 120..320) must be hittable.
        expect(group.isHit(Vector2.create(300, 300))).toBe(true);
    });

    it('hit-tests visible pixels of 45° rotated children that extend beyond the axis-adjusted group frame', () => {
        const firstImage = new Image('img-45-1', { left: 100, top: 100, width: 200, height: 20, angle: 45 });
        const secondImage = new Image('img-45-2', { left: 100, top: 150, width: 200, height: 20, angle: 45 });
        const groupState = getDrawingGroupState(0, 0, [firstImage.getState(), secondImage.getState()]);

        const group = new DrawingGroupObject('rotated-45-hit-group');
        group.setBaseBound({
            left: groupState.left,
            top: groupState.top,
            width: groupState.width,
            height: groupState.height,
        });
        group.transformByState(groupState);
        group.addObjects(firstImage, secondImage);

        // Excel-style axis-adjusted selection frame spans x: 190..210, y: 10..260.
        expect(groupState).toMatchObject({ left: 190, top: 10, width: 20, height: 250 });

        const visiblePointOnFirstImage = Vector2.create(230, 140);
        expect(firstImage.isHit(visiblePointOnFirstImage)).toBe(true);
        expect(group.isHit(visiblePointOnFirstImage)).toBe(true);

        // Empty areas inside and outside the group frame must not hit.
        expect(group.isHit(Vector2.create(200, 20))).toBe(false);
        expect(group.isHit(Vector2.create(1000, 1000))).toBe(false);

        // Hidden children must not be hit.
        firstImage.hide();
        expect(group.isHit(visiblePointOnFirstImage)).toBe(false);
    });

    it('keeps plain Group unrotated dimensions consistent across resize with rotated children', () => {
        const rect90 = new Rect('plain-group-rot90', {
            left: 10,
            top: 20,
            width: 200,
            height: 40,
            angle: 90,
        });
        const plainGroup = new Group('plain-group', rect90);

        expect(plainGroup.width).toBe(200);
        expect(plainGroup.height).toBe(40);

        plainGroup.resize(240, 60);
        expect(rect90.width).toBe(240);
        expect(rect90.height).toBe(60);
        expect(plainGroup.width).toBe(240);
        expect(plainGroup.height).toBe(60);
    });

    it('renders zero-height line group children without NaN', () => {
        const lineGroup = new DrawingGroupObject('zero-height-group');
        lineGroup.setBaseBound({ left: 100, top: 100, width: 200, height: 0 });
        lineGroup.transformByState({ left: 150, top: 130, width: 400, height: 0 });

        const line = new Rect('horizontal-line', { left: 100, top: 100, width: 100, height: 0 });
        lineGroup.addObject(line);

        const bound = line.getRealBound();
        expect(bound.left).toBe(-200);
        expect(bound.top).toBe(0);
        expect(bound.width).toBe(200);
        expect(bound.height).toBe(0);
    });

    it('covers group object management, transform recalculation and dispose flow', () => {
        const sceneChild = new Rect('scene-child', {
            left: 5,
            top: 8,
            width: 20,
            height: 16,
            fill: '#224466',
        });
        sceneChild.zIndex = 1;

        const directChild = new Rect('direct-child', {
            left: 40,
            top: 25,
            width: 10,
            height: 10,
            fill: '#446622',
        });
        directChild.zIndex = 5;

        const hiddenChild = new Rect('hidden-child', {
            left: 2,
            top: 3,
            width: 8,
            height: 8,
            fill: '#663344',
        });
        hiddenChild.hide();

        const nestedGroup = new Group('nested-group', new Rect('nested-rect', {
            left: 1,
            top: 1,
            width: 4,
            height: 4,
            fill: '#111111',
        }));
        nestedGroup.transformByState({
            left: 30,
            top: 12,
            width: 18,
            height: 10,
        });

        const scene = createSceneStub({
            'scene-child': sceneChild,
        });
        const group = new Group('group-ops');
        group.parent = scene;
        group.transformByState({
            left: 10,
            top: 6,
        });

        group.addObject('scene-child');
        group.addObject(directChild);
        group.addObject(hiddenChild);
        group.addObject(nestedGroup);
        group.addObject('missing-child');

        expect(group.getObjects().length).toBe(4);
        expect(sceneChild.parent).toBe(group);
        expect(sceneChild.isInGroup).toBe(true);
        expect(sceneChild.groupKey).toBe(group.oKey);
        expect(group.maxZIndex).toBe(5);

        const visibleObjects = group.getObjectsByOrder();
        expect(visibleObjects).not.toContain(hiddenChild);
        expect(visibleObjects).toContain(directChild);

        group.cursor = CURSOR_TYPE.POINTER;
        expect(scene.setCursor).toHaveBeenCalledWith(CURSOR_TYPE.POINTER);

        const preWidth = directChild.width;
        const preHeight = directChild.height;
        group.width = group.width + 6;
        group.height = group.height + 4;
        expect(directChild.width).toBeCloseTo(preWidth + 6, 6);
        expect(directChild.height).toBeCloseTo(preHeight + 4, 6);

        const directTransformSpy = vi.spyOn(directChild, 'transformByState');
        group.openSelfSizeMode();
        group.width = 33;
        group.height = 21;
        expect(group.width).toBe(33);
        expect(group.height).toBe(21);
        group.reCalculateObjects();
        expect(directTransformSpy).not.toHaveBeenCalled();
        group.closeSelfSizeMode();

        group.reCalculateObjects();
        expect(directTransformSpy).toHaveBeenCalled();

        const detachedRect = new Rect('detached-rect', {
            left: 4,
            top: 4,
            width: 6,
            height: 6,
            fill: '#333333',
        });
        const detachedGroup = new Group('detached-group', new Rect('nested-2', {
            left: 0,
            top: 0,
            width: 2,
            height: 2,
            fill: '#999999',
        }));
        group.addObject(detachedRect);
        group.addObject(detachedGroup);

        const detachedRectTransformSpy = vi.spyOn(detachedRect, 'transformByState');
        const detachedGroupTransformSpy = vi.spyOn(detachedGroup, 'transformByState');
        group.removeSelfObjectAndTransform(detachedRect.oKey, undefined, undefined, true);
        group.removeSelfObjectAndTransform(detachedGroup.oKey, undefined, undefined, true);
        expect(detachedRectTransformSpy).toHaveBeenCalled();
        expect(detachedGroupTransformSpy).toHaveBeenCalledWith(expect.objectContaining({
            left: expect.any(Number),
            top: expect.any(Number),
        }));
        expect(detachedRect.parent).toBe(scene);
        expect(detachedRect.isInGroup).toBe(false);

        group.removeObject('scene-child');
        group.removeObject(hiddenChild);
        expect(scene.removeObject).toHaveBeenCalled();

        const renderTarget = new Rect('render-target', {
            left: 0,
            top: 0,
            width: 10,
            height: 10,
            fill: '#555555',
        });
        const renderSpy = vi.spyOn(renderTarget, 'render').mockImplementation(() => renderTarget);
        group.addObject(renderTarget);

        const ctx = createContext();
        group.render(ctx, {
            cacheBound: { left: -50, top: -50, right: 200, bottom: 200 },
        } as any);
        expect(ctx.transform).toHaveBeenCalled();
        expect(renderSpy).toHaveBeenCalled();

        const disposeSpy = vi.spyOn(renderTarget, 'dispose');
        group.dispose();
        expect(disposeSpy).toHaveBeenCalled();
    });
});
