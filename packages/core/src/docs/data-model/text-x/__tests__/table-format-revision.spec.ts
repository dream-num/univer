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
import type {
    IDocumentBody,
    IDocumentFormatRevision,
    ITable,
    ITableCell,
} from '../../../../types/interfaces/i-document-data';
import {
    CustomRangeType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
} from '../../../../types/interfaces/i-document-data';
import { getDocumentReviewCardGroups, getDocumentReviewedText } from '../../revision-text';
import { DataStreamTreeTokenType as Token } from '../../types';
import { buildDocumentRevisionDecision } from '../document-revision';
import {
    getMergedCellDeletionIds,
    getTableFormatPositions,
    getTableFormatRestorations,
    projectRemovedTableCell,
} from '../table-format-revision';
import { TextX } from '../text-x';

const author = { id: 'alice', name: 'Alice' };
const date = '2026-01-01T00:00:00Z';
const source = { part: 'word/document.xml' };
const size = (v: number) => ({ type: TableSizeType.SPECIFIED, width: { v } });
const columns = (...widths: number[]) => widths.map((v) => ({ size: size(v) }));

function table(rows: ITableCell[][], widths: number[]): ITable {
    return {
        tableId: 't',
        tableRows: rows.map((tableCells) => ({ tableCells, trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } } })),
        tableColumns: columns(...widths),
        align: TableAlignmentType.START,
        indent: { v: 0 },
        textWrap: TableTextWrapType.NONE,
        position: { positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 }, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 } },
        dist: { distL: 0, distR: 0, distT: 0, distB: 0 },
        size: size(widths.reduce((sum, v) => sum + v, 0)),
    };
}

function stream(rows: string[][]): string {
    const row = (cells: string[]) => Token.TABLE_ROW_START + cells.map((text) => `${Token.TABLE_CELL_START + text}\r\n${Token.TABLE_CELL_END}`).join('') + Token.TABLE_ROW_END;
    return Token.TABLE_START + rows.map(row).join('') + Token.TABLE_END;
}

function bodyFor(text: string): IDocumentBody {
    return { dataStream: `${text}\r\n`, tables: [{ startIndex: 0, endIndex: text.length, tableId: 't' }] };
}

function format(target: IDocumentFormatRevision['target'], anchor: number, property: IDocumentFormatRevision['properties'][number]): IDocumentFormatRevision {
    return { kind: 'format', target, tableId: 't', author, date, source, spans: [{ start: anchor, end: anchor + 1 }], properties: [property] };
}

function markDeletedCellControl(body: IDocumentBody, cellStart: number, cellEnd: number): void {
    body.customRanges = [
        { placement: 'cell', start: cellStart, end: cellEnd - 1 },
        { placement: 'block', start: cellStart + 1, end: cellEnd - 4 },
        { placement: 'inline', start: cellStart + 1, end: cellEnd - 4 },
    ].map(({ placement, start, end }) => ({ rangeId: placement, rangeType: CustomRangeType.SDT, startIndex: start, endIndex: end, properties: { placement, kind: 'richText' } }));
    body.revisions = { cell: { kind: 'deleteTableCell', tableCell: { tableId: 't', controlContents: true }, author, source, spans: [{ start: cellStart, end: cellStart + 1 }] } };
}

describe('reviewing Word tables', () => {
    it('keeps the nested table out of the outer cell ordinals when removing a neighboring cell', () => {
        const nested = stream([['inside']]);
        const body = bodyFor(stream([[nested, 'remove', 'right'], ['a', 'b', 'c']]));
        const startIndex = body.dataStream.indexOf(nested);
        body.tables!.push({ startIndex, endIndex: startIndex + nested.length, tableId: 'inner' });

        const positions = getTableFormatPositions(body, 't')!;
        const inner = getTableFormatPositions(body, 'inner')!;
        const anchor = body.dataStream.indexOf('remove') - 1;
        expect(positions.rows.map((r) => r.cells.length)).toEqual([3, 3]);
        expect(inner.rows[0].cells).toEqual([body.dataStream.indexOf('inside') - 1]);
        const original = table([[{ tcWidthType: 'dxa', size: size(40) }, {}, {}], [{}, {}, {}]], [40, 60, 80]);
        const projected = projectRemovedTableCell(original, positions, anchor)!;
        expect(projected.tableColumns).toEqual(columns(40, 60, 80));
        expect(projected.tableRows[0].tableCells).toEqual([{ tcWidthType: 'dxa', size: size(100), columnSpan: 2 }, {}]);
        expect(projected.tableRows[1]).toEqual(original.tableRows[1]);
        expect(original.tableRows[0].tableCells).toHaveLength(3);
        expect(() => projectRemovedTableCell(original, positions, inner.rows[0].cells[0])).toThrow('Missing revised table cell');
    });

    it('fits a restored Word span between omitted columns without consuming the next cell', () => {
        const body = bodyFor(stream([['A', 'B'], ['C', 'D'], ['E', 'F', 'G', 'H']]));
        const positions = getTableFormatPositions(body, 't')!;
        const original = table([[{}, { columnSpan: 3 }], [{ columnSpan: 2 }, {}], [{}, {}, {}, {}]], [10, 20, 30, 40]);
        const row = original.tableRows[1];
        row.gridBefore = 1;
        row.gridAfter = 1;

        const result = projectRemovedTableCell(original, positions, positions.rows[0].cells[1])!;
        expect(result.tableRows[0].tableCells).toEqual([{ columnSpan: 4 }]);
        expect(result.tableRows[1]).toMatchObject({ gridBefore: 1, gridAfter: 1, tableCells: [{ columnSpan: 1 }, {}] });
        expect(row.tableCells[0].columnSpan).toBe(2);

        row.gridAfter = 2;
        expect(() => projectRemovedTableCell(original, positions, positions.rows[0].cells[1])).toThrow('Invalid revised cell span');
    });

    it.each(['empty', 'comment', 'peer deletion'] as const)('preserves independently anchored content beside a deleted cell control (%s)', (neighbor) => {
        const body = bodyFor(stream([['delete', '', 'keep']]));
        const [first, second] = getTableFormatPositions(body, 't')!.rows[0].cells;
        markDeletedCellControl(body, first, second);
        if (neighbor === 'comment') body.customRanges!.push({ rangeId: 'comment', rangeType: CustomRangeType.COMMENT, startIndex: second + 1, endIndex: second + 1 });
        if (neighbor === 'peer deletion') body.revisions!.peer = { kind: 'delete', author: { name: 'Bob' }, at: { offset: second + 1, bias: 'right' }, fragment: { dataStream: '旧' } };

        const expected = `${stream([neighbor === 'empty' ? ['keep'] : ['', 'keep']])}\r\n`;
        expect(getDocumentReviewedText(body, 'current')).toBe(expected);
        const accepted = TextX.apply(structuredClone(body), buildDocumentRevisionDecision(body, 'cell', 'accept'));
        expect(accepted.dataStream).toBe(expected);
        if (neighbor === 'comment') expect(accepted.customRanges).toContainEqual({ rangeId: 'comment', rangeType: CustomRangeType.COMMENT, startIndex: first + 1, endIndex: first + 1 });
        if (neighbor === 'peer deletion') {
            TextX.apply(accepted, buildDocumentRevisionDecision(accepted, 'peer', 'reject'));
            expect(accepted.dataStream).toBe(`${stream([['旧', 'keep']])}\r\n`);
        }
        const rejected = TextX.apply(structuredClone(body), buildDocumentRevisionDecision(body, 'cell', 'reject'));
        expect(rejected.dataStream).toBe(body.dataStream);
        expect(rejected.customRanges).toEqual(body.customRanges);
    });

    it.each([[0, 'block'], [1, 'table']] as const)('retains a styled placeholder and its container at the right edge of row %i', (rowIndex, placement) => {
        const rows = [['first', '原稿'], ['next', '草稿']];
        const body = bodyFor(stream(rows));
        const row = getTableFormatPositions(body, 't')!.rows[rowIndex];
        const start = row.cells[1];
        markDeletedCellControl(body, start, row.end - 1);
        body.textRuns = [{ st: start + 1, ed: start + 3, ts: { it: 1 } }];

        const op = buildDocumentRevisionDecision(body, 'cell', 'accept');
        const accepted = TextX.apply(structuredClone(body), op);
        rows[rowIndex][1] = '     ';
        expect(accepted.dataStream).toBe(`${stream(rows)}\r\n`);
        expect(accepted.textRuns).toEqual([{ st: start + 1, ed: start + 6, ts: { it: 1 } }]);
        expect(accepted.customRanges?.find((r) => r.rangeId === 'block')).toMatchObject({ startIndex: 0, properties: { placement } });
        expect(accepted.customRanges?.find((r) => r.rangeId === 'inline')).toMatchObject({ startIndex: start + 1, endIndex: start + 5, properties: { showingPlaceholder: true } });
        expect(getDocumentReviewedText(body, 'current')).toBe(accepted.dataStream);
        expect(getDocumentReviewedText(body, 'original')).toBe(body.dataStream);
    });

    it('rejects a resize while retaining a later grid edit or a separately edited preferred width', () => {
        const body = bodyFor(stream([['a', 'b']]));
        const current = table([[{}, {}]], [110, 115]);
        const width = format('table', 0, { key: 'size', before: size(180), after: size(210) });
        const grid = format('tableGrid', 0, { key: 'tableColumns', before: columns(80, 100), after: columns(110, 100) });
        expect(getTableFormatRestorations({ t: current }, body, width, grid)).toEqual([
            { path: ['t', 'size'], current: size(225), previous: size(195) },
        ]);
        expect(getTableFormatRestorations({ t: current }, body, grid)).toEqual([
            { path: ['t', 'tableColumns'], current: columns(110, 115), previous: columns(80, 115) },
        ]);
        current.size = size(237);
        expect(getTableFormatRestorations({ t: current }, body, width, grid)).toEqual([]);
    });

    it('groups the imported grid with its author and keeps ambiguous cell widths independently reviewable', () => {
        const body = bodyFor(stream([['a', 'b']]));
        const width = format('table', 0, { key: 'size', before: size(180), after: size(210) });
        const grid = { ...format('tableGrid', 0, { key: 'tableColumns', before: columns(80, 100), after: columns(110, 100) }), author: { name: '' }, date: undefined };
        const cell = format('tableCell', body.dataStream.indexOf('a') - 1, { key: 'size', before: size(80), after: size(110) });
        body.revisions = { width, grid, cell };
        expect([...getDocumentReviewCardGroups(body)]).toEqual([['width', ['width', 'grid', 'cell']]]);
        for (const conflicting of [{ ...cell, author: { name: 'Bob' } }, { ...cell }]) {
            body.revisions.extra = conflicting;
            const cards = getDocumentReviewCardGroups(body);
            expect([...cards.keys()].sort()).toEqual(['cell', 'extra', 'grid', 'width']);
            for (const [id, members] of cards) expect(members).toEqual([id]);
        }
    });

    it('matches vertical merge continuations by grid column and consumes a copied word only once', () => {
        const body = bodyFor(stream([['left', 'head乙'], [''], ['']]));
        const [head, second, third] = getTableFormatPositions(body, 't')!.rows;
        const rows = table([[{}, { rowSpan: 3 }], [{ rowSpan: 0 }], [{ rowSpan: 0 }]], [45, 70]);
        rows.tableRows[1].gridBefore = 1;
        rows.tableRows[2].gridBefore = 1;
        const merge = format('tableCell', head.cells[1], { key: 'rowSpan', after: 3 });
        const removed = (offset: number) => ({ kind: 'delete' as const, at: { offset, bias: 'left' as const }, fragment: { dataStream: '乙' }, author, date, source });
        const start = body.dataStream.indexOf('乙');
        body.revisions = {
            merge,
            copy: { kind: 'insert', author, date, source, spans: [{ start, end: start + 1 }] },
            second: removed(second.cells[0] + 1),
            third: removed(third.cells[0] + 1),
        };

        expect(getMergedCellDeletionIds({ t: rows }, body, merge)).toEqual(['second']);
        expect(getTableFormatRestorations({ t: rows }, body, merge).map((op) => op.path)).toEqual([
            ['t', 'tableRows', 0, 'tableCells', 1, 'rowSpan'],
            ['t', 'tableRows', 1, 'tableCells', 0, 'rowSpan'],
            ['t', 'tableRows', 2, 'tableCells', 0, 'rowSpan'],
        ]);
        body.revisions.second = { ...removed(second.cells[0] + 1), author: { name: 'Bob' } };
        expect(getMergedCellDeletionIds({ t: rows }, body, merge)).toEqual(['third']);
        rows.tableRows[2].gridBefore = 0;
        expect(getMergedCellDeletionIds({ t: rows }, body, merge)).toEqual([]);
        expect(getTableFormatRestorations({ t: rows }, body, merge)).toEqual([]);
    });
});
