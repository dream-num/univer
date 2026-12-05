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

import type { IDocumentBody, IDocumentData, IDocumentRevisionPosition } from '@univerjs/core';
import type { IDocumentSkeletonCached, IDocumentSkeletonGlyph, IDocumentSkeletonLine, IDocumentSkeletonPage } from '../../../basics/i-document-skeleton-cached';
import type { IDocumentReferenceLayoutResolver } from '../document-reference-layout';
import type { IDocumentRevisionLayout } from './revision-layout-projection';
import { getHeaderFooterReferenceOffsetMap, remapHeaderFooterReferenceSkeleton } from './header-footer-reference-projection';
import { formatNoteNumber } from './note-numbering';
import { getReviewDisplayOffset } from './revision-layout-projection';

interface IFragmentLayout {
    glyphs: IDocumentSkeletonGlyph[];
    /** A header or footer can use a different layout on different pages. */
    pages?: Set<number>;
}

const fragmentLayout = new WeakMap<IDocumentSkeletonCached, {
    glyphs: Map<string, IFragmentLayout[]>;
    stories: ReadonlyMap<string, IDocumentRevisionLayout>;
}>();

export function getRenderedRevisionLayout(skeleton: IDocumentSkeletonCached, segmentId: string) {
    return fragmentLayout.get(skeleton)?.stories.get(segmentId);
}

function findMarkedRun(layout: IDocumentRevisionLayout, index: number) {
    let low = 0;
    let high = layout.markedRuns.length;
    while (low < high) {
        const mid = (low + high) >>> 1;
        if (layout.markedRuns[mid].to <= index) low = mid + 1;
        else high = mid;
    }
    const part = layout.markedRuns[low];
    return part && part.from <= index ? part : undefined;
}

/** Move one glyph, retaining the side of a deletion even when its two edges share a body offset. */
export function getRevisionCaretStep(skeleton: IDocumentSkeletonCached, segmentId: string, offset: number, glyph: IDocumentSkeletonGlyph | undefined, isBack: boolean | undefined, right: boolean, bodyStep: number) {
    const layout = getRenderedRevisionLayout(skeleton, segmentId);
    if (!layout) return;
    const edge = getReviewDisplayOffset(layout, offset, glyph, isBack);
    if (edge == null) return;

    const fragmentAt = (index: number, leading: boolean) => {
        const part = findMarkedRun(layout, index);
        if (part?.run.source !== 'fragment' || !part.run.revisionId) return;
        return { revisionId: part.run.revisionId, offset: part.run.start + index - part.from, isBack: leading };
    };

    return fragmentAt(right ? edge : edge - 1, !right) ??
        fragmentAt(right ? edge + bodyStep : edge - bodyStep - 1, right);
}

export function getRevisionFragmentGlyph(skeleton: IDocumentSkeletonCached, position: IDocumentRevisionPosition, segmentPage: number): { glyph: IDocumentSkeletonGlyph; page: number } | undefined {
    const layouts = fragmentLayout.get(skeleton)?.glyphs.get(position.revisionId);
    const layout = layouts?.find((entry) => entry.pages?.has(segmentPage)) ?? layouts?.[0];
    if (!layout) return;
    const { glyphs, pages } = layout;
    let from = 0;
    let to = glyphs.length;
    while (from < to) {
        const middle = (from + to) >>> 1;
        if (glyphs[middle].reviewLocation!.offset <= position.offset) from = middle + 1;
        else to = middle;
    }
    const glyph = glyphs[from - 1];
    const location = glyph?.reviewLocation;
    if (location && position.offset < location.offset + location.length) {
        return { glyph, page: pages && !pages.has(segmentPage) ? pages.values().next().value ?? -1 : segmentPage };
    }
}

export function projectDocumentReferenceLayout(
    original: IDocumentData,
    skeleton: IDocumentSkeletonCached,
    resolver: IDocumentReferenceLayoutResolver,
    layout: (document: IDocumentData) => IDocumentSkeletonCached
): { document: IDocumentData; skeleton: IDocumentSkeletonCached } | undefined {
    let document = original;
    let measured = skeleton;
    const candidates = new Set<string>();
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
            return document === original || !remapReferenceLayout(original, document, measured)
                ? undefined
                : { document, skeleton: measured };
        }
        const signature = JSON.stringify(projected);
        if (candidates.has(signature)) {
            return undefined;
        }
        candidates.add(signature);
        measured = layout(projected);
        document = projected;
    }
    // Preserve the cached layout if pagination cannot reach a fixed point.
    return undefined;
}

export function remapReferenceLayout(original: IDocumentData, projected: IDocumentData, skeleton: IDocumentSkeletonCached, reviews?: ReadonlyMap<string, IDocumentRevisionLayout>): boolean {
    const maps = new Map<string, { original: IDocumentBody; projected: IDocumentBody; offsets: number[] }>();
    const stories: [string, IDocumentBody | undefined][] = [
        ['', original.body],
        ...Object.entries(original.notes ?? {}).map(([id, note]): [string, IDocumentBody] => [id, note.body]),
    ];
    for (const [id, body] of stories) {
        const target = id ? projected.notes?.[id]?.body : projected.body;
        const offsets = reviews?.get(id)?.offsets ?? (body && target && getHeaderFooterReferenceOffsetMap(body, target));
        if (!body || !target || !offsets) {
            return false;
        }
        maps.set(id, { original: body, projected: target, offsets });
    }
    const main = maps.get('')!;
    const fragments = new Map<string, IFragmentLayout[]>();
    function marker(review: IDocumentRevisionLayout, pages?: Set<number>): (glyph: IDocumentSkeletonGlyph, index: number, line: IDocumentSkeletonLine) => void {
        return (glyph, index, line) => {
            const part = findMarkedRun(review, index);
            if (part?.run.revisionId !== undefined) {
                glyph.reviewLocation = {
                    revisionId: part.run.revisionId,
                    source: part.run.source,
                    offset: part.run.start + index - part.from,
                    length: Math.min(glyph.count, part.to - index),
                };
                if (review.view === 'allMarkup') line.reviewMarker ??= { revisionId: part.run.revisionId, expanded: true };
                if (part.run.source === 'fragment' && glyph.count > 0) {
                    const entries = fragments.get(part.run.revisionId);
                    const entry = entries?.[entries.length - 1];
                    if (entry && entry.pages === pages) entry.glyphs.push(glyph);
                    else if (entries) entries.push({ glyphs: [glyph], pages });
                    else fragments.set(part.run.revisionId, [{ glyphs: [glyph], pages }]);
                }
            }
        };
    }
    const mainReview = reviews?.get('');
    const mainMarker = mainReview && marker(mainReview);
    const repeated = new Map<IDocumentSkeletonPage, Set<number>>();
    for (const [pageIndex, page] of skeleton.pages.entries()) {
        remapHeaderFooterReferenceSkeleton(page, main.original, main.projected, main.offsets, mainMarker);
        if (reviews?.size) {
            for (const story of [
                reviews.has(page.headerId) && skeleton.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth),
                reviews.has(page.footerId) && skeleton.skeFooters.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth),
            ]) {
                if (!story) continue;
                const pageIndices = repeated.get(story);
                if (pageIndices) pageIndices.add(pageIndex);
                else repeated.set(story, new Set([pageIndex]));
            }
        }
        for (const note of page.notes ?? []) {
            note.referenceIndex = main.offsets[note.referenceIndex];
            const mapping = maps.get(note.noteId);
            if (mapping) {
                const review = reviews?.get(note.noteId);
                remapHeaderFooterReferenceSkeleton(note.page, mapping.original, mapping.projected, mapping.offsets, review && marker(review));
            }
        }
    }
    for (const [storyPage, indices] of repeated) {
        const id = storyPage.segmentId!;
        const body = (original.headers?.[id] ?? original.footers?.[id])?.body;
        const review = reviews?.get(id);
        if (!body || !review) continue;
        maps.set(id, { original: body, projected: review.body, offsets: review.offsets });
        remapHeaderFooterReferenceSkeleton(storyPage, body, review.body, review.offsets, marker(review, indices));
    }
    if (reviews && fragments.size) {
        for (const layouts of fragments.values()) {
            for (const { glyphs } of layouts) glyphs.sort((a, b) => a.reviewLocation!.offset - b.reviewLocation!.offset);
        }
        fragmentLayout.set(skeleton, { glyphs: fragments, stories: reviews });
    }
    for (const [segmentId, anchors] of skeleton.drawingAnchor ?? []) {
        const mapping = maps.get(segmentId) ?? (original.tableSource?.[segmentId] || projected.tableSource?.[segmentId] ? main : undefined);
        if (mapping) {
            const entries = [...anchors];
            anchors.clear();
            for (const [index, anchor] of entries) {
                anchor.paragraphIndex = mapping.offsets[anchor.paragraphIndex];
                anchors.set(mapping.offsets[index], anchor);
            }
        }
    }
    skeleton.st = main.offsets[skeleton.st];
    if (skeleton.ed != null) {
        skeleton.ed = main.offsets[skeleton.ed];
    }
    return true;
}
