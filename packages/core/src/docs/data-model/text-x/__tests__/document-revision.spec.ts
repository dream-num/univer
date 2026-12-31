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

import { describe, expect, it, vi } from 'vitest';
import type { IDocumentBody, IDocumentData } from '../../../../types/interfaces/i-document-data';
import type { TextXAction } from '../action-types';
import { CustomRangeType, DocumentBlockRangeType } from '../../../../types/interfaces/i-document-data';
import { JSONX } from '../../json-x/json-x';
import {
    getDocumentReviewDecisionDependencies,
    getDocumentReviewedText,
    getDocumentTrackedChangeLocations,
    getDocumentTrackedChangesById,
    hasDocumentReviewData,
} from '../../revision-text';
import { TextXActionType } from '../action-types';
import { RESTORE_INSERTED_PARAGRAPH_IDS } from '../apply-utils/common';
import {
    buildDocumentRevisionDecision,
    deletesDocumentRevisionText,
    trackDocumentTextActions,
} from '../document-revision';
import { captureDocumentRevisionAnchors } from '../revision-update';
import { TextX } from '../text-x';

function insert(at: number, text: string): TextXAction[] {
    return [{ t: TextXActionType.RETAIN, len: at }, { t: TextXActionType.INSERT, len: text.length, body: { dataStream: text } }];
}
function remove(at: number, length: number): TextXAction[] {
    return [{ t: TextXActionType.RETAIN, len: at }, { t: TextXActionType.DELETE, len: length }];
}
function track(body: IDocumentBody, changes: TextXAction[], id: string): TextXAction[] {
    let i = 0;
    return trackDocumentTextActions(body, changes, { id, name: id }, () => id + (++i), '2026-01-01T00:00:00Z');
}
function snapshot(body: IDocumentBody): IDocumentData {
    return { id: 'review', documentStyle: {}, body: structuredClone(body) };
}
function converge(body: IDocumentBody, alice: TextXAction[], bob: TextXAction[], priority: 'left' | 'right'): IDocumentBody {
    const jsonx = JSONX.getInstance();
    const a = jsonx.editOp(alice);
    const b = jsonx.editOp(bob);
    const right = JSONX.transform(b, a, priority === 'left' ? 'right' : 'left');
    const left = JSONX.transform(a, b, priority);
    const aa = JSONX.apply(snapshot(body), a) as unknown as IDocumentData;
    const bb = JSONX.apply(snapshot(body), b) as unknown as IDocumentData;
    const afterA = (JSONX.apply(aa, right ?? null) ?? aa) as IDocumentData;
    const afterB = (JSONX.apply(bb, left ?? null) ?? bb) as IDocumentData;
    expect(afterA.body).toEqual(afterB.body);
    return afterA.body!;
}

describe('tracked document text', () => {
    it.each([
        [DocumentBlockRangeType.CODE, 'language', 'python'],
        [DocumentBlockRangeType.CALLOUT, 'backgroundColor', '#ffeeaa'],
    ] as const)('reviews %s settings independently of peer text and restores inherited settings', (blockType, key, value) => {
        const body: IDocumentBody = {
            dataStream: '\x10abc\x11',
            blockRanges: [{ blockType, blockId: 'block', startIndex: 0, endIndex: 4 }],
        };
        const edit = [{ t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', blockSettings: [{ startIndex: 0, key, value }] } }] satisfies TextXAction[];
        const setting = track(body, edit, 'alice');
        const text = track(body, insert(2, '中'), 'bob');
        const pending = converge(body, setting, text, 'left');
        expect(pending.blockSettings).toEqual([{ startIndex: 0, key, value }]);
        expect(pending.revisions?.alice1).toMatchObject({ target: 'blockSetting', properties: [{ key, after: value }] });
        for (const decision of ['accept', 'reject'] as const) {
            const reviewed = TextX.apply(structuredClone(pending), buildDocumentRevisionDecision(pending, 'alice1', decision));
            expect(reviewed.blockSettings).toEqual(decision === 'accept' ? pending.blockSettings : undefined);
            expect(reviewed.dataStream).toBe('\x10a中bc\x11');
            expect(Object.keys(reviewed.revisions ?? {})).toEqual(['bob1']);
        }
        const amber = TextX.apply(structuredClone(body), setting);
        const blue = track(amber, [{ ...edit[0], body: { dataStream: '', blockSettings: [{ startIndex: 0, key, value: 'new' }] } }], 'charlie');
        const combined = TextX.apply(amber, blue);
        const first = TextX.apply(structuredClone(combined), buildDocumentRevisionDecision(combined, 'alice1', 'reject'));
        expect(first.blockSettings?.[0].value).toBe('new');
        const last = TextX.apply(structuredClone(first), buildDocumentRevisionDecision(first, 'charlie1', 'reject'));
        expect(last.blockSettings).toBeUndefined();
    });

    it('restores a pending setting in a deleted block without changing the adjacent block', () => {
        const body: IDocumentBody = {
            dataStream: '\x10a\x11\x10b\x11\r\n',
            blockRanges: [
                { blockId: 'first', blockType: DocumentBlockRangeType.CODE, startIndex: 0, endIndex: 2 },
                { blockId: 'second', blockType: DocumentBlockRangeType.CODE, startIndex: 3, endIndex: 5 },
            ],
            blockSettings: [{ startIndex: 3, key: 'language', value: 'typescript' }],
        };
        const formatted = TextX.apply(structuredClone(body), track(body, [{
            t: TextXActionType.RETAIN,
            len: 1,
            body: { dataStream: '', blockSettings: [{ startIndex: 0, key: 'language', value: 'json' }] },
        }], 'alice'));
        const deleted = TextX.apply(structuredClone(formatted), track(formatted, remove(0, 3), 'bob'));
        expect(deleted.blockSettings).toEqual([{ startIndex: 0, key: 'language', value: 'typescript' }]);
        const rejectedSetting = TextX.apply(structuredClone(deleted), buildDocumentRevisionDecision(deleted, 'alice1', 'reject'));
        const restored = TextX.apply(structuredClone(rejectedSetting), buildDocumentRevisionDecision(rejectedSetting, 'bob1', 'reject'));
        expect(restored.blockSettings).toEqual(body.blockSettings);
        expect(restored.dataStream).toBe(body.dataStream);
    });
    it.each(['left', 'right'] as const)('preserves the other language proposal for either concurrent write order (%s)', (priority) => {
        const body: IDocumentBody = {
            dataStream: '\x10abc\x11',
            blockRanges: [{ blockType: DocumentBlockRangeType.CODE, blockId: 'block', startIndex: 0, endIndex: 4 }],
        };
        const change = (author: string, value: string) => track(body, [{
            t: TextXActionType.RETAIN,
            len: 1,
            body: { dataStream: '', blockSettings: [{ startIndex: 0, key: 'language', value }] },
        }], author);
        const pending = converge(body, change('alice', 'json'), change('bob', 'python'), priority);
        for (const [id, mine, otherId, theirs] of [['alice1', 'json', 'bob1', 'python'], ['bob1', 'python', 'alice1', 'json']]) {
            for (const first of ['accept', 'reject'] as const) {
                const next = TextX.apply(structuredClone(pending), buildDocumentRevisionDecision(pending, id, first));
                expect(next.blockSettings?.[0].value).toBe(theirs);
                for (const last of ['accept', 'reject'] as const) {
                    const decided = TextX.apply(structuredClone(next), buildDocumentRevisionDecision(next, otherId, last));
                    const initial = first === 'accept' ? mine : undefined;
                    expect(decided.blockSettings?.[0].value).toBe(last === 'accept' ? theirs : initial);
                }
            }
        }
    });
    it('restores a replaced paragraph mark without sharing its identity with the replacement', () => {
        const body: IDocumentBody = {
            dataStream: 'AB\rCD\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'para_first' }, { startIndex: 5, paragraphId: 'para_last' }],
        };
        const replace = track(body, [...split(1, 'para_new'), { t: TextXActionType.DELETE, len: 3 }], 'alice');
        const pending = TextX.apply(body, replace);
        const mark = Object.keys(pending.revisions!).find((id) => pending.revisions![id].kind === 'deleteParagraphMark')!;
        const reject = buildDocumentRevisionDecision(pending, mark, 'reject');
        const restored = TextX.apply(structuredClone(pending), JSON.parse(JSON.stringify(reject)));
        expect(restored.dataStream).toBe('A\r\rD\r\n');
        const ids = restored.paragraphs!.map((p) => p.paragraphId);
        expect(new Set(ids).size).toBe(3);
        expect([ids[0], ids[2]]).toEqual(['para_first', 'para_last']);
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(reject), pending));
        const undone = TextX.apply(structuredClone(restored), undo);
        expect(undone.dataStream).toBe(pending.dataStream);
        expect(undone.paragraphs).toEqual(pending.paragraphs);
        expect(undone.revisions).toEqual(pending.revisions);
        const redo = TextX.invert(undo);
        const replayed = TextX.apply(undone, JSON.parse(JSON.stringify(redo)));
        expect(replayed.paragraphs).toEqual(restored.paragraphs);
        expect(replayed.revisions).toEqual(restored.revisions);
    });

    it('restores the same paragraph identities on independent replays of a rejected paragraph deletion', () => {
        const pending: IDocumentBody = {
            dataStream: 'AB\rC\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'para_source' }, { startIndex: 4, paragraphId: 'para_source_restored_1' }],
            revisions: {
                mark: { kind: 'deleteParagraphMark', author: { name: 'Alice' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: 'para_source' }] } },
            },
        };
        const actions = buildDocumentRevisionDecision(pending, 'mark', 'reject');
        const restored = TextX.apply(structuredClone(pending), structuredClone(actions));
        // The wire operation retains explicit paragraph identities. The local
        // undo marker may be absent after composition or a network round trip.
        for (const action of actions) {
            if (action.t === TextXActionType.INSERT) Reflect.deleteProperty(action.body, RESTORE_INSERTED_PARAGRAPH_IDS);
        }
        expect(TextX.apply(structuredClone(pending), actions)).toEqual(restored);
        expect(restored.dataStream).toBe('A\rB\rC\r\n');
        const ids = restored.paragraphs!.map((paragraph) => paragraph.paragraphId);
        expect(new Set(ids).size).toBe(3);
        expect([ids[0], ids[2]]).toEqual(['para_source', 'para_source_restored_1']);
    });

    it.each(['left', 'right'] as const)('keeps text inserted inside a concurrent deletion independently reviewable (%s)', (priority) => {
        const base = { dataStream: '01234567\r\n' };
        const deleted = track(base, remove(1, 5), 'A');
        const input = track(base, insert(3, '乙🙂'), 'B');
        const pending = converge(base, deleted, input, priority);
        expect(pending.dataStream).toBe('0乙🙂67\r\n');
        expect(getDocumentReviewedText(pending, 'original')).toBe(base.dataStream);
        for (const keepInput of [true, false]) {
            for (const keepDeletion of [true, false]) {
                const body = structuredClone(pending);
                for (const [id, revision] of Object.entries(pending.revisions!)) {
                    const accept = revision.author.id === 'B' ? keepInput : keepDeletion;
                    TextX.apply(body, buildDocumentRevisionDecision(body, id, accept ? 'accept' : 'reject'));
                }
                const text = `0${keepDeletion ? '' : '12'}${keepInput ? '乙🙂' : ''}${keepDeletion ? '' : '345'}67\r\n`;
                expect(body.dataStream).toBe(text);
                expect(body.revisions).toBeUndefined();
            }
        }
    });

    it.each(['left', 'right'] as const)('keeps a peer input inside a moved word in both delivery orders (%s)', (priority) => {
        const body = { dataStream: 'abcd xyz\r\n' };
        let id = 0;
        const move = trackDocumentTextActions(body, [
            ...remove(0, 4),
            ...insert(4, 'abcd'),
        ], { id: 'A', name: 'A' }, () => `A${++id}`, '2026-01-01T00:00:00Z', true);
        const peer = track(body, [{ t: TextXActionType.RETAIN, len: 2 }, { t: TextXActionType.INSERT, len: 3, body: { dataStream: '乙🙂', customRanges: [], customDecorations: [], textRuns: [] } }], 'B');
        const result = converge(body, move, peer, priority);
        expect(result.dataStream).toBe(' xyzab乙🙂cd\r\n');
        expect(getDocumentReviewedText(result, 'original')).toBe(body.dataStream);
        expect(result.revisions?.B1).toMatchObject({ kind: 'insert', author: { id: 'B' }, spans: [{ start: 6, end: 9 }] });
        const serial = TextX.apply(structuredClone(body), move);
        TextX.apply(serial, track(serial, insert(6, '乙🙂'), 'B'));
        expect(result).toEqual(serial);
        const projectedMove = TextX.transform(move, peer, priority);
        const undo = TextX.invert(TextX.makeInvertible(peer, body));
        const opposite = priority === 'left' ? 'right' : 'left';
        const relocatedUndo = TextX.transform(undo, projectedMove, opposite);
        const movedOnly = TextX.apply(structuredClone(result), relocatedUndo);
        expect(movedOnly).toEqual(TextX.apply(structuredClone(body), move));
        const bareMove = TextX.transform(projectedMove, undo, priority);
        expect(TextX.apply(structuredClone(body), bareMove)).toEqual(movedOnly);
        expect(TextX.apply(movedOnly, TextX.transform(peer, bareMove, opposite))).toEqual(result);
    });

    it('recognizes pending and archived review data without a format marker', () => {
        const body: IDocumentBody = { dataStream: 'A', revisions: {
            insertion: { kind: 'insert', author: { name: 'Reviewer' }, spans: [{ start: 0, end: 1 }] },
        } };
        expect(hasDocumentReviewData({ body: { dataStream: 'A', revisions: {} }, review: { decisions: {}, replies: {} } })).toBe(false);
        expect(hasDocumentReviewData({ body })).toBe(true);
        expect(hasDocumentReviewData({ headers: { h: { headerId: 'h', body } } })).toBe(true);
        expect(hasDocumentReviewData({ review: { decisions: { d: { result: 'accepted', author: { name: 'A' } } } } })).toBe(true);
    });

    it.each([0, 2, 4])('restores paragraph identity and current formatting when rejecting a split at %s', (at) => {
        const body: IDocumentBody = { dataStream: 'abcd\r\n', paragraphs: [{ startIndex: 4, paragraphId: 'para_original' }] };
        const change: TextXAction = { t: TextXActionType.INSERT, len: 1, body: {
            dataStream: '\r',
            paragraphs: [{ startIndex: 0, paragraphId: 'para_added' }],
        } };
        TextX.apply(body, track(body, [{ t: TextXActionType.RETAIN, len: at }, change], 'A'));
        expect(body.paragraphs).toHaveLength(2);
        body.paragraphs![1].paragraphStyle = { headingId: 'later' };
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe('abcd\r\n');
        expect(body.paragraphs).toEqual([{ startIndex: 4, paragraphId: 'para_original', paragraphStyle: { headingId: 'later' } }]);
    });

    function split(at: number, paragraphId: string): TextXAction[] {
        const paragraphs = [{ startIndex: 0, paragraphId }];
        return [
            { t: TextXActionType.RETAIN, len: at },
            { t: TextXActionType.INSERT, len: 1, body: { dataStream: '\r', paragraphs } },
        ];
    }

    it.each([
        [2, 'left'],
        [2, 'right'],
        [4, 'left'],
        [4, 'right'],
    ] as const)('preserves paragraph identities after concurrent breaks at 2 and %i with %s priority', (at, priority) => {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'para_root' }],
        };
        const alice = track(body, split(2, 'para_alice'), 'alice');
        const bob = track(body, split(at, 'para_bob'), 'bob');
        const merged = converge(body, alice, bob, priority);
        // The server prepares the transformed edit for undo before saving it.
        const peer = TextX.apply(structuredClone(body), bob);
        const transformed = TextX.transform(alice, bob, priority);
        TextX.apply(peer, TextX.makeInvertible(transformed, peer));
        expect(peer).toEqual(merged);
        for (const [first, last] of [['alice1', 'bob1'], ['bob1', 'alice1']]) {
            const reopened = JSON.parse(JSON.stringify(merged)) as IDocumentBody;
            TextX.apply(reopened, buildDocumentRevisionDecision(reopened, first, 'reject'));
            const remaining = TextX.apply(structuredClone(body), last === 'alice1' ? alice : bob);
            expect(reopened.paragraphs).toEqual(remaining.paragraphs);
            expect(reopened.dataStream).toBe(remaining.dataStream);
            TextX.apply(reopened, buildDocumentRevisionDecision(reopened, last, 'reject'));
            expect(reopened.paragraphs).toEqual(body.paragraphs);
            expect(reopened.dataStream).toBe(body.dataStream);
            expect(reopened.revisions).toBeUndefined();
        }
    });

    it.each([
        [2, 2],
        [2, 4],
        [4, 2],
        [0, 2],
        [2, 0],
        [1, 3],
        [3, 1],
        [0, 0],
        [4, 4],
    ])('splits the same paragraph with tracked and direct breaks at %i and %i', (trackedAt, directAt) => {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'para_root' }],
        };
        const tracked = track(body, split(trackedAt, 'para_suggested'), 'alice');
        const direct = TextX.makeInvertible(split(directAt, 'para_direct'), body);
        const expected = TextX.apply(structuredClone(body), direct);
        for (const priority of ['left', 'right'] as const) {
            const merged = converge(body, tracked, direct, priority);
            TextX.apply(merged, buildDocumentRevisionDecision(merged, 'alice1', 'reject'));
            expect(merged.paragraphs).toEqual(expected.paragraphs);
            expect(merged.dataStream).toBe(expected.dataStream);
        }
    });

    it('rebuilds the same undo as the writer after a concurrent tracked break', () => {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'para_root' }],
        };
        const alice = track(body, split(2, 'para_alice'), 'alice');
        const bob = track(body, split(2, 'para_bob'), 'bob');
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(bob), body));
        const afterAlice = TextX.apply(structuredClone(body), alice);
        const saved = TextX.transform(bob, alice, 'right');
        const inverse = TextX.invert(TextX.makeInvertible(structuredClone(saved), afterAlice));
        const peer = TextX.transform(alice, bob, 'left');
        const submitted = TextX.transform(undo, peer, 'right');
        expect(JSON.parse(JSON.stringify(submitted))).toEqual(JSON.parse(JSON.stringify(inverse)));
        const merged = TextX.apply(structuredClone(afterAlice), saved);
        TextX.apply(merged, submitted);
        expect(merged.paragraphs).toEqual(afterAlice.paragraphs);
        expect(merged.revisions).toEqual(afterAlice.revisions);
    });

    function boldMiddle(body: IDocumentBody) {
        return track(body, [
            { t: TextXActionType.RETAIN, len: 1 },
            {
                t: TextXActionType.RETAIN,
                len: 2,
                body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }] },
            },
        ], 'alice');
    }

    it.each(['left', 'right'] as const)('keeps a format suggestion inside a simultaneous deletion (%s)', (priority) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [], customRanges: [] };
        const merged = converge(body, boldMiddle(body), track(body, remove(1, 2), 'bob'), priority);
        const restored = TextX.apply(merged, buildDocumentRevisionDecision(merged, 'bob1', 'reject'));
        expect(restored.revisions?.alice1).toMatchObject({ spans: [{ start: 1, end: 3 }] });
        expect(restored.textRuns).toEqual([{ st: 1, ed: 3, ts: { bl: 1 } }]);
        TextX.apply(restored, buildDocumentRevisionDecision(restored, 'alice1', 'reject'));
        expect(restored.textRuns ?? []).toEqual([]);
    });

    it.each(['accept', 'reject'] as const)('restores deleted text after a concurrent format %s', (decision) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [], customRanges: [] };
        TextX.apply(body, boldMiddle(body));
        const vote = buildDocumentRevisionDecision(body, 'alice1', decision);
        const merged = converge(body, vote, track(body, remove(1, 2), 'bob'), 'left');
        const restored = TextX.apply(merged, buildDocumentRevisionDecision(merged, 'bob1', 'reject'));
        expect(restored.dataStream).toBe('ABCD\r\n');
        expect(restored.revisions).toBeUndefined();
        expect(restored.textRuns ?? []).toEqual(decision === 'accept' ? [{ st: 1, ed: 3, ts: { bl: 1 } }] : []);
    });

    function concurrentFormats(whole: { fs?: number; bl?: 1; it?: 1 }, middle: typeof whole, from = 1, to = 3) {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }],
        };
        const alice = track(body, [{
            t: TextXActionType.RETAIN,
            len: 4,
            body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: whole }] },
        }], 'alice');
        const bob = track(body, [
            { t: TextXActionType.RETAIN, len: from },
            { t: TextXActionType.RETAIN, len: to - from, body: { dataStream: '', textRuns: [{ st: 0, ed: to - from, ts: middle }] } },
        ], 'bob');
        return converge(body, alice, bob, 'left');
    }

    it('keeps the reset when rejecting its successor before the competing size', () => {
        const body = concurrentFormats({ fs: 16 }, { fs: 14 }, 0, 4);
        for (const [author, fs] of [['carol', 12], ['dave', 20]] as const) {
            TextX.apply(body, track(body, [{
                t: TextXActionType.RETAIN,
                len: 4,
                body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: { fs } }] },
            }], author));
        }
        const latest = buildDocumentRevisionDecision(body, 'dave1', 'reject');
        const original = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const result = converge(body, latest, original, 'left');
        expect(result.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
        expect(Object.keys(result.revisions!)).toEqual(['bob1']);
    });

    it.each(['reject', 'accept'] as const)('keeps accepted size outside a concurrent partial %s', (decision) => {
        const body = concurrentFormats({ fs: 16 }, { fs: 14 }, 0, 4);
        TextX.apply(body, track(body, [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { fs: 18 } }] } },
        ], 'carol'));
        const whole = buildDocumentRevisionDecision(body, 'bob1', 'accept');
        const partial = buildDocumentRevisionDecision(body, 'carol1', decision);
        const result = converge(body, whole, partial, 'left');
        expect(result.textRuns).toEqual([
            { st: 0, ed: 1, ts: { fs: 14 } },
            { st: 1, ed: 3, ts: { fs: decision === 'accept' ? 18 : 16 } },
            { st: 3, ed: 4, ts: { fs: 14 } },
        ]);
        expect(Object.keys(result.revisions!)).toEqual(['alice1']);
    });

    it.each(['accept', 'reject'] as const)('keeps the third proposal when reviewers reject size and %s italics', (decision) => {
        const pair = concurrentFormats({ fs: 16 }, { fs: 16, bl: 1 });
        const body = TextX.apply(pair, track(pair, [{
            t: TextXActionType.RETAIN,
            len: 4,
            body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: { it: 1 } }] },
        }], 'carol'));
        const roundTrip = (actions: TextXAction[]): TextXAction[] => JSON.parse(JSON.stringify(actions));
        const reject = roundTrip(buildDocumentRevisionDecision(body, 'alice1', 'reject'));
        const italics = roundTrip(buildDocumentRevisionDecision(body, 'carol1', decision));
        for (const priority of ['left', 'right'] as const) {
            const result = converge(body, reject, italics, priority);
            const serial = TextX.apply(structuredClone(body), italics);
            const canonical = buildDocumentRevisionDecision(serial, 'alice1', 'reject');
            expect(TextX.transform(reject, italics, 'right')).toEqual(canonical);
            expect(result).toEqual(TextX.apply(serial, canonical));
            expect(Object.keys(result.revisions!)).toEqual(['bob1']);
            const style = decision === 'accept' ? { it: 1 } : {};
            const baseline = { fs: 12, ...style };
            const accepted = TextX.apply(structuredClone(result), buildDocumentRevisionDecision(result, 'bob1', 'accept'));
            expect(accepted.textRuns).toEqual([
                { st: 0, ed: 1, ts: baseline },
                { st: 1, ed: 3, ts: { fs: 16, bl: 1, ...style } },
                { st: 3, ed: 4, ts: baseline },
            ]);
            const rejected = TextX.apply(result, buildDocumentRevisionDecision(result, 'bob1', 'reject'));
            expect(rejected.textRuns).toEqual([{ st: 0, ed: 4, ts: baseline }]);
        }
    });

    it.each(['accept', 'reject'] as const)('keeps local bold on compound rejection and size %s', (decision) => {
        const pair = concurrentFormats({ fs: 16, bl: 1 }, { bl: 1 });
        const body = TextX.apply(pair, track(pair, [{
            t: TextXActionType.RETAIN,
            len: 4,
            body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: { fs: 18 } }] },
        }], 'size'));
        const reject = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const size = buildDocumentRevisionDecision(body, 'size1', decision);
        const serial = TextX.apply(structuredClone(body), size);
        const canonical = buildDocumentRevisionDecision(serial, 'alice1', 'reject');
        expect(TextX.transform(reject, size, 'right')).toEqual(canonical);
        const fs = decision === 'accept' ? 18 : 12;
        for (const priority of ['left', 'right'] as const) {
            const result = converge(body, reject, size, priority);
            expect(Object.keys(result.revisions!)).toEqual(['bob1']);
            expect(result.textRuns).toEqual([
                { st: 0, ed: 1, ts: { fs } },
                { st: 1, ed: 3, ts: { fs, bl: 1 } },
                { st: 3, ed: 4, ts: { fs } },
            ]);
        }
    });

    it.each(['accept', 'reject'] as const)('rebases acceptance with a remaining bold dependency after size %s', (decision) => {
        const pair = concurrentFormats({ fs: 16, bl: 1 }, { bl: 1 });
        const body = TextX.apply(pair, track(pair, [{
            t: TextXActionType.RETAIN,
            len: 4,
            body: { dataStream: '', textRuns: [{ st: 0, ed: 4, ts: { fs: 18 } }] },
        }], 'size'));
        const accept = buildDocumentRevisionDecision(body, 'alice1', 'accept');
        const size = buildDocumentRevisionDecision(body, 'size1', decision);
        const serial = TextX.apply(structuredClone(body), size);
        const canonical = buildDocumentRevisionDecision(serial, 'alice1', 'accept');
        expect(TextX.transform(accept, size, 'right')).toEqual(canonical);
        expect(converge(body, size, accept, 'left')).toEqual(TextX.apply(serial, canonical));
    });

    it.each(['accept', 'reject'] as const)('rejects a size as a peer selects %s on a local reset', (decision) => {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }],
        };
        for (const [id, start, len, fs] of [['whole', 0, 4, 16], ['reset', 1, 2, 12]] as const) {
            TextX.apply(body, track(body, [
                { t: TextXActionType.RETAIN, len: start },
                {
                    t: TextXActionType.RETAIN,
                    len,
                    body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { fs } }] },
                },
            ], id));
        }
        const reject = buildDocumentRevisionDecision(body, 'whole1', 'reject');
        const reset = buildDocumentRevisionDecision(body, 'reset1', decision);
        const serial = TextX.apply(structuredClone(body), reset);
        const canonical = buildDocumentRevisionDecision(serial, 'whole1', 'reject');
        expect(TextX.transform(reject, reset, 'right')).toEqual(canonical);
        const result = converge(body, reset, reject, 'left');
        expect(result).toEqual(TextX.apply(serial, canonical));
        expect(result.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
    });

    it.each([[1, 3], [0, 4], [0, 3]])('preserves a duplicate size over [%i, %i) when rejecting two other formats', (start, end) => {
        const pair = concurrentFormats({ fs: 16, bl: 1 }, { fs: 16 }, start, end);
        const body = TextX.apply(pair, track(pair, [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { fs: 18 } }] } },
        ], 'size'));
        const reject = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const size = buildDocumentRevisionDecision(body, 'size1', 'reject');
        for (const priority of ['left', 'right'] as const) {
            const result = converge(body, reject, size, priority);
            expect(Object.keys(result.revisions!)).toEqual(['bob1']);
            expect(result.textRuns).toEqual([
                ...(start ? [{ st: 0, ed: start, ts: { fs: 12 } }] : []),
                { st: start, ed: end, ts: { fs: 16 } },
                ...(end < 4 ? [{ st: end, ed: 4, ts: { fs: 12 } }] : []),
            ]);
        }
    });

    function suggestSizes(...sizes: number[]) {
        const body: IDocumentBody = { dataStream: '共七天。\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        for (const [index, fs] of sizes.entries()) {
            const start = index ? 1 : 0;
            const len = index ? 2 : 4;
            const changes: TextXAction[] = [
                { t: TextXActionType.RETAIN, len: start },
                {
                    t: TextXActionType.RETAIN,
                    len,
                    body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { fs } }] },
                },
            ];
            const author = { id: 'alice', name: 'Alice' };
            const action = trackDocumentTextActions(body, changes, author, () => String(index), '2026-01-01T00:00:00Z');
            TextX.apply(body, action);
        }
        return body;
    }

    const localSize = (fs: number) => [
        { st: 0, ed: 1, ts: { fs: 12 } },
        { st: 1, ed: 3, ts: { fs } },
        { st: 3, ed: 4, ts: { fs: 12 } },
    ];

    it.each(['accept', 'reject'] as const)('restores deleted text after %s on the whole line size', (decision) => {
        const body = suggestSizes(16, 18);
        TextX.apply(body, track(body, remove(1, 2), 'alice'));
        TextX.apply(body, buildDocumentRevisionDecision(body, '0', decision));
        TextX.apply(body, buildDocumentRevisionDecision(body, '1', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'alice1', 'reject'));

        expect(body.dataStream).toBe('共七天。\r\n');
        expect(body.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: decision === 'accept' ? 16 : 12 } }]);
        expect(body.revisions).toBeUndefined();
    });

    it.each([1, 2])('keeps pending bold when a size reset is invalidated in a deletion of length %i', (length) => {
        const body = suggestSizes(16, 12);
        TextX.apply(body, boldMiddle(body));
        TextX.apply(body, track(body, remove(1, length), 'bob'));
        const vote = buildDocumentRevisionDecision(body, '0', 'reject');
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(vote), body));
        const rejected = TextX.apply(structuredClone(body), vote);

        const undone = TextX.apply(structuredClone(rejected), undo);
        expect(undone.revisions).toEqual(body.revisions);
        expect(undone.dataStream).toBe(body.dataStream);

        TextX.apply(rejected, buildDocumentRevisionDecision(rejected, 'bob1', 'reject'));
        expect(rejected.dataStream).toBe('共七天。\r\n');
        expect(rejected.revisions?.alice1).toMatchObject({ spans: [{ start: 1, end: 3 }] });
        expect(rejected.textRuns).toContainEqual({ st: 1, ed: 3, ts: { fs: 12, bl: 1 } });

        TextX.apply(rejected, buildDocumentRevisionDecision(rejected, 'alice1', 'reject'));
        expect(rejected.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
        expect(rejected.revisions).toBeUndefined();
    });

    it.each([1, 2])('converges when a size reset is invalidated during a deletion of length %i', (length) => {
        const body = suggestSizes(16, 12);
        const vote = buildDocumentRevisionDecision(body, '0', 'reject');
        const deletion = track(body, remove(1, length), 'bob');
        const deleted = TextX.apply(structuredClone(body), deletion);
        const serial = buildDocumentRevisionDecision(deleted, '0', 'reject');

        const result = converge(body, deletion, vote, 'left');
        expect(result).toEqual(TextX.apply(deleted, serial));
        TextX.apply(result, buildDocumentRevisionDecision(result, 'bob1', 'reject'));
        expect(result.dataStream).toBe(body.dataStream);
        expect(result.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
        expect(result.revisions).toBeUndefined();
    });

    it.each([['0', '2'], ['2', '0']])('preserves 14 pt when rejecting repeated 16 pt edits in order %s, %s', (a, b) => {
        const body = suggestSizes(16, 14, 16);
        TextX.apply(body, buildDocumentRevisionDecision(body, '1', 'accept'));
        const reopened: IDocumentBody = JSON.parse(JSON.stringify(body));
        const first = buildDocumentRevisionDecision(reopened, a, 'reject');
        const second = buildDocumentRevisionDecision(reopened, b, 'reject');
        const serial = TextX.apply(structuredClone(reopened), first);
        const next = buildDocumentRevisionDecision(serial, b, 'reject');
        expect(TextX.transform(second, first, 'right')).toEqual(next);
        TextX.apply(serial, next);
        expect(serial.textRuns).toEqual(localSize(14));
        expect(serial.revisions).toBeUndefined();
        expect(converge(reopened, first, second, 'left')).toEqual(serial);
    });

    it('preserves the last baseline when an accepted repeat settles an earlier suggestion', () => {
        const body = suggestSizes(16, 14, 16, 14, 16);
        TextX.apply(body, buildDocumentRevisionDecision(body, '3', 'accept'));
        for (const id of ['0', '2', '4']) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.textRuns).toEqual(localSize(14));
        expect(body.revisions).toBeUndefined();
    });

    it('rejects a reset before the outer edit without detaching a fourth suggestion', () => {
        const body = suggestSizes(16, 14, 16, 18);
        for (const id of ['1', '0', '3']) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
        expect(body.revisions).toBeUndefined();
    });

    it.each(['accept', 'reject'] as const)('converges when a deletion overlaps a repeated size %s', (decision) => {
        const body = suggestSizes(16, 14, 16);
        const id = decision === 'reject' ? '0' : '2';
        const vote = buildDocumentRevisionDecision(body, id, decision);
        const deletion = track(body, remove(1, 1), 'bob');
        const deleted = TextX.apply(structuredClone(body), deletion);
        const serial = buildDocumentRevisionDecision(deleted, id, decision);
        expect(converge(body, deletion, vote, 'left')).toEqual(TextX.apply(deleted, serial));
    });

    it('settles a duplicate proposal held entirely in deleted text', () => {
        const body = concurrentFormats({ fs: 16 }, { fs: 16 });
        TextX.apply(body, track(body, remove(1, 2), 'carol'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'alice1', 'accept'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'carol1', 'reject'));
        expect(body.revisions).toBeUndefined();
        expect(body.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 16 } }]);
    });

    it('keeps an earlier format on the deleted prefix outside the accepted range', () => {
        const body = concurrentFormats({ fs: 16 }, { fs: 16 }, 1, 4);
        TextX.apply(body, track(body, remove(0, 1), 'carol'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'bob1', 'accept'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'carol1', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'alice1', 'reject'));
        expect(body.textRuns).toEqual([{ st: 0, ed: 1, ts: { fs: 12 } }, { st: 1, ed: 4, ts: { fs: 16 } }]);
    });

    it.each([[14, 1], [14, 2], [12, 1]])('keeps a repeat after %i pt in %i deleted characters', (size, length) => {
        const body = suggestSizes(16, size, 16);
        TextX.apply(body, track(body, remove(1, length), 'bob'));
        const accept = buildDocumentRevisionDecision(body, '2', 'accept');
        const undo = TextX.invert(TextX.makeInvertible(structuredClone(accept), body));
        const accepted = TextX.apply(structuredClone(body), accept);
        expect(TextX.apply(structuredClone(accepted), undo).revisions).toEqual(body.revisions);

        const reopened: IDocumentBody = JSON.parse(JSON.stringify(accepted));
        for (const id of ['0', '1', 'bob1']) {
            TextX.apply(reopened, buildDocumentRevisionDecision(reopened, id, 'reject'));
        }
        expect(reopened.dataStream).toBe('共七天。\r\n');
        expect(reopened.textRuns).toEqual(localSize(16));
        expect(reopened.revisions).toBeUndefined();
    });

    it.each([1, 2])('preserves the later size inside a deletion of length %i until it is decided', (length) => {
        const body = suggestSizes(16, 14, 16);
        TextX.apply(body, track(body, remove(1, length), 'bob'));
        TextX.apply(body, buildDocumentRevisionDecision(body, '0', 'reject'));
        expect(body.revisions?.bob1).toMatchObject({
            fragment: { textRuns: [{ st: 0, ed: length, ts: { fs: 16 } }] },
        });
        TextX.apply(body, buildDocumentRevisionDecision(body, '1', 'accept'));
        TextX.apply(body, buildDocumentRevisionDecision(body, '2', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'bob1', 'reject'));
        expect(body.textRuns).toEqual(localSize(14));
        expect(body.revisions).toBeUndefined();
    });

    it('projects a later repeat before accepting the shortened earlier suggestion in a batch', () => {
        const body = suggestSizes(16, 12, 16);
        const peers = getDocumentReviewDecisionDependencies(body);
        expect(peers.get('0')?.has('2')).toBe(true);
        expect(peers.get('2')).toContain('0');
        expect(peers.get('0')).not.toContain('1');
        for (const id of ['2', '1', '0']) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'accept'));
        }
        expect(body.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 16 } }]);
        expect(body.revisions).toBeUndefined();
    });

    it.each(['first', 'last'])('keeps the repeated bold suggestion when starting with %s', (first) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [{ st: 0, ed: 4, ts: { it: 1 } }] };
        for (const [id, bl] of [['first', 1], ['middle', 0], ['last', 1]] as const) {
            const start = id === 'first' ? 0 : 1;
            const len = start ? 2 : 4;
            const actions: TextXAction[] = [
                { t: TextXActionType.RETAIN, len: start },
                {
                    t: TextXActionType.RETAIN,
                    len,
                    body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { bl } }] },
                },
            ];
            TextX.apply(body, track(body, actions, id));
        }
        const order = first === 'first' ? ['first', 'middle', 'last'] : ['last', 'middle', 'first'];
        for (const id of order) {
            TextX.apply(body, buildDocumentRevisionDecision(body, `${id}1`, id === 'first' ? 'reject' : 'accept'));
        }
        expect(body.textRuns).toEqual([
            { st: 0, ed: 1, ts: { it: 1 } },
            { st: 1, ed: 3, ts: { it: 1, bl: 1 } },
            { st: 3, ed: 4, ts: { it: 1 } },
        ]);
        expect(body.revisions).toBeUndefined();
    });

    it('projects the full size history when rejecting successive edits in one batch', () => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        for (const [name, start, len, fs] of [['first', 0, 4, 16], ['second', 1, 2, 14], ['third', 1, 2, 18]] as const) {
            TextX.apply(body, track(body, [
                { t: TextXActionType.RETAIN, len: start },
                { t: TextXActionType.RETAIN, len, body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { fs } }] } },
            ], name));
        }
        const peers = getDocumentReviewDecisionDependencies(body).get('third1');
        expect(peers).toContain('second1');
        expect(peers).toContain('first1');
        for (const id of ['first1', 'second1', 'third1']) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
        expect(body.revisions).toBeUndefined();
    });

    it.each([[14, 18], [16, 18], [14, 12]])('keeps the pending %i pt proposal when rejecting a %i pt edit and its predecessor', (size, last) => {
        const body = concurrentFormats({ fs: 16 }, { fs: size });
        TextX.apply(body, track(body, [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { fs: last } }] } },
        ], 'carol'));
        const first = buildDocumentRevisionDecision(body, 'carol1', 'reject');
        const second = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const after = TextX.apply(structuredClone(body), first);
        const canonical = buildDocumentRevisionDecision(after, 'alice1', 'reject');
        expect(TextX.transform(second, first, 'right')).toEqual(canonical);
        const merged = converge(body, first, second, 'left');
        expect(merged).toEqual(TextX.apply(after, canonical));
        expect(Object.keys(merged.revisions!)).toEqual(['bob1']);
        expect(merged.textRuns).toEqual([
            { st: 0, ed: 1, ts: { fs: 12 } },
            { st: 1, ed: 3, ts: { fs: size } },
            { st: 3, ed: 4, ts: { fs: 12 } },
        ]);
    });

    it('keeps an adjacent size change when two reviewers reject the other overlapping proposals', () => {
        const body = concurrentFormats({ fs: 16 }, { fs: 16 }, 0, 2);
        TextX.apply(body, track(body, [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { fs: 18 } }] } },
        ], 'carol'));
        const alice = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const carol = buildDocumentRevisionDecision(body, 'carol1', 'reject');
        for (const [first, second, id] of [[alice, carol, 'carol1'], [carol, alice, 'alice1']] as const) {
            const after = TextX.apply(structuredClone(body), first);
            const serial = buildDocumentRevisionDecision(after, id, 'reject');
            expect(TextX.transform(second, first, 'right')).toEqual(serial);
            const merged = converge(body, first, second, 'left');
            expect(merged).toEqual(TextX.apply(after, serial));
            expect(merged.textRuns).toEqual([
                { st: 0, ed: 2, ts: { fs: 16 } },
                { st: 2, ed: 3, ts: { fs: 18 } },
                { st: 3, ed: 4, ts: { fs: 12 } },
            ]);
        }
    });

    it.each([[0, 2], [1, 2], [2, 4]])('rebases a format rejection over a partial deletion at [%i, %i)', (start, end) => {
        const body: IDocumentBody = { dataStream: 'ABCD\r\n', textRuns: [{ st: 0, ed: 4, ts: { fs: 12 } }] };
        TextX.apply(body, boldMiddle(body));
        const vote = buildDocumentRevisionDecision(body, 'alice1', 'reject');
        const deletion = track(body, remove(start, end - start), 'bob');
        const after = TextX.apply(structuredClone(body), deletion);
        const canonical = buildDocumentRevisionDecision(after, 'alice1', 'reject');
        expect(TextX.transform(vote, deletion, 'right')).toStrictEqual(canonical);
        const result = converge(body, deletion, vote, 'left');
        expect(result).toEqual(TextX.apply(after, canonical));
        TextX.apply(result, buildDocumentRevisionDecision(result, 'bob1', 'reject'));
        expect(result.dataStream).toBe(body.dataStream);
        expect(result.textRuns).toEqual([{ st: 0, ed: 4, ts: { fs: 12 } }]);
    });

    it('captures overlapping formats in the same order on both deletion senders', () => {
        const body = concurrentFormats({ fs: 16 }, { bl: 1 });
        const peer = { ...body, revisions: Object.fromEntries(Object.entries(body.revisions!).reverse()) };
        const deletion = track(body, remove(1, 2), 'charlie');
        expect(track(peer, remove(1, 2), 'charlie')).toEqual(deletion);
        const deleted = TextX.apply(structuredClone(peer), deletion);
        TextX.apply(deleted, buildDocumentRevisionDecision(deleted, 'charlie1', 'reject'));
        expect(deleted).toEqual(body);
    });

    it.each([
        [{ fs: 16 }, { bl: 1 }, 'reject', 'reject'],
        [{ fs: 16 }, { fs: 18 }, 'reject', 'reject'],
        [{ fs: 16 }, { fs: 18 }, 'reject', 'accept'],
        [{ fs: 16 }, { fs: 18 }, 'accept', 'reject'],
        [{ fs: 16 }, { fs: 18 }, 'accept', 'accept'],
        [{ fs: 16 }, { fs: 16 }, 'reject', 'reject'],
        [{ fs: 16, bl: 1 }, { fs: 16 }, 'reject', 'accept'],
    ] as const)('rebases concurrent decisions on %o and %o (%s, %s) like their stored decisions', (whole, middle, a, b) => {
        const body = concurrentFormats(whole, middle);
        const alice = buildDocumentRevisionDecision(body, 'alice1', a);
        const bob = buildDocumentRevisionDecision(body, 'bob1', b);
        for (const [first, second, id, decision] of [[alice, bob, 'bob1', b], [bob, alice, 'alice1', a]] as const) {
            const after = TextX.apply(structuredClone(body), first);
            const canonical = buildDocumentRevisionDecision(after, id, decision);
            const rebased = TextX.transform(second, first, 'right');
            expect(rebased).toEqual(canonical);
            const result = converge(body, first, second, 'left');
            expect(result).toEqual(TextX.apply(after, canonical));
            expect(result.revisions).toBeUndefined();
        }
    });

    it('keeps the pending properties through a deletion and a later insertion', () => {
        const body = concurrentFormats({ fs: 16, bl: 1 }, { fs: 16 });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'bob1', 'accept'));
        TextX.apply(body, track(body, remove(0, 3), 'charlie'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'charlie1', 'reject'));
        TextX.apply(body, track(body, insert(0, 'x'), 'dan'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'alice1', 'reject'));
        expect(body.dataStream).toBe('xABCD\r\n');
        expect(body.textRuns?.find((run) => run.st === 2)).toMatchObject({ ed: 4, ts: { fs: 16 } });
        expect(body.textRuns?.some((run) => run.ts?.bl)).toBe(false);
    });

    it.each([
        [{ fs: 16, bl: 1 }, { fs: 16 }, { fs: 16 }],
        [{ it: 1, bl: 1 }, { bl: 1 }, { fs: 12, bl: 1 }],
    ] as const)('preserves an accepted part of %o after rejecting the remaining proposal', (whole, middle, expected) => {
        const body = concurrentFormats(whole, middle);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'bob1', 'accept'));
        const reopened: IDocumentBody = JSON.parse(JSON.stringify(body));
        expect(Object.keys(reopened.revisions!)).toEqual(['alice1']);
        TextX.apply(reopened, buildDocumentRevisionDecision(reopened, 'alice1', 'reject'));
        expect(reopened.revisions).toBeUndefined();
        expect(reopened.textRuns).toEqual([
            { st: 0, ed: 1, ts: { fs: 12 } },
            { st: 1, ed: 3, ts: expected },
            { st: 3, ed: 4, ts: { fs: 12 } },
        ]);
    });

    it.each([
        [0, 4, 1, 3, 18],
        [1, 3, 0, 4, 18],
        [0, 4, 0, 4, 18],
        [0, 3, 1, 4, 18],
        [0, 4, 0, 4, 16],
        [0, 4, 1, 3, 16],
        [1, 3, 0, 4, 16],
    ])('keeps accepted formatting across [%i, %i) and [%i, %i) at %i pt', (a, b, c, d, size) => {
        const body: IDocumentBody = {
            dataStream: 'ABCD\r\n',
            textRuns: [{ st: 0, ed: 4, ts: { fs: 12, bl: 1 } }],
        };
        function resize(start: number, end: number, fs: number, name: string) {
            const textRuns = [{ st: 0, ed: end - start, ts: { fs } }];
            const change: TextXAction[] = [];
            if (start) change.push({ t: TextXActionType.RETAIN, len: start });
            change.push({ t: TextXActionType.RETAIN, len: end - start, body: { dataStream: '', textRuns } });
            return track(body, change, name);
        }

        const alice = resize(a, b, 16, 'alice');
        const bob = resize(c, d, size, 'bob');
        for (const priority of ['left', 'right'] as const) {
            const merged = converge(body, alice, bob, priority);
            if (size === 16) {
                const dependencies = getDocumentReviewDecisionDependencies(merged);
                expect(dependencies.get('alice1')).toContain('bob1');
                expect(dependencies.get('bob1')).toContain('alice1');
            }
            for (const ids of [['alice1', 'bob1'], ['bob1', 'alice1']]) {
                const doc: IDocumentBody = JSON.parse(JSON.stringify(merged));
                for (const id of ids) {
                    TextX.apply(doc, buildDocumentRevisionDecision(doc, id, id === 'alice1' ? 'reject' : 'accept'));
                }
                expect(doc.revisions).toBeUndefined();
                for (let i = 0; i < 4; i++) {
                    const run = doc.textRuns?.find(({ st, ed }) => st <= i && i < ed);
                    expect(run?.ts).toEqual({ fs: i >= c && i < d ? size : 12, bl: 1 });
                }
            }
        }
    });

    it.each([true, false])('restores the source when a peer hides a split (split left first: %s)', (leftFirst) => {
        const body: IDocumentBody = {
            dataStream: 'ABC\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para_root' }],
        };
        // The same visible text can have its original ID on the live or the hidden mark.
        if (leftFirst) TextX.apply(body, track(body, split(1, 'para_left'), 'left'));
        const at = leftFirst ? 3 : 2;
        TextX.apply(body, track(body, split(at, 'para_right'), 'right'));
        TextX.apply(body, track(body, remove(at, 1), 'peer'));
        if (!leftFirst) TextX.apply(body, track(body, split(1, 'para_left'), 'left'));
        expect(body.dataStream).toBe('A\rBC\r\n');

        for (const order of [['peer1', 'right1', 'left1'], ['left1', 'peer1', 'right1'], ['right1', 'left1']]) {
            const reopened = JSON.parse(JSON.stringify(body)) as IDocumentBody;
            for (const id of order) {
                expect(reopened.revisions?.[id]).toBeDefined();
                TextX.apply(reopened, buildDocumentRevisionDecision(reopened, id, 'reject'));
            }
            expect(reopened.dataStream).toBe('ABC\r\n');
            expect(reopened.paragraphs).toEqual([{ startIndex: 3, paragraphId: 'para_root' }]);
            expect(reopened.revisions).toBeUndefined();
        }
    });

    it.each(['left', 'right'] as const)('withdraws a split alongside peer input with %s priority', (priority) => {
        const body: IDocumentBody = {
            dataStream: 'AB\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'para_root' }],
        };
        TextX.apply(body, track(body, split(1, 'para_right'), 'A'));
        const paragraphStyle = { headingId: 'later' };
        body.paragraphs![1].paragraphStyle = paragraphStyle;
        const withdraw = track(body, remove(1, 1), 'A');
        const merged = converge(body, withdraw, track(body, insert(2, '文'), 'B'), priority);
        expect(merged.dataStream).toBe('A文B\r\n');
        expect(merged.paragraphs).toEqual([{ startIndex: 3, paragraphId: 'para_root', paragraphStyle }]);
        expect(Object.keys(merged.revisions!)).toEqual(['B1']);
    });

    it('joins the original paragraph through a peer break captured in the same withdrawal', () => {
        const body: IDocumentBody = {
            dataStream: 'ABC\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: 'para_root' }],
        };
        TextX.apply(body, track(body, split(1, 'para_middle'), 'A'));
        TextX.apply(body, track(body, split(3, 'para_right'), 'B'));
        let index = 0;
        const deletion = trackDocumentTextActions(body, remove(1, 3), { id: 'A', name: 'A' }, () => `del${++index}`);
        TextX.apply(body, deletion);
        expect(body.revisions?.A1).toBeUndefined();
        expect(body.dataStream).toBe('AC\r\n');
        for (const id of Object.keys(body.revisions!)) {
            if (body.revisions?.[id]) TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.dataStream).toBe('ABC\r\n');
        expect(body.paragraphs).toEqual([{ startIndex: 3, paragraphId: 'para_root' }]);
    });

    it.each([CustomRangeType.HYPERLINK, CustomRangeType.FIELD])('restores a split paragraph containing an inline range (%s)', (rangeType) => {
        const range = { rangeType, rangeId: 'inline', startIndex: 2, endIndex: 4 };
        const body: IDocumentBody = {
            dataStream: 'AB\x1FX\x1E\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'para_original' }],
            customRanges: [range],
        };
        const original = structuredClone(body);
        const split: TextXAction = { t: TextXActionType.INSERT, len: 1, body: {
            dataStream: '\r',
            paragraphs: [{ startIndex: 0, paragraphId: 'para_added' }],
        } };
        TextX.apply(body, track(body, [{ t: TextXActionType.RETAIN, len: 1 }, split], 'A'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe(original.dataStream);
        expect(body.paragraphs).toEqual(original.paragraphs);
        expect(body.customRanges).toEqual(original.customRanges);
    });

    it('keeps both authors and independently accepts a deletion in a replacement', () => {
        const body: IDocumentBody = { dataStream: '交付期为三十天。\r\n', textRuns: [{ st: 4, ed: 7, ts: { bl: 1 } }] };
        TextX.apply(body, track(body, remove(4, 3), 'A'));
        TextX.apply(body, track(body, insert(4, '七天'), 'B'));
        expect(body.revisions).toMatchObject({
            A1: { kind: 'delete', at: { offset: 4 }, fragment: { dataStream: '三十天', textRuns: [{ st: 0, ed: 3, ts: { bl: 1 } }] } },
            B1: { kind: 'insert', spans: [{ start: 4, end: 6 }] },
        });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'accept'));
        expect(Object.keys(body.revisions!)).toEqual(['B1']);
        expect(body.dataStream).toBe('交付期为七天。\r\n');
    });

    it('keeps imported deletion ordinals between the text removed on either side', () => {
        const body: IDocumentBody = {
            dataStream: '交付期为七天。\r\n',
            revisions: {
                old: { kind: 'delete', at: { offset: 4, bias: 'left' }, order: 0, source: { part: 'body', order: 0 }, author: { name: '甲' }, fragment: { dataStream: '三十天' } },
                added: { kind: 'insert', author: { name: '乙' }, spans: [{ start: 4, end: 6 }] },
            },
        };
        for (const [offset, id] of [[3, 'first'], [2, 'second'], [2, 'third']] as const) {
            TextX.apply(body, track(body, remove(offset, 1), id));
            expect(getDocumentReviewedText(body, 'original')).toBe('交付期为三十天。\r\n');
        }
        for (const id of ['first1', 'old', 'second1', 'third1', 'added']) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.dataStream).toBe('交付期为三十天。\r\n');
    });

    it('rebases a restored Word fragment without inheriting the previous decision anchor', () => {
        const body: IDocumentBody = {
            dataStream: 'abc\r\n',
            revisions: {
                deleted: {
                    kind: 'delete',
                    author: { name: 'Alice' },
                    at: { offset: 1, bias: 'left' },
                    fragment: { dataStream: '30', paragraphs: [], customBlocks: [], sectionBreaks: [], tables: [] },
                },
            },
        };
        const decision = buildDocumentRevisionDecision(body, 'deleted', 'reject');
        const peer = insert(2, 'C');
        peer.push({ t: TextXActionType.RETAIN, len: 0, revisionAnchors: [{ id: 'deleted', bias: 'left', before: 1, after: 1 }] });
        const rebased = TextX.transform(decision, peer, 'right');
        TextX.apply(body, peer);
        expect(rebased).toEqual(buildDocumentRevisionDecision(body, 'deleted', 'reject'));
        expect(TextX.apply(body, rebased).dataStream).toBe('a30bCc\r\n');
    });

    it('undoes a rejected field result without inserting its surviving field and control twice', () => {
        const ranges = [CustomRangeType.FIELD, CustomRangeType.SDT].map((rangeType, index) => ({
            rangeType,
            rangeId: String(index),
            startIndex: 0,
            endIndex: 4,
        }));
        const body: IDocumentBody = {
            dataStream: '\x1FABC\x1E\r\n',
            customRanges: ranges.map((range) => ({ ...range })),
            revisions: { result: { kind: 'insert', spans: [{ start: 1, end: 4 }], author: { name: 'Alice' } } },
        };
        const decision = buildDocumentRevisionDecision(body, 'result', 'reject');
        const undo = TextX.invert(TextX.makeInvertible(decision, body));
        TextX.apply(body, decision);
        expect(body.dataStream).toBe('\x1F\x1E\r\n');
        TextX.apply(body, undo);
        expect(body.dataStream).toBe('\x1FABC\x1E\r\n');
        expect(body.customRanges).toEqual(ranges);
    });

    it('moves the original and replacement field values when typing precedes a decision', () => {
        const range = { startIndex: 4, endIndex: 8, rangeType: CustomRangeType.FIELD, rangeId: 'ref' };
        const previous = { ...range, properties: { instruction: 'CITATION A' } };
        const decision: TextXAction[] = [
            { t: TextXActionType.RETAIN, len: 0, rangeUpdates: [{ rangeId: 'ref', range }], oldRangeUpdates: [{ rangeId: 'ref', range: previous }] },
            { t: TextXActionType.RETAIN, len: 0, revisionUpdates: [{ revisionId: 'code', revision: null, decision: 'reject' }] },
        ];
        const rebased = TextX.transform(decision, insert(1, 'abc'), 'right');
        expect(rebased[0]).toMatchObject({
            rangeUpdates: [{ range: { startIndex: 7, endIndex: 11 } }],
            oldRangeUpdates: [{ range: { ...previous, startIndex: 7, endIndex: 11 } }],
        });
        expect(previous.startIndex).toBe(4);
    });

    it.each([
        { edit: insert(1, 'XY'), shift: 2 },
        { edit: remove(0, 1), shift: -1 },
        { edit: [...insert(0, 'XY'), ...remove(0, 1)], shift: 1 },
    ])('moves both endpoints of an explicitly ordered group by $shift after a peer edit', ({ edit, shift }) => {
        const decision: TextXAction[] = [
            ...insert(2, 'abc'),
            { t: TextXActionType.RETAIN, len: 0, revisionUpdates: [{ revisionId: 'group', revision: null, decision: 'reject' }] },
            { t: TextXActionType.RETAIN, len: 0, revisionAnchors: [{ id: 'sibling', bias: 'left', before: 2, after: 3 }] },
        ];
        expect(TextX.transform(decision, edit, 'right')).toContainEqual({
            t: TextXActionType.RETAIN,
            len: 0,
            revisionAnchors: [{ id: 'sibling', bias: 'left', before: 2 + shift, after: 3 + shift }],
        });
    });

    it('does not copy deletion anchors from a peer decision into a direct insertion', () => {
        const decision: TextXAction[] = [
            ...insert(2, 'abc'),
            { t: TextXActionType.RETAIN, len: 0, revisionUpdates: [{ revisionId: 'group', revision: null, decision: 'reject' }] },
            { t: TextXActionType.RETAIN, len: 0, revisionAnchors: [{ id: 'sibling', bias: 'left', before: 2, after: 3 }] },
        ];
        expect(TextX.transform(insert(0, 'B'), decision, 'right')).toEqual([{ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'B' } }]);
    });

    it('normalizes a tracked replacement at its original deletion anchor', () => {
        const body: IDocumentBody = { dataStream: 'ABC\r\n' };
        const replacement = track(body, [...insert(1, '123'), { t: TextXActionType.DELETE, len: 1 }], 'A');
        TextX.apply(body, replacement);
        expect(body.revisions).toMatchObject({ A1: { spans: [{ start: 1, end: 4 }] }, A2: { at: { offset: 1 }, fragment: { dataStream: 'B' } } });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A2', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe('ABC\r\n');
    });

    it.each(['left', 'right'] as const)('keeps peer text when rejection races an interior insertion (%s)', (priority) => {
        const body: IDocumentBody = { dataStream: '甲乙\r\n' };
        TextX.apply(body, track(body, insert(1, 'XY'), 'A'));
        const decision = buildDocumentRevisionDecision(body, 'A1', 'reject');
        const result = converge(body, decision, track(body, insert(2, '!'), 'B'), priority);
        expect(result.dataStream).toBe('甲!乙\r\n');
        expect(result.revisions).toEqual({ B1: expect.objectContaining({ spans: [{ start: 1, end: 2 }] }) });
    });

    it.each([1, 2])('restores insertion ownership after undoing acceptance across a deletion of length %i', (length) => {
        const body: IDocumentBody = { dataStream: 'ac\r\n' };
        TextX.apply(body, track(body, insert(1, 'XY'), 'A'));
        const accept = TextX.makeInvertible(buildDocumentRevisionDecision(body, 'A1', 'accept'), body);
        TextX.apply(body, accept);
        const peer = track(body, remove(1, length), 'B');
        const undo = TextX.transform(TextX.invert(accept), peer, 'right');
        TextX.apply(body, peer);
        TextX.apply(body, undo);
        expect(body.revisions?.B1).toMatchObject({ sourceSpans: [{ revisionId: 'A1', start: 0, end: length }] });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'B1', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.revisions).toBeUndefined();
        expect(body.dataStream).toBe('ac\r\n');
    });

    it('keeps only one copy of a deletion when a peer deletes the same word before redo', () => {
        const body: IDocumentBody = { dataStream: 'one two\r\n' };
        const first = TextX.makeInvertible(track(body, remove(4, 3), 'A'), body);
        TextX.apply(body, first);
        const undo = TextX.makeInvertible(TextX.invert(first), body);
        TextX.apply(body, undo);
        const peer = track(body, remove(4, 3), 'B');
        const redo = TextX.transform(TextX.invert(undo), peer, 'right');
        TextX.apply(body, peer);
        TextX.apply(body, redo);
        expect(Object.keys(body.revisions!)).toEqual(['B1']);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'B1', 'reject'));
        expect(body.dataStream).toBe('one two\r\n');
    });

    it.each([1, 2])('withdraws inserted text from a peer deletion of length %i on undo', (length) => {
        const body: IDocumentBody = { dataStream: 'ac\r\n' };
        const first = TextX.makeInvertible(track(body, insert(1, 'b'), 'A'), body);
        TextX.apply(body, first);
        const peer = track(body, remove(1, length), 'B');
        const undo = TextX.transform(TextX.invert(first), peer, 'right');
        TextX.apply(body, peer);
        TextX.apply(body, undo);
        if (length === 2) {
            expect(body.revisions?.B1).toMatchObject({ fragment: { dataStream: 'c' } });
            TextX.apply(body, buildDocumentRevisionDecision(body, 'B1', 'reject'));
        }
        expect(body.revisions).toBeUndefined();
        expect(body.dataStream).toBe('ac\r\n');
    });

    it('rebases the stored deletion ranges in an undo when a peer types before the deleted text', () => {
        const body = { dataStream: 'Review' };
        const deletion = track(body, remove(0, 1), 'alice');
        const peer = insert(0, 'peer');
        const undo = TextX.invert(TextX.makeInvertible(deletion, structuredClone(body)));
        const committed = TextX.transform(deletion, peer, 'right');
        const afterPeer = TextX.apply(structuredClone(body), peer);
        const expected = TextX.invert(TextX.makeInvertible(committed, afterPeer));
        const incoming = TextX.transform(peer, deletion, 'left');
        const rebased = TextX.transform(undo, incoming, 'right');
        expect(JSON.parse(JSON.stringify(rebased))).toEqual(JSON.parse(JSON.stringify(expected)));
    });

    it('keeps unrelated inserted text through compose, undo and redo', () => {
        const initial: IDocumentBody = { dataStream: '甲乙\r\n' };
        const body = structuredClone(initial);
        const a = track(body, insert(1, 'XY'), 'A');
        const b = insert(2, '!');
        const composed = TextX.compose(a, b);
        const redo = TextX.makeInvertible(composed, body);
        const undo = TextX.invert(redo);
        TextX.apply(body, redo);
        expect(body.revisions?.A1).toMatchObject({ spans: [{ start: 1, end: 2 }, { start: 3, end: 4 }] });
        TextX.apply(body, undo);
        expect(body.dataStream).toBe(initial.dataStream);
        expect(body.revisions).toBeUndefined();
        TextX.apply(body, redo);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe('甲!乙\r\n');
    });

    it.each(['left', 'right'] as const)('captures overlapping source characters once when two writers delete concurrently (%s)', (priority) => {
        const body: IDocumentBody = { dataStream: 'abcde\r\n' };
        for (const [from, length] of [[1, 2], [2, 2], [0, 2]]) {
            const both = converge(body, track(body, remove(1, 2), 'A'), track(body, remove(from, length), 'B'), priority);
            for (const id of Object.keys(both.revisions ?? {})) TextX.apply(both, buildDocumentRevisionDecision(both, id, 'reject'));
            expect(both.dataStream).toBe(body.dataStream);
            expect(both.revisions).toBeUndefined();
        }
    });

    it.each(['ACB', 'ABC', 'BAC', 'BCA', 'CAB', 'CBA'])('restores three overlapping deletions in source order (%s)', (order) => {
        const base: IDocumentBody = { dataStream: 'Alpha source\r\n' };
        const operations: Record<string, TextXAction[]> = {
            A: track(base, remove(1, 4), 'A'),
            B: track(base, remove(3, 5), 'B'),
            C: track(base, remove(6, 4), 'C'),
        };
        const body = structuredClone(base);
        const history: TextXAction[][] = [];
        for (const author of order) {
            const rebased = history.reduce((op, peer) => TextX.transform(op, peer, 'right'), operations[author]);
            TextX.apply(body, rebased);
            history.push(rebased);
        }
        expect(body.dataStream).toBe('Ace\r\n');
        expect(getDocumentReviewedText(body, 'original')).toBe(base.dataStream);
        for (const id of Object.keys(body.revisions ?? {})) TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        expect(body.dataStream).toBe(base.dataStream);
    });

    it.each(['AB', 'BA'])('keeps a deleted paragraph mark before its text after anchors join (%s)', (order) => {
        const body: IDocumentBody = {
            dataStream: '甲\rCD\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'para_first' }, { startIndex: 4, paragraphId: 'para_last' }],
        };
        TextX.apply(body, track(body, [
            { t: TextXActionType.RETAIN, len: 2 },
            {
                t: TextXActionType.INSERT,
                len: 1,
                body: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: 'para_new' }] },
            },
        ], 'break'));
        TextX.apply(body, track(body, remove(3, 2), 'B'));
        TextX.apply(body, track(body, insert(0, '新增内容'), 'prefix'));
        TextX.apply(body, track(body, remove(5, 1), 'A'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'break1', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'prefix1', 'reject'));
        for (const author of order) {
            TextX.apply(body, buildDocumentRevisionDecision(body, `${author}1`, 'reject'));
        }
        expect(body.dataStream).toBe('甲\rCD\r\n');
        expect(body.paragraphs).toEqual([
            { startIndex: 1, paragraphId: 'para_first' },
            { startIndex: 4, paragraphId: 'para_last' },
        ]);
    });

    it('sends identical rejection evidence after peers receive deletions in different orders', () => {
        const body: IDocumentBody = { dataStream: 'A\r\n', revisions: {} };
        for (const [order, id] of ['first', 'second', 'third'].entries()) {
            body.revisions![id] = { kind: 'delete', author: { name: id }, at: { offset: 1, bias: 'left' }, order, fragment: { dataStream: id } };
        }
        const peer = { ...body, revisions: Object.fromEntries(Object.entries(body.revisions!).reverse()) };
        expect(buildDocumentRevisionDecision(body, 'first', 'reject')).toEqual(buildDocumentRevisionDecision(peer, 'first', 'reject'));
    });

    it('reports a stale deletion if an untracked edit lands inside its source characters', () => {
        const body: IDocumentBody = { dataStream: 'abcde\r\n' };
        const tracked = track(body, remove(1, 2), 'A');
        expect(() => TextX.transform(tracked, insert(2, '!'), 'right')).toThrow('concurrent inserted text');
    });

    it.each(['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA'])('orders two independent inputs within one deletion by source offset (%s)', (order) => {
        const base: IDocumentBody = { dataStream: '01234567\r\n' };
        const edits = {
            A: track(base, remove(1, 5), 'A'),
            B: track(base, insert(2, '乙'), 'B'),
            C: track(base, insert(4, '🙂'), 'C'),
        };
        const body = structuredClone(base);
        const committed: TextXAction[][] = [];
        const preceding: IDocumentBody[] = [];
        for (const id of order) {
            let next = edits[id as keyof typeof edits];
            for (const previous of committed) next = TextX.transform(next, previous, 'right');
            preceding.push(structuredClone(body));
            TextX.apply(body, next);
            committed.push(next);
        }
        expect(body.dataStream).toBe('0乙🙂67\r\n');
        expect(getDocumentReviewedText(body, 'original')).toBe(base.dataStream);
        for (const [index, author] of [...order].entries()) {
            let undo = TextX.invert(TextX.makeInvertible(structuredClone(committed[index]), preceding[index]));
            for (const peer of committed.slice(index + 1)) undo = TextX.transform(undo, peer, 'right');
            const rollback = TextX.apply(structuredClone(body), undo);
            const otherText = author === 'B' ? '0🙂67\r\n' : '0乙67\r\n';
            expect(rollback.dataStream).toBe(author === 'A' ? '01乙23🙂4567\r\n' : otherText);
            expect(getDocumentReviewedText(rollback, 'original')).toBe(base.dataStream);
            const redo = TextX.invert(TextX.makeInvertible(undo, body));
            expect(TextX.apply(rollback, redo)).toEqual(body);
        }
        for (const [id, revision] of Object.entries(body.revisions!)) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, revision.author.id === 'A' ? 'reject' : 'accept'));
        }
        expect(body.dataStream).toBe('01乙23🙂4567\r\n');
    });

    it('restores the suffix after both inputs when two authors type at the same offset', () => {
        const base: IDocumentBody = { dataStream: '01234567\r\n' };
        const first = track(base, insert(2, '乙'), 'B');
        const second = TextX.transform(track(base, insert(2, '🙂'), 'C'), first, 'right');
        const deletion = TextX.transform(TextX.transform(track(base, remove(1, 5), 'A'), first, 'right'), second, 'right');
        const pending = TextX.apply(TextX.apply(TextX.apply(structuredClone(base), first), second), deletion);
        for (const [id, r] of Object.entries(pending.revisions!)) {
            TextX.apply(pending, buildDocumentRevisionDecision(pending, id, r.author.id === 'A' ? 'reject' : 'accept'));
        }
        expect(pending.dataStream).toBe('01乙🙂234567\r\n');
    });

    it.each(['deletion', 'input'])('submits the same undo as the stored concurrent %s', (kind) => {
        const base: IDocumentBody = { dataStream: 'Alpha source\r\n', paragraphs: [{ startIndex: 12, paragraphId: 'sentence' }] };
        const deletion = track(base, [...insert(6, ''), { t: TextXActionType.DELETE, len: 6 }], 'A');
        const input = track(base, insert(8, 'é中🙂'), 'B');
        const [own, peer] = kind === 'deletion' ? [deletion, input] : [input, deletion];
        const peerDoc = TextX.apply(structuredClone(base), peer);
        const ownOnPeer = TextX.transform(own, peer, 'right');
        const storedUndo = TextX.invert(TextX.makeInvertible(ownOnPeer, peerDoc));
        const localUndo = TextX.invert(TextX.makeInvertible(own, base));
        const peerOnOwn = TextX.transform(peer, own, 'left');
        const submitted = TextX.transform(localUndo, peerOnOwn, 'right');
        expect(JSON.parse(JSON.stringify(submitted))).toEqual(JSON.parse(JSON.stringify(storedUndo)));
        const current = TextX.apply(structuredClone(peerDoc), ownOnPeer);
        expect(TextX.apply(current, submitted)).toEqual(peerDoc);
    });

    it.each(['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA'])('moves both editors’ input with the original word (%s)', (order) => {
        const base: IDocumentBody = { dataStream: 'alpha source beta\r\n' };
        let id = 0;
        const edits = {
            A: trackDocumentTextActions(base, [...remove(6, 6), ...insert(5, 'source')], { id: 'A', name: 'A' }, () => `A${++id}`, '2026-01-01T00:00:00Z', true),
            B: track(base, insert(8, '乙'), 'B'),
            C: track(base, insert(10, '🙂'), 'C'),
        };
        const body = structuredClone(base);
        const committed: TextXAction[][] = [];
        for (const author of order) {
            let next = edits[author as keyof typeof edits];
            for (const previous of committed) next = TextX.transform(next, previous, 'right');
            TextX.apply(body, next);
            committed.push(next);
        }
        expect(body.dataStream).toBe('alpha  betaso乙ur🙂ce\r\n');
        expect(getDocumentReviewedText(body, 'original')).toBe(base.dataStream);
        expect(body.revisions?.B1).toMatchObject({ spans: [{ start: 13, end: 14 }] });
        expect(body.revisions?.C1).toMatchObject({ spans: [{ start: 16, end: 18 }] });
    });

    it('reports a stale decision when a peer is capturing the same source in a new deletion', () => {
        const body: IDocumentBody = { dataStream: 'abcd\r\n' };
        TextX.apply(body, track(body, insert(1, 'XY'), 'A'));
        const capture = track(body, remove(2, 2), 'B');
        const decision = buildDocumentRevisionDecision(body, 'A1', 'reject');
        for (const priority of ['left', 'right'] as const) {
            expect(() => TextX.transform(capture, decision, priority)).toThrow('source of this decision');
            expect(() => TextX.transform(decision, capture, priority)).toThrow('source of this decision');
        }
        TextX.apply(body, capture);
        const original = buildDocumentRevisionDecision(body, 'A1', 'accept');
        const dependent = buildDocumentRevisionDecision(body, 'B1', 'reject');
        expect(() => TextX.transform(original, dependent)).toThrow('source of this decision');
        expect(() => TextX.transform(dependent, original)).toThrow('source of this decision');
    });

    it('reports a conflict when a same-target decision is part of a compound with unrelated text', () => {
        const body: IDocumentBody = { dataStream: 'abcd\r\n' };
        TextX.apply(body, track(body, remove(1, 2), 'A'));
        const reject = buildDocumentRevisionDecision(body, 'A1', 'reject');
        const compound = TextX.compose(reject, insert(0, '!'));
        for (const priority of ['left', 'right'] as const) {
            expect(() => TextX.transform(compound, reject, priority)).toThrow('edit in this transaction');
            expect(() => TextX.transform(reject, compound, priority)).toThrow('edit in this transaction');
        }
    });

    it('restores each side of a rebased insertion rejection without duplicating its text', () => {
        const body: IDocumentBody = { dataStream: 'abcd\r\n', revisions: { A: { kind: 'insert', spans: [{ start: 1, end: 3 }], author: { name: 'Original author' } } } };
        const peer = insert(2, '!');
        const reject = TextX.makeInvertible(buildDocumentRevisionDecision(body, 'A', 'reject'), body);
        const rebased = TextX.transform(reject, peer, 'right');
        TextX.apply(body, peer);
        TextX.apply(body, rebased);
        expect(body.dataStream).toBe('a!d\r\n');
        TextX.apply(body, TextX.invert(rebased));
        expect(body.dataStream).toBe('ab!cd\r\n');
        expect(body.revisions?.A).toMatchObject({ spans: [{ start: 1, end: 2 }, { start: 3, end: 4 }] });
    });

    it.each(['left', 'right'] as const)('commits one same-target decision in either order (%s)', (priority) => {
        for (const change of [insert(2, 'xy'), remove(1, 2)]) {
            const body: IDocumentBody = { dataStream: 'abcd\r\n' };
            TextX.apply(body, track(body, change, 'A'));
            for (const own of ['accept', 'reject'] as const) {
                for (const peer of ['accept', 'reject'] as const) {
                    const a = buildDocumentRevisionDecision(body, 'A1', own);
                    const b = buildDocumentRevisionDecision(body, 'A1', peer);
                    const actual = converge(body, a, b, priority);
                    const expected = TextX.apply(structuredClone(body), priority === 'left' ? a : b);
                    expect(actual.dataStream).toBe(expected.dataStream);
                    expect(actual.revisions).toBeUndefined();
                }
            }
        }
    });

    it.each(['accept', 'reject'] as const)('keeps track of a third holder after two concurrent sibling deletions (%s)', (choice) => {
        const body: IDocumentBody = { dataStream: 'pq\r\n' };
        TextX.apply(body, track(body, insert(1, 'XYZ'), 'A'));
        for (const author of ['B', 'C', 'D']) TextX.apply(body, track(body, remove(1, 1), author));
        const b = buildDocumentRevisionDecision(body, 'B1', 'accept');
        const c = buildDocumentRevisionDecision(body, 'C1', choice);
        const after = converge(body, b, c, 'left');
        expect(Object.keys(after.revisions!).sort()).toEqual(['A1', 'D1']);
        const last = buildDocumentRevisionDecision(body, 'D1', 'accept');
        const cAfterB = TextX.transform(c, b, 'right');
        const lastAfterBoth = TextX.transform(TextX.transform(last, b, 'right'), cAfterB, 'right');
        const sequential = buildDocumentRevisionDecision(after, 'D1', 'accept');
        expect(lastAfterBoth).toEqual(sequential);
        TextX.apply(after, lastAfterBoth);
        if (choice === 'accept') {
            expect(after.revisions).toBeUndefined();
        } else {
            expect(after.revisions?.A1).toMatchObject({ spans: [{ start: 1, end: 2 }] });
        }
    });

    it('preserves the source order when one deletion exhausts two insertions', () => {
        const writer = { name: 'Writer' };
        const body: IDocumentBody = { dataStream: 'pq\r\n', revisions: {
            A: { kind: 'insert', author: writer, spans: [] },
            Z: { kind: 'insert', author: writer, spans: [] },
            B: { kind: 'delete', author: writer, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'X' }, sourceSpans: [{ revisionId: 'Z', start: 0, end: 1 }] },
            C: { kind: 'delete', author: writer, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'YZ' }, sourceSpans: [{ revisionId: 'Z', start: 0, end: 1 }, { revisionId: 'A', start: 1, end: 2 }] },
        } };
        const b = buildDocumentRevisionDecision(body, 'B', 'accept');
        const c = buildDocumentRevisionDecision(body, 'C', 'accept');
        const rebased = TextX.transform(c, b, 'right');
        TextX.apply(body, b);
        expect(rebased).toEqual(buildDocumentRevisionDecision(body, 'C', 'accept'));
    });

    it.each(['accept', 'reject'] as const)('resolves a deletion of another writer’s pending insertion after %s', (choice) => {
        const body: IDocumentBody = { dataStream: '甲乙\r\n' };
        TextX.apply(body, track(body, insert(1, 'XY'), 'A'));
        TextX.apply(body, track(body, remove(2, 2), 'B'));
        expect(body.revisions?.B1).toMatchObject({ fragment: { dataStream: 'Y乙' }, sourceSpans: [{ revisionId: 'A1', start: 0, end: 1 }] });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', choice));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'B1', 'reject'));
        expect(body.dataStream).toBe(choice === 'accept' ? '甲XY乙\r\n' : '甲乙\r\n');
        expect(body.revisions).toBeUndefined();
    });

    it('reconstructs a header review card from the live text and two other authors’ deletions after reload', () => {
        const doc = snapshot({ dataStream: '正文\r\n' });
        const header: IDocumentBody = { dataStream: '[]\r\n' };
        doc.headers = { head: { headerId: 'head', body: header } };
        TextX.apply(header, track(header, insert(1, 'A😀中Z'), 'A'));
        TextX.apply(header, track(header, remove(2, 2), 'B'));
        TextX.apply(header, track(header, remove(2, 1), 'C'));
        const reopened: IDocumentData = JSON.parse(JSON.stringify(doc));
        const card = getDocumentTrackedChangesById(reopened).get('A1')!;
        expect(card.segmentId).toBe('head');
        expect(card.contentParts?.map((p) => [p.body.dataStream.slice(p.start, p.end), p.deletionId])).toEqual([
            ['A', undefined],
            ['😀', 'B1'],
            ['中', 'C1'],
            ['Z', undefined],
        ]);
        const restored = reopened.headers!.head.body;
        for (const id of ['C1', 'B1']) TextX.apply(restored, buildDocumentRevisionDecision(restored, id, 'reject'));
        expect(restored.dataStream).toBe('[A😀中Z]\r\n');
        expect(getDocumentTrackedChangesById(reopened).get('A1')).toMatchObject({ segmentId: 'head', start: 1, end: 6 });
        expect(reopened.body?.dataStream).toBe('正文\r\n');
    });

    it('retains an empty insertion identity while a deleted fragment references it', () => {
        const body: IDocumentBody = { dataStream: '甲乙\r\n' };
        TextX.apply(body, track(body, insert(1, 'XY'), 'A'));
        expect(deletesDocumentRevisionText(body, remove(0, 2))).toBe(true);
        TextX.apply(body, track(body, remove(1, 2), 'B'));
        expect(body.revisions?.A1).toMatchObject({ spans: [] });
        expect(getDocumentTrackedChangeLocations(body)).toEqual(expect.arrayContaining([
            { revisionId: 'A1', start: 1, end: 1 },
            { revisionId: 'B1', start: 1, end: 1 },
        ]));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'B1', 'reject'));
        expect(body.revisions?.A1).toMatchObject({ spans: [{ start: 1, end: 3 }] });
        expect(getDocumentTrackedChangeLocations(body)).toEqual([{ revisionId: 'A1', start: 1, end: 3 }]);
        TextX.apply(body, track(body, remove(1, 2), 'A'));
        expect(body.revisions).toBeUndefined();
    });

    it('restores an anchor consumed by a direct deletion using undo', () => {
        const body: IDocumentBody = { dataStream: '1234567\r\n' };
        TextX.apply(body, track(body, remove(3, 1), 'A'));
        const before = structuredClone(body);
        const deletion = TextX.makeInvertible(remove(1, 4), body);
        TextX.apply(body, deletion);
        TextX.apply(body, TextX.invert(deletion));
        expect(body.revisions).toEqual(before.revisions);
        expect(body.dataStream).toBe(before.dataStream);
    });

    it('rebases collapsed deletion anchors at every concurrent insertion boundary', () => {
        for (const bias of ['left', 'right'] as const) {
            for (let offset = 0; offset <= 5; offset++) {
                const body: IDocumentBody = { dataStream: 'abcde\r\n', revisions: {
                    d: { kind: 'delete', author: { name: 'A' }, at: { offset, bias }, fragment: { dataStream: 'deleted' } },
                } };
                for (let start = 0; start < 5; start++) {
                    for (let end = start + 1; end <= 5; end++) {
                        const cut = captureDocumentRevisionAnchors(body, remove(start, end - start));
                        for (let insertion = 0; insertion <= 5; insertion++) {
                            for (const priority of ['left', 'right'] as const) {
                                const result = converge(body, cut, insert(insertion, '!'), priority);
                                expect(result.revisions!.d).toMatchObject({ kind: 'delete', fragment: { dataStream: 'deleted' } });
                            }
                        }
                    }
                }
            }
        }
    });

    it('moves 10,000 deletion anchors without sending their fragments in a direct edit', () => {
        const body: IDocumentBody = { dataStream: `${'A'.repeat(10_000)}\r\n`, revisions: {} };
        for (let offset = 0; offset < 10_000; offset++) {
            body.revisions![String(offset)] = {
                kind: 'delete',
                author: { name: 'A' },
                at: { offset, bias: 'right' },
                fragment: { dataStream: 'deleted' },
            };
        }
        const actions = insert(0, '😀');
        expect(captureDocumentRevisionAnchors(body, actions)).toBe(actions);
        const original = body.revisions!['9999'];
        TextX.apply(body, actions);
        expect(body.revisions!['9999']).toMatchObject({ at: { offset: 10001 } });
        expect('fragment' in original && 'fragment' in body.revisions!['9999'] && original.fragment === body.revisions!['9999'].fragment).toBe(true);
        const cut = captureDocumentRevisionAnchors(body, remove(1000, 1));
        expect(JSON.stringify(cut)).not.toContain('deleted');
        expect(cut.flatMap((a) => a.t === TextXActionType.RETAIN ? a.revisionAnchors ?? [] : []).map((a) => a.before)).toEqual([1000, 1001]);
    });

    it.each(['left', 'right'] as const)('restores same-point fragments in source order when two reviewers act concurrently (%s)', (priority) => {
        const body: IDocumentBody = { dataStream: 'AB\r\n', revisions: {
            z: { kind: 'delete', at: { offset: 1, bias: 'left' }, order: 0, author: { name: '甲' }, fragment: { dataStream: 'first' } },
            a: { kind: 'delete', at: { offset: 1, bias: 'left' }, order: 1, author: { name: '乙' }, fragment: { dataStream: 'second' } },
        } };
        const resolved = converge(body, buildDocumentRevisionDecision(body, 'z', 'reject'), buildDocumentRevisionDecision(body, 'a', 'reject'), priority);
        expect(resolved.dataStream).toBe('AfirstsecondB\r\n');
        expect(resolved.revisions).toBeUndefined();
    });

    it.each([
        ['insert', 'accept', 'delete', 'LeftRight\r\n'],
        ['insert', 'reject', undefined, 'LeftRight\r\n'],
        ['delete', 'accept', undefined, 'LeftRight\r\n'],
        ['delete', 'reject', 'insert', 'Left\rRight\r\n'],
    ] as const)('resolves a single paragraph mark owned by both authors (%s %s)', (id, decision, pending, text) => {
        const body: IDocumentBody = {
            dataStream: 'LeftRight\r\n',
            paragraphs: [{ startIndex: 9, paragraphId: 'para_right' }],
            revisions: {
                insert: { kind: 'insertParagraphMark', author: { name: 'Alice' }, spans: [] },
                delete: {
                    kind: 'deleteParagraphMark',
                    author: { name: 'Bob' },
                    at: { offset: 4, bias: 'left' },
                    fragment: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: 'para_left' }] },
                    sourceSpans: [{ revisionId: 'insert', start: 0, end: 1 }],
                },
            },
        };
        expect(getDocumentReviewedText(body, 'original')).toBe('LeftRight\r\n');
        TextX.apply(body, buildDocumentRevisionDecision(body, id, decision));
        expect(body.dataStream).toBe(text);
        expect(Object.keys(body.revisions ?? {})).toEqual(pending ? [pending] : []);
        if (pending === 'insert') expect(body.revisions?.insert).toMatchObject({ spans: [{ start: 4, end: 5 }] });
        if (pending) {
            for (const second of ['accept', 'reject'] as const) {
                const next = structuredClone(body);
                TextX.apply(next, buildDocumentRevisionDecision(next, pending, second));
                expect(next.revisions).toBeUndefined();
                const keep = pending === 'insert' ? second === 'accept' : second === 'reject';
                expect(next.dataStream).toBe(keep ? 'Left\rRight\r\n' : 'LeftRight\r\n');
            }
        }
    });

    it.each([['mark', 'text'], ['text', 'mark']])('restores the previous terminal paragraph when rejecting a move (%s first)', (first, second) => {
        const author = { name: 'Alice' };
        const body: IDocumentBody = { dataStream: 'A\rB\r\n', revisions: {
            text: { kind: 'insert', moveId: 'move', author, spans: [{ start: 2, end: 3 }] },
            mark: { kind: 'insertParagraphMark', moveId: 'move', author, spans: [{ start: 3, end: 4 }] },
        } };
        for (const id of [first, second]) TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        expect(body.dataStream).toBe('A\r\n');
    });

    it('keeps the final paragraph of a note when rejecting its tracked terminating mark', () => {
        const body: IDocumentBody = {
            dataStream: 'First\rnoRte\r\n',
            paragraphs: [{ startIndex: 5, paragraphId: 'first' }, { startIndex: 11, paragraphId: 'second' }],
            revisions: {
                internal: { kind: 'insertParagraphMark', spans: [{ start: 5, end: 6 }], author: { name: 'Body Reviewer' } },
                terminal: { kind: 'insertParagraphMark', spans: [{ start: 11, end: 12 }], author: { name: 'Body Reviewer' } },
            },
        };
        const original = snapshot(body);
        const rejected = JSONX.getInstance().editOp(buildDocumentRevisionDecision(body, 'terminal', 'reject'));
        const undo = JSONX.invertWithDoc(rejected, original);
        const resolved = JSONX.apply(original, rejected) as unknown as IDocumentData;
        expect(resolved.body?.dataStream).toBe('First\rnoRte\r\n');
        expect(resolved.body?.paragraphs).toEqual(body.paragraphs);
        expect(Object.keys(resolved.body?.revisions ?? {})).toEqual(['internal']);
        expect((JSONX.apply(resolved, undo) as unknown as IDocumentData).body).toEqual(body);
        expect(getDocumentReviewedText(body, 'original')).toBe('FirstnoRte\r\n');
        expect(getDocumentReviewedText(body, 'original', 11, 12)).toBe('\r');
    });

    it('restores a removed paragraph mark, style and both paragraph identities', () => {
        const body: IDocumentBody = { dataStream: 'One\rTwo\r\n', paragraphs: [{ startIndex: 3, paragraphId: 'p1' }, { startIndex: 7, paragraphId: 'p2' }] };
        const before = structuredClone(body);
        TextX.apply(body, track(body, remove(3, 1), 'A'));
        expect(body.revisions?.A1.kind).toBe('deleteParagraphMark');
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe(before.dataStream);
        expect(body.paragraphs).toEqual(before.paragraphs);
    });

    it('keeps a single rich deletion fragment on the wire and restores its style on undo', () => {
        const body: IDocumentBody = { dataStream: 'Aunique-fragmentB\r\n', textRuns: [{ st: 1, ed: 16, ts: { bl: 1 } }] };
        const original = structuredClone(body);
        const operation = track(body, remove(1, 15), 'A');
        const undo = JSONX.invertWithDoc(JSONX.getInstance().editOp(operation), snapshot(body));
        expect(JSON.stringify(operation).match(/unique-fragment/g)).toHaveLength(1);
        const removed = JSONX.apply(snapshot(body), JSONX.getInstance().editOp(operation)) as unknown as IDocumentData;
        const restored = JSONX.apply(removed, undo) as unknown as IDocumentData;
        expect(restored.body?.dataStream).toBe(original.dataStream);
        expect(restored.body?.textRuns).toEqual(original.textRuns);
    });

    it.each(['oldest', 'newest'])('restores the baseline of overlapping font changes, %s first', (order) => {
        const body: IDocumentBody = { dataStream: 'AB', textRuns: [{ st: 0, ed: 2, ts: { fs: 12 } }] };
        const size = (st: number, fs: number, id: string) => {
            TextX.apply(body, trackDocumentTextActions(body, [{
                t: TextXActionType.RETAIN,
                len: 2,
                body: { dataStream: '', textRuns: [{ st, ed: 2, ts: { fs } }] },
            }], { id: 'author', name: 'Author' }, () => id, '2026-01-01T00:00:00Z'));
        };
        size(0, 14, 'first');
        size(1, 16, 'second');
        const reopened = snapshot(body).body!;
        for (const id of order === 'oldest' ? ['first', 'second'] : ['second', 'first']) {
            TextX.apply(reopened, buildDocumentRevisionDecision(reopened, id, 'reject'));
        }
        expect(Object.keys(reopened.revisions ?? {})).toHaveLength(0);
        expect(reopened.textRuns).toEqual([{ st: 0, ed: 2, ts: { fs: 12 } }]);
    });

    it('separates equal font sizes with different baselines when the next edit crosses a suggestion', () => {
        const body: IDocumentBody = {
            dataStream: 'AB',
            textRuns: [{ st: 0, ed: 1, ts: { fs: 12 } }, { st: 1, ed: 2, ts: { fs: 14 } }],
        };
        for (const [author, len, fs] of [['alice', 1, 14], ['bob', 2, 16]] as const) {
            TextX.apply(body, track(body, [{
                t: TextXActionType.RETAIN,
                len,
                body: { dataStream: '', textRuns: [{ st: 0, ed: len, ts: { fs } }] },
            }], author));
        }
        for (const id of Object.keys(body.revisions!)) {
            TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        }
        expect(body.textRuns).toEqual([{ st: 0, ed: 1, ts: { fs: 12 } }, { st: 1, ed: 2, ts: { fs: 14 } }]);
    });

    it('tracks character formatting on runtimes without Array.at', () => {
        const body: IDocumentBody = { dataStream: 'AB' };
        const at = vi.spyOn(Array.prototype, 'at').mockImplementation(() => {
            throw new Error('Array.at unavailable');
        });
        try {
            TextX.apply(body, track(body, [{
                t: TextXActionType.RETAIN,
                len: 2,
                body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }] },
            }], 'A'));
        } finally {
            at.mockRestore();
        }
        expect(Object.values(body.revisions ?? {})).toMatchObject([{
            kind: 'format',
            target: 'textRun',
            spans: [{ start: 0, end: 2 }],
            properties: [{ parent: 'ts', key: 'bl', after: 1 }],
        }]);
    });

    it('transfers earlier formatting once without extending it across later typing', () => {
        const author = { name: 'Alice' };
        const body: IDocumentBody = {
            dataStream: 'D\rAxBC\r\n',
            textRuns: [{ st: 2, ed: 6, ts: { it: 1 } }],
            revisions: {
                italic: {
                    kind: 'format',
                    target: 'textRun',
                    author,
                    spans: [],
                    properties: [{ key: 'it', parent: 'ts', after: 1 }],
                },
                from: {
                    kind: 'delete',
                    moveId: 'pair',
                    at: { offset: 0, bias: 'left' },
                    author,
                    fragment: { dataStream: 'ABC', textRuns: [{ st: 0, ed: 3, ts: { it: 1 } }] },
                    sourceFormats: [{ revisionId: 'italic', start: 0, end: 3 }],
                },
                to: {
                    kind: 'insert',
                    moveId: 'pair',
                    author,
                    spans: [{ start: 2, end: 3 }, { start: 4, end: 6 }],
                },
            },
        };
        TextX.apply(body, buildDocumentRevisionDecision(body, 'to', 'accept'));
        expect(body.revisions!.from).not.toHaveProperty('sourceFormats');
        expect(body.revisions!.italic).toMatchObject({ spans: [{ start: 2, end: 3 }, { start: 4, end: 6 }] });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'from', 'accept'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'italic', 'reject'));
        expect(body.textRuns?.filter((run) => run.ts?.it)).toEqual([{ st: 3, ed: 4, ts: { it: 1 } }]);
        expect(body.revisions).toBeUndefined();
    });

    it('rebuilds the local undo from the receiver after the source formatting changes', () => {
        const body: IDocumentBody = { dataStream: 'AB\r\n' };
        const operation = track(body, remove(0, 1), 'A');
        TextX.apply(body, [{ t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] } }]);
        const inverse = TextX.invert(TextX.makeInvertible(operation, body));
        TextX.apply(body, operation);
        TextX.apply(body, inverse);
        expect(body.textRuns).toEqual([{ st: 0, ed: 1, ts: { bl: 1 } }]);
    });

    it.each([CustomRangeType.HYPERLINK, CustomRangeType.COMMENT, CustomRangeType.FOOTNOTE])('restores both explicit endpoints and the identity of range type %s', (rangeType) => {
        const range = { startIndex: 1, endIndex: 4, rangeId: 'reference', rangeType, properties: { noteId: 'note' } };
        const body: IDocumentBody = { dataStream: 'A\x1FXY\x1EB\r\n', customRanges: [range] };
        expect(() => track(body, remove(1, 2), 'A')).toThrow('Unsupported partial tracked range');
        const deletion = track(body, remove(1, 4), 'A');
        TextX.apply(body, deletion);
        expect(body.dataStream).toBe('AB\r\n');
        expect(body.revisions?.A1).toMatchObject({ fragment: { dataStream: '\x1FXY\x1E', customRanges: [{ ...range, startIndex: 0, endIndex: 3 }] } });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.customRanges).toEqual([range]);
        expect(body.dataStream).toBe('A\x1FXY\x1EB\r\n');
    });

    it('rejects paragraph and section changes without reverting another editor’s later formatting', () => {
        const body: IDocumentBody = {
            dataStream: '首段\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'p', paragraphStyle: { spaceAbove: { v: 3 } } }],
            sectionBreaks: [{ startIndex: 3, sectionId: 's', marginTop: 12 }],
        };
        const format: TextXAction[] = [
            { t: TextXActionType.RETAIN, len: 2 },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', paragraphs: [{ startIndex: 0, paragraphId: 'p', paragraphStyle: { spaceAbove: { v: 8 } } }] } },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', sectionBreaks: [{ startIndex: 0, sectionId: 's', marginTop: 24 }] } },
        ];
        TextX.apply(body, track(body, format, 'A'));
        TextX.apply(body, [
            { t: TextXActionType.RETAIN, len: 2 },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', paragraphs: [{ startIndex: 0, paragraphId: 'p', paragraphStyle: { spaceBelow: { v: 5 } } }] } },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', sectionBreaks: [{ startIndex: 0, sectionId: 's', marginTop: 36 }] } },
        ]);
        for (const id of ['A2', 'A1']) TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        expect(body.paragraphs).toEqual([{ startIndex: 2, paragraphId: 'p', paragraphStyle: { spaceAbove: { v: 3 }, spaceBelow: { v: 5 } } }]);
        expect(body.sectionBreaks).toEqual([{ startIndex: 3, sectionId: 's', marginTop: 36 }]);
        expect(body.revisions).toBeUndefined();
    });

    it('keeps one hyperlink around text typed inside its label', () => {
        const link = { rangeType: CustomRangeType.HYPERLINK, rangeId: 'link', startIndex: 0, endIndex: 4, properties: { url: 'https://example.test/a' } };
        const body: IDocumentBody = { dataStream: 'Alpha\r\n', customRanges: [link] };
        TextX.apply(body, track(body, insert(3, '字'), 'A'));
        expect(body.customRanges).toEqual([{ ...link, startIndex: 0, endIndex: 5 }]);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe('Alpha\r\n');
        expect(body.customRanges).toEqual([{ ...link, startIndex: 0, endIndex: 4 }]);
    });

    it.each([['A1', 'A2'], ['A2', 'A1']])('restores the hyperlink address when rejecting %s before %s', (first, second) => {
        const url = 'https://example.test/old';
        const link = { rangeType: CustomRangeType.HYPERLINK, rangeId: 'link', startIndex: 0, endIndex: 4, properties: { url } };
        const body: IDocumentBody = { dataStream: 'Alpha\r\n', customRanges: [link] };
        const edit: TextXAction = { t: TextXActionType.RETAIN, len: 5, body: {
            dataStream: '',
            customRanges: [{ ...link, properties: { url: 'https://example.test/new' } }],
        } };
        TextX.apply(body, track(body, [edit], 'A'));
        expect(body.revisions).toMatchObject({ A1: { target: 'fieldCode' }, A2: { target: 'fieldCode' } });
        for (const id of [first, second]) TextX.apply(body, buildDocumentRevisionDecision(body, id, 'reject'));
        expect(body.customRanges).toHaveLength(1);
        expect(body.customRanges![0].properties).toEqual({ url });
        expect(body.dataStream).toBe('Alpha\r\n');
    });

    it.each([['code', 'number'], ['number', 'code']])('rejects LISTNUM instruction and numbering changes independently, starting with %s', (first, second) => {
        const field = { rangeType: CustomRangeType.FIELD, rangeId: 'list', startIndex: 0, endIndex: 2, properties: { fieldType: 'LISTNUM', instruction: ' LISTNUM Outline ', cachedResult: '3' } };
        const change = { kind: 'format' as const, target: 'fieldCode' as const, author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] };
        const body: IDocumentBody = {
            dataStream: '\x1F3\x1E\r\n',
            customRanges: [field],
            revisions: {
                code: { ...change, properties: [{ key: 'instruction', after: { offset: 8, text: ' Outline' } }] },
                number: { ...change, properties: [{ key: 'originalNumber', before: '2' }] },
            },
        };
        const other = structuredClone(body.revisions![second]);
        TextX.apply(body, buildDocumentRevisionDecision(body, first, 'reject'));
        expect(body.revisions).toEqual({ [second]: other });
        TextX.apply(body, buildDocumentRevisionDecision(body, second, 'reject'));
        expect(body.customRanges?.[0].properties).toEqual({ fieldType: 'LISTNUM', instruction: ' LISTNUM ', cachedResult: '3' });
        expect(body.dataStream).toBe('\x1F3\x1E\r\n');
        expect(body.revisions).toBeUndefined();
    });

    it.each([['QUOTE', '2'], ['LISTNUM', 2]] as const)('keeps invalid sibling metadata visible when reviewing a %s instruction', (fieldType, number) => {
        const instruction = ` ${fieldType} extra `;
        const change = { kind: 'format' as const, target: 'fieldCode' as const, author: { name: 'Alice' }, spans: [{ start: 0, end: 1 }] };
        const body: IDocumentBody = {
            dataStream: '\x1F3\x1E\r\n',
            customRanges: [{ rangeType: CustomRangeType.FIELD, rangeId: 'field', startIndex: 0, endIndex: 2, properties: { fieldType, instruction } }],
            revisions: {
                code: { ...change, properties: [{ key: 'instruction', after: { offset: instruction.indexOf(' extra'), text: ' extra' } }] },
                label: { ...change, properties: [{ key: 'originalNumber', before: number }] },
            },
        };
        const pending = structuredClone(body);
        expect(() => buildDocumentRevisionDecision(body, 'code', 'reject')).toThrow('Invalid field instruction revision');
        expect(body).toEqual(pending);
    });

    it('restores the stale flag and absent cache when rejecting a REF refresh', () => {
        const field = { rangeId: 'ref', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 4, properties: { fieldType: 'REF', instruction: 'REF mark', dirty: 1 } };
        const body: IDocumentBody = { dataStream: '\x1Fold\x1E\r\n', customRanges: [structuredClone(field)] };
        const edit: TextXAction[] = [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.INSERT, len: 3, body: { dataStream: 'new' }, valueRangeId: 'ref' },
            { t: TextXActionType.DELETE, len: 3, valueRangeId: 'ref' },
            { t: TextXActionType.RETAIN, len: 0, rangeUpdates: [{ rangeId: 'ref', range: { ...field, properties: { ...field.properties, cachedResult: 'new', dirty: 0 } }, propertyPaths: [['cachedResult'], ['dirty']] }] },
        ];
        TextX.apply(body, track(body, edit, 'A'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A2', 'reject'));
        expect(body.dataStream).toBe('\x1Fold\x1E\r\n');
        expect(body.customRanges).toEqual([field]);
    });

    it.each(['accept', 'reject'] as const)('keeps a multi-paragraph field result together on %s', (decision) => {
        const field = { rangeId: 'toc', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 6, properties: { fieldType: 'TOC', instruction: 'TOC' } };
        const link = { rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 1, endIndex: 3, properties: { fieldType: 'PAGEREF' } };
        const body: IDocumentBody = {
            dataStream: '\x1F\x1F1\x1E\rB\x1E\r\n',
            customRanges: [structuredClone(field), structuredClone(link)],
            paragraphs: [{ startIndex: 4, paragraphId: 'entry' }, { startIndex: 7, paragraphId: 'last' }],
        };
        const original = structuredClone(body);
        TextX.apply(body, track(body, [
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.INSERT, len: 3, valueRangeId: 'toc', body: { dataStream: 'C\rD', paragraphs: [{ startIndex: 1, paragraphId: 'next' }] } },
            { t: TextXActionType.DELETE, len: 5, valueRangeId: 'toc' },
        ], 'A'));
        expect(Object.keys(body.revisions!)).toEqual(['A1', 'A2']);
        for (const id of ['A1', 'A2']) TextX.apply(body, buildDocumentRevisionDecision(body, id, decision));
        expect(body.dataStream).toBe(decision === 'reject' ? original.dataStream : '\x1FC\rD\x1E\r\n');
        expect(body.customRanges?.map((range) => range.rangeId)).toEqual(decision === 'reject' ? ['toc', 'page'] : ['toc']);
        if (decision === 'reject') expect(body.paragraphs).toEqual(original.paragraphs);
    });

    it('restores a whole multi-paragraph field and its stable ID', () => {
        const field = { rangeType: CustomRangeType.FIELD, rangeId: 'toc', startIndex: 1, endIndex: 6, properties: { fieldType: 'TOC' } };
        const body: IDocumentBody = { dataStream: 'A\x1FX\rY!\x1EB\r\n', customRanges: [field], paragraphs: [{ startIndex: 3, paragraphId: 'entry' }] };
        TextX.apply(body, track(body, remove(1, 6), 'A'));
        expect(Object.keys(body.revisions!)).toEqual(['A1']);
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.dataStream).toBe('A\x1FX\rY!\x1EB\r\n');
        expect(body.customRanges).toEqual([field]);
        expect(body.paragraphs?.[0].paragraphId).toBe('entry');
    });

    it('restores the same inline object references at their original positions', () => {
        const body: IDocumentBody = { dataStream: 'A\bB\bC\r\n', customBlocks: [
            { startIndex: 1, blockId: 'drawing-first' },
            { startIndex: 3, blockId: 'drawing-second' },
        ] };
        const original = structuredClone(body);
        TextX.apply(body, track(body, remove(1, 3), 'A'));
        expect(body.revisions?.A1).toMatchObject({ fragment: { dataStream: '\bB\b', customBlocks: [
            { startIndex: 0, blockId: 'drawing-first' },
            { startIndex: 2, blockId: 'drawing-second' },
        ] } });
        TextX.apply(body, buildDocumentRevisionDecision(body, 'A1', 'reject'));
        expect(body.customBlocks).toEqual(original.customBlocks);
        expect(body.dataStream).toBe(original.dataStream);
        expect(() => track(body, insert(0, '\b'), 'A')).toThrow('Unsupported tracked inline object');
    });

    it('rejects malformed revision updates before changing any data', () => {
        const body: IDocumentBody = { dataStream: 'AB\r\n' };
        const actions: TextXAction[] = [...insert(1, 'x'), { t: TextXActionType.RETAIN, len: 0, revisionUpdates: [{ revisionId: 'x', revision: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 3, end: 10 }] } }] }];
        expect(() => TextX.apply(body, actions)).toThrow();
        expect(body).toEqual({ dataStream: 'AB\r\n' });
    });
});
