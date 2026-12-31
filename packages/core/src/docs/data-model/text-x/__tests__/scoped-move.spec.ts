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
import { getDocumentReviewedText } from '../../revision-text';
import { buildDocumentRevisionDecision } from '../document-revision';
import { buildScopedMoveDecision } from '../scoped-move';
import { TextX } from '../text-x';

const mover = { name: 'Alice' };
const peer = { name: 'Bob' };

describe.each(['source-first', 'destination-first'] as const)('reviewing a %s Word move', (order) => {
    it.each(['accept', 'reject'] as const)('keeps peer edits reviewable after %s, undo and wire replay', (decision) => {
        const sourceFirst = order === 'source-first';
        const text = sourceFirst ? 'pOLD|甲😀乙q\r\n' : 'p甲😀乙|OLDq\r\n';
        const old = text.indexOf('OLD');
        const dest = text.indexOf('甲');
        const body: IDocumentBody = { dataStream: text, revisions: {
            from: { kind: 'delete', author: mover, moveId: 'm', at: { offset: old, bias: 'left' }, fragment: { dataStream: 'OLD' }, moveRange: { start: old, end: old + 3, children: ['obsolete'] } },
            to: { kind: 'insert', author: mover, moveId: 'm', spans: [{ start: dest, end: dest + 4 }], moveRange: { start: dest, end: dest + 4, children: ['added', 'hidden'] } },
            added: { kind: 'insert', author: peer, spans: [{ start: dest + 1, end: dest + 3 }] },
            hidden: { kind: 'delete', author: peer, at: { offset: dest + 3, bias: 'left' }, fragment: { dataStream: '删' } },
            obsolete: { kind: 'insert', author: mover, spans: [{ start: old + 1, end: old + 2 }] },
        } };
        const actions = buildScopedMoveDecision(body, ['from', 'to'], decision)!;
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(actions), body));
        const decided = TextX.apply(structuredClone(body), JSON.parse(JSON.stringify(actions)));
        const beforeBar = sourceFirst === (decision === 'reject');
        const expected = (word: string) => beforeBar ? `p${word}|q\r\n` : `p|${word}q\r\n`;
        expect(decided.dataStream).toBe(expected('甲😀乙'));
        const start = decided.dataStream.indexOf('甲');
        expect(decided.revisions).toEqual({
            added: { kind: 'insert', author: peer, spans: [{ start: start + 1, end: start + 3 }] },
            hidden: { kind: 'delete', author: peer, at: { offset: start + 3, bias: 'left' }, fragment: { dataStream: '删' } },
        });
        const restored = TextX.apply(structuredClone(decided), undo);
        expect(restored.dataStream).toBe(text);
        expect(restored.revisions).toEqual(body.revisions);
        for (const id of ['hidden', 'added']) TextX.apply(decided, buildDocumentRevisionDecision(decided, id, 'reject'));
        expect(decided.dataStream).toBe(expected('甲删乙'));
        expect(decided.revisions).toBeUndefined();
    });
});

describe.each(['source-first', 'destination-first'] as const)('reviewing a %s native move', (order) => {
    function movedParagraph(text = 'AC'): IDocumentBody {
        const sourceFirst = order === 'source-first';
        const dataStream = sourceFirst ? `D\r${text}\r\n` : `${text}\rD\r\n`;
        const offset = sourceFirst ? 0 : dataStream.length - 1;
        const start = dataStream.indexOf(text);
        const end = start + text.length;
        return {
            dataStream,
            paragraphs: [
                { startIndex: dataStream.indexOf('\r'), paragraphId: 'first' },
                { startIndex: dataStream.length - 2, paragraphId: 'last' },
            ],
            revisions: {
                from: { kind: 'delete', author: mover, moveId: 'm', order: 0, at: { offset, bias: 'left' }, fragment: { dataStream: 'ABC' } },
                mark: {
                    kind: 'deleteParagraphMark',
                    author: mover,
                    moveId: 'm',
                    order: 3,
                    at: { offset, bias: 'left' },
                    fragment: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: 'abc' }] },
                },
                to: { kind: 'insert', author: mover, moveId: 'm', spans: [{ start, end }] },
                end: { kind: 'insertParagraphMark', author: mover, moveId: 'm', spans: [{ start: end, end: end + 1 }] },
                hidden: {
                    kind: 'delete',
                    author: peer,
                    at: { offset: start + 1, bias: 'left' },
                    fragment: { dataStream: 'B' },
                    sourceSpans: [{ revisionId: 'to', start: 0, end: 1 }],
                },
            },
        };
    }

    function original(text: string): string {
        return order === 'source-first' ? `${text}\rD\r\n` : `D\r${text}\r\n`;
    }

    it('excludes live suggestions in reading order even when their IDs sort backwards', () => {
        const body = movedParagraph('ApqC');
        const revisions = body.revisions!;
        const start = body.dataStream.indexOf('A');
        revisions.to = {
            kind: 'insert',
            author: mover,
            moveId: 'm',
            spans: [{ start, end: start + 1 }, { start: start + 3, end: start + 4 }],
        };
        revisions.z = { kind: 'insert', author: peer, spans: [{ start: start + 1, end: start + 2 }] };
        revisions.a = { kind: 'insert', author: { name: 'Carol' }, spans: [{ start: start + 2, end: start + 3 }] };
        expect(getDocumentReviewedText(body, 'original')).toBe(original('ABC'));
    });

    it('keeps direct edits when a separate deletion hides only a peer suggestion', () => {
        const body = movedParagraph('AxBCy');
        const revisions = body.revisions!;
        const start = body.dataStream.indexOf('A');
        revisions.to = {
            kind: 'insert',
            author: mover,
            moveId: 'm',
            spans: [{ start, end: start + 1 }, { start: start + 2, end: start + 4 }],
        };
        revisions.added = { kind: 'insert', author: { name: 'Carol' }, spans: [] };
        revisions.hidden = {
            kind: 'delete',
            author: peer,
            at: { offset: start + 3, bias: 'left' },
            fragment: { dataStream: 'p' },
            sourceSpans: [{ revisionId: 'added', start: 0, end: 1 }],
        };
        expect(getDocumentReviewedText(body, 'original')).toBe(original('AxBCy'));
    });

    it('keeps a peer suggestion pending when another deletion releases the start of the move', () => {
        const body = movedParagraph('BC');
        const revisions = body.revisions!;
        const offset = body.dataStream.indexOf('B');
        revisions.first = {
            kind: 'delete',
            author: peer,
            order: 0,
            at: { offset, bias: 'left' },
            fragment: { dataStream: 'A' },
            sourceSpans: [{ revisionId: 'to', start: 0, end: 1 }],
        };
        revisions.added = { kind: 'insert', author: { name: 'Carol' }, spans: [] };
        const suggestion = { revisionId: 'added', start: 1, end: 2 };
        revisions.hidden = {
            kind: 'delete',
            author: peer,
            order: 1,
            at: { offset, bias: 'left' },
            fragment: { dataStream: 'xp' },
            sourceSpans: [suggestion],
        };
        TextX.apply(body, buildDocumentRevisionDecision(body, 'first', 'accept'));
        expect(body.revisions!.hidden).toMatchObject({
            sourceSpans: [{ revisionId: 'to', start: 0, end: 1 }, suggestion],
        });
        expect(getDocumentReviewedText(body, 'original')).toBe(original('xBC'));
        TextX.apply(body, buildScopedMoveDecision(body, ['from', 'mark', 'to', 'end'], 'reject')!);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'hidden', 'reject'));
        expect(body.dataStream).toBe(original('xpBC'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'added', 'reject'));
        expect(body.dataStream).toBe(original('xBC'));
        expect(body.revisions).toBeUndefined();
    });

    it.each(['accept', 'reject'] as const)('allows %s of peer text after restoring a mixed deletion', (decision) => {
        const body = movedParagraph();
        const revisions = body.revisions!;
        const held = revisions.hidden;
        if (held.kind !== 'delete') throw new Error('Expected a deletion');
        // After moving ABC, x was typed directly and p suggested. A single deletion covers xpB.
        revisions.added = { kind: 'insert', author: { name: 'Carol' }, spans: [] };
        const suggestion = { revisionId: 'added', start: 1, end: 2 };
        held.fragment = { dataStream: 'xpB' };
        held.sourceSpans = [suggestion, { revisionId: 'to', start: 2, end: 3 }];
        expect(getDocumentReviewedText(body, 'original')).toBe(original('AxBC'));
        const actions = buildScopedMoveDecision(body, ['end', 'to', 'mark', 'from'], 'reject')!;
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(actions), body));
        const decided = TextX.apply(structuredClone(body), JSON.parse(JSON.stringify(actions)));
        expect(decided.revisions!.hidden).toMatchObject({
            at: { offset: decided.dataStream.indexOf('C') },
            sourceSpans: [suggestion],
        });
        expect(TextX.apply(structuredClone(decided), undo).revisions).toEqual(revisions);
        TextX.apply(decided, buildDocumentRevisionDecision(decided, 'hidden', 'reject'));
        expect(decided.dataStream).toBe(original('AxpBC'));
        TextX.apply(decided, buildDocumentRevisionDecision(decided, 'added', decision));
        expect(decided.dataStream).toBe(original(decision === 'accept' ? 'AxpBC' : 'AxBC'));
        expect(decided.revisions).toBeUndefined();
    });

    it.each(['accept', 'reject'] as const)('can %s a peer deletion after rejection and wire replay', (decision) => {
        const sourceFirst = order === 'source-first';
        const body = movedParagraph();
        const actions = buildScopedMoveDecision(body, ['end', 'to', 'mark', 'from'], 'reject')!;
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(actions), body));
        const decided = TextX.apply(structuredClone(body), JSON.parse(JSON.stringify(actions)));
        expect(decided.dataStream).toBe(sourceFirst ? 'AC\rD\r\n' : 'D\rAC\r\n');
        expect(decided.paragraphs?.find((p) => p.paragraphId === 'abc')?.startIndex).toBe(sourceFirst ? 2 : 4);
        expect(decided.revisions!.hidden).toMatchObject({ author: peer, at: { offset: sourceFirst ? 1 : 3 } });
        expect(decided.revisions!.hidden).not.toHaveProperty('sourceSpans');
        expect(TextX.apply(structuredClone(decided), undo).revisions).toEqual(body.revisions);
        TextX.apply(decided, buildDocumentRevisionDecision(decided, 'hidden', decision));
        const word = decision === 'accept' ? 'AC' : 'ABC';
        expect(decided.dataStream).toBe(sourceFirst ? `${word}\rD\r\n` : `D\r${word}\r\n`);
        expect(decided.revisions).toBeUndefined();
    });
});
