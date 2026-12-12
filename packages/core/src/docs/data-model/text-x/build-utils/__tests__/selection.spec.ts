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

import { describe, expect, it } from 'vitest';
import type { ITextRange } from '../../../../../sheets/typedef';
import type { IParagraph, IParagraphRange } from '../../../../../types/interfaces';
import { DataStreamTreeTokenType } from '../../../types';
import { getParagraphsInRange, getParagraphsInRanges, makeSelection, normalizeSelection, transformParagraphs } from '../selection';

describe('makeSelection', () => {
    it('should create a collapsed selection when only startOffset is provided', () => {
        const startOffset = 5;
        const expected: ITextRange = { startOffset, endOffset: startOffset, collapsed: true };
        const result = makeSelection(startOffset);
        expect(result).toEqual(expected);
    });

    it('should create a selection with startOffset and endOffset when both are provided', () => {
        const startOffset = 5;
        const endOffset = 10;
        const expected: ITextRange = { startOffset, endOffset, collapsed: false };
        const result = makeSelection(startOffset, endOffset);
        expect(result).toEqual(expected);
    });

    it('should create a collapsed selection when startOffset equals endOffset', () => {
        const startOffset = 5;
        const endOffset = 5;
        const expected: ITextRange = { startOffset, endOffset, collapsed: true };
        const result = makeSelection(startOffset, endOffset);
        expect(result).toEqual(expected);
    });

    it('should throw an error when endOffset is less than startOffset', () => {
        const startOffset = 10;
        const endOffset = 5;
        expect(() => makeSelection(startOffset, endOffset)).toThrow(
            `Cannot make a doc selection when endOffset ${endOffset} is less than startOffset ${startOffset}.`
        );
    });
});

describe('normalizeSelection', () => {
    it('should normalize selection with startOffset less than endOffset', () => {
        const selection: ITextRange = { startOffset: 5, endOffset: 10, collapsed: false };
        const expected: ITextRange = { startOffset: 5, endOffset: 10, collapsed: false };
        const result = normalizeSelection(selection);
        expect(result).toEqual(expected);
    });

    it('should normalize selection with startOffset greater than endOffset', () => {
        const selection: ITextRange = { startOffset: 10, endOffset: 5, collapsed: false };
        const expected: ITextRange = { startOffset: 5, endOffset: 10, collapsed: false };
        const result = normalizeSelection(selection);
        expect(result).toEqual(expected);
    });

    it('should normalize selection with startOffset equal to endOffset', () => {
        const selection: ITextRange = { startOffset: 5, endOffset: 5, collapsed: true };
        const expected: ITextRange = { startOffset: 5, endOffset: 5, collapsed: true };
        const result = normalizeSelection(selection);
        expect(result).toEqual(expected);
    });

    it('should retain the collapsed property', () => {
        const selection: ITextRange = { startOffset: 10, endOffset: 5, collapsed: true };
        const expected: ITextRange = { startOffset: 5, endOffset: 10, collapsed: true };
        const result = normalizeSelection(selection);
        expect(result).toEqual(expected);
    });
});

describe('paragraphs intersecting selections', () => {
    it('preserves endpoint and multi-range semantics on a long body', () => {
        const text = 'One line of a larger document\r';
        const count = 10000;
        const stream = text.repeat(count);
        const paragraphs = Array.from({ length: count }, (_, index) => ({
            startIndex: (index + 1) * text.length - 1,
            paragraphId: String(index),
        }));
        const all = transformParagraphs(paragraphs, stream);
        const boundary = paragraphs[400].startIndex;
        const ranges = [
            makeSelection(boundary),
            makeSelection(boundary + 1, boundary + 3 * text.length),
            normalizeSelection({ startOffset: boundary, endOffset: boundary - 2, collapsed: false }),
        ];
        expect(getParagraphsInRanges(ranges, paragraphs, stream)).toEqual([
            all[400],
            ...all.slice(401, 404),
            all[400],
        ]);
        const reversed = { startOffset: paragraphs[450].startIndex, endOffset: boundary, collapsed: false };
        expect(getParagraphsInRange(reversed, paragraphs, stream)).toEqual([all[400], all[450]]);
    });

    it('reuses one transformed paragraph per source index across repeated ranges hitting the same long paragraph', () => {
        const longStream = `${'a'.repeat(50_000)}\r`;
        const paragraphs: IParagraph[] = [{ startIndex: 50_000, paragraphId: 'long' }];
        const ranges = Array.from({ length: 200 }, (_, i) => makeSelection(i * 100));

        const hits = getParagraphsInRanges(ranges, paragraphs, longStream);
        expect(hits).toHaveLength(200);
        expect(hits[0]).toEqual({
            startIndex: 50_000,
            paragraphId: 'long',
            paragraphStart: 0,
            paragraphEnd: 50_000,
        });
        expect(new Set(hits).size).toBe(1);
    });

    it('honors explicit precomputed paragraphRanges (including empty arrays) without falling back to raw paragraphs', () => {
        const raw: IParagraph[] = [{ startIndex: 5, paragraphId: 'raw' }];
        const precomputed: IParagraphRange[] = [
            { startIndex: 5, paragraphId: 'custom', paragraphStart: 2, paragraphEnd: 5 },
        ];

        expect(getParagraphsInRange(makeSelection(3), raw, 'hello\r', [])).toEqual([]);
        const matched = getParagraphsInRange(makeSelection(3), raw, 'hello\r', precomputed);
        expect(matched).toHaveLength(1);
        expect(matched[0]).toBe(precomputed[0]);
    });

    it('matches baseline behavior on out-of-bounds, unordered, duplicate startIndex, and table-delimited paragraphs', () => {
        const cellStart = DataStreamTreeTokenType.TABLE_CELL_START;
        const cellEnd = DataStreamTreeTokenType.TABLE_CELL_END;
        const stream = `ab\r${cellStart}cd\r${cellEnd}ef\r`;
        const orderedParagraphs: IParagraph[] = [
            { startIndex: 2, paragraphId: 'p0' },
            { startIndex: 6, paragraphId: 'p1' },
            { startIndex: 10, paragraphId: 'p2' },
        ];

        expect(getParagraphsInRange(makeSelection(-5, -1), orderedParagraphs, stream)).toEqual([]);
        expect(getParagraphsInRange(makeSelection(11, 20), orderedParagraphs, stream)).toEqual([]);
        expect(getParagraphsInRange(makeSelection(5), orderedParagraphs, stream)).toEqual([{
            startIndex: 6,
            paragraphId: 'p1',
            paragraphStart: 4,
            paragraphEnd: 6,
        }]);
        expect(getParagraphsInRange(makeSelection(9), orderedParagraphs, stream)).toEqual([{
            startIndex: 10,
            paragraphId: 'p2',
            paragraphStart: 8,
            paragraphEnd: 10,
        }]);

        // Unordered and duplicate startIndex arrays must preserve distinct source items.
        const nonStrictParagraphs: IParagraph[] = [
            { startIndex: 6, paragraphId: 'later-first' },
            { startIndex: 2, paragraphId: 'earlier-second' },
            { startIndex: 6, paragraphId: 'dup-first' },
            { startIndex: 6, paragraphId: 'dup-second' },
        ];
        const baselineReference = (ranges: ITextRange[], source: IParagraph[]) => {
            const full = transformParagraphs(source, stream);
            const expected: IParagraphRange[] = [];
            for (const range of ranges) {
                let start = -1;
                for (const paragraph of full) {
                    const { startIndex } = paragraph;
                    if (
                        (range.startOffset > start && range.startOffset <= startIndex) ||
                        (range.endOffset > start && range.endOffset <= startIndex) ||
                        (startIndex >= range.startOffset && startIndex <= range.endOffset)
                    ) {
                        expected.push(paragraph);
                    }
                    start = startIndex;
                }
            }
            return expected;
        };
        const testRanges: ITextRange[] = [
            makeSelection(2),
            makeSelection(6),
            makeSelection(1, 6),
            { startOffset: 6, endOffset: 2, collapsed: false },
        ];
        expect(getParagraphsInRanges(testRanges, nonStrictParagraphs, stream)).toEqual(
            baselineReference(testRanges, nonStrictParagraphs)
        );
    });
});
