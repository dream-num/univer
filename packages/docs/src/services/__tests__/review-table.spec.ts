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
    CustomRangeType,
    getBodySliceForTextXAction,
    getDocumentReviewCardGroups,
    getDocumentReviewedText,
    JSONX,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    projectRemovedTableRows,
    DataStreamTreeTokenType as T,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TextXActionType,
    VerticalAlignmentType,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import { describe, expect, it } from 'vitest';
import { createDocumentData, createDrawingData, createTestBed } from '../../facade/__tests__/create-test-bed';
import {
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    getDocumentRevisionContent,
    validateDocumentReviewSubmission,
} from '../doc-review.service';

const editor = { id: 'amy', name: 'Amy' };

function tableDocument(revisions?: IDocumentBody['revisions'], importedSeparator = '') {
    const table = `${T.TABLE_START + T.TABLE_ROW_START + T.TABLE_CELL_START}A\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}${T.TABLE_END}`;
    const source = createDocumentData('table-format', {
        dataStream: `${table + importedSeparator}\r\n`,
        tables: [{ tableId: 't', startIndex: 0, endIndex: table.length }],
        paragraphs: [{ startIndex: 4, paragraphId: 'cell' }, { startIndex: table.length + importedSeparator.length, paragraphId: 'end' }],
        sectionBreaks: [{ startIndex: 5, sectionId: 'cell-section' }, { startIndex: table.length + importedSeparator.length + 1, sectionId: 'end-section' }],
        revisions,
    });
    source.tableSource = { t: {
        tableId: 't',
        tableRows: [{ tableCells: [{}], trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 20 } } }],
        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }],
        align: TableAlignmentType.START,
        indent: { v: 0 },
        textWrap: TableTextWrapType.NONE,
        position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 } },
        dist: { distL: 0, distR: 0, distT: 0, distB: 0 },
        size: { type: TableSizeType.SPECIFIED, width: { v: 100 } },
    } };
    return source;
}

function tableFixture(revisions?: IDocumentBody['revisions'], importedSeparator = '') {
    return createTestBed(tableDocument(revisions, importedSeparator));
}

describe('tracked whole tables', () => {
    it.each(['accept', 'reject'] as const)('recomputes merged row markers from the current grid on %s', (decision) => {
        const source = tableDocument();
        const table = source.tableSource!.t;
        const row = table.tableRows[0];
        const cell = `${T.TABLE_CELL_START}\r\n${T.TABLE_CELL_END}`;
        const empty = T.TABLE_ROW_START + cell.repeat(2) + T.TABLE_ROW_END;
        const data = T.TABLE_START + empty.repeat(2) + T.TABLE_END;
        source.body!.dataStream = `${data}\r\n`;
        source.body!.tables![0].endIndex = data.length;
        source.body!.paragraphs = Array.from(source.body!.dataStream.matchAll(/\r/g), (m, i) => ({ startIndex: m.index!, paragraphId: `p${i}` }));
        source.body!.sectionBreaks = Array.from(source.body!.dataStream.matchAll(/\n/g), (m, i) => ({ startIndex: m.index!, sectionId: `s${i}` }));
        table.tableColumns.push(structuredClone(table.tableColumns[0]));
        const covered = { rowSpan: 0, columnSpan: 0 };
        table.tableRows = [
            { ...row, tableCells: [{ rowSpan: 2, columnSpan: 2 }, covered] },
            { ...row, tableCells: [covered, covered] },
        ];
        const bed = createTestBed(source);
        try {
            const json = JSONX.getInstance();
            const path = ['tableSource', 't', 'tableRows'];
            const marker = [...path, 0, 'tableCells', 0, 'rowSpan'];
            const edit = json.editOp([
                { t: TextXActionType.RETAIN, len: 1 + empty.length },
                { t: TextXActionType.INSERT, len: empty.length, body: {
                    dataStream: empty,
                    paragraphs: [{ startIndex: 2, paragraphId: 'a' }, { startIndex: 6, paragraphId: 'b' }],
                    sectionBreaks: [{ startIndex: 3, sectionId: 'c' }, { startIndex: 7, sectionId: 'd' }],
                } },
            ], ['body']);
            const insert = JSONX.compose(json.insertOp([...path, 1], table.tableRows[1]), edit);
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', JSONX.compose(json.replaceOp(marker, 2, 3), insert), editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            const forged = JSONX.compose(proposal.actions, json.replaceOp(marker, 3, 4));
            expect(() => validateDocumentReviewSubmission(bed.doc, '', forged, proposal.submission, editor.id)).toThrow();
            bed.doc.apply(proposal.actions);
            const current = bed.doc.getSnapshot().tableSource!.t;
            expect(current.tableRows[0].tableCells[0].rowSpan).toBe(3);
            expect(projectRemovedTableRows(current, new Set([1]))).toEqual(table.tableRows);
            bed.doc.apply(json.insertOp([...path, 2, 'tableCells', 0, 'backgroundColor'], { rgb: '#abcdef' }));
            const vote = { kind: 'decision', decision, revisionId: proposal.submission.revisionIds[0], author: editor, date: proposal.submission.date } as const;
            const op = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(op)), vote, editor.id);
            bed.doc.apply(op);
            const rows = bed.doc.getSnapshot().tableSource!.t.tableRows;
            expect(rows[0].tableCells[0].rowSpan).toBe(decision === 'accept' ? 3 : 2);
            expect(rows.at(-1)!.tableCells[0].backgroundColor).toEqual({ rgb: '#abcdef' });
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([0, 1, 2])('preserves Word vertical continuations when removing row %i', (index) => {
        const table = tableDocument().tableSource!.t;
        const template = table.tableRows[0];
        table.tableColumns.push(structuredClone(table.tableColumns[0]));
        table.tableRows = [3, 0, 0].map((rowSpan, i) => ({
            ...template,
            tableCells: [{}, { rowSpan, columnSpan: 1, backgroundColor: { rgb: `#00000${i}` } }],
        }));
        const rows = projectRemovedTableRows(table, new Set([index]));
        expect(rows?.map((row) => row.tableCells[1].rowSpan)).toEqual([2, 0]);
        expect(rows?.[0].tableCells[1].backgroundColor?.rgb).toBe(index === 0 ? '#000001' : '#000000');
        expect(rows?.[1].tableCells[1].columnSpan).toBe(1);
        expect(table.tableRows[0].tableCells[1].rowSpan).toBe(3);
        table.tableRows[1].tableCells[1].rowSpan = 1;
        expect(projectRemovedTableRows(table, new Set([index]))).toBeUndefined();
    });

    it('promotes the first surviving cell and refuses ambiguous vertical placeholders', () => {
        const table = tableDocument().tableSource!.t;
        const template = table.tableRows[0];
        table.tableRows = [
            { ...template, tableCells: [{ rowSpan: 3, columnSpan: 1 }] },
            { ...template, tableCells: [{ rowSpan: 0, columnSpan: 0, backgroundColor: { rgb: '#abcdef' } }] },
            { ...template, tableCells: [{ rowSpan: 0, columnSpan: 0 }] },
        ];
        expect(projectRemovedTableRows(table, new Set([0]))?.[0].tableCells[0]).toEqual({
            rowSpan: 2,
            columnSpan: 1,
            backgroundColor: { rgb: '#abcdef' },
        });
        expect(table.tableRows[1].tableCells[0].rowSpan).toBe(0);
        table.tableRows[1].tableCells[0].columnSpan = 1;
        expect(projectRemovedTableRows(table, new Set([0]))).toBeUndefined();
    });

    it.each(['deleteTableRow', 'deleteTableCell'] as const)('archives nested revisions when accepting %s', async (kind) => {
        const author = { name: 'Ada' };
        const data = tableDocument({ parent: kind === 'deleteTableRow'
            ? { kind, author, tableRow: { tableId: 't' }, spans: [{ start: 1, end: 2 }] }
            : { kind, author, tableCell: { tableId: 't' }, spans: [{ start: 2, end: 3 }] } });
        data.body!.dataStream = data.body!.dataStream.replace('A', '\b');
        data.body!.customBlocks = [{ startIndex: 3, blockId: 'root' }];
        data.drawingsOrder = ['root'];
        data.drawings = { root: {
            ...createDrawingData(data.id, 'root'),
            layoutType: PositionedObjectLayoutType.INLINE,
            textBox: { body: {
                dataStream: 'X\r\n',
                revisions: { child: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] } },
            } },
        } };
        const bed = createTestBed(data);
        try {
            const doc = bed.univerAPI.getActiveDocument()!;
            await doc.getPermission().setPoint(UnitAction.ReviewChanges, true);
            expect(doc.getAllTrackedChanges()).toHaveLength(2);
            expect(doc.getTrackedChangeById('parent')!.accept()).toBe(true);
            const saved = doc.save();
            expect(saved.drawingsOrder).toEqual([]);
            expect(saved.drawings?.root).toBeUndefined();
            expect(saved.review?.decisions?.child).toMatchObject({ segmentId: 'textBox/root', result: 'invalidated' });
            const reopened = createTestBed(saved);
            try {
                expect(reopened.univerAPI.getActiveDocument()!.getAllTrackedChanges()).toHaveLength(0);
            } finally {
                reopened.univer.dispose();
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['insert', 'deleteTableRow'] as const)('projects the Word separator only when every row has a %s revision', (kind) => {
        const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}A\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const table = T.TABLE_START + row + row + T.TABLE_END;
        const body: IDocumentBody = {
            dataStream: `${table}\rNext\r\n`,
            paragraphs: [{ startIndex: 4, paragraphId: 'para_a' }, { startIndex: 4 + row.length, paragraphId: 'para_b' }, { startIndex: table.length + 5, paragraphId: 'para_next' }],
            tables: [{ tableId: 't', startIndex: 0, endIndex: table.length }],
        };
        const view = kind === 'insert' ? 'original' : 'current';
        const common = { author: editor, tableRow: { tableId: 't' }, source: { part: 'word/document.xml' } };
        body.revisions = { first: { ...common, kind, spans: [{ start: 1, end: 2 }] } };
        expect(getDocumentReviewedText(body, view)).toBe(`${T.TABLE_START}${row}${T.TABLE_END}\rNext\r\n`);
        body.revisions.second = { ...common, kind, spans: [{ start: row.length + 1, end: row.length + 2 }] };
        expect(getDocumentReviewedText(body, view)).toBe('Next\r\n');
        expect(getDocumentReviewedText(body, view, table.length - 1, table.length + 2)).toBe('N');
        expect(getDocumentReviewedText(body, kind === 'insert' ? 'current' : 'original')).toBe(body.dataStream);
    });

    it.each(['accept', 'reject'] as const)('reviews a new two-row table at the end of a story with %s', (decision) => {
        const source = createDocumentData('new-table', {
            dataStream: 'A\r\n',
            paragraphs: [{ startIndex: 1, paragraphId: 'before' }],
            sectionBreaks: [{ startIndex: 2, sectionId: 'story' }],
        });
        source.tableSource = {};
        const bed = createTestBed(source);
        try {
            const table = tableDocument().tableSource!.t;
            table.tableRows.push(structuredClone(table.tableRows[0]));
            const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}A\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
            const text = T.TABLE_START + row + row + T.TABLE_END;
            const body = {
                dataStream: `${text}\r`,
                paragraphs: [{ startIndex: 4, paragraphId: 'para_one' }, { startIndex: 4 + row.length, paragraphId: 'para_two' }, { startIndex: text.length, paragraphId: 'para_tail' }],
                sectionBreaks: [{ startIndex: 5, sectionId: 'section_c1' }, { startIndex: 5 + row.length, sectionId: 'section_c2' }],
                tables: [{ tableId: 't', startIndex: 0, endIndex: text.length }],
            };
            const json = JSONX.getInstance();
            const edit = json.editOp([
                { t: TextXActionType.RETAIN, len: 2 },
                { t: TextXActionType.INSERT, len: body.dataStream.length, body },
            ], ['body']);
            const raw = JSONX.compose(edit, json.insertOp(['tableSource', 't'], table));
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', raw, editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            bed.doc.apply(proposal.actions);
            expect(proposal.submission.revisionIds).toHaveLength(2);
            expect(getDocumentReviewedText(bed.doc.getBody()!, 'original')).toBe('A\r\n');
            const changed = structuredClone(bed.doc.getBody()!);
            changed.dataStream = `${changed.dataStream.slice(0, -2)}B\r\n`;
            changed.paragraphs!.at(-1)!.startIndex++;
            expect(getDocumentReviewedText(changed, 'original')).toBe('A\rB\r\n');
            const second = proposal.submission.revisionIds[1];
            const lastRow = (body: IDocumentBody) => getDocumentRevisionContent(body, body.revisions![second]);
            const observed = lastRow(bed.doc.getBody()!);
            const edited = structuredClone(bed.doc.getBody()!);
            const cellOffset = edited.dataStream.lastIndexOf('A');
            edited.dataStream = `${edited.dataStream.slice(0, cellOffset)}B${edited.dataStream.slice(cellOffset + 1)}`;
            expect(lastRow(edited)).not.toBe(observed);
            for (const revisionId of proposal.submission.revisionIds) {
                if (revisionId === second) expect(lastRow(bed.doc.getBody()!)).toBe(observed);
                const vote = { kind: 'decision', revisionId, decision, author: editor, date: proposal.submission.date } as const;
                const actions = buildDocumentReviewActions(bed.doc, '', vote);
                validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
                bed.doc.apply(actions);
            }
            expect(bed.doc.getBody()!.dataStream).toBe(decision === 'accept' ? `A\r${text}\r\n` : 'A\r\n');
            expect(bed.doc.getSnapshot().tableSource?.t).toEqual(decision === 'accept' ? table : undefined);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('preserves table identity across a move and %s', (decision) => {
        const snapshot = tableDocument();
        const body = snapshot.body!;
        const len = body.tables![0].endIndex;
        body.paragraphs![0].paragraphId = 'para_cell';
        body.sectionBreaks![0].sectionId = 'section_cell';
        body.dataStream = `${body.dataStream.slice(0, len)}A\r\r\n`;
        body.paragraphs![1].startIndex += 2;
        body.paragraphs!.splice(1, 0, { startIndex: len + 1, paragraphId: 'middle' });
        body.sectionBreaks![1].startIndex += 2;
        const bed = createTestBed(snapshot);
        try {
            const fragment = getBodySliceForTextXAction(body, 0, len, false);
            const move = (content: IDocumentBody) => JSONX.getInstance().editOp([
                { t: TextXActionType.DELETE, len },
                { t: TextXActionType.RETAIN, len: 2 },
                { t: TextXActionType.INSERT, len, body: content },
            ], ['body']);
            expect(() => buildSuggestedDocumentEdit(bed.doc, '', move({ ...fragment, tables: [] }), editor, true)).toThrow();
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', move(fragment), editor, true);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(proposal.actions)), proposal.submission, editor.id);
            bed.doc.apply(proposal.actions);
            const writer = { id: 'bob', name: 'Bob' };
            const cell = buildSuggestedDocumentEdit(bed.doc, '', JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 6 },
                { t: TextXActionType.INSERT, len: 1, body: { dataStream: 'B' } },
            ], ['body']), writer);
            bed.doc.apply(cell.actions);
            const [revisionId] = proposal.submission.revisionIds;
            const vote = { kind: 'decision', revisionId, decision, author: editor, date: proposal.submission.date } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            const startIndex = decision === 'accept' ? 2 : 0;
            const current = bed.doc.getBody()!;
            expect(current.tables).toEqual([{ tableId: 't', startIndex, endIndex: startIndex + len + 1 }]);
            expect(current.dataStream.slice(startIndex + 3, startIndex + 5)).toBe('AB');
            expect(current.sectionBreaks![0]).toMatchObject({ startIndex: startIndex + 6, sectionId: 'section_cell' });
            expect(current.revisions?.[cell.submission.revisionIds[0]]).toMatchObject({
                author: writer,
                spans: [{ start: startIndex + 4, end: startIndex + 5 }],
            });
            expect(bed.doc.getSnapshot().tableSource?.t).toEqual(snapshot.tableSource!.t);
        } finally {
            bed.univer.dispose();
        }
    });
});

describe('tracked table formatting', () => {
    it.each(['accept', 'reject'] as const)('reviews the final paragraph in a deleted cell control with %s', (decision) => {
        const snapshot = tableDocument();
        const body = snapshot.body!;
        const table = snapshot.tableSource!.t;
        const at = body.dataStream.indexOf(T.TABLE_ROW_END);
        const cell = `${T.TABLE_CELL_START}B\r\n${T.TABLE_CELL_END}`;
        body.dataStream = body.dataStream.slice(0, at) + cell + body.dataStream.slice(at);
        body.tables![0].endIndex += cell.length;
        body.paragraphs![1].startIndex += cell.length;
        body.paragraphs!.splice(1, 0, { startIndex: at + 2, paragraphId: 'wrapped' });
        body.sectionBreaks = [{ startIndex: body.dataStream.length - 1, sectionId: 'story' }];
        table.tableRows[0].tableCells.push({});
        table.tableColumns.push({ ...table.tableColumns[0] });
        body.customRanges = [
            { pos: at, end: at + cell.length - 1, tag: 'cell' },
            { pos: at + 1, end: at + 2, tag: 'block' },
            { pos: at + 1, end: at + 1, tag: 'inline' },
        ].map(({ pos, end, tag }) => ({ startIndex: pos, endIndex: end, rangeType: CustomRangeType.SDT, rangeId: tag, properties: { kind: 'richText', placement: tag, tag } }));
        body.revisions = { change: { kind: 'deleteTableCell', tableCell: { tableId: 't', controlContents: true }, author: editor, source: { part: 'word/document.xml', id: '5' }, spans: [{ start: at, end: at + 1 }] } };
        const bed = createTestBed(snapshot);
        try {
            expect(getDocumentReviewedText(bed.doc.getBody()!, 'current')).toContain(`${T.TABLE_CELL_START}     ` + `\r\n${T.TABLE_CELL_END}`);
            expect(getDocumentReviewedText(bed.doc.getBody()!, 'original')).toContain(cell);
            const vote = { kind: 'decision' as const, decision, revisionId: 'change', author: editor, date: '2026-12-07T00:00:00Z' };
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            const current = bed.doc.getBody()!;
            expect(current.dataStream).toContain(`${T.TABLE_CELL_START + (decision === 'accept' ? '     ' : 'B')}\r\n${T.TABLE_CELL_END}`);
            expect(bed.doc.getSnapshot().tableSource!.t.tableRows[0].tableCells).toHaveLength(2);
            expect(current.customRanges?.map((r) => r.properties?.tag).sort()).toEqual(['block', 'cell', 'inline']);
            expect(current.customRanges?.find((r) => r.rangeId === 'block')?.properties?.placement).toBe(decision === 'accept' ? 'row' : 'block');
            if (decision === 'accept') expect(current.customRanges?.find((r) => r.rangeId === 'inline')?.properties?.showingPlaceholder).toBe(true);
        } finally {
            bed.univer.dispose();
        }
    });

    it('keeps processing later deleted columns after a content control has moved around the table', () => {
        const snapshot = tableDocument();
        const table = snapshot.tableSource!.t;
        const body = snapshot.body!;
        const cell = (value: string) => `${T.TABLE_CELL_START + value}\r\n${T.TABLE_CELL_END}`;
        const row = (values: string[]) => T.TABLE_ROW_START + values.map(cell).join('') + T.TABLE_ROW_END;
        const rows = ['one', 'two', 'three'];
        const data = T.TABLE_START + rows.map((value) => row([value, 'M', '', 'T'])).join('') + T.TABLE_END;
        body.dataStream = `${data}\r\n`;
        body.tables![0].endIndex = data.length;
        body.paragraphs = Array.from(body.dataStream.matchAll(/\r/g), (match, i) => ({ startIndex: match.index!, paragraphId: `p${i}` }));
        body.sectionBreaks = [{ startIndex: body.dataStream.length - 1, sectionId: 'story' }];
        const template = table.tableRows[0];
        table.tableRows = rows.map(() => ({ ...template, tableCells: [{}, {}, {}, {}] }));
        table.tableColumns = Array.from({ length: 4 }, () => structuredClone(table.tableColumns[0]));
        body.revisions = {};
        body.customRanges = [];
        const ids: string[] = [];
        const cells = Array.from(data.matchAll(new RegExp(T.TABLE_CELL_START, 'g')), (match) => match.index!);
        for (const [rowIndex] of rows.entries()) {
            for (const column of [1, 3]) {
                const at = cells[rowIndex * 4 + column];
                const id = `${rowIndex}-${column}`;
                ids.push(id);
                body.revisions[id] = { kind: 'deleteTableCell', author: editor, source: { part: 'word/document.xml', id }, tableCell: { tableId: 't', controlContents: true }, spans: [{ start: at, end: at + 1 }] };
                for (const [placement, startIndex, endIndex] of [
                    ['cell', at, at + 4],
                    ['block', at + 1, at + 2],
                    ['inline', at + 1, at + 1],
                ] as const) {
                    body.customRanges.push({ startIndex, endIndex, rangeId: `${id}-${placement}`, rangeType: CustomRangeType.SDT, properties: { kind: 'richText', placement } });
                }
            }
        }
        const bed = createTestBed(snapshot);
        try {
            for (const revisionId of ids) {
                const vote = { kind: 'decision' as const, decision: 'accept' as const, author: editor, revisionId, date: '2026-12-07T00:00:00Z' };
                const actions = buildDocumentReviewActions(bed.doc, '', vote);
                validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
                bed.doc.apply(actions);
            }
            const current = bed.doc.getBody()!;
            expect(current.dataStream).toBe(`${T.TABLE_START + rows.map((value) => row([value, '     '])).join('') + T.TABLE_END}\r\n`);
            expect(bed.doc.getSnapshot().tableSource!.t.tableRows.map((r) => r.tableCells.length)).toEqual([2, 2, 2]);
            expect(current.customRanges?.filter((r) => r.properties?.showingPlaceholder).map((r) => r.rangeId).sort()).toEqual(
                ['0-3-inline', '1-3-inline', '2-3-inline']
            );
            for (const [i] of rows.entries()) {
                expect(current.customRanges?.find((r) => r.rangeId === `${i}-3-block`)).toMatchObject({
                    startIndex: current.tables![0].startIndex,
                    endIndex: current.tables![0].endIndex,
                    properties: { placement: i === rows.length - 1 ? 'table' : 'block' },
                });
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('reviews a native vertical merge and its relocated text with %s', (decision) => {
        const snapshot = tableDocument();
        const body = snapshot.body!;
        const row = (text: string) => `${T.TABLE_ROW_START + T.TABLE_CELL_START + text}\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
        const data = T.TABLE_START + row('AB') + row('') + row('outside') + T.TABLE_END;
        body.dataStream = `${data}\r\n`;
        body.tables![0].endIndex = data.length;
        body.paragraphs = Array.from(body.dataStream.matchAll(/\r/g), (m, i) => ({ startIndex: m.index!, paragraphId: `p${i}` }));
        body.sectionBreaks = Array.from(body.dataStream.matchAll(/\n/g), (m, i) => ({ startIndex: m.index!, sectionId: `section-${i}` }));
        const cells = [...data].flatMap((c, i) => c === T.TABLE_CELL_START ? [i] : []);
        const source = { part: 'word/document.xml', id: '1', order: 0 };
        const date = '2026-12-06T00:00:00Z';
        const owner = { author: editor, date, source };
        body.revisions = {
            merge: { kind: 'format', ...owner, target: 'tableCell', tableId: 't', spans: [{ start: cells[0], end: cells[0] + 1 }], properties: [{ key: 'rowSpan', after: 2 }] },
            copy: { kind: 'insert', ...owner, source: { ...source, id: '2' }, spans: [{ start: cells[0] + 2, end: cells[0] + 3 }] },
            removed: { kind: 'delete', ...owner, source: { ...source, id: '3' }, order: 0, at: { offset: cells[1] + 1, bias: 'left' }, fragment: { dataStream: 'B' } },
            separate: { kind: 'delete', ...owner, source: { ...source, id: '4' }, order: 1, at: { offset: cells[2] + 1, bias: 'left' }, fragment: { dataStream: 'B' } },
        };
        const table = snapshot.tableSource!.t;
        const template = table.tableRows[0];
        table.tableRows = [{ ...template, tableCells: [{ rowSpan: 2 }] }, { ...template, tableCells: [{ rowSpan: 0, columnSpan: 1, backgroundColor: { rgb: '#ff0000' } }] }, template];
        const bed = createTestBed(snapshot);
        try {
            const vote = { kind: 'decision' as const, decision, revisionId: 'merge', author: editor, date };
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            expect(Object.keys(bed.doc.getBody()!.revisions!).sort()).toEqual(['copy', 'separate']);
            const rows = bed.doc.getSnapshot().tableSource!.t.tableRows;
            expect(rows.map((r) => r.tableCells[0].rowSpan)).toEqual(decision === 'accept' ? [2, 0, undefined] : [undefined, undefined, undefined]);
            expect(rows[1].tableCells[0].backgroundColor).toEqual({ rgb: '#ff0000' });
            expect(bed.doc.getBody()!.dataStream).toBe(decision === 'accept'
                ? `${data}\r\n` :
                `${data.slice(0, cells[1] + 1)}B${data.slice(cells[1] + 1)}\r\n`);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([
        ['from', 'accept', 'target'],
        ['to', 'accept', 'target'],
        ['from', 'reject', 't'],
        ['to', 'reject', 't'],
    ] as const)('reviews a row move from %s with %s', (revisionId, decision, remaining) => {
        const source = tableDocument();
        const body = source.body!;
        const table = body.tables![0];
        const offset = table.endIndex;
        body.dataStream = body.dataStream.slice(0, offset) + body.dataStream;
        body.tables!.push({ tableId: 'target', startIndex: offset, endIndex: 2 * offset });
        const cell = body.paragraphs![0];
        const section = body.sectionBreaks![0];
        body.paragraphs! = [cell, { ...cell, startIndex: cell.startIndex + offset, paragraphId: 'copy' }, { startIndex: 2 * offset, paragraphId: 'end' }];
        body.sectionBreaks! = [section, { ...section, startIndex: section.startIndex + offset, sectionId: 'copy-section' }, { startIndex: 2 * offset + 1, sectionId: 'end-section' }];
        source.tableSource!.target = { ...source.tableSource!.t, tableId: 'target' };
        body.revisions = {
            from: { kind: 'deleteTableRow', author: editor, moveId: 'm', tableRow: { tableId: 't' }, spans: [{ start: 1, end: 2 }] },
            to: { kind: 'insert', author: editor, moveId: 'm', tableRow: { tableId: 'target' }, spans: [{ start: offset + 1, end: offset + 2 }] },
        };
        const bed = createTestBed(source);
        try {
            const vote = { kind: 'decision' as const, decision, revisionId, author: editor, date: '2026-12-06T00:00:00Z' };
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            expect(Object.keys(bed.doc.getSnapshot().tableSource!)).toEqual([remaining]);
            expect(bed.doc.getBody()!.tables).toEqual([{ tableId: remaining, startIndex: 0, endIndex: offset }]);
            expect(Object.keys(bed.doc.getSnapshot().review!.decisions!).sort()).toEqual(['from', 'to']);
        } finally {
            bed.univer.dispose();
        }
    });

    it('can accept a cell deletion after accepting the grid and rejecting a span in another row', () => {
        const source = tableDocument();
        const body = source.body!;
        const table = source.tableSource!.t;
        const rows = ['ABC', 'DEF'].map((text) => T.TABLE_ROW_START + [...text].map((c) =>
            `${T.TABLE_CELL_START + c}\r\n${T.TABLE_CELL_END}`).join('') + T.TABLE_ROW_END);
        const stream = T.TABLE_START + rows.join('') + T.TABLE_END;
        body.dataStream = `${stream}\r\n`;
        body.tables![0].endIndex = stream.length;
        const separators = [...body.dataStream].flatMap((c, i) => c === '\r' ? [i] : []);
        body.paragraphs = separators.map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}` }));
        body.sectionBreaks = separators.map((i) => ({ startIndex: i + 1, sectionId: `s-${i}` }));
        const columns = (count: number) => Array.from({ length: count }, () => structuredClone(table.tableColumns[0]));
        table.tableColumns = columns(4);
        const { trHeight } = table.tableRows[0];
        table.tableRows = [
            { trHeight, tableCells: [{}, {}, { columnSpan: 2 }] },
            { trHeight, tableCells: [{ columnSpan: 2 }, {}, {}] },
        ];
        const imported = { author: editor, source: { part: 'word/document.xml' }, tableId: 't' };
        const spans = (start: number) => [{ start, end: start + 1 }];
        body.revisions = {
            grid: { ...imported, kind: 'format', target: 'tableGrid', spans: spans(0), properties: [{ key: 'tableColumns', before: columns(5), after: columns(4) }] },
            span: { ...imported, kind: 'format', target: 'tableCell', spans: spans(stream.indexOf('E') - 1), properties: [{ key: 'columnSpan', before: 2 }] },
            cell: { kind: 'deleteTableCell', author: editor, tableCell: { tableId: 't' }, spans: spans(stream.indexOf('B') - 1) },
        };
        const bed = createTestBed(source);
        try {
            for (const revisionId of ['grid', 'span', 'cell']) {
                const vote = { kind: 'decision', revisionId, decision: revisionId === 'span' ? 'reject' : 'accept', author: editor, date: '2026-12-07' } as const;
                const actions = buildDocumentReviewActions(bed.doc, '', vote);
                validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
                bed.doc.apply(actions);
            }
            const result = bed.doc.getSnapshot().tableSource!.t;
            expect(result.tableColumns.map((c) => c.size.width.v)).toEqual([200, 100, 100]);
            expect(result.tableRows.map((r) => r.tableCells.map((c) => c.columnSpan ?? 1))).toEqual([[1, 2], [1, 1, 1]]);
            expect(bed.doc.getBody()!.dataStream.replace(/[^A-F]/g, '')).toBe('ACDEF');
        } finally {
            bed.univer.dispose();
        }
    });

    it('preserves an omitted trailing column when rejecting split cells on a restored grid', () => {
        const size = (v: number) => ({ type: TableSizeType.SPECIFIED, width: { v } });
        const rows = ['ABC', 'DEF'].map((letters) => T.TABLE_ROW_START + [...letters].map((c) =>
            `${T.TABLE_CELL_START + c}\r\n${T.TABLE_CELL_END}`).join('') + T.TABLE_ROW_END);
        const table = T.TABLE_START + rows.join('') + T.TABLE_END;
        const stream = `${table}\r\n`;
        const separators = [...stream].flatMap((c, i) => c === '\r' ? [i] : []);
        const anchor = stream.indexOf('C') - 1;
        const source = createDocumentData('restored-grid', {
            dataStream: stream,
            tables: [{ tableId: 't', startIndex: 0, endIndex: table.length }],
            paragraphs: separators.map((startIndex) => ({ startIndex, paragraphId: `p-${startIndex}` })),
            sectionBreaks: separators.map((at) => ({ startIndex: at + 1, sectionId: `s-${at}` })),
            revisions: { cell: { kind: 'insert', author: editor, tableCell: { tableId: 't' }, spans: [{ start: anchor, end: anchor + 1 }] } },
        });
        const cell = (v: number) => ({ size: size(v), tcWidthType: 'dxa' as const });
        const trHeight = { hRule: TableRowHeightRule.AUTO, val: { v: 0 } };
        source.tableSource = { t: { ...tableDocument().tableSource!.t, size: { type: TableSizeType.UNSPECIFIED, width: { v: 0 } }, tableColumns: [30, 30, 1, 29, 30].map((v) => ({ size: size(v) })), tableRows: [
            { trHeight, tableCells: [{ ...cell(61), columnSpan: 3 }, cell(29), cell(30)] },
            { trHeight, tableCells: [cell(30), cell(30), cell(30)] },
        ] } };
        const bed = createTestBed(source);
        try {
            const vote = { kind: 'decision', revisionId: 'cell', decision: 'reject', author: editor, date: '2026-12-07' } as const;
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            const result = bed.doc.getSnapshot().tableSource!.t;
            expect(result.tableRows[1]).toMatchObject({ gridAfter: 1, widthAfter: size(30) });
            expect(result.tableRows[1].tableCells.map((c) => c.size?.width.v)).toEqual([30, 30, 30]);
            expect(result.size).toEqual(size(120));
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([
        ['deleteTableCell', 'accept', true, false],
        ['deleteTableCell', 'reject', false, false],
        ['insert', 'accept', false, false],
        ['insert', 'reject', true, false],
        ['insert', 'reject', true, true],
    ] as const)('%s with %s keeps the review decision, cell text and shared grid together (reserved trailing column: %s)', (kind, decision, remove, reserved) => {
        const source = tableDocument();
        const body = source.body!;
        const table = source.tableSource!.t;
        const cell = `${T.TABLE_CELL_START}B\r\n${T.TABLE_CELL_END}`;
        const end = body.dataStream.indexOf(T.TABLE_ROW_END);
        body.dataStream = body.dataStream.slice(0, end) + cell + body.dataStream.slice(end);
        body.tables![0].endIndex += cell.length;
        body.paragraphs![1].startIndex += cell.length;
        body.sectionBreaks![1].startIndex += cell.length;
        body.paragraphs!.splice(1, 0, { startIndex: end + 2, paragraphId: 'second' });
        body.sectionBreaks!.splice(1, 0, { startIndex: end + 3, sectionId: 'second-end' });
        const size = { type: TableSizeType.SPECIFIED, width: { v: 30 } };
        table.tableColumns.push({ size });
        if (reserved) {
            table.size = { type: TableSizeType.UNSPECIFIED, width: { v: 0 } };
            table.tableRows[0].widthAfter = size;
        }
        table.tableRows[0].tableCells.push({ size, tcWidthType: 'dxa', sourceCellWidth: { value: 30, type: 'dxa' } });
        body.revisions = { cell: { kind, author: editor, tableCell: { tableId: 't' }, spans: [{ start: 2, end: 3 }] } };
        const bed = createTestBed(source);
        try {
            const vote = { kind: 'decision' as const, decision, revisionId: 'cell', author: editor, date: '2026-12-07' };
            const actions = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(actions)), vote, editor.id);
            bed.doc.apply(actions);
            const after = bed.doc.getSnapshot();
            expect(after.body!.dataStream.includes('A')).toBe(!remove);
            expect(after.body!.dataStream).toContain('B');
            expect(after.tableSource!.t.tableColumns.map((c) => c.size.width.v)).toEqual(remove && !reserved ? [130] : [100, 30]);
            if (reserved) expect(after.tableSource!.t.size).toEqual({ type: TableSizeType.SPECIFIED, width: { v: 130 } });
            expect(after.tableSource!.t.tableRows[0].gridAfter).toBe(reserved ? 1 : undefined);
            const restoredWidth = reserved ? 100 : 130;
            expect(after.tableSource!.t.tableRows[0].tableCells.at(-1)!.sourceCellWidth!.value).toBe(remove ? restoredWidth : 30);
            expect(after.review!.decisions!.cell.result).toBe(decision === 'accept' ? 'accepted' : 'rejected');
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('can %s an imported row width that Word restated', (decision) => {
        const width = { type: TableSizeType.SPECIFIED, width: { v: 100 } };
        const bed = tableFixture({
            rowWidth: {
                kind: 'format',
                target: 'tableRow',
                tableId: 't',
                spans: [{ start: 1, end: 2 }],
                author: editor,
                properties: [{ key: 'preferredTableWidth', before: width, after: width }],
            },
        });
        try {
            bed.doc.apply(JSONX.getInstance().insertOp(['tableSource', 't', 'tableRows', 0, 'preferredTableWidth'], width));
            const vote = { kind: 'decision' as const, revisionId: 'rowWidth', decision, author: editor, date: '2026-01-02' };
            const operation = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', operation, vote, editor.id);
            bed.doc.apply(operation);
            expect(bed.doc.getBody()!.revisions?.rowWidth).toBeUndefined();
            expect(bed.doc.getSnapshot().tableSource!.t.tableRows[0].preferredTableWidth).toEqual(width);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['', '\r'])('removes the last deleted row and preserves the following paragraph with separator %j', (separator) => {
        const bed = tableFixture({
            row: { kind: 'deleteTableRow', author: editor, tableRow: { tableId: 't' }, spans: [{ start: 1, end: 2 }] },
        }, separator);
        try {
            const vote = { kind: 'decision', revisionId: 'row', decision: 'accept', author: editor, date: '2026-12-06T00:00:00Z' } as const;
            const action = buildDocumentReviewActions(bed.doc, '', vote);
            bed.doc.apply(action);
            expect(bed.doc.getBody()!.dataStream).toBe('\r\n');
            expect(bed.doc.getBody()!.paragraphs).toMatchObject([{ startIndex: 0, paragraphId: 'end' }]);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([
        { accepted: 'visible', acceptFirst: true },
        { accepted: 'visible', acceptFirst: false },
        { accepted: 'hidden', acceptFirst: true },
        { accepted: 'hidden', acceptFirst: false },
    ])('keeps the $accepted resize when acceptFirst is $acceptFirst', ({ accepted, acceptFirst }) => {
        const date = '2026-12-06T00:00:00Z';
        const revisions: NonNullable<IDocumentBody['revisions']> = {};
        const size = (v: number) => ({ type: TableSizeType.SPECIFIED, width: { v } });
        for (const [id, width] of [['visible', 100], ['hidden', 125]] as const) {
            const format = { kind: 'format' as const, tableId: 't', spans: [{ start: 0, end: 1 }], author: { id, name: id }, date };
            revisions[id] = { ...format, target: 'table', properties: [{ key: 'size', before: size(80), after: size(width) }] };
            revisions[`${id}-grid`] = { ...format, target: 'tableGrid', tableSizeRevisionId: id, properties: [{ key: 'tableColumns', before: [{ size: size(80) }], after: [{ size: size(width) }] }] };
        }
        const bed = tableFixture(revisions);
        try {
            const rejected = accepted === 'visible' ? 'hidden' : 'visible';
            for (const revisionId of (acceptFirst ? [accepted, rejected] : [rejected, accepted])) {
                const vote = { kind: 'decision' as const, revisionId, groupRevisionIds: [revisionId, `${revisionId}-grid`], decision: revisionId === accepted ? 'accept' as const : 'reject' as const, author: editor, date };
                const actions = buildDocumentReviewActions(bed.doc, '', vote);
                validateDocumentReviewSubmission(bed.doc, '', actions, vote, editor.id);
                bed.doc.apply(actions);
            }
            const expected = size(accepted === 'visible' ? 100 : 125);
            const table = bed.doc.getSnapshot().tableSource!.t;
            expect(table.tableColumns[0].size).toEqual(expected);
            expect(table.size).toEqual(expected);
            expect(getDocumentReviewCardGroups(bed.doc.getBody()!).size).toBe(0);
        } finally {
            bed.univer.dispose();
        }
    });

    it('groups Word width records and restores the original cell preference in the same decision', () => {
        const date = '2026-12-06T00:00:00Z';
        const source = { part: 'word/document.xml' };
        const format = { kind: 'format' as const, tableId: 't', spans: [{ start: 0, end: 1 }], author: editor, date, source };
        const size = { type: TableSizeType.SPECIFIED, width: { v: 100 } };
        const previous = { ...size, width: { v: 80 } };
        const entries: NonNullable<IDocumentBody['revisions']> = {
            size: { ...format, target: 'table', properties: [{ key: 'size', before: previous, after: size }] },
            grid: { ...format, author: { name: '' }, date: undefined, target: 'tableGrid', properties: [{ key: 'tableColumns', before: [{ size: previous }], after: [{ size }] }] },
            cell: { ...format, target: 'tableCell', spans: [{ start: 2, end: 3 }], properties: [{ key: 'size', before: previous, after: size }] },
        };
        const bed = tableFixture(entries);
        try {
            const unrelated = { size: entries.size, cell: entries.cell };
            expect(getDocumentReviewCardGroups({ ...bed.doc.getBody()!, revisions: unrelated }).size).toBe(2);
            bed.doc.apply(JSONX.getInstance().insertOp(['tableSource', 't', 'tableRows', 0, 'tableCells', 0, 'size'], size));
            const members = ['size', 'grid', 'cell'];
            expect(getDocumentReviewCardGroups(bed.doc.getBody()!).get('size')).toEqual(members);
            const vote = { kind: 'decision' as const, revisionId: 'size', groupRevisionIds: members, decision: 'reject' as const, author: editor, date };
            const op = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', op, vote, editor.id);
            bed.doc.apply(op);
            expect(bed.doc.getSnapshot().tableSource!.t.tableRows[0].tableCells[0].size).toEqual(previous);
            expect(bed.doc.getSnapshot().tableSource!.t.tableColumns[0].size).toEqual(previous);
        } finally {
            bed.univer.dispose();
        }
    });

    it.each(['accept', 'reject'] as const)('reviews the resized grid and its percentage width in one decision on %s', (decision) => {
        const bed = tableFixture();
        try {
            const json = JSONX.getInstance();
            const sizePath = ['tableSource', 't', 'size'];
            const before = { type: TableSizeType.SPECIFIED, width: { u: NumberUnitType.PERCENT, v: 70 } };
            const after = { ...before, width: { ...before.width, v: 84 } };
            bed.doc.apply(json.replaceOp(sizePath, bed.doc.getSnapshot().tableSource!.t.size, before));
            const actions = JSONX.compose(json.replaceOp(sizePath, before, after), json.replaceOp(['tableSource', 't', 'tableColumns', 0, 'size', 'width', 'v'], 100, 120));
            const proposed = buildSuggestedDocumentEdit(bed.doc, '', actions, editor);
            bed.doc.apply(proposed.actions);
            const groups = getDocumentReviewCardGroups(bed.doc.getBody()!);
            expect(groups.size).toBe(1);
            const [[revisionId, members]] = groups;
            expect(members).toHaveLength(2);
            const vote = { kind: 'decision' as const, revisionId, groupRevisionIds: [...members], decision, author: editor, date: proposed.submission.date };
            const op = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', op, vote, editor.id);
            bed.doc.apply(op);
            const table = bed.doc.getSnapshot().tableSource!.t;
            expect(table.size).toEqual(decision === 'accept' ? after : before);
            expect(table.tableColumns[0].size.width.v).toBe(decision === 'accept' ? 120 : 100);
            expect(getDocumentReviewCardGroups(bed.doc.getBody()!).size).toBe(0);
        } finally {
            bed.univer.dispose();
        }
    });

    it('keeps a later absolute width intact when rejecting a conversion from percent', () => {
        const bed = tableFixture();
        try {
            const json = JSONX.getInstance();
            const path = ['tableSource', 't', 'size', 'width'];
            const percent = { u: NumberUnitType.PERCENT, v: 70 };
            bed.doc.apply(json.replaceOp(path, { v: 100 }, percent));
            const proposal = buildSuggestedDocumentEdit(bed.doc, '', json.replaceOp(path, percent, { v: 230 }), editor);
            bed.doc.apply(proposal.actions);
            bed.doc.apply(json.replaceOp(path, { v: 230 }, { v: 248 }));

            const vote = { kind: 'decision', revisionId: proposal.submission.revisionIds[0], decision: 'reject', author: editor, date: proposal.submission.date } as const;
            const operation = buildDocumentReviewActions(bed.doc, '', vote);
            validateDocumentReviewSubmission(bed.doc, '', operation, vote, editor.id);
            bed.doc.apply(operation);
            expect(bed.doc.getSnapshot().tableSource!.t.size.width).toEqual({ v: 248 });
        } finally {
            bed.univer.dispose();
        }
    });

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

    it.each([
        ['accept', 1],
        ['reject', 1],
        ['accept', 2],
        ['reject', 2],
    ] as const)('resolves an inserted row on %s with a cell spanning %i columns', (decision, span) => {
        const source = tableDocument();
        const table = source.tableSource!.t;
        if (span > 1) {
            table.tableColumns.push(structuredClone(table.tableColumns[0]));
            table.tableRows[0].tableCells[0].columnSpan = span;
        }
        const bed = createTestBed(source);
        try {
            const before = structuredClone(bed.doc.getBody()!);
            const firstRow = bed.doc.getSnapshot().tableSource!.t.tableRows[0];
            const row = `${T.TABLE_ROW_START + T.TABLE_CELL_START}\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
            const position = before.dataStream.indexOf(T.TABLE_END);
            const json = JSONX.getInstance();
            const insert = JSONX.compose(json.insertOp(['tableSource', 't', 'tableRows', 1], firstRow), json.editOp([
                { t: TextXActionType.RETAIN, len: position },
                { t: TextXActionType.INSERT, len: row.length, body: { dataStream: row, paragraphs: [{ startIndex: 2, paragraphId: 'new-cell' }], sectionBreaks: [{ startIndex: 3, sectionId: 'new-section' }] } },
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
