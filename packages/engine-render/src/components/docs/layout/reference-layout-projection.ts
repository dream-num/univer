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

import type { ICustomRange, IDocumentBody, IDocumentData, IDocumentRevisionPosition } from '@univerjs/core';
import { CustomRangeType, getBodySlice, Tools } from '@univerjs/core';
import type {
    IDocumentSkeletonCached,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../basics/i-document-skeleton-cached';
import type { IDocumentReferenceLayoutResolver } from '../document-reference-layout';
import type { IDocumentLayoutInvalidation } from './document-layout-types';
import type { IDocumentRevisionLayout } from './revision-layout-projection';
import { createReferenceParagraphMapper, getHeaderFooterReferenceOffsetMap, remapHeaderFooterReferenceSkeleton, setReferenceCoordinate } from './header-footer-reference-projection';
import { formatNoteNumber } from './note-numbering';
import { getReviewDisplayOffset } from './revision-layout-projection';

interface IFragmentLayout {
    hits: Array<{ glyph: IDocumentSkeletonGlyph; offset: number; length: number }>;
    /** A header or footer can use a different layout on different pages. */
    pages?: Set<number>;
}

interface IStoryOffsetMap {
    original: IDocumentBody;
    projected: IDocumentBody;
    offsets: number[];
    paragraphIndex: (index: number) => number;
}

const fragmentLayout = new WeakMap<IDocumentSkeletonCached, {
    glyphs: Map<string, IFragmentLayout[]>;
    stories: ReadonlyMap<string, IDocumentRevisionLayout>;
    maps: Map<string, IStoryOffsetMap>;
}>();

// Page materialization can replace a page without replacing its skeleton.
// Index only the mounted glyphs and let eviction release the old parent graph.
const publishedFragments = new WeakMap<IDocumentSkeletonPage, Map<string, IFragmentLayout[]>>();
const mappedStories = new WeakMap<IDocumentSkeletonPage, Set<number>>();

function sortFragmentGlyphs(fragments: Map<string, IFragmentLayout[]>): void {
    for (const layouts of fragments.values()) {
        for (const { hits } of layouts) hits.sort((a, b) => a.offset - b.offset);
    }
}

export function clearPublishedReview(skeleton: IDocumentSkeletonCached): void {
    fragmentLayout.delete(skeleton);
}

export function getRenderedRevisionLayout(skeleton: IDocumentSkeletonCached, segmentId: string) {
    return fragmentLayout.get(skeleton)?.stories.get(segmentId);
}

function firstMarkedRunIndex(layout: IDocumentRevisionLayout, index: number) {
    let low = 0;
    let high = layout.markedRuns.length;
    while (low < high) {
        const mid = (low + high) >>> 1;
        if (layout.markedRuns[mid].to <= index) low = mid + 1;
        else high = mid;
    }
    return low;
}

/** Move one glyph, retaining the side of a deletion even when its two edges share a body offset. */
export function getRevisionCaretStep(skeleton: IDocumentSkeletonCached, segmentId: string, offset: number, glyph: IDocumentSkeletonGlyph | undefined, isBack: boolean | undefined, right: boolean, bodyStep: number) {
    const layout = getRenderedRevisionLayout(skeleton, segmentId);
    if (!layout) return;
    const edge = getReviewDisplayOffset(layout, offset, glyph, isBack);
    if (edge == null) return;

    const fragmentAt = (index: number, leading: boolean) => {
        const part = layout.markedRuns[firstMarkedRunIndex(layout, index)];
        if (part?.run.source !== 'fragment' || part.from > index || !part.run.revisionId) return;
        return { revisionId: part.run.revisionId, offset: part.run.start + index - part.from, isBack: leading };
    };

    return fragmentAt(right ? edge : edge - 1, !right) ??
        fragmentAt(right ? edge + bodyStep : edge - bodyStep - 1, right);
}

export function getRevisionFragmentGlyph(skeleton: IDocumentSkeletonCached, position: IDocumentRevisionPosition, segmentPage: number): { glyph: IDocumentSkeletonGlyph; page: number } | undefined {
    const review = fragmentLayout.get(skeleton);
    if (!review) return;
    const layouts = review.glyphs.get(position.revisionId) ?? skeleton.pages.flatMap((page) =>
        publishedFragments.get(page)?.get(position.revisionId) ?? []
    );
    const layout = layouts.length === 1
        ? layouts[0]
        : layouts.find((entry) => entry.pages?.has(segmentPage)) ?? layouts.find(({ hits }) => {
            const first = hits[0];
            const last = hits[hits.length - 1];
            return position.offset >= first.offset && position.offset < last.offset + last.length;
        });
    if (!layout) return;
    const { hits, pages } = layout;
    let from = 0;
    let to = hits.length;
    while (from < to) {
        const middle = (from + to) >>> 1;
        if (hits[middle].offset <= position.offset) from = middle + 1;
        else to = middle;
    }
    const hit = hits[from - 1];
    if (hit && position.offset < hit.offset + hit.length) {
        return { glyph: hit.glyph, page: pages && !pages.has(segmentPage) ? pages.values().next().value ?? -1 : segmentPage };
    }
}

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
            return remapReferenceLayout(original, document, measured, undefined, undo) ? { document, skeleton: measured } : undefined;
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
    // Decisions and the collaboration sequence are audit data. Including
    // them would discard the entire field checkpoint on each accept/reject.
    const { body: before, review: _previousReview, rev: _previousRev, ...previousResources } = previous;
    const { body: after, review: _currentReview, rev: _currentRev, ...currentResources } = current;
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

interface IReferencePublication {
    indices: number[];
    complete: boolean;
    materialization?: boolean;
}

function collectStoryBindings(
    skeleton: IDocumentSkeletonCached,
    reviews: ReadonlyMap<string, IDocumentRevisionLayout> | undefined,
    published: IReferencePublication | undefined,
    fragments: Map<string, IFragmentLayout[]>
): Map<IDocumentSkeletonPage, Set<number>> {
    const repeated = new Map<IDocumentSkeletonPage, Set<number>>();
    if (!reviews?.size) return repeated;
    // Completion can replace resources used exclusively on earlier pages.
    // Revisit their bindings without projecting already published body pages twice.
    const replaceBindings = published?.complete && !published.materialization;
    const retained = replaceBindings && fragments.size ? new Set<Set<number>>() : undefined;
    const bind = (story: IDocumentSkeletonPage | undefined, pageIndex: number) => {
        if (!story) return;
        const mounted = published && mappedStories.get(story);
        if (mounted) {
            if (retained && !retained.has(mounted)) {
                mounted.clear();
                retained.add(mounted);
            }
            mounted.add(pageIndex);
            return;
        }
        const pageIndices = repeated.get(story);
        if (pageIndices) pageIndices.add(pageIndex);
        else repeated.set(story, new Set([pageIndex]));
    };
    const bindings = published && !replaceBindings
        ? published.indices.map((index) => [index, skeleton.pages[index]] as const)
        : skeleton.pages.entries();
    for (const [pageIndex, page] of bindings) {
        if (!page) continue;
        if (reviews.has(page.headerId)) bind(skeleton.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth), pageIndex);
        if (reviews.has(page.footerId)) bind(skeleton.skeFooters.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth), pageIndex);
    }
    // Superseded header resources must not win a later revision hit test.
    if (retained) {
        for (const [id, layouts] of fragments) {
            const current = layouts.filter(({ pages }) => !pages || retained.has(pages));
            if (current.length) fragments.set(id, current);
            else fragments.delete(id);
        }
    }
    return repeated;
}

function mapBodyAndNoteOffsets(
    original: IDocumentData,
    projected: IDocumentData,
    maps: Map<string, IStoryOffsetMap>,
    reviews?: ReadonlyMap<string, IDocumentRevisionLayout>
): boolean {
    const stories: [string, IDocumentBody | undefined][] = [
        ['', original.body],
        ...Object.entries(original.notes ?? {}).map(([id, note]): [string, IDocumentBody] => [id, note.body]),
    ];
    for (const [id, body] of stories) {
        if (maps.has(id)) continue;
        const target = id ? projected.notes?.[id]?.body : projected.body;
        const offsets = reviews?.get(id)?.offsets ?? (body && target && getHeaderFooterReferenceOffsetMap(body, target));
        if (!body || !target || !offsets) {
            return false;
        }
        maps.set(id, { original: body, projected: target, offsets, paragraphIndex: createReferenceParagraphMapper(body, target, offsets) });
    }
    return true;
}

function remapDrawingAnchors(
    original: IDocumentData,
    projected: IDocumentData,
    skeleton: IDocumentSkeletonCached,
    maps: Map<string, IStoryOffsetMap>,
    undo?: Array<() => void>
): void {
    const main = maps.get('')!;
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
}

function createRevisionMarker(
    review: IDocumentRevisionLayout,
    fragments: Map<string, IFragmentLayout[]>,
    undo?: Array<() => void>,
    pages?: Set<number>
): (glyph: IDocumentSkeletonGlyph, index: number, line: IDocumentSkeletonLine) => void {
    return (glyph, index, line) => {
        // Shaping may join several authors' changes into a single glyph. Index
        // each deletion independently while retaining a single pointer target.
        let primary: IDocumentSkeletonGlyph['reviewLocation'];
        for (let i = firstMarkedRunIndex(review, index); i < review.markedRuns.length; i++) {
            const part = review.markedRuns[i];
            if (part.from >= index + glyph.count) break;
            if (part.run.revisionId === undefined) continue;
            const start = Math.max(index, part.from);
            if (start > index && part.style) setReferenceCoordinate(glyph, 'ts', { ...glyph.ts, ...part.style }, undo);
            const location = {
                revisionId: part.run.revisionId,
                source: part.run.source,
                offset: part.run.start + start - part.from,
                length: Math.min(index + glyph.count, part.to) - start,
            };
            if (!primary || (primary.source === 'body' && location.source === 'fragment')) primary = location;
            if (review.view === 'allMarkup') line.reviewMarker ??= { revisionId: part.run.revisionId, expanded: true };
            if (part.run.source === 'fragment' && glyph.count > 0) {
                const entries = fragments.get(part.run.revisionId);
                const entry = entries?.[entries.length - 1];
                const hit = { glyph, offset: location.offset, length: location.length };
                if (entry && entry.pages === pages) entry.hits.push(hit);
                else if (entries) entries.push({ hits: [hit], pages });
                else fragments.set(part.run.revisionId, [{ hits: [hit], pages }]);
            }
        }
        if (primary) glyph.reviewLocation = primary;
    };
}

export function remapReferenceLayout(
    original: IDocumentData,
    projected: IDocumentData,
    skeleton: IDocumentSkeletonCached,
    reviews?: ReadonlyMap<string, IDocumentRevisionLayout>,
    undo?: Array<() => void>,
    published?: IReferencePublication
): boolean {
    // Worker page batches and lazy pages share one projection. The next
    // projection owns a new layouts map, even when the model object is reused.
    const current = published && fragmentLayout.get(skeleton);
    const cached = current && current.stories === reviews ? current : undefined;
    const maps = cached?.maps ?? new Map<string, IStoryOffsetMap>();
    if (!mapBodyAndNoteOffsets(original, projected, maps, reviews)) return false;
    const main = maps.get('')!;
    const fragments = cached?.glyphs ?? new Map<string, IFragmentLayout[]>();

    function remapBodyPages(): void {
        const mainReview = reviews?.get('');
        const pages = published ? published.indices.map((index) => skeleton.pages[index]) : skeleton.pages;
        for (const page of pages) {
            const pageFragments = published ? new Map<string, IFragmentLayout[]>() : fragments;
            const mainMarker = mainReview && createRevisionMarker(mainReview, pageFragments, undo);
            remapHeaderFooterReferenceSkeleton(page, main.original, main.projected, main.offsets, main.paragraphIndex, undo, mainMarker);
            for (const note of page.notes ?? []) {
                setReferenceCoordinate(note, 'referenceIndex', main.offsets[note.referenceIndex], undo);
                const mapping = maps.get(note.noteId);
                if (mapping) {
                    const review = reviews?.get(note.noteId);
                    const mark = review && createRevisionMarker(review, pageFragments, undo);
                    remapHeaderFooterReferenceSkeleton(note.page, mapping.original, mapping.projected, mapping.offsets, mapping.paragraphIndex, undo, mark);
                }
            }
            if (published && pageFragments.size) {
                sortFragmentGlyphs(pageFragments);
                publishedFragments.set(page, pageFragments);
            }
        }
    }

    function remapRepeatedStories(repeated: ReadonlyMap<IDocumentSkeletonPage, Set<number>>): void {
        for (const [storyPage, indices] of repeated) {
            const id = storyPage.segmentId!;
            const body = (original.headers?.[id] ?? original.footers?.[id])?.body;
            const review = reviews?.get(id);
            if (!body || !review) continue;
            if (published) mappedStories.set(storyPage, indices);
            if (!maps.has(id)) {
                maps.set(id, { original: body, projected: review.body, offsets: review.offsets, paragraphIndex: createReferenceParagraphMapper(body, review.body, review.offsets) });
            }
            const mark = createRevisionMarker(review, fragments, undo, indices);
            remapHeaderFooterReferenceSkeleton(storyPage, body, review.body, review.offsets, maps.get(id)!.paragraphIndex, undo, mark);
        }
    }

    remapBodyPages();
    const repeated = collectStoryBindings(skeleton, reviews, published, fragments);
    remapRepeatedStories(repeated);
    if (reviews && (published || fragments.size)) {
        if (!published || repeated.size) sortFragmentGlyphs(fragments);
        fragmentLayout.set(skeleton, { glyphs: fragments, stories: reviews, maps });
    }
    if (published?.materialization) return true;
    if (!published || published.complete) remapDrawingAnchors(original, projected, skeleton, maps, undo);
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
