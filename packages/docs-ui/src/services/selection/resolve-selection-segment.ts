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

import type { IDocumentData, Nullable } from '@univerjs/core';
import type { DocumentSkeleton, DocumentViewModel, IDocumentSkeletonPage, ISuccinctDocRangeParam } from '@univerjs/engine-render';
import { DocumentFlavor } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { findFirstCursorOffset } from '../../basics/selection';
import { getHeaderFooterTarget } from '../../utils/section-header-footer';

export interface ISelectionSegmentContext {
    segmentId: string;
    segmentPage: number;
}

export interface IResolvedSelectionSegment extends ISelectionSegmentContext {
    editArea: DocumentEditArea;
    /** True when the target or active header/footer no longer exists or has no mounted page. */
    didFallbackToBody: boolean;
}

export interface IPlannedSelectionRanges {
    resolved: IResolvedSelectionSegment;
    effectiveRanges: ISuccinctDocRangeParam[];
    activeIndex: number;
}

export function findActiveRangeIndex(ranges: ReadonlyArray<{ isActive?: boolean }>): number {
    for (let index = ranges.length - 1; index >= 0; index--) {
        if (ranges[index].isActive === true) {
            return index;
        }
    }
    return ranges.length - 1;
}

function doesPageMountHeaderFooter(
    page: IDocumentSkeletonPage | undefined,
    pageIndex: number,
    segmentId: string,
    editArea: DocumentEditArea.HEADER | DocumentEditArea.FOOTER,
    viewModel: Nullable<DocumentViewModel>
): boolean {
    if (page == null) {
        return false;
    }
    const mountedId = editArea === DocumentEditArea.HEADER ? page.headerId : page.footerId;
    if (mountedId === segmentId) {
        return true;
    }
    if (viewModel != null) {
        return getHeaderFooterTarget(viewModel, editArea, pageIndex, page).headerFooterId === segmentId;
    }
    return false;
}

function resolveHeaderFooterPage(
    skeleton: Nullable<DocumentSkeleton>,
    viewModel: Nullable<DocumentViewModel>,
    segmentId: string,
    editArea: DocumentEditArea.HEADER | DocumentEditArea.FOOTER,
    preferredPage: number
): { segmentPage: number; mounted: boolean } {
    const pages = typeof skeleton?.getSkeletonData === 'function' ? skeleton.getSkeletonData()?.pages : undefined;
    if (pages == null || pages.length === 0) {
        return { segmentPage: preferredPage, mounted: true };
    }

    if (
        preferredPage >= 0 &&
        preferredPage < pages.length &&
        doesPageMountHeaderFooter(pages[preferredPage], preferredPage, segmentId, editArea, viewModel)
    ) {
        return { segmentPage: preferredPage, mounted: true };
    }

    const mountedPageIndex = pages.findIndex((page, index) =>
        doesPageMountHeaderFooter(page, index, segmentId, editArea, viewModel)
    );
    if (mountedPageIndex >= 0) {
        return { segmentPage: mountedPageIndex, mounted: true };
    }

    const progress = typeof skeleton?.getLayoutProgress === 'function' ? skeleton.getLayoutProgress() : null;
    const isLayoutPending = (progress != null && !progress.complete && !progress.cancelled) ||
        pages.some((page) => page.isLayoutPlaceholder || page.isMaterializationPlaceholder);
    return { segmentPage: preferredPage, mounted: isLayoutPending };
}

/**
 * Resolves the target edit area, segment, and mounted page for a selection range.
 *
 * `targetRange.segmentId` tri-state contract (always coalesce with `??`, never `||`):
 * - `undefined` / `null`: keep `current.segmentId` (no cross-segment switch).
 * - `''`: explicitly target the main body (`DocumentEditArea.BODY`, `segmentPage: -1`).
 * - non-empty string: explicitly target that header, footer, or note segment (falling back to body if deleted, unmounted after layout completes, or in modern mode).
 */
// eslint-disable-next-line complexity -- cohesive segment-to-edit-area resolution across body, notes, and header/footer
export function resolveSelectionSegmentContext(
    snapshot: IDocumentData,
    skeleton: Nullable<DocumentSkeleton>,
    viewModel: Nullable<DocumentViewModel>,
    current: ISelectionSegmentContext,
    targetRange?: ISuccinctDocRangeParam
): IResolvedSelectionSegment {
    const candidateSegmentId = targetRange?.segmentId ?? current.segmentId;
    if (!candidateSegmentId) {
        return {
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: false,
        };
    }

    const isSwitchingSegment = candidateSegmentId !== current.segmentId;
    if (snapshot.notes?.[candidateSegmentId]?.body != null) {
        let segmentPage = targetRange?.segmentPage ?? (isSwitchingSegment ? -1 : current.segmentPage);
        if (targetRange != null && typeof skeleton?.findNodePositionByCharIndex === 'function') {
            const position = skeleton.findNodePositionByCharIndex(targetRange.endOffset, true, candidateSegmentId);
            if (position != null) {
                segmentPage = position.page;
            }
        }
        return {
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
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        };
    }

    const editArea = isHeader ? DocumentEditArea.HEADER : DocumentEditArea.FOOTER;
    const preferredPage = targetRange?.segmentPage ?? (isSwitchingSegment ? -1 : current.segmentPage);
    const { segmentPage, mounted } = resolveHeaderFooterPage(skeleton, viewModel, candidateSegmentId, editArea, preferredPage);
    if (!mounted) {
        return {
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        };
    }

    return {
        editArea,
        segmentId: candidateSegmentId,
        segmentPage,
        didFallbackToBody: false,
    };
}

export function planSelectionRanges(
    snapshot: IDocumentData,
    skeleton: Nullable<DocumentSkeleton>,
    viewModel: Nullable<DocumentViewModel>,
    current: ISelectionSegmentContext,
    ranges: ISuccinctDocRangeParam[]
): IPlannedSelectionRanges {
    const primaryIndex = findActiveRangeIndex(ranges);
    const primaryRange = ranges[primaryIndex];
    const resolved = resolveSelectionSegmentContext(snapshot, skeleton, viewModel, current, primaryRange);

    if (resolved.didFallbackToBody) {
        const fallbackOffset = findFirstCursorOffset(snapshot);
        return {
            resolved,
            effectiveRanges: [{
                startOffset: fallbackOffset,
                endOffset: fallbackOffset,
                segmentId: '',
                segmentPage: -1,
                isActive: true,
            }],
            activeIndex: 0,
        };
    }

    const hasExplicitSegment = ranges.some((range) => range.segmentId != null);
    if (!hasExplicitSegment) {
        return {
            resolved,
            effectiveRanges: ranges,
            activeIndex: primaryIndex,
        };
    }

    const effectiveRanges: ISuccinctDocRangeParam[] = [];
    let activeIndex = -1;
    for (let index = 0; index < ranges.length; index++) {
        const range = ranges[index];
        // Unlabeled ranges in a mixed request belong to the pre-switch context, never the new segment.
        const ownerSegmentId = range.segmentId ?? current.segmentId;
        if (ownerSegmentId === resolved.segmentId) {
            if (index === primaryIndex) {
                activeIndex = effectiveRanges.length;
            }
            effectiveRanges.push(range);
        }
    }

    if (activeIndex < 0 && effectiveRanges.length > 0) {
        activeIndex = effectiveRanges.length - 1;
    }

    return {
        resolved,
        effectiveRanges,
        activeIndex,
    };
}
