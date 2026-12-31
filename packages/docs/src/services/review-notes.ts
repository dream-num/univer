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
    IDocumentData,
    IDocumentNote,
    IDocumentRevisionAuthor,
    ITextRange,
    JSONXActions,
    TextXAction,
} from '@univerjs/core';
import {
    CustomRangeType,
    getBodySliceForTextXAction,
    getRevisionUpdates,
    JSON1,
    JSONX,
    TextXActionType,
    trackDocumentTextActions,
    validateDocumentStructure,
} from '@univerjs/core';

/** A new note belongs to its one inline reference. Only the body command may create the resource. */
export function getReviewNoteResources(snapshot: IDocumentData, segmentId: string, actions: JSONXActions, edit: TextXAction[], ranges: ITextRange[], compound: boolean) {
    const inserted: IDocumentNote[] = [];
    const removed = new Set<string>();
    if (segmentId || !actions || (!compound && (!ranges.length || !snapshot.notes))) return { inserted, removed };
    const candidates = new Map<string, IDocumentNote>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (c) => {
        const path = cursor.getPath();
        if (path[0] !== 'notes' || !c.i || typeof c.i !== 'object' || Object.keys(c).length !== 1) return;
        if (path.length > 2) return;
        const entries = path.length === 1 ? Object.entries(c.i) : [[path[1], c.i] as const];
        for (const [id, raw] of entries) {
            const note = raw as unknown as IDocumentNote;
            if (typeof id === 'string' && note?.noteId === id) candidates.set(id, note);
        }
    });
    for (const action of edit) {
        if (action.t !== TextXActionType.INSERT) continue;
        for (const range of action.body.customRanges ?? []) {
            const id = range.properties?.noteId;
            let type;
            if (range.rangeType === CustomRangeType.FOOTNOTE) type = 'footnote';
            else if (range.rangeType === CustomRangeType.ENDNOTE) type = 'endnote';
            if (!type || typeof id !== 'string' || !candidates.has(id)) continue;
            const note = candidates.get(id)!;
            if (!id || ['constructor', '__proto__', 'prototype'].includes(id) || snapshot.notes?.[id] || snapshot.headers?.[id] || snapshot.footers?.[id] ||
                Object.keys(note).some((key) => !['noteId', 'type', 'body', 'customMark', 'referenceTextStyle', 'showBodyReference', 'tableSource', 'drawings', 'drawingsOrder', 'lists'].includes(key)) ||
                note.type !== type || !range.wholeEntity || range.startIndex !== range.endIndex || action.body.dataStream[range.startIndex] !== '\uFFFC' ||
                !note.body?.dataStream?.endsWith('\r\n') || validateDocumentStructure({ notes: { [id]: note } }).length) {
                throw new Error('Invalid proposed note reference.');
            }
            candidates.delete(id);
            inserted.push(note);
        }
    }
    for (const range of snapshot.body?.customRanges ?? []) {
        if (range.rangeType !== CustomRangeType.FOOTNOTE && range.rangeType !== CustomRangeType.ENDNOTE) continue;
        const id = range.properties?.noteId;
        if (typeof id === 'string' && snapshot.notes?.[id] && ranges.some(({ startOffset, endOffset }) =>
            startOffset <= range.startIndex && range.endIndex < endOffset)) {
            removed.add(id);
        }
    }
    return { inserted, removed };
}

export function noteResourceActions(snapshot: IDocumentData, inserted: IDocumentNote[], removed?: Iterable<string>): JSONXActions {
    const json = JSONX.getInstance();
    let op: JSONXActions = null;
    for (const id of removed ?? []) op = JSONX.compose(op, json.removeOp(['notes', id], snapshot.notes![id]));
    if (!inserted.length) return op;
    if (!snapshot.notes) return JSONX.compose(op, json.insertOp(['notes'], Object.fromEntries(inserted.map((note) => [note.noteId, note]))));
    for (const note of inserted) op = JSONX.compose(op, json.insertOp(['notes', note.noteId], note));
    return op;
}

export function trackedNoteResource(note: IDocumentNote, author: IDocumentRevisionAuthor, date: string, createId: () => string): IDocumentNote {
    // Reconstruct the new story from its proposed content on both client and authority.
    const body = { ...note.body };
    delete body.revisions;
    const length = body.dataStream.length - 2;
    if (length) {
        const content = getBodySliceForTextXAction(body, 0, length, false);
        const edit = trackDocumentTextActions({ dataStream: '\r\n' }, [{ t: TextXActionType.INSERT, len: length, body: content }], author, createId, date);
        const updates = getRevisionUpdates(edit);
        body.revisions = Object.fromEntries(updates.filter((u) => u.revision).map((u) => [u.revisionId, u.revision!]));
    }
    return { ...note, body };
}
