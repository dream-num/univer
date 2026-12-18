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
import { CustomRangeType } from '@univerjs/core';

export function forEachNoteReference(
    snapshot: Pick<IDocumentData, 'notes'>,
    body: IDocumentBody,
    visit: (id: string, start: number, end: number) => void
): void {
    for (const range of body.customRanges ?? []) {
        if (range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE) {
            const id = range.properties?.noteId;
            if (typeof id === 'string') visit(id, range.startIndex, range.endIndex + 1);
        }
    }
    for (const { noteType, noteId, startIndex } of body.customBlocks ?? []) {
        if (noteType && noteId) {
            visit(snapshot.notes?.[noteId] ? noteId : `${noteType}-${noteId}`, startIndex, startIndex + 1);
        }
    }
}

// An unresolved deletion still owns its note references until it is accepted.
export function collectStoryNoteIds(snapshot: Pick<IDocumentData, 'notes'>, body: IDocumentBody, ids: Set<string>): void {
    const add = (id: string) => ids.add(id);
    forEachNoteReference(snapshot, body, add);
    for (const revision of Object.values(body.revisions ?? {})) {
        if ('fragment' in revision) forEachNoteReference(snapshot, revision.fragment, add);
    }
}

/** Include saved deletion fragments because rejecting them restores the reference. */
export function collectReferencedNotes(
    snapshot: IDocumentData,
    edited?: { before: IDocumentBody; after: IDocumentBody; removed: ReadonlySet<IDocumentBody> }
): Set<string> {
    const ids = new Set<string>();
    function visit(body?: IDocumentBody): void {
        if (!body || edited?.removed.has(body)) return;
        collectStoryNoteIds(snapshot, edited?.before === body ? edited.after : body, ids);
    }
    for (const story of [...Object.values(snapshot.headers ?? {}), ...Object.values(snapshot.footers ?? {})]) visit(story.body);
    for (const owner of [snapshot, ...Object.values(snapshot.notes ?? {})]) {
        visit(owner.body);
        for (const drawing of Object.values(owner.drawings ?? {})) visit(drawing.textBox?.body);
    }
    return ids;
}
