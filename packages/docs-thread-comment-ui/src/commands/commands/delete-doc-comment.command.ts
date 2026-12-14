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
import { CommandType, ErrorService, ICommandService, sequenceExecute } from '@univerjs/core';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { deleteCustomDecorationFactory } from '@univerjs/docs-ui';
import {
    DeleteCommentMutation,
    IThreadCommentAuthzService,
    IThreadCommentDataSourceService,
    ThreadCommentModel,
} from '@univerjs/thread-comment';

export interface IDeleteDocCommentComment {
    unitId: string;
    commentId: string;
    subUnitId?: string;
    segmentId?: string;
    /** When true, deletes the comment thread and removes its decoration in the same synchronous turn. */
    deleteThread?: boolean;
}

export const DeleteDocCommentComment: ICommand<IDeleteDocCommentComment> = {
    id: 'docs.command.delete-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }
        const { commentId, unitId, subUnitId = DEFAULT_DOC_SUBUNIT_ID, segmentId, deleteThread } = params;
        const commandService = accessor.get(ICommandService);

        if (deleteThread) {
            const threadCommentModel = accessor.get(ThreadCommentModel);
            const dataSourceService = accessor.get(IThreadCommentDataSourceService);
            const commentWithChildren = threadCommentModel.getCommentWithChildren(unitId, subUnitId, commentId);
            if (!commentWithChildren) {
                return false;
            }
            if (accessor.has(IThreadCommentAuthzService)) {
                const { root } = commentWithChildren;
                const authzService = accessor.get(IThreadCommentAuthzService);
                if (!authzService.canWrite('delete', { unitId, subUnitId, ref: root.ref, personId: root.personId })) {
                    if (accessor.has(ErrorService)) {
                        accessor.get(ErrorService).emitPermissionDenied(unitId);
                    }
                    return false;
                }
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

            // Re-verify the root still exists after the async remote delete and emit both mutations synchronously.
            const currentRoot = threadCommentModel.getCommentWithChildren(unitId, subUnitId, commentId)?.root;
            if (!currentRoot) {
                return false;
            }
            const doMutation = deleteCustomDecorationFactory(accessor, {
                id: currentRoot.id,
                unitId,
                segmentId: segmentId ?? currentRoot.segmentId,
            });
            if (doMutation) {
                const decorationExecuted = commandService.syncExecuteCommand(doMutation.id, {
                    ...doMutation.params,
                    textRanges: null,
                    noNeedSetTextRange: true,
                });
                if (!decorationExecuted) {
                    return false;
                }
            }
            return commandService.syncExecuteCommand(DeleteCommentMutation.id, {
                unitId,
                subUnitId,
                commentId: currentRoot.id,
            });
        }

        const doMutation = deleteCustomDecorationFactory(accessor, {
            id: commentId,
            unitId,
            segmentId,
        });

        if (doMutation) {
            return (await sequenceExecute([doMutation], commandService)).result;
        }

        return false;
    },
};
