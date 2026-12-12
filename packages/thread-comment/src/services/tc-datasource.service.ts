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

import type { IDisposable, Nullable } from '@univerjs/core';
import { createIdentifier, Disposable, toDisposable } from '@univerjs/core';
import type { IBaseComment, IThreadComment } from '../types/interfaces/i-thread-comment';

export type ThreadCommentJSON = {
    id: string;
    threadId: string;
    ref: string;
    children?: Array<Omit<ThreadCommentJSON, 'ref'> & { ref?: string }>;
} & Partial<Omit<IThreadComment, 'id' | 'threadId' | 'ref' | 'children'>>;

type Success = boolean;

export interface IThreadCommentDataSource {
    /**
     * handler for add-comment, throw error means fail and stop the process.
     */
    addComment: (comment: IThreadComment) => Promise<IThreadComment>;
    /**
     * handler for update-comment, throw error means fail and stop the process.
     */
    updateComment: (comment: IThreadComment) => Promise<Success>;
    resolveComment: (comment: IThreadComment) => Promise<Success>;
    /**
     * handler for delete-comment, throw error means fail and stop the process.
     */
    deleteComment: (unitId: string, subUnitId: string, threadId: string, commentId: string) => Promise<Success>;
    /**
     * Delete a complete thread. Legacy data sources can omit this method and
     * fall back to deleting the root comment through `deleteComment`.
     */
    deleteThread?: (unitId: string, subUnitId: string, threadId: string) => Promise<Success>;
    /**
     * handler for batch-fetch-comment, throw error means fail and stop the process.
     */
    listComments: (unitId: string, subUnitId: string, threadId: string[]) => Promise<IBaseComment[]>;
    saveCommentToSnapshot: (comment: IThreadComment) => ThreadCommentJSON;
}

export interface IThreadCommentDataSourceService {
    dataSource: Nullable<IThreadCommentDataSource>;
    /** A null source explicitly keeps this Unit local even when the host has an online default. */
    registerDataSource?(unitId: string, dataSource: Nullable<IThreadCommentDataSource>, syncUpdateMutationToColla?: boolean): IDisposable;
    shouldSyncUpdateMutation?(unitId: string): boolean;

    /**
     * should sync update mutations to collaboration-server
     */
    syncUpdateMutationToColla: boolean;

    /**
     * handler for add-comment, throw error means fail and stop the process.
     */
    addComment: (comment: IThreadComment) => Promise<IThreadComment>;
    /**
     * handler for update-comment, throw error means fail and stop the process.
     */
    updateComment: (comment: IThreadComment) => Promise<Success>;
    /**
     * handler for resolve-comment, throw error means fail and stop the process.
     */
    resolveComment: (comment: IThreadComment) => Promise<Success>;
    /**
     * handler for delete-comment, throw error means fail and stop the process.
     */
    deleteComment: (unitId: string, subUnitId: string, threadId: string, commentId: string) => Promise<Success>;
    deleteThread?: (unitId: string, subUnitId: string, threadId: string) => Promise<Success>;
    saveToSnapshot: (unitComments: Record<string, IThreadComment[]>, unitId: string) => Record<string, ThreadCommentJSON[]>;
    getThreadComment: (unitId: string, subUnitId: string, threadId: string) => Promise<Nullable<IBaseComment>>;
    listThreadComments: (unitId: string, subUnitId: string, threadId: string[]) => Promise<IBaseComment[] | false>;
}

/**
 * Preserve for import async comment system
 */
export class ThreadCommentDataSourceService extends Disposable implements IThreadCommentDataSourceService {
    private _dataSource: Nullable<IThreadCommentDataSource> = null;
    private readonly _pendingAdds = new Map<string, Promise<IThreadComment>>();
    private readonly _unitDataSources = new Map<string, {
        source: Nullable<IThreadCommentDataSource>;
        sync: boolean;
    }>();

    syncUpdateMutationToColla = true;

    set dataSource(dataSource: Nullable<IThreadCommentDataSource>) {
        this._dataSource = dataSource;
    }

    get dataSource() {
        return this._dataSource;
    }

    constructor() {
        super();
        this.disposeWithMe(() => {
            this._unitDataSources.clear();
            this._pendingAdds.clear();
        });
    }

    registerDataSource(unitId: string, source: Nullable<IThreadCommentDataSource>, sync = true): IDisposable {
        const entry = { source, sync };
        this._unitDataSources.set(unitId, entry);
        return toDisposable(() => {
            if (this._unitDataSources.get(unitId) === entry) {
                this._unitDataSources.delete(unitId);
            }
        });
    }

    shouldSyncUpdateMutation(unitId: string): boolean {
        return this._unitDataSources.get(unitId)?.sync ?? this.syncUpdateMutationToColla;
    }

    private _getDataSource(unitId: string): Nullable<IThreadCommentDataSource> {
        const entry = this._unitDataSources.get(unitId);
        return entry ? entry.source : this._dataSource;
    }

    async getThreadComment(unitId: string, subUnitId: string, threadId: string): Promise<Nullable<IBaseComment>> {
        const dataSource = this._getDataSource(unitId);
        if (dataSource) {
            const comments = await dataSource.listComments(unitId, subUnitId, [threadId]);
            return comments[0];
        }

        return null;
    }

    addComment(comment: IThreadComment): Promise<IThreadComment> {
        const key = `${comment.unitId}\0${comment.subUnitId}\0${comment.id}`;
        const pending = this._pendingAdds.get(key);
        if (pending) {
            return pending;
        }

        const request = (async () => {
            const dataSource = this._getDataSource(comment.unitId);
            const savedComment = dataSource
                ? await dataSource.addComment(comment)
                : comment;
            return { ...savedComment, threadId: savedComment.threadId || savedComment.id };
        })();
        this._pendingAdds.set(key, request);
        request.finally(() => {
            if (this._pendingAdds.get(key) === request) {
                this._pendingAdds.delete(key);
            }
        }).catch(() => undefined);
        return request;
    }

    async updateComment(comment: IThreadComment) {
        const dataSource = this._getDataSource(comment.unitId);
        if (dataSource) {
            return dataSource.updateComment(comment);
        }
        return true;
    }

    async resolveComment(comment: IThreadComment) {
        const dataSource = this._getDataSource(comment.unitId);
        if (dataSource) {
            return dataSource.resolveComment(comment);
        }
        return true;
    }

    async deleteComment(unitId: string, subUnitId: string, threadId: string, commentId: string) {
        const dataSource = this._getDataSource(unitId);
        if (dataSource) {
            return dataSource.deleteComment(unitId, subUnitId, threadId, commentId);
        }
        return true;
    }

    async deleteThread(unitId: string, subUnitId: string, threadId: string) {
        const dataSource = this._getDataSource(unitId);
        if (dataSource?.deleteThread) {
            return dataSource.deleteThread(unitId, subUnitId, threadId);
        }
        return this.deleteComment(unitId, subUnitId, threadId, threadId);
    }

    async listThreadComments(unitId: string, subUnitId: string, threadIds: string[]) {
        const dataSource = this._getDataSource(unitId);
        if (dataSource) {
            return dataSource.listComments(unitId, subUnitId, threadIds);
        }

        return false;
    }

    saveToSnapshot(unitComments: Record<string, IThreadComment[]>, unitId: string) {
        const dataSource = this._getDataSource(unitId);
        if (dataSource) {
            const map: Record<string, ThreadCommentJSON[]> = {};
            Object.keys(unitComments).forEach((subUnitId) => {
                const comments = unitComments[subUnitId];
                map[subUnitId] = comments.map((comment) => dataSource.saveCommentToSnapshot(comment));
            });
            return map;
        }

        return unitComments;
    }
}

export const IThreadCommentDataSourceService = createIdentifier<IThreadCommentDataSourceService>('univer.thread-comment.data-source-service');
