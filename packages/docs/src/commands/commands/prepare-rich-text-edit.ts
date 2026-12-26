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
    IAccessor,
    ICustomRange,
    IDocumentData,
    IExecutionOptions,
    JSONXActions,
    TextXAction,
} from '@univerjs/core';
import {
    CustomCommandExecutionError,
    CustomRangeType,
    DeleteDirection,
    generateRandomId,
    getRevisionUpdates,
    getRichTextEditPath,
    hasDocumentReviewData,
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
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { assertDirectDocumentEdit } from '../../services/doc-direct-review-validation';
import { isDocumentHistoryMutation } from '../../services/doc-history';
import {
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    checkDirectDocumentReviewEdit,
    DocReviewService,
    getDocumentReviewTextEdit,
    validateDocumentReviewSubmission,
} from '../../services/doc-review.service';
import { collectReferencedNotes } from '../../utils/note-references';
import { DOC_DELETE_CARET, DOC_IME_ROLLBACK, DOC_INTERNAL_TEXT_PROJECTION } from '../mutations/core-editing.mutation';
import { RICH_TEXT_EDITING_MUTATION_ID } from '../mutations/core-editing.mutation-id';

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
    const remaining = collectReferencedNotes(after);
    let cleanup: JSONXActions = null;
    const previousIds = new Set(references.map((reference) => reference.properties?.noteId));
    for (const id of previousIds) {
        if (typeof id === 'string' && !remaining.has(id) && after.notes?.[id]) {
            cleanup = JSONX.compose(cleanup, JSONX.getInstance().removeOp(['notes', id], after.notes[id]));
        }
    }
    return JSONX.isNoop(cleanup) ? actions : JSONX.compose(actions, cleanup);
}

function prepareSuggestion(accessor: IAccessor, documentDataModel: DocumentDataModel, params: IRichTextEditingMutationParams) {
    const { segmentId = '', textRanges } = params;
    accessor.get(DocReviewService).requireAuthoring();
    const { userID, name } = accessor.get(UserManagerService).getCurrentUser();
    const edit = buildSuggestedDocumentEdit(documentDataModel, segmentId, params.actions, { id: userID, name }, params.trackMove);
    const { actions } = edit;
    params.actions = actions;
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
            textRanges[0].startNodePosition = {
                ...caret.position,
                isBack: left,
                fragmentPosition: {
                    revisionId: target.revisionId,
                    offset: left ? 0 : target.revision.fragment.dataStream.length - 1,
                },
            };
        } else if (caret.position.fragmentPosition) {
            textRanges[0].startNodePosition = caret.position;
        }
    }
}

function prepareDirectEdit(document: DocumentDataModel, segmentId: string, actions: JSONXActions) {
    const captured = checkDirectDocumentReviewEdit(document, segmentId, actions);
    const complete = includeFootnoteCleanup(document.getSnapshot(), captured);
    const text = getDocumentReviewTextEdit(complete, getRichTextEditPath(document, segmentId));
    if (!text || text.some((action) => 'revisionUpdates' in action || 'oldRevisionUpdates' in action ||
        ('body' in action && action.body?.revisions) || ('oldBody' in action && action.oldBody?.revisions))) {
        assertDirectDocumentEdit(document, complete);
    }
    return complete;
}

function isRemoteOrProjection(params: IRichTextEditingMutationParams, options?: IExecutionOptions) {
    const { unitId } = params;
    return options?.fromCollab || options?.fromChangeset ||
        (params.noHistory && options?.onlyLocal && options[DOC_IME_ROLLBACK]) ||
        (params[DOC_INTERNAL_TEXT_PROJECTION] && isInternalEditorID(unitId)) || JSONX.isNoop(params.actions);
}

/** Resolve local intent once. A serialized edit already has its author, identities and tracked actions. */
export function prepareRichTextEdit(accessor: IAccessor, params: IRichTextEditingMutationParams, options?: IExecutionOptions): void {
    const { unitId, segmentId = '', reviewSubmission: submission } = params;
    const requestsHistory = params.trigger === UndoCommandId || params.trigger === RedoCommandId || !!params.reviewReplay;
    // An embedded editor can mirror another editor's history item without owning it.
    const syncProjection = params.isSync && (!requestsHistory || isInternalEditorID(unitId));
    if (syncProjection || isRemoteOrProjection(params, options)) {
        return;
    }
    const document = accessor.get(IUniverInstanceService).getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
    if (!document || document.getSnapshot().disabled) {
        return;
    }
    if (requestsHistory) {
        if (!isDocumentHistoryMutation(accessor, RICH_TEXT_EDITING_MUTATION_ID, params)) {
            throw new CustomCommandExecutionError('The edit does not belong to the active history entry.');
        }
        // A peer can add a suggestion over text in a local undo entry. Apply
        // the same guard as the server before moving that entry between stacks.
        if (!submission && !params.reviewReplay && hasDocumentReviewData(document.getSnapshot())) {
            try {
                assertDirectDocumentEdit(document, params.actions);
            } catch (error) {
                throw new CustomCommandExecutionError((error as Error).message);
            }
        }
        return;
    }
    const service = accessor.get(DocReviewService);
    if (submission) {
        service.requireAuthoring();
        const user = accessor.get(UserManagerService).getCurrentUser();
        if (submission.author.id !== user.userID || submission.author.name !== user.name) {
            throw new Error('Document review author does not match the current user.');
        }
        if (submission.kind === 'suggest') {
            if (submission.fragmentDelete && service.getWriteMode(document) !== 'suggest') {
                throw new Error('A fragment deletion requires the current reviewer.');
            }
            validateDocumentReviewSubmission(document, segmentId, params.actions, submission, user.userID);
        } else {
            params.actions = buildDocumentReviewActions(document, segmentId, submission);
        }
    } else {
        params.writeMode ??= service.getMutationWriteMode(document, segmentId, params.actions);
        if (params.writeMode !== 'suggest') {
            params.actions = prepareDirectEdit(document, segmentId, params.actions);
            return;
        }
        prepareSuggestion(accessor, document, params);
    }
    const review = params.reviewSubmission!;
    params.actions = includeFootnoteCleanup(document.getSnapshot(), params.actions);
    if (!review.operationId) {
        params.reviewSubmission = { ...review, operationId: generateRandomId(20), fromRevision: document.getRev() };
    }
}
