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

import type { IDocumentData } from '@univerjs/core';
import type { DocumentSkeleton, DocumentViewModel, IDocumentSkeletonPage } from '@univerjs/engine-render';
import { BooleanNumber, DocumentFlavor } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import { findActiveRangeIndex, planSelectionRanges, resolveSelectionSegmentContext } from '../resolve-selection-segment';

function createSnapshot(overrides?: Partial<IDocumentData>): IDocumentData {
    return {
        id: 'resolve-segment-doc',
        body: {
            dataStream: 'Body\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'p1' }],
            sectionBreaks: [{ startIndex: 5, sectionId: 's1' }],
        },
        headers: {
            'header-default': {
                headerId: 'header-default',
                body: { dataStream: 'Default\r\n', paragraphs: [{ startIndex: 7, paragraphId: 'hp1' }] },
            },
            'header-first': {
                headerId: 'header-first',
                body: { dataStream: 'First\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'hp2' }] },
            },
        },
        footers: {
            'footer-default': {
                footerId: 'footer-default',
                body: { dataStream: 'Foot\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'fp1' }] },
            },
        },
        notes: {
            'note-1': {
                type: 'footnote',
                noteId: 'note-1',
                body: { dataStream: 'Note\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'np1' }] },
            },
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            defaultHeaderId: 'header-default',
            firstPageHeaderId: 'header-first',
            defaultFooterId: 'footer-default',
        },
        ...overrides,
    };
}

function createSkeletonStub(options: {
    pages?: Array<Partial<IDocumentSkeletonPage>>;
    progress?: { complete: boolean; cancelled: boolean } | null;
    notePage?: number;
}) {
    const skeleton = {
        getSkeletonData: () => (options.pages ? { pages: options.pages } : null),
        getLayoutProgress: () => options.progress ?? null,
        findNodePositionByCharIndex: () => (options.notePage == null ? null : { page: options.notePage }),
    } as unknown as DocumentSkeleton;
    return skeleton;
}

function createViewModelStub(snapshot: IDocumentData): DocumentViewModel {
    return {
        getDataModel: () => ({ getSnapshot: () => snapshot }),
    } as unknown as DocumentViewModel;
}

describe('resolveSelectionSegmentContext', () => {
    it('switches cleanly to body, header, footer, and note segments with valid page resolution', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeletonStub({
            pages: [
                { headerId: 'header-default', footerId: 'footer-default', pageNumber: 1, pageNumberStart: 1 },
                { headerId: 'header-default', footerId: 'footer-default', pageNumber: 2, pageNumberStart: 1 },
            ],
            notePage: 1,
        });
        const viewModel = createViewModelStub(snapshot);

        expect(resolveSelectionSegmentContext(snapshot, skeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, {
            startOffset: 2,
            endOffset: 2,
            segmentId: '',
        })).toEqual({
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: false,
        });

        // Stale segmentPage (9) remaps to the first mounted page (0).
        expect(resolveSelectionSegmentContext(snapshot, skeleton, viewModel, { segmentId: '', segmentPage: -1 }, {
            startOffset: 1,
            endOffset: 1,
            segmentId: 'header-default',
            segmentPage: 9,
        })).toEqual({
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-default',
            segmentPage: 0,
            didFallbackToBody: false,
        });

        // Valid preferred segmentPage (1) is preserved.
        expect(resolveSelectionSegmentContext(snapshot, skeleton, viewModel, { segmentId: '', segmentPage: -1 }, {
            startOffset: 1,
            endOffset: 1,
            segmentId: 'footer-default',
            segmentPage: 1,
        })).toEqual({
            editArea: DocumentEditArea.FOOTER,
            segmentId: 'footer-default',
            segmentPage: 1,
            didFallbackToBody: false,
        });

        // Footnotes remain in BODY editArea while resolving the note's hosting page.
        expect(resolveSelectionSegmentContext(snapshot, skeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, {
            startOffset: 2,
            endOffset: 2,
            segmentId: 'note-1',
        })).toEqual({
            editArea: DocumentEditArea.BODY,
            segmentId: 'note-1',
            segmentPage: 1,
            didFallbackToBody: false,
        });
    });

    it('preserves the active segment when range.segmentId is omitted', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeletonStub({
            pages: [{ headerId: 'header-default', footerId: 'footer-default', pageNumber: 1, pageNumberStart: 1 }],
        });
        const viewModel = createViewModelStub(snapshot);

        expect(resolveSelectionSegmentContext(snapshot, skeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, {
            startOffset: 3,
            endOffset: 3,
        })).toEqual({
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-default',
            segmentPage: 0,
            didFallbackToBody: false,
        });
    });

    it('falls back to body when a header is deleted, in modern mode, or no longer mounted after layout completes', () => {
        const snapshot = createSnapshot({
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                useFirstPageHeaderFooter: BooleanNumber.TRUE,
                firstPageHeaderId: 'header-first',
                defaultHeaderId: 'header-default',
            },
        });
        const singlePageSkeleton = createSkeletonStub({
            pages: [{ headerId: 'header-first', pageNumber: 1, pageNumberStart: 1 }],
            progress: { complete: true, cancelled: false },
        });
        const viewModel = createViewModelStub(snapshot);

        // Deleted segment falls back immediately even if layout is in-flight.
        const inFlightSkeleton = createSkeletonStub({
            pages: [{ headerId: 'header-first', pageNumber: 1, pageNumberStart: 1 }],
            progress: { complete: false, cancelled: false },
        });
        expect(resolveSelectionSegmentContext(snapshot, inFlightSkeleton, viewModel, { segmentId: 'deleted-header', segmentPage: 0 }, {
            startOffset: 0,
            endOffset: 0,
        })).toEqual({
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });

        // Unmounted default header on a 1-page first-page-only document falls back when layout is complete.
        expect(resolveSelectionSegmentContext(snapshot, singlePageSkeleton, viewModel, { segmentId: 'header-default', segmentPage: 1 }, {
            startOffset: 2,
            endOffset: 2,
            segmentId: 'header-default',
            segmentPage: 1,
        })).toEqual({
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });

        // While layout is still in-flight (or pages are placeholders), keep the existing header pending.
        expect(resolveSelectionSegmentContext(snapshot, inFlightSkeleton, viewModel, { segmentId: 'header-default', segmentPage: 1 }, {
            startOffset: 2,
            endOffset: 2,
            segmentId: 'header-default',
            segmentPage: 1,
        })).toEqual({
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-default',
            segmentPage: 1,
            didFallbackToBody: false,
        });

        // Modern mode does not allow header/footer editing.
        const modernSnapshot = createSnapshot({
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, defaultHeaderId: 'header-default' },
        });
        expect(resolveSelectionSegmentContext(modernSnapshot, singlePageSkeleton, createViewModelStub(modernSnapshot), { segmentId: '', segmentPage: -1 }, {
            startOffset: 0,
            endOffset: 0,
            segmentId: 'header-default',
            segmentPage: 0,
        })).toEqual({
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });
    });

    it('recognizes a newly created header from snapshot references before stale skeleton pages recalculate', () => {
        const snapshot = createSnapshot();
        const staleSkeleton = createSkeletonStub({
            pages: [{ headerId: '', pageNumber: 1, pageNumberStart: 1 }],
            progress: null,
        });
        const viewModel = createViewModelStub(snapshot);

        expect(resolveSelectionSegmentContext(snapshot, staleSkeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, {
            startOffset: 0,
            endOffset: 0,
            segmentId: 'header-default',
            segmentPage: 0,
        })).toEqual({
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-default',
            segmentPage: 0,
            didFallbackToBody: false,
        });
    });

    it('filters mixed-segment ranges by pre-switch ownership and preserves explicit isActive selection', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeletonStub({
            pages: [{ headerId: 'header-default', footerId: 'footer-default', pageNumber: 1, pageNumberStart: 1 }],
        });
        const viewModel = createViewModelStub(snapshot);

        // Current segment is Body (''): omitted range belongs to Body and must NOT be projected into header-default.
        const bodyToHeader = planSelectionRanges(snapshot, skeleton, viewModel, { segmentId: '', segmentPage: -1 }, [
            { startOffset: 4, endOffset: 4 },
            { startOffset: 1, endOffset: 2, segmentId: 'header-default', isActive: true },
            { startOffset: 0, endOffset: 1, segmentId: 'header-default' },
        ]);
        expect(bodyToHeader.resolved).toEqual({
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-default',
            segmentPage: 0,
            didFallbackToBody: false,
        });
        expect(bodyToHeader.effectiveRanges).toEqual([
            { startOffset: 1, endOffset: 2, segmentId: 'header-default', isActive: true },
            { startOffset: 0, endOffset: 1, segmentId: 'header-default' },
        ]);
        expect(bodyToHeader.activeIndex).toBe(0);

        // Reverse: current segment is header-default, explicit '' active range switches to Body and filters header ranges.
        const headerToBody = planSelectionRanges(snapshot, skeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, [
            { startOffset: 2, endOffset: 3 },
            { startOffset: 0, endOffset: 2, segmentId: '', isActive: true },
        ]);
        expect(headerToBody.resolved.editArea).toBe(DocumentEditArea.BODY);
        expect(headerToBody.effectiveRanges).toEqual([
            { startOffset: 0, endOffset: 2, segmentId: '', isActive: true },
        ]);
        expect(headerToBody.activeIndex).toBe(0);

        // Same-segment multi-selection with no explicit isActive preserves all ranges and defaults activeIndex to last.
        const sameSegment = planSelectionRanges(snapshot, skeleton, viewModel, { segmentId: 'header-default', segmentPage: 0 }, [
            { startOffset: 0, endOffset: 1 },
            { startOffset: 2, endOffset: 3 },
        ]);
        expect(sameSegment.effectiveRanges).toHaveLength(2);
        expect(sameSegment.activeIndex).toBe(1);
        expect(findActiveRangeIndex([{ isActive: true }, { isActive: false }])).toBe(0);
    });
});
