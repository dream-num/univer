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

import type { ICustomRange, IDocumentBody, IDocumentData } from '@univerjs/core';
import { CustomRangeType, getBodySlice, Tools } from '@univerjs/core';
import type { IDocumentSkeletonCached } from '../../../basics/i-document-skeleton-cached';
import type { IDocumentReferenceLayoutResolver } from '../document-reference-layout';
import type { IDocumentLayoutInvalidation } from './document-layout-types';
import { createReferenceParagraphMapper, getHeaderFooterReferenceOffsetMap, remapHeaderFooterReferenceSkeleton, setReferenceCoordinate } from './header-footer-reference-projection';
import { formatNoteNumber } from './note-numbering';

export function projectDocumentReferenceLayout(
    original: IDocumentData,
    skeleton: IDocumentSkeletonCached,
    resolver: IDocumentReferenceLayoutResolver,
    layout: (document: IDocumentData) => IDocumentSkeletonCached
): { document: IDocumentData; skeleton: IDocumentSkeletonCached } | undefined {
    const passes = referenceLayoutPasses(original, skeleton, resolver);
    let pass = passes.next();
    while (!pass.done) {
        pass = passes.next(layout(pass.value));
    }
    return pass.value;
}

export function* referenceLayoutPasses(
    original: IDocumentData,
    skeleton: IDocumentSkeletonCached,
    resolver: IDocumentReferenceLayoutResolver,
    undo?: Array<() => void>
): Generator<IDocumentData, { document: IDocumentData; skeleton: IDocumentSkeletonCached } | undefined, IDocumentSkeletonCached> {
    let document = original;
    let measured = skeleton;
    const candidates: IDocumentData[] = [];
    // A page reference can itself move the target onto another page.
    for (let pass = 0; pass < 10; pass++) {
        const projected = resolver.project(document, measured.pages.map((page) => ({
            start: page.st,
            end: page.ed,
            label: formatNoteNumber(page.pageNumber, page.pageNumberFormat),
            number: page.pageNumber,
            headerId: page.headerId,
            footerId: page.footerId,
            drawingIds: [...page.skeDrawings.keys()],
            notes: page.notes?.map((note) => ({ noteId: note.noteId, start: note.page.st, end: note.page.ed })),
        })));
        if (!projected) {
            if (document === original) {
                return undefined;
            }
            return remapReferenceLayout(original, document, measured, undo) ? { document, skeleton: measured } : undefined;
        }
        // Embedded document resources can exceed the maximum size of a single string.
        if (candidates.some((candidate) => Tools.diffValue(candidate, projected))) {
            return undefined;
        }
        candidates.push(projected);
        measured = yield projected;
        document = projected;
    }
    // Preserve the cached layout if pagination cannot reach a fixed point.
    return undefined;
}

function longestEqualSpan(length: number, equal: (length: number) => boolean): number {
    if (length === 0 || equal(length)) return length;
    let low = 0;
    let high = length - 1;
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (equal(middle)) low = middle;
        else high = middle - 1;
    }
    return low;
}

const ANNOTATION_KEYS = new Set(['rangeType', 'rangeId', 'startIndex', 'endIndex', 'wholeEntity', 'properties']);

const LINK_FIELD_KEYS = new Set(['fieldType', 'instruction', 'cachedResult', 'sourceKind']);

function isTextOnlyAnnotation(range: ICustomRange): boolean {
    if (range.wholeEntity || !Object.keys(range).every((key) => ANNOTATION_KEYS.has(key))) return false;
    const properties = Object.keys(range.properties ?? {});
    if (range.rangeType === CustomRangeType.BOOKMARK) return properties.every((key) => key === 'bookmarkId');
    // HYPERLINK field wrappers inherit glyph styling from the text runs.
    return range.rangeType === CustomRangeType.FIELD && range.properties?.fieldType === 'HYPERLINK' &&
        properties.every((key) => LINK_FIELD_KEYS.has(key));
}

/**
 * Range lookup gives earlier entries priority where their intervals overlap.
 * Field projection can reorder disjoint bookmarks without changing any lookup.
 */
function equalLayoutSlice(before: IDocumentBody, after: IDocumentBody): boolean {
    const { customRanges: left = [], ...leftBody } = before;
    const { customRanges: right = [], ...rightBody } = after;
    if (left.length !== right.length || !Tools.diffValue(leftBody, rightBody)) return false;
    if (Tools.diffValue(left, right)) return true;
    const positions = new Map(right.map((range, index) => [range.rangeId, index]));
    if (positions.size !== right.length) return false;
    const sorted = left.map((range, index) => ({ range, index, next: positions.get(range.rangeId) ?? -1, textOnly: isTextOnlyAnnotation(range) }));
    if (new Set(left.map((range) => range.rangeId)).size !== left.length ||
        sorted.some(({ range, next }) => next < 0 || !Tools.diffValue(range, right[next]))) {
        return false;
    }

    sorted.sort((a, b) => a.range.startIndex - b.range.startIndex);
    for (let i = 0; i < sorted.length; i++) {
        const a = sorted[i];
        for (let j = i + 1; j < sorted.length && sorted[j].range.startIndex <= a.range.endIndex; j++) {
            const b = sorted[j];
            if ((!a.textOnly || !b.textOnly) && (a.index < b.index) !== (a.next < b.next)) return false;
        }
    }
    return true;
}

/** An initial field projection may reuse body flow only for an offset-preserving text/annotation change. */
export function getInitialReferenceLayoutInvalidation(
    source: IDocumentData,
    projected: IDocumentData,
    allowAnnotationReordering: boolean
): IDocumentLayoutInvalidation | undefined {
    const { body: original, ...sourceResources } = source;
    const { body: projection, ...projectedResources } = projected;
    if (!original || !projection || !Tools.diffValue(sourceResources, projectedResources)) return;
    const { dataStream: before, customRanges: _oldRanges, textRuns: _oldRuns, ...oldStructure } = original;
    const { dataStream: after, customRanges: _newRanges, textRuns: _newRuns, ...newStructure } = projection;
    if (before.length !== after.length || !Tools.diffValue(oldStructure, newStructure)) return;

    let end = after.length;
    while (end > 0 && before[end - 1] === after[end - 1]) end--;
    const equal = allowAnnotationReordering ? equalLayoutSlice : Tools.diffValue;
    // Field markers and paragraph formatting can extend past the last changed digit.
    // Test the next complete paragraph boundary before searching a wider interval.
    const next = projection.paragraphs?.find((paragraph) => paragraph.startIndex > end + 1)?.startIndex;
    if (next != null && next + 1 < after.length &&
        equal(getBodySlice(original, next + 1, before.length), getBodySlice(projection, next + 1, after.length))) {
        return { oldStart: 0, oldEnd: next + 1, newEnd: next + 1 };
    }
    const suffix = longestEqualSpan(after.length - end, (length) => equal(
        getBodySlice(original, before.length - length, before.length),
        getBodySlice(projection, after.length - length, after.length)
    ));
    if (!suffix) return;
    return { oldStart: 0, oldEnd: before.length - suffix, newEnd: after.length - suffix };
}

/** Verify the retained stories and both sides of a projected single-body edit in native field coordinates. */
export function getReferenceLayoutInvalidation(
    previous: IDocumentData,
    current: IDocumentData,
    anchor: number
): IDocumentLayoutInvalidation | undefined {
    const { body: before, ...previousResources } = previous;
    const { body: after, ...currentResources } = current;
    if (!before || !after || !Tools.diffValue(previousResources, currentResources)) {
        return undefined;
    }
    const oldText = before.dataStream;
    const newText = after.dataStream;
    let start = 0;
    while (start < anchor && start < oldText.length && start < newText.length && oldText[start] === newText[start]) {
        start++;
    }
    let oldEnd = oldText.length;
    let newEnd = newText.length;
    while (newEnd > anchor && oldEnd > start && newEnd > start && oldText[oldEnd - 1] === newText[newEnd - 1]) {
        oldEnd--;
        newEnd--;
    }
    // Paragraph formatting is stored on the paragraph terminator. Include it
    // even when a formatting edit leaves the visible field characters unchanged.
    const endOfParagraph = after.paragraphs?.find((paragraph) => paragraph.startIndex >= newEnd)?.startIndex;
    if (endOfParagraph != null) {
        const extra = Math.min(endOfParagraph + 1 - newEnd, oldText.length - oldEnd);
        oldEnd += extra;
        newEnd += extra;
    }
    // Enclosing fields and paragraph properties can differ beyond the character
    // change. Narrow each retained span until its text and geometry inputs agree.
    start = longestEqualSpan(start, (length) => Tools.diffValue(getBodySlice(before, 0, length), getBodySlice(after, 0, length)));
    const suffix = longestEqualSpan(oldText.length - oldEnd, (length) => Tools.diffValue(
        getBodySlice(before, oldText.length - length, oldText.length),
        getBodySlice(after, newText.length - length, newText.length)
    ));
    if (start === 0 && suffix === 0) return undefined;
    return { oldStart: start, oldEnd: oldText.length - suffix, newEnd: newText.length - suffix };
}

function remapReferenceLayout(original: IDocumentData, projected: IDocumentData, skeleton: IDocumentSkeletonCached, undo?: Array<() => void>): boolean {
    const maps = new Map<string, { original: IDocumentBody; projected: IDocumentBody; offsets: number[]; paragraphIndex: (index: number) => number }>();
    const stories: [string, IDocumentBody | undefined][] = [
        ['', original.body],
        ...Object.entries(original.notes ?? {}).map(([id, note]): [string, IDocumentBody] => [id, note.body]),
    ];
    for (const [id, body] of stories) {
        const target = id ? projected.notes?.[id]?.body : projected.body;
        const offsets = body && target && getHeaderFooterReferenceOffsetMap(body, target);
        if (!body || !target || !offsets) {
            return false;
        }
        maps.set(id, { original: body, projected: target, offsets, paragraphIndex: createReferenceParagraphMapper(body, target, offsets) });
    }
    const main = maps.get('')!;
    for (const page of skeleton.pages) {
        remapHeaderFooterReferenceSkeleton(page, main.original, main.projected, main.offsets, main.paragraphIndex, undo);
        for (const note of page.notes ?? []) {
            setReferenceCoordinate(note, 'referenceIndex', main.offsets[note.referenceIndex], undo);
            const mapping = maps.get(note.noteId);
            if (mapping) {
                remapHeaderFooterReferenceSkeleton(note.page, mapping.original, mapping.projected, mapping.offsets, mapping.paragraphIndex, undo);
            }
        }
    }
    for (const [segmentId, anchors] of skeleton.drawingAnchor ?? []) {
        const mapping = maps.get(segmentId) ?? (original.tableSource?.[segmentId] || projected.tableSource?.[segmentId] ? main : undefined);
        if (mapping) {
            const entries = [...anchors];
            if (entries.every(([index, anchor]) => index === mapping.offsets[index] && anchor.paragraphIndex === mapping.offsets[anchor.paragraphIndex])) continue;
            undo?.push(() => {
                anchors.clear();
                for (const [index, anchor] of entries) anchors.set(index, anchor);
            });
            anchors.clear();
            for (const [index, anchor] of entries) {
                setReferenceCoordinate(anchor, 'paragraphIndex', mapping.offsets[anchor.paragraphIndex], undo);
                anchors.set(mapping.offsets[index], anchor);
            }
        }
    }
    setReferenceCoordinate(skeleton, 'st', main.offsets[skeleton.st], undo);
    if (skeleton.ed != null) {
        setReferenceCoordinate(skeleton, 'ed', main.offsets[skeleton.ed], undo);
    }
    return true;
}

/**
 * Only changes to the read-only projection cross the Worker boundary. In particular,
 * unchanged embedded media and Main-only exchange metadata stay on their owner.
 */
export type ReferenceLayoutPatch = { value: unknown } | { entries: Array<[string, ReferenceLayoutPatch]>; removed: string[] };

export function diffReferenceLayout(source: unknown, projected: unknown): ReferenceLayoutPatch | undefined {
    if (source === projected) {
        return undefined;
    }
    if (source == null || projected == null || typeof source !== 'object' || typeof projected !== 'object' ||
        Array.isArray(source) !== Array.isArray(projected)) {
        return { value: projected };
    }
    const original = source as Record<string, unknown>;
    const entries: Array<[string, ReferenceLayoutPatch]> = [];
    const removed = Object.keys(source).filter((key) => !Object.prototype.hasOwnProperty.call(projected, key));
    for (const [key, value] of Object.entries(projected)) {
        const patch = diffReferenceLayout(original[key], value);
        if (patch) {
            entries.push([key, patch]);
        }
    }
    if (Array.isArray(source) && Array.isArray(projected) && source.length !== projected.length) {
        entries.push(['length', { value: projected.length }]);
    }
    return entries.length || removed.length ? { entries, removed } : undefined;
}

export function applyReferenceLayoutPatch(source: unknown, patch: ReferenceLayoutPatch): unknown {
    if ('value' in patch) {
        return patch.value;
    }
    const updated: Record<string, unknown> = Array.isArray(source)
        ? source.slice() as unknown as Record<string, unknown>
        : { ...(source as Record<string, unknown>) };
    for (const key of patch.removed) {
        delete updated[key];
    }
    for (const [key, change] of patch.entries) {
        const value = applyReferenceLayoutPatch(updated[key], change);
        if (Array.isArray(updated) && key === 'length') {
            updated.length = value as number;
        } else {
            Object.defineProperty(updated, key, { value, writable: true, enumerable: true, configurable: true });
        }
    }
    return updated;
}
