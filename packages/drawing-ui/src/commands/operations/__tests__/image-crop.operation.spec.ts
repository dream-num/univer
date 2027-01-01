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

import type { ICommandInfo } from '@univerjs/core';
import { ICommandService, Univer } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    AutoImageCropOperation,
    CloseImageCropOperation,
    CropType,
    OpenImageCropOperation,
} from '../image-crop.operation';
import { subUnitId, unitId } from './drawing-test-bed';

describe('image-crop operations', () => {
    let univer: Univer;
    let commandService: ICommandService;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();

        commandService = injector.get(ICommandService);
        commandService.registerCommand(OpenImageCropOperation);
        commandService.registerCommand(CloseImageCropOperation);
        commandService.registerCommand(AutoImageCropOperation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('publishes image crop lifecycle operations with the target drawing and crop mode', async () => {
        const executedCommands: ICommandInfo[] = [];
        commandService.onCommandExecuted((command) => executedCommands.push(command));
        const targetDrawing = { unitId, subUnitId, drawingId: 'image-1' };

        expect(await commandService.executeCommand(OpenImageCropOperation.id, targetDrawing)).toBe(true);
        expect(await commandService.executeCommand(AutoImageCropOperation.id, { cropType: CropType.R16_9 })).toBe(true);
        expect(await commandService.executeCommand(CloseImageCropOperation.id, { isAuto: true })).toBe(true);

        expect(executedCommands).toEqual([
            {
                id: OpenImageCropOperation.id,
                type: OpenImageCropOperation.type,
                params: targetDrawing,
            },
            {
                id: AutoImageCropOperation.id,
                type: AutoImageCropOperation.type,
                params: { cropType: CropType.R16_9 },
            },
            {
                id: CloseImageCropOperation.id,
                type: CloseImageCropOperation.type,
                params: { isAuto: true },
            },
        ]);
    });
});
