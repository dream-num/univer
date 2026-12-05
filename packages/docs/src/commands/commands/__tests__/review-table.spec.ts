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
import { DataStreamTreeTokenType as T, JSONX, ObjectRelativeFromH, ObjectRelativeFromV, TableAlignmentType, TableRowHeightRule, TableSizeType, TableTextWrapType, TextXActionType, VerticalAlignmentType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { buildDocumentReviewActions, buildSuggestedDocumentEdit, validateDocumentReviewSubmission } from '../../../services/doc-review.service';

const editor = { id: 'amy', name: 'Amy' };

function tableFixture(revisions?: IDocumentBody['revisions']) {
    const table = T.TABLE_START + T.TABLE_ROW_START + T.TABLE_CELL_START + 'A\r\n' + T.TABLE_CELL_END + T.TABLE_ROW_END + T.TABLE_END;
    const source = createDocumentData('table-format', {
        dataStream: table + '\r\n', tables: [{ tableId: 't', startIndex: 0, endIndex: table.length }],
        paragraphs: [{ startIndex: 4, paragraphId: 'cell' }, { startIndex: table.length, paragraphId: 'end' }],
        sectionBreaks: [{ startIndex: 5, sectionId: 'cell-section' }, { startIndex: table.length + 1, sectionId: 'end-section' }],
        revisions,
    });
    source.tableSource = { t: {
        tableId: 't', tableRows: [{ tableCells: [{}], trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 20 } } }],
        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
        align: TableAlignmentType.START, indent: { v: 0 }, textWrap: TableTextWrapType.NONE,
        position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 } },
        dist: { distL: 0, distR: 0, distT: 0, distB: 0 }, size: { type: TableSizeType.SPECIFIED, width: { v: 100 } },
    } };
    return createTestBed(source);
}

describe('tracked table formatting', () => {
    it.each(['accept', 'reject'] as const)('keeps a removed table available until its row decision on %s', (decision) => {
        const bed = tableFixture();
        try {
            const before = structuredClone(bed.doc.getBody()!);
            const range = before.tables![0];
            const json = JSONX.getInstance();
            const table = bed.doc.getSnapshot().tableSource!.t;
            const raw = JSONX.compose(json.removeOp(['tableSource', 't'], table), json.editOp([
                { t: TextXActionType.DELETE, len: range.endIndex - range.startIndex },
            ], ['body']));
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', raw, editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            bed.doc.apply(proposal.actions);
            const [revisionId] = proposal.submission.revisionIds;
            expect(bed.doc.getBody()!.revisions![revisionId].kind).toBe('deleteTableRow');
            expect(bed.doc.getBody()!.dataStream).toBe(before.dataStream);
            const vote = { kind: 'decision', revisionId, decision, author: editor, date: proposal.submission.date } as const;
            const operation = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(operation)), vote, editor.id);
            bed.doc.apply(operation);
            expect(bed.doc.getBody()!.dataStream).toBe(decision === 'reject' ? before.dataStream : before.dataStream.slice(range.endIndex));
            expect(bed.doc.getSnapshot().tableSource?.t).toEqual(decision === 'reject' ? table : undefined);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('resolves an inserted row and its metadata on %s', (decision) => {
        const bed = tableFixture();
        try {
            const before = structuredClone(bed.doc.getBody()!);
            const firstRow = bed.doc.getSnapshot().tableSource!.t.tableRows[0];
            const row = T.TABLE_ROW_START + T.TABLE_CELL_START + '\r\n' + T.TABLE_CELL_END + T.TABLE_ROW_END;
            const position = before.dataStream.indexOf(T.TABLE_END);
            const json = JSONX.getInstance();
            const insert = JSONX.compose(json.insertOp(['tableSource', 't', 'tableRows', 1], firstRow), json.editOp([
                { t: TextXActionType.RETAIN, len: position },
                { t: TextXActionType.INSERT, len: row.length, body: { dataStream: row,
                    paragraphs: [{ startIndex: 2, paragraphId: 'new-cell' }], sectionBreaks: [{ startIndex: 3, sectionId: 'new-section' }] } },
            ], ['body']));
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', insert, editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            bed.doc.apply(proposal.actions);
            const [revisionId, mark] = proposal.submission.revisionIds;
            expect(proposal.submission.revisionIds).toHaveLength(2);
            expect(bed.doc.getBody()!.revisions?.[mark]).toMatchObject({ kind: 'insertParagraphMark', spans: [{ start: position + 2, end: position + 3 }] });
            if (decision === 'accept') {
                const originalText = bed.doc.getBody()!.dataStream;
                const markVote = { kind: 'decision', revisionId: mark, decision: 'reject', author: editor, date: proposal.submission.date } as const;
                bed.doc.apply(buildDocumentReviewActions(bed.doc, '', markVote));
                expect(bed.doc.getBody()!.dataStream).toBe(originalText);
            }
            expect(bed.doc.getBody()!.revisions?.[revisionId]).toMatchObject({ kind: 'insert', tableRow: { tableId: 't' }, spans: [{ start: position, end: position + 1 }] });
            const vote = { kind: 'decision', revisionId, decision, author: editor, date: proposal.submission.date } as const;
            const op = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(op)), vote, editor.id);
            bed.doc.apply(op);
            expect(bed.doc.getBody()!.revisions?.[mark]).toBeUndefined();
            expect(bed.doc.getSnapshot().tableSource!.t.tableRows).toHaveLength(decision === 'reject' ? 1 : 2);
            expect(bed.doc.getBody()!.dataStream).toBe(decision === 'reject' ? before.dataStream : before.dataStream.slice(0, position) + row + before.dataStream.slice(position));
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('keeps table, grid, row and cell changes independently reviewable on %s', (decision) => {
        const bed = tableFixture();
        try {
            const original = structuredClone(bed.doc.getSnapshot().tableSource);
            const json = JSONX.getInstance();
            const change = [
                json.replaceOp(['tableSource', 't', 'align'], TableAlignmentType.START, TableAlignmentType.CENTER),
                json.replaceOp(['tableSource', 't', 'tableColumns', 0, 'size', 'width', 'v'], 100, 125),
                json.replaceOp(['tableSource', 't', 'tableRows', 0, 'trHeight', 'val', 'v'], 20, 36),
                json.insertOp(['tableSource', 't', 'tableRows', 0, 'tableCells', 0, 'vAlign'], VerticalAlignmentType.CENTER),
            ].reduce<JSONXActions>((result, op) => JSONX.compose(result, op), null);
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', change, editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            bed.doc.apply(proposal.actions);
            const pending = Object.values(bed.doc.getBody()!.revisions!).filter((r) => r.kind === 'format');
            expect(pending.map((r) => [r.target, r.spans[0].start])).toEqual(expect.arrayContaining([['table', 0], ['tableGrid', 0], ['tableRow', 1], ['tableCell', 2]]));
            const applied = structuredClone(bed.doc.getSnapshot().tableSource);
            for (const revisionId of proposal.submission.revisionIds) {
                const vote = { kind: 'decision', revisionId, decision, author: editor, date: proposal.submission.date } as const;
                const operation = buildDocumentReviewActions(bed.doc, '', vote);
                validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(operation)), vote, editor.id);
                bed.doc.apply(operation);
            }
            expect(bed.doc.getSnapshot().tableSource).toEqual(decision === 'accept' ? applied : original);
        } finally {
            bed.univer.dispose();
        }
    });
});
