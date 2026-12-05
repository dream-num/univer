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

import type { IDocumentBody, TextXAction } from '@univerjs/core';
import { CustomRangeType, getDocumentReviewCardGroups, getDocumentReviewSchema, getRichTextEditPath, JSONX, TextXActionType, UpdateDocsAttributeType } from '@univerjs/core';
import { getDocumentRevisionLayout, setDocumentReviewView } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { buildDocumentReviewActions, buildSuggestedDocumentEdit, validateDocumentReviewSubmission } from '../../../services/doc-review.service';

const writer = { id: 'bea', name: 'Bea' };

function fixture(segmentId: string) {
    const body: IDocumentBody = { dataStream: 'Univer\r\n', paragraphs: [{ startIndex: 6, paragraphId: 'story' }],
        textRuns: [{ st: 0, ed: 2, ts: { it: 1 } }, { st: 4, ed: 6, ts: { fs: 16 } }],
        sectionBreaks: [{ startIndex: 7, sectionId: 'section' }] };
    const source = createDocumentData('styles', body);
    source.headers = { header: { headerId: 'header', body } };
    source.footers = { footer: { footerId: 'footer', body } };
    source.notes = { note: { noteId: 'note', type: 'footnote', body } };
    const bed = createTestBed(source);
    function suggest(edit: TextXAction[], author = writer) {
        const change = buildSuggestedDocumentEdit(bed.doc, segmentId, JSONX.getInstance().editOp(edit, getRichTextEditPath(bed.doc, segmentId)), author);
        validateDocumentReviewSubmission(bed.doc, segmentId, JSON.parse(JSON.stringify(change.actions)), change.submission, author.id);
        bed.doc.apply(change.actions);
        return change.submission.revisionIds;
    }
    const content = () => bed.doc.getSelfOrHeaderFooterModel(segmentId)!.getBody()!;
    function decide(id: string, decision: 'accept' | 'reject') {
        const vote = { kind: 'decision', revisionId: id, decision, author: writer, date: '2026-11-29T01:00:00Z' } as const;
        const op = buildDocumentReviewActions(bed.doc, segmentId, vote);
        validateDocumentReviewSubmission(bed.doc, segmentId, JSON.parse(JSON.stringify(op)), vote, writer.id);
        bed.doc.apply(op);
    }
    return { bed, content, suggest, decide };
}

it.each([['added', 'removed'], ['removed', 'added']])('rejects hidden field edits in either order, starting with %s', (first, second) => {
    const anchor = [{ start: 0, end: 1 }];
    const code = ' QUOTE "😀新" ';
    const offset = code.indexOf('新');
    const body: IDocumentBody = {
        dataStream: '\x1Fvalue\x1E\r\n',
        customRanges: [{ rangeType: CustomRangeType.FIELD, rangeId: 'quote', startIndex: 0, endIndex: 6,
            properties: { fieldType: 'QUOTE', instruction: code, cachedResult: 'value' } }],
        revisions: {
            removed: { kind: 'format', target: 'fieldCode', author: writer, spans: anchor, source: { part: 'body', order: 0 },
                properties: [{ key: 'instruction', before: { offset, text: '旧' } }] },
            added: { kind: 'format', target: 'fieldCode', author: writer, spans: anchor, source: { part: 'body', order: 1 },
                properties: [{ key: 'instruction', after: { offset, text: '新' } }] },
            visible: { kind: 'insert', author: writer, spans: [{ start: 1, end: 6 }] },
        },
    };
    const bed = createTestBed(createDocumentData('fields', body));
    try {
        expect(getDocumentReviewSchema(bed.doc.getSnapshot())).toBe(6);
        setDocumentReviewView(bed.doc, 'original');
        const original = getDocumentRevisionLayout(bed.doc, false, bed.doc.getBody()!);
        expect(original?.body.customRanges?.[0].properties?.instruction).toBe(' QUOTE "😀旧" ');
        expect(bed.doc.getBody()!.customRanges![0].properties?.instruction).toBe(code);
        for (const revisionId of [first, second]) {
            const vote = { kind: 'decision', revisionId, decision: 'reject', author: writer, date: '2026-11-29T01:00:00Z' } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
            bed.doc.apply(actions);
        }
        const result = bed.doc.getBody()!;
        expect(result.customRanges![0].properties).toMatchObject({ instruction: ' QUOTE "😀旧" ', cachedResult: 'value' });
        expect(result.dataStream).toBe(body.dataStream);
        expect(Object.keys(result.revisions!)).toEqual(['visible']);
    } finally {
        bed.univer.dispose();
    }
});

describe.each(['', 'header', 'footer', 'note'])('reviewable formatting in story "%s"', (segment) => {
    it.each(['accept', 'reject'] as const)('restores mixed formatting in Original and handles %s independently of the text', (decision) => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const before = structuredClone(content().textRuns);
            const ids = suggest([{ t: TextXActionType.RETAIN, len: 6, body: { dataStream: '', textRuns: [{ st: 0, ed: 6, ts: { bl: 1 } }] } }]);
            expect(ids.length).toBeGreaterThan(0);
            const current = structuredClone(content().textRuns);
            expect(current?.every((r) => r.ts?.bl === 1)).toBe(true);
            expect(getDocumentReviewSchema(bed.doc.getSnapshot())).toBe(3);
            expect([...getDocumentReviewCardGroups(content()).keys()]).toEqual(ids);
            setDocumentReviewView(bed.doc, 'original');
            expect(getDocumentRevisionLayout(bed.doc, false, content())?.body.textRuns).toEqual(before);
            for (const id of ids) decide(id, decision);
            expect(content().dataStream).toBe('Univer\r\n');
            expect(content().textRuns).toEqual(decision === 'reject' ? before : current);
        } finally {
            bed.univer.dispose();
        }
    });

    it('assigns intersecting character properties to the latest reviewer', () => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const set = (ts: { bl?: 1; fs?: number }, author = writer) => suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts }] } }], author);
            const [bold] = set({ bl: 1 });
            const [size] = set({ fs: 18 }, { id: 'ada', name: 'Ada' });
            expect(content().revisions?.[bold]).toBeUndefined();
            expect(content().revisions?.[size]).toMatchObject({ author: { name: 'Ada' }, kind: 'format' });
            expect(content().textRuns?.[0].ts).toEqual({ it: 1, bl: 1, fs: 18 });
            decide(size, 'reject');
            expect(content().textRuns?.[0].ts).toEqual({ it: 1 });
        } finally {
            bed.univer.dispose();
        }
    });

    it('keeps one proposal for successive formatting by the same author on the same run', () => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const set = (ts: { bl?: 1; fs?: number }) => suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts }] } }]);
            const [id] = set({ bl: 1 });
            expect(set({ fs: 18 })).toEqual([]);
            expect(Object.keys(content().revisions!)).toEqual([id]);
            decide(id, 'reject');
            expect(content().textRuns?.[0].ts).toEqual({ it: 1 });
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('keeps the earliest baseline when the last reviewer votes %s', (vote) => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const set = (fs: number, author = writer) => suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { fs } }] } }], author);
            const [first] = set(18);
            const [second] = set(22, { id: 'ada', name: 'Ada' });
            expect(content().revisions?.[first]).toBeUndefined();
            expect(Object.keys(content().revisions!)).toEqual([second]);
            decide(second, vote);
            expect(content().textRuns?.[0].ts?.fs).toBe(vote === 'accept' ? 22 : undefined);
        } finally {
            bed.univer.dispose();
        }
    });

    it('keeps the uncovered part of an earlier revision when another author restores a subrange', () => {
        const { bed, content, suggest } = fixture(segment);
        try {
            const [first] = suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { it: 0 } }] } }]);
            const second = suggest([{ t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: { it: 1 } }] } }], { id: 'ada', name: 'Ada' });
            expect(second).toEqual([]);
            expect(content().revisions?.[first]).toMatchObject({ spans: [{ start: 1, end: 2 }] });
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['format-first', 'deletion-first'] as const)('restores formatted text across two rejected changes in %s order', (order) => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const before = structuredClone(content().textRuns);
            const [format] = suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }] } }]);
            const [deletion] = suggest([{ t: TextXActionType.DELETE, len: 2 }]);
            expect(content().revisions?.[deletion]).toMatchObject({ sourceFormats: [{ revisionId: format, start: 0, end: 2 }] });
            setDocumentReviewView(bed.doc, 'original');
            const original = getDocumentRevisionLayout(bed.doc, false, content())?.body;
            expect(original?.dataStream).toBe('Univer\r\n');
            expect(original?.textRuns).toEqual(before);
            const votes = order === 'format-first' ? [format, deletion] : [deletion, format];
            for (const id of votes) decide(id, 'reject');
            expect(content().dataStream).toBe('Univer\r\n');
            expect(content().textRuns).toEqual(before);
            expect(Object.keys(content().revisions ?? {})).toEqual([]);
        } finally {
            bed.univer.dispose();
        }
    });

    it('retires the covered format when accepting a deletion of its entire range', () => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            suggest([{ t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }] } }]);
            const [deletion] = suggest([{ t: TextXActionType.DELETE, len: 2 }]);
            decide(deletion, 'accept');
            expect(content().dataStream).toBe('iver\r\n');
            expect(Object.keys(content().revisions ?? {})).toEqual([]);
        } finally {
            bed.univer.dispose();
        }
    });

    it('restores paragraph and section formatting without replacing their identities', () => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const ids = suggest([
                { t: TextXActionType.RETAIN, len: 6 },
                { t: TextXActionType.RETAIN, len: 1, coverType: UpdateDocsAttributeType.REPLACE,
                    body: { dataStream: '', paragraphs: [{ startIndex: 0, paragraphId: 'story', paragraphStyle: { horizontalAlign: 2 } }] } },
                { t: TextXActionType.RETAIN, len: 1, coverType: UpdateDocsAttributeType.REPLACE,
                    body: { dataStream: '', sectionBreaks: [{ startIndex: 0, sectionId: 'section', marginTop: 42 }] } },
            ]);
            expect(ids.map((id) => content().revisions?.[id]?.kind)).toEqual(['format', 'format']);
            expect(content().sectionBreaks?.[0].marginTop).toBe(42);
            for (const id of ids) decide(id, 'reject');
            expect(content().paragraphs?.[0]).toEqual({ startIndex: 6, paragraphId: 'story' });
            expect(content().sectionBreaks?.[0]).toEqual({ startIndex: 7, sectionId: 'section' });
        } finally {
            bed.univer.dispose();
        }
    });
});

describe('paired moves', () => {
    it.each(['accept', 'reject'] as const)('decides the whole move from either endpoint on %s', (decision) => {
        const { bed } = fixture('');
        try {
            const edit = JSONX.getInstance().editOp([
                { t: TextXActionType.DELETE, len: 2 },
                { t: TextXActionType.RETAIN, len: 4 },
                { t: TextXActionType.INSERT, len: 2, body: { dataStream: 'Un' } },
            ], ['body']);
            const change = buildSuggestedDocumentEdit(bed.doc, '', edit, writer, true);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(change.actions)), change.submission, writer.id);
            bed.doc.apply(change.actions);
            const ids = change.submission.revisionIds;
            expect(ids).toHaveLength(2);
            expect(bed.doc.getBody()!.revisions![ids[0]].moveId).toEqual(bed.doc.getBody()!.revisions![ids[1]].moveId);
            const vote = {kind:'decision', decision, revisionId:ids[decision === 'accept' ? 0 : 1], author:writer, date:change.submission.date} as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
            bed.doc.apply(actions);
            expect(bed.doc.getBody()!.dataStream).toBe((decision === 'accept' ? 'iverUn' : 'Univer') + '\r\n');
            expect(Object.keys(bed.doc.getBody()!.revisions ?? {})).toEqual([]);
            for (const id of ids) expect(bed.doc.getSnapshot().review?.decisions?.[id].result).toBe(decision === 'accept' ? 'accepted' : 'rejected');
        } finally {
            bed.univer.dispose();
        }
    });
});
