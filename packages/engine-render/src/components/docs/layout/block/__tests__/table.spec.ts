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

import type { ITable } from '@univerjs/core';
import {
    BooleanNumber,
    DocumentFlavor,
    NumberUnitType,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    VerticalAlignmentType,
} from '@univerjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ILayoutContext } from '../../tools';
import { BreakType, DocumentSkeletonPageType } from '../../../../../basics/i-document-skeleton-cached';
import { getDocumentCompatibilityPolicy } from '../../../document-compatibility';
import {
    cachePrecomputedSlicedTableSkeletons,
    cachePrecomputedTableSkeleton,
    createTableSkeleton,
    createTableSkeletons,
    getNullTableSkeleton,
    getTableIdAndSliceIndex,
    getTableLeft,
    getTableSliceId,
    measureInteractionTableCell,
    resolveTableLayoutColumns,
    startTableSkeletonBuild,
    startTableSkeletonsBuild,
    stepTableSkeletonBuild,
    stepTableSkeletonsBuild,
} from '../table';

const createSkeletonCellPagesMock = vi.fn();
const createNullCellPageMock = vi.fn();

vi.mock('../../model/page', async (importOriginal) => ({
    ...await importOriginal<typeof import('../../model/page')>(),
    createSkeletonCellPages: (...args: unknown[]) => createSkeletonCellPagesMock(...args),
    createNullCellPage: (...args: unknown[]) => createNullCellPageMock(...args),
    startSkeletonCellPagesBuild: (...args: unknown[]) => ({
        args,
        complete: false,
        requiresSyncFallback: false,
        pages: [],
    }),
    stepSkeletonCellPagesBuild: (state: { args: unknown[]; complete: boolean; pages: unknown[] }) => {
        state.pages = createSkeletonCellPagesMock(...state.args);
        state.complete = true;
        return true;
    },
}));

function createMockTable(overrides: Partial<ITable> = {}): ITable {
    return {
        tableId: 'test-table',
        tableRows: [],
        tableColumns: [],
        align: TableAlignmentType.START,
        indent: { v: 0 },
        textWrap: 0 as unknown as ITable['textWrap'],
        position: {} as unknown as ITable['position'],
        dist: {} as unknown as ITable['dist'],
        size: { type: TableSizeType.UNSPECIFIED, width: { v: 100 } },
        ...overrides,
    } as ITable;
}

function createRowNode(startIndex: number, endIndex: number, cellCount: number) {
    return {
        startIndex,
        endIndex,
        children: new Array(cellCount).fill(0).map((_, i) => ({
            startIndex: startIndex + i * 5,
            endIndex: startIndex + i * 5 + 4,
            children: [],
        })),
    };
}

function createContextAndTable() {
    const tableSource = {
        tableId: 'table-1',
        align: TableAlignmentType.START,
        indent: { v: 8 },
        tableRows: [
            {
                repeatHeaderRow: BooleanNumber.TRUE,
                trHeight: {
                    hRule: TableRowHeightRule.AUTO,
                    val: { v: 16 },
                },
                cantSplit: BooleanNumber.FALSE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.CENTER },
                ],
            },
            {
                repeatHeaderRow: BooleanNumber.FALSE,
                trHeight: {
                    hRule: TableRowHeightRule.AT_LEAST,
                    val: { v: 28 },
                },
                cantSplit: BooleanNumber.TRUE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.BOTTOM },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            },
        ],
    } as any;

    const viewModel = {
        getTableByStartIndex: vi.fn(() => ({ tableSource })),
    } as any;

    const tableNode = {
        startIndex: 0,
        endIndex: 80,
        children: [
            createRowNode(1, 20, 2),
            createRowNode(21, 40, 2),
        ],
    } as any;

    const curPage = {
        pageWidth: 400,
        pageHeight: 300,
        marginTop: 20,
        marginBottom: 20,
        marginLeft: 10,
        marginRight: 10,
    } as any;

    return {
        ctx: {} as any,
        sectionBreakConfig: {} as any,
        tableSource,
        viewModel,
        tableNode,
        curPage,
    };
}

function makeCellPage(width: number, height: number) {
    return {
        width,
        height,
        pageWidth: width,
        pageHeight: height,
        marginTop: 1,
        marginBottom: 1,
        originMarginTop: 1,
        originMarginBottom: 1,
        sections: [],
    };
}

function useDocumentFlavor(sectionBreakConfig: Record<string, unknown>, documentFlavor: DocumentFlavor) {
    sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
}

describe('table utilities', () => {
    it.each([false, true].flatMap((traditional) => [false, true].flatMap((omittedColumn) => [false, true]
        .map((directOverride) => ({ traditional, omittedColumn, directOverride })))))('resolves editable table and row border defaults ($traditional/$omittedColumn/$directOverride)', ({ traditional, omittedColumn, directOverride }) => {
        const border = (width: number) => ({ color: { rgb: '#123456' }, width: { v: width } });
        const cells = [directOverride ? { borderTop: border(7), borderLeft: border(0) } : {}];
        if (!omittedColumn) {
            cells.push({});
        }
        const table = createMockTable({
            tableColumns: [0, 1].map(() => ({ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } })),
            borderDefaults: { top: border(1), left: border(1), bottom: border(1), right: border(1), insideHorizontal: border(1), insideVertical: border(1) },
            tableRows: [
                { trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO }, tableCells: [{}, {}] },
                {
                    trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO },
                    gridBefore: omittedColumn ? 1 : 0,
                    borderDefaults: { top: border(2), left: border(3), bottom: border(4), right: border(0), insideHorizontal: border(5), insideVertical: border(6) },
                    tableCells: cells,
                },
                { trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO }, tableCells: [{}, {}] },
            ],
        });
        const before = JSON.stringify(table);
        const resolved = resolveTableLayoutColumns(table, 400, traditional);
        const row = resolved.tableRows[1];
        expect(row.tableCells[0].borderTop?.width).toEqual({ v: directOverride ? 7 : 5 });
        expect(row.tableCells[0].borderTop?.tableTopBorder?.width).toEqual(directOverride ? undefined : { v: 2 });
        expect(row.tableCells[0].borderLeft?.width).toEqual({ v: directOverride ? 0 : omittedColumn ? 6 : 3 });
        expect(row.tableCells[0].borderBottom?.tableBottomBorder?.width).toEqual({ v: 4 });
        expect(row.tableCells[row.tableCells.length - 1].borderRight?.width).toEqual({ v: 0 });
        expect(resolved.tableRows[0].tableCells[0].borderTop?.width).toEqual({ v: 1 });
        expect(JSON.stringify(table)).toBe(before);
        expect(resolveTableLayoutColumns(resolved, 400, traditional)).toBe(resolved);
    });

    describe('resolveTableLayoutColumns', () => {
        it.each([TableSizeType.SPECIFIED, TableSizeType.UNSPECIFIED])('fills omitted grid widths from percentage cells (table type: %s)', (type) => {
            const table = createMockTable({
                size: { type, width: { v: 100, u: NumberUnitType.PERCENT } },
                tableColumns: [{}, {}, {}] as ITable['tableColumns'],
                tableRows: [{ trHeight: { val: { v: 0 }, hRule: TableRowHeightRule.AUTO }, tableCells: [
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 200 / 3 } }, tcWidthType: 'pct' },
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 800 / 3 } }, tcWidthType: 'pct', columnSpan: 2 },
                ] }] as ITable['tableRows'],
            });
            const snapshot = JSON.stringify(table);
            const resolved = resolveTableLayoutColumns(table, 600);
            expect(resolved.tableColumns.map((column) => column.size.width.v)).toEqual([120, 240, 240]);
            expect(JSON.stringify(table)).toBe(snapshot);
        });

        it('allocates remaining width to unspecified columns after an omitted leading grid cell', () => {
            const table = createMockTable({
                size: { type: TableSizeType.SPECIFIED, width: { v: 600 } },
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 100 } } }, {}, {}] as ITable['tableColumns'],
                tableRows: [{ gridBefore: 1, tableCells: [{ size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } }, {}] }] as ITable['tableRows'],
            });
            expect(resolveTableLayoutColumns(table, 900).tableColumns.map((column) => column.size.width.v)).toEqual([100, 200, 300]);
        });

        it('scales imported percentage table grids to the current page or parent-cell width', () => {
            const table = createMockTable({
                size: { type: TableSizeType.SPECIFIED, width: { v: 100, u: NumberUnitType.PERCENT } },
                tableColumns: [
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } },
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } },
                ],
            });

            const resolved = resolveTableLayoutColumns(table, 600);

            expect(resolved.tableColumns.map((column) => column.size.width.v)).toEqual([240, 360]);
            expect(table.tableColumns.map((column) => column.size.width.v)).toEqual([80, 120]);
        });

        it('keeps AutoFit grids because their imported widths already contain Word layout results', () => {
            const table = createMockTable({
                size: { type: TableSizeType.UNSPECIFIED, width: { v: 0 } },
                tableColumns: [
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 80 } } },
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 120 } } },
                ],
            });

            expect(resolveTableLayoutColumns(table, 600)).toBe(table);
        });

        it.each([false, true])('resolves legacy percentage width in frame coordinates (traditional: %s)', (traditional) => {
            const table = createMockTable({
                size: { type: TableSizeType.SPECIFIED, width: { v: 100, u: NumberUnitType.PERCENT } },
                legacyIndentAdjustment: { v: 7.2 },
                cellMargin: { start: { v: 7.2 }, end: { v: 7.2 }, top: { v: 0 }, bottom: { v: 0 } },
                tableColumns: [
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 200 } } },
                    { size: { type: TableSizeType.SPECIFIED, width: { v: 493.6 } } },
                ],
            });
            const source = JSON.stringify(table);
            const resolved = resolveTableLayoutColumns(table, 679.2, traditional);
            expect(resolved.tableColumns.reduce((width, column) => width + column.size.width.v, 0))
                .toBeCloseTo(traditional ? 693.6 : 679.2);
            expect(JSON.stringify(table)).toBe(source);
        });
    });

    describe('getTableLeft', () => {
        it.each([TableAlignmentType.CENTER, TableAlignmentType.END])('allows margin overflow only when requested (alignment: %s)', (align) => {
            const expected = align === TableAlignmentType.CENTER ? -29 : -58;
            expect(getTableLeft(554, 612, align, { v: 0 }, true)).toBe(expected);
            expect(getTableLeft(554, 612, align)).toBe(0);
            expect(getTableLeft(554, 612, align, { v: 0 }, false)).toBe(0);
        });

        it.each([TableAlignmentType.START, TableAlignmentType.CENTER, TableAlignmentType.END])('preserves tables that fit the column (alignment: %s)', (align) => {
            expect(getTableLeft(554, 120, align, { v: 8 }, true))
                .toBe(getTableLeft(554, 120, align, { v: 8 }));
        });

        it('centers a table within the supplied column width', () => {
            expect(getTableLeft(243, 243, TableAlignmentType.CENTER)).toBe(0);
            expect(261 + getTableLeft(243, 120, TableAlignmentType.CENTER)).toBe(322.5);
        });
    });

    describe('getTableSliceId', () => {
        it('concatenates tableId and sliceIndex with delimiter', () => {
            expect(getTableSliceId('table1', 0)).toBe('table1#-#0');
            expect(getTableSliceId('table1', 2)).toBe('table1#-#2');
            expect(getTableSliceId('my-table', 99)).toBe('my-table#-#99');
        });
    });

    describe('getTableIdAndSliceIndex', () => {
        it('parses sliced table id', () => {
            expect(getTableIdAndSliceIndex('table1#-#0')).toEqual({
                tableId: 'table1',
                sliceIndex: 0,
            });
            expect(getTableIdAndSliceIndex('table1#-#2')).toEqual({
                tableId: 'table1',
                sliceIndex: 2,
            });
        });

        it('returns sliceIndex 0 for unsliced table id', () => {
            expect(getTableIdAndSliceIndex('table1')).toEqual({
                tableId: 'table1',
                sliceIndex: 0,
            });
        });
    });

    describe('getNullTableSkeleton', () => {
        it('returns a skeleton with zero dimensions and given bounds', () => {
            const table = createMockTable();
            const skeleton = getNullTableSkeleton(10, 50, table);

            expect(skeleton.rows).toEqual([]);
            expect(skeleton.width).toBe(0);
            expect(skeleton.height).toBe(0);
            expect(skeleton.top).toBe(0);
            expect(skeleton.left).toBe(0);
            expect(skeleton.st).toBe(10);
            expect(skeleton.ed).toBe(50);
            expect(skeleton.tableId).toBe('test-table');
            expect(skeleton.tableSource).toBe(table);
        });
    });
});

describe('docs table layout', () => {
    beforeEach(() => {
        createSkeletonCellPagesMock.mockReset();
        createNullCellPageMock.mockReset();

        createNullCellPageMock.mockImplementation(() => ({
            page: makeCellPage(60, 10),
        }));

        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, _table: unknown, row: number, col: number, availableHeight?: number) => {
                const baseHeight = row === 0 ? 20 : 24;
                if (row === 1 && col === 0 && typeof availableHeight === 'number' && availableHeight < 40) {
                    return [makeCellPage(60, baseHeight), makeCellPage(60, 16)];
                }
                return [makeCellPage(60, baseHeight)];
            }
        );
    });

    it.each([false, true])('retains omitted grid columns on both sides of a row (sliced: %s)', (sliced) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableColumns = [15, 60, 60, 25].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }));
        tableSource.tableRows[0].gridBefore = 1;
        tableSource.tableRows[0].gridAfter = 1;
        tableSource.tableRows[1].gridBefore = 0;
        tableSource.tableRows[1].gridAfter = 0;
        const source = JSON.stringify(tableSource);
        const tables = sliced
            ? createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90).skeTables
            : [createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!];
        expect(tables[0].rows[0].cells.map((cell) => cell.left)).toEqual([15, 75]);
        expect(tables[0].width).toBe(160);
        const secondRow = tables.flatMap((table) => table.rows).find((row) => row.index === 1)!;
        expect(secondRow.cells[0].left).toBe(0);
        expect(JSON.stringify(tableSource)).toBe(source);
    });

    it.each(
        [DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN, DocumentFlavor.UNSPECIFIED, undefined].flatMap((flavor) =>
            [TableAlignmentType.CENTER, TableAlignmentType.END].flatMap((align) =>
                [false, true].flatMap((sliced) => [false, true].map((incremental) => ({ flavor, align, sliced, incremental })))
            )
        )
    )('positions oversized tables with the compatibility policy ($flavor, $align, sliced: $sliced, incremental: $incremental)', ({ flavor, align, sliced, incremental }) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        curPage.pageWidth = 100;
        tableSource.align = align;
        tableSource.size = { type: TableSizeType.SPECIFIED, width: { v: 120 } };
        if (flavor != null) {
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(flavor);
        }
        const source = JSON.stringify(tableSource);
        let tables;
        if (sliced) {
            if (incremental) {
                const state = startTableSkeletonsBuild(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 35)!;
                while (!stepTableSkeletonsBuild(state)) {
                    // Complete the resumable pagination path.
                }
                tables = state.result!.skeTables;
            } else {
                tables = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 35).skeTables;
            }
        } else if (incremental) {
            const state = startTableSkeletonBuild(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!;
            while (!stepTableSkeletonBuild(state)) {
                // Complete the resumable single-table path.
            }
            tables = [state.tableSkeleton];
        } else {
            tables = [createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!];
        }
        expect(tables.length).toBeGreaterThanOrEqual(sliced ? 2 : 1);
        const alignmentLeft = align === TableAlignmentType.CENTER ? -20 : -40;
        const expectedLeft = flavor === DocumentFlavor.TRADITIONAL ? alignmentLeft : 0;
        for (const table of tables) {
            expect(table.width).toBe(120);
            expect(table.left).toBe(expectedLeft);
        }
        expect(JSON.stringify(tableSource)).toBe(source);
    });

    it('creates table skeleton and applies row/cell alignment data', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);
        expect(skeleton).toBeTruthy();
        expect(skeleton?.rows.length).toBe(2);
        expect(skeleton?.width).toBeGreaterThan(0);
        expect(skeleton?.height).toBeGreaterThan(0);
        expect(skeleton?.left).toBeGreaterThanOrEqual(0);
        expect(skeleton?.rows[0].cells[0].marginTop).toBeGreaterThanOrEqual(1);
        expect(skeleton?.rows[0].cells[1].marginTop).toBeGreaterThanOrEqual(1);
    });

    it.each([VerticalAlignmentType.CENTER, VerticalAlignmentType.BOTTOM])(
        'keeps cell-relative floating anchors fixed while vertically aligning text (%s)',
        (vAlign) => {
            const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
            tableSource.tableRows[0].trHeight = { hRule: TableRowHeightRule.EXACT, val: { v: 180 } };
            tableSource.tableRows[0].tableCells[0].vAlign = vAlign;
            const anchors = [
                ['margin', ObjectRelativeFromV.MARGIN, PositionedObjectLayoutType.WRAP_NONE],
                ['page', ObjectRelativeFromV.PAGE, PositionedObjectLayoutType.WRAP_NONE],
                ['paragraph', ObjectRelativeFromV.PARAGRAPH, PositionedObjectLayoutType.WRAP_NONE],
                ['inline', ObjectRelativeFromV.MARGIN, PositionedObjectLayoutType.INLINE],
            ] as const;
            const cell = {
                ...makeCellPage(60, 20),
                skeDrawings: new Map(anchors.map(([drawingId, relativeFrom, layoutType]) => [drawingId, {
                    aTop: 10,
                    drawingOrigin: { layoutType, docTransform: { positionV: { relativeFrom, posOffset: 10 } } },
                }])),
            };
            createSkeletonCellPagesMock.mockImplementationOnce(() => [cell]);

            const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!;
            const result = skeleton.rows[0].cells[0];

            expect(result.marginTop).toBeGreaterThan(cell.originMarginTop);
            expect(result.marginTop + result.skeDrawings.get('margin')!.aTop).toBe(11);
            expect(result.marginTop + result.skeDrawings.get('page')!.aTop).toBe(11);
            expect(result.skeDrawings.get('paragraph')!.aTop).toBe(10);
            expect(result.skeDrawings.get('inline')!.aTop).toBe(10);
        }
    );

    it('builds a table one source cell at a time', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();
        const state = startTableSkeletonBuild(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(state).not.toBeNull();
        expect(stepTableSkeletonBuild(state!)).toBe(false);
        expect(state).toMatchObject({ rowIndex: 0, currentColumnIndex: 1, complete: false });
        expect(state?.tableSkeleton.rows).toHaveLength(1);

        expect(stepTableSkeletonBuild(state!)).toBe(false);
        expect(state).toMatchObject({ rowIndex: 1, currentColumnIndex: 0, complete: false });

        while (!stepTableSkeletonBuild(state!)) {
            // Continue until all source cells are complete.
        }
        expect(state).toMatchObject({ rowIndex: 2, complete: true });
        expect(state?.tableSkeleton.rows).toHaveLength(2);
    });

    it.each([false, true])('uses the section columns for percentage table width (pending columns: %s)', (pendingColumns) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        curPage.type = DocumentSkeletonPageType.BODY;
        const columns = [{ width: 100, isFull: false }, { width: 260, isFull: false }];
        curPage.sections = [{ columns: pendingColumns ? [] : columns }];
        sectionBreakConfig.columnProperties = [{ width: 100, paddingEnd: 20 }, { width: 260, paddingEnd: 0 }];
        tableSource.size = { type: TableSizeType.SPECIFIED, width: { v: 50, u: NumberUnitType.PERCENT } };
        tableSource.tableColumns = [25, 25].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }));
        createSkeletonCellPagesMock.mockImplementation((_ctx, _viewModel, _node, _section, table: ITable, _row, col: number) => [
            makeCellPage(table.tableColumns[col].size.width.v, 16),
        ]);

        const firstColumnTable = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!;
        expect(firstColumnTable.width).toBe(50);
        cachePrecomputedTableSkeleton(ctx, tableNode, firstColumnTable);

        columns[0].isFull = true;
        curPage.sections[0].columns = columns;
        const secondColumnTables = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90).skeTables;
        expect(secondColumnTables.map((table) => table.width)).toEqual([130]);
    });

    it('remeasures an edited cell using the active section column width', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        ctx.viewModel = viewModel;
        curPage.type = DocumentSkeletonPageType.BODY;
        curPage.sections = [{ columns: [{ width: 100, isFull: true }, { width: 260, isFull: false }] }];
        tableSource.size = { type: TableSizeType.SPECIFIED, width: { v: 50, u: NumberUnitType.PERCENT } };
        tableSource.tableColumns = [25, 25].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } }));
        createSkeletonCellPagesMock.mockImplementation((_ctx, _viewModel, _node, _section, table: ITable, _row, col: number) => [
            makeCellPage(table.tableColumns[col].size.width.v, 16),
        ]);

        const replacement = measureInteractionTableCell(ctx, curPage, tableNode, 0, 0, makeCellPage(65, 16) as any, sectionBreakConfig);

        expect(replacement?.width).toBe(65);
    });

    it.each([0, 0.005])('reuses precomputed rows when a table is split with a %s px width difference', (widthDifference) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();
        const state = startTableSkeletonBuild(ctx, curPage, viewModel, tableNode, sectionBreakConfig)!;
        while (!stepTableSkeletonBuild(state)) {
            // Build all source rows through the resumable path before pagination consumes them.
        }
        cachePrecomputedTableSkeleton(ctx, tableNode, state.tableSkeleton);
        const callsBeforePagination = createSkeletonCellPagesMock.mock.calls.length;

        curPage.pageWidth += widthDifference;
        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);

        expect(result.skeTables.flatMap((table) => table.rows).filter((row) => !row.isRepeatRow)).toHaveLength(2);
        expect(createSkeletonCellPagesMock.mock.calls.length).toBe(callsBeforePagination);
    });

    it.each([0, 0.005])('reuses incremental table pagination with a %s px width difference', (widthDifference) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();
        const state = startTableSkeletonsBuild(
            ctx,
            curPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            90
        )!;

        expect(stepTableSkeletonsBuild(state)).toBe(false);
        expect(state).toMatchObject({ rowIndex: 0, columnIndex: 1, complete: false });
        while (!stepTableSkeletonsBuild(state)) {
            // Continue through each cell paragraph until exact pagination is ready.
        }
        expect(state.result).not.toBeNull();

        cachePrecomputedSlicedTableSkeletons(ctx, tableNode, state.availableWidth, 90, state.result!);
        const callsBeforeConsume = createSkeletonCellPagesMock.mock.calls.length;
        curPage.pageWidth += widthDifference;
        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);

        expect(result.skeTables.map(({ width, height, rows }) => ({ width, height, rows: rows.length })))
            .toEqual(state.result!.skeTables.map(({ width, height, rows }) => ({ width, height, rows: rows.length })));
        expect(createSkeletonCellPagesMock.mock.calls.length).toBe(callsBeforeConsume);
    });

    it('replays deferred table slices with their original positions after a placement attempt', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();
        type DeferredRequest = Parameters<NonNullable<ILayoutContext['deferSlicedTableLayout']>>[0];
        let request: DeferredRequest | undefined;
        ctx.deferSlicedTableLayout = (value: DeferredRequest) => {
            request = value;
            return true;
        };

        const provisional = createTableSkeletons(
            ctx,
            curPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            90
        );

        expect(provisional).toEqual({ skeTables: [], fromCurrentPage: false });
        expect(request).toMatchObject({
            curPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            availableHeight: 90,
        });

        ctx.deferSlicedTableLayout = undefined;
        const state = startTableSkeletonsBuild(
            ctx,
            request!.curPage,
            request!.viewModel,
            request!.tableNode,
            request!.sectionBreakConfig,
            request!.availableHeight
        )!;
        while (!stepTableSkeletonsBuild(state)) {
            // Resume the exact deferred request one cell paragraph at a time.
        }
        cachePrecomputedSlicedTableSkeletons(
            ctx,
            tableNode,
            state.availableWidth,
            request!.availableHeight,
            state.result!
        );

        ctx.deferSlicedTableLayout = () => true;
        const initialPositions = state.result!.skeTables.map(({ top, left }) => ({ top, left }));
        const firstAttempt = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);
        const firstSlice = firstAttempt.skeTables.shift()!;
        firstSlice.top = 180;
        firstSlice.left = 120;
        firstSlice.parent = curPage;

        const replay = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);
        expect(replay.skeTables.map(({ top, left }) => ({ top, left }))).toEqual(initialPositions);
        expect(replay.skeTables[0].parent).toBeUndefined();
    });

    it('uses every nested cell page when estimating a table inside a cell', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        curPage.type = DocumentSkeletonPageType.CELL;
        tableSource.tableRows = [{
            trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
            cantSplit: BooleanNumber.FALSE,
            tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
        }];
        tableNode.children = [createRowNode(1, 20, 1) as any];
        createSkeletonCellPagesMock.mockReturnValue([
            makeCellPage(60, 20),
            makeCellPage(60, 30),
        ]);

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.height).toBe(54);
        expect(skeleton?.rows[0].height).toBe(54);
    });

    it('does not count top-level cell continuation pages before the table paginator runs', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows = [{
            trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
            cantSplit: BooleanNumber.FALSE,
            tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
        }];
        tableNode.children = [createRowNode(1, 20, 1) as any];
        createSkeletonCellPagesMock.mockReturnValue([
            makeCellPage(60, 20),
            makeCellPage(60, 30),
        ]);

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.height).toBe(22);
        expect(skeleton?.rows[0].height).toBe(22);
    });

    it('keeps covered merged cells as non-rendering layout placeholders', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, table: any, row: number, col: number) => {
                const columnSpan = Math.max(1, table.tableRows[row].tableCells[col].columnSpan ?? 1);
                return [makeCellPage(60 * columnSpan, 20)];
            }
        );
        tableSource.tableRows[0].tableCells = [
            { columnSpan: 2, vAlign: VerticalAlignmentType.TOP },
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
            { vAlign: VerticalAlignmentType.TOP },
        ];
        tableNode.children[0] = createRowNode(1, 30, 3) as any;

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton).not.toBeNull();
        const cells = skeleton!.rows[0].cells;
        expect(cells).toHaveLength(3);
        expect((cells[1] as any).isMergedCellCovered).toBe(true);
        expect(cells[2].left).toBe(120);
        expect(createSkeletonCellPagesMock.mock.calls.some((call) => call[5] === 0 && call[6] === 1)).toBe(false);
    });

    it('does not shift cells after a same-row horizontally covered merged cell', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, table: any, row: number, col: number) => {
                const columnSpan = Math.max(1, table.tableRows[row].tableCells[col].columnSpan ?? 1);
                return [makeCellPage(60 * columnSpan, 20)];
            }
        );
        tableSource.tableRows[0].tableCells = [
            { vAlign: VerticalAlignmentType.TOP },
            { columnSpan: 2, vAlign: VerticalAlignmentType.TOP },
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
            { vAlign: VerticalAlignmentType.TOP },
        ];
        tableNode.children[0] = createRowNode(1, 30, 4) as any;

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.rows[0].cells[3].left).toBe(180);
    });

    it('expands merged master cell height across spanned rows', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].tableCells = [
            { rowSpan: 2, columnSpan: 2, vAlign: VerticalAlignmentType.TOP },
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
        ];
        tableSource.tableRows[1].tableCells = [
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
        ];

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.rows[0].cells[0].pageHeight).toBe(
            skeleton!.rows[0].height + skeleton!.rows[1].height
        );
    });

    it.each([
        { flavor: DocumentFlavor.MODERN, fixedLastRow: false, heights: [22, 80] },
        { flavor: DocumentFlavor.TRADITIONAL, fixedLastRow: false, heights: [22, 80] },
        { flavor: DocumentFlavor.TRADITIONAL, fixedLastRow: true, heights: [74, 28] },
    ])('expands the last flexible row of a vertical merge ($flavor, fixed last: $fixedLastRow)', ({ flavor, fixedLastRow, heights }) => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        useDocumentFlavor(sectionBreakConfig, flavor);
        if (fixedLastRow) {
            tableSource.tableRows[1].trHeight.hRule = TableRowHeightRule.EXACT;
        }
        tableSource.tableRows[0].tableCells = [
            { rowSpan: 2, vAlign: VerticalAlignmentType.TOP },
            { vAlign: VerticalAlignmentType.TOP },
        ];
        tableSource.tableRows[1].tableCells = [
            { rowSpan: 0, columnSpan: 0, vAlign: VerticalAlignmentType.TOP },
            { vAlign: VerticalAlignmentType.TOP },
        ];
        createSkeletonCellPagesMock.mockImplementation(
            (
                _ctx: unknown,
                _viewModel: unknown,
                _cellNode: unknown,
                _section: unknown,
                _table: unknown,
                row: number,
                col: number
            ) => [makeCellPage(60, row === 0 && col === 0 ? 100 : row === 0 ? 20 : 30)]
        );

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.height).toBe(102);
        expect(skeleton?.rows.map((row) => row.height)).toEqual(heights);
        expect(skeleton?.rows[0].cells[0].pageHeight).toBe(102);
    });

    it('treats at-least row height as a minimum so wrapped cell content remains visible', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].trHeight = {
            hRule: TableRowHeightRule.AT_LEAST,
            val: { v: 18 },
        };
        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, _table: unknown, row: number) =>
                [makeCellPage(60, row === 0 ? 48 : 20)]
        );

        const skeleton = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(skeleton?.rows[0].height).toBe(50);
        expect(skeleton?.rows[0].cells[0].pageHeight).toBe(50);
    });

    it('creates sliced tables when available height is limited', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig } = createContextAndTable();

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);
        expect(result.skeTables.length).toBeGreaterThan(0);
        expect(typeof result.fromCurrentPage).toBe('boolean');
        expect(result.skeTables[0].rows.length).toBeGreaterThan(0);

        if (result.skeTables.length > 1) {
            expect(result.skeTables[1].tableId).toContain('#-#');
        }
    });

    it('keeps a table on the current page when it only slightly overflows available height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        useDocumentFlavor(sectionBreakConfig, DocumentFlavor.TRADITIONAL);
        tableSource.tableRows = [
            {
                repeatHeaderRow: BooleanNumber.FALSE,
                trHeight: {
                    hRule: TableRowHeightRule.AUTO,
                    val: { v: 16 },
                },
                cantSplit: BooleanNumber.FALSE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            },
        ];
        tableNode.children = [createRowNode(1, 20, 2) as any];
        createSkeletonCellPagesMock.mockImplementation(() => [makeCellPage(60, 115)]);

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 109);

        expect(result.skeTables[0].height).toBe(117);
        expect(result.fromCurrentPage).toBe(true);
    });

    it('opens a new table slice in modern documents when it overflows available height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        useDocumentFlavor(sectionBreakConfig, DocumentFlavor.MODERN);
        tableSource.tableRows = [
            {
                repeatHeaderRow: BooleanNumber.FALSE,
                trHeight: {
                    hRule: TableRowHeightRule.AUTO,
                    val: { v: 16 },
                },
                cantSplit: BooleanNumber.FALSE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            },
        ];
        tableNode.children = [createRowNode(1, 20, 2) as any];
        createSkeletonCellPagesMock.mockImplementation(() => [makeCellPage(60, 115)]);

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 109);

        expect(result.skeTables[0].height).toBe(117);
        expect(result.fromCurrentPage).toBe(false);
    });

    it('DOCX golden e2e lays out splittable auto rows against the remaining page height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].repeatHeaderRow = BooleanNumber.FALSE;
        tableSource.tableRows[0].trHeight = {
            hRule: TableRowHeightRule.EXACT,
            val: { v: 140 },
        };
        tableSource.tableRows[1].trHeight = {
            hRule: TableRowHeightRule.AUTO,
            val: { v: 0 },
        };
        tableSource.tableRows[1].cantSplit = BooleanNumber.FALSE;
        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, _table: unknown, row: number, _col: number) =>
                row === 0 ? [makeCellPage(60, 20)] : [makeCellPage(60, 80)]
        );

        createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 240);

        const secondRowCall = createSkeletonCellPagesMock.mock.calls.find((call) => call[5] === 1 && call[6] === 0);
        expect(secondRowCall?.[7]).toBe(100);
    });

    it('top-aligns every continuation fragment of a vertically centered split row', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].tableCells = [
            { vAlign: VerticalAlignmentType.CENTER },
            { vAlign: VerticalAlignmentType.CENTER },
        ];
        tableSource.tableRows[0].cantSplit = BooleanNumber.FALSE;
        tableNode.children = [createRowNode(1, 20, 2) as any];
        createSkeletonCellPagesMock.mockImplementation(() => [makeCellPage(60, 20), makeCellPage(60, 20)]);

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);
        const fragments = result.skeTables.flatMap((table) => table.rows).filter((row) => row.index === 0);

        expect(fragments).toHaveLength(2);
        expect(fragments.flatMap((row) => row.cells).every((cell) => cell.marginTop === cell.originMarginTop)).toBe(true);
    });

    it('keeps a row that fits on one page together instead of splitting it', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        const rowSource = tableSource.tableRows[0];
        rowSource.repeatHeaderRow = BooleanNumber.FALSE;
        rowSource.cantSplit = BooleanNumber.FALSE;
        rowSource.tableCells = [
            { vAlign: VerticalAlignmentType.CENTER },
            { vAlign: VerticalAlignmentType.CENTER },
        ];
        tableNode.children = [createRowNode(1, 20, 2) as any];
        useDocumentFlavor(sectionBreakConfig, DocumentFlavor.TRADITIONAL);

        const precomputed = getNullTableSkeleton(0, 20, createMockTable({
            ...tableSource,
            tableColumns: [60, 60].map((width) => ({ size: { type: TableSizeType.SPECIFIED, width: { v: width } } })),
        }));
        const row = {
            index: 0,
            top: 0,
            height: 200,
            cells: [{ ...makeCellPage(60, 40), sections: [] }, { ...makeCellPage(60, 200), sections: [] }],
            rowSource,
            parent: precomputed,
        } as any;
        precomputed.rows = [row];
        precomputed.height = 200;
        cachePrecomputedTableSkeleton(ctx, tableNode, precomputed);

        createSkeletonCellPagesMock.mockReturnValue([makeCellPage(60, 60), makeCellPage(60, 140)]);

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);
        const fragments = result.skeTables.flatMap((table) => table.rows).filter((candidate) => candidate.index === 0);

        expect(fragments).toHaveLength(1);
        expect(result.fromCurrentPage).toBe(false);
        expect(fragments[0].cells[0].marginTop).toBe(80);
    });

    it('propagates an explicit cell page boundary through an ancestor table measured with infinite height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows = [{
            trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
            cantSplit: BooleanNumber.FALSE,
            tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
        }];
        tableNode.children = [createRowNode(1, 20, 1) as any];
        createSkeletonCellPagesMock.mockReturnValue([
            makeCellPage(60, 20),
            { ...makeCellPage(60, 20), breakType: BreakType.PAGE, isExplicitPageBreak: true },
        ]);

        const result = createTableSkeletons(
            ctx,
            curPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            Number.POSITIVE_INFINITY
        );

        expect(result.skeTables).toHaveLength(2);
        expect(result.skeTables.map((table) => table.rows.length)).toEqual([1, 1]);
    });

    it('does not propagate a natural cell continuation through an ancestor table measured with infinite height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows = [{
            trHeight: { hRule: TableRowHeightRule.AUTO, val: { v: 0 } },
            cantSplit: BooleanNumber.FALSE,
            tableCells: [{ vAlign: VerticalAlignmentType.TOP }],
        }];
        tableNode.children = [createRowNode(1, 20, 1) as any];
        createSkeletonCellPagesMock.mockReturnValue([
            makeCellPage(60, 20),
            { ...makeCellPage(60, 20), breakType: BreakType.PAGE, isNaturalPageOverflow: true },
        ]);

        const result = createTableSkeletons(
            ctx,
            curPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            Number.POSITIVE_INFINITY
        );

        expect(result.skeTables).toHaveLength(1);
        expect(result.skeTables[0].rows).toHaveLength(2);
    });

    it('DOCX golden e2e lays out splittable at-least rows against the remaining page height', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].repeatHeaderRow = BooleanNumber.FALSE;
        tableSource.tableRows[0].trHeight = {
            hRule: TableRowHeightRule.AT_LEAST,
            val: { v: 20 },
        };
        tableSource.tableRows[0].cantSplit = BooleanNumber.FALSE;

        createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 90);

        const firstRowCall = createSkeletonCellPagesMock.mock.calls.find((call) => call[5] === 0 && call[6] === 0);
        expect(firstRowCall?.[7]).toBe(90);
    });

    it('uses the declared height for exact rows even when content is taller', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[0].trHeight = {
            hRule: TableRowHeightRule.EXACT,
            val: { v: 40 },
        };
        createSkeletonCellPagesMock.mockReturnValue([makeCellPage(60, 90)]);

        const result = createTableSkeleton(ctx, curPage, viewModel, tableNode, sectionBreakConfig);

        expect(result?.rows[0].height).toBe(40);
    });

    it('keeps a splittable auto row on the current page when its first slice slightly overflows', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        useDocumentFlavor(sectionBreakConfig, DocumentFlavor.TRADITIONAL);
        tableSource.tableRows[0].repeatHeaderRow = BooleanNumber.FALSE;
        tableSource.tableRows[0].trHeight = {
            hRule: TableRowHeightRule.EXACT,
            val: { v: 140 },
        };
        tableSource.tableRows[1].trHeight = {
            hRule: TableRowHeightRule.AUTO,
            val: { v: 0 },
        };
        tableSource.tableRows[1].cantSplit = BooleanNumber.FALSE;
        createSkeletonCellPagesMock.mockImplementation(
            (_ctx: unknown, _viewModel: unknown, _cellNode: unknown, _section: unknown, _table: unknown, row: number) =>
                row === 0 ? [makeCellPage(60, 20)] : [makeCellPage(60, 100.5)]
        );

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 240);

        expect(result.skeTables[0].rows.map((row) => row.index)).toEqual([0, 1]);
        expect(result.skeTables[1]?.rows.map((row) => row.index) ?? []).not.toContain(1);
    });

    it('DOCX golden e2e repeats multiple leading header rows on sliced table pages', () => {
        const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
        tableSource.tableRows[1].repeatHeaderRow = BooleanNumber.TRUE;
        tableSource.tableRows.push(
            {
                repeatHeaderRow: BooleanNumber.FALSE,
                trHeight: {
                    hRule: TableRowHeightRule.EXACT,
                    val: { v: 70 },
                },
                cantSplit: BooleanNumber.FALSE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            },
            {
                repeatHeaderRow: BooleanNumber.FALSE,
                trHeight: {
                    hRule: TableRowHeightRule.EXACT,
                    val: { v: 40 },
                },
                cantSplit: BooleanNumber.FALSE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            }
        );
        tableNode.children.push(createRowNode(41, 60, 2) as any, createRowNode(61, 80, 2) as any);

        const result = createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 110);

        expect(result.skeTables.length).toBeGreaterThan(1);
        expect(result.skeTables[1].rows[0]).toMatchObject({ index: 0, isRepeatRow: true });
        expect(result.skeTables[1].rows[1]).toMatchObject({ index: 1, isRepeatRow: true });
        expect(result.skeTables[1].rows[2]).toMatchObject({ index: 2, isRepeatRow: false });
    });

    it('DOCX golden e2e paginates an all-header table like the same table without repeat headers', () => {
        const paginate = (repeatHeaderRow: BooleanNumber) => {
            const { ctx, curPage, viewModel, tableNode, sectionBreakConfig, tableSource } = createContextAndTable();
            const row = {
                repeatHeaderRow,
                trHeight: {
                    hRule: TableRowHeightRule.AT_LEAST,
                    val: { v: 60 },
                },
                cantSplit: BooleanNumber.TRUE,
                tableCells: [
                    { vAlign: VerticalAlignmentType.TOP },
                    { vAlign: VerticalAlignmentType.TOP },
                ],
            };
            tableSource.tableRows = new Array(9).fill(null).map(() => ({ ...row }));
            tableNode.children = new Array(9).fill(null).map((_, index) => createRowNode(index * 20 + 1, index * 20 + 20, 2));

            return createTableSkeletons(ctx, curPage, viewModel, tableNode, sectionBreakConfig, 100).skeTables.map(
                (table) => table.rows.filter((tableRow) => !tableRow.isRepeatRow).map((tableRow) => tableRow.index)
            );
        };

        expect(paginate(BooleanNumber.TRUE)).toEqual(paginate(BooleanNumber.FALSE));
    });

    it('returns an empty slice result when the table is missing', () => {
        const { ctx, curPage, tableNode, sectionBreakConfig } = createContextAndTable();
        const noTableViewModel = {
            getTableByStartIndex: vi.fn(() => null),
        };

        expect(createTableSkeleton(ctx, curPage, noTableViewModel as any, tableNode, sectionBreakConfig)).toBeNull();
        const sliced = createTableSkeletons(ctx, curPage, noTableViewModel as any, tableNode, sectionBreakConfig, 100);
        expect(sliced.skeTables).toEqual([]);
        expect(sliced.fromCurrentPage).toBe(false);
    });
});
