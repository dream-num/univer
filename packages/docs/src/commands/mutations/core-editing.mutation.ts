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

import type {
    DeleteDirection,
    DocumentDataModel,
    IExecutionOptions,
    IMutation,
    IMutationCommonParams,
    JSONXActions,
    Nullable,
    TPriority,
} from '@univerjs/core';
import type { DocumentViewModel, INodePosition, ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    CommandType,
    CustomCommandExecutionError,
    getDrawingTextSegmentId,
    IUniverInstanceService,
    JSONX,
    RedoCommandId,
    UndoCommandId,
    UniverInstanceType,
} from '@univerjs/core';
import { getDocumentLayoutPresentation, IRenderManagerService } from '@univerjs/engine-render';
import type {
    DocumentWriteMode,
    IDocumentReviewReplay,
    IDocumentReviewSubmission,
} from '../../services/doc-review.service';
import type { IDocStateChangeInfo } from '../../services/doc-state-emit.service';
import { assertDocumentCommentReplayOwner } from '../../services/doc-review.service';
import { DocSelectionManagerService } from '../../services/doc-selection-manager.service';
import { DocSkeletonManagerService } from '../../services/doc-skeleton-manager.service';
import { DocStateEmitService } from '../../services/doc-state-emit.service';
import { RICH_TEXT_EDITING_MUTATION_ID } from './core-editing.mutation-id';
import { isDocSdtMutationAllowed, validateDocStructureMutation } from './doc-structure-mutation-validation';

export enum DocHistoryAction {
    DeleteChart = 'delete-chart',
    DeleteDivider = 'delete-divider',
    DeleteImage = 'delete-image',
    DeleteShape = 'delete-shape',
    EditTableCell = 'edit-table-cell',
    FormatParagraph = 'format-paragraph',
    InsertCustomRange = 'insert-custom-range',
    UpdateImage = 'update-image',
    UpdatePageLayout = 'update-page-layout',
}

/** Local visual affinity after single-character deletion in markup view. */
export const DOC_DELETE_CARET = Symbol('doc-delete-caret');

export interface IRichTextEditingMutationParams extends IMutationCommonParams {
    [DOC_DELETE_CARET]?: { direction: DeleteDirection; position: INodePosition };
    unitId: string;
    /** The internal editor displays an operation already authorized and applied to its host document. */
    [DOC_INTERNAL_TEXT_PROJECTION]?: boolean;
    writeMode?: DocumentWriteMode;
    trackMove?: boolean;
    reviewSubmission?: IDocumentReviewSubmission;
    reviewReplay?: IDocumentReviewReplay;
    /** Host-owned transient layout state, used only by local editor history. */
    layoutState?: unknown;
    historyAction?: string;
    historyActions?: string[];
    actions: JSONXActions;
    textRanges: Nullable<ITextRangeWithStyle[]>;
    segmentId?: string;
    prevTextRanges?: Nullable<ITextRangeWithStyle[]>;
    noNeedSetTextRange?: boolean;
    isCompositionEnd?: boolean;
    noHistory?: boolean;
    /** Skip automatic undo history while retaining collaboration for a manually owned history item. */
    skipHistory?: boolean;
    // Do you need to compose the undo and redo of history, and compose of the change states.
    debounce?: boolean;
    options?: { [key: string]: boolean };
    // Whether this mutation is from a sync operation.
    isSync?: boolean;
    isEditing?: boolean;
    syncer?: string;
}

/** Local execution option for the cached inverse of an uncommitted IME composition. */
export const DOC_IME_ROLLBACK = Symbol('doc-ime-rollback');
export const DOC_INTERNAL_TEXT_PROJECTION = Symbol('doc-internal-text-projection');

function extractDocumentBodyActions(actions: JSONXActions, segmentId: string): Nullable<JSONXActions> {
    if (!Array.isArray(actions)) {
        return;
    }
    const bodyActions = actions.indexOf('body') > -1
        ? actions
        : actions.find((action) => Array.isArray(action) && action.indexOf('body') > -1);
    if (!Array.isArray(bodyActions)) {
        return;
    }

    const bodyIndex = bodyActions.indexOf('body');
    if (bodyIndex === -1) {
        return;
    }
    const storyId = bodyIndex === 0 ? '' : bodyActions[bodyIndex - 1];
    const actionSegmentId = bodyIndex === 3 && bodyActions[0] === 'drawings' && typeof bodyActions[1] === 'string' && bodyActions[2] === 'textBox'
        ? getDrawingTextSegmentId(bodyActions[1])
        : storyId;
    return actionSegmentId === segmentId ? bodyActions.slice(bodyIndex) : undefined;
}

/**
 * Transforms document selections through the same JSONX actions applied by a rich-text mutation.
 * Collaboration and rendering use this shared offset rule so the Main interaction window follows
 * the transformed local caret before an authoritative background layout is published.
 */
export function transformDocumentTextRanges(
    actions: JSONXActions,
    textRanges: ITextRangeWithStyle[],
    priority: TPriority = 'right'
): ITextRangeWithStyle[] {
    if (textRanges.length === 0) {
        return [];
    }

    const segmentId = textRanges[0].segmentId ?? '';

    const bodyActions = extractDocumentBodyActions(actions, segmentId);
    if (bodyActions == null) {
        return textRanges;
    }

    return textRanges.map((textRange) => {
        const startOffset = JSONX.transformPosition(bodyActions, textRange.startOffset, priority);
        const endOffset = JSONX.transformPosition(bodyActions, textRange.endOffset, priority);
        return {
            ...textRange,
            startOffset,
            endOffset,
            collapsed: startOffset === endOffset,
        };
    });
}

function applyValidatedDocumentActions(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions,
    isHistoryReplay = false
): { undoActions: JSONXActions; preservesStructure: boolean } {
    const before = documentDataModel.getSnapshot();
    const undoActions = JSONX.invertWithDoc(actions, before);
    documentDataModel.apply(actions);
    try {
        return {
            undoActions,
            preservesStructure: validateDocStructureMutation(documentDataModel, segmentId, actions, undoActions, isHistoryReplay),
        };
    } catch (error) {
        documentDataModel.apply(undoActions);
        throw error;
    }
}

function resetDocumentViewModel(
    documentViewModel: DocumentViewModel | null | undefined,
    documentDataModel: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions,
    preservesStructure: boolean
): void {
    if (documentViewModel == null) {
        return;
    }
    const didResetIncrementally = segmentId === '' && preservesStructure && (
        documentViewModel.resetByValidatedTextMutation?.(documentDataModel, actions) ||
        documentViewModel.resetByValidatedMetadataMutation?.(documentDataModel, actions)
    );
    if (!didResetIncrementally) {
        documentViewModel.reset(documentDataModel);
    }
}

function scheduleDocumentSelectionUpdate(
    selectionManager: DocSelectionManagerService,
    params: IRichTextEditingMutationParams,
    isSync: boolean
): void {
    const { unitId, textRanges, trigger, noNeedSetTextRange, isEditing = true } = params;
    if (noNeedSetTextRange || textRanges == null || textRanges.length === 0 || trigger == null || isSync) {
        return;
    }
    const selectionTarget = { unitId, subUnitId: unitId };
    const currentSelection = selectionManager.getSelectionInfo(selectionTarget);
    const logicalTextRanges = textRanges.map((textRange, index) => ({
        ...textRange,
        segmentId: textRange.segmentId ?? params.segmentId ?? '',
        collapsed: textRange.startOffset === textRange.endOffset,
        isActive: index === textRanges.length - 1,
    }));
    if (currentSelection != null) {
        // Advance logical intent with the mutation. Only its visual refresh is
        // deferred; a later input or pointer selection must supersede this one.
        selectionManager.replaceSelectionInfoWithoutRefresh({
            ...currentSelection,
            segmentId: logicalTextRanges[logicalTextRanges.length - 1].segmentId,
            textRanges: logicalTextRanges,
            rectRanges: [],
            isEditing,
            options: { ...params.options, preserveInputStyle: false },
        }, selectionTarget);
    }
    const updatedSelection = selectionManager.getSelectionInfo(selectionTarget);
    queueMicrotask(() => {
        if (selectionManager.__getCurrentSelection()?.unitId !== unitId ||
            selectionManager.getSelectionInfo(selectionTarget) !== updatedSelection) {
            return;
        }
        // Editing and history establish new input intent; geometry-only refreshes preserve it.
        selectionManager.replaceDocRanges(logicalTextRanges, selectionTarget, isEditing, params.options);
    });
}

/**
 * The core mutator to change rich text actions. The execution result would be undo mutation params. Could be directly
 * send to undo redo service (will be used by the triggering command).
 */
export const RichTextEditingMutation: IMutation<IRichTextEditingMutationParams, IRichTextEditingMutationParams> = {
    id: RICH_TEXT_EDITING_MUTATION_ID,

    type: CommandType.MUTATION,

    handler: (accessor, params, options?: IExecutionOptions) => {
        const {
            unitId,
            segmentId = '',
            textRanges,
            prevTextRanges,
            trigger,
            noHistory,
            skipHistory,
            isCompositionEnd,
            debounce,
            isEditing = true,
            isSync: paramsIsSync,
            syncer,
        } = params;
        const actions = params.actions;
        const isSync = Boolean(paramsIsSync || options?.fromCollab || options?.fromChangeset);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const renderManagerService = accessor.has(IRenderManagerService) ? accessor.get(IRenderManagerService) : undefined;
        const docStateEmitService = accessor.get(DocStateEmitService);

        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        const documentViewModel = renderManagerService?.getRenderUnitById(unitId)?.with(DocSkeletonManagerService).getViewModel();
        if (documentDataModel == null) {
            throw new Error(`DocumentDataModel not found for unitId: ${unitId}`);
        }

        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const docRanges = docSelectionManagerService.getDocRanges() ?? [];
        // Capture selection intent before applying actions so undo can restore structural selections.
        const selectionInfo = docSelectionManagerService.getSelectionInfo();

        // TODO: `disabled` is only used for read only demo, and will be removed in the future.
        const disabled = !!documentDataModel.getSnapshot().disabled;

        if (JSONX.isNoop(actions) || (actions && actions.length === 0) || disabled) {
            // The actions' length maybe 0 when the mutation is from collaborative editing.
            // The return result will not be used.
            return {
                unitId,
                actions: [],
                textRanges: docRanges,
            };
        }

        const isHistoryReplay = trigger === UndoCommandId || trigger === RedoCommandId;
        if (params.reviewReplay?.originalKind === 'decision') assertDocumentCommentReplayOwner(documentDataModel, segmentId, actions);
        if (!isSync && !isHistoryReplay && params.reviewSubmission?.kind === 'decision' &&
            options?.reviewMutationRevision !== undefined && options.reviewMutationRevision !== documentDataModel.getMutationRevision()) {
            throw new CustomCommandExecutionError('Refresh the changed revision before reviewing it.');
        }
        // Replies live on the document and can outlast the note or text box they discuss.
        const editSegmentId = actions?.[0] === 'review' ? '' : segmentId;
        if (!isHistoryReplay && !isDocSdtMutationAllowed(documentDataModel, editSegmentId, actions)) {
            params.actions = [];
            return { unitId, actions: [], textRanges: docRanges };
        }
        const presentation = getDocumentLayoutPresentation(documentDataModel);
        const previousLayoutState = presentation?.captureState();

        const { undoActions, preservesStructure } = applyValidatedDocumentActions(
            documentDataModel,
            editSegmentId,
            actions,
            isHistoryReplay
        );

        if (presentation) {
            try {
                if (params.layoutState !== undefined) {
                    presentation.restoreState(params.layoutState);
                } else {
                    presentation.applyActions(actions, documentDataModel.getSnapshot());
                }
                params.layoutState = presentation.captureState();
            } catch (error) {
                documentDataModel.apply(undoActions);
                presentation.restoreState(previousLayoutState);
                throw error;
            }
        }

        resetDocumentViewModel(documentViewModel, documentDataModel, segmentId, actions, preservesStructure);
        scheduleDocumentSelectionUpdate(docSelectionManagerService, params, isSync);

        // Step 4: Emit state change event.
        const changeState: IDocStateChangeInfo = {
            commandId: RICH_TEXT_EDITING_MUTATION_ID,
            unitId,
            segmentId,
            trigger,
            noHistory,
            skipHistory,
            debounce,
            redoState: {
                ...(params.reviewSubmission ? { reviewSubmission: params.reviewSubmission } : {}),
                ...(params.reviewReplay ? { reviewReplay: params.reviewReplay } : {}),
                ...(presentation ? { layoutState: params.layoutState } : {}),
                actions,
                textRanges,
                options: params.options,
                isEditing,
            },
            undoState: {
                ...(presentation ? { layoutState: previousLayoutState } : {}),
                actions: undoActions,
                textRanges: prevTextRanges ?? docRanges,
                options: selectionInfo?.options,
                isEditing: selectionInfo?.isEditing,
            },
            isCompositionEnd,
            isSync,
            syncer,
        };
        docStateEmitService.emitStateChangeInfo(changeState);

        return {
            unitId,
            actions: undoActions,
            ...(presentation ? { layoutState: previousLayoutState } : {}),
            textRanges: docRanges,
        };
    },
};
