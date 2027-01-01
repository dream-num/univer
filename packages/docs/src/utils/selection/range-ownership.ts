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

import type { Nullable } from '@univerjs/core';
import type { IDocSelectionInnerParam, ITextRangeWithStyle } from '@univerjs/engine-render';

export interface IFilteredSegmentRanges<T> {
    ranges: T[];
    owners: Array<string | undefined>;
    activeIndex: number;
    primaryOwner: string | undefined;
}

export function findActiveDocRangeIndex(ranges: ReadonlyArray<{ isActive?: boolean }>): number {
    for (let index = ranges.length - 1; index >= 0; index--) {
        if (ranges[index].isActive === true) {
            return index;
        }
    }
    return ranges.length - 1;
}

/**
 * Filters selection ranges to the active range's owning segment while preserving explicit `isActive`.
 *
 * Tri-state segment ownership:
 * - Pure omitted requests (no range specifies `segmentId`): every range inherits `fallbackOwner`.
 * - Mixed requests (at least one range specifies `segmentId`): unlabeled ranges retain `preSwitchOwner`
 *   so pre-switch body/header offsets never leak into the new target segment.
 */
export function filterDocRangesBySegmentOwner<T extends { segmentId?: Nullable<string>; isActive?: boolean }>(
    ranges: readonly T[],
    fallbackOwner: string | undefined,
    preSwitchOwner: string | undefined
): IFilteredSegmentRanges<T> {
    if (ranges.length === 0) {
        return {
            ranges: [],
            owners: [],
            activeIndex: -1,
            primaryOwner: fallbackOwner,
        };
    }

    const hasExplicitSegment = ranges.some((range) => range.segmentId != null);
    const primaryIndex = findActiveDocRangeIndex(ranges);
    const rawOwners = ranges.map((range) => (
        hasExplicitSegment
            ? (range.segmentId ?? preSwitchOwner)
            : fallbackOwner
    ));
    const primaryOwner = rawOwners[primaryIndex];

    if (!hasExplicitSegment) {
        return {
            ranges: [...ranges],
            owners: rawOwners,
            activeIndex: primaryIndex,
            primaryOwner,
        };
    }

    const keptRanges: T[] = [];
    const keptOwners: Array<string | undefined> = [];
    let activeIndex = -1;
    for (let index = 0; index < ranges.length; index++) {
        const owner = rawOwners[index];
        if (owner === primaryOwner) {
            if (index === primaryIndex) {
                activeIndex = keptRanges.length;
            }
            keptRanges.push(ranges[index]);
            keptOwners.push(owner);
        }
    }

    if (activeIndex < 0 && keptRanges.length > 0) {
        activeIndex = keptRanges.length - 1;
    }

    return {
        ranges: keptRanges,
        owners: keptOwners,
        activeIndex,
        primaryOwner,
    };
}

export function normalizeMutationTextRanges(
    textRanges: Nullable<ITextRangeWithStyle[]>,
    fallbackSegmentId: string | undefined,
    selectionInfo?: Nullable<IDocSelectionInnerParam>
): ITextRangeWithStyle[] {
    if (textRanges == null || textRanges.length === 0) {
        return [];
    }

    const { ranges, owners, activeIndex } = filterDocRangesBySegmentOwner(
        textRanges,
        fallbackSegmentId,
        selectionInfo?.segmentId
    );

    return ranges.map((range, index) => {
        const owner = owners[index];
        const resolvedSegmentPage = range.segmentPage ?? (
            owner && selectionInfo?.segmentId === owner && selectionInfo.segmentPage >= 0
                ? selectionInfo.segmentPage
                : undefined
        );
        return {
            ...range,
            ...(owner != null ? { segmentId: owner } : {}),
            ...(resolvedSegmentPage != null ? { segmentPage: resolvedSegmentPage } : {}),
            collapsed: range.startOffset === range.endOffset,
            isActive: index === activeIndex,
        };
    });
}
