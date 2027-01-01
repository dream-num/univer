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
import { createDocsEditorTestBed } from '../../../__tests__/create-docs-editor-test-bed';

describe('MobileDocMoveCursorController', () => {
    // The mobile editor hides the caret once a selection is published as not being edited.
    it.each([
        ['mobile', true],
        ['desktop', false],
    ] as const)('moves the caret and the selection by key on %s', async (platform, isEditing) => {
        const { dispose, getSelection, press, selectionRenderService } = await createDocsEditorTestBed(platform);
        try {
            await press('ArrowLeft');
            expect(getSelection()).toEqual([[4, 4]]);
            expect(selectionRenderService.isEditing).toBe(isEditing);

            await press('ArrowLeft', { shiftKey: true });
            expect(getSelection()).toEqual([[3, 4]]);
            expect(selectionRenderService.isEditing).toBe(isEditing);
        } finally {
            dispose();
        }
    });
});
