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

import type { Injector } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import * as ThreadComment from '@univerjs/thread-comment';

export interface IFUniverThreadCommentMixin {
    /**
     * Creates a root comment on a drawing, page element, page position, or Base record anchor.
     * For a sheet-cell comment, use `FRange.addCommentAsync`; for document text, use `FDocumentTextRange.createCommentAsync`.
     * @param options Comment content, owner IDs, stable anchor, and optional caller-controlled IDs.
     * @returns {Promise<boolean>} `true` when the command succeeds; otherwise, `false`. Rejects when a host permission interceptor denies the write.
     * @throws {TypeError} If both content and attachments are empty, or the anchor is invalid.
     * @example
     * ```ts
     * const workbook = univerAPI.getActiveWorkbook();
     * if (!workbook) {
     *   throw new Error('No active workbook');
     * }
     * const sheet = workbook.getActiveSheet();
     * const image = sheet.getImages()[0];
     * if (!image) {
     *   throw new Error('No image to comment on');
     * }
     *
     * await univerAPI.createCommentAsync({
     *   unitId: workbook.getId(),
     *   subUnitId: sheet.getSheetId(),
     *   anchor: {
     *     kind: univerAPI.Enum.ThreadCommentAnchorKind.SHEET_DRAWING,
     *     elementId: image.getId(),
     *   },
     *   content: 'Verify this value.',
     * });
     * ```
     */
    createCommentAsync(options: ThreadComment.ICreateThreadCommentOptions): Promise<boolean>;
    /**
     * Adds a reply to an existing root thread.
     * @param options Reply content, the owning unit, subunit and thread IDs, and an optional target comment ID.
     * @throws {Error} If the supplied target comment does not exist within the thread.
     * @returns {Promise<boolean>} `true` when the reply is created. Returns `false` when the root thread is not loaded or the command fails. Rejects when a host permission interceptor denies the write.
     * @throws {TypeError} If both content and attachments are empty.
     * @example
     * ```ts
     * const [thread] = univerAPI.getComments({ resolved: false });
     * if (thread) {
     *   await univerAPI.replyCommentAsync({
     *     unitId: thread.unitId,
     *     subUnitId: thread.subUnitId,
     *     threadId: thread.threadId,
     *     replyToCommentId: thread.children[0]?.id,
     *     content: 'Verified.',
     *   });
     * }
     * ```
     */
    replyCommentAsync(options: ThreadComment.IReplyThreadCommentOptions): Promise<boolean>;
    /**
     * Fetch the current viewer's emoji counts and memberships on a loaded root comment or reply.
     * @param target Unit, subunit, thread and comment IDs from a saved comment.
     * @returns The viewer's reaction summary, or `{ supported: false }` for a source without reaction reads.
     * @throws {Error} If the target is missing, access is denied or the viewer changes during the request.
     * @example
     * ```ts
     * const [thread] = univerAPI.getComments();
     * if (thread) {
     *     const result = await univerAPI.getCommentReactionsAsync({
     *         unitId: thread.unitId, subUnitId: thread.subUnitId, threadId: thread.threadId, commentId: thread.root.id,
     *     });
     *     if (result.supported) console.log(result.reactions);
     * }
     * ```
     */
    getCommentReactionsAsync(target: ThreadComment.IThreadCommentReactionTarget): Promise<ThreadComment.IThreadCommentReactionResult>;
    /**
     * Set the authenticated viewer's reaction on a loaded, unresolved comment. Repeating a state is idempotent.
     * @param options Target IDs, emoji and desired membership. Pass `active: false` to remove the reaction.
     * @returns The updated viewer-specific summary, or `{ supported: false }` when the source cannot set reactions.
     * @throws {Error} If the comment is missing or resolved, access is denied, or the source rejects the write.
     * @example
     * ```ts
     * const [thread] = univerAPI.getComments();
     * if (thread) {
     *     await univerAPI.setCommentReactionAsync({
     *         unitId: thread.unitId, subUnitId: thread.subUnitId, threadId: thread.threadId,
     *         commentId: thread.root.id, emoji: '👍', active: true,
     *     });
     * }
     * ```
     */
    setCommentReactionAsync(options: ThreadComment.ISetThreadCommentReactionOptions): Promise<ThreadComment.IThreadCommentReactionResult>;
    /**
     * Updates the content or attachments of an existing root comment or reply.
     * @param options Updated content and the owning unit, subunit, and comment IDs.
     * @returns {Promise<boolean>} `true` when the update command succeeds; otherwise, `false`. Rejects when a host permission interceptor denies the write.
     * @throws {TypeError} If both content and attachments are empty.
     * @example
     * ```ts
     * const [comment] = univerAPI.getComments({ resolved: false });
     * if (comment) {
     *   await univerAPI.updateCommentAsync({
     *     unitId: comment.unitId,
     *     subUnitId: comment.subUnitId,
     *     commentId: comment.root.id,
     *     content: 'Updated review result.',
     *   });
     * }
     * ```
     */
    updateCommentAsync(options: ThreadComment.IUpdateThreadCommentOptions): Promise<boolean>;
    /**
     * Deletes one comment, or the complete root and reply tree when `deleteThread` is `true`.
     * @param options Owning IDs, target comment ID, and the optional whole-thread flag.
     * @returns {Promise<boolean>} `true` when the delete command succeeds; otherwise, `false`. Rejects when a host permission interceptor denies the write.
     * @example
     * ```ts
     * const [comment] = univerAPI.getComments({ resolved: false });
     * if (comment) {
     *   await univerAPI.deleteCommentAsync({
     *     unitId: comment.unitId,
     *     subUnitId: comment.subUnitId,
     *     commentId: comment.root.id,
     *     deleteThread: true,
     *   });
     * }
     * ```
     */
    deleteCommentAsync(options: ThreadComment.IDeleteThreadCommentOptions): Promise<boolean>;
    /**
     * Resolves a thread. Pass `resolved: false` to reopen it.
     * @param options Owning IDs, a comment ID in the thread, and the desired resolution state.
     * @returns {Promise<boolean>} `true` when the resolve command succeeds; otherwise, `false`. Rejects when a host permission interceptor denies the write.
     * @example
     * ```ts
     * const [comment] = univerAPI.getComments({ resolved: false });
     * if (comment) {
     *   await univerAPI.resolveCommentAsync({
     *     unitId: comment.unitId,
     *     subUnitId: comment.subUnitId,
     *     commentId: comment.root.id,
     *   });
     * }
     * ```
     */
    resolveCommentAsync(options: ThreadComment.IResolveThreadCommentOptions): Promise<boolean>;
    /**
     * Queries locally loaded threads by unit, subunit, anchor kind, author, or resolution state.
     * @param [query] Optional filters. Omit the argument to return every locally loaded thread.
     * @returns Matching root threads, their replies, anchor kinds, parsed anchors, and related user IDs.
     * @example
     * ```ts
     * const workbook = univerAPI.getActiveWorkbook();
     * if (!workbook) {
     *   throw new Error('No active workbook');
     * }
     * const openAgentReviews = univerAPI.getComments({
     *   unitIds: [workbook.getId()],
     *   authorIds: ['agent-reviewer'],
     *   anchorKinds: [univerAPI.Enum.ThreadCommentAnchorKind.SHEET_DRAWING],
     *   resolved: false,
     * });
     * const sheetCellReviews = univerAPI.getComments({
     *   anchorKinds: [univerAPI.Enum.ThreadCommentAnchorKind.SHEET_CELL],
     * });
     * ```
     */
    getComments(query?: ThreadComment.IThreadCommentQuery): ThreadComment.IFacadeThreadCommentInfo[];
    /**
     * Synchronizes locally known threads from the configured datasource, then applies the same filters as `getComments`.
     * This method does not discover thread IDs that have never been loaded into the model.
     * @param [query] Optional filters. Omit the argument to synchronize and return every known thread.
     * @returns {Promise<ThreadComment.IFacadeThreadCommentInfo[]>} A promise resolving to the synchronized matching threads.
     * @example
     * ```ts
     * const workbook = univerAPI.getActiveWorkbook();
     * if (!workbook) {
     *   throw new Error('No active workbook');
     * }
     * const comments = await univerAPI.listCommentsAsync({
     *   unitIds: [workbook.getId()],
     *   anchorKinds: [univerAPI.Enum.ThreadCommentAnchorKind.SHEET_DRAWING],
     *   resolved: false,
     * });
     * comments.forEach(({ root, children, anchorKind, anchor }) => {
     *   console.log(root.id, children.length, anchorKind, anchor);
     * });
     * ```
     */
    listCommentsAsync(query?: ThreadComment.IThreadCommentQuery): Promise<ThreadComment.IFacadeThreadCommentInfo[]>;
}

export class FUniverThreadCommentMixin extends FUniver implements IFUniverThreadCommentMixin {
    declare private _threadCommentService: ThreadComment.ThreadCommentFacadeService;

    override _initialize(injector: Injector): void {
        let service: ThreadComment.ThreadCommentFacadeService | undefined;
        Object.defineProperty(this, '_threadCommentService', {
            get: () => service ??= injector.get(ThreadComment.ThreadCommentFacadeService),
        });
        this.disposeWithMe(this.registerEventHandler(this.Event.CommentReactionsChanged, () => (
            this._threadCommentService.onCommentReactionsChanged((target) => this.fireEvent(this.Event.CommentReactionsChanged, target))
        )));
    }

    /** @inheritdoc */
    override createCommentAsync(options: ThreadComment.ICreateThreadCommentOptions): Promise<boolean> {
        return this._threadCommentService.createCommentAsync(options);
    }

    /** @inheritdoc */
    override replyCommentAsync(options: ThreadComment.IReplyThreadCommentOptions): Promise<boolean> {
        return this._threadCommentService.replyCommentAsync(options);
    }

    /** @inheritdoc */
    override getCommentReactionsAsync(target: ThreadComment.IThreadCommentReactionTarget): Promise<ThreadComment.IThreadCommentReactionResult> {
        return this._threadCommentService.getCommentReactionsAsync(target);
    }

    /** @inheritdoc */
    override setCommentReactionAsync(options: ThreadComment.ISetThreadCommentReactionOptions): Promise<ThreadComment.IThreadCommentReactionResult> {
        return this._threadCommentService.setCommentReactionAsync(options);
    }

    /** @inheritdoc */
    override updateCommentAsync(options: ThreadComment.IUpdateThreadCommentOptions): Promise<boolean> {
        return this._threadCommentService.updateCommentAsync(options);
    }

    /** @inheritdoc */
    override deleteCommentAsync(options: ThreadComment.IDeleteThreadCommentOptions): Promise<boolean> {
        return this._threadCommentService.deleteCommentAsync(options);
    }

    /** @inheritdoc */
    override resolveCommentAsync(options: ThreadComment.IResolveThreadCommentOptions): Promise<boolean> {
        return this._threadCommentService.resolveCommentAsync(options);
    }

    /** @inheritdoc */
    override getComments(query: ThreadComment.IThreadCommentQuery = {}): ThreadComment.IFacadeThreadCommentInfo[] {
        return this._threadCommentService.getComments(query);
    }

    /** @inheritdoc */
    override async listCommentsAsync(query: ThreadComment.IThreadCommentQuery = {}): Promise<ThreadComment.IFacadeThreadCommentInfo[]> {
        return this._threadCommentService.listCommentsAsync(query);
    }
}

FUniver.extend(FUniverThreadCommentMixin);

declare module '@univerjs/core/facade' {
    interface FUniver extends IFUniverThreadCommentMixin {}
}
