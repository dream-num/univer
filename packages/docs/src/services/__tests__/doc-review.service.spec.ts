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

import type { IDocumentBody, IDocumentInsertRevision, JSONXActions, TextXAction } from '@univerjs/core';
import {
    BlockType,
    BooleanNumber,
    CustomRangeType,
    DrawingTypeEnum,
    getBodySliceForTextXAction,
    getDocumentReviewCardGroups,
    getDocumentReviewDecisionDependencies,
    getRichTextEditPath,
    hasDocumentReviewData,
    ICommandService,
    JSON1,
    JSONX,
    PositionedObjectLayoutType,
    PRESERVE_INSERTED_PARAGRAPH_IDS,
    RESTORE_INSERTED_PARAGRAPH_IDS,
    TextX,
    TextXActionType,
    trackDocumentTextActions,
    UpdateDocsAttributeType,
    WrapTextType,
} from '@univerjs/core';
import { getDocumentRevisionLayout, setDocumentReviewView } from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { ReviewDocumentRevisionCommand } from '../../commands/commands/review-document-revision.command';
import { createDocumentData, createDrawingData, createTestBed } from '../../facade/__tests__/create-test-bed';
import {
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    DocReviewService,
    getDocumentReviewCardContent,
    getDocumentReviewContentIndex,
    getDocumentRevisionContent,
    validateDocumentReviewSubmission,
} from '../doc-review.service';

const writer = { id: 'bea', name: 'Bea' };

it.each([
    ['picture', 'resize', true],
    ['picture', 'rotate', true],
    ['picture', 'position', true],
    ['picture', 'flip', true],
    ['picture', 'wrap', true],
    ['picture', 'wrapSide', true],
    ['picture', 'behind', true],
    ['picture', 'reflow', false],
    ['other', 'resize', false],
    ['other', 'rotate', false],
] as const)('checks whether a change to %s invalidates the captured decision (%s)', async (id, change, stale) => {
    const data = createDocumentData('image-layout', {
        dataStream: '\b\b\r\n',
        customBlocks: ['picture', 'other'].map((blockId, startIndex) => ({ blockId, startIndex, blockType: BlockType.DRAWING })),
        revisions: { image: { kind: 'insert', author: writer, spans: [{ start: 0, end: 1 }] } },
    });
    data.drawingsOrder = ['picture', 'other'];
    data.drawings = Object.fromEntries(data.drawingsOrder.map((key) => [key, {
        ...createDrawingData(data.id, key),
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        layoutType: change === 'behind' ? PositionedObjectLayoutType.WRAP_NONE : PositionedObjectLayoutType.WRAP_SQUARE,
        wrapText: WrapTextType.BOTH_SIDES,
        behindDoc: BooleanNumber.FALSE,
    }]));
    const bed = createTestBed(data);
    onTestFinished(() => bed.univer.dispose());
    const doc = bed.univerAPI.getActiveDocument()!;
    await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
    const cards = doc.getAllTrackedChanges();
    const drawing = data.drawings[id];
    const { docTransform } = drawing;
    const changes = {
        resize: { docTransform: { ...docTransform, size: { width: 200, height: 100 } } },
        rotate: { docTransform: { ...docTransform, angle: 90 } },
        position: { docTransform: { ...docTransform, positionH: { ...docTransform.positionH, posOffset: 70 } } },
        flip: { docTransform: { ...docTransform, flipX: true } },
        wrap: { layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM },
        wrapSide: { wrapText: WrapTextType.RIGHT },
        behind: { behindDoc: BooleanNumber.TRUE },
        reflow: { transform: { left: 100, top: 80 } },
    };
    const updated = { ...drawing, ...changes[change] };
    bed.doc.apply(JSONX.getInstance().replaceOp(['drawings', id], drawing, updated));
    if (stale) {
        expect(() => cards[0].reject()).toThrow('Refresh');
        expect(doc.save().drawings?.[id]).toMatchObject(updated);
        expect(doc.getTrackedChangeById('image')!.reject()).toBe(true);
    } else {
        expect(cards[0].reject()).toBe(true);
    }
    expect(doc.save().drawingsOrder).toEqual(['other']);
});

it('stops at a cycle when an unanchored text box belongs to a malformed group', () => {
    const data = createDocumentData('cyclic-box', { dataStream: 'Body\r\n' });
    data.drawings = {
        box: {
            ...createDrawingData(data.id, 'box'),
            groupId: 'parent',
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            textBox: { body: { dataStream: 'X\r\n' } },
        },
        parent: { ...createDrawingData(data.id, 'parent'), drawingType: DrawingTypeEnum.DRAWING_GROUP, groupId: 'box' },
    };
    const bed = createTestBed(data);
    onTestFinished(() => bed.univer.dispose());
    expect(bed.get(DocReviewService).getNavigationRange(bed.doc, {
        segmentId: 'textBox/box',
        startOffset: 0,
        endOffset: 1,
        collapsed: false,
    })).toBeUndefined();
});

it.each([true, false])('prefers a live text box ancestor in either drawing order (live first: %s)', (liveFirst) => {
    const data = createDocumentData('shared-child', {
        dataStream: 'A\bB\r\n',
        customBlocks: [{ startIndex: 1, blockId: 'live' }],
        revisions: {
            removed: {
                kind: 'delete',
                author: writer,
                at: { offset: 2, bias: 'left' },
                fragment: { dataStream: '\b', customBlocks: [{ startIndex: 0, blockId: 'gone' }] },
            },
        },
    });
    const parent = (id: string) => ({
        ...createDrawingData(data.id, id),
        textBox: { body: { dataStream: '\b\r\n', customBlocks: [{ startIndex: 0, blockId: 'child' }] } },
    });
    data.drawings = {
        ...(liveFirst ? { live: parent('live'), gone: parent('gone') } : { gone: parent('gone'), live: parent('live') }),
        child: {
            ...createDrawingData(data.id, 'child'),
            textBox: { body: {
                dataStream: 'X\r\n',
                revisions: { edit: { kind: 'insert', author: writer, spans: [{ start: 0, end: 1 }] } },
            } },
        },
    };
    const bed = createTestBed(data);
    onTestFinished(() => bed.univer.dispose());
    const review = bed.get(DocReviewService);
    const live = { startOffset: 1, endOffset: 2, segmentId: '', collapsed: false };
    expect(review.getNavigationRange(bed.doc, 'edit')).toEqual(live);
    expect(review.getNavigationRange(bed.doc, { ...live, segmentId: 'textBox/child' })).toEqual(live);
});

it('compares only the tracked rich text and checks its inline resource identity across a large gap', () => {
    const gap = 'untracked '.repeat(100_000);
    const style = { bl: 1 as const, cl: { rgb: '#123456' } };
    const body: IDocumentBody = {
        dataStream: 'X\b\r\n',
        textRuns: [{ st: 0, ed: 2, ts: style }],
        customBlocks: [{ startIndex: 1, blockId: 'original-image' }],
    };
    const original: IDocumentInsertRevision = { kind: 'insert', author: { id: 'alice', name: 'Alice' }, spans: [{ start: 0, end: 2 }] };
    const second = gap.length + 1;
    const split = { ...original, spans: [{ start: 0, end: 1 }, { start: second, end: second + 1 }] };
    const latest: IDocumentBody = {
        dataStream: `X${gap}\b\r\n`,
        textRuns: [{ st: 0, ed: 1, ts: style }, { st: second, ed: second + 1, ts: style }],
        customBlocks: [{ startIndex: second, blockId: 'original-image' }],
    };
    const content = getDocumentRevisionContent(body, original);
    expect(getDocumentRevisionContent(latest, split)).toBe(content);
    const reordered = { cl: style.cl, bl: style.bl };
    expect(getDocumentRevisionContent({
        ...latest,
        textRuns: latest.textRuns!.map((run) => ({ ...run, ts: reordered })),
    }, { ...split, author: { name: 'Alice', id: 'alice' } })).toBe(content);
    expect(content).toContain('original-image');
    expect(content).toContain('#123456');
    expect(content).not.toContain('untracked');
    expect(getDocumentRevisionContent({ ...latest, customBlocks: [{ startIndex: second, blockId: 'replacement-image' }] }, split)).not.toBe(content);
    expect(getDocumentRevisionContent({ ...latest, textRuns: [{ st: 0, ed: 1, ts: style }] }, split)).not.toBe(content);
});

function fixture(segmentId: string, paragraphId = 'story') {
    const body: IDocumentBody = { dataStream: 'Univer\r\n', paragraphs: [{ startIndex: 6, paragraphId }], textRuns: [{ st: 0, ed: 2, ts: { it: 1 } }, { st: 4, ed: 6, ts: { fs: 16 } }], sectionBreaks: [{ startIndex: 7, sectionId: 'section' }] };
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

it.each(['from', 'to'] as const)('rejects an asymmetric Word text move from its %s card using the destination runs', (card) => {
    const text = '新🙂';
    for (const forward of [true, false]) {
        const stream = forward ? `left||${text}right\r\n` : `left${text}||right\r\n`;
        const start = stream.indexOf(text);
        const snapshot = createDocumentData('moved-runs', {
            dataStream: stream,
            textRuns: [{ st: start, ed: start + text.length, ts: { bl: 1 } }],
            revisions: {
                from: { kind: 'delete', author: writer, moveId: 'edit', at: { offset: stream.indexOf('||') + 1, bias: 'left' }, source: { part: 'word/document.xml', id: '4' }, fragment: { dataStream: 'old text' } },
                to: { kind: 'insert', author: writer, moveId: 'edit', source: { part: 'word/document.xml', id: '6' }, spans: [{ start, end: start + text.length }] },
            },
        });
        const bed = createTestBed(snapshot);
        try {
            const vote = { kind: 'decision' as const, decision: 'reject' as const, author: writer, revisionId: card, date: '2026-12-07' };
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            const undo = JSONX.invertWithDoc(actions, bed.doc.getSnapshot());
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
            bed.doc.apply(actions);
            const body = bed.doc.getBody()!;
            expect(body.dataStream).toBe(`left|${text}|right\r\n`);
            expect(body.textRuns?.some((r) => r.st <= 5 && r.ed >= 5 + text.length && r.ts?.bl === 1)).toBe(true);
            expect(Object.keys(body.revisions ?? {})).toEqual([]);
            bed.doc.apply(undo);
            expect(bed.doc.getBody()!.dataStream).toBe(stream);
            expect(bed.doc.getBody()!.revisions?.from).toMatchObject({ fragment: { dataStream: 'old text' } });
            bed.doc.apply(actions);
            expect(bed.doc.getBody()!.dataStream).toBe(`left|${text}|right\r\n`);
        } finally {
            bed.univer.dispose();
        }
    }
});

it.each(['from', 'to'] as const)('keeps child edits and the adjacent outside deletion ordered when voting on %s', (card) => {
    for (const decision of ['accept', 'reject'] as const) {
        const body: IDocumentBody = { dataStream: 'TDxS!\r\n', revisions: {
            to: { kind: 'insert', moveId: 'pair', author: writer, spans: [{ start: 0, end: 1 }], moveRange: { start: 0, end: 3, children: ['inside'] } },
            inside: { kind: 'insert', author: writer, spans: [{ start: 1, end: 2 }] },
            outside: { kind: 'delete', author: writer, order: 6, at: { offset: 3, bias: 'right' }, fragment: { dataStream: 'O' } },
            from: { kind: 'delete', moveId: 'pair', author: writer, source: { part: 'word/document.xml', order: 7 }, at: { offset: 3, bias: 'right' }, fragment: { dataStream: 'old' }, moveRange: { start: 3, end: 4, children: ['discard'] } },
            discard: { kind: 'delete', author: writer, at: { offset: 3, bias: 'left' }, fragment: { dataStream: 'unused' } },
        } };
        const bed = createTestBed(createDocumentData('move-range', body));
        try {
            const initial = structuredClone(bed.doc.getBody());
            const vote = { kind: 'decision', revisionId: card, decision, author: writer, date: '2026-12-07' } as const;
            const op = buildDocumentReviewActions(bed.doc, '', vote);
            const inverse = JSONX.invertWithDoc(op, bed.doc.getSnapshot());
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(op)), vote, writer.id);
            bed.doc.apply(op);
            expect(bed.doc.getBody()?.dataStream).toBe('TDx!\r\n');
            expect(bed.doc.getBody()?.revisions?.outside).toMatchObject({ at: { offset: decision === 'accept' ? 3 : 0 } });
            expect(bed.doc.getBody()?.revisions?.inside).toMatchObject({ spans: [{ start: 1, end: 2 }] });
            expect(bed.doc.getSnapshot().review?.decisions?.discard.result).toBe('invalidated');
            bed.doc.apply(inverse);
            expect(bed.doc.getBody()).toEqual(initial);
            bed.doc.apply(op);
            expect(Object.keys(bed.doc.getBody()?.revisions ?? {}).sort()).toEqual(['inside', 'outside']);
        } finally {
            bed.univer.dispose();
        }
    }
});

it('replays a relocated paragraph with the same identity after its held prefix was independently restored', () => {
    const body: IDocumentBody = { dataStream: 'A\rB\rS\r!\r\n', paragraphs: [{ startIndex: 1, paragraphId: 'first' }, { startIndex: 3, paragraphId: 'moved' }, { startIndex: 5, paragraphId: 'source' }, { startIndex: 7, paragraphId: 'last' }], revisions: {
        to: { kind: 'insert', author: writer, moveId: 'm', spans: [{ start: 2, end: 4 }], moveRange: { start: 2, end: 4, children: ['prefix'] } },
        prefix: { kind: 'delete', author: writer, at: { offset: 2, bias: 'left' }, fragment: { dataStream: 'held' } },
        from: { kind: 'delete', author: writer, moveId: 'm', at: { offset: 4, bias: 'right' }, fragment: { dataStream: '' }, moveRange: { start: 4, end: 6, children: [] } },
    } };
    const [first, second] = [1, 2].map(() => createTestBed(createDocumentData('replay-move', structuredClone(body))));
    try {
        for (const id of ['prefix', 'from']) {
            const submission = { kind: 'decision', revisionId: id, decision: 'reject', author: writer, date: '2026-12-07' } as const;
            const op = buildDocumentReviewActions(first.doc, '', submission);
            const wire = JSON.parse(JSON.stringify(op));
            validateDocumentReviewSubmission(second.doc, '', wire, submission, writer.id);
            first.doc.apply(op);
            second.doc.apply(wire);
        }
        expect(second.doc.getBody()).toEqual(first.doc.getBody());
        expect(second.doc.getBody()?.dataStream).toBe('A\rheldB\r!\r\n');
        expect(second.doc.getBody()?.paragraphs?.find((p) => p.startIndex === 7)?.paragraphId).toBe('moved');
    } finally {
        first.univer.dispose();
        second.univer.dispose();
    }
});

it('keeps text typed after the closing token of a moved table in the following paragraph', () => {
    const grid = '\x1A\x1B\x1CX\r\n\x1D\x0E\x0F';
    const start = grid.length + 1;
    const body: IDocumentBody = { dataStream: `${grid}\r${grid}中文QA\r\n`, tables: [{ tableId: 'target', startIndex: 0, endIndex: grid.length }, { tableId: 'source', startIndex: start, endIndex: start + grid.length }], revisions: {
        to: { kind: 'insert', author: writer, moveId: 'table', spans: [{ start: 0, end: start }], moveRange: { start: 0, end: start, tableId: 'target', children: [] } },
        from: { kind: 'delete', author: writer, moveId: 'table', at: { offset: start, bias: 'left' }, fragment: { dataStream: '' }, moveRange: { start, end: start + grid.length + 5, tableId: 'source', children: [] } },
        typed: { kind: 'insert', author: writer, spans: [{ start: start + grid.length, end: start + grid.length + 4 }] },
    } };
    const bed = createTestBed(createDocumentData('table-end', body));
    try {
        const vote = { kind: 'decision', revisionId: 'from', decision: 'accept', author: writer, date: '2026-12-07' } as const;
        const actions = buildDocumentReviewActions(bed.doc, '', vote);
        validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
        bed.doc.apply(actions);
        expect(bed.doc.getBody()?.dataStream).toBe(`${grid}\r中文QA\r\n`);
        expect(bed.doc.getBody()?.revisions?.typed).toMatchObject({ spans: [{ start, end: start + 4 }] });
        expect(bed.doc.getBody()?.tables?.map((t) => t.tableId)).toEqual(['target']);
    } finally {
        bed.univer.dispose();
    }
});

it('keeps an empty moved destination on its side of an independently restored paragraph mark', () => {
    const body: IDocumentBody = { dataStream: 'old\r\n', revisions: {
        mark: { kind: 'deleteParagraphMark', author: writer, order: 1, at: { offset: 0, bias: 'left' }, fragment: { dataStream: '\r' } },
        to: { kind: 'insert', author: writer, moveId: 'nested', spans: [], moveRange: { start: 0, end: 0, nestedText: true, children: ['held'] } },
        held: { kind: 'delete', author: writer, order: 0, at: { offset: 0, bias: 'left' }, fragment: { dataStream: 'new' } },
        from: { kind: 'delete', author: writer, order: 2, moveId: 'nested', at: { offset: 0, bias: 'left' }, fragment: { dataStream: '' }, moveRange: { start: 0, end: 3, nestedText: true, children: [] } },
    } };
    const bed = createTestBed(createDocumentData('held-destination', body));
    try {
        const submission = { kind: 'decision', revisionId: 'mark', decision: 'reject', author: writer, date: '2026-12-07' } as const;
        bed.doc.apply(buildDocumentReviewActions(bed.doc, '', submission));
        expect(bed.doc.getBody()?.revisions?.to.moveRange).toMatchObject({ start: 0, end: 0 });
        expect(bed.doc.getBody()?.revisions?.from.moveRange).toMatchObject({ start: 1, end: 4 });
    } finally {
        bed.univer.dispose();
    }
});

it('validates a historical rejection with a different order of independent sibling deletions', () => {
    const deletion = (order: number, text: string) => ({
        kind: 'delete' as const,
        at: { offset: 1, bias: 'left' as const },
        order,
        author: writer,
        fragment: { dataStream: text },
    });
    const bed = createTestBed(createDocumentData('archive', { dataStream: 'AB\r\n', revisions: {
        first: deletion(0, '一'),
        second: deletion(1, '二'),
        third: deletion(2, '三'),
    } }));
    try {
        const vote = { kind: 'decision', revisionId: 'first', decision: 'reject', author: writer, date: '2026-12-06T00:00:00Z' } as const;
        const canonical = buildDocumentReviewActions(bed.doc, '', vote);
        const wire = JSON.parse(JSON.stringify(canonical));
        let reordered = false;
        JSON1.type.readCursor(wire).traverse(null, (component) => {
            if (!Array.isArray(component.e)) return;
            for (const action of component.e as TextXAction[]) {
                if (action.t !== TextXActionType.RETAIN || !action.revisionUpdates?.[0].decisionDependencies) continue;
                const [decision, second, third] = action.revisionUpdates;
                action.revisionUpdates = [decision, third, second];
                decision.decisionDependencies!.reverse();
                reordered = true;
            }
        });
        expect(reordered).toBe(true);
        validateDocumentReviewSubmission(bed.doc, '', wire, vote, writer.id);
        expect(JSONX.apply(bed.doc.getSnapshot(), wire)).toEqual(JSONX.apply(bed.doc.getSnapshot(), canonical));
        const changedText = JSON.parse(JSON.stringify(wire, (key, value) => key === 'dataStream' && value === '三' ? '改' : value));
        const duplicate = JSON.parse(JSON.stringify(wire, (key, value) => key === 'revisionId' && value === 'third' ? 'second' : value));
        expect(() => validateDocumentReviewSubmission(bed.doc, '', changedText, vote, writer.id)).toThrow();
        expect(() => validateDocumentReviewSubmission(bed.doc, '', duplicate, vote, writer.id)).toThrow();
    } finally {
        bed.univer.dispose();
    }
});

it.each(['', 'header', 'footer', 'note'])('requires the original paragraph identity for a new split in "%s"', (segmentId) => {
    const { bed, content, decide } = fixture(segmentId, 'para_original');
    try {
        const edit: TextXAction[] = [
            { t: TextXActionType.RETAIN, len: 2 },
            { t: TextXActionType.INSERT, len: 1, body: { dataStream: '\r', paragraphs: [{ startIndex: 0, paragraphId: 'para_added' }] } },
        ];
        const raw = JSONX.getInstance().editOp(edit, getRichTextEditPath(bed.doc, segmentId));
        const { actions, submission } = buildSuggestedDocumentEdit(bed.doc, segmentId, raw, writer);
        const wire = JSON.stringify(actions);
        expect(wire).toContain('"splitParagraphId":"para_original"');
        expect(wire).toContain('"createdParagraphId":"para_added"');
        for (const field of ['splitParagraphId', 'createdParagraphId']) {
            for (const splitId of [undefined, 'another-paragraph']) {
                const changed = JSON.parse(JSON.stringify(actions, (key, value) => key === field ? splitId : value));
                const submit = () => validateDocumentReviewSubmission(
                    bed.doc,
                    segmentId,
                    JSON.parse(JSON.stringify(changed)),
                    submission,
                    writer.id
                );
                expect(submit).toThrow('no longer matches');
                JSONX.invertWithDoc(changed, bed.doc.getSnapshot());
                expect(submit).toThrow('no longer matches');
            }
        }
        expect(content().paragraphs).toEqual([{ startIndex: 6, paragraphId: 'para_original' }]);
        const valid = JSON.parse(wire);
        validateDocumentReviewSubmission(bed.doc, segmentId, valid, submission, writer.id);
        JSONX.invertWithDoc(valid, bed.doc.getSnapshot());
        validateDocumentReviewSubmission(bed.doc, segmentId, JSON.parse(JSON.stringify(valid)), submission, writer.id);
        bed.doc.apply(valid);
        decide(submission.revisionIds[0], 'reject');
        expect(content().dataStream).toBe('Univer\r\n');
        expect(content().paragraphs).toEqual([{ startIndex: 6, paragraphId: 'para_original' }]);
    } finally {
        bed.univer.dispose();
    }
});

function insertBreak(at: number, paragraphId: string): TextXAction[] {
    const paragraphs = [{ startIndex: 0, paragraphId }];
    return [
        { t: TextXActionType.RETAIN, len: at },
        { t: TextXActionType.INSERT, len: 1, body: { dataStream: '\r', paragraphs } },
    ];
}

it.each(['', 'header', 'footer', 'note'])('checks split withdrawal identity in "%s"', (segmentId) => {
    const { bed, content, suggest } = fixture(segmentId, 'para_original');
    onTestFinished(() => bed.univer.dispose());
    suggest(insertBreak(2, 'para_added'));
    const edit: TextXAction[] = [{ t: TextXActionType.RETAIN, len: 2 }, { t: TextXActionType.DELETE, len: 1 }];
    const raw = JSONX.getInstance().editOp(edit, getRichTextEditPath(bed.doc, segmentId));
    const { actions, submission } = buildSuggestedDocumentEdit(bed.doc, segmentId, raw, writer);
    const validate = () => validateDocumentReviewSubmission(
        bed.doc,
        segmentId,
        JSON.parse(JSON.stringify(actions)),
        submission,
        writer.id
    );
    validate();
    JSONX.invertWithDoc(actions, bed.doc.getSnapshot());
    validate();
    const forged = JSON.parse(JSON.stringify(actions, (key, value) =>
        key === 'paragraphId' && value === 'para_original' ? 'para_other' : value));
    expect(() => validateDocumentReviewSubmission(bed.doc, segmentId, forged, submission, writer.id)).toThrow();
    bed.doc.apply(actions);
    expect(content().dataStream).toBe('Univer\r\n');
    expect(content().paragraphs).toEqual([{ startIndex: 6, paragraphId: 'para_original' }]);
    expect(content().revisions).toBeUndefined();
});

it.each([true, false])('keeps a peer card valid across a join but detects formatting edits (held: %s)', (held) => {
    const { bed, content, suggest, decide } = fixture('', 'para_original');
    onTestFinished(() => bed.univer.dispose());
    const [left] = suggest(insertBreak(2, 'para_middle'));
    const [right] = suggest(insertBreak(4, 'para_right'), { id: 'charlie', name: 'Charlie' });
    const remove: TextXAction[] = [{ t: TextXActionType.RETAIN, len: 4 }, { t: TextXActionType.DELETE, len: 1 }];
    const [deletion] = held ? suggest(remove) : [];
    const card = () => getDocumentReviewCardContent(content(), [deletion ?? right]);
    const before = card();
    decide(left, 'reject');
    expect(card()).toBe(before);
    const change = content().revisions![deletion ?? right];
    const paragraph = 'at' in change ? change.fragment.paragraphs![0] : content().paragraphs![0];
    expect(paragraph.paragraphId).toBe('para_original');
    paragraph.paragraphStyle = { headingId: 'later' };
    expect(card()).not.toBe(before);
});

it.each([0, 6])('validates the allocated ID after preparing undo at a paragraph boundary (%i)', (offset) => {
    const { bed, content } = fixture('', 'para_original');
    onTestFinished(() => bed.univer.dispose());
    const raw = JSONX.getInstance().editOp(insertBreak(offset, 'para_added'), getRichTextEditPath(bed.doc, ''));
    const { actions, submission } = buildSuggestedDocumentEdit(bed.doc, '', raw, writer);
    JSONX.invertWithDoc(actions, bed.doc.getSnapshot());
    const wire = JSON.parse(JSON.stringify(actions));
    validateDocumentReviewSubmission(bed.doc, '', wire, submission, writer.id);
    bed.doc.apply(wire);
    const mark = content().revisions![submission.revisionIds[0]];
    expect(mark).toMatchObject({ kind: 'insertParagraphMark', createdParagraphId: 'para_added' });
    expect(mark).not.toHaveProperty('splitParagraphId');
});

it('keeps a boundary break identifiable when rejecting an interior split before it', () => {
    const { bed, content, suggest, decide } = fixture('', 'para_original');
    onTestFinished(() => bed.univer.dispose());
    const [end] = suggest(insertBreak(6, 'para_end'));
    const [middle] = suggest(insertBreak(2, 'para_middle'));
    const before = getDocumentReviewCardContent(content(), [end]);
    decide(middle, 'reject');
    expect(getDocumentReviewCardContent(content(), [end])).toBe(before);
    expect(content().paragraphs?.map((p) => p.paragraphId)).toEqual(['para_end', 'para_original']);
    decide(end, 'reject');
    expect(content().paragraphs).toEqual([{ startIndex: 6, paragraphId: 'para_original' }]);
});

it('retains identity checks for a mark without an allocated paragraph ID', () => {
    const body: IDocumentBody = {
        dataStream: 'A\rB\r\n',
        paragraphs: [{ startIndex: 1, paragraphId: 'para_first' }, { startIndex: 3, paragraphId: 'para_last' }],
        revisions: { mark: { kind: 'insertParagraphMark', spans: [{ start: 1, end: 2 }], author: writer } },
    };
    const before = getDocumentReviewCardContent(body, ['mark']);
    body.paragraphs![0].paragraphId = 'para_other';
    expect(getDocumentReviewCardContent(body, ['mark'])).not.toBe(before);
});

it.each([['added', 'removed'], ['removed', 'added']])('rejects hidden field edits in either order, starting with %s', (first, second) => {
    const anchor = [{ start: 0, end: 1 }];
    const code = ' QUOTE "😀新" ';
    const offset = code.indexOf('新');
    const body: IDocumentBody = {
        dataStream: '\x1Fvalue\x1E\r\n',
        customRanges: [{ rangeType: CustomRangeType.FIELD, rangeId: 'quote', startIndex: 0, endIndex: 6, properties: { fieldType: 'QUOTE', instruction: code, cachedResult: 'value' } }],
        revisions: {
            removed: { kind: 'format', target: 'fieldCode', author: writer, spans: anchor, source: { part: 'body', order: 0 }, properties: [{ key: 'instruction', before: { offset, text: '旧' } }] },
            added: { kind: 'format', target: 'fieldCode', author: writer, spans: anchor, source: { part: 'body', order: 1 }, properties: [{ key: 'instruction', after: { offset, text: '新' } }] },
            visible: { kind: 'insert', author: writer, spans: [{ start: 1, end: 6 }] },
        },
    };
    const bed = createTestBed(createDocumentData('fields', body));
    try {
        expect(hasDocumentReviewData(bed.doc.getSnapshot())).toBe(true);
        setDocumentReviewView(bed.doc, 'original');
        const original = getDocumentRevisionLayout(bed.doc, false, bed.doc.getBody()!);
        expect(original?.body.customRanges?.[0].properties?.instruction).toBe(' QUOTE "😀旧" ');
        expect(bed.doc.getBody()!.customRanges![0].properties?.instruction).toBe(code);
        for (const revisionId of [first, second]) {
            const vote = { kind: 'decision', revisionId, decision: 'reject', author: writer, date: '2026-11-29T01:00:00Z' } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            JSONX.invertWithDoc(actions, bed.doc.getSnapshot());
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

it('keeps a direct undo available while a peer is suggesting a format on the inserted text', () => {
    const bed = createTestBed(createDocumentData('direct-history', {
        dataStream: '\r\n',
        paragraphs: [{ startIndex: 0, paragraphId: 'para_root' }],
    }));
    onTestFinished(() => bed.univer.dispose());
    const doc = bed.univerAPI.getActiveDocument()!;
    expect(doc.insertText(0, 'ABCD')).toBe(true);
    const json = JSONX.getInstance();
    const proposal = buildSuggestedDocumentEdit(bed.doc, '', json.editOp([
        { t: TextXActionType.RETAIN, len: 1 },
        { t: TextXActionType.RETAIN, len: 2, body: { dataStream: '', textRuns: [{ st: 0, ed: 2, ts: { bl: 1 } }] } },
    ], ['body']), writer);
    bed.doc.apply(proposal.actions);
    const before = structuredClone(bed.doc.getBody());
    expect(doc.undo()).toBe(false);
    expect(bed.doc.getBody()).toEqual(before);

    const [revisionId] = proposal.submission.revisionIds;
    const vote = { kind: 'decision', revisionId, decision: 'reject', author: writer, date: proposal.submission.date } as const;
    bed.doc.apply(buildDocumentReviewActions(bed.doc, '', vote));
    expect(doc.undo()).toBe(true);
    expect(bed.doc.getBody()!.dataStream).toBe('\r\n');
    expect(doc.redo()).toBe(true);
    expect(bed.doc.getBody()!.dataStream).toBe('ABCD\r\n');
});

it('replays a LISTNUM instruction rejection on a second reviewer while preserving the pending numbering decision', () => {
    const spans = [{ start: 0, end: 1 }];
    const source = createDocumentData('listnum-review', {
        dataStream: '\x1F\x1E\r\n',
        customRanges: [{ rangeId: 'list', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 1, properties: { fieldType: 'LISTNUM', instruction: ' LISTNUM ', sourceHasSeparator: false } }],
        revisions: {
            label: { kind: 'format', target: 'fieldCode', author: writer, spans, properties: [{ key: 'originalNumber', before: '2' }] },
        },
    });
    const local = createTestBed(source);
    const peer = createTestBed(structuredClone(local.doc.getSnapshot()));
    try {
        const field = local.doc.getBody()!.customRanges![0];
        const range = { ...field, properties: { ...field.properties, instruction: ' LISTNUM Legal ' } };
        const edit = JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 0, rangeUpdates: [{ rangeId: field.rangeId, range, propertyPaths: [['instruction']] }] },
        ], getRichTextEditPath(local.doc, ''));
        const author = { id: 'editor', name: 'Editor' };
        const proposal = buildSuggestedDocumentEdit(local.doc, '', edit, author);
        const suggested = JSON.parse(JSON.stringify(proposal.actions));
        validateDocumentReviewSubmission(peer.doc, '', suggested, proposal.submission, author.id);
        local.doc.apply(proposal.actions);
        peer.doc.apply(suggested);
        expect(proposal.submission.revisionIds).toHaveLength(1);
        const [revisionId] = proposal.submission.revisionIds;
        const vote = { kind: 'decision', decision: 'reject', revisionId, author: writer, date: '2026-12-07T18:30:00Z' } as const;
        const op = buildDocumentReviewActions(local.doc, '', vote);
        const wire = JSON.parse(JSON.stringify(op));
        validateDocumentReviewSubmission(peer.doc, '', wire, vote, writer.id);
        local.doc.apply(op);
        peer.doc.apply(wire);
        expect(peer.doc.getBody()).toEqual(local.doc.getBody());
        expect(peer.doc.getBody()?.customRanges).toEqual([field]);
        expect(Object.keys(peer.doc.getBody()!.revisions!)).toEqual(['label']);
        expect(peer.doc.getSnapshot().review?.decisions?.[revisionId]?.result).toBe('rejected');
    } finally {
        peer.univer.dispose();
        local.univer.dispose();
    }
});

it.each(['accept', 'reject'] as const)('keeps a LISTNUM field when its numbering change is %s', (decision) => {
    const body: IDocumentBody = { dataStream: '\x1F\x1E\r\n', customRanges: [{ rangeId: 'list', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 1, properties: { fieldType: 'LISTNUM', instruction: ' LISTNUM ', sourceHasSeparator: false } }], revisions: { label: { kind: 'format', target: 'fieldCode', author: writer, spans: [{ start: 0, end: 1 }], properties: [{ key: 'originalNumber', before: '2)' }] } } };
    const bed = createTestBed(createDocumentData('list', body));
    try {
        expect(hasDocumentReviewData(bed.doc.getSnapshot())).toBe(true);
        const vote = { kind: 'decision', revisionId: 'label', decision, author: writer, date: '2026-12-07T18:30:00Z' } as const;
        const action = buildDocumentReviewActions(bed.doc, '', vote);
        validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(action)), vote, writer.id);
        bed.doc.apply(action);
        expect(bed.doc.getBody()!.customRanges).toEqual(body.customRanges);
        expect(bed.doc.getSnapshot().review?.decisions?.label?.result).toBe(decision === 'reject' ? 'rejected' : 'accepted');
    } finally {
        bed.univer.dispose();
    }
});

it.each([
    [-480, false, '12/8/2026'],
    [480, false, '12/7/2026'],
    [-480, true, '3/25/2017'],
] as const)('evaluates an inserted DATE with reviewer offset %s and lock %s on both peers', (offset, locked, expected) => {
    const dataStream = '\x1F3/25/2017\x1E\r\n';
    const source = createDocumentData('date', { dataStream, textRuns: [{ st: 1, ed: 10, ts: { lang: 'en-US', it: 1 } }], customRanges: [{ rangeId: 'date', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 10, properties: { fieldType: 'DATE', instruction: ' DATE ', cachedResult: '3/25/2017', locked: Number(locked) } }], revisions: { date: { kind: 'insert', author: writer, spans: [{ start: 0, end: 11 }] } } });
    const bed = createTestBed(source);
    try {
        const vote = { kind: 'decision', revisionId: 'date', decision: 'accept', author: writer, date: '2026-12-07T18:30:00Z', fieldTimezoneOffset: offset } as const;
        const actions = buildDocumentReviewActions(bed.doc, '', vote);
        validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
        const undo = JSONX.invertWithDoc(actions, bed.doc.getSnapshot());
        bed.doc.apply(actions);
        const body = bed.doc.getBody()!;
        expect(body.dataStream).toBe(`\x1F${expected}\x1E\r\n`);
        expect(body.customRanges![0].properties?.cachedResult).toBe(expected);
        expect(body.textRuns![0]).toMatchObject({ st: 1, ed: expected.length + 1, ts: { it: 1 } });
        bed.doc.apply(undo);
        expect(bed.doc.getBody()!.dataStream).toBe(dataStream);
        expect(bed.doc.getBody()!.revisions!.date.kind).toBe('insert');
    } finally {
        bed.univer.dispose();
    }
});

describe.each(['', 'header', 'footer', 'note'])('reviewable formatting in story "%s"', (segment) => {
    it('validates the same first decision before and after reloading the suggestion', () => {
        const { bed, suggest } = fixture(segment);
        try {
            const [revisionId] = suggest([{ t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] } }]);
            const vote = { kind: 'decision', revisionId, decision: 'accept', author: writer, date: '2026-11-29T01:00:00Z' } as const;
            const actions = buildDocumentReviewActions(bed.doc, segment, vote);
            const peer = createTestBed(structuredClone(bed.doc.getSnapshot()));
            try {
                expect(hasDocumentReviewData(peer.doc.getSnapshot())).toBe(hasDocumentReviewData(bed.doc.getSnapshot()));
                validateDocumentReviewSubmission(peer.doc, segment, JSON.parse(JSON.stringify(actions)), vote, writer.id);
            } finally {
                peer.univer.dispose();
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('restores mixed formatting in Original and handles %s independently of the text', (decision) => {
        const { bed, content, suggest, decide } = fixture(segment);
        try {
            const before = structuredClone(content().textRuns);
            const ids = suggest([{ t: TextXActionType.RETAIN, len: 6, body: { dataStream: '', textRuns: [{ st: 0, ed: 6, ts: { bl: 1 } }] } }]);
            expect(ids.length).toBeGreaterThan(0);
            const current = structuredClone(content().textRuns);
            expect(current?.every((r) => r.ts?.bl === 1)).toBe(true);
            expect(hasDocumentReviewData(bed.doc.getSnapshot())).toBe(true);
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
                { t: TextXActionType.RETAIN, len: 1, coverType: UpdateDocsAttributeType.REPLACE, body: { dataStream: '', paragraphs: [{ startIndex: 0, paragraphId: 'story', paragraphStyle: { horizontalAlign: 2 } }] } },
                { t: TextXActionType.RETAIN, len: 1, coverType: UpdateDocsAttributeType.REPLACE, body: { dataStream: '', sectionBreaks: [{ startIndex: 0, sectionId: 'section', marginTop: 42 }] } },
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
    it('reads a shared move fragment once per collection and refreshes it after an edit', () => {
        const author = { name: 'Alice' };
        const read = vi.fn(() => 'AB');
        const body: IDocumentBody = {
            dataStream: 'AB\r\n',
            revisions: {
                from: {
                    kind: 'delete',
                    author,
                    moveId: 'p',
                    at: { offset: 2, bias: 'left' },
                    fragment: {
                        get dataStream() {
                            return read();
                        },
                    },
                },
                a: { kind: 'insert', author, moveId: 'p', spans: [{ start: 0, end: 1 }] },
                b: { kind: 'insert', author, moveId: 'p', spans: [{ start: 1, end: 2 }] },
            },
        };
        const index = getDocumentReviewContentIndex(body);
        const content = getDocumentReviewCardContent(body, ['from'], index);
        expect(read).toHaveBeenCalled();
        read.mockClear();
        for (const key of ['a', 'b']) {
            expect(getDocumentReviewCardContent(body, [key], index)).toBe(content);
        }
        expect(read).not.toHaveBeenCalled();
        body.textRuns = [{ st: 1, ed: 2, ts: { bl: 1 } }];
        expect(getDocumentReviewCardContent(body, ['b'], getDocumentReviewContentIndex(body))).not.toBe(content);
    });

    it.each(['\t', '\v', '\u2028'])('preserves direct formatting around %j in a moved run', async (separator) => {
        const text = `A${separator}BC`;
        const bed = createTestBed(createDocumentData('move-break', {
            dataStream: `left|${text}\r\n`,
            revisions: {
                from: { kind: 'delete', author: writer, moveId: 'pair', at: { offset: 0, bias: 'left' }, fragment: { dataStream: text } },
                to: { kind: 'insert', author: writer, moveId: 'pair', spans: [{ start: 5, end: 9 }] },
            },
        }));
        onTestFinished(() => bed.univer.dispose());
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getTextRange(7, 9).setTextStyle({ bl: 1 })).toBe(true);
        expect(doc.getTrackedChangeById('to')!.reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe(`${text}left|\r\n`);
        expect(doc.getBody().textRuns).toContainEqual(expect.objectContaining({ st: 2, ed: 4, ts: { bl: 1 } }));
    });

    function moveWithFormat(text: string, start: number, style: { it: 1 } | { fs: number }) {
        const source = createTestBed(createDocumentData('move-edit', {
            dataStream: `${text}\rD\rE\rF\r\n`,
            paragraphs: [0, 2, 4, 6].map((offset) => ({ startIndex: text.length + offset, paragraphId: `p${offset}` })),
            sectionBreaks: [{ startIndex: text.length + 7, sectionId: 's' }],
        }));
        onTestFinished(() => source.univer.dispose());
        const json = JSONX.getInstance();
        const format = buildSuggestedDocumentEdit(source.doc, '', json.editOp([
            { t: TextXActionType.RETAIN, len: start },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: style }] } },
        ], ['body']), writer);
        source.doc.apply(format.actions);
        const len = text.length + 1;
        const moved = getBodySliceForTextXAction(source.doc.getBody()!, 0, len, false);
        const move = buildSuggestedDocumentEdit(source.doc, '', json.editOp([
            { t: TextXActionType.DELETE, len },
            { t: TextXActionType.RETAIN, len: 6 },
            { t: TextXActionType.INSERT, len, body: moved },
        ], ['body']), writer, true);
        validateDocumentReviewSubmission(source.doc, '', JSON.parse(JSON.stringify(move.actions)), move.submission, writer.id);
        source.doc.apply(move.actions);
        return { source, ids: move.submission.revisionIds, first: format.submission.revisionIds[0] };
    }

    it.each([
        ['ABC', 0, 1, 'AC'],
        ['AAA', 2, 0, 'AA'],
    ] as const)('preserves an accepted deletion in moved %s in either rejection order', async (text, start, removed, expected) => {
        const { source, ids, first } = moveWithFormat(text, start, { it: 1 });
        const doc = source.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const deletion = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 6 + removed },
            { t: TextXActionType.DELETE, len: 1 },
        ], ['body']), { id: 'bob', name: 'Bob' });
        source.doc.apply(deletion.actions);
        expect(doc.getTrackedChangeById(deletion.submission.revisionIds[0])!.accept()).toBe(true);
        const saved = doc.save();
        expect(doc.getTrackedChangeById(first)).toBeDefined();
        const original = `${expected}\rD\rE\rF\r\n`;
        expect(doc.getReviewedText('original')).toBe(original);
        for (const order of [[ids[0], first], [first, ids[3]]]) {
            const bed = createTestBed(structuredClone(saved));
            onTestFinished(() => bed.univer.dispose());
            const copy = bed.univerAPI.getActiveDocument()!;
            await copy.getPermission().setPoint(UnitAction.ReviewChanges, true);
            for (const id of order) {
                expect(copy.getTrackedChangeById(id)!.reject()).toBe(true);
            }
            expect(copy.undo()).toBe(true);
            expect(copy.redo()).toBe(true);
            const reopened = createTestBed(copy.save());
            onTestFinished(() => reopened.univer.dispose());
            const result = reopened.univerAPI.getActiveDocument()!;
            expect(result.getBody().dataStream).toBe(original);
            expect(result.getBody().textRuns?.some((run) => run.ts?.it)).toBeFalsy();
            expect(result.getAllTrackedChanges()).toHaveLength(0);
        }
    });

    function movedParagraph() {
        const initial: IDocumentBody = {
            dataStream: 'ABC\rZ\r\n',
            paragraphs: [
                { startIndex: 3, paragraphId: 'abc', paragraphStyle: { horizontalAlign: 2 } },
                { startIndex: 5, paragraphId: 'z', paragraphStyle: { horizontalAlign: 1 } },
            ],
            sectionBreaks: [{ startIndex: 6, sectionId: 's' }],
        };
        const source = createTestBed(createDocumentData('direct-move', initial));
        onTestFinished(() => source.univer.dispose());
        const json = JSONX.getInstance();
        const move = buildSuggestedDocumentEdit(source.doc, '', json.editOp([
            { t: TextXActionType.DELETE, len: 4 },
            { t: TextXActionType.RETAIN, len: 2 },
            { t: TextXActionType.INSERT, len: 4, body: getBodySliceForTextXAction(initial, 0, 4, false) },
        ], ['body']), writer, true);
        source.doc.apply(move.actions);
        const original = source.univerAPI.getActiveDocument()!;
        function suggestDeletion(offset: number, len: number) {
            const change = buildSuggestedDocumentEdit(source.doc, '', json.editOp([
                { t: TextXActionType.RETAIN, len: offset },
                { t: TextXActionType.DELETE, len },
            ], ['body']), { id: 'chris', name: 'Chris' });
            source.doc.apply(change.actions);
            return change.submission.revisionIds[0];
        }
        return { source, original, endpoints: move.submission.revisionIds, suggestDeletion };
    }

    it.each([
        [3, 2, 'pBC\rZ\r\n', false],
        [2, 3, 'BC\rZ\rp\r\n', false],
        [3, 2, 'pBC\rZ\r\n', true],
        [2, 3, 'BC\rZ\rp\r\n', true],
    ] as const)('reopens a suggestion at %i after deleting at %i (%s, Word %s)', async (at, offset, expected, word) => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(at, 'p', '', 'suggest')).toBe(true);
        expect(original.getTrackedChangeById(suggestDeletion(offset, 1))!.accept()).toBe(true);
        const saved = original.save();
        if (word) {
            Object.values(saved.body!.revisions!).forEach((item, order) => {
                item.source = { part: 'word/document.xml', id: String(order), order };
            });
        }
        const bed = createTestBed(JSON.parse(JSON.stringify(saved)));
        onTestFinished(() => bed.univer.dispose());
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getReviewedText('original')).toBe('BC\rZ\r\n');
        expect(doc.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe(expected);
        expect(doc.getReviewedText('original')).toBe('BC\rZ\r\n');
        expect(doc.undo()).toBe(true);
        expect(doc.redo()).toBe(true);
        expect(doc.getBody().dataStream).toBe(expected);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('BC\rZ\r\n');
        expect(doc.getBody().paragraphs?.map(({ startIndex }) => startIndex)).toEqual([2, 4]);
    });

    it.each([true, false])('restores each side of a deletion across a move start (move first %s)', async (moveFirst) => {
        const { source, original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        function insert(offset: number, text: string) {
            const change = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: offset },
                { t: TextXActionType.INSERT, len: text.length, body: { dataStream: text } },
            ], ['body']), { id: text, name: text });
            source.doc.apply(change.actions);
            return change.submission.revisionIds[0];
        }
        const inside = insert(3, '中');
        const outside = insert(2, '文😀');
        expect(original.getTrackedChangeById(suggestDeletion(5, 1))!.accept()).toBe(true);
        const deletion = suggestDeletion(3, 3);
        const bed = createTestBed(JSON.parse(JSON.stringify(original.save())));
        onTestFinished(() => bed.univer.dispose());
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        if (moveFirst) {
            expect(doc.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
            const parts = doc.getAllTrackedChanges().filter((change) => {
                const item = doc.getBody().revisions![change.revisionId];
                return item.kind === 'delete';
            });
            for (const part of parts) {
                expect(doc.getTrackedChangeById(part.revisionId)!.reject()).toBe(true);
            }
        } else {
            expect(doc.getTrackedChangeById(deletion)!.reject()).toBe(true);
            expect(doc.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
        }
        expect(doc.getBody().dataStream).toBe('中BC\rZ\r文😀\r\n');
        expect(doc.getReviewedText('original')).toBe('BC\rZ\r\n');
        expect(doc.getTrackedChangeById(outside)!.reject()).toBe(true);
        expect(doc.getTrackedChangeById(inside)!.accept()).toBe(true);
        expect(doc.getBody().dataStream).toBe('中BC\rZ\r\n');
        expect(doc.undo()).toBe(true);
        expect(doc.redo()).toBe(true);
        expect(doc.getAllTrackedChanges()).toHaveLength(0);
    });

    it.each([true, false])('keeps one moved run when a deletion hides all remaining letters (move first %s)', async (moveFirst) => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(3, 'p', '', 'suggest')).toBe(true);
        expect(original.getTrackedChangeById(suggestDeletion(2, 1))!.accept()).toBe(true);
        const deletion = suggestDeletion(3, 2);
        const bed = createTestBed(JSON.parse(JSON.stringify(original.save())));
        onTestFinished(() => bed.univer.dispose());
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getReviewedText('original')).toBe('BC\rZ\r\n');
        const order = moveFirst ? [endpoints[0], deletion] : [deletion, endpoints[0]];
        for (const id of order) {
            expect(doc.getTrackedChangeById(id)!.reject()).toBe(true);
        }
        expect(doc.getBody().dataStream).toBe('pBC\rZ\r\n');
        expect(doc.undo()).toBe(true);
        expect(doc.redo()).toBe(true);
        expect(doc.getBody().dataStream).toBe('pBC\rZ\r\n');
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('BC\rZ\r\n');
    });

    it.each([
        ['move', 'letters', 'peer'],
        ['peer', 'letters', 'move'],
        ['letters', 'peer', 'move'],
    ] as const)('restores separate deletions in a move in order %s, %s, %s', async (...order) => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(3, 'p', '', 'suggest')).toBe(true);
        expect(original.getTrackedChangeById(suggestDeletion(2, 1))!.accept()).toBe(true);
        const letters = suggestDeletion(3, 2);
        const peer = suggestDeletion(2, 1);
        const ids = { move: endpoints[0], letters, peer };
        const saved = original.save();
        Object.values(saved.body!.revisions!).forEach((item, index) => {
            item.source = { part: 'word/document.xml', id: String(index), order: index };
        });
        const bed = createTestBed(saved);
        onTestFinished(() => bed.univer.dispose());
        const doc = bed.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        for (const key of order) {
            expect(doc.getTrackedChangeById(ids[key])!.reject()).toBe(true);
        }
        expect(doc.getBody().dataStream).toBe('pBC\rZ\r\n');
        expect(doc.getReviewedText('original')).toBe('BC\rZ\r\n');
    });

    it.each(['accept', 'reject'] as const)('keeps a restored peer suggestion before the terminal CRLF on %s', async (decision) => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(2, 'p', '', 'suggest')).toBe(true);
        const [peer] = original.getAllTrackedChanges().filter(({ revisionId }) => !endpoints.includes(revisionId));
        const deletion = suggestDeletion(2, 1);
        expect(original.getTrackedChangeById(endpoints[1])!.reject()).toBe(true);
        expect(original.getTrackedChangeById(deletion)!.reject()).toBe(true);
        expect(original.getBody().dataStream).toBe('ABC\rZ\rp\r\n');
        expect(original.getReviewedText('original')).toBe('ABC\rZ\r\n');
        expect(original.getTrackedChangeById(peer.revisionId)![decision]()).toBe(true);
        const bed = createTestBed(JSON.parse(JSON.stringify(original.save())));
        onTestFinished(() => bed.univer.dispose());
        const expected = decision === 'accept' ? 'ABC\rZ\rp\r\n' : 'ABC\rZ\r\n';
        expect(bed.doc.getBody()?.dataStream).toBe(expected);
        expect(bed.doc.getBody()?.paragraphs?.at(-1)?.startIndex).toBe(expected.length - 2);
    });

    it.each([true, false])('removes the shared terminal mark after restoring hidden peer text (reverse %s)', async (reverse) => {
        const { original, source, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const peers = ['u', 'v'].map((name, index) => {
            const change = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 2 + index },
                { t: TextXActionType.INSERT, len: 1, body: { dataStream: name } },
            ], ['body']), { id: name, name });
            source.doc.apply(change.actions);
            return change.submission.revisionIds[0];
        });
        const deletion = suggestDeletion(2, 1);
        expect(original.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
        expect(original.getTrackedChangeById(deletion)!.reject()).toBe(true);
        expect(original.getBody().dataStream).toBe('ABC\rZ\ruv\r\n');
        if (reverse) peers.reverse();
        for (const id of peers) {
            expect(original.getTrackedChangeById(id)!.reject()).toBe(true);
            expect(original.getReviewedText('original')).toBe('ABC\rZ\r\n');
        }
        expect(original.getBody().dataStream).toBe('ABC\rZ\r\n');
    });

    async function checkMoveOrders(
        moved: ReturnType<typeof movedParagraph>,
        deletions: string[],
        expected: string,
        accept?: { id: string; expected: string }
    ) {
        const { source, original, endpoints } = moved;
        const snapshot = original.save();
        expect(original.getReviewedText('original')).toBe(expected);
        setDocumentReviewView(source.doc, 'original');
        expect(getDocumentRevisionLayout(source.doc)?.body.dataStream).toBe(expected);
        expect(original.getBody().revisions).toEqual(snapshot.body!.revisions);
        for (const endpoint of endpoints) {
            for (const ids of [[endpoint, ...deletions], [...deletions, endpoint]]) {
                const bed = createTestBed(structuredClone(snapshot));
                onTestFinished(() => bed.univer.dispose());
                const doc = bed.univerAPI.getActiveDocument()!;
                await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
                let final = expected;
                for (const id of ids) {
                    const change = doc.getTrackedChangeById(id)!;
                    if (accept && id === accept.id) {
                        final = accept.expected;
                        expect(change.accept()).toBe(true);
                    } else {
                        expect(change.reject()).toBe(true);
                    }
                    expect(doc.getReviewedText('original')).toBe(final);
                    if (doc.getAllTrackedChanges().length) {
                        setDocumentReviewView(bed.doc, 'original');
                        expect(getDocumentRevisionLayout(bed.doc)?.body.dataStream).toBe(final);
                        setDocumentReviewView(bed.doc, 'allMarkup');
                    }
                }
                expect(doc.undo()).toBe(true);
                expect(doc.redo()).toBe(true);
                const reopened = createTestBed(doc.save());
                onTestFinished(() => reopened.univer.dispose());
                const result = reopened.univerAPI.getActiveDocument()!;
                expect(result.getBody().dataStream).toBe(final);
                expect(result.getParagraphs().map((p) => p.getText())).toEqual(final.slice(0, -2).split('\r'));
                expect(result.getAllTrackedChanges()).toHaveLength(0);
            }
        }
    }

    it.each([
        [0, 1, 'ABC\rZ\rx\r\n'],
        [1, 1, 'AxBC\rZ\r\n'],
        [1, 2, 'AxBC\rZ\r\n'],
        [3, 1, 'ABCx\rZ\r\n'],
    ] as const)('restores a direct edit at %i after a move and deletion of length %i', async (at, len, expected) => {
        const moved = movedParagraph();
        expect(moved.original.insertText(2 + at, 'x', '', 'direct')).toBe(true);
        await checkMoveOrders(moved, [moved.suggestDeletion(2 + at, len)], expected);
    });

    it.each([2, 6])('distinguishes text before a move from text before its paragraph mark at %i', async (offset) => {
        const moved = movedParagraph();
        expect(moved.original.insertText(3, 'x', '', 'direct')).toBe(true);
        expect(moved.original.insertText(offset, 'y', '', 'direct')).toBe(true);
        const x = moved.suggestDeletion(offset === 2 ? 4 : 3, 1);
        const expected = offset === 2 ? 'AxBC\rZ\ry\r\n' : 'AxBCy\rZ\r\n';
        await checkMoveOrders(moved, [x], expected);
        const y = moved.suggestDeletion(offset === 2 ? 2 : 5, 1);
        await checkMoveOrders(moved, [x, y], expected);
        await checkMoveOrders(moved, [x, y], expected, { id: y, expected: 'AxBC\rZ\r\n' });
    });

    it.each([2, 5])('drops the terminal paragraph when accepting the only edit at %i', async (offset) => {
        const moved = movedParagraph();
        expect(moved.original.insertText(offset, 'y', '', 'direct')).toBe(true);
        const y = moved.suggestDeletion(offset, 1);
        const expected = offset === 2 ? 'ABC\rZ\ry\r\n' : 'ABCy\rZ\r\n';
        await checkMoveOrders(moved, [y], expected, { id: y, expected: 'ABC\rZ\r\n' });
    });

    it.each([
        ['yAxBC', 2, 3, 'AxBC\rZ\ry\r\n', 'BC\rZ\r\n'],
        ['ABxCy', 4, 3, 'ABxCy\rZ\r\n', 'AB\rZ\r\n'],
        ['yABC', 2, 1, 'ABC\rZ\ry\r\n', 'ABC\rZ\r\n'],
        ['甲A🙂BC', 2, 4, 'A🙂BC\rZ\r甲\r\n', 'BC\rZ\r\n'],
    ] as const)('restores only the moved part of a deletion in %s', async (text, offset, length, original, accepted) => {
        const moved = movedParagraph();
        let position = 2;
        for (const character of text) {
            if (!'ABC'.includes(character)) {
                expect(moved.original.insertText(position, character, '', 'direct')).toBe(true);
            }
            position += character.length;
        }
        const deletion = moved.suggestDeletion(offset, length);
        const snapshot = moved.original.save();
        const alignment = (body: IDocumentBody) => body.paragraphs?.map((p) => p.paragraphStyle?.horizontalAlign);
        const styles = original.endsWith('Z\r\n') ? [2, 1] : [2, 1, undefined];
        expect(moved.original.getReviewedText('original')).toBe(original);
        setDocumentReviewView(moved.source.doc, 'original');
        const layout = getDocumentRevisionLayout(moved.source.doc)!.body;
        expect(layout.dataStream).toBe(original);
        expect(alignment(layout)).toEqual(styles);
        expect(moved.original.getBody()).toEqual(snapshot.body);

        for (const endpoint of moved.endpoints) {
            for (const order of ['move', 'deletion']) {
                for (const choice of ['accept', 'reject'] as const) {
                    const bed = createTestBed(structuredClone(snapshot));
                    onTestFinished(() => bed.univer.dispose());
                    const doc = bed.univerAPI.getActiveDocument()!;
                    await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
                    if (order === 'deletion') {
                        expect(doc.getTrackedChangeById(deletion)![choice]()).toBe(true);
                        expect(doc.getTrackedChangeById(endpoint)!.reject()).toBe(true);
                    } else {
                        expect(doc.getTrackedChangeById(endpoint)!.reject()).toBe(true);
                        const changes = doc.getAllTrackedChanges();
                        const fragments = changes.map((change) => change.kind === 'delete' && change.fragment.dataStream);
                        const deleted = text.slice(offset - 2, offset - 2 + length);
                        const split = offset === 2 && length > 1;
                        expect(fragments).toEqual(split ? [deleted.slice(1), deleted[0]] : [deleted]);
                        expect(doc.getReviewedText('original')).toBe(original);
                        expect(doc.undo()).toBe(true);
                        expect(doc.getAllTrackedChanges()).toHaveLength(moved.endpoints.length + 1);
                        expect(doc.redo()).toBe(true);
                        for (const change of changes) {
                            expect(doc.getTrackedChangeById(change.revisionId)![choice]()).toBe(true);
                        }
                    }
                    expect(doc.undo()).toBe(true);
                    expect(doc.redo()).toBe(true);
                    const reopened = createTestBed(doc.save());
                    onTestFinished(() => reopened.univer.dispose());
                    const result = reopened.univerAPI.getActiveDocument()!;
                    expect(result.getAllTrackedChanges()).toHaveLength(0);
                    expect(result.getBody().dataStream).toBe(choice === 'accept' ? accepted : original);
                    expect(alignment(result.getBody())).toEqual(choice === 'accept' ? [2, 1] : styles);
                }
            }
        }
    });

    it('can accept the source deletion and reject the remaining destination deletion after reopening', async () => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(3, 'x', '', 'direct')).toBe(true);
        expect(original.insertText(2, 'y', '', 'direct')).toBe(true);
        suggestDeletion(2, 3);
        expect(original.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
        const [first] = original.getAllTrackedChanges();
        expect(first.accept()).toBe(true);
        const reopened = createTestBed(original.save());
        onTestFinished(() => reopened.univer.dispose());
        const doc = reopened.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(doc.getBody().dataStream).toBe('BC\rZ\r\n');
        expect(doc.getAllTrackedChanges()).toHaveLength(1);
        expect(doc.getAllTrackedChanges()[0].reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('BC\rZ\ry\r\n');
    });

    it.each([true, false])('retains text before the moved mark after accepting the last owned deletion (pending: %s)', async (pending) => {
        const { original, endpoints, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(3, 'x', '', 'direct')).toBe(true);
        expect(original.insertText(6, 'y', '', 'direct')).toBe(true);
        const removed = suggestDeletion(2, 4);
        const remaining = pending ? suggestDeletion(2, 1) : undefined;
        expect(original.getTrackedChangeById(removed)!.accept()).toBe(true);
        expect(original.getReviewedText('original')).toBe('y\rZ\r\n');
        expect(original.getTrackedChangeById(endpoints[0])!.reject()).toBe(true);
        if (remaining) {
            expect(original.getTrackedChangeById(remaining)!.reject()).toBe(true);
        }
        expect(original.getBody().dataStream).toBe('y\rZ\r\n');
        expect(original.getAllTrackedChanges()).toHaveLength(0);
    });

    it('keeps direct text with a partially covered move after accepting deletion of the first character', async () => {
        const moved = movedParagraph();
        expect(moved.original.insertText(3, 'x', '', 'direct')).toBe(true);
        const id = moved.suggestDeletion(2, 1);
        await checkMoveOrders(moved, [id], 'AxBC\rZ\r\n', { id, expected: 'xBC\rZ\r\n' });
    });

    it.each([2, 3])('preserves an independent deletion card when settling a mixed deletion at %i', async (offset) => {
        const { original, suggestDeletion } = movedParagraph();
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(3, 'x', '', 'direct')).toBe(true);
        expect(original.insertText(6, 'y', '', 'direct')).toBe(true);
        const mixed = suggestDeletion(offset, 2);
        const tail = suggestDeletion(4, 1);
        const card = original.getTrackedChangeById(tail)!;
        expect(original.getTrackedChangeById(mixed)!.accept()).toBe(true);
        expect(card.accept()).toBe(true);
        expect(original.getReviewedText('original')).toBe(offset === 2 ? 'BC\rZ\r\n' : 'AC\rZ\r\n');
    });

    it.each([5, 6])('keeps direct text before a moved mark independently of an insertion at %i', async (at) => {
        const moved = movedParagraph();
        const { original, endpoints } = moved;
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await original.getPermission().setPoint(UnitAction.ReviewChanges, true);
        expect(original.insertText(5, 'x', '', 'direct')).toBe(true);
        expect(original.insertText(at, 'y', '', 'suggest')).toBe(true);
        const id = original.getAllTrackedChanges().find((change) => !endpoints.includes(change.revisionId))!.revisionId;
        await checkMoveOrders(moved, [id], 'ABCx\rZ\r\n');
    });

    it.each(['whole', 'separate', 'live'])('keeps interior text when the left edge is deleted (%s)', async (mode) => {
        const moved = movedParagraph();
        expect(moved.original.insertText(3, 'x', '', 'direct')).toBe(true);
        const deletions = [moved.suggestDeletion(2, mode === 'whole' ? 4 : 1)];
        if (mode === 'separate') {
            deletions.push(moved.suggestDeletion(2, 1));
        }
        await checkMoveOrders(moved, deletions, 'AxBC\rZ\r\n');
    });

    it.each([0, 2])('projects pending but not accepted deletions at moved character %i', async (removed) => {
        const { source } = moveWithFormat('ABC', 1, { it: 1 });
        const doc = source.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const remove = (offset: number, id: string) => {
            const change = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 6 + offset },
                { t: TextXActionType.DELETE, len: 1 },
            ], ['body']), { id, name: id });
            source.doc.apply(change.actions);
            return change.submission.revisionIds[0];
        };
        const checkOriginal = (text: string) => {
            const expected = `${text}\rD\rE\rF\r\n`;
            expect(doc.getReviewedText('original')).toBe(expected);
            setDocumentReviewView(source.doc, 'original');
            const layout = getDocumentRevisionLayout(source.doc)?.body;
            expect(layout?.dataStream).toBe(expected);
            expect(layout?.textRuns?.some((run) => run.ts?.it)).toBeFalsy();
            setDocumentReviewView(source.doc, 'allMarkup');
        };
        const first = remove(removed, 'Bob');
        checkOriginal('ABC');
        remove(removed ? 0 : 1, 'Chris');
        checkOriginal('ABC');
        expect(doc.getTrackedChangeById(first)!.accept()).toBe(true);
        checkOriginal(removed ? 'AB' : 'BC');
    });

    it.each([true, false])('pairs collapsed move targets with descending IDs: %s', async (reverse) => {
        const initial: IDocumentBody = {
            dataStream: 'ABC\rDEF\rG\r\n',
            paragraphs: [3, 7, 9].map((startIndex) => ({ startIndex, paragraphId: `p${startIndex}` })),
            sectionBreaks: [{ startIndex: 10, sectionId: 's' }],
        };
        let next = 0;
        const move = trackDocumentTextActions(initial, [
            { t: TextXActionType.DELETE, len: 8 },
            { t: TextXActionType.RETAIN, len: 2 },
            { t: TextXActionType.INSERT, len: 8, body: getBodySliceForTextXAction(initial, 0, 8, false) },
        ], writer, () => {
            const index = next++;
            return `id${reverse && index >= 4 ? 11 - index : index}`;
        }, undefined, true);
        const moved = TextX.apply(initial, move);
        for (const [length, pending] of [[4, false], [7, false], [4, true]] as const) {
            const bed = createTestBed(createDocumentData('paired', structuredClone(moved)));
            onTestFinished(() => bed.univer.dispose());
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            const deletion = buildSuggestedDocumentEdit(bed.doc, '', JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 2 },
                { t: TextXActionType.DELETE, len: length },
            ], ['body']), { id: 'bob', name: 'Bob' });
            bed.doc.apply(deletion.actions);
            expect(doc.getReviewedText('original')).toBe('ABC\rDEF\rG\r\n');
            if (!pending) {
                for (const id of deletion.submission.revisionIds) {
                    expect(doc.getTrackedChangeById(id)!.accept()).toBe(true);
                }
            }
            const settled = length === 4 ? 'DEF\rG\r\n' : '\rG\r\n';
            const expected = pending ? 'ABC\rDEF\rG\r\n' : settled;
            expect(doc.getReviewedText('original')).toBe(expected);
            const mark = Object.entries(doc.getBody().revisions!)
                .find(([, r]) => r.kind === 'insertParagraphMark' && r.spans.length);
            expect(doc.getTrackedChangeById(mark![0])!.reject()).toBe(true);
            if (pending) {
                for (const id of deletion.submission.revisionIds) {
                    expect(doc.getTrackedChangeById(id)!.reject()).toBe(true);
                }
            }
            expect(doc.undo()).toBe(true);
            expect(doc.redo()).toBe(true);
            const reopened = createTestBed(doc.save());
            onTestFinished(() => reopened.univer.dispose());
            const result = reopened.doc.getBody()!;
            expect(result.dataStream).toBe(expected);
            expect(result.paragraphs?.map((p) => p.paragraphId)).toEqual(pending ? ['p3', 'p7', 'p9'] : ['p7', 'p9']);
        }
    });

    it('retires the paired source when accepting deletion of an entire moved run', async () => {
        const { source } = moveWithFormat('ABC', 0, { it: 1 });
        const doc = source.univerAPI.getActiveDocument()!;
        await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const deletion = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 6 },
            { t: TextXActionType.DELETE, len: 3 },
        ], ['body']), { id: 'bob', name: 'Bob' });
        source.doc.apply(deletion.actions);
        expect(doc.getTrackedChangeById(deletion.submission.revisionIds[0])!.accept()).toBe(true);
        const changes = doc.getAllTrackedChanges();
        expect(changes).toHaveLength(2);
        expect(changes[0].reject()).toBe(true);
        expect(doc.getBody().dataStream).toBe('\rD\rE\rF\r\n');
        expect(doc.getAllTrackedChanges()).toHaveLength(0);
    });

    it('preserves the baseline across a move and overlapping font sizes by two authors', async () => {
        const { source, ids, first } = moveWithFormat('ABC', 0, { fs: 20 });
        const format = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 6 },
            { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: { fs: 32 } }] } },
        ], ['body']), { id: 'bob', name: 'Bob' });
        source.doc.apply(format.actions);
        const second = format.submission.revisionIds[0];
        const body = source.doc.getBody()!;
        expect(getDocumentReviewDecisionDependencies(body).get(second)?.has(first)).toBe(true);
        setDocumentReviewView(source.doc, 'original');
        expect(getDocumentRevisionLayout(source.doc)?.body.textRuns?.some((r) => r.ts?.fs)).toBeFalsy();
        const saved = source.univerAPI.getActiveDocument()!.save();
        for (const order of [[ids[0], first, second], [ids[3], second, first], [first, second, ids[1]], [second, ids[2], first]]) {
            const bed = createTestBed(structuredClone(saved));
            onTestFinished(() => bed.univer.dispose());
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            for (const id of order) {
                expect(doc.getTrackedChangeById(id)!.reject()).toBe(true);
            }
            expect(doc.undo()).toBe(true);
            expect(doc.redo()).toBe(true);
            expect(doc.save().body!.textRuns?.some((r) => r.ts?.fs)).toBeFalsy();
            expect(doc.getAllTrackedChanges()).toHaveLength(0);
        }
    });

    it.each(['accept', 'reject'] as const)('keeps independent formatting decisions in either order when moves %s', async (vote) => {
        const source = createTestBed(createDocumentData('move-style', {
            dataStream: 'ABC\rD\rE\rF\r\n',
            paragraphs: [3, 5, 7, 9].map((startIndex) => ({ startIndex, paragraphId: `p${startIndex}` })),
            sectionBreaks: [{ startIndex: 10, sectionId: 's' }],
        }));
        onTestFinished(() => source.univer.dispose());
        const original = source.univerAPI.getActiveDocument()!;
        await original.getPermission().setPoint(UnitAction.SuggestChanges, true);
        original.setWriteMode('suggest');
        expect(original.getTextRange(0, 1).setTextStyle({ it: 1 })).toBe(true);
        expect(original.findParagraphByText('ABC')!.setStyle({ horizontalAlign: 2 })).toBe(true);
        const formats = Object.keys(original.getBody().revisions!);
        expect(formats).toHaveLength(2);
        const moved = getBodySliceForTextXAction(original.getBody(), 0, 4, false);
        const move = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
            { t: TextXActionType.DELETE, len: 4 },
            { t: TextXActionType.RETAIN, len: 6 },
            { t: TextXActionType.INSERT, len: 4, body: moved },
        ], ['body']), writer, true);
        source.doc.apply(move.actions);
        original.setWriteMode('direct');
        expect(original.getTextRange(7, 9).setTextStyle({ bl: 1 })).toBe(true);
        expect(original.findParagraphByText('ABC')!.setStyle({ spaceAbove: { v: 18 } })).toBe(true);
        const saved = original.save();

        for (const moveFirst of [true, false]) {
            const bed = createTestBed(structuredClone(saved));
            onTestFinished(() => bed.univer.dispose());
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            const id = move.submission.revisionIds[moveFirst ? 3 : 0];
            const order = moveFirst ? [id, ...formats] : [...formats, id];
            for (const key of order) {
                const decision = key === id ? vote : 'reject';
                expect(doc.getTrackedChangeById(key)![decision]()).toBe(true);
            }
            expect(doc.undo()).toBe(true);
            expect(doc.redo()).toBe(true);
            const reopened = createTestBed(doc.save());
            onTestFinished(() => reopened.univer.dispose());
            const result = reopened.univerAPI.getActiveDocument()!;
            const body = result.getBody();
            const pos = vote === 'reject' ? 0 : 6;
            expect(body.dataStream.indexOf('ABC')).toBe(pos);
            expect(result.getAllTrackedChanges()).toHaveLength(0);
            expect(body.textRuns?.some((run) => run.ts?.it)).toBe(false);
            expect(body.textRuns).toContainEqual(expect.objectContaining({ st: pos + 1, ed: pos + 3, ts: { bl: 1 } }));
            const style = body.paragraphs?.find((p) => p.startIndex === pos + 3)?.paragraphStyle;
            expect(style?.spaceAbove?.v).toBe(18);
            expect(style?.horizontalAlign).not.toBe(2);
        }
    });

    it.each([
        [5, 'AxBC\rD\rE\rF\r\n'],
        [7, 'ABCx\rD\rE\rF\r\n'],
    ] as const)('projects and restores a direct insertion at %i from either paragraph mark', async (offset, expected) => {
        const text = 'ABC\rD\rE\rF\r\n';
        const source = createTestBed(createDocumentData('move-ending', {
            dataStream: text,
            paragraphs: [3, 5, 7, 9].map((startIndex) => ({ startIndex, paragraphId: `p${startIndex}` })),
            sectionBreaks: [{ startIndex: 10, sectionId: 's' }],
        }));
        onTestFinished(() => source.univer.dispose());
        const moved = { dataStream: text.slice(0, 6), paragraphs: source.doc.getBody()!.paragraphs!.slice(0, 2) };
        const move = buildSuggestedDocumentEdit(source.doc, '', JSONX.getInstance().editOp([
            { t: TextXActionType.DELETE, len: 6 },
            { t: TextXActionType.RETAIN, len: 4 },
            { t: TextXActionType.INSERT, len: 6, body: moved },
        ], ['body']), writer, true);
        source.doc.apply(move.actions);
        const original = source.univerAPI.getActiveDocument()!;
        expect(original.insertText(offset, 'x', '', 'direct')).toBe(true);
        const saved = original.save();
        const marks = Object.entries(saved.body!.revisions!).filter(([, r]) => r.kind === 'insertParagraphMark');
        expect(marks).toHaveLength(2);
        expect(original.getReviewedText('original')).toBe(expected);
        expect(original.getTextRange(offset, offset + 1).getReviewedText('original')).toBe('x');
        setDocumentReviewView(source.doc, 'original');
        expect(getDocumentRevisionLayout(source.doc)?.body.dataStream).toBe(expected);
        for (const [id] of marks) {
            const bed = createTestBed(structuredClone(saved));
            onTestFinished(() => bed.univer.dispose());
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            expect(doc.getTrackedChangeById(id)!.reject()).toBe(true);
            expect(doc.getBody().dataStream).toBe(expected);
            expect(doc.undo()).toBe(true);
            expect(doc.getBody().dataStream).toBe(saved.body!.dataStream);
            expect(doc.redo()).toBe(true);
            const reopened = createTestBed(doc.save());
            onTestFinished(() => reopened.univer.dispose());
            const result = reopened.univerAPI.getActiveDocument()!;
            expect(result.getBody().dataStream).toBe(expected);
            expect(result.getParagraphs().map((p) => p.getText())).toEqual(expected.slice(0, -2).split('\r'));
        }
    });

    it.each([0, 1])('returns nested input and its revision to the source when rejecting endpoint %i', (endpoint) => {
        const { bed } = fixture('');
        try {
            const json = JSONX.getInstance();
            const move = buildSuggestedDocumentEdit(bed.doc, '', json.editOp([
                { t: TextXActionType.DELETE, len: 2 },
                { t: TextXActionType.RETAIN, len: 4 },
                { t: TextXActionType.INSERT, len: 2, body: { dataStream: 'Un' } },
            ], ['body']), writer, true);
            bed.doc.apply(move.actions);
            const peer = { id: 'peer', name: 'Peer' };
            const input = buildSuggestedDocumentEdit(bed.doc, '', json.editOp([
                { t: TextXActionType.RETAIN, len: 5 },
                { t: TextXActionType.INSERT, len: 3, body: { dataStream: '乙🙂' } },
            ], ['body']), peer);
            bed.doc.apply(input.actions);
            const third = buildSuggestedDocumentEdit(bed.doc, '', json.editOp([
                { t: TextXActionType.RETAIN, len: 8 },
                { t: TextXActionType.INSERT, len: 1, body: { dataStream: '丙' } },
            ], ['body']), { id: 'third', name: 'Third' });
            bed.doc.apply(third.actions);
            const vote = { kind: 'decision', decision: 'reject', revisionId: move.submission.revisionIds[endpoint], author: writer, date: move.submission.date } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            const body = bed.doc.getBody()!;
            body.revisions = Object.fromEntries(Object.entries(body.revisions!).reverse());
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
            bed.doc.apply(actions);
            expect(bed.doc.getBody()!.dataStream).toBe('U乙🙂丙niver\r\n');
            expect(bed.doc.getBody()!.revisions![input.submission.revisionIds[0]]).toMatchObject({ author: peer, spans: [{ start: 1, end: 4 }] });
            expect(bed.doc.getBody()!.revisions![third.submission.revisionIds[0]]).toMatchObject({ spans: [{ start: 4, end: 5 }] });
        } finally {
            bed.univer.dispose();
        }
    });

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
            const vote = { kind: 'decision', decision, revisionId: ids[decision === 'accept' ? 0 : 1], author: writer, date: change.submission.date } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, writer.id);
            bed.doc.apply(actions);
            expect(bed.doc.getBody()!.dataStream).toBe(`${decision === 'accept' ? 'iverUn' : 'Univer'}\r\n`);
            expect(Object.keys(bed.doc.getBody()!.revisions ?? {})).toEqual([]);
            for (const id of ids) expect(bed.doc.getSnapshot().review?.decisions?.[id].result).toBe(decision === 'accept' ? 'accepted' : 'rejected');
        } finally {
            bed.univer.dispose();
        }
    });
});

it.each(['accepted', 'rejected'] as const)('returns the archived result for an opposite vote on the same source group (%s)', (result) => {
    const source = createDocumentData('decided-card', { dataStream: 'XY\r\n', paragraphs: [{ startIndex: 2, paragraphId: 'paragraph' }] });
    const members = ['left', 'marker'];
    const author = { id: 'reader', name: 'Reader' };
    const entry = { result, author, date: '2026-01-01' };
    source.review = { decisions: { left: { ...entry, groupRevisionIds: members }, marker: { ...entry } } };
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

it('keeps paragraph restoration flags on the inverse only and rejects them on a submitted decision', () => {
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
            expect(validate).toThrow();
            Reflect.deleteProperty(before, PRESERVE_INSERTED_PARAGRAPH_IDS);
            Reflect.deleteProperty(before, RESTORE_INSERTED_PARAGRAPH_IDS);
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

it('validates the explicit group scope when replaying a filtered acceptance', async () => {
    const part = 'word/document.xml';
    const deletion = {
        kind: 'delete' as const,
        at: { offset: 1, bias: 'left' as const },
        author: writer,
        date: '2026-01-01T00:00:00Z',
    };
    const bed = createTestBed(createDocumentData('filtered-deletions', {
        dataStream: 'AB\r\n',
        revisions: {
            left: { ...deletion, order: 0, source: { part, id: '0', order: 0 }, fragment: { dataStream: 'L' } },
            ref: { ...deletion, order: 1, author: { name: 'A' }, source: { part, id: '1', order: 1 }, fragment: { dataStream: '' }, commentReferenceId: 'comment' },
            right: { ...deletion, order: 2, source: { part, id: '2', order: 2 }, fragment: { dataStream: 'R' } },
        },
    }));
    try {
        const vote = {
            kind: 'decision' as const,
            decision: 'accept' as const,
            author: writer,
            date: '2026-01-01T00:00:00Z',
            revisionId: 'left',
            groupRevisionIds: ['left', 'right'],
        };
        const scoped = { ...vote, groupOnly: true as const };
        await bed.univerAPI.getActiveDocument()!.getPermission().setPoint(UnitAction.ReviewChanges, true);
        const commands = bed.get(ICommandService);
        for (const invalid of [{ ...scoped, decision: 'reject' }, { ...scoped, groupRevisionIds: undefined }]) {
            const before = structuredClone(bed.doc.getSnapshot());
            expect(() => commands.syncExecuteCommand(ReviewDocumentRevisionCommand.id, {
                ...invalid,
                unitId: bed.doc.getUnitId(),
            })).toThrow('Invalid review group scope');
            expect(bed.doc.getSnapshot()).toEqual(before);
        }
        const actions = buildDocumentReviewActions(bed.doc, '', scoped)!;
        validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), scoped, writer.id);
        const expanded = buildDocumentReviewActions(bed.doc, '', vote)!;
        expect(() => validateDocumentReviewSubmission(bed.doc, '', expanded, scoped, writer.id)).toThrow();
        bed.doc.apply(actions);
        expect(Object.keys(bed.doc.getBody()!.revisions!)).toEqual(['ref']);
        expect(bed.doc.getSnapshot().review?.decisions?.ref).toBeUndefined();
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
        expect(hasDocumentReviewData({ body: { ...source.body!, revisions: undefined } })).toBe(false);
    } finally {
        bed.univer.dispose();
    }
});
