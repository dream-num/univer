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
import type { IDocumentBody } from '../../../../types/interfaces/i-document-data';
import type { TextXAction } from '../action-types';
import { TextXActionType } from '../action-types';
import { buildDocumentRevisionDecision, trackDocumentTextActions } from '../document-revision';
import { TextX } from '../text-x';
import { trackWordRunFormatting } from '../word-run-format';

const alice = { id: 'a', name: 'Alice' };
const bob = { id: 'b', name: 'Bob' };
const date = '2026-01-01T00:00:00Z';

function editSize(start: number, len: number, fs: number): TextXAction[] {
    return [
        { t: TextXActionType.RETAIN, len: start },
        { t: TextXActionType.RETAIN, len, body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { fs } }] } },
    ];
}

describe('Word character-format ownership', () => {
    it.each([
        { start: 0, len: 4, size: 18, first: 'reject', last: 'accept', expected: [18, 18, 18, 18] },
        { start: 1, len: 2, size: 18, first: 'accept', last: 'reject', expected: [12, 16, 16, 12] },
        { start: 1, len: 2, size: 12, first: 'accept', last: 'reject', expected: [12, 16, 16, 12] },
        { start: 0, len: 4, size: 12, first: 'accept', last: 'reject', expected: [16, 16, 16, 16] },
        { start: 0, len: 4, size: 12, first: 'reject', last: null, expected: [12, 12, 12, 12] },
    ] as const)('keeps size $size consistent after $first on $len characters', (sample) => {
        const { start, len, size, first, last, expected } = sample;
        const body: IDocumentBody = { dataStream: '交付周期\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        TextX.apply(body, trackDocumentTextActions(body, editSize(start, len, 16), alice, () => 'first', date));
        let index = 0;
        const edit = editSize(0, 4, size);
        const change = trackWordRunFormatting(body, edit, bob, date, () => `bob-${index++}`, new Set())!;
        const vote = buildDocumentRevisionDecision(body, 'first', first);
        const left = TextX.apply(structuredClone(body), vote);
        const right = TextX.apply(structuredClone(body), change);
        if (size === 12) expect(right.revisions).toBeUndefined();
        TextX.apply(left, TextX.transform(change, vote, 'right'));
        TextX.apply(right, TextX.transform(vote, change, 'left'));
        expect(left).toEqual(right);
        const pending = Object.entries(left.revisions ?? {});
        if (last) {
            expect(pending.length).toBeGreaterThan(0);
            for (const [id, revision] of pending) {
                expect(revision.author).toEqual(bob);
                TextX.apply(left, buildDocumentRevisionDecision(left, id, last));
            }
        }
        expect(left.revisions).toBeUndefined();
        const sizes = Array.from('交付周期', (_, i) => left.textRuns?.find((run) => run.st <= i && run.ed > i)?.ts?.fs);
        expect(sizes).toEqual(expected);
    });

    it.each(['accept', 'reject'] as const)('excludes a concurrent size %s from the next bold proposal', (decision) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        TextX.apply(body, trackDocumentTextActions(body, editSize(0, 4, 18), alice, () => 'size', date));
        const bold = trackWordRunFormatting(body, [{
            t: TextXActionType.RETAIN,
            len: 4,
            body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: { bl: 1 } }] },
        }], bob, date, () => 'bold', new Set())!;
        const vote = buildDocumentRevisionDecision(body, 'size', decision);
        const left = TextX.apply(structuredClone(body), vote);
        const right = TextX.apply(structuredClone(body), bold);
        TextX.apply(left, TextX.transform(bold, vote, 'right'));
        TextX.apply(right, TextX.transform(vote, bold, 'left'));
        expect(left).toEqual(right);
        expect(left.revisions?.bold).toMatchObject({ properties: [{ parent: 'ts', key: 'bl', after: 1 }] });
        TextX.apply(left, buildDocumentRevisionDecision(left, 'bold', 'reject'));
        expect(left.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: decision === 'accept' ? 18 : 12 } }]);
    });

    it.each(['accept', 'reject'] as const)('preserves both sides of a split run and the named style on %s', (decision) => {
        const body: IDocumentBody = { dataStream: 'A中文😀Z\r\n', textRuns: [{ st: 0, ed: 6, sId: 'Quote', ts: { fs: 12, it: 1 } }] };
        TextX.apply(body, trackDocumentTextActions(body, editSize(0, 6, 18), alice, () => 'first', date));
        const actions = trackWordRunFormatting(body, editSize(1, 4, 22), bob, date, () => 'second', new Set())!;
        TextX.apply(body, JSON.parse(JSON.stringify(actions)));
        expect(body.revisions).toMatchObject({
            first: { author: alice, spans: [{ start: 0, end: 1 }, { start: 5, end: 6 }] },
            second: { author: bob, spans: [{ start: 1, end: 5 }], properties: [{ parent: 'ts', key: 'fs', before: 12, after: 22 }] },
        });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'first', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'second', decision));
        const run = (st: number, ed: number, fs: number) => ({ st, ed, sId: 'Quote', ts: { fs, it: 1 } });
        expect(body.textRuns).toEqual(decision === 'accept' ? [run(0, 1, 12), run(1, 5, 22), run(5, 6, 12)] : [run(0, 6, 12)]);
        expect(body.revisions).toBeUndefined();
    });

    it.each([[0, 4], [1, 2]])('distinguishes a later size at %i from an earlier proposal after accepting a reset', (start, len) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        TextX.apply(body, trackDocumentTextActions(body, editSize(0, 4, 16), alice, () => 'first', date));
        TextX.apply(body, trackDocumentTextActions(body, editSize(0, 4, 12), bob, () => 'reset', date));
        TextX.apply(body, trackDocumentTextActions(body, editSize(start, len, 18), alice, () => 'last', date));
        const expected = structuredClone(body.textRuns);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'reset', 'accept'));
        const reopened: IDocumentBody = JSON.parse(JSON.stringify(body));
        for (const id of ['first', 'last']) {
            expect(reopened.revisions?.[id]).toBeDefined();
            TextX.apply(reopened, buildDocumentRevisionDecision(reopened, id, 'accept'));
        }
        expect(reopened.textRuns).toEqual(expected);
        expect(reopened.revisions).toBeUndefined();
    });

    it.each(['reply', 'deleted text'] as const)('retains an earlier proposal referenced by %s when another author changes the same run', (reference) => {
        const body: IDocumentBody = { dataStream: 'abc\r\n' };
        TextX.apply(body, trackDocumentTextActions(body, editSize(0, 3, 18), alice, () => 'first', date));
        const replies = new Set<string>();
        if (reference === 'reply') {
            replies.add('first');
        } else {
            TextX.apply(body, trackDocumentTextActions(body, [{ t: TextXActionType.RETAIN, len: 2 }, { t: TextXActionType.DELETE, len: 1 }], bob, () => 'deletion', date));
            expect(body.revisions?.deletion).toMatchObject({ sourceFormats: [{ revisionId: 'first' }] });
        }
        const edit = editSize(0, reference === 'reply' ? 3 : 2, 22);
        expect(trackWordRunFormatting(body, edit, bob, date, () => 'next', replies)).toBeUndefined();
        TextX.apply(body, trackDocumentTextActions(body, edit, bob, () => 'next', date));
        expect(body.revisions?.first).toMatchObject({ author: alice });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'next', 'reject'));
        if (reference === 'deleted text') TextX.apply(body, buildDocumentRevisionDecision(body, 'deletion', 'reject'));
        expect(body.dataStream).toBe('abc\r\n');
        expect(body.textRuns).toEqual([{ st: 0, ed: 3, ts: { fs: 18 } }]);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'first', 'reject'));
        expect(body.textRuns ?? []).toEqual([]);
    });
});
