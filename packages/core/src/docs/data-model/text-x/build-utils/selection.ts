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

import type { ITextRange } from '../../../../sheets/typedef';
import type { IParagraph, IParagraphRange } from '../../../../types/interfaces';
import { UniverError, UniverErrorCode } from '../../../../common/univer-error';
import { DataStreamTreeTokenType } from '../../types';

export function makeSelection(startOffset: number, endOffset?: number): ITextRange {
    if (typeof endOffset === 'undefined') {
        return { startOffset, endOffset: startOffset, collapsed: true };
    }

    if (endOffset < startOffset) {
        throw new UniverError(
            UniverErrorCode.INVALID_RANGE,
            `Cannot make a doc selection when endOffset ${endOffset} is less than startOffset ${startOffset}.`
        );
    }

    return { startOffset, endOffset, collapsed: startOffset === endOffset };
}

export function normalizeSelection(selection: ITextRange): ITextRange {
    const { startOffset, endOffset, collapsed } = selection;
    const start = Math.min(startOffset, endOffset);
    const end = Math.max(startOffset, endOffset);

    return {
        startOffset: start,
        endOffset: end,
        collapsed,
    };
}

export function isSegmentIntersects(start: number, end: number, start2: number, end2: number) {
    return Math.max(start, start2) <= Math.min(end, end2);
}

export function getParagraphsInRange(
    activeRange: ITextRange,
    paragraphs: IParagraph[],
    dataStream: string,
    paragraphRanges?: IParagraphRange[]
): IParagraphRange[] {
    const results: IParagraphRange[] = [];
    if (paragraphRanges != null) {
        scanMatchingParagraphIndices(activeRange, paragraphRanges, 0, paragraphRanges.length, (index) => {
            results.push(paragraphRanges[index]);
        });
        return results;
    }

    scanMatchingParagraphIndices(activeRange, paragraphs, 0, paragraphs.length, (index) => {
        results.push(transformParagraph(paragraphs[index], dataStream));
    });
    return results;
}

export function getParagraphsInRanges(
    ranges: readonly ITextRange[],
    paragraphs: IParagraph[],
    dataStream: string
): IParagraphRange[] {
    if (ranges.length === 0 || paragraphs.length === 0) {
        return [];
    }
    if (ranges.length === 1) {
        return getParagraphsInRange(ranges[0], paragraphs, dataStream);
    }

    const results: IParagraphRange[] = [];
    const ordered = hasOrderedParagraphs(paragraphs);
    const transformedByIndex = new Map<number, IParagraphRange>();
    for (const range of ranges) {
        let first = 0;
        let limit = paragraphs.length;
        if (ordered && range.startOffset <= range.endOffset) {
            first = findParagraphAtOrAfter(paragraphs, range.startOffset);
            limit = Math.min(limit, findParagraphAtOrAfter(paragraphs, range.endOffset) + 1);
        }
        scanMatchingParagraphIndices(range, paragraphs, first, limit, (index) => {
            let transformed = transformedByIndex.get(index);
            if (transformed == null) {
                transformed = transformParagraph(paragraphs[index], dataStream);
                transformedByIndex.set(index, transformed);
            }
            results.push(transformed);
        });
    }
    return results;
}

function hasOrderedParagraphs(paragraphs: readonly Pick<IParagraph, 'startIndex'>[]): boolean {
    // The document model normally stores paragraph marks in stream order.
    // The public helper also accepts arrays supplied directly by consumers.
    for (let index = 1; index < paragraphs.length; index++) {
        if (!(paragraphs[index - 1].startIndex < paragraphs[index].startIndex)) return false;
    }
    return true;
}

function scanMatchingParagraphIndices(
    range: ITextRange,
    paragraphs: readonly Pick<IParagraph, 'startIndex'>[],
    first: number,
    limit: number,
    onMatch: (index: number) => void
): void {
    const { startOffset, endOffset } = range;
    let previousEnd = paragraphs[first - 1]?.startIndex ?? -1;
    for (let index = first; index < limit; index++) {
        const { startIndex } = paragraphs[index];
        if ((startOffset > previousEnd && startOffset <= startIndex) ||
            (endOffset > previousEnd && endOffset <= startIndex) ||
            (startIndex >= startOffset && startIndex <= endOffset)) {
            onMatch(index);
        }
        previousEnd = startIndex;
    }
}

function findParagraphAtOrAfter(paragraphs: readonly Pick<IParagraph, 'startIndex'>[], offset: number): number {
    let low = 0;
    let high = paragraphs.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (paragraphs[middle].startIndex < offset) low = middle + 1;
        else high = middle;
    }
    return low;
}

const NOT_PARAGRAPH_TOKENS: string[] = [
    DataStreamTreeTokenType.PARAGRAPH,
    DataStreamTreeTokenType.TABLE_START,
    DataStreamTreeTokenType.TABLE_END,
    DataStreamTreeTokenType.TABLE_ROW_START,
    DataStreamTreeTokenType.TABLE_CELL_START,
    DataStreamTreeTokenType.TABLE_CELL_END,

];
function transformParagraph(paragraph: IParagraph, dataStream: string): IParagraphRange {
    let index = paragraph.startIndex - 1;
    while (index >= 0 && !NOT_PARAGRAPH_TOKENS.includes(dataStream[index])) {
        index--;
    }
    return {
        ...paragraph,
        paragraphStart: index + 1,
        paragraphEnd: paragraph.startIndex,
    };
}

export function transformParagraphs(paragraphs: IParagraph[], dataStream: string): IParagraphRange[] {
    return paragraphs.map((paragraph) => transformParagraph(paragraph, dataStream));
}
