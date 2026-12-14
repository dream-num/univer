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

import type { IDocumentBody, IDocumentData } from '@univerjs/core';
import {
    CustomDecorationType,
    TextX,
    TextXActionType,
    UpdateDocsAttributeType,
} from '@univerjs/core';

const SEGMENT_COLLECTIONS = new Set(['headers', 'footers', 'notes']);
const ALLOWED_ACTION_KEYS = new Set(['t', 'len', 'body', 'oldBody', 'coverType']);
const ALLOWED_BODY_KEYS = new Set(['dataStream', 'customDecorations']);
const ALLOWED_DECORATION_KEYS = new Set(['id', 'type', 'startIndex', 'endIndex', 'show']);

type DocBodyCollection = 'body' | 'headers' | 'footers' | 'notes';

export interface IInspectDocCommentDecorationOptions {
    readonly unitId?: string;
    readonly documentData?: IDocumentData;
}

export interface IDocCommentDecorationMutationResult {
    readonly segmentId: string;
    readonly addedIds: readonly string[];
    readonly deletedIds: readonly string[];
}

/**
 * Inspects a `RichTextEditingMutation` payload and returns the comment decoration IDs it adds or
 * removes when the mutation exclusively modifies `CustomDecorationType.COMMENT` decorations with
 * zero text, style, paragraph, or structural edits. Returns `null` for any other edit.
 */
export function inspectDocCommentDecorationMutation(
    params: unknown,
    options: IInspectDocCommentDecorationOptions = {}
): IDocCommentDecorationMutationResult | null {
    if (!isRecord(params)) {
        return null;
    }

    const unitId = params.unitId;
    if (typeof unitId !== 'string' || unitId.length === 0) {
        return null;
    }
    if (options.unitId !== undefined && unitId !== options.unitId) {
        return null;
    }

    const segmentId = params.segmentId;
    if (segmentId !== undefined && typeof segmentId !== 'string') {
        return null;
    }

    const parsedActions = parseTargetBodyEditOp(params.actions, segmentId);
    if (!parsedActions) {
        return null;
    }

    const collected = collectDecorationEdits(parsedActions.edits);
    if (!collected) {
        return null;
    }

    if (
        options.documentData &&
        !validateAgainstDocumentData(
            options.documentData,
            parsedActions.collection,
            parsedActions.segmentId,
            collected.totalLen,
            collected.addedIds,
            collected.deletedIds
        )
    ) {
        return null;
    }

    return {
        segmentId: parsedActions.segmentId,
        addedIds: [...collected.addedIds],
        deletedIds: [...collected.deletedIds],
    };
}

function collectDecorationEdits(edits: readonly unknown[]): {
    readonly addedIds: Set<string>;
    readonly deletedIds: Set<string>;
    readonly totalLen: number;
} | null {
    const addedIds = new Set<string>();
    const deletedIds = new Set<string>();
    let totalLen = 0;

    for (const edit of edits) {
        const len = inspectRetainEdit(edit, addedIds, deletedIds);
        if (len === null) {
            return null;
        }
        totalLen += len;
    }

    if (addedIds.size === 0 && deletedIds.size === 0) {
        return null;
    }

    return { addedIds, deletedIds, totalLen };
}

function inspectRetainEdit(
    edit: unknown,
    addedIds: Set<string>,
    deletedIds: Set<string>
): number | null {
    if (!isRecord(edit) || !hasOnlyAllowedKeys(edit, ALLOWED_ACTION_KEYS)) {
        return null;
    }
    if (edit.t !== TextXActionType.RETAIN) {
        return null;
    }
    // REPLACE wipes unrelated existing decorations in the span; only COVER (or omitted) is safe.
    if (edit.coverType !== undefined && edit.coverType !== UpdateDocsAttributeType.COVER) {
        return null;
    }

    const len = edit.len;
    if (typeof len !== 'number' || !Number.isSafeInteger(len) || len < 0) {
        return null;
    }

    if (edit.body === undefined) {
        return edit.oldBody === undefined ? len : null;
    }

    if (len <= 0 || !validateDecorationBody(edit.body, len, addedIds, deletedIds)) {
        return null;
    }
    if (edit.oldBody !== undefined && !validateOldBody(edit.oldBody)) {
        return null;
    }

    return len;
}

function validateAgainstDocumentData(
    documentData: IDocumentData,
    collection: DocBodyCollection,
    segmentId: string,
    totalLen: number,
    addedIds: ReadonlySet<string>,
    deletedIds: ReadonlySet<string>
): boolean {
    const targetBody = resolveDocumentBody(documentData, collection, segmentId);
    if (!targetBody || totalLen > targetBody.dataStream.length) {
        return false;
    }

    const existing = targetBody.customDecorations ?? [];
    for (const id of addedIds) {
        if (existing.some((mark) => mark.id === id)) {
            return false;
        }
    }
    for (const id of deletedIds) {
        if (existing.some((mark) => mark.id === id && mark.type !== CustomDecorationType.COMMENT)) {
            return false;
        }
    }

    return true;
}

function parseTargetBodyEditOp(
    actions: unknown,
    segmentId: string | undefined
): { readonly collection: DocBodyCollection; readonly segmentId: string; readonly edits: readonly unknown[] } | null {
    if (!Array.isArray(actions)) {
        return null;
    }

    let collection: DocBodyCollection;
    let resolvedSegmentId: string;
    let editNode: unknown;

    if (actions.length === 2 && actions[0] === 'body') {
        if (segmentId !== undefined && segmentId !== '') {
            return null;
        }
        collection = 'body';
        resolvedSegmentId = '';
        editNode = actions[1];
    } else if (
        actions.length === 4 &&
        typeof actions[0] === 'string' &&
        SEGMENT_COLLECTIONS.has(actions[0]) &&
        typeof actions[1] === 'string' &&
        actions[1].length > 0 &&
        actions[2] === 'body'
    ) {
        if (segmentId !== undefined && segmentId !== actions[1]) {
            return null;
        }
        collection = actions[0] as DocBodyCollection;
        resolvedSegmentId = actions[1];
        editNode = actions[3];
    } else {
        return null;
    }

    if (!isRecord(editNode)) {
        return null;
    }
    const keys = Object.keys(editNode);
    if (keys.length !== 2 || editNode.et !== TextX.name || !Array.isArray(editNode.e) || editNode.e.length === 0) {
        return null;
    }

    return { collection, segmentId: resolvedSegmentId, edits: editNode.e };
}

function validateDecorationBody(
    body: unknown,
    len: number,
    addedIds: Set<string>,
    deletedIds: Set<string>
): boolean {
    if (!isRecord(body) || !hasOnlyAllowedKeys(body, ALLOWED_BODY_KEYS)) {
        return false;
    }
    if (body.dataStream !== '') {
        return false;
    }
    if (!Array.isArray(body.customDecorations) || body.customDecorations.length === 0) {
        return false;
    }

    for (const mark of body.customDecorations) {
        if (!isRecord(mark) || !hasOnlyAllowedKeys(mark, ALLOWED_DECORATION_KEYS)) {
            return false;
        }
        if (typeof mark.id !== 'string' || mark.id.length === 0) {
            return false;
        }
        if (mark.startIndex !== 0 || mark.endIndex !== len - 1) {
            return false;
        }
        if (mark.show !== undefined && typeof mark.show !== 'boolean') {
            return false;
        }

        if (mark.type === CustomDecorationType.COMMENT) {
            addedIds.add(mark.id);
        } else if (mark.type === CustomDecorationType.DELETED) {
            deletedIds.add(mark.id);
        } else {
            return false;
        }
    }

    return true;
}

function validateOldBody(oldBody: unknown): boolean {
    if (!isRecord(oldBody) || !hasOnlyAllowedKeys(oldBody, ALLOWED_BODY_KEYS) || oldBody.dataStream !== '') {
        return false;
    }
    if (oldBody.customDecorations === undefined) {
        return true;
    }
    if (!Array.isArray(oldBody.customDecorations)) {
        return false;
    }

    return oldBody.customDecorations.every(isValidOldDecoration);
}

function isValidOldDecoration(mark: unknown): boolean {
    if (!isRecord(mark) || !hasOnlyAllowedKeys(mark, ALLOWED_DECORATION_KEYS)) {
        return false;
    }
    if (typeof mark.id !== 'string' || mark.id.length === 0) {
        return false;
    }
    if (mark.type !== CustomDecorationType.COMMENT && mark.type !== CustomDecorationType.DELETED) {
        return false;
    }
    if (mark.show !== undefined && typeof mark.show !== 'boolean') {
        return false;
    }

    return isNonNegativeSafeInteger(mark.startIndex) &&
        isNonNegativeSafeInteger(mark.endIndex) &&
        mark.endIndex >= mark.startIndex;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function resolveDocumentBody(
    documentData: IDocumentData,
    collection: DocBodyCollection,
    segmentId: string
): IDocumentBody | undefined {
    if (collection === 'body') {
        return documentData.body;
    }
    const stories = documentData[collection];
    if (!stories || !Object.prototype.hasOwnProperty.call(stories, segmentId)) {
        return undefined;
    }
    return stories[segmentId]?.body;
}

function hasOnlyAllowedKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
    return Object.keys(record).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
