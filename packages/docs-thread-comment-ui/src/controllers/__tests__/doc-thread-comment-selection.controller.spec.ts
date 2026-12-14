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

import type { Univer } from '@univerjs/core';
import { CustomDecorationType, ICommandService } from '@univerjs/core';
import { SetTextSelectionsOperation } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { ThreadCommentPanelService } from '@univerjs/thread-comment-ui';
import { ISidebarService } from '@univerjs/ui';
import { afterEach, describe, expect, it } from 'vitest';
import {
    createDocCommentTestBed,
    createDocData,
    createThread,
    DOC_ID,
} from '../../__tests__/create-doc-comment-test-bed';
import { ShowCommentPanelOperation } from '../../commands/operations/show-comment-panel.operation';
import { DocThreadCommentService } from '../../services/doc-thread-comment.service';
import { DocThreadCommentSelectionController } from '../doc-thread-comment-selection.controller';

describe('DocThreadCommentSelectionController', () => {
    let univer: Univer;

    function setup(data = createDocData([])) {
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        const { get, injector, threadCommentModel } = testBed;
        for (const { id } of data.body?.customDecorations ?? []) {
            threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread(id, id));
        }

        const commands = get(ICommandService);
        commands.registerCommand(SetTextSelectionsOperation);
        commands.registerCommand(ShowCommentPanelOperation);
        injector.add([DocThreadCommentSelectionController]);

        const moveCaret = (offset: number) => commands.executeCommand(SetTextSelectionsOperation.id, {
            unitId: DOC_ID,
            ranges: [{ startOffset: offset, endOffset: offset, collapsed: true }],
        });

        return { get, commands, moveCaret, panelService: get(ThreadCommentPanelService) };
    }

    afterEach(() => univer.dispose());

    it('opens the innermost comment without requesting focus when the caret enters its range', async () => {
        const data = createDocData([]);
        data.body!.customDecorations = [
            { id: 'outer', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 10 },
            { id: 'older', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 5 },
            { id: 'newest', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 5 },
            { id: 'not-comment', type: CustomDecorationType.DELETED, startIndex: 0, endIndex: 5 },
        ];
        const { get, commands, moveCaret, panelService } = setup(data);
        get(DocThreadCommentSelectionController);
        await moveCaret(1);

        expect(panelService.activeCommentId?.commentId).toBe('newest');
        const sidebar = get(ISidebarService);
        expect(sidebar.visible).toBe(true);
        expect(sidebar.options.autoFocus).toBe(false);

        sidebar.close();
        await commands.executeCommand(ShowCommentPanelOperation.id);
        expect(sidebar.visible).toBe(true);
        expect(sidebar.options.autoFocus).not.toBe(false);
    });

    it('clears the active comment when the caret moves outside its range', async () => {
        const { get, moveCaret, panelService } = setup(createDocData(['c1']));
        get(DocThreadCommentSelectionController);
        await moveCaret(1);
        expect(panelService.activeCommentId?.commentId).toBe('c1');

        await moveCaret(10);
        expect(panelService.activeCommentId).toBeUndefined();
    });

    it('keeps the unsaved comment active when the caret moves', async () => {
        const { get, moveCaret, panelService } = setup();
        get(DocThreadCommentSelectionController);
        const service = get(DocThreadCommentService);
        const draft = { ...createThread('', 'Draft'), startOffset: 0, endOffset: 5, collapsed: false };
        service.startAdd(draft);
        panelService.setActiveComment({ unitId: DOC_ID, subUnitId: DEFAULT_DOC_SUBUNIT_ID, commentId: draft.id });

        await moveCaret(10);
        expect(panelService.activeCommentId?.commentId).toBe(draft.id);
        expect(service.addingComment).toEqual(draft);
    });
});
