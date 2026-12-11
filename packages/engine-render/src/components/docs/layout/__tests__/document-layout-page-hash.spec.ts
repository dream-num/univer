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

import { ColumnLayoutType, ColumnResponsiveType, DrawingTypeEnum, ObjectRelativeFromH, ObjectRelativeFromV, PositionedObjectLayoutType } from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { IDocumentSkeletonDrawing, IDocumentSkeletonPage } from '../../../../basics/i-document-skeleton-cached';
import { DocumentSkeletonPageType } from '../../../../basics/i-document-skeleton-cached';
import { createParagraphLayoutTestBed, createUnequalColumnTableTestBed } from '../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../doc-skeleton';
import { hashDocumentSkeletonPageGeometry } from '../document-layout-page-hash';
import {
    hydrateDocumentSkeletonPage,
    PAGINATED_OFFSET_NORMALIZATION_ORIGIN,
    serializeDocumentSkeletonPage,
    shiftPageCharacterOffsets,
} from '../document-layout-page-patch';

function canonicalWireGeometry(page: IDocumentSkeletonPage): string {
    const wire = serializeDocumentSkeletonPage(page, true);
    shiftPageCharacterOffsets(wire, PAGINATED_OFFSET_NORMALIZATION_ORIGIN - wire.st);
    return JSON.stringify(wire);
}

function createDrawing(drawingId: string, angle: number): IDocumentSkeletonDrawing {
    return {
        drawingId,
        angle,
        aLeft: 12.5,
        aTop: 8.25,
        width: 30,
        height: 20,
        initialState: false,
        columnLeft: 0,
        isPageBreak: false,
        lineTop: 0,
        lineHeight: 20,
        blockAnchorTop: 0,
        drawingOrigin: {
            drawingId,
            unitId: 'test-doc',
            subUnitId: 'test-doc',
            drawingType: DrawingTypeEnum.DRAWING_BLOCK,
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            docTransform: {
                angle,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 12.5 },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 8.25 },
                size: { width: 30, height: 20 },
            },
        },
    };
}

function firstLine(page: IDocumentSkeletonPage) {
    return page.sections[0].columns[0].lines[0];
}

function firstGlyph(page: IDocumentSkeletonPage) {
    return firstLine(page).divides[0].glyphGroup[0];
}

function firstTable(page: IDocumentSkeletonPage) {
    return [...page.skeTables.values()][0];
}

function createRichPage(): IDocumentSkeletonPage {
    const { injector } = createUnequalColumnTableTestBed({
        columnWidths: [180, 180],
        heights: [28],
        beforeTable: 'List item\r',
        afterTable: 'Following paragraph',
        pageHeight: 600,
    });
    const skeleton = injector.get(DocumentSkeleton);
    skeleton.calculate();
    const page = skeleton.getSkeletonData()!.pages[0];
    const line = firstLine(page);
    line.bullet = { listId: 'list', symbol: '•', ts: {}, startIndexItem: line.st };

    const row = firstTable(page).rows[0];
    const cell = row.cells[0];
    row.cells.push({ ...cell, sections: [], st: 0, ed: 0, isMergedCellCovered: true });
    const nestedPage = structuredClone(cell);
    nestedPage.parent = undefined;
    const columnId = 'column';
    const columnGroupId = 'group';
    const { st, ed } = cell;
    page.skeColumnGroups.set(columnGroupId, {
        columnGroupId,
        st,
        ed,
        left: 12,
        top: 30,
        width: 80,
        height: 24,
        columns: [{ columnId, st, ed, left: 0, top: 0, width: 80, height: 24, page: nestedPage }],
        columnGroupSource: {
            columnGroupId,
            columns: [{ columnId, widthRatio: 1 }],
            gap: { v: 0 },
            layout: ColumnLayoutType.FIXED,
            responsive: ColumnResponsiveType.SHRINK,
        },
    });

    const notePage = structuredClone(nestedPage);
    notePage.type = DocumentSkeletonPageType.NOTE;
    shiftPageCharacterOffsets(notePage, -notePage.st);
    page.notes = [{ noteId: 'note', referenceIndex: page.st + 3, continued: false, left: 0, top: 60, page: notePage }];
    page.noteDecorations = [{ kind: 'separator', left: 0, top: 55, page: structuredClone(notePage) }];
    page.skeDrawings.set('first', createDrawing('first', 15));
    page.skeDrawings.set('second', createDrawing('second', 30));

    return page;
}

// Flips bit 31 of the low word of an IEEE-754 double without changing its sign.
function flipMantissaBit(value: number): number {
    const bits = new DataView(new ArrayBuffer(8));
    bits.setFloat64(0, value);
    bits.setUint32(4, bits.getUint32(4) ^ 0x80000000);
    return bits.getFloat64(0);
}

describe('paginated geometry fingerprint', () => {
    let skeleton: DocumentSkeleton | undefined;

    afterEach(() => {
        skeleton?.dispose();
    });

    it('allows a shifted tail to reuse a page while rejecting a change to the text, font or line position', () => {
        const { viewModel, sectionBreakConfig } = createParagraphLayoutTestBed('The compact page still has a precise caret.\r');
        skeleton = DocumentSkeleton.create(viewModel, sectionBreakConfig.localeService);
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const patch = serializeDocumentSkeletonPage(page, true);
        const shifted = hydrateDocumentSkeletonPage(patch);
        shiftPageCharacterOffsets(shifted, 171);
        const baseline = hashDocumentSkeletonPageGeometry(page);
        expect(hashDocumentSkeletonPageGeometry(shifted)).toBe(baseline);

        const line = shifted.sections[0].columns[0].lines[0];
        const glyph = line.divides[0].glyphGroup[0];
        const firstCharacter = glyph.content;
        glyph.content = '漢';
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
        glyph.content = firstCharacter;
        const fontStyle = glyph.fontStyle!;
        glyph.fontStyle = { ...fontStyle, originFontSize: fontStyle.originFontSize + 2 };
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
        glyph.fontStyle = fontStyle;
        line.top += 1;
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
    });

    it.each([
        ['A漢B', 'A漢C'],
        ['A漢B', 'AB漢'],
        ['A漢B', 'A漢B\u0000'],
    ])('distinguishes packed text %j from %j', (before, after) => {
        const page = createRichPage();
        const edited = structuredClone(page);
        firstGlyph(page).content = before;
        firstGlyph(edited).content = after;

        expect(canonicalWireGeometry(edited)).not.toBe(canonicalWireGeometry(page));
        expect(hashDocumentSkeletonPageGeometry(edited)).not.toBe(hashDocumentSkeletonPageGeometry(page));
    });

    it('matches normalized wire geometry after an offset shift or a source-only change', () => {
        const page = createRichPage();
        const shifted = structuredClone(page);
        shiftPageCharacterOffsets(shifted, 171);
        shifted.skeDrawings.get('first')!.drawingOrigin.description = 'Edited source metadata';
        const table = firstTable(shifted);
        table.rows[0].rowSource.gridAfter = 2;
        table.tableSource.description = 'Edited table metadata';

        expect(canonicalWireGeometry(shifted)).toBe(canonicalWireGeometry(page));
        expect(hashDocumentSkeletonPageGeometry(shifted)).toBe(hashDocumentSkeletonPageGeometry(page));
    });

    const geometryEdits: Array<[string, (page: IDocumentSkeletonPage) => void]> = [
        ['list symbol', (page) => { firstLine(page).bullet!.symbol = '◦'; }],
        ['list start offset', (page) => { firstLine(page).bullet!.startIndexItem += 1; }],
        ['resolved table column width', (page) => { firstTable(page).tableSource.tableColumns[0].size.width!.v += 2; }],
        ['table source ID', (page) => { firstTable(page).tableSource.tableId = 'other-table'; }],
        ['row source index', (page) => { firstTable(page).rows[0].index += 1; }],
        ['empty cell range', (page) => {
            const [cell, empty] = firstTable(page).rows[0].cells;
            empty.st = cell.st;
            empty.ed = cell.ed;
        }],
        ['nested column position', (page) => { page.skeColumnGroups.get('group')!.columns[0].left += 1; }],
        ['nested column text', (page) => { firstGlyph(page.skeColumnGroups.get('group')!.columns[0].page).content = 'X'; }],
        ['note reference offset', (page) => { page.notes![0].referenceIndex += 1; }],
        ['note story text', (page) => { firstGlyph(page.notes![0].page).content = 'X'; }],
        ['note separator position', (page) => { page.noteDecorations![0].top += 1; }],
        ['two drawing angle sign bits', (page) => {
            for (const drawing of page.skeDrawings.values()) {
                drawing.angle = -drawing.angle;
            }
        }],
        ['two coordinate sign bits', (page) => {
            const drawing = page.skeDrawings.get('first')!;
            drawing.aLeft = -drawing.aLeft;
            drawing.aTop = -drawing.aTop;
        }],
        ['two coordinate mantissa bits', (page) => {
            const drawing = page.skeDrawings.get('first')!;
            drawing.aLeft = flipMantissaBit(drawing.aLeft);
            drawing.aTop = flipMantissaBit(drawing.aTop);
        }],
    ];

    it.each(geometryEdits)('changes when normalized wire geometry changes its %s', (_name, edit) => {
        const page = createRichPage();
        const edited = structuredClone(page);
        edit(edited);

        expect(canonicalWireGeometry(edited)).not.toBe(canonicalWireGeometry(page));
        expect(hashDocumentSkeletonPageGeometry(edited)).not.toBe(hashDocumentSkeletonPageGeometry(page));
    });
});
