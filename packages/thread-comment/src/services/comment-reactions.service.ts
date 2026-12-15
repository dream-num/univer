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

import {
    createUniverError,
    Inject,
    IUniverInstanceService,
    UniverError,
    UniverErrorCode,
    UserManagerService,
} from '@univerjs/core';
import type { ISetThreadCommentReactionOptions, IThreadCommentReactionResult, IThreadCommentReactionTarget } from '../types/comment-reaction';
import { ThreadCommentModel } from '../models/thread-comment.model';
import { IThreadCommentAuthzService } from './tc-authz.service';
import { IThreadCommentDataSourceService } from './tc-datasource.service';

export class ThreadCommentReactionService {
    constructor(
        @Inject(ThreadCommentModel) private readonly _model: ThreadCommentModel,
        @IThreadCommentAuthzService private readonly _authz: IThreadCommentAuthzService,
        @IThreadCommentDataSourceService private readonly _sources: IThreadCommentDataSourceService,
        @IUniverInstanceService private readonly _instances: IUniverInstanceService,
        @Inject(UserManagerService) private readonly _users: UserManagerService
    ) {}

    get(target: IThreadCommentReactionTarget): Promise<IThreadCommentReactionResult> {
        return this._request(target);
    }

    async set(options: ISetThreadCommentReactionOptions): Promise<IThreadCommentReactionResult> {
        if (typeof options.emoji !== 'string' || !options.emoji.trim() || typeof options.active !== 'boolean') {
            throw createUniverError(TypeError, UniverErrorCode.INVALID_COMMENT, 'A comment reaction requires an emoji and a boolean active state.');
        }
        return this._request(options, { emoji: options.emoji, active: options.active });
    }

    onChanged(listener: (target: IThreadCommentReactionTarget) => void) {
        return this._model.commentReactionsChanged$.subscribe((target) => {
            const context = this._context(target);
            if (context && this._authz.canRead(context.root) && this._authz.canRead(context.comment)) {
                listener(target);
            }
        });
    }

    private _context({ unitId, subUnitId, threadId, commentId }: IThreadCommentReactionTarget) {
        const root = this._model.getRootComment(unitId, subUnitId, threadId);
        const comment = this._model.getComment(unitId, subUnitId, commentId);
        if (root && comment?.threadId === threadId) {
            return { root, comment: { ...comment, ref: root.ref } };
        }
    }

    private _readable(target: IThreadCommentReactionTarget) {
        const context = this._context(target);
        if (!context) {
            throw new UniverError(UniverErrorCode.INVALID_COMMENT, 'The target comment is not loaded in this thread.');
        }
        if (!this._authz.canRead(context.root) || !this._authz.canRead(context.comment)) {
            throw new UniverError(UniverErrorCode.PERMISSION_DENIED, 'Reading reactions on this comment is not permitted.');
        }
        return context;
    }

    private async _request(
        { unitId, subUnitId, threadId, commentId }: IThreadCommentReactionTarget,
        change?: Pick<ISetThreadCommentReactionOptions, 'emoji' | 'active'>
    ): Promise<IThreadCommentReactionResult> {
        const target = { unitId, subUnitId, threadId, commentId };
        const { root, comment } = this._readable(target);
        if (change && (root.resolved || !this._authz.canWrite('reply', comment))) {
            throw new UniverError(UniverErrorCode.PERMISSION_DENIED, 'Setting reactions on this comment is not permitted.');
        }

        const source = this._sources.dataSource;
        const unit = this._instances.getUnit(unitId);
        const viewer = this._users.getCurrentUser();
        // List refreshes replace comment objects. Only a removal ends the target's lifetime,
        // even when the same IDs are subsequently reused in this unit.
        let removed = false;
        const subscription = this._model.commentUpdate$.subscribe((event) => {
            if (event.type === 'delete' && event.unitId === unitId && event.subUnitId === subUnitId
                && (event.payload.commentId === root.id || event.payload.commentId === commentId)) {
                removed = true;
            }
        });
        let result: IThreadCommentReactionResult | undefined;
        try {
            result = change
                ? await source?.setCommentReaction?.({ ...target, ...change })
                : await source?.getCommentReactions?.(target);
        } finally {
            subscription.unsubscribe();
        }
        if (source !== this._sources.dataSource || viewer !== this._users.getCurrentUser()) {
            throw new UniverError(UniverErrorCode.INVALID_COMMENT, 'The comment viewer or data source changed during the request.');
        }
        if (removed || unit !== this._instances.getUnit(unitId) || root.id !== this._readable(target).root.id) {
            throw new UniverError(UniverErrorCode.INVALID_COMMENT, 'The comment unit or thread changed during the request.');
        }
        if (!result?.supported) {
            return { supported: false };
        }
        if (change) {
            this._model.notifyCommentReactionsChanged(target);
        }
        return result;
    }
}
