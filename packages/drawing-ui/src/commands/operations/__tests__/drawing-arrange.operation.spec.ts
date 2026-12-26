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

import type { IDrawingOrderUpdateParam } from '@univerjs/drawing';
import { ArrangeTypeEnum, ICommandService, Univer } from '@univerjs/core';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    SetDrawingArrangeBackOperation,
    SetDrawingArrangeBackwardOperation,
    SetDrawingArrangeForwardOperation,
    SetDrawingArrangeFrontOperation,
    SetDrawingArrangeOperation,
} from '../drawing-arrange.operation';
import { createDrawing, subUnitId, unitId } from './drawing-test-bed';

describe('drawing-arrange operations', () => {
    let univer: Univer;
    let commandService: ICommandService;
    let drawingManagerService: IDrawingManagerService;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);

        commandService = injector.get(ICommandService);
        commandService.registerCommand(SetDrawingArrangeOperation);
        commandService.registerCommand(SetDrawingArrangeFrontOperation);
        commandService.registerCommand(SetDrawingArrangeForwardOperation);
        commandService.registerCommand(SetDrawingArrangeBackOperation);
        commandService.registerCommand(SetDrawingArrangeBackwardOperation);
        drawingManagerService = injector.get(IDrawingManagerService);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('requests a layer-order change for the selected drawings', async () => {
        const orderUpdates: IDrawingOrderUpdateParam[] = [];
        drawingManagerService.featurePluginOrderUpdate$.subscribe((update) => orderUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingArrangeOperation.id, {
            arrangeType: ArrangeTypeEnum.front,
            drawings: [createDrawing('image-1', 0), createDrawing('image-2', 30)],
        });

        expect(result).toBe(true);
        expect(orderUpdates).toEqual([{
            unitId,
            subUnitId,
            drawingIds: ['image-1', 'image-2'],
            arrangeType: ArrangeTypeEnum.front,
        }]);
    });

    it('uses the focused drawings when arranging from the front command', async () => {
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    'image-1': createDrawing('image-1', 0),
                    'image-2': createDrawing('image-2', 30),
                },
                order: ['image-1', 'image-2'],
            },
        });
        drawingManagerService.focusDrawing([
            { unitId, subUnitId, drawingId: 'image-1' },
            { unitId, subUnitId, drawingId: 'image-2' },
        ]);
        const orderUpdates: IDrawingOrderUpdateParam[] = [];
        drawingManagerService.featurePluginOrderUpdate$.subscribe((update) => orderUpdates.push(update));

        const result = await commandService.executeCommand(SetDrawingArrangeFrontOperation.id);

        expect(result).toBe(true);
        expect(orderUpdates).toEqual([{
            unitId,
            subUnitId,
            drawingIds: ['image-1', 'image-2'],
            arrangeType: ArrangeTypeEnum.front,
        }]);
    });

    it('uses focused drawings for forward, backward and back layer commands', async () => {
        drawingManagerService.registerDrawingData(unitId, {
            [subUnitId]: {
                data: {
                    'image-1': createDrawing('image-1', 0),
                    'image-2': createDrawing('image-2', 30),
                },
                order: ['image-1', 'image-2'],
            },
        });
        drawingManagerService.focusDrawing([
            { unitId, subUnitId, drawingId: 'image-1' },
            { unitId, subUnitId, drawingId: 'image-2' },
        ]);
        const orderUpdates: IDrawingOrderUpdateParam[] = [];
        drawingManagerService.featurePluginOrderUpdate$.subscribe((update) => orderUpdates.push(update));

        expect(await commandService.executeCommand(SetDrawingArrangeForwardOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingArrangeBackwardOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingArrangeBackOperation.id)).toBe(true);

        const arrangeTypes: ArrangeTypeEnum[] = [];
        for (const update of orderUpdates) {
            arrangeTypes.push(update.arrangeType as ArrangeTypeEnum);
            expect(update).toMatchObject({
                unitId,
                subUnitId,
                drawingIds: ['image-1', 'image-2'],
            });
        }
        expect(arrangeTypes).toEqual([
            ArrangeTypeEnum.forward,
            ArrangeTypeEnum.backward,
            ArrangeTypeEnum.back,
        ]);
    });
});
