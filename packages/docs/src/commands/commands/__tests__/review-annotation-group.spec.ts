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

import type { JSONXActions, TextXAction } from '@univerjs/core';
import {
    BlockType,
    getDocumentReviewCardGroups,
    getDocumentReviewSchema,
    JSON1,
    PRESERVE_INSERTED_PARAGRAPH_IDS,
    RESTORE_INSERTED_PARAGRAPH_IDS,
    TextX,
    TextXActionType,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { expect, it } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { buildDocumentReviewActions, validateDocumentReviewSubmission } from '../../../services/doc-review.service';

it.each(['accepted', 'rejected'] as const)('returns the archived result for an opposite vote on the same source group (%s)', (result) => {
    const source = createDocumentData('decided-card', { dataStream: 'XY\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'paragraph' }] });
    const members = ['left', 'marker'];
    const author = { id: 'reader', name: 'Reader' };
    const entry = { result, author, date: '2026-01-01' };
    source.review = { schemaVersion: 2, decisions: { left: { ...entry, groupRevisionIds: members }, marker: { ...entry } } };
    const bed = createTestBed(source);
    try {
        const same = result === 'accepted' ? 'accept' : 'reject';
        const opposite = same === 'accept' ? 'reject' : 'accept';
        const vote = { kind: 'decision', decision: opposite, revisionId: 'left', groupRevisionIds: members, author, date: entry.date } as const;
        const validate = (groupRevisionIds: string[], userId = author.id) =>
            validateDocumentReviewSubmission(bed.doc, '', null, { ...vote, groupRevisionIds }, userId);
        expect(() => validate(members)).toThrow(expect.objectContaining({ cause: { reviewDecision: { revisionId: 'left', result } } }));
        expect(buildDocumentReviewActions(bed.doc, '', { ...vote, decision: same })).toBeNull();
        expect(() => validate(['left', 'unknown'])).toThrow(expect.objectContaining({ message: 'Conflicting revision group decision.' }));
        expect(() => validate(members, 'other-user')).toThrow('identity mismatch');
        const archived = bed.doc.getSnapshot().review!.decisions!;
        archived.marker.segmentId = 'another-story';
        expect(() => validate(members)).toThrow('Conflicting revision group decision.');
        delete archived.marker.segmentId;
        bed.doc.getBody()!.revisions = { marker: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } };
        expect(() => validate(members)).toThrow('Conflicting revision group decision.');
    } finally {
        bed.univer.dispose();
    }
});

it('keeps the forward paragraph decision stable when it builds Undo and accepts the previous wire format', () => {
    const source = createDocumentData('paragraph-undo', {
        dataStream: 'X\rY\r\n',
        paragraphs: [{ startIndex: 1, paragraphId: 'para_x' }, { startIndex: 3, paragraphId: 'para_y' }],
        revisions: { mark: { kind: 'insertParagraphMark', author: { name: 'A' }, spans: [{ start: 1, end: 2 }] } },
    });
    const bed = createTestBed(source);
    try {
        const vote = { kind: 'decision', decision: 'reject', revisionId: 'mark', author: { id: 'r', name: 'Reader' }, date: '2026-01-01' } as const;
        const wire = JSON.parse(JSON.stringify(buildDocumentReviewActions(bed.doc, '', vote))) as JSONXActions;
        const original = JSON.stringify(wire);
        JSON1.type.readCursor(wire).traverse(null, (component) => {
            if (component.et !== TextX.id) return;
            const deletion = (component.e as TextXAction[]).find((action) => action.t === TextXActionType.DELETE)!;
            const inverse = TextX.invert([deletion]);
            expect(inverse.find((action) => action.t === TextXActionType.INSERT)?.body).toMatchObject({
                [PRESERVE_INSERTED_PARAGRAPH_IDS]: true,
                [RESTORE_INSERTED_PARAGRAPH_IDS]: true,
            });
        });
        expect(JSON.stringify(wire)).toBe(original);
        const validate = () => validateDocumentReviewSubmission(bed.doc, '', wire, vote, 'r');
        expect(validate).not.toThrow();
        JSON1.type.readCursor(wire).traverse(null, (component) => {
            if (component.et !== TextX.id) return;
            const deletion = (component.e as TextXAction[]).find((action) => action.t === TextXActionType.DELETE)!;
            const before = deletion.body!;
            Reflect.set(before, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
            expect(validate).toThrow();
            Reflect.set(before, RESTORE_INSERTED_PARAGRAPH_IDS, true);
            expect(validate).not.toThrow();
            before.paragraphs![0].paragraphId = 'unrelated';
            expect(validate).toThrow();
        });
    } finally {
        bed.univer.dispose();
    }
});

it.each(['native', 'nested', 'separate', 'online'] as const)('groups imported text across a paragraph mark only while continuous (%s)', (mode) => {
    const author = { name: 'A' };
    const origin = (id: string, order: number) => mode === 'online' ? undefined : { id, order, part: 'word/document.xml' };
    const source = createDocumentData('paragraph-card', {
        dataStream: 'X\rY\r\n',
        paragraphs: [{ startIndex: 1, paragraphId: 'para_x' }, { startIndex: 3, paragraphId: 'para_y' }],
        revisions: {
            x: { kind: 'insert', author, spans: [{ start: 0, end: 1 }], source: origin('8', 0) },
            p: { kind: 'insertParagraphMark', author, spans: [{ start: 1, end: 2 }], source: origin('7', 2) },
            y: { kind: 'insert', author, spans: [{ start: 2, end: 3 }], source: origin('9', 3) },
            ...(mode === 'nested' || mode === 'separate'
                ? {
                    z: { kind: 'delete' as const, author: { name: 'B' }, at: { offset: 1, bias: 'left' as const }, source: origin('6', 1), fragment: { dataStream: 'Z' }, sourceSpans: mode === 'nested' ? [{ revisionId: 'x', start: 0, end: 1 }] : undefined },
                }
                : {}),
        },
    });
    const bed = createTestBed(source);
    try {
        const groups = getDocumentReviewCardGroups(bed.doc.getBody()!);
        expect(groups.get('x')).toEqual(mode === 'native' || mode === 'nested' ? ['x', 'p', 'y'] : ['x']);
        if (mode === 'separate') expect(groups.get('p')).toEqual(['p', 'y']);
        if (mode === 'online') expect(groups.size).toBe(3);
        if (mode === 'separate' || mode === 'nested') expect(groups.get('z')).toEqual(['z']);
    } finally {
        bed.univer.dispose();
    }
});

it.each([true, false])('checks annotation-card membership again after a direct edit (same author: %s)', async (same) => {
    const source = createDocumentData('annotation-card', {
        dataStream: 'X\bY\r\n',
        paragraphs: [{ startIndex: 3, paragraphId: 'para_one' }],
        customBlocks: [{ startIndex: 1, blockId: 'marker', blockType: BlockType.ANNOTATION_REFERENCE }],
        revisions: {
            left: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 0, end: 1 }] },
            marker: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 1, end: 2 }] },
            right: { kind: 'insert', author: { name: same ? 'A' : 'B' }, spans: [{ start: 2, end: 3 }] },
        },
    });
    const bed = createTestBed(source);
    try {
        const doc = bed.univerAPI.getActiveDocument()!;
        const members = same ? ['left', 'marker', 'right'] : ['left', 'marker'];
        expect(getDocumentReviewCardGroups(bed.doc.getBody()!).get('left')).toEqual(members);
        await doc.getPermission().setPoint(UnitAction.Edit, true);
        expect(doc.insertText(1, ' ', '', 'direct')).toBe(true);
        expect(() => buildDocumentReviewActions(bed.doc, '', {
            kind: 'decision',
            decision: 'reject',
            author: { name: 'Reader' },
            date: '2026-01-01T00:00:00Z',
            revisionId: 'left',
            groupRevisionIds: members,
        })).toThrow('changed revision group');
        const after = doc.save();
        expect(Object.keys(after.body!.revisions!)).toHaveLength(3);
        expect(after.review?.decisions).toBeUndefined();
        expect(getDocumentReviewSchema({ body: { ...source.body!, revisions: undefined } })).toBe(0);
    } finally {
        bed.univer.dispose();
    }
});
