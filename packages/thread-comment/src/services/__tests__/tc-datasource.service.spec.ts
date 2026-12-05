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

import type { IDocumentBody } from '@univerjs/core';
import { Injector } from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { IThreadComment } from '../../types/interfaces/i-thread-comment';
import type { IThreadCommentDataSource } from '../tc-datasource.service';
import { IThreadCommentDataSourceService, ThreadCommentDataSourceService } from '../tc-datasource.service';

function createBody(text: string): IDocumentBody {
    return {
        dataStream: `${text}\r\n`,
    };
}

function createComment(overrides: Partial<IThreadComment> = {}): IThreadComment {
    const id = overrides.id ?? 'comment-1';

    return {
        id,
        threadId: overrides.threadId ?? overrides.parentId ?? id,
        ref: overrides.ref ?? 'A1',
        dT: overrides.dT ?? '2024-01-01T00:00:00.000Z',
        personId: overrides.personId ?? 'user-1',
        text: overrides.text ?? createBody(id),
        unitId: overrides.unitId ?? 'unit-1',
        subUnitId: overrides.subUnitId ?? 'sheet-1',
        attachments: overrides.attachments,
        children: overrides.children,
        mentions: overrides.mentions,
        parentId: overrides.parentId,
        resolved: overrides.resolved,
        updateT: overrides.updateT,
        updated: overrides.updated,
    };
}

function createService(): IThreadCommentDataSourceService {
    const injector = new Injector();
    injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
    return injector.get(IThreadCommentDataSourceService);
}

describe('ThreadCommentDataSourceService', () => {
    it('routes a unit to its own source and snapshot policy without changing other units', async () => {
        const service = createService();
        const source = (prefix: string, retainBody: boolean): IThreadCommentDataSource => ({
            async addComment(comment) { return { ...comment, threadId: `${prefix}-thread` }; },
            async updateComment() { return true; },
            async resolveComment() { return true; },
            async deleteComment() { return true; },
            async listComments() { return []; },
            saveCommentToSnapshot(comment) {
                return retainBody ? comment : { id: comment.id, threadId: comment.threadId, ref: comment.ref };
            },
        });
        service.dataSource = source('global', false);
        if (!service.registerDataSource || !service.shouldSyncUpdateMutation) {
            throw new Error('The built-in datasource must support per-unit routing.');
        }
        const registration = service.registerDataSource('pdf-unit', source('pdf', true), false);
        const pdfComment = createComment({ unitId: 'pdf-unit' });
        await expect(service.addComment(pdfComment)).resolves.toMatchObject({ threadId: 'pdf-thread' });
        await expect(service.addComment(createComment())).resolves.toMatchObject({ threadId: 'global-thread' });
        expect(service.saveToSnapshot({ page: [pdfComment] }, 'pdf-unit').page[0].text).toEqual(pdfComment.text);
        expect(service.saveToSnapshot({ sheet: [createComment()] }, 'unit-1').sheet[0].text).toBeUndefined();
        expect(service.shouldSyncUpdateMutation('pdf-unit')).toBe(false);
        expect(service.shouldSyncUpdateMutation('unit-1')).toBe(true);
        registration.dispose();
        await expect(service.addComment(pdfComment)).resolves.toMatchObject({ threadId: 'global-thread' });
    });

    it('falls back to local defaults when no external data source is configured', async () => {
        const service = createService();
        const comment = createComment({ threadId: undefined });

        await expect(service.addComment({ ...comment, threadId: undefined as unknown as string })).resolves.toEqual({
            ...comment,
            threadId: comment.id,
        });
        await expect(service.updateComment(comment)).resolves.toBe(true);
        await expect(service.resolveComment(comment)).resolves.toBe(true);
        await expect(service.deleteComment('unit-1', 'sheet-1', 'thread-1', 'comment-1')).resolves.toBe(true);
        await expect(service.deleteThread?.('unit-1', 'sheet-1', 'thread-1')).resolves.toBe(true);
        await expect(service.getThreadComment('unit-1', 'sheet-1', 'thread-1')).resolves.toBeNull();
        await expect(service.listThreadComments('unit-1', 'sheet-1', ['thread-1'])).resolves.toBe(false);

        const snapshot = service.saveToSnapshot({
            'sheet-1': [comment],
        }, 'unit-1');

        expect(snapshot).toEqual({
            'sheet-1': [comment],
        });
    });

    it('normalizes an empty threadId to the comment id when no external data source is configured', async () => {
        const service = createService();
        const comment = createComment({ id: 'root-1', threadId: '' });

        await expect(service.addComment(comment)).resolves.toEqual({
            ...comment,
            threadId: 'root-1',
        });
    });

    it('delegates CRUD, query and snapshot behavior to the configured data source', async () => {
        const service = createService();
        const comment = createComment({ id: 'root-1' });
        const listRequests: Array<{ unitId: string; subUnitId: string; threadIds: string[] }> = [];
        const savedSnapshots: IThreadComment[] = [];
        const dataSource: IThreadCommentDataSource = {
            async addComment(input) {
                return { ...input, threadId: 'server-thread' };
            },
            async updateComment() {
                return false;
            },
            async resolveComment() {
                return false;
            },
            async deleteComment() {
                return false;
            },
            async listComments(unitId, subUnitId, threadIds) {
                listRequests.push({ unitId, subUnitId, threadIds });
                return [{
                    ...comment,
                    children: [createComment({ id: 'reply-1', parentId: 'root-1', threadId: 'root-1', ref: '' })],
                }];
            },
            saveCommentToSnapshot(input) {
                savedSnapshots.push(input);
                return {
                    id: input.id,
                    threadId: input.threadId,
                    ref: input.ref,
                    personId: input.personId,
                };
            },
        };
        service.dataSource = dataSource;

        await expect(service.addComment(comment)).resolves.toEqual({
            ...comment,
            threadId: 'server-thread',
        });
        await expect(service.updateComment(comment)).resolves.toBe(false);
        await expect(service.resolveComment(comment)).resolves.toBe(false);
        await expect(service.deleteComment('unit-1', 'sheet-1', 'root-1', 'root-1')).resolves.toBe(false);
        await expect(service.getThreadComment('unit-1', 'sheet-1', 'root-1')).resolves.toEqual({
            ...comment,
            children: [createComment({ id: 'reply-1', parentId: 'root-1', threadId: 'root-1', ref: '' })],
        });
        await expect(service.listThreadComments('unit-1', 'sheet-1', ['root-1'])).resolves.toEqual([
            {
                ...comment,
                children: [createComment({ id: 'reply-1', parentId: 'root-1', threadId: 'root-1', ref: '' })],
            },
        ]);
        expect(service.saveToSnapshot({
            'sheet-1': [comment],
        }, 'unit-1')).toEqual({
            'sheet-1': [
                {
                    id: 'root-1',
                    threadId: 'root-1',
                    ref: 'A1',
                    personId: 'user-1',
                },
            ],
        });

        expect(listRequests).toEqual([
            { unitId: 'unit-1', subUnitId: 'sheet-1', threadIds: ['root-1'] },
            { unitId: 'unit-1', subUnitId: 'sheet-1', threadIds: ['root-1'] },
        ]);
        expect(savedSnapshots).toEqual([comment]);
    });

    it('normalizes an empty threadId returned from an external data source to the returned comment id', async () => {
        const service = createService();
        const comment = createComment({ id: 'client-id', threadId: '' });
        const dataSource: IThreadCommentDataSource = {
            async addComment(input) {
                return { ...input, id: 'server-id', threadId: '' };
            },
            async updateComment() {
                return true;
            },
            async resolveComment() {
                return true;
            },
            async deleteComment() {
                return true;
            },
            async listComments() {
                return [];
            },
            saveCommentToSnapshot(input) {
                return {
                    id: input.id,
                    threadId: input.threadId,
                    ref: input.ref,
                };
            },
        };
        service.dataSource = dataSource;

        await expect(service.addComment(comment)).resolves.toEqual({
            ...comment,
            id: 'server-id',
            threadId: 'server-id',
        });
    });

    it('uses the thread delete capability when provided and preserves the legacy fallback', async () => {
        const service = createService();
        const deleteComment = vi.fn(async () => true);
        const deleteThread = vi.fn(async () => true);
        const dataSource: IThreadCommentDataSource = {
            addComment: async (comment) => comment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment,
            deleteThread,
            listComments: async () => [],
            saveCommentToSnapshot: (comment) => comment,
        };
        service.dataSource = dataSource;

        await expect(service.deleteThread?.('unit-1', 'sheet-1', 'thread-1')).resolves.toBe(true);
        expect(deleteThread).toHaveBeenCalledWith('unit-1', 'sheet-1', 'thread-1');
        expect(deleteComment).not.toHaveBeenCalled();

        delete dataSource.deleteThread;
        await expect(service.deleteThread?.('unit-1', 'sheet-1', 'thread-1')).resolves.toBe(true);
        expect(deleteComment).toHaveBeenCalledWith('unit-1', 'sheet-1', 'thread-1', 'thread-1');
    });

    it('coalesces concurrent adds with the same client comment id', async () => {
        const service = createService();
        const comment = createComment({ id: 'idempotent-client-id' });
        let finishAdd: ((comment: IThreadComment) => void) | undefined;
        const addComment = vi.fn(() => new Promise<IThreadComment>((resolve) => {
            finishAdd = resolve;
        }));
        service.dataSource = {
            addComment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment: async () => true,
            listComments: async () => [],
            saveCommentToSnapshot: (input) => input,
        };

        const first = service.addComment(comment);
        const duplicate = service.addComment(comment);
        expect(duplicate).toBe(first);
        expect(addComment).toHaveBeenCalledTimes(1);

        finishAdd?.(comment);
        await expect(Promise.all([first, duplicate])).resolves.toEqual([comment, comment]);
    });

    it('allows an add to be retried after the previous request fails', async () => {
        const service = createService();
        const comment = createComment({ id: 'retry-client-id' });
        const addComment = vi.fn()
            .mockRejectedValueOnce(new Error('network failure'))
            .mockResolvedValueOnce(comment);
        service.dataSource = {
            addComment,
            updateComment: async () => true,
            resolveComment: async () => true,
            deleteComment: async () => true,
            listComments: async () => [],
            saveCommentToSnapshot: (input) => input,
        };

        await expect(service.addComment(comment)).rejects.toThrow('network failure');
        await expect(service.addComment(comment)).resolves.toEqual(comment);
        expect(addComment).toHaveBeenCalledTimes(2);
    });
});
