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

import {
    AlignTypeV,
    BooleanNumber,
    ColumnLayoutType,
    ColumnResponsiveType,
    createDocumentModelWithStyle,
    CustomRangeType,
    DashStyleType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    Injector,
    JSONX,
    LocaleService,
    LocaleType,
    NamedStyleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    PresetListType,
    SectionType,
    SpacingRule,
    TableAlignmentType,
    TableLayoutType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    TextX,
    TextXActionType,
    Univer,
    VerticalAlignmentType,
} from '@univerjs/core';
import { memoryUsage, stdout } from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonPage, IDocumentSkeletonTable } from '../basics/i-document-skeleton-cached';
import type { IDocumentLayoutProgress } from '../components/docs/layout/document-layout-types';
import { PageLayoutType } from '../basics/i-document-skeleton-cached';
import { Vector2 } from '../basics/vector2';
import { registerDocumentReferenceLayoutResolver } from '../components/docs/document-reference-layout';
import { registerDocumentHeaderFooterReferenceResolver } from '../components/docs/header-footer-reference';
import {
    createParagraphLayoutTestBed,
    createUnequalColumnTableTestBed,
} from '../components/docs/layout/block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../components/docs/layout/doc-skeleton';
import * as pageHash from '../components/docs/layout/document-layout-page-hash';
import { getPageCharacterIndex } from '../components/docs/layout/document-layout-page-patch';
import { FontCache } from '../components/docs/layout/shaping-engine/font-cache';
import { DocumentViewModel } from '../components/docs/view-model/document-view-model';
import { DocumentLayoutSession } from '../worker-layout';

type LayoutPublication = ReturnType<DocumentLayoutSession['step']>['publication'];

function mockWorkerCanvas(beforeMeasureText?: (content: string) => void): void {
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('OffscreenCanvas', class {
        getContext() {
            return {
                font: '',
                textBaseline: 'alphabetic',
                measureText(this: { font: string }, content: string) {
                    beforeMeasureText?.(content);
                    const size = this.font.match(/([\d.]+)(px|pt)/);
                    const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                    return {
                        width: content.length * 7 * points / 11,
                        fontBoundingBoxAscent: 9 * points / 11,
                        fontBoundingBoxDescent: 3 * points / 11,
                        actualBoundingBoxAscent: 8 * points / 11,
                        actualBoundingBoxDescent: 2 * points / 11,
                    };
                },
            };
        }
    });
}

function normalizeSkeleton(value: unknown): unknown {
    if (value instanceof Map) {
        return [...value].map(([key, item]) => [key, normalizeSkeleton(item)]);
    }
    if (Array.isArray(value)) {
        return value.map(normalizeSkeleton);
    }
    if (value != null && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                // drawingAnchor.elements contains active-layout line references.
                // Publications preserve the anchor's persistent paragraph/top
                // semantics and deliberately rebuild those scratch references.
                .filter(([key]) => key !== 'parent' && key !== 'elements')
                .map(([key, item]) => [key, normalizeSkeleton(item)])
        );
    }
    return value;
}

function percentile(samples: number[], ratio: number): number {
    const sorted = [...samples].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)] ?? 0;
}

function measurePatchTransfer(
    skeleton: DocumentSkeleton,
    publication: NonNullable<LayoutPublication>,
    progress: IDocumentLayoutProgress
): number {
    // Process-wide CPU includes background work. Use elapsed time when the thread CPU clock is unavailable.
    const elapsedStart = performance.now();
    const cpuStart = process.threadCpuUsage?.();
    skeleton.applyLayoutPublication(structuredClone(publication), progress);
    if (cpuStart == null) {
        return performance.now() - elapsedStart;
    }
    const { user, system } = process.threadCpuUsage(cpuStart);
    return (user + system) / 1_000;
}

function expectBoundedPatchTransfer(samples: number[]): void {
    expect(samples.length).toBeGreaterThan(0);
    expect(percentile(samples, 0.95)).toBeLessThan(50);
    expect(Math.max(...samples)).toBeLessThan(100);
}

function summarizePages(skeleton: ReturnType<DocumentSkeleton['getSkeletonData']>) {
    return skeleton?.pages.map((page) => ({
        st: page.st,
        ed: page.ed,
        headerId: page.headerId,
        footerId: page.footerId,
        drawingIds: [...page.skeDrawings.keys()],
        tableIds: [...page.skeTables.keys()],
        columnGroupIds: [...page.skeColumnGroups.keys()],
    }));
}

function summarizeDrawingAnchors(skeleton: ReturnType<DocumentSkeleton['getSkeletonData']>) {
    return [...(skeleton?.drawingAnchor ?? [])].map(([segmentId, anchors]) => ({
        segmentId,
        anchors: [...anchors].map(([paragraphIndex, anchor]) => ({
            paragraphIndex,
            top: anchor.top,
        })),
    }));
}

function collectNestedElementIds(skeleton: ReturnType<DocumentSkeleton['getSkeletonData']>) {
    const drawingIds = new Set<string>();
    const tableIds = new Set<string>();
    const columnGroupIds = new Set<string>();
    const visit = (page: IDocumentSkeletonPage): void => {
        page.skeDrawings.forEach((_drawing, drawingId) => drawingIds.add(drawingId));
        page.skeTables.forEach((table, tableId) => {
            tableIds.add(tableId);
            table.rows.forEach((row) => row.cells.forEach(visit));
        });
        page.skeColumnGroups.forEach((columnGroup, columnGroupId) => {
            columnGroupIds.add(columnGroupId);
            columnGroup.columns.forEach((column) => visit(column.page));
        });
    };
    skeleton?.pages.forEach(visit);
    skeleton?.skeHeaders.forEach((pages) => pages.forEach(visit));
    skeleton?.skeFooters.forEach((pages) => pages.forEach(visit));
    return { drawingIds, tableIds, columnGroupIds };
}

describe('worker document layout session', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
    });

    it.each([
        {
            label: 'inline across pages',
            wrap: TableTextWrapType.NONE,
            beforeTable: 'First column\rSecond line\rThird line\r',
            afterTable: '',
            pageHeight: 125,
            heights: [72, 72],
            pageCount: 2,
            expectedSlices: undefined,
            expectedRows: undefined,
            expectedAfterPage: undefined,
            expectedAfterColumn: undefined,
        },
        {
            label: 'inline control splits row 2 to column 2 with After',
            wrap: TableTextWrapType.NONE,
            beforeTable: '',
            afterTable: 'After\r',
            pageHeight: 150,
            heights: [78, 58],
            pageCount: 1,
            expectedSlices: [[
                { top: 0, left: 0, width: 100, height: 78 },
                { top: 0, left: 150, width: 100, height: 58 },
            ]],
            expectedRows: undefined,
            expectedAfterPage: 0,
            expectedAfterColumn: 1,
        },
        {
            label: 'wrapped Case 1 stays intact in column 1 with After in column 2',
            wrap: TableTextWrapType.WRAP,
            beforeTable: '',
            afterTable: 'After\r',
            pageHeight: 150,
            heights: [78, 58],
            pageCount: 1,
            expectedSlices: [[
                { top: 0, left: 0, width: 100, height: 136 },
            ]],
            expectedRows: [
                { top: 0, height: 78 },
                { top: 78, height: 58 },
            ],
            expectedAfterPage: 0,
            expectedAfterColumn: 1,
        },
        {
            label: 'wrapped Case 2 oversized table keeps After on page 1 column 2',
            wrap: TableTextWrapType.WRAP,
            beforeTable: '',
            afterTable: 'After\r',
            pageHeight: 150,
            heights: [78, 96],
            pageCount: 1,
            expectedSlices: [[
                { top: 0, left: 0, width: 100, height: 174 },
            ]],
            expectedRows: [
                { top: 0, height: 78 },
                { top: 78, height: 96 },
            ],
            expectedAfterPage: 0,
            expectedAfterColumn: 1,
        },
        {
            label: 'wrapped Case 3 moves oversized table after Intro to page 2 column 1 and After to page 3',
            wrap: TableTextWrapType.WRAP,
            beforeTable: 'Intro\r',
            afterTable: 'After\r',
            pageHeight: 150,
            heights: [78, 58],
            pageCount: 3,
            expectedSlices: [
                [],
                [{ top: 0, left: 0, width: 100, height: 136 }],
                [],
            ],
            expectedRows: [
                { top: 0, height: 78 },
                { top: 78, height: 58 },
            ],
            expectedAfterPage: 2,
            expectedAfterColumn: 0,
        },
        {
            label: 'wrapped Case 3b moves short table after Intro to page 1 column 2 with After',
            wrap: TableTextWrapType.WRAP,
            beforeTable: 'Intro 1\rIntro 2\rIntro 3\r',
            afterTable: 'After\r',
            pageHeight: 150,
            heights: [40, 40],
            pageCount: 1,
            expectedSlices: [[
                { top: 0, left: 150, width: 100, height: 80 },
            ]],
            expectedRows: [
                { top: 0, height: 40 },
                { top: 40, height: 40 },
            ],
            expectedAfterPage: 0,
            expectedAfterColumn: 1,
        },
    ])('publishes table slices across unequal columns with one work unit per step ($label)', ({
        wrap,
        beforeTable,
        afterTable,
        pageHeight,
        heights,
        pageCount,
        expectedSlices,
        expectedRows,
        expectedAfterPage,
        expectedAfterColumn,
    }) => {
        mockWorkerCanvas();
        const bed = createUnequalColumnTableTestBed({
            columnWidths: [100, 160],
            beforeTable,
            afterTable,
            pageHeight,
            heights,
            textWrap: wrap,
            align: TableAlignmentType.CENTER,
        });
        const locale = bed.injector.get(LocaleService);
        const synchronous = bed.injector.get(DocumentSkeleton);
        const worker = bed.injector.createInstance(DocumentLayoutSession, bed.dataModel, locale);
        try {
            const generation = worker.start();
            let { progress } = worker.step(generation, 0, 1);
            for (let step = 0; step < 200 && !progress.complete; step++) {
                ({ progress } = worker.step(generation, 0, 1));
            }
            expect(progress).toMatchObject({ complete: true, publishedPageCount: pageCount });
            const geometry = ({ top, left, width, height }: Pick<IDocumentSkeletonTable, 'top' | 'left' | 'width' | 'height'>) =>
                ({ top, left, width, height });
            synchronous.calculate();
            const syncPages = synchronous.getSkeletonData()!.pages;
            const syncSlices = syncPages.map((page) => [...page.skeTables.values()].map(geometry));
            if (expectedSlices) {
                expect(syncSlices).toEqual(expectedSlices);
            }
            const syncRowIndices = syncPages.flatMap((page) =>
                [...page.skeTables.values()].flatMap((table) => table.rows.map((row) => row.index))
            );
            expect(syncRowIndices).toEqual([0, 1]);
            if (expectedRows) {
                const table = syncPages.flatMap((page) => [...page.skeTables.values()])[0];
                expect(table.rows.map(({ top, height }) => ({ top, height }))).toEqual(expectedRows);
            }
            if (expectedAfterPage != null && expectedAfterColumn != null) {
                const afterParagraphIndex = bed.dataModel.getBody()!.dataStream.lastIndexOf('\r');
                const findAfterLocation = (pages: IDocumentSkeletonPage[]) => {
                    for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
                        for (const section of pages[pageIndex].sections) {
                            for (let colIndex = 0; colIndex < section.columns.length; colIndex++) {
                                if (section.columns[colIndex].lines.some((line) => line.paragraphIndex === afterParagraphIndex)) {
                                    return { pageIndex, colIndex };
                                }
                            }
                        }
                    }
                    return undefined;
                };
                expect(findAfterLocation(syncPages)).toEqual({
                    pageIndex: expectedAfterPage,
                    colIndex: expectedAfterColumn,
                });
            }
            const workerSlices = Array.from({ length: pageCount }, (_, index) =>
                worker.getPage(index)?.page.skeTables.map(([, table]) => geometry(table)));
            expect(workerSlices).toEqual(syncSlices);
            const workerRowIndices = Array.from({ length: pageCount }, (_, index) =>
                worker.getPage(index)?.page.skeTables.flatMap(([, table]) => table.rows.map((row) => row.index)) ?? []).flat();
            expect(workerRowIndices).toEqual([0, 1]);
        } finally {
            worker.dispose();
        }
    });

    it.each([
        { anchor: ObjectRelativeFromV.PAGE, offset: 0, percent: 95, mode: '15' },
        { anchor: ObjectRelativeFromV.MARGIN, offset: 8, percent: 45, mode: '15' },
        { anchor: ObjectRelativeFromV.PAGE, offset: 0, percent: 45, mode: '14' },
    ])('publishes each row and the full body after a wrapped table retries placement ($anchor, $percent%, mode $mode)', ({ anchor, offset, percent, mode }) => {
        mockWorkerCanvas();
        const bed = createUnequalColumnTableTestBed({
            columnWidths: [100, 160],
            beforeTable: 'Intro1\r',
            afterTable: 'After',
            pageHeight: 150,
            heights: [78, 58],
            textWrap: TableTextWrapType.WRAP,
        });
        const source = bed.dataModel.getSnapshot().tableSource!.table;
        bed.dataModel.documentStyle.compatibilitySettings = { compatibilityMode: mode };
        source.position.positionV = { relativeFrom: anchor, posOffset: offset };
        source.size!.width.v = percent;
        const locale = bed.injector.get(LocaleService);
        const skeleton = bed.injector.get(DocumentSkeleton);
        const worker = bed.injector.createInstance(DocumentLayoutSession, bed.dataModel, locale);
        try {
            skeleton.calculate();
            const pages = skeleton.getSkeletonData()!.pages;
            const end = bed.dataModel.getBody()!.dataStream.length - 1;
            expect(pages.at(-1)?.ed).toBe(end);
            const tables = pages.flatMap((page) => [...page.skeTables.values()]);
            expect(tables.flatMap((table) => table.rows.map((row) => row.index))).toEqual([0, 1]);
            if (mode === '14') {
                const after = bed.dataModel.getBody()!.dataStream.lastIndexOf('\r');
                expect(pages).toHaveLength(2);
                expect(pages[1].sections[0].columns[1].lines.some((line) => line.paragraphIndex === after)).toBe(true);
            }
            for (const table of tables) {
                expect(table.width).toBeCloseTo(percent);
            }

            const generation = worker.start();
            let { progress } = worker.step(generation, 0, 1);
            for (let step = 0; !progress.complete && step < 200; step++) {
                ({ progress } = worker.step(generation, 0, 1));
            }
            expect(progress).toMatchObject({ complete: true, publishedPageCount: pages.length });
            for (const [index, page] of pages.entries()) {
                const published = worker.getPage(index)!.page;
                expect([published.st, published.ed]).toEqual([page.st, page.ed]);
                const expected = [...page.skeTables].map(([id, table]) => [id, table.width, table.rows.map((row) => row.index)]);
                expect(published.skeTables.map(([id, table]) => [id, table.width, table.rows.map((row) => row.index)])).toEqual(expected);
            }
        } finally {
            worker.dispose();
        }
    });

    it.each([
        { mode: '12', anchor: ObjectRelativeFromV.MARGIN, position: {}, paperTop: undefined },
        { mode: '14', anchor: ObjectRelativeFromV.PAGE, position: { posOffset: 0 }, paperTop: undefined },
        { mode: '14', anchor: ObjectRelativeFromV.PAGE, position: { posOffset: 1 / 15 }, paperTop: 1 / 15 },
        { mode: '14', anchor: ObjectRelativeFromV.PAGE, position: { align: AlignTypeV.TOP }, paperTop: 0 },
        { mode: '14', anchor: ObjectRelativeFromV.PAGE, position: { align: AlignTypeV.CENTER }, paperTop: 284 },
        { mode: '14', anchor: ObjectRelativeFromV.PAGE, position: { posOffset: 590 }, paperTop: 568 },
        { mode: '15', anchor: ObjectRelativeFromV.PAGE, position: { posOffset: -4 }, paperTop: 0 },
        { mode: '15', anchor: ObjectRelativeFromV.PAGE, position: {}, paperTop: 0 },
    ])('places a wrapped table against its Word vertical reference ($mode, $anchor, $position)', ({ mode, anchor, position, paperTop }) => {
        mockWorkerCanvas();
        const { dataModel, injector } = createUnequalColumnTableTestBed({
            columnWidths: [160],
            beforeTable: 'Intro\r',
            pageHeight: 600,
            heights: [32],
            textWrap: TableTextWrapType.WRAP,
        });
        dataModel.documentStyle.compatibilitySettings = { compatibilityMode: mode };
        const source = dataModel.getSnapshot().tableSource!.table;
        source.position.positionV = { relativeFrom: anchor, ...position };
        const skeleton = injector.get(DocumentSkeleton);
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const table = page.skeTables.get('table')!;
        const intro = page.sections[0].columns[0].lines[0];
        const expectedTop = paperTop == null ? intro.top + intro.lineHeight : paperTop - page.marginTop;
        expect(table.top).toBeCloseTo(expectedTop);
        expect(source.position.positionV).toEqual({ relativeFrom: anchor, ...position });
    });

    it.each([[false, 1, true], [true, 1, true], [false, 40, true], [false, 2200, true], [false, 1, false]] as const)('publishes the final caret page against stable references (empty: %s, characters: %i, has stable prefix: %s)', (empty, count, hasStablePrefix) => {
        const text = '加'.repeat(count);
        mockWorkerCanvas();
        const create = (insert: string) => {
            const lines = ['\u001F8\u001E', 'Previous page', `Last sentence.${empty ? '' : insert}`, empty ? insert : ''];
            const dataStream = `${lines.join('\r')}\r\n`;
            const body = {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({
                    paragraphId: String(i),
                    startIndex: match.index,
                    paragraphStyle: { pageBreakBefore: hasStablePrefix && (i === 1 || i === 2) ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                })),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 's' }],
                customRanges: [{ rangeId: 'reference', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 2 }],
            };
            const bed = createParagraphLayoutTestBed('', {
                body,
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 260, height: 600 } },
            });
            const registration = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (document) => document.body!.dataStream.includes('\u001F8\u001E')
                    ? { ...document, body: { ...body, dataStream: dataStream.replace('\u001F8\u001E', '\u001F9\u001E') } }
                    : undefined,
            });
            return { ...bed, registration };
        };
        const before = create('');
        const after = create(text);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const anchor = after.dataModel.getBody()!.dataStream.indexOf('加');
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + text.length,
                // A structural reference edit on the first page has no local text replacement range.
                invalidation: hasStablePrefix ? { oldStart: anchor, oldEnd: anchor, newEnd: anchor + text.length } : undefined,
                reuseUnaffectedTail: false,
            });
            let progress = warm.stepIncrementalLayout(generation, 0, 1);
            for (let step = 0; step < 80 && !progress.interactionWindowComplete && !progress.complete; step++) {
                progress = warm.stepIncrementalLayout(generation, 0, 1);
            }
            if (hasStablePrefix) {
                expect(progress.interactionWindowComplete).toBe(true);
                expect(progress.didPublishAnchor).toBe(true);
                expect(progress.complete).toBe(false);
            }
            const targetPage = cold.getSkeletonData()!.pages.findIndex((page) => page.st <= anchor + text.length && page.ed >= anchor + text.length);
            if (hasStablePrefix) expect(targetPage).toBeGreaterThanOrEqual(text.length > 40 ? 3 : 2);
            else expect(targetPage).toBe(0);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages[targetPage])).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages[targetPage]));
            for (let i = 0; i < 80 && !progress.complete; i++) progress = warm.stepIncrementalLayout(generation, 100, 8);
            expect(progress.complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            warm.dispose();
            cold.dispose();
            before.registration.dispose();
            after.registration.dispose();
        }
    });

    it.each([['x', false], ['x', true], ['long '.repeat(40), true]] as const)('keeps projected text during an edit (%s) with a following drawing (%s)', (insert, drawing) => {
        mockWorkerCanvas();
        const createStory = (middle: string) => {
            const body = (value: string) => {
                const lines = ['First', 'Second', `\u001F${value}\u001E`, middle, ...(drawing ? [DataStreamTreeTokenType.CUSTOM_BLOCK] : []), 'Last'];
                const dataStream = `${lines.join('\r')}\r\n`;
                let offset = -1;
                const field = dataStream.indexOf('\u001F');
                return {
                    dataStream,
                    paragraphs: lines.map((line, i) => ({
                        paragraphId: `p${i}`,
                        startIndex: (offset += line.length + 1),
                        paragraphStyle: { pageBreakBefore: i === 1 || i === 2 || i === lines.length - 1 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                    })),
                    customBlocks: drawing ? [{ blockId: 'picture', startIndex: dataStream.indexOf(DataStreamTreeTokenType.CUSTOM_BLOCK) }] : [],
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                    customRanges: [{ rangeId: 'ref', rangeType: CustomRangeType.FIELD, startIndex: field, endIndex: field + value.length + 1 }],
                };
            };
            const bed = createParagraphLayoutTestBed('', {
                body: body('9'),
                drawings: drawing
                    ? { picture: {
                        drawingId: 'picture',
                        unitId: 'doc',
                        subUnitId: 'doc',
                        drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                        layoutType: PositionedObjectLayoutType.INLINE,
                        docTransform: {
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                            size: { width: 30, height: 16 },
                        },
                    } }
                    : undefined,
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageSize: { width: 260, height: 600 } },
            });
            const registration = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (document) => document.body!.dataStream.includes('\u001F9\u001E')
                    ? { ...document, body: body('123') }
                    : undefined,
            });
            return { ...bed, registration };
        };
        const before = createStory('middle');
        const after = createStory(`mid${insert}dle`);
        const foreground = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            foreground.calculate();
            cold.calculate();
            const offset = before.dataModel.getBody()!.dataStream.indexOf('middle') + 3;
            foreground.getViewModel().reset(after.dataModel);
            const generation = foreground.startIncrementalLayout({
                reason: 'edit',
                anchor: offset,
                priorityAnchor: offset + insert.length,
                invalidation: { oldStart: offset, oldEnd: offset, newEnd: offset + insert.length },
                reuseUnaffectedTail: false,
            });
            let progress = foreground.stepIncrementalLayout(generation, 100, 1);
            if (insert === 'x') {
                expect(progress.didPublishAnchor).toBe(true);
                expect(progress.interactionWindowComplete).toBe(true);
                if (drawing) {
                    const actual = foreground.getSkeletonData()!.pages.flatMap((page) => [...page.skeDrawings.values()]);
                    const expected = cold.getSkeletonData()!.pages.flatMap((page) => [...page.skeDrawings.values()]);
                    expect(actual.map(({ drawingId, aTop, aLeft }) => [drawingId, aTop, aLeft]))
                        .toEqual(expected.map(({ drawingId, aTop, aLeft }) => [drawingId, aTop, aLeft]));
                    expect(actual).toHaveLength(1);
                }
                expect(normalizeSkeleton(foreground.getSkeletonData()!.pages[2])).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages[2]));
            }
            for (let i = 0; i < 500 && !progress.complete; i++) progress = foreground.stepIncrementalLayout(generation, 100, 4);
            expect(progress.complete).toBe(true);
            expect(normalizeSkeleton(foreground.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            foreground.dispose();
            cold.dispose();
            before.registration.dispose();
            after.registration.dispose();
        }
    });

    it('replays a page-top keep-next move when resuming a body edit', () => {
        mockWorkerCanvas();
        const createStory = (word: string) => {
            const contents = ['Prefix', 'Heading', word];
            const dataStream = `${contents.join('\r')}\r\n`;
            let offset = -1;
            return createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 120, height: 120 },
                    marginTop: 20,
                    marginBottom: 20,
                    marginLeft: 20,
                    marginRight: 20,
                },
                body: {
                    dataStream,
                    paragraphs: contents.map((text, i) => ({
                        startIndex: (offset += text.length + 1),
                        paragraphStyle: [
                            { lineSpacing: 50, spacingRule: SpacingRule.EXACT },
                            { keepNext: BooleanNumber.TRUE },
                            { spaceAbove: { v: 8 } },
                        ][i],
                    })),
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                },
            });
        };
        const before = createStory('Following paragraph words');
        const after = createStory('Following paragraph wordsx');
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const page = warm.getSkeletonData()!.pages[1];
            expect(page.sections[0].columns[0].lines[0].st).toBe('Prefix\r'.length);
            const anchor = before.dataModel.getBody()!.dataStream.lastIndexOf('\r');
            warm.getViewModel().reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                releaseProjectedBaseline: true,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
            });
            let complete = false;
            for (let i = 0; i < 100 && !complete; i++) {
                complete = warm.stepIncrementalLayout(generation, 100, 4).complete;
            }
            expect(complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it.each(['header', 'footer'] as const)('publishes a shared %s edit on both pages when the body reservation fits', (kind) => {
        mockWorkerCanvas();
        const setup = (text: string) => {
            const body = { dataStream: `${text}\r\n`, paragraphs: [{ startIndex: text.length, paragraphId: 'shared' }] };
            return createParagraphLayoutTestBed('', {
                body: { dataStream: 'A\rB\r\n', paragraphs: [
                    { paragraphId: 'a', startIndex: 1 },
                    { paragraphId: 'b', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                ] },
                ...(kind === 'header' ? { headers: { h: { headerId: 'h', body } } } : { footers: { h: { footerId: 'h', body } } }),
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    ...(kind === 'header' ? { defaultHeaderId: 'h' } : { defaultFooterId: 'h' }),
                    pageSize: { width: 160, height: 300 },
                    marginTop: 50,
                    marginBottom: 50,
                },
            });
        };
        const before = setup('A');
        const after = setup('AB');
        const larger = setup('long story '.repeat(50));
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const original = warm.getSkeletonData()!;
            const resources = kind === 'header' ? 'skeHeaders' : 'skeFooters';
            const previous = normalizeSkeleton(original[resources]);
            warm.getViewModel().reset(after.dataModel);
            expect(warm.refreshHeaderFooterForInteraction('h', 1)).toBe(true);
            expect(warm.getSkeletonData()!.pages).toBe(original.pages);
            expect(warm.getSkeletonData()!.pages).toHaveLength(2);
            expect(normalizeSkeleton(warm.getSkeletonData()![resources])).toEqual(normalizeSkeleton(cold.getSkeletonData()![resources]));
            for (const index of [0, 1]) expect(warm.findNodeByCharIndex(1, 'h', index)?.content).toBe('B');
            expect(normalizeSkeleton(original[resources])).toEqual(previous);
            const preview = warm.getSkeletonData();
            warm.getViewModel().reset(larger.dataModel);
            expect(warm.refreshHeaderFooterForInteraction('h', 1)).toBe(false);
            expect(warm.getSkeletonData()).toBe(preview);
            warm.getViewModel().reset(after.dataModel);
            const generation = warm.startIncrementalLayout({ reason: 'edit', anchor: 0, releaseProjectedBaseline: true });
            let complete = false;
            for (let step = 0; step < 100 && !complete; step++) complete = warm.stepIncrementalLayout(generation, 100, 1).complete;
            expect(complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()![resources])).toEqual(normalizeSkeleton(cold.getSkeletonData()![resources]));
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it('rechecks source header references against projected text before accepting their heights', () => {
        mockWorkerCanvas();
        const field = (value: string, type: string) => ({
            dataStream: `\u001F${value}\u001E\r\n`,
            paragraphs: [{ paragraphId: 'p', startIndex: value.length + 2 }],
            sectionBreaks: [{ startIndex: value.length + 3, sectionId: 'reference-section' }],
            customRanges: [{ rangeId: 'r', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: value.length + 1, properties: { fieldType: type } }],
        });
        const bed = createParagraphLayoutTestBed('', {
            body: field('9', 'REF'),
            headers: { h: { headerId: 'h', body: field('x', 'STYLEREF') } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'h', marginTop: 0, marginHeader: 0 },
        });
        const bodyRef = registerDocumentReferenceLayoutResolver(bed.dataModel, {
            hasReferences: () => true,
            project: (doc) => doc.body!.dataStream.includes('9') ? { ...doc, body: field('10', 'REF') } : undefined,
        });
        const headerRef = registerDocumentHeaderFooterReferenceResolver(bed.dataModel, (doc) =>
            field(doc.body!.dataStream.includes('9') ? 'short' : 'long header '.repeat(14), 'STYLEREF'));
        const warm = DocumentSkeleton.create(bed.viewModel, bed.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(bed.injector.createInstance(DocumentViewModel, bed.dataModel), bed.injector.get(LocaleService));
        try {
            cold.calculate();
            const gen = warm.startIncrementalLayout({ reason: 'initial', releaseProjectedBaseline: true });
            let result = warm.stepIncrementalLayout(gen, 100, 4);
            for (let i = 0; !result.complete && i < 200; i++) result = warm.stepIncrementalLayout(gen, 100, 4);
            expect(result.complete).toBe(true);
            const actual = warm.getSkeletonData()!;
            expect(warm.getLayoutSnapshot().body?.dataStream).toContain('10');
            const header = [...actual.skeHeaders.get('h')!.values()][0];
            const text = header.sections.flatMap((section) => section.columns.flatMap((column) => column.lines.flatMap((line) =>
                line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))))).join('');
            expect(text).toContain('long header');
            expect(normalizeSkeleton(actual.skeHeaders)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.skeHeaders));
            expect(normalizeSkeleton(actual.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            headerRef.dispose();
            bodyRef.dispose();
            cold.dispose();
            warm.dispose();
        }
    });

    it('replaces a resumed header reference when the edited body changes its value', () => {
        mockWorkerCanvas();
        const createStory = (heading: string) => {
            const body = (number: string) => {
                const cache = `\u001F${number}\u001E`;
                const dataStream = `${cache}\r${heading}\r\n`;
                return {
                    dataStream,
                    paragraphs: [
                        { paragraphId: 'page-one', startIndex: cache.length },
                        { paragraphId: 'heading', startIndex: dataStream.length - 2, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    ],
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'test-section' }],
                    customRanges: [{ rangeType: CustomRangeType.FIELD, rangeId: 'ref', startIndex: 0, endIndex: cache.length - 1 }],
                };
            };
            const header = (value: string) => ({
                dataStream: `\u001F${value}\u001E\r\n`,
                paragraphs: [{ paragraphId: 'header', startIndex: value.length + 2 }],
                customRanges: [{ rangeId: 'h', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: value.length + 1, properties: { fieldType: 'STYLEREF' } }],
            });
            const bed = createParagraphLayoutTestBed('', {
                body: body('9'),
                headers: { h: { headerId: 'h', body: header('a') } },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'h', marginTop: 0, marginHeader: 0 },
            });
            const fieldRef = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (doc) => doc.body!.dataStream.startsWith('\u001F9') ? { ...doc, body: body('10') } : undefined,
            });
            const headerRef = registerDocumentHeaderFooterReferenceResolver(bed.dataModel, (doc) => header(doc.body!.dataStream.split('\r')[1]));
            return { ...bed, fieldRef, headerRef };
        };
        const title = 'a new heading '.repeat(12);
        const before = createStory('a');
        const after = createStory(title);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        const settle = (generation: number) => {
            for (let i = 0; i < 250; i++) {
                if (warm.stepIncrementalLayout(generation, 100, 4).complete) return;
            }
            throw new Error('Header did not converge');
        };
        try {
            settle(warm.startIncrementalLayout({ reason: 'initial', releaseProjectedBaseline: true }));
            const oldHeight = warm.getSkeletonData()!.pages[1].marginTop;
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('a') + 1;
            before.viewModel.reset(after.dataModel);
            settle(warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + title.length - 1 },
                releaseProjectedBaseline: true,
            }));
            cold.calculate();
            const result = warm.getSkeletonData()!;
            expect(result.pages[1].marginTop).toBeGreaterThan(oldHeight);
            expect(normalizeSkeleton(result.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
            expect(normalizeSkeleton(result.skeHeaders)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.skeHeaders));
        } finally {
            before.fieldRef.dispose();
            before.headerRef.dispose();
            after.fieldRef.dispose();
            after.headerRef.dispose();
            warm.dispose();
            cold.dispose();
        }
    });

    it.each([false, true])('resumes a bookmarked heading with an unchanged adjacent field (%s)', (withField) => {
        mockWorkerCanvas();
        const create = (heading: string) => {
            const bookmark = `\u001F${heading}\u001E`;
            const captionNumber = withField ? ' \u001F33\u001E' : '';
            const lines = ['First', 'Second', 'Third', bookmark + captionNumber, 'Page \u001F3\u001E'];
            const dataStream = `${lines.join('\r')}\r\n`;
            const start = dataStream.indexOf(bookmark);
            let end = -1;
            const fieldStart = dataStream.lastIndexOf(DataStreamTreeTokenType.CUSTOM_RANGE_START);
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: {
                    dataStream,
                    paragraphs: lines.map((line, i) => ({
                        startIndex: end += line.length + 1,
                        paragraphId: `p${i}`,
                        paragraphStyle: { pageBreakBefore: i > 0 && i <= 3 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                    })),
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'body' }],
                    customRanges: [
                        { rangeId: 'bookmark', rangeType: CustomRangeType.BOOKMARK, startIndex: start, endIndex: start + bookmark.length - 1 },
                        ...(withField
                            ? [{
                                rangeId: 'caption',
                                rangeType: CustomRangeType.FIELD,
                                startIndex: start + bookmark.length + 1,
                                endIndex: start + bookmark.length + 4,
                            }]
                            : []),
                        { rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: fieldStart, endIndex: fieldStart + 2 },
                    ],
                },
            });
            const registration = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (doc) => doc.body!.dataStream.includes('Page \u001F3')
                    ? { ...doc, body: { ...doc.body!, dataStream: doc.body!.dataStream.replace('Page \u001F3', 'Page \u001F4') } }
                    : undefined,
            });
            return { ...bed, registration };
        };
        const before = create('Heading');
        const after = create('Headxing');
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('Heading') + 4;
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
                reuseUnaffectedTail: false,
            });
            expect(warm.getLayoutProgress()!.processedBlockCount).toBe(3);
            let progress = warm.stepIncrementalLayout(generation, 0);
            expect(progress.anchorReady).toBe(true);
            for (let i = 0; i < 100 && !progress.complete; i++) progress = warm.stepIncrementalLayout(generation, 100);
            expect(progress.complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            before.registration.dispose();
            after.registration.dispose();
            cold.dispose();
            warm.dispose();
        }
    });

    it('accepts a pointer before the first pending edit while the edited page awaits publication', () => {
        mockWorkerCanvas();
        const text = 'Before\rCaption\rPage \u001F1\u001E\r\n';
        const at = text.indexOf('1');
        const bed = createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                dataStream: text,
                paragraphs: [
                    { startIndex: 6, paragraphId: 'before' },
                    { startIndex: 14, paragraphId: 'caption', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: text.length - 2, paragraphId: 'field' },
                ],
                sectionBreaks: [{ startIndex: text.length - 1, sectionId: 'body' }],
                customRanges: [{ rangeId: 'field', rangeType: CustomRangeType.FIELD, startIndex: at - 1, endIndex: at + 1 }],
            },
        });
        const resolver = registerDocumentReferenceLayoutResolver(bed.dataModel, {
            hasReferences: () => true,
            project: (doc) => doc.body!.dataStream === text
                ? { ...doc, body: { ...doc.body!, dataStream: text.replace('1', '2') } }
                : undefined,
        });
        const skeleton = DocumentSkeleton.create(bed.viewModel, bed.injector.get(LocaleService));
        try {
            skeleton.calculate();
            const [first, second] = skeleton.getSkeletonData()!.pages;
            const hit = (x: number, y: number) => skeleton.findNodeByCoord(Vector2.FromArray([x, y]), PageLayoutType.VERTICAL, 0, 0);
            const firstX = first.marginLeft + 1;
            const firstY = first.marginTop + 2;
            const secondY = first.pageHeight + second.marginTop + 2;
            expect(hit(firstX, firstY)?.node.content).toBe('B');
            const centered = { pageAlignmentWidth: first.pageWidth + 200, pageMarginLeft: 0, pageMarginTop: 0 };
            const point = Vector2.FromArray([firstX + 100, firstY]);
            expect(skeleton.findEditAreaByCoord(point, centered).page).toBe(first);
            expect(skeleton.findNodeByCoord(point, centered)?.node).toBe(hit(firstX, firstY)?.node);
            expect(hit(second.marginLeft + 1, secondY)).toBeTruthy();
            skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: at,
                priorityAnchor: at + 1,
                reuseUnaffectedTail: false,
                invalidation: { oldStart: at, oldEnd: at + 1, newEnd: at + 1 },
            });
            expect(skeleton.getLayoutProgress()!.anchorReady).toBe(false);
            expect(hit(firstX, firstY)?.node.content).toBe('B');
            expect(hit(second.marginLeft + 1, secondY)).toBeNull();
            const caretAt = (y: number) => skeleton.findNodeByCoord(Vector2.FromArray([second.marginLeft + 1, y]), PageLayoutType.VERTICAL, 0, 0, { strict: false, segmentId: '', segmentPage: -1, resolveRetainedCaret: true });
            expect(caretAt(secondY)?.node.content).toBe('C');
            expect(caretAt(secondY + second.sections[0].columns[0].lines[1].top)).toBeNull();
        } finally {
            resolver.dispose();
            skeleton.dispose();
        }
    });

    it('maps a click on retained appendix text through a pending edit in another paragraph', () => {
        mockWorkerCanvas();
        const create = (word: string) => {
            const dataStream = `Heading\r${word}\rAppendix\r\n`;
            return createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.MODERN },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({ startIndex: match.index, paragraphId: String(i) })),
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'body' }],
                },
            });
        };
        const before = create('Row');
        const after = create('Row中文');
        const skeleton = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        try {
            skeleton.calculate();
            const page = skeleton.getSkeletonData()!.pages[0];
            const lines = page.sections[0].columns[0].lines;
            const caretAt = (line: typeof lines[number]) => skeleton.findNodeByCoord(
                Vector2.FromArray([page.marginLeft + 1, page.marginTop + line.top + line.marginTop + line.paddingTop + line.contentHeight / 2]),
                PageLayoutType.VERTICAL,
                0,
                0,
                { strict: false, segmentId: '', segmentPage: -1, resolveRetainedCaret: true }
            );
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('Row') + 3;
            before.viewModel.reset(after.dataModel);
            skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 2,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 2 },
                reuseUnaffectedTail: false,
            });
            expect(skeleton.getLayoutProgress()!.anchorReady).toBe(false);
            expect(caretAt(lines[1])).toBeNull();
            const hit = caretAt(lines[2]);
            expect(hit?.node.content).toBe('A');
            expect(hit?.caretOffset).toBe(after.dataModel.getBody()!.dataStream.indexOf('Appendix'));
        } finally {
            skeleton.dispose();
        }
    });

    it('publishes successive compositions at a paragraph end beside an inline table', () => {
        mockWorkerCanvas();
        const create = (word: string) => {
            const t = DataStreamTreeTokenType;
            const row = `${t.TABLE_ROW_START}${t.TABLE_CELL_START}Cell\r\n${t.TABLE_CELL_END}${t.TABLE_ROW_END}`;
            const table = t.TABLE_START + row.repeat(5) + t.TABLE_END;
            const text = `Result structure.${word}`;
            const dataStream = `Cover\rHeading\r${text}\r${table}\r${'Following paragraph.\r'.repeat(16)}\n`;
            const startIndex = dataStream.indexOf(table);
            return createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 155, height: 125 },
                    marginLeft: 10,
                    marginRight: 10,
                    marginTop: 10,
                    marginBottom: 10,
                },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({
                        startIndex: m.index,
                        paragraphId: `p${i}`,
                        paragraphStyle: i === 1 ? { pageBreakBefore: BooleanNumber.TRUE } : undefined,
                    })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({ startIndex: m.index, sectionId: `s${i}` })),
                    tables: [{ tableId: 'table', startIndex, endIndex: startIndex + table.length - 1 }],
                },
                tableSource: { table: {
                    tableId: 'table',
                    layout: TableLayoutType.FIXED,
                    textWrap: TableTextWrapType.NONE,
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 45 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 45 } } }],
                    tableRows: Array.from({ length: 5 }, () => ({
                        trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 15 } },
                        tableCells: [{}],
                    })),
                } },
            });
        };
        const initial = create('');
        const warm = DocumentSkeleton.create(initial.viewModel, initial.injector.get(LocaleService));
        try {
            warm.calculate();
            const at = initial.dataModel.getBody()!.dataStream.indexOf('.\r') + 1;
            let previous = '';
            for (const [prefix, input] of [['', 'zhongguo'], ['', '中国'], ['中国', 'ceshi'], ['中国', '测试']]) {
                const text = prefix + input;
                const next = create(text);
                const cold = DocumentSkeleton.create(next.viewModel, next.injector.get(LocaleService));
                try {
                    cold.calculate();
                    initial.viewModel.reset(next.dataModel);
                    const generation = warm.startIncrementalLayout({
                        reason: 'edit',
                        anchor: at + prefix.length,
                        priorityAnchor: at + text.length,
                        invalidation: { oldStart: at + prefix.length, oldEnd: at + previous.length, newEnd: at + text.length },
                        reuseUnaffectedTail: false,
                    });
                    expect(warm.getLayoutProgress()!.laidOutThrough).toBe(at - 'Result structure.'.length - 1);
                    let progress = warm.stepIncrementalLayout(generation, 0, 1);
                    for (let i = 0; i < 60 && !progress.anchorReady; i++) progress = warm.stepIncrementalLayout(generation, 0, 1);
                    expect(progress.anchorReady).toBe(true);
                    const page = cold.getSkeletonData()!.pages.findIndex((p) => p.st <= at && p.ed >= at);
                    expect(page).toBeGreaterThan(0);
                    expect(normalizeSkeleton(warm.getSkeletonData()!.pages[page])).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages[page]));
                } finally {
                    cold.dispose();
                }
                previous = text;
            }
        } finally {
            warm.dispose();
        }
    });

    it.each([
        { offset: 3, removed: 0, merged: false, insert: 'X', immediate: true },
        { offset: 0, removed: 0, merged: false, insert: 'X', immediate: true },
        { offset: 0, removed: 2, merged: false, insert: 'X', immediate: true },
        { offset: 3, removed: 0, merged: true, insert: 'X', immediate: true },
        { offset: 0, removed: 6, merged: true, insert: '', immediate: false },
        { offset: 3, removed: 0, merged: true, insert: 'several words '.repeat(5), immediate: false },
        { offset: 3, removed: 0, merged: true, insert: 'several words '.repeat(2), immediate: true, rowIndex: 7 },
        { offset: 3, removed: 0, merged: true, insert: 'several words '.repeat(2), immediate: true, rowIndex: 1 },
        { offset: 3, removed: 0, merged: true, insert: 'several words '.repeat(5), immediate: true, rowIndex: 1 },
    ])('repaginates a continued table cell (offset $offset, removed $removed, merged $merged, immediate $immediate)', ({ offset, removed, merged, insert, immediate, rowIndex = 8 }) => {
        mockWorkerCanvas();
        const create = (text: string) => {
            const t = DataStreamTreeTokenType;
            const rows = Array.from({ length: 14 }, (_, i) =>
                `${t.TABLE_ROW_START + t.TABLE_CELL_START + (i === rowIndex ? text : merged && i === rowIndex + 1 ? '' : 'Cell')
                }\r\n${t.TABLE_CELL_END}${t.TABLE_ROW_END}`);
            const table = t.TABLE_START + rows.join('') + t.TABLE_END;
            const dataStream = `Cover\r${table}\rEnd\r\n`;
            return createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 180, height: 170 },
                    marginLeft: 10,
                    marginRight: 10,
                    marginTop: 10,
                    marginBottom: 10,
                },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({ startIndex: m.index, sectionId: `s${i}` })),
                    tables: [{ tableId: 'table', startIndex: 6, endIndex: 5 + table.length }],
                },
                tableSource: {
                    table: {
                        tableId: 'table',
                        layout: TableLayoutType.FIXED,
                        textWrap: TableTextWrapType.NONE,
                        align: TableAlignmentType.START,
                        indent: { v: 0 },
                        size: { type: TableSizeType.SPECIFIED, width: { v: 120 } },
                        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } }],
                        tableRows: rows.map((_, index) => ({
                            trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 30 } },
                            repeatHeaderRow: merged ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            tableCells: [{ rowSpan: merged && index === rowIndex ? 2 : merged && index === rowIndex + 1 ? 0 : 1, vAlign: VerticalAlignmentType.CENTER }],
                        })),
                    },
                },
            });
        };
        const text = 'Target';
        const before = create(text);
        const after = create(`${text.slice(0, offset)}${insert}${text.slice(offset + removed)}`);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const anchor = before.dataModel.getBody()!.dataStream.indexOf(text) + offset;
            const pages = warm.getSkeletonData()!.pages;
            const index = pages.findIndex((page) => [...page.skeTables.values()].some(
                (table) => table.rows.some((row) => row.cells.some((cell) => cell.st <= anchor && anchor < cell.ed))
            ));
            expect(index).toBeGreaterThanOrEqual(rowIndex === 1 ? 0 : 1);
            const original = normalizeSkeleton(pages[index]);
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + insert.length,
                invalidation: { oldStart: anchor, oldEnd: anchor + removed, newEnd: anchor + insert.length },
                reuseUnaffectedTail: false,
            });
            let progress = warm.stepIncrementalLayout(generation, 0, 1);
            expect(progress.didPublishAnchor).toBe(immediate);
            if (immediate) {
                expect(normalizeSkeleton(warm.getSkeletonData()!.pages[index])).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages[index]));
            }
            expect(normalizeSkeleton(pages[index])).toEqual(original);
            for (let i = 0; i < 200 && !progress.complete; i++) progress = warm.stepIncrementalLayout(generation, 50);
            expect(progress.complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it.each([1, 2, 3])('publishes a grown cell across successive table break positions (%i)', (repeats) => {
        mockWorkerCanvas();
        const create = (value: string) => {
            const t = DataStreamTreeTokenType;
            const tableText = (cells: string[]) => t.TABLE_START + cells.map((cell) =>
                `${t.TABLE_ROW_START}${t.TABLE_CELL_START}${cell}\r\n${t.TABLE_CELL_END}${t.TABLE_ROW_END}`
            ).join('') + t.TABLE_END;
            const values = [[value], ['A', 'B', 'C'], ['D', 'E', 'F']];
            const parts = values.map(tableText);
            const dataStream = `Cover\r${parts.join('\r\r')}\rEnd\r\n`;
            const tables = parts.map((part, i) => {
                const startIndex = dataStream.indexOf(part);
                return { tableId: `table-${i}`, startIndex, endIndex: startIndex + part.length - 1 };
            });
            return createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 160, height: 145 },
                    marginLeft: 10,
                    marginRight: 10,
                    marginTop: 10,
                    marginBottom: 10,
                },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({ startIndex: m.index, sectionId: `s${i}` })),
                    tables,
                },
                tableSource: Object.fromEntries(tables.map(({ tableId }, i) => [tableId, {
                    tableId,
                    layout: TableLayoutType.FIXED,
                    textWrap: TableTextWrapType.NONE,
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 40 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 40 } } }],
                    tableRows: values[i].map(() => ({ trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 20 } }, tableCells: [{}] })),
                }])),
            });
        };
        const insert = 'ABCD'.repeat(repeats);
        const before = create('25');
        const after = create(`${insert}25`);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const original = warm.getSkeletonData()!.pages[0];
            const expected = cold.getSkeletonData()!.pages[0];
            expect(original.ed + insert.length).toBeGreaterThan(expected.ed);
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('25');
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + insert.length,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insert.length },
                reuseUnaffectedTail: false,
            });
            expect(warm.stepIncrementalLayout(generation, 0, 1).didPublishAnchor).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages[0])).toEqual(normalizeSkeleton(expected));
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    function createCaretTableDocument(flavor: DocumentFlavor, word: string, appendix = 'Appendix', continuedSection = false, mergedRows = 0, nextTable = false) {
        const t = DataStreamTreeTokenType;
        const cells = [word, 'B', 'C', 'D', 'E', ...Array.from({ length: mergedRows }, (_, i) => i % 2 ? '' : 'Merged')];
        const table = t.TABLE_START + cells.map((cell) =>
            `${t.TABLE_ROW_START + t.TABLE_CELL_START + cell}\r\n${t.TABLE_CELL_END}${t.TABLE_ROW_END}`
        ).join('') + t.TABLE_END;
        const following = nextTable ? table.replace(word, 'Q') : '';
        const dataStream = `Cover\r${table}\r${following}\r${'Appendix\r'.repeat(3)}${continuedSection ? '\n' : ''}${'Appendix\r'.repeat(3)}${appendix}\r${'Appendix\r'.repeat(8)}\n`;
        const startIndex = dataStream.indexOf(table);
        const followingTable = nextTable
            ? [{
                tableId: 'following',
                startIndex: startIndex + table.length + 1,
                endIndex: startIndex + table.length + following.length,
            }]
            : [];
        return createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: flavor, pageSize: { width: 180, height: 186 }, marginTop: 10, marginBottom: 10, marginLeft: 10, marginRight: 10 },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({
                    startIndex: m.index,
                    sectionId: `s${i}`,
                    ...(continuedSection && m.index === dataStream.length - 1 ? { marginLeft: 40, marginRight: 40 } : {}),
                })),
                tables: [
                    { tableId: 'rows', startIndex, endIndex: startIndex + table.length - 1 },
                    ...followingTable,
                ],
            },
            tableSource: Object.fromEntries((nextTable ? ['rows', 'following'] : ['rows']).map((tableId) => [tableId, {
                tableId,
                layout: TableLayoutType.FIXED,
                textWrap: TableTextWrapType.NONE,
                align: TableAlignmentType.START,
                indent: { v: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 40 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 40 } } }],
                tableRows: cells.map((_, i) => ({
                    trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 20 } },
                    tableCells: [i < 5 ? {} : { rowSpan: i % 2 ? 2 : 0 }],
                })),
            }])),
        });
    }

    it.each([
        { flavor: DocumentFlavor.MODERN, word: 'zhongguo', nextTable: false },
        { flavor: DocumentFlavor.TRADITIONAL, word: 'zhongguo', nextTable: false },
        { flavor: DocumentFlavor.MODERN, word: 'z', nextTable: true },
        { flavor: DocumentFlavor.MODERN, word: 'zhongguo', nextTable: true },
    ])('publishes the caret row and following tables across Worker updates ($flavor, $word)', ({ flavor, word, nextTable }) => {
        mockWorkerCanvas();
        const before = createCaretTableDocument(flavor, '25', 'Appendix', false, 0, nextTable);
        const after = createCaretTableDocument(flavor, `25${word}`, 'Appendix', false, 0, nextTable);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        const worker = after.injector.createInstance(DocumentLayoutSession, after.dataModel, after.injector.get(LocaleService));
        try {
            const drain = (skeleton: DocumentSkeleton) => {
                const gen = skeleton.startIncrementalLayout({ reason: 'initial' });
                let step = skeleton.stepIncrementalLayout(gen, 100, 8);
                for (let i = 0; i < 100 && !step.complete; i++) step = skeleton.stepIncrementalLayout(gen, 100, 8);
                expect(step.complete).toBe(true);
                return skeleton.getSkeletonData()!.pages[0];
            };
            const baseline = drain(warm);
            const original = normalizeSkeleton(baseline);
            if (nextTable) {
                const data = before.dataModel.getBody()!.dataStream;
                // A click can move between tables before the first edit. The idle
                // geometry for their common prefix must not copy those cells twice.
                const cells = baseline.skeTables.get('rows')!.rows[0].cells;
                const copies = vi.spyOn(cells, 'map');
                warm.warmContinuousInteraction(data.lastIndexOf('Appendix'), 0, Infinity);
                expect(copies).toHaveBeenCalled();
                copies.mockClear();
                warm.warmContinuousInteraction(data.indexOf('Q'), 0, Infinity);
                expect(copies).not.toHaveBeenCalled();
                copies.mockRestore();
            }
            const expected = drain(cold);
            const text = after.dataModel.getBody()!.dataStream;
            const anchor = text.indexOf(word);
            before.viewModel.reset(after.dataModel);
            const gen = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + word.length,
                foregroundEndOffset: text.indexOf('Appendix') + 2,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + word.length },
                reuseUnaffectedTail: false,
            });
            let step = warm.stepIncrementalLayout(gen, 0, 1);
            if (flavor === DocumentFlavor.MODERN) {
                for (let i = 0; i < 12 && !step.didPublishAnchor; i++) step = warm.stepIncrementalLayout(gen, 0, 1);
            }
            expect(step.didPublishAnchor).toBe(true);
            const visible = warm.getSkeletonData()!.pages[0];
            if (flavor === DocumentFlavor.TRADITIONAL) {
                expect(baseline.skeTables.has('rows')).toBe(true);
                expect(visible.skeTables.has('rows#-#0')).toBe(true);
            } else {
                const appendix = text.lastIndexOf('Appendix');
                expect(warm.findNodeByCharIndex(appendix)?.content).toBe('A');
                const lastLine = (page: IDocumentSkeletonPage) => page.sections.at(-1)!.columns[0].lines.at(-1)!;
                expect(lastLine(visible).top).toBeCloseTo(lastLine(expected).top);
            }
            expect([...visible.skeTables.keys()]).toEqual([...expected.skeTables.keys()]);
            expect(normalizeSkeleton([...visible.skeTables.values()][0].rows)).toEqual(normalizeSkeleton([...expected.skeTables.values()][0].rows));
            if (nextTable) {
                expect(normalizeSkeleton(visible.skeTables.get('following'))).toEqual(normalizeSkeleton(expected.skeTables.get('following')));
                expect(warm.findNodeByCharIndex(text.indexOf('Q'))?.content).toBe('Q');
            }
            expect(visible.ed).toBe(expected.ed);
            expect(visible.height).toBeCloseTo(expected.height);
            expect(normalizeSkeleton(baseline)).toEqual(original);

            warm.beginExternalLayout({
                reason: 'edit',
                protectedRange: flavor === DocumentFlavor.MODERN
                    ? { mode: 'continuous', startOffset: 0, endOffset: step.stableLaidOutThrough }
                    : { mode: 'paginated', startPageIndex: 0, endPageIndex: 0 },
            });
            const generation = worker.start({ reason: 'edit', anchor, priorityAnchor: anchor + word.length });
            for (let i = 0; i < 200; i++) {
                const { progress, publication } = worker.step(generation, 0, 4);
                if (publication) {
                    warm.applyLayoutPublication(structuredClone(publication), progress);
                    expect(warm.findNodeByCharIndex(anchor)?.content).toBe('z');
                }
                if (progress.complete) break;
            }
            expect(warm.hasCompleteLayout()).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            worker.dispose();
            warm.dispose();
            cold.dispose();
        }
    });

    it.each([
        { flavor: DocumentFlavor.MODERN, grow: false },
        { flavor: DocumentFlavor.TRADITIONAL, grow: false },
        { flavor: DocumentFlavor.MODERN, grow: true },
        { flavor: DocumentFlavor.TRADITIONAL, grow: true },
    ])('matches full layout when editing a nested floating table ($flavor, grow=$grow)', ({ flavor, grow }) => {
        mockWorkerCanvas();
        const build = (value: string) => {
            const t = DataStreamTreeTokenType;
            const table = (cells: string[]) => t.TABLE_START + cells.map((cell) =>
                `${t.TABLE_ROW_START + t.TABLE_CELL_START + cell}\r\n${t.TABLE_CELL_END}${t.TABLE_ROW_END}`
            ).join('') + t.TABLE_END;
            const inner = table([grow ? 'Inner' : value]);
            const outer = table(['First', `${inner}\r${grow ? value : ''}`]);
            const dataStream = `Before\rBefore\r${outer}\rAfter\rLast\r\n`;
            const tables = [outer, inner].map((part, i) => ({
                tableId: i ? 'inner' : 'outer',
                startIndex: dataStream.indexOf(part),
                endIndex: dataStream.indexOf(part) + part.length - 1,
            }));
            return createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: flavor, pageSize: { width: 320, height: 420 }, marginTop: 10, marginBottom: 10, marginLeft: 10, marginRight: 10 },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({ startIndex: m.index, sectionId: `s${i}` })),
                    tables,
                },
                tableSource: Object.fromEntries(tables.map(({ tableId }, i) => [tableId, {
                    tableId,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    textWrap: TableTextWrapType.WRAP,
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: i ? 80 : 140 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: i ? 80 : 140 } } }],
                    tableRows: Array.from({ length: i ? 1 : 2 }, () => ({
                        trHeight: { hRule: TableRowHeightRule.AT_LEAST, val: { v: 22 } },
                        tableCells: [{}],
                    })),
                }])),
            });
        };
        const before = build('X');
        const insertion = grow ? 'Y'.repeat(48) : 'Y';
        const after = build(`X${insertion}`);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        const worker = after.injector.createInstance(DocumentLayoutSession, after.dataModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const anchor = after.dataModel.getBody()!.dataStream.lastIndexOf('X') + 1;
            const expected = cold.getSkeletonData()!.pages;
            const original = warm.getSkeletonData()!.pages[0];
            const retained = normalizeSkeleton(original);
            before.viewModel.reset(after.dataModel);
            const edit = { reason: 'edit' as const, anchor, priorityAnchor: anchor + insertion.length };
            const generation = warm.startIncrementalLayout({
                ...edit,
                foregroundEndOffset: anchor + 1,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insertion.length },
                reuseUnaffectedTail: false,
            });
            let progress = warm.stepIncrementalLayout(generation, 0, 1);
            if (grow) {
                expect(expected[0].skeTables.get('outer')!.height).toBeGreaterThan(original.skeTables.get('outer')!.height);
                for (let i = 0; !progress.didPublishAnchor && !progress.complete && i < 100; i++) {
                    progress = warm.stepIncrementalLayout(generation, 0, 1);
                }
            } else {
                expect(progress.didPublishAnchor).toBe(true);
            }
            const visible = warm.getSkeletonData()!.pages[0];
            expect(normalizeSkeleton(visible.skeTables)).toEqual(normalizeSkeleton(expected[0].skeTables));
            expect(visible.ed).toBeGreaterThanOrEqual(anchor + insertion.length);
            if (!grow) expect(visible.ed).toBe(expected[0].ed);
            expect(normalizeSkeleton(original)).toEqual(retained);
            warm.beginExternalLayout({ reason: 'edit' });
            const version = worker.start(edit);
            for (let i = 0; i < 100; i++) {
                const update = worker.step(version, 0, 2);
                if (update.publication) warm.applyLayoutPublication(structuredClone(update.publication), update.progress);
                if (update.progress.complete) break;
            }
            expect(warm.hasCompleteLayout()).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(expected));
        } finally {
            worker.dispose();
            cold.dispose();
            warm.dispose();
        }
    });

    it('publishes a continuous edit at the end of the last section when the viewport extends below the story', () => {
        mockWorkerCanvas();
        const build = (word: string) => {
            const dataStream = `${'Body\r'.repeat(20)}\nNext section\rLast${word}\r\r\n`;
            return createParagraphLayoutTestBed('', {
                documentStyle: { documentFlavor: DocumentFlavor.MODERN },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((m, i) => ({ startIndex: m.index, sectionId: `s${i}` })),
                },
            });
        };
        const before = build('');
        const after = build('Y');
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const text = after.dataModel.getBody()!.dataStream;
            const anchor = text.indexOf('Y');
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                foregroundEndOffset: text.length - 2,
                minimumPublicationHeight: cold.getSkeletonData()!.pages[0].height + 200,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
                reuseUnaffectedTail: false,
            });
            let progress = warm.stepIncrementalLayout(generation, 0, 1);
            if (!progress.didPublishAnchor) progress = warm.stepIncrementalLayout(generation, 0, 1);
            expect(progress.didPublishAnchor).toBe(true);
            expect(warm.findNodeByCharIndex(anchor)?.content).toBe('Y');
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it.each([
        { inside: true, protectedPrefix: false },
        { inside: true, protectedPrefix: true },
        { inside: false, protectedPrefix: true },
    ])('only reuses the published stable prefix when editing during opening ($inside, protected $protectedPrefix)', ({ inside, protectedPrefix }) => {
        mockWorkerCanvas();
        const content = `${Array.from({ length: 120 }, (_, i) => `Body paragraph ${i}\r`).join('')}\n`;
        const create = (dataStream: string) => createParagraphLayoutTestBed('', {
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, pageSize: { width: 450, height: Infinity } },
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(/\r/g)].map((m, i) => ({ startIndex: m.index, paragraphId: `p${i}` })),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'body' }],
            },
        });
        const initial = create(content);
        const locale = initial.injector.get(LocaleService);
        const main = DocumentSkeleton.create(initial.viewModel, locale);
        const worker = initial.injector.createInstance(DocumentLayoutSession, initial.dataModel, locale);
        const clock = vi.spyOn(performance, 'now');
        let now = 0;
        clock.mockImplementation(() => now);
        try {
            if (protectedPrefix) {
                const opening = main.startIncrementalLayout({ reason: 'initial', priorityAnchor: content.indexOf('Body paragraph 5') });
                let progress = main.stepIncrementalLayout(opening, 0, 1);
                while (!progress.didPublishAnchor && !progress.complete) progress = main.stepIncrementalLayout(opening, 0, 1);
                expect(progress.complete).toBe(false);
                main.beginExternalLayout({ reason: 'initial', protectedRange: { mode: 'continuous', startOffset: 0, endOffset: progress.stableLaidOutThrough } });
            } else {
                main.beginExternalLayout({ reason: 'initial' });
            }
            const gen = worker.start({ reason: 'initial' });
            const through = content.indexOf('Body paragraph 50');
            for (let i = 0; i < 100; i++) {
                now += 250;
                const { progress, publication } = worker.step(gen, 0, 4);
                if (!publication) continue;
                main.applyLayoutPublication(structuredClone(publication), progress);
                if (progress.stableLaidOutThrough >= through && main.getSkeletonData()!.pages[0].ed >= through) break;
            }
            expect(main.hasCompleteLayout()).toBe(false);
            expect(main.getSkeletonData()!.pages[0].ed).toBeGreaterThanOrEqual(through);
            const anchor = content.indexOf(inside ? 'Body paragraph 30' : 'Body paragraph 110') + 4;
            const next = create(`${content.slice(0, anchor)}字${content.slice(anchor)}`);
            main.cancelExternalLayout();
            initial.viewModel.reset(next.dataModel);
            const edit = main.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                foregroundEndOffset: anchor + 12,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
                reuseUnaffectedTail: false,
            });
            let progress = main.stepIncrementalLayout(edit, 0, 1);
            for (let step = 0; step < 4 && !progress.didPublishAnchor; step++) progress = main.stepIncrementalLayout(edit, 0, 1);
            expect(progress.didPublishAnchor).toBe(inside);
            expect(main.hasCompleteLayout()).toBe(false);
            if (inside) expect(main.findNodeByCharIndex(anchor)?.content).toBe('字');
        } finally {
            clock.mockRestore();
            main.dispose();
            worker.dispose();
        }
    });

    it('reuses unchanged cells of a long continuous table without moving merged rows or losing a pending key', () => {
        mockWorkerCanvas();
        const before = createCaretTableDocument(DocumentFlavor.MODERN, '25', 'Appendix', false, 80);
        const after = createCaretTableDocument(DocumentFlavor.MODERN, '25输入测试', 'Appendix', false, 80);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const baseline = warm.getSkeletonData()!.pages[0];
            const original = normalizeSkeleton(baseline);
            before.viewModel.reset(after.dataModel);
            const text = after.dataModel.getBody()!.dataStream;
            // The newest invalidation starts after an earlier, unpublished insertion.
            const anchor = text.indexOf('测试');
            const gen = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 2,
                foregroundEndOffset: text.indexOf('Appendix') + 2,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 2 },
                reuseUnaffectedTail: false,
            });
            let step = warm.stepIncrementalLayout(gen, 0, 1);
            for (let i = 0; i < 15 && !step.didPublishAnchor; i++) step = warm.stepIncrementalLayout(gen, 0, 1);
            expect(step.didPublishAnchor).toBe(true);
            const table = (page: IDocumentSkeletonPage) => normalizeSkeleton(page.skeTables.get('rows')!.rows);
            expect(table(warm.getSkeletonData()!.pages[0])).toEqual(table(cold.getSkeletonData()!.pages[0]));
            expect(normalizeSkeleton(baseline)).toEqual(original);
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it.each([false, true])('publishes a later paragraph from the retained table tail across a continued section %s', (continuedSection) => {
        mockWorkerCanvas();
        const before = createCaretTableDocument(DocumentFlavor.MODERN, '25', 'Appendix', continuedSection);
        const tableEdit = createCaretTableDocument(DocumentFlavor.MODERN, '25测试', 'Appendix', continuedSection);
        const buildHeadingHierarchy = vi.spyOn(before.viewModel, 'getHeadingSections');
        const skeleton = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        try {
            skeleton.calculate();
            const baseline = skeleton.getSkeletonData()!.pages[0];
            before.viewModel.reset(tableEdit.dataModel);
            const text = tableEdit.dataModel.getBody()!.dataStream;
            const tableAnchor = text.indexOf('测试');
            const start = skeleton.startIncrementalLayout({
                reason: 'edit',
                anchor: tableAnchor,
                priorityAnchor: tableAnchor + 2,
                foregroundEndOffset: text.indexOf('Appendix') + 2,
                invalidation: { oldStart: tableAnchor, oldEnd: tableAnchor, newEnd: tableAnchor + 2 },
                reuseUnaffectedTail: false,
            });
            let progress = skeleton.stepIncrementalLayout(start, 0, 1);
            for (let i = 0; i < 12 && !progress.anchorReady; i++) progress = skeleton.stepIncrementalLayout(start, 0, 1);
            expect(progress.anchorReady).toBe(true);
            expect(buildHeadingHierarchy).not.toHaveBeenCalled();
            expect(progress.complete).toBe(false);

            const at = text.lastIndexOf('Appendix\r'.repeat(9)) + 'Appendix'.length;
            for (const [prior, word] of [['', '你'], ['你', '你好']]) {
                const next = createCaretTableDocument(DocumentFlavor.MODERN, '25测试', `Appendix${word}`, continuedSection);
                before.viewModel.reset(next.dataModel);
                const generation = skeleton.startIncrementalLayout({
                    reason: 'edit',
                    anchor: at + prior.length,
                    priorityAnchor: at + word.length,
                    foregroundEndOffset: at + word.length,
                    invalidation: { oldStart: at + prior.length, oldEnd: at + prior.length, newEnd: at + word.length },
                    reuseUnaffectedTail: false,
                });
                expect(skeleton.stepIncrementalLayout(generation, 0, 1).didPublishAnchor).toBe(true);
                expect(skeleton.findNodeByCharIndex(at + prior.length)?.content).toBe(word.at(-1));
                const visible = skeleton.getSkeletonData()!.pages[0];
                expect(visible.skeTables.get('rows')!.parent).toBe(visible);
                expect(baseline.skeTables.get('rows')!.parent).toBe(baseline);
                const cold = DocumentSkeleton.create(next.viewModel, next.injector.get(LocaleService));
                try {
                    cold.calculate();
                    const line = (layout: DocumentSkeleton) => layout.findNodeByCharIndex(at)!.parent!.parent!;
                    const expected = line(cold);
                    const actual = line(skeleton);
                    expect(actual.top).toBeCloseTo(expected.top, 6);
                    expect(normalizeSkeleton({ ...actual, top: expected.top })).toEqual(normalizeSkeleton(expected));
                } finally {
                    cold.dispose();
                }
            }
        } finally {
            skeleton.dispose();
        }
    });

    it.each([true, false])('refits whole rows after a wrap only when their height is stable (cantSplit=%s)', (cantSplit) => {
        mockWorkerCanvas();
        const create = (heading: string) => {
            const token = DataStreamTreeTokenType;
            const prefix = `Cover\r${heading}\r\r`;
            const row = `${token.TABLE_ROW_START}${token.TABLE_CELL_START}Cell\r\n${token.TABLE_CELL_END}${token.TABLE_ROW_END}`;
            const table = token.TABLE_START + row.repeat(10) + token.TABLE_END;
            const dataStream = `${prefix}${table}\rPage \u001F9\u001E\r\n`;
            const field = dataStream.indexOf(token.CUSTOM_RANGE_START);
            const bed = createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 180, height: 190 },
                    marginTop: 10,
                    marginBottom: 10,
                    marginLeft: 10,
                    marginRight: 10,
                },
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map((match, i) => ({
                        startIndex: match.index,
                        paragraphId: `p${i}`,
                        paragraphStyle: { pageBreakBefore: i === 1 ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                    })),
                    sectionBreaks: [...dataStream.matchAll(/\n/g)].map((match, i) => ({
                        startIndex: match.index,
                        sectionId: `s${i}`,
                    })),
                    customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: field, endIndex: field + 2 }],
                    tables: [{ tableId: 'rows', startIndex: prefix.length, endIndex: prefix.length + table.length - 1 }],
                },
                tableSource: {
                    rows: {
                        tableId: 'rows',
                        align: TableAlignmentType.START,
                        indent: { v: 0 },
                        textWrap: TableTextWrapType.NONE,
                        size: { type: TableSizeType.SPECIFIED, width: { v: 120 } },
                        tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } }],
                        tableRows: Array.from({ length: 10 }, (_, i) => ({
                            cantSplit: cantSplit ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            repeatHeaderRow: i === 0 ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            trHeight: { val: { v: 30 }, hRule: cantSplit ? TableRowHeightRule.EXACT : TableRowHeightRule.AT_LEAST },
                            tableCells: [{}],
                        })),
                    },
                },
            });
            const registration = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (doc) => doc.body!.dataStream.includes('\u001F9')
                    ? { ...doc, body: { ...doc.body!, dataStream: doc.body!.dataStream.replace('\u001F9', '\u001F4') } }
                    : undefined,
            });
            return { ...bed, registration };
        };
        const before = create('Heading');
        const insert = ' word'.repeat(5);
        const after = create(`Heading${insert}`);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const original = warm.getSkeletonData()!.pages[1];
            const expected = cold.getSkeletonData()!.pages[1];
            const rows = (page: IDocumentSkeletonPage) => [...page.skeTables.values()][0].rows.map((row) => row.index);
            const originalRows = rows(original);
            if (cantSplit) expect(originalRows.length).toBeGreaterThan(rows(expected).length);
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('Heading') + 'Heading'.length;
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + insert.length,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insert.length },
                reuseUnaffectedTail: false,
            });
            let progress = warm.stepIncrementalLayout(generation, 0, 1);
            expect(progress.didPublishAnchor).toBe(cantSplit);
            if (cantSplit) {
                expect(normalizeSkeleton(warm.getSkeletonData()!.pages[1])).toEqual(normalizeSkeleton(expected));
                expect(rows(original)).toEqual(originalRows);
            }
            for (let i = 0; i < 200 && !progress.complete; i++) progress = warm.stepIncrementalLayout(generation, 50);
            expect(progress.complete).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            before.registration.dispose();
            after.registration.dispose();
            warm.dispose();
            cold.dispose();
        }
    });

    it('publishes an IME replacement when only an interior line changes font metrics', () => {
        mockWorkerCanvas();
        const makeStory = (word: string, fontSize: number) => {
            const prefix = '正文'.repeat(12);
            const paragraph = prefix + word + '段落'.repeat(28);
            const following = 'Following paragraph';
            const dataStream = `${paragraph}\r${following}\r\n`;
            return createParagraphLayoutTestBed('', {
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    pageSize: { width: 160, height: 460 },
                    marginLeft: 10,
                    marginRight: 10,
                    textStyle: { fs: 11 },
                },
                body: {
                    dataStream,
                    textRuns: [{ st: prefix.length, ed: prefix.length + word.length, ts: { fs: fontSize } }],
                    paragraphs: [
                        { startIndex: paragraph.length, paragraphId: 'body', paragraphStyle: { lineSpacing: 28, spacingRule: SpacingRule.EXACT } },
                        { startIndex: dataStream.length - 2, paragraphId: 'next' },
                    ],
                    sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                },
            });
        };
        const before = makeStory('ni', 16);
        const after = makeStory('你', 11);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        try {
            warm.calculate();
            cold.calculate();
            const anchor = before.dataModel.getBody()!.dataStream.indexOf('ni');
            const linesBefore = warm.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            const linesAfter = cold.getSkeletonData()!.pages[0].sections[0].columns[0].lines;
            const originalHeight = linesBefore.find((line) => line.st <= anchor && line.ed >= anchor)!.contentHeight;
            const editedHeight = linesAfter.find((line) => line.st <= anchor && line.ed >= anchor)!.contentHeight;
            expect(editedHeight).not.toBe(originalHeight);
            before.viewModel.reset(after.dataModel);
            const generation = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                invalidation: { oldStart: anchor, oldEnd: anchor + 2, newEnd: anchor + 1 },
                reuseUnaffectedTail: false,
            });
            expect(warm.stepIncrementalLayout(generation, 0).anchorReady).toBe(true);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
        } finally {
            cold.dispose();
            warm.dispose();
        }
    });

    it('resumes the editable and projected stories at a late edit and matches cold pagination', () => {
        mockWorkerCanvas();
        const createBody = (label: string, word: string) => {
            const paragraphs = Array.from({ length: 9 }, (_, i) => i === 0 ? `\u001F${label}\u001E` : i === 6 ? word : `Page ${i + 1}`);
            const dataStream = `${paragraphs.join('\r')}\r\n`;
            let index = -1;
            return {
                dataStream,
                paragraphs: paragraphs.map((text, i) => {
                    index += text.length + 1;
                    return { paragraphId: `p${i}`, startIndex: index, paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE } };
                }),
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
                customRanges: [{ rangeId: 'ref', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: label.length + 1, wholeEntity: false }],
            };
        };
        const createStory = (word: string) => {
            const body = createBody('9', word);
            const bed = createParagraphLayoutTestBed('', { body, documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
            const registration = registerDocumentReferenceLayoutResolver(bed.dataModel, {
                hasReferences: () => true,
                project: (document) => document.body!.dataStream.startsWith('\u001F9\u001E')
                    ? { ...document, body: createBody('10', word) }
                    : undefined,
            });
            return { ...bed, registration };
        };
        const before = createStory('middle');
        const after = createStory('midxdle');
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        const foregroundView = before.injector.createInstance(DocumentViewModel, before.dataModel);
        const foreground = DocumentSkeleton.create(foregroundView, before.injector.get(LocaleService));
        const settle = (skeleton: DocumentSkeleton, generation: number) => {
            for (let step = 0; step < 500; step++) {
                if (skeleton.stepIncrementalLayout(generation, 100, 4).complete) return;
            }
            throw new Error('Reference pagination did not converge');
        };
        try {
            settle(warm, warm.startIncrementalLayout({ reason: 'initial', releaseProjectedBaseline: true }));
            const offset = before.dataModel.getBody()!.dataStream.indexOf('middle') + 3;
            foreground.calculate();
            foregroundView.reset(after.dataModel);
            const preview = foreground.startIncrementalLayout({
                reason: 'edit',
                anchor: offset,
                invalidation: { oldStart: offset, oldEnd: offset, newEnd: offset + 1 },
                reuseUnaffectedTail: false,
            });
            expect(foreground.getLayoutProgress()!.publishedPageCount).toBeGreaterThan(1);
            foreground.cancelIncrementalLayout(preview);
            before.viewModel.reset(after.dataModel);
            const start = vi.spyOn(DocumentSkeleton.prototype, 'startIncrementalLayout');
            try {
                const edit = warm.startIncrementalLayout({
                    reason: 'edit',
                    anchor: offset,
                    invalidation: { oldStart: offset, oldEnd: offset, newEnd: offset + 1 },
                    releaseProjectedBaseline: true,
                });
                expect(warm.getLayoutProgress()!.publishedPageCount).toBeGreaterThan(1);
                settle(warm, edit);
                expect(start.mock.calls.some(([options]) => options?.reason === 'edit' && options.anchor === offset + 1)).toBe(true);
            } finally {
                start.mockRestore();
            }
            cold.calculate();
            expect(warm.getLayoutSnapshot().body?.dataStream).toEqual(cold.getLayoutSnapshot().body?.dataStream);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
            const next = { reason: 'edit' as const, anchor: offset, releaseProjectedBaseline: true };
            const localized = { ...next, invalidation: { oldStart: offset, oldEnd: offset, newEnd: offset } };
            warm.cancelIncrementalLayout(warm.startIncrementalLayout(localized));
            const resumed = warm.startIncrementalLayout(localized);
            expect(warm.getLayoutProgress()!.publishedPageCount).toBeGreaterThan(1);
            settle(warm, resumed);
            expect(normalizeSkeleton(warm.getSkeletonData()!.pages)).toEqual(normalizeSkeleton(cold.getSkeletonData()!.pages));
            warm.cancelIncrementalLayout(warm.startIncrementalLayout(next));
            const replacement = warm.startIncrementalLayout(next);
            expect(warm.getLayoutProgress()!.publishedPageCount).toBe(0);
            settle(warm, replacement);
            expect(summarizePages(warm.getSkeletonData())).toEqual(summarizePages(cold.getSkeletonData()));
        } finally {
            foreground.dispose();
            foregroundView.dispose();
            warm.dispose();
            cold.dispose();
            before.registration.dispose();
            after.registration.dispose();
        }
    });

    it.each([
        { cached: '9', retried: false },
        { cached: '99 99 99 99 99 99 99 99 99 99 99 99', retried: true },
    ])('retains body flow only while the corrected page-count field fits its reservation ($retried)', ({ cached, retried }) => {
        mockWorkerCanvas();
        const header = `\u001F${cached}\u001E\r\n`;
        const create = () => createParagraphLayoutTestBed('A\rB', {
            body: { paragraphs: [
                { startIndex: 1, paragraphId: 'a' },
                { startIndex: 3, paragraphId: 'b', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            headers: { header: { headerId: 'header', body: {
                dataStream: header,
                paragraphs: [{ startIndex: header.length - 2, paragraphId: 'hp' }],
                customRanges: [{ rangeId: 'count', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: cached.length + 1, properties: { fieldType: 'NUMPAGES' } }],
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'header', pageSize: { width: 100, height: 300 }, marginTop: 0, marginHeader: 5 },
        });
        const layout = (reuse: boolean) => {
            const { viewModel, injector } = create();
            const skeleton = DocumentSkeleton.create(viewModel, injector.get(LocaleService));
            try {
                const generation = skeleton.startIncrementalLayout({ reason: 'initial', anchor: 0, releaseProjectedBaseline: reuse });
                let blocks = 0;
                let restarted = false;
                for (let step = 0; step < 300; step++) {
                    const progress = skeleton.stepIncrementalLayout(generation, 0);
                    restarted ||= blocks > progress.processedBlockCount;
                    blocks = progress.processedBlockCount;
                    if (progress.complete) {
                        const result = skeleton.getSkeletonData()!;
                        return { pages: normalizeSkeleton(result.pages), headers: normalizeSkeleton(result.skeHeaders), restarted };
                    }
                }
                throw new Error('Page count correction did not finish');
            } finally {
                skeleton.dispose();
            }
        };
        const control = layout(false);
        const candidate = layout(true);
        expect(control.restarted).toBe(true);
        expect(candidate.restarted).toBe(retried);
        expect(candidate.pages).toEqual(control.pages);
        expect(candidate.headers).toEqual(control.headers);
    });

    it.each([0, 10_000])('publishes per-page field geometry and the converged total through the Worker protocol (budget=%s)', (budgetMs) => {
        mockWorkerCanvas();
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const model = new DocumentDataModel({
            id: 'worker-fields',
            body: { dataStream: 'A\rB\rC\r\n', paragraphs: [
                { paragraphId: 'a', startIndex: 1 },
                { paragraphId: 'b', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                { paragraphId: 'c', startIndex: 5, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            headers: { header: { headerId: 'header', body: {
                dataStream: '\u001F9\u001E / \u001F999\u001E\r\n',
                paragraphs: [{ paragraphId: 'hp', startIndex: 11 }],
                customRanges: [
                    { rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 2, wholeEntity: false, properties: { fieldType: 'PAGE' } },
                    { rangeId: 'count', rangeType: CustomRangeType.FIELD, startIndex: 6, endIndex: 10, wholeEntity: false, properties: { fieldType: 'NUMPAGES' } },
                ],
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageNumberStart: 99, defaultHeaderId: 'header', pageSize: { width: 300, height: 400 }, marginTop: 50, marginBottom: 50 },
        });
        const target = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(model.getSnapshot()))), locale);
        const expected = DocumentSkeleton.create(new DocumentViewModel(new DocumentDataModel(structuredClone(model.getSnapshot()))), locale);
        const session = new DocumentLayoutSession(model, locale);
        try {
            expected.calculate();
            target.beginExternalLayout({ reason: 'initial' });
            const generation = session.start({ reason: 'initial' });
            let complete = false;
            let pendingPublications = 0;
            for (let step = 0; step < 100 && !complete; step++) {
                const result = session.step(generation, step < 2 ? 0 : budgetMs);
                if (result.publication) {
                    target.applyLayoutPublication(structuredClone(result.publication), result.progress);
                    if (result.progress.processedBlockCount < result.progress.totalBlockCount) {
                        pendingPublications++;
                        const pendingData = target.getSkeletonData()!;
                        for (const page of pendingData.pages) {
                            const header = pendingData.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                            const contents = header.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                            expect(contents.replace(/[\u001E\u001F\r]/g, '')).toBe(`${page.pageNumber} / 999`);
                        }
                    }
                }
                complete = result.progress.complete;
            }
            expect(complete).toBe(true);
            expect(pendingPublications).toBeGreaterThan(0);
            expect(target.getCompletedPageCount()).toBe(3);
            const data = target.getSkeletonData()!;
            expect(normalizeSkeleton(data.pages)).toEqual(normalizeSkeleton(expected.getSkeletonData()!.pages));
            for (const [index, page] of data.pages.entries()) {
                const header = data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                const contents = header.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                expect(contents.replace(/[\u001E\u001F\r]/g, '')).toBe(`${99 + index} / 3`);
                expect(target.findNodeByCharIndex(1, 'header', index)?.content).toBe(String(99 + index));
            }
            const edited = structuredClone(model.getSnapshot());
            edited.body!.paragraphs![1].paragraphStyle!.pageBreakBefore = BooleanNumber.FALSE;
            const editedModel = new DocumentDataModel(edited);
            const targetModel = new DocumentDataModel(structuredClone(edited));
            try {
                session.resetDataModel(editedModel);
                target.getViewModel().reset(targetModel);
                target.beginExternalLayout({ reason: 'edit' });
                const editGeneration = session.start({ reason: 'edit' });
                let editComplete = false;
                for (let step = 0; step < 100 && !editComplete; step++) {
                    const result = session.step(editGeneration, 0);
                    if (result.publication) {
                        target.applyLayoutPublication(structuredClone(result.publication), result.progress);
                    }
                    editComplete = result.progress.complete;
                    expect(target.getCompletedPageCount()).toBe(editComplete ? 2 : 3);
                }
                expect(editComplete).toBe(true);
                const page = target.getSkeletonData()!.pages[0];
                const header = target.getSkeletonData()!.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                const text = header.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                expect(text.replace(/[\u001E\u001F\r]/g, '')).toBe('99 / 2');
            } finally {
                editedModel.dispose();
                targetModel.dispose();
            }
        } finally {
            session.dispose();
            target.dispose();
            expected.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('starts and completes a Worker session without Array.prototype.at', () => {
        mockWorkerCanvas();
        const { injector, dataModel, viewModel } = createParagraphLayoutTestBed('abc');
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const session = injector.createInstance(DocumentLayoutSession, dataModel, localeService);
        const at = vi.spyOn(Array.prototype, 'at').mockImplementation(() => {
            throw new Error('Array.at is unavailable');
        });
        try {
            const generation = session.start({ reason: 'initial' });
            let result = session.step(generation, 0);
            for (let i = 0; i < 20 && !result.progress.complete; i++) result = session.step(generation, 0);
            at.mockRestore();
            expect(result.progress.complete).toBe(true);
            expect(session.getPage(0)?.page.sections.length).toBeGreaterThan(0);
        } finally {
            at.mockRestore();
            session.dispose();
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it('publishes both new drawing angles when a paginated edit flips their signs', () => {
        mockWorkerCanvas();
        const marker = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const ids = ['first-picture', 'second-picture'];
        const text = `Two floating pictures ${marker} and ${marker}.`;
        const story = (angles: number[]) => createParagraphLayoutTestBed(text, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                customBlocks: ids.map((blockId, index) => ({
                    blockId,
                    startIndex: index === 0 ? text.indexOf(marker) : text.lastIndexOf(marker),
                })),
            },
            drawings: Object.fromEntries(ids.map((drawingId, index) => [drawingId, {
                drawingId,
                drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                docTransform: {
                    angle: angles[index],
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 40 + 80 * index },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 60 },
                    size: { width: 32, height: 24 },
                },
            }])),
        });
        const initial = story([15, 30]);
        const edited = story([-15, -30]);
        const locale = initial.injector.get(LocaleService);
        const worker = initial.injector.createInstance(DocumentLayoutSession, initial.dataModel, locale);
        const main = initial.injector.get(DocumentSkeleton);
        const apply = (generation: number) => {
            for (let i = 0; i < 10; i++) {
                const { publication, progress } = worker.step(generation, 100);
                if (publication != null) {
                    expect(main.applyLayoutPublication(structuredClone(publication), progress).requiresFullPublication).toBeFalsy();
                }
                if (progress.complete) return;
            }
            throw new Error('Unfinished paginated publication');
        };
        const anglesOnMain = () => ids.map((id) => main.getSkeletonData()!.pages[0].skeDrawings.get(id)?.angle);

        try {
            main.beginExternalLayout({ reason: 'initial' });
            apply(worker.start({ reason: 'initial', layoutVersion: 'initial' }));
            expect(anglesOnMain()).toEqual([15, 30]);
            expect(main.getAppliedPaginatedLayoutVersion()).toBe('initial');

            worker.resetDataModel(edited.dataModel);
            main.getViewModel().reset(edited.dataModel);
            main.beginExternalLayout({ reason: 'edit' });
            apply(worker.start({ reason: 'edit', anchor: 0, appliedLayoutVersion: 'initial', layoutVersion: 'edit' }));

            expect(anglesOnMain()).toEqual([-15, -30]);
            expect(main.getAppliedPaginatedLayoutVersion()).toBe('edit');
        } finally {
            worker.dispose();
        }
    });

    it('yields a converged tail after a costly border check and resumes at the next undelivered page', () => {
        mockWorkerCanvas();
        const story = (first: string) => {
            const dataStream = `${[first, 'second', 'bordered', 'fourth', 'last'].join('\r')}\r\n`;
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream,
                    paragraphs: [...dataStream.matchAll(/\r/g)].map(({ index }, i) => ({
                        startIndex: index!,
                        paragraphId: String(i),
                        paragraphStyle: {
                            pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                            borderBottom: i === 2 ? { color: { rgb: '#555555' }, width: 2, padding: 1, dashStyle: DashStyleType.SOLID } : undefined,
                        },
                    })),
                    sectionBreaks: [{ sectionId: 's', startIndex: dataStream.length - 1 }],
                },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            });
        };
        const initial = story('first');
        const edited = story('firstx');
        const initialLocale = initial.injector.get(LocaleService);
        initialLocale.load({ [LocaleType.EN_US]: {} });
        initialLocale.setLocale(LocaleType.EN_US);
        initialLocale.setDirection('ltr');
        const editedLocale = edited.injector.get(LocaleService);
        editedLocale.load({ [LocaleType.EN_US]: {} });
        editedLocale.setLocale(LocaleType.EN_US);
        editedLocale.setDirection('ltr');
        const worker = initial.injector.createInstance(DocumentLayoutSession, initial.dataModel, initialLocale);
        let now = 0;
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
        const originalHash = pageHash.hashDocumentSkeletonPageGeometry;
        const hash = vi.spyOn(pageHash, 'hashDocumentSkeletonPageGeometry');
        try {
            const generation = worker.start({ reason: 'initial', layoutVersion: 'initial' });
            let initialStep = worker.step(generation, 0);
            for (let i = 0; i < 50 && !initialStep.progress.complete; i++) {
                initialStep = worker.step(generation, 0);
            }
            expect(initialStep.progress).toMatchObject({ complete: true, pageCount: 5 });
            hash.mockClear();
            hash.mockImplementation((page) => {
                if (page.pageNumber === 3) {
                    now += 100;
                }
                return originalHash(page);
            });

            worker.resetDataModel(edited.dataModel);
            const edit = worker.start({
                reason: 'edit',
                anchor: 5,
                priorityAnchor: 6,
                invalidation: { oldStart: 5, oldEnd: 5, newEnd: 6 },
                appliedLayoutVersion: 'initial',
                layoutVersion: 'edit',
            });
            let result = worker.step(edit, 0);
            for (let i = 0; i < 50 && !result.progress.didPublishAnchor; i++) {
                result = worker.step(edit, 0);
            }
            expect(result.progress).toMatchObject({ didPublishAnchor: true, publishedPageCount: 1 });
            const first = worker.publishBacklog(edit);
            expect(first.progress).toMatchObject({ complete: false, publishedPageCount: 3 });
            expect(first.publication).toMatchObject({ reusedPages: [{ start: 1, end: 3, offsetDelta: 1 }] });
            expect(worker.getPage(2)).not.toBeNull();
            expect(worker.getPage(3)).toBeNull();

            const last = worker.publishBacklog(edit);
            expect(last.progress).toMatchObject({ complete: true, publishedPageCount: 5 });
            expect(last.publication).toMatchObject({ reusedPages: [{ start: 3, end: 5, offsetDelta: 1 }] });
            expect(hash.mock.calls.map(([page]) => page.pageNumber)).toEqual([1, 3]);
        } finally {
            hash.mockRestore();
            clock.mockRestore();
            worker.dispose();
            initial.injector.dispose();
            edited.injector.dispose();
        }
    });

    it.each([[true, false], [false, false], [false, true]])('reuses paginated geometry (legacy Main: %s, scroll during edit: %s)', (legacyMain, scroll) => {
        mockWorkerCanvas();
        const story = (insertion = '') => {
            const lines = Array.from({ length: 18 }, (_, i) => i === 7 ? `changed${insertion}` : 'stable');
            let offset = -1;
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream: `${lines.join('\r')}\r\n`,
                    paragraphs: lines.map((line, i) => ({
                        paragraphId: `p${i}`,
                        startIndex: offset += line.length + 1,
                        paragraphStyle: { pageBreakBefore: i ? BooleanNumber.TRUE : BooleanNumber.FALSE },
                    })),
                    sectionBreaks: [{ sectionId: 's', startIndex: offset + 1 }],
                },
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            });
        };
        const initial = story();
        const edited = story('x');
        const locale = initial.injector.get(LocaleService);
        const worker = initial.injector.createInstance(DocumentLayoutSession, initial.dataModel, locale);
        const main = DocumentSkeleton.create(initial.viewModel, locale);
        const anchor = initial.dataModel.getBody()!.dataStream.indexOf('changed') + 7;
        let hydratedLastPage = false;
        const drain = (generation: number) => {
            const reused: number[] = [];
            for (let i = 0; i < 300; i++) {
                const { progress, publication } = worker.step(generation, 0);
                if (publication?.kind === 'page') {
                    if (publication.reusedPages?.length) {
                        expect(main.applyLayoutPublication({ ...publication, baseLayoutVersion: 'stale' }, progress).requiresFullPublication).toBe(true);
                        const missingPacket = { ...publication, reusedPages: publication.reusedPages.map((range) => ({ ...range, publicationRevision: -1 })) };
                        expect(main.applyLayoutPublication(missingPacket, progress).requiresFullPublication).toBe(true);
                        for (const range of publication.reusedPages) {
                            for (let index = range.start; index < range.end; index++) reused.push(index);
                        }
                    }
                    const packet = structuredClone(publication);
                    if (legacyMain) vi.stubGlobal('structuredClone', undefined);
                    try {
                        const range = scroll
                            ? (progress.reason === 'edit'
                                ? { startPageIndex: 13, endPageIndex: 17 }
                                : { startPageIndex: 5, endPageIndex: 9 })
                            : undefined;
                        const result = main.applyLayoutPublication(packet, progress, range);
                        expect(result.requiresFullPublication).toBeFalsy();
                        if (result.requiresPageMaterialization && range) {
                            for (let i = range.startPageIndex; i <= range.endPageIndex; i++) {
                                if (!main.getSkeletonData()?.pages[i]?.isMaterializationPlaceholder) continue;
                                const page = worker.getPage(i);
                                if (page) {
                                    main.applyLayoutPagePublication(page, range);
                                    if (i === 17) hydratedLastPage = true;
                                }
                            }
                        }
                    } finally {
                        if (legacyMain) vi.unstubAllGlobals();
                    }
                }
                if (progress.complete) return reused;
            }
            throw new Error('Unfinished paginated publication');
        };
        try {
            main.beginExternalLayout({ reason: 'initial' });
            drain(worker.start({ reason: 'initial', layoutVersion: 'initial' }));
            expect(main.getAppliedPaginatedLayoutVersion()).toBe('initial');
            worker.resetDataModel(edited.dataModel);
            main.getViewModel().reset(edited.dataModel);
            main.beginExternalLayout({ reason: 'edit' });
            const reused = drain(worker.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
                appliedLayoutVersion: 'initial',
                layoutVersion: 'edit',
            }));
            expect(reused).toContain(17);
            expect(hydratedLastPage).toBe(scroll);
            expect(main.getSkeletonData()!.pages[17].sections.length).toBeGreaterThan(0);
            expect(reused).not.toContain(7);
            expect(main.getAppliedPaginatedLayoutVersion()).toBe('edit');
            const pages = main.getSkeletonData()!.pages;
            for (const [index, page] of pages.entries()) {
                if (scroll && index < 13) continue;
                expect(normalizeSkeleton(page)).toEqual(normalizeSkeleton(DocumentLayoutSession.hydratePage(worker.getPage(index)!)));
            }
        } finally {
            worker.dispose();
            main.dispose();
        }
    });

    it.each([
        { name: 'one character', insert: 'x' },
        { name: 'caption beside an unchanged field', insert: 'x', caption: true },
        { name: 'edit inside a field', insert: 'x', caption: true, insideField: true, fallback: true },
        { name: 'multiple lines', insert: '宽'.repeat(70) },
        { name: 'different margins in the edited section', insert: '宽'.repeat(70), sectionMargin: 40 },
        { name: 'edited section margins changed since layout', insert: 'x', sectionMargin: 40, editedMargin: 60, fallback: true },
        { name: 'edited section margins matched to first section since layout', insert: 'x', sectionMargin: 40, editedMargin: 16, fallback: true },
        { name: 'later square wrap', insert: '宽'.repeat(70), picture: 26 },
        { name: 'edited paragraph growing into the old wrap bounds', insert: '宽'.repeat(1_200), picture: 26, crossesWrap: true },
        { name: 'scroll into the anchor paragraph', insert: 'x', picture: 26, scrollToAnchor: true },
        { name: 'anchor in the current viewport', insert: 'x', picture: 15, fallback: true },
        { name: 'anchor in the retained prefix', insert: 'x', picture: 4, fallback: true },
        { name: 'wrap distance reaching above the anchor', insert: 'x', picture: 26, distT: 400, fallback: true },
        { name: 'moved anchor', insert: 'x', picture: 26, editedPicture: 15, fallback: true },
        { name: 'deleted anchor', insert: 'x', picture: 26, editedPicture: null, fallback: true },
        { name: 'page-relative position', insert: 'x', picture: 26, pageRelative: true, fallback: true },
    ])('publishes a continuous edit with $name', ({ insert, picture, editedPicture, distT, pageRelative, fallback, scrollToAnchor, crossesWrap, sectionMargin, editedMargin, caption, insideField }) => {
        mockWorkerCanvas();
        const makeDocument = (word: string, pictureIndex: number | null | undefined = picture, margin = sectionMargin) => {
            const { CUSTOM_RANGE_START, CUSTOM_RANGE_END } = DataStreamTreeTokenType;
            const field = `${CUSTOM_RANGE_START}${insideField ? word : '33'}${CUSTOM_RANGE_END}`;
            const heading = insideField ? `Table ${field} caption` : `${word} Table ${field} caption`;
            const paragraphs = ['Cover', '\f', ...Array.from({ length: 28 }, (_, i) => i === 12 ? (caption ? heading : word) : `Body paragraph ${i}`)];
            if (pictureIndex != null) {
                paragraphs[pictureIndex + 2] += DataStreamTreeTokenType.CUSTOM_BLOCK;
            }
            const cover = margin == null ? '' : 'First section\r\n';
            const dataStream = `${cover}${paragraphs.join('\r')}\r\n`;
            let end = cover.length - 1;
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream,
                    customRanges: caption
                        ? [{
                            rangeId: 'seq',
                            rangeType: CustomRangeType.FIELD,
                            startIndex: dataStream.indexOf(CUSTOM_RANGE_START),
                            endIndex: dataStream.indexOf(CUSTOM_RANGE_END),
                            properties: { fieldType: 'SEQ' },
                        }]
                        : [],
                    customBlocks: pictureIndex == null ? [] : [{ blockId: 'pic', startIndex: dataStream.indexOf(DataStreamTreeTokenType.CUSTOM_BLOCK) }],
                    paragraphs: [
                        ...(cover ? [{ startIndex: cover.length - 2, paragraphId: 'first-paragraph' }] : []),
                        ...paragraphs.map((text, i) => ({
                            startIndex: end += text.length + 1,
                            paragraphId: `p${i}`,
                            paragraphStyle: { borderBottom: { color: { rgb: '#445566' }, width: 1, dashStyle: DashStyleType.SOLID } },
                        })),
                    ],
                    sectionBreaks: [
                        ...(cover ? [{ startIndex: cover.length - 1, sectionId: 'cover', marginLeft: 16, marginRight: 16 }] : []),
                        { startIndex: end + 1, sectionId: 'body', marginLeft: margin, marginRight: margin },
                    ],
                },
                drawings: pictureIndex == null
                    ? {}
                    : { pic: {
                        drawingId: 'pic',
                        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                        unitId: 'test-doc',
                        subUnitId: 'test-doc',
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        distT,
                        docTransform: {
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 30 },
                            positionV: { relativeFrom: pageRelative ? ObjectRelativeFromV.PAGE : ObjectRelativeFromV.PARAGRAPH, posOffset: 4 },
                            size: { width: 80, height: 32 },
                        },
                    } },
                documentStyle: { documentFlavor: DocumentFlavor.MODERN },
            });
        };
        const before = makeDocument('middle');
        const after = makeDocument(`mid${insert}dle`, editedPicture, editedMargin);
        const warm = DocumentSkeleton.create(before.viewModel, before.injector.get(LocaleService));
        const cold = DocumentSkeleton.create(after.viewModel, after.injector.get(LocaleService));
        const drain = (skeleton: DocumentSkeleton) => {
            const gen = skeleton.startIncrementalLayout({ reason: 'initial', modernPageWidth: 320 });
            let step = skeleton.stepIncrementalLayout(gen, 100, 8);
            for (let i = 0; !step.complete && i < 100; i++) {
                step = skeleton.stepIncrementalLayout(gen, 100, 8);
            }
            expect(step.complete).toBe(true);
            return skeleton.getSkeletonData()!.pages[0];
        };
        try {
            const baseline = drain(warm);
            const original = normalizeSkeleton(baseline);
            const canonical = drain(cold);
            const text = after.dataModel.getBody()!.dataStream;
            const anchor = text.indexOf('mid') + 3;
            const endOffset = text.indexOf('Body paragraph 18');
            warm.getViewModel().reset(after.dataModel);
            const gen = warm.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + insert.length,
                modernPageWidth: 320,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insert.length },
                reuseUnaffectedTail: false,
                foregroundEndOffset: endOffset,
            });
            if (picture != null) {
                expect(baseline.skeDrawings.has('pic')).toBe(true);
            }
            if (fallback || crossesWrap) {
                expect(warm.getLayoutProgress()?.processedBlockCount).toBe(crossesWrap ? 14 : 0);
                if (crossesWrap) {
                    const restart = warm.stepIncrementalLayout(gen, 0, 1);
                    expect(restart.processedBlockCount).toBe(0);
                }
                let step = warm.stepIncrementalLayout(gen, 100, 8);
                for (let i = 0; !step.complete && i < 100; i++) {
                    step = warm.stepIncrementalLayout(gen, 100, 8);
                }
                expect(step.complete).toBe(true);
                expect(normalizeSkeleton(warm.getSkeletonData()!.pages[0])).toEqual(normalizeSkeleton(canonical));
                return;
            }
            let step = warm.stepIncrementalLayout(gen, 0, 1);
            expect(step.processedBlockCount).toBeGreaterThan(12);
            for (let i = 0; !step.didPublishAnchor && i < 12; i++) {
                step = warm.stepIncrementalLayout(gen, 0, 1);
            }
            expect(step.didPublishAnchor).toBe(true);
            expect(step.stableLaidOutThrough).toBeGreaterThanOrEqual(endOffset);
            const published = warm.getSkeletonData()!.pages[0];
            const lines = (page: IDocumentSkeletonPage) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            const actual = lines(published);
            expect(normalizeSkeleton(actual)).toEqual(normalizeSkeleton(lines(canonical).slice(0, actual.length)));
            expect(actual.at(-1)!.parent!.parent!.parent).toBe(published);
            warm.cancelIncrementalLayout(gen);
            const last = actual.at(-1)!;
            const nextScreen = last.parent!.parent!.top + last.top + last.lineHeight + 48;
            expect(warm.extendContinuousInteraction(gen - 1, nextScreen)).toBeUndefined();
            if (scrollToAnchor) {
                expect(warm.extendContinuousInteraction(gen, canonical.skeDrawings.get('pic')!.aTop + 100)).toBeUndefined();
                expect(normalizeSkeleton(lines(warm.getSkeletonData()!.pages[0]))).toEqual(normalizeSkeleton(actual));
                return;
            }
            const end = warm.extendContinuousInteraction(gen, nextScreen);
            expect(end).toBeGreaterThan(step.stableLaidOutThrough);
            const buffered = lines(warm.getSkeletonData()!.pages[0]);
            expect(normalizeSkeleton(buffered)).toEqual(normalizeSkeleton(lines(canonical).slice(0, buffered.length)));
            expect(warm.extendContinuousInteraction(gen, nextScreen)).toBeUndefined();
            expect(normalizeSkeleton(baseline)).toEqual(original);
        } finally {
            warm.dispose();
            cold.dispose();
        }
    });

    it.each(['测', '测'.repeat(210)])('resumes after a hard break with a single-page footer field (case %#)', (insert) => {
        mockWorkerCanvas();
        const makeDocument = (insert = '') => {
            const paragraphs = ['Cover', '\f', 'First', `Mid${insert}dle`, 'Third', 'Fourth', 'Fifth'];
            let offset = -1;
            return createParagraphLayoutTestBed('', {
                body: {
                    dataStream: `${paragraphs.join('\r')}\r\n`,
                    paragraphs: paragraphs.map((text, i) => ({
                        startIndex: offset += text.length + 1,
                        paragraphId: `p${i}`,
                        ...(text === '\f' && { paragraphStyle: {
                            shading: { backgroundColor: { rgb: '#eeeeee' } },
                            borderTop: { color: { rgb: '#111111' }, width: 1, padding: 1, dashStyle: DashStyleType.SOLID },
                        } }),
                    })),
                    sectionBreaks: [{ startIndex: offset + 1, sectionId: 'body' }],
                },
                documentStyle: { documentFlavor: DocumentFlavor.MODERN, defaultFooterId: 'footer' },
                footers: { footer: { footerId: 'footer', body: {
                    dataStream: '\u001F9\u001E\r\n',
                    paragraphs: [{ startIndex: 3, paragraphId: 'footer-p' }],
                    customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 2, properties: { fieldType: 'PAGE' } }],
                } } },
            });
        };
        const initial = makeDocument();
        const edited = makeDocument(insert);
        const locale = initial.injector.get(LocaleService);
        const session = initial.injector.createInstance(DocumentLayoutSession, initial.dataModel, locale);
        const cold = DocumentSkeleton.create(edited.viewModel, locale);
        const drain = (generation: number) => {
            let firstBlockLine: number | undefined;
            let result = session.step(generation, 0);
            for (let i = 0; i < 100; i++) {
                if (result.publication?.kind === 'block') firstBlockLine ??= result.publication.block.flow.lineIndex;
                if (result.progress.complete) break;
                result = session.step(generation, 0);
            }
            expect(result.progress.complete).toBe(true);
            return { progress: result.progress, firstBlockLine };
        };
        try {
            const first = drain(session.start({ reason: 'initial', continuousLayoutVersion: 'v1' }));
            expect(first.progress.paginationRevision).toBe(0);
            session.resetDataModel(edited.dataModel);
            const anchor = initial.dataModel.getBody()!.dataStream.indexOf('Middle') + 3;
            const generation = session.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + insert.length,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + insert.length },
                appliedLayoutVersion: 'v1',
                continuousLayoutVersion: 'v2',
            });
            expect(session.getProgress()!.processedBlockCount).toBeGreaterThanOrEqual(2);
            expect(drain(generation).firstBlockLine).toBeGreaterThan(0);
            cold.calculate();
            expect(normalizeSkeleton(DocumentLayoutSession.hydratePage(session.getPage(0)!))).toEqual(
                normalizeSkeleton(cold.getSkeletonData()!.pages[0])
            );
        } finally {
            session.dispose();
            cold.dispose();
        }
    });

    it('keeps the edit anchor pending during a provisional page-field retry', () => {
        mockWorkerCanvas();
        const { injector, dataModel } = createParagraphLayoutTestBed('A\rB\rC', {
            body: { paragraphs: [
                { paragraphId: 'a', startIndex: 1 },
                { paragraphId: 'b', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                { paragraphId: 'c', startIndex: 5, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            footers: { footer: { footerId: 'footer', body: {
                dataStream: '\u001F9\u001E\r\n',
                paragraphs: [{ paragraphId: 'footer-p', startIndex: 3 }],
                customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 0, endIndex: 2, wholeEntity: false, properties: { fieldType: 'PAGE' } }],
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultFooterId: 'footer' },
        });
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const session = injector.createInstance(DocumentLayoutSession, dataModel, localeService);
        try {
            const generation = session.start({ reason: 'edit', anchor: 0, priorityAnchor: 1 });
            let observedRetry = false;
            for (let step = 0; step < 100; step++) {
                const { progress, publication } = session.step(generation, 0, 1);
                if (progress.paginationRevision === 1 && progress.pageCount === 2) {
                    observedRetry = true;
                    expect(progress.anchorReady).toBe(false);
                    expect(publication).toBeNull();
                }
                if (progress.complete) {
                    expect(observedRetry).toBe(true);
                    expect(progress.anchorReady).toBe(true);
                    expect(progress.pageCount).toBe(3);
                    return;
                }
            }
            throw new Error('Page-field retry did not complete');
        } finally {
            session.dispose();
        }
    });

    it('replaces protected header geometry when inserting the first page field', () => {
        mockWorkerCanvas();
        const univer = new Univer();
        const locale = univer.__getInjector().get(LocaleService);
        locale.setLocale(LocaleType.EN_US);
        const model = new DocumentDataModel({
            id: 'worker-header-insertion',
            body: { dataStream: 'A\rB\r\n', paragraphs: [
                { paragraphId: 'a', startIndex: 1 },
                { paragraphId: 'b', startIndex: 3, paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
            ] },
            headers: { header: { headerId: 'header', body: {
                dataStream: 'Page \r\n',
                paragraphs: [{ paragraphId: 'hp', startIndex: 5 }],
            } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, pageNumberStart: 9, defaultHeaderId: 'header', pageSize: { width: 300, height: 400 }, marginTop: 50, marginBottom: 50 },
        });
        const target = DocumentSkeleton.create(new DocumentViewModel(model), locale);
        const foreground = DocumentSkeleton.create(new DocumentViewModel(model), locale);
        const session = new DocumentLayoutSession(model, locale);
        const snapshot = structuredClone(model.getSnapshot());
        snapshot.headers!.header.body = {
            dataStream: 'Page \u001F9\u001E\r\n',
            paragraphs: [{ paragraphId: 'hp', startIndex: 8 }],
            customRanges: [{ rangeId: 'page', rangeType: CustomRangeType.FIELD, startIndex: 5, endIndex: 7, wholeEntity: false, properties: { fieldType: 'PAGE' } }],
        };
        const edited = new DocumentDataModel(snapshot);
        try {
            target.calculate();
            foreground.calculate();
            foreground.getViewModel().reset(edited);
            const foregroundGeneration = foreground.startIncrementalLayout({ reason: 'edit', anchor: 0, reuseUnaffectedTail: false });
            let foregroundComplete = false;
            for (let step = 0; step < 100 && !foregroundComplete; step++) {
                foregroundComplete = foreground.stepIncrementalLayout(foregroundGeneration, 0).complete;
            }
            expect(foregroundComplete).toBe(true);
            expect(foreground.getSkeletonData()!.pages[0].headerLayoutKey).toBeDefined();
            expect(foreground.findNodeByCharIndex(6, 'header', 0)?.content).toBe('9');
            const initial = session.start({ reason: 'initial' });
            let initialComplete = false;
            for (let step = 0; step < 100 && !initialComplete; step++) {
                initialComplete = session.step(initial, 0).progress.complete;
            }
            expect(initialComplete).toBe(true);
            session.resetDataModel(edited);
            target.getViewModel().reset(edited);
            target.beginExternalLayout({ reason: 'edit', protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 0 } });
            const generation = session.start({ reason: 'edit', anchor: 0 });
            let complete = false;
            for (let step = 0; step < 100 && !complete; step++) {
                const result = session.step(generation, 0);
                if (result.publication) {
                    target.applyLayoutPublication(structuredClone(result.publication), result.progress);
                }
                complete = result.progress.complete;
            }
            expect(complete).toBe(true);
            const data = target.getSkeletonData()!;
            for (const [index, page] of data.pages.entries()) {
                expect(page.headerLayoutKey).toBeDefined();
                const header = data.skeHeaders.get('header')!.get(page.headerLayoutKey!)!;
                const text = header.sections[0].columns[0].lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content))).join('');
                expect(text.replace(/[\u001E\u001F\r]/g, '')).toBe(`Page ${9 + index}`);
            }
        } finally {
            session.dispose();
            target.dispose();
            foreground.dispose();
            model.dispose();
            edited.dispose();
            univer.dispose();
        }
    });

    it('paginates and resolves a 1000-page TOC target incrementally', {
        timeout: 60_000,
        retry: { count: 2, condition: /^Layout block timing:/ },
    }, ({ onTestFinished }) => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });
        const paragraphs = [];
        const pageStarts = [];
        let dataStream = '';
        for (let pageIndex = 0; pageIndex < 1_000; pageIndex++) {
            pageStarts.push(dataStream.length);
            dataStream += `Page ${pageIndex + 1}\r`;
            paragraphs.push({
                startIndex: dataStream.length - 1,
                paragraphId: `page-${pageIndex + 1}`,
                paragraphStyle: pageIndex === 0 ? undefined : { pageBreakBefore: BooleanNumber.TRUE },
            });
        }
        dataStream += '\n';
        const dataModel = new DocumentDataModel({
            id: 'toc-1000-page-benchmark',
            body: {
                dataStream,
                paragraphs,
                sectionBreaks: [{ startIndex: dataStream.length - 1, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 240, height: 180 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const localeService = univer.__getInjector().get(LocaleService);
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const session = new DocumentLayoutSession(dataModel, localeService);
        onTestFinished(() => {
            session.dispose();
            dataModel.dispose();
            univer.dispose();
        });

        // Native JSON work measures environmental slowdown independently of layout.
        // Ten warmed local samples took 21–29 ms; use 30 ms as the initial reference.
        const baselinePayload = JSON.stringify(Array.from({ length: 10_000 }, (_, index) => ({ index, text: `baseline-${index}` })));
        const baselineSamples: number[] = [];
        for (let sample = 0; sample < 4; sample++) {
            const baselineStart = performance.now();
            for (let iteration = 0; iteration < 20; iteration++) {
                JSON.parse(baselinePayload);
            }
            if (sample > 0) {
                baselineSamples.push(performance.now() - baselineStart);
            }
        }
        const baselineMs = percentile(baselineSamples, 0.5);
        const baselineRatio = baselineMs / 30;
        // Scale the allowance with the independent probe, without tightening it on faster machines.
        const blockLimitMs = 50 * Math.max(1, baselineRatio);
        const heapStart = memoryUsage().heapUsed;
        const startedAt = performance.now();
        const generation = session.start({ reason: 'initial' });
        let result = session.step(generation, 8);
        let stepCount = 1;
        const publishedPages: number[] = [];
        const publicationSizes: number[] = [];
        const collectPages = () => {
            if (result.publication?.kind === 'page') {
                publishedPages.push(...result.publication.pages.map((page) => page.pageIndex));
                publicationSizes.push(result.publication.pages.length);
            }
        };
        collectPages();
        while (!result.progress.complete && stepCount < 20_000) {
            result = session.step(generation, 8);
            collectPages();
            stepCount++;
        }
        const benchmark = {
            elapsedMs: Math.round(performance.now() - startedAt),
            heapDeltaMb: Math.round((memoryUsage().heapUsed - heapStart) / 1024 / 1024),
            maxBlockMs: result.progress.maxBlockDuration,
            baselineMs,
            baselineRatio,
            blockLimitMs,
            stepCount,
        };
        if (process.env.CI === 'true' || process.env.DOC_BENCHMARK_LOG === '1') {
            stdout.write(`1000-page-layout ${JSON.stringify(benchmark)}\n`);
        }

        expect(result.progress.complete).toBe(true);
        expect(result.progress.pageCount).toBe(1_000);
        expect(publishedPages).toEqual(Array.from({ length: 1_000 }, (_, index) => index));
        expect(Math.max(...publicationSizes)).toBeGreaterThan(1);
        expect(Math.max(...publicationSizes)).toBeLessThanOrEqual(4);
        expect(session.resolvePageByOffset(pageStarts[999])).toMatchObject({
            pageIndex: 999,
            pageNumber: 1_000,
        });
        expect(session.getPage(999)?.pageIndex).toBe(999);
        expect(benchmark.maxBlockMs, `Layout block timing: ${JSON.stringify(benchmark)}`).toBeLessThan(blockLimitMs);
    });

    it.each(['initial', 'edit'] as const)('finishes a late anchor page before publishing a fresh %s session', (reason) => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });
        const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        const localeService = univer.__getInjector().get(LocaleService);
        localeService.setDirection('ltr');
        const dataModel = new DocumentDataModel({
            id: 'fresh-late-anchor',
            body: {
                dataStream: 'Cover\rHeading\rFollowing\rTail\r\n',
                paragraphs: [
                    { startIndex: 5, paragraphId: 'cover' },
                    { startIndex: 13, paragraphId: 'heading', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: 23, paragraphId: 'following' },
                    { startIndex: 28, paragraphId: 'tail' },
                ],
                sectionBreaks: [{ startIndex: 29, sectionId: 'section' }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 240, height: 180 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const session = new DocumentLayoutSession(dataModel, localeService);
        try {
            // A recreated Worker mount has no previous page boundary, even for an edit.
            const generation = session.start({ reason, anchor: 8 });
            let result = session.step(generation, 0);
            for (let step = 0; step < 100 && !result.progress.complete; step++) {
                if (result.progress.didPublishAnchor) {
                    expect(result.progress.laidOutThrough).toBeGreaterThanOrEqual(28);
                }
                result = session.step(generation, 0);
            }
            expect(result.progress.complete).toBe(true);
            expect(result.progress.pageCount).toBe(2);
            expect(session.getPage(1)?.page.ed).toBe(29);
        } finally {
            session.dispose();
            dataModel.dispose();
            univer.dispose();
        }
    });

    it('publishes list nesting jumps and tolerates legacy sparse list caches', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const rootText = 'Root item';
        const deepText = 'Deep item';
        const rootEnd = rootText.length;
        const deepEnd = rootEnd + DataStreamTreeTokenType.PARAGRAPH.length + deepText.length;
        const dataModel = new DocumentDataModel({
            id: 'sparse-list-document',
            body: {
                dataStream: `${rootText}${DataStreamTreeTokenType.PARAGRAPH}${deepText}${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`,
                paragraphs: [
                    { startIndex: rootEnd, paragraphId: 'sparse-list-root' },
                    { startIndex: deepEnd, paragraphId: 'sparse-list-deep' },
                ],
                sectionBreaks: [{
                    startIndex: deepEnd + DataStreamTreeTokenType.PARAGRAPH.length,
                    sectionId: 'sparse-list-section',
                }],
            },
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                pageSize: { width: 240, height: 180 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
            },
        });
        const paragraphs = dataModel.getBody()?.paragraphs;
        if (!paragraphs || paragraphs.length < 2) {
            throw new Error('Expected two list paragraphs.');
        }
        paragraphs[0].bullet = {
            listId: 'sparse-list',
            listType: PresetListType.ORDER_LIST,
            nestingLevel: 0,
        };
        paragraphs[1].bullet = {
            listId: 'sparse-list',
            listType: PresetListType.ORDER_LIST,
            nestingLevel: 6,
        };
        const session = new DocumentLayoutSession(dataModel, new LocaleService());
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        targetSkeleton.beginExternalLayout({ reason: 'initial' });

        const initialGeneration = session.start({ reason: 'initial' });
        let initialResult = session.step(initialGeneration, 0);
        for (let step = 0; step < 1_000 && !initialResult.progress.complete; step++) {
            if (initialResult.publication) {
                targetSkeleton.applyLayoutPublication(
                    structuredClone(initialResult.publication),
                    initialResult.progress
                );
            }
            initialResult = session.step(initialGeneration, 0);
        }
        if (initialResult.publication) {
            targetSkeleton.applyLayoutPublication(
                structuredClone(initialResult.publication),
                initialResult.progress
            );
        }

        expect(initialResult.progress.complete).toBe(true);
        const initialLevels = targetSkeleton.getSkeletonData()?.skeListLevel?.get('sparse-list');
        expect(initialLevels).toHaveLength(7);
        expect(initialLevels?.every((level) => Array.isArray(level))).toBe(true);

        const sessionSkeleton = (session as unknown as { _skeleton: DocumentSkeleton })._skeleton;
        const legacyLevels = sessionSkeleton.getSkeletonData()?.skeListLevel?.get('sparse-list');
        if (!legacyLevels) {
            throw new Error('Expected the Worker list cache.');
        }
        delete legacyLevels[3];

        // Regression: ISSUE-001 — sparse imported list levels crashed incremental publication after unrelated edits.
        // Found by /qa on 2026-08-29.
        // Report: .gstack/qa-reports/qa-report-docs-regressions-2026-08-29.md
        targetSkeleton.beginExternalLayout({ reason: 'edit' });
        const editGeneration = session.start({ reason: 'edit', anchor: paragraphs[1].startIndex });
        let editResult = session.step(editGeneration, 0);
        for (let step = 0; step < 1_000 && !editResult.progress.complete; step++) {
            if (editResult.publication) {
                targetSkeleton.applyLayoutPublication(
                    structuredClone(editResult.publication),
                    editResult.progress
                );
            }
            editResult = session.step(editGeneration, 0);
        }
        if (editResult.publication) {
            targetSkeleton.applyLayoutPublication(structuredClone(editResult.publication), editResult.progress);
        }

        expect(editResult.progress).toMatchObject({ complete: true, cancelled: false });
        const publishedLevels = targetSkeleton.getSkeletonData()?.skeListLevel?.get('sparse-list');
        expect(publishedLevels).toHaveLength(7);
        expect(publishedLevels?.every((level) => Array.isArray(level))).toBe(true);

        session.dispose();
        targetSkeleton.dispose();
        dataModel.dispose();
        targetModel.dispose();
    });

    it('publishes structured-cloneable pages without a DOM', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const dataModel = createDocumentModelWithStyle(
            `${'Worker layout content '.repeat(40)}\rSecond paragraph.\r`,
            {}
        );
        const firstParagraph = dataModel.getBody()?.paragraphs?.[0];
        if (firstParagraph == null) {
            throw new Error('Expected the test document first paragraph.');
        }
        firstParagraph.bullet = {
            listId: 'worker-layout-list',
            listType: PresetListType.ORDER_LIST,
            nestingLevel: 0,
        };
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        dataModel.updateDocumentDataPageSize(240, 180);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        targetSkeleton.calculate();
        const initialTargetPages = [...(targetSkeleton.getSkeletonData()?.pages ?? [])];
        const synchronousModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();
        const initialGeneration = session.start({ reason: 'initial' });
        let initialResult = session.step(initialGeneration, 0);
        for (let step = 0; step < 1_000 && !initialResult.progress.complete; step++) {
            initialResult = session.step(initialGeneration, 0);
        }
        expect(initialResult.progress.complete).toBe(true);

        const body = dataModel.getBody();
        if (body == null) {
            throw new Error('Expected the test document body.');
        }
        targetSkeleton.beginExternalLayout({ reason: 'edit' });
        const generation = session.start({
            reason: 'edit',
            anchor: Math.floor(body.dataStream.length / 3),
        });
        const publications: LayoutPublication[] = [];
        const transferDurations: number[] = [];
        let sawPlaceholderTail = false;

        let result = session.step(generation, 0);
        publications.push(result.publication);
        if (result.publication != null) {
            transferDurations.push(measurePatchTransfer(targetSkeleton, result.publication, result.progress));
            if (result.progress.didPublishAnchor && !result.progress.complete) {
                const partialSkeleton = targetSkeleton.getSkeletonData();
                if (partialSkeleton == null) {
                    throw new Error('Expected a published skeleton.');
                }
                const tail = partialSkeleton.pages.slice(result.progress.publishedPageCount);
                sawPlaceholderTail = tail.length > 0 && tail.every((page) => page.isLayoutPlaceholder);
            }
        }
        for (let step = 0; step < 1_000 && !result.progress.complete; step++) {
            result = session.step(generation, 0);
            publications.push(result.publication);
            if (result.publication != null) {
                transferDurations.push(measurePatchTransfer(targetSkeleton, result.publication, result.progress));
                if (result.progress.didPublishAnchor && !result.progress.complete) {
                    const partialSkeleton = targetSkeleton.getSkeletonData();
                    if (partialSkeleton == null) {
                        throw new Error('Expected a published skeleton.');
                    }
                    const tail = partialSkeleton.pages.slice(result.progress.publishedPageCount);
                    sawPlaceholderTail = tail.length > 0 && tail.every((page) => page.isLayoutPlaceholder);
                }
            }
        }

        expect(result.progress).toMatchObject({ complete: true, cancelled: false });
        expect(sawPlaceholderTail).toBe(true);
        // Placeholder publication must not mutate the complete layout pages that
        // the next Main typing generation reuses when the caret crosses a page.
        expect(initialTargetPages.slice(1).some((page) =>
            page.sections.length === 0 &&
            page.skeDrawings.size === 0 &&
            page.skeTables.size === 0 &&
            page.skeColumnGroups.size === 0
        )).toBe(false);
        const pagePublications = publications.flatMap((publication) =>
            publication?.kind === 'page' ? publication.pages : []
        );
        expect(pagePublications.length).toBeGreaterThan(1);
        expect(publications.every((publication) =>
            publication == null || publication.kind !== 'page' || publication.pages.length <= 1
        )).toBe(true);
        const geometryPublications = publications.filter((publication) => publication != null);
        expect(geometryPublications[0]?.resources.reset).toBe(true);
        expect(geometryPublications.at(-1)?.resources.reset).toBe(true);
        expect(geometryPublications.slice(1, -1).every((publication) => !publication.resources.reset)).toBe(true);
        expect(() => structuredClone(publications)).not.toThrow();
        expect(
            DocumentLayoutSession.hydratePage(pagePublications[0], dataModel.getSnapshot()).sections.length
        ).toBeGreaterThan(0);
        expectBoundedPatchTransfer(transferDurations);
        expect(synchronousSkeleton.getSkeletonData()?.skeListLevel?.size).toBeGreaterThan(0);
        expect(synchronousSkeleton.getSkeletonData()?.drawingAnchor?.size).toBeGreaterThan(0);
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );

        session.dispose();
        targetSkeleton.dispose();
        synchronousSkeleton.dispose();
        dataModel.dispose();
        targetModel.dispose();
        synchronousModel.dispose();
        localeService.dispose();
    });

    function createConfiguredLayoutSession(
        text: string,
        overrides: Parameters<typeof createParagraphLayoutTestBed>[1]
    ) {
        const { injector, dataModel } = createParagraphLayoutTestBed(text, overrides);
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const session = injector.createInstance(DocumentLayoutSession, dataModel, localeService);
        return {
            injector,
            dataModel,
            session,
            dispose: () => {
                session.dispose();
                injector.dispose();
            },
        };
    }

    function createExplicitPagesSession(
        pageCount: number,
        options: {
            flavor?: DocumentFlavor;
            prefix?: string;
            headers?: NonNullable<Parameters<typeof createParagraphLayoutTestBed>[1]>['headers'];
            defaultHeaderId?: string;
        } = {}
    ) {
        const flavor = options.flavor ?? DocumentFlavor.TRADITIONAL;
        const prefix = options.prefix ?? 'Page ';
        const text = Array.from({ length: pageCount }, (_, i) => `${prefix}${i}`).join('\r');
        const paragraphs = Array.from({ length: pageCount }, (_, i) => {
            const label = `${prefix}${i}`;
            return {
                startIndex: text.indexOf(label) + label.length,
                paragraphId: `p-${i}`,
                ...(flavor === DocumentFlavor.TRADITIONAL && i > 0
                    ? { paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } }
                    : {}),
            };
        });
        return {
            text,
            ...createConfiguredLayoutSession(text, {
                body: { paragraphs },
                documentStyle: {
                    documentFlavor: flavor,
                    ...(options.defaultHeaderId == null ? {} : { defaultHeaderId: options.defaultHeaderId }),
                },
                ...(options.headers == null ? {} : { headers: options.headers }),
            }),
        };
    }

    it('delivers a confirmed page even if the last slice only extended the unfinished next page', () => {
        mockWorkerCanvas();
        const fixture = createConfiguredLayoutSession('A\rB\rC\rD', {
            body: {
                paragraphs: [
                    { startIndex: 1, paragraphId: 'a' },
                    { startIndex: 3, paragraphId: 'b', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: 5, paragraphId: 'c' },
                    { startIndex: 7, paragraphId: 'd' },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const { session } = fixture;
        try {
            const generation = session.start({ reason: 'initial' });
            const range = { startPageIndex: 0, endPageIndex: 0 };
            const limits = { maxMaterializedPages: 1, maxPlaceholderPages: 4 };
            let progress = session.advance(generation, 0);
            for (let slice = 0; slice < 10 && !progress.didPublish && !progress.complete; slice++) {
                progress = session.advance(generation, 0);
            }
            expect(progress.publishedPageCount).toBe(1);
            const last = session.advance(generation, 0);
            expect(last.didPublish).toBe(false);
            expect(session.shouldPublishPaginatedBatch(generation, range, limits)).toBe(true);
            expect(session.getPage(0)).toBeNull();
            const result = session.collectPublication(generation, range, limits);
            expect(result.publication).toMatchObject({ kind: 'page', pages: [{ pageIndex: 0 }] });
            expect(session.getPage(0)?.pageIndex).toBe(0);
            expect(session.getPage(1)).toBeNull();
        } finally {
            fixture.dispose();
        }
    });

    it('drains the ordinary prefix without finalizing the last page until the completion step', () => {
        mockWorkerCanvas();
        const fixture = createExplicitPagesSession(3);
        const { session } = fixture;
        try {
            const generation = session.start({ reason: 'initial', layoutVersion: 'full' });
            const progress = session.advance(generation, Number.POSITIVE_INFINITY);
            const lastPage = { startPageIndex: 2, endPageIndex: 2 };
            const limits = { maxMaterializedPages: 3, maxPlaceholderPages: 3 };
            expect(progress).toMatchObject({ pageCount: 3, complete: false });
            expect(session.shouldPublishPaginatedBatch(generation, lastPage, limits)).toBe(false);
            const prefix = session.collectPublication(generation, lastPage, limits);
            expect(prefix.progress).toMatchObject({ publishedPageCount: 2, complete: false });
            expect(prefix.publication).toMatchObject({ kind: 'page', pages: [{ pageIndex: 0 }, { pageIndex: 1 }] });
            expect(session.getPage(2)).toBeNull();

            const final = session.publishBacklog(generation, lastPage, limits);
            expect(final.progress).toMatchObject({ publishedPageCount: 3, complete: true });
            expect(final.publication).toMatchObject({ kind: 'page', pages: [{ pageIndex: 2 }], completedLayoutVersion: 'full' });
        } finally {
            fixture.dispose();
        }
    });

    it('caps materialized and offscreen pages independently and drains the remaining stable pages in order', () => {
        mockWorkerCanvas();
        const model = createDocumentModelWithStyle('Text on another page.\r'.repeat(240), {});
        model.updateDocumentStyle({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            marginTop: 8,
            marginBottom: 8,
        });
        model.updateDocumentDataPageSize(240, 55);
        const injector = new Injector([[LocaleService]]);
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const session = injector.createInstance(DocumentLayoutSession, model, localeService);
        try {
            const generation = session.start({ reason: 'initial' });
            let computed = session.advance(generation, Number.POSITIVE_INFINITY);
            expect(computed.pageCount).toBeGreaterThan(80);
            for (let slice = 0; slice < computed.pageCount && !computed.complete; slice++) {
                computed = session.advance(generation, Number.POSITIVE_INFINITY);
            }
            expect(computed.complete).toBe(true);
            expect(session.getPage(0)).toBeNull();

            const viewport = { startPageIndex: 10, endPageIndex: 14 };
            const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
            const first = session.collectPublication(generation, viewport, limits);
            if (first.publication?.kind !== 'page') {
                throw new Error('Expected a contiguous paginated publication.');
            }
            expect(first.publication.pages.map(({ pageIndex }) => pageIndex)).toEqual(Array.from({ length: 14 }, (_, i) => i));
            expect(first.publication.pages.filter(({ page }) => !page.isMaterializationPlaceholder)
                .map(({ pageIndex }) => pageIndex)).toEqual([10, 11, 12, 13]);
            expect(session.getPage(13)?.pageIndex).toBe(13);
            expect(session.getPage(14)).toBeNull();

            const offscreen = { startPageIndex: 0, endPageIndex: 4 };
            let count = first.progress.publishedPageCount;
            let progress = first.progress;
            for (let iter = 0; iter < 50 && !progress.complete; iter++) {
                const result = session.publishBacklog(generation, offscreen, limits);
                if (result.publication?.kind !== 'page') {
                    throw new Error('Expected the computed backlog to continue publishing.');
                }
                const expectedSize = Math.min(64, computed.pageCount - count);
                expect(result.publication.pages.map(({ pageIndex }) => pageIndex))
                    .toEqual(Array.from({ length: expectedSize }, (_, index) => count + index));
                expect(result.publication.pages.every(({ page }) => page.isMaterializationPlaceholder)).toBe(true);
                progress = result.progress;
                count += expectedSize;
            }
            expect(progress.complete).toBe(true);
            expect(count).toBe(computed.pageCount);
            expect(session.getPage(count - 1)?.pageIndex).toBe(count - 1);
        } finally {
            session.dispose();
            model.dispose();
            injector.dispose();
        }
    });

    it('rejects stale or cancelled generations, ignores mutated progress copies and keeps monotonic revisions', () => {
        mockWorkerCanvas();
        const fixture = createExplicitPagesSession(3);
        const { session } = fixture;
        const range = { startPageIndex: 0, endPageIndex: 2 };
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
        const advanceToCompletion = (generation: number) => {
            let progress = session.advance(generation, Number.POSITIVE_INFINITY);
            for (let slice = 0; slice < 10 && !progress.complete; slice++) {
                progress = session.advance(generation, Number.POSITIVE_INFINITY);
            }
            expect(progress.complete).toBe(true);
            return progress;
        };

        try {
            const gen1 = session.start({ reason: 'initial' });
            advanceToCompletion(gen1);
            const gen2 = session.start({ reason: 'initial' });

            const stale = session.collectPublication(gen1, range, limits);
            expect(stale.publication).toBeNull();
            expect(stale.progress).toMatchObject({
                generation: gen1,
                cancelled: true,
                didPublish: false,
                didPublishAnchor: false,
                complete: false,
            });

            // External mutation of returned advance() progress must not corrupt internal session state.
            const returned = session.advance(gen2, 0);
            returned.complete = true;
            returned.publishedPageCount = 999;
            returned.cancelled = true;
            const deliveredPages: number[] = [];
            let lastRevision = 0;
            let gen2Step = session.step(gen2, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, range, limits);
            for (let count = 0; count < 10; count++) {
                if (gen2Step.publication?.kind === 'page') {
                    expect(gen2Step.progress.publicationRevision).toBeGreaterThanOrEqual(lastRevision);
                    lastRevision = gen2Step.progress.publicationRevision;
                    deliveredPages.push(...gen2Step.publication.pages.map(({ pageIndex }) => pageIndex));
                }
                if (gen2Step.progress.complete) {
                    break;
                }
                gen2Step = session.step(gen2, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, range, limits);
            }
            expect(gen2Step.progress.complete).toBe(true);
            expect(deliveredPages).toEqual([0, 1, 2]);
            expect(session.getPage(2)?.pageIndex).toBe(2);

            const duplicate = session.collectPublication(gen2, range, limits);
            expect(duplicate.publication).toBeNull();
            expect(duplicate.progress).toMatchObject({ cancelled: true, didPublish: false, complete: false });

            // Cancelling after computation completed must still block delivery.
            const gen3 = session.start({ reason: 'initial' });
            advanceToCompletion(gen3);
            session.cancel(gen3);
            const cancelled = session.collectPublication(gen3, range, limits);
            expect(cancelled.publication).toBeNull();
            expect(cancelled.progress).toMatchObject({
                generation: gen3,
                cancelled: true,
                didPublish: false,
                didPublishAnchor: false,
                complete: false,
            });
            expect(session.getPage(0)).toBeNull();
            expect(session.resolvePageByOffset(0)).toBeNull();

            // Partial drain + extra advance() / collectPublication() stays monotonic and drains the final page cleanly.
            const gen4 = session.start({ reason: 'initial' });
            advanceToCompletion(gen4);
            const onePage = { maxMaterializedPages: 1, maxPlaceholderPages: 1 };
            const firstBatch = session.collectPublication(gen4, range, onePage);
            expect(firstBatch.progress).toMatchObject({ publishedPageCount: 1, complete: false });
            session.cancel(gen3);
            const secondBatch = session.publishBacklog(gen4, range, onePage);
            expect(secondBatch.progress).toMatchObject({ publishedPageCount: 2, complete: false });
            expect(secondBatch.progress.publicationRevision).toBeGreaterThan(firstBatch.progress.publicationRevision);
            expect(session.advance(gen4, 0).complete).toBe(true);
            const thirdBatch = session.collectPublication(gen4, range, onePage);
            expect(thirdBatch.progress).toMatchObject({ publishedPageCount: 3, complete: true });
            expect(thirdBatch.progress.publicationRevision).toBeGreaterThan(secondBatch.progress.publicationRevision);
            expect(thirdBatch.publication).toMatchObject({ kind: 'page', pages: [{ pageIndex: 2 }] });

            // Cancelling mid-drain stops remaining tail without expanding queryable range.
            const gen5 = session.start({ reason: 'initial' });
            advanceToCompletion(gen5);
            expect(session.collectPublication(gen5, range, onePage).progress).toMatchObject({ publishedPageCount: 1, complete: false });
            session.cancel(gen5);
            const afterCancel = session.publishBacklog(gen5, range, onePage);
            expect(afterCancel.publication).toBeNull();
            expect(afterCancel.progress).toMatchObject({ cancelled: true, didPublish: false, complete: false });
            expect(session.getPage(0)?.pageIndex).toBe(0);
            expect(session.getPage(1)).toBeNull();
        } finally {
            fixture.dispose();
        }
    });

    it('rejects invalid publication limits without consuming progress and allows retrying', () => {
        mockWorkerCanvas();
        const range = { startPageIndex: 0, endPageIndex: 2 };
        const invalidValues = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY];
        const tested = createExplicitPagesSession(3);
        const control = createExplicitPagesSession(3);
        try {
            const gen = tested.session.start({ reason: 'initial' });
            for (const value of invalidValues) {
                expect(() => tested.session.step(gen, 0, Number.POSITIVE_INFINITY, range, {
                    maxPlaceholderPages: value,
                    maxMaterializedPages: 1,
                })).toThrowError(RangeError);
                expect(() => tested.session.step(gen, 0, Number.POSITIVE_INFINITY, range, {
                    maxPlaceholderPages: 1,
                    maxMaterializedPages: value,
                })).toThrowError(RangeError);
            }
            expect(tested.session.getPage(0)).toBeNull();

            // Advance to completion and verify invalid limits reject before consuming completion tail.
            let computed = tested.session.advance(gen, Number.POSITIVE_INFINITY);
            for (let slice = 0; slice < 10 && !computed.complete; slice++) {
                computed = tested.session.advance(gen, Number.POSITIVE_INFINITY);
            }
            expect(computed.complete).toBe(true);

            expect(() => tested.session.shouldPublishPaginatedBatch(gen, range, {
                maxPlaceholderPages: 0,
                maxMaterializedPages: 1,
            })).toThrowError(/maxPlaceholderPages/);
            expect(() => tested.session.collectPublication(gen, range, {
                maxPlaceholderPages: 0,
                maxMaterializedPages: 1,
            })).toThrowError(/maxPlaceholderPages/);
            expect(() => tested.session.collectPublication(gen, range, {
                maxPlaceholderPages: 1,
                maxMaterializedPages: 0,
            })).toThrowError(/maxMaterializedPages/);

            // Retrying with valid limits produces the same sequence as the clean control session.
            const valid = { maxMaterializedPages: 1, maxPlaceholderPages: 1 };
            const first = tested.session.collectPublication(gen, range, valid);
            expect(() => tested.session.publishBacklog(gen, range, {
                maxPlaceholderPages: 0,
                maxMaterializedPages: 1,
            })).toThrowError(/maxPlaceholderPages/);
            expect(() => tested.session.publishBacklog(gen, range, {
                maxPlaceholderPages: 1,
                maxMaterializedPages: 0,
            })).toThrowError(/maxMaterializedPages/);
            const second = tested.session.publishBacklog(gen, range, valid);
            const third = tested.session.publishBacklog(gen, range, valid);

            const controlGen = control.session.start({ reason: 'initial' });
            let controlComputed = control.session.advance(controlGen, Number.POSITIVE_INFINITY);
            for (let slice = 0; slice < 10 && !controlComputed.complete; slice++) {
                controlComputed = control.session.advance(controlGen, Number.POSITIVE_INFINITY);
            }
            const controlFirst = control.session.collectPublication(controlGen, range, valid);
            const controlSecond = control.session.publishBacklog(controlGen, range, valid);
            const controlThird = control.session.publishBacklog(controlGen, range, valid);

            expect(first.publication).toEqual(controlFirst.publication);
            expect(second.publication).toEqual(controlSecond.publication);
            expect(third.publication).toEqual(controlThird.publication);
            expect(third.progress.complete).toBe(true);
        } finally {
            tested.dispose();
            control.dispose();
        }
    });

    it('applies the default publication quota when limits are omitted or partially specified', () => {
        mockWorkerCanvas();
        const model = createDocumentModelWithStyle('Text on another page.\r'.repeat(240), {});
        model.updateDocumentStyle({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            marginTop: 8,
            marginBottom: 8,
        });
        model.updateDocumentDataPageSize(240, 55);
        const runScenario = (
            viewport: { startPageIndex: number; endPageIndex: number },
            limits?: { maxMaterializedPages?: number; maxPlaceholderPages?: number }
        ) => {
            const injector = new Injector([[LocaleService]]);
            const localeService = injector.get(LocaleService);
            localeService.load({ [LocaleType.EN_US]: {} });
            localeService.setLocale(LocaleType.EN_US);
            localeService.setDirection('ltr');
            const session = injector.createInstance(DocumentLayoutSession, model, localeService);
            try {
                const generation = session.start({ reason: 'initial' });
                let progress = session.advance(generation, 0);
                for (let slice = 0; slice < 60 && !progress.complete && progress.publishedPageCount < 10; slice++) {
                    progress = session.advance(generation, 0);
                }
                expect(progress.complete).toBe(false);
                expect(progress.publishedPageCount).toBeGreaterThanOrEqual(10);

                const first = session.collectPublication(generation, viewport, limits);
                if (first.publication?.kind !== 'page') {
                    throw new Error('Expected first paginated publication.');
                }
                const firstSize = first.publication.pages.length;
                const pageIndexes = first.publication.pages.map(({ pageIndex }) => pageIndex);
                let current = first.progress;
                for (let step = 0; step < 300 && !current.complete; step++) {
                    const next = session.step(generation, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, viewport, limits);
                    if (next.publication?.kind === 'page') {
                        pageIndexes.push(...next.publication.pages.map(({ pageIndex }) => pageIndex));
                    }
                    current = next.progress;
                }
                expect(current.complete).toBe(true);
                const lastPage = session.getPage(current.pageCount - 1);
                return { firstSize, pageCount: current.pageCount, pageIndexes, lastPage };
            } finally {
                session.dispose();
                injector.dispose();
            }
        };

        try {
            const visible = { startPageIndex: 0, endPageIndex: 12 };
            const offscreen = { startPageIndex: 20, endPageIndex: 24 };
            const omitted = runScenario(visible, undefined);
            const empty = runScenario(visible, {});
            const explicitDefault = runScenario(visible, { maxMaterializedPages: 4, maxPlaceholderPages: 4 });
            const partialMaterialized = runScenario(visible, { maxMaterializedPages: 2 });
            const partialPlaceholder = runScenario(offscreen, { maxPlaceholderPages: 6 });

            expect(omitted.firstSize).toBe(4);
            expect(empty.firstSize).toBe(4);
            expect(explicitDefault.firstSize).toBe(4);
            expect(partialMaterialized.firstSize).toBe(2);
            expect(partialPlaceholder.firstSize).toBe(6);
            expect(omitted.pageIndexes).toEqual(Array.from({ length: omitted.pageCount }, (_, index) => index));
            expect(omitted.lastPage).toEqual(explicitDefault.lastPage);
            expect(empty.lastPage).toEqual(explicitDefault.lastPage);
            expect(partialMaterialized.lastPage).toEqual(explicitDefault.lastPage);
            expect(partialPlaceholder.lastPage).toEqual(explicitDefault.lastPage);
        } finally {
            model.dispose();
        }
    });

    it.each(['edit', undefined] as const)(
        'bounds non-final edit anchor packets to explicit limits and reports didPublishAnchor once when delivered (reason: %s)',
        (reason) => {
            mockWorkerCanvas();
            const pageCount = 96;
            const fixture = createExplicitPagesSession(pageCount);
            const { session, text } = fixture;
            try {
                const anchorPageIndex = 80;
                const priorityAnchor = text.indexOf(`Page ${anchorPageIndex}`);
                const viewport = { startPageIndex: 76, endPageIndex: 80 };
                const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
                const generation = session.start({
                    ...(reason == null ? {} : { reason }),
                    anchor: 0,
                    priorityAnchor,
                });

                const deliveredPages: number[] = [];
                let anchorDeliveryBatches = 0;
                let anchorDeliveredPageMaterialized = false;
                let current = session.step(generation, Number.POSITIVE_INFINITY, 16, viewport, limits);
                for (let iter = 0; iter < 400; iter++) {
                    if (current.publication?.kind === 'page') {
                        const batchPages = current.publication.pages;
                        const materialized = batchPages.filter(({ page }) => !page.isMaterializationPlaceholder);
                        expect(batchPages.length).toBeLessThanOrEqual(limits.maxPlaceholderPages);
                        expect(materialized.length).toBeLessThanOrEqual(limits.maxMaterializedPages);
                        deliveredPages.push(...batchPages.map(({ pageIndex }) => pageIndex));

                        const anchorEntry = batchPages.find(({ pageIndex }) => pageIndex === anchorPageIndex);
                        if (current.progress.didPublishAnchor) {
                            anchorDeliveryBatches++;
                            expect(anchorEntry).toBeDefined();
                            expect(anchorEntry?.page.isMaterializationPlaceholder).toBeFalsy();
                            expect(current.progress.anchorReady).toBe(true);
                            expect(session.getPage(anchorPageIndex)?.pageIndex).toBe(anchorPageIndex);
                            anchorDeliveredPageMaterialized = true;
                        } else if (current.progress.publishedPageCount <= anchorPageIndex) {
                            expect(current.progress.anchorReady).toBe(false);
                            expect(session.getPage(anchorPageIndex)).toBeNull();
                        }
                    }
                    if (current.progress.complete) {
                        break;
                    }
                    current = session.step(generation, Number.POSITIVE_INFINITY, 16, viewport, limits);
                }

                expect(current.progress.complete).toBe(true);
                expect(anchorDeliveryBatches).toBe(1);
                expect(anchorDeliveredPageMaterialized).toBe(true);
                expect(deliveredPages).toEqual(Array.from({ length: pageCount }, (_, index) => index));
                expect(session.getPage(anchorPageIndex)?.pageIndex).toBe(anchorPageIndex);
            } finally {
                fixture.dispose();
            }
        }
    );

    it('reports didPublishAnchor once on continuous edits across anchor, empty steps, and later blocks', () => {
        mockWorkerCanvas();
        const fixture = createExplicitPagesSession(96, {
            flavor: DocumentFlavor.MODERN,
            prefix: 'Modern paragraph ',
        });
        const { session } = fixture;
        try {
            const generation = session.start({ reason: 'edit', anchor: 0, priorityAnchor: 1 });
            let publishedPackets = 0;
            let emptySteps = 0;
            let anchorPackets = 0;
            let current = session.step(generation, 0, 1);
            for (let iter = 0; iter < 500; iter++) {
                if (current.publication == null) {
                    emptySteps++;
                    expect(current.progress.didPublish).toBe(false);
                    expect(current.progress.didPublishAnchor).toBe(false);
                } else {
                    publishedPackets++;
                    if (publishedPackets === 1) {
                        expect(current.progress.didPublishAnchor).toBe(true);
                        anchorPackets++;
                    } else {
                        expect(current.progress.didPublishAnchor).toBe(false);
                    }
                }
                if (current.progress.complete) {
                    break;
                }
                current = session.step(generation, 0, 1);
            }
            expect(current.progress.complete).toBe(true);
            expect(publishedPackets).toBeGreaterThan(1);
            expect(emptySteps).toBeGreaterThan(0);
            expect(anchorPackets).toBe(1);

            // Also verify advance() followed by an empty advance() before collectPublication() emits anchor once.
            const gen2 = session.start({ reason: 'edit', anchor: 0, priorityAnchor: 1 });
            let p = session.advance(gen2, 0, 1);
            for (let i = 0; i < 100 && !p.didPublishAnchor && !p.complete; i++) {
                p = session.advance(gen2, 0, 1);
            }
            expect(p.didPublishAnchor).toBe(true);
            const emptyAdvance = session.advance(gen2, 0, 1);
            expect(emptyAdvance.didPublish).toBe(false);
            const firstCollect = session.collectPublication(gen2);
            expect(firstCollect.publication).not.toBeNull();
            expect(firstCollect.progress.didPublishAnchor).toBe(true);
            const redundantCollect = session.collectPublication(gen2);
            expect(redundantCollect.publication).toBeNull();
            expect(redundantCollect.progress.didPublish).toBe(false);
            expect(redundantCollect.progress.didPublishAnchor).toBe(false);
        } finally {
            fixture.dispose();
        }
    });

    it('keeps previously delivered pages queryable during prefix reconciliation while hiding unshipped pages', () => {
        mockWorkerCanvas();
        const pageCount = 96;
        const fixture = createExplicitPagesSession(pageCount);
        const { session, text } = fixture;
        try {
            const anchorPageIndex = 80;
            const placeholderPageIndex = 70;
            const unshippedPageIndex = 81;
            const priorityAnchor = text.indexOf(`Page ${anchorPageIndex}`);
            const viewport = { startPageIndex: 76, endPageIndex: 80 };
            const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
            // layoutVersion without appliedLayoutVersion enables prefix reconciliation at completion.
            const generation = session.start({
                reason: 'edit',
                anchor: 0,
                priorityAnchor,
                layoutVersion: 'v1',
            });

            let result = session.step(generation, Number.POSITIVE_INFINITY, 16, viewport);
            for (let iter = 0; iter < 400 && !result.progress.didPublishAnchor; iter++) {
                result = session.step(generation, Number.POSITIVE_INFINITY, 16, viewport);
            }
            expect(result.progress.didPublishAnchor).toBe(true);
            expect(result.progress.complete).toBe(false);
            expect(result.progress.publishedPageCount).toBe(anchorPageIndex + 1);

            const placeholderPage = session.getPage(placeholderPageIndex);
            expect(placeholderPage?.pageIndex).toBe(placeholderPageIndex);
            expect(session.getPage(anchorPageIndex)?.pageIndex).toBe(anchorPageIndex);
            expect(session.getPage(unshippedPageIndex)).toBeNull();
            expect(session.resolvePageByOffset(placeholderPage!.page.st)?.pageIndex).toBe(placeholderPageIndex);
            expect(session.resolvePageByOffset(text.indexOf(`Page ${unshippedPageIndex}`))).toBeNull();

            // Advance to completion without shipping 81..95 first (matching runPaginatedBatch), then drain
            // completion prefix replay under 4/64 limits: previously delivered pages 70 & 80 must stay
            // queryable throughout replay while unshipped page 81 stays hidden until delivered.
            let progress = session.advance(generation, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
            for (let iter = 0; iter < 200 && !progress.complete; iter++) {
                progress = session.advance(generation, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
            }
            expect(progress.complete).toBe(true);

            let observedReplayBeforePlaceholder = false;
            for (let iter = 0; iter < 40 && !result.progress.complete; iter++) {
                result = session.collectPublication(generation, viewport, limits);
                if (result.publication?.kind === 'page') {
                    const batchPages = result.publication.pages;
                    const materializedCount = batchPages.filter(({ page }) => !page.isMaterializationPlaceholder).length;
                    expect(batchPages.length).toBeLessThanOrEqual(limits.maxPlaceholderPages);
                    expect(materializedCount).toBeLessThanOrEqual(limits.maxMaterializedPages);
                    if (!result.progress.complete) {
                        const lastIndex = batchPages[batchPages.length - 1]?.pageIndex ?? -1;
                        if (lastIndex < placeholderPageIndex) {
                            observedReplayBeforePlaceholder = true;
                        }
                        expect(session.getPage(placeholderPageIndex)?.pageIndex).toBe(placeholderPageIndex);
                        expect(session.getPage(anchorPageIndex)?.pageIndex).toBe(anchorPageIndex);
                        expect(session.resolvePageByOffset(placeholderPage!.page.st)?.pageIndex).toBe(placeholderPageIndex);
                        expect(session.getPage(unshippedPageIndex)).toBeNull();
                        expect(session.resolvePageByOffset(text.indexOf(`Page ${unshippedPageIndex}`))).toBeNull();
                    }
                }
            }
            expect(result.progress.complete).toBe(true);
            expect(observedReplayBeforePlaceholder).toBe(true);
            expect(session.getPage(unshippedPageIndex)?.pageIndex).toBe(unshippedPageIndex);
            expect(session.getPage(pageCount - 1)?.pageIndex).toBe(pageCount - 1);
        } finally {
            fixture.dispose();
        }
    });

    it('collects consecutive ready batches whenever shouldPublishPaginatedBatch returns true and drains to completion', () => {
        mockWorkerCanvas();
        const pageCount = 96;
        const fixture = createExplicitPagesSession(pageCount);
        const { session } = fixture;
        try {
            const viewport = { startPageIndex: 0, endPageIndex: 4 };
            const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
            const generation = session.start({ reason: 'initial' });
            const delivered: number[] = [];

            let progress = session.advance(generation, Number.POSITIVE_INFINITY, 16);
            expect(progress.complete).toBe(false);
            expect(session.shouldPublishPaginatedBatch(generation, viewport, limits)).toBe(true);

            const batch1 = session.collectPublication(generation, viewport, limits);
            if (batch1.publication?.kind !== 'page') {
                throw new Error('Expected first page batch.');
            }
            expect(batch1.publication.pages.map(({ pageIndex }) => pageIndex)).toEqual([0, 1, 2, 3]);
            expect(batch1.progress.publishedPageCount).toBe(4);
            delivered.push(...batch1.publication.pages.map(({ pageIndex }) => pageIndex));

            // Page 4 is still in the viewport and stable pages 4..14 are ready without further advance().
            expect(session.shouldPublishPaginatedBatch(generation, viewport, limits)).toBe(true);
            const batch2 = session.collectPublication(generation, viewport, limits);
            if (batch2.publication?.kind !== 'page') {
                throw new Error('Expected second consecutive page batch.');
            }
            expect(batch2.publication.pages.map(({ pageIndex }) => pageIndex)).toEqual(
                Array.from({ length: 11 }, (_, i) => i + 4)
            );
            expect(batch2.progress.publishedPageCount).toBe(15);
            delivered.push(...batch2.publication.pages.map(({ pageIndex }) => pageIndex));

            // Once all ready stable pages are drained, readiness flips false and collect returns null.
            expect(session.shouldPublishPaginatedBatch(generation, viewport, limits)).toBe(false);
            const idle = session.collectPublication(generation, viewport, limits);
            expect(idle.publication).toBeNull();
            expect(idle.progress.didPublish).toBe(false);

            // Continue with the documented advance -> collectPublication -> publishBacklog loop through completion.
            let iterations = 0;
            progress = batch2.progress;
            while (!progress.complete && !progress.cancelled) {
                iterations++;
                expect(iterations).toBeLessThan(100);
                while (session.shouldPublishPaginatedBatch(generation, viewport, limits)) {
                    const batch = session.collectPublication(generation, viewport, limits);
                    expect(batch.publication?.kind).toBe('page');
                    if (batch.publication?.kind === 'page') {
                        delivered.push(...batch.publication.pages.map(({ pageIndex }) => pageIndex));
                    }
                    progress = batch.progress;
                    if (progress.complete || progress.cancelled) {
                        break;
                    }
                }
                if (!progress.complete && !progress.cancelled) {
                    progress = session.advance(generation, Number.POSITIVE_INFINITY, 16);
                }
            }
            while (!progress.cancelled && session.shouldPublishPaginatedBatch(generation, viewport, limits)) {
                iterations++;
                expect(iterations).toBeLessThan(100);
                const batch = session.publishBacklog(generation, viewport, limits);
                expect(batch.publication?.kind).toBe('page');
                if (batch.publication?.kind === 'page') {
                    delivered.push(...batch.publication.pages.map(({ pageIndex }) => pageIndex));
                }
                progress = batch.progress;
                if (progress.complete || progress.cancelled) {
                    break;
                }
            }

            expect(progress.complete).toBe(true);
            expect(progress.cancelled).toBe(false);
            expect(session.shouldPublishPaginatedBatch(generation, viewport, limits)).toBe(false);
            expect(delivered).toEqual(Array.from({ length: pageCount }, (_, i) => i));
        } finally {
            fixture.dispose();
        }
    });

    it('preserves pending anchor delivery when advance completes between explicit-limits anchor batches', () => {
        mockWorkerCanvas();
        const pageCount = 96;
        const fixture = createExplicitPagesSession(pageCount);
        const { session, text } = fixture;
        try {
            const anchorPageIndex = 80;
            const priorityAnchor = text.indexOf(`Page ${anchorPageIndex}`);
            const viewport = { startPageIndex: 76, endPageIndex: 80 };
            const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
            const generation = session.start({ anchor: 0, priorityAnchor });

            // Advance until the engine announces the anchor, then collect only the first bounded batch (0..63).
            let p = session.advance(generation, Number.POSITIVE_INFINITY, 16);
            for (let i = 0; i < 40 && !p.didPublishAnchor && !p.complete; i++) {
                p = session.advance(generation, Number.POSITIVE_INFINITY, 16);
            }
            expect(p.didPublishAnchor).toBe(true);

            const batch1 = session.collectPublication(generation, viewport, limits);
            expect(batch1.progress).toMatchObject({
                publishedPageCount: 64,
                didPublishAnchor: false,
                anchorReady: false,
                complete: false,
            });
            expect(session.getPage(anchorPageIndex)).toBeNull();

            // Advance all the way to engine completion before draining the remaining anchor batches.
            for (let i = 0; i < 40 && !p.complete; i++) {
                p = session.advance(generation, Number.POSITIVE_INFINITY, 16);
            }
            expect(p.complete).toBe(true);

            const batch2 = session.collectPublication(generation, viewport, limits);
            expect(batch2.progress).toMatchObject({
                publishedPageCount: 80,
                didPublishAnchor: false,
                anchorReady: false,
                complete: false,
            });
            expect(session.getPage(anchorPageIndex)).toBeNull();

            const batch3 = session.collectPublication(generation, viewport, limits);
            expect(batch3.progress).toMatchObject({
                publishedPageCount: pageCount,
                didPublishAnchor: true,
                anchorReady: true,
                complete: true,
            });
            expect(batch3.publication?.kind).toBe('page');
            if (batch3.publication?.kind === 'page') {
                const anchorEntry = batch3.publication.pages.find(({ pageIndex }) => pageIndex === anchorPageIndex);
                expect(anchorEntry?.page.isMaterializationPlaceholder).toBeFalsy();
            }
            expect(session.getPage(anchorPageIndex)?.pageIndex).toBe(anchorPageIndex);
        } finally {
            fixture.dispose();
        }
    });

    it('discards uncollected NUMPAGES revision 0 progress once revision 1 is computed', () => {
        mockWorkerCanvas();
        const fixture = createExplicitPagesSession(18, {
            defaultHeaderId: 'header',
            headers: {
                header: {
                    headerId: 'header',
                    body: {
                        dataStream: '\u001F9\u001E\r\n',
                        paragraphs: [{
                            paragraphId: 'numbered',
                            startIndex: 3,
                            bullet: { listType: PresetListType.ORDER_LIST, listId: 'list', nestingLevel: 0 },
                        }],
                        customRanges: [{
                            rangeType: CustomRangeType.FIELD,
                            rangeId: 'count',
                            startIndex: 0,
                            endIndex: 2,
                            properties: { fieldType: 'NUMPAGES' },
                        }],
                    },
                },
            },
        });
        const { session } = fixture;
        try {
            const generation = session.start({ reason: 'initial' });
            let progress = session.advance(generation, Number.POSITIVE_INFINITY);
            for (let i = 0; i < 60 && (progress.paginationRevision ?? 0) === 0; i++) {
                progress = session.advance(generation, Number.POSITIVE_INFINITY);
            }
            expect(progress.paginationRevision).toBeGreaterThan(0);

            const collected = session.collectPublication(generation, { startPageIndex: 0, endPageIndex: 2 }, {
                maxMaterializedPages: 4,
                maxPlaceholderPages: 64,
            });
            expect(collected.progress.paginationRevision).toBeGreaterThan(0);
            let current = collected.progress;
            const pageIndexes: number[] = collected.publication?.kind === 'page'
                ? collected.publication.pages.map(({ pageIndex }) => pageIndex)
                : [];
            for (let i = 0; i < 60 && !current.complete; i++) {
                const next = session.step(generation, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, {
                    startPageIndex: 0,
                    endPageIndex: 2,
                }, { maxMaterializedPages: 4, maxPlaceholderPages: 64 });
                expect(next.progress.paginationRevision).toBeGreaterThan(0);
                if (next.publication?.kind === 'page') {
                    pageIndexes.push(...next.publication.pages.map(({ pageIndex }) => pageIndex));
                }
                current = next.progress;
            }
            expect(current.complete).toBe(true);
            expect(pageIndexes).toEqual(Array.from({ length: current.pageCount }, (_, index) => index));
        } finally {
            fixture.dispose();
        }
    });

    it('aligns getPage and resolvePageByOffset with delivered pages across partial delivery, placeholders and resets', () => {
        mockWorkerCanvas();
        const fixture = createConfiguredLayoutSession('A\rB\rC', {
            body: {
                paragraphs: [
                    { startIndex: 1, paragraphId: 'a' },
                    { startIndex: 3, paragraphId: 'b', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: 5, paragraphId: 'c', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const { session } = fixture;
        const singleCharModel = createDocumentModelWithStyle('X', {});
        singleCharModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });

        try {
            const generation = session.start({ reason: 'initial' });
            let computed = session.advance(generation, Number.POSITIVE_INFINITY);
            for (let slice = 0; slice < 10 && !computed.complete; slice++) {
                computed = session.advance(generation, Number.POSITIVE_INFINITY);
            }
            expect(computed.complete).toBe(true);

            // Computed but not yet delivered: neither lookup exposes pages.
            for (const pageIndex of [0, 1, 2]) {
                expect(session.getPage(pageIndex)).toBeNull();
            }
            for (const offset of [0, 1, 2, 3, 4, 5]) {
                expect(session.resolvePageByOffset(offset)).toBeNull();
            }

            // Deliver only page 0 as an offscreen placeholder (viewport at page 2).
            const first = session.collectPublication(
                generation,
                { startPageIndex: 2, endPageIndex: 2 },
                { maxMaterializedPages: 1, maxPlaceholderPages: 1 }
            );
            expect(first.publication?.kind === 'page' && first.publication.pages[0].page.isMaterializationPlaceholder).toBe(true);
            expect(session.getPage(0)?.pageIndex).toBe(0);
            expect(session.getPage(1)).toBeNull();
            expect(session.getPage(2)).toBeNull();
            expect(session.resolvePageByOffset(0)).toMatchObject({ pageIndex: 0, startOffset: 0, endOffset: 1 });
            expect(session.resolvePageByOffset(1)).toMatchObject({ pageIndex: 0, startOffset: 0, endOffset: 1 });
            expect(session.resolvePageByOffset(2)).toBeNull();
            expect(session.resolvePageByOffset(4)).toBeNull();
            expect(session.resolvePageByOffset(-1)).toBeNull();
            expect(session.resolvePageByOffset(Number.NaN)).toBeNull();
            expect(session.resolvePageByOffset(Number.POSITIVE_INFINITY)).toBeNull();
            expect(session.resolvePageByOffset(Number.NEGATIVE_INFINITY)).toBeNull();

            // Drain remaining pages: all 3 pages become queryable by both APIs.
            const rest = session.publishBacklog(
                generation,
                { startPageIndex: 0, endPageIndex: 2 },
                { maxMaterializedPages: 4, maxPlaceholderPages: 4 }
            );
            expect(rest.progress.complete).toBe(true);
            expect(session.getPage(0)?.pageIndex).toBe(0);
            expect(session.getPage(1)?.pageIndex).toBe(1);
            expect(session.getPage(2)?.pageIndex).toBe(2);
            expect(session.resolvePageByOffset(0)).toMatchObject({ pageIndex: 0, startOffset: 0, endOffset: 1 });
            expect(session.resolvePageByOffset(2)).toMatchObject({ pageIndex: 1, startOffset: 2, endOffset: 3 });
            expect(session.resolvePageByOffset(4)).toMatchObject({ pageIndex: 2, startOffset: 4 });
            expect(session.resolvePageByOffset(Number.NaN)).toBeNull();
            expect(session.resolvePageByOffset(Number.POSITIVE_INFINITY)).toBeNull();
            expect(session.resolvePageByOffset(Number.NEGATIVE_INFINITY)).toBeNull();

            // After resetting to a new document and starting before advancing, old pages are no longer queryable.
            session.resetDataModel(singleCharModel);
            expect(session.getPage(0)).toBeNull();
            expect(session.resolvePageByOffset(0)).toBeNull();
            session.start({ reason: 'initial' });
            for (const pageIndex of [0, 1, 2]) {
                expect(session.getPage(pageIndex)).toBeNull();
            }
            for (const offset of [0, 2, 4]) {
                expect(session.resolvePageByOffset(offset)).toBeNull();
            }
        } finally {
            singleCharModel.dispose();
            fixture.dispose();
        }
    });

    it('projects session delivery state from getProgress in paginated and continuous modes', () => {
        mockWorkerCanvas();
        const paginated = createExplicitPagesSession(10);
        const continuous = createExplicitPagesSession(40, {
            flavor: DocumentFlavor.MODERN,
            prefix: 'Modern paragraph ',
        });
        try {
            // Paginated: engine completes all 10 pages, but only 2 are delivered.
            const gen1 = paginated.session.start({ reason: 'initial' });
            let computed = paginated.session.advance(gen1, Number.POSITIVE_INFINITY);
            for (let i = 0; i < 20 && !computed.complete; i++) {
                computed = paginated.session.advance(gen1, Number.POSITIVE_INFINITY);
            }
            expect(computed.complete).toBe(true);
            expect(paginated.session.getProgress()).toMatchObject({
                generation: gen1,
                publishedPageCount: 0,
                publicationRevision: 0,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
            });

            const firstBatch = paginated.session.collectPublication(
                gen1,
                { startPageIndex: 0, endPageIndex: 9 },
                { maxMaterializedPages: 2, maxPlaceholderPages: 2 }
            );
            expect(firstBatch.progress.publishedPageCount).toBe(2);
            expect(paginated.session.getProgress()).toMatchObject({
                generation: gen1,
                publishedPageCount: 2,
                publicationRevision: firstBatch.progress.publicationRevision,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
            });

            let drained = firstBatch;
            for (let i = 0; i < 20 && !drained.progress.complete; i++) {
                drained = paginated.session.publishBacklog(
                    gen1,
                    { startPageIndex: 0, endPageIndex: 9 },
                    { maxMaterializedPages: 4, maxPlaceholderPages: 4 }
                );
            }
            expect(drained.progress.complete).toBe(true);
            expect(paginated.session.getProgress()).toBeNull();

            // Paginated edit: getProgress keeps delivered count & masks anchorReady until anchor ships.
            const anchorPageIndex = 8;
            const gen2 = paginated.session.start({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: paginated.text.indexOf(`Page ${anchorPageIndex}`),
            });
            let editComputed = paginated.session.advance(gen2, Number.POSITIVE_INFINITY, 16);
            for (let i = 0; i < 40 && !editComputed.didPublishAnchor; i++) {
                editComputed = paginated.session.advance(gen2, Number.POSITIVE_INFINITY, 16);
            }
            expect(editComputed.didPublishAnchor).toBe(true);
            expect(paginated.session.getProgress()).toMatchObject({
                generation: gen2,
                publishedPageCount: 0,
                anchorReady: false,
                didPublish: false,
                didPublishAnchor: false,
                complete: false,
            });
            const partialAnchor = paginated.session.collectPublication(
                gen2,
                { startPageIndex: 0, endPageIndex: 9 },
                { maxMaterializedPages: 4, maxPlaceholderPages: 4 }
            );
            expect(partialAnchor.progress.didPublishAnchor).toBe(false);
            expect(paginated.session.getProgress()).toMatchObject({
                generation: gen2,
                publishedPageCount: 4,
                anchorReady: false,
                complete: false,
            });
            paginated.session.cancel(gen2);
            expect(paginated.session.getProgress()).toBeNull();

            // Continuous: tracks monotonic publicationRevision, logical page delivery, and uncollected anchor.
            const cGen = continuous.session.start({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 1,
            });
            let cAdvanced = continuous.session.advance(cGen, 0, 1);
            for (let i = 0; i < 20 && !cAdvanced.didPublishAnchor; i++) {
                cAdvanced = continuous.session.advance(cGen, 0, 1);
            }
            expect(cAdvanced.didPublishAnchor).toBe(true);
            expect(continuous.session.getProgress()).toMatchObject({
                generation: cGen,
                publicationRevision: 0,
                publishedPageCount: 0,
                anchorReady: false,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
            });

            const cFirst = continuous.session.collectPublication(cGen);
            expect(cFirst.progress.didPublishAnchor).toBe(true);
            expect(cFirst.progress.publicationRevision).toBeGreaterThan(0);
            expect(continuous.session.getProgress()).toMatchObject({
                generation: cGen,
                publicationRevision: cFirst.progress.publicationRevision,
                publishedPageCount: 1,
                anchorReady: true,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
            });

            let cEnd = cAdvanced;
            for (let i = 0; i < 200 && !cEnd.complete; i++) {
                cEnd = continuous.session.advance(cGen, Number.POSITIVE_INFINITY);
            }
            expect(cEnd.complete).toBe(true);
            expect(continuous.session.getProgress()).toMatchObject({
                generation: cGen,
                publicationRevision: cFirst.progress.publicationRevision,
                publishedPageCount: 1,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
            });

            const cFinal = continuous.session.collectPublication(cGen);
            expect(cFinal.progress.complete).toBe(true);
            expect(cFinal.progress.publicationRevision).toBeGreaterThan(cFirst.progress.publicationRevision);
            expect(continuous.session.getProgress()).toBeNull();
        } finally {
            paginated.dispose();
            continuous.dispose();
        }
    });

    it('delivers completed anchor batches by business boundary without 1-page degradation or unbounded spikes', () => {
        mockWorkerCanvas();
        const pageCount = 12;
        const fixture = createExplicitPagesSession(pageCount);
        const { session, dataModel, injector } = fixture;
        const localeService = injector.get(LocaleService);
        const mainModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const mainSkeleton = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);

        const summarizePages = (pages: IDocumentSkeletonPage[]) => pages.map((page) => {
            let text = '';
            for (const section of page.sections) {
                for (const column of section.columns) {
                    for (const line of column.lines) {
                        for (const divide of line.divides) {
                            for (const glyph of divide.glyphGroup) {
                                text += glyph.content;
                            }
                        }
                    }
                }
            }
            return { text, st: page.st, ed: page.ed };
        });

        const insertAt = (model: DocumentDataModel, index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            model.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        };

        const drainToMain = (
            generation: number,
            viewport: { startPageIndex: number; endPageIndex: number },
            main: DocumentSkeleton
        ) => {
            const packets: Array<ReturnType<DocumentLayoutSession['step']>> = [];
            let current = session.step(generation, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, viewport);
            for (let i = 0; i < 40; i++) {
                packets.push(current);
                if (current.publication != null) {
                    main.applyLayoutPublication(structuredClone(current.publication), current.progress, viewport);
                }
                if (current.progress.complete) {
                    break;
                }
                current = session.publishBacklog(generation, viewport);
            }
            return packets;
        };

        const coldFixture = createExplicitPagesSession(96);
        const collapsedFixture = createConfiguredLayoutSession('Heading\rHidden body\rVisible body\rTail page', {
            body: {
                paragraphs: [
                    { startIndex: 7, paragraphId: 'h', paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 }, headingCollapsed: true },
                    { startIndex: 19, paragraphId: 'hidden' },
                    { startIndex: 32, paragraphId: 'v', paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1, pageBreakBefore: BooleanNumber.TRUE } },
                    { startIndex: 42, paragraphId: 't', paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const expectedModels: DocumentDataModel[] = [];
        const expectedSkeletons: DocumentSkeleton[] = [];
        const allViewport = { startPageIndex: 0, endPageIndex: pageCount - 1 };

        try {
            // Establish acknowledged baseline v1 on both Worker and Main.
            mainSkeleton.beginExternalLayout({ reason: 'initial' });
            const v1Gen = session.start({ reason: 'initial', layoutVersion: 'v1' });
            let v1Step = session.step(v1Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, allViewport);
            for (let i = 0; i < 20; i++) {
                if (v1Step.publication != null) {
                    mainSkeleton.applyLayoutPublication(structuredClone(v1Step.publication), v1Step.progress, allViewport);
                }
                if (v1Step.progress.complete) {
                    break;
                }
                v1Step = session.publishBacklog(v1Gen, allViewport);
            }
            expect(v1Step.progress.complete).toBe(true);

            // Scenario A: dropped Gen 2 edits page 2; Gen 3 edits page 2 with protectedPageRange 0..2 & omitted limits.
            // Anchor packet must deliver exactly [0, 1, 2] (not 1-page degradation, not bundling page 3 / tail reuse).
            const p2Offset = dataModel.getBody()!.dataStream.indexOf('Page 2');
            insertAt(dataModel, p2Offset, 'A');
            session.resetDataModel(dataModel);
            const droppedGen2 = session.start({
                reason: 'edit',
                anchor: p2Offset,
                priorityAnchor: p2Offset,
                invalidation: { oldStart: p2Offset, oldEnd: p2Offset, newEnd: p2Offset + 1 },
                acknowledgedLayoutVersion: 'v1',
                appliedLayoutVersion: 'v1',
                layoutVersion: 'v2',
            });
            let g2 = session.step(droppedGen2, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, allViewport);
            for (let i = 0; i < 20 && !g2.progress.complete; i++) {
                g2 = session.publishBacklog(droppedGen2, allViewport);
            }
            expect(g2.progress.complete).toBe(true);

            insertAt(dataModel, p2Offset, 'B');
            insertAt(mainModel, p2Offset, 'A');
            insertAt(mainModel, p2Offset, 'B');
            session.resetDataModel(dataModel);
            mainSkeleton.getViewModel().reset(mainModel);
            mainSkeleton.beginExternalLayout({
                reason: 'edit',
                protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 2 },
            });
            const gen3 = session.start({
                reason: 'edit',
                anchor: p2Offset,
                priorityAnchor: p2Offset,
                invalidation: { oldStart: p2Offset, oldEnd: p2Offset, newEnd: p2Offset + 1 },
                acknowledgedLayoutVersion: 'v1',
                appliedLayoutVersion: 'v1',
                layoutVersion: 'v3',
                protectedPageRange: { startPageIndex: 0, endPageIndex: 2 },
            });
            const g3Packets = drainToMain(gen3, allViewport, mainSkeleton);
            expect(g3Packets[0].progress).toMatchObject({
                publishedPageCount: 3,
                didPublishAnchor: true,
                anchorReady: true,
                complete: false,
            });
            expect(g3Packets[0].publication?.kind).toBe('page');
            if (g3Packets[0].publication?.kind === 'page') {
                expect(g3Packets[0].publication.pages.map(({ pageIndex }) => pageIndex)).toEqual([0, 1, 2]);
            }
            expect(g3Packets[g3Packets.length - 1].progress.complete).toBe(true);

            const expectedV3Model = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
            const expectedV3Skeleton = DocumentSkeleton.create(new DocumentViewModel(expectedV3Model), localeService);
            expectedModels.push(expectedV3Model);
            expectedSkeletons.push(expectedV3Skeleton);
            expectedV3Skeleton.calculate();
            expect(summarizePages(mainSkeleton.getSkeletonData()!.pages)).toEqual(
                summarizePages(expectedV3Skeleton.getSkeletonData()!.pages)
            );

            // Scenario B: dropped Gen 4 edits page 0; Gen 5 edits page 5 (no protected range, omitted limits).
            // Anchor packet must deliver [0, 5] + reuse [1..4] and stop cleanly at page 5 before tail [6..11].
            const p0Offset = 0;
            insertAt(dataModel, p0Offset, 'C');
            session.resetDataModel(dataModel);
            const droppedGen4 = session.start({
                reason: 'edit',
                anchor: p0Offset,
                priorityAnchor: p0Offset,
                invalidation: { oldStart: p0Offset, oldEnd: p0Offset, newEnd: p0Offset + 1 },
                acknowledgedLayoutVersion: 'v3',
                appliedLayoutVersion: 'v3',
                layoutVersion: 'v4',
            });
            let g4 = session.step(droppedGen4, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, allViewport);
            for (let i = 0; i < 20 && !g4.progress.complete; i++) {
                g4 = session.publishBacklog(droppedGen4, allViewport);
            }
            expect(g4.progress.complete).toBe(true);

            const p5Offset = dataModel.getBody()!.dataStream.indexOf('Page 5');
            insertAt(dataModel, p5Offset, 'D');
            insertAt(mainModel, p0Offset, 'C');
            insertAt(mainModel, p5Offset, 'D');
            session.resetDataModel(dataModel);
            mainSkeleton.getViewModel().reset(mainModel);
            mainSkeleton.beginExternalLayout({ reason: 'edit' });
            const gen5 = session.start({
                reason: 'edit',
                anchor: p5Offset,
                priorityAnchor: p5Offset,
                invalidation: { oldStart: p5Offset, oldEnd: p5Offset, newEnd: p5Offset + 1 },
                acknowledgedLayoutVersion: 'v3',
                appliedLayoutVersion: 'v3',
                layoutVersion: 'v5',
            });
            const g5Packets = drainToMain(gen5, allViewport, mainSkeleton);
            expect(g5Packets[0].progress).toMatchObject({
                publishedPageCount: 6,
                didPublishAnchor: true,
                anchorReady: true,
                complete: false,
            });
            expect(g5Packets[0].publication?.kind).toBe('page');
            if (g5Packets[0].publication?.kind === 'page') {
                expect(g5Packets[0].publication.pages.map(({ pageIndex }) => pageIndex)).toEqual([0, 5]);
                expect(g5Packets[0].publication.reusedPages).toEqual([{ start: 1, end: 5, offsetDelta: 1 }]);
            }
            expect(g5Packets[g5Packets.length - 1].progress.complete).toBe(true);

            const expectedV5Model = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
            const expectedV5Skeleton = DocumentSkeleton.create(new DocumentViewModel(expectedV5Model), localeService);
            expectedModels.push(expectedV5Model);
            expectedSkeletons.push(expectedV5Skeleton);
            expectedV5Skeleton.calculate();
            expect(summarizePages(mainSkeleton.getSkeletonData()!.pages)).toEqual(
                summarizePages(expectedV5Skeleton.getSkeletonData()!.pages)
            );

            // Scenario C: 96-page completed edit with omitted limits stays bounded to 4 pages/packet (no unbounded spike).
            const coldAnchorOffset = coldFixture.text.indexOf('Page 80');
            const coldGen = coldFixture.session.start({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: coldAnchorOffset,
            });
            let coldProgress = coldFixture.session.advance(coldGen, Number.POSITIVE_INFINITY);
            for (let i = 0; i < 40 && !coldProgress.complete; i++) {
                coldProgress = coldFixture.session.advance(coldGen, Number.POSITIVE_INFINITY);
            }
            expect(coldProgress.complete).toBe(true);
            let maxColdBatchPages = 0;
            let anchorEndCount = -1;
            let coldStep = coldFixture.session.collectPublication(coldGen, { startPageIndex: 76, endPageIndex: 80 });
            for (let i = 0; i < 60; i++) {
                if (coldStep.publication?.kind === 'page') {
                    maxColdBatchPages = Math.max(maxColdBatchPages, coldStep.publication.pages.length);
                }
                if (coldStep.progress.didPublishAnchor) {
                    anchorEndCount = coldStep.progress.publishedPageCount;
                }
                if (coldStep.progress.complete) {
                    break;
                }
                coldStep = coldFixture.session.publishBacklog(coldGen, { startPageIndex: 76, endPageIndex: 80 });
            }
            expect(coldStep.progress.complete).toBe(true);
            expect(maxColdBatchPages).toBeLessThanOrEqual(4);
            expect(anchorEndCount).toBe(81);

            // Scenario D: collapsed-heading hidden priorityAnchor resolves to page 0 instead of falling back to last page.
            const hiddenOffset = collapsedFixture.dataModel.getBody()!.dataStream.indexOf('Hidden') + 2;
            const collapsedGen = collapsedFixture.session.start({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: hiddenOffset,
            });
            let collapsedProgress = collapsedFixture.session.advance(collapsedGen, Number.POSITIVE_INFINITY);
            for (let i = 0; i < 20 && !collapsedProgress.complete; i++) {
                collapsedProgress = collapsedFixture.session.advance(collapsedGen, Number.POSITIVE_INFINITY);
            }
            expect(collapsedProgress.complete).toBe(true);
            const collapsedFirst = collapsedFixture.session.collectPublication(collapsedGen);
            expect(collapsedFirst.progress).toMatchObject({
                publishedPageCount: 1,
                didPublishAnchor: true,
                complete: false,
            });
        } finally {
            for (const skeleton of expectedSkeletons) {
                skeleton.dispose();
            }
            for (const model of expectedModels) {
                model.dispose();
            }
            collapsedFixture.dispose();
            coldFixture.dispose();
            mainSkeleton.dispose();
            mainModel.dispose();
            fixture.dispose();
        }
    });

    it.each([
        [false, false],
        [true, true],
    ])('bounds interrupted edit cursors to the contiguous prefix delivered to Main (layoutVersion: %s, cancel: %s)', (useLayoutVersion, cancelBeforeSecondEdit) => {
        mockWorkerCanvas();
        const pageCount = 96;
        const fixture = createExplicitPagesSession(pageCount);
        const { session, dataModel, injector } = fixture;
        const localeService = injector.get(LocaleService);
        const mainModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const mainSkeleton = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
        const expectedModels: DocumentDataModel[] = [];
        const expectedSkeletons: DocumentSkeleton[] = [];
        const viewport = { startPageIndex: 76, endPageIndex: 80 };
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };

        const insertAt = (model: DocumentDataModel, index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            model.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        };

        try {
            // Edit 1 on page 80 with explicit 4/64 limits delivers only pages 0..63 to Main.
            const p80Offset = dataModel.getBody()!.dataStream.indexOf('Page 80');
            insertAt(dataModel, p80Offset, 'A');
            insertAt(mainModel, p80Offset, 'A');
            session.resetDataModel(dataModel);
            mainSkeleton.getViewModel().reset(mainModel);
            mainSkeleton.beginExternalLayout({ reason: 'edit' });

            const gen1 = session.start({
                reason: 'edit',
                anchor: p80Offset,
                priorityAnchor: p80Offset,
                invalidation: { oldStart: p80Offset, oldEnd: p80Offset, newEnd: p80Offset + 1 },
                ...(useLayoutVersion ? { layoutVersion: 'v1' } : {}),
            });
            let firstPacket = session.step(gen1, Number.POSITIVE_INFINITY, 16, viewport, limits);
            for (let i = 0; i < 400 && firstPacket.publication == null; i++) {
                firstPacket = session.step(gen1, Number.POSITIVE_INFINITY, 16, viewport, limits);
            }
            expect(firstPacket.publication?.kind).toBe('page');
            expect(firstPacket.progress).toMatchObject({
                publishedPageCount: 64,
                didPublishAnchor: false,
                complete: false,
            });
            mainSkeleton.applyLayoutPublication(structuredClone(firstPacket.publication!), firstPacket.progress, viewport);
            expect(mainSkeleton.getSkeletonData()!.pages).toHaveLength(64);

            if (cancelBeforeSecondEdit) {
                session.cancel(gen1);
            }

            // Edit 2 on page 70 before Edit 1's backlog drains must fill 64..69 before page 70.
            const p70Offset = dataModel.getBody()!.dataStream.indexOf('Page 70');
            const p69Offset = dataModel.getBody()!.dataStream.indexOf('Page 69');
            insertAt(dataModel, p70Offset, 'B');
            insertAt(mainModel, p70Offset, 'B');
            session.resetDataModel(dataModel);
            mainSkeleton.getViewModel().reset(mainModel);
            mainSkeleton.beginExternalLayout({ reason: 'edit' });

            const gen2 = session.start({
                reason: 'edit',
                anchor: p70Offset,
                priorityAnchor: p70Offset,
                invalidation: { oldStart: p70Offset, oldEnd: p70Offset, newEnd: p70Offset + 1 },
                ...(useLayoutVersion ? { layoutVersion: 'v2' } : {}),
            });
            expect(session.getProgress()?.publishedPageCount).toBe(64);
            expect(session.getPage(69)).toBeNull();
            expect(session.resolvePageByOffset(p69Offset)).toBeNull();

            // Collecting before page 70 is computed must not emit pages or leak the engine's retained count (70).
            const preAnchor = session.collectPublication(gen2, viewport);
            expect(preAnchor.publication).toBeNull();
            expect(preAnchor.progress).toMatchObject({
                publishedPageCount: 64,
                didPublish: false,
                didPublishAnchor: false,
                anchorReady: false,
            });

            let secondPacket = session.step(gen2, Number.POSITIVE_INFINITY, 16, viewport);
            for (let i = 0; i < 400 && secondPacket.publication == null; i++) {
                secondPacket = session.step(gen2, Number.POSITIVE_INFINITY, 16, viewport);
            }
            expect(secondPacket.publication?.kind).toBe('page');
            if (secondPacket.publication?.kind === 'page') {
                expect(secondPacket.publication.pages.map(({ pageIndex }) => pageIndex)).toEqual([64, 65, 66, 67, 68, 69, 70]);
            }
            expect(() =>
                mainSkeleton.applyLayoutPublication(structuredClone(secondPacket.publication!), secondPacket.progress, viewport)
            ).not.toThrow();
            expect(mainSkeleton.getSkeletonData()!.pages.slice(0, 71).every((page) => page != null)).toBe(true);

            let current = secondPacket;
            for (let i = 0; i < 400 && !current.progress.complete; i++) {
                current = session.step(gen2, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, viewport, limits);
                if (current.publication != null) {
                    mainSkeleton.applyLayoutPublication(structuredClone(current.publication), current.progress, viewport);
                }
            }
            expect(current.progress.complete).toBe(true);
            expect(mainSkeleton.getSkeletonData()!.pages).toHaveLength(pageCount);
            expect(mainSkeleton.getSkeletonData()!.pages.every((page) => page != null)).toBe(true);

            const expectedModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
            const expectedSkeleton = DocumentSkeleton.create(new DocumentViewModel(expectedModel), localeService);
            expectedModels.push(expectedModel);
            expectedSkeletons.push(expectedSkeleton);
            expectedSkeleton.calculate();
            expect(mainSkeleton.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))).toEqual(
                expectedSkeleton.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))
            );

            // Neighboring valid case: once all 96 pages are delivered, an edit on page 80 starts at 80 without re-sending 0..79.
            const p80After = dataModel.getBody()!.dataStream.indexOf('Page 80');
            insertAt(dataModel, p80After, 'C');
            insertAt(mainModel, p80After, 'C');
            session.resetDataModel(dataModel);
            mainSkeleton.getViewModel().reset(mainModel);
            mainSkeleton.beginExternalLayout({ reason: 'edit' });
            const gen3 = session.start({
                reason: 'edit',
                anchor: p80After,
                priorityAnchor: p80After,
                invalidation: { oldStart: p80After, oldEnd: p80After, newEnd: p80After + 1 },
                ...(useLayoutVersion
                    ? {
                        acknowledgedLayoutVersion: 'v2',
                        appliedLayoutVersion: 'v2',
                        layoutVersion: 'v3',
                    }
                    : {}),
            });
            expect(session.getProgress()?.publishedPageCount).toBe(80);
            let thirdPacket = session.step(gen3, Number.POSITIVE_INFINITY, 16, viewport);
            for (let i = 0; i < 400 && thirdPacket.publication == null; i++) {
                thirdPacket = session.step(gen3, Number.POSITIVE_INFINITY, 16, viewport);
            }
            expect(thirdPacket.publication?.kind).toBe('page');
            if (thirdPacket.publication?.kind === 'page') {
                expect(thirdPacket.publication.pages[0]?.pageIndex).toBe(80);
            }
        } finally {
            for (const skeleton of expectedSkeletons) {
                skeleton.dispose();
            }
            for (const model of expectedModels) {
                model.dispose();
            }
            mainSkeleton.dispose();
            mainModel.dispose();
            fixture.dispose();
        }
    });

    it('prevents missing pages and stale baselines across engine-completed, pre-collection cancelled, and dropped expanding generations', () => {
        mockWorkerCanvas();
        const insertAt = (model: DocumentDataModel, index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            model.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        };
        const readPageText = (page: IDocumentSkeletonPage): string => {
            let text = '';
            for (const section of page.sections) {
                for (const column of section.columns) {
                    for (const line of column.lines) {
                        for (const divide of line.divides) {
                            for (const glyph of divide.glyphGroup) {
                                text += glyph.content;
                            }
                        }
                    }
                }
            }
            return text;
        };

        // Case 1: v1 completes in the engine on page 50, delivers only 50..63, then v2 edits page 70 against v0.
        // Main must receive 64..70 without holes and reconcile 50..63 into v2 so a later v3 reuse keeps v1's edit.
        const baselineFixture = createExplicitPagesSession(96);
        const preCancelFixture = createExplicitPagesSession(96);
        const expandFixture = createExplicitPagesSession(4);
        const baseLocale = baselineFixture.injector.get(LocaleService);
        const baseMainModel = new DocumentDataModel(structuredClone(baselineFixture.dataModel.getSnapshot()));
        const baseMain = DocumentSkeleton.create(new DocumentViewModel(baseMainModel), baseLocale);
        const preCancelMainModel = new DocumentDataModel(structuredClone(preCancelFixture.dataModel.getSnapshot()));
        const preCancelMain = DocumentSkeleton.create(new DocumentViewModel(preCancelMainModel), preCancelFixture.injector.get(LocaleService));
        const expandMainModel = new DocumentDataModel(structuredClone(expandFixture.dataModel.getSnapshot()));
        const expandMain = DocumentSkeleton.create(new DocumentViewModel(expandMainModel), expandFixture.injector.get(LocaleService));
        const all96 = { startPageIndex: 0, endPageIndex: 95 };
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 14 };

        try {
            // Establish v0 on both Worker and Main.
            baseMain.beginExternalLayout({ reason: 'initial' });
            const v0Gen = baselineFixture.session.start({ reason: 'initial', layoutVersion: 'v0' });
            let step = baselineFixture.session.step(v0Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, all96);
            for (let i = 0; i < 60; i++) {
                if (step.publication != null) {
                    baseMain.applyLayoutPublication(structuredClone(step.publication), step.progress, all96);
                }
                if (step.progress.complete) {
                    break;
                }
                step = baselineFixture.session.publishBacklog(v0Gen, all96);
            }
            expect(baseMain.getAppliedPaginatedLayoutVersion()).toBe('v0');

            // v1 edits page 50, completes inside the engine, and delivers only 50..66 before being interrupted
            // (protected pages 64..95 prevent tail reuse from draining all remaining pages in one batch).
            const p50 = baselineFixture.dataModel.getBody()!.dataStream.indexOf('Page 50');
            insertAt(baselineFixture.dataModel, p50, 'X');
            insertAt(baseMainModel, p50, 'X');
            baselineFixture.session.resetDataModel(baselineFixture.dataModel);
            baseMain.getViewModel().reset(baseMainModel);
            baseMain.beginExternalLayout({ reason: 'edit' });
            const v1Gen = baselineFixture.session.start({
                reason: 'edit',
                anchor: p50,
                priorityAnchor: p50,
                invalidation: { oldStart: p50, oldEnd: p50, newEnd: p50 + 1 },
                acknowledgedLayoutVersion: 'v0',
                appliedLayoutVersion: 'v0',
                layoutVersion: 'v1',
                protectedPageRange: { startPageIndex: 64, endPageIndex: 95 },
            });
            let v1Progress = baselineFixture.session.advance(v1Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
            for (let i = 0; i < 40 && !v1Progress.complete; i++) {
                v1Progress = baselineFixture.session.advance(v1Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
            }
            expect(v1Progress.complete).toBe(true);
            const v1Partial = baselineFixture.session.collectPublication(v1Gen, { startPageIndex: 50, endPageIndex: 50 }, limits);
            expect(v1Partial.progress.complete).toBe(false);
            expect(v1Partial.progress.publishedPageCount).toBe(67);
            baseMain.applyLayoutPublication(structuredClone(v1Partial.publication!), v1Partial.progress, { startPageIndex: 50, endPageIndex: 50 });

            // v2 edits page 70 while Main's last acknowledged complete version is still v0.
            const p70 = baselineFixture.dataModel.getBody()!.dataStream.indexOf('Page 70');
            insertAt(baselineFixture.dataModel, p70, 'Y');
            insertAt(baseMainModel, p70, 'Y');
            baselineFixture.session.resetDataModel(baselineFixture.dataModel);
            baseMain.getViewModel().reset(baseMainModel);
            baseMain.beginExternalLayout({ reason: 'edit' });
            const v2Gen = baselineFixture.session.start({
                reason: 'edit',
                anchor: p70,
                priorityAnchor: p70,
                invalidation: { oldStart: p70, oldEnd: p70, newEnd: p70 + 1 },
                acknowledgedLayoutVersion: 'v0',
                appliedLayoutVersion: 'v0',
                layoutVersion: 'v2',
            });
            expect(baselineFixture.session.getProgress()?.publishedPageCount).toBe(67);
            let v2Step = baselineFixture.session.step(v2Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, all96);
            for (let i = 0; i < 80; i++) {
                if (v2Step.publication != null) {
                    baseMain.applyLayoutPublication(structuredClone(v2Step.publication), v2Step.progress, all96);
                }
                if (v2Step.progress.complete) {
                    break;
                }
                v2Step = baselineFixture.session.publishBacklog(v2Gen, all96);
            }
            expect(v2Step.progress.complete).toBe(true);
            expect(baseMain.getAppliedPaginatedLayoutVersion()).toBe('v2');
            expect(readPageText(baseMain.getSkeletonData()!.pages[50])).toContain('XPage 50');

            // Verify v2's stored baseline on Main retains XPage 50 when a subsequent edit reuses page 50.
            const p80 = baselineFixture.dataModel.getBody()!.dataStream.indexOf('Page 80');
            insertAt(baselineFixture.dataModel, p80, 'Z');
            insertAt(baseMainModel, p80, 'Z');
            baselineFixture.session.resetDataModel(baselineFixture.dataModel);
            baseMain.getViewModel().reset(baseMainModel);
            baseMain.beginExternalLayout({ reason: 'edit' });
            const v3Gen = baselineFixture.session.start({
                reason: 'edit',
                anchor: p80,
                priorityAnchor: p80,
                invalidation: { oldStart: p80, oldEnd: p80, newEnd: p80 + 1 },
                acknowledgedLayoutVersion: 'v2',
                appliedLayoutVersion: 'v2',
                layoutVersion: 'v3',
            });
            let v3Step = baselineFixture.session.step(v3Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, all96);
            for (let i = 0; i < 80; i++) {
                if (v3Step.publication != null) {
                    baseMain.applyLayoutPublication(structuredClone(v3Step.publication), v3Step.progress, all96);
                }
                if (v3Step.progress.complete) {
                    break;
                }
                v3Step = baselineFixture.session.publishBacklog(v3Gen, all96);
            }
            expect(v3Step.progress.complete).toBe(true);
            expect(readPageText(baseMain.getSkeletonData()!.pages[50])).toContain('XPage 50');

            // Case 2: gen1 advances past page 80 and cancels before any collection; gen2 on page 70 starts at page 0.
            const preP80 = preCancelFixture.dataModel.getBody()!.dataStream.indexOf('Page 80');
            const preGen1 = preCancelFixture.session.start({ reason: 'edit', anchor: 0, priorityAnchor: preP80 });
            let preProg = preCancelFixture.session.advance(preGen1, Number.POSITIVE_INFINITY, 16);
            for (let i = 0; i < 400 && !preProg.didPublishAnchor; i++) {
                preProg = preCancelFixture.session.advance(preGen1, Number.POSITIVE_INFINITY, 16);
            }
            expect(preProg.didPublishAnchor).toBe(true);
            preCancelFixture.session.cancel(preGen1);

            const preP70 = preCancelFixture.dataModel.getBody()!.dataStream.indexOf('Page 70');
            insertAt(preCancelFixture.dataModel, preP70, 'Q');
            insertAt(preCancelMainModel, preP70, 'Q');
            preCancelFixture.session.resetDataModel(preCancelFixture.dataModel);
            preCancelMain.getViewModel().reset(preCancelMainModel);
            preCancelMain.beginExternalLayout({ reason: 'edit' });
            const preGen2 = preCancelFixture.session.start({
                reason: 'edit',
                anchor: preP70,
                priorityAnchor: preP70,
                invalidation: { oldStart: preP70, oldEnd: preP70, newEnd: preP70 + 1 },
            });
            expect(preCancelFixture.session.getProgress()?.publishedPageCount).toBe(0);
            let prePacket = preCancelFixture.session.step(preGen2, Number.POSITIVE_INFINITY, 16, { startPageIndex: 68, endPageIndex: 72 });
            for (let i = 0; i < 400 && prePacket.publication == null; i++) {
                prePacket = preCancelFixture.session.step(preGen2, Number.POSITIVE_INFINITY, 16, { startPageIndex: 68, endPageIndex: 72 });
            }
            expect(prePacket.publication?.kind).toBe('page');
            if (prePacket.publication?.kind === 'page') {
                expect(prePacket.publication.pages[0]?.pageIndex).toBe(0);
                expect(prePacket.publication.pages[prePacket.publication.pages.length - 1]?.pageIndex).toBe(70);
            }
            expect(() =>
                preCancelMain.applyLayoutPublication(structuredClone(prePacket.publication!), prePacket.progress, { startPageIndex: 68, endPageIndex: 72 })
            ).not.toThrow();

            // Case 3: v0 (4 pages) acknowledged, v1 expands to 12 pages and is dropped by Main, v2 edits page 7.
            const expandViewport = { startPageIndex: 0, endPageIndex: 3 };
            expandMain.beginExternalLayout({ reason: 'initial' });
            const expV0 = expandFixture.session.start({ reason: 'initial', layoutVersion: 'v0' });
            let expV0Step = expandFixture.session.step(expV0, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, expandViewport);
            for (let i = 0; i < 10; i++) {
                if (expV0Step.publication != null) {
                    expandMain.applyLayoutPublication(structuredClone(expV0Step.publication), expV0Step.progress, expandViewport);
                }
                if (expV0Step.progress.complete) {
                    break;
                }
                expV0Step = expandFixture.session.publishBacklog(expV0, expandViewport);
            }
            expect(expandMain.getSkeletonData()!.pages).toHaveLength(4);
            expect(expandMain.getAppliedPaginatedLayoutVersion()).toBe('v0');

            // Grow document from 4 pages to 12 explicit pages on Worker and complete v1 without applying on Main.
            const expanded12 = createExplicitPagesSession(12);
            try {
                const expandedSnap = structuredClone(expanded12.dataModel.getSnapshot());
                const workerExpandedModel = new DocumentDataModel(expandedSnap);
                const mainExpandedModel = new DocumentDataModel(structuredClone(expandedSnap));
                try {
                    expandFixture.session.resetDataModel(workerExpandedModel);
                    const droppedV1 = expandFixture.session.start({
                        reason: 'edit',
                        anchor: 0,
                        priorityAnchor: 0,
                        acknowledgedLayoutVersion: 'v0',
                        appliedLayoutVersion: 'v0',
                        layoutVersion: 'v1',
                    });
                    let dStep = expandFixture.session.step(droppedV1, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, expandViewport);
                    for (let i = 0; i < 20 && !dStep.progress.complete; i++) {
                        dStep = expandFixture.session.publishBacklog(droppedV1, expandViewport);
                    }
                    expect(dStep.progress.complete).toBe(true);
                    expect(dStep.progress.pageCount).toBe(12);

                    // Now edit page 7 while Main still only has v0 (4 pages).
                    const p7 = workerExpandedModel.getBody()!.dataStream.indexOf('Page 7');
                    insertAt(workerExpandedModel, p7, 'E');
                    insertAt(mainExpandedModel, p7, 'E');
                    expandFixture.session.resetDataModel(workerExpandedModel);
                    expandMain.getViewModel().reset(mainExpandedModel);
                    expandMain.beginExternalLayout({ reason: 'edit' });
                    const expV2 = expandFixture.session.start({
                        reason: 'edit',
                        anchor: p7,
                        priorityAnchor: p7,
                        invalidation: { oldStart: p7, oldEnd: p7, newEnd: p7 + 1 },
                        acknowledgedLayoutVersion: 'v0',
                        appliedLayoutVersion: 'v0',
                        layoutVersion: 'v2',
                    });
                    expect(expandFixture.session.getProgress()?.publishedPageCount).toBe(4);
                    let expV2Step = expandFixture.session.step(expV2, Number.POSITIVE_INFINITY, 1, { startPageIndex: 6, endPageIndex: 8 });
                    for (let i = 0; i < 40 && expV2Step.publication == null; i++) {
                        expV2Step = expandFixture.session.step(expV2, Number.POSITIVE_INFINITY, 1, { startPageIndex: 6, endPageIndex: 8 });
                    }
                    expect(expV2Step.publication?.kind).toBe('page');
                    expect(() =>
                        expandMain.applyLayoutPublication(structuredClone(expV2Step.publication!), expV2Step.progress, { startPageIndex: 6, endPageIndex: 8 })
                    ).not.toThrow();
                    expect(expandMain.getSkeletonData()!.pages.slice(0, expV2Step.progress.publishedPageCount).every((page) => page != null)).toBe(true);
                } finally {
                    mainExpandedModel.dispose();
                    workerExpandedModel.dispose();
                }
            } finally {
                expanded12.dispose();
            }
        } finally {
            expandMain.dispose();
            expandMainModel.dispose();
            preCancelMain.dispose();
            preCancelMainModel.dispose();
            baseMain.dispose();
            baseMainModel.dispose();
            expandFixture.dispose();
            preCancelFixture.dispose();
            baselineFixture.dispose();
        }
    });

    it('preserves the last delivered publication revision on empty paginated and continuous collections', () => {
        mockWorkerCanvas();
        const paginated = createExplicitPagesSession(96);
        const continuous = createExplicitPagesSession(40, { flavor: DocumentFlavor.MODERN });
        try {
            const p80 = paginated.text.indexOf('Page 80');
            const viewport = { startPageIndex: 76, endPageIndex: 80 };
            const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
            const gen = paginated.session.start({ reason: 'edit', anchor: 0, priorityAnchor: p80 });
            let progress = paginated.session.advance(gen, Number.POSITIVE_INFINITY, 1);
            for (let i = 0; i < 400 && !progress.didPublishAnchor; i++) {
                progress = paginated.session.advance(gen, Number.POSITIVE_INFINITY, 1);
            }
            expect(progress.didPublishAnchor).toBe(true);
            expect(progress.complete).toBe(false);

            const results = [
                paginated.session.collectPublication(gen, viewport, limits),
                paginated.session.collectPublication(gen, viewport, limits),
                paginated.session.collectPublication(gen, viewport, limits),
                paginated.session.collectPublication(gen, viewport, limits),
            ];
            expect(results.map((result) => (result.publication?.kind === 'page' ? result.publication.pages.length : 0))).toEqual([64, 16, 1, 0]);
            expect(results.map((result) => result.progress.publicationRevision)).toEqual([1, 2, 3, 3]);
            expect(results[3].publication).toBeNull();
            expect(results[3].progress.publishedPageCount).toBe(81);
            expect(paginated.session.getProgress()?.publicationRevision).toBe(3);

            // Continuous empty collection preserves last delivered revision without moving backwards.
            const cGen = continuous.session.start({ reason: 'edit', anchor: 0, priorityAnchor: 1 });
            let cProg = continuous.session.advance(cGen, 0, 1);
            for (let i = 0; i < 80 && !cProg.didPublish; i++) {
                cProg = continuous.session.advance(cGen, 0, 1);
            }
            expect(cProg.didPublish).toBe(true);
            const cFirst = continuous.session.collectPublication(cGen);
            expect(cFirst.publication?.kind).toBe('block');
            const cEmpty = continuous.session.collectPublication(cGen);
            expect(cEmpty.publication).toBeNull();
            expect(cEmpty.progress.publicationRevision).toBe(cFirst.progress.publicationRevision);
            expect(cEmpty.progress.publishedPageCount).toBe(1);
            expect(continuous.session.getProgress()?.publicationRevision).toBe(cFirst.progress.publicationRevision);
        } finally {
            continuous.dispose();
            paginated.dispose();
        }
    });

    it('gates Modern mode page and offset lookups on delivered logical pages including before-collection cancellation', () => {
        mockWorkerCanvas();
        const active = createExplicitPagesSession(96, { flavor: DocumentFlavor.MODERN });
        const cancelled = createExplicitPagesSession(96, { flavor: DocumentFlavor.MODERN });
        try {
            const advanceToAnchor = (session: DocumentLayoutSession) => {
                const generation = session.start({ reason: 'edit', anchor: 0, priorityAnchor: 1 });
                let progress = session.advance(generation, 0, 1);
                for (let i = 0; i < 80 && !progress.didPublishAnchor; i++) {
                    progress = session.advance(generation, 0, 1);
                }
                expect(progress.didPublishAnchor).toBe(true);
                expect(progress.complete).toBe(false);
                return generation;
            };

            const activeGen = advanceToAnchor(active.session);
            expect(active.session.getProgress()).toMatchObject({
                publishedPageCount: 0,
                anchorReady: false,
            });
            expect(active.session.getPage(0)).toBeNull();
            expect(active.session.resolvePageByOffset(0)).toBeNull();

            const first = active.session.collectPublication(activeGen);
            expect(first.publication?.kind).toBe('block');
            expect(active.session.getPage(0)?.pageIndex).toBe(0);
            expect(active.session.resolvePageByOffset(0)?.pageIndex).toBe(0);
            active.session.cancel(activeGen);
            expect(active.session.getPage(0)?.pageIndex).toBe(0);
            expect(active.session.resolvePageByOffset(0)?.pageIndex).toBe(0);

            const cancelledGen = advanceToAnchor(cancelled.session);
            expect(cancelled.session.getPage(0)).toBeNull();
            expect(cancelled.session.resolvePageByOffset(0)).toBeNull();
            cancelled.session.cancel(cancelledGen);
            expect(cancelled.session.getPage(0)).toBeNull();
            expect(cancelled.session.resolvePageByOffset(0)).toBeNull();
        } finally {
            cancelled.dispose();
            active.dispose();
        }
    });

    it('bounds initial paginated cursors to appliedPageCount across unapplied packets and layout placeholders', () => {
        mockWorkerCanvas();
        const insertAt = (model: DocumentDataModel, index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            model.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        };

        const unapplied = createExplicitPagesSession(96);
        const placeholder = createExplicitPagesSession(96);
        const unappliedMainModel = new DocumentDataModel(structuredClone(unapplied.dataModel.getSnapshot()));
        const unappliedMain = DocumentSkeleton.create(
            new DocumentViewModel(unappliedMainModel),
            unapplied.injector.get(LocaleService)
        );
        const placeholderMainModel = new DocumentDataModel(structuredClone(placeholder.dataModel.getSnapshot()));
        const placeholderMain = DocumentSkeleton.create(
            new DocumentViewModel(placeholderMainModel),
            placeholder.injector.get(LocaleService)
        );
        const expectedModels: DocumentDataModel[] = [];
        const expectedSkeletons: DocumentSkeleton[] = [];
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };

        try {
            // Invalid appliedPageCount throws RangeError without mutating session state.
            for (const invalid of [-1, Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
                expect(() => unapplied.session.start({ reason: 'initial', appliedPageCount: invalid })).toThrow(RangeError);
            }
            expect(unapplied.session.getProgress()).toBeNull();

            // Case 1: Worker delivers pages 0..63 for Edit 1, Main never applies them (e.g. cancelled before rAF).
            const p80 = unapplied.dataModel.getBody()!.dataStream.indexOf('Page 80');
            insertAt(unapplied.dataModel, p80, 'A');
            insertAt(unappliedMainModel, p80, 'A');
            unapplied.session.resetDataModel(unapplied.dataModel);
            unappliedMain.getViewModel().reset(unappliedMainModel);
            unappliedMain.beginExternalLayout({ reason: 'edit' });

            const gen1 = unapplied.session.start({
                reason: 'edit',
                anchor: p80,
                priorityAnchor: p80,
                invalidation: { oldStart: p80, oldEnd: p80, newEnd: p80 + 1 },
                appliedPageCount: unappliedMain.getAppliedPaginatedPageCount(),
            });
            const viewport = { startPageIndex: 76, endPageIndex: 80 };
            let droppedPacket = unapplied.session.step(gen1, Number.POSITIVE_INFINITY, 16, viewport, limits);
            for (let i = 0; i < 400 && droppedPacket.publication == null; i++) {
                droppedPacket = unapplied.session.step(gen1, Number.POSITIVE_INFINITY, 16, viewport, limits);
            }
            expect(droppedPacket.progress.publishedPageCount).toBe(64);
            // Main dropped the packet before rAF so it still has 0 contiguous applied pages.
            expect(unappliedMain.getAppliedPaginatedPageCount()).toBe(0);

            const p70 = unapplied.dataModel.getBody()!.dataStream.indexOf('Page 70');
            insertAt(unapplied.dataModel, p70, 'B');
            insertAt(unappliedMainModel, p70, 'B');
            unapplied.session.resetDataModel(unapplied.dataModel);
            unappliedMain.getViewModel().reset(unappliedMainModel);
            unappliedMain.beginExternalLayout({ reason: 'edit' });

            const gen2 = unapplied.session.start({
                reason: 'edit',
                anchor: p70,
                priorityAnchor: p70,
                invalidation: { oldStart: p70, oldEnd: p70, newEnd: p70 + 1 },
                appliedPageCount: unappliedMain.getAppliedPaginatedPageCount(),
            });
            expect(unapplied.session.getProgress()?.publishedPageCount).toBe(0);

            const deliveredOnGen2: number[] = [];
            let current = unapplied.session.step(gen2, Number.POSITIVE_INFINITY, 16, { startPageIndex: 68, endPageIndex: 72 }, limits);
            for (let i = 0; i < 400; i++) {
                if (current.publication?.kind === 'page') {
                    deliveredOnGen2.push(...current.publication.pages.map(({ pageIndex }) => pageIndex));
                    expect(() =>
                        unappliedMain.applyLayoutPublication(
                            structuredClone(current.publication!),
                            current.progress,
                            { startPageIndex: 68, endPageIndex: 72 }
                        )
                    ).not.toThrow();
                }
                if (current.progress.complete) {
                    break;
                }
                current = unapplied.session.step(gen2, Number.POSITIVE_INFINITY, 16, { startPageIndex: 68, endPageIndex: 72 }, limits);
            }
            expect(current.progress.complete).toBe(true);
            expect(deliveredOnGen2[0]).toBe(0);
            expect(unappliedMain.getAppliedPaginatedPageCount()).toBe(96);

            const expectedModel = new DocumentDataModel(structuredClone(unappliedMainModel.getSnapshot()));
            const expectedSkeleton = DocumentSkeleton.create(
                new DocumentViewModel(expectedModel),
                unapplied.injector.get(LocaleService)
            );
            expectedModels.push(expectedModel);
            expectedSkeletons.push(expectedSkeleton);
            expectedSkeleton.calculate();
            expect(unappliedMain.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))).toEqual(
                expectedSkeleton.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))
            );

            // Case 2: Main has v0 (96 pages), Edit 1 publishes page 50 and marks 51..95 as isLayoutPlaceholder.
            // getAppliedPaginatedPageCount counts materialized + materialization placeholders (0..50 = 51) and stops at layout placeholders.
            const v0Viewport = { startPageIndex: 48, endPageIndex: 52 };
            placeholderMain.beginExternalLayout({ reason: 'initial' });
            const v0Gen = placeholder.session.start({ reason: 'initial', layoutVersion: 'v0' });
            let v0Step = placeholder.session.step(v0Gen, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, v0Viewport, limits);
            for (let i = 0; i < 60; i++) {
                if (v0Step.publication != null) {
                    placeholderMain.applyLayoutPublication(structuredClone(v0Step.publication), v0Step.progress, v0Viewport);
                }
                if (v0Step.progress.complete) {
                    break;
                }
                v0Step = placeholder.session.publishBacklog(v0Gen, v0Viewport, limits);
            }
            expect(placeholderMain.getSkeletonData()!.pages[0]?.isMaterializationPlaceholder).toBe(true);
            expect(placeholderMain.getAppliedPaginatedPageCount()).toBe(96);

            const p50 = placeholder.dataModel.getBody()!.dataStream.indexOf('Page 50');
            insertAt(placeholder.dataModel, p50, 'C');
            insertAt(placeholderMainModel, p50, 'C');
            placeholder.session.resetDataModel(placeholder.dataModel);
            placeholderMain.getViewModel().reset(placeholderMainModel);
            placeholderMain.beginExternalLayout({ reason: 'edit' });
            const e1Gen = placeholder.session.start({
                reason: 'edit',
                anchor: p50,
                priorityAnchor: p50,
                invalidation: { oldStart: p50, oldEnd: p50, newEnd: p50 + 1 },
                acknowledgedLayoutVersion: 'v0',
                appliedLayoutVersion: 'v0',
                appliedPageCount: placeholderMain.getAppliedPaginatedPageCount(),
                layoutVersion: 'v1',
            });
            let e1Step = placeholder.session.step(e1Gen, Number.POSITIVE_INFINITY, 16, v0Viewport);
            for (let i = 0; i < 200 && !e1Step.progress.didPublishAnchor; i++) {
                e1Step = placeholder.session.step(e1Gen, Number.POSITIVE_INFINITY, 16, v0Viewport);
            }
            expect(e1Step.progress.didPublishAnchor).toBe(true);
            expect(e1Step.progress.complete).toBe(false);
            placeholderMain.applyLayoutPublication(structuredClone(e1Step.publication!), e1Step.progress, v0Viewport);
            expect(placeholderMain.getSkeletonData()!.pages[51]?.isLayoutPlaceholder).toBe(true);
            expect(placeholderMain.getAppliedPaginatedPageCount()).toBe(51);

            // Worker advances & drops another batch (51..66), then Edit 2 overflows page 80 with appliedPageCount: 51.
            placeholder.session.step(e1Gen, Number.POSITIVE_INFINITY, 16, v0Viewport, { maxMaterializedPages: 4, maxPlaceholderPages: 16 });
            const p80Two = placeholder.dataModel.getBody()!.dataStream.indexOf('Page 80');
            const overflowText = 'Overflow line on page eighty.\r'.repeat(12);
            insertAt(placeholder.dataModel, p80Two, overflowText);
            insertAt(placeholderMainModel, p80Two, overflowText);
            placeholder.session.resetDataModel(placeholder.dataModel);
            placeholderMain.getViewModel().reset(placeholderMainModel);
            placeholderMain.beginExternalLayout({ reason: 'edit' });
            const e2Gen = placeholder.session.start({
                reason: 'edit',
                anchor: p80Two,
                priorityAnchor: p80Two,
                invalidation: { oldStart: p80Two, oldEnd: p80Two, newEnd: p80Two + overflowText.length },
                acknowledgedLayoutVersion: 'v0',
                appliedLayoutVersion: 'v0',
                appliedPageCount: placeholderMain.getAppliedPaginatedPageCount(),
                layoutVersion: 'v2',
            });
            expect(placeholder.session.getProgress()?.publishedPageCount).toBe(51);

            let e2First = placeholder.session.step(e2Gen, Number.POSITIVE_INFINITY, 1, viewport, limits);
            for (let i = 0; i < 400 && e2First.publication == null; i++) {
                e2First = placeholder.session.step(e2Gen, Number.POSITIVE_INFINITY, 1, viewport, limits);
            }
            expect(e2First.progress.complete).toBe(false);
            expect(e2First.publication?.kind).toBe('page');
            if (e2First.publication?.kind === 'page') {
                const firstCovered = Math.min(
                    e2First.publication.pages[0]?.pageIndex ?? Number.POSITIVE_INFINITY,
                    e2First.publication.reusedPages?.[0]?.start ?? Number.POSITIVE_INFINITY
                );
                expect(firstCovered).toBe(51);
            }
            placeholderMain.applyLayoutPublication(structuredClone(e2First.publication!), e2First.progress, viewport);
            expect(placeholderMain.getAppliedPaginatedPageCount()).toBeGreaterThan(51);

            let e2Drain = e2First;
            for (let i = 0; i < 400 && !e2Drain.progress.complete; i++) {
                e2Drain = placeholder.session.step(e2Gen, Number.POSITIVE_INFINITY, 16, viewport, limits);
                if (e2Drain.publication != null) {
                    placeholderMain.applyLayoutPublication(structuredClone(e2Drain.publication), e2Drain.progress, viewport);
                }
            }
            expect(e2Drain.progress.complete).toBe(true);
            expect(placeholderMain.getAppliedPaginatedPageCount()).toBe(placeholderMain.getSkeletonData()!.pages.length);
        } finally {
            for (const skeleton of expectedSkeletons) {
                skeleton.dispose();
            }
            for (const model of expectedModels) {
                model.dispose();
            }
            placeholderMain.dispose();
            placeholderMainModel.dispose();
            unappliedMain.dispose();
            unappliedMainModel.dispose();
            placeholder.dispose();
            unapplied.dispose();
        }
    });

    it('reports publication readiness accurately and applies explicit limits symmetrically across final and non-final edit anchors', () => {
        mockWorkerCanvas();
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
        const viewport = { startPageIndex: 76, endPageIndex: 80 };

        const runWithPageCount = (pageCount: number) => {
            const fixture = createExplicitPagesSession(pageCount);
            try {
                const anchorOffset = fixture.text.indexOf('Page 80');
                const generation = fixture.session.start({ reason: 'edit', anchor: 0, priorityAnchor: anchorOffset });
                expect(fixture.session.getPublicationReadiness(generation)).toBe('none');

                let progress = fixture.session.advance(generation, Number.POSITIVE_INFINITY, 16);
                for (let i = 0; i < 400 && !progress.didPublishAnchor && !progress.complete; i++) {
                    expect(fixture.session.getPublicationReadiness(generation)).toBe('none');
                    progress = fixture.session.advance(generation, Number.POSITIVE_INFINITY, 16);
                }
                expect(fixture.session.getPublicationReadiness(generation)).toBe('drain-required');

                const packetsToAnchor: number[] = [];
                let result = fixture.session.collectPublication(generation, viewport, limits);
                while (true) {
                    if (result.publication?.kind === 'page') {
                        packetsToAnchor.push(result.publication.pages.length);
                        expect(result.publication.pages.length).toBeLessThanOrEqual(limits.maxPlaceholderPages);
                    }
                    if (result.progress.didPublishAnchor) {
                        break;
                    }
                    expect(fixture.session.getPublicationReadiness(generation)).toBe('drain-required');
                    result = fixture.session.collectPublication(generation, viewport, limits);
                }
                return {
                    packetsToAnchor,
                    completeAtAnchor: result.progress.complete,
                    readinessAfterAnchor: fixture.session.getPublicationReadiness(generation),
                };
            } finally {
                fixture.dispose();
            }
        };

        const finalAnchor = runWithPageCount(81);
        const midAnchor = runWithPageCount(96);
        expect(finalAnchor.completeAtAnchor).toBe(true);
        expect(midAnchor.completeAtAnchor).toBe(false);
        expect(finalAnchor.packetsToAnchor).toEqual([64, 16, 1]);
        expect(midAnchor.packetsToAnchor).toEqual([64, 16, 1]);
        expect(finalAnchor.readinessAfterAnchor).toBe('none');
        expect(midAnchor.readinessAfterAnchor).toBe('ready');
    });

    it('keeps only the requested page window materialized on Main and fetches distant pages from Worker', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const content = Array.from(
            { length: 160 },
            (_, index) => `Materialized page window paragraph ${index} has enough text to wrap across lines.\r`
        ).join('');
        const workerModel = createDocumentModelWithStyle(content, {});
        workerModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        workerModel.updateDocumentDataPageSize(240, 180);
        const session = new DocumentLayoutSession(workerModel, new LocaleService());
        const mainModel = new DocumentDataModel(structuredClone(workerModel.getSnapshot()));
        const mainSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(mainModel),
            new LocaleService()
        );
        mainSkeleton.beginExternalLayout({ reason: 'initial' });

        const initialWindow = { startPageIndex: 0, endPageIndex: 4 };
        const generation = session.start({ reason: 'initial' });
        let result = session.step(generation, 0, undefined, initialWindow);
        const offscreenRevisions = [0, 1, 1, 2, 2];
        let offscreenPublicationCount = 0;
        let dirtyCount = 0;
        const dirty = mainSkeleton.dirty$.subscribe(() => dirtyCount++);
        for (let step = 0; step < 4_000; step++) {
            if (result.publication != null) {
                if (result.publication.kind === 'page') {
                    for (const { pageIndex, page } of result.publication.pages) {
                        if (pageIndex > initialWindow.endPageIndex) {
                            expect(page.isMaterializationPlaceholder).toBe(true);
                            expect(page.sections).toHaveLength(0);
                            expect(page.characterIndex).toEqual(getPageCharacterIndex(session.getPage(pageIndex)!.page));
                        }
                    }
                }
                const dirtyBefore = dirtyCount;
                // A field correction invalidates the first packet of each revision, even offscreen.
                const paginationRevision = offscreenRevisions[offscreenPublicationCount] ?? 2;
                const previousRevision = mainSkeleton.getLayoutProgress()?.paginationRevision ?? 0;
                const applied = mainSkeleton.applyLayoutPublication(
                    structuredClone(result.publication),
                    { ...result.progress, paginationRevision },
                    initialWindow
                );
                if (!result.progress.complete && result.publication.kind === 'page' &&
                    result.publication.pages.length > 0 && result.publication.pages.every(({ pageIndex }) => pageIndex > initialWindow.endPageIndex)) {
                    expect(applied.didAffectVisibleGeometry).toBe(paginationRevision !== previousRevision);
                    expect(dirtyCount).toBe(dirtyBefore + 1);
                    offscreenPublicationCount++;
                } else {
                    expect(applied.didAffectVisibleGeometry).toBe(true);
                }
                expect(mainSkeleton.getSkeletonData()?.pages.filter((page) =>
                    !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder
                ).length).toBeLessThanOrEqual(5);
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0, undefined, initialWindow);
        }

        dirty.unsubscribe();
        expect(offscreenPublicationCount).toBeGreaterThanOrEqual(offscreenRevisions.length);
        const pages = mainSkeleton.getSkeletonData()?.pages;
        expect(result.progress.complete).toBe(true);
        expect(pages?.length).toBeGreaterThan(12);
        expect(pages?.slice(0, 5).every((page) =>
            !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder
        )).toBe(true);
        expect(pages?.slice(5).every((page) => page.isMaterializationPlaceholder)).toBe(true);

        const distantPageIndex = 10;
        const distantWindow = { startPageIndex: 8, endPageIndex: 12 };
        const materializedPageListener = vi.fn();
        const layoutProgressListener = vi.fn();
        mainSkeleton.layoutPageMaterialized$.subscribe(materializedPageListener);
        mainSkeleton.layoutProgress$.subscribe(layoutProgressListener);
        for (
            let pageIndex = distantWindow.startPageIndex;
            pageIndex <= distantWindow.endPageIndex;
            pageIndex++
        ) {
            const pagePublication = session.getPage(pageIndex);
            if (pagePublication == null) {
                throw new Error(`Expected Worker to retain canonical page ${pageIndex}.`);
            }
            expect(mainSkeleton.applyLayoutPagePublication(
                structuredClone(pagePublication),
                distantWindow
            )).toBe(true);
        }

        const materializedPages = mainSkeleton.getSkeletonData()?.pages.filter((page) =>
            !page.isLayoutPlaceholder && !page.isMaterializationPlaceholder
        ) ?? [];
        expect(materializedPages).toHaveLength(5);
        expect(materializedPageListener).toHaveBeenCalledTimes(5);
        expect(layoutProgressListener).not.toHaveBeenCalled();
        expect(mainSkeleton.getSkeletonData()?.pages[0].isMaterializationPlaceholder).toBe(true);
        const distantPublication = session.getPage(distantPageIndex);
        if (distantPublication == null) {
            throw new Error('Expected Worker to retain the canonical distant page.');
        }
        expect(normalizeSkeleton(mainSkeleton.getSkeletonData()?.pages[distantPageIndex])).toEqual(
            normalizeSkeleton(DocumentLayoutSession.hydratePage(distantPublication, workerModel.getSnapshot()))
        );

        const editAnchor = mainSkeleton.getSkeletonData()?.pages[distantPageIndex].st;
        if (editAnchor == null || editAnchor < 0) {
            throw new Error('Expected the distant Main page to expose a logical edit anchor.');
        }
        expect(session.resolvePageByOffset(editAnchor)).toMatchObject({
            pageIndex: distantPageIndex,
            startOffset: editAnchor,
        });
        const textX = new TextX();
        textX.push({ t: TextXActionType.RETAIN, len: editAnchor });
        textX.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
        mainModel.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        mainSkeleton.getViewModel().reset(mainModel);
        const mainGeneration = mainSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: editAnchor,
            priorityAnchor: editAnchor + 1,
            invalidation: {
                oldStart: editAnchor,
                oldEnd: editAnchor,
                newEnd: editAnchor + 1,
            },
        });
        let mainProgress = mainSkeleton.stepIncrementalLayout(mainGeneration, 0, 1);
        for (let step = 0; step < 20 && !mainProgress.didPublishAnchor; step++) {
            mainProgress = mainSkeleton.stepIncrementalLayout(mainGeneration, 0, 1);
        }
        expect(mainProgress.didPublishAnchor).toBe(true);
        expect(mainSkeleton.findNodePositionByCharIndex(editAnchor + 1)).not.toBeNull();

        session.dispose();
        mainSkeleton.dispose();
        workerModel.dispose();
        mainModel.dispose();
    });

    it.each([0, 5])('batches a converged edit tail with %i protected pages without charging for reuse', (protectedPages) => {
        mockWorkerCanvas();
        const content = Array.from(
            { length: 900 },
            (_, index) => `Stable Worker paragraph ${index} leaves room for a local insertion.\r`
        ).join('');
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        model.updateDocumentDataPageSize(240, 260);
        const injector = new Injector([[LocaleService]]);
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const worker = injector.createInstance(DocumentLayoutSession, model, localeService);
        const viewport = { startPageIndex: 0, endPageIndex: 4 };
        const limits = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        let editedModel: DocumentDataModel | undefined;

        try {
            const initialGeneration = worker.start({ reason: 'initial', layoutVersion: 'initial' });
            let initial = worker.step(initialGeneration, 0, undefined, viewport, limits);
            for (let slice = 0; slice < 2_000 && !initial.progress.complete; slice++) {
                initial = worker.step(initialGeneration, 0, undefined, viewport, limits);
            }
            expect(initial.progress.complete).toBe(true);
            const pageCount = initial.progress.pageCount;
            const anchorPageIndex = 1;
            const tailStart = anchorPageIndex + 1;
            const tailEnd = pageCount - protectedPages;
            expect(tailEnd - tailStart).toBeGreaterThan(limits.maxPlaceholderPages);

            const anchor = worker.getPage(anchorPageIndex)!.page.st + 5;
            const snapshot = structuredClone(model.getSnapshot());
            const body = snapshot.body!;
            body.dataStream = `${body.dataStream.slice(0, anchor)}x${body.dataStream.slice(anchor)}`;
            for (const marker of [...body.paragraphs ?? [], ...body.sectionBreaks ?? []]) {
                if (marker.startIndex >= anchor) {
                    marker.startIndex++;
                }
            }

            editedModel = new DocumentDataModel(snapshot);
            worker.resetDataModel(editedModel);
            const generation = worker.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
                appliedLayoutVersion: 'initial',
                layoutVersion: 'edited',
                protectedPageRange: protectedPages === 0
                    ? undefined
                    : { startPageIndex: tailEnd, endPageIndex: pageCount - 1 },
            });
            let foreground = worker.step(generation, 0, undefined, viewport);
            for (let slice = 0; slice < 100 && foreground.publication == null; slice++) {
                foreground = worker.step(generation, 0, undefined, viewport);
            }
            expect(foreground.progress).toMatchObject({
                complete: false,
                didPublishAnchor: true,
                publishedPageCount: tailStart,
            });
            expect(foreground.publication).toMatchObject({ kind: 'page', pages: [{ pageIndex: anchorPageIndex }] });

            const batch = worker.publishBacklog(generation, viewport, limits);
            const materializedCount = Math.min(protectedPages, limits.maxMaterializedPages);
            expect(batch.progress).toMatchObject({
                complete: materializedCount === protectedPages,
                publishedPageCount: tailEnd + materializedCount,
            });
            expect(batch.publication).toMatchObject({
                kind: 'page',
                pages: Array.from({ length: materializedCount }, (_, index) => ({
                    pageIndex: tailEnd + index,
                })),
                reusedPages: [{ start: tailStart, end: tailEnd, offsetDelta: 1 }],
            });
            if (batch.publication?.kind === 'page') {
                for (const { page } of batch.publication.pages) {
                    expect(page.sections.length).toBeGreaterThan(0);
                }
            }
            if (materializedCount < protectedPages) {
                const remaining = worker.publishBacklog(generation, viewport, limits);
                expect(remaining.progress).toMatchObject({ complete: true, publishedPageCount: pageCount });
                expect(remaining.publication).toMatchObject({
                    kind: 'page',
                    pages: [{ pageIndex: pageCount - 1 }],
                    completedLayoutVersion: 'edited',
                });
            }
        } finally {
            clock.mockRestore();
            worker.dispose();
            editedModel?.dispose();
            model.dispose();
            injector.dispose();
        }
    });

    it('converges a stable edit tail and keeps its completion transfer page-bounded', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const content = Array.from(
            { length: 240 },
            (_, index) => `Stable Worker paragraph ${index} leaves room for a local insertion.\r`
        ).join('');
        const initialModel = createDocumentModelWithStyle(content, {});
        initialModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        initialModel.updateDocumentDataPageSize(240, 260);
        const session = new DocumentLayoutSession(initialModel, new LocaleService());
        const initialGeneration = session.start({ reason: 'initial' });
        let initialResult = session.step(initialGeneration, 0);
        for (let step = 0; step < 2_000 && !initialResult.progress.complete; step++) {
            initialResult = session.step(initialGeneration, 0);
        }
        expect(initialResult.progress.complete).toBe(true);

        const initialSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(new DocumentDataModel(structuredClone(initialModel.getSnapshot()))),
            new LocaleService()
        );
        initialSkeleton.calculate();
        const pages = initialSkeleton.getSkeletonData()?.pages ?? [];
        expect(pages.length).toBeGreaterThan(20);
        const anchorPageIndex = 8;
        const anchor = pages[anchorPageIndex].st + 5;
        const nextSnapshot = structuredClone(initialModel.getSnapshot());
        const previousDataStream = nextSnapshot.body!.dataStream;
        nextSnapshot.body!.dataStream = `${previousDataStream.slice(0, anchor)}x${previousDataStream.slice(anchor)}`;
        for (const paragraph of nextSnapshot.body!.paragraphs ?? []) {
            if (paragraph.startIndex >= anchor) {
                paragraph.startIndex++;
            }
        }
        for (const sectionBreak of nextSnapshot.body!.sectionBreaks ?? []) {
            if (sectionBreak.startIndex >= anchor) {
                sectionBreak.startIndex++;
            }
        }
        const nextModel = new DocumentDataModel(nextSnapshot);
        session.resetDataModel(nextModel);
        const generation = session.start({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + 1,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + 1,
            },
        });

        let result = session.step(generation, 0);
        for (let step = 0; step < 100 && result.publication == null; step++) {
            result = session.step(generation, 0);
        }
        expect(result.publication).not.toBeNull();
        expect(result.progress).toMatchObject({
            complete: false,
            didPublishAnchor: true,
        });

        const pagePublications: LayoutPublication[] = [result.publication];
        let layoutStepCount = 0;
        for (let step = 0; step < 2_000 && !result.progress.complete; step++) {
            result = session.publishBacklog(generation);
            if (!result.progress.didPublish) {
                result = session.step(generation, 0);
                layoutStepCount++;
            }
            pagePublications.push(result.publication);
        }
        expect(result.progress).toMatchObject({ complete: true, cancelled: false });
        expect(layoutStepCount).toBeLessThan(200);
        const firstPublication = pagePublications[0];
        expect(firstPublication?.kind === 'page' && firstPublication.pages.length).toBe(1);
        expect(pagePublications.every((publication) =>
            publication?.kind !== 'page' || publication.pages.length <= 4
        )).toBe(true);
        const publishedIndexes = pagePublications.flatMap((publication) =>
            publication?.kind === 'page' ? publication.pages.map((page) => page.pageIndex) : []
        );
        expect(publishedIndexes).toEqual(Array.from(
            { length: result.progress.pageCount - publishedIndexes[0] },
            (_, index) => publishedIndexes[0] + index
        ));

        session.dispose();
        initialSkeleton.dispose();
        nextModel.dispose();
        initialModel.dispose();
    });

    it('preserves logical offsets across sequential page publications with explicit page breaks', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const pageBreak = DataStreamTreeTokenType.PAGE_BREAK;
        const phrase = 'The target sentence ends here.';
        const content = [
            `First explicit page${pageBreak}`,
            `Second explicit page${pageBreak}`,
            `Third explicit page${pageBreak}`,
            `Fourth explicit page${pageBreak}`,
            `${phrase}\r`,
        ].join('');
        const dataModel = createDocumentModelWithStyle(content, {});
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        dataModel.updateDocumentDataPageSize(240, 180);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        const synchronousModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();
        targetSkeleton.beginExternalLayout({ reason: 'initial' });

        const generation = session.start({ reason: 'initial' });
        let result = session.step(generation, 0);
        for (let step = 0; step < 1_000; step++) {
            if (result.publication != null) {
                targetSkeleton.applyLayoutPublication(structuredClone(result.publication), result.progress);
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0);
        }

        expect(result.progress).toMatchObject({ complete: true, cancelled: false });
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );
        const expectedOffset = content.indexOf(phrase) + phrase.length;
        const targetPosition = targetSkeleton.findNodePositionByCharIndex(expectedOffset, true);
        if (targetPosition == null) {
            throw new Error('Expected the published Worker skeleton to resolve the target offset');
        }
        expect(targetSkeleton.findCharIndexByPosition(targetPosition)).toBe(expectedOffset);

        session.dispose();
        targetSkeleton.dispose();
        synchronousSkeleton.dispose();
        dataModel.dispose();
        targetModel.dispose();
        synchronousModel.dispose();
        localeService.dispose();
    });

    it('publishes every bridge page from the dirty boundary through a transformed collaboration anchor', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const content = Array.from(
            { length: 120 },
            (_, index) => `Collaboration paragraph ${index} spans compact pages.\r`
        ).join('');
        const dataModel = createDocumentModelWithStyle(content, {});
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        dataModel.updateDocumentDataPageSize(240, 180);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const referenceModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const referenceSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(referenceModel),
            new LocaleService()
        );
        referenceSkeleton.calculate();
        const localPage = referenceSkeleton.getSkeletonData()?.pages[5];
        const localOffset = localPage?.sections[0]?.columns[0]?.lines[0]?.st;
        if (localOffset == null) {
            throw new Error('Expected a local collaboration anchor on the sixth page.');
        }

        const initialGeneration = session.start({ reason: 'initial' });
        let initialResult = session.step(initialGeneration, 0);
        for (let step = 0; step < 2_000 && !initialResult.progress.complete; step++) {
            initialResult = session.step(initialGeneration, 0);
        }
        expect(initialResult.progress.complete).toBe(true);

        const remoteText = 'REMOTE COLLABORATOR '.repeat(300);
        const textX = new TextX();
        textX.push({
            t: TextXActionType.INSERT,
            len: remoteText.length,
            body: { dataStream: remoteText },
        });
        dataModel.apply(JSONX.getInstance().editOp(textX.serialize(), ['body']));
        session.resetDataModel(dataModel);

        const generation = session.start({
            reason: 'edit',
            anchor: 0,
            priorityAnchor: localOffset + remoteText.length,
            invalidation: {
                oldStart: 0,
                oldEnd: 0,
                newEnd: remoteText.length,
            },
        });
        let result = session.step(generation, 0);
        for (let step = 0; step < 2_000 && !result.progress.didPublishAnchor; step++) {
            result = session.step(generation, 0);
        }

        expect(result.progress.didPublishAnchor).toBe(true);
        expect(result.progress.publishedPageCount).toBeGreaterThan(2);
        expect(result.publication?.kind).toBe('page');
        if (result.publication?.kind !== 'page') {
            throw new Error('Expected a paginated collaboration publication.');
        }
        expect(result.publication.pages.map((page) => page.pageIndex)).toEqual(
            Array.from({ length: result.progress.publishedPageCount }, (_, pageIndex) => pageIndex)
        );

        session.dispose();
        referenceSkeleton.dispose();
        referenceModel.dispose();
        dataModel.dispose();
        localeService.dispose();
    });

    it('keeps adjacent materialized pages visible until their own Worker edit publication', () => {
        mockWorkerCanvas();
        const model = createDocumentModelWithStyle(`${'Adjacent page content '.repeat(240)}\r`, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        model.updateDocumentDataPageSize(240, 180);
        const injector = new Injector([
            [LocaleService],
            [DocumentViewModel, {
                useFactory: function createViewModel(di: Injector) {
                    return di.createInstance(DocumentViewModel, model);
                },
                deps: [Injector],
            }],
            [DocumentSkeleton, { useFactory: DocumentSkeleton.create, deps: [DocumentViewModel, LocaleService] }],
            [DocumentLayoutSession, {
                useFactory: function createWorkerSession(di: Injector) {
                    return di.createInstance(DocumentLayoutSession, model, di.get(LocaleService));
                },
                deps: [Injector],
            }],
        ]);
        try {
            const main = injector.get(DocumentSkeleton);
            const worker = injector.get(DocumentLayoutSession);
            main.calculate();
            const pages = main.getSkeletonData()!.pages;
            expect(pages.length).toBeGreaterThan(5);
            const anchorPage = pages[0];
            main.beginExternalLayout({
                reason: 'edit',
                protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 0 },
            });
            const generation = worker.start({ reason: 'edit', anchor: 0 });
            const pageRange = { startPageIndex: 0, endPageIndex: 4 };
            let nextPageIndex = 0;
            for (let step = 0; step < 2_000 && nextPageIndex < 5; step++) {
                const { publication, progress } = worker.step(generation, 0);
                if (publication?.kind !== 'page' || !publication.pages.length) {
                    continue;
                }
                main.applyLayoutPublication(publication, progress, pageRange);
                nextPageIndex = progress.publishedPageCount;
                expect(progress.complete).toBe(false);
                expect(pages[0]).toBe(anchorPage);
                for (let i = 1; i <= pageRange.endPageIndex; i++) {
                    expect(pages[i].sections.length).toBeGreaterThan(0);
                    expect(Boolean(pages[i].isLayoutPlaceholder)).toBe(i >= nextPageIndex);
                }
                expect(pages[5].sections).toHaveLength(0);
            }
            expect(nextPageIndex).toBeGreaterThanOrEqual(5);
        } finally {
            injector.dispose();
            model.dispose();
        }
    });

    it('keeps a divergent Main interaction boundary stable while publishing the Worker tail progressively', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const dataModel = createDocumentModelWithStyle(`${'Protected page content '.repeat(240)}\r`, {});
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        dataModel.updateDocumentDataPageSize(240, 180);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        targetSkeleton.calculate();
        const initialTargetSkeletonData = targetSkeleton.getSkeletonData();

        const initialGeneration = session.start({ reason: 'initial' });
        let initialResult = session.step(initialGeneration, 0);
        for (let step = 0; step < 2_000 && !initialResult.progress.complete; step++) {
            initialResult = session.step(initialGeneration, 0);
        }
        expect(initialResult.progress.complete).toBe(true);

        const anchor = Math.floor((dataModel.getBody()?.dataStream.length ?? 0) / 3);
        const textX = new TextX();
        textX.push({ t: TextXActionType.RETAIN, len: anchor });
        textX.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
        const actions = JSONX.getInstance().editOp(textX.serialize(), ['body']);
        dataModel.apply(actions);
        targetModel.apply(actions);
        session.resetDataModel(dataModel);
        targetSkeleton.getViewModel().reset(targetModel);

        const mainGeneration = targetSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
        });
        let mainProgress = targetSkeleton.stepIncrementalLayout(mainGeneration, 8);
        for (let step = 0; step < 2_000 && !mainProgress.didPublishAnchor; step++) {
            mainProgress = targetSkeleton.stepIncrementalLayout(mainGeneration, 8);
        }
        expect(mainProgress.didPublishAnchor).toBe(true);
        const protectedPageIndex = targetSkeleton.findNodePositionByCharIndex(anchor)?.page ?? -1;
        const protectedPage = targetSkeleton.getSkeletonData()?.pages[protectedPageIndex];
        expect(protectedPageIndex).toBeGreaterThanOrEqual(0);
        expect(protectedPage).toBeDefined();

        targetSkeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: {
                mode: 'paginated',
                startPageIndex: protectedPageIndex,
                endPageIndex: protectedPageIndex,
            },
        });
        const workerGeneration = session.start({
            reason: 'edit',
            anchor,
            invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
        });
        let workerResult = session.step(workerGeneration, 0);
        let changedProtectedPublication = false;
        let acceptedPresentationDifference = false;
        let stagedProtectedPublication = false;
        let publishedUnprotectedTail = false;
        let didReplaceProtectedPages = false;
        for (let step = 0; step < 2_000; step++) {
            if (workerResult.publication != null) {
                if (workerResult.publication.kind === 'page' && !changedProtectedPublication) {
                    const protectedPublication = workerResult.publication.pages.find(
                        (page) => page.pageIndex === protectedPageIndex
                    );
                    if (protectedPublication != null) {
                        const presentationOnlyPublication = structuredClone(workerResult.publication);
                        const presentationOnlyProtectedPage = presentationOnlyPublication.pages.find(
                            (page) => page.pageIndex === protectedPageIndex
                        );
                        if (presentationOnlyProtectedPage == null) {
                            throw new Error('Expected a protected page publication.');
                        }
                        presentationOnlyProtectedPage.page.width += 1;
                        expect(() => targetSkeleton.applyLayoutPublication(
                            presentationOnlyPublication,
                            workerResult.progress
                        )).not.toThrow();
                        expect(targetSkeleton.getSkeletonData()?.pages[protectedPageIndex]).toBe(protectedPage);
                        acceptedPresentationDifference = true;
                        protectedPublication.page.pageWidth += 1;
                        changedProtectedPublication = true;
                    }
                }
                const applyResult = targetSkeleton.applyLayoutPublication(
                    workerResult.publication,
                    workerResult.progress
                );
                didReplaceProtectedPages ||= applyResult.didReplaceProtectedPages;
                if (changedProtectedPublication && !workerResult.progress.complete) {
                    stagedProtectedPublication = true;
                    expect(applyResult.didReplaceProtectedPages).toBe(false);
                }
                if (!workerResult.progress.complete) {
                    expect(targetSkeleton.getSkeletonData()?.pages[protectedPageIndex]).toBe(protectedPage);
                    const publishedTailPage = workerResult.publication.kind === 'page'
                        ? workerResult.publication.pages.find((page) => page.pageIndex > protectedPageIndex)
                        : undefined;
                    if (changedProtectedPublication && publishedTailPage != null) {
                        expect(
                            targetSkeleton.getSkeletonData()?.pages[publishedTailPage.pageIndex]?.isLayoutPlaceholder
                        ).not.toBe(true);
                        publishedUnprotectedTail = true;
                    }
                }
            }
            if (workerResult.progress.complete) {
                break;
            }
            workerResult = session.step(workerGeneration, 0);
        }

        expect(changedProtectedPublication).toBe(true);
        expect(acceptedPresentationDifference).toBe(true);
        expect(stagedProtectedPublication).toBe(true);
        expect(publishedUnprotectedTail).toBe(true);
        expect(workerResult.progress.complete).toBe(true);
        expect(didReplaceProtectedPages).toBe(true);
        expect(targetSkeleton.getSkeletonData()?.pages[protectedPageIndex]).not.toBe(protectedPage);
        expect(targetSkeleton.getSkeletonData()?.pages[protectedPageIndex]?.pageWidth).toBe(
            (protectedPage?.pageWidth ?? 0) + 1
        );
        expect(targetSkeleton.getSkeletonData()?.pages[protectedPageIndex]?.isLayoutPlaceholder).not.toBe(true);
        expect(initialTargetSkeletonData?.pages).not.toHaveLength(0);
        expect(protectedPage?.sections).not.toHaveLength(0);

        session.dispose();
        targetSkeleton.dispose();
        dataModel.dispose();
        targetModel.dispose();
        localeService.dispose();
    });

    it('publishes inline drawings with the page that owns their flow geometry', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const drawingId = 'inline-picture';
        const content = [
            `Before${DataStreamTreeTokenType.CUSTOM_BLOCK}after${DataStreamTreeTokenType.PARAGRAPH}`,
            ...Array.from(
                { length: 20 },
                (_, index) => `Paragraph ${index} fills the following pages.${DataStreamTreeTokenType.PARAGRAPH}`
            ),
        ].join('');
        const sourceModel = createDocumentModelWithStyle(content, {});
        const snapshot = sourceModel.getSnapshot();
        if (snapshot.body == null) {
            throw new Error('Expected the drawing test document body.');
        }
        snapshot.body.customBlocks = [{
            startIndex: content.indexOf(DataStreamTreeTokenType.CUSTOM_BLOCK),
            blockId: drawingId,
        }];
        snapshot.drawings = {
            [drawingId]: {
                drawingId,
                drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                unitId: snapshot.id,
                subUnitId: snapshot.id,
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: {
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    size: { width: 100, height: 50 },
                },
            },
        };
        const dataModel = new DocumentDataModel(snapshot);
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
        dataModel.updateDocumentDataPageSize(240, 180);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const generation = session.start({ reason: 'initial' });
        const publishedDrawingIds = new Set<string>();
        let result = session.step(generation, 0);
        for (let step = 0; step < 1_000; step++) {
            if (result.publication?.kind === 'page') {
                for (const pagePublication of result.publication.pages) {
                    for (const [publishedDrawingId] of pagePublication.page.skeDrawings) {
                        publishedDrawingIds.add(publishedDrawingId);
                    }
                }
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0);
        }

        expect(result.progress).toMatchObject({ complete: true, cancelled: false });
        expect(result.progress.pageCount).toBeGreaterThan(1);
        expect(publishedDrawingIds).toEqual(new Set([drawingId]));

        session.dispose();
        dataModel.dispose();
        sourceModel.dispose();
        localeService.dispose();
    });

    it('keeps modern explicit-page drawing geometry stable across block publications', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const T = DataStreamTreeTokenType;
        const firstDrawingId = 'modern-first-page-drawing';
        const secondDrawingId = 'modern-second-page-drawing';
        const content = [
            `First ${T.CUSTOM_BLOCK} page${T.PARAGRAPH}${T.PAGE_BREAK}`,
            `Second ${T.CUSTOM_BLOCK} page${T.PARAGRAPH}${T.PAGE_BREAK}`,
            ...Array.from({ length: 60 }, (_, index) => `Trailing paragraph ${index}${T.PARAGRAPH}`),
        ].join('');
        const sourceModel = createDocumentModelWithStyle(content, {});
        const snapshot = sourceModel.getSnapshot();
        if (snapshot.body == null) {
            throw new Error('Expected the modern drawing test document body.');
        }
        const firstDrawingStart = content.indexOf(T.CUSTOM_BLOCK);
        const secondDrawingStart = content.indexOf(T.CUSTOM_BLOCK, firstDrawingStart + 1);
        snapshot.body.customBlocks = [
            { startIndex: firstDrawingStart, blockId: firstDrawingId },
            { startIndex: secondDrawingStart, blockId: secondDrawingId },
        ];
        snapshot.drawings = Object.fromEntries([firstDrawingId, secondDrawingId].map((drawingId) => [drawingId, {
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_BLOCK,
            unitId: snapshot.id,
            subUnitId: snapshot.id,
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            docTransform: {
                angle: 0,
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                size: { width: 40, height: 20 },
            },
        }]));
        const dataModel = new DocumentDataModel(snapshot);
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const session = new DocumentLayoutSession(dataModel, new LocaleService());
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        const synchronousModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();
        const generation = session.start({ reason: 'initial' });
        const secondDrawingTops: number[] = [];
        let result = session.step(generation, 0);
        for (let step = 0; step < 100; step++) {
            if (result.publication?.kind === 'block') {
                targetSkeleton.applyLayoutPublication(structuredClone(result.publication), result.progress);
                const drawing = result.publication.block.skeDrawings.find(([drawingId]) => drawingId === secondDrawingId)?.[1];
                if (drawing != null && !result.progress.complete) {
                    secondDrawingTops.push(drawing.aTop);
                }
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0);
        }

        expect(result.progress).toMatchObject({ complete: true, mode: 'continuous', pageCount: 1 });
        expect(secondDrawingTops.length).toBeGreaterThan(1);
        expect(new Set(secondDrawingTops).size).toBe(1);
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );

        synchronousSkeleton.dispose();
        synchronousModel.dispose();
        targetSkeleton.dispose();
        targetModel.dispose();
        session.dispose();
        dataModel.dispose();
        sourceModel.dispose();
    });

    it('publishes a Modern table when its layout is ready without resending the unchanged prefix during table layout', () => {
        mockWorkerCanvas();
        const T = DataStreamTreeTokenType;
        const tableId = 'continuous-table';
        const cellContents = ['First row', 'Second row', 'Third row'];
        const prefix = ['First', 'Second', 'Third'].join(`${T.PARAGRAPH}${T.PAGE_BREAK}`) + T.PARAGRAPH;
        const tableStream = T.TABLE_START + cellContents.map((content) =>
            `${T.TABLE_ROW_START}${T.TABLE_CELL_START}${content}${T.PARAGRAPH}${T.SECTION_BREAK}${T.TABLE_CELL_END}${T.TABLE_ROW_END}`
        ).join('') + T.TABLE_END;
        const tableEnd = prefix.length + tableStream.length;
        const suffix = `After the table${T.PARAGRAPH}`.repeat(8);
        const dataStream = `${prefix}${tableStream}${T.PARAGRAPH}${suffix}${T.SECTION_BREAK}`;
        const { injector, dataModel: model } = createParagraphLayoutTestBed('', {
            id: 'worker-continuous-table',
            body: {
                dataStream,
                paragraphs: [...dataStream.matchAll(new RegExp(T.PARAGRAPH, 'g'))].map((match, index) => ({
                    startIndex: match.index,
                    paragraphId: `paragraph-${index}`,
                })),
                sectionBreaks: [...dataStream.matchAll(new RegExp(T.SECTION_BREAK, 'g'))].map((match, index) => ({
                    startIndex: match.index,
                    sectionId: `section-${index}`,
                })),
                tables: [{ startIndex: prefix.length, endIndex: tableEnd, tableId }],
            },
            documentStyle: { documentFlavor: DocumentFlavor.MODERN, pageSize: { width: 280, height: 220 } },
            tableSource: {
                [tableId]: {
                    tableId,
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
                    tableRows: cellContents.map(() => ({
                        trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
                        tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
                    })),
                },
            },
        });
        const targetModel = injector.createInstance(DocumentDataModel, structuredClone(model.getSnapshot()));
        const locale = injector.get(LocaleService);
        const target = DocumentSkeleton.create(injector.createInstance(DocumentViewModel, targetModel), locale);
        const session = injector.createInstance(DocumentLayoutSession, model, locale);
        let now = 0;
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
        try {
            target.beginExternalLayout({ reason: 'initial' });
            const generation = session.start({ reason: 'initial', continuousLayoutVersion: 'opening' });
            let retainedTablePackets = 0;
            const apply = (result: ReturnType<DocumentLayoutSession['step']>) => {
                const { publication, progress } = result;
                if (publication?.kind === 'block') {
                    if (!progress.complete && publication.block.tableOrder?.includes(tableId) && !publication.block.skeTables.length) {
                        retainedTablePackets++;
                    }
                    target.applyLayoutPublication(structuredClone(publication), progress);
                }
            };
            let previousBlockCount = 0;
            let sawTableInProgress = false;
            let firstVisibleTable: IDocumentSkeletonTable | undefined;
            let complete = false;
            for (let step = 0; step < 100 && !complete; step++) {
                const result = session.step(generation, 0, 1);
                const { progress, publication } = result;
                if (
                    !progress.complete &&
                    firstVisibleTable == null &&
                    progress.laidOutThrough >= prefix.lastIndexOf(T.PARAGRAPH) &&
                    progress.processedBlockCount === previousBlockCount
                ) {
                    sawTableInProgress = true;
                    expect(publication?.kind).toBeUndefined();
                }
                apply(result);
                if (!progress.complete) {
                    // Drain any stable output before the next slice enters or advances the table.
                    now += 250;
                    apply(session.publishBacklog(generation));
                }
                if (!progress.complete && firstVisibleTable == null && progress.laidOutThrough >= tableEnd) {
                    firstVisibleTable = target.getSkeletonData()?.pages[0].skeTables.get(tableId);
                    expect(firstVisibleTable).toBeDefined();
                }
                previousBlockCount = progress.processedBlockCount;
                complete = progress.complete;
            }

            expect(sawTableInProgress).toBe(true);
            expect(retainedTablePackets).toBeGreaterThan(1);
            expect(firstVisibleTable).toBeDefined();
            expect(complete).toBe(true);
            const published = target.getSkeletonData();
            // Appending body text after the table must preserve the already
            // hydrated cells if the complete packet resends the same geometry.
            expect(published?.pages[0].skeTables.get(tableId)).toBe(firstVisibleTable);
            target.calculate();
            expect(normalizeSkeleton(published)).toEqual(normalizeSkeleton(target.getSkeletonData()));
        } finally {
            clock.mockRestore();
            session.dispose();
            target.dispose();
            targetModel.dispose();
        }
    });

    it('flushes stable Modern Worker blocks at the first count or time limit and flushes the remainder at completion', () => {
        mockWorkerCanvas();
        const content = Array.from({ length: 40 }, (_, index) => `Paragraph ${index}\r`).join('');
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const locale = new LocaleService();
        const session = new DocumentLayoutSession(model, locale);
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        try {
            const generation = session.start({ reason: 'initial' });
            const first = session.step(generation, 0);
            expect(first.publication?.kind).toBe('block');

            expect(session.step(generation, Number.POSITIVE_INFINITY, 7).publication).toBeNull();
            clock.mockReturnValue(249);
            const pending = session.step(generation, Number.POSITIVE_INFINITY, 3);
            expect(pending.publication).toBeNull();

            // The three newer blocks join the earlier batch without resetting its deadline.
            clock.mockReturnValue(250);
            const timed = session.publishBacklog(generation);
            expect(timed.publication?.kind).toBe('block');
            expect(timed.progress.processedBlockCount).toBe(pending.progress.processedBlockCount);
            expect(session.publishBacklog(generation).publication).toBeNull();

            expect(session.step(generation, Number.POSITIVE_INFINITY, 23).publication).toBeNull();
            const counted = session.step(generation, 0);
            expect(counted.publication?.kind).toBe('block');
            expect(counted.progress.complete).toBe(false);
            expect(counted.progress.processedBlockCount - timed.progress.processedBlockCount).toBe(24);

            const final = session.step(generation, Number.POSITIVE_INFINITY);
            expect(final.publication?.kind).toBe('block');
            expect(final.progress.complete).toBe(true);
            expect(final.progress.processedBlockCount).toBe(final.progress.totalBlockCount);
        } finally {
            clock.mockRestore();
            session.dispose();
            model.dispose();
            locale.dispose();
        }
    });

    it.each([false, true])('applies an acknowledged Worker tail edit after skipping a completed result (protected: %s)', (protectedLayout) => {
        mockWorkerCanvas();
        const T = DataStreamTreeTokenType;
        const table = (text: string) => T.TABLE_START + T.TABLE_ROW_START + T.TABLE_CELL_START + text +
            T.PARAGRAPH + T.SECTION_BREAK + T.TABLE_CELL_END + T.TABLE_ROW_END + T.TABLE_END;
        const prefix = 'One\rTwo\rThree\r';
        const first = table('First table');
        const gap = '\rBefore the last table\r';
        const second = table('Second table');
        const secondStart = prefix.length + first.length + gap.length;
        const dataStream = `${prefix}${first}${gap}${second}\rTail\rAfter the anchor\r${T.SECTION_BREAK}`;
        const tableSource = Object.fromEntries(['first', 'last'].map((tableId) => [tableId, {
            tableId,
            align: TableAlignmentType.START,
            indent: { v: 0 },
            textWrap: TableTextWrapType.NONE,
            position: {
                positionH: { relativeFrom: ObjectRelativeFromH.PAGE },
                positionV: { relativeFrom: ObjectRelativeFromV.PAGE },
            },
            dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
            size: { type: TableSizeType.SPECIFIED, width: { v: 160 } },
            tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 160 } } }],
            tableRows: [{
                trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
                tableCells: [{}],
            }],
        }]));
        const workerModel = new DocumentDataModel({
            id: 'applied-worker-table-baseline',
            body: {
                dataStream,
                paragraphs: Array.from(dataStream.matchAll(/\r/g), (match, index) => ({
                    startIndex: match.index,
                    paragraphId: `p-${index}`,
                })),
                sectionBreaks: Array.from(dataStream.matchAll(/\n/g), (match, index) => ({
                    startIndex: match.index,
                    sectionId: `s-${index}`,
                })),
                tables: [
                    { tableId: 'first', startIndex: prefix.length, endIndex: prefix.length + first.length },
                    { tableId: 'last', startIndex: secondStart, endIndex: secondStart + second.length },
                ],
            },
            documentStyle: { documentFlavor: DocumentFlavor.MODERN },
            tableSource,
        });
        const mainModel = new DocumentDataModel(structuredClone(workerModel.getSnapshot()));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const locale = univer.__getInjector().get(LocaleService);
        locale.setDirection('ltr');
        const worker = new DocumentLayoutSession(workerModel, locale);
        const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), locale);
        const restartedMain = DocumentSkeleton.create(new DocumentViewModel(mainModel), locale);
        try {
            main.beginExternalLayout({ reason: 'initial' });
            const initial = worker.start({ reason: 'initial', continuousLayoutVersion: 'initial-complete' });
            let initialPublication = worker.step(initial, 0, 1);
            for (let step = 0; step < 100 && initialPublication.publication == null && !initialPublication.progress.complete; step++) {
                initialPublication = worker.step(initial, 0, 1);
            }
            expect(initialPublication.progress.complete).toBe(false);
            expect(initialPublication.publication).not.toBeNull();
            main.applyLayoutPublication(structuredClone(initialPublication.publication!), initialPublication.progress);
            expect(main.getAppliedContinuousLayoutVersion()).toBeUndefined();

            const complete = worker.step(initial, Number.POSITIVE_INFINITY);
            expect(complete.progress.complete).toBe(true);
            expect(complete.publication).not.toBeNull();
            main.applyLayoutPublication(structuredClone(complete.publication!), complete.progress);
            const initialPage = main.getSkeletonData()!.pages[0];
            const retainedTable = initialPage.skeTables.get('first');
            expect(retainedTable).toBeDefined();
            const initialLastTableEnd = initialPage.skeTables.get('last')!.ed;

            const anchor = dataStream.indexOf('Second table') + 2;
            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: anchor });
            edit.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
            const actions = JSONX.getInstance().editOp(edit.serialize(), ['body']);
            workerModel.apply(actions);
            mainModel.apply(actions);
            worker.resetDataModel(workerModel);
            main.getViewModel().reset(mainModel);
            const invalidation = { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 };

            // Main can finish its own tail layout before the Worker. A complete
            // Worker reply that it skips must not evict the last applied version.
            const skipped = worker.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor,
                invalidation,
                ...(protectedLayout
                    ? { acknowledgedLayoutVersion: main.getAppliedContinuousLayoutVersion() }
                    : { appliedLayoutVersion: main.getAppliedContinuousLayoutVersion() }),
                continuousLayoutVersion: 'unapplied-worker-reply',
            });
            const skippedResult = worker.step(skipped, Number.POSITIVE_INFINITY);
            expect(skippedResult.progress.complete).toBe(true);
            expect(skippedResult.publication?.kind).toBe('block');
            if (protectedLayout && skippedResult.publication?.kind === 'block') {
                expect(skippedResult.publication.block.baseLayoutVersion).toBeUndefined();
            }
            main.beginExternalLayout({
                reason: 'edit',
                protectedRange: protectedLayout ? { mode: 'continuous', startOffset: 0, endOffset: anchor } : undefined,
            });
            const generation = worker.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor,
                invalidation,
                appliedLayoutVersion: main.getAppliedContinuousLayoutVersion(),
                continuousLayoutVersion: 'edit-complete',
            });
            let firstPublication: LayoutPublication | undefined;
            let completed = false;
            for (let step = 0; step < 150; step++) {
                const result = worker.step(generation, 0, 1);
                if (result.publication != null) {
                    if (firstPublication == null) {
                        firstPublication = result.publication;
                        restartedMain.beginExternalLayout({ reason: 'edit' });
                        const before = restartedMain.getSkeletonData();
                        expect(restartedMain.applyLayoutPublication(
                            structuredClone(result.publication),
                            result.progress
                        ).requiresFullPublication).toBe(true);
                        expect(restartedMain.getSkeletonData()).toBe(before);
                    }
                    const application = main.applyLayoutPublication(structuredClone(result.publication), result.progress);
                    expect(application.requiresFullPublication).toBeFalsy();
                    if (protectedLayout && !result.progress.complete) {
                        expect(main.getSkeletonData()!.pages[0]).toBe(initialPage);
                        expect(main.getAppliedContinuousLayoutVersion()).toBe('initial-complete');
                        expect(initialPage.skeTables.get('last')?.ed).toBe(initialLastTableEnd);
                    }
                }
                if (result.progress.complete) {
                    completed = true;
                    break;
                }
            }
            expect(completed).toBe(true);
            if (firstPublication?.kind !== 'block') {
                throw new Error('Expected a continuous edit patch.');
            }
            expect(firstPublication.block.baseLayoutVersion).toBe('initial-complete');
            expect(firstPublication.block.flow.lineIndex).toBeGreaterThan(0);
            expect(firstPublication.block.skeTables.map(([id]) => id)).toEqual(['last']);
            expect(main.getAppliedContinuousLayoutVersion()).toBe('edit-complete');
            expect(main.getSkeletonData()!.pages[0].skeTables.get('first')).toBe(retainedTable);
            const page = worker.getPage(0);
            expect(page).not.toBeNull();
            const expectedGeometry = normalizeSkeleton(DocumentLayoutSession.hydratePage(page!, workerModel.getSnapshot()));
            expect(normalizeSkeleton(main.getSkeletonData()!.pages[0])).toEqual(expectedGeometry);

            const retry = worker.start({ reason: 'edit', anchor, priorityAnchor: anchor, invalidation });
            const fallback = worker.step(retry, Number.POSITIVE_INFINITY);
            expect(fallback.progress.complete).toBe(true);
            if (fallback.publication?.kind !== 'block') {
                throw new Error('Expected complete recovery geometry.');
            }
            expect(fallback.publication.block.baseLayoutVersion).toBeUndefined();
            restartedMain.applyLayoutPublication(structuredClone(fallback.publication), fallback.progress);
            expect(normalizeSkeleton(restartedMain.getSkeletonData()!.pages[0])).toEqual(expectedGeometry);
        } finally {
            restartedMain.dispose();
            main.dispose();
            worker.dispose();
            mainModel.dispose();
            workerModel.dispose();
            univer.dispose();
        }
    });

    it('publishes a pending Modern batch after a slow later block in the same slice', () => {
        let now = 0;
        let slowMeasurement = false;
        mockWorkerCanvas((content) => {
            if (!slowMeasurement && content.includes('☃')) {
                now += 300;
                slowMeasurement = true;
            }
        });
        const model = createDocumentModelWithStyle('Before\rFirst pending\r☃\rAfter\rLast\r', {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const univer = new Univer({ locale: LocaleType.EN_US });
        const locale = univer.__getInjector().get(LocaleService);
        locale.setDirection('ltr');
        const session = new DocumentLayoutSession(model, locale);
        const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
        try {
            const generation = session.start({ reason: 'initial' });
            expect(session.step(generation, 0, 1).publication?.kind).toBe('block');

            const result = session.step(generation, Number.POSITIVE_INFINITY, 2);

            expect(slowMeasurement).toBe(true);
            expect(result.progress.complete).toBe(false);
            expect(result.publication?.kind).toBe('block');
        } finally {
            clock.mockRestore();
            session.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('publishes a tail edit anchor promptly when an unchanged collapsed heading hides earlier paragraphs', () => {
        mockWorkerCanvas();
        const paragraphs = Array.from({ length: 100 }, (_, index) => `Paragraph ${index}`);
        const content = `${['Collapsed', 'Hidden', 'Visible', ...paragraphs].join('\r')}\r`;
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        const body = model.getBody()!;
        body.paragraphs = Array.from(content.matchAll(/\r/g), (match, index) => ({
            startIndex: match.index,
            paragraphId: `paragraph-${index}`,
            ...(index === 0 || index === 2 ? { paragraphStyle: { namedStyleType: NamedStyleType.HEADING_1 } } : {}),
            ...(index === 0 ? { headingCollapsed: true } : {}),
        }));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const locale = univer.__getInjector().get(LocaleService);
        locale.setDirection('ltr');
        const session = new DocumentLayoutSession(model, locale);
        try {
            const initial = session.start();
            expect(session.step(initial, Number.POSITIVE_INFINITY).progress.complete).toBe(true);
            const anchor = content.lastIndexOf('Paragraph 99') + 'Paragraph '.length;
            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: anchor });
            edit.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: '!' } });
            model.apply(JSONX.getInstance().editOp(edit.serialize(), ['body']));
            session.resetDataModel(model);
            const generation = session.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor,
                invalidation: { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 },
            });

            const results = Array.from({ length: 3 }, () => session.step(generation, 0, 1));

            expect(results.some(({ progress }) => progress.didPublishAnchor)).toBe(true);
        } finally {
            session.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('sends a small Worker suffix for an acknowledged edit near the end of a protected long document', () => {
        mockWorkerCanvas();
        const paragraphs = Array.from({ length: 600 }, (_, index) => `Paragraph ${index} can be edited.`);
        const content = `${paragraphs.join('\r')}\r`;
        const anchor = content.indexOf(paragraphs[590]) + 'Paragraph '.length;
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(420, Number.POSITIVE_INFINITY);
        const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
        const univer = new Univer({ locale: LocaleType.EN_US });
        const locale = univer.__getInjector().get(LocaleService);
        locale.setDirection('ltr');
        const worker = new DocumentLayoutSession(model, locale);
        const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), locale);
        try {
            const initial = worker.step(worker.start({ continuousLayoutVersion: 'v1' }), Number.POSITIVE_INFINITY);
            main.beginExternalLayout({ reason: 'initial' });
            main.applyLayoutPublication(structuredClone(initial.publication!), initial.progress);

            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: anchor });
            edit.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
            const actions = JSONX.getInstance().editOp(edit.serialize(), ['body']);
            model.apply(actions);
            mainModel.apply(actions);
            worker.resetDataModel(model);
            main.getViewModel().reset(mainModel);
            const invalidation = { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 };
            const base = main.getAppliedContinuousLayoutVersion();
            const begin = () => {
                main.beginExternalLayout({ reason: 'edit', protectedRange: { mode: 'continuous', startOffset: anchor, endOffset: anchor + 1 } });
                return worker.start({ reason: 'edit', anchor, priorityAnchor: anchor, invalidation, appliedLayoutVersion: base, continuousLayoutVersion: 'v2' });
            };
            let generation = begin();
            let cancelledDraft = false;
            let receivedFirst = false;
            for (let step = 0; step < 1300; step++) {
                const result = worker.step(generation, 0, 1);
                if (result.publication?.kind === 'block') {
                    if (!receivedFirst) {
                        receivedFirst = true;
                        expect(result.publication.block.flow.lineIndex).toBeGreaterThanOrEqual(589);
                        expect(result.publication.block.flow.lines.length).toBeLessThanOrEqual(2);
                    }
                    expect(main.applyLayoutPublication(structuredClone(result.publication), result.progress).requiresFullPublication).toBeFalsy();
                    if (!cancelledDraft && !result.progress.complete) {
                        cancelledDraft = true;
                        worker.cancel(generation);
                        main.cancelExternalLayout();
                        expect(main.getAppliedContinuousLayoutVersion()).toBe('v1');
                        generation = begin();
                    }
                }
                if (result.progress.complete) {
                    break;
                }
            }
            expect(receivedFirst).toBe(true);
            expect(cancelledDraft).toBe(true);
            expect(main.getAppliedContinuousLayoutVersion()).toBe('v2');
            const expected = DocumentLayoutSession.hydratePage(worker.getPage(0)!, model.getSnapshot());
            expect(normalizeSkeleton(main.getSkeletonData()!.pages[0])).toEqual(normalizeSkeleton(expected));
        } finally {
            main.dispose();
            worker.dispose();
            mainModel.dispose();
            model.dispose();
            univer.dispose();
        }
    });

    it('rebuilds every published batch when a late float rewinds already published lines', () => {
        mockWorkerCanvas();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const marker = DataStreamTreeTokenType.CUSTOM_BLOCK;
        const body = Array.from({ length: 108 }, (_, index) => {
            return `Paragraph ${index} with enough text to wrap near the floating object.${index === 38 ? marker : ''}\r`;
        }).join('');
        const model = createDocumentModelWithStyle(body, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(460, Number.POSITIVE_INFINITY);
        const snapshot = model.getSnapshot();
        const drawingId = 'late-float';
        snapshot.body!.customBlocks = [{ startIndex: body.indexOf(marker), blockId: drawingId }];
        snapshot.drawings = {
            [drawingId]: {
                drawingId,
                drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                unitId: snapshot.id,
                subUnitId: snapshot.id,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: {
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 80 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 100 },
                    size: { width: 155, height: 84 },
                },
            },
        };
        const locale = new LocaleService();
        const worker = new DocumentLayoutSession(model, locale);
        const main = DocumentSkeleton.create(new DocumentViewModel(model), locale);
        const independent = DocumentSkeleton.create(new DocumentViewModel(model), locale);
        try {
            main.beginExternalLayout({ reason: 'initial' });
            const generation = worker.start({ reason: 'initial', continuousLayoutVersion: 'opening' });
            let previousBlockCount = 0;
            let rewoundAfterPublication = false;
            let publications = 0;
            for (let step = 0; step < 750; step++) {
                const { publication, progress } = worker.step(generation, 0, 1);
                rewoundAfterPublication ||= publications > 0 && progress.processedBlockCount < previousBlockCount;
                previousBlockCount = progress.processedBlockCount;
                if (publication?.kind === 'block') {
                    publications++;
                    main.applyLayoutPublication(structuredClone(publication), progress);
                    const expected = DocumentLayoutSession.hydratePage(worker.getPage(0)!, snapshot);
                    expect(normalizeSkeleton(main.getSkeletonData()!.pages[0])).toEqual(normalizeSkeleton(expected));
                }
                if (progress.complete) {
                    break;
                }
            }
            expect(rewoundAfterPublication).toBe(true);
            expect(main.getAppliedContinuousLayoutVersion()).toBe('opening');
            independent.calculate();
            expect(normalizeSkeleton(main.getSkeletonData()!.pages[0].sections))
                .toEqual(normalizeSkeleton(independent.getSkeletonData()!.pages[0].sections));
        } finally {
            independent.dispose();
            main.dispose();
            worker.dispose();
            model.dispose();
            locale.dispose();
            clock.mockRestore();
        }
    });

    it('publishes and removes Modern footnotes and endnotes through the continuous completion packet', () => {
        mockWorkerCanvas();
        const seed = createParagraphLayoutTestBed('First￼ second￼', {
            documentStyle: { documentFlavor: DocumentFlavor.MODERN },
            body: { customRanges: [
                { rangeId: 'foot-reference', rangeType: CustomRangeType.FOOTNOTE, startIndex: 5, endIndex: 5, properties: { noteId: 'foot' } },
                { rangeId: 'end-reference', rangeType: CustomRangeType.ENDNOTE, startIndex: 13, endIndex: 13, properties: { noteId: 'end' } },
            ] },
            notes: {
                foot: { type: 'footnote', noteId: 'foot', body: { dataStream: 'Footnote content\r\n', paragraphs: [{ paragraphId: 'foot-p', startIndex: 16 }], sectionBreaks: [{ sectionId: 'foot-s', startIndex: 17 }] } },
                end: { type: 'endnote', noteId: 'end', body: { dataStream: 'Endnote content\r\n', paragraphs: [{ paragraphId: 'end-p', startIndex: 15 }], sectionBreaks: [{ sectionId: 'end-s', startIndex: 16 }] } },
            },
        });
        const { dataModel: model } = seed;
        const { localeService } = seed.ctx.docsConfig;
        const worker = new DocumentLayoutSession(model, localeService);
        const main = DocumentSkeleton.create(seed.viewModel, localeService);
        try {
            const initial = worker.step(worker.start({ reason: 'initial', continuousLayoutVersion: 'with-notes' }), Infinity);
            expect(initial.progress.complete).toBe(true);
            expect(initial.publication?.kind).toBe('block');
            main.beginExternalLayout({ reason: 'initial' });
            main.applyLayoutPublication(structuredClone(initial.publication!), initial.progress);
            const page = main.getSkeletonData()!.pages[0];
            expect(page.notes?.map((note) => note.noteId)).toEqual(['foot', 'end']);
            for (const note of page.notes!) {
                expect(note.parent).toBe(page);
                expect(note.page.parent).toBe(note);
            }

            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: 5 });
            edit.push({ t: TextXActionType.DELETE, len: 1 });
            edit.push({ t: TextXActionType.RETAIN, len: 7 });
            edit.push({ t: TextXActionType.DELETE, len: 1 });
            model.apply(JSONX.getInstance().editOp(edit.serialize(), ['body']));
            main.getViewModel().reset(model);
            worker.resetDataModel(model);
            main.beginExternalLayout({ reason: 'edit', protectedRange: { mode: 'continuous', startOffset: 5, endOffset: 13 } });
            const finished = worker.step(worker.start({
                reason: 'edit',
                anchor: 5,
                invalidation: { oldStart: 5, oldEnd: 14, newEnd: 12 },
                appliedLayoutVersion: 'with-notes',
                continuousLayoutVersion: 'without-notes',
            }), Infinity);
            expect(finished.progress.complete).toBe(true);
            expect(finished.publication?.kind).toBe('block');
            main.applyLayoutPublication(structuredClone(finished.publication!), finished.progress);
            expect(main.getAppliedContinuousLayoutVersion()).toBe('without-notes');
            expect(main.getSkeletonData()!.pages[0].notes).toBeUndefined();
            expect(main.getSkeletonData()!.pages[0].noteDecorations).toBeUndefined();
        } finally {
            main.dispose();
            worker.dispose();
            model.dispose();
        }
    });

    it.each([false, true])('publishes text after a page break following two incompatible packets (full recovery: %s)', (fullRecovery) => {
        mockWorkerCanvas();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const prefix = Array.from({ length: 6 }, (_, index) => `Before ${index} text.${DataStreamTreeTokenType.PARAGRAPH}`).join('');
        const suffix = Array.from({ length: 140 }, (_, index) => {
            return `Following ${index} uniquely named paragraph.${DataStreamTreeTokenType.PARAGRAPH}`;
        }).join('');
        const model = createDocumentModelWithStyle(prefix + DataStreamTreeTokenType.PAGE_BREAK + suffix, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(460, Infinity);
        const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
        const locale = new LocaleService();
        const worker = new DocumentLayoutSession(model, locale);
        const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), locale);
        const visiblePage = () => main.getSkeletonData()!.pages[0];
        const contains = (offset: number) => visiblePage().sections.some((section) =>
            section.columns.some((column) => column.lines.some((line) => line.st <= offset && offset <= line.ed))
        );
        try {
            main.beginExternalLayout({ reason: 'initial' });
            const initial = worker.step(worker.start({ reason: 'initial', continuousLayoutVersion: 'initial' }), Infinity);
            main.applyLayoutPublication(structuredClone(initial.publication!), initial.progress);
            const anchor = prefix.lastIndexOf('text.');
            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: anchor });
            edit.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
            const actions = JSONX.getInstance().editOp(edit.serialize(), ['body']);
            model.apply(actions);
            mainModel.apply(actions);
            worker.resetDataModel(model);
            main.getViewModel().reset(mainModel);
            const invalidation = { oldStart: anchor, oldEnd: anchor, newEnd: anchor + 1 };
            const options = { reason: 'edit' as const, anchor, invalidation };
            const local = main.startIncrementalLayout({
                ...options,
                priorityAnchor: anchor + 1,
                preserveInteractionWindow: true,
                reuseUnaffectedTail: false,
            });
            for (let step = 0; step < 100; step++) {
                if (main.stepIncrementalLayout(local, 0, 1).didPublishAnchor) {
                    break;
                }
            }
            expect(contains(prefix.length + 5)).toBe(false);
            const beginProtectedLayout = () => main.beginExternalLayout({
                reason: 'edit',
                protectedRange: { mode: 'continuous', startOffset: anchor, endOffset: prefix.length },
            });
            beginProtectedLayout();
            const visiblePrefix = normalizeSkeleton(visiblePage().sections);
            let generation = worker.start({ ...options, appliedLayoutVersion: 'initial', continuousLayoutVersion: 'edited' });
            let rejected = false;
            let deferred = 0;
            let publishedEarlyText = false;
            for (let step = 0; step < 500; step++) {
                const result = worker.step(generation, 0, 1);
                if (result.publication?.kind !== 'block') {
                    continue;
                }
                const packet = structuredClone(result.publication);
                if (fullRecovery && !rejected) {
                    expect(packet.block.baseLayoutVersion).toBe('initial');
                    packet.block.baseLayoutVersion = 'stale';
                    expect(main.applyLayoutPublication(packet, result.progress).requiresFullPublication).toBe(true);
                    expect(normalizeSkeleton(visiblePage().sections)).toEqual(visiblePrefix);
                    worker.cancel(generation);
                    main.cancelExternalLayout();
                    beginProtectedLayout();
                    generation = worker.start({ ...options, acknowledgedLayoutVersion: 'initial', continuousLayoutVersion: 'edited' });
                    rejected = true;
                    continue;
                }
                if (!result.progress.complete && deferred < 2 &&
                    (packet.block.flow.sectionIndex !== 0 || packet.block.flow.trailingSections.length > 0)) {
                    // Resource keys and their resources must enter the same visible layout.
                    packet.block.page.headerLayoutKey = 'future-header';
                    main.applyLayoutPublication(packet, result.progress);
                    expect(visiblePage().headerLayoutKey).not.toBe('future-header');
                    expect(contains(prefix.length + 5)).toBe(false);
                    deferred++;
                    continue;
                }
                main.applyLayoutPublication(packet, result.progress);
                if (result.progress.complete) {
                    break;
                }
                if (deferred === 2 && contains(prefix.length + 5)) {
                    publishedEarlyText = true;
                    expect(contains(prefix.length + suffix.indexOf('Following 15 ') + 5)).toBe(true);
                }
            }
            expect(deferred).toBe(2);
            expect(publishedEarlyText).toBe(true);
            expect(main.getAppliedContinuousLayoutVersion()).toBe('edited');
            const expected = DocumentLayoutSession.hydratePage(worker.getPage(0)!, mainModel.getSnapshot());
            expect(normalizeSkeleton(visiblePage())).toEqual(normalizeSkeleton(expected));
        } finally {
            main.dispose();
            worker.dispose();
            mainModel.dispose();
            model.dispose();
            locale.dispose();
            clock.mockRestore();
        }
    });

    const protectedFlowCases = [
        { embedded: 'prefix drawing', drawing: 'inline', publishesTail: true },
        { embedded: 'prefix polygon ending before the Worker tail', drawing: 'polygon', polygonBottom: 22, publishesTail: true },
        { embedded: 'rotated prefix polygon ending before the Worker tail', drawing: 'polygon', polygonBottom: 22, polygonAngle: 15, publishesTail: true },
        { embedded: 'prefix polygon in a continuous section', drawing: 'polygon', polygonBottom: 22, polygonSection: SectionType.CONTINUOUS, publishesTail: true },
        { embedded: 'prefix polygon in a next-page section', drawing: 'polygon', polygonBottom: 22, polygonSection: SectionType.NEXT_PAGE, publishesTail: true },
        { embedded: 'polygon reaching the Worker tail from a later section', drawing: 'polygon', polygonBottom: 4_000, polygonSection: SectionType.NEXT_PAGE, publishesTail: false },
        { embedded: 'prefix polygon extending into the Worker tail', drawing: 'polygon', polygonBottom: 8_000, publishesTail: false },
        { embedded: 'rotated drawing overlapping the tail', drawing: 'rotated', publishesTail: false },
        { embedded: 'margin-relative drawing after the edit and a page break', drawing: 'suffix', publishesTail: true },
        { embedded: 'square-wrapped drawing below the splice after a page break', drawing: 'suffix', wrap: 'below', publishesTail: true },
        { embedded: 'top-and-bottom wrapped drawing below the splice', drawing: 'suffix', wrap: 'below', wrapLayout: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM, publishesTail: true },
        { embedded: 'tight-wrapped drawing below the splice', drawing: 'suffix', wrap: 'below', wrapLayout: PositionedObjectLayoutType.WRAP_TIGHT, publishesTail: true },
        { embedded: 'through-wrapped drawing below the splice', drawing: 'suffix', wrap: 'below', wrapLayout: PositionedObjectLayoutType.WRAP_THROUGH, publishesTail: true },
        { embedded: 'square-wrapped drawing crossing subsequent splices', drawing: 'suffix', wrap: 'later', publishesTail: true },
        { embedded: 'square-wrapped drawing resuming after a deferred drawing change', drawing: 'suffix', wrap: 'later', deferOnce: 'drawing', publishesTail: true },
        { embedded: 'square-wrapped drawing resuming after a deferred column change', drawing: 'suffix', wrap: 'later', deferOnce: 'column', publishesTail: true },
        { embedded: 'top-and-bottom wrapped drawing crossing subsequent splices', drawing: 'suffix', wrap: 'later', wrapLayout: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM, publishesTail: true },
        { embedded: 'square-wrapped drawing whose text distance reaches the retained lines', drawing: 'suffix', wrap: 'crossing', publishesTail: false },
        { embedded: 'progressively published drawing interrupted by a remote edit', drawing: 'suffix', publishesTail: true, interrupt: true },
        { embedded: 'margin-relative prefix drawing after a page break', drawing: 'prefix', publishesTail: true },
        { embedded: 'clipped prefix column group', columns: 'clipped', publishesTail: true },
        { embedded: 'unclipped prefix column group with ordinary text', columns: 'unclipped', publishesTail: true },
        { embedded: 'unclipped prefix column group followed by a new group in the Worker tail', columns: 'two', publishesTail: true },
        { embedded: 'unclipped prefix column group with a shadow reaching the tail', columns: 'shadow', publishesTail: false },
    ];

    function createProtectedFlowTestBed({ drawing, columns, wrap, wrapLayout, polygonBottom, polygonAngle, polygonSection }: (typeof protectedFlowCases)[number]) {
        const T = DataStreamTreeTokenType;
        const afterPageBreak = drawing === 'prefix' || drawing === 'suffix' || drawing === 'polygon';
        const columnStream = (left: string, right: string) =>
            [T.COLUMN_GROUP_START, T.COLUMN_START, left, T.PARAGRAPH, T.COLUMN_END, T.COLUMN_START, right, T.PARAGRAPH, T.COLUMN_END, T.COLUMN_GROUP_END].join('');
        const laterColumns = columns === 'two' ? columnStream('Later left', 'Later right') : '';
        const prefix = columns != null
            ? columnStream('Left', 'Right')
            : afterPageBreak
                ? Array.from({ length: 68 }, (_, index) => `Before break ${index}${index === 0 && drawing === 'polygon' && polygonSection == null ? T.CUSTOM_BLOCK : ''} on the first page.\r`).join('') + (polygonSection == null ? T.PAGE_BREAK : T.SECTION_BREAK)
                : `Introduction ${T.CUSTOM_BLOCK} before the edit.\r`;
        const lead = drawing === 'prefix' || polygonSection != null ? `Lead ${T.CUSTOM_BLOCK}.\r` : 'Lead.\r';
        const content = prefix + lead + Array.from({ length: 90 }, (_, index) => {
            const marker = drawing === 'suffix' && index === 24 ? T.CUSTOM_BLOCK : '';
            const nextGroup = index === 24 ? laterColumns : '';
            return `Paragraph ${index} renders the text following the embedded block.${marker}\r${nextGroup}`;
        }).join('');
        const seedModel = createDocumentModelWithStyle(content, {});
        const snapshot = seedModel.getSnapshot();
        const drawingId = 'picture';
        if (polygonSection != null) {
            snapshot.body!.dataStream = content + T.SECTION_BREAK;
            snapshot.body!.paragraphs = Array.from(content.matchAll(/\r/g), (match, index) => ({
                startIndex: match.index,
                paragraphId: `paragraph-${index}`,
            }));
            snapshot.body!.sectionBreaks = [
                { startIndex: prefix.length - 1, sectionId: 'before-polygon' },
                { startIndex: content.length, sectionId: 'with-polygon', sectionType: polygonSection },
            ];
        }
        const groupId = 'early-columns';
        const laterGroupId = 'later-columns';
        if (columns != null) {
            snapshot.body!.columnGroups = [{
                startIndex: 0,
                endIndex: prefix.length,
                columnGroupId: groupId,
                ...(columns === 'clipped' ? {} : { clipContent: BooleanNumber.FALSE }),
                gap: { v: 12 },
                layout: ColumnLayoutType.FIXED,
                responsive: ColumnResponsiveType.SHRINK,
                columns: [
                    { columnId: 'left', widthRatio: 1, minWidth: { v: 40 } },
                    { columnId: 'right', widthRatio: 1, minWidth: { v: 40 } },
                ],
            }];
            if (laterColumns) {
                const startIndex = content.indexOf(laterColumns);
                snapshot.body!.columnGroups.push({
                    ...snapshot.body!.columnGroups[0],
                    startIndex,
                    endIndex: startIndex + laterColumns.length,
                    columnGroupId: laterGroupId,
                });
            }
            if (columns === 'shadow') {
                const start = content.indexOf('Left');
                snapshot.body!.textRuns = [{
                    st: start,
                    ed: start + 'Left'.length,
                    ts: { outerShadow: { color: '#000000', blurRadius: 4, distance: 3_000, direction: 90 } },
                }];
            }
        } else {
            snapshot.body!.customBlocks = [{ startIndex: content.indexOf(T.CUSTOM_BLOCK), blockId: drawingId }];
            let layoutType = PositionedObjectLayoutType.WRAP_NONE;
            if (wrap) {
                layoutType = wrapLayout ?? PositionedObjectLayoutType.WRAP_SQUARE;
            } else if (drawing === 'polygon') {
                layoutType = PositionedObjectLayoutType.WRAP_POLYGON;
            } else if (drawing === 'inline') {
                layoutType = PositionedObjectLayoutType.INLINE;
            }
            snapshot.drawings = {
                [drawingId]: {
                    drawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: snapshot.id,
                    subUnitId: snapshot.id,
                    layoutType,
                    ...(wrap === 'crossing' ? { distT: 1_200 } : {}),
                    ...(polygonBottom == null
                        ? {}
                        : {
                            start: [0, 8],
                            lineTo: [[24, 8], [24, polygonBottom], [0, polygonBottom], [0, 8]],
                        }),
                    docTransform: {
                        angle: drawing === 'rotated' ? 90 : (polygonAngle ?? 0),
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: {
                            relativeFrom: afterPageBreak && !wrap ? ObjectRelativeFromV.MARGIN : ObjectRelativeFromV.PARAGRAPH,
                            posOffset: wrap ? (wrap === 'later' ? 1_700 : 300) : 0,
                        },
                        size: { width: drawing === 'rotated' ? 5_000 : 24, height: 14 },
                    },
                },
            };
        }
        const { injector, dataModel: workerModel } = createParagraphLayoutTestBed('', {
            ...snapshot,
            body: { ...snapshot.body },
            documentStyle: { ...snapshot.documentStyle },
        });
        workerModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        workerModel.updateDocumentDataPageSize(450, Number.POSITIVE_INFINITY);
        const mainModel = injector.createInstance(DocumentDataModel, structuredClone(workerModel.getSnapshot()));
        const locale = injector.get(LocaleService);
        locale.setDirection('ltr');
        const worker = injector.createInstance(DocumentLayoutSession, workerModel, locale);
        const main = DocumentSkeleton.create(injector.createInstance(DocumentViewModel, mainModel), locale);
        const visiblePage = () => main.getSkeletonData()!.pages[0];
        const visibleLines = () => visiblePage().sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
        const visibleElement = () => columns != null
            ? visiblePage().skeColumnGroups.get(groupId)
            : visiblePage().skeDrawings.get(drawingId);
        const tailOffset = content.indexOf('Paragraph 35') + 1;
        const laterTailOffset = content.indexOf('Paragraph 72') + 1;
        const isOffsetVisible = (offset: number) => visibleLines().some((line) => line.st <= offset && offset <= line.ed);
        const insertText = (offset: number, text: string) => {
            const edit = injector.createInstance(TextX);
            edit.push({ t: TextXActionType.RETAIN, len: offset });
            edit.push({ t: TextXActionType.INSERT, len: text.length, body: { dataStream: text } });
            const actions = JSONX.getInstance().editOp(edit.serialize(), ['body']);
            workerModel.apply(actions);
            mainModel.apply(actions);
            worker.resetDataModel(workerModel);
            main.getViewModel().reset(mainModel);
            return { oldStart: offset, oldEnd: offset, newEnd: offset + text.length };
        };
        return {
            content,
            drawingId,
            laterGroupId,
            laterColumns,
            snapshot,
            workerModel,
            worker,
            main,
            visiblePage,
            visibleLines,
            visibleElement,
            tailOffset,
            laterTailOffset,
            isOffsetVisible,
            insertText,
            dispose() {
                main.dispose();
                worker.dispose();
                mainModel.dispose();
                seedModel.dispose();
            },
        };
    }

    function resumeAfterRemoteEdit(
        { main, worker, tailOffset, insertText }: ReturnType<typeof createProtectedFlowTestBed>,
        generation: number,
        anchor: number,
        baseline: string | undefined
    ): void {
        const discarded = worker.step(generation, Number.POSITIVE_INFINITY, 24);
        expect(discarded.publication?.kind).toBe('block');
        expect(discarded.progress.complete).toBe(false);
        worker.cancel(generation);
        main.cancelExternalLayout();
        expect(main.getAppliedContinuousLayoutVersion()).toBe(baseline);

        // The remote edit changes a line in the now-visible Worker tail
        // while another serialized publication is still in flight.
        const remoteAnchor = tailOffset + 'Paragraph '.length;
        const remoteInvalidation = insertText(remoteAnchor, 'remote ');
        const localWindow = main.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor,
            invalidation: remoteInvalidation,
            preserveInteractionWindow: true,
            reuseUnaffectedTail: false,
        });
        let localProgress = main.stepIncrementalLayout(localWindow, 0, 1);
        for (let step = 0; step < 350 && !localProgress.didPublishAnchor; step++) {
            localProgress = main.stepIncrementalLayout(localWindow, 0, 1);
        }
        expect(localProgress.didPublishAnchor).toBe(true);
        main.beginExternalLayout({
            reason: 'edit',
            protectedRange: { mode: 'continuous', startOffset: anchor, endOffset: localProgress.stableLaidOutThrough },
        });
        const resumed = worker.start({
            reason: 'edit',
            anchor: remoteAnchor,
            priorityAnchor: anchor,
            invalidation: remoteInvalidation,
            appliedLayoutVersion: baseline,
            continuousLayoutVersion: 'v3',
        });
        let result = worker.step(resumed, 0, 1);
        for (let step = 0; step < 180; step++) {
            if (result.publication != null) {
                expect(main.applyLayoutPublication(structuredClone(result.publication), result.progress).requiresFullPublication).toBeFalsy();
            }
            if (result.progress.complete) {
                break;
            }
            result = worker.step(resumed, 0, 1);
        }
        expect(result.progress.complete).toBe(true);
    }

    it.each(protectedFlowCases)('handles protected foreground progress with a $embedded', (scenario) => {
        mockWorkerCanvas();
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        const bed = createProtectedFlowTestBed(scenario);
        const { drawing, publishesTail, interrupt, wrap, deferOnce } = scenario;
        const {
            content,
            drawingId,
            laterGroupId,
            laterColumns,
            snapshot,
            workerModel,
            worker,
            main,
            visiblePage,
            visibleLines,
            visibleElement,
            tailOffset,
            laterTailOffset,
            isOffsetVisible,
            insertText,
        } = bed;
        try {
            const initial = worker.step(worker.start({ reason: 'initial', continuousLayoutVersion: 'v1' }), Number.POSITIVE_INFINITY);
            main.beginExternalLayout({ reason: 'initial' });
            main.applyLayoutPublication(structuredClone(initial.publication!), initial.progress);
            const baseline = main.getAppliedContinuousLayoutVersion();
            expect(baseline).toBe('v1');

            const anchor = content.indexOf('Paragraph 15') + 'Paragraph '.length;
            const invalidation = insertText(anchor, 'X');
            const drawingOffset = content.indexOf(DataStreamTreeTokenType.CUSTOM_BLOCK) + 1; // The edit inserts one character before the suffix anchor.
            const foregroundGeneration = main.startIncrementalLayout({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor + 1,
                invalidation,
                preserveInteractionWindow: true,
                reuseUnaffectedTail: false,
            });
            let foregroundProgress = main.stepIncrementalLayout(foregroundGeneration, 0, 1);
            for (let step = 0; step < 180 && !foregroundProgress.didPublishAnchor; step++) {
                foregroundProgress = main.stepIncrementalLayout(foregroundGeneration, 0, 1);
            }
            expect(foregroundProgress.didPublishAnchor).toBe(true);
            expect(foregroundProgress.complete).toBe(false);
            expect(isOffsetVisible(tailOffset)).toBe(false);
            const foregroundElement = normalizeSkeleton(visibleElement());
            if (drawing === 'suffix') {
                expect(foregroundElement).toBeUndefined();
            } else {
                expect(foregroundElement).toBeDefined();
            }
            const protectedEnd = foregroundProgress.stableLaidOutThrough;
            const protectedLines = visibleLines().filter((line) => line.ed <= protectedEnd);
            const protectedGeometry = normalizeSkeleton(protectedLines);
            main.beginExternalLayout({ reason: 'edit', protectedRange: { mode: 'continuous', startOffset: anchor, endOffset: protectedEnd } });
            const generation = worker.start({
                reason: 'edit',
                anchor,
                priorityAnchor: anchor,
                invalidation,
                appliedLayoutVersion: baseline,
                continuousLayoutVersion: 'v2',
            });
            let intermediateCount = 0;
            let publishedTail = false;
            let publishedLaterTail = false;
            let publishedDrawingWithAnchor = false;
            let checkedWrapBoundary = false;
            let deferredPublication = false;
            let publishedLaterGroup = false;
            let stoppedBeforeCompletion = false;
            for (let step = 0; step < 350; step++) {
                const result = worker.step(generation, 0, 1);
                if (result.publication?.kind === 'block') {
                    if (intermediateCount === 0) {
                        expect(result.publication.block.baseLayoutVersion).toBe('v1');
                    }
                    const transferred = structuredClone(result.publication);
                    if (deferOnce && publishedDrawingWithAnchor && !deferredPublication && !result.progress.complete) {
                        // The next publication restores compatible geometry,
                        // but its wire delta starts after this hidden batch.
                        if (deferOnce === 'drawing') {
                            transferred.block.skeDrawings.find(([id]) => id === drawingId)![1].aTop += 20;
                        } else {
                            transferred.block.flow.column.width += 20;
                        }
                        const visibleEnd = visiblePage().ed;
                        expect(main.applyLayoutPublication(transferred, result.progress).requiresFullPublication).toBeFalsy();
                        expect(visiblePage().ed).toBe(visibleEnd);
                        deferredPublication = true;
                        continue;
                    }
                    expect(main.applyLayoutPublication(transferred, result.progress).requiresFullPublication).toBeFalsy();
                    if (!result.progress.complete) {
                        intermediateCount++;
                        publishedTail ||= isOffsetVisible(tailOffset);
                        publishedLaterTail ||= isOffsetVisible(laterTailOffset);
                        expect(normalizeSkeleton(visibleLines().slice(0, protectedLines.length))).toEqual(protectedGeometry);
                        if (drawing === 'suffix') {
                            const workerDrawing = result.publication.block.skeDrawings.find(([id]) => id === drawingId)?.[1];
                            if (wrap && workerDrawing != null && !checkedWrapBoundary) {
                                const { flow } = result.publication.block;
                                const first = flow.lines.find((line) => line.st > protectedEnd)!;
                                const spliceTop = flow.section.top + first.top;
                                expect(workerDrawing.aTop).toBeGreaterThan(spliceTop);
                                expect(workerDrawing.aTop - (snapshot.drawings?.[drawingId].distT ?? 0) > spliceTop).toBe(wrap !== 'crossing');
                                checkedWrapBoundary = true;
                            }
                            const drawingGeometry = visiblePage().skeDrawings.get(drawingId);
                            expect(drawingGeometry != null).toBe(isOffsetVisible(drawingOffset));
                            if (drawingGeometry != null) {
                                expect(workerDrawing).toBeDefined();
                                expect(drawingGeometry.aTop).toBe(workerDrawing?.aTop);
                                publishedDrawingWithAnchor = true;
                            }
                        } else {
                            expect(normalizeSkeleton(visibleElement())).toEqual(foregroundElement);
                            const laterGroup = visiblePage().skeColumnGroups.get(laterGroupId);
                            if (laterGroup != null) {
                                expect(isOffsetVisible(laterGroup.st)).toBe(true);
                                expect(laterGroup.parent).toBe(visiblePage());
                                publishedLaterGroup = true;
                            }
                        }
                        if (interrupt && publishedDrawingWithAnchor && publishedTail) {
                            stoppedBeforeCompletion = true;
                            break;
                        }
                    }
                }
                if (result.progress.complete) {
                    break;
                }
            }
            expect(intermediateCount).toBeGreaterThan(1);
            expect(publishedTail).toBe(publishesTail);
            if (wrap === 'later') {
                expect(publishedLaterTail).toBe(true);
            }
            if (deferOnce) {
                expect(deferredPublication).toBe(true);
            }
            if (drawing === 'suffix') {
                expect(publishedDrawingWithAnchor).toBe(publishesTail);
            }
            if (wrap) {
                expect(checkedWrapBoundary).toBe(true);
            }
            if (laterColumns) {
                expect(publishedLaterGroup).toBe(true);
            }
            if (interrupt) {
                expect(stoppedBeforeCompletion).toBe(true);
                resumeAfterRemoteEdit(bed, generation, anchor, baseline);
            }
            expect(isOffsetVisible(tailOffset)).toBe(true);
            expect(visibleElement()).toBeDefined();
            expect(main.getAppliedContinuousLayoutVersion()).toBe(interrupt ? 'v3' : 'v2');
            const expected = DocumentLayoutSession.hydratePage(worker.getPage(0)!, workerModel.getSnapshot());
            const visibleGeometry = normalizeSkeleton(visiblePage());
            expect(visibleGeometry).toEqual(normalizeSkeleton(expected));
            if (interrupt) {
                main.makeDirty(true);
                main.calculate();
                expect(visibleGeometry).toEqual(normalizeSkeleton(visiblePage()));
            }
        } finally {
            clock.mockRestore();
            bed.dispose();
        }
    });

    it.each([
        { interruption: 'waiting batch', pendingWork: 14, editedParagraph: 12, serialized: false },
        { interruption: 'serialized but unapplied patch', pendingWork: 24, editedParagraph: 15, serialized: true },
    ])('keeps all Modern paragraphs when a remote edit interrupts a $interruption', ({
        pendingWork,
        editedParagraph,
        serialized,
    }) => {
        mockWorkerCanvas();
        const content = Array.from({ length: 72 }, (_, index) => `Paragraph ${index} has a unique label.\r`).join('');
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        model.updateDocumentDataPageSize(420, Number.POSITIVE_INFINITY);
        const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
        const locale = new LocaleService();
        const worker = new DocumentLayoutSession(model, locale);
        const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), locale);
        const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
        try {
            const initial = worker.start({ reason: 'initial' });
            const first = worker.step(initial, 0);
            if (first.publication == null) {
                throw new Error('Expected initial Worker geometry.');
            }
            main.beginExternalLayout({ reason: 'initial' });
            main.applyLayoutPublication(structuredClone(first.publication), first.progress);
            const interrupted = worker.step(initial, Number.POSITIVE_INFINITY, pendingWork);
            expect(interrupted.publication?.kind).toBe(serialized ? 'block' : undefined);

            const anchor = content.indexOf(`Paragraph ${editedParagraph} has`) + 'Paragraph '.length;
            expect(interrupted.progress.laidOutThrough).toBeGreaterThan(anchor);
            worker.cancel(initial);
            main.cancelExternalLayout();

            const inserted = 'remote ';
            const edit = new TextX();
            edit.push({ t: TextXActionType.RETAIN, len: anchor });
            edit.push({ t: TextXActionType.INSERT, len: inserted.length, body: { dataStream: inserted } });
            const actions = JSONX.getInstance().editOp(edit.serialize(), ['body']);
            model.apply(actions);
            mainModel.apply(actions);
            worker.resetDataModel(model);
            main.getViewModel().reset(mainModel);

            const invalidation = { oldStart: anchor, oldEnd: anchor, newEnd: anchor + inserted.length };
            // Main protects the local caret at the start while the Worker lays out the remote edit.
            const foreground = main.startIncrementalLayout({
                reason: 'edit',
                anchor: 0,
                priorityAnchor: 0,
                invalidation,
                preserveInteractionWindow: true,
                reuseUnaffectedTail: false,
            });
            const foregroundProgress = main.stepIncrementalLayout(foreground, Number.POSITIVE_INFINITY, 5);
            expect(foregroundProgress.didPublishAnchor).toBe(true);
            expect(foregroundProgress.stableLaidOutThrough).toBeGreaterThanOrEqual(0);
            expect(foregroundProgress.laidOutThrough).toBeLessThan(anchor);
            main.beginExternalLayout({
                reason: 'edit',
                protectedRange: { mode: 'continuous', startOffset: 0, endOffset: foregroundProgress.stableLaidOutThrough },
            });

            const resumed = worker.start({ reason: 'edit', anchor, priorityAnchor: anchor, invalidation });
            let result = worker.step(resumed, 0);
            for (let step = 0; step < 100; step++) {
                if (result.publication != null) {
                    main.applyLayoutPublication(structuredClone(result.publication), result.progress);
                }
                if (result.progress.complete) {
                    break;
                }
                result = worker.step(resumed, 0);
            }
            expect(result.progress.complete).toBe(true);
            const received = main.getSkeletonData();
            const page = worker.getPage(0);
            if (page == null) {
                throw new Error('Expected the final Worker page.');
            }
            const workerPage = DocumentLayoutSession.hydratePage(page, model.getSnapshot());
            main.makeDirty(true);
            main.calculate();
            const expected = main.getSkeletonData();
            expect(normalizeSkeleton(workerPage)).toEqual(normalizeSkeleton(expected?.pages[0]));
            expect(normalizeSkeleton(received)).toEqual(normalizeSkeleton(expected));
        } finally {
            clock.mockRestore();
            worker.dispose();
            main.dispose();
            model.dispose();
            mainModel.dispose();
            locale.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('preserves rich elements with bounded deferred snapshots across Worker transport (%s)', (flavor) => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const T = DataStreamTreeTokenType;
        const documentId = 'worker-rich-elements';
        const bodyDrawingId = 'worker-rich-elements-body-drawing';
        const tableDrawingId = 'worker-rich-elements-table-drawing';
        const columnDrawingId = 'worker-rich-elements-column-drawing';
        const headerDrawingId = 'worker-rich-elements-header-drawing';
        const footerDrawingId = 'worker-rich-elements-footer-drawing';
        const tableId = 'worker-rich-elements-table';
        const columnTableId = 'worker-rich-elements-column-table';
        const columnGroupId = 'worker-rich-elements-columns';
        const intro = `List paragraph${T.PARAGRAPH}`;
        const drawingParagraph = `Before ${T.CUSTOM_BLOCK} after${T.PARAGRAPH}`;
        const tableCellText = `Table ${T.CUSTOM_BLOCK} cell content crosses the Worker transport.`;
        const tableStream = [
            T.TABLE_START,
            T.TABLE_ROW_START,
            T.TABLE_CELL_START,
            tableCellText,
            T.PARAGRAPH,
            T.SECTION_BREAK,
            T.TABLE_CELL_END,
            T.TABLE_ROW_END,
            T.TABLE_END,
        ].join('');
        const columnTableStream = [
            T.TABLE_START,
            T.TABLE_ROW_START,
            T.TABLE_CELL_START,
            `Nested column table${T.PARAGRAPH}`,
            T.SECTION_BREAK,
            T.TABLE_CELL_END,
            T.TABLE_ROW_END,
            T.TABLE_END,
        ].join('');
        const columnGroupStream = [
            T.COLUMN_GROUP_START,
            T.COLUMN_START,
            `Left ${T.CUSTOM_BLOCK} column${T.PARAGRAPH}`,
            columnTableStream,
            T.PARAGRAPH,
            T.COLUMN_END,
            T.COLUMN_START,
            `Right column${T.PARAGRAPH}`,
            T.COLUMN_END,
            T.COLUMN_GROUP_END,
        ].join('');
        const trailing = Array.from(
            { length: 24 },
            (_, index) => `Trailing paragraph ${index} fills another physical page.${T.PARAGRAPH}`
        ).join('');
        const dataStream = `${intro}${drawingParagraph}${tableStream}${T.PARAGRAPH}${columnGroupStream}${T.PARAGRAPH}${trailing}${T.SECTION_BREAK}`;
        const tableStart = dataStream.indexOf(T.TABLE_START);
        const columnTableStart = dataStream.indexOf(T.TABLE_START, tableStart + 1);
        const columnGroupStart = dataStream.indexOf(T.COLUMN_GROUP_START);
        const bodyDrawingStart = dataStream.indexOf(T.CUSTOM_BLOCK);
        const tableDrawingStart = dataStream.indexOf(T.CUSTOM_BLOCK, bodyDrawingStart + 1);
        const columnDrawingStart = dataStream.indexOf(T.CUSTOM_BLOCK, tableDrawingStart + 1);
        const paragraphs = [...dataStream.matchAll(new RegExp(T.PARAGRAPH, 'g'))].map((match, index) => ({
            startIndex: match.index,
            paragraphId: `worker-rich-elements-paragraph-${index}`,
            ...(index === 0
                ? {
                    bullet: {
                        listId: 'worker-rich-elements-list',
                        listType: PresetListType.ORDER_LIST,
                        nestingLevel: 0,
                    },
                }
                : {}),
        }));
        const snapshot = {
            id: documentId,
            body: {
                dataStream,
                paragraphs,
                sectionBreaks: [
                    {
                        sectionId: 'worker-rich-elements-cell-section',
                        startIndex: tableStart + tableStream.indexOf(T.SECTION_BREAK),
                    },
                    {
                        sectionId: 'worker-rich-elements-column-cell-section',
                        startIndex: columnTableStart + columnTableStream.indexOf(T.SECTION_BREAK),
                    },
                    {
                        sectionId: 'worker-rich-elements-body-section',
                        startIndex: dataStream.length - 1,
                        defaultHeaderId: 'worker-rich-elements-header',
                        defaultFooterId: 'worker-rich-elements-footer',
                    },
                ],
                customBlocks: [
                    { startIndex: bodyDrawingStart, blockId: bodyDrawingId },
                    { startIndex: tableDrawingStart, blockId: tableDrawingId },
                    { startIndex: columnDrawingStart, blockId: columnDrawingId },
                ],
                tables: [
                    { startIndex: tableStart, endIndex: tableStart + tableStream.length, tableId },
                    {
                        startIndex: columnTableStart,
                        endIndex: columnTableStart + columnTableStream.length,
                        tableId: columnTableId,
                    },
                ],
                columnGroups: [{
                    startIndex: columnGroupStart,
                    endIndex: columnGroupStart + columnGroupStream.length - 1,
                    columnGroupId,
                    gap: { v: 12 },
                    layout: ColumnLayoutType.FIXED,
                    responsive: ColumnResponsiveType.SHRINK,
                    columns: [
                        { columnId: 'worker-rich-elements-left', widthRatio: 1, minWidth: { v: 40 } },
                        { columnId: 'worker-rich-elements-right', widthRatio: 1, minWidth: { v: 40 } },
                    ],
                }],
            },
            tableSource: {
                [tableId]: {
                    tableId,
                    description: 'large-table-source-payload'.repeat(1_000),
                    align: TableAlignmentType.CENTER,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 220 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 220 } } }],
                    tableRows: [{
                        trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
                        tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
                    }],
                },
                [columnTableId]: {
                    tableId: columnTableId,
                    align: TableAlignmentType.START,
                    indent: { v: 0 },
                    textWrap: TableTextWrapType.NONE,
                    position: {
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                    },
                    dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                    size: { type: TableSizeType.SPECIFIED, width: { v: 90 } },
                    tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 90 } } }],
                    tableRows: [{
                        trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
                        tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
                    }],
                },
            },
            drawings: {
                [bodyDrawingId]: {
                    drawingId: bodyDrawingId,
                    description: 'large-drawing-source-payload'.repeat(1_000),
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: documentId,
                    subUnitId: documentId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 80, height: 40 },
                    },
                },
                [tableDrawingId]: {
                    drawingId: tableDrawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: documentId,
                    subUnitId: documentId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 30, height: 20 },
                    },
                },
                [columnDrawingId]: {
                    drawingId: columnDrawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: documentId,
                    subUnitId: documentId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 25, height: 18 },
                    },
                },
                [headerDrawingId]: {
                    drawingId: headerDrawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: documentId,
                    subUnitId: documentId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 20, height: 12 },
                    },
                },
                [footerDrawingId]: {
                    drawingId: footerDrawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: documentId,
                    subUnitId: documentId,
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                        size: { width: 20, height: 12 },
                    },
                },
            },
            drawingsOrder: [
                bodyDrawingId,
                tableDrawingId,
                columnDrawingId,
                headerDrawingId,
                footerDrawingId,
            ],
            headers: {
                'worker-rich-elements-header': {
                    headerId: 'worker-rich-elements-header',
                    body: {
                        dataStream: `Header ${T.CUSTOM_BLOCK} content${T.PARAGRAPH}${T.SECTION_BREAK}`,
                        paragraphs: [{ startIndex: 16, paragraphId: 'worker-rich-elements-header-paragraph' }],
                        sectionBreaks: [{ startIndex: 17, sectionId: 'worker-rich-elements-header-section' }],
                        customBlocks: [{ startIndex: 7, blockId: headerDrawingId }],
                    },
                },
            },
            footers: {
                'worker-rich-elements-footer': {
                    footerId: 'worker-rich-elements-footer',
                    body: {
                        dataStream: `Footer ${T.CUSTOM_BLOCK} content${T.PARAGRAPH}${T.SECTION_BREAK}`,
                        paragraphs: [{ startIndex: 16, paragraphId: 'worker-rich-elements-footer-paragraph' }],
                        sectionBreaks: [{ startIndex: 17, sectionId: 'worker-rich-elements-footer-section' }],
                        customBlocks: [{ startIndex: 7, blockId: footerDrawingId }],
                    },
                },
            },
            documentStyle: {
                documentFlavor: flavor,
                pageSize: { width: 280, height: 220 },
                marginTop: 20,
                marginBottom: 20,
                marginLeft: 20,
                marginRight: 20,
                marginHeader: 10,
                marginFooter: 10,
            },
        };
        const sourceModel = new DocumentDataModel(structuredClone(snapshot));
        const targetModel = new DocumentDataModel(structuredClone(snapshot));
        const incrementalModel = new DocumentDataModel(structuredClone(snapshot));
        const synchronousModel = new DocumentDataModel(structuredClone(snapshot));
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(sourceModel, localeService);
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        const incrementalSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(incrementalModel),
            new LocaleService()
        );
        const synchronousSkeleton = DocumentSkeleton.create(
            new DocumentViewModel(synchronousModel),
            new LocaleService()
        );
        expect(incrementalSkeleton.getViewModel().getTableByStartIndex(tableStart)?.tableSource.tableId).toBe(tableId);
        expect(incrementalSkeleton.getViewModel().getColumnGroupByStartIndex(columnGroupStart)?.columnGroup.columnGroupId)
            .toBe(columnGroupId);
        synchronousSkeleton.calculate();
        const incrementalGeneration = incrementalSkeleton.startIncrementalLayout({ reason: 'initial' });
        let incrementalProgress = incrementalSkeleton.stepIncrementalLayout(incrementalGeneration, 0);
        for (let step = 0; step < 2_000 && !incrementalProgress.complete; step++) {
            incrementalProgress = incrementalSkeleton.stepIncrementalLayout(incrementalGeneration, 0);
        }
        expect(incrementalProgress.complete).toBe(true);
        if (flavor === DocumentFlavor.MODERN) {
            targetSkeleton.calculate();
        }
        targetSkeleton.beginExternalLayout({
            reason: 'initial',
            protectedRange: flavor === DocumentFlavor.MODERN
                ? { mode: 'continuous', startOffset: 0, endOffset: dataStream.length }
                : undefined,
        });

        const protectedPages = normalizeSkeleton(targetSkeleton.getSkeletonData()?.pages);
        const generation = session.start({ reason: 'initial' });
        const publicationPayloads: string[] = [];
        let result = session.step(generation, 0);
        for (let step = 0; step < 2_000; step++) {
            if (result.publication != null) {
                publicationPayloads.push(JSON.stringify(result.publication));
                targetSkeleton.applyLayoutPublication(structuredClone(result.publication), result.progress);
                if (result.publication.kind === 'block' && !result.progress.complete) {
                    expect(targetSkeleton.getAppliedContinuousLayoutVersion()).toBeUndefined();
                    expect(normalizeSkeleton(targetSkeleton.getSkeletonData()?.pages))
                        .toEqual(protectedPages);
                }
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0);
        }

        expect(result.progress).toMatchObject({ complete: true, cancelled: false });
        if (flavor === DocumentFlavor.MODERN) {
            expect(result.progress.pageCount).toBe(1);
        } else {
            expect(result.progress.pageCount).toBeGreaterThan(1);
        }
        expect(publicationPayloads.join('')).toContain(bodyDrawingId);
        expect(publicationPayloads.join('')).toContain(tableId);
        expect(publicationPayloads.join('')).not.toContain('"drawingOrigin"');
        expect(publicationPayloads.join('')).not.toContain('"tableSource"');
        expect(publicationPayloads.join('')).not.toContain('"rowSource"');
        expect(publicationPayloads.join('')).not.toContain('large-drawing-source-payload');
        expect(publicationPayloads.join('')).not.toContain('large-table-source-payload');
        expect(() => structuredClone(targetSkeleton.getSkeletonData())).not.toThrow();
        expect(summarizePages(targetSkeleton.getSkeletonData())).toEqual(
            summarizePages(incrementalSkeleton.getSkeletonData())
        );
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData()?.pages)).toEqual(
            normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.pages)
        );
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData()?.skeHeaders)).toEqual(
            normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeHeaders)
        );
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData()?.skeFooters)).toEqual(
            normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeFooters)
        );
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData()?.skeListLevel)).toEqual(
            normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeListLevel)
        );
        expect(summarizeDrawingAnchors(targetSkeleton.getSkeletonData())).toEqual(
            summarizeDrawingAnchors(incrementalSkeleton.getSkeletonData())
        );
        const targetElements = collectNestedElementIds(targetSkeleton.getSkeletonData());
        expect(targetElements.drawingIds).toContain(bodyDrawingId);
        expect(targetElements.tableIds).toContain(tableId);
        const targetPages = targetSkeleton.getSkeletonData()?.pages ?? [];
        const hydratedBodyDrawing = targetPages.flatMap((page) => [...page.skeDrawings.values()])
            .find((drawing) => drawing.drawingId === bodyDrawingId);
        const hydratedBodyTable = targetPages.flatMap((page) => [...page.skeTables.values()])
            .find((table) => table.tableSource.tableId === tableId);
        expect(hydratedBodyDrawing?.drawingOrigin).toBe(targetModel.getSnapshot().drawings?.[bodyDrawingId]);
        expect(hydratedBodyTable?.tableSource).toBe(targetModel.getSnapshot().tableSource?.[tableId]);
        expect([...targetSkeleton.getSkeletonData()?.drawingAnchor?.values() ?? []]
            .flatMap((anchors) => [...anchors.values()])
            .every((anchor) => anchor.elements.length === 0)).toBe(true);
        expect(normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.pages)).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData()?.pages)
        );
        expect(normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeHeaders)).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData()?.skeHeaders)
        );
        expect(normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeFooters)).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData()?.skeFooters)
        );
        expect(normalizeSkeleton(incrementalSkeleton.getSkeletonData()?.skeListLevel)).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData()?.skeListLevel)
        );
        expect(summarizeDrawingAnchors(incrementalSkeleton.getSkeletonData())).toEqual(
            summarizeDrawingAnchors(synchronousSkeleton.getSkeletonData())
        );

        const targetData = targetSkeleton.getSkeletonData();
        const nestedElementIds = collectNestedElementIds(targetData);
        expect(targetData?.skeHeaders.size).toBe(flavor === DocumentFlavor.MODERN ? 0 : 1);
        expect(targetData?.skeFooters.size).toBe(flavor === DocumentFlavor.MODERN ? 0 : 1);
        expect(targetData?.skeListLevel?.size).toBeGreaterThan(0);
        expect(nestedElementIds.drawingIds).toEqual(new Set([
            bodyDrawingId,
            tableDrawingId,
            columnDrawingId,
            ...(flavor === DocumentFlavor.MODERN ? [] : [headerDrawingId, footerDrawingId]),
        ]));
        expect(nestedElementIds.tableIds.has(tableId)).toBe(true);
        expect(nestedElementIds.tableIds.has(columnTableId)).toBe(true);
        expect(nestedElementIds.columnGroupIds.has(columnGroupId)).toBe(true);
        const headerPages = [...targetData?.skeHeaders.get('worker-rich-elements-header')?.values() ?? []];
        const footerPages = [...targetData?.skeFooters.get('worker-rich-elements-footer')?.values() ?? []];
        expect(headerPages.some((page) => page.skeDrawings.has(headerDrawingId))).toBe(flavor === DocumentFlavor.TRADITIONAL);
        expect(footerPages.some((page) => page.skeDrawings.has(footerDrawingId))).toBe(flavor === DocumentFlavor.TRADITIONAL);

        session.dispose();
        targetSkeleton.dispose();
        incrementalSkeleton.dispose();
        synchronousSkeleton.dispose();
        sourceModel.dispose();
        targetModel.dispose();
        incrementalModel.dispose();
        synchronousModel.dispose();
        localeService.dispose();
    });

    it('publishes modern documents as bounded continuous block patches', () => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    font: '',
                    textBaseline: 'alphabetic',
                    measureText(this: { font: string }, content: string) {
                        const size = this.font.match(/([\d.]+)(px|pt)/);
                        const points = size ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1) : 11;
                        return {
                            width: content.length * 7 * points / 11,
                            fontBoundingBoxAscent: 9 * points / 11,
                            fontBoundingBoxDescent: 3 * points / 11,
                            actualBoundingBoxAscent: 8 * points / 11,
                            actualBoundingBoxDescent: 2 * points / 11,
                        };
                    },
                };
            }
        });

        const content = Array.from(
            { length: 72 },
            (_, index) => `Modern paragraph ${index} is laid out independently.\r`
        ).join('');
        const dataModel = createDocumentModelWithStyle(content, {});
        dataModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
        dataModel.updateDocumentDataPageSize(320, Number.POSITIVE_INFINITY);
        const localeService = new LocaleService();
        const session = new DocumentLayoutSession(dataModel, localeService);
        const targetModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        const targetSkeleton = DocumentSkeleton.create(new DocumentViewModel(targetModel), new LocaleService());
        const synchronousModel = new DocumentDataModel(structuredClone(dataModel.getSnapshot()));
        let synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();
        targetSkeleton.beginExternalLayout({ reason: 'initial' });

        const generation = session.start({ reason: 'initial' });
        const blockLineCounts: number[] = [];
        const publications: LayoutPublication[] = [];
        const transferDurations: number[] = [];
        let result = session.step(generation, 0);
        for (let step = 0; step < 1_000; step++) {
            if (result.publication != null) {
                publications.push(result.publication);
                expect(result.publication.kind).toBe('block');
                if (result.publication.kind === 'block') {
                    blockLineCounts.push(result.publication.block.flow.lines.length);
                }
                transferDurations.push(measurePatchTransfer(targetSkeleton, result.publication, result.progress));
            }
            if (result.progress.complete) {
                break;
            }
            result = session.step(generation, 0);
        }

        const finalLineCount = synchronousSkeleton.getSkeletonData()?.pages[0].sections.flatMap(
            (section) => section.columns
        ).flatMap((column) => column.lines).length ?? 0;
        expect(result.progress).toMatchObject({ mode: 'continuous', complete: true, pageCount: 1 });
        expect(publications.length).toBeGreaterThan(2);
        expect(Math.max(...blockLineCounts.slice(1))).toBeLessThan(finalLineCount);
        expect(() => structuredClone(publications)).not.toThrow();
        expectBoundedPatchTransfer(transferDurations);
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );

        const anchor = content.indexOf('Modern paragraph 12') + 'Modern paragraph '.length;
        const insertedText = 'EDIT-';
        const textX = new TextX();
        textX.push({ t: TextXActionType.RETAIN, len: anchor });
        textX.push({
            t: TextXActionType.INSERT,
            len: insertedText.length,
            body: { dataStream: insertedText },
        });
        const actions = JSONX.getInstance().editOp(textX.serialize(), ['body']);
        dataModel.apply(actions);
        targetModel.apply(actions);
        synchronousModel.apply(actions);
        session.resetDataModel(dataModel);
        targetSkeleton.getViewModel().reset(targetModel);
        synchronousSkeleton.dispose();
        synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();

        const mainEditGeneration = targetSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor,
            priorityAnchor: anchor + insertedText.length,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + insertedText.length,
            },
        });
        // A zero budget still completes one atomic block, but cannot consume the
        // whole small fixture in a fast process before exposing its continuation.
        let mainEditProgress = targetSkeleton.stepIncrementalLayout(mainEditGeneration, 0);
        for (let step = 0; step < 1_000 && !mainEditProgress.didPublishAnchor; step++) {
            mainEditProgress = targetSkeleton.stepIncrementalLayout(mainEditGeneration, 0);
        }
        expect(mainEditProgress.didPublishAnchor).toBe(true);
        expect(mainEditProgress.stableLaidOutThrough).toBeLessThan(mainEditProgress.laidOutThrough);
        const protectedContinuousPage = targetSkeleton.getSkeletonData()?.pages[0];
        expect(protectedContinuousPage).toBeDefined();

        const probeProtectedEndOffset = anchor + insertedText.length;
        targetSkeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: {
                mode: 'continuous',
                startOffset: anchor,
                endOffset: probeProtectedEndOffset,
            },
        });
        const probeGeneration = session.start({
            reason: 'edit',
            anchor,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + insertedText.length,
            },
        });
        let probeResult = session.step(probeGeneration, 0);
        let deferredBoundaryGeometryMismatch = false;
        for (let step = 0; step < 1_000 && !probeResult.progress.complete; step++) {
            const publication = probeResult.publication;
            if (publication?.kind === 'block') {
                const transferredPublication = structuredClone(publication);
                const firstUnprotectedLineIndex = transferredPublication.block.flow.lines.findIndex(
                    (line) => line.st > probeProtectedEndOffset
                );
                const workerBoundaryLine = transferredPublication.block.flow.lines[firstUnprotectedLineIndex - 1];
                if (workerBoundaryLine != null) {
                    workerBoundaryLine.top += 1;
                    workerBoundaryLine.lineHeight += 1;
                    workerBoundaryLine.width = (workerBoundaryLine.width ?? 0) + 1;
                    expect(() => targetSkeleton.applyLayoutPublication(
                        transferredPublication,
                        probeResult.progress
                    )).not.toThrow();
                    deferredBoundaryGeometryMismatch = true;
                    break;
                }
            }
            probeResult = session.step(probeGeneration, 0);
        }
        expect(deferredBoundaryGeometryMismatch).toBe(true);
        expect(targetSkeleton.getSkeletonData()?.pages[0]).toBe(protectedContinuousPage);
        targetSkeleton.cancelExternalLayout();

        targetSkeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: {
                mode: 'continuous',
                startOffset: anchor,
                endOffset: probeProtectedEndOffset,
            },
        });
        const logicalMismatchGeneration = session.start({
            reason: 'edit',
            anchor,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + insertedText.length,
            },
        });
        let logicalMismatchResult = session.step(logicalMismatchGeneration, 0);
        let deferredBoundaryLogicalMismatch = false;
        for (let step = 0; step < 1_000 && !logicalMismatchResult.progress.complete; step++) {
            const publication = logicalMismatchResult.publication;
            if (publication?.kind === 'block') {
                const transferredPublication = structuredClone(publication);
                const firstUnprotectedLineIndex = transferredPublication.block.flow.lines.findIndex(
                    (line) => line.st > probeProtectedEndOffset
                );
                const workerBoundaryLine = transferredPublication.block.flow.lines[firstUnprotectedLineIndex - 1];
                if (workerBoundaryLine != null) {
                    workerBoundaryLine.st++;
                    workerBoundaryLine.ed++;
                    expect(() => targetSkeleton.applyLayoutPublication(
                        transferredPublication,
                        logicalMismatchResult.progress
                    )).not.toThrow();
                    deferredBoundaryLogicalMismatch = true;
                    break;
                }
            }
            logicalMismatchResult = session.step(logicalMismatchGeneration, 0);
        }
        expect(deferredBoundaryLogicalMismatch).toBe(true);
        expect(targetSkeleton.getSkeletonData()?.pages[0]).toBe(protectedContinuousPage);
        targetSkeleton.cancelExternalLayout();

        targetSkeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: {
                mode: 'continuous',
                startOffset: anchor,
                endOffset: mainEditProgress.stableLaidOutThrough,
            },
        });

        const editGeneration = session.start({
            reason: 'edit',
            anchor,
            invalidation: {
                oldStart: anchor,
                oldEnd: anchor,
                newEnd: anchor + insertedText.length,
            },
        });
        let editResult = session.step(editGeneration, 0);
        let firstEditBlockLineIndex: number | null = null;
        const editTransferDurations: number[] = [];
        for (let step = 0; step < 1_000; step++) {
            if (editResult.publication != null) {
                if (editResult.publication.kind === 'block' && firstEditBlockLineIndex == null) {
                    firstEditBlockLineIndex = editResult.publication.block.flow.lineIndex;
                }
                editTransferDurations.push(measurePatchTransfer(targetSkeleton, editResult.publication, editResult.progress));
                if (!editResult.progress.complete) {
                    expect(targetSkeleton.getSkeletonData()?.pages[0]).toBe(protectedContinuousPage);
                }
            }
            if (editResult.progress.complete) {
                break;
            }
            editResult = session.step(editGeneration, 0);
        }

        // An edit generation starts with a complete prefix, independent of the previous transport cursor.
        expect(firstEditBlockLineIndex).toBe(0);
        expectBoundedPatchTransfer(editTransferDurations);
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );

        const remotePrefix = 'REMOTE PREFIX '.repeat(120);
        const remoteTextX = new TextX();
        remoteTextX.push({
            t: TextXActionType.INSERT,
            len: remotePrefix.length,
            body: { dataStream: remotePrefix },
        });
        const remoteActions = JSONX.getInstance().editOp(remoteTextX.serialize(), ['body']);
        dataModel.apply(remoteActions);
        targetModel.apply(remoteActions);
        synchronousModel.apply(remoteActions);
        session.resetDataModel(dataModel);
        targetSkeleton.getViewModel().reset(targetModel);
        synchronousSkeleton.dispose();
        synchronousSkeleton = DocumentSkeleton.create(new DocumentViewModel(synchronousModel), new LocaleService());
        synchronousSkeleton.calculate();

        const transformedCaret = (dataModel.getBody()?.dataStream.length ?? 0) - 2;
        const remoteMainGeneration = targetSkeleton.startIncrementalLayout({
            reason: 'edit',
            anchor: 0,
            priorityAnchor: transformedCaret,
            invalidation: {
                oldStart: 0,
                oldEnd: 0,
                newEnd: remotePrefix.length,
            },
        });
        let remoteMainProgress = targetSkeleton.stepIncrementalLayout(remoteMainGeneration, 0);
        for (let step = 0; step < 1_000 && !remoteMainProgress.didPublishAnchor; step++) {
            remoteMainProgress = targetSkeleton.stepIncrementalLayout(remoteMainGeneration, 0);
        }
        expect(remoteMainProgress.didPublishAnchor).toBe(true);
        const remotelyProtectedPage = targetSkeleton.getSkeletonData()?.pages[0];
        expect(remotelyProtectedPage).toBeDefined();

        targetSkeleton.beginExternalLayout({
            reason: 'edit',
            protectedRange: {
                mode: 'continuous',
                startOffset: transformedCaret,
                endOffset: dataModel.getBody()?.dataStream.length ?? transformedCaret,
            },
        });
        const remoteGeneration = session.start({
            reason: 'edit',
            anchor: 0,
            invalidation: {
                oldStart: 0,
                oldEnd: 0,
                newEnd: remotePrefix.length,
            },
        });
        let remoteResult = session.step(remoteGeneration, 0);
        let didReplaceProtectedContinuousLayout = false;
        for (let step = 0; step < 1_000; step++) {
            if (remoteResult.publication != null) {
                const applyResult = targetSkeleton.applyLayoutPublication(
                    structuredClone(remoteResult.publication),
                    remoteResult.progress
                );
                didReplaceProtectedContinuousLayout ||= applyResult.didReplaceProtectedPages;
                if (!remoteResult.progress.complete) {
                    expect(targetSkeleton.getSkeletonData()?.pages[0]).toBe(remotelyProtectedPage);
                }
            }
            if (remoteResult.progress.complete) {
                break;
            }
            remoteResult = session.step(remoteGeneration, 0);
        }

        expect(remoteResult.progress.complete).toBe(true);
        expect(didReplaceProtectedContinuousLayout).toBe(true);
        expect(normalizeSkeleton(targetSkeleton.getSkeletonData())).toEqual(
            normalizeSkeleton(synchronousSkeleton.getSkeletonData())
        );

        session.dispose();
        targetSkeleton.dispose();
        synchronousSkeleton.dispose();
        dataModel.dispose();
        targetModel.dispose();
        synchronousModel.dispose();
        localeService.dispose();
    });

    describe('paginated rollback cursor synchronization', () => {
        function createSqueezedFloatRollbackModel(): DocumentDataModel {
            const marker = DataStreamTreeTokenType.CUSTOM_BLOCK;
            const body = Array.from({ length: 12 }, (_, index) => {
                const base = `Short line ${String(index).padStart(2, '0')} text`;
                return `${base}${index === 7 ? marker : ''}\r`;
            }).join('');
            const model = createDocumentModelWithStyle(body, {});
            model.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
            model.updateDocumentDataPageSize(260, 140);
            const snapshot = model.getSnapshot();
            snapshot.documentStyle.marginTop = 20;
            snapshot.documentStyle.marginBottom = 20;
            snapshot.documentStyle.marginLeft = 20;
            snapshot.documentStyle.marginRight = 20;
            const drawingId = 'squeezed-page-float';
            snapshot.body!.customBlocks = [{ startIndex: body.indexOf(marker), blockId: drawingId }];
            snapshot.drawings = {
                [drawingId]: {
                    drawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: snapshot.id,
                    subUnitId: snapshot.id,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 20 },
                        positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 22 },
                        size: { width: 130, height: 80 },
                    },
                },
            };
            return model;
        }

        function createInitializedLocale(): { univer: Univer; localeService: LocaleService } {
            const univer = new Univer();
            const localeService = univer.__getInjector().get(LocaleService);
            localeService.load({ [LocaleType.EN_US]: {} });
            localeService.setLocale(LocaleType.EN_US);
            localeService.setDirection('ltr');
            return { univer, localeService };
        }

        it('tightens queryablePageCount, re-delivers page 0, and re-emits didPublishAnchor after paginated rollback', () => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const model = createSqueezedFloatRollbackModel();
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                main.beginExternalLayout({ reason: 'initial' });
                const generation = worker.start({
                    reason: 'initial',
                    priorityAnchor: 5,
                    layoutVersion: 'rollback-v1',
                });

                let sawInitialPage0 = false;
                let sawRollbackClearedQueries = false;
                let page0Deliveries = 0;
                let anchorDeliveries = 0;
                let completed = false;

                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = worker.step(generation, 0, 1);
                    expect(progress.paginationRevision ?? 0).toBe(0);
                    if (publication?.kind === 'page') {
                        if (publication.pages.some((entry) => entry.pageIndex === 0)) {
                            page0Deliveries++;
                        }
                        if (progress.didPublishAnchor) {
                            anchorDeliveries++;
                        }
                        main.applyLayoutPublication(structuredClone(publication), progress);
                        if (!sawInitialPage0 && worker.getPage(0) != null && worker.resolvePageByOffset(0) != null) {
                            sawInitialPage0 = true;
                        }
                    } else if (sawInitialPage0 && !sawRollbackClearedQueries && (worker.getProgress()?.publishedPageCount ?? 0) === 0) {
                        expect(worker.getPage(0)).toBeNull();
                        expect(worker.resolvePageByOffset(0)).toBeNull();
                        sawRollbackClearedQueries = true;
                    }
                    if (progress.complete) {
                        completed = true;
                        break;
                    }
                }

                expect(completed).toBe(true);
                expect(sawInitialPage0).toBe(true);
                expect(sawRollbackClearedQueries).toBe(true);
                expect(page0Deliveries).toBeGreaterThanOrEqual(2);
                expect(anchorDeliveries).toBeGreaterThanOrEqual(2);
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });

        it('clears divergent pendingPages on Main when Worker re-delivers a matching protected page 0 after rollback', () => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const model = createSqueezedFloatRollbackModel();
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                main.calculate();
                const expectedPage0 = cold.getSkeletonData()!.pages[0];

                main.beginExternalLayout({
                    reason: 'edit',
                    protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 0 },
                });
                const generation = worker.start({
                    reason: 'initial',
                    priorityAnchor: 5,
                    layoutVersion: 'rollback-protected',
                    protectedPageRange: { startPageIndex: 0, endPageIndex: 0 },
                });

                let sawDivergentPage0 = false;
                let sawMatchingPage0Redelivery = false;
                let finalDidReplaceProtectedPages: boolean | undefined;

                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = worker.step(generation, 0, 1);
                    if (publication?.kind === 'page') {
                        const page0 = publication.pages.find((entry) => entry.pageIndex === 0)?.page;
                        if (page0 != null) {
                            if (page0.ed !== expectedPage0.ed || page0.skeDrawings.length > 0) {
                                sawDivergentPage0 = true;
                            } else if (sawDivergentPage0) {
                                sawMatchingPage0Redelivery = true;
                            }
                        }
                        const result = main.applyLayoutPublication(structuredClone(publication), progress);
                        if (progress.complete) {
                            finalDidReplaceProtectedPages = result.didReplaceProtectedPages;
                        }
                    }
                    if (progress.complete) {
                        break;
                    }
                }

                expect(sawDivergentPage0).toBe(true);
                expect(sawMatchingPage0Redelivery).toBe(true);
                expect(finalDidReplaceProtectedPages).toBe(false);
                expect(main.getSkeletonData()!.pages[0].ed).toBe(expectedPage0.ed);
                expect(main.getSkeletonData()!.pages[0].skeDrawings.size).toBe(0);
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });

        it('preserves an earlier stable-prefix anchor while resetting an edit anchor pushed past stablePrefixCount', () => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const marker = DataStreamTreeTokenType.CUSTOM_BLOCK;
            const cover = Array.from({ length: 8 }, (_, index) => `Cover line ${index}.\r`).join('');
            const tail = Array.from({ length: 12 }, (_, index) => {
                const base = `Short line ${String(index).padStart(2, '0')} text`;
                return `${base}${index === 7 ? marker : ''}\r`;
            }).join('');
            const fullBody = `${cover}${tail}`;

            const createTwoSectionModel = (body: string) => {
                const model = createDocumentModelWithStyle(body, {});
                model.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
                model.updateDocumentDataPageSize(260, 140);
                const snapshot = model.getSnapshot();
                snapshot.documentStyle.marginTop = 20;
                snapshot.documentStyle.marginBottom = 20;
                snapshot.documentStyle.marginLeft = 20;
                snapshot.documentStyle.marginRight = 20;
                snapshot.body!.sectionBreaks![0].sectionId = 'sec-0';
                const drawingId = 'page1-squeezed-float';
                snapshot.body!.customBlocks = [{ startIndex: body.indexOf(marker), blockId: drawingId }];
                snapshot.drawings = {
                    [drawingId]: {
                        drawingId,
                        drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                        unitId: snapshot.id,
                        subUnitId: snapshot.id,
                        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                        docTransform: {
                            angle: 0,
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 20 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 22 },
                            size: { width: 130, height: 80 },
                        },
                    },
                };
                return model;
            };

            // Case A: priorityAnchor on untouched page 0 stays delivered when page 1 rolls back (stablePrefixCount = 1).
            const stableModel = createTwoSectionModel(fullBody);
            const stableMainModel = new DocumentDataModel(structuredClone(stableModel.getSnapshot()));
            const stableColdModel = new DocumentDataModel(structuredClone(stableModel.getSnapshot()));
            const stableWorker = new DocumentLayoutSession(stableModel, localeService);
            const stableMain = DocumentSkeleton.create(new DocumentViewModel(stableMainModel), localeService);
            const stableCold = DocumentSkeleton.create(new DocumentViewModel(stableColdModel), localeService);

            // Case B: edit starts from Cover + Short line 00..03 (so priorityPageEnd is before the float),
            // then inserts Short line 04..11 with the squeezed float on page 1 so page 1 publishes its anchor
            // before rolling back to stablePrefixCount = 1 and must re-deliver didPublishAnchor cleanly.
            const initialTail = Array.from({ length: 4 }, (_, index) => `Short line ${String(index).padStart(2, '0')} text\r`).join('');
            const editModel = createDocumentModelWithStyle(`${cover}${initialTail}`, {});
            editModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
            editModel.updateDocumentDataPageSize(260, 140);
            editModel.getSnapshot().documentStyle.marginTop = 20;
            editModel.getSnapshot().documentStyle.marginBottom = 20;
            editModel.getSnapshot().documentStyle.marginLeft = 20;
            editModel.getSnapshot().documentStyle.marginRight = 20;
            editModel.getSnapshot().body!.sectionBreaks![0].sectionId = 'sec-0';
            const editMainModel = new DocumentDataModel(structuredClone(stableModel.getSnapshot()));
            const editWorker = new DocumentLayoutSession(editModel, localeService);
            const editMain = DocumentSkeleton.create(new DocumentViewModel(editMainModel), localeService);
            const editColdModel = new DocumentDataModel(structuredClone(stableModel.getSnapshot()));
            const editCold = DocumentSkeleton.create(new DocumentViewModel(editColdModel), localeService);
            try {
                stableCold.calculate();
                stableMain.beginExternalLayout({ reason: 'initial' });
                const stableGen = stableWorker.start({
                    reason: 'initial',
                    priorityAnchor: 5,
                    layoutVersion: 'stable-prefix-v1',
                });
                let sawPage1 = false;
                let sawClampedTo1 = false;
                let stableAnchorDeliveries = 0;
                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = stableWorker.step(stableGen, 0, 1);
                    if (publication?.kind === 'page') {
                        if (progress.didPublishAnchor) {
                            stableAnchorDeliveries++;
                        }
                        stableMain.applyLayoutPublication(structuredClone(publication), progress);
                        if (!sawPage1 && stableWorker.getPage(1) != null) {
                            sawPage1 = true;
                        }
                    } else if (sawPage1 && !sawClampedTo1 && (stableWorker.getProgress()?.publishedPageCount ?? 0) === 1) {
                        expect(stableWorker.getPage(0)).not.toBeNull();
                        expect(stableWorker.getPage(1)).toBeNull();
                        sawClampedTo1 = true;
                    }
                    if (progress.complete) {
                        break;
                    }
                }
                expect(sawPage1).toBe(true);
                expect(sawClampedTo1).toBe(true);
                expect(stableAnchorDeliveries).toBe(1);
                expect(normalizeSkeleton(stableMain.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(stableCold.getSkeletonData()?.pages)
                );

                // Establish Case B baseline where page 0 is the stable cover and page 1 ends at Short line 03.
                const initGen = editWorker.start({ reason: 'initial', layoutVersion: 'edit-base' });
                for (let step = 0; step < 300; step++) {
                    const { progress } = editWorker.step(initGen, Infinity);
                    if (progress.complete) {
                        break;
                    }
                }
                // Replace the model with the pasted paragraphs + squeezed float while keeping anchor on page 1
                // (priorityPageEnd is Short line 03, so page 1 publishes its anchor before Short line 07 rolls back).
                const nextEditModel = createTwoSectionModel(fullBody);
                editWorker.resetDataModel(nextEditModel);
                editCold.calculate();

                editMain.beginExternalLayout({ reason: 'edit' });
                const editGen = editWorker.start({
                    reason: 'edit',
                    anchor: cover.length,
                    priorityAnchor: cover.length + 5,
                    layoutVersion: 'edit-v2',
                });
                let editAnchorDeliveries = 0;
                let editCompleted = false;
                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = editWorker.step(editGen, 0, 1);
                    if (publication?.kind === 'page') {
                        if (progress.didPublishAnchor) {
                            editAnchorDeliveries++;
                        }
                        editMain.applyLayoutPublication(structuredClone(publication), progress);
                    }
                    if (progress.complete) {
                        editCompleted = true;
                        break;
                    }
                }
                expect(editCompleted).toBe(true);
                expect(editAnchorDeliveries).toBeGreaterThanOrEqual(2);
                expect(normalizeSkeleton(editMain.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(editCold.getSkeletonData()?.pages)
                );
                nextEditModel.dispose();
            } finally {
                editCold.dispose();
                editColdModel.dispose();
                editMain.dispose();
                editWorker.dispose();
                editMainModel.dispose();
                editModel.dispose();
                stableCold.dispose();
                stableMain.dispose();
                stableWorker.dispose();
                stableColdModel.dispose();
                stableMainModel.dispose();
                stableModel.dispose();
                univer.dispose();
            }
        });

        it('keeps mixed-version wire compatibility for same-generation page re-delivery and normal non-rollback packets', () => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const model = createSqueezedFloatRollbackModel();
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                // Direction A: new Worker re-delivering page 0 within paginationRevision 0 uses standard page packets.
                const packets: Array<{ publication: Extract<LayoutPublication, { kind: 'page' }>; progress: IDocumentLayoutProgress }> = [];
                const generation = worker.start({ reason: 'initial', layoutVersion: 'mixed-v1' });
                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = worker.step(generation, 0, 1);
                    if (publication?.kind === 'page') {
                        packets.push({ publication: structuredClone(publication), progress });
                    }
                    if (progress.complete) {
                        break;
                    }
                }
                expect(packets.filter(({ publication }) => publication.pages.some((p) => p.pageIndex === 0)).length)
                    .toBeGreaterThanOrEqual(2);
                main.beginExternalLayout({ reason: 'initial' });
                for (const packet of packets) {
                    const result = main.applyLayoutPublication(packet.publication, packet.progress);
                    expect(result.requiresFullPublication).toBeUndefined();
                }
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );

                // Direction B: simulated older Worker (no rollback, single pass) delivering to new Main with protected range.
                const plainModel = createDocumentModelWithStyle('Simple page one\r\fSimple page two\r', {});
                plainModel.updateDocumentStyle({ documentFlavor: DocumentFlavor.TRADITIONAL });
                const plainMainModel = new DocumentDataModel(structuredClone(plainModel.getSnapshot()));
                const plainMain = DocumentSkeleton.create(new DocumentViewModel(plainMainModel), localeService);
                const plainWorker = new DocumentLayoutSession(plainModel, localeService);
                try {
                    plainMain.calculate();
                    plainMain.beginExternalLayout({
                        reason: 'edit',
                        protectedRange: { mode: 'paginated', startPageIndex: 0, endPageIndex: 0 },
                    });
                    const plainGen = plainWorker.start({
                        reason: 'initial',
                        layoutVersion: 'plain-v1',
                        protectedPageRange: { startPageIndex: 0, endPageIndex: 0 },
                    });
                    let finalResult: ReturnType<DocumentSkeleton['applyLayoutPublication']> | undefined;
                    for (let step = 0; step < 50; step++) {
                        const { publication, progress } = plainWorker.step(plainGen, Infinity);
                        if (publication?.kind === 'page') {
                            finalResult = plainMain.applyLayoutPublication(structuredClone(publication), progress);
                        }
                        if (progress.complete) {
                            break;
                        }
                    }
                    expect(finalResult?.didReplaceProtectedPages).toBe(false);
                    expect(plainMain.getSkeletonData()?.pages.length).toBe(2);
                } finally {
                    plainWorker.dispose();
                    plainMain.dispose();
                    plainMainModel.dispose();
                    plainModel.dispose();
                }
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });
    });

    describe('continuous rollback cursor synchronization', () => {
        function createModernFloatRollbackModel(options?: {
            paragraphCount?: number;
            floatParagraphIndex?: number;
            floatTop?: number;
            floatHeight?: number;
        }): DocumentDataModel {
            const paragraphCount = options?.paragraphCount ?? 48;
            const floatParagraphIndex = options?.floatParagraphIndex ?? 24;
            const floatTop = options?.floatTop ?? 0;
            const floatHeight = options?.floatHeight ?? 80;
            const marker = DataStreamTreeTokenType.CUSTOM_BLOCK;
            const body = Array.from({ length: paragraphCount }, (_, index) => {
                const base = `Modern paragraph ${String(index).padStart(2, '0')} body text for wrap rollback`;
                return `${base}${index === floatParagraphIndex ? marker : ''}\r`;
            }).join('');
            const model = createDocumentModelWithStyle(body, {});
            model.updateDocumentStyle({ documentFlavor: DocumentFlavor.MODERN });
            model.updateDocumentDataPageSize(600, 480);
            const snapshot = model.getSnapshot();
            const drawingId = 'modern-worker-wrap-float';
            snapshot.body!.customBlocks = [{ startIndex: body.indexOf(marker), blockId: drawingId }];
            snapshot.drawings = {
                [drawingId]: {
                    drawingId,
                    drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                    unitId: snapshot.id,
                    subUnitId: snapshot.id,
                    layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                    docTransform: {
                        angle: 0,
                        positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                        positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: floatTop },
                        size: { width: 140, height: floatHeight },
                    },
                },
            };
            return model;
        }

        function createInitializedLocale(): { univer: Univer; localeService: LocaleService } {
            const univer = new Univer();
            const localeService = univer.__getInjector().get(LocaleService);
            localeService.load({ [LocaleType.EN_US]: {} });
            localeService.setLocale(LocaleType.EN_US);
            localeService.setDirection('ltr');
            return { univer, localeService };
        }

        it.each([
            { maxWorkUnits: 1, budgetMs: 0, expectRewindMarker: false },
            { maxWorkUnits: 8, budgetMs: Number.POSITIVE_INFINITY, expectRewindMarker: true },
        ])('never publishes an empty continuous page on float rollback and re-delivers anchor (maxWorkUnits: $maxWorkUnits)', ({ maxWorkUnits, budgetMs, expectRewindMarker }) => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const model = createModernFloatRollbackModel({ floatTop: 0 });
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                main.beginExternalLayout({ reason: 'initial' });
                const generation = worker.start({
                    reason: 'initial',
                    priorityAnchor: 0,
                    layoutVersion: `modern-rollback-${maxWorkUnits}`,
                });

                let sawInitialPublish = false;
                let sawRollbackPause = false;
                let sawRewind = false;
                let anchorDeliveries = 0;
                let completed = false;
                for (let step = 0; step < 300; step++) {
                    const { publication, progress } = worker.step(generation, budgetMs, maxWorkUnits);
                    if (publication?.kind === 'block') {
                        expect(publication.block.page.ed).toBeGreaterThanOrEqual(0);
                        if (publication.block.flow.sectionIndex === 0 && publication.block.flow.columnIndex === 0 && publication.block.flow.lineIndex === 0) {
                            expect(publication.block.flow.lines.length).toBeGreaterThan(0);
                        }
                        if (publication.block.rewoundFrom === 0) {
                            sawRewind = true;
                        }
                        if (progress.didPublishAnchor) {
                            anchorDeliveries++;
                        }
                        main.applyLayoutPublication(structuredClone(publication), progress);
                        sawInitialPublish = true;
                    } else if (sawInitialPublish && progress.laidOutThrough === -1 && !progress.anchorReady) {
                        sawRollbackPause = true;
                    }
                    if (sawInitialPublish) {
                        expect(worker.resolvePageByOffset(0)).not.toBeNull();
                    }
                    if (progress.complete) {
                        completed = true;
                        break;
                    }
                }

                expect(completed).toBe(true);
                expect(sawInitialPublish).toBe(true);
                if (expectRewindMarker) {
                    expect(sawRewind).toBe(true);
                } else {
                    expect(sawRollbackPause).toBe(true);
                }
                expect(anchorDeliveries).toBeGreaterThanOrEqual(2);
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });

        it.each([false, true])('discards stale uncollected continuous publish on delayed rollback and preserves invalidatedOffset (priorDelivery: %s)', (priorDelivery) => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const floatParagraphIndex = priorDelivery ? 48 : 24;
            const model = createModernFloatRollbackModel({
                paragraphCount: priorDelivery ? 64 : 48,
                floatParagraphIndex,
                floatTop: 0,
            });
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                main.beginExternalLayout({ reason: 'initial' });
                const generation = worker.start({
                    reason: 'initial',
                    priorityAnchor: 0,
                    layoutVersion: `modern-delayed-${priorDelivery}`,
                });

                let anchorDeliveries = 0;
                // Advance until the first publish becomes ready.
                let progress = worker.advance(generation, 0, 1);
                for (let step = 0; step < 40 && worker.getPublicationReadiness(generation) === 'none'; step++) {
                    progress = worker.advance(generation, 0, 1);
                }
                expect(worker.getPublicationReadiness(generation)).toBe('ready');

                if (priorDelivery) {
                    // Collect the first batch so Worker records _continuousPageSnapshot, then produce
                    // another uncollected batch before rollback hits to ensure rollback clears it without
                    // wiping _continuousInvalidatedOffset.
                    const first = worker.collectPublication(generation);
                    expect(first.publication?.kind).toBe('block');
                    if (first.progress.didPublishAnchor) {
                        anchorDeliveries++;
                    }
                    main.applyLayoutPublication(structuredClone(first.publication!), first.progress);

                    for (let step = 0; step < floatParagraphIndex && worker.getPublicationReadiness(generation) === 'none'; step++) {
                        progress = worker.advance(generation, 0, 1);
                    }
                    expect(worker.getPublicationReadiness(generation)).toBe('ready');
                    expect(progress.processedBlockCount).toBeLessThan(floatParagraphIndex);
                }

                // Keep advancing without collecting until the float triggers rollback to offset 0.
                let sawRollback = false;
                for (let step = 0; step < 120; step++) {
                    progress = worker.advance(generation, 0, 1);
                    if (progress.laidOutThrough === -1 && !progress.anchorReady) {
                        sawRollback = true;
                        break;
                    }
                }
                expect(sawRollback).toBe(true);
                expect(worker.getPublicationReadiness(generation)).toBe('none');

                // Collecting right after rollback must not emit the stale pre-rollback snapshot or wipe invalidatedOffset.
                const afterRollback = worker.collectPublication(generation);
                expect(afterRollback.publication).toBeNull();
                expect(afterRollback.progress.didPublish).toBe(false);
                expect(afterRollback.progress.didPublishAnchor).toBe(false);
                expect(afterRollback.progress.anchorReady).toBe(false);

                // Finish layout and verify Main converges line-for-line (including early lines 0..15).
                let completed = false;
                for (let step = 0; step < 300; step++) {
                    const next = worker.step(generation, 0, 8);
                    if (next.publication?.kind === 'block') {
                        if (next.progress.didPublishAnchor) {
                            anchorDeliveries++;
                        }
                        main.applyLayoutPublication(structuredClone(next.publication), next.progress);
                    }
                    if (next.progress.complete) {
                        completed = true;
                        break;
                    }
                }

                expect(completed).toBe(true);
                expect(anchorDeliveries).toBe(priorDelivery ? 2 : 1);
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });

        it('preserves an uncollected continuous anchor when delayed rollback stays strictly after priorityAnchor', () => {
            mockWorkerCanvas();
            const { univer, localeService } = createInitializedLocale();
            const model = createModernFloatRollbackModel({ floatTop: 160, floatHeight: 60 });
            const mainModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const coldModel = new DocumentDataModel(structuredClone(model.getSnapshot()));
            const worker = new DocumentLayoutSession(model, localeService);
            const main = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
            const cold = DocumentSkeleton.create(new DocumentViewModel(coldModel), localeService);
            try {
                cold.calculate();
                main.beginExternalLayout({ reason: 'initial' });
                const generation = worker.start({
                    reason: 'initial',
                    priorityAnchor: 0,
                    layoutVersion: 'modern-delayed-surviving-anchor',
                });

                // Advance until the first publish (carrying the uncollected anchor) becomes ready.
                let progress = worker.advance(generation, 0, 1);
                for (let step = 0; step < 40 && worker.getPublicationReadiness(generation) === 'none'; step++) {
                    progress = worker.advance(generation, 0, 1);
                }
                expect(worker.getPublicationReadiness(generation)).toBe('ready');

                // Keep advancing without collecting until the float rolls back to an interior offset (> 0).
                let maxLaidOut = progress.laidOutThrough;
                let sawInteriorRollback = false;
                for (let step = 0; step < 80; step++) {
                    progress = worker.advance(generation, 0, 1);
                    if (progress.laidOutThrough < maxLaidOut) {
                        sawInteriorRollback = true;
                        expect(progress.laidOutThrough).toBeGreaterThan(0);
                        expect(progress.anchorReady).toBe(true);
                        break;
                    }
                    maxLaidOut = Math.max(maxLaidOut, progress.laidOutThrough);
                }
                expect(sawInteriorRollback).toBe(true);
                expect(worker.getPublicationReadiness(generation)).toBe('none');

                // Stale pre-rollback output is withheld, while the uncollected anchor stays pending for the next valid publish.
                const withheld = worker.collectPublication(generation);
                expect(withheld.publication).toBeNull();
                expect(withheld.progress.didPublishAnchor).toBe(false);

                let anchorDeliveries = 0;
                let completed = false;
                for (let step = 0; step < 300; step++) {
                    const next = worker.step(generation, 0, 8);
                    if (next.publication?.kind === 'block') {
                        if (next.progress.didPublishAnchor) {
                            anchorDeliveries++;
                        }
                        main.applyLayoutPublication(structuredClone(next.publication), next.progress);
                    }
                    if (next.progress.complete) {
                        completed = true;
                        break;
                    }
                }

                expect(completed).toBe(true);
                expect(anchorDeliveries).toBe(1);
                expect(normalizeSkeleton(main.getSkeletonData()?.pages)).toEqual(
                    normalizeSkeleton(cold.getSkeletonData()?.pages)
                );
            } finally {
                cold.dispose();
                main.dispose();
                worker.dispose();
                coldModel.dispose();
                mainModel.dispose();
                model.dispose();
                univer.dispose();
            }
        });
    });
});
