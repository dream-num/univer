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
import { DocumentFlavor } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import { DocSegmentKind } from '../../segment/segment';
import { planSelectionRanges } from '../plan-selection-ranges';

function createSnapshot(): IDocumentData {
    return {
        id: 'plan-selection-doc',
        body: { dataStream: 'Body\r\n' },
        headers: {
            'header-1': { headerId: 'header-1', body: { dataStream: 'H1\r\n' } },
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            defaultHeaderId: 'header-1',
        },
    };
}

function createSkeleton(): DocumentSkeleton {
    return {
        getSkeletonData: () => ({
            pages: [{ headerId: 'header-1', pageNumber: 1, pageNumberStart: 1 }],
        }),
        getLayoutProgress: () => ({ complete: true, cancelled: false }),
    } as unknown as DocumentSkeleton;
}

describe('planSelectionRanges', () => {
    it('returns empty effectiveRanges without fabricating a caret for empty requests', () => {
        const plan = planSelectionRanges(createSnapshot(), createSkeleton(), { segmentId: '', segmentPage: -1 }, []);
        expect(plan.effectiveRanges).toEqual([]);
        expect(plan.activeIndex).toBe(-1);
        expect(plan.resolved.kind).toBe(DocSegmentKind.BODY);
    });

    it('falls back to body at the caller-provided fallbackOffset when the target header is deleted', () => {
        const plan = planSelectionRanges(
            createSnapshot(),
            createSkeleton(),
            { segmentId: '', segmentPage: -1 },
            [{ startOffset: 2, endOffset: 2, segmentId: 'deleted-header', segmentPage: 0 }],
            4
        );
        expect(plan.resolved).toEqual({
            kind: DocSegmentKind.BODY,
            editArea: DocumentEditArea.BODY,
            segmentId: '',
            segmentPage: -1,
            didFallbackToBody: true,
        });
        expect(plan.effectiveRanges).toEqual([{
            startOffset: 4,
            endOffset: 4,
            segmentId: '',
            segmentPage: -1,
            isActive: true,
        }]);
        expect(plan.activeIndex).toBe(0);
    });

    it('filters mixed-segment ranges to the active range owner without leaking unlabeled body ranges', () => {
        const plan = planSelectionRanges(
            createSnapshot(),
            createSkeleton(),
            { segmentId: '', segmentPage: -1 },
            [
                { startOffset: 1, endOffset: 2, segmentId: 'header-1', segmentPage: 0, isActive: true },
                { startOffset: 3, endOffset: 4 },
            ]
        );
        expect(plan.resolved).toEqual({
            kind: DocSegmentKind.HEADER,
            editArea: DocumentEditArea.HEADER,
            segmentId: 'header-1',
            segmentPage: 0,
            didFallbackToBody: false,
        });
        expect(plan.effectiveRanges).toEqual([
            { startOffset: 1, endOffset: 2, segmentId: 'header-1', segmentPage: 0, isActive: true },
        ]);
        expect(plan.activeIndex).toBe(0);
    });
});
