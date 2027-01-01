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
import type { DocumentSkeleton } from '@univerjs/engine-render';
import { BooleanNumber, DocumentFlavor } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { describe, expect, it, vi } from 'vitest';
import * as sectionsModule from '../../sections';
import { resolveDocSegmentContext } from '../resolve-segment';
import { DocSegmentKind } from '../segment';

function createSnapshot(overrides: Partial<IDocumentData> = {}): IDocumentData {
    return {
        id: 'resolve-segment-doc',
        body: {
            dataStream: 'Body\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'body-p' }],
            sectionBreaks: [{ startIndex: 5, sectionId: 'sec-1' }],
        },
        headers: {
            'header-1': { headerId: 'header-1', body: { dataStream: 'H1\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'h1-p' }] } },
            'header-2': { headerId: 'header-2', body: { dataStream: 'H2\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'h2-p' }] } },
        },
        footers: {
            'footer-1': { footerId: 'footer-1', body: { dataStream: 'F1\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'f1-p' }] } },
        },
        notes: {
            'note-1': { noteId: 'note-1', type: 'footnote', body: { dataStream: 'N1\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'n1-p' }] } },
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            defaultHeaderId: 'header-1',
            defaultFooterId: 'footer-1',
        },
        ...overrides,
    };
}

function createSkeleton(pages: Array<Record<string, unknown>>, options?: { complete?: boolean }): DocumentSkeleton {
    return {
        getSkeletonData: () => ({ pages }),
        getLayoutProgress: () => (options?.complete === false ? { complete: false, cancelled: false } : { complete: true, cancelled: false }),
        findNodePositionByCharIndex: (_offset: number, _isBack: boolean, segmentId: string) => (
            segmentId === 'note-1' ? { page: 2 } : null
        ),
    } as unknown as DocumentSkeleton;
}

describe('resolveDocSegmentContext', () => {
    it('enforces the tri-state segmentId contract (undefined keeps current, empty string targets body, non-empty targets segment)', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeleton([{ headerId: 'header-1', footerId: 'footer-1', pageNumber: 1, pageNumberStart: 1 }]);

        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: 'header-1', segmentPage: 0 }, { segmentId: undefined })).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-1',
            segmentPage: 0,
            didFallbackToBody: false,
        });
        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: 'header-1', segmentPage: 0 }, { segmentId: '' })).toEqual({
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: false,
        });
        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'footer-1', segmentPage: 0 })).toEqual({
            kind: DocSegmentKind.FOOTER,
            editArea: DocumentEditArea.FOOTER,
            segmentId: 'footer-1',
            segmentPage: 0,
            didFallbackToBody: false,
        });
    });

    it('preserves mounted preferred page and falls back to the first mounted page only when needed', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeleton([
            { headerId: 'header-1', pageNumber: 1, pageNumberStart: 1 },
            { headerId: 'header-1', pageNumber: 2, pageNumberStart: 1 },
            { headerId: 'header-2', pageNumber: 3, pageNumberStart: 1 },
        ]);

        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-1', segmentPage: 1 })).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-1',
            segmentPage: 1,
            didFallbackToBody: false,
        });
        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-2', segmentPage: 0 })).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-2',
            segmentPage: 2,
            didFallbackToBody: false,
        });
    });

    it('distinguishes incomplete layout from genuinely unmounted headers and modern flavor fallback', () => {
        const snapshot = createSnapshot();
        const pendingSkeleton = createSkeleton(
            [{ headerId: 'header-1', isLayoutPlaceholder: true, pageNumber: 1, pageNumberStart: 1 }],
            { complete: false }
        );
        const settledSkeleton = createSkeleton(
            [{ headerId: 'header-1', pageNumber: 1, pageNumberStart: 1 }],
            { complete: true }
        );

        expect(resolveDocSegmentContext(snapshot, pendingSkeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-2', segmentPage: 3 })).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-2',
            segmentPage: 3,
            didFallbackToBody: false,
        });
        expect(resolveDocSegmentContext(snapshot, settledSkeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-2', segmentPage: 3 })).toEqual({
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });

        const modernSnapshot = createSnapshot({
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, defaultHeaderId: 'header-1' },
        });
        expect(resolveDocSegmentContext(modernSnapshot, settledSkeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-1', segmentPage: 0 })).toEqual({
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });
    });

    it('resolves note segments as NOTE kind inside the BODY edit area with note page lookup', () => {
        const snapshot = createSnapshot();
        const skeleton = createSkeleton([{ pageNumber: 1, pageNumberStart: 1 }]);

        expect(resolveDocSegmentContext(snapshot, skeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'note-1', endOffset: 1 })).toEqual({
            kind: DocSegmentKind.NOTE,
            editArea: DocumentEditArea.BODY,
            segmentId: 'note-1',
            segmentPage: 2,
            didFallbackToBody: false,
        });
    });

    it('computes top-level section breaks only once across a multi-page header lookup', () => {
        const snapshot = createSnapshot({
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                defaultHeaderId: 'header-1',
                evenPageHeaderId: 'header-2',
                evenAndOddHeaders: BooleanNumber.TRUE,
            },
        });
        const skeleton = createSkeleton([
            { headerId: '', sectionId: 'sec-1', pageNumber: 1, pageNumberStart: 1 },
            { headerId: '', sectionId: 'sec-1', pageNumber: 3, pageNumberStart: 1 },
            { headerId: '', sectionId: 'sec-1', pageNumber: 5, pageNumberStart: 1 },
            { headerId: '', sectionId: 'sec-1', pageNumber: 2, pageNumberStart: 1 },
        ]);
        const spy = vi.spyOn(sectionsModule, 'getTopLevelSectionBreaks');

        const resolved = resolveDocSegmentContext(snapshot, skeleton, { segmentId: '', segmentPage: -1 }, { segmentId: 'header-2', segmentPage: 0 });
        expect(resolved).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-2',
            segmentPage: 3,
            didFallbackToBody: false,
        });
        expect(spy).toHaveBeenCalledTimes(1);
        spy.mockRestore();
    });

    it('takes the zero-scan fast path when preferredPage already mounts the requested header (F4)', () => {
        const sectionCount = 128;
        const dataStream = `${'\r\n'.repeat(sectionCount)}`;
        let dataStreamReads = 0;
        const body = {
            paragraphs: Array.from({ length: sectionCount }, (_, i) => ({ startIndex: i * 2, paragraphId: `p-${i}` })),
            sectionBreaks: Array.from({ length: sectionCount }, (_, i) => ({ startIndex: i * 2 + 1, sectionId: `sec-${i}` })),
        } as NonNullable<IDocumentData['body']>;
        Object.defineProperty(body, 'dataStream', {
            get() {
                dataStreamReads += 1;
                return dataStream;
            },
            enumerable: true,
            configurable: true,
        });

        let sectionIdReads = 0;
        const pages = Array.from({ length: sectionCount }, (_, i) => {
            const page: Record<string, unknown> = {
                headerId: 'header-1',
                pageNumber: i + 1,
                pageNumberStart: 1,
            };
            Object.defineProperty(page, 'sectionId', {
                get() {
                    sectionIdReads += 1;
                    return `sec-${i}`;
                },
                enumerable: true,
                configurable: true,
            });
            return page;
        });

        const snapshot = createSnapshot({ body });
        const skeleton = createSkeleton(pages);

        const resolved = resolveDocSegmentContext(
            snapshot,
            skeleton,
            { segmentId: '', segmentPage: -1 },
            { segmentId: 'header-1', segmentPage: 64 }
        );
        expect(resolved).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-1',
            segmentPage: 64,
            didFallbackToBody: false,
        });
        expect(dataStreamReads).toBe(0);
        expect(sectionIdReads).toBe(0);
    });

    it('resolves unmounted header pages in linear O(N + P) section lookups while preserving inheritance and first-match semantics (D1)', () => {
        const measureFallback = (pageCount: number) => {
            let sectionIdReads = 0;
            const sectionBreaks = Array.from({ length: pageCount }, (_, i) => {
                const section: Record<string, unknown> = {
                    startIndex: i * 2 + 1,
                    ...(i === pageCount - 1 ? { defaultHeaderId: 'header-2' } : {}),
                };
                Object.defineProperty(section, 'sectionId', {
                    get() {
                        sectionIdReads += 1;
                        return `sec-${i}`;
                    },
                    enumerable: true,
                    configurable: true,
                });
                return section;
            });
            const snapshot = createSnapshot({
                body: {
                    dataStream: '\r\n'.repeat(pageCount),
                    paragraphs: Array.from({ length: pageCount }, (_, i) => ({ startIndex: i * 2, paragraphId: `p-${i}` })),
                    sectionBreaks: sectionBreaks as never,
                },
            });
            const pages = Array.from({ length: pageCount }, (_, i) => {
                const page: Record<string, unknown> = {
                    headerId: '',
                    pageNumber: i + 1,
                    pageNumberStart: 1,
                };
                Object.defineProperty(page, 'sectionId', {
                    get() {
                        sectionIdReads += 1;
                        return `sec-${i}`;
                    },
                    enumerable: true,
                    configurable: true,
                });
                return page;
            });
            const skeleton = createSkeleton(pages);
            const resolved = resolveDocSegmentContext(
                snapshot,
                skeleton,
                { segmentId: '', segmentPage: -1 },
                { segmentId: 'header-2', segmentPage: 0 }
            );
            return { resolved, sectionIdReads };
        };

        const run64 = measureFallback(64);
        const run128 = measureFallback(128);
        expect(run64.resolved).toMatchObject({ segmentId: 'header-2', segmentPage: 63, didFallbackToBody: false });
        expect(run128.resolved).toMatchObject({ segmentId: 'header-2', segmentPage: 127, didFallbackToBody: false });
        // Linear growth (~2x when page/section count doubles) instead of quadratic O(P * S).
        expect(run128.sectionIdReads).toBeLessThanOrEqual(run64.sectionIdReads * 2.2);
        expect(run128.sectionIdReads).toBeLessThan(512);

        // Duplicate sectionId keeps findIndex first-match semantics and section inheritance from section 0.
        const dupSnapshot = createSnapshot({
            body: {
                dataStream: '\r\n\r\n',
                paragraphs: [{ startIndex: 0, paragraphId: 'p0' }, { startIndex: 2, paragraphId: 'p1' }],
                sectionBreaks: [
                    { startIndex: 1, sectionId: 'dup-sec', defaultHeaderId: 'header-1' },
                    { startIndex: 3, sectionId: 'dup-sec', defaultHeaderId: 'header-2' },
                ],
            },
        });
        const dupSkeleton = createSkeleton([
            { headerId: '', sectionId: 'dup-sec', pageNumber: 1, pageNumberStart: 1 },
        ]);
        expect(resolveDocSegmentContext(
            dupSnapshot,
            dupSkeleton,
            { segmentId: '', segmentPage: -1 },
            { segmentId: 'header-1', segmentPage: 0 }
        )).toMatchObject({ segmentId: 'header-1', segmentPage: 0, didFallbackToBody: false });
        expect(resolveDocSegmentContext(
            dupSnapshot,
            dupSkeleton,
            { segmentId: '', segmentPage: -1 },
            { segmentId: 'header-2', segmentPage: 0 }
        )).toMatchObject({ segmentId: '', segmentPage: -1, didFallbackToBody: true });
    });
});
