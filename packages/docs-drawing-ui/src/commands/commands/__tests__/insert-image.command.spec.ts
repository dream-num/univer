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

import { describe, expect, it } from 'vitest';
import {
    DocDrawingUpdateRenderController,
} from '../../../controllers/render-controllers/doc-drawing-update.render-controller';
import { InsertDocImageCommand } from '../insert-image.command';
import { createBaseDocData, setupDrawingTestBed } from './drawing-test-bed';

class TestDocDrawingUpdateRenderController {
    private _inserted = false;

    get inserted(): boolean {
        return this._inserted;
    }

    insertDocImage(): boolean {
        this._inserted = true;
        return true;
    }
}

describe('insert-image.command', () => {
    it('inserts an image through the current doc render controller', async () => {
        const testBed = setupDrawingTestBed(createBaseDocData(), [
            [DocDrawingUpdateRenderController, { useClass: TestDocDrawingUpdateRenderController as never }],
        ]);
        const updateController = testBed.injector.get(DocDrawingUpdateRenderController) as unknown as TestDocDrawingUpdateRenderController;

        expect(await testBed.commandService.executeCommand(InsertDocImageCommand.id, { files: null })).toBe(true);
        expect(updateController.inserted).toBe(true);

        testBed.univer.dispose();
    });
});
