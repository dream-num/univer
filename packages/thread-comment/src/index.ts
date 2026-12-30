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

import './error/diagnostics';

export {
    AddCommentCommand,
    DeleteCommentCommand,
    DeleteCommentTreeCommand,
    ResolveCommentCommand,
    SetCommentReactionCommand,
    UpdateCommentCommand,
} from './commands/commands/comment.command';
export type {
    IAddCommentCommandParams,
    IDeleteCommentCommandParams,
    IDeleteCommentTreeCommandParams,
    IResolveCommentCommandParams,
    IUpdateCommentCommandParams,
} from './commands/commands/comment.command';
export {
    AddCommentMutation,
    DeleteCommentMutation,
    ResolveCommentMutation,
    UpdateCommentMutation,
    UpdateCommentRefMutation,
} from './commands/mutations/comment.mutation';
export type {
    IAddCommentMutationParams,
    IDeleteCommentMutationParams,
    IResolveCommentMutationParams,
    IUpdateCommentMutationParams,
    IUpdateCommentPayload,
    IUpdateCommentRefMutationParams,
} from './commands/mutations/comment.mutation';
export {
    createThreadCommentResourceHook,
} from './common/tc-resource';
export { getDT } from './common/utils';
export type { IUniverThreadCommentConfig } from './config/config';
export { ThreadCommentModel } from './models/thread-comment.model';
export type { CommentUpdate, IThreadCommentQuery, IThreadInfo } from './models/thread-comment.model';
export { UniverThreadCommentPlugin } from './plugin';
export { IThreadCommentAuthzService, ThreadCommentAuthzService } from './services/tc-authz.service';
export type { IThreadCommentAuthz, IThreadCommentAuthzTarget, ThreadCommentWriteAction } from './services/tc-authz.service';
export { IThreadCommentDataSourceService, ThreadCommentDataSourceService } from './services/tc-datasource.service';
export type { IThreadCommentDataSource, ThreadCommentJSON } from './services/tc-datasource.service';
export { isThreadCommentDocumentBody, normalizeThreadCommentContent, ThreadCommentFacadeService } from './services/thread-comment-api.service';
export type {
    ICreateThreadCommentOptions,
    IDeleteThreadCommentOptions,
    IFacadeThreadCommentInfo,
    IReplyThreadCommentOptions,
    IResolveThreadCommentOptions,
    IUpdateThreadCommentOptions,
    ThreadCommentContent,
} from './services/thread-comment-api.service';
export {
    deserializeThreadCommentAnchor,
    isThreadCommentAnchor,
    serializeThreadCommentAnchor,
    ThreadCommentAnchorKind,
} from './types/comment-anchor';
export type {
    IThreadCommentAnchor,
    IThreadCommentBaseRecordAnchor,
    IThreadCommentElementAnchor,
    IThreadCommentPositionAnchor,
} from './types/comment-anchor';
export type { ISetThreadCommentReactionOptions, IThreadCommentReaction, IThreadCommentReactionResult, IThreadCommentReactionTarget } from './types/comment-reaction';
export { TC_PLUGIN_NAME } from './types/const';
export type { IBaseComment, IThreadComment, IThreadCommentMention } from './types/interfaces/i-thread-comment';
