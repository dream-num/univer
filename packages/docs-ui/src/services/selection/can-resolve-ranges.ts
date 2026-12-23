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

import type {
    Documents,
    DocumentSkeleton,
    ISuccinctDocRangeParam,
    ITextSelectionStyle,
    Scene,
} from '@univerjs/engine-render';
import { DOC_RANGE_TYPE, RANGE_DIRECTION } from '@univerjs/core';
import {
    getRangeListFromCharIndex,
    getRectRangeFromCharIndex,
    getTextRangeFromCharIndex,
} from './selection-utils';
import { cursorConvertToTextRange } from './text-range';

/**
 * Preflights whether every range in a selection request can be materialized on the current skeleton
 * before mutating render segment state or clearing existing canvas selections.
 */
// eslint-disable-next-line max-lines-per-function, complexity -- cohesive preflight across collapsed, text, and rect ranges
export function canResolveDocRanges(
    ranges: ISuccinctDocRangeParam[],
    scene: Scene,
    document: Documents,
    docSkeleton: DocumentSkeleton,
    segmentId: string,
    segmentPage: number,
    defaultSelectionStyle: ITextSelectionStyle
): boolean {
    for (const range of ranges) {
        const { rangeType } = range;
        let { startOffset, endOffset } = range;
        if (rangeType !== DOC_RANGE_TYPE.RECT && range.direction === RANGE_DIRECTION.BACKWARD && startOffset < endOffset) {
            [startOffset, endOffset] = [endOffset, startOffset];
        }
        const rangeStyle = range.style ?? defaultSelectionStyle;

        if (rangeType !== DOC_RANGE_TYPE.RECT && startOffset === endOffset) {
            const textRange = cursorConvertToTextRange(
                scene,
                {
                    ...range,
                    segmentId,
                    segmentPage,
                    style: rangeStyle,
                },
                docSkeleton,
                document
            );
            if (textRange == null) {
                return false;
            }
            const resolved = textRange.startOffset != null && textRange.endOffset != null;
            textRange.dispose();
            if (!resolved) {
                return false;
            }
            continue;
        }

        if (rangeType === DOC_RANGE_TYPE.RECT) {
            const rectRange = getRectRangeFromCharIndex(
                startOffset,
                endOffset,
                scene,
                document,
                docSkeleton,
                rangeStyle,
                segmentId,
                segmentPage
            );
            if (rectRange == null) {
                return false;
            }
            rectRange.dispose();
            continue;
        }

        if (typeof docSkeleton?.findNodePositionByCharIndex === 'function') {
            const startPos = docSkeleton.findNodePositionByCharIndex(startOffset, true, segmentId, segmentPage);
            const endPos = docSkeleton.findNodePositionByCharIndex(endOffset, true, segmentId, segmentPage);
            if (startPos != null && endPos != null) {
                continue;
            }
        }

        let fallbackTextRange: ReturnType<typeof getTextRangeFromCharIndex> = null;
        try {
            fallbackTextRange = getTextRangeFromCharIndex(
                startOffset,
                endOffset,
                scene,
                document,
                docSkeleton,
                rangeStyle,
                segmentId,
                segmentPage
            );
        } catch {
            // Ranges spanning table boundaries or cells throw in single-range construction and fall back to split ranges.
            fallbackTextRange = null;
        }
        if (fallbackTextRange != null) {
            const resolved = fallbackTextRange.startOffset != null && fallbackTextRange.endOffset != null;
            fallbackTextRange.dispose();
            if (resolved) {
                continue;
            }
        }

        const fallbackList = getRangeListFromCharIndex(
            startOffset,
            endOffset,
            scene,
            document,
            docSkeleton,
            rangeStyle,
            segmentId,
            segmentPage
        );
        if (fallbackList != null) {
            const resolved = fallbackList.textRanges.length > 0 || fallbackList.rectRanges.length > 0;
            fallbackList.textRanges.forEach((item) => item.dispose());
            fallbackList.rectRanges.forEach((item) => item.dispose());
            if (resolved) {
                continue;
            }
        }

        return false;
    }

    return true;
}
