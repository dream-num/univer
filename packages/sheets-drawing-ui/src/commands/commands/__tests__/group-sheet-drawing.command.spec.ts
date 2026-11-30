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

import { DrawingTypeEnum, UndoCommand } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { CloseImageCropOperation, insertGroupObject } from '@univerjs/drawing-ui';
import { DrawingUpdateController } from '@univerjs/drawing-ui/controllers/drawing-update.controller.ts';
import { CanvasColorService, DrawingGroupObject, Engine, ICanvasColorService, Image, IRenderManagerService, MAIN_VIEW_PORT_KEY, Rect, Scene, Vector2, Viewport } from '@univerjs/engine-render';
import { GroupSheetDrawingCommand, ISheetDrawingService, UngroupSheetDrawingCommand } from '@univerjs/sheets-drawing';
import { describe, expect, it, vi } from 'vitest';
import { createSheetsDrawingUiTestBed } from '../../../__tests__/create-sheets-drawing-ui-test-bed';
import { createSheetDrawing, insertDrawings } from './drawing-command-test-utils';
import '@univerjs/sheets/facade';
import '@univerjs/sheets-drawing/facade';

describe('GroupSheetDrawingCommand', () => {
    it.each([[false, false], [true, false], [false, true], [true, true]])('restores sheet group picking and stacking with flips %s/%s', async (flipX, flipY) => {
        const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return { canvas: this, setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D;
        });
        const testBed = createSheetsDrawingUiTestBed();
        const engine = new Engine('group-engine', { elementWidth: 800, elementHeight: 500, dpr: 1 });
        const scene = new Scene('group-scene', engine);
        const viewport = new Viewport(MAIN_VIEW_PORT_KEY, scene, { left: 0, top: 0, width: 800, height: 500, active: true });
        try {
            const children = [createSheetDrawing('child-1', 0, 0), createSheetDrawing('child-2', 100, 80)];
            await insertDrawings(testBed, [createSheetDrawing('background', 0, 0), ...children]);
            const parent = {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                drawingId: 'group-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 100, top: 100, width: 200, height: 160, flipX, flipY },
                groupBaseBound: { left: 0, top: 0, width: 200, height: 160 },
            };
            expect(await testBed.commandService.executeCommand(GroupSheetDrawingCommand.id, [{
                parent,
                children: children.map((child) => ({ ...child, groupId: parent.drawingId })),
            }])).toBe(true);
            const manager = testBed.get(IDrawingManagerService);
            for (const child of children) {
                const object = new Image(getDrawingShapeKeyByDrawingSearch(child), { ...child.transform });
                scene.addObject(object, 7);
                insertGroupObject(parent, object, scene, manager);
            }
            const group = scene.getObjectIncludeInGroup(getDrawingShapeKeyByDrawingSearch(parent)) as DrawingGroupObject;
            expect(group).toBeInstanceOf(DrawingGroupObject);
            expect(group.getObjects()).toHaveLength(2);
            expect(group.layer?.zIndex).toBe(7);
            expect(group.zIndex).toBe(manager.getDrawingOrder(parent.unitId, parent.subUnitId).indexOf(parent.drawingId));
            const point = new Vector2(flipX ? 275 : 125, flipY ? 240 : 120);
            expect(scene.pick(point)).toBe(group);
            const overlay = new Rect('overlay', { left: 100, top: 100, width: 200, height: 160, fill: '#993333' });
            overlay.zIndex = group.zIndex + 1;
            scene.addObject(overlay, 7);
            expect(scene.pick(point)).toBe(overlay);
            overlay.zIndex = group.zIndex - 1;
            expect(scene.pick(point)).toBe(group);
            if (flipX !== flipY) {
                expect(group.isHit(new Vector2(125, 120))).toBe(false);
            }
        } finally {
            viewport.dispose();
            scene.dispose();
            engine.dispose();
            testBed.univer.dispose();
            contextSpy.mockRestore();
        }
    });

    it('groups two drawings and then ungroups them back to standalone drawings', async () => {
        const testBed = createSheetsDrawingUiTestBed();
        const sheetDrawingService = testBed.get(ISheetDrawingService);
        await insertDrawings(testBed, [
            createSheetDrawing('child-1', 10, 20),
            createSheetDrawing('child-2', 40, 60),
        ]);

        const parent = {
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            drawingId: 'group-1',
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
            transform: { left: 0, top: 0, width: 140, height: 120 },
            groupBaseBound: { left: 0, top: 0, width: 140, height: 120 },
        };
        const groupedChildren = [
            {
                ...createSheetDrawing('child-1', 10, 20),
                groupId: 'group-1',
            },
            {
                ...createSheetDrawing('child-2', 40, 60),
                groupId: 'group-1',
            },
        ];

        expect(await testBed.commandService.executeCommand(GroupSheetDrawingCommand.id, [{
            parent,
            children: groupedChildren,
        }])).toBe(true);
        expect(sheetDrawingService.getDrawingByParam({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            drawingId: 'group-1',
        })).toMatchObject({
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
        });
        expect(sheetDrawingService.getDrawingByParam({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            drawingId: 'child-1',
        })).toMatchObject({
            groupId: 'group-1',
        });

        const ungroupedChildren = [
            {
                ...createSheetDrawing('child-1', 10, 20),
                groupId: undefined,
            },
            {
                ...createSheetDrawing('child-2', 40, 60),
                groupId: undefined,
            },
        ];
        expect(await testBed.commandService.executeCommand(UngroupSheetDrawingCommand.id, [{
            parent,
            children: ungroupedChildren,
        }])).toBe(true);

        expect(sheetDrawingService.getDrawingByParam({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            drawingId: 'group-1',
        })).toBeUndefined();
        expect(sheetDrawingService.getDrawingByParam({
            unitId: testBed.unitId,
            subUnitId: testBed.subUnitId,
            drawingId: 'child-1',
        })?.groupId).toBeUndefined();

        testBed.univer.dispose();
    });

    it('restores legacy 1.6.2 group dimensions in both model and scene on ungroup undo', async () => {
        const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return new Proxy({
                canvas: this,
                getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
                measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
            }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        });
        const testBed = createSheetsDrawingUiTestBed(undefined, [
            [ICanvasColorService, { useClass: CanvasColorService }],
            [DrawingUpdateController],
        ]);
        try {
            testBed.commandService.registerCommand(CloseImageCropOperation);
            const render = testBed.get(IRenderManagerService).createRender(testBed.unitId);
            render.deactivate();
            testBed.get(DrawingUpdateController);

            const sheetDrawingService = testBed.get(ISheetDrawingService);
            const drawingManagerService = testBed.get(IDrawingManagerService);

            const child1 = {
                ...createSheetDrawing('child-0', 100, 100),
                allowTransform: true,
                source: 'data:image/png;base64,LEGACY_CHILD_PAYLOAD',
                transform: { left: 100, top: 100, width: 100, height: 40, angle: 0 },
            };
            const child2 = {
                ...createSheetDrawing('child-90', 200, 200),
                transform: { left: 200, top: 200, width: 200, height: 40, angle: 90 },
            };

            await insertDrawings(testBed, [child1, child2]);
            render.scene.addObject(new Image(getDrawingShapeKeyByDrawingSearch(child1), { ...child1.transform }), 7);
            render.scene.addObject(new Image(getDrawingShapeKeyByDrawingSearch(child2), { ...child2.transform }), 7);

            const legacyBound = { left: 100, top: 100, width: 300, height: 140 };
            const parent = {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                drawingId: 'g',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { ...legacyBound },
                groupBaseBound: { ...legacyBound },
            };

            expect(await testBed.commandService.executeCommand(GroupSheetDrawingCommand.id, [{
                parent,
                children: [
                    { ...child1, groupId: 'g' },
                    { ...child2, groupId: 'g' },
                ],
            }])).toBe(true);

            const groupKey = getDrawingShapeKeyByDrawingSearch(parent);
            const initialSceneGroup = render.scene.getObjectIncludeInGroup(groupKey) as DrawingGroupObject;
            expect(initialSceneGroup).toBeInstanceOf(DrawingGroupObject);
            expect(initialSceneGroup.width).toBe(300);
            expect(initialSceneGroup.height).toBe(140);

            const publishedGroupTransforms: Array<{ width?: number; height?: number }> = [];
            const publishedGroupChildren: Array<Record<string, unknown>> = [];
            const subscription = drawingManagerService.group$.subscribe((params) => {
                params.forEach((item) => {
                    publishedGroupTransforms.push({
                        width: item.parent.transform?.width,
                        height: item.parent.transform?.height,
                    });
                    item.children.forEach((child) => {
                        publishedGroupChildren.push(child as unknown as Record<string, unknown>);
                    });
                });
            });

            try {
                const univerAPI = FUniver.newAPI(testBed.univer);
                const sheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
                expect(sheet.ungroupDrawings(['g'])).toBe(true);
                expect(sheetDrawingService.getDrawingByParam(parent)).toBeUndefined();
                expect(render.scene.getObjectIncludeInGroup(groupKey)).toBeUndefined();

                expect(await testBed.commandService.executeCommand(UndoCommand.id)).toBe(true);

                const restoredModelGroup = sheetDrawingService.getDrawingByParam(parent);
                expect(restoredModelGroup?.transform).toMatchObject(legacyBound);
                expect(restoredModelGroup?.groupBaseBound).toEqual(legacyBound);
                expect((sheetDrawingService.getDrawingByParam(child1) as unknown as { source?: string })?.source).toBe('data:image/png;base64,LEGACY_CHILD_PAYLOAD');

                expect(publishedGroupTransforms).toEqual([{ width: 300, height: 140 }]);
                expect(publishedGroupChildren.every((child) => !('source' in child))).toBe(true);

                const restoredSceneGroup = render.scene.getObjectIncludeInGroup(groupKey) as DrawingGroupObject;
                expect(restoredSceneGroup).toBeInstanceOf(DrawingGroupObject);
                expect(restoredSceneGroup.left).toBe(100);
                expect(restoredSceneGroup.top).toBe(100);
                expect(restoredSceneGroup.width).toBe(300);
                expect(restoredSceneGroup.height).toBe(140);
                expect(restoredSceneGroup.getBaseBound()).toEqual(legacyBound);
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            testBed.univer.dispose();
            contextSpy.mockRestore();
        }
    });

    it('restores original standalone child transforms in both model and scene on group undo', async () => {
        const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return new Proxy({
                canvas: this,
                getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
                measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
            }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        });
        const testBed = createSheetsDrawingUiTestBed(undefined, [
            [ICanvasColorService, { useClass: CanvasColorService }],
            [DrawingUpdateController],
        ]);
        try {
            testBed.commandService.registerCommand(CloseImageCropOperation);
            const render = testBed.get(IRenderManagerService).createRender(testBed.unitId);
            render.deactivate();
            testBed.get(DrawingUpdateController);

            const sheetDrawingService = testBed.get(ISheetDrawingService);
            const drawingManagerService = testBed.get(IDrawingManagerService);

            const child1 = {
                ...createSheetDrawing('child-1', 10, 20),
                source: 'data:image/png;base64,STANDALONE_CHILD_PAYLOAD',
                transform: { left: 10, top: 20, width: 80, height: 40, angle: 15, flipX: false },
            };
            const child2 = {
                ...createSheetDrawing('child-2', 110, 80),
                transform: { left: 110, top: 80, width: 60, height: 50, angle: 0, flipX: false },
            };
            await insertDrawings(testBed, [child1, child2]);
            render.scene.addObject(new Image(getDrawingShapeKeyByDrawingSearch(child1), { ...child1.transform }), 7);
            render.scene.addObject(new Image(getDrawingShapeKeyByDrawingSearch(child2), { ...child2.transform }), 7);

            const parent = {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                drawingId: 'group-transformed',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 100, top: 100, width: 200, height: 160, flipX: true },
                groupBaseBound: { left: 0, top: 0, width: 200, height: 160 },
            };

            expect(await testBed.commandService.executeCommand(GroupSheetDrawingCommand.id, [{
                parent,
                children: [
                    { ...child1, groupId: parent.drawingId },
                    { ...child2, groupId: parent.drawingId },
                ],
            }])).toBe(true);

            const publishedUngroupChildren: Array<{ drawingId: string; left?: number; top?: number; flipX?: boolean; hasSource: boolean }> = [];
            const subscription = drawingManagerService.ungroup$.subscribe((params) => {
                params.forEach((item) => {
                    item.children.forEach((child) => {
                        publishedUngroupChildren.push({
                            drawingId: child.drawingId,
                            left: child.transform?.left,
                            top: child.transform?.top,
                            flipX: child.transform?.flipX,
                            hasSource: 'source' in child,
                        });
                    });
                });
            });

            try {
                expect(await testBed.commandService.executeCommand(UndoCommand.id)).toBe(true);

                expect(sheetDrawingService.getDrawingByParam(parent)).toBeUndefined();
                expect(sheetDrawingService.getDrawingByParam(child1)?.transform).toMatchObject(child1.transform);
                expect((sheetDrawingService.getDrawingByParam(child1) as unknown as { source?: string })?.source).toBe('data:image/png;base64,STANDALONE_CHILD_PAYLOAD');
                expect(sheetDrawingService.getDrawingByParam(child2)?.transform).toMatchObject(child2.transform);

                expect(publishedUngroupChildren).toEqual([
                    { drawingId: 'child-1', left: 10, top: 20, flipX: false, hasSource: false },
                    { drawingId: 'child-2', left: 110, top: 80, flipX: false, hasSource: false },
                ]);

                const sceneChild1 = render.scene.getObject(getDrawingShapeKeyByDrawingSearch(child1)) as Image;
                const sceneChild2 = render.scene.getObject(getDrawingShapeKeyByDrawingSearch(child2)) as Image;
                expect(sceneChild1.left).toBe(10);
                expect(sceneChild1.top).toBe(20);
                expect(sceneChild1.flipX).toBe(false);
                expect(sceneChild2.left).toBe(110);
                expect(sceneChild2.top).toBe(80);
                expect(sceneChild2.flipX).toBe(false);
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            testBed.univer.dispose();
            contextSpy.mockRestore();
        }
    });

    it('resets omitted child rotation/flips and restores parent flips in scene on ungroup undo', async () => {
        const contextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return new Proxy({
                canvas: this,
                getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
                measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
            }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        });
        const testBed = createSheetsDrawingUiTestBed(undefined, [
            [ICanvasColorService, { useClass: CanvasColorService }],
            [DrawingUpdateController],
        ]);
        try {
            testBed.commandService.registerCommand(CloseImageCropOperation);
            const render = testBed.get(IRenderManagerService).createRender(testBed.unitId);
            render.deactivate();
            testBed.get(DrawingUpdateController);

            const sheetDrawingService = testBed.get(ISheetDrawingService);

            // Omit angle, flipX, and flipY on child1 and also omit left/top on child2 to verify undo explicitly resets them.
            const child1 = {
                ...createSheetDrawing('child-omitted-1', 100, 100),
                transform: { left: 100, top: 100, width: 100, height: 40 },
            };
            const child2 = {
                ...createSheetDrawing('child-omitted-2', 0, 0),
                transform: { width: 80, height: 40 },
            };

            await insertDrawings(testBed, [child1, child2]);
            const sceneChild1 = new Image(getDrawingShapeKeyByDrawingSearch(child1), { ...child1.transform });
            const sceneChild2 = new Image(getDrawingShapeKeyByDrawingSearch(child2), { left: 0, top: 0, ...child2.transform });
            render.scene.addObject(sceneChild1, 7);
            render.scene.addObject(sceneChild2, 7);

            const parent = {
                unitId: testBed.unitId,
                subUnitId: testBed.subUnitId,
                drawingId: 'g-rot-flip',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 100, top: 100, width: 200, height: 140, angle: 33, flipX: true, flipY: true, skewX: 15, skewY: -5 },
                groupBaseBound: { left: 0, top: 0, width: 200, height: 140 },
            };

            expect(await testBed.commandService.executeCommand(GroupSheetDrawingCommand.id, [{
                parent,
                children: [
                    { ...child1, groupId: parent.drawingId },
                    { ...child2, groupId: parent.drawingId },
                ],
            }])).toBe(true);

            const groupKey = getDrawingShapeKeyByDrawingSearch(parent);
            const initialSceneGroup = render.scene.getObjectIncludeInGroup(groupKey) as DrawingGroupObject;
            expect(initialSceneGroup.angle).toBe(33);
            expect(initialSceneGroup.flipX).toBe(true);
            expect(initialSceneGroup.flipY).toBe(true);
            expect(initialSceneGroup.skewX).toBe(15);
            expect(initialSceneGroup.skewY).toBe(-5);

            const univerAPI = FUniver.newAPI(testBed.univer);
            const sheet = univerAPI.getActiveWorkbook()!.getActiveSheet();
            expect(sheet.ungroupDrawings([parent.drawingId])).toBe(true);
            expect(sceneChild1.angle).toBe(33);
            expect(sceneChild1.flipX).toBe(true);
            expect(sceneChild1.flipY).toBe(true);
            expect(sceneChild2.left).not.toBe(0);
            expect(sceneChild2.top).not.toBe(0);

            expect(await testBed.commandService.executeCommand(UndoCommand.id)).toBe(true);

            const restoredModelGroup = sheetDrawingService.getDrawingByParam(parent);
            expect(restoredModelGroup?.transform).toMatchObject({ angle: 33, flipX: true, flipY: true, skewX: 15, skewY: -5 });

            const restoredSceneGroup = render.scene.getObjectIncludeInGroup(groupKey) as DrawingGroupObject;
            expect(restoredSceneGroup).toBeInstanceOf(DrawingGroupObject);
            expect(restoredSceneGroup.angle).toBe(33);
            expect(restoredSceneGroup.flipX).toBe(true);
            expect(restoredSceneGroup.flipY).toBe(true);
            expect(restoredSceneGroup.skewX).toBe(15);
            expect(restoredSceneGroup.skewY).toBe(-5);

            expect(sceneChild1.angle).toBe(0);
            expect(sceneChild1.flipX).toBe(false);
            expect(sceneChild1.flipY).toBe(false);
            expect(sceneChild2.left).toBe(0);
            expect(sceneChild2.top).toBe(0);
            expect(sceneChild2.angle).toBe(0);
            expect(sceneChild2.flipX).toBe(false);
            expect(sceneChild2.flipY).toBe(false);
        } finally {
            testBed.univer.dispose();
            contextSpy.mockRestore();
        }
    });
});
