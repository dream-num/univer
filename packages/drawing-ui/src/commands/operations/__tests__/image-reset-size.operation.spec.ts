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
import { ImageResetSizeOperation } from '../image-reset-size.operation';
import { subUnitId, unitId } from './drawing-test-bed';

describe('image-reset-size operations', () => {
    let univer: Univer;
    let commandService: ICommandService;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();

        commandService = injector.get(ICommandService);
        commandService.registerCommand(ImageResetSizeOperation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('publishes image reset-size operation for selected image drawings', async () => {
        const executedCommands: ICommandInfo[] = [];
        commandService.onCommandExecuted((command) => executedCommands.push(command));
        const selectedImages = [
            { unitId, subUnitId, drawingId: 'image-1' },
            { unitId, subUnitId, drawingId: 'image-2' },
        ];

        expect(await commandService.executeCommand(ImageResetSizeOperation.id, selectedImages)).toBe(true);

        expect(executedCommands).toEqual([{
            id: ImageResetSizeOperation.id,
            type: ImageResetSizeOperation.type,
            params: selectedImages,
        }]);
    });
});
