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
import type { IDrawingGroupUpdateParam } from '@univerjs/drawing';
import { DrawingTypeEnum, ICommandService, Univer } from '@univerjs/core';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveDrawingUIRotateEnabled } from '../../../utils/rotate-enabled';
import { CancelDrawingGroupOperation, SetDrawingGroupOperation } from '../drawing-group.operation';
import { createDrawing, subUnitId, unitId } from './drawing-test-bed';

function createChartDrawing(drawingId: string, left: number): IDrawingParam {
    return {
        ...createDrawing(drawingId, left),
        drawingType: DrawingTypeEnum.DRAWING_CHART,
    };
}

function createGroupDrawing(drawingId: string, left: number, rotateEnabled?: boolean): IDrawingParam {
    return {
        ...createDrawing(drawingId, left),
        drawingType: DrawingTypeEnum.DRAWING_GROUP,
        transform: {
            left,
            top: 10,
            width: 20,
            height: 30,
            rotateEnabled,
        },
    };
}

function expectNoPersistedRotateEnabled(drawing: IDrawingParam): void {
    expect(Object.prototype.hasOwnProperty.call(drawing.transform ?? {}, 'rotateEnabled')).toBe(false);
}

describe('drawing-group operations', () => {
    let univer: Univer;
    let commandService: ICommandService;
    let drawingManagerService: IDrawingManagerService;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);

        commandService = injector.get(ICommandService);
        commandService.registerCommand(SetDrawingGroupOperation);
        commandService.registerCommand(CancelDrawingGroupOperation);
        drawingManagerService = injector.get(IDrawingManagerService);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('rejects grouping before publication and restores grouping after the check is removed', () => {
        const drawings = [createDrawing('guarded-a', 0), createDrawing('guarded-b', 40)];
        let published = 0;
        const subscription = drawingManagerService.featurePluginGroupUpdate$.subscribe(() => published++);
        const registration = drawingManagerService.registerCommandCheck((command) => command.id !== SetDrawingGroupOperation.id);
        try {
            expect(commandService.syncExecuteCommand(SetDrawingGroupOperation.id, { drawings })).toBe(false);
            expect(published).toBe(0);
            registration.dispose();
            expect(commandService.syncExecuteCommand(SetDrawingGroupOperation.id, { drawings })).toBe(true);
            expect(published).toBe(1);
        } finally {
            registration.dispose();
            subscription.unsubscribe();
        }
    });

    it('groups two selected drawings under a generated group drawing', async () => {
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [createDrawing('image-1', 0), createDrawing('image-2', 30)],
        });

        expect(result).toBe(true);
        expect(groupUpdates).toHaveLength(1);
        expect(groupUpdates[0]).toHaveLength(1);
        expect(groupUpdates[0][0].parent).toMatchObject({
            unitId,
            subUnitId,
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
        });
        expectNoPersistedRotateEnabled(groupUpdates[0][0].parent);
        expect(resolveDrawingUIRotateEnabled(groupUpdates[0][0].parent, {
            getChildren: (drawing) => drawing.drawingId === groupUpdates[0][0].parent.drawingId
                ? groupUpdates[0][0].children
                : drawingManagerService.getDrawingsByGroup(drawing),
        })).toBe(true);

        const childIds: string[] = [];
        for (const child of groupUpdates[0][0].children) {
            childIds.push(child.drawingId);
            expect(child.groupId).toBe(groupUpdates[0][0].parent.drawingId);
        }
        expect(childIds).toEqual(['image-1', 'image-2']);
    });

    it('uses axis-adjusted drawing group bounds when grouping rotated drawings', async () => {
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [
                {
                    ...createDrawing('rot-0', 100),
                    transform: { left: 100, top: 100, width: 100, height: 40, angle: 0 },
                },
                {
                    ...createDrawing('rot-90', 200),
                    transform: { left: 200, top: 200, width: 200, height: 40, angle: 90 },
                },
            ],
        });

        expect(result).toBe(true);
        expect(groupUpdates).toHaveLength(1);
        expect(groupUpdates[0][0].parent.transform).toMatchObject({
            left: 100,
            top: 100,
            width: 220,
            height: 220,
        });
        expect(groupUpdates[0][0].parent.groupBaseBound).toEqual({
            left: 100,
            top: 100,
            width: 220,
            height: 220,
        });
    });

    it('groups chart drawings with regular drawings', async () => {
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [createChartDrawing('chart-1', 0), createDrawing('image-1', 30)],
        });

        expect(result).toBe(true);
        expect(groupUpdates).toHaveLength(1);
        expectNoPersistedRotateEnabled(groupUpdates[0][0].parent);
        expect(resolveDrawingUIRotateEnabled(groupUpdates[0][0].parent, {
            getChildren: (drawing) => drawing.drawingId === groupUpdates[0][0].parent.drawingId
                ? groupUpdates[0][0].children
                : drawingManagerService.getDrawingsByGroup(drawing),
        })).toBe(false);
        expect(groupUpdates[0][0].children.map((child) => child.drawingId)).toEqual(['chart-1', 'image-1']);
        expect(groupUpdates[0][0].children[0]).toMatchObject({
            drawingId: 'chart-1',
            drawingType: DrawingTypeEnum.DRAWING_CHART,
            groupId: groupUpdates[0][0].parent.drawingId,
        });
    });

    it('recomputes nested group rotate capability from current descendants', async () => {
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    staleGroup: {
                        ...createGroupDrawing('staleGroup', 0, false),
                    },
                    'nested-child': {
                        ...createDrawing('nested-child', 10),
                        groupId: 'staleGroup',
                    },
                },
                order: ['staleGroup', 'nested-child'],
            },
        });
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [createGroupDrawing('staleGroup', 0, false), createDrawing('image-1', 30)],
        });

        expect(result).toBe(true);
        expectNoPersistedRotateEnabled(groupUpdates[0][0].parent);
        expect(resolveDrawingUIRotateEnabled(groupUpdates[0][0].parent, {
            getChildren: (drawing) => drawing.drawingId === groupUpdates[0][0].parent.drawingId
                ? groupUpdates[0][0].children
                : drawingManagerService.getDrawingsByGroup(drawing),
        })).toBe(true);
    });

    it('does not create a drawing group from a single selected drawing', async () => {
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [createDrawing('image-1', 0)],
        });

        expect(result).toBe(false);
        expect(groupUpdates).toEqual([]);
    });

    it('ungroups a focused drawing group and restores children to the sheet layer', async () => {
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {},
                order: ['group', 'image-1', 'image-2'],
            },
        });
        drawingManagerService.setDrawingData(unitId, subUnitId, {
            group: {
                unitId,
                subUnitId,
                drawingId: 'group',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 10, top: 20, width: 100, height: 80 },
                groupBaseBound: { left: 10, top: 20, width: 100, height: 80 },
            },
            'image-1': {
                ...createDrawing('image-1', 0),
                groupId: 'group',
            },
            'image-2': {
                ...createDrawing('image-2', 30),
                groupId: 'group',
            },
        });
        drawingManagerService.focusDrawing([{ unitId, subUnitId, drawingId: 'group' }]);
        const ungroupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginUngroupUpdate$.subscribe((update) => ungroupUpdates.push(update));

        const result = await commandService.executeCommand(CancelDrawingGroupOperation.id, {});

        expect(result).toBe(true);
        expect(ungroupUpdates).toHaveLength(1);
        expect(ungroupUpdates[0][0].parent).toMatchObject({
            unitId,
            subUnitId,
            drawingId: 'group',
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
        });

        const childIds: string[] = [];
        for (const child of ungroupUpdates[0][0].children) {
            childIds.push(child.drawingId);
            expect(child.groupId).toBeUndefined();
        }
        expect(childIds).toEqual(['image-1', 'image-2']);
    });

    it('does not ungroup regular drawings', async () => {
        const ungroupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginUngroupUpdate$.subscribe((update) => ungroupUpdates.push(update));

        const result = await commandService.executeCommand(CancelDrawingGroupOperation.id, {
            drawings: [createDrawing('image-1', 0), createDrawing('image-2', 30)],
        });

        expect(result).toBe(false);
        expect(ungroupUpdates).toEqual([]);
    });

    it('rejects grouping or ungrouping drawings locked with allowTransform=false', async () => {
        const groupUpdates: IDrawingGroupUpdateParam[][] = [];
        const ungroupUpdates: IDrawingGroupUpdateParam[][] = [];
        drawingManagerService.featurePluginGroupUpdate$.subscribe((update) => groupUpdates.push(update));
        drawingManagerService.featurePluginUngroupUpdate$.subscribe((update) => ungroupUpdates.push(update));

        expect(await commandService.executeCommand(SetDrawingGroupOperation.id, {
            drawings: [
                { ...createDrawing('locked-img', 0), allowTransform: false },
                createDrawing('free-img', 40),
            ],
        })).toBe(false);
        expect(groupUpdates).toHaveLength(0);

        const lockedGroup = { ...createGroupDrawing('locked-grp', 0), allowTransform: false };
        const freeGroup = createGroupDrawing('grp-with-locked-child', 0);
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    'locked-grp': lockedGroup,
                    'child-free': { ...createDrawing('child-free', 10), groupId: 'locked-grp' },
                    'grp-with-locked-child': freeGroup,
                    'child-locked': { ...createDrawing('child-locked', 10), groupId: 'grp-with-locked-child', allowTransform: false },
                },
                order: ['locked-grp', 'child-free', 'grp-with-locked-child', 'child-locked'],
            },
        });

        expect(await commandService.executeCommand(CancelDrawingGroupOperation.id, { drawings: [lockedGroup] })).toBe(false);
        expect(await commandService.executeCommand(CancelDrawingGroupOperation.id, { drawings: [freeGroup] })).toBe(false);
        expect(ungroupUpdates).toHaveLength(0);
    });
});
