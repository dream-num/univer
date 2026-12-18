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

import type { DocumentDataModel, ICommand, IDocumentBody, IDocumentData, IMutationInfo, ITextRange, Nullable, UpdateDocsAttributeType } from '@univerjs/core';
import type { ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    BuildTextUtils,
    CommandType,
    DeleteDirection,
    generateRandomId,
    getRichTextEditPath,
    ICommandService,
    inheritDocumentHyperlink,
    isInternalEditorID,
    IUniverInstanceService,
    JSONX,
    TextX,
    TextXActionType,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import type { IDeletedFragmentRange, IDocumentReviewSubmission } from '../../services/doc-review.service';
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { buildFragmentDeleteEdit, DocReviewService } from '../../services/doc-review.service';
import { DocSelectionManagerService } from '../../services/doc-selection-manager.service';
import { DOC_DELETE_CARET, RichTextEditingMutation } from '../mutations/core-editing.mutation';

/**
 * Command owned by an embedded editor that commits edits to a host document.
 * @internal
 */
export function getEmbeddedTextEditCommandId(unitId: string): string {
    return `doc.command.edit-embedded-text.${unitId}`;
}

/**
 * Route local input at the command boundary. Replay always uses the original mutation.
 * @internal
 */
export function getRichTextEditCommandId(commands: ICommandService, unitId: string): string {
    if (isInternalEditorID(unitId)) {
        const id = getEmbeddedTextEditCommandId(unitId);
        if (commands.hasCommand(id)) return id;
    }
    return RichTextEditingMutation.id;
}

export interface IInsertTextCommandParams {
    unitId: string;
    writeMode?: import('../../services/doc-review.service').DocumentWriteMode;
    body: IDocumentBody;
    range: ITextRange;
    segmentId?: string;
    cursorOffset?: number;
    debounce?: boolean;
    textRanges?: Nullable<ITextRangeWithStyle[]>;
    noNeedSetTextRange?: boolean;
    isEditing?: boolean;
}

/**
 * The command to insert text. The changed range could be non-collapsed, mainly use in line break and normal input.
 */
export const InsertTextCommand: ICommand<IInsertTextCommandParams> = {
    id: 'doc.command.insert-text',
    type: CommandType.COMMAND,
    handler: (accessor, params: IInsertTextCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const {
            range,
            segmentId,
            body,
            unitId,
            cursorOffset,
            debounce = true,
            textRanges,
            noNeedSetTextRange,
            isEditing,
        } = params;
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

        if (docDataModel == null) {
            return false;
        }

        const activeRange = docSelectionManagerService.getActiveTextRange();
        const rangeSegmentId = 'segmentId' in range && typeof range.segmentId === 'string' ? range.segmentId : undefined;
        const targetSegmentId = segmentId ?? rangeSegmentId ?? activeRange?.segmentId ?? '';
        const originBody = docDataModel.getSelfOrHeaderFooterModel(targetSegmentId)?.getBody();

        if (originBody == null) {
            return false;
        }

        const { startOffset, collapsed } = range;
        const cursorMove = cursorOffset ?? body.dataStream.length;
        const mutationTextRanges = textRanges ?? [{
            startOffset: startOffset + cursorMove,
            endOffset: startOffset + cursorMove,
            collapsed,
        }];

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                segmentId: targetSegmentId,
                ...(params.writeMode ? { writeMode: params.writeMode } : {}),
                actions: [],
                textRanges: mutationTextRanges,
                debounce,
                noNeedSetTextRange,
                isEditing,
            },
        };

        const suggest = (params.writeMode ?? (accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(docDataModel))) === 'suggest';
        doMutation.params.actions = buildInsertTextActions(docDataModel, originBody, range, body, targetSegmentId, suggest);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

function buildInsertTextActions(
    documentDataModel: DocumentDataModel,
    originBody: IDocumentBody,
    range: ITextRange,
    insertBody: IDocumentBody,
    segmentId: string,
    suggest: boolean
): IRichTextEditingMutationParams['actions'] {
    const { startOffset, endOffset, collapsed } = range;
    const textX = new TextX();
    if (collapsed) {
        if (startOffset > 0) {
            textX.push({ t: TextXActionType.RETAIN, len: startOffset });
        }
        textX.push({ t: TextXActionType.INSERT, body: inheritDocumentHyperlink(originBody, startOffset, insertBody), len: insertBody.dataStream.length });
    } else {
        textX.push(...BuildTextUtils.selection.delete([range], originBody, 0, insertBody));
    }

    const textActions = JSONX.getInstance().editOp(textX.serialize(), getRichTextEditPath(documentDataModel, segmentId));
    return collapsed || suggest
        ? textActions
        : appendRemovedDrawingActions(textActions, documentDataModel, originBody, startOffset, endOffset, segmentId);
}

function appendRemovedDrawingActions(
    textActions: IRichTextEditingMutationParams['actions'],
    documentDataModel: DocumentDataModel,
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    segmentId?: string
): IRichTextEditingMutationParams['actions'] {
    const drawingActions = BuildTextUtils.drawing.remove(documentDataModel.getSnapshot(), [{
        startOffset,
        endOffset,
        collapsed: false,
    }], body, segmentId);
    const rawActions = [textActions, ...drawingActions];

    return rawActions.reduce((accumulator, action) => JSONX.compose(accumulator, action));
}

export interface IDeleteTextCommandParams {
    unitId: string;
    range: ITextRange & Pick<ITextRangeWithStyle, 'startNodePosition'>;
    fragmentDelete?: IDeletedFragmentRange;
    direction: DeleteDirection;
    len?: number;
    segmentId?: string;
}

/**
 * The command to delete text, mainly used in BACKSPACE and DELETE when collapsed is true. ONLY handle collapsed range!!!
 */
export const DeleteTextCommand: ICommand<IDeleteTextCommandParams> = {
    id: 'doc.command.delete-text',
    type: CommandType.COMMAND,

    handler: (accessor, params: IDeleteTextCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const { range, segmentId, unitId, direction, len = 1 } = params;
        const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        const body = docDataModel?.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        if (docDataModel == null || body == null) {
            return false;
        }

        const { startOffset, startNodePosition } = range;
        const suggest = accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(docDataModel) === 'suggest';
        if (params.fragmentDelete) {
            if (!suggest || !startNodePosition || direction !== DeleteDirection.RIGHT) return false;
            const { userID, name } = accessor.get(UserManagerService).getCurrentUser();
            const submission: Extract<IDocumentReviewSubmission, { kind: 'suggest' }> = {
                kind: 'suggest',
                fragmentDelete: params.fragmentDelete,
                author: { id: userID, name },
                date: new Date().toISOString(),
                revisionIds: [],
            };
            const edit = buildFragmentDeleteEdit(docDataModel, segmentId ?? '', params.fragmentDelete, submission.author, submission.date, () => {
                const id = generateRandomId();
                submission.revisionIds.push(id);
                return id;
            });
            if (!edit) return false;
            return !!commandService.syncExecuteCommand<IRichTextEditingMutationParams>(getRichTextEditCommandId(commandService, unitId), {
                unitId,
                segmentId,
                actions: edit.actions,
                reviewSubmission: submission,
                debounce: true,
                textRanges: [{ startOffset, endOffset: startOffset, collapsed: true, startNodePosition: {
                    ...startNodePosition,
                    isBack: false,
                    fragmentPosition: { revisionId: edit.caretId, offset: 0 },
                } }],
            });
        }
        let start = direction === DeleteDirection.LEFT ? startOffset - len : startOffset;
        let end = direction === DeleteDirection.LEFT ? startOffset - 1 : startOffset + len - 1;

        const customRange = body.customRanges?.find((customRange) => customRange.startIndex <= start && customRange.endIndex >= end);

        if (customRange?.wholeEntity) {
            start = customRange.startIndex;
            end = Math.max(end, customRange.endIndex);
        }

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                segmentId,
                actions: [],
                ...(suggest && startNodePosition && { [DOC_DELETE_CARET]: { direction, position: startNodePosition } }),
                textRanges: [{
                    startOffset: start,
                    endOffset: start,
                    collapsed: true,
                }],
                debounce: true,
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();

        textX.push(...BuildTextUtils.selection.delete([{
            ...range,
            startOffset: start,
            endOffset: end + 1,
            collapsed: false,
        }], body, 0, null, true, docDataModel.getDocumentStyle().documentFlavor));

        const path = getRichTextEditPath(docDataModel, segmentId);
        const textActions = jsonX.editOp(textX.serialize(), path);
        doMutation.params.actions = suggest
            ? textActions
            : appendRemovedDrawingActions(
                textActions,
                docDataModel,
                body,
                start,
                end + 1,
                segmentId
            );

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

export interface IUpdateTextCommandParams {
    unitId: string;
    updateBody: IDocumentBody;
    range: ITextRange;
    coverType: UpdateDocsAttributeType;
    textRanges: ITextRangeWithStyle[];
    segmentId?: string;
}

/**
 * The command to update text properties, mainly used in BACKSPACE.
 */
export const UpdateTextCommand: ICommand<IUpdateTextCommandParams> = {
    id: 'doc.command.update-text',

    type: CommandType.COMMAND,

    handler: (accessor, params: IUpdateTextCommandParams) => {
        const { range, segmentId, updateBody, coverType, unitId, textRanges } = params;
        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);

        if (docDataModel == null) {
            return false;
        }

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                actions: [],
                textRanges,
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();

        const { startOffset, endOffset } = range;

        textX.push({
            t: TextXActionType.RETAIN,
            len: startOffset,
        });

        textX.push({
            t: TextXActionType.RETAIN,
            body: updateBody,
            len: endOffset - startOffset,
            coverType,
        });

        const path = getRichTextEditPath(docDataModel, segmentId);
        doMutation.params.actions = jsonX.editOp(textX.serialize(), path);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

export interface ICoverCommandParams {
    unitId: string;

    snapshot?: IDocumentData;
    clearUndoRedoStack?: boolean;
}
