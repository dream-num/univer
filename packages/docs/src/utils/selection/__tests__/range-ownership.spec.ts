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

import type { IDocSelectionInnerParam, ITextRangeWithStyle } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import {
    filterDocRangesBySegmentOwner,
    findActiveDocRangeIndex,
    normalizeMutationTextRanges,
} from '../range-ownership';

describe('selection range ownership', () => {
    it('picks the last explicit isActive range and otherwise defaults to the final range', () => {
        expect(findActiveDocRangeIndex([
            { isActive: true },
            { isActive: false },
        ])).toBe(0);
        expect(findActiveDocRangeIndex([
            { isActive: false },
            { isActive: false },
        ])).toBe(1);
    });

    it('keeps unlabeled ranges on the pre-switch owner during mixed-segment requests', () => {
        const mixed = [
            { startOffset: 1, endOffset: 1, segmentId: 'header-1', isActive: true },
            { startOffset: 5, endOffset: 5 },
        ];
        expect(filterDocRangesBySegmentOwner(mixed, 'header-1', '')).toEqual({
            ranges: [{ startOffset: 1, endOffset: 1, segmentId: 'header-1', isActive: true }],
            owners: ['header-1'],
            activeIndex: 0,
            primaryOwner: 'header-1',
        });

        const pureOmitted: Array<{ startOffset: number; endOffset: number; segmentId?: string; isActive?: boolean }> = [
            { startOffset: 1, endOffset: 1 },
            { startOffset: 3, endOffset: 3 },
        ];
        expect(filterDocRangesBySegmentOwner(pureOmitted, 'header-1', '')).toEqual({
            ranges: pureOmitted,
            owners: ['header-1', 'header-1'],
            activeIndex: 1,
            primaryOwner: 'header-1',
        });
    });

    it('preserves segmentPage only when staying on the same non-body segment', () => {
        const selectionInfo = {
            segmentId: 'header-1',
            segmentPage: 4,
            textRanges: [],
            rectRanges: [],
            isEditing: true,
        } as unknown as IDocSelectionInnerParam;

        const sameSegment = normalizeMutationTextRanges(
            [{ startOffset: 2, endOffset: 2, collapsed: true } as ITextRangeWithStyle],
            'header-1',
            selectionInfo
        );
        expect(sameSegment[0]).toMatchObject({ segmentId: 'header-1', segmentPage: 4, isActive: true });

        const switchedToBody = normalizeMutationTextRanges(
            [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: '' } as ITextRangeWithStyle],
            'header-1',
            selectionInfo
        );
        expect(switchedToBody[0]).toMatchObject({ segmentId: '', isActive: true });
        expect(switchedToBody[0].segmentPage).toBeUndefined();
    });
});
