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
import type { IThreadComment } from '@univerjs/thread-comment';
import {
    ICommandService,
    Injector,
    IPermissionService,
    IUniverInstanceService,
    JSONX,
    TextXActionType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocReviewService,
    DocSelectionManagerService,
    ReviewDocumentRevisionCommand,
    RichTextEditingMutation,
    setDocumentPermissionValue,
    UniverDocsPlugin,
} from '@univerjs/docs';
import {
    AddDocCommentDecorationMutation,
    CreateDocTextRangeCommentCommand,
    DEFAULT_DOC_SUBUNIT_ID,
} from '@univerjs/docs-thread-comment';
import { FDocument } from '@univerjs/docs/facade';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import {
    AddCommentMutation,
    IThreadCommentDataSourceService,
    ThreadCommentDataSourceService,
    ThreadCommentFacadeService,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import { SetActiveCommentOperation, ThreadCommentPanelService } from '@univerjs/thread-comment-ui';
import { ContextMenuHostService, DesktopSidebarService, IContextMenuHostService, ISidebarService } from '@univerjs/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddDocCommentComment } from '../add-doc-comment.command';
import '@univerjs/docs-thread-comment/facade';

const DOC_ID = 'doc-add-comment-test';

function createDocData(): IDocumentData {
    return {
        id: DOC_ID,
        body: {
            dataStream: 'Hello world\r\n',
            textRuns: [],
            paragraphs: [{ startIndex: 11, paragraphId: 'greeting' }],
            sectionBreaks: [],
            customBlocks: [],
            customDecorations: [],
        },
        headers: {
            'header-one': {
                headerId: 'header-one',
                body: { dataStream: 'Title\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'title' }] },
            },
        },
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

function createComment(id = 'comment-1'): IThreadComment {
    return {
        id,
        threadId: '',
        ref: '',
        unitId: DOC_ID,
        subUnitId: DEFAULT_DOC_SUBUNIT_ID,
        dT: '2026-06-17T00:00:00.000Z',
        personId: 'user-1',
        text: {
            dataStream: 'Please revise this wording.\r\n',
        },
    };
}

describe('AddDocCommentComment', () => {
    let container: Injector;
    let injector: Injector;
    let get: Injector['get'];
    let commandService: ICommandService;

    function getDocBody() {
        const univerInstanceService = get(IUniverInstanceService);
        return univerInstanceService.getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)?.getBody();
    }

    beforeEach(() => {
        container = new Injector([[Univer]]);
        const univer = container.get(Univer);
        univer.registerPlugin(UniverDocsPlugin);
        injector = univer.__getInjector();
        get = injector.get.bind(injector);

        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
        injector.add([ThreadCommentModel]);
        injector.add([ThreadCommentFacadeService]);
        injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
        injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
        injector.add([ThreadCommentPanelService]);

        univer.createUnit(UniverInstanceType.UNIVER_DOC, createDocData());
        get(IUniverInstanceService).focusUnit(DOC_ID);

        commandService = get(ICommandService);
        commandService.registerCommand(AddDocCommentComment);
        commandService.registerCommand(ReviewDocumentRevisionCommand);
        commandService.registerCommand(CreateDocTextRangeCommentCommand);
        commandService.registerCommand(AddDocCommentDecorationMutation);
        commandService.registerCommand(AddCommentMutation);
        commandService.registerCommand(SetActiveCommentOperation);
    });

    afterEach(() => {
        container.dispose();
    });

    it.each(['direct', 'suggest'] as const)('adds a range comment in %s mode and makes it active', async (mode) => {
        const doc = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID)!;
        get(DocReviewService).setWriteMode(doc, mode);
        const comment = createComment();
        const result = await commandService.executeCommand(AddDocCommentComment.id, {
            unitId: DOC_ID,
            comment,
            range: {
                startOffset: 0,
                endOffset: 5,
                collapsed: false,
            },
        });

        expect(result).toBe(true);
        expect(doc.getBody()?.revisions).toBeUndefined();

        const thread = get(ThreadCommentModel).getThread(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, comment.id);
        expect(thread?.root).toMatchObject({
            id: comment.id,
            threadId: comment.id,
            unitId: DOC_ID,
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            personId: 'user-1',
            text: {
                dataStream: 'Please revise this wording.\r\n',
            },
        });

        expect(getDocBody()?.customDecorations).toEqual([
            expect.objectContaining({
                id: comment.id,
                startIndex: 0,
                endIndex: 4,
            }),
        ]);

        expect(get(ThreadCommentPanelService).activeCommentId).toEqual({
            unitId: DOC_ID,
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            commentId: comment.id,
        });
    });

    function useServerComments() {
        get(IThreadCommentDataSourceService).dataSource = {
            addComment: async (comment) => comment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment: async () => true,
            listComments: async () => [],
            saveCommentToSnapshot: (comment) => comment,
        };
    }

    it('allows a commenter to create an anchored comment through the range facade', async () => {
        useServerComments();
        const permissions = get(IPermissionService);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, true);
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)!;
        const range = injector.createInstance(FDocument, document).getTextRange(0, 5);
        const add = vi.spyOn(get(IThreadCommentDataSourceService), 'addComment');
        const outgoing: string[] = [];
        const listener = get(ICommandService).onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info.id);
            }
        });
        try {
            expect(await range.createCommentAsync('', { attachments: ['file'], id: 'file-only' })).toBe(true);
            expect(range.getComments()).toMatchObject([{ root: { id: 'file-only', attachments: ['file'] } }]);
            expect(outgoing).toEqual([RichTextEditingMutation.id, AddCommentMutation.id]);
            setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, false);
            expect(await range.createCommentAsync('Denied')).toBe(false);
            expect(add).toHaveBeenCalledTimes(1);
            expect(range.getComments()).toHaveLength(1);
        } finally {
            listener.dispose();
        }
    });

    it('allows a commenter to add a comment anchor and synchronizes decoration and comment together', async () => {
        useServerComments();
        const permissions = get(IPermissionService);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Edit, false);
        const outgoing: Array<{ id: string; params?: object }> = [];
        const listener = commandService.onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info);
            }
        });
        const params = { unitId: DOC_ID, comment: createComment(), range: { startOffset: 1, endOffset: 5, collapsed: false } };
        try {
            setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, false);
            expect(await commandService.executeCommand(AddDocCommentComment.id, params)).toBe(false);
            expect(outgoing).toEqual([]);
            setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, true);
            expect(await commandService.executeCommand(AddDocCommentComment.id, params)).toBe(true);
            expect(outgoing).toMatchObject([
                { id: RichTextEditingMutation.id },
                { id: AddCommentMutation.id, params: { unitId: DOC_ID, subUnitId: DEFAULT_DOC_SUBUNIT_ID } },
            ]);
            expect(getDocBody()).toMatchObject({
                dataStream: 'Hello world\r\n',
                customDecorations: [{ id: params.comment.id, startIndex: 1, endIndex: 4 }],
            });
        } finally {
            listener.dispose();
        }
    });

    it.each(['ui', 'range'])('moves the pending %s anchor with remote edits and publishes both mutations together', async (entry) => {
        const permissions = get(IPermissionService);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, true);
        useServerComments();
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)!;
        const doc = injector.createInstance(FDocument, document);
        const outgoing: object[] = [];
        const listener = commandService.onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info);
            }
        });
        try {
            vi.spyOn(get(IThreadCommentDataSourceService), 'addComment').mockImplementationOnce(async (comment) => {
                commandService.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: DOC_ID,
                    actions: JSONX.getInstance().editOp([
                        { t: TextXActionType.INSERT, len: 2, body: { dataStream: 'AB' } },
                        { t: TextXActionType.RETAIN, len: 5 },
                        { t: TextXActionType.INSERT, len: 1, body: { dataStream: '!' } },
                    ]),
                    textRanges: null,
                }, { fromCollab: true });
                return { ...comment, threadId: comment.id };
            });
            const result = entry === 'ui'
                ? await commandService.executeCommand(AddDocCommentComment.id, {
                    unitId: DOC_ID,
                    comment: createComment(),
                    range: { startOffset: 0, endOffset: 5, collapsed: false },
                })
                : await doc.getTextRange(0, 5).createCommentAsync('Review', { id: 'comment-1' });
            expect(result).toBe(true);
            expect(getDocBody()).toMatchObject({
                dataStream: 'ABHello! world\r\n',
                customDecorations: [{ id: 'comment-1', startIndex: 2, endIndex: 6 }],
            });
            expect(doc.getTextRange(0, 2).getComments()).toEqual([]);
            expect(doc.getTextRange(2, 7).getComments()).toHaveLength(1);
            expect(outgoing).toMatchObject([
                { id: RichTextEditingMutation.id },
                { id: AddCommentMutation.id, params: { comment: { startOffset: 2, endOffset: 7 } } },
            ]);
        } finally {
            listener.dispose();
        }
    });

    it.each(['permission', 'deletion'])('discards only the newly saved root after an intervening %s change', async (change) => {
        const source = get(IThreadCommentDataSourceService);
        const cleanup = vi.spyOn(source, 'deleteComment');
        vi.spyOn(source, 'addComment').mockImplementationOnce(async (comment) => {
            if (change === 'permission') {
                setDocumentPermissionValue(get(IPermissionService), DOC_ID, DOC_ID, UnitAction.Comment, false);
            } else {
                commandService.syncExecuteCommand(RichTextEditingMutation.id, {
                    unitId: DOC_ID,
                    actions: JSONX.getInstance().editOp([{ t: TextXActionType.DELETE, len: 5 }]),
                    textRanges: null,
                }, { fromCollab: true });
            }
            return { ...comment, id: 'saved', threadId: 'saved-thread' };
        });
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)!;
        const range = injector.createInstance(FDocument, document).getTextRange(0, 5);
        expect(await range.createCommentAsync('Review')).toBe(false);
        expect(cleanup).toHaveBeenCalledExactlyOnceWith(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, 'saved-thread', 'saved');
        expect(get(ThreadCommentModel).getUnit(DOC_ID)).toEqual([]);
        expect(getDocBody()?.customDecorations).toEqual([]);
    });

    it('does not delete a previously published root when the server reuses its ID', async () => {
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)!;
        const range = injector.createInstance(FDocument, document).getTextRange(0, 5);
        expect(await range.createCommentAsync('Existing', { id: 'published' })).toBe(true);
        const source = get(IThreadCommentDataSourceService);
        const cleanup = vi.spyOn(source, 'deleteComment');
        vi.spyOn(source, 'addComment').mockImplementationOnce(async (comment) => {
            setDocumentPermissionValue(get(IPermissionService), DOC_ID, DOC_ID, UnitAction.Comment, false);
            return { ...comment, id: 'published', threadId: 'published' };
        });
        expect(await range.createCommentAsync('Retry')).toBe(false);
        expect(cleanup).not.toHaveBeenCalled();
        expect(range.getComments()).toMatchObject([{ root: { id: 'published' } }]);
    });

    it('keeps a file-only editor comment in the selected header', async () => {
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC)!;
        const doc = injector.createInstance(FDocument, document);
        const header = doc.getTextRange(0, 5, 'header-one');
        expect(await header.createCommentAsync('', { attachments: ['file'] })).toBe(true);
        expect(header.getComments()).toMatchObject([{ root: { attachments: ['file'] } }]);
        expect(doc.getTextRange(0, 5).getComments()).toEqual([]);
        expect(getDocBody()?.customDecorations).toEqual([]);
    });

    it('uses the server-assigned id for the document anchor', async () => {
        const selectionManager = get(DocSelectionManagerService);
        selectionManager.__TEST_ONLY_setCurrentSelection({
            unitId: DOC_ID,
            subUnitId: DOC_ID,
        });
        selectionManager.__TEST_ONLY_add([{
            startOffset: 0,
            endOffset: 5,
            collapsed: false,
            isActive: true,
            segmentId: '',
            style: null as never,
        }]);
        get(IThreadCommentDataSourceService).dataSource = {
            addComment: vi.fn(async (comment: IThreadComment) => ({
                ...comment,
                id: 'server-comment-id',
                threadId: 'server-comment-id',
            })),
            updateComment: vi.fn(),
            resolveComment: vi.fn(),
            deleteComment: vi.fn(),
            listComments: vi.fn(),
            saveCommentToSnapshot: (value) => value,
        };

        const result = await commandService.executeCommand(AddDocCommentComment.id, {
            unitId: DOC_ID,
            comment: createComment('client-comment-id'),
            range: { startOffset: 0, endOffset: 5, collapsed: false },
        });

        expect(result).toBe(true);
        expect(getDocBody()?.customDecorations).toEqual([
            expect.objectContaining({ id: 'server-comment-id' }),
        ]);
        expect(get(ThreadCommentModel).getThread(
            DOC_ID,
            DEFAULT_DOC_SUBUNIT_ID,
            'server-comment-id'
        )?.root.id).toBe('server-comment-id');
        expect(get(ThreadCommentPanelService).activeCommentId?.commentId).toBe('server-comment-id');
    });

    it('rejects a collapsed explicit range before writing to the data source', async () => {
        const comment = createComment('comment-without-range');
        const addComment = vi.fn(async (value: IThreadComment) => value);
        get(IThreadCommentDataSourceService).dataSource = {
            addComment,
            updateComment: vi.fn(),
            resolveComment: vi.fn(),
            deleteComment: vi.fn(),
            listComments: vi.fn(),
            saveCommentToSnapshot: (value) => value,
        };
        const result = await commandService.executeCommand(AddDocCommentComment.id, {
            unitId: DOC_ID,
            comment,
            range: {
                startOffset: 5,
                endOffset: 5,
                collapsed: true,
            },
        });
        const outOfBounds = await commandService.executeCommand(AddDocCommentComment.id, {
            unitId: DOC_ID,
            comment,
            range: {
                startOffset: 0,
                endOffset: 100,
                collapsed: false,
            },
        });

        expect(result).toBe(false);
        expect(outOfBounds).toBe(false);
        expect(get(ThreadCommentModel).getThread(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, comment.id)).toBeUndefined();
        expect(getDocBody()?.customDecorations).toEqual([]);
        expect(get(ThreadCommentPanelService).activeCommentId).toBeUndefined();
        expect(addComment).not.toHaveBeenCalled();
    });

    it('creates an agent-supplied text-range comment with queryable offsets', async () => {
        const result = await commandService.executeCommand(CreateDocTextRangeCommentCommand.id, {
            unitId: DOC_ID,
            range: { startOffset: 0, endOffset: 5, collapsed: false },
            content: 'Check the greeting.',
            id: 'agent-comment-1',
            personId: 'agent-user-1',
        });

        expect(result).toBe(true);
        expect(get(ThreadCommentModel).getThread(
            DOC_ID,
            DEFAULT_DOC_SUBUNIT_ID,
            'agent-comment-1'
        )?.root).toMatchObject({
            id: 'agent-comment-1',
            threadId: 'agent-comment-1',
            personId: 'agent-user-1',
            ref: 'Hello',
            startOffset: 0,
            endOffset: 5,
            collapsed: false,
            text: { dataStream: 'Check the greeting.\r\n' },
        });
        expect(getDocBody()?.customDecorations).toEqual([
            expect.objectContaining({ id: 'agent-comment-1', startIndex: 0, endIndex: 4 }),
        ]);
    });

    it('creates and queries a comment through FDocumentTextRange', async () => {
        const documentModel = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID, UniverInstanceType.UNIVER_DOC);
        if (!documentModel) {
            throw new Error('Test document was not created.');
        }
        const document = injector.createInstance(FDocument, documentModel);
        const range = document.getTextRange(6, 11);

        await expect(range.createCommentAsync('Review the noun.', {
            id: 'facade-comment-1',
            personId: 'agent-user-2',
        })).resolves.toBe(true);

        expect(range.getComments()).toHaveLength(1);
        expect(range.getComments()[0]).toMatchObject({
            threadId: 'facade-comment-1',
            root: {
                ref: 'world',
                startOffset: 6,
                endOffset: 11,
                personId: 'agent-user-2',
            },
        });
        expect(document.getTextRange(0, 5).getComments()).toEqual([]);
    });

    it('rolls back the local decoration without Edit permission when AddCommentMutation fails', async () => {
        useServerComments();
        const permissions = get(IPermissionService);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, DOC_ID, DOC_ID, UnitAction.Comment, true);

        const cleanup = vi.spyOn(get(IThreadCommentDataSourceService), 'deleteComment');
        const addModelSpy = vi.spyOn(get(ThreadCommentModel), 'addComment').mockReturnValueOnce(false);
        const outgoing: string[] = [];
        const listener = commandService.onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info.id);
            }
        });
        try {
            const result = await commandService.executeCommand(AddDocCommentComment.id, {
                unitId: DOC_ID,
                comment: createComment('rollback-1'),
                range: { startOffset: 0, endOffset: 5, collapsed: false },
            });
            expect(result).toBe(false);
            expect(getDocBody()?.customDecorations).toEqual([]);
            expect(cleanup).toHaveBeenCalledTimes(1);
            // Rollback undo is local-only and must not emit a second RichTextEditingMutation to collab.
            expect(outgoing.filter((id) => id === RichTextEditingMutation.id)).toHaveLength(1);
        } finally {
            addModelSpy.mockRestore();
            listener.dispose();
        }
    });

    it('rejects an incomplete add-comment request without changing the document', async () => {
        const result = await commandService.executeCommand(AddDocCommentComment.id);

        expect(result).toBe(false);
        expect(get(ThreadCommentModel).getAll()).toEqual([]);
        expect(getDocBody()?.customDecorations).toEqual([]);
        expect(get(ThreadCommentPanelService).activeCommentId).toBeUndefined();
    });
});
