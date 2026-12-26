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

import type { Nullable } from '@univerjs/core';
import {
    dateKit,
    Disposable,
    ILogService,
    Inject,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    Optional,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type { IUpdateCommentPayload, IUpdateCommentRefPayload } from '../commands/mutations/comment.mutation';
import type { IThreadCommentReactionTarget } from '../types/comment-reaction';
import type { IBaseComment, IThreadComment } from '../types/interfaces/i-thread-comment';
import { IThreadCommentDataSourceService } from '../services/tc-datasource.service';
import { deserializeThreadCommentAnchor, ThreadCommentAnchorKind } from '../types/comment-anchor';

export interface IThreadCommentQuery {
    /** Match comments in any of these Univer units. */
    unitIds?: string[];
    /** Match comments in any of these sheets, pages, tables, or product subunits. */
    subUnitIds?: string[];
    /** Match product targets such as ranges, drawings, slide elements, or base records. */
    anchorKinds?: ThreadCommentAnchorKind[];
    /** Match threads containing a root comment or reply written by any of these user IDs. */
    authorIds?: string[];
    /** Match resolved or unresolved root threads. */
    resolved?: boolean;
}

export type CommentUpdate = {
    unitId: string;
    subUnitId: string;
    silent?: boolean;
} & ({
    type: 'add';
    payload: IThreadComment;
    isRoot: boolean;
} | {
    type: 'update';
    payload: IUpdateCommentPayload;
} | {
    type: 'delete';
    payload: {
        commentId: string;
        isRoot: boolean;
        comment: IThreadComment;
    };
} | {
    type: 'updateRef';
    payload: IUpdateCommentRefPayload;
    threadId: string;
} | {
    type: 'resolve';
    payload: {
        commentId: string;
        resolved: boolean;
    };
} | {
    type: 'syncUpdate';
    payload: IThreadComment;
});

export interface IThreadInfo {
    /** Univer unit that owns the thread. */
    unitId: string;
    /** Sheet, page, table, or product subunit that owns the thread. */
    subUnitId: string;
    /** Stable root thread ID. */
    threadId: string;
    /** Root comment. */
    root: IThreadComment;
    /** Replies ordered by the comment model. */
    children: IThreadComment[];
    /** Unique user IDs participating in the root and reply tree. */
    relativeUsers: Set<string>;
}

/** A wall clock with no zone cannot be compared to an instant. Sort each comparable run independently. */
function chronologicalReplies(children: IThreadComment[]): IThreadComment[] {
    if (children.length < 2) {
        return children;
    }
    const result: IThreadComment[] = [];
    const undated: IThreadComment[] = [];
    const run: Array<{ comment: IThreadComment; time: number; precise: boolean }> = [];
    function flush() {
        run.sort((a, b) => {
            if (a.time !== b.time) {
                return a.time - b.time;
            }
            if (!a.precise || !b.precise) {
                return Number(a.precise) - Number(b.precise);
            }
            return a.comment.id < b.comment.id ? -1 : a.comment.id > b.comment.id ? 1 : 0;
        });
        for (const entry of run) {
            result.push(entry.comment);
        }
        run.length = 0;
    }
    for (const comment of children) {
        if (Number.isFinite(comment.createTimestamp)) {
            run.push({ comment, time: comment.createTimestamp!, precise: true });
            continue;
        }
        const date = typeof comment.dT === 'string' ? comment.dT.trim() : '';
        if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(date)) {
            const time = Date.parse(date);
            if (Number.isFinite(time)) {
                run.push({ comment, time, precise: false });
                continue;
            }
        } else if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(date)) {
            flush();
            result.push(comment);
            continue;
        }
        undated.push(comment);
    }
    flush();
    return result.concat(undated);
}

interface IPendingThreadSync {
    key: string;
    addedReplies?: Set<string>;
}

export class ThreadCommentModel extends Disposable {
    private readonly _commentReactionsChanged$ = new Subject<IThreadCommentReactionTarget>();
    readonly commentReactionsChanged$ = this._commentReactionsChanged$.asObservable();

    private readonly _visibilityFilters = new Set<(unitId: string, subUnitId: string, root: IThreadComment) => boolean>();

    registerVisibilityFilter(filter: (unitId: string, subUnitId: string, root: IThreadComment) => boolean) {
        this._visibilityFilters.add(filter);
        return toDisposable(() => this._visibilityFilters.delete(filter));
    }

    private _visible(unitId: string, subUnitId: string, root: IThreadComment | undefined): boolean {
        if (root) {
            for (const filter of this._visibilityFilters) {
                if (!filter(unitId, subUnitId, root)) return false;
            }
        }
        return true;
    }

    refreshThreadVisibility(unitId: string, subUnitId: string, id: string): void {
        const root = this._ensureCommentMap(unitId, subUnitId).get(id);
        if (root && !root.parentId) this._commentUpdate$.next({ unitId, subUnitId, type: 'syncUpdate', payload: root });
    }

    private _commentsMap: Map<string, Map<string, Map<string, IThreadComment>>> = new Map();
    private _threadMap: Map<string, Map<string, Map<string, IThreadComment>>> = new Map();
    private readonly _pendingSyncs = new Map<string, IPendingThreadSync>();

    private _commentUpdate$ = new Subject<CommentUpdate>();
    commentUpdate$ = this._commentUpdate$.asObservable();

    private _tasks: { unitId: string; subUnitId: string; threadIds: string[] }[] = [];

    constructor(
        @Inject(IThreadCommentDataSourceService) private readonly _dataSourceService: IThreadCommentDataSourceService,
        @Inject(LifecycleService) private readonly _lifecycleService: LifecycleService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Optional(ILogService) private readonly _logService?: ILogService
    ) {
        super();

        this.disposeWithMe(() => {
            this._commentUpdate$.complete();
            this._commentReactionsChanged$.complete();
        });

        this.disposeWithMe(this._lifecycleService.lifecycle$.subscribe((stage) => {
            const taskMap = new Map<string, Map<string, Set<string>>>();

            if (stage === LifecycleStages.Rendered) {
                this._tasks.forEach(({ unitId, subUnitId, threadIds }) => {
                    let unitMap = taskMap.get(unitId);
                    if (!unitMap) {
                        unitMap = new Map();
                        taskMap.set(unitId, unitMap);
                    }
                    let subUnitMap = unitMap.get(subUnitId);
                    if (!subUnitMap) {
                        subUnitMap = new Set();
                        unitMap.set(subUnitId, subUnitMap);
                    }
                    for (const threadId of threadIds) {
                        subUnitMap.add(threadId);
                    }
                });

                this._tasks = [];
                taskMap.forEach((subUnitMap, unitId) => {
                    subUnitMap.forEach((threadIds, subUnitId) => {
                        this._syncInBackground(unitId, subUnitId, Array.from(threadIds));
                    });
                });
            }
        }));
    }

    private _ensureCommentMap(unitId: string, subUnitId: string) {
        let unitMap = this._commentsMap.get(unitId);

        if (!unitMap) {
            unitMap = new Map();
            this._commentsMap.set(unitId, unitMap);
        }

        let subUnitMap = unitMap.get(subUnitId);
        if (!subUnitMap) {
            subUnitMap = new Map();
            unitMap.set(subUnitId, subUnitMap);
        }
        return subUnitMap;
    }

    ensureMap(unitId: string, subUnitId: string) {
        return this._ensureCommentMap(unitId, subUnitId);
    }

    private _ensureThreadMap(unitId: string, subUnitId: string) {
        let unitMap = this._threadMap.get(unitId);

        if (!unitMap) {
            unitMap = new Map();
            this._threadMap.set(unitId, unitMap);
        }

        let subUnitMap = unitMap.get(subUnitId);
        if (!subUnitMap) {
            subUnitMap = new Map();
            unitMap.set(subUnitId, subUnitMap);
        }

        return subUnitMap;
    }

    private _syncKey(unitId: string, subUnitId: string, threadId: string): string {
        return `${unitId}\0${subUnitId}\0${threadId}`;
    }

    private _invalidateSync(unitId: string, subUnitId: string, threadId: string): void {
        this._pendingSyncs.delete(this._syncKey(unitId, subUnitId, threadId));
    }

    private _replaceComment(unitId: string, subUnitId: string, comment: IBaseComment, addedReplies?: Set<string>) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const currentComment = commentMap.get(comment.id);

        if (!currentComment) {
            if ('ref' in comment && typeof comment.ref === 'string') {
                this.addComment(unitId, subUnitId, { ...comment, ref: comment.ref });
            }
            return;
        }

        const { children = [], ...rest } = comment;
        const seenChildIds = new Set(addedReplies);
        seenChildIds.add(comment.id);
        const safeChildren = children.filter((child) => {
            const current = commentMap.get(child.id);
            if (
                child.threadId !== comment.threadId
                || seenChildIds.has(child.id)
                || (current && current.threadId !== comment.threadId)
            ) {
                return false;
            }
            seenChildIds.add(child.id);
            return true;
        });
        // The comment service formats creation time to the minute; Word retains the original ISO timestamp.
        const sameImportedRoot = currentComment.sourceWordAnchor && currentComment.threadId === rest.threadId &&
            (!currentComment.personId || currentComment.personId === rest.personId) && !!currentComment.dT &&
            (currentComment.dT === rest.dT || dateKit(currentComment.dT).format('YYYY/MM/DD HH:mm') === rest.dT);
        const newComment = {
            ...rest,
            ...(sameImportedRoot
                ? { sourceWordAnchor: currentComment.sourceWordAnchor, segmentId: currentComment.segmentId }
                : {}),
            authorName: rest.authorName ?? (rest.personId === currentComment.personId ? currentComment.authorName : undefined),
            ref: currentComment.ref,
        };
        commentMap.set(comment.id, newComment);
        if (!newComment.parentId) {
            this._ensureThreadMap(unitId, subUnitId).set(newComment.threadId, newComment);
        }

        commentMap.forEach((localComment, commentId) => {
            if (localComment.threadId === comment.threadId && !seenChildIds.has(commentId)) {
                this._deleteComment(unitId, subUnitId, commentId);
            }
        });

        safeChildren.forEach((child) => {
            commentMap.set(child.id, {
                ...child,
                authorName: child.authorName ?? (child.personId === commentMap.get(child.id)?.personId ? commentMap.get(child.id)?.authorName : undefined),
                parentId: comment.id,
                ref: '',
            });
        });

        this._commentUpdate$.next({
            unitId,
            subUnitId,
            type: 'syncUpdate',
            payload: newComment,
        });

        if (Boolean(comment.resolved) !== Boolean(currentComment.resolved)) {
            this._commentUpdate$.next({
                unitId,
                subUnitId,
                type: 'resolve',
                payload: {
                    commentId: comment.id,
                    resolved: Boolean(comment.resolved),
                },
            });
        }
    }

    private _syncInBackground(unitId: string, subUnitId: string, threadIds: string[]) {
        this.syncThreadComments(unitId, subUnitId, threadIds).catch(() => {
            // Data source errors may contain comment text or other private data.
            this._logService?.warn('[ThreadCommentModel] Background comment sync failed.');
        });
    }

    async syncThreadComments(unitId: string, subUnitId: string, threadIds: string[]) {
        if (this._lifecycleService.stage < LifecycleStages.Rendered) {
            this._tasks.push({ unitId, subUnitId, threadIds });
            return;
        }

        const requests = new Map(threadIds.map((threadId) => {
            const request: IPendingThreadSync = { key: this._syncKey(unitId, subUnitId, threadId) };
            this._pendingSyncs.set(request.key, request);
            return [threadId, request] as const;
        }));
        const releaseRequests = () => requests.forEach((request) => {
            if (this._pendingSyncs.get(request.key) === request) {
                this._pendingSyncs.delete(request.key);
            }
        });
        let comments: IBaseComment[] | false;
        try {
            comments = await this._dataSourceService.listThreadComments(unitId, subUnitId, threadIds);
        } catch (error) {
            releaseRequests();
            throw error;
        }
        if (!comments) {
            releaseRequests();
            return;
        }
        const deleteThreads = new Set(threadIds.filter((threadId) => {
            const request = requests.get(threadId)!;
            return this._pendingSyncs.get(request.key) === request;
        }));
        if (!deleteThreads.size) {
            releaseRequests();
            return;
        }
        const threadMap = this._ensureThreadMap(unitId, subUnitId);
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        comments.forEach((comment) => {
            if (!deleteThreads.has(comment.threadId)) {
                return;
            }

            this._replaceComment(unitId, subUnitId, comment, requests.get(comment.threadId)!.addedReplies);
            deleteThreads.delete(comment.threadId);
        });

        deleteThreads.forEach((id) => {
            if (requests.get(id)!.addedReplies?.size) {
                return;
            }
            threadMap.delete(id);
            commentMap.forEach((comment, commentId) => {
                if (comment.threadId === id) {
                    this._deleteComment(unitId, subUnitId, commentId);
                }
            });
        });
        releaseRequests();
    }

    addComment(unitId: string, subUnitId: string, origin: IThreadComment, shouldSync?: boolean) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        if (commentMap.has(origin.id)) {
            return true;
        }
        const { parentId, children = [], ...rest } = origin;
        const comment = {
            ...rest,
            parentId: parentId === origin.id ? undefined : parentId,
        };
        if (!comment.threadId) {
            comment.threadId = comment.parentId || comment.id;
        }
        const pending = this._pendingSyncs.get(this._syncKey(unitId, subUnitId, comment.threadId));
        // The server list may be the only source of a snapshot's missing body.
        // Keep it pending while protecting replies written after it started.
        if (pending && comment.parentId && !commentMap.get(comment.parentId)?.text) {
            pending.addedReplies ??= new Set();
            pending.addedReplies.add(comment.id);
        } else {
            this._invalidateSync(unitId, subUnitId, comment.threadId);
        }

        const addCommentItem = (item: IThreadComment) => {
            commentMap.set(item.id, item);
            this._commentUpdate$.next({
                unitId,
                subUnitId,
                type: 'add',
                payload: item,
                isRoot: !item.parentId,
            });
        };

        addCommentItem(comment);
        const threadMap = this._ensureThreadMap(unitId, subUnitId);
        if (!comment.parentId) {
            threadMap.set(comment.threadId, comment);
            for (const child of children) {
                if (
                    child.id === comment.id
                    || child.threadId !== comment.threadId
                    || commentMap.has(child.id)
                ) {
                    continue;
                }
                addCommentItem({
                    ...child,
                    parentId: comment.id,
                    ref: '',
                });
            }
        }

        if (shouldSync) {
            this._syncInBackground(unitId, subUnitId, [comment.threadId]);
        }
        return true;
    }

    updateComment(unitId: string, subUnitId: string, payload: IUpdateCommentPayload, silent?: boolean) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const oldComment = commentMap.get(payload.commentId);
        if (!oldComment) {
            return false;
        }
        this._invalidateSync(unitId, subUnitId, oldComment.threadId);

        oldComment.updated = true;
        oldComment.text = payload.text;
        if (payload.attachments !== undefined) {
            oldComment.attachments = payload.attachments;
        }
        oldComment.updateT = payload.updateT;

        this._commentUpdate$.next({
            unitId,
            subUnitId,
            type: 'update',
            payload,
            silent,
        });
        return true;
    }

    updateCommentRef(unitId: string, subUnitId: string, payload: IUpdateCommentRefPayload, silent?: boolean) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const oldComment = commentMap.get(payload.commentId);
        if (!oldComment) {
            return false;
        }

        this._invalidateSync(unitId, subUnitId, oldComment.threadId);
        oldComment.ref = payload.ref;
        this._commentUpdate$.next({
            unitId,
            subUnitId,
            type: 'updateRef',
            payload,
            silent,
            threadId: oldComment.threadId,
        });
        return true;
    }

    resolveComment(unitId: string, subUnitId: string, commentId: string, resolved: boolean) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const oldComment = commentMap.get(commentId);
        if (!oldComment) {
            return false;
        }

        this._invalidateSync(unitId, subUnitId, oldComment.threadId);
        oldComment.resolved = resolved;
        this._commentUpdate$.next({
            unitId,
            subUnitId,
            type: 'resolve',
            payload: {
                commentId,
                resolved,
            },
        });
        return true;
    }

    /** Notify local observers about a server-side change without sharing the sender's reaction summary. */
    notifyCommentReactionsChanged({ unitId, subUnitId, threadId, commentId }: IThreadCommentReactionTarget): void {
        if (this.getComment(unitId, subUnitId, commentId)?.threadId === threadId) {
            this._commentReactionsChanged$.next({ unitId, subUnitId, threadId, commentId });
        }
    }

    getComment(unitId: string, subUnitId: string, commentId: string) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const comment = commentMap.get(commentId);
        return comment && this._visible(unitId, subUnitId, this._ensureThreadMap(unitId, subUnitId).get(comment.threadId)) ? comment : undefined;
    }

    getRootComment(unitId: string, subUnitId: string, threadId: string) {
        const threadMap = this._ensureThreadMap(unitId, subUnitId);
        const root = threadMap.get(threadId);
        return this._visible(unitId, subUnitId, root) ? root : undefined;
    }

    getThread(unitId: string, subUnitId: string, threadId: string): Nullable<IThreadInfo> {
        if (!this._visible(unitId, subUnitId, this._ensureThreadMap(unitId, subUnitId).get(threadId))) return;
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const comments = Array.from(commentMap.values()).filter((comment) => comment.threadId === threadId);

        let root: IThreadComment | undefined;
        const children: IThreadComment[] = [];
        const relativeUsers = new Set<string>();

        for (const comment of comments) {
            if (!comment.parentId) {
                root = comment;
            } else {
                children.push(comment);
            }

            relativeUsers.add(comment.personId);
        }

        if (!root) {
            return undefined;
        }

        return {
            root,
            children: chronologicalReplies(children),
            relativeUsers,
            unitId,
            subUnitId,
            threadId,
        };
    }

    getCommentWithChildren(unitId: string, subUnitId: string, commentId: string) {
        const comment = this.getComment(unitId, subUnitId, commentId);
        if (!comment) {
            return undefined;
        }
        return this.getThread(unitId, subUnitId, comment.threadId);
    }

    private _deleteComment(unitId: string, subUnitId: string, commentId: string) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const current = commentMap.get(commentId);
        if (!current) {
            return;
        }

        this._invalidateSync(unitId, subUnitId, current.threadId);
        commentMap.delete(commentId);

        this._commentUpdate$.next({
            unitId,
            subUnitId,
            type: 'delete',
            payload: {
                commentId,
                isRoot: !current.parentId,
                comment: current,
            },
        });
    }

    deleteThread(unitId: string, subUnitId: string, threadId: string) {
        this._invalidateSync(unitId, subUnitId, threadId);
        const threadMap = this._ensureThreadMap(unitId, subUnitId);
        threadMap.delete(threadId);

        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        commentMap.forEach((comment) => {
            if (comment.threadId === threadId) {
                this._deleteComment(unitId, subUnitId, comment.id);
            }
        });
    }

    deleteComment(unitId: string, subUnitId: string, commentId: string) {
        const commentMap = this._ensureCommentMap(unitId, subUnitId);
        const current = commentMap.get(commentId);
        if (!current) {
            return true;
        }

        if (current.parentId) {
            this._deleteComment(unitId, subUnitId, commentId);
        } else {
            this.deleteThread(unitId, subUnitId, current.threadId);
        }

        return true;
    }

    deleteUnit(unitId: string) {
        const unitMap = this._commentsMap.get(unitId);
        unitMap?.forEach((subUnitMap, subUnitId) => {
            subUnitMap.forEach((comment) => {
                this.deleteComment(unitId, subUnitId, comment.id);
            });
        });
        this._commentsMap.delete(unitId);
        this._threadMap.delete(unitId);
        this._tasks = this._tasks.filter((task) => task.unitId !== unitId);
        const syncPrefix = `${unitId}\0`;
        this._pendingSyncs.forEach((_request, key) => {
            if (key.startsWith(syncPrefix)) {
                this._pendingSyncs.delete(key);
            }
        });
    }

    getUnit(unitId: string, archived = false) {
        const unitMap = this._commentsMap.get(unitId);
        if (!unitMap) {
            return [];
        }

        const threads: IThreadInfo[] = [];

        unitMap.forEach((commentMap, subUnitId) => {
            const threadInfos = new Map<string, Omit<IThreadInfo, 'root'> & { root?: IThreadComment }>();
            commentMap.forEach((comment) => {
                let thread = threadInfos.get(comment.threadId);
                if (!thread) {
                    thread = {
                        unitId,
                        subUnitId,
                        threadId: comment.threadId,
                        children: [],
                        relativeUsers: new Set(),
                    };
                    threadInfos.set(comment.threadId, thread);
                }
                if (comment.parentId) {
                    thread.children.push(comment);
                } else {
                    thread.root = comment;
                }
                thread.relativeUsers.add(comment.personId);
            });
            threadInfos.forEach((thread) => {
                if (thread.root && this._visible(unitId, subUnitId, thread.root) !== archived) {
                    threads.push({ ...thread, root: thread.root, children: chronologicalReplies(thread.children) });
                }
            });
        });

        return threads;
    }

    getAll() {
        const all: { unitId: string; threads: IThreadInfo[] }[] = [];
        this._commentsMap.forEach((unitMap, unitId) => {
            all.push({
                unitId,
                threads: this.getUnit(unitId),
            });
        });

        return all;
    }

    getAnchorKind(unitId: string, ref: string): ThreadCommentAnchorKind | null {
        const anchor = deserializeThreadCommentAnchor(ref);
        if (anchor) {
            return anchor.kind;
        }

        switch (this._univerInstanceService.getUnitType(unitId)) {
            case UniverInstanceType.UNIVER_SHEET:
                return ThreadCommentAnchorKind.SHEET_CELL;
            case UniverInstanceType.UNIVER_DOC:
                return ThreadCommentAnchorKind.DOC_TEXT_RANGE;
            default:
                return null;
        }
    }

    query(query: IThreadCommentQuery = {}): IThreadInfo[] {
        const unitIds = query.unitIds ? new Set(query.unitIds) : null;
        const subUnitIds = query.subUnitIds ? new Set(query.subUnitIds) : null;
        const anchorKinds = query.anchorKinds ? new Set(query.anchorKinds) : null;
        const authorIds = query.authorIds ? new Set(query.authorIds) : null;

        return this.getAll().flatMap(({ unitId, threads }) => {
            if (unitIds && !unitIds.has(unitId)) {
                return [];
            }

            return threads.filter((thread) => {
                if (subUnitIds && !subUnitIds.has(thread.subUnitId)) {
                    return false;
                }
                if (query.resolved !== undefined && Boolean(thread.root.resolved) !== query.resolved) {
                    return false;
                }
                if (anchorKinds) {
                    const anchorKind = this.getAnchorKind(unitId, thread.root.ref);
                    if (!anchorKind || !anchorKinds.has(anchorKind)) {
                        return false;
                    }
                }
                if (authorIds && ![thread.root, ...thread.children].some((comment) => authorIds.has(comment.personId))) {
                    return false;
                }
                return true;
            });
        });
    }
}
