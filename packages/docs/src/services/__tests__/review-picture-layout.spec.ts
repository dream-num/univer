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

import type { IDocumentBody, JSONXActions } from '@univerjs/core';
import {
    BuildTextUtils,
    DrawingTypeEnum,
    getRichTextEditPath,
    JSONX,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    TextXActionType,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { describe, expect, it } from 'vitest';
import { createDocumentData, createTestBed } from '../../facade/__tests__/create-test-bed';
import {
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    DocReviewService,
    validateDocumentReviewSubmission,
} from '../doc-review.service';

const author = { id: 'ada', name: 'Ada' };
const reviewer = { id: 'bea', name: 'Bea' };

describe.each(['', 'header', 'footer', 'note'])('tracked drawing in story "%s"', (segmentId) => {
    function fixture(drawingType = DrawingTypeEnum.DRAWING_IMAGE) {
        const body: IDocumentBody = { dataStream: 'Story\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'story' }] };
        const source = createDocumentData('review-drawing', { ...body });
        source.headers = { header: { headerId: 'header', body } };
        source.footers = { footer: { footerId: 'footer', body } };
        source.notes = { note: { noteId: 'note', type: 'footnote', body } };
        const bed = createTestBed(source);
        const { doc } = bed;
        const content = () => doc.getSelfOrHeaderFooterModel(segmentId)!.getBody()!;
        const resources = () => segmentId === 'note' ? doc.getSnapshot().notes!.note : doc.getSnapshot();
        const makeDrawing = (drawingId: string) => ({
            drawingId,
            drawingType,
            unitId: source.id,
            subUnitId: source.id,
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: { size: { width: 120, height: 80 }, angle: 0, positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 } },
        });
        const add = (id: string) => BuildTextUtils.drawing.add({
            selection: { startOffset: 1, endOffset: 1, collapsed: true, segmentId },
            documentDataModel: doc,
            drawings: [makeDrawing(id)],
        }) || null;
        function suggest(actions: JSONXActions, writer = author) {
            const op = buildSuggestedDocumentEdit(doc, segmentId, actions, writer);
            validateDocumentReviewSubmission(doc, segmentId, JSON.parse(JSON.stringify(op.actions)), op.submission, writer.id);
            doc.apply(op.actions);
            return op.submission.revisionIds;
        }
        const decide = (revisionId: string, decision: 'accept' | 'reject') => {
            const vote = { revisionId, decision, kind: 'decision', author: reviewer, date: '2026-11-29T10:00:00Z' } as const;
            const result = buildDocumentReviewActions(doc, segmentId, vote);
            validateDocumentReviewSubmission(doc, segmentId, JSON.parse(JSON.stringify(result)), vote, reviewer.id);
            doc.apply(result);
        };
        const remove = () => BuildTextUtils.drawing.remove(doc.getSnapshot(), [{ startOffset: 1, endOffset: 2, collapsed: false }], content(), segmentId)
            .reduce<JSONXActions>((op, next) => JSONX.compose(op, next), JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 1 },
                { t: TextXActionType.DELETE, len: 1 },
            ], getRichTextEditPath(doc, segmentId)));
        return { bed, content, resources, add, suggest, remove, decide };
    }

    it.each([
        ['srcRect', { left: 5, right: 10, top: 0, bottom: 0 }],
        ['prstGeom', 'ellipse'],
        ['adjustValues', { adj: 5000 }],
    ] as const)('invalidates captured decisions when the saved picture changes %s', async (key, value) => {
        const { bed, add, suggest, resources } = fixture();
        try {
            const [id] = suggest(add('picture'));
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            const change = doc.getTrackedChangeById(id, segmentId)!;
            const prefix = segmentId === 'note' ? ['notes', 'note'] : [];
            bed.doc.apply(JSONX.getInstance().insertOp([...prefix, 'drawings', 'picture', key], value));
            expect(() => change.reject()).toThrow('Refresh');
            expect(() => change.accept()).toThrow('Refresh');
            expect(resources().drawings?.picture).toHaveProperty(key, value);
            expect(doc.getTrackedChangeById(id, segmentId)!.accept()).toBe(true);
        } finally {
            bed.univer.dispose();
        }
    });

    it('checks the owning drawing store when reviewing a captured insertion', async () => {
        const { bed, add, suggest, resources } = fixture();
        try {
            const [id] = suggest(add('picture'));
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            const cards = doc.getTrackedChanges(segmentId);
            const change = doc.getTrackedChangeById(id, segmentId)!;
            const prefix = segmentId === 'note' ? ['notes', 'note'] : [];
            const path = [...prefix, 'drawings', 'picture', 'docTransform', 'angle'];
            bed.doc.apply(JSONX.getInstance().replaceOp(path, 0, 90));
            expect(() => cards[0].reject()).toThrow('Refresh');
            expect(() => change.accept()).toThrow('Refresh');
            expect(resources().drawings?.picture.docTransform.angle).toBe(90);
            expect(doc.getTrackedChangeById(id, segmentId)!.reject()).toBe(true);
            expect(resources().drawings?.picture).toBeUndefined();
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('keeps the picture available until a deletion is resolved with %s', (vote) => {
        const { bed, content, resources, add, suggest, remove, decide } = fixture();
        try {
            const [insertion] = suggest(add('picture'));
            decide(insertion, 'accept');
            const [deletion] = suggest(remove(), reviewer);
            expect(resources().drawings?.picture?.drawingId).toBe('picture');
            expect(content().revisions?.[deletion]).toMatchObject({ kind: 'delete', fragment: { customBlocks: [{ startIndex: 0, blockId: 'picture' }] } });
            decide(deletion, vote);
            expect(content().dataStream).toBe(vote === 'accept' ? 'Story\r\n' : 'S\btory\r\n');
            expect(resources().drawingsOrder).toEqual(vote === 'accept' ? [] : ['picture']);
            expect(!!resources().drawings?.picture).toBe(vote === 'reject');
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([
        [DrawingTypeEnum.DRAWING_IMAGE, 'pictureLayout'],
        [DrawingTypeEnum.DRAWING_SHAPE, 'drawingLayout'],
        [DrawingTypeEnum.DRAWING_GROUP, 'drawingLayout'],
        [DrawingTypeEnum.DRAWING_CHART, 'drawingLayout'],
        [DrawingTypeEnum.DRAWING_SMART_ART, 'drawingLayout'],
    ] as const)('resizes an existing drawing of type %s without a Word revision', (type, preparation) => {
        const { bed, resources, add, suggest, decide } = fixture(type);
        try {
            const [insertion] = suggest(add('picture'));
            decide(insertion, 'accept');
            const json = JSONX.getInstance();
            const prefix = segmentId === 'note' ? ['notes', 'note', 'drawings', 'picture'] : ['drawings', 'picture'];
            const resize = json.replaceOp([...prefix, 'docTransform', 'size'], { width: 120, height: 80 }, { width: 150, height: 100 });
            const service = bed.get(DocReviewService);
            service.setWriteMode(bed.doc, 'suggest');
            const mode = (actions: JSONXActions) => service.getMutationWriteMode(bed.doc, segmentId, actions);
            expect(mode(resize)).toBe('direct');
            expect(mode(JSONX.compose(resize, json.insertOp([...prefix, 'description'], 'other')))).toBe('suggest');
            expect(() => buildSuggestedDocumentEdit(bed.doc, segmentId, resize, author)).toThrow();
            const submission = JSON.parse(JSON.stringify({ kind: 'suggest', author, date: '2026-12-14T00:00:00Z', preparation, revisionIds: [] }));
            expect(() => validateDocumentReviewSubmission(bed.doc, segmentId, resize, submission, author.id)).toThrow();
            bed.doc.apply(resize);
            expect(resources().drawings?.picture.docTransform.size).toEqual({ width: 150, height: 100 });
            const angle = [...prefix, 'docTransform', 'angle'];
            const rotation = json.replaceOp(angle, 0, 15);
            expect(mode(rotation)).toBe('direct');
            expect(mode(json.replaceOp(angle, 0, '15'))).toBe('suggest');
            expect(() => validateDocumentReviewSubmission(bed.doc, segmentId, rotation, submission, author.id)).toThrow();
            bed.doc.apply(rotation);
            expect(resources().drawings?.picture.docTransform.angle).toBe(15);
        } finally {
            bed.univer.dispose();
        }
    });

    it('validates a drawing removal transformed against an unrelated text insertion', () => {
        const { bed, add, suggest, remove, decide } = fixture(DrawingTypeEnum.DRAWING_SHAPE);
        try {
            const [insertion] = suggest(add('picture'));
            decide(insertion, 'accept');
            const [revisionId] = suggest(remove(), reviewer);
            const vote = { revisionId, decision: 'accept', kind: 'decision', author, date: '2026-11-29T10:00:00Z' } as const;
            const decision = buildDocumentReviewActions(bed.doc, segmentId, vote);
            const peer = JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 4 },
                { t: TextXActionType.INSERT, len: 1, body: { dataStream: 'A' } },
            ], getRichTextEditPath(bed.doc, segmentId));
            const wire = JSON.parse(JSON.stringify(JSONX.transform(decision, peer, 'right')));
            bed.doc.apply(peer);
            expect(() => validateDocumentReviewSubmission(bed.doc, segmentId, wire, vote, author.id)).not.toThrow();
            const extra = JSONX.compose(wire, JSONX.getInstance().removeOp(['drawings', 'other'], true));
            expect(() => validateDocumentReviewSubmission(bed.doc, segmentId, extra, vote, author.id)).toThrow();
        } finally {
            bed.univer.dispose();
        }
    });

    it('releases a rejected insertion and cancels a writer’s own newly inserted picture', () => {
        const { bed, content, resources, add, suggest, remove, decide } = fixture();
        try {
            const [insertion] = suggest(add('picture'));
            decide(insertion, 'reject');
            expect(resources().drawingsOrder).toEqual([]);
            suggest(add('second'));
            expect(suggest(remove())).toEqual([]);
            expect(Object.keys(content().revisions ?? {})).toEqual([]);
            expect(resources().drawingsOrder).toEqual([]);
            expect(resources().drawings?.second).toBeUndefined();
        } finally {
            bed.univer.dispose();
        }
    });
});
