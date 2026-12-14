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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import { CustomDecorationType, ICommandService, IPermissionService, IUniverInstanceService, Univer, UniverInstanceType, UserManagerService } from '@univerjs/core';
import {
    RichTextEditingMutation,
    setDocumentPermissionValue,
    UniverDocsPlugin,
} from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import {
    DeleteCommentMutation,
    IThreadCommentAuthzService,
    IThreadCommentDataSourceService,
    ThreadCommentAuthzService,
    ThreadCommentDataSourceService,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeleteDocCommentComment } from '../delete-doc-comment.command';

function createDocData(id: string): IDocumentData {
    return {
        id,
        body: {
            dataStream: 'Hello world\r\n',
            customDecorations: [{ id: 'c1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }],
        },
        documentStyle: {
            pageSize: { width: 100, height: 100 },
            marginTop: 0,
            marginBottom: 0,
            marginLeft: 0,
            marginRight: 0,
        },
    };
}

describe('DeleteDocCommentComment', () => {
    let univer: Univer;
    let injector: ReturnType<Univer['__getInjector']>;
    let commandService: ICommandService;

    beforeEach(() => {
        univer = new Univer();
        univer.registerPlugin(UniverDocsPlugin);
        injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([IThreadCommentAuthzService, { useClass: ThreadCommentAuthzService }]);
        injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
        injector.add([ThreadCommentModel]);
        commandService = injector.get(ICommandService);
        commandService.registerCommand(DeleteDocCommentComment);
        commandService.registerCommand(DeleteCommentMutation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('removes the comment decoration from the document', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, { unitId: 'doc-1', commentId: 'c1' });

        expect(ok).toBe(true);
        expect(doc.getBody()?.customDecorations).toEqual([]);
    });

    it('rejects an incomplete delete request without changing the document', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id);

        expect(ok).toBe(false);
        expect(doc.getBody()?.customDecorations).toEqual([{ id: 'c1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }]);
    });

    it('deletes the thread and decoration together for a commenter without Edit permission', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        injector.get(UserManagerService).setCurrentUser({ userID: 'user-1', name: 'User 1' });
        const permissions = injector.get(IPermissionService);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Comment, true);

        const threadCommentModel = injector.get(ThreadCommentModel);
        threadCommentModel.addComment('doc-1', DEFAULT_DOC_SUBUNIT_ID, {
            id: 'c1',
            threadId: 'thread-1',
            ref: 'Hello',
            unitId: 'doc-1',
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            dT: '2026-06-17T00:00:00.000Z',
            personId: 'user-1',
            text: { dataStream: 'Comment\r\n' },
        });
        const deleteThread = vi.fn(async () => true);
        injector.get(IThreadCommentDataSourceService).dataSource = {
            addComment: async (comment) => comment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment: async () => true,
            deleteThread,
            listComments: async () => [],
            saveCommentToSnapshot: (comment) => comment,
        };

        const outgoing: string[] = [];
        const listener = commandService.onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info.id);
            }
        });
        try {
            const ok = await commandService.executeCommand(DeleteDocCommentComment.id, {
                unitId: 'doc-1',
                subUnitId: DEFAULT_DOC_SUBUNIT_ID,
                commentId: 'c1',
                deleteThread: true,
            });
            expect(ok).toBe(true);
            expect(deleteThread).toHaveBeenCalledWith('doc-1', DEFAULT_DOC_SUBUNIT_ID, 'thread-1');
            expect(outgoing).toEqual([RichTextEditingMutation.id, DeleteCommentMutation.id]);
            expect(doc.getBody()?.customDecorations).toEqual([]);
            expect(threadCommentModel.getComment('doc-1', DEFAULT_DOC_SUBUNIT_ID, 'c1')).toBeUndefined();
        } finally {
            listener.dispose();
        }
    });

    it('rejects deleteThread when comment authz denies deletion', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        const threadCommentModel = injector.get(ThreadCommentModel);
        threadCommentModel.addComment('doc-1', DEFAULT_DOC_SUBUNIT_ID, {
            id: 'c1',
            threadId: 'thread-1',
            ref: 'Hello',
            unitId: 'doc-1',
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            dT: '2026-06-17T00:00:00.000Z',
            personId: 'user-1',
            text: { dataStream: 'Comment\r\n' },
        });
        injector.get(IThreadCommentAuthzService).registerAuthz(UniverInstanceType.UNIVER_DOC, {
            canRead: () => true,
            canWrite: (action) => action !== 'delete',
        });
        const deleteThread = vi.fn(async () => true);
        injector.get(IThreadCommentDataSourceService).dataSource = {
            addComment: async (comment) => comment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment: async () => true,
            deleteThread,
            listComments: async () => [],
            saveCommentToSnapshot: (comment) => comment,
        };

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, {
            unitId: 'doc-1',
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            commentId: 'c1',
            deleteThread: true,
        });
        expect(ok).toBe(false);
        expect(deleteThread).not.toHaveBeenCalled();
        expect(doc.getBody()?.customDecorations).toHaveLength(1);
        expect(threadCommentModel.getComment('doc-1', DEFAULT_DOC_SUBUNIT_ID, 'c1')).toBeDefined();
    });
});
