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

import type { IDocumentData } from '@univerjs/core';
import {
    AlignTypeH,
    BooleanNumber,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    Injector,
    LocaleService,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PRESET_LIST_TYPE,
    TableAlignmentType,
    TableRowHeightRule,
    TableSizeType,
    TableTextWrapType,
    Univer,
} from '@univerjs/core';
import { afterEach } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../../../../basics/i-document-skeleton-cached';
import type { ISectionBreakConfig } from '../../../../../../basics/interfaces';
import type { DataStreamTreeNode } from '../../../../view-model/data-stream-tree-node';
import type { ILayoutContext } from '../../../tools';
import { DocumentViewModel } from '../../../../view-model/document-view-model';
import { DocumentSkeleton } from '../../../doc-skeleton';
import { Hyphen } from '../../../hyphenation/hyphen';
import { LanguageDetector } from '../../../hyphenation/language-detector';
import { createSkeletonPage } from '../../../model/page';
import { getNullSkeleton, prepareSectionBreakConfig } from '../../../tools';

export interface IParagraphLayoutTestBed {
    injector: Injector;
    dataModel: DocumentDataModel;
    viewModel: DocumentViewModel;
    ctx: ILayoutContext;
    paragraphNode: DataStreamTreeNode;
    sectionBreakConfig: ISectionBreakConfig;
    curPage: IDocumentSkeletonPage;
}

const roots = new Set<Injector>();
afterEach(() => {
    for (const root of roots) {
        root.dispose();
    }
    roots.clear();
});

export function createDocumentLayoutTestBed(documentData: Partial<IDocumentData>) {
    const root = new Injector([[Univer]]);
    roots.add(root);
    const injector = root.get(Univer).__getInjector();
    injector.add([DocumentDataModel, { useFactory: () => injector.createInstance(DocumentDataModel, documentData) }]);
    const dataModel = injector.get(DocumentDataModel);
    injector.add([DocumentViewModel, { useFactory: () => injector.createInstance(DocumentViewModel, dataModel) }]);
    injector.add([DocumentSkeleton, { useFactory: DocumentSkeleton.create, deps: [DocumentViewModel, LocaleService] }]);
    return { injector, dataModel, viewModel: injector.get(DocumentViewModel) };
}

function createParagraphDocumentData(
    content: string,
    overrides: { body?: Record<string, unknown>; documentStyle?: Record<string, unknown>; [key: string]: unknown } = {}
): Partial<IDocumentData> {
    const dataStream = `${content}\r\n`;
    const bodyOverride = (overrides.body ?? {}) as Record<string, unknown>;
    const documentStyleOverride = (overrides.documentStyle ?? {}) as Record<string, unknown>;
    const documentData = {
        id: 'test-doc',
        drawings: {},
        drawingsOrder: [] as string[],
        ...overrides,
        body: {
            dataStream,
            textRuns: [{ st: 0, ed: dataStream.length, ts: {} }],
            paragraphs: [{ startIndex: content.length, paragraphId: 'para_layout_test' }],
            sectionBreaks: [{ sectionId: 'section_fixture_1026', startIndex: content.length + 1 }],
            ...bodyOverride,
        },
        documentStyle: {
            pageSize: { width: 400, height: 600 },
            marginTop: 20,
            marginBottom: 20,
            marginLeft: 20,
            marginRight: 20,
            ...documentStyleOverride,
        },
    };
    return documentData as unknown as Partial<IDocumentData>;
}

function createLayoutContext(viewModel: DocumentViewModel, localeService: LocaleService): ILayoutContext {
    const dataModel = viewModel.getDataModel();
    const { documentStyle, drawings, lists: customLists = {} } = dataModel;
    const lists = { ...PRESET_LIST_TYPE, ...customLists };
    const { headerTreeMap, footerTreeMap } = viewModel.getHeaderFooterTreeMap();

    const docsConfig = {
        headerTreeMap,
        footerTreeMap,
        lists,
        drawings,
        localeService,
        paragraphLineGapDefault: documentStyle.paragraphLineGapDefault ?? 0,
        defaultTabStop: documentStyle.defaultTabStop ?? 10.5,
        documentTextStyle: documentStyle.textStyle ?? {},
    };

    const skeleton = getNullSkeleton();
    const { skeHeaders, skeFooters, skeListLevel, drawingAnchor } = skeleton;

    const skeletonResourceReference = {
        skeHeaders,
        skeFooters,
        skeListLevel,
        drawingAnchor,
    };

    return {
        viewModel,
        dataModel,
        skeleton,
        skeletonResourceReference,
        docsConfig,
        layoutStartPointer: { '': null },
        isDirty: false,
        floatObjectsCache: new Map(),
        paragraphConfigCache: new Map(),
        sectionBreakConfigCache: new Map(),
        paragraphsOpenNewPage: new Set(),
        paginationMetrics: {
            constrainedParagraphs: 0,
            noConstraintParagraphs: 0,
            measuredLineCount: 0,
            retryCount: 0,
            movedLineCount: 0,
            keepNextScanCount: 0,
            peakCheckpointLineCount: 0,
        },
        hyphen: Hyphen.getInstance(),
        languageDetector: LanguageDetector.getInstance(),
    } as ILayoutContext;
}

function getFirstParagraphNode(viewModel: DocumentViewModel): DataStreamTreeNode {
    const sectionNode = viewModel.getChildren()[0];
    return sectionNode.children[0];
}

function createInitialPage(ctx: ILayoutContext, sectionBreakConfig: ISectionBreakConfig): IDocumentSkeletonPage {
    return createSkeletonPage(ctx, sectionBreakConfig, ctx.skeletonResourceReference);
}

export interface ISectionLayoutTestBed {
    injector: Injector;
    dataModel: DocumentDataModel;
    viewModel: DocumentViewModel;
    ctx: ILayoutContext;
    sectionNode: DataStreamTreeNode;
    sectionBreakConfig: ISectionBreakConfig;
    curPage: IDocumentSkeletonPage;
}

export function createParagraphLayoutTestBed(
    content: string,
    overrides: { body?: Record<string, unknown>; documentStyle?: Record<string, unknown>; [key: string]: unknown } = {}
): IParagraphLayoutTestBed {
    const { injector, dataModel, viewModel } = createDocumentLayoutTestBed(createParagraphDocumentData(content, overrides));
    const ctx = createLayoutContext(viewModel, injector.get(LocaleService));
    const paragraphNode = getFirstParagraphNode(viewModel);
    const sectionBreakConfig = prepareSectionBreakConfig(ctx, 0);
    const curPage = createInitialPage(ctx, sectionBreakConfig);

    return {
        injector,
        dataModel,
        viewModel,
        ctx,
        paragraphNode,
        sectionBreakConfig,
        curPage,
    };
}

export function createSectionLayoutTestBed(
    contents: string[],
    overrides: { body?: Record<string, unknown>; documentStyle?: Record<string, unknown>; [key: string]: unknown } = {}
): ISectionLayoutTestBed {
    const dataStream = `${contents.join('\r')}\r\n`;
    let currentIndex = 0;
    const paragraphs = contents.map((content) => {
        currentIndex += content.length;
        const startIndex = currentIndex;
        currentIndex += 1; // \r
        return { startIndex };
    });

    const bodyOverride = (overrides.body ?? {}) as Record<string, unknown>;
    const documentStyleOverride = (overrides.documentStyle ?? {}) as Record<string, unknown>;
    const documentData = {
        id: 'test-doc',
        drawings: {},
        drawingsOrder: [] as string[],
        ...overrides,
        body: {
            dataStream,
            textRuns: [{ st: 0, ed: dataStream.length, ts: {} }],
            paragraphs,
            sectionBreaks: [{ sectionId: 'section_fixture_1027', startIndex: dataStream.length - 1 }],
            ...bodyOverride,
        },
        documentStyle: {
            pageSize: { width: 400, height: 600 },
            marginTop: 20,
            marginBottom: 20,
            marginLeft: 20,
            marginRight: 20,
            ...documentStyleOverride,
        },
    };

    const { injector, dataModel, viewModel } = createDocumentLayoutTestBed(documentData as unknown as Partial<IDocumentData>);
    const ctx = createLayoutContext(viewModel, injector.get(LocaleService));
    const sectionNode = viewModel.getChildren()[0];
    const sectionBreakConfig = prepareSectionBreakConfig(ctx, 0);
    const curPage = createInitialPage(ctx, sectionBreakConfig);

    return {
        injector,
        dataModel,
        viewModel,
        ctx,
        sectionNode,
        sectionBreakConfig,
        curPage,
    };
}

interface IUnequalColumnTableOptions {
    columnWidths: number[];
    heights: number[];
    beforeTable: string;
    afterTable?: string;
    pageHeight: number;
    textWrap?: TableTextWrapType;
    align?: TableAlignmentType;
}

export function createUnequalColumnTableTestBed(options: IUnequalColumnTableOptions) {
    const {
        columnWidths,
        heights,
        beforeTable,
        afterTable = '',
        pageHeight,
        textWrap = TableTextWrapType.NONE,
        align = TableAlignmentType.START,
    } = options;
    const columnGap = 20;
    const pageWidth = columnWidths.reduce((sum, width) => sum + width, 0) + (columnWidths.length - 1) * columnGap + 40;
    const T = DataStreamTreeTokenType;
    const row = `${T.TABLE_ROW_START}${T.TABLE_CELL_START}Cell\r\n${T.TABLE_CELL_END}${T.TABLE_ROW_END}`;
    const table = `${T.TABLE_START}${row.repeat(heights.length)}${T.TABLE_END}`;
    const trailingText = afterTable.length > 0 && !afterTable.endsWith('\r') ? `${afterTable}\r` : afterTable;
    const dataStream = `${beforeTable}${table}\r${trailingText}\n`;
    const tableEnd = beforeTable.length + table.length;
    return createParagraphLayoutTestBed('', {
        body: {
            dataStream,
            paragraphs: [...dataStream.matchAll(/\r/g)]
                .filter(({ index }) => index !== tableEnd)
                .map(({ index }) => ({ startIndex: index, paragraphId: `p-${index}` })),
            sectionBreaks: [
                ...[...dataStream.matchAll(/\n/g)].slice(0, -1).map(({ index }) => ({
                    startIndex: index,
                    sectionId: `cell-${index}`,
                })),
                {
                    startIndex: dataStream.length - 1,
                    sectionId: 'columns',
                    columnProperties: columnWidths.map((width, index) => ({
                        width,
                        paddingEnd: index < columnWidths.length - 1 ? columnGap : 0,
                    })),
                },
            ],
            tables: [{ tableId: 'table', startIndex: beforeTable.length, endIndex: tableEnd }],
        },
        tableSource: {
            table: {
                tableId: 'table',
                align,
                indent: { v: 0 },
                textWrap,
                position: {
                    positionH: textWrap === TableTextWrapType.WRAP
                        ? { relativeFrom: ObjectRelativeFromH.COLUMN, align: AlignTypeH.CENTER }
                        : { relativeFrom: ObjectRelativeFromH.COLUMN },
                    positionV: textWrap === TableTextWrapType.WRAP
                        ? { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 }
                        : { relativeFrom: ObjectRelativeFromV.PARAGRAPH },
                },
                dist: { distT: 0, distB: 0, distL: 0, distR: 0 },
                size: { type: TableSizeType.SPECIFIED, width: { v: 100, u: NumberUnitType.PERCENT } },
                tableRows: heights.map((height) => ({
                    tableCells: [{}],
                    cantSplit: BooleanNumber.TRUE,
                    trHeight: { val: { v: height }, hRule: TableRowHeightRule.EXACT },
                })),
                tableColumns: [{ size: { type: TableSizeType.SPECIFIED, width: { v: columnWidths[0] } } }],
            },
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: pageWidth, height: pageHeight },
            marginTop: 20,
            marginBottom: 20,
            marginLeft: 20,
            marginRight: 20,
        },
    });
}
