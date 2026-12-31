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
import type { IDocumentBody } from '../../../types/interfaces/i-document-data';
import {
    getDocumentMoveRejectionBody,
    getDocumentReviewedText,
    getDocumentReviewTextRuns,
} from '../revision-text';

describe('original text of a move', () => {
    it('keeps an untracked selection at its own offsets and projects the gap once for the full story', () => {
        const author = { name: 'Alice' };
        const body: IDocumentBody = {
            dataStream: 'D\rAxBC\r\n',
            revisions: {
                from: { kind: 'delete', author, moveId: 'm', at: { offset: 0, bias: 'left' }, fragment: { dataStream: 'ABC' } },
                to: { kind: 'insert', author, moveId: 'm', spans: [{ start: 2, end: 3 }, { start: 4, end: 6 }] },
            },
        };
        for (const [start, end, expected] of [[3, 4, 'x'], [2, 6, 'x'], [0, 8, 'AxBCD\r\r\n']] as const) {
            expect(getDocumentReviewedText(body, 'original', start, end)).toBe(expected);
            const runs = getDocumentReviewTextRuns(body, 'original', start, end);
            expect(runs.map((run) => run.text).join('')).toBe(expected);
        }
    });

    it.each([false, true])('separates adjacent deletions from a split move, tracked gap: %s', (tracked) => {
        const author = { name: 'Alice' };
        const anchor = { offset: 2, bias: 'left' } as const;
        const body: IDocumentBody = {
            dataStream: 'D\rBxC\r\n',
            revisions: {
                from: {
                    kind: 'delete',
                    author,
                    moveId: 'm',
                    at: { offset: 0, bias: 'left' },
                    fragment: { dataStream: 'ABC' },
                },
                to: { kind: 'insert', author, moveId: 'm', spans: [{ start: 2, end: 3 }, { start: 4, end: 5 }] },
                outside: { kind: 'delete', author, at: anchor, order: 0, fragment: { dataStream: 'Z' } },
                held: {
                    kind: 'delete',
                    author,
                    at: anchor,
                    order: 1,
                    fragment: { dataStream: 'A' },
                    sourceSpans: [{ revisionId: 'to', start: 0, end: 1 }],
                },
            },
        };
        if (tracked) {
            body.revisions!.gap = { kind: 'insert', author, spans: [{ start: 3, end: 4 }] };
        }
        const before = structuredClone(body);
        expect(getDocumentReviewedText(body, 'original')).toBe(tracked ? 'ABCD\rZ\r\n' : 'ABxCD\rZ\r\n');
        expect(getDocumentReviewedText(body, 'original', 3, 4)).toBe(tracked ? '' : 'x');
        expect(body).toEqual(before);
    });

    it.each([true, false])('projects the final mark outside an imported move (insertion pending %s)', (pending) => {
        const author = { name: 'Alice' };
        const at = { offset: 0, bias: 'left' } as const;
        const body: IDocumentBody = {
            dataStream: 'Z\rBC\r\n',
            revisions: {
                from: { kind: 'delete', author, moveId: 'm', at, fragment: { dataStream: 'ABC' }, order: 0 },
                oldMark: { kind: 'deleteParagraphMark', author, moveId: 'm', at, fragment: { dataStream: '\r' }, order: 1 },
                to: { kind: 'insert', author, moveId: 'm', moveStart: 2, spans: [{ start: 2, end: 4 }] },
                newMark: { kind: 'insertParagraphMark', author, moveId: 'm', spans: [{ start: 4, end: 5 }] },
                outside: {
                    kind: 'delete',
                    author,
                    at: { offset: 2, bias: 'left' },
                    fragment: { dataStream: 'u' },
                    ...(pending && { sourceSpans: [{ revisionId: 'peer', start: 0, end: 1 }] }),
                },
            },
        };
        if (pending) body.revisions!.peer = { kind: 'insert', author: { name: 'Bob' }, spans: [] };
        Object.values(body.revisions!).forEach((item, order) => {
            item.source = { part: 'word/document.xml', id: String(order), order };
        });
        expect(getDocumentReviewedText(body, 'original')).toBe(pending ? 'BC\rZ\r\n' : 'BC\rZ\ru\r\n');
        expect(getDocumentReviewedText(body, 'current')).toBe('Z\rBC\r\n');
    });

    it('visits scattered deletion records a bounded number of times per Original read', () => {
        const author = { name: 'Alice' };
        const count = 256;
        const text = `${'XY'.repeat(count)}X`;
        const revisions: NonNullable<IDocumentBody['revisions']> = {
            from: {
                kind: 'delete',
                author,
                moveId: 'm',
                at: { offset: 0, bias: 'left' },
                fragment: { dataStream: text },
            },
            to: { kind: 'insert', author, moveId: 'm', spans: [{ start: 2, end: 3 + count }] },
        };
        let reads = 0;
        for (let i = 0; i < count; i++) {
            revisions[`held${i}`] = {
                get kind() {
                    reads++;
                    return 'delete' as const;
                },
                author: { name: 'Bob' },
                at: { offset: 3 + i, bias: 'left' },
                fragment: { dataStream: 'Y' },
                sourceSpans: [{ revisionId: 'to', start: 0, end: 1 }],
            };
        }
        const body = { dataStream: `D\r${'X'.repeat(count + 1)}\r\n`, revisions };
        expect(getDocumentReviewedText(body, 'original')).toBe(`${text}D\r\r\n`);
        // Count accesses instead of relying on wall time or the speed of a CI runner.
        expect(reads).toBeLessThan(32 * count);
    });

    it('indexes peer insertions once across moved paragraphs', () => {
        const author = { name: 'Alice' };
        const revisions: NonNullable<IDocumentBody['revisions']> = {};
        const count = 128;
        let reads = 0;
        const body: IDocumentBody = {
            dataStream: `D\r${'Ax\r'.repeat(count)}Q\r\n`,
            revisions,
        };
        for (let i = 0; i < count; i++) {
            const start = i * 3 + 2;
            const spans = [{ start: start + 1, end: start + 2 }];
            revisions[`peer${i}`] = {
                kind: 'insert',
                author: { name: 'Bob' },
                get spans() {
                    reads++;
                    return spans;
                },
            };
            const source = { author, moveId: 'm', at: { offset: 0, bias: 'left' } } as const;
            revisions[`from${i}`] = { ...source, order: start, kind: 'delete', fragment: { dataStream: 'A' } };
            revisions[`mark${i}`] = {
                ...source,
                order: start + 1,
                kind: 'deleteParagraphMark',
                fragment: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: `original${i}` }] },
            };
            revisions[`to${i}`] = { author, moveId: 'm', kind: 'insert', spans: [{ start, end: start + 1 }] };
            revisions[`end${i}`] = { author, moveId: 'm', kind: 'insertParagraphMark', spans: [{ start: start + 2, end: start + 3 }] };
        }
        expect(getDocumentReviewedText(body, 'original')).toBe(`${'A\r'.repeat(count)}D\rQ\r\n`);
        expect(reads).toBeLessThan(count * 16);
    });

    it('reads unchanged moved text without slicing rich content and indexes runs for rich projection', () => {
        const author = { name: 'Alice' };
        const revisions: NonNullable<IDocumentBody['revisions']> = {};
        const count = 128;
        let reads = 0;
        const body: IDocumentBody = {
            dataStream: `D\r${'A\r'.repeat(count)}\n`,
            revisions,
            paragraphs: [{ startIndex: 1, paragraphId: 'p' }],
            textRuns: [],
        };
        for (let i = 0; i < count; i++) {
            const start = i * 2 + 2;
            body.paragraphs!.push({ startIndex: start + 1, paragraphId: `p${i}` });
            body.textRuns!.push({
                st: start,
                get ed() {
                    reads++;
                    return start + 1;
                },
                ts: { bl: 1 },
            });
            const source = { author, moveId: 'm', at: { offset: 0, bias: 'left' } } as const;
            revisions[`from${i}`] = { ...source, order: start, kind: 'delete', fragment: { dataStream: 'A' } };
            revisions[`mark${i}`] = {
                ...source,
                order: start + 1,
                kind: 'deleteParagraphMark',
                fragment: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: `original${i}` }] },
            };
            revisions[`to${i}`] = { author, moveId: 'm', kind: 'insert', spans: [{ start, end: start + 1 }] };
            revisions[`end${i}`] = { author, moveId: 'm', kind: 'insertParagraphMark', spans: [{ start: start + 1, end: start + 2 }] };
        }
        expect(getDocumentReviewedText(body, 'original', 1, 2)).toBe('\r');
        expect(getDocumentReviewedText(body, 'original')).toBe(`${'A\r'.repeat(count)}D\r\n`);
        expect(reads).toBe(0);
        const restored = getDocumentMoveRejectionBody(body);
        expect(restored.revisions!.from127).toMatchObject({ fragment: { textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] } });
        expect(reads).toBeLessThan(count * 16);
    });
});
