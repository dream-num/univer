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

import type { IError } from '../../univer/constants/errors';

export interface IReviewCommentReply {
    threadId: string;
    replyId: string;
    content: string;
    userId: string;
    createTimestamp: number;
    version: number;
    authorDisplayName: string;
    historicalTimestamp: number;
    historical: boolean;
}

export interface IReviewCommentThread {
    threadId: string;
    solved: number;
    replies: IReviewCommentReply[];
    version: number;
}

/**
 * An operation advances prepare -> create -> bind. Retries use the same operationId.
 * query-operation, resume and cancel are private to the authenticated operation author.
 */
export interface IReviewCommentOperationRequest {
    unitId: string;
    operationId: string;
    action: string;
    targetId: string;
    bindingGeneration: number;
    threadId: string;
    replyId: string;
    content: string;
    mention: string[];
    draftOutboxRef: string;
    expectedVersion: number;
    historical: boolean;
    pageId: string;
    authorDisplayName: string;
    historicalTimestamp: number;
    memberId: string;
    selections: IReviewCommentSelection[];
    /** Historical import only. IDs and authenticated user identity are server-assigned. */
    historicalReplies: IReviewCommentReply[];
    historicalSolved: boolean;
}

export interface IReviewCommentOperationResponse {
    error: IError | undefined;
    operationId: string;
    phase: string;
    draftOutboxRef: string;
    thread: IReviewCommentThread | undefined;
    reply: IReviewCommentReply | undefined;
    eventVersion: number;
    replayed: boolean;
    content: string;
    mention: string[];
    bindingGeneration: number;
    historical: boolean;
    bindings: IReviewCommentSelection[];
    action: string;
    historicalReplies: IReviewCommentReply[];
    draft: IReviewCommentReply | undefined;
    historicalSolved: boolean;
}

export interface IReviewCommentSummary {
    threadId: string;
    rootId: string;
    targetId: string;
    pageId: string;
    bindingGeneration: number;
    solved: number;
    authorId: string;
    threadVersion: number;
    replyCount: number;
    lastOperationId: string;
    deleted: boolean;
    participantIds: string[];
}

export interface IReviewCommentQueryRequest {
    unitId: string;
    threadId: string;
    cursor: string;
    limit: number;
    /** A freezeId selects immutable C, never the current comments. */
    freezeId: string;
    pendingOperations: boolean;
    summaryOnly: boolean;
}

export interface IReviewCommentQueryResponse {
    error: IError | undefined;
    summaries: IReviewCommentSummary[];
    replies: IReviewCommentReply[];
    nextCursor: string;
    eventVersion: number;
    complete: boolean;
    canManage: boolean;
    canComment: boolean;
    pendingOperations: IReviewCommentPendingOperation[];
    documentRevision: number;
}

export interface IReviewCommentPendingOperation {
    operationId: string;
    targetId: string;
    pageId: string;
    bindingGeneration: number;
    phase: string;
}

export interface IReviewCommentSelection {
    threadId: string;
    targetId: string;
    bindingGeneration: number;
    pageId: string;
}

export interface IReviewCommentFreezeRequest {
    unitId: string;
    documentRevision: number;
    selections: IReviewCommentSelection[];
    /** Release is idempotent and scoped to the same authenticated author. */
    releaseFreezeId: string;
    summaryOnly: boolean;
}

export interface IReviewCommentFreezeResponse {
    error: IError | undefined;
    freezeId: string;
    commentVersion: number;
    documentRevision: number;
    expiresAt: number;
}
