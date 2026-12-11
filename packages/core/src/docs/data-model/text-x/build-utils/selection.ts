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
import { DataStreamTreeTokenType } from '../../types';

export function makeSelection(startOffset: number, endOffset?: number): ITextRange {
    if (typeof endOffset === 'undefined') {
        return { startOffset, endOffset: startOffset, collapsed: true };
    }

    if (endOffset < startOffset) {
        throw new Error(`Cannot make a doc selection when endOffset ${endOffset} is less than startOffset ${startOffset}.`);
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

export function getParagraphsInRange(activeRange: ITextRange, paragraphs: IParagraph[], dataStream: string, paragraphRanges?: IParagraphRange[]) {
    return collectSelectedParagraphs(
        activeRange,
        paragraphRanges ?? paragraphs,
        dataStream,
        paragraphRanges != null,
        paragraphRanges == null && hasOrderedParagraphs(paragraphs)
    );
}

export function getParagraphsInRanges(ranges: readonly ITextRange[], paragraphs: IParagraph[], dataStream: string) {
    const results: IParagraphRange[] = [];
    const ordered = hasOrderedParagraphs(paragraphs);
    for (const range of ranges) {
        for (const paragraph of collectSelectedParagraphs(range, paragraphs, dataStream, false, ordered)) {
            results.push(paragraph);
        }
    }
    return results;
}

function hasOrderedParagraphs(paragraphs: IParagraph[]): boolean {
    // The document model normally stores paragraph marks in stream order.
    // The public helper also accepts arrays supplied directly by consumers.
    for (let index = 1; index < paragraphs.length; index++) {
        if (!(paragraphs[index - 1].startIndex < paragraphs[index].startIndex)) return false;
    }
    return true;
}

function collectSelectedParagraphs(
    range: ITextRange,
    paragraphs: IParagraph[],
    dataStream: string,
    alreadyTransformed: boolean,
    ordered: boolean
): IParagraphRange[] {
    const { startOffset, endOffset } = range;
    let first = 0;
    let limit = paragraphs.length;
    if (ordered && startOffset <= endOffset) {
        first = findParagraphAtOrAfter(paragraphs, startOffset);
        limit = Math.min(limit, findParagraphAtOrAfter(paragraphs, endOffset) + 1);
    }

    const results: IParagraphRange[] = [];
    let previousEnd = paragraphs[first - 1]?.startIndex ?? -1;
    for (let index = first; index < limit; index++) {
        const paragraph = paragraphs[index];
        const { startIndex } = paragraph;
        if ((startOffset > previousEnd && startOffset <= startIndex) ||
            (endOffset > previousEnd && endOffset <= startIndex) ||
            (startIndex >= startOffset && startIndex <= endOffset)) {
            results.push(alreadyTransformed ? paragraph as IParagraphRange : transformParagraph(paragraph, dataStream));
        }
        previousEnd = startIndex;
    }
    return results;
}

function findParagraphAtOrAfter(paragraphs: IParagraph[], offset: number): number {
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
