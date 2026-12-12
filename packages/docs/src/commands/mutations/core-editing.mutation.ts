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
    DocumentDataModel,
    ICustomRange,
    IDocumentBody,
    IDocumentData,
    IExecutionOptions,
    IMutation,
    IMutationCommonParams,
    JSONXActions,
    Nullable,
    TextXAction,
    TPriority,
} from '@univerjs/core';
import type { DocumentViewModel, INodePosition, ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    CommandType,
    CustomRangeType,
    DeleteDirection,
    generateRandomId,
    getDrawingTextSegmentId,
    getRevisionUpdates,
    getRichTextEditPath,
    isInternalEditorID,
    IUniverInstanceService,
    JSON1,
    JSONX,
    RedoCommandId,
    TextX,
    TextXActionType,
    Tools,
    UndoCommandId,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { getDocumentLayoutPresentation, IRenderManagerService } from '@univerjs/engine-render';
import type {
    DocumentWriteMode,
    IDocumentReviewReplay,
    IDocumentReviewSubmission,
} from '../../services/doc-review.service';
import type { IDocStateChangeInfo } from '../../services/doc-state-emit.service';
import { assertDirectDocumentEdit } from '../../services/doc-direct-review-validation';
import {
    assertDocumentCommentReplayOwner,
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    checkDirectDocumentReviewEdit,
    DocReviewService,
    getDocumentReviewTextEdit,
    validateDocumentReviewSubmission,
} from '../../services/doc-review.service';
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
    const actionSegmentId = bodyIndex === 3 && bodyActions[0] === 'drawings' && typeof bodyActions[1] === 'string' && bodyActions[2] === 'textBox'
        ? getDrawingTextSegmentId(bodyActions[1])
        : bodyIndex === 0 ? '' : bodyActions[bodyIndex - 1];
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

function canRemoveFootnoteReference(actions: JSONXActions, references: ICustomRange[]): boolean {
    let canRemove = false;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        if (path.length === 0) {
            canRemove = true;
        }
        if (canRemove || path[0] !== 'body') {
            return;
        }
        if (path.length === 1 && component.et === TextX.id && Array.isArray(component.e)) {
            let offset = 0;
            for (const action of component.e as TextXAction[]) {
                if (action.t === TextXActionType.DELETE && references.some((reference) =>
                    offset <= reference.endIndex && offset + action.len > reference.startIndex
                )) {
                    canRemove = true;
                    return;
                }
                if (action.t === TextXActionType.RETAIN && (action.body?.customRanges != null ||
                    action.rangeUpdates?.some((update) => references.some((reference) => reference.rangeId === update.rangeId)))) {
                    canRemove = true;
                    return;
                }
                if (action.t !== TextXActionType.INSERT) {
                    offset += action.len;
                }
            }
        } else if (path.length === 1 || path[1] === 'customRanges' || path[1] === 'dataStream') {
            canRemove = true;
        }
    });
    return canRemove;
}

function includeFootnoteCleanup(before: IDocumentData, actions: JSONXActions): JSONXActions {
    if (!before.notes) {
        return actions;
    }
    const references = before.body?.customRanges?.filter((range) => (range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE)) ?? [];
    if (references.length === 0 || !canRemoveFootnoteReference(actions, references)) {
        return actions;
    }
    // TextX edits mutate their body. Isolate the cleanup preview, and only run it
    // for edits that can remove a reference; ordinary typing keeps the fast path.
    const after = JSONX.apply(Tools.deepClone(before), actions) as unknown as IDocumentData;
    const remaining = new Set<string>();
    function collect(part: IDocumentBody): void {
        for (const range of part.customRanges ?? []) {
            if (range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE) {
                const id = range.properties?.noteId;
                if (typeof id === 'string') remaining.add(id);
            }
        }
        for (const { noteType, noteId } of part.customBlocks ?? []) {
            if (noteType && noteId) remaining.add(after.notes?.[noteId] ? noteId : `${noteType}-${noteId}`);
        }
    }
    for (const story of [after, ...Object.values(after.headers ?? {}), ...Object.values(after.footers ?? {}), ...Object.values(after.notes ?? {})]) {
        if (!story.body) continue;
        collect(story.body);
        for (const revision of Object.values(story.body.revisions ?? {})) {
            if ('fragment' in revision) collect(revision.fragment);
        }
    }
    let cleanup: JSONXActions = null;
    const previousIds = new Set(references.map((reference) => reference.properties?.noteId));
    for (const id of previousIds) {
        if (typeof id === 'string' && !remaining.has(id) && after.notes?.[id]) {
            cleanup = JSONX.compose(cleanup, JSONX.getInstance().removeOp(['notes', id], after.notes[id]));
        }
    }
    return JSONX.isNoop(cleanup) ? actions : JSONX.compose(actions, cleanup);
}

function applyValidatedDocumentActions(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions,
    isHistoryReplay = false
): { actions: JSONXActions; undoActions: JSONXActions; preservesStructure: boolean } {
    const before = documentDataModel.getSnapshot();
    const appliedActions = includeFootnoteCleanup(before, actions);
    const undoActions = JSONX.invertWithDoc(appliedActions, before);
    documentDataModel.apply(appliedActions);
    try {
        return {
            actions: appliedActions,
            undoActions,
            preservesStructure: validateDocStructureMutation(documentDataModel, segmentId, appliedActions, undoActions, isHistoryReplay),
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
        let actions = params.actions;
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
        const isCompositionRollback = noHistory && options?.onlyLocal && options[DOC_IME_ROLLBACK];
        if (params.reviewReplay?.originalKind === 'decision') assertDocumentCommentReplayOwner(documentDataModel, segmentId, actions);
        const isEditorProjection = params[DOC_INTERNAL_TEXT_PROJECTION] && isInternalEditorID(unitId);
        if (!isSync && !isHistoryReplay && !isCompositionRollback && !isEditorProjection) {
            const submission = params.reviewSubmission;
            if (submission) accessor.get(DocReviewService).requireAuthoring();
            if (submission?.kind === 'suggest' && submission.fragmentDelete) {
                const user = accessor.get(UserManagerService).getCurrentUser();
                if (accessor.get(DocReviewService).getWriteMode(documentDataModel) !== 'suggest' || submission.author.name !== user.name) {
                    throw new Error('A fragment deletion requires the current reviewer.');
                }
                validateDocumentReviewSubmission(documentDataModel, segmentId, actions, submission, user.userID);
            } else if (submission && submission.kind !== 'suggest') {
                const user = accessor.get(UserManagerService).getCurrentUser();
                if (submission.author.id !== user.userID || submission.author.name !== user.name) {
                    throw new Error('Document review author does not match the current user.');
                }
                actions = buildDocumentReviewActions(documentDataModel, segmentId, submission);
            } else {
                const mode = params.writeMode ?? (accessor.has(DocReviewService)
                    ? accessor.get(DocReviewService).getWriteMode(documentDataModel)
                    : 'direct');
                if (mode === 'suggest') {
                    if (!submission) accessor.get(DocReviewService).requireAuthoring();
                    const { userID, name } = accessor.get(UserManagerService).getCurrentUser();
                    const edit = buildSuggestedDocumentEdit(documentDataModel, segmentId, actions, { id: userID, name }, params.trackMove);
                    actions = edit.actions;
                    params.reviewSubmission = edit.submission;
                    const caret = params[DOC_DELETE_CARET];
                    if (caret && textRanges?.[0]) {
                        const text = getDocumentReviewTextEdit(actions, getRichTextEditPath(documentDataModel, segmentId));
                        const created = new Set(edit.submission.revisionIds);
                        const deletions = text && getRevisionUpdates(text).flatMap(({ revisionId, revision }) =>
                            created.has(revisionId) && revision && 'at' in revision ? [{ revisionId, revision }] : []);
                        const left = caret.direction === DeleteDirection.LEFT;
                        const target = deletions?.[left ? 0 : deletions.length - 1];
                        if (target) {
                            textRanges[0].startNodePosition = { ...caret.position, isBack: left, fragmentPosition: {
                                revisionId: target.revisionId,
                                offset: left ? 0 : target.revision.fragment.dataStream.length - 1,
                            } };
                        } else if (caret.position.fragmentPosition) {
                            textRanges[0].startNodePosition = caret.position;
                        }
                    }
                } else {
                    actions = checkDirectDocumentReviewEdit(documentDataModel, segmentId, actions);
                    const text = getDocumentReviewTextEdit(actions, getRichTextEditPath(documentDataModel, segmentId));
                    if (!text || text.some((action) => 'revisionUpdates' in action || 'oldRevisionUpdates' in action ||
                        ('body' in action && action.body?.revisions) || ('oldBody' in action && action.oldBody?.revisions))) {
                        assertDirectDocumentEdit(documentDataModel, actions);
                    }
                }
            }
        }
        // Replies live on the document and can outlast the note or text box they discuss.
        const editSegmentId = actions?.[0] === 'review' ? '' : segmentId;
        if (!isHistoryReplay && !isDocSdtMutationAllowed(documentDataModel, editSegmentId, actions)) {
            params.actions = [];
            return { unitId, actions: [], textRanges: docRanges };
        }
        if (!isSync && !isHistoryReplay && params.reviewSubmission) {
            params.reviewSubmission = { ...params.reviewSubmission, operationId: generateRandomId(20), fromRevision: documentDataModel.getRev() };
        }

        const presentation = getDocumentLayoutPresentation(documentDataModel);
        const previousLayoutState = presentation?.captureState();

        const { actions: appliedActions, undoActions, preservesStructure } = applyValidatedDocumentActions(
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
                    presentation.applyActions(appliedActions, documentDataModel.getSnapshot());
                }
                params.layoutState = presentation.captureState();
            } catch (error) {
                documentDataModel.apply(undoActions);
                presentation.restoreState(previousLayoutState);
                throw error;
            }
        }

        // Publish reference deletion and note cleanup in the same deterministic mutation.
        params.actions = appliedActions;
        resetDocumentViewModel(documentViewModel, documentDataModel, segmentId, appliedActions, preservesStructure);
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
                actions: appliedActions,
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
