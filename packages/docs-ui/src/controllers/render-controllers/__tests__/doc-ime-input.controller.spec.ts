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

import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IIMEInputCommandParams } from '../../../commands/commands/ime-input.command';
import { IMEInputCommand } from '../../../commands/commands/ime-input.command';
import { DocIMEInputManagerService } from '../../../services/doc-ime-input-manager.service';
import { DocIMEInputController } from '../doc-ime-input.controller';
import { createEditor, installCanvasMetrics } from './create-doc-render-editor';

describe('doc ime input controller', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        installCanvasMetrics();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it.each([
        { scenario: 'identical final candidate', updates: ['한'], final: '한', expectedWrites: ['한'] },
        { scenario: 'different final candidate', updates: ['ㅎ'], final: '한', expectedWrites: ['ㅎ', '한'] },
        { scenario: 'cancelled candidate', updates: ['nihao', ''], final: '', expectedWrites: ['nihao', ''] },
        { scenario: 'empty composition', updates: [], final: '', expectedWrites: [] },
    ])('commits only confirmed text for $scenario', async ({ updates, final, expectedWrites }) => {
        const editor = createEditor(2, false);
        onTestFinished(() => editor.dispose());
        const { render, input, model, commands, selection } = editor;
        render.with(DocIMEInputController);
        const ime = render.with(DocIMEInputManagerService);
        const before = model.getBody()!.dataStream;
        const writes: IIMEInputCommandParams[] = [];
        const listener = commands.onCommandExecuted(({ id, params }) => {
            if (id === IMEInputCommand.id) writes.push(params as IIMEInputCommandParams);
        });
        const committed: string[] = [];
        const subscription = editor.stateChanges.subscribe((state) => {
            if (state?.isCompositionEnd && state.trigger === IMEInputCommand.id) committed.push(model.getBody()!.dataStream);
        });
        onTestFinished(() => {
            listener.dispose();
            subscription.unsubscribe();
        });

        selection.focus();
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        for (const text of updates) {
            input.textContent = text;
            input.dispatchEvent(new CompositionEvent('compositionupdate', { data: text }));
            await vi.advanceTimersByTimeAsync(0);
        }
        input.dispatchEvent(new CompositionEvent('compositionend', { data: final }));
        await vi.advanceTimersByTimeAsync(0);

        const expected = before.slice(0, 5) + final + before.slice(5);
        expect(model.getBody()!.dataStream).toBe(expected);
        expect(writes.map(({ newText }) => newText)).toEqual(expectedWrites);
        expect(committed).toEqual(final ? [expected] : []);
        expect(ime.getActiveRange()).toBeNull();
        if (!final && updates.length) {
            expect(writes[1]).toMatchObject({ isCompositionCanceled: true, oldTextLen: updates[0].length });
        }
    });
});
