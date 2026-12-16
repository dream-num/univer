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

import type { DocumentDataModel, IAccessor, ICommand } from '@univerjs/core';
import type { ActiveCommentInfo } from '@univerjs/thread-comment-ui';
import {
    BuildTextUtils,
    CommandType,
    ICommandService,
    isInternalEditorID,
    IUniverInstanceService,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { DocSelectionManagerService } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { DOC_REVIEW_LIST, DOC_REVIEW_PANEL, DocSelectionRenderService, openDocReviewPanel } from '@univerjs/docs-ui';
import { IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { getDT, ThreadCommentAnchorKind } from '@univerjs/thread-comment';
import { ThreadCommentDraftService, ThreadCommentPanelService } from '@univerjs/thread-comment-ui';
import { ComponentManager, ISidebarService } from '@univerjs/ui';
import { DocThreadCommentService } from '../../services/doc-thread-comment.service';

function openCommentPanel(accessor: IAccessor, autoFocus?: boolean, initialUnitId?: string): void {
    const sidebar = accessor.get(ISidebarService);
    if (accessor.get(ComponentManager).get(DOC_REVIEW_LIST)) {
        openDocReviewPanel(sidebar, undefined, undefined, autoFocus, initialUnitId);
    } else {
        openDocReviewPanel(sidebar, 'docs-thread-comment-ui.panel.title', 320, autoFocus, initialUnitId);
    }
}

export interface IShowCommentPanelOperationParams {
    activeComment: ActiveCommentInfo;
    /**
     * Controls initial focus when opening the desktop comment sidebar.
     * This stable option defaults to `true`. Use `false` when following the caret.
     * @example
     * ```ts
     * await univerAPI.executeCommand(ShowCommentPanelOperation.id, {
     *     activeComment: { unitId, subUnitId, commentId },
     *     autoFocus: false,
     * });
     * ```
     */
    autoFocus?: boolean;
}

export const ShowCommentPanelOperation: ICommand<IShowCommentPanelOperationParams> = {
    id: 'docs.operation.show-comment-panel',
    type: CommandType.OPERATION,
    handler(accessor, params) {
        const panelService = accessor.get(ThreadCommentPanelService);

        const current = accessor.get(IUniverInstanceService).getCurrentUnitOfType(UniverInstanceType.UNIVER_DOC);
        const hostId = current && isInternalEditorID(current.getUnitId()) ? params?.activeComment?.unitId : undefined;
        openCommentPanel(accessor, params?.autoFocus, hostId);

        if (params) {
            panelService.setActiveComment(params?.activeComment);
        }

        return true;
    },
};

export const ToggleCommentPanelOperation: ICommand = {
    id: 'docs.operation.toggle-comment-panel',
    type: CommandType.OPERATION,
    handler(accessor) {
        const panelService = accessor.get(ThreadCommentPanelService);
        const sidebarService = accessor.get(ISidebarService);

        if (sidebarService.visible && sidebarService.options.children?.label === DOC_REVIEW_PANEL) {
            sidebarService.close();
            panelService.setActiveComment(null);
        } else {
            openCommentPanel(accessor);
        }
        return true;
    },
};

export const StartAddCommentOperation: ICommand = {
    id: 'docs.operation.start-add-comment',
    type: CommandType.OPERATION,
    handler(accessor) {
        const panelService = accessor.get(ThreadCommentPanelService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const doc = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const renderManagerService = accessor.get(IRenderManagerService);
        const userManagerService = accessor.get(UserManagerService);
        const docCommentService = accessor.get(DocThreadCommentService);
        const commandService = accessor.get(ICommandService);
        const textRange = docSelectionManagerService.getActiveTextRange();
        if (!doc || !textRange) {
            return false;
        }

        const docSelectionRenderManager = renderManagerService.getRenderUnitById(doc.getUnitId())?.with(DocSelectionRenderService);
        docSelectionRenderManager?.setReserveRangesStatus(true);
        if (textRange.collapsed) {
            return commandService.syncExecuteCommand(ToggleCommentPanelOperation.id);
        }

        commandService.executeCommand(ShowCommentPanelOperation.id);
        const unitId = doc.getUnitId();
        const dataStream = (doc.getBody()?.dataStream ?? '').slice(textRange.startOffset, textRange.endOffset);
        const text = BuildTextUtils.transform.getPlainText(dataStream);
        const subUnitId = DEFAULT_DOC_SUBUNIT_ID;
        const commentId = '';
        const comment = {
            unitId,
            subUnitId,
            id: commentId,
            ref: text,
            dT: getDT(),
            personId: userManagerService.getCurrentUser().userID,
            text: {
                dataStream: '\r\n',
            },
            startOffset: textRange.startOffset!,
            endOffset: textRange.endOffset!,
            collapsed: true,
            threadId: commentId,
        };

        docSelectionRenderManager?.blur();
        docCommentService.startAdd(comment);
        panelService.setActiveComment({
            unitId,
            subUnitId,
            commentId,
        });

        return true;
    },
};

export const AddDocDrawingCommentOperation: ICommand = {
    id: 'docs.operation.add-drawing-comment',
    type: CommandType.OPERATION,
    handler(accessor) {
        const drawing = accessor.get(IDrawingManagerService).getFocusDrawings()[0];
        const doc = accessor.get(IUniverInstanceService)
            .getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (!drawing || !doc || drawing.unitId !== doc.getUnitId()) {
            return false;
        }
        accessor.get(ThreadCommentDraftService).place({
            unitId: drawing.unitId,
            subUnitId: drawing.subUnitId,
            anchor: {
                kind: ThreadCommentAnchorKind.DOC_DRAWING,
                pageId: drawing.subUnitId,
                elementId: drawing.drawingId,
            },
        });
        openCommentPanel(accessor);
        return true;
    },
};
