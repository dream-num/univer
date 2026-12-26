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

import type { IDocumentData, IDocumentStyle, ISectionBreak, Nullable } from '@univerjs/core';
import type { DocumentSkeleton, IDocumentSkeletonPage } from '@univerjs/engine-render';
import { DocumentFlavor } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { getTopLevelSectionBreaks } from '../sections';
import { buildSectionHeaderFooterConfigMap, resolveHeaderFooterTargetFromConfig } from './header-footer';
import { DocSegmentKind } from './segment';

export interface IDocSegmentContext {
    segmentId: string;
    segmentPage: number;
}

export interface IDocSegmentTarget {
    segmentId?: Nullable<string>;
    segmentPage?: Nullable<number>;
    endOffset?: number;
}

export interface IResolvedDocSegment extends IDocSegmentContext {
    kind: DocSegmentKind;
    editArea: DocumentEditArea;
    /** True when the target or active header/footer no longer exists or has no mounted page. */
    didFallbackToBody: boolean;
}

function doesPageMatchHeaderFooter(
    snapshot: IDocumentData,
    page: IDocumentSkeletonPage | undefined,
    pageIndex: number,
    segmentId: string,
    editArea: DocumentEditArea.HEADER | DocumentEditArea.FOOTER,
    sectionConfigById: ReadonlyMap<string, IDocumentStyle & Partial<ISectionBreak>>
): boolean {
    if (page == null) {
        return false;
    }
    const mountedId = editArea === DocumentEditArea.HEADER ? page.headerId : page.footerId;
    if (mountedId === segmentId) {
        return true;
    }
    const sectionId = page.sectionId;
    const config = sectionId != null
        ? (sectionConfigById.get(sectionId) ?? snapshot.documentStyle)
        : snapshot.documentStyle;
    return resolveHeaderFooterTargetFromConfig(config, editArea, pageIndex, page, sectionId).headerFooterId === segmentId;
}

function isSkeletonLayoutPending(
    skeleton: Nullable<DocumentSkeleton>,
    pages: readonly IDocumentSkeletonPage[]
): boolean {
    const progress = typeof skeleton?.getLayoutProgress === 'function' ? skeleton.getLayoutProgress() : null;
    return (progress != null && !progress.complete && !progress.cancelled) ||
        pages.some((page) => page.isLayoutPlaceholder || page.isMaterializationPlaceholder);
}

function resolveHeaderFooterPage(
    snapshot: IDocumentData,
    skeleton: Nullable<DocumentSkeleton>,
    segmentId: string,
    editArea: DocumentEditArea.HEADER | DocumentEditArea.FOOTER,
    preferredPage: number
): { segmentPage: number; mounted: boolean } {
    const pages = typeof skeleton?.getSkeletonData === 'function' ? skeleton.getSkeletonData()?.pages : undefined;
    if (pages == null || pages.length === 0) {
        return { segmentPage: preferredPage, mounted: true };
    }

    const hasPreferredPage = preferredPage >= 0 && preferredPage < pages.length;

    // Fast path: preferred page already mounts the requested segment, so avoid scanning body dataStream or sections.
    if (hasPreferredPage) {
        const preferred = pages[preferredPage];
        const mountedId = editArea === DocumentEditArea.HEADER ? preferred?.headerId : preferred?.footerId;
        if (mountedId === segmentId) {
            return { segmentPage: preferredPage, mounted: true };
        }
    }

    // Fallback path: compute top-level section breaks and inherited section configs once to keep lookup O(N + P).
    const sections = snapshot.body ? getTopLevelSectionBreaks(snapshot.body) : [];
    const sectionConfigById = buildSectionHeaderFooterConfigMap(snapshot, sections);

    if (
        hasPreferredPage &&
        doesPageMatchHeaderFooter(snapshot, pages[preferredPage], preferredPage, segmentId, editArea, sectionConfigById)
    ) {
        return { segmentPage: preferredPage, mounted: true };
    }

    const mountedPageIndex = pages.findIndex((page, index) =>
        index !== preferredPage &&
        doesPageMatchHeaderFooter(snapshot, page, index, segmentId, editArea, sectionConfigById)
    );
    if (mountedPageIndex >= 0) {
        return { segmentPage: mountedPageIndex, mounted: true };
    }

    return { segmentPage: preferredPage, mounted: isSkeletonLayoutPending(skeleton, pages) };
}

/**
 * Resolves the target edit area, segment kind, segment id, and mounted page.
 *
 * `target.segmentId` tri-state contract (always coalesce with `??`, never `||`):
 * - `undefined` / `null`: keep `current.segmentId` (no cross-segment switch).
 * - `''`: explicitly target the main body (`DocumentEditArea.BODY`, `segmentPage: -1`).
 * - non-empty string: explicitly target that header, footer, or note segment (falling back to body if deleted, unmounted after layout completes, or in modern mode).
 */
// eslint-disable-next-line complexity -- cohesive segment-to-edit-area resolution across body, notes, and header/footer
export function resolveDocSegmentContext(
    snapshot: IDocumentData,
    skeleton: Nullable<DocumentSkeleton>,
    current: IDocSegmentContext,
    target?: IDocSegmentTarget
): IResolvedDocSegment {
    const candidateSegmentId = target?.segmentId ?? current.segmentId;
    if (!candidateSegmentId) {
        return {
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: false,
        };
    }

    const isSwitchingSegment = candidateSegmentId !== current.segmentId;
    if (snapshot.notes?.[candidateSegmentId]?.body != null) {
        let segmentPage = target?.segmentPage ?? (isSwitchingSegment ? -1 : current.segmentPage);
        if (target?.endOffset != null && typeof skeleton?.findNodePositionByCharIndex === 'function') {
            const position = skeleton.findNodePositionByCharIndex(target.endOffset, true, candidateSegmentId);
            if (position != null) {
                segmentPage = position.page;
            }
        }
        return {
            kind: DocSegmentKind.NOTE,
            editArea: DocumentEditArea.BODY,
            segmentId: candidateSegmentId,
            segmentPage,
            didFallbackToBody: false,
        };
    }

    const isHeader = snapshot.headers?.[candidateSegmentId]?.body != null;
    const isFooter = !isHeader && snapshot.footers?.[candidateSegmentId]?.body != null;
    if ((!isHeader && !isFooter) || snapshot.documentStyle?.documentFlavor === DocumentFlavor.MODERN) {
        return {
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        };
    }

    const editArea = isHeader ? DocumentEditArea.HEADER : DocumentEditArea.FOOTER;
    const kind = isHeader ? DocSegmentKind.HEADER : DocSegmentKind.FOOTER;
    const preferredPage = target?.segmentPage ?? (isSwitchingSegment ? -1 : current.segmentPage);
    const { segmentPage, mounted } = resolveHeaderFooterPage(snapshot, skeleton, candidateSegmentId, editArea, preferredPage);
    if (!mounted) {
        return {
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        };
    }

    return {
        kind,
        editArea,
        segmentId: candidateSegmentId,
        segmentPage,
        didFallbackToBody: false,
    };
}
