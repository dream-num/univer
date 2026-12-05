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

import type { ICommand } from '@univerjs/core';
import { CommandType, ICommandService, IUniverInstanceService, UserManagerService } from '@univerjs/core';
import type { IThreadComment } from '../../types/interfaces/i-thread-comment';
import type { IUpdateCommentPayload } from '../mutations/comment.mutation';
import { ThreadCommentModel } from '../../models/thread-comment.model';
import { IThreadCommentDataSourceService } from '../../services/tc-datasource.service';
import { deserializeThreadCommentAnchor, ThreadCommentAnchorKind } from '../../types/comment-anchor';
import {
    AddCommentMutation,
    DeleteCommentMutation,
    ResolveCommentMutation,
    UpdateCommentMutation,
} from '../mutations/comment.mutation';

type CommentWriteKind = 'resolve' | 'update';
const latestWriteVersions = new WeakMap<IThreadComment, Record<CommentWriteKind, number>>();
const latestSuccessfulWriteVersions = new WeakMap<IThreadComment, Record<CommentWriteKind, number>>();

function startCommentWrite(comment: IThreadComment, kind: CommentWriteKind): number {
    const versions = latestWriteVersions.get(comment) ?? { resolve: 0, update: 0 };
    const version = versions[kind] + 1;
    versions[kind] = version;
    latestWriteVersions.set(comment, versions);
    return version;
}

function acceptSuccessfulCommentWrite(comment: IThreadComment, kind: CommentWriteKind, version: number): boolean {
    const versions = latestSuccessfulWriteVersions.get(comment) ?? { resolve: 0, update: 0 };
    if (version < versions[kind]) {
        return false;
    }
    // A newer rejected request must not hide an earlier accepted write.
    versions[kind] = version;
    latestSuccessfulWriteVersions.set(comment, versions);
    return true;
}

export interface IAddCommentCommandParams {
    unitId: string;
    subUnitId: string;
    comment: IThreadComment;
}

export const AddCommentCommand: ICommand<IAddCommentCommandParams> = {
    id: 'thread-comment.command.add-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const commandService = accessor.get(ICommandService);
        const dataSourceService = accessor.get(IThreadCommentDataSourceService);
        const threadCommentModel = accessor.get(ThreadCommentModel);
        const { comment: originComment } = params;
        const isRoot = !originComment.parentId;
        const sourceRoot = isRoot ? originComment : threadCommentModel.getRootComment(params.unitId, params.subUnitId, originComment.threadId);
        const pdfSource = deserializeThreadCommentAnchor(sourceRoot?.ref ?? '')?.kind === ThreadCommentAnchorKind.PDF_TARGET;
        const instances = pdfSource ? accessor.get(IUniverInstanceService) : undefined;
        const owner = instances?.getUnit(params.unitId);
        const users = pdfSource ? accessor.get(UserManagerService) : undefined;
        const userId = users?.getCurrentUser().userID;
        if (!isRoot && threadCommentModel.getRootComment(params.unitId, params.subUnitId, originComment.threadId)?.id !== originComment.parentId) {
            return false;
        }
        const savedComment = await dataSourceService.addComment(originComment);
        if (pdfSource && (instances?.getUnit(params.unitId) !== owner || users?.getCurrentUser().userID !== userId)) {
            return false;
        }
        const canonicalRoot = !isRoot && pdfSource ? threadCommentModel.getRootComment(params.unitId, params.subUnitId, savedComment.threadId) : undefined;
        const canonicalPdfParent = !!canonicalRoot && canonicalRoot.id === savedComment.parentId && canonicalRoot.ref === sourceRoot?.ref;
        const comment = {
            ...savedComment,
            unitId: params.unitId,
            subUnitId: params.subUnitId,
            ref: originComment.ref,
            parentId: canonicalPdfParent ? savedComment.parentId : originComment.parentId,
            ...(!isRoot ? { threadId: canonicalPdfParent ? savedComment.threadId : originComment.threadId } : {}),
        };
        const syncUpdateMutationToColla = dataSourceService.shouldSyncUpdateMutation?.(params.unitId) ?? dataSourceService.syncUpdateMutationToColla;

        if (!isRoot && threadCommentModel.getRootComment(params.unitId, params.subUnitId, comment.threadId)?.id !== comment.parentId) {
            try {
                await dataSourceService.deleteComment(params.unitId, params.subUnitId, comment.threadId, comment.id);
            } catch {
                // The local thread is already gone. Server-side parent validation remains authoritative.
            }
            return false;
        }

        const redo = {
            id: AddCommentMutation.id,
            params: {
                ...params,
                comment,
            },
        };

        if (pdfSource) {
            return commandService.syncExecuteCommand(redo.id, redo.params, { onlyLocal: !syncUpdateMutationToColla });
        }

        if (isRoot) {
            const res = await commandService.executeCommand(redo.id, redo.params, { onlyLocal: !syncUpdateMutationToColla });
            return res;
        }

        return commandService.executeCommand(redo.id, redo.params, {
            onlyLocal: !syncUpdateMutationToColla,
        });
    },
};

export interface IUpdateCommentCommandParams {
    unitId: string;
    subUnitId: string;
    payload: IUpdateCommentPayload;
}

export const UpdateCommentCommand: ICommand<IUpdateCommentCommandParams> = {
    id: 'thread-comment.command.update-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const { unitId, subUnitId, payload } = params;
        const commandService = accessor.get(ICommandService);
        const threadCommentModel = accessor.get(ThreadCommentModel);
        const dataSourceService = accessor.get(IThreadCommentDataSourceService);
        const syncUpdateMutationToColla = dataSourceService.shouldSyncUpdateMutation?.(params.unitId) ?? dataSourceService.syncUpdateMutationToColla;
        const current = threadCommentModel.getComment(
            unitId,
            subUnitId,
            payload.commentId
        );

        if (!current) {
            return false;
        }

        const { children, ...currentComment } = current;
        const writeVersion = startCommentWrite(current, 'update');
        const success = await dataSourceService.updateComment({
            ...currentComment,
            ...payload,
        });

        if (
            !success
            || threadCommentModel.getComment(unitId, subUnitId, payload.commentId) !== current
            || !acceptSuccessfulCommentWrite(current, 'update', writeVersion)
        ) {
            return false;
        }

        const redo = {
            id: UpdateCommentMutation.id,
            params,
        };

        return commandService.executeCommand(redo.id, redo.params, { onlyLocal: !syncUpdateMutationToColla });
    },
};

export interface IResolveCommentCommandParams {
    unitId: string;
    subUnitId: string;
    commentId: string;
    resolved: boolean;
}

export const ResolveCommentCommand: ICommand<IResolveCommentCommandParams> = {
    id: 'thread-comment.command.resolve-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const { unitId, subUnitId, resolved, commentId } = params;
        const dataSourceService = accessor.get(IThreadCommentDataSourceService);
        const threadCommentModel = accessor.get(ThreadCommentModel);
        const requestedComment = threadCommentModel.getComment(unitId, subUnitId, commentId);
        const currentComment = requestedComment?.parentId
            ? threadCommentModel.getRootComment(unitId, subUnitId, requestedComment.threadId)
            : requestedComment;
        const syncUpdateMutationToColla = dataSourceService.shouldSyncUpdateMutation?.(params.unitId) ?? dataSourceService.syncUpdateMutationToColla;
        if (!currentComment) {
            return false;
        }

        const writeVersion = startCommentWrite(currentComment, 'resolve');
        const success = await dataSourceService.resolveComment({
            ...currentComment,
            resolved,
        });

        if (
            !success
            || threadCommentModel.getComment(unitId, subUnitId, currentComment.id) !== currentComment
            || !acceptSuccessfulCommentWrite(currentComment, 'resolve', writeVersion)
        ) {
            return false;
        }

        const commandService = accessor.get(ICommandService);

        return commandService.executeCommand(
            ResolveCommentMutation.id,
            { ...params, commentId: currentComment.id },
            { onlyLocal: !syncUpdateMutationToColla }
        );
    },
};

export interface IDeleteCommentCommandParams {
    unitId: string;
    subUnitId: string;
    commentId: string;
}

/**
 * Delete Reply
 */
export const DeleteCommentCommand: ICommand<IDeleteCommentCommandParams> = {
    id: 'thread-comment.command.delete-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const threadCommentModel = accessor.get(ThreadCommentModel);
        const dataSourceService = accessor.get(IThreadCommentDataSourceService);
        const commandService = accessor.get(ICommandService);
        const { unitId, subUnitId, commentId } = params;
        const syncUpdateMutationToColla = dataSourceService.shouldSyncUpdateMutation?.(params.unitId) ?? dataSourceService.syncUpdateMutationToColla;

        const comment = threadCommentModel.getComment(unitId, subUnitId, commentId);
        if (!comment) {
            return false;
        }

        if (!(await dataSourceService.deleteComment(unitId, subUnitId, comment.threadId, commentId))) {
            return false;
        }

        const redo = {
            id: DeleteCommentMutation.id,
            params,
        };

        return commandService.executeCommand(redo.id, redo.params, { onlyLocal: !syncUpdateMutationToColla });
    },
};

export interface IDeleteCommentTreeCommandParams {
    unitId: string;
    subUnitId: string;
    commentId: string;
}

export const DeleteCommentTreeCommand: ICommand<IDeleteCommentCommandParams> = {
    id: 'thread-comment.command.delete-comment-tree',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const threadCommentModel = accessor.get(ThreadCommentModel);
        const commandService = accessor.get(ICommandService);
        const dataSourceService = accessor.get(IThreadCommentDataSourceService);
        const { unitId, subUnitId, commentId } = params;

        const commentWithChildren = threadCommentModel.getCommentWithChildren(unitId, subUnitId, commentId);
        if (!commentWithChildren) {
            return false;
        }

        const deleted = dataSourceService.deleteThread
            ? await dataSourceService.deleteThread(unitId, subUnitId, commentWithChildren.root.threadId)
            : await dataSourceService.deleteComment(
                unitId,
                subUnitId,
                commentWithChildren.root.threadId,
                commentWithChildren.root.id
            );
        if (!deleted) {
            return false;
        }

        return await commandService.executeCommand(DeleteCommentMutation.id, {
            unitId,
            subUnitId,
            commentId: commentWithChildren.root.id,
        }, { onlyLocal: !(dataSourceService.shouldSyncUpdateMutation?.(unitId) ?? dataSourceService.syncUpdateMutationToColla) });
    },
};
