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
import type { DocumentSkeleton, ISuccinctDocRangeParam } from '@univerjs/engine-render';
import type { IDocSegmentContext, IResolvedDocSegment } from '../segment/resolve-segment';
import { resolveDocSegmentContext } from '../segment/resolve-segment';
import { filterDocRangesBySegmentOwner, findActiveDocRangeIndex } from './range-ownership';

export interface IPlannedSelectionRanges {
    resolved: IResolvedDocSegment;
    effectiveRanges: ISuccinctDocRangeParam[];
    activeIndex: number;
}

export function planSelectionRanges(
    snapshot: IDocumentData,
    skeleton: Nullable<DocumentSkeleton>,
    current: IDocSegmentContext,
    ranges: ISuccinctDocRangeParam[],
    fallbackOffset = 0
): IPlannedSelectionRanges {
    if (ranges.length === 0) {
        return {
            resolved: resolveDocSegmentContext(snapshot, skeleton, current),
            effectiveRanges: [],
            activeIndex: -1,
        };
    }

    const primaryIndex = findActiveDocRangeIndex(ranges);
    const primaryRange = ranges[primaryIndex];
    const resolved = resolveDocSegmentContext(snapshot, skeleton, current, primaryRange);

    if (resolved.didFallbackToBody) {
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

    const filtered = filterDocRangesBySegmentOwner(ranges, resolved.segmentId, current.segmentId);
    return {
        resolved,
        effectiveRanges: filtered.ranges,
        activeIndex: filtered.activeIndex,
    };
}
