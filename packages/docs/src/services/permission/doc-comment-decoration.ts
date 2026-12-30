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
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';

const SEGMENT_COLLECTIONS = new Set(['headers', 'footers', 'notes']);
const ALLOWED_ACTION_KEYS = new Set(['t', 'len', 'body', 'oldBody', 'coverType']);
const ALLOWED_BODY_KEYS = new Set(['dataStream', 'customDecorations']);
const ALLOWED_DECORATION_KEYS = new Set(['id', 'type', 'startIndex', 'endIndex', 'show']);

type DocBodyCollection = 'body' | 'headers' | 'footers' | 'notes';

interface ITargetBodyEdit {
    readonly collection: DocBodyCollection;
    readonly segmentId: string;
    readonly edits: readonly unknown[];
}

interface ICommentDecorationMark {
    readonly id: string;
    readonly type: CustomDecorationType.COMMENT | CustomDecorationType.DELETED;
    readonly startIndex: number;
    readonly endIndex: number;
    readonly show?: boolean;
}

interface IParsedDecorationEdits {
    readonly totalLen: number;
    readonly marks: readonly ICommentDecorationMark[];
}

export interface IDocCommentDecorationMutationOptions {
    readonly unitId?: string;
    readonly documentData?: IDocumentData;
}

/**
 * Returns `true` when `mutation` is a `RichTextEditingMutation` whose payload exclusively adds or
 * removes `CustomDecorationType.COMMENT` decorations with zero text, style, paragraph, or
 * structural edits.
 */
export function isDocCommentDecorationMutation(
    mutation: { readonly id: string; readonly params?: unknown },
    options: IDocCommentDecorationMutationOptions = {}
): boolean {
    if (mutation.id !== RichTextEditingMutation.id || !isRecord(mutation.params)) {
        return false;
    }

    const { unitId, segmentId, actions } = mutation.params;
    if (typeof unitId !== 'string' || unitId.length === 0) {
        return false;
    }
    if (options.unitId !== undefined && unitId !== options.unitId) {
        return false;
    }
    if (segmentId !== undefined && typeof segmentId !== 'string') {
        return false;
    }

    const target = parseTargetBodyEdit(actions, segmentId);
    if (!target) {
        return false;
    }

    const parsedEdits = parseCommentDecorationEdits(target.edits);
    if (!parsedEdits) {
        return false;
    }

    return options.documentData
        ? matchesDocumentData(options.documentData, target, parsedEdits)
        : true;
}

// --- Layer 1: JSONX path & TextX envelope (stateless) ---

function parseTargetBodyEdit(
    actions: unknown,
    segmentId: string | undefined
): ITargetBodyEdit | null {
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
        isSegmentCollection(actions[0]) &&
        typeof actions[1] === 'string' &&
        actions[1].length > 0 &&
        actions[2] === 'body'
    ) {
        if (segmentId !== undefined && segmentId !== actions[1]) {
            return null;
        }
        collection = actions[0];
        resolvedSegmentId = actions[1];
        editNode = actions[3];
    } else {
        return null;
    }

    const edits = extractTextXEdits(editNode);
    return edits ? { collection, segmentId: resolvedSegmentId, edits } : null;
}

function extractTextXEdits(editNode: unknown): readonly unknown[] | null {
    if (!isRecord(editNode)) {
        return null;
    }
    const keys = Object.keys(editNode);
    if (keys.length !== 2 || editNode.et !== TextX.name || !Array.isArray(editNode.e) || editNode.e.length === 0) {
        return null;
    }
    return editNode.e;
}

// --- Layer 2: TextX comment decoration payload (stateless, pure) ---

function parseCommentDecorationEdits(edits: readonly unknown[]): IParsedDecorationEdits | null {
    const marks: ICommentDecorationMark[] = [];
    let totalLen = 0;

    for (const edit of edits) {
        const parsed = parseRetainEdit(edit);
        if (!parsed) {
            return null;
        }
        totalLen += parsed.len;
        marks.push(...parsed.marks);
    }

    return marks.length > 0 ? { totalLen, marks } : null;
}

function parseRetainEdit(
    edit: unknown
): { readonly len: number; readonly marks: readonly ICommentDecorationMark[] } | null {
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
    if (!isNonNegativeSafeInteger(len)) {
        return null;
    }

    if (edit.body === undefined) {
        return edit.oldBody === undefined ? { len, marks: [] } : null;
    }
    if (len <= 0 || (edit.oldBody !== undefined && !isValidOldBody(edit.oldBody))) {
        return null;
    }

    const marks = parseDecorationBody(edit.body, len);
    return marks ? { len, marks } : null;
}

function parseDecorationBody(body: unknown, len: number): readonly ICommentDecorationMark[] | null {
    if (!isDecorationBodyEnvelope(body) || !Array.isArray(body.customDecorations) || body.customDecorations.length === 0) {
        return null;
    }

    const marks = body.customDecorations;
    const isValid = marks.every(
        (mark): mark is ICommentDecorationMark =>
            isCommentDecorationMark(mark) && mark.startIndex === 0 && mark.endIndex === len - 1
    );
    return isValid ? marks : null;
}

function isValidOldBody(oldBody: unknown): boolean {
    if (!isDecorationBodyEnvelope(oldBody)) {
        return false;
    }
    if (oldBody.customDecorations === undefined) {
        return true;
    }
    return Array.isArray(oldBody.customDecorations) && oldBody.customDecorations.every(isCommentDecorationMark);
}

function isDecorationBodyEnvelope(value: unknown): value is { customDecorations?: unknown } {
    return isRecord(value) && hasOnlyAllowedKeys(value, ALLOWED_BODY_KEYS) && value.dataStream === '';
}

function isCommentDecorationMark(mark: unknown): mark is ICommentDecorationMark {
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

// --- Layer 3: Document snapshot consistency (stateful) ---

function matchesDocumentData(
    documentData: IDocumentData,
    target: ITargetBodyEdit,
    edits: IParsedDecorationEdits
): boolean {
    const targetBody = resolveDocumentBody(documentData, target.collection, target.segmentId);
    if (!targetBody || edits.totalLen > targetBody.dataStream.length) {
        return false;
    }

    const existing = targetBody.customDecorations;
    if (!existing?.length) {
        return true;
    }

    return edits.marks.every((mark) =>
        mark.type === CustomDecorationType.COMMENT
            ? !existing.some((item) => item.id === mark.id)
            : !existing.some((item) => item.id === mark.id && item.type !== CustomDecorationType.COMMENT)
    );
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

function isSegmentCollection(value: unknown): value is Exclude<DocBodyCollection, 'body'> {
    return typeof value === 'string' && SEGMENT_COLLECTIONS.has(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function hasOnlyAllowedKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
    return Object.keys(record).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
