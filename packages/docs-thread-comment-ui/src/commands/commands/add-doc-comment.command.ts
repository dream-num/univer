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

import type { DocumentDataModel, ICommand } from '@univerjs/core';
import type { IAddDocTextRangeCommentParams } from '@univerjs/docs-thread-comment';
import {
    CommandType,
    getRichTextEditPath,
    ICommandService,
    IConfigService,
    IPermissionService,
    IUniverInstanceService,
    sequenceExecute,
} from '@univerjs/core';
import { getDocumentCommentPermission, getDocumentPermissionValue, RichTextEditingMutation } from '@univerjs/docs';
import { prepareDocTextRangeComment } from '@univerjs/docs-thread-comment';
import { UnitAction } from '@univerjs/protocol';
import { SetActiveCommentOperation } from '@univerjs/thread-comment-ui';
import type { IUniverDocsThreadCommentUIConfig } from '../../config/config';
import { DOCS_THREAD_COMMENT_UI_PLUGIN_CONFIG_KEY } from '../../config/config';

export type IAddDocCommentComment = IAddDocTextRangeCommentParams;

/** Adds a document comment and activates it in the UI comment panel. */
export const AddDocCommentComment: ICommand<IAddDocCommentComment> = {
    id: 'docs.command.add-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }

        const permissions = accessor.get(IPermissionService);
        if (!getDocumentCommentPermission(permissions, params.unitId)) {
            return false;
        }

        const prepared = await prepareDocTextRangeComment(accessor, params);
        if (!prepared) {
            return false;
        }
        const activeOperation = {
            id: SetActiveCommentOperation.id,
            params: {
                unitId: prepared.comment.unitId,
                subUnitId: prepared.comment.subUnitId,
                commentId: prepared.comment.id,
            },
        };
        const decorationMutation = {
            id: RichTextEditingMutation.id,
            params: {
                ...prepared.decorationMutationParams,
                textRanges: null,
                noNeedSetTextRange: true,
            },
        };
        const commands = accessor.get(ICommandService);
        const config = accessor.get(IConfigService).getConfig<IUniverDocsThreadCommentUIConfig>(DOCS_THREAD_COMMENT_UI_PLUGIN_CONFIG_KEY);
        if (config?.serverAddsCommentAnchor && !getDocumentPermissionValue(permissions, params.unitId, params.unitId, UnitAction.Edit)) {
            const model = accessor.get(IUniverInstanceService).getUnit<DocumentDataModel>(params.unitId);
            const { actions, segmentId } = prepared.decorationMutationParams;
            if (!model || !actions) {
                return false;
            }

            const added = await commands.executeCommand(prepared.commentMutation.id, {
                ...prepared.commentMutation.params,
                deriveDocumentCommentAnchor: true,
            });
            if (!added) {
                return false;
            }

            // The server constructs the shared anchor from the accepted range. Preview it once on the author.
            const path = getRichTextEditPath(model, segmentId);
            const anchored = await commands.executeCommand(RichTextEditingMutation.id, {
                ...decorationMutation.params,
                actions: [...path, ...actions.slice(1)],
            }, { onlyLocal: true, fromCollab: true });
            return Boolean(anchored) && commands.executeCommand(activeOperation.id, activeOperation.params);
        }
        return (await sequenceExecute([
            prepared.commentMutation,
            decorationMutation,
            activeOperation,
        ], commands)).result;
    },
};
