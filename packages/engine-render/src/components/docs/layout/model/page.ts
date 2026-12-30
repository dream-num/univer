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

import type { IDocumentBody, ITable, ITableRow, Nullable } from '@univerjs/core';
import {
    BooleanNumber,
    CustomRangeType,
    DocumentDataModel,
    GridType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PageOrientType,
    PositionedObjectLayoutType,
    TableTextWrapType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonHeaderFooter,
    IDocumentSkeletonPage,
    ISkeletonResourceReference,
} from '../../../../basics/i-document-skeleton-cached';
import type { ISectionBreakConfig } from '../../../../basics/interfaces';
import type { DataStreamTreeNode } from '../../view-model/data-stream-tree-node';
import type { ILayoutContext, IStoryPageGeometry } from '../tools';
import { BreakType, DocumentSkeletonPageType } from '../../../../basics/i-document-skeleton-cached';
import { ptToPixel } from '../../../../basics/tools';
import { getDocumentCompatibilityPolicy, isTraditionalDocumentCompatibility } from '../../document-compatibility';
import { getHeaderFooterReferencePageKey } from '../../header-footer-reference';
import { DocumentViewModel } from '../../view-model/document-view-model';
import { dealWithSection } from '../block/section';
import { getHeaderFooterReferenceOffsetMap, remapHeaderFooterReferenceSkeleton } from '../header-footer-reference-projection';
import { getCellBorderWidth, getTableCellSpacing, getTableCellSpacingInsets } from '../table-cell-spacing';
import {
    DirtyLayoutStep,
    getDirtyLayoutRetryStep,
    getGlyphGroupWidth,
    getLastLine,
    getPositionVertical,
    isDirtyAnchorExhausted,
    markDirtyAnchorExhausted,
    MAX_DIRTY_LAYOUT_RETRIES,
    resetContext,
    restoreDetachedFloatDrawings,
    updateBlockIndex,
    updateInlineDrawingCoordsAndBorder,
} from '../tools';
import { createSkeletonSection } from './section';

function getHeaderFooterMaxHeight(pageHeight: number) {
    return (pageHeight - 100) / 2;
}

// New data structure framework
// Determine odd and even page numbers
export function getNextSkeletonPageNumber(page: IDocumentSkeletonPage, section: ISectionBreakConfig): number {
    // A continuous section can start on the preceding section's physical page.
    // Keep that page's label, then advance the new section's own counter.
    return page.type === DocumentSkeletonPageType.BODY && page.sectionId !== section.sectionId
        ? (section.pageNumberStart ?? page.pageNumber) + 1
        : page.pageNumber + 1;
}

export function createSkeletonPage(
    ctx: ILayoutContext,
    sectionBreakConfig: ISectionBreakConfig,
    skeletonResourceReference: ISkeletonResourceReference,
    pageNumber = 1,
    breakType = BreakType.SECTION,
    pageContext?: Pick<IDocumentSkeletonPage, 'type' | 'segmentId'>
): IDocumentSkeletonPage {
    let page: IDocumentSkeletonPage;
    if (sectionBreakConfig.cellTableId) {
        page = _getNullPage(DocumentSkeletonPageType.CELL, sectionBreakConfig.cellTableId);
    } else if (ctx.noteSegmentId) {
        page = _getNullPage(DocumentSkeletonPageType.NOTE, ctx.noteSegmentId);
    } else {
        page = _getNullPage(pageContext?.type, pageContext?.segmentId);
    }

    const {
        sectionId,
        pageNumberStart = 1,
        pageNumberFormat,
        pageSize = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY },
        pageOrient = PageOrientType.PORTRAIT,
        headerIds = {},
        footerIds = {},
        useFirstPageHeaderFooter,
        evenAndOddHeaders,
        footerTreeMap,
        headerTreeMap,
        columnProperties = [],
        columnSeparatorType,
        marginTop = 0,
        marginBottom = 0,
        marginHeader: _marginHeader = 0,
        marginFooter: _marginFooter = 0,
        marginLeft = 0,
        marginRight = 0,
        renderConfig = {},
    } = sectionBreakConfig;

    const { skeHeaders, skeFooters } = skeletonResourceReference;

    const { width: pageWidth = Number.POSITIVE_INFINITY, height: configuredHeight = Number.POSITIVE_INFINITY } = pageSize;
    const pageHeight = sectionBreakConfig.cellPageHeights?.[pageNumber - 1] ?? configuredHeight;

    page.pageNumber = pageNumber;
    page.sectionId = sectionId;
    page.pageNumberStart = pageNumberStart;
    page.pageNumberFormat = pageNumberFormat;
    page.renderConfig = renderConfig;
    page.marginLeft = marginLeft;
    page.marginRight = marginRight;
    page.breakType = breakType;
    page.pageWidth = pageWidth;
    page.width = 0;
    page.pageHeight = pageHeight;
    page.height = 0;
    page.pageOrient = pageOrient;

    const { defaultHeaderId, evenPageHeaderId, firstPageHeaderId } = headerIds;
    const { defaultFooterId, evenPageFooterId, firstPageFooterId } = footerIds;

    let headerId = defaultHeaderId ?? '';
    let footerId = defaultFooterId ?? '';
    if (pageNumber === pageNumberStart && useFirstPageHeaderFooter === BooleanNumber.TRUE) {
        headerId = firstPageHeaderId ?? '';
        footerId = firstPageFooterId ?? '';
    } else if (pageNumber % 2 === 0 && evenAndOddHeaders === BooleanNumber.TRUE) {
        headerId = evenPageHeaderId ?? '';
        footerId = evenPageFooterId ?? '';
    }

    let header: Nullable<IDocumentSkeletonHeaderFooter>;
    let footer: Nullable<IDocumentSkeletonHeaderFooter>;
    if (headerId) {
        const referenceKey = getHeaderFooterReferencePageKey('headers', headerId, page);
        const referenceBody = ctx.headerFooterReferenceBodies?.get(referenceKey);
        const storyViewModel = headerTreeMap?.get(headerId);
        const storyBody = storyViewModel?.getBody();
        const fieldRanges = storyBody?.customRanges;
        const hostPageMargins = getStoryHostPageMargins(
            referenceBody ?? storyBody,
            storyViewModel,
            ctx.viewModel?.getSnapshot?.().tableSource,
            sectionBreakConfig,
            pageHeight,
            _marginHeader
        );
        const dynamic = fieldRanges?.some((range) => range.rangeType === CustomRangeType.FIELD &&
            (range.properties?.fieldType === 'PAGE' || range.properties?.fieldType === 'NUMPAGES'));
        const pageNumbers = ctx.headerFooterFieldPageNumbers?.get(JSON.stringify(['header', headerId]));
        let key: number | string = pageWidth;
        if (dynamic || referenceBody) {
            key = JSON.stringify([
                sectionId,
                pageNumber,
                pageNumberFormat,
                pageWidth,
                marginLeft,
                marginRight,
                ctx.hasPageCountDependentFields ? ctx.fieldPageCount : undefined,
                pageNumbers,
                ...(referenceBody ? [referenceKey] : []),
                ...(hostPageMargins ? [hostPageMargins] : []),
            ]);
        } else if (hostPageMargins) {
            key = JSON.stringify([pageWidth, marginLeft, marginRight, hostPageMargins]);
        }
        if (typeof key === 'string') {
            page.headerLayoutKey = key;
        }
        if (skeHeaders.get(headerId)?.has(key)) {
            header = skeHeaders.get(headerId)?.get(key);
        } else if (headerTreeMap && headerTreeMap.has(headerId)) {
            const previousFieldContext = ctx.headerFooterFieldContext;
            ctx.headerFooterFieldContext = dynamic ? { pageNumber, pageCount: ctx.fieldPageCount, pageNumberFormat, pageNumbers } : undefined;
            try {
                header = _createSkeletonHeaderFooterForPage(
                    ctx,
                    headerTreeMap.get(headerId)!,
                    sectionBreakConfig,
                    skeletonResourceReference,
                    headerId,
                    true,
                    referenceBody
                );
                header.fieldsResolved = Boolean(dynamic && !pageNumbers);
            } finally {
                ctx.headerFooterFieldContext = previousFieldContext;
            }

            const widths = skeHeaders.get(headerId) ?? new Map();
            widths.set(key, header);
            skeHeaders.set(headerId, widths);
        }
        page.headerId = headerId;
    }

    if (footerId) {
        const referenceKey = getHeaderFooterReferencePageKey('footers', footerId, page);
        const referenceBody = ctx.headerFooterReferenceBodies?.get(referenceKey);
        const storyViewModel = footerTreeMap?.get(footerId);
        const storyBody = storyViewModel?.getBody();
        const fieldRanges = storyBody?.customRanges;
        const hostPageMargins = getStoryHostPageMargins(
            referenceBody ?? storyBody,
            storyViewModel,
            ctx.viewModel?.getSnapshot?.().tableSource,
            sectionBreakConfig,
            pageHeight,
            _marginFooter
        );
        const dynamic = fieldRanges?.some((range) => range.rangeType === CustomRangeType.FIELD &&
            (range.properties?.fieldType === 'PAGE' || range.properties?.fieldType === 'NUMPAGES'));
        const pageNumbers = ctx.headerFooterFieldPageNumbers?.get(JSON.stringify(['footer', footerId]));
        let key: number | string = pageWidth;
        if (dynamic || referenceBody) {
            key = JSON.stringify([
                sectionId,
                pageNumber,
                pageNumberFormat,
                pageWidth,
                marginLeft,
                marginRight,
                ctx.hasPageCountDependentFields ? ctx.fieldPageCount : undefined,
                pageNumbers,
                ...(referenceBody ? [referenceKey] : []),
                ...(hostPageMargins ? [hostPageMargins] : []),
            ]);
        } else if (hostPageMargins) {
            key = JSON.stringify([pageWidth, marginLeft, marginRight, hostPageMargins]);
        }
        if (typeof key === 'string') {
            page.footerLayoutKey = key;
        }
        if (skeFooters.get(footerId)?.has(key)) {
            footer = skeFooters.get(footerId)?.get(key);
        } else if (footerTreeMap && footerTreeMap.has(footerId)) {
            const previousFieldContext = ctx.headerFooterFieldContext;
            ctx.headerFooterFieldContext = dynamic ? { pageNumber, pageCount: ctx.fieldPageCount, pageNumberFormat, pageNumbers } : undefined;
            try {
                footer = _createSkeletonHeaderFooterForPage(
                    ctx,
                    footerTreeMap.get(footerId)!,
                    sectionBreakConfig,
                    skeletonResourceReference,
                    footerId,
                    false,
                    referenceBody
                );
                footer.fieldsResolved = Boolean(dynamic && !pageNumbers);
            } finally {
                ctx.headerFooterFieldContext = previousFieldContext;
            }

            const widths = skeFooters.get(footerId) ?? new Map();
            widths.set(key, footer);
            skeFooters.set(footerId, widths);
        }
        page.footerId = footerId;
    }

    page.originMarginTop = marginTop;
    page.originMarginBottom = marginBottom;
    page.marginTop = getPageVerticalMargin(marginTop, header);
    page.marginBottom = getPageVerticalMargin(marginBottom, footer);
    // Only retain the larger reservation if proportional digits cause a page-count cycle.
    if (ctx.headerFooterMinimumMargins) {
        for (const [id, layoutKey, margin] of [
            [headerId, page.headerLayoutKey, 'marginTop'],
            [footerId, page.footerLayoutKey, 'marginBottom'],
        ] as const) {
            if (layoutKey == null) {
                continue;
            }
            const key = JSON.stringify([id, sectionId, pageNumber, pageWidth, marginLeft, marginRight, margin]);
            const maximum = Math.max(page[margin], ctx.headerFooterMinimumMargins.get(key) ?? 0);
            ctx.headerFooterMinimumMargins.set(key, maximum);
            if (ctx.fieldCountCycle) {
                page[margin] = maximum;
            }
        }
    }

    if (page.type === DocumentSkeletonPageType.BODY && ctx.pageFieldConfigs) {
        if (header && page.headerLayoutKey != null) ctx.pageFieldConfigs.set(header, sectionBreakConfig);
        if (footer && page.footerLayoutKey != null) ctx.pageFieldConfigs.set(footer, sectionBreakConfig);
    }

    const sections = page.sections;
    const lastSection = sections[sections.length - 1];
    const { marginTop: curPageMT, marginBottom: curPageMB, marginLeft: curPageML, marginRight: curPageMR } = page;
    const pageContentWidth = pageWidth - curPageML - curPageMR;
    const pageContentHeight = pageHeight - curPageMT - curPageMB;
    let lastSectionBottom = 0;
    if (lastSection) {
        lastSectionBottom = lastSection.top + lastSection.height;
    }

    const newSection = createSkeletonSection(
        columnProperties,
        columnSeparatorType,
        lastSectionBottom,
        0,
        pageContentWidth,
        pageContentHeight - lastSectionBottom
    );
    if (page.type === DocumentSkeletonPageType.BODY && sectionBreakConfig.declaredMargins != null) {
        newSection.declaredMargins = { ...sectionBreakConfig.declaredMargins };
    }
    newSection.parent = page;
    sections.push(newSection);
    restoreDetachedFloatDrawings(ctx, page);

    return page;
}

function usesStoryHorizontalPageGeometry(
    positionH?: {
        relativeFrom?: ObjectRelativeFromH;
        align?: unknown;
        posOffset?: number;
        percent?: number;
    }
): boolean {
    return positionH?.relativeFrom === ObjectRelativeFromH.PAGE ||
        (positionH?.relativeFrom === ObjectRelativeFromH.MARGIN &&
            (positionH.align != null || (positionH.posOffset == null && positionH.percent != null)));
}

function usesStoryVerticalPageGeometry(
    positionV?: {
        relativeFrom?: ObjectRelativeFromV;
        align?: unknown;
        posOffset?: number;
        percent?: number;
    }
): boolean {
    return positionV?.relativeFrom === ObjectRelativeFromV.PAGE ||
        (positionV?.relativeFrom === ObjectRelativeFromV.MARGIN &&
            (positionV.align != null || (positionV.posOffset == null && positionV.percent != null)));
}

function getStoryHostPageMargins(
    body: Nullable<IDocumentBody>,
    storyViewModel: Nullable<DocumentViewModel>,
    rootTableSource: Nullable<Record<string, ITable>>,
    section: ISectionBreakConfig,
    pageHeight: number,
    storyMargin: number
) {
    const hasHostPageAnchoredDrawing = body?.customBlocks?.some(({ blockId }) => {
        const drawing = section.drawings?.[blockId];
        if (drawing == null || drawing.layoutType === PositionedObjectLayoutType.INLINE) {
            return false;
        }
        const { positionH, positionV } = drawing.docTransform;
        return usesStoryHorizontalPageGeometry(positionH) || usesStoryVerticalPageGeometry(positionV);
    });
    const hasHostPageAnchoredTable = !hasHostPageAnchoredDrawing && body?.tables?.some(({ startIndex, tableId }) => {
        const table = storyViewModel?.getTableByStartIndex?.(startIndex)?.tableSource
            ?? storyViewModel?.getSnapshot?.().tableSource?.[tableId]
            ?? rootTableSource?.[tableId];
        if (table == null || table.textWrap !== TableTextWrapType.WRAP) {
            return false;
        }
        const { positionH, positionV } = table.position ?? {};
        return usesStoryHorizontalPageGeometry(positionH) || usesStoryVerticalPageGeometry(positionV);
    });

    // A story reused across pages of the same width can have different physical margins.
    return hasHostPageAnchoredDrawing || hasHostPageAnchoredTable
        ? [pageHeight, section.marginTop ?? 0, section.marginBottom ?? 0, storyMargin]
        : undefined;
}

/**
 * A page field can change the story's glyphs without changing the box available
 * to the body. Stage the new stories before replacing any published page keys.
 */
export function* refreshPageFields(ctx: ILayoutContext, retry: ILayoutContext): Generator<void, boolean> {
    const replacements: Array<[IDocumentSkeletonPage, IDocumentSkeletonPage]> = [];
    retry.headerFooterMinimumMargins = new Map(ctx.headerFooterMinimumMargins);
    for (const page of ctx.skeleton.pages) {
        const header = page.headerLayoutKey != null;
        const footer = page.footerLayoutKey != null;
        if (!header && !footer) continue;
        const story = header
            ? ctx.skeleton.skeHeaders.get(page.headerId)?.get(page.headerLayoutKey!)
            : ctx.skeleton.skeFooters.get(page.footerId)?.get(page.footerLayoutKey!);
        const config = story && ctx.pageFieldConfigs?.get(story);
        if (!config) return false;
        // Drawings can wrap body text even when the story height is unchanged.
        const stories = [
            header && config.headerTreeMap?.get(page.headerId)?.getBody(),
            footer && config.footerTreeMap?.get(page.footerId)?.getBody(),
        ];
        if (stories.some((body) => body && (body.customBlocks?.length || body.tables?.length ||
            body.paragraphs?.some((paragraph) => paragraph.bullet)))) {
            return false;
        }

        const measured = createSkeletonPage(retry, {
            ...config,
            headerIds: header ? config.headerIds : {},
            footerIds: footer ? config.footerIds : {},
        }, retry.skeletonResourceReference, page.pageNumber, page.breakType);
        if ((header && (measured.headerId !== page.headerId || measured.marginTop !== page.marginTop)) ||
            (footer && (measured.footerId !== page.footerId || measured.marginBottom !== page.marginBottom))) {
            return false;
        }
        replacements.push([page, measured]);
        yield;
    }

    for (const [page, measured] of replacements) {
        if (page.headerLayoutKey != null) {
            ctx.skeleton.skeHeaders.get(page.headerId)?.delete(page.headerLayoutKey);
            page.headerLayoutKey = measured.headerLayoutKey;
        }
        if (page.footerLayoutKey != null) {
            ctx.skeleton.skeFooters.get(page.footerId)?.delete(page.footerLayoutKey);
            page.footerLayoutKey = measured.footerLayoutKey;
        }
    }
    for (const [id, stories] of retry.skeleton.skeHeaders) {
        const headers = ctx.skeleton.skeHeaders.get(id)!;
        for (const [key, story] of stories) headers.set(key, story);
    }
    for (const [id, stories] of retry.skeleton.skeFooters) {
        const footers = ctx.skeleton.skeFooters.get(id)!;
        for (const [key, story] of stories) footers.set(key, story);
    }
    ctx.fieldPageCount = retry.fieldPageCount;
    ctx.headerFooterFieldPageNumbers = retry.headerFooterFieldPageNumbers;
    ctx.fieldCountCandidates = retry.fieldCountCandidates;
    return true;
}

function _getNullPage(
    type = DocumentSkeletonPageType.BODY,
    segmentId = ''
): IDocumentSkeletonPage {
    return {
        sections: [],
        headerId: '',
        footerId: '',
        // page
        pageWidth: 0,
        pageHeight: 0,
        pageOrient: PageOrientType.PORTRAIT,
        pageNumber: 1,
        pageNumberStart: 1,
        verticalAlign: false,
        angle: 0,
        width: 0,
        height: 0,
        // Only use in cell.
        left: 0,
        marginLeft: 0,
        marginRight: 0,
        originMarginTop: 0,
        marginTop: 0,
        originMarginBottom: 0,
        marginBottom: 0,
        breakType: BreakType.SECTION,
        st: 0,
        ed: 0,
        skeDrawings: new Map(),
        skeTables: new Map(),
        skeColumnGroups: new Map(),
        type,
        segmentId,
    };
}

function _createSkeletonHeaderFooterForPage(
    ctx: ILayoutContext,
    viewModel: DocumentViewModel,
    sectionBreakConfig: ISectionBreakConfig,
    skeletonResourceReference: ISkeletonResourceReference,
    segmentId: string,
    isHeader: boolean,
    projected?: IDocumentBody
): IDocumentSkeletonHeaderFooter {
    const original = viewModel.getBody();
    const offsets = original && projected && getHeaderFooterReferenceOffsetMap(original, projected);
    if (!offsets || !projected || !original) {
        return _createSkeletonHeaderFooter(ctx, viewModel, sectionBreakConfig, skeletonResourceReference, segmentId, isHeader, null);
    }
    const model = new DocumentDataModel({ ...viewModel.getSnapshot(), body: projected });
    const projectedView = new DocumentViewModel(model, { ...ctx.viewModel.getSnapshot().tableSource, ...model.getSnapshot().tableSource });
    const interception = projectedView.registerCustomRangeInterceptor({
        getCustomRange: (index) => {
            const range = projectedView.getCustomRangeRaw(index);
            const inherited = viewModel.getCustomRange(offsets[index]);
            return range && inherited?.rangeId === range.rangeId ? { ...inherited, ...range } : range;
        },
        getCustomDecoration: (index) => {
            const decoration = projectedView.getCustomDecorationRaw(index);
            const inherited = viewModel.getCustomDecoration(offsets[index]);
            return decoration ? { ...inherited, ...decoration } : decoration;
        },
    });
    try {
        const page = _createSkeletonHeaderFooter({ ...ctx, paragraphConfigCache: new Map(), paragraphConfigCheckpoint: undefined, sectionBreakConfigCache: new Map() }, projectedView, sectionBreakConfig, skeletonResourceReference, segmentId, isHeader, null);
        remapHeaderFooterReferenceSkeleton(page, original, projected, offsets);
        return page;
    } finally {
        interception.dispose();
        projectedView.dispose();
        model.dispose();
    }
}

function _createSkeletonHeaderFooter(
    ctx: ILayoutContext,
    headerOrFooterViewModel: DocumentViewModel,
    sectionBreakConfig: ISectionBreakConfig,
    skeletonResourceReference: ISkeletonResourceReference,
    segmentId: string,
    isHeader = true,
    areaPage: Nullable<IDocumentSkeletonHeaderFooter>,
    count = 0,
    storyOriginTopOverride?: number
): IDocumentSkeletonHeaderFooter {
    // Paragraph offsets in a header/footer must not consume body pagination hints.
    ctx = { ...ctx, isDirty: false, paragraphsOpenNewPage: new Set() };
    const {
        sectionId,
        lists,
        footerTreeMap,
        headerTreeMap,
        localeService,
        pageSize,
        drawings,
        marginTop = 0,
        marginBottom = 0,
        marginLeft = 0,
        marginRight = 0,
        marginHeader = 0,
        marginFooter = 0,
        documentCompatibilityPolicy,
        documentTextStyle,
        fontFamilyFallbacks,
        paragraphLineGapDefault,
        defaultTabStop,
        adjustLineHeightInTable,
        characterSpacingControl,
        useFELayout,
        balanceSingleByteDoubleByteWidth,
        spaceWidthEastAsian,
        autoHyphenation,
        consecutiveHyphenLimit,
        doNotHyphenateCaps,
        hyphenationZone,
        charSpace,
        linePitch,
        gridType,
        contentDirection,
        textDirection,
    } = sectionBreakConfig;
    const pageWidth = pageSize?.width || Number.POSITIVE_INFINITY;
    const pageHeight = pageSize?.height || Number.POSITIVE_INFINITY;
    const compatibilityPolicy = documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy();
    const traditional = isTraditionalDocumentCompatibility(compatibilityPolicy);
    const headerFooterConfig: ISectionBreakConfig = {
        getBaseParagraphStyle: ctx.getBaseParagraphStyle,
        glyphStylePool: ctx.glyphStylePool,
        sectionId,
        lists,
        footerTreeMap,
        headerTreeMap,
        pageSize: {
            width: pageWidth - marginLeft - marginRight,
            height: getHeaderFooterMaxHeight(pageHeight) - (isHeader ? marginHeader : marginFooter) - 5,
        },
        localeService,
        drawings,
        documentCompatibilityPolicy,
        documentTextStyle,
        fontFamilyFallbacks,
        paragraphLineGapDefault,
        defaultTabStop,
        adjustLineHeightInTable,
        characterSpacingControl,
        useFELayout,
        balanceSingleByteDoubleByteWidth,
        spaceWidthEastAsian,
        autoHyphenation,
        consecutiveHyphenLimit,
        doNotHyphenateCaps,
        hyphenationZone,
        // Word header and footer stories do not participate in the section grid.
        charSpace: traditional ? 0 : charSpace,
        linePitch: traditional ? 0 : linePitch,
        gridType: traditional ? GridType.DEFAULT : gridType,
        contentDirection,
        textDirection,
    };

    if (areaPage == null) {
        areaPage = createSkeletonPage(ctx, headerFooterConfig, skeletonResourceReference);
        areaPage.type = isHeader ? DocumentSkeletonPageType.HEADER : DocumentSkeletonPageType.FOOTER;
        areaPage.segmentId = segmentId;
    }
    const storyPage: IStoryPageGeometry = {
        pageWidth,
        marginLeft,
        marginRight,
        pageHeight,
        marginTop,
        marginBottom,
        storyOriginTop: storyOriginTopOverride ?? (isHeader ? marginHeader : pageHeight - areaPage.height - marginFooter),
    };
    ctx.storyPageGeometry = Number.isFinite(pageWidth) || Number.isFinite(pageHeight) ? storyPage : undefined;
    const layoutAnchor = ctx.layoutStartPointer[segmentId];
    // Reset layoutStartPointer.
    ctx.layoutStartPointer[segmentId] = null;

    const page = dealWithSection(
        ctx,
        headerOrFooterViewModel,
        headerOrFooterViewModel.getChildren()[0],
        areaPage,
        headerFooterConfig,
        layoutAnchor
    ).pages[0];

    const dirtyAnchor = ctx.layoutStartPointer[segmentId];
    const retryStep = !ctx.isDirty || dirtyAnchor == null
        ? DirtyLayoutStep.STOP
        : getDirtyLayoutRetryStep(count, isDirtyAnchorExhausted(ctx, segmentId, dirtyAnchor));
    if (retryStep !== DirtyLayoutStep.STOP && dirtyAnchor != null) {
        const nextCount = retryStep === DirtyLayoutStep.RETRY ? count + 1 : count;
        if (retryStep === DirtyLayoutStep.FINAL_PASS) {
            markDirtyAnchorExhausted(ctx, segmentId, dirtyAnchor);
        }
        resetContext(ctx, segmentId);

        return _createSkeletonHeaderFooter(
            ctx,
            headerOrFooterViewModel,
            sectionBreakConfig,
            skeletonResourceReference,
            segmentId,
            isHeader,
            areaPage,
            nextCount,
            storyOriginTopOverride
        );
    }

    if (traditional) {
        positionUnwrappedStoryFrames(page, headerOrFooterViewModel, marginLeft);
    }
    updateBlockIndex([page], -1, compatibilityPolicy);

    // Word reserves the complete text flow, including the final paragraph's spacing,
    // but does not add the modern document's synthetic gap between stories.
    const trailingSpace = traditional ? Math.max(0, getLastLine(page)?.spaceBelowApply ?? 0) : 0;
    if (isHeader) {
        Object.assign(page, {
            marginTop: marginHeader,
            marginBottom: traditional ? trailingSpace : 5,
        });
    } else {
        Object.assign(page, {
            marginTop: traditional ? 0 : 5,
            marginBottom: marginFooter + trailingSpace,
        });
    }

    if (!isHeader && ctx.storyPageGeometry && Number.isFinite(pageHeight)) {
        // The footer's physical origin depends on its measured height and trailing spacing.
        const nextStoryOriginTop = pageHeight - page.height - page.marginBottom;
        storyPage.storyOriginTop = nextStoryOriginTop;
        const needsWrapRelayout = _repositionFooterStoryObjects(page, storyPage);
        if (needsWrapRelayout && count < MAX_DIRTY_LAYOUT_RETRIES) {
            resetContext(ctx, segmentId);
            return _createSkeletonHeaderFooter(
                ctx,
                headerOrFooterViewModel,
                sectionBreakConfig,
                skeletonResourceReference,
                segmentId,
                isHeader,
                null,
                count + 1,
                nextStoryOriginTop
            );
        }
    }

    // Story resources can be published before the remaining body pages finish layout.
    updateInlineDrawingCoordsAndBorder(ctx, [page]);
    return page;
}

function _repositionFooterStoryObjects(
    page: IDocumentSkeletonHeaderFooter,
    storyPage: IStoryPageGeometry
): boolean {
    let needsWrapRelayout = false;
    for (const drawing of page.skeDrawings.values()) {
        const { layoutType, docTransform: { positionV } } = drawing.drawingOrigin;
        if (layoutType !== PositionedObjectLayoutType.INLINE && usesStoryVerticalPageGeometry(positionV)) {
            const nextATop = getPositionVertical(positionV, page, 0, 0, drawing.height, undefined, false, storyPage) ?? drawing.aTop;
            if (layoutType !== PositionedObjectLayoutType.WRAP_NONE && Math.abs(nextATop - drawing.aTop) > 0.01) {
                needsWrapRelayout = true;
            }
            drawing.aTop = nextATop;
        }
    }
    for (const table of page.skeTables.values()) {
        const { textWrap, position } = table.tableSource;
        const positionV = position?.positionV;
        if (textWrap === TableTextWrapType.WRAP && positionV != null && usesStoryVerticalPageGeometry(positionV)) {
            const nextTop = getPositionVertical(positionV, page, 0, 0, table.height, undefined, false, storyPage) ?? table.top;
            if (Math.abs(nextTop - table.top) > 0.01) {
                needsWrapRelayout = true;
            }
            table.top = nextTop;
        }
    }
    return needsWrapRelayout;
}

function positionUnwrappedStoryFrames(page: IDocumentSkeletonHeaderFooter, viewModel: DocumentViewModel, marginLeft: number) {
    // Positioned text-only frames share editable glyphs with their story. Wrapped
    // frames and stories with anchored objects require the object-wrap layout path.
    if (page.skeTables.size > 0 || page.skeDrawings.size > 0) {
        return;
    }
    for (const section of page.sections) {
        for (const column of section.columns) {
            const { lines } = column;
            let removedHeight = 0;
            for (let index = 0; index < lines.length; index++) {
                const line = lines[index];
                const frame = viewModel.getParagraph(line.paragraphIndex)?.paragraphStyle?.paragraphFrame;
                if (frame == null || typeof frame !== 'object' || frame.wrap !== 'none'
                    || frame.verticalAnchor !== 'text' || (frame.yAlign != null && frame.yAlign !== 'top')) {
                    line.top -= removedHeight;
                    continue;
                }
                const y = frame.yAlign == null ? Number(frame.y ?? 0) / 15 : 0;
                const pageX = frame.horizontalAnchor === 'page' && frame.x != null
                    && String(frame.x).trim() !== '' && frame.xAlign == null
                    ? Number(frame.x) / 15 - marginLeft
                    : null;
                const marginAligned = frame.horizontalAnchor === 'margin'
                    && ['left', 'center', 'right'].includes(frame.xAlign ?? '');
                if ((!marginAligned && (pageX == null || !Number.isFinite(pageX))) || !Number.isFinite(y)) {
                    line.top -= removedHeight;
                    continue;
                }
                let end = index + 1;
                while (end < lines.length && lines[end].paragraphIndex === line.paragraphIndex) {
                    end++;
                }
                // A following flow paragraph supplies the frame's text anchor.
                if (end === lines.length) {
                    for (; index < end; index++) {
                        lines[index].top -= removedHeight;
                    }
                    break;
                }
                const frameLines = lines.slice(index, end);
                let width = 0;
                for (const item of frameLines) {
                    for (const divide of item.divides) {
                        width = Math.max(width, divide.left + divide.paddingLeft + getGlyphGroupWidth(divide, true));
                    }
                }
                const available = Math.max(0, column.width - width);
                let left = pageX ?? 0;
                if (frame.xAlign === 'right') {
                    left = available;
                } else if (frame.xAlign === 'center') {
                    left = available / 2;
                }
                const occupiedHeight = lines[end].top - line.top;
                for (const frameLine of frameLines) {
                    frameLine.top += y - removedHeight;
                    for (const divide of frameLine.divides) {
                        divide.left += left;
                        divide.width = Math.max(0, width - divide.left + left);
                    }
                }
                // Word consumes up to 6 pt of the following paragraph's spacing at the frame anchor.
                const anchorSpacing = Math.min(Math.max(0, lines[end].marginTop ?? 0), ptToPixel(6));
                removedHeight += occupiedHeight + anchorSpacing;
                index = end - 1;
            }
        }
    }
}

export function createNullCellPage(
    ctx: ILayoutContext,
    sectionBreakConfig: ISectionBreakConfig,
    tableConfig: ITable,
    row: number,
    col: number,
    availableHeight: number = Number.POSITIVE_INFINITY,
    maxCellPageHeight: number = Number.POSITIVE_INFINITY,
    inheritDocumentLinePitch = true,
    enableDocumentTableLineGrid = true,
    cellPageHeights?: readonly number[]
) {
    const {
        sectionId,
        lists,
        footerTreeMap,
        headerTreeMap,
        localeService,
        drawings,
        documentCompatibilityPolicy,
        documentTextStyle,
        fontFamilyFallbacks,
        paragraphLineGapDefault,
        defaultTabStop,
        adjustLineHeightInTable,
        characterSpacingControl,
        useFELayout,
        balanceSingleByteDoubleByteWidth,
        spaceWidthEastAsian,
        autoHyphenation,
        consecutiveHyphenLimit,
        doNotHyphenateCaps,
        hyphenationZone,
        charSpace,
        linePitch,
        gridType,
        contentDirection,
        textDirection,
        renderConfig,
    } = sectionBreakConfig;
    const { skeletonResourceReference } = ctx;
    const { cellMargin, tableRows, tableColumns, tableId } = tableConfig;
    const cellConfig = tableRows[row].tableCells[col];

    let {
        start = { v: 10 },
        end = { v: 10 },
        top = { v: 5 },
        bottom = { v: 5 },
    } = cellConfig.margin ?? cellMargin ?? {};
    const spacing = getTableCellSpacing(tableConfig, row);
    if (isTraditionalDocumentCompatibility(documentCompatibilityPolicy) || spacing != null) {
        // Word aligns all cells to the row's largest vertical padding and border,
        // even when the tallest text is in a different, thinner-bordered cell.
        top = { ...top, v: getRowVerticalInset(tableConfig, row, 'top') };
        const lastRow = Math.min(tableRows.length - 1, row + Math.max(1, cellConfig.rowSpan ?? 1) - 1);
        bottom = { ...bottom, v: getRowVerticalInset(tableConfig, lastRow, 'bottom') };
    }
    const columnSpan = Math.max(1, cellConfig.columnSpan ?? 1);
    const gridColumn = getTableCellGridColumn(tableConfig, row, col);
    const pageWidth = tableColumns
        .slice(gridColumn, gridColumn + columnSpan)
        .reduce((sum, column) => sum + column.size.width.v, 0);
    if (spacing != null) {
        const insets = getTableCellSpacingInsets(tableConfig, row, col);
        start = { ...start, v: (start.v ?? 0) + insets.left + getCellBorderWidth(cellConfig.borderLeft) / 2 };
        end = { ...end, v: (end.v ?? 0) + insets.right + getCellBorderWidth(cellConfig.borderRight) / 2 };
    }
    if (start.v + end.v >= pageWidth) {
        const marginWidth = start.v + end.v;
        const availableMarginWidth = Math.max(0, pageWidth - 1);
        const startRatio = marginWidth > 0 ? start.v / marginWidth : 0.5;

        start = { ...start, v: availableMarginWidth * startRatio };
        end = { ...end, v: availableMarginWidth - start.v };
    }
    const pageHeight = maxCellPageHeight;
    const isVerticalCell = cellConfig.textDirection === 'tbRlV';
    const rowHeight = tableRows.slice(row, row + Math.max(1, cellConfig.rowSpan ?? 1))
        .reduce((sum, tableRow) => sum + Math.max(0, tableRow.trHeight?.val.v ?? 0), 0);
    // Shape vertical text along the row's height, then restore physical bounds for table layout.
    // ponytail: auto-height rows start from the cell width; content-driven height feedback needs a second layout pass.
    const layoutWidth = isVerticalCell
        ? Math.max(1, rowHeight || (Number.isFinite(availableHeight) ? availableHeight : pageWidth))
        : pageWidth;
    const layoutHeight = isVerticalCell ? Number.POSITIVE_INFINITY : pageHeight;

    const cellSectionBreakConfig: ISectionBreakConfig = {
        getBaseParagraphStyle: ctx.getBaseParagraphStyle,
        glyphStylePool: ctx.glyphStylePool,
        sectionId,
        cellTableId: tableId,
        cellPageHeights,
        lists,
        footerTreeMap,
        headerTreeMap,
        pageSize: {
            width: layoutWidth,
            height: layoutHeight,
        },
        marginTop: isVerticalCell ? end.v : top.v,
        marginBottom: isVerticalCell ? start.v : bottom.v,
        marginLeft: isVerticalCell ? top.v : start.v,
        marginRight: isVerticalCell ? bottom.v : end.v,
        localeService,
        drawings,
        documentCompatibilityPolicy,
        documentTextStyle,
        fontFamilyFallbacks,
        paragraphLineGapDefault,
        defaultTabStop,
        adjustLineHeightInTable: enableDocumentTableLineGrid ? adjustLineHeightInTable : undefined,
        characterSpacingControl,
        useFELayout,
        balanceSingleByteDoubleByteWidth,
        spaceWidthEastAsian,
        autoHyphenation,
        consecutiveHyphenLimit,
        doNotHyphenateCaps,
        hyphenationZone,
        charSpace,
        linePitch: inheritDocumentLinePitch ? linePitch : undefined,
        gridType,
        contentDirection,
        textDirection,
        renderConfig,
    };

    const areaPage = createSkeletonPage(
        ctx,
        // Set first page height to availableHeight.
        Object.assign({}, cellSectionBreakConfig, {
            pageSize: {
                width: layoutWidth,
                height: isVerticalCell ? layoutHeight : (Number.isFinite(availableHeight) ? availableHeight : pageHeight),
            },
        }),
        skeletonResourceReference
    );
    areaPage.type = DocumentSkeletonPageType.CELL;
    areaPage.segmentId = tableId;

    const cell = ctx.viewModel?.findTableNodeById(tableId)?.children[row]?.children[col];
    if (cell && cell.endIndex === cell.startIndex + 3) {
        const paragraphId = ctx.viewModel.getParagraph(cell.startIndex + 1)?.paragraphId;
        if (paragraphId) areaPage.emptyCellParagraphId = paragraphId;
    }
    return {
        page: areaPage,
        sectionBreakConfig: cellSectionBreakConfig,
        verticalCellWidth: isVerticalCell ? pageWidth : undefined,
    };
}

function finishVerticalCellLayout(pages: IDocumentSkeletonPage[], physicalWidth: number | undefined): void {
    if (physicalWidth == null) {
        return;
    }
    for (const page of pages) {
        const logicalWidth = page.width;
        page.width = page.height;
        page.height = logicalWidth;
        page.pageHeight = page.pageWidth;
        page.pageWidth = physicalWidth;
        page.cellTextDirection = 'tbRlV';
    }
}

export function getRowBorderInset(row: ITableRow, edge: 'borderTop' | 'borderBottom', tableBoundary = false): number {
    return row.tableCells.reduce((inset, cell) => {
        const border = cell[edge];
        const outer = edge === 'borderTop' ? border?.tableTopBorder : border?.tableBottomBorder;
        const effective = tableBoundary ? outer ?? border : border;
        return Math.max(inset, getCellBorderWidth(effective) / 2);
    }, 0);
}

export function getRowVerticalInset(table: ITable, index: number, edge: 'top' | 'bottom'): number {
    const row = table.tableRows[index];
    const padding = row.tableCells.reduce((max, cell) => {
        const margin = cell.margin?.[edge] ?? table.cellMargin?.[edge] ?? { v: 5 };
        return Math.max(max, margin.v ?? 0);
    }, 0);
    const borderEdge = edge === 'top' ? 'borderTop' : 'borderBottom';
    const spacing = getTableCellSpacing(table, index);
    if (spacing != null) {
        return padding + spacing + getRowBorderInset(row, borderEdge) * 2;
    }
    const neighbour = table.tableRows[index + (edge === 'top' ? -1 : 1)];
    const oppositeEdge = edge === 'top' ? 'borderBottom' : 'borderTop';
    const border = Math.max(getRowBorderInset(row, borderEdge), neighbour ? getRowBorderInset(neighbour, oppositeEdge) : 0);
    return padding + border;
}

function getTableCellGridColumn(table: ITable, row: number, col: number): number {
    const tableRow = table.tableRows[row];
    let gridColumn = tableRow?.gridBefore ?? 0;
    const cells = tableRow?.tableCells ?? [];

    for (let cellIndex = 0; cellIndex < col; cellIndex++) {
        const cell = cells[cellIndex];
        const columnSpan = cell.columnSpan ?? 1;
        if (columnSpan > 0) {
            gridColumn += columnSpan;
        } else if (isVerticallyCoveredGridColumn(table, row, gridColumn)) {
            gridColumn += 1;
        }
    }

    return gridColumn;
}

function isVerticallyCoveredGridColumn(table: ITable, row: number, gridColumn: number): boolean {
    for (let masterRow = 0; masterRow < row; masterRow++) {
        const cells = table.tableRows[masterRow]?.tableCells ?? [];
        for (let masterCol = 0; masterCol < cells.length; masterCol++) {
            const cell = cells[masterCol];
            const rowSpan = cell.rowSpan ?? 1;
            const columnSpan = cell.columnSpan ?? 1;
            if (rowSpan <= 1 || columnSpan <= 0 || masterRow + rowSpan <= row) {
                continue;
            }

            const masterGridColumn = getTableCellGridColumn(table, masterRow, masterCol);
            if (gridColumn >= masterGridColumn && gridColumn < masterGridColumn + columnSpan) {
                return true;
            }
        }
    }

    return false;
}

function getCellLineGridOptions(
    sectionBreakConfig: ISectionBreakConfig
): { inheritDocumentLinePitch: boolean; enableDocumentTableLineGrid: boolean } {
    const usesLineGrid = sectionBreakConfig.gridType === GridType.LINES ||
        sectionBreakConfig.gridType === GridType.LINES_AND_CHARS;
    const documentCompatibilityPolicy = sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy();
    const isTraditionalLineGrid = isTraditionalDocumentCompatibility(documentCompatibilityPolicy) && usesLineGrid;
    // A cell inherits its section's grid, independently of spacing in other paragraphs.
    return {
        enableDocumentTableLineGrid: isTraditionalLineGrid,
        inheritDocumentLinePitch: isTraditionalLineGrid,
    };
}

function resetCellDrawingAnchors(ctx: ILayoutContext, cellNode: DataStreamTreeNode, tableId: string): void {
    const anchors = ctx.skeletonResourceReference.drawingAnchor?.get(tableId);
    if (!anchors) {
        return;
    }
    // A paginated cell replaces its earlier unbounded measurement. Do not retain
    // provisional line references or their off-page drawing anchor positions.
    for (const paragraph of cellNode.children[0].children) {
        anchors.delete(paragraph.endIndex);
    }
}

export function createSkeletonCellPages(
    parentContext: ILayoutContext,
    viewModel: DocumentViewModel,
    cellNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    tableConfig: ITable,
    row: number,
    col: number,
    availableHeight: number = Number.POSITIVE_INFINITY,
    maxCellPageHeight: number = Number.POSITIVE_INFINITY,
    cellPageHeights?: readonly number[]
) {
    // A cell owns its floating-object retries. Leaking its dirty flag into the
    // containing story can terminate body layout before the following paragraph.
    const ctx = { ...parentContext, isDirty: false, layoutStartPointer: { ...parentContext.layoutStartPointer } };
    // Table cell only has one section.
    const sectionNode = cellNode.children[0];
    const body = ctx.dataModel?.getBody?.();
    const { enableDocumentTableLineGrid, inheritDocumentLinePitch } = getCellLineGridOptions(
        sectionBreakConfig
    );

    const { page: areaPage, sectionBreakConfig: cellSectionBreakConfig, verticalCellWidth } = createNullCellPage(
        ctx,
        sectionBreakConfig,
        tableConfig,
        row,
        col,
        availableHeight,
        maxCellPageHeight,
        inheritDocumentLinePitch,
        enableDocumentTableLineGrid,
        cellPageHeights
    );

    if (tableConfig.tableRows[row].tableCells[col].tcHideMark === BooleanNumber.TRUE) {
        cellSectionBreakConfig.cellHiddenEndMarkIndex = sectionNode.children[sectionNode.children.length - 1]?.endIndex;
    }
    const segmentId = tableConfig.tableId;
    resetCellDrawingAnchors(ctx, cellNode, segmentId);
    const retainedPages: IDocumentSkeletonPage[] = [];
    let currentPage = areaPage;
    let pages: IDocumentSkeletonPage[] = [];

    for (let count = 0; ; count++) {
        const layoutAnchor = ctx.layoutStartPointer[segmentId];
        ctx.layoutStartPointer[segmentId] = null;

        const result = dealWithSection(
            ctx,
            viewModel,
            sectionNode,
            currentPage,
            cellSectionBreakConfig,
            layoutAnchor
        );
        pages = [...retainedPages, ...result.pages];

        const dirtyAnchor = ctx.layoutStartPointer[segmentId];
        const retryStep = !ctx.isDirty || dirtyAnchor == null
            ? DirtyLayoutStep.STOP
            : getDirtyLayoutRetryStep(count, isDirtyAnchorExhausted(ctx, segmentId, dirtyAnchor));
        if (retryStep === DirtyLayoutStep.STOP || dirtyAnchor == null) {
            break;
        }
        if (retryStep === DirtyLayoutStep.FINAL_PASS) {
            markDirtyAnchorExhausted(ctx, segmentId, dirtyAnchor);
        }

        const retryPage = pages[pages.length - 1];
        if (retryPage == null) {
            break;
        }

        retainedPages.splice(0, retainedPages.length, ...pages.slice(0, -1));
        currentPage = retryPage;
        resetContext(ctx, segmentId);
    }

    for (const p of pages) {
        p.type = DocumentSkeletonPageType.CELL;
        p.segmentId = segmentId;
    }

    updateBlockIndex(
        pages,
        cellNode.startIndex,
        sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy()
    );

    applyTrailingBlockRangeSpaceBelow(pages, body, cellNode.endIndex);
    applyTrailingCellParagraphSpaceBelow(pages, body, cellNode.endIndex, cellSectionBreakConfig);

    updateInlineDrawingCoordsAndBorder(ctx, pages);
    expandCellPageHeightForInlineDrawings(pages);
    expandCellPageHeightForFlowTables(pages);
    finishVerticalCellLayout(pages, verticalCellWidth);

    return pages;
}

export interface ICellSkeletonBuildState {
    ctx: ILayoutContext;
    viewModel: DocumentViewModel;
    cellNode: DataStreamTreeNode;
    sectionNode: DataStreamTreeNode;
    sectionBreakConfig: ISectionBreakConfig;
    cellSectionBreakConfig: ISectionBreakConfig;
    tableConfig: ITable;
    verticalCellWidth?: number;
    paragraphIndex: number;
    layoutAnchor: Nullable<number>;
    pages: IDocumentSkeletonPage[];
    complete: boolean;
    requiresSyncFallback: boolean;
}

export function startSkeletonCellPagesBuild(
    parentContext: ILayoutContext,
    viewModel: DocumentViewModel,
    cellNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    tableConfig: ITable,
    row: number,
    col: number,
    availableHeight: number = Number.POSITIVE_INFINITY,
    maxCellPageHeight: number = Number.POSITIVE_INFINITY,
    cellPageHeights?: readonly number[]
): ICellSkeletonBuildState {
    const ctx = { ...parentContext, isDirty: false, layoutStartPointer: { ...parentContext.layoutStartPointer } };
    const sectionNode = cellNode.children[0];
    const { enableDocumentTableLineGrid, inheritDocumentLinePitch } = getCellLineGridOptions(
        sectionBreakConfig
    );
    const { page, sectionBreakConfig: cellSectionBreakConfig, verticalCellWidth } = createNullCellPage(
        ctx,
        sectionBreakConfig,
        tableConfig,
        row,
        col,
        availableHeight,
        maxCellPageHeight,
        inheritDocumentLinePitch,
        enableDocumentTableLineGrid,
        cellPageHeights
    );
    if (tableConfig.tableRows[row].tableCells[col].tcHideMark === BooleanNumber.TRUE) {
        cellSectionBreakConfig.cellHiddenEndMarkIndex = sectionNode.children[sectionNode.children.length - 1]?.endIndex;
    }
    page.type = DocumentSkeletonPageType.CELL;
    page.segmentId = tableConfig.tableId;

    resetCellDrawingAnchors(ctx, cellNode, tableConfig.tableId);

    const layoutAnchor = ctx.layoutStartPointer[tableConfig.tableId];
    ctx.layoutStartPointer[tableConfig.tableId] = null;

    return {
        ctx,
        viewModel,
        cellNode,
        sectionNode,
        sectionBreakConfig,
        cellSectionBreakConfig,
        tableConfig,
        paragraphIndex: 0,
        verticalCellWidth,
        layoutAnchor,
        pages: [page],
        complete: false,
        requiresSyncFallback: false,
    };
}

export function stepSkeletonCellPagesBuild(state: ICellSkeletonBuildState): boolean {
    if (state.complete) {
        return true;
    }

    const currentPage = state.pages[state.pages.length - 1];
    const result = dealWithSection(
        state.ctx,
        state.viewModel,
        state.sectionNode,
        currentPage,
        state.cellSectionBreakConfig,
        state.layoutAnchor,
        {
            startParagraphIndex: state.paragraphIndex,
            maxParagraphs: 1,
        }
    );

    if (result.pages[0] === currentPage) {
        result.pages.shift();
    }
    state.pages.push(...result.pages);
    state.paragraphIndex = result.nextParagraphIndex;
    state.layoutAnchor = null;

    if (state.ctx.isDirty) {
        state.requiresSyncFallback = true;
        state.complete = true;
        return true;
    }

    if (result.complete) {
        for (const page of state.pages) {
            page.type = DocumentSkeletonPageType.CELL;
            page.segmentId = state.tableConfig.tableId;
        }
        updateBlockIndex(
            state.pages,
            state.cellNode.startIndex,
            state.sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy()
        );
        applyTrailingBlockRangeSpaceBelow(
            state.pages,
            state.ctx.dataModel?.getBody?.(),
            state.cellNode.endIndex
        );
        applyTrailingCellParagraphSpaceBelow(
            state.pages,
            state.ctx.dataModel?.getBody?.(),
            state.cellNode.endIndex,
            state.cellSectionBreakConfig
        );
        updateInlineDrawingCoordsAndBorder(state.ctx, state.pages);
        expandCellPageHeightForInlineDrawings(state.pages);
        expandCellPageHeightForFlowTables(state.pages);
        finishVerticalCellLayout(state.pages, state.verticalCellWidth);
        state.complete = true;
    }

    return state.complete;
}

function applyTrailingCellParagraphSpaceBelow(
    pages: IDocumentSkeletonPage[],
    body: Nullable<IDocumentBody>,
    containerEndIndex: number,
    sectionBreakConfig: ISectionBreakConfig
) {
    const page = pages[pages.length - 1];
    const lastSection = page?.sections[page.sections.length - 1];
    const lastColumn = lastSection?.columns[lastSection.columns.length - 1];
    const lastLine = lastColumn?.lines[lastColumn.lines.length - 1];
    if (!page || !lastLine) {
        return;
    }

    const spaceBelow = Math.max(0, lastLine.spaceBelowApply ?? 0);
    if (
        spaceBelow === 0 ||
        !isTraditionalDocumentCompatibility(sectionBreakConfig.documentCompatibilityPolicy!)
    ) {
        return;
    }

    const paragraphIndex = lastLine.paragraphIndex;
    const hasLaterParagraph = body?.paragraphs?.some(
        (paragraph) => paragraph.startIndex > paragraphIndex && paragraph.startIndex < containerEndIndex
    );
    const isBlockRangeParagraph = body?.blockRanges?.some(
        (range) => range.startIndex < paragraphIndex && paragraphIndex < range.endIndex
    );
    if (hasLaterParagraph || isBlockRangeParagraph) {
        return;
    }

    if (body?.paragraphs?.find((paragraph) => paragraph.startIndex === paragraphIndex)?.paragraphStyle?.afterAutoSpacing === BooleanNumber.TRUE) {
        lastLine.spaceBelowApply = 0;
        return;
    }

    // Authored after-spacing participates in whole-row fitting. A short cell's
    // trailing space can be trimmed only when a sibling actually continues.
    page.height += spaceBelow;
}

export function expandCellPageHeightForInlineDrawings(pages: IDocumentSkeletonPage[]) {
    for (const page of pages) {
        const lastSection = page.sections?.[page.sections.length - 1];
        const lastColumn = lastSection?.columns[lastSection.columns.length - 1];
        const lastLine = lastColumn?.lines[lastColumn.lines.length - 1];
        const trailingDrawingIds = new Set(lastLine?.divides?.flatMap((divide) =>
            divide.glyphGroup.map((glyph) => glyph.drawingId).filter((id): id is string => id != null)) ?? []);
        page.skeDrawings?.forEach((drawing) => {
            if (drawing.drawingOrigin?.layoutType !== PositionedObjectLayoutType.INLINE) {
                return;
            }

            const trailingSpace = trailingDrawingIds.has(drawing.drawingId) ? (lastLine?.spaceBelowApply ?? 0) : 0;
            const drawingBottom = (drawing.aTop ?? 0) + (drawing.height ?? 0) +
                (drawing.drawingOrigin.effectExtent?.bottom ?? 0) + trailingSpace;
            if (drawingBottom > page.height) {
                page.height = drawingBottom;
            }
        });
    }
}

export function expandCellPageHeightForFlowTables(pages: IDocumentSkeletonPage[]) {
    for (const page of pages) {
        page.skeTables?.forEach((table) => {
            const textWrap = table.tableSource.textWrap ?? TableTextWrapType.NONE;
            if (textWrap !== TableTextWrapType.NONE) {
                return;
            }

            page.height = Math.max(page.height, table.top + table.height);
        });
    }
}

export function applyTrailingBlockRangeSpaceBelow(pages: IDocumentSkeletonPage[], body: Nullable<IDocumentBody>, containerEndIndex: number) {
    const blockRanges = body?.blockRanges;
    const trailingBlockRangeSpace = 28;
    if (!blockRanges?.length) {
        return;
    }

    for (const page of pages) {
        const lastSection = page.sections[page.sections.length - 1];
        const lastColumn = lastSection?.columns[lastSection.columns.length - 1];
        const lastLine = lastColumn?.lines[lastColumn.lines.length - 1];
        if (!lastLine) {
            continue;
        }

        const paragraphIndex = lastLine.paragraphIndex;
        const isBlockRangeParagraph = blockRanges.some((range) => range.startIndex < paragraphIndex && paragraphIndex < range.endIndex);
        if (!isBlockRangeParagraph) {
            continue;
        }

        const hasLaterParagraphInContainer = body?.paragraphs?.some((paragraph) => paragraph.startIndex > paragraphIndex && paragraph.startIndex < containerEndIndex);
        if (hasLaterParagraphInContainer) {
            continue;
        }

        page.height += lastLine.spaceBelowApply || trailingBlockRangeSpace;
    }
}

export function getPageVerticalMargin(
    marginTB: number,
    headerOrFooter: Nullable<IDocumentSkeletonHeaderFooter>
) {
    if (headerOrFooter == null) {
        return marginTB;
    }

    const { marginTop = 0, height = 0, marginBottom = 0 } = headerOrFooter;

    return Math.max(marginTB, marginTop + height + marginBottom);
}
