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
import { ICommandService, IUniverInstanceService, Univer, UniverInstanceType } from '@univerjs/core';
import { DrawingManagerService, getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { CanvasColorService, DRAWING_OBJECT_LAYER_INDEX, ICanvasColorService, Image, IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { vi } from 'vitest';
import { DrawingUpdateController } from '../drawing-update.controller';
import { ImageUpdateController } from '../image-update.controller';

export function createBatchUpdateTestBed(kind: 'drawing' | 'image' | 'both' = 'drawing') {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue(new Proxy({}, { get: () => () => {} }) as CanvasRenderingContext2D);
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
    const renderManager = injector.get(IRenderManagerService);
    const manager = injector.get(IDrawingManagerService);
    univer.createUnit(UniverInstanceType.UNIVER_DOC, { id: 'batch-unit', body: { dataStream: '\r\n' } });
    const render = renderManager.createRender('batch-unit');
    render.deactivate();
    const scene = render.scene;
    const command = injector.get(ICommandService);
    const instance = injector.get(IUniverInstanceService);
    const controllers: (DrawingUpdateController | ImageUpdateController)[] = [];
    if (kind !== 'image') {
        controllers.push(new DrawingUpdateController(instance, command, renderManager, manager));
    }
    if (kind !== 'drawing') {
        controllers.push(new ImageUpdateController(command, renderManager, manager, instance, {} as never));
    }

    function addDrawings(drawings: IDrawingParam[], layer = DRAWING_OBJECT_LAYER_INDEX) {
        manager.setDrawingData('batch-unit', 'batch-sheet', {
            ...manager.getDrawingData('batch-unit', 'batch-sheet'),
            ...Object.fromEntries(drawings.map((drawing) => [drawing.drawingId, drawing])),
        });
        return drawings.map((drawing) => {
            const shape = new Image(getDrawingShapeKeyByDrawingSearch(drawing), { ...drawing.transform, left: 0 });
            scene.addObject(shape, layer);
            return shape;
        });
    }

    return {
        univer,
        scene,
        manager,
        renderManager,
        addDrawings,
        dispose() {
            controllers.forEach((controller) => controller.dispose());
            univer.dispose();
            canvas.mockRestore();
        },
    };
}
