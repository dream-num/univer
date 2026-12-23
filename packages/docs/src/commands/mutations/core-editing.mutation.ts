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
    IDocumentData,
    IExecutionOptions,
    IMutation,
    IMutationCommonParams,
    JSONXActions,
    Nullable,
    TextXAction,
    TPriority,
} from '@univerjs/core';
import type { DocumentViewModel, IDocSelectionInnerParam, ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    CommandType,
    CustomRangeType,
    IUniverInstanceService,
    JSON1,
    JSONX,
    RedoCommandId,
    TextX,
    TextXActionType,
    Tools,
    UndoCommandId,
    UniverInstanceType,
} from '@univerjs/core';
import { getDocumentLayoutPresentation, IRenderManagerService } from '@univerjs/engine-render';
import type { IDocStateChangeInfo } from '../../services/doc-state-emit.service';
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

export interface IRichTextEditingMutationParams extends IMutationCommonParams {
    unitId: string;
    /** Host-owned transient layout state, used only by local editor history. */
    layoutState?: unknown;
    historyAction?: string;
    historyActions?: string[];
    actions: JSONXActions;
    textRanges: Nullable<ITextRangeWithStyle[]>;
    /**
     * Tri-state target segment contract (preserve with `??`, never collapse with `||`):
     * - `''`: explicitly targets the main body stream.
     * - non-empty string: explicitly targets that header, footer, or note stream.
     * - `undefined`: document-level, metadata-only, or multi-segment edit; inferred from `actions` when a single stream is modified, or kept `undefined` to avoid switching the active segment.
     */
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
    const actionSegmentId = bodyIndex === 0 ? '' : bodyActions[bodyIndex - 1];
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
    const remaining = new Set(after.body?.customRanges?.filter((range) => (range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE))
        .map((range) => range.properties?.noteId));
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
    validationSegments: readonly string[],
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
            preservesStructure: validateDocStructureMutation(documentDataModel, validationSegments, appliedActions, undoActions, isHistoryReplay),
        };
    } catch (error) {
        documentDataModel.apply(undoActions);
        throw error;
    }
}

function resetDocumentViewModel(
    documentViewModel: DocumentViewModel | null | undefined,
    documentDataModel: DocumentDataModel,
    validationSegments: readonly string[],
    actions: JSONXActions,
    preservesStructure: boolean
): void {
    if (documentViewModel == null) {
        return;
    }
    const isSingleBodySegment = validationSegments.length === 1 && validationSegments[0] === '';
    const didResetIncrementally = isSingleBodySegment && preservesStructure && (
        documentViewModel.resetByValidatedTextMutation?.(documentDataModel, actions) ||
        documentViewModel.resetByValidatedMetadataMutation?.(documentDataModel, actions)
    );
    if (!didResetIncrementally) {
        documentViewModel.reset(documentDataModel);
    }
}

export function collectEditedSegments(actions: JSONXActions): string[] {
    if (JSONX.isNoop(actions)) {
        return [];
    }

    const segments: string[] = [];
    const seen = new Set<string>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, () => {
        const path = cursor.getPath();
        let nextSegmentId: string | undefined;
        if (path[0] === 'body' && (path.length === 1 || path[1] !== 'sectionBreaks')) {
            nextSegmentId = '';
        } else if (
            (path[0] === 'headers' || path[0] === 'footers' || path[0] === 'notes') &&
            typeof path[1] === 'string' &&
            path[2] === 'body'
        ) {
            nextSegmentId = path[1];
        }
        if (nextSegmentId !== undefined && !seen.has(nextSegmentId)) {
            seen.add(nextSegmentId);
            segments.push(nextSegmentId);
        }
    });

    return segments;
}

function findActiveRangeIndex(ranges: ReadonlyArray<{ isActive?: boolean }>): number {
    for (let index = ranges.length - 1; index >= 0; index--) {
        if (ranges[index].isActive === true) {
            return index;
        }
    }
    return ranges.length - 1;
}

function normalizeMutationTextRanges(
    textRanges: Nullable<ITextRangeWithStyle[]>,
    fallbackSegmentId: string | undefined,
    selectionInfo: Nullable<IDocSelectionInnerParam>
): ITextRangeWithStyle[] {
    if (textRanges == null || textRanges.length === 0) {
        return [];
    }

    const hasExplicitSegment = textRanges.some((range) => range.segmentId != null);
    const activeIndex = findActiveRangeIndex(textRanges);
    const owners = textRanges.map((range) => (
        hasExplicitSegment
            ? (range.segmentId ?? selectionInfo?.segmentId)
            : fallbackSegmentId
    ));
    const primaryOwner = owners[activeIndex];

    const keptEntries: Array<{ range: ITextRangeWithStyle; owner: string | undefined; originalIndex: number }> = [];
    for (let index = 0; index < textRanges.length; index++) {
        const owner = owners[index];
        if (!hasExplicitSegment || owner === primaryOwner) {
            keptEntries.push({ range: textRanges[index], owner, originalIndex: index });
        }
    }

    let normalizedActiveIndex = keptEntries.findIndex((entry) => entry.originalIndex === activeIndex);
    if (normalizedActiveIndex < 0) {
        normalizedActiveIndex = keptEntries.length - 1;
    }

    return keptEntries.map(({ range, owner }, index) => {
        const resolvedSegmentPage = range.segmentPage ?? (
            owner && selectionInfo?.segmentId === owner && selectionInfo.segmentPage >= 0
                ? selectionInfo.segmentPage
                : undefined
        );
        return {
            ...range,
            ...(owner != null ? { segmentId: owner } : {}),
            ...(resolvedSegmentPage != null ? { segmentPage: resolvedSegmentPage } : {}),
            collapsed: range.startOffset === range.endOffset,
            isActive: index === normalizedActiveIndex,
        };
    });
}

function scheduleDocumentSelectionUpdate(
    selectionManager: DocSelectionManagerService,
    params: IRichTextEditingMutationParams,
    isSync: boolean,
    logicalTextRanges: ITextRangeWithStyle[],
    currentSelection: Nullable<IDocSelectionInnerParam>
): void {
    const { unitId, trigger, noNeedSetTextRange, isEditing = true } = params;
    if (noNeedSetTextRange || logicalTextRanges.length === 0 || trigger == null || isSync) {
        return;
    }
    const selectionTarget = { unitId, subUnitId: unitId };
    if (currentSelection != null) {
        const activeRange = logicalTextRanges[findActiveRangeIndex(logicalTextRanges)];
        const targetSegmentId = activeRange.segmentId ?? currentSelection.segmentId;
        const targetSegmentPage = activeRange.segmentPage ?? (
            targetSegmentId === currentSelection.segmentId ? currentSelection.segmentPage : -1
        );
        // Advance logical intent with the mutation. Only its visual refresh is
        // deferred; a later input or pointer selection must supersede this one.
        selectionManager.replaceSelectionInfoWithoutRefresh({
            ...currentSelection,
            segmentId: targetSegmentId,
            segmentPage: targetSegmentPage,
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
            actions,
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
        const editedSegments = collectEditedSegments(actions);
        const inferredSegmentId = editedSegments.length === 1 ? editedSegments[0] : undefined;
        // Preserve tri-state segmentId with `??`; `||` would swallow explicit main-body `''`.
        const effectiveSegmentId = params.segmentId ?? inferredSegmentId;
        const validationSegments = editedSegments.length > 0 ? editedSegments : [params.segmentId ?? ''];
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
        const selectionTarget = { unitId, subUnitId: unitId };
        const docRanges = docSelectionManagerService.getDocRanges(selectionTarget) ?? [];
        // Capture selection intent for the target unit before applying actions so undo can restore structural selections.
        const selectionInfo = docSelectionManagerService.getSelectionInfo(selectionTarget);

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
        const isHistoricalReconstruction = isHistoryReplay || Boolean(options?.fromChangeset);
        if (!isHistoricalReconstruction && !isDocSdtMutationAllowed(documentDataModel, validationSegments, actions)) {
            params.actions = [];
            return { unitId, actions: [], textRanges: docRanges };
        }

        const presentation = getDocumentLayoutPresentation(documentDataModel);
        const previousLayoutState = presentation?.captureState();

        const { actions: appliedActions, undoActions, preservesStructure } = applyValidatedDocumentActions(
            documentDataModel,
            validationSegments,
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
        const normalizedTextRanges = normalizeMutationTextRanges(textRanges, effectiveSegmentId, selectionInfo);
        const suppressSelection = Boolean(params.noNeedSetTextRange);
        resetDocumentViewModel(documentViewModel, documentDataModel, validationSegments, appliedActions, preservesStructure);
        scheduleDocumentSelectionUpdate(docSelectionManagerService, params, isSync, normalizedTextRanges, selectionInfo);

        // Step 4: Emit state change event.
        const changeState: IDocStateChangeInfo = {
            commandId: RICH_TEXT_EDITING_MUTATION_ID,
            unitId,
            ...(effectiveSegmentId !== undefined ? { segmentId: effectiveSegmentId } : {}),
            trigger,
            noHistory,
            skipHistory,
            debounce,
            redoState: {
                ...(presentation ? { layoutState: params.layoutState } : {}),
                actions: appliedActions,
                textRanges: textRanges == null ? null : (normalizedTextRanges.length > 0 ? normalizedTextRanges : textRanges),
                options: params.options,
                isEditing,
                ...(suppressSelection ? { noNeedSetTextRange: true } : {}),
            },
            undoState: {
                ...(presentation ? { layoutState: previousLayoutState } : {}),
                actions: undoActions,
                textRanges: prevTextRanges ?? docRanges,
                options: selectionInfo?.options,
                isEditing: selectionInfo?.isEditing,
                ...(suppressSelection ? { noNeedSetTextRange: true } : {}),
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
