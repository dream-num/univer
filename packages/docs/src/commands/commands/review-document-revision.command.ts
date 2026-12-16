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

import type { DocumentDataModel, ICommand, IDocumentRevisionAuthor } from '@univerjs/core';
import {
    CommandType,
    generateRandomId,
    ICommandService,
    IUniverInstanceService,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import type { IDocumentReviewSubmission } from '../../services/doc-review.service';
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { buildDocumentReviewActions, REVIEW_DOCUMENT_REVISION_COMMAND_ID } from '../../services/doc-review.service';
import { getInsertedDateField } from '../../services/review-date-field';
import { RichTextEditingMutation } from '../mutations/core-editing.mutation';

export type IDocumentReviewCommandParams = { unitId: string; segmentId?: string; revisionId: string } & (
    | ({
        kind: 'decision';
        seenRevision?: number;
        fieldTimezoneOffset?: number;
        afterDecisions?: string[];
    } & (
        | { decision: 'accept' | 'reject'; groupRevisionIds?: string[]; groupOnly?: never }
        | { decision: 'accept'; groupRevisionIds: string[]; groupOnly: true }
    ))
    | { kind: 'reply'; text: string; parentId?: string; messageId?: string }
);

export function buildDocumentReviewMutation(
    document: DocumentDataModel,
    params: IDocumentReviewCommandParams,
    author: IDocumentRevisionAuthor
): IRichTextEditingMutationParams | undefined {
    const now = new Date();
    const date = now.toISOString();
    const { revisionId, unitId, segmentId = '' } = params;
    const submission: Exclude<IDocumentReviewSubmission, { kind: 'suggest' }> = params.kind === 'decision'
        ? {
            kind: 'decision',
            decision: params.decision,
            revisionId,
            author,
            date,
            ...(params.decision === 'accept' && getInsertedDateField(document.getSelfOrHeaderFooterModel(segmentId)?.getBody(), revisionId)
                ? { fieldTimezoneOffset: params.fieldTimezoneOffset ?? now.getTimezoneOffset() }
                : {}),
            seenRevision: params.seenRevision ?? document.getRev(),
            ...(params.afterDecisions?.length ? { afterDecisions: params.afterDecisions } : {}),
            ...(params.groupRevisionIds !== undefined ? { groupRevisionIds: params.groupRevisionIds } : {}),
            ...(params.groupOnly !== undefined ? { groupOnly: params.groupOnly } : {}),
        }
        : { kind: 'reply', revisionId, author, date, messageId: params.messageId ?? generateRandomId(), parentId: params.parentId, body: { dataStream: params.text } };
    const actions = buildDocumentReviewActions(document, segmentId, submission, (id) => {
        if (submission.kind === 'decision') (submission.preserveCommentAnchors ??= []).push(id);
    });
    if (actions) return { unitId, segmentId, actions, reviewSubmission: submission, textRanges: null, noNeedSetTextRange: true, debounce: false };
}

export const ReviewDocumentRevisionCommand: ICommand<IDocumentReviewCommandParams, boolean> = {
    id: REVIEW_DOCUMENT_REVISION_COMMAND_ID,
    type: CommandType.COMMAND,
    handler(accessor, params, options) {
        if (!params) return false;
        const document = accessor.get(IUniverInstanceService).getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC);
        if (!document) return false;
        // Local observers can apply a peer edit between the card check and this
        // handler, or during the nested mutation. Never persist this local counter.
        const reviewMutationRevision = document.getMutationRevision();
        if (params.kind === 'decision' && options?.reviewMutationRevision !== undefined &&
            options.reviewMutationRevision !== reviewMutationRevision) {
            return false;
        }
        const { userID, name } = accessor.get(UserManagerService).getCurrentUser();
        const mutation = buildDocumentReviewMutation(document, params, { id: userID, name });
        const layout = params.kind === 'decision'
            ? { reviewMutationRevision, deferReviewLayout: options?.deferReviewLayout }
            : undefined;
        // A matching archived decision is idempotent. A blocked write, however,
        // returns an empty undo operation and leaves the revision pending.
        if (!mutation) {
            return true;
        }
        const result = accessor.get(ICommandService).syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams | false>(
            RichTextEditingMutation.id,
            mutation,
            layout
        );
        return !!result && !!result.actions?.length;
    },
};

export interface IDocumentReviewDecisionResult {
    revisionId: string;
    success: boolean;
    /** An earlier decision in this collection also resolved this dependent revision. */
    result?: 'invalidated';
    error?: string;
}

export interface IDocumentReviewCollectionParams {
    unitId: string;
    targets: ReadonlyArray<{ revisionId: string; segmentId: string; content?: string; groupRevisionIds?: string[] }>;
    decision: 'accept' | 'reject';
    seenRevision: number;
}

export const REVIEW_DOCUMENT_REVISION_COLLECTION_ID = 'doc.command.review-revision-collection';

export function decideDocumentRevisionCollection(
    document: DocumentDataModel,
    commands: ICommandService,
    targets: ReadonlyArray<{ revisionId: string; segmentId: string; content?: string; groupRevisionIds?: string[] }>,
    decision: 'accept' | 'reject',
    seenRevision: number
): IDocumentReviewDecisionResult[] {
    if (!commands.hasCommand(REVIEW_DOCUMENT_REVISION_COLLECTION_ID)) {
        return targets.map(({ revisionId }) => ({ revisionId, success: false }));
    }
    return commands.syncExecuteCommand<IDocumentReviewCollectionParams, IDocumentReviewDecisionResult[]>(REVIEW_DOCUMENT_REVISION_COLLECTION_ID, {
        unitId: document.getUnitId(),
        targets,
        decision,
        seenRevision,
    });
}
