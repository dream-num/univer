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

import type { ColumnSeparatorType, IDocumentBody, IDocumentData, ISectionColumnProperties, LocaleService, Nullable } from '@univerjs/core';
import {
    BaselineOffset,
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeNodeType,
    DataStreamTreeTokenType,
    DisposableCollection,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    PRESET_LIST_TYPE,
    resolveDocumentParagraphBullet,
    resolveDocumentParagraphStyle,
    SectionType,
    Skeleton,
    TableTextWrapType,
    Tools,
    VerticalAlign,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type {
    IDocumentSectionPageGeometry,
    IDocumentSkeletonCached,
    IDocumentSkeletonColumn,
    IDocumentSkeletonColumnGroup,
    IDocumentSkeletonColumnGroupColumn,
    IDocumentSkeletonDivide,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonRow,
    IDocumentSkeletonSection,
    IDocumentSkeletonTable,
    ISkeletonResourceReference,
} from '../../../basics/i-document-skeleton-cached';
import type {
    IDocsConfig,
    INodeInfo,
    INodePosition,
    INodeSearch,
    ISectionBreakConfig,
} from '../../../basics/interfaces';
import type { IBoundRectNoAngle, IViewportInfo, Vector2 } from '../../../basics/vector2';
import type { IDocsCustomBlockRenderViewport } from '../custom-block-render-viewport';
import type { DataStreamTreeNode } from '../view-model/data-stream-tree-node';
import type { ISlicedTableSkeletonBuildState, ITableSkeletonBuildState } from './block/table';
import type { IDocumentSkeletonFlowCursor, IDocumentSkeletonPagePatch, IDocumentSkeletonTablePatch } from './document-layout-page-patch';
import type {
    IDocumentLayoutBlockGeometryPublication,
    IDocumentLayoutDrawingAnchorPublication,
    IDocumentLayoutGeometryPublication,
    IDocumentLayoutPagePublication,
    IDocumentLayoutResourcePublication,
} from './document-layout-publication';
import type {
    DocumentLayoutMode,
    DocumentLayoutReason,
    IDocumentLayoutApplyResult,
    IDocumentLayoutInvalidation,
    IDocumentLayoutPageRange,
    IDocumentLayoutProgress,
    IDocumentLayoutProtectedPageRange,
    IDocumentLayoutProtectedRange,
} from './document-layout-types';
import type { IDocumentPaginationMetrics, IHeaderFooterFieldPageNumber, ILayoutContext } from './tools';
import {
    BreakType,
    DocumentSkeletonPageType,
    GlyphType,
    LineType,
    PageLayoutType,
} from '../../../basics/i-document-skeleton-cached';
import { getDocsCustomBlockRenderViewport } from '../custom-block-render-viewport';
import { getDocumentCompatibilityPolicy } from '../document-compatibility';
import { getDocumentReferenceLayoutResolver, hasDocumentReferenceLayout } from '../document-reference-layout';
import { getDocumentHeaderFooterReferenceResolver, getHeaderFooterReferencePageKey, hasDocumentHeaderFooterReferenceLayout, registerDocumentHeaderFooterReferenceResolver } from '../header-footer-reference';
import { Liquid } from '../liquid';
import { getDocsTableRenderViewport, hasDocsTableHorizontalViewport } from '../table-render-viewport';
import { DocumentEditArea, DocumentViewModel } from '../view-model/document-view-model';
import { getListLevelsBefore, prepareParagraphLineBreaking } from './block/paragraph/linebreaking';
import { getHyphenationLanguage } from './block/paragraph/shaping';
import { dealWithSection, rollbackSectionPages } from './block/section';
import {
    cachePrecomputedSlicedTableSkeletons,
    cachePrecomputedTableSkeleton,
    getTableIdAndSliceIndex,
    refitFirstTableSlice,
    startTableSkeletonBuild,
    startTableSkeletonsBuild,
    stepTableSkeletonBuild,
    stepTableSkeletonsBuild,
} from './block/table';
import { ContinuousLayoutPublicationScheduler } from './continuous-layout-publication-scheduler';
import {
    applyDocumentSkeletonContinuousBlock,
    attachContinuousLayoutGeometry,
    compareFlowCursors,
    compareLayoutGeometry,
    forkContinuousLayoutSkeleton,
    getPageCharacterIndex,
    hasIndexedPageCharacter,
    hydrateDocumentSkeletonPage,
    hydrateDocumentSkeletonPageMaterializationPlaceholder,
    serializeContinuousFlow,
    serializeDocumentSkeletonLine,
    serializeDocumentSkeletonPage,
    shiftPageCharacterOffsets,
} from './document-layout-page-patch';
import { DocumentEndnoteLayout, getEndnoteFlowBottom } from './endnote-layout';
import { DocumentFootnoteLayout } from './footnote-layout';
import { getHeaderFooterReferenceOffsetMap } from './header-footer-reference-projection';
import { Hyphen } from './hyphenation/hyphen';
import { Lang } from './hyphenation/lang';
import { LanguageDetector } from './hyphenation/language-detector';
import { getBoundingBox, getDrawingWrapPolygonPoints, getPlainTextLineInkBounds, getTableWrapBounds, usesDrawingBoundsForTextWrap } from './model/line';
import { createSkeletonPage, getNextSkeletonPageNumber, refreshPageFields } from './model/page';
import { createSkeletonSection } from './model/section';
import { formatNoteNumber, resolveNoteReferences } from './note-numbering';
import { layoutPagelessDocumentNotes } from './pageless-note-layout';
import { applyReferenceLayoutPatch, getInitialReferenceLayoutInvalidation, getReferenceLayoutInvalidation, projectDocumentReferenceLayout, referenceLayoutPasses } from './reference-layout-projection';
import { FontCache } from './shaping-engine/font-cache';
import {
    getLastNotFullColumnInfo,
    getLastPage,
    getNullSkeleton,
    getPageFromPath,
    prepareSectionBreakConfig,
    resetContext,
    setPageParent,
    updateBlockIndex,
    updateInlineDrawingCoordsAndBorder,
    updateParagraphBorders,
} from './tools';

const INTERACTION_PAGE_WINDOW_SIZE = 5;

function findUnprotectedFlowCursor(
    page: IDocumentSkeletonPage,
    from: IDocumentSkeletonFlowCursor,
    protectedEndOffset: number
): IDocumentSkeletonFlowCursor | null {
    for (let sectionIndex = from.sectionIndex; sectionIndex < page.sections.length; sectionIndex++) {
        const { columns } = page.sections[sectionIndex];
        const firstColumn = sectionIndex === from.sectionIndex ? from.columnIndex : 0;
        for (let columnIndex = firstColumn; columnIndex < columns.length; columnIndex++) {
            const { lines } = columns[columnIndex];
            let lineIndex = sectionIndex === from.sectionIndex && columnIndex === from.columnIndex ? from.lineIndex : 0;
            while (lineIndex < lines.length && lines[lineIndex].st <= protectedEndOffset) {
                lineIndex++;
            }
            if (lineIndex < lines.length) {
                return { sectionIndex, columnIndex, lineIndex };
            }
        }
    }
    return null;
}

function findRetainedFlowLine(page: IDocumentSkeletonPage, startOffset: number): IDocumentSkeletonFlowCursor | null {
    for (let sectionIndex = page.sections.length - 1; sectionIndex >= 0; sectionIndex--) {
        const { columns } = page.sections[sectionIndex];
        for (let columnIndex = columns.length - 1; columnIndex >= 0; columnIndex--) {
            const { lines } = columns[columnIndex];
            if (lines.length === 0 || lines[0].st >= startOffset) {
                continue;
            }
            let low = 0;
            let high = lines.length;
            while (low < high) {
                const middle = Math.floor((low + high) / 2);
                if (lines[middle].st < startOffset) {
                    low = middle + 1;
                } else {
                    high = middle;
                }
            }
            return { sectionIndex, columnIndex, lineIndex: low - 1 };
        }
    }
    return null;
}

function hasSameBoundaryContent(main: IDocumentSkeletonLine, worker: IDocumentSkeletonLine): boolean {
    // Laying out the next section can finish the preceding paragraph's trailing
    // space. Its ink and logical range stay intact at the cross-section splice.
    const { lineHeight: mainHeight, marginBottom: mainSpace = 0, ...mainContent } = serializeDocumentSkeletonLine(main);
    const { lineHeight: workerHeight, marginBottom: workerSpace = 0, ...workerContent } = serializeDocumentSkeletonLine(worker);
    return isSameLayoutMetric(mainHeight - mainSpace, workerHeight - workerSpace) &&
        compareLayoutGeometry(mainContent, workerContent);
}

function findPendingFlowLine(
    page: IDocumentSkeletonPage,
    offset: number,
    protectedEndOffset: number
): IDocumentSkeletonFlowCursor | null {
    for (let sectionIndex = 0; sectionIndex < page.sections.length; sectionIndex++) {
        const { columns } = page.sections[sectionIndex];
        for (let columnIndex = 0; columnIndex < columns.length; columnIndex++) {
            const { lines } = columns[columnIndex];
            if (lines.length === 0 || lines[lines.length - 1].ed < offset || lines[lines.length - 1].st <= protectedEndOffset) {
                continue;
            }
            const lineIndex = lines.findIndex((line) => line.ed >= offset && line.st > protectedEndOffset);
            if (lineIndex >= 0) {
                return { sectionIndex, columnIndex, lineIndex };
            }
        }
    }
    return null;
}

function createExternalLayoutSkeleton(publication: IDocumentLayoutGeometryPublication): IDocumentSkeletonCached {
    return {
        pages: [],
        left: publication.left,
        top: publication.top,
        st: publication.st,
        ...(publication.ed == null ? {} : { ed: publication.ed }),
        skeHeaders: new Map(),
        skeFooters: new Map(),
    };
}

function updateExternalLayoutExtent(
    skeleton: IDocumentSkeletonCached,
    publication: IDocumentLayoutGeometryPublication
): void {
    skeleton.left = publication.left;
    skeleton.top = publication.top;
    skeleton.st = publication.st;
    if (publication.ed == null) {
        delete skeleton.ed;
    } else {
        skeleton.ed = publication.ed;
    }
}

function hasCompatibleForegroundPage(
    foreground: IDocumentSkeletonCached,
    page: IDocumentSkeletonPage,
    draft: IDocumentSkeletonCached,
    workerPage: IDocumentSkeletonPage
): boolean {
    if (foreground.left !== draft.left || foreground.top !== draft.top || foreground.st !== draft.st ||
        page.headerId !== workerPage.headerId || page.footerId !== workerPage.footerId ||
        page.headerLayoutKey !== workerPage.headerLayoutKey || page.footerLayoutKey !== workerPage.footerLayoutKey ||
        page.pageWidth !== workerPage.pageWidth || page.pageHeight !== workerPage.pageHeight ||
        page.marginLeft !== workerPage.marginLeft || page.marginRight !== workerPage.marginRight ||
        page.marginTop !== workerPage.marginTop || page.marginBottom !== workerPage.marginBottom ||
        page.originMarginTop !== workerPage.originMarginTop || page.originMarginBottom !== workerPage.originMarginBottom ||
        page.pageOrient !== workerPage.pageOrient || page.pageNumber !== workerPage.pageNumber ||
        page.angle !== workerPage.angle || page.verticalAlign !== workerPage.verticalAlign || page.left !== workerPage.left ||
        !compareLayoutGeometry(page.renderConfig, workerPage.renderConfig)) {
        return false;
    }
    const headerKey = page.headerLayoutKey ?? page.pageWidth;
    const footerKey = page.footerLayoutKey ?? page.pageWidth;
    return compareLayoutGeometry(foreground.skeHeaders.get(page.headerId)?.get(headerKey), draft.skeHeaders.get(page.headerId)?.get(headerKey)) &&
        compareLayoutGeometry(foreground.skeFooters.get(page.footerId)?.get(footerKey), draft.skeFooters.get(page.footerId)?.get(footerKey));
}

function getFlowSuffixTop(page: IDocumentSkeletonPage, sectionIndex: number, columnIndex: number, lineIndex: number): number {
    let top = Number.POSITIVE_INFINITY;
    // The replaced tail can continue in another column further up the page.
    for (let section = sectionIndex; section < page.sections.length; section++) {
        const { top: sectionTop, columns } = page.sections[section];
        for (let column = section === sectionIndex ? columnIndex : 0; column < columns.length; column++) {
            const first = columns[column].lines[section === sectionIndex && column === columnIndex ? lineIndex : 0];
            if (first != null) {
                const marginTop = first.marginTop ?? 0;
                const offset = Math.min(0, marginTop, marginTop + (first.paddingTop ?? 0));
                top = Math.min(top, sectionTop + first.top + offset);
            }
        }
    }
    return top;
}

function getFlowPrefixBottom(page: IDocumentSkeletonPage, sectionIndex: number, columnIndex: number, lineIndex: number): number {
    let bottom = 0;
    for (let index = 0; index < sectionIndex; index++) {
        const section = page.sections[index];
        bottom = Math.max(bottom, section.top + section.height);
    }
    const section = page.sections[sectionIndex];
    // Earlier columns are retained in full, and may end below the splice.
    for (let index = 0; index <= columnIndex; index++) {
        const lines = section.columns[index].lines;
        const last = lines[(index === columnIndex ? lineIndex : lines.length) - 1];
        if (last != null) {
            const margin = Math.max(0, last.marginTop, last.marginTop + last.paddingTop);
            bottom = Math.max(bottom, section.top + last.top + last.lineHeight + margin);
        }
    }
    return bottom;
}

function getLineListMarker(line: IDocumentSkeletonLine) {
    for (const divide of line.divides) {
        const marker = divide.glyphGroup.find((glyph) => glyph.glyphType === GlyphType.LIST);
        if (marker) return marker;
    }
}

function canRetainFollowingInlineDrawings(page: IDocumentSkeletonPage, body: IDocumentBody | undefined, paragraphEnd: number): boolean {
    if (!page.skeDrawings.size) return true;
    const offsets = indexDrawingAnchorOffsets(body);
    for (const [id, drawing] of page.skeDrawings) {
        const offset = offsets.get(id);
        if (drawing.drawingOrigin.layoutType !== PositionedObjectLayoutType.INLINE || offset == null || offset <= paragraphEnd) {
            return false;
        }
    }
    return true;
}

function indexDrawingAnchorOffsets(body: IDocumentBody | undefined): Map<string, number | undefined> {
    const offsets = new Map<string, number | undefined>();
    if (body != null) {
        for (const { blockId, startIndex } of body.customBlocks ?? []) {
            const valid = !offsets.has(blockId) && body.dataStream[startIndex] === DataStreamTreeTokenType.CUSTOM_BLOCK;
            offsets.set(blockId, valid ? startIndex : undefined);
        }
    }
    return offsets;
}

function indexVisibleDrawingAnchorOffsets(page: IDocumentSkeletonPage): Map<string, number | undefined> {
    const offsets = new Map<string, number | undefined>();
    if (page.skeDrawings.size === 0) {
        return offsets;
    }
    for (const section of page.sections) {
        for (const column of section.columns) {
            for (const line of column.lines) {
                for (const divide of line.divides) {
                    let offset = divide.st;
                    for (const glyph of divide.glyphGroup) {
                        const id = glyph.drawingId;
                        if (id && glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && page.skeDrawings.has(id)) {
                            offsets.set(id, offsets.has(id) ? undefined : offset);
                        }
                        offset += glyph.glyphType === GlyphType.LIST ? 0 : glyph.count;
                    }
                }
            }
        }
    }
    return offsets;
}

function flowIntersectsTableWrap(
    page: IDocumentSkeletonPage,
    cursor: IDocumentSkeletonFlowCursor,
    inTail: boolean,
    bounds: ReturnType<typeof getTableWrapBounds>
): boolean {
    for (let sectionIndex = inTail ? cursor.sectionIndex : 0;
        sectionIndex < (inTail ? page.sections.length : cursor.sectionIndex + 1); sectionIndex++) {
        const section = page.sections[sectionIndex];
        const sameSection = sectionIndex === cursor.sectionIndex;
        for (let columnIndex = inTail && sameSection ? cursor.columnIndex : 0;
            columnIndex < (!inTail && sameSection ? cursor.columnIndex + 1 : section.columns.length); columnIndex++) {
            const { left, width, lines } = section.columns[columnIndex];
            if (bounds.right <= left || bounds.left >= left + width) {
                continue;
            }
            const splitColumn = sameSection && columnIndex === cursor.columnIndex;
            const firstIndex = inTail && splitColumn ? cursor.lineIndex : 0;
            const end = !inTail && splitColumn ? cursor.lineIndex : lines.length;
            if (firstIndex >= end) {
                continue;
            }
            const first = lines[firstIndex];
            const last = lines[end - 1];
            const top = section.top + first.top + Math.min(0, first.marginTop, first.marginTop + first.paddingTop);
            const bottom = section.top + last.top + last.lineHeight + Math.max(0, last.marginTop, last.marginTop + last.paddingTop);
            if (bounds.top < bottom && bounds.bottom > top) {
                return true;
            }
        }
    }
    return false;
}

function getColumnGroupVerticalBounds(
    group: IDocumentSkeletonColumnGroup,
    page: IDocumentSkeletonPage
): { top: number; bottom: number } | undefined {
    let top = group.top;
    let bottom = top + group.height;
    if (group.columnGroupSource.clipContent !== BooleanNumber.FALSE) {
        return { top, bottom };
    }
    const config = page.renderConfig;
    if (config?.centerAngle || config?.vertexAngle || config?.stackedText ||
        config?.useCustomGlyphRenderer === BooleanNumber.TRUE || config?.paintTextOutline === BooleanNumber.TRUE ||
        (config?.verticalAlign != null && config.verticalAlign !== VerticalAlign.TOP)) {
        return;
    }

    for (const column of group.columns) {
        const nestedPage = column.page;
        if (nestedPage.cellTextDirection === 'tbRlV' || nestedPage.skeTables.size > 0 ||
            nestedPage.skeDrawings.size > 0 || nestedPage.skeColumnGroups.size > 0) {
            return;
        }

        const columnTop = group.top + column.top + nestedPage.marginTop;
        for (const section of nestedPage.sections) {
            for (const nestedColumn of section.columns) {
                for (const line of nestedColumn.lines) {
                    if (line.type !== LineType.PARAGRAPH || line.bullet || line.backgroundColor || line.paragraphBorders ||
                        line.borderTop || line.borderBottom || line.borderLeft || line.borderRight || line.borderBetween ||
                        line.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.ts?.bg || glyph.featureId || glyph.fieldLayoutContent != null))) {
                        return;
                    }

                    // Match the nested-page text origin, including line margins and padding.
                    const lineTop = columnTop + section.top + line.top + line.marginTop + line.paddingTop;
                    const ink = getPlainTextLineInkBounds(line, lineTop);
                    if (ink == null) {
                        return;
                    }
                    top = Math.min(top, ink.top);
                    bottom = Math.max(bottom, ink.bottom);
                }
            }
        }
    }
    return { top, bottom };
}

function getDrawingVerticalBounds(
    drawing: IDocumentSkeletonDrawing,
    page: IDocumentSkeletonPage
): { top: number; bottom: number } | null {
    const { aTop, aLeft, height, width, angle, drawingOrigin } = drawing;
    // Layout bounds do not cover transforms or child overflow for these objects.
    if (drawingOrigin.drawingType === DrawingTypeEnum.DRAWING_GROUP || drawingOrigin.isMultiTransform === BooleanNumber.TRUE ||
        drawing.customBlockRenderViewport != null || height < 0 || width < 0 || !Number.isFinite(angle)) {
        return null;
    }
    const bounds = angle ? getBoundingBox(angle, aLeft, width, aTop, height) : { top: aTop, height };
    const boxTop = bounds.top ?? aTop;
    let top = boxTop - Math.max(0, drawingOrigin.effectExtent?.top ?? 0) - Math.max(0, drawingOrigin.distT ?? 0);
    let bottom = boxTop + (bounds.height ?? height) +
        Math.max(0, drawingOrigin.effectExtent?.bottom ?? 0) + Math.max(0, drawingOrigin.distB ?? 0);
    if (drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_POLYGON && drawingOrigin.lineTo != null) {
        const polygonTopOffset = drawing.wrapPolygonTopOffset ?? 0;
        let leftmost = 0;
        let rightmost = 0;
        if (angle !== 0) {
            // Rotation makes a vertex's Y linear in the column's X origin.
            // The two extreme column origins bound the wrap in every column.
            leftmost = drawing.columnLeft;
            rightmost = drawing.columnLeft;
            for (const section of page.sections) {
                for (const column of section.columns) {
                    leftmost = Math.min(leftmost, column.left);
                    rightmost = Math.max(rightmost, column.left);
                }
            }
        }
        const columnOrigins = leftmost === rightmost ? [leftmost] : [leftmost, rightmost];
        for (const columnLeft of columnOrigins) {
            for (const { x, y } of getDrawingWrapPolygonPoints(drawing, columnLeft) ?? []) {
                if (!Number.isFinite(x)) {
                    return null;
                }
                top = Math.min(top, y + polygonTopOffset);
                bottom = Math.max(bottom, y + polygonTopOffset);
            }
        }
    }
    return Number.isFinite(top) && Number.isFinite(bottom) ? { top, bottom } : null;
}

// The bounded preview stops before paragraphs containing a drawing anchor. A square
// wrap below its own body paragraph cannot reach earlier lines when that paragraph moves.
function getDeferredWrapTop(
    drawing: IDocumentSkeletonDrawing,
    page: IDocumentSkeletonPage,
    anchor: number,
    endOffset: number,
    body: IDocumentBody
): number | null {
    const { layoutType, docTransform } = drawing.drawingOrigin;
    const position = docTransform?.positionV;
    if (layoutType !== PositionedObjectLayoutType.WRAP_SQUARE || anchor <= endOffset || !drawing.initialState ||
        drawing.isPageBreak || position?.relativeFrom !== ObjectRelativeFromV.PARAGRAPH || position.align != null ||
        position.posOffset == null || !Number.isFinite(position.posOffset) ||
        body.tables?.some((table) => table.startIndex <= anchor && anchor < table.endIndex)) {
        return null;
    }
    const bounds = getDrawingVerticalBounds(drawing, page);
    // Convert the paragraph origin to the merged continuous page's coordinates.
    return bounds != null && bounds.top >= drawing.aTop - position.posOffset ? bounds.top : null;
}

function mergeForegroundObjects<T>(
    foreground: Map<string, T>,
    worker: ReadonlyMap<string, T>,
    isInTail: (object: T, id: string, incoming: boolean) => boolean | null,
    equivalent?: (visible: T, incoming: T) => boolean
): Map<string, T> | null {
    let merged = foreground;
    for (const [id, object] of foreground) {
        const inTail = isInTail(object, id, false);
        if (inTail == null) {
            return null;
        }
        if (inTail) {
            if (merged === foreground) {
                merged = new Map(foreground);
            }
            merged.delete(id);
        }
    }
    for (const [id, object] of worker) {
        const inTail = isInTail(object, id, true);
        if (inTail == null) {
            return null;
        }
        if (inTail) {
            // The same object must not move from the retained side into the
            // incoming side of a partial splice (or the other way round).
            if (merged.has(id)) {
                return null;
            }
            if (merged === foreground) {
                merged = new Map(foreground);
            }
            const previous = foreground.get(id);
            merged.set(id, previous != null && equivalent?.(previous, object) ? previous : object);
        } else if (foreground.has(id) && !merged.has(id)) {
            return null;
        }
    }
    if (merged !== foreground && merged.size === foreground.size) {
        const previous = foreground.entries();
        for (const [id, object] of merged) {
            const entry = previous.next().value;
            if (entry?.[0] !== id || entry[1] !== object) {
                return merged;
            }
        }
        return foreground;
    }
    return merged;
}

function mergeProtectedForegroundGeometry(
    page: IDocumentSkeletonPage,
    workerPage: IDocumentSkeletonPage,
    startOffset: number,
    startTop: number,
    mainTail: IDocumentSkeletonFlowCursor,
    workerTail: IDocumentSkeletonFlowCursor,
    visibleAnchors: ReadonlyMap<string, number | undefined>,
    workerAnchors: ReadonlyMap<string, number | undefined>
): Pick<IDocumentSkeletonPage, 'skeTables' | 'skeColumnGroups' | 'skeDrawings'> | null {
    const sameTable = (visible: IDocumentSkeletonTable, incoming: IDocumentSkeletonTable) =>
        compareLayoutGeometry(visible, incoming, visible.parent, incoming.parent);
    const skeTables = mergeForegroundObjects(page.skeTables, workerPage.skeTables, (table, id, incoming) => {
        const inTail = table.st >= startOffset;
        if (!inTail && table.ed >= startOffset) {
            return null;
        }
        if (table.tableSource.textWrap !== TableTextWrapType.WRAP) {
            return inTail;
        }
        const bounds = getTableWrapBounds(table);
        if (!flowIntersectsTableWrap(page, mainTail, !inTail, bounds) &&
            !flowIntersectsTableWrap(workerPage, workerTail, !inTail, bounds)) {
            return inTail;
        }
        const counterpart = (incoming ? page : workerPage).skeTables.get(id);
        return counterpart != null && sameTable(incoming ? counterpart : table, incoming ? table : counterpart)
            ? inTail
            : null;
    }, sameTable);
    if (skeTables == null) {
        return null;
    }
    let retainedBottom: number | undefined;
    const getRetainedBottom = () => retainedBottom ??= Math.max(
        getFlowPrefixBottom(page, mainTail.sectionIndex, mainTail.columnIndex, mainTail.lineIndex),
        getFlowPrefixBottom(workerPage, workerTail.sectionIndex, workerTail.columnIndex, workerTail.lineIndex)
    );
    const skeColumnGroups = mergeForegroundObjects(page.skeColumnGroups, workerPage.skeColumnGroups, (group, _id, incoming) => {
        const inTail = group.st >= startOffset;
        if (!inTail && group.ed >= startOffset) {
            return null;
        }
        const bounds = getColumnGroupVerticalBounds(group, incoming ? workerPage : page);
        if (bounds == null || (inTail ? bounds.top < getRetainedBottom() : bounds.bottom >= startTop)) {
            return null;
        }
        return inTail;
    });
    if (skeColumnGroups == null) {
        return null;
    }
    const skeDrawings = mergeForegroundObjects(page.skeDrawings, workerPage.skeDrawings, (drawing, id, incoming) => {
        // The retained glyph can refer to an older stream offset after an edit.
        const anchorOffset = (incoming ? workerAnchors : visibleAnchors).get(id);
        if (anchorOffset == null) {
            return null;
        }
        const layout = drawing.drawingOrigin.layoutType;
        const inTail = anchorOffset >= startOffset;
        if (inTail && (layout === PositionedObjectLayoutType.INLINE || layout === PositionedObjectLayoutType.WRAP_NONE)) {
            return true;
        }
        const bounds = getDrawingVerticalBounds(drawing, incoming ? workerPage : page);
        if (bounds == null) {
            return null;
        }
        if (inTail ? bounds.top > getRetainedBottom() : bounds.bottom < startTop) {
            return inTail && layout !== PositionedObjectLayoutType.WRAP_POLYGON && !usesDrawingBoundsForTextWrap(layout) ? null : inTail;
        }
        const otherAnchor = (incoming ? visibleAnchors : workerAnchors).get(id);
        const counterpart = (incoming ? page : workerPage).skeDrawings.get(id);
        const sameWrap = otherAnchor != null && (otherAnchor >= startOffset) === inTail &&
            usesDrawingBoundsForTextWrap(layout) && compareLayoutGeometry(drawing, counterpart);
        return sameWrap ? inTail : null;
    }, compareLayoutGeometry);
    return skeDrawings == null ? null : { skeTables, skeColumnGroups, skeDrawings };
}

function getEffectiveSectionType(sectionType: SectionType | undefined): SectionType {
    return sectionType == null || sectionType === SectionType.SECTION_TYPE_UNSPECIFIED
        ? SectionType.NEXT_PAGE
        : sectionType;
}

function getSectionPageNumberStart(ctx: ILayoutContext, sectionIndex: number, page: IDocumentSkeletonPage | undefined, config: ISectionBreakConfig): number {
    if (page == null) {
        return config.pageNumberStart ?? 1;
    }
    if (page.sectionId === config.sectionId) {
        return page.pageNumberStart;
    }
    // Several continuous sections can share a physical page. Inherit the last
    // restart on that page, including when reflow starts after that section.
    const sections = ctx.viewModel.getChildren();
    for (let index = sectionIndex; index >= 0; index--) {
        const section = ctx.viewModel.getSectionBreak(sections[index].endIndex);
        if (section?.sectionId === page.sectionId) {
            break;
        }
        if (section?.pageNumberStart != null) {
            return section.pageNumberStart;
        }
    }
    return page.pageNumber;
}

function hasCompatiblePageGeometry(page: IDocumentSectionPageGeometry, config: ReturnType<typeof prepareSectionBreakConfig>): boolean {
    const { pageSize, pageOrient, marginTop, marginBottom, marginLeft, marginRight } = config;
    return page.pageWidth === pageSize?.width &&
        page.pageHeight === pageSize?.height &&
        page.pageOrient === pageOrient &&
        page.originMarginTop === marginTop &&
        page.originMarginBottom === marginBottom &&
        page.marginLeft === marginLeft &&
        page.marginRight === marginRight;
}

function refitTableAfterWrappedParagraph(
    page: IDocumentSkeletonPage,
    previousLines: IDocumentSkeletonLine[],
    currentLines: IDocumentSkeletonLine[],
    suffixLines: IDocumentSkeletonLine[],
    dataStream: string,
    config: ISectionBreakConfig
): boolean {
    if (page.skeTables.size !== 1 || page.skeDrawings.size || page.verticalAlign || page.notes?.length ||
        currentLines.length <= previousLines.length) {
        return false;
    }
    const table = page.skeTables.values().next().value!;
    const column = page.sections[0].columns[0];
    const oldLast = previousLines[previousLines.length - 1];
    const last = currentLines[currentLines.length - 1];
    if (column.height == null || table.ed !== page.ed || table.st <= oldLast.ed || !isSameLayoutMetric(table.top, page.sections[0].top + column.height) ||
        !isSameLayoutMetric(previousLines[0].top, currentLines[0].top) ||
        !isSameLayoutMetric(oldLast.contentHeight, last.contentHeight) ||
        !isSameLayoutMetric(oldLast.paddingTop, last.paddingTop) || !isSameLayoutMetric(oldLast.paddingBottom, last.paddingBottom) ||
        previousLines.some(getLineListMarker) || currentLines.some(getLineListMarker) ||
        suffixLines.some((line) => line.ed >= table.st || line.tableId)) {
        return false;
    }

    const growth = last.top + last.lineHeight - last.marginBottom - (oldLast.top + oldLast.lineHeight - oldLast.marginBottom);
    const availableHeight = page.pageHeight - page.marginTop - page.marginBottom - table.top - growth;
    if (growth <= 0 || !refitFirstTableSlice(table, availableHeight, config, dataStream)) return false;

    last.lineHeight += oldLast.marginBottom - last.marginBottom;
    for (const line of suffixLines) {
        line.top += growth;
        line.lineIndex += currentLines.length - previousLines.length;
    }
    table.top += growth;
    column.height += growth;
    page.sections[0].height += growth;
    page.height += growth;
    page.ed = table.ed;
    return true;
}

function isSameLayoutMetric(left: number, right: number): boolean {
    return Math.abs(left - right) < 0.01;
}

function isLocalTextReplacement(oldText: string | undefined, text: string | undefined, edit?: IDocumentLayoutInvalidation): boolean {
    if (oldText == null || text == null || !edit || text.length - oldText.length !== edit.newEnd - edit.oldEnd) return false;
    const removed = oldText.slice(edit.oldStart, edit.oldEnd);
    const inserted = text.slice(edit.oldStart, edit.newEnd);
    return removed !== inserted && !/\p{Control}/u.test(removed) && !/\p{Control}/u.test(inserted) &&
        oldText.slice(0, edit.oldStart) === text.slice(0, edit.oldStart) && oldText.slice(edit.oldEnd) === text.slice(edit.newEnd);
}

function hasCompatiblePhysicalPage(page: IDocumentSkeletonPage, config: ReturnType<typeof prepareSectionBreakConfig>): boolean {
    const { pageSize, pageOrient } = config;
    return page.pageWidth === pageSize?.width &&
        page.pageHeight === pageSize?.height &&
        page.pageOrient === pageOrient;
}

function hasAvailableContinuousSectionSpace(page: IDocumentSkeletonPage): boolean {
    const lastSection = page.sections.at(-1);
    const contentHeight = page.pageHeight - page.marginTop - page.marginBottom;
    const flowHeight = Math.max(
        0,
        ...(lastSection?.columns ?? []).flatMap((column) =>
            column.lines.map((line) => line.top + line.lineHeight)
        )
    );
    return (lastSection?.top ?? 0) + flowHeight < contentHeight - 1e-6;
}

function hasOnlyExplicitPageBoundaryMarkers(page: IDocumentSkeletonPage): boolean {
    if ((page.skeTables?.size ?? 0) > 0) {
        return false;
    }
    return (page.sections ?? []).every((section) =>
        section.columns.every((column) =>
            column.lines.every((line) =>
                line.divides.every((divide) =>
                    divide.glyphGroup.every(({ raw, streamType }) =>
                        raw === DataStreamTreeTokenType.PARAGRAPH ||
                        streamType === DataStreamTreeTokenType.PARAGRAPH ||
                        raw === DataStreamTreeTokenType.PAGE_BREAK ||
                        streamType === DataStreamTreeTokenType.PAGE_BREAK ||
                        raw === DataStreamTreeTokenType.SECTION_BREAK ||
                        streamType === DataStreamTreeTokenType.SECTION_BREAK
                    )
                )
            )
        )
    );
}

interface IColumnFlowLine {
    line: IDocumentSkeletonLine;
    gapBefore: number;
}

function collectColumnFlowLines(columns: IDocumentSkeletonColumn[]): IColumnFlowLine[] {
    return columns.flatMap((column) => {
        let previousBottom = 0;
        return column.lines.map((line) => {
            const gapBefore = Math.max(0, line.top - previousBottom);
            previousBottom = line.top + line.lineHeight;
            return { line, gapBefore };
        });
    });
}

function takeBalancedColumnLineCount(
    flowLines: IColumnFlowLine[],
    startIndex: number,
    remainingColumnCount: number,
    targetHeight: number
): number {
    const maximumCount = flowLines.length - startIndex - (remainingColumnCount - 1);
    let count = 0;
    let height = 0;

    while (count < maximumCount) {
        const { line, gapBefore } = flowLines[startIndex + count];
        const nextHeight = height + gapBefore + line.lineHeight;
        if (count > 0 && Math.abs(targetHeight - height) <= Math.abs(targetHeight - nextHeight)) {
            break;
        }
        height = nextHeight;
        count++;
    }

    return Math.max(1, count);
}

function hasSameColumnGeometry(
    currentColumns: ISectionColumnProperties[],
    nextColumns: ISectionColumnProperties[]
): boolean {
    return currentColumns.length === nextColumns.length && currentColumns.every((column, index) => {
        const nextColumn = nextColumns[index];
        return nextColumn != null &&
            Math.abs(column.width - nextColumn.width) <= 0.01 &&
            Math.abs(column.paddingEnd - nextColumn.paddingEnd) <= 0.01;
    });
}

/**
 * Word balances the final page of a multi-column section before a continuous
 * section break. The normal page layout intentionally fills columns in flow
 * order, so rebalance the final line-only fragment once its complete height is
 * known. Tables, column groups, drawings, and unequal-width columns stay on
 * the regular layout path because moving those blocks requires a full relayout.
 */
function balanceFinalContinuousColumnSection(page: IDocumentSkeletonPage): void {
    const section = page.sections.at(-1);
    if (section == null || section.columns.length < 2 || section.columns.at(-1)?.isFull) {
        return;
    }
    const firstWidth = section.columns[0].width;
    if (
        section.columns.some((column) =>
            Math.abs(column.width - firstWidth) > 0.01 ||
            column.drawingLRIds.length > 0 ||
            column.lines.some((line) => line.type !== LineType.PARAGRAPH || line.tableId !== '')
        ) ||
        page.skeColumnGroups.size > 0 ||
        page.skeDrawings.size > 0
    ) {
        return;
    }

    const flowLines = collectColumnFlowLines(section.columns);
    if (flowLines.length < section.columns.length) {
        return;
    }

    let lineIndex = 0;
    let remainingHeight = flowLines.reduce(
        (height, { line, gapBefore }) => height + gapBefore + line.lineHeight,
        0
    );
    for (let columnIndex = 0; columnIndex < section.columns.length; columnIndex++) {
        const column = section.columns[columnIndex];
        const remainingColumnCount = section.columns.length - columnIndex;
        const lineCount = remainingColumnCount === 1
            ? flowLines.length - lineIndex
            : takeBalancedColumnLineCount(
                flowLines,
                lineIndex,
                remainingColumnCount,
                remainingHeight / remainingColumnCount
            );
        const assignedLines = flowLines.slice(lineIndex, lineIndex + lineCount);
        let columnHeight = 0;

        column.lines = assignedLines.map(({ line, gapBefore }) => {
            columnHeight += gapBefore;
            line.top = columnHeight;
            line.parent = column;
            columnHeight += line.lineHeight;
            return line;
        });
        column.height = columnHeight;
        column.isFull = false;
        remainingHeight -= assignedLines.reduce(
            (height, { line, gapBefore }) => height + gapBefore + line.lineHeight,
            0
        );
        lineIndex += lineCount;
    }

    section.height = Math.max(...section.columns.map((column) => column.height ?? 0));
}

function isTargetPageParity(pageNumber: number, sectionType: SectionType): boolean {
    return sectionType === SectionType.EVEN_PAGE ? pageNumber % 2 === 0 : pageNumber % 2 === 1;
}

export enum DocumentSkeletonState {
    PENDING = 'pending',
    CALCULATING = 'calculating',
    READY = 'ready',
    INVALID = 'invalid',
}

export interface IDocumentCustomBlockPresentationRefreshResult {
    didRefresh: boolean;
    requiresLayout: boolean;
}

interface IDocumentSkeletonOptions {
    isolateIncrementalPublications?: boolean;
    batchContinuousPublications?: boolean;
    onContinuousLayoutInvalidated?: (offset: number) => void;
    lineGap?: number;
}

interface IContinuousInteraction {
    deferredWrapTop: number;
    source: IDocumentSkeletonCached;
    sectionIndex: number;
    firstLine: number;
    start: number;
    endOffset: number;
    sectionTop: number;
    boundaryStart: number;
    delta: number;
}

interface IProtectedContinuousWorkerLayout {
    baseline?: IDocumentSkeletonCached;
    draft: IDocumentSkeletonCached;
    pendingForegroundOffset?: number;
    didRewindProtectedFlow?: boolean;
    visibleDrawingAnchors?: Map<string, number | undefined>;
}

type PageFieldInputs = Pick<ILayoutContext, 'fieldPageCount' | 'headerFooterFieldPageNumbers'> & {
    references?: { resources: Omit<IDocumentData, 'body'>; bodies: Map<string, IDocumentBody> };
};

interface IIncrementalLayoutState {
    continuousTextBase?: { skeleton: IDocumentSkeletonCached; wrapTables: ReturnType<typeof getTableWrapBounds>[] };
    continuousPublicationCache?: IContinuousPublicationCache;
    referencePagination?: Generator<void, void, void>;
    fieldRefresh?: Generator<void, void, void>;
    retainReferenceCheckpoint: boolean;
    generation: number;
    reason: DocumentLayoutReason;
    mode: DocumentLayoutMode;
    publicationBaseSkeleton: Nullable<IDocumentSkeletonCached>;
    ctx: ILayoutContext;
    sectionIndex: number;
    paragraphIndex: number;
    sectionInitialized: boolean;
    sectionBreakConfig: Nullable<ISectionBreakConfig>;
    layoutAnchor: Nullable<number>;
    priorityAnchor: Nullable<number>;
    continuousInteraction?: IContinuousInteraction;
    minimumPublicationHeight: number;
    priorityPageIndex: number;
    priorityPageEnd: Nullable<number>;
    interactionPageTail: Nullable<IInteractionPageTail>;
    interactionPageComplete: boolean;
    interactionWindowComplete: boolean;
    interactionWindowResume: Nullable<IInteractionWindowResume>;
    invalidation: Nullable<IDocumentLayoutInvalidation>;
    laidOutThrough: number;
    stableLaidOutThrough: number;
    complete: boolean;
    cancelled: boolean;
    processedBlockCount: number;
    totalBlockCount: number;
    startedAt: number;
    maxBlockDuration: number;
    pendingTableBuild: Nullable<ITableSkeletonBuildState>;
    pendingSlicedTableBuild: Nullable<ISlicedTableSkeletonBuildState>;
    pendingParagraphCheckpoint: Nullable<IIncrementalParagraphCheckpoint>;
    stablePageCount: number;
    finalizedPageCount: number;
    anchorPublished: boolean;
    continuousPublicationScheduler: ContinuousLayoutPublicationScheduler | null;
    lastPublishedPageCount: number;
    lastPublishedBlockCount: number;
    publicationRevision: number;
    paginationRevision: number;
    reuseUnaffectedTail: boolean;
    allowMetadataOnlyStructuralTailReuse: boolean;
    reusedTail: boolean;
    tailConvergencePageCount: number;
    dirtyRetries: Map<number, number>;
    preparedHyphenationNodes: WeakSet<DataStreamTreeNode>;
    pendingHyphenation: Promise<void> | null;
    hyphenationError: Error | null;
    waitForHyphenationPatterns: boolean;
}

// Worker serializes each partial publication before advancing the same generation.
interface IContinuousPublicationCache {
    divides: WeakMap<IDocumentSkeletonDivide, IDocumentSkeletonDivide>;
    tableRows: WeakMap<IDocumentSkeletonRow[], IDocumentSkeletonRow[]>;
}

// A hard break seals all preceding fragments. Only the small continuation on
// its new fragment needs a snapshot; the sealed flow lives in the completed page.
interface IContinuousBreakCheckpoint {
    end: number;
    sectionIndex: number;
    nextParagraph: number;
    processedBlocks: number;
    sealedSections: number;
    pageNumberStart: number | undefined;
    continuation: IDocumentSkeletonPage;
}

interface IInteractionPageTail {
    previousSkeleton: IDocumentSkeletonCached;
    previousPage: IDocumentSkeletonPage;
    anchorEnd: number;
    previousAnchorEnd: number;
    pageEnd: number;
    nextBlockIndex: number;
    nextSectionIndex: number;
    nextParagraphIndex: number;
    resumeBlockIndex: number;
    resumeSectionIndex: number;
    resumeParagraphIndex: number;
    terminal: boolean;
    projectedParagraphOnly: boolean;
}

interface IInteractionWindowResume {
    projectedParagraphOnly: boolean;
    anchorEnd: number;
    pageEnd: number;
    processedBlockCount: number;
    sectionIndex: number;
    paragraphIndex: number;
}

interface IIncrementalParagraphCheckpoint {
    pageIndex: number;
    page: IDocumentSkeletonPage;
    skeHeaders: IDocumentSkeletonCached['skeHeaders'];
    skeFooters: IDocumentSkeletonCached['skeFooters'];
    skeListLevel: NonNullable<ISkeletonResourceReference['skeListLevel']>;
    drawingAnchor: NonNullable<ISkeletonResourceReference['drawingAnchor']>;
    layoutStartPointer: ILayoutContext['layoutStartPointer'];
    isDirty: boolean;
    floatObjectsCache: ILayoutContext['floatObjectsCache'];
    paragraphConfigCache: ILayoutContext['paragraphConfigCache'];
    sectionBreakConfigCache: ILayoutContext['sectionBreakConfigCache'];
    paragraphsOpenNewPage: ILayoutContext['paragraphsOpenNewPage'];
    paginationMetrics: ILayoutContext['paginationMetrics'];
}

interface ITopLevelBlockEntry {
    block: DataStreamTreeNode;
    sectionIndex: number;
    paragraphIndex: number;
}

function getLayoutNow(): number {
    return typeof performance === 'undefined' ? Date.now() : performance.now();
}

function mapCurrentOffsetToPrevious(
    offset: number,
    invalidation: IDocumentLayoutInvalidation | undefined
): number {
    if (invalidation == null || offset < invalidation.oldStart) {
        return offset;
    }
    if (offset < invalidation.newEnd) {
        return invalidation.oldStart;
    }
    return offset - (invalidation.newEnd - invalidation.oldEnd);
}

function mapPreviousOffsetToCurrent(
    offset: number,
    invalidation: IDocumentLayoutInvalidation | undefined
): number {
    if (invalidation == null || offset < invalidation.oldStart) {
        return offset;
    }
    if (offset < invalidation.oldEnd) {
        return invalidation.newEnd;
    }
    return offset + (invalidation.newEnd - invalidation.oldEnd);
}

function cloneLineFlowForPublish(
    source: IDocumentSkeletonLine,
    parent?: IDocumentSkeletonColumn,
    stableDivides?: WeakMap<IDocumentSkeletonDivide, IDocumentSkeletonDivide>
): IDocumentSkeletonLine {
    const line: IDocumentSkeletonLine = {
        ...source,
        divides: [],
        parent,
    };
    if (source.bullet != null) {
        line.bullet = { ...source.bullet };
    }
    // A retained or published line must own its full parent graph. Sharing
    // divides leaves hit-tested glyphs pointing at a page in the old skeleton.
    line.divides = source.divides.map((sourceDivide): IDocumentSkeletonDivide => {
        const retained = stableDivides?.get(sourceDivide);
        if (retained != null) {
            return Object.assign(retained, sourceDivide, { glyphGroup: retained.glyphGroup, parent: line });
        }
        const divide: IDocumentSkeletonDivide = {
            ...sourceDivide,
            glyphGroup: [],
            parent: line,
        };
        divide.glyphGroup = sourceDivide.glyphGroup.map((glyph) => ({
            ...glyph,
            parent: divide,
        }));
        stableDivides?.set(sourceDivide, divide);
        return divide;
    });
    return line;
}

function clonePageFlowForPublish(source: IDocumentSkeletonPage): IDocumentSkeletonPage {
    return clonePageFlow(source);
}

function clonePageFlow(
    source: IDocumentSkeletonPage,
    cache?: IContinuousPublicationCache,
    stableThrough = -1,
    lineCopies?: WeakMap<IDocumentSkeletonLine, IDocumentSkeletonLine>
): IDocumentSkeletonPage {
    const page: IDocumentSkeletonPage = {
        ...source,
        sections: [],
        // Continuous-page merging translates drawing coordinates. Keep partial
        // publications isolated from the active layout graph so publishing the
        // same page fragment again cannot accumulate that translation.
        skeDrawings: new Map([...source.skeDrawings].map(([drawingId, drawing]) => [
            drawingId,
            { ...drawing },
        ])),
        skeTables: new Map([...source.skeTables].map(([tableId, table]) => [
            tableId,
            { ...table },
        ])),
        skeColumnGroups: new Map([...source.skeColumnGroups].map(([groupId, group]) => [
            groupId,
            { ...group },
        ])),
        parent: undefined,
    };

    const cloneFlowNodes = (sourcePage: IDocumentSkeletonPage, targetPage: IDocumentSkeletonPage) => {
        targetPage.sections = sourcePage.sections.map((sourceSection) => {
            const section: IDocumentSkeletonSection = {
                ...sourceSection,
                columns: [],
                parent: targetPage,
            };
            section.columns = sourceSection.columns.map((sourceColumn) => {
                const column: IDocumentSkeletonColumn = {
                    ...sourceColumn,
                    lines: [],
                    parent: section,
                };
                column.lines = sourceColumn.lines.map((line) => {
                    const stable = sourcePage === source && line.paragraphIndex >= 0 && line.paragraphIndex <= stableThrough;
                    const copy = cloneLineFlowForPublish(line, column, stable ? cache?.divides : undefined);
                    lineCopies?.set(line, copy);
                    return copy;
                });
                return column;
            });
            return section;
        });
    };

    cloneFlowNodes(source, page);

    const cloneEmbeddedStructures = (sourcePage: IDocumentSkeletonPage, targetPage: IDocumentSkeletonPage) => {
        targetPage.skeTables = new Map([...sourcePage.skeTables].map(([tableId, sourceTable]) => {
            const table: IDocumentSkeletonTable = {
                ...sourceTable,
                rows: [],
                parent: targetPage,
            };
            const stableRows = sourcePage === source && sourceTable.st >= 0 && sourceTable.ed <= stableThrough
                ? cache?.tableRows
                : undefined;
            const retained = stableRows?.get(sourceTable.rows);
            if (retained != null && retained.length === sourceTable.rows.length) {
                table.rows = retained;
                for (const row of retained) {
                    row.parent = table;
                }
                return [tableId, table];
            }
            table.rows = sourceTable.rows.map((sourceRow) => {
                const row: IDocumentSkeletonRow = {
                    ...sourceRow,
                    cells: [],
                    parent: table,
                };
                row.cells = sourceRow.cells.map((sourceCell) => {
                    const cell = {
                        ...sourceCell,
                        sections: [],
                        parent: row,
                    };
                    cloneFlowNodes(sourceCell, cell);
                    cloneEmbeddedStructures(sourceCell, cell);
                    return cell;
                });
                return row;
            });
            stableRows?.set(sourceTable.rows, table.rows);
            return [tableId, table];
        }));
        targetPage.skeColumnGroups = new Map([...sourcePage.skeColumnGroups].map(([groupId, sourceGroup]) => {
            const group: IDocumentSkeletonColumnGroup = {
                ...sourceGroup,
                columns: [],
                parent: targetPage,
            };
            group.columns = sourceGroup.columns.map((sourceColumn) => {
                const columnPage: IDocumentSkeletonPage = {
                    ...sourceColumn.page,
                    sections: [],
                };
                const column: IDocumentSkeletonColumnGroupColumn = {
                    ...sourceColumn,
                    parent: group,
                    page: columnPage,
                };
                columnPage.parent = column;
                cloneFlowNodes(sourceColumn.page, column.page);
                cloneEmbeddedStructures(sourceColumn.page, column.page);
                return column;
            });
            return [groupId, group];
        }));
    };

    cloneEmbeddedStructures(source, page);

    return page;
}

function copyPageBoundaryMetadata(
    target: IDocumentSkeletonPage,
    source: IDocumentSkeletonPage
): void {
    target.breakType = source.breakType;
    if (source.isExplicitPageBreak == null) {
        delete target.isExplicitPageBreak;
    } else {
        target.isExplicitPageBreak = source.isExplicitPageBreak;
    }
    if (source.isNaturalPageOverflow == null) {
        delete target.isNaturalPageOverflow;
    } else {
        target.isNaturalPageOverflow = source.isNaturalPageOverflow;
    }
}

function compactPaginatedPage(page: IDocumentSkeletonPagePatch): IDocumentSkeletonPagePatch {
    if (page.isMaterializationPlaceholder) return page;
    const { notes, noteDecorations, ...geometry } = page;
    return { ...geometry, characterIndex: getPageCharacterIndex(page), isMaterializationPlaceholder: true, sections: [], skeDrawings: [], skeTables: [], skeColumnGroups: [] };
}

function clonePageLayoutPlaceholderForPublish(source: IDocumentSkeletonPage): IDocumentSkeletonPage {
    return {
        ...source,
        isLayoutPlaceholder: true,
        sections: [],
        st: -1,
        ed: -1,
        skeDrawings: new Map(),
        skeTables: new Map(),
        skeColumnGroups: new Map(),
        parent: undefined,
    };
}

function clonePageLayoutPreviewForPublish(
    source: IDocumentSkeletonPage,
    mutationDelta: number
): IDocumentSkeletonPage {
    const preview = clonePageFlowForPublish(source);
    preview.isLayoutPlaceholder = true;
    shiftPageCharacterOffsets(preview, mutationDelta);
    return preview;
}

function clonePageMaterializationPlaceholderForPublish(source: IDocumentSkeletonPage): IDocumentSkeletonPage {
    const placeholder = clonePageLayoutPlaceholderForPublish(source);
    delete placeholder.isLayoutPlaceholder;
    placeholder.isMaterializationPlaceholder = true;
    placeholder.characterIndex = getPageCharacterIndex(source);
    placeholder.st = source.st;
    placeholder.ed = source.ed;
    return placeholder;
}

function hasSamePageExitGeometry(
    previous: IDocumentSkeletonPage,
    current: IDocumentSkeletonPage
): boolean {
    const scalarKeys = [
        'sectionId',
        'pageWidth',
        'pageHeight',
        'pageOrient',
        'marginLeft',
        'marginRight',
        'marginTop',
        'marginBottom',
        'pageNumber',
        'pageNumberStart',
        'pageNumberFormat',
    ] as const;
    if (scalarKeys.some((key) => previous[key] !== current[key])) {
        return false;
    }

    return true;
}

function hasReusablePageDrawings(
    previous: IDocumentSkeletonPage,
    current: IDocumentSkeletonPage,
    invalidation: IDocumentLayoutInvalidation
): boolean {
    if (previous.skeDrawings.size === 0 && current.skeDrawings.size === 0) {
        return true;
    }
    // Offset-preserving styling must not invalidate hundreds of image-rich pages.
    // Keep offset-changing edits and wrapping floats on the existing layout path:
    // their continuation state is not captured by a page-boundary checkpoint.
    if (
        invalidation.oldEnd !== invalidation.newEnd ||
        previous.st !== current.st ||
        previous.skeDrawings.size !== current.skeDrawings.size
    ) {
        return false;
    }
    const geometryKeys = [
        'aLeft',
        'aTop',
        'width',
        'height',
        'angle',
        'columnLeft',
        'isPageBreak',
        'lineTop',
        'lineHeight',
        'blockAnchorTop',
    ] as const;
    for (const [drawingId, drawing] of previous.skeDrawings) {
        const next = current.skeDrawings.get(drawingId);
        const layoutType = drawing.drawingOrigin.layoutType;
        if (
            next == null ||
            (layoutType !== PositionedObjectLayoutType.INLINE && layoutType !== PositionedObjectLayoutType.WRAP_NONE) ||
            next.drawingOrigin.layoutType !== layoutType ||
            geometryKeys.some((key) => drawing[key] !== next[key])
        ) {
            return false;
        }
    }
    return true;
}

function hasReusablePaginatedTailBoundary(
    previousPage: IDocumentSkeletonPage,
    currentPage: IDocumentSkeletonPage,
    invalidation: IDocumentLayoutInvalidation,
    allowMetadataOnlyStructuralTailReuse: boolean
): boolean {
    if (previousPage.notes?.length || currentPage.notes?.length) {
        return false;
    }
    const mutationDelta = invalidation.newEnd - invalidation.oldEnd;
    const hasStructuralContainers = previousPage.skeTables.size > 0 ||
        previousPage.skeColumnGroups.size > 0 ||
        currentPage.skeTables.size > 0 ||
        currentPage.skeColumnGroups.size > 0;

    return invalidation.oldEnd <= previousPage.ed &&
        (!hasStructuralContainers || (
            allowMetadataOnlyStructuralTailReuse &&
            mutationDelta === 0 &&
            previousPage.st === currentPage.st
        )) &&
        hasReusablePageDrawings(previousPage, currentPage, invalidation) &&
        hasSamePageExitGeometry(previousPage, currentPage) &&
        invalidation.newEnd <= currentPage.ed &&
        currentPage.ed === previousPage.ed + mutationDelta;
}

function removeDupPages(ctx: ILayoutContext) {
    const hash = new Set();

    ctx.skeleton.pages = ctx.skeleton.pages.filter((page) => {
        const hasPage = hash.has(page);
        hash.add(page);

        return !hasPage;
    });
}

function getContinuousSectionPageGeometry(source: IDocumentSkeletonPage, target: IDocumentSkeletonPage): IDocumentSectionPageGeometry | undefined {
    const { pageWidth, pageHeight, pageOrient, originMarginTop, originMarginBottom, marginLeft, marginRight, marginTop, marginBottom } = source;
    const geometry = { pageWidth, pageHeight, pageOrient, originMarginTop, originMarginBottom, marginLeft, marginRight, marginTop, marginBottom };
    const keys = Object.keys(geometry) as Array<keyof IDocumentSectionPageGeometry>;
    return keys.some((key) => geometry[key] !== target[key]) ? geometry : undefined;
}

function mergeContinuousDuplicatePages(pages: IDocumentSkeletonPage[], mergeAll = false) {
    for (let index = 1; index < pages.length;) {
        const previousPage = pages[index - 1];
        const page = pages[index];

        if (!mergeAll && (previousPage.pageNumber !== page.pageNumber || previousPage.sectionId !== page.sectionId)) {
            index++;
            continue;
        }

        const topOffset = previousPage.height;
        const sourceGeometry = mergeAll ? getContinuousSectionPageGeometry(page, previousPage) : undefined;

        for (const section of page.sections) {
            if (sourceGeometry) {
                section.sourcePageGeometry ??= sourceGeometry;
            }
            section.top += topOffset;
            section.parent = previousPage;
            previousPage.sections.push(section);
        }

        page.skeDrawings?.forEach((drawing, drawingId) => {
            drawing.aTop += topOffset;
            if (drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_POLYGON && drawing.drawingOrigin.lineTo != null) {
                // The authored vertices stay in fragment coordinates after the drawing box moves.
                drawing.wrapPolygonTopOffset = (drawing.wrapPolygonTopOffset ?? 0) + topOffset;
            }
            previousPage.skeDrawings.set(drawingId, drawing);
        });

        page.skeTables?.forEach((table, tableId) => {
            table.top += topOffset;
            table.parent = previousPage;
            previousPage.skeTables.set(tableId, table);
        });

        page.skeColumnGroups?.forEach((columnGroup, columnGroupId) => {
            columnGroup.top += topOffset;
            columnGroup.parent = previousPage;
            previousPage.skeColumnGroups.set(columnGroupId, columnGroup);
        });

        previousPage.height += page.height;
        previousPage.width = Math.max(previousPage.width, page.width);
        previousPage.ed = Math.max(previousPage.ed, page.ed);
        pages.splice(index, 1);
    }
}

interface IDistance {
    coordInPage: boolean;
    distance: number;
    nestLevel: number;
}

interface INearestCache {
    nearestNodeList: INodeInfo[];
    nearestNodeDistanceList: IDistance[];
}

export interface IFindNodeRestrictions {
    strict: boolean;
    segmentId: string;
    segmentPage: number;
}

function getPagePath(page: IDocumentSkeletonPage) {
    const path: (string | number)[] = [];
    let segmentId = page.segmentId;

    let skeNode: any = page;
    let parent: any = skeNode.parent;
    while (parent) {
        segmentId = parent.segmentId || segmentId;
        if (parent.page === skeNode && parent.noteId && parent.parent?.notes) {
            const index = parent.parent.notes.indexOf(parent);
            if (index !== -1) {
                path.unshift('notes', index, 'page');
            }
            skeNode = parent.parent;
            parent = skeNode.parent;
            continue;
        }
        if (parent.page === skeNode && parent.parent?.columns) {
            const index = parent.parent.columns.indexOf(parent);

            if (index !== -1) {
                path.unshift('columns', index, 'page');
            }

            skeNode = parent.parent;
            parent = skeNode?.parent;
            continue;
        }

        if (parent.pages) {
            const index = parent.pages.indexOf(skeNode);

            if (index !== -1) {
                path.unshift('pages', index);
            }
        } else if (parent.cells) {
            const index = parent.cells.indexOf(skeNode);

            if (index !== -1) {
                path.unshift('cells', index);
            }
        } else if (parent.rows) {
            const index = parent.rows.indexOf(skeNode);

            if (index !== -1) {
                path.unshift('rows', index);
            }
        } else if (parent.skeTables && parent.skeTables.has(skeNode.tableId)) {
            path.unshift('skeTables', skeNode.tableId);
        } else if (parent.skeColumnGroups && parent.skeColumnGroups.has(skeNode.columnGroupId)) {
            path.unshift('skeColumnGroups', skeNode.columnGroupId);
        }

        skeNode = parent;
        parent = parent?.parent;
    }

    return { path, segmentId };
}

function getBoundaryGlyphInPage(page: IDocumentSkeletonPage, useLast: boolean) {
    const sections = useLast ? [...page.sections].reverse() : page.sections;

    for (const section of sections) {
        const columns = useLast ? [...section.columns].reverse() : section.columns;
        for (const column of columns) {
            const lines = useLast ? [...column.lines].reverse() : column.lines;
            for (const line of lines) {
                const divides = useLast ? [...line.divides].reverse() : line.divides;
                for (const divide of divides) {
                    const glyphGroup = useLast ? [...divide.glyphGroup].reverse() : divide.glyphGroup;
                    const glyph = glyphGroup.find((item) => item.content?.length);

                    if (glyph) {
                        return {
                            section,
                            column,
                            line,
                            divide,
                            glyph,
                        };
                    }
                }
            }
        }
    }
}

function isHitTestAddressableGlyph(glyph: IDocumentSkeletonGlyph): boolean {
    return Boolean(glyph.content?.length) ||
        (glyph.streamType === DataStreamTreeTokenType.PARAGRAPH && glyph.count > 0);
}

function resolveUnclippedColumnHitBounds(column: IDocumentSkeletonColumnGroupColumn) {
    const bounds = { left: 0, top: 0, right: column.width, bottom: column.height };
    const page = column.page;
    for (const section of page.sections) {
        for (const nestedColumn of section.columns) {
            for (const line of nestedColumn.lines) {
                if (line.type === LineType.BLOCK) {
                    continue;
                }
                const top = page.marginTop + section.top + line.top;
                bounds.top = Math.min(bounds.top, top);
                bounds.bottom = Math.max(bounds.bottom, top + line.lineHeight);
                for (const divide of line.divides) {
                    const left = page.marginLeft + nestedColumn.left + (divide.left ?? 0) + (divide.paddingLeft ?? 0);
                    for (const glyph of divide.glyphGroup) {
                        if (!isHitTestAddressableGlyph(glyph)) {
                            continue;
                        }
                        bounds.left = Math.min(bounds.left, left + glyph.left);
                        bounds.right = Math.max(bounds.right, left + glyph.left + glyph.width);
                    }
                }
            }
        }
    }
    return bounds;
}

function getFirstBodyFlowCharIndex(page: IDocumentSkeletonPage): number {
    for (const section of page.sections) {
        for (const column of section.columns) {
            for (const line of column.lines) {
                for (const divide of line.divides) {
                    let charIndex = divide.st;
                    for (const glyph of divide.glyphGroup) {
                        if (isHitTestAddressableGlyph(glyph)) {
                            return charIndex;
                        }
                        charIndex += glyph.count;
                    }
                }
            }
        }
    }

    // A pure table-continuation page has no top-level body glyph. Its aggregate
    // start remains the correct signal that the spanning table must be rebuilt.
    return page.st;
}

function getLastBodyFlowCharIndex(page: IDocumentSkeletonPage): number {
    for (const section of [...page.sections].reverse()) {
        for (const column of [...section.columns].reverse()) {
            for (const line of [...column.lines].reverse()) {
                for (const divide of [...line.divides].reverse()) {
                    let charIndex = divide.st;
                    let lastAddressableIndex: number | null = null;
                    for (const glyph of divide.glyphGroup) {
                        if (isHitTestAddressableGlyph(glyph)) {
                            lastAddressableIndex = charIndex + Math.max(1, glyph.count) - 1;
                        }
                        charIndex += glyph.count;
                    }
                    if (lastAddressableIndex != null) {
                        return lastAddressableIndex;
                    }
                }
            }
        }
    }

    return page.ed;
}

function serializePaginatedContinuationCheckpoint(page: IDocumentSkeletonPagePatch): string {
    return JSON.stringify({
        st: page.st,
        ed: page.ed,
        sectionId: page.sectionId,
        headerId: page.headerId,
        footerId: page.footerId,
        headerLayoutKey: page.headerLayoutKey,
        footerLayoutKey: page.footerLayoutKey,
        pageWidth: page.pageWidth,
        pageHeight: page.pageHeight,
        pageOrient: page.pageOrient,
        marginLeft: page.marginLeft,
        marginRight: page.marginRight,
        marginTop: page.marginTop,
        marginBottom: page.marginBottom,
        pageNumber: page.pageNumber,
        pageNumberStart: page.pageNumberStart,
        pageNumberFormat: page.pageNumberFormat,
        breakType: page.breakType,
        segmentId: page.segmentId,
        type: page.type,
        // Main owns the complete protected-page geometry. Internal line wraps do
        // not participate in the merge checkpoint because Worker pages after the
        // protected range are complete, self-contained page publications. The
        // checkpoint only needs to prove that the next page starts at the same
        // logical offset and with the same paginated section configuration.
        notes: page.notes?.map((note) => ({
            noteId: note.noteId,
            referenceIndex: note.referenceIndex,
            continued: note.continued,
            page: serializePaginatedContinuationCheckpoint(note.page),
        })),
        tables: page.skeTables.map(([tableId, table]) => ({
            tableId,
            st: table.st,
            ed: table.ed,
            rows: table.rows.map((row) => ({
                index: row.index,
                st: row.st,
                ed: row.ed,
                isRepeatRow: row.isRepeatRow,
                cells: row.cells.map((cell) => ({ st: cell.st, ed: cell.ed })),
            })),
        })),
        columnGroups: page.skeColumnGroups.map(([columnGroupId, group]) => ({
            columnGroupId,
            st: group.st,
            ed: group.ed,
            columns: group.columns.map((column) => ({
                columnId: column.columnId,
                st: column.st,
                ed: column.ed,
                pageSt: column.page.st,
                pageEd: column.page.ed,
            })),
        })),
    });
}

function resolveMostSpecificPageByCharIndex(page: IDocumentSkeletonPage, charIndex: number): IDocumentSkeletonPage {
    for (const table of page.skeTables?.values() ?? []) {
        for (const row of table.rows) {
            for (const cell of row.cells) {
                if (cell.isMergedCellCovered) {
                    continue;
                }

                const { st, ed } = cell;

                if (charIndex >= st && charIndex <= ed) {
                    return resolveMostSpecificPageByCharIndex(cell, charIndex);
                }
            }
        }
    }

    for (const columnGroup of page.skeColumnGroups?.values() ?? []) {
        for (const column of columnGroup.columns) {
            const { st, ed } = column;

            if (charIndex >= st && charIndex <= ed) {
                return resolveMostSpecificPageByCharIndex(column.page, charIndex);
            }
        }
    }

    return page;
}

function hasRenderedNodeAtCharIndex(page: IDocumentSkeletonPage, charIndex: number): boolean {
    if (page.isMaterializationPlaceholder && page.characterIndex) {
        return hasIndexedPageCharacter(page.characterIndex, charIndex - page.st);
    }
    const specificPage = resolveMostSpecificPageByCharIndex(page, charIndex);

    for (const section of specificPage.sections) {
        for (const column of section.columns) {
            for (const line of column.lines) {
                for (const divide of line.divides) {
                    if (charIndex >= divide.st && charIndex <= divide.ed) {
                        return true;
                    }
                }
            }
        }
    }

    return false;
}

function hydrateDrawingAnchors(
    publication: IDocumentLayoutDrawingAnchorPublication
): Map<string, Map<number, IDocumentSkeletonDrawingAnchor>> {
    return new Map(publication.map(([segmentId, anchors]) => [
        segmentId,
        new Map(anchors.map(([paragraphIndex, anchor]) => [
            paragraphIndex,
            {
                ...anchor,
                // Line objects are active-layout scratch references. They are rebuilt
                // by createAndUpdateBlockAnchor when the next layout starts and must
                // not force a full-document scan on the presentation thread.
                elements: [],
            },
        ])),
    ]));
}

function getSegmentPageFromRelativePath(
    skeletonData: IDocumentSkeletonCached,
    segmentPageIndex: number,
    path: (string | number)[],
    segmentId?: string
): Nullable<IDocumentSkeletonPage> {
    const rootPage = skeletonData.pages[segmentPageIndex];
    if (rootPage == null) {
        return null;
    }

    const { headerId, footerId, pageWidth } = rootPage;
    const segmentPages = [
        headerId == null || (segmentId != null && segmentId !== headerId) ? null : skeletonData.skeHeaders.get(headerId)?.get(rootPage.headerLayoutKey ?? pageWidth),
        footerId == null || (segmentId != null && segmentId !== footerId) ? null : skeletonData.skeFooters.get(footerId)?.get(rootPage.footerLayoutKey ?? pageWidth),
    ];

    for (const segmentPage of segmentPages) {
        if (segmentPage == null) {
            continue;
        }

        const page = getPageFromPath({
            ...skeletonData,
            pages: [segmentPage],
        }, ['pages', 0, ...path]);

        if (page != null) {
            return page;
        }
    }

    return null;
}

export class DocumentSkeleton extends Skeleton {
    private _referenceLayoutSnapshot?: IDocumentData;
    private _referenceSourceCheckpoint?: IDocumentSkeletonCached;
    private _referenceProjectedCheckpoint?: { document: IDocumentData; skeleton: IDocumentSkeletonCached; undo: Array<() => void>; fields?: PageFieldInputs };
    private _fieldInputs?: PageFieldInputs;
    private _calculatedDataModel?: DocumentDataModel;
    private _calculatedMutationRevision?: number;
    private _dirty$ = new Subject<boolean>();
    readonly dirty$ = this._dirty$.asObservable();

    private _layoutProgress$ = new Subject<IDocumentLayoutProgress>();
    readonly layoutProgress$ = this._layoutProgress$.asObservable();

    private readonly _layoutPageMaterialized$ = new Subject<void>();
    readonly layoutPageMaterialized$ = this._layoutPageMaterialized$.asObservable();

    private _skeletonData: Nullable<IDocumentSkeletonCached>;

    private _findLiquid: Liquid = new Liquid();

    // Use for hyphenation.
    private _hyphen = Hyphen.getInstance();

    private _languageDetector = LanguageDetector.getInstance();

    private _initialWidth = 0;

    private _paginationMetrics: Nullable<IDocumentPaginationMetrics> = null;

    private _completedPageCount: number | undefined;
    private _lastCompleteSkeletonData: Nullable<IDocumentSkeletonCached> = null;
    private _completedHeadingCollapseSignature = '[]';
    private _publishedHeadingCollapseSignature = '[]';

    private _pendingInvalidationAnchor: Nullable<number> = null;

    private _layoutGeneration = 0;

    private _activeLayout: Nullable<IIncrementalLayoutState> = null;

    private _externalLayoutProgress: Nullable<IDocumentLayoutProgress> = null;

    private _externalProtectedPages: Nullable<{
        range: IDocumentLayoutProtectedPageRange;
        pages: Map<number, {
            page: IDocumentSkeletonPage;
            checkpoint: string;
        }>;
        divergenceStartPageIndex: number | null;
        pendingPages: Map<number, IDocumentSkeletonPage>;
        publishedPageIndexes: Set<number>;
    }> = null;

    private _externalContinuousTablePatches?: WeakMap<IDocumentSkeletonTable, IDocumentSkeletonTablePatch>;

    private _appliedPaginatedLayout?: { version: string; pages: IDocumentSkeletonPagePatch[] };
    private _paginatedDraft?: { generation: number; pages: IDocumentSkeletonPagePatch[]; revisions: Map<number, number> };
    private _appliedContinuousWorkerLayout: { version: string; skeleton: IDocumentSkeletonCached } | null = null;
    private _externalProtectedContinuousLayout: Nullable<{
        range: Extract<IDocumentLayoutProtectedRange, { mode: 'continuous' }>;
        drawingAnchorOffsets: ReadonlyMap<string, number | undefined>;
        workerLayout?: IProtectedContinuousWorkerLayout;
    }> = null;

    private _topLevelBlockSections: DataStreamTreeNode[] | null = null;

    private _topLevelBlocks: ITopLevelBlockEntry[] = [];

    private readonly _isolateIncrementalPublications: boolean;

    private readonly _batchContinuousPublications: boolean;

    private readonly _continuousBreaks = new WeakMap<IDocumentSkeletonCached, IContinuousBreakCheckpoint[]>();
    private _continuousViewportState?: IIncrementalLayoutState;
    private _continuousPreview?: {
        source: IDocumentSkeletonCached;
        start: number;
        page: IDocumentSkeletonPage;
        section: IDocumentSkeletonSection;
        column: IDocumentSkeletonColumn;
        prefixLines: IDocumentSkeletonLine[];
        tables: IDocumentSkeletonPage['skeTables'];
        drawings: IDocumentSkeletonPage['skeDrawings'];
    };

    private readonly _continuousBodyText = new WeakMap<IDocumentSkeletonCached, string>();

    private readonly _onContinuousLayoutInvalidated?: (offset: number) => void;

    private _modernPageWidth: number | undefined;

    private _modernHorizontalMargin: number | undefined;

    private readonly _lineGap: number;

    constructor(
        private _docViewModel: DocumentViewModel,
        localeService: LocaleService,
        options: IDocumentSkeletonOptions = {}
    ) {
        super(localeService);
        this._isolateIncrementalPublications = options.isolateIncrementalPublications !== false;
        this._batchContinuousPublications = options.batchContinuousPublications === true;
        this._onContinuousLayoutInvalidated = options.onContinuousLayoutInvalidated;
        this._lineGap = options.lineGap ?? 0;
    }

    static create(
        docViewModel: DocumentViewModel,
        localeService: LocaleService,
        options?: IDocumentSkeletonOptions
    ) {
        return new DocumentSkeleton(docViewModel, localeService, options);
    }

    override dispose(): void {
        this.cancelIncrementalLayout();
        super.dispose();
        this._layoutProgress$.complete();
        this._layoutPageMaterialized$.complete();
        this._skeletonData = null;
        this._continuousPreview = undefined;
        this._continuousViewportState = undefined;
        this._referenceSourceCheckpoint = undefined;
        this._referenceProjectedCheckpoint = undefined;
        this._fieldInputs = undefined;
        this._referenceLayoutSnapshot = undefined;
        this._lastCompleteSkeletonData = null;
        this._appliedContinuousWorkerLayout = null;
        this._appliedPaginatedLayout = undefined;
        this._paginatedDraft = undefined;
        this._completedPageCount = undefined;
        this._pendingInvalidationAnchor = null;
        this._externalLayoutProgress = null;
        this._externalProtectedPages = null;
        this._externalProtectedContinuousLayout = null;
        this._externalContinuousTablePatches = undefined;
        this._topLevelBlockSections = null;
        this._topLevelBlocks = [];
        this._docViewModel.dispose();
        this._initialWidth = 0;
    }

    getViewModel() {
        return this._docViewModel;
    }

    /**
     * Layout the document.
     * PS: This method has significant impact on performance.
     */
    calculate(bounds?: IViewportInfo) {
        const dataModel = this.getViewModel().getDataModel();
        const mutationRevision = dataModel.getMutationRevision();
        if (!this.dirty && this._calculatedDataModel === dataModel && this._calculatedMutationRevision === mutationRevision) {
            return;
        }

        this.cancelIncrementalLayout();
        this._externalLayoutProgress = null;
        this._externalProtectedPages = null;
        this._externalProtectedContinuousLayout = null;
        this._externalContinuousTablePatches = undefined;
        let ctx = this._prepareLayoutContext();
        while (true) {
            this._skeletonData = this._createSkeleton(ctx, bounds);
            const retry = this._prepareFieldCountRetry(ctx);
            if (retry == null) {
                break;
            }
            ctx = retry;
        }
        if (this._skeletonData) {
            this._skeletonData = this._projectReferenceLayout(this._skeletonData);
        }
        this._lastCompleteSkeletonData = this._skeletonData;
        this._completedHeadingCollapseSignature = this._getHeadingCollapseSignature();
        this._publishedHeadingCollapseSignature = this._completedHeadingCollapseSignature;
        this._completedPageCount = this._skeletonData?.pages.length;
        this._pendingInvalidationAnchor = null;
        this._paginationMetrics = ctx.paginationMetrics ?? null;
        this._calculatedDataModel = dataModel;
        this._calculatedMutationRevision = mutationRevision;
        this.makeDirty(false);
        this._dirty$.next(true);
    }

    /** The renderer may read transient field resources without changing the editable model. */
    getLayoutSnapshot(): IDocumentData {
        return this._referenceLayoutSnapshot ?? this.getViewModel().getSnapshot();
    }

    private _projectReferenceLayout(skeleton: IDocumentSkeletonCached): IDocumentSkeletonCached {
        // Synchronous calculation replaces both coordinate spaces in one call.
        this._referenceSourceCheckpoint = undefined;
        this._referenceProjectedCheckpoint = undefined;
        this._fieldInputs = undefined;
        this._referenceLayoutSnapshot = undefined;
        const source = this.getViewModel();
        const model = source.getDataModel();
        const resolver = hasDocumentReferenceLayout(model) ? getDocumentReferenceLayoutResolver(model) : undefined;
        if (!resolver) {
            return skeleton;
        }
        const original = source.getSnapshot();
        const projection = projectDocumentReferenceLayout(original, skeleton, resolver, (document) => {
            const projected = this._createReferenceSkeleton(document);
            try {
                projected.skeleton.calculate();
                return projected.skeleton.getSkeletonData()!;
            } finally {
                projected.dispose();
            }
        });
        this._referenceLayoutSnapshot = projection?.document;
        return projection?.skeleton ?? skeleton;
    }

    private _createReferenceSkeleton(document: IDocumentData) {
        const source = this.getViewModel();
        const headerFooterResolver = getDocumentHeaderFooterReferenceResolver(source.getDataModel());
        const projectedModel = new DocumentDataModel(document);
        const view = new DocumentViewModel(projectedModel);
        const interceptions = new DisposableCollection();
        const inheritInterceptors = (originalView: DocumentViewModel, projectedView: DocumentViewModel): void => {
            const originalBody = originalView.getBody();
            const projectedBody = projectedView.getBody();
            const offsets = originalBody && projectedBody && getHeaderFooterReferenceOffsetMap(originalBody, projectedBody);
            if (!offsets) {
                return;
            }
            interceptions.add(projectedView.registerCustomRangeInterceptor({
                getCustomRange: (index) => {
                    const range = projectedView.getCustomRangeRaw(index);
                    const inherited = originalView.getCustomRange(offsets[index]);
                    return range && inherited?.rangeId === range.rangeId ? { ...inherited, ...range } : range;
                },
                getCustomDecoration: (index) => {
                    const decoration = projectedView.getCustomDecorationRaw(index);
                    const inherited = originalView.getCustomDecoration(offsets[index]);
                    return decoration ? { ...inherited, ...decoration } : decoration;
                },
            }));
        };
        inheritInterceptors(source, view);
        const sourceStories = [source.getHeaderFooterTreeMap().headerTreeMap, source.getHeaderFooterTreeMap().footerTreeMap, source.getNoteTreeMap()];
        const projectedStories = [view.getHeaderFooterTreeMap().headerTreeMap, view.getHeaderFooterTreeMap().footerTreeMap, view.getNoteTreeMap()];
        for (let index = 0; index < projectedStories.length; index++) {
            for (const [segmentId, projectedView] of projectedStories[index]) {
                const originalView = sourceStories[index].get(segmentId);
                if (originalView) {
                    inheritInterceptors(originalView, projectedView);
                }
            }
        }
        const registration = headerFooterResolver && registerDocumentHeaderFooterReferenceResolver(projectedModel, headerFooterResolver);
        const projectedSkeleton = DocumentSkeleton.create(view, this._localeService, { lineGap: this._lineGap, isolateIncrementalPublications: false });
        return {
            skeleton: projectedSkeleton,
            dispose: () => {
                registration?.dispose();
                interceptions.dispose();
                projectedSkeleton.dispose();
                projectedModel.dispose();
            },
        };
    }

    private* _paginateReferenceLayout(state: IIncrementalLayoutState): Generator<void, void, void> {
        const model = state.ctx.viewModel.getDataModel();
        const source = state.ctx.viewModel.getSnapshot();
        const undo: Array<() => void> | undefined = state.retainReferenceCheckpoint ? [] : undefined;
        let fields: PageFieldInputs | undefined;
        const passes = referenceLayoutPasses(source, state.ctx.skeleton, getDocumentReferenceLayoutResolver(model)!, undo);
        let pass = passes.next();
        let checkpoint = state.paginationRevision === 0 ? this._referenceProjectedCheckpoint : undefined;
        this._referenceProjectedCheckpoint = undefined;
        let firstProjection = true;
        while (!pass.done) {
            const document = pass.value;
            const projected = this._createReferenceSkeleton(document);
            try {
                const offsets = checkpoint && source.body && document.body && state.priorityAnchor != null
                    ? getHeaderFooterReferenceOffsetMap(document.body, source.body)
                    : undefined;
                const anchor = offsets && state.priorityAnchor != null ? offsets[state.priorityAnchor] : undefined;
                let invalidation = checkpoint && anchor != null
                    ? getReferenceLayoutInvalidation(checkpoint.document, document, anchor)
                    : undefined;
                if (checkpoint && invalidation) {
                    // The transport released the last display. Undo only the numeric
                    // coordinates rewritten during publication before resuming its flow.
                    for (let i = checkpoint.undo.length - 1; i >= 0; i--) checkpoint.undo[i]();
                    projected.skeleton._lastCompleteSkeletonData = checkpoint.skeleton;
                }
                if (firstProjection && state.reason === 'initial' && state.retainReferenceCheckpoint &&
                    !state.ctx.footnoteLayout && !state.ctx.headerFooterReferenceResolver) {
                    invalidation = getInitialReferenceLayoutInvalidation(source, document, !this.getViewModel().hasCustomRangeInterceptor());
                    if (invalidation) {
                        // Published fields are mapped back to editable offsets. Give the projection
                        // its own page graph so a later edit can still resume the source checkpoint.
                        const pages: IDocumentSkeletonPage[] = [];
                        for (const page of state.ctx.skeleton.pages) {
                            if (page.ed < invalidation.oldEnd) {
                                pages.push(page);
                            } else {
                                pages.push(clonePageFlowForPublish(page));
                                yield;
                            }
                        }
                        projected.skeleton._lastCompleteSkeletonData = { ...state.ctx.skeleton, pages };
                    }
                }
                firstProjection = false;
                projected.skeleton._fieldInputs = checkpoint && invalidation ? checkpoint.fields : this._fieldInputs;
                checkpoint = undefined;
                const generation = projected.skeleton.startIncrementalLayout(invalidation
                    ? { reason: 'edit', anchor: invalidation.oldStart, invalidation }
                    : { reason: 'initial', anchor: 0 });
                while (!projected.skeleton.stepIncrementalLayout(generation, 4, 8).complete) {
                    yield;
                }
                fields = projected.skeleton._fieldInputs;
                pass = passes.next(projected.skeleton.getSkeletonData()!);
            } finally {
                projected.dispose();
            }
        }
        const projection = pass.value;
        if (undo && projection) {
            this._referenceSourceCheckpoint = state.ctx.skeleton;
            this._referenceProjectedCheckpoint = { ...projection, undo, fields };
        }
        this._referenceLayoutSnapshot = projection?.document;
        if (projection) {
            state.ctx.skeleton = projection.skeleton;
            state.finalizedPageCount = projection.skeleton.pages.length;
            state.paginationRevision++;
            // All pages are now canonical. The transport drains them in bounded batches.
            state.lastPublishedPageCount = projection.skeleton.pages.length;
        }
        setPageParent(state.ctx.skeleton.pages, state.ctx.skeleton);
        state.stableLaidOutThrough = state.laidOutThrough;
        state.complete = true;
    }

    private _getHeadingCollapseSignature(): string {
        return JSON.stringify(this.getViewModel().getHeadingSections()
            .filter((heading) => heading.collapsed)
            .map((heading) => [heading.paragraphId, heading.startOffset, heading.endOffset]));
    }

    startIncrementalLayout(options?: {
        reason?: DocumentLayoutReason;
        anchor?: number;
        priorityAnchor?: number;
        invalidation?: IDocumentLayoutInvalidation;
        modernPageWidth?: number;
        modernHorizontalMargin?: number;
        bounds?: IViewportInfo;
        /** The transport already published the completed projection to its display owner. */
        releaseProjectedBaseline?: boolean;
        /** Keep the current Modern viewport until a visibility change fills its replacement. */
        foregroundEndOffset?: number;
        minimumPublicationHeight?: number;
        reuseUnaffectedTail?: boolean;
        /** The caller proved this edit only changes offset-preserving render metadata. */
        allowMetadataOnlyStructuralTailReuse?: boolean;
        preserveInteractionWindow?: boolean;
        /** Cooperative schedulers wait for code-split dictionaries before publishing. */
        waitForHyphenationPatterns?: boolean;
    }): number {
        // A fold changes the visibility of the suffix even when the heading's own geometry is unchanged.
        const headingCollapseSignature = this._getHeadingCollapseSignature();
        const headingVisibilityChanged = headingCollapseSignature !== this._completedHeadingCollapseSignature ||
            headingCollapseSignature !== this._publishedHeadingCollapseSignature;
        const canResumeSource = options?.releaseProjectedBaseline && this._referenceSourceCheckpoint != null &&
            options.reason === 'edit' && options.anchor != null && !headingVisibilityChanged;
        const change = options?.invalidation;
        const previewProjectedEdit = this._referenceLayoutSnapshot != null && options?.reason === 'edit' &&
            options.reuseUnaffectedTail === false && !options.releaseProjectedBaseline && !options.preserveInteractionWindow &&
            change != null && (change.newEnd > change.oldStart || change.oldEnd > change.oldStart) && !headingVisibilityChanged;
        const layoutOptions = headingVisibilityChanged || (this._referenceLayoutSnapshot != null && !canResumeSource && !previewProjectedEdit && !options?.preserveInteractionWindow)
            ? { ...options, anchor: 0, priorityAnchor: options?.priorityAnchor ?? options?.anchor ?? 0, invalidation: undefined, reuseUnaffectedTail: false, preserveInteractionWindow: false }
            : options;
        if (options?.releaseProjectedBaseline && this._referenceLayoutSnapshot) {
            // Main owns the displayed projection. Resume the editable stream from a
            // checkpoint measured before field substitution, in its own coordinates.
            this._lastCompleteSkeletonData = canResumeSource ? this._referenceSourceCheckpoint! : null;
            this._skeletonData = this._lastCompleteSkeletonData;
            this._referenceLayoutSnapshot = undefined;
        }
        if (!canResumeSource) {
            this._referenceProjectedCheckpoint = undefined;
            this._referenceSourceCheckpoint = undefined;
        }
        this._continuousViewportState = undefined;
        this._modernPageWidth = layoutOptions?.modernPageWidth;
        this._modernHorizontalMargin = layoutOptions?.modernHorizontalMargin;
        this.cancelIncrementalLayout();
        this._externalLayoutProgress = null;
        this._externalProtectedPages = null;
        this._externalProtectedContinuousLayout = null;
        this._externalContinuousTablePatches = undefined;

        const generation = ++this._layoutGeneration;
        const reason = layoutOptions?.reason ?? (layoutOptions?.anchor == null ? 'initial' : 'edit');
        const dataModel = this.getViewModel().getDataModel();
        const sections = this.getViewModel().getChildren();
        const topLevelBlocks = this._getTopLevelBlocks(sections);
        const mode: DocumentLayoutMode = dataModel.documentStyle.documentFlavor === DocumentFlavor.MODERN
            ? 'continuous'
            : 'paginated';
        const priorityAnchor = layoutOptions?.priorityAnchor ?? layoutOptions?.anchor;
        const hasPublishedCheckpoint = this._skeletonData != null || this._lastCompleteSkeletonData != null;
        const previousSkeleton = this._lastCompleteSkeletonData ?? this._skeletonData;
        const invalidation = layoutOptions?.invalidation;
        const layoutAnchor = layoutOptions?.anchor;
        const invalidationAnchor = layoutAnchor == null
            ? this._pendingInvalidationAnchor ?? undefined
            : Math.min(layoutAnchor, this._pendingInvalidationAnchor ?? layoutAnchor);
        const mutationDelta = invalidation == null ? 0 : invalidation.newEnd - invalidation.oldEnd;
        const priorityPageAnchor = priorityAnchor == null
            ? invalidationAnchor
            : mapCurrentOffsetToPrevious(priorityAnchor, invalidation);
        // A foreground edit is relative to the most recently displayed page. Repeated
        // typing can extend that page beyond its boundary in the last complete layout.
        const prioritySkeleton = mode === 'paginated' && invalidation != null && layoutOptions?.reuseUnaffectedTail === false
            ? this._skeletonData ?? previousSkeleton
            : previousSkeleton;
        let priorityPageIndex = priorityPageAnchor == null || prioritySkeleton == null
            ? -1
            : this._findBodyPageIndex(prioritySkeleton.pages, priorityPageAnchor);
        let previousPriorityPage = prioritySkeleton?.pages[priorityPageIndex];
        if (priorityPageIndex < 0 && priorityPageAnchor != null && previousSkeleton && previousSkeleton !== prioritySkeleton) {
            // The foreground window can still contain placeholders outside the current page.
            priorityPageIndex = this._findBodyPageIndex(previousSkeleton.pages, priorityPageAnchor);
            previousPriorityPage = previousSkeleton.pages[priorityPageIndex];
        }
        const previousPriorityPageEnd = previousPriorityPage == null
            ? null
            : getLastBodyFlowCharIndex(previousPriorityPage);
        const priorityPageEnd = previousPriorityPageEnd == null
            ? null
            : previousPriorityPageEnd + (
                invalidation != null && invalidation.oldStart <= previousPriorityPageEnd
                    ? mutationDelta
                    : 0
            );
        const incrementalStart = this._prepareIncrementalLayoutStart(
            invalidationAnchor,
            mode,
            invalidation,
            layoutOptions?.preserveInteractionWindow === true,
            layoutOptions?.reuseUnaffectedTail === false,
            previewProjectedEdit,
            layoutOptions?.foregroundEndOffset
        );
        // The first-open anchor only prioritizes the initial viewport; it does not
        // represent mutated content. Carry invalidation across generations only
        // after a publishable checkpoint already exists.
        const previousPage = previousSkeleton?.pages[0];
        const continuousTextBase = this._batchContinuousPublications && mode === 'continuous' && reason === 'edit' &&
            this._pendingInvalidationAnchor == null && previousSkeleton === this._lastCompleteSkeletonData &&
            previousSkeleton && previousPage && previousSkeleton.pages.length === 1 && !incrementalStart.ctx.noteReferences?.size &&
            isLocalTextReplacement(this._continuousBodyText.get(previousSkeleton), dataModel.getBody()?.dataStream, invalidation) &&
            !previousPage.skeColumnGroups.size && hasCompatiblePageGeometry(previousPage, prepareSectionBreakConfig(incrementalStart.ctx, 0)) &&
            [...previousPage.skeDrawings.values()].every(({ drawingOrigin }) => drawingOrigin.layoutType === PositionedObjectLayoutType.INLINE ||
                drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_NONE)
            ? { skeleton: previousSkeleton, wrapTables: [...previousPage.skeTables.values()]
                .filter((table) => table.tableSource.textWrap === TableTextWrapType.WRAP)
                .map(getTableWrapBounds) }
            : undefined;
        if (!incrementalStart.continuousInteraction) {
            this._continuousPreview = undefined;
        }
        this._pendingInvalidationAnchor = hasPublishedCheckpoint ? invalidationAnchor ?? null : null;

        this._activeLayout = {
            generation,
            reason,
            mode,
            retainReferenceCheckpoint: options?.releaseProjectedBaseline === true,
            publicationBaseSkeleton: previousSkeleton,
            continuousTextBase,
            continuousInteraction: incrementalStart.continuousInteraction,
            ctx: incrementalStart.ctx,
            sectionIndex: incrementalStart.sectionIndex,
            paragraphIndex: incrementalStart.paragraphIndex,
            sectionInitialized: incrementalStart.resumedSection != null,
            sectionBreakConfig: incrementalStart.resumedSection ?? null,
            layoutAnchor: incrementalStart.layoutAnchor,
            priorityAnchor: priorityAnchor ?? null,
            minimumPublicationHeight: mode === 'continuous' && this._skeletonData != null
                ? layoutOptions?.minimumPublicationHeight ?? 0
                : 0,
            priorityPageIndex,
            priorityPageEnd,
            interactionPageTail: incrementalStart.interactionPageTail,
            interactionPageComplete: false,
            interactionWindowComplete: false,
            interactionWindowResume: null,
            invalidation: invalidation ?? null,
            laidOutThrough: incrementalStart.laidOutThrough,
            stableLaidOutThrough: -1,
            complete: false,
            cancelled: false,
            processedBlockCount: incrementalStart.processedBlockCount,
            totalBlockCount: topLevelBlocks.length,
            startedAt: getLayoutNow(),
            maxBlockDuration: 0,
            pendingTableBuild: null,
            pendingSlicedTableBuild: null,
            pendingParagraphCheckpoint: null,
            stablePageCount: mode === 'continuous' ? 0 : Math.max(0, incrementalStart.ctx.skeleton.pages.length - 1),
            finalizedPageCount: Math.max(0, incrementalStart.ctx.skeleton.pages.length - 1),
            anchorPublished: false,
            continuousPublicationScheduler: mode === 'continuous' && this._batchContinuousPublications
                ? new ContinuousLayoutPublicationScheduler()
                : null,
            lastPublishedPageCount: incrementalStart.ctx.skeleton.pages.length > 0
                ? Math.max(0, incrementalStart.ctx.skeleton.pages.length - 1)
                : 0,
            lastPublishedBlockCount: incrementalStart.processedBlockCount,
            publicationRevision: 0,
            reuseUnaffectedTail: layoutOptions?.reuseUnaffectedTail !== false,
            paginationRevision: 0,
            allowMetadataOnlyStructuralTailReuse: layoutOptions?.allowMetadataOnlyStructuralTailReuse === true,
            reusedTail: false,
            tailConvergencePageCount: incrementalStart.ctx.skeleton.pages.length,
            dirtyRetries: new Map(),
            preparedHyphenationNodes: new WeakSet(),
            pendingHyphenation: null,
            hyphenationError: null,
            waitForHyphenationPatterns: layoutOptions?.waitForHyphenationPatterns === true,
        };

        return generation;
    }

    private _prepareIncrementalLayoutStart(
        anchor: number | undefined,
        mode: DocumentLayoutMode,
        invalidation?: IDocumentLayoutInvalidation,
        preserveInteractionWindow = false,
        reuseInteractionPagePrefix = false,
        previewProjectedEdit = false,
        foregroundEndOffset?: number
    ): {
        ctx: ILayoutContext;
        resumedSection?: ISectionBreakConfig;
        continuousInteraction?: IContinuousInteraction;
        sectionIndex: number;
        paragraphIndex: number;
        layoutAnchor: Nullable<number>;
        laidOutThrough: number;
        processedBlockCount: number;
        interactionPageTail: Nullable<IInteractionPageTail>;
    } {
        const ctx = this._prepareLayoutContext(anchor == null ? undefined : this._fieldInputs);
        // Canonical suffix recovery starts from the last complete skeleton. Main's
        // protected interaction page may instead advance from the preceding edit's
        // published page so each typing generation maps only one mutation delta.
        const previousSkeleton = this._lastCompleteSkeletonData ?? this._skeletonData;
        const interactionSkeleton = reuseInteractionPagePrefix
            ? this._skeletonData ?? previousSkeleton
            : previousSkeleton;
        const sections = this.getViewModel().getChildren();
        if (mode === 'continuous' && reuseInteractionPagePrefix && !preserveInteractionWindow &&
            anchor != null && invalidation && previousSkeleton && previousSkeleton === this._lastCompleteSkeletonData && foregroundEndOffset != null) {
            const resumed = this._resumeContinuousInteraction(ctx, previousSkeleton, anchor, invalidation, foregroundEndOffset);
            if (resumed) {
                return resumed;
            }
        }
        if (mode === 'continuous' && anchor != null && previousSkeleton && previousSkeleton === this._lastCompleteSkeletonData) {
            const resumed = this._resumeContinuousBreak(ctx, previousSkeleton, anchor);
            if (resumed) return resumed;
        }
        const continuousPrefix = mode === 'continuous'
            ? this._prepareContinuousPrefix(ctx, previousSkeleton, sections, anchor)
            : null;
        if (continuousPrefix != null) {
            return continuousPrefix;
        }

        const initial = {
            ctx,
            sectionIndex: 0,
            paragraphIndex: 0,
            layoutAnchor: null,
            laidOutThrough: -1,
            processedBlockCount: 0,
            interactionPageTail: null,
        };
        if (anchor == null || previousSkeleton == null || previousSkeleton.pages.length === 0) {
            return initial;
        }

        const blocks = this._getTopLevelBlocks(sections);
        const getBlockFlowStart = (block: (typeof blocks)[number]['block']) =>
            block.children.length === 1 && block.children[0].nodeType === DataStreamTreeNodeType.TABLE
                ? block.children[0].startIndex
                : block.startIndex;
        const blockContainsOffset = (block: (typeof blocks)[number]['block'], offset: number) =>
            (offset >= block.startIndex && offset <= block.endIndex) ||
            block.children.some((child) => offset >= child.startIndex && offset <= child.endIndex);
        const anchorBlockIndex = blocks.findIndex(({ block }) => blockContainsOffset(block, anchor));
        if (anchorBlockIndex < 0) {
            return initial;
        }

        const previousAnchor = mapCurrentOffsetToPrevious(anchor, invalidation);
        const anchorPageIndex = this._findBodyPageIndex(previousSkeleton.pages, previousAnchor);
        const hasEarlierOverlappingRange = anchorPageIndex > 0 && previousSkeleton.pages
            .slice(0, anchorPageIndex)
            .some((page) => previousAnchor >= page.st && previousAnchor <= page.ed);
        const anchorBlockOwnsTable = blocks[anchorBlockIndex].block.children.some(
            (child) => child.nodeType === DataStreamTreeNodeType.TABLE &&
                anchor >= child.startIndex &&
                anchor <= child.endIndex
        );
        const canResumePlainParagraph = blocks[anchorBlockIndex].block.nodeType === DataStreamTreeNodeType.PARAGRAPH &&
            blocks[anchorBlockIndex].block.children.length === 0;
        const canPreviewPages = (pages: IDocumentSkeletonPage[], first: number, last: number): boolean => {
            if (!previewProjectedEdit) return true;
            const block = blocks[anchorBlockIndex].block;
            if (!invalidation || !canResumePlainParagraph || first < 0 || last < first || !pages[last] ||
                invalidation.oldStart < block.startIndex || invalidation.newEnd > block.endIndex) {
                return false;
            }
            const plain = pages.slice(first, last + 1).every((page) => page.sections.length === 1 &&
                page.sections[0].columns.length === 1 && !page.notes?.length &&
                !page.skeTables.size && !page.skeColumnGroups.size && !page.skeDrawings.size);
            const start = Math.min(pages[first].st, block.startIndex);
            const end = Math.max(mapPreviousOffsetToCurrent(pages[last].ed, invalidation), block.endIndex);
            return plain && !ctx.dataModel.getBody()?.customRanges?.some((range) => range.rangeType === CustomRangeType.FIELD &&
                range.startIndex <= end && range.endIndex >= start);
        };
        // A Modern page can contain the entire document. Paginated tail reuse
        // deep-clones that page in one atomic step, bypassing the slice budget.
        if (mode === 'paginated' && reuseInteractionPagePrefix && invalidation != null && canResumePlainParagraph &&
            !previousSkeleton.pages[anchorPageIndex]?.notes?.length) {
            const interactionPreviousAnchor = mapCurrentOffsetToPrevious(anchor, invalidation);
            const interactionPageIndex = interactionSkeleton == null
                ? -1
                : this._findBodyPageIndex(interactionSkeleton.pages, interactionPreviousAnchor);
            const base = interactionSkeleton ?? previousSkeleton;
            const entry = blocks[anchorBlockIndex];
            const paragraphPageIndex = this._findBodyPageIndex(base.pages, mapCurrentOffsetToPrevious(entry.block.startIndex, invalidation));
            const projectedParagraphOnly = !canPreviewPages(base.pages, paragraphPageIndex, interactionPageIndex);
            if (projectedParagraphOnly && (paragraphPageIndex !== interactionPageIndex ||
                invalidation.oldStart < entry.block.startIndex || invalidation.newEnd > entry.block.endIndex ||
                ctx.dataModel.getBody()?.customRanges?.some((range) => range.rangeType === CustomRangeType.FIELD &&
                    range.startIndex <= entry.block.endIndex && range.endIndex >= entry.block.startIndex))) {
                return initial;
            }
            // A replacement (including an IME commit) can use projected geometry
            // only while the old and new ranges belong to the same body paragraph.
            if (previewProjectedEdit && invalidation.oldEnd > invalidation.oldStart) {
                const oldEnd = mapCurrentOffsetToPrevious(entry.block.endIndex, invalidation);
                const column = base.pages[interactionPageIndex]?.sections[0]?.columns[0];
                if (oldEnd < invalidation.oldEnd || !column?.lines.some((line) =>
                    line.st <= invalidation.oldStart && line.ed >= invalidation.oldStart && line.paragraphIndex === oldEnd)) {
                    return initial;
                }
            }
            const paginatedPrefix = this._preparePaginatedParagraphPrefix(
                ctx,
                base,
                entry,
                anchorBlockIndex,
                paragraphPageIndex,
                interactionPageIndex,
                invalidation,
                projectedParagraphOnly
            );
            if (paginatedPrefix != null) {
                return paginatedPrefix;
            }
            if (projectedParagraphOnly) return initial;
        }
        if (hasEarlierOverlappingRange && !anchorBlockOwnsTable && !canResumePlainParagraph) {
            return {
                ctx,
                sectionIndex: 0,
                paragraphIndex: 0,
                layoutAnchor: anchor,
                laidOutThrough: -1,
                processedBlockCount: 0,
                interactionPageTail: null,
            };
        }

        let startBlockIndex = anchorBlockIndex;
        let startPageIndex = this._findBodyPageIndex(
            previousSkeleton.pages,
            mapCurrentOffsetToPrevious(getBlockFlowStart(blocks[startBlockIndex].block), invalidation)
        );
        if (startPageIndex <= 0) {
            return {
                ctx,
                sectionIndex: 0,
                paragraphIndex: 0,
                layoutAnchor: null,
                laidOutThrough: -1,
                processedBlockCount: 0,
                interactionPageTail: null,
            };
        }

        // A block may span pages, and a page may start with the tail of an earlier block.
        // Walk back to the first top-level block contributing to the rebuild page so the
        // retained prefix and recomputed suffix meet only at a stable block boundary.
        // Include page zero: an explicit page-break paragraph can rewind there
        // while still pointing past the cover content that must also be rebuilt.
        while (startPageIndex >= 0) {
            const previousPage = previousSkeleton.pages[startPageIndex];
            const pageStart = Math.min(getFirstBodyFlowCharIndex(previousPage), ...(previousPage.notes ?? []).map((note) => note.referenceIndex));
            const currentPageStart = mapPreviousOffsetToCurrent(pageStart, invalidation);
            const firstPageBlockIndex = blocks.findIndex(({ block }) => blockContainsOffset(block, currentPageStart));
            if (firstPageBlockIndex < 0) break;
            // A heading kept with its follower may have been moved from the preceding
            // page. Starting at that heading would lose the cross-page spacing decision.
            const firstBlock = blocks[firstPageBlockIndex].block;
            if (startPageIndex > 0 && previousPage.breakType !== BreakType.PAGE &&
                firstBlock.nodeType === DataStreamTreeNodeType.PARAGRAPH && firstBlock.startIndex === currentPageStart) {
                const paragraph = ctx.viewModel.getParagraph(firstBlock.endIndex);
                const snapshot = ctx.viewModel.getSnapshot();
                const style = resolveDocumentParagraphStyle(snapshot.documentStyle, paragraph?.paragraphStyle, {
                    styles: snapshot.styles,
                    paragraphStyleId: paragraph?.styleId,
                });
                if (style.keepNext === BooleanNumber.TRUE) {
                    startBlockIndex = firstPageBlockIndex;
                    startPageIndex--;
                    continue;
                }
            }
            if (firstPageBlockIndex >= startBlockIndex) break;

            startBlockIndex = firstPageBlockIndex;
            const earlierPageIndex = this._findBodyPageIndex(
                previousSkeleton.pages,
                mapCurrentOffsetToPrevious(getBlockFlowStart(blocks[startBlockIndex].block), invalidation)
            );
            if (earlierPageIndex < 0 || earlierPageIndex >= startPageIndex) {
                break;
            }
            startPageIndex = earlierPageIndex;
        }

        // The first top-level glyph on a table-continuation page may belong to a
        // cell paragraph rather than to the outer table block. A checkpoint made
        // there cannot restore the table iterator state and produces one-page row
        // fragments when the suffix is laid out. Rewind to the outermost table
        // that crosses the proposed checkpoint page so the rebuilt suffix starts
        // from a real document block boundary.
        const checkpointStart = getBlockFlowStart(blocks[startBlockIndex].block);
        const crossingTables = (ctx.dataModel.getBody()?.tables ?? [])
            .filter((table) => table.startIndex < checkpointStart && table.endIndex >= checkpointStart);
        crossingTables.sort((left, right) => left.startIndex - right.startIndex);
        const crossingTable = crossingTables[0];
        if (crossingTable != null) {
            // A paragraph that owns a table starts at the table's structural end
            // token. Resuming that paragraph after retaining the table lays the
            // table owner twice and creates a one-character, full-height page.
            // Table iterator checkpoints are not serializable yet, so rebuild
            // cooperatively from the start while the previous skeleton stays on
            // screen. This path converges exactly with synchronous pagination.
            return {
                ctx,
                sectionIndex: 0,
                paragraphIndex: 0,
                layoutAnchor: anchor,
                laidOutThrough: -1,
                processedBlockCount: 0,
                interactionPageTail: null,
            };
        }

        // A continued paragraph may start on the preceding page. Main can preview
        // that region when its entire checkpoint is materialized, plain body text.
        if (!canPreviewPages(previousSkeleton.pages, startPageIndex, anchorPageIndex)) {
            return initial;
        }

        const start = blocks[startBlockIndex];
        const previousPage = previousSkeleton.pages[startPageIndex];
        const sectionBreakConfig = prepareSectionBreakConfig(ctx, start.sectionIndex);
        sectionBreakConfig.pageNumberStart = previousPage.pageNumberStart;

        this._copySkeletonResources(
            previousSkeleton,
            ctx.skeletonResourceReference,
            checkpointStart
        );
        // A single contiguous body edit can project the retained interaction island.
        // Disjoint body edits deliberately take the canonical recovery path because
        // one scalar invalidation cannot map every retained offset without ambiguity.
        const retainedPages = previousSkeleton.pages.slice(0, startPageIndex).map((page) => {
            if (!preserveInteractionWindow || invalidation == null || page.ed < invalidation.oldStart) {
                return page;
            }
            if (page.st < invalidation.oldEnd) {
                return clonePageLayoutPlaceholderForPublish(page);
            }
            const retainedPage = clonePageFlowForPublish(page);
            shiftPageCharacterOffsets(retainedPage, invalidation.newEnd - invalidation.oldEnd);
            return retainedPage;
        });
        ctx.skeleton.pages.push(...retainedPages);
        const rebuiltPage = createSkeletonPage(
            ctx,
            sectionBreakConfig,
            ctx.skeletonResourceReference,
            previousPage.pageNumber
        );
        copyPageBoundaryMetadata(rebuiltPage, previousPage);
        ctx.skeleton.pages.push(rebuiltPage);

        return {
            ctx,
            sectionIndex: start.sectionIndex,
            paragraphIndex: start.paragraphIndex,
            layoutAnchor: start.block.endIndex,
            laidOutThrough: checkpointStart - 1,
            processedBlockCount: startBlockIndex,
            interactionPageTail: null,
        };
    }

    private _preparePaginatedParagraphPrefix(
        ctx: ILayoutContext,
        previousSkeleton: IDocumentSkeletonCached,
        anchorEntry: ITopLevelBlockEntry,
        anchorBlockIndex: number,
        paragraphPageIndex: number,
        anchorPageIndex: number,
        invalidation?: IDocumentLayoutInvalidation,
        projectedParagraphOnly = false
    ): Nullable<{
        ctx: ILayoutContext;
        sectionIndex: number;
        paragraphIndex: number;
        layoutAnchor: Nullable<number>;
        laidOutThrough: number;
        processedBlockCount: number;
        interactionPageTail: Nullable<IInteractionPageTail>;
    }> {
        const previousPage = previousSkeleton.pages[paragraphPageIndex];
        const tailPage = previousSkeleton.pages[anchorPageIndex];
        const tailColumn = tailPage?.sections[0]?.columns[0];
        const previousSection = previousPage?.sections[0];
        const previousColumn = previousSection?.columns[0];
        if (
            paragraphPageIndex < 0 || paragraphPageIndex > anchorPageIndex || !tailColumn ||
            previousSkeleton.pages.slice(paragraphPageIndex, anchorPageIndex + 1).some((page) =>
                page.isLayoutPlaceholder || page.isMaterializationPlaceholder || page.sections.length !== 1 ||
                page.sections[0].columns.length !== 1 || page.notes?.length || (!projectedParagraphOnly && page.skeTables.size) ||
                (!projectedParagraphOnly && page.skeDrawings.size) || page.skeColumnGroups.size) ||
            previousPage == null ||
            previousColumn == null
        ) {
            return null;
        }

        const previousAnchorStart = mapCurrentOffsetToPrevious(anchorEntry.block.startIndex, invalidation);
        const previousAnchorEnd = mapCurrentOffsetToPrevious(anchorEntry.block.endIndex, invalidation);
        const mappedPreviousAnchorEnd = mapPreviousOffsetToCurrent(previousAnchorEnd, invalidation);
        if (projectedParagraphOnly && (previousAnchorStart < previousPage.st || previousAnchorEnd > previousPage.ed ||
            !canRetainFollowingInlineDrawings(previousPage, ctx.viewModel.getBody(), anchorEntry.block.endIndex) ||
            [...previousPage.skeTables.values()].some((table) => table.tableSource.textWrap !== TableTextWrapType.NONE ||
                (table.st <= previousAnchorEnd && table.ed >= previousAnchorStart)))) {
            return null;
        }
        const previousParagraphEnd = tailColumn.lines.find(
            (line) => line.paragraphIndex >= previousAnchorStart
        )?.paragraphIndex;
        if (invalidation != null && invalidation.oldStart < previousAnchorStart) {
            return null;
        }
        const retainedLines = previousColumn.lines
            .filter((line) => line.ed < previousAnchorStart)
            .map((line) => cloneLineFlowForPublish(line));
        const firstLine = previousColumn.lines[0];
        const startsOnPage = firstLine?.st === previousAnchorStart && firstLine.paragraphIndex === previousAnchorEnd;
        if (retainedLines.length === 0 && !startsOnPage && previousAnchorStart < getFirstBodyFlowCharIndex(previousPage)) {
            // A page-break glyph can precede the first hittable character of a page-first paragraph.
            return null;
        }
        const lastRetainedLine = retainedLines[retainedLines.length - 1];
        if (lastRetainedLine != null) {
            lastRetainedLine.lineHeight = Math.max(0, lastRetainedLine.lineHeight - lastRetainedLine.marginBottom);
            lastRetainedLine.marginBottom = 0;
        }
        // A page-first paragraph has an empty prefix. It can still reuse the
        // page tail if shaping preserves its geometry; the same checks below
        // reject line wraps, structural edits and non-paragraph page content.
        const retainedEnd = lastRetainedLine?.ed ?? anchorEntry.block.startIndex - 1;
        // The finalized source page stores aggregate metrics for every line that
        // used to follow this prefix. Reusing those metrics after filtering the
        // lines makes the next paragraph start from the old page bottom; Enter can
        // then move a paragraph to the following page until background layout
        // replaces it. Rebuild all mutable flow metrics from the retained lines.
        const retainedHeight = retainedLines.reduce(
            (height, line) => Math.max(height, line.top + line.lineHeight),
            0
        );
        const retainedColumn: IDocumentSkeletonColumn = {
            ...previousColumn,
            lines: retainedLines,
            ed: retainedEnd,
            height: retainedHeight,
            width: previousPage.pageWidth - previousPage.marginLeft - previousPage.marginRight,
            isFull: false,
            parent: undefined,
        };
        for (const line of retainedLines) {
            line.parent = retainedColumn;
        }
        const retainedSection: IDocumentSkeletonSection = {
            ...previousSection,
            columns: [retainedColumn],
            ed: retainedEnd,
            height: previousPage.pageHeight - previousPage.marginTop - previousPage.marginBottom,
            parent: undefined,
        };
        retainedColumn.parent = retainedSection;
        const retainedPage: IDocumentSkeletonPage = {
            ...previousPage,
            sections: [retainedSection],
            ed: retainedEnd,
            height: retainedHeight,
            skeDrawings: new Map(),
            skeTables: new Map(),
            skeColumnGroups: new Map(),
            parent: undefined,
        };
        retainedSection.parent = retainedPage;

        const previousPageEnd = getLastBodyFlowCharIndex(tailPage);
        const pageEnd = mapPreviousOffsetToCurrent(previousPageEnd, invalidation);
        const blocks = this._getTopLevelBlocks(this.getViewModel().getChildren());
        const nextBlockIndex = blocks.findIndex(({ block }, index) =>
            index > anchorBlockIndex && block.startIndex > pageEnd
        );
        const pageTailEnd = nextBlockIndex < 0 ? blocks.length : nextBlockIndex;
        const pageTailBlocks = blocks.slice(anchorBlockIndex, pageTailEnd);
        const terminal = projectedParagraphOnly || pageTailBlocks.some(({ block }) => block.endIndex > pageEnd);
        // Reusing the old page tail is valid only when the edited paragraph still
        // maps to the same paragraph boundary. Enter and paragraph-boundary deletes
        // change that boundary; old wrapped lines then contain text owned by a new
        // block and cannot be spliced behind the recomputed paragraph.
        const plainTail = pageTailBlocks.every(({ block }) =>
            block.nodeType === DataStreamTreeNodeType.PARAGRAPH && block.children.length === 0
        ) && tailColumn.lines.every((line) => line.paragraphIndex <= previousAnchorEnd || line.bullet == null);
        const canReusePageTail = invalidation != null &&
            previousParagraphEnd === previousAnchorEnd &&
            anchorEntry.block.endIndex === mappedPreviousAnchorEnd &&
            anchorEntry.block.endIndex <= pageEnd &&
            pageTailBlocks.length > 0 &&
            (projectedParagraphOnly || plainTail);
        if (projectedParagraphOnly) {
            if (!canReusePageTail) return null;
            // Prefix tables keep their editable offsets and affect the edited line's position.
            const prefixTables = new Map([...previousPage.skeTables].filter(([, table]) => table.ed < previousAnchorStart));
            retainedPage.skeTables = clonePageFlowForPublish({ ...previousPage, sections: [], skeTables: prefixTables }).skeTables;
            for (const table of retainedPage.skeTables.values()) table.parent = retainedPage;
        }
        this._copySkeletonResources(previousSkeleton, ctx.skeletonResourceReference, anchorEntry.block.startIndex);
        ctx.skeleton.pages.push(...previousSkeleton.pages.slice(0, paragraphPageIndex), retainedPage);
        const nextBlock = nextBlockIndex < 0 ? null : blocks[nextBlockIndex];
        const resumeBlockIndex = anchorBlockIndex + 1;
        const resumeBlock = blocks[resumeBlockIndex];

        return {
            ctx,
            sectionIndex: anchorEntry.sectionIndex,
            paragraphIndex: anchorEntry.paragraphIndex,
            layoutAnchor: anchorEntry.block.endIndex,
            laidOutThrough: anchorEntry.block.startIndex - 1,
            processedBlockCount: anchorBlockIndex,
            interactionPageTail: canReusePageTail
                ? {
                    previousSkeleton,
                    previousPage: tailPage,
                    anchorEnd: anchorEntry.block.endIndex,
                    previousAnchorEnd,
                    pageEnd,
                    nextBlockIndex: pageTailEnd,
                    nextSectionIndex: nextBlock?.sectionIndex ?? this.getViewModel().getChildren().length,
                    nextParagraphIndex: nextBlock?.paragraphIndex ?? 0,
                    resumeBlockIndex,
                    resumeSectionIndex: resumeBlock?.sectionIndex ?? this.getViewModel().getChildren().length,
                    resumeParagraphIndex: resumeBlock?.paragraphIndex ?? 0,
                    terminal,
                    projectedParagraphOnly,
                }
                : null,
        };
    }

    private _reuseContinuousParagraph(state: IIncrementalLayoutState, node: DataStreamTreeNode, page: IDocumentSkeletonPage): boolean {
        const base = state.continuousTextBase;
        const edit = state.invalidation;
        const { ctx, sectionBreakConfig } = state;
        if (!base || !edit || !sectionBreakConfig || node.startIndex <= edit.newEnd || node.children.length ||
            node.blocks.length || page.skeColumnGroups.size || page.skeDrawings.size ||
            !node.content?.endsWith(DataStreamTreeTokenType.PARAGRAPH) ||
            /\p{Control}/u.test(node.content.slice(0, -1))) {
            return false;
        }
        const section = page.sections.at(-1);
        const column = section?.columns[0];
        const last = column?.lines.at(-1);
        if (!section || section.columns.length !== 1 || !column || !last || last.paragraphIndex <= edit.newEnd ||
            last.paragraphIndex !== node.startIndex - 1) {
            return false;
        }
        const delta = edit.newEnd - edit.oldEnd;
        const anchor = base.skeleton.drawingAnchor?.get(page.segmentId)?.get(node.endIndex - delta);
        const lines = anchor?.elements;
        const first = lines?.[0];
        const oldColumn = first?.parent;
        const previous = oldColumn?.lines[(first?.lineIndex ?? 0) - 1];
        const end = lines?.at(-1);
        if (!anchor || !lines || !first || !end || !oldColumn || oldColumn.parent?.columns.length !== 1 || !previous ||
            oldColumn.parent.parent !== base.skeleton.pages[0] || oldColumn.lines[first.lineIndex] !== first ||
            oldColumn.lines[end.lineIndex] !== end ||
            oldColumn.width !== column.width || oldColumn.left !== column.left || first.lineIndex !== last.lineIndex + 1 ||
            first.st !== node.startIndex - delta || end.ed !== node.endIndex - delta ||
            previous.paragraphIndex !== last.paragraphIndex - delta || previous.top !== last.top ||
            previous.lineHeight - previous.marginBottom !== last.lineHeight - last.marginBottom ||
            previous.spaceBelowApply !== last.spaceBelowApply ||
            lines.some((line) => line.parent !== oldColumn || line.bullet || line.isBehindTable || line.type !== LineType.PARAGRAPH) ||
            resolveDocumentParagraphBullet(ctx.viewModel.getSnapshot(), ctx.viewModel.getParagraph(node.endIndex) ?? {})) {
            return false;
        }
        // A moved wrapping table can change a line even when its predecessor exits
        // at the same height. Check both the old logical page and the active fragment.
        const intersects = (bounds: { top: number; bottom: number }, sectionTop: number) =>
            bounds.bottom > sectionTop + last.top && bounds.top < sectionTop + end.top + end.lineHeight;
        if (base.wrapTables.some((bounds) => intersects(bounds, oldColumn.parent!.top)) ||
            [...page.skeTables.values()].some((table) => table.tableSource.textWrap === TableTextWrapType.WRAP &&
                intersects(getTableWrapBounds(table), section.top))) {
            return false;
        }

        const next = ctx.viewModel.getChildren()[state.sectionIndex].children[state.paragraphIndex + 1];
        prepareParagraphLineBreaking(ctx, ctx.viewModel, page, node, sectionBreakConfig, null, next);
        last.lineHeight = previous.lineHeight;
        last.marginBottom = previous.marginBottom;
        const retained = lines.map((source) => {
            const line = cloneLineFlowForPublish(source, column);
            line.paragraphIndex += delta;
            line.st += delta;
            line.ed += delta;
            for (const divide of line.divides) {
                divide.st += delta;
                divide.ed += delta;
            }
            column.lines.push(line);
            return line;
        });
        const tail = retained[retained.length - 1];
        tail.lineHeight -= tail.marginBottom;
        tail.marginBottom = 0;
        ctx.skeleton.drawingAnchor!.get(page.segmentId)!.set(node.endIndex, {
            ...anchor,
            paragraphIndex: node.endIndex,
            elements: retained,
        });
        return true;
    }

    private _resumeContinuousBreak(ctx: ILayoutContext, previous: IDocumentSkeletonCached, anchor: number) {
        const breaks = this._continuousBreaks.get(previous);
        const checkpoint = breaks?.findLast((item) => item.end < anchor);
        const page = previous.pages[0];
        if (!checkpoint || !breaks || previous.pages.length !== 1 || !page || page.notes?.length || ctx.noteReferences?.size) return null;
        const { sectionIndex, nextParagraph, end, sealedSections, continuation } = checkpoint;
        const section = ctx.viewModel.getChildren()[sectionIndex];
        const next = section?.children[nextParagraph];
        if (!next || section.children[nextParagraph - 1]?.endIndex !== end) return null;
        const resumedSection = prepareSectionBreakConfig(ctx, sectionIndex);
        if (!hasCompatiblePageGeometry(continuation, resumedSection) ||
            !hasCompatiblePageGeometry(page, prepareSectionBreakConfig(ctx, 0))) {
            return null;
        }

        const offsets = indexDrawingAnchorOffsets(ctx.viewModel.getBody());
        // A drawing without an unambiguous body anchor may belong to either side.
        if ([...page.skeDrawings.keys()].some((id) => offsets.get(id) == null)) return null;
        const lineCopies = new WeakMap<IDocumentSkeletonLine, IDocumentSkeletonLine>();
        const prefix = clonePageFlow({
            ...page,
            sections: page.sections.slice(0, sealedSections),
            skeDrawings: new Map([...page.skeDrawings].filter(([id]) => offsets.get(id)! <= end)),
            skeTables: new Map([...page.skeTables].filter(([, table]) => table.ed <= end)),
            skeColumnGroups: new Map([...page.skeColumnGroups].filter(([, group]) => group.ed <= end)),
        }, undefined, -1, lineCopies);
        const open = clonePageFlowForPublish(continuation);
        open.sections.forEach((part, i) => part.columns.forEach((column, j) => {
            const original = page.sections[sealedSections + i]?.columns[j];
            column.lines.forEach((line, k) => {
                const completed = original?.lines[k];
                if (!completed) return;
                // The checkpoint precedes final decoration. The retained marker no
                // longer has a paragraph config when borders and shading are painted.
                if ('paragraphBorders' in completed) line.paragraphBorders = completed.paragraphBorders;
                if ('backgroundColor' in completed) line.backgroundColor = completed.backgroundColor;
                lineCopies.set(completed, line);
            });
        }));
        this._copySkeletonResources(previous, ctx.skeletonResourceReference, end + 1, lineCopies);
        ctx.skeleton.pages.push(prefix, open);
        resumedSection.pageNumberStart = checkpoint.pageNumberStart;
        ctx.sectionBreakConfigCache.set(section.endIndex, resumedSection);
        this._continuousBreaks.set(ctx.skeleton, breaks.filter((item) => item.end <= end));
        return {
            ctx,
            resumedSection,
            sectionIndex,
            paragraphIndex: nextParagraph,
            layoutAnchor: null,
            laidOutThrough: end,
            processedBlockCount: checkpoint.processedBlocks,
            interactionPageTail: null,
        };
    }

    private _resumeContinuousInteraction(
        ctx: ILayoutContext,
        previous: IDocumentSkeletonCached,
        anchor: number,
        edit: IDocumentLayoutInvalidation,
        endOffset: number
    ) {
        const page = previous.pages[0];
        const body = ctx.viewModel.getBody();
        const previousText = this._continuousBodyText.get(previous);
        if (!previousText || !body || !page || previous.pages.length !== 1 || page.notes?.length || ctx.noteReferences?.size ||
            page.skeColumnGroups.size) {
            return null;
        }
        const sections = ctx.viewModel.getChildren();
        const blocks = this._getTopLevelBlocks(sections);
        const index = blocks.findIndex(({ block }) => block.startIndex <= anchor && block.endIndex >= anchor);
        const entry = blocks[index];
        if (!entry || entry.block.nodeType !== DataStreamTreeNodeType.PARAGRAPH || entry.block.children.length ||
            entry.block.blocks.length || edit.oldStart < entry.block.startIndex || edit.newEnd > entry.block.endIndex) {
            return null;
        }
        const start = entry.block.startIndex;
        const sectionIndex = page.sections.findIndex((section) => section.st <= start && section.ed >= start);
        const section = page.sections[sectionIndex];
        const column = section?.columns[0];
        if (!section || section.columns.length !== 1 || !column) {
            return null;
        }
        const cut = column.lines.findIndex((line) => line.st === start);
        const first = column.lines[cut];
        // Consecutive keys may cancel a foreground generation before it publishes.
        // Accept the cumulative replacement only inside this same body paragraph.
        if (!first || first.bullet || !isLocalTextReplacement(previousText, body?.dataStream, {
            oldStart: start,
            oldEnd: first.paragraphIndex,
            newEnd: entry.block.endIndex,
        })) {
            return null;
        }
        const boundary = column.lines[cut - 1];
        const config = prepareSectionBreakConfig(ctx, entry.sectionIndex);
        if (!boundary || boundary.type !== LineType.PARAGRAPH || boundary.isBehindTable || boundary.bullet ||
            boundary.ed !== start - 1 || boundary.paragraphIndex !== boundary.ed ||
            column.lines[cut].st !== start || column.lines[cut].type !== LineType.PARAGRAPH ||
            !hasCompatiblePageGeometry(section.sourcePageGeometry ?? page, config) ||
            !hasCompatiblePageGeometry(page, prepareSectionBreakConfig(ctx, 0))) {
            return null;
        }
        const anchors = indexDrawingAnchorOffsets(body);
        let deferredWrapTop = Infinity;
        for (const [id, drawing] of page.skeDrawings) {
            const offset = anchors.get(id);
            if (offset == null) {
                return null;
            }
            const { layoutType } = drawing.drawingOrigin;
            if (layoutType === PositionedObjectLayoutType.INLINE || layoutType === PositionedObjectLayoutType.WRAP_NONE) {
                continue;
            }
            const top = getDeferredWrapTop(drawing, page, offset, endOffset, body);
            if (top == null || top <= section.top + first.top + first.lineHeight) {
                return null;
            }
            deferredWrapTop = Math.min(deferredWrapTop, top);
        }
        if ([...page.skeTables.values()].some((table) => table.st < start &&
            (table.ed >= start || (table.tableSource.textWrap === TableTextWrapType.WRAP &&
                getTableWrapBounds(table).bottom > section.top + boundary.top)))) {
            return null;
        }

        // Start with just the incoming line. Its top and line index carry the original
        // paragraph's position, including the collapsed spacing at this boundary.
        const localPage = clonePageFlowForPublish({
            ...page,
            ...section.sourcePageGeometry,
            sections: [{ ...section, top: 0, columns: [{ ...column, lines: [boundary] }] }],
            skeTables: new Map(),
            skeDrawings: new Map(),
        });
        const localSection = localPage.sections[0];
        const localColumn = localSection.columns[0];
        const last = localColumn.lines[0];
        last.lineHeight -= last.marginBottom;
        last.marginBottom = 0;
        localColumn.height = last.top + last.lineHeight;
        localColumn.isFull = false;
        localColumn.ed = localSection.ed = localPage.ed = last.ed;
        localPage.height = localColumn.height;
        localSection.height = localPage.pageHeight - localPage.marginTop - localPage.marginBottom;
        ctx.skeleton.pages.push(localPage);
        this._copySkeletonResources(previous, ctx.skeletonResourceReference, start);
        ctx.sectionBreakConfigCache.set(sections[entry.sectionIndex].endIndex, config);
        return {
            ctx,
            continuousInteraction: {
                deferredWrapTop,
                source: previous,
                sectionIndex,
                firstLine: cut,
                start,
                endOffset,
                sectionTop: section.top,
                boundaryStart: boundary.st,
                delta: entry.block.endIndex - first.paragraphIndex,
            },
            resumedSection: config,
            sectionIndex: entry.sectionIndex,
            paragraphIndex: entry.paragraphIndex,
            layoutAnchor: null,
            laidOutThrough: last.ed,
            processedBlockCount: index,
            interactionPageTail: null,
        };
    }

    private _reuseContinuousViewport(state: IIncrementalLayoutState, interaction: IContinuousInteraction, minimumHeight = state.minimumPublicationHeight): void {
        const { source, sectionIndex, firstLine, endOffset, sectionTop, delta } = interaction;
        const previousPage = source.pages[0];
        const previous = previousPage.sections[sectionIndex].columns[0];
        const column = state.ctx.skeleton.pages[0].sections[0].columns[0];
        const last = column.lines.at(-1);
        if (!last) {
            return;
        }
        const oldEnd = last.paragraphIndex - delta;
        const cut = previous.lines.findIndex((line, index) => index >= firstLine && line.ed === oldEnd);
        const oldLast = previous.lines[cut];
        if (!oldLast || oldLast.paragraphIndex !== oldEnd || oldLast.spaceBelowApply !== last.spaceBelowApply ||
            !isSameLayoutMetric(oldLast.lineHeight - oldLast.marginBottom, last.lineHeight - last.marginBottom)) {
            return;
        }

        const nodes = state.ctx.viewModel.getChildren()[state.sectionIndex].children;
        const topShift = last.top - oldLast.top;
        const lineShift = last.lineIndex - oldLast.lineIndex;
        let paragraph = state.paragraphIndex;
        let priorEnd = oldEnd;
        for (let index = cut + 1; index < previous.lines.length; index++) {
            const line = previous.lines[index];
            const node = nodes[paragraph];
            if (!node || node.children.length || node.blocks.length || line.isBehindTable || line.bullet ||
                line.type !== LineType.PARAGRAPH || line.st !== priorEnd + 1 || line.paragraphIndex + delta !== node.endIndex ||
                /\p{Control}/u.test(node.content?.slice(0, -1) ?? '') || state.ctx.viewModel.getCollapsedHeadingAtOffset(node.startIndex)) {
                return;
            }
            priorEnd = line.ed;
            if (line.ed !== line.paragraphIndex) {
                continue;
            }
            paragraph++;
            const bottom = sectionTop + line.top + line.lineHeight;
            if (line.ed + delta < endOffset || bottom + topShift < minimumHeight) {
                continue;
            }
            if (bottom + Math.max(0, topShift) >= interaction.deferredWrapTop) {
                return;
            }
            // A positioned table can change line breaks on either side of a vertical
            // shift, even when its anchor lies outside the visible text interval.
            if ([...previousPage.skeTables.values()].some((table) => {
                if (table.tableSource.textWrap !== TableTextWrapType.WRAP) {
                    return false;
                }
                const bounds = getTableWrapBounds(table);
                return bounds.bottom > sectionTop + Math.min(last.top, oldLast.top) && bounds.top < bottom + Math.max(0, topShift);
            })) {
                return;
            }
            last.lineHeight = oldLast.lineHeight;
            last.marginBottom = oldLast.marginBottom;
            for (const original of previous.lines.slice(cut + 1, index + 1)) {
                const retained = cloneLineFlowForPublish(original, column);
                retained.top += topShift;
                retained.lineIndex += lineShift;
                retained.paragraphIndex += delta;
                retained.st += delta;
                retained.ed += delta;
                for (const divide of retained.divides) {
                    if (divide.st !== 0 || divide.ed !== 0) {
                        divide.st += delta;
                        divide.ed += delta;
                    }
                }
                column.lines.push(retained);
            }
            state.processedBlockCount += paragraph - state.paragraphIndex;
            state.paragraphIndex = paragraph;
            state.laidOutThrough = state.stableLaidOutThrough = line.ed + delta;
            return;
        }
    }

    // Only the accepted, unedited layout can supply the retained prefix for the first key.
    warmContinuousInteraction(offset: number, viewportTop: number, viewportBottom: number): void {
        const source = this._lastCompleteSkeletonData;
        if (!source || this._skeletonData !== source || this._activeLayout || this._externalLayoutProgress ||
            !this._continuousBodyText.has(source) || source.pages.length !== 1) {
            return;
        }
        const page = source.pages[0];
        if (page.notes?.length || page.skeColumnGroups.size) {
            return;
        }
        const sectionIndex = page.sections.findIndex((section) => section.st <= offset && offset <= section.ed);
        const section = page.sections[sectionIndex];
        if (section?.columns.length !== 1) {
            return;
        }
        const lines = section.columns[0].lines;
        const caret = lines.find((line) => line.st <= offset && offset <= line.ed);
        if (!caret || caret.type !== LineType.PARAGRAPH || caret.bullet || caret.isBehindTable) {
            return;
        }
        const top = page.marginTop + section.top + caret.top;
        if (top > viewportBottom || top + caret.lineHeight < viewportTop) {
            return;
        }
        const first = lines.findIndex((line) => line.paragraphIndex === caret.paragraphIndex);
        if (first > 0) {
            this._prepareContinuousPreview(source, sectionIndex, first, lines[first].st);
        }
    }

    private _prepareContinuousPreview(source: IDocumentSkeletonCached, sectionIndex: number, firstLine: number, start: number) {
        const page = source.pages[0];
        let preview = this._continuousPreview;
        if (!preview || preview.source !== source || preview.start !== start) {
            const section = page.sections[sectionIndex];
            const column = section.columns[0];
            const anchors = indexDrawingAnchorOffsets(this._docViewModel.getBody());
            const prepared = clonePageFlowForPublish({
                ...page,
                sections: [...page.sections.slice(0, sectionIndex), {
                    ...section,
                    columns: [{ ...column, lines: column.lines.slice(0, firstLine - 1) }],
                }],
                skeTables: new Map([...page.skeTables].filter(([, table]) => table.ed < start)),
                skeDrawings: new Map([...page.skeDrawings].filter(([id]) => anchors.get(id)! < start)),
            });
            const current = prepared.sections[sectionIndex];
            preview = {
                source,
                start,
                page: prepared,
                section: current,
                column: current.columns[0],
                prefixLines: current.columns[0].lines,
                tables: prepared.skeTables,
                drawings: prepared.skeDrawings,
            };
            this._continuousPreview = preview;
        }

        return preview;
    }

    extendContinuousInteraction(generation: number, minimumHeight: number): number | undefined {
        const state = this._continuousViewportState;
        const interaction = state?.continuousInteraction;
        if (!state || !interaction || generation !== this._layoutGeneration || state.generation !== generation ||
            this._skeletonData?.pages[0] !== this._continuousPreview?.page || this._externalLayoutProgress) {
            return;
        }
        this._continuousViewportState = undefined;
        const previousEnd = state.stableLaidOutThrough;
        this._reuseContinuousViewport(state, interaction, minimumHeight);
        if (state.stableLaidOutThrough > previousEnd) {
            this._skeletonData = this._publishContinuousInteraction(state, interaction);
            this._dirty$.next(true);
            return state.stableLaidOutThrough;
        }
    }

    private _publishContinuousInteraction(state: IIncrementalLayoutState, interaction: IContinuousInteraction): IDocumentSkeletonCached {
        const { source, sectionIndex, firstLine, start, boundaryStart } = interaction;
        const page = source.pages[0];
        const fragment = clonePageFlowForPublish(state.ctx.skeleton.pages[0]);
        updateBlockIndex([fragment], boundaryStart - 1, state.ctx.docsConfig.documentCompatibilityPolicy);
        const local = fragment.sections[0].columns[0];
        const previousLines = page.sections[sectionIndex].columns[0].lines;
        const nextStart = local.lines.at(-1)!.ed + 1 - interaction.delta;
        const next = previousLines.find((line) => line.st === nextStart);
        // Border joins depend on adjacent paragraphs. Include both neighbors during
        // decoration without adding them to the published character range.
        const prior = previousLines[firstLine - 2];
        const lines = local.lines;
        local.lines = [
            ...(prior ? [cloneLineFlowForPublish(prior, local)] : []),
            ...lines,
            ...(next ? [cloneLineFlowForPublish(next, local)] : []),
        ];
        updateInlineDrawingCoordsAndBorder(state.ctx, [fragment]);
        local.lines = lines;

        const preview = this._prepareContinuousPreview(source, sectionIndex, firstLine, start);

        // Only this foreground preview owns the retained objects. The Worker draft
        // and its versioned baseline keep their original parent links and ranges.
        const { column, section } = preview;
        column.lines = [...preview.prefixLines, ...local.lines];
        for (const line of local.lines) {
            line.parent = column;
        }
        section.columns = [column];
        column.parent = section;
        preview.page.sections = [...preview.page.sections.slice(0, sectionIndex), section];
        section.parent = preview.page;
        preview.page.skeTables = new Map(preview.tables);
        preview.page.skeDrawings = new Map(preview.drawings);
        column.ed = section.ed = preview.page.ed = local.ed;
        column.height = section.height = fragment.height;
        preview.page.height = section.top + fragment.height;
        const published = { ...state.ctx.skeleton, pages: [preview.page] };
        setPageParent(published.pages, published);
        return published;
    }

    private _prepareContinuousPrefix(
        ctx: ILayoutContext,
        previousSkeleton: Nullable<IDocumentSkeletonCached>,
        sections: ReturnType<DocumentViewModel['getChildren']>,
        anchor?: number
    ): Nullable<{
        ctx: ILayoutContext;
        sectionIndex: number;
        paragraphIndex: number;
        layoutAnchor: Nullable<number>;
        laidOutThrough: number;
        processedBlockCount: number;
        interactionPageTail: Nullable<IInteractionPageTail>;
    }> {
        if (anchor == null || previousSkeleton?.pages.length !== 1 || sections.length !== 1) {
            return null;
        }

        const previousPage = previousSkeleton.pages[0];
        // Typing can interrupt a viewport reflow before its new geometry replaces
        // the last complete checkpoint. Reusing that prefix would restore the old width.
        if (!hasCompatiblePageGeometry(previousPage, prepareSectionBreakConfig(ctx, 0))) {
            return null;
        }

        const previousSection = previousPage.sections[0];
        const previousColumn = previousSection?.columns[0];
        if (
            previousPage.sections.length !== 1 ||
            previousSection?.columns.length !== 1 ||
            previousColumn == null ||
            previousPage.skeDrawings.size > 0 ||
            previousPage.skeTables.size > 0 ||
            previousPage.skeColumnGroups.size > 0
        ) {
            return null;
        }

        const blocks = sections[0].children;
        const anchorBlockIndex = blocks.findIndex((block) => anchor >= block.startIndex && anchor <= block.endIndex);
        const anchorBlock = blocks[anchorBlockIndex];
        if (
            anchorBlockIndex <= 0 ||
            anchorBlock?.nodeType !== DataStreamTreeNodeType.PARAGRAPH
        ) {
            return null;
        }

        const prefixLines: IDocumentSkeletonLine[] = [];
        let retainedEnd = -1;
        for (const line of previousColumn.lines) {
            if (line.ed >= anchorBlock.startIndex) {
                break;
            }
            if (!this._isContinuousPrefixGapCollapsed(retainedEnd + 1, line.st)) {
                return null;
            }
            prefixLines.push(line);
            retainedEnd = Math.max(retainedEnd, line.ed);
        }
        // An interrupted first layout may have a published prefix that ends
        // before the edit. Resuming at the edit would skip the unpublished gap.
        if (prefixLines.length === 0 || !this._isContinuousPrefixGapCollapsed(retainedEnd + 1, anchorBlock.startIndex)) {
            return null;
        }

        const retainedLines = prefixLines.map((line) => cloneLineFlowForPublish(line));
        const lastRetainedLine = retainedLines[retainedLines.length - 1];
        // The following paragraph applied its collapsed top/bottom spacing to this
        // line during the previous layout. Undo that one boundary contribution so
        // laying the anchor paragraph applies it exactly once again.
        lastRetainedLine.lineHeight = Math.max(0, lastRetainedLine.lineHeight - lastRetainedLine.marginBottom);
        lastRetainedLine.marginBottom = 0;
        const retainedHeight = retainedLines.reduce(
            (height, line) => Math.max(height, line.top + line.lineHeight),
            0
        );
        const retainedColumn: IDocumentSkeletonColumn = {
            ...previousColumn,
            lines: retainedLines,
            ed: retainedEnd,
            height: retainedHeight,
            width: previousPage.pageWidth - previousPage.marginLeft - previousPage.marginRight,
            isFull: false,
            parent: undefined,
        };
        for (const line of retainedLines) {
            line.parent = retainedColumn;
        }
        const retainedSection: IDocumentSkeletonSection = {
            ...previousSection,
            columns: [retainedColumn],
            ed: retainedEnd,
            height: previousPage.pageHeight - previousPage.marginTop - previousPage.marginBottom,
            parent: undefined,
        };
        retainedColumn.parent = retainedSection;
        const retainedPage: IDocumentSkeletonPage = {
            ...previousPage,
            sections: [retainedSection],
            ed: retainedEnd,
            height: retainedHeight,
            skeDrawings: new Map(),
            skeTables: new Map(),
            skeColumnGroups: new Map(),
            parent: undefined,
        };
        retainedSection.parent = retainedPage;

        this._copySkeletonResources(
            previousSkeleton,
            ctx.skeletonResourceReference,
            anchorBlock.startIndex
        );
        ctx.skeleton.pages.push(retainedPage);

        return {
            ctx,
            sectionIndex: 0,
            paragraphIndex: anchorBlockIndex,
            layoutAnchor: anchorBlock.endIndex,
            laidOutThrough: anchorBlock.startIndex - 1,
            processedBlockCount: anchorBlockIndex,
            interactionPageTail: null,
        };
    }

    private _isContinuousPrefixGapCollapsed(start: number, end: number): boolean {
        let offset = start;
        while (offset < end) {
            const hidden = this._docViewModel.getCollapsedHeadingAtOffset(offset);
            if (hidden == null) {
                return false;
            }
            offset = hidden.endOffset;
        }
        return true;
    }

    private _findBodyPageIndex(pages: IDocumentSkeletonPage[], charIndex: number): number {
        for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
            if (hasRenderedNodeAtCharIndex(pages[pageIndex], charIndex)) {
                return pageIndex;
            }
        }

        // Structural tokens do not always have a glyph. Fall back to the aggregate
        // page range for those nodes, but prefer the concrete rendered node above:
        // ranges overlap when a table spans pages and would otherwise select its
        // first page for content that is actually rendered later.
        return pages.findIndex((page) => charIndex >= page.st && charIndex <= page.ed);
    }

    private _getTopLevelBlocks(sections: DataStreamTreeNode[]): ITopLevelBlockEntry[] {
        if (this._topLevelBlockSections === sections) {
            return this._topLevelBlocks;
        }

        const blocks: ITopLevelBlockEntry[] = [];
        for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
            const section = sections[sectionIndex];
            for (let paragraphIndex = 0; paragraphIndex < section.children.length; paragraphIndex++) {
                blocks.push({
                    block: section.children[paragraphIndex],
                    sectionIndex,
                    paragraphIndex,
                });
            }
        }
        this._topLevelBlockSections = sections;
        this._topLevelBlocks = blocks;
        return blocks;
    }

    private _copySkeletonResources(
        source: IDocumentSkeletonCached,
        target: ISkeletonResourceReference,
        endIndexExclusive: number,
        lineCopies?: WeakMap<IDocumentSkeletonLine, IDocumentSkeletonLine>
    ): void {
        for (const [key, value] of source.skeHeaders) {
            target.skeHeaders.set(key, value);
        }
        for (const [key, value] of source.skeFooters) {
            target.skeFooters.set(key, value);
        }
        for (const [key, value] of source.skeListLevel ?? []) {
            target.skeListLevel?.set(key, getListLevelsBefore(value, endIndexExclusive));
        }
        for (const [key, value] of source.drawingAnchor ?? []) {
            const anchors = new Map<number, IDocumentSkeletonDrawingAnchor>();
            for (const [index, anchor] of value) {
                if (index < endIndexExclusive) {
                    const elements = lineCopies
                        ? anchor.elements.map((line) => lineCopies.get(line)).filter((line) => line != null)
                        : anchor.elements.slice();
                    anchors.set(index, { ...anchor, elements });
                }
            }
            target.drawingAnchor?.set(key, anchors);
        }
    }

    cancelIncrementalLayout(generation?: number): void {
        const state = this._activeLayout;
        if (state == null || (generation != null && state.generation !== generation)) {
            return;
        }

        state.cancelled = true;
        state.referencePagination?.return();
        if (state.retainReferenceCheckpoint && hasDocumentReferenceLayout(state.ctx.viewModel.getDataModel())) {
            // Main accumulates pending mutations against its acknowledged layout.
            // Before suffix reuse, the source and projection still describe that
            // same generation. Preserve them when typing interrupts a Worker slice.
            if (!state.invalidation || state.reusedTail || state.referencePagination || state.paginationRevision > 0) {
                this._referenceSourceCheckpoint = undefined;
                this._referenceProjectedCheckpoint = undefined;
            }
            this._lastCompleteSkeletonData = this._referenceSourceCheckpoint ?? null;
            this._skeletonData = this._lastCompleteSkeletonData;
            this._referenceLayoutSnapshot = undefined;
        }
        this._activeLayout = null;
        this._layoutProgress$.next(this._getLayoutProgress(state));
    }

    stepIncrementalLayout(
        generation: number,
        budgetMs = 8,
        maxWorkUnits = Number.POSITIVE_INFINITY
    ): IDocumentLayoutProgress {
        return this._stepIncrementalLayout(generation, budgetMs, true, maxWorkUnits);
    }

    /**
     * Publishes one completed page or a ready batch of continuous layout.
     * It never advances shaping or pagination work.
     */
    publishIncrementalLayoutBacklog(generation: number): IDocumentLayoutProgress {
        const state = this._activeLayout;
        if (
            state?.generation === generation &&
            state.mode === 'continuous' &&
            state.continuousPublicationScheduler == null
        ) {
            const progress = this._getLayoutProgress(state);
            this._layoutProgress$.next(progress);
            return progress;
        }
        return this._stepIncrementalLayout(generation, 0, false, Number.POSITIVE_INFINITY);
    }

    private _stepIncrementalLayout(
        generation: number,
        budgetMs: number,
        advanceLayout: boolean,
        maxWorkUnits: number
    ): IDocumentLayoutProgress {
        const state = this._activeLayout;
        if (state == null || state.generation !== generation || state.cancelled) {
            return {
                generation,
                publicationRevision: 0,
                didPublish: false,
                didPublishAnchor: false,
                publishedPageCount: 0,
                reason: 'edit',
                mode: state?.mode ?? 'paginated',
                complete: false,
                cancelled: true,
                anchorReady: false,
                laidOutThrough: -1,
                stableLaidOutThrough: -1,
                pageCount: 0,
                processedBlockCount: 0,
                totalBlockCount: 0,
                estimatedPageCount: 0,
                estimatedHeight: 0,
                elapsedTime: 0,
                maxBlockDuration: 0,
                interactionWindowComplete: false,
            };
        }

        const sliceStartedAt = getLayoutNow();
        const normalizedMaxWorkUnits = Number.isFinite(maxWorkUnits)
            ? Math.max(1, Math.floor(maxWorkUnits))
            : Number.POSITIVE_INFINITY;
        let blocksProcessed = 0;

        if (advanceLayout) {
            while (!state.complete && !state.cancelled) {
                const blockStartedAt = getLayoutNow();
                this._advanceIncrementalLayout(state);
                const blockFinishedAt = getLayoutNow();
                if (state.processedBlockCount > state.lastPublishedBlockCount) {
                    state.continuousPublicationScheduler?.markPending(blockFinishedAt);
                }
                const blockDuration = blockFinishedAt - blockStartedAt;
                state.maxBlockDuration = Math.max(state.maxBlockDuration, blockDuration);
                blocksProcessed++;
                if (state.pendingHyphenation != null || state.interactionWindowResume?.projectedParagraphOnly ||
                    (state.continuousInteraction && this._isPriorityAnchorReady(state))) {
                    break;
                }

                if (
                    !state.complete &&
                    state.ctx.skeleton.pages.length > state.tailConvergencePageCount
                ) {
                    state.tailConvergencePageCount = state.ctx.skeleton.pages.length;
                    if (this._tryConvergeUnaffectedTail(state)) {
                        break;
                    }
                }

                if (
                    blocksProcessed >= normalizedMaxWorkUnits ||
                    (blocksProcessed > 0 && getLayoutNow() - sliceStartedAt >= budgetMs)
                ) {
                    break;
                }
            }
        }

        if (
            advanceLayout &&
            !state.complete &&
            !state.cancelled &&
            state.ctx.skeleton.pages.length > state.tailConvergencePageCount
        ) {
            state.tailConvergencePageCount = state.ctx.skeleton.pages.length;
            this._tryConvergeUnaffectedTail(state);
        }

        const anchorReady = this._isPriorityAnchorReady(state);
        const pageCount = state.ctx.skeleton.pages.length;
        const shouldPublishPriority = state.priorityAnchor != null && anchorReady && !state.anchorPublished;
        // This resolution scans rendered flow, including spanning-table cells.
        // Its result is only used when the anchor can actually be published.
        const currentPriorityPageIndex = shouldPublishPriority
            ? this._findPublishablePriorityPageIndex(state)
            : -1;
        // A local edit can move the caret onto an adjacent physical page. Publishing
        // only through its page in the previous complete skeleton leaves the new
        // caret page private to the layout session and makes selection recreation
        // fail even though the anchor itself is already stable.
        const priorityPublishedPageCount = Math.max(
            state.priorityPageIndex + 1,
            currentPriorityPageIndex + 1
        );
        const stableComputedPageCount = state.complete
            ? pageCount
            : Math.max(
                Math.max(0, pageCount - 1),
                state.interactionPageComplete ? state.priorityPageIndex + 1 : 0
            );
        // Continuous layout merges its internal page fragments into a single published page.
        // During a warm field pass, Main already has the previous canonical pages.
        // The edited anchor can publish immediately. Drain subsequent pages once
        // their field text has converged, avoiding a second provisional suffix.
        const hasStablePageToPublish = state.mode === 'paginated' &&
            !(state.reason === 'edit' && state.retainReferenceCheckpoint && state.referencePagination && !state.complete) &&
            stableComputedPageCount > state.lastPublishedPageCount;
        const hasStableBlockToPublish = state.mode === 'continuous' &&
            state.processedBlockCount > state.lastPublishedBlockCount;
        const suppressPreAnchorPublication =
            state.reason === 'edit' &&
            state.priorityAnchor != null &&
            !state.anchorPublished;
        const publishedPageCount = state.mode === 'continuous'
            ? pageCount
            : state.complete
                ? state.reusedTail
                    ? pageCount
                    : shouldPublishPriority
                        ? Math.max(state.lastPublishedPageCount, priorityPublishedPageCount)
                        : Math.min(pageCount, state.lastPublishedPageCount + 1)
                : shouldPublishPriority
                    ? Math.max(state.lastPublishedPageCount, priorityPublishedPageCount)
                    : Math.min(stableComputedPageCount, state.lastPublishedPageCount + 1);
        let didPublish = false;
        let didPublishAnchor = false;
        if (
            !state.cancelled &&
            // Page-field retries are provisional until pagination and printed labels converge.
            (state.ctx.fieldCountCandidates == null || state.complete) &&
            (!suppressPreAnchorPublication || shouldPublishPriority || state.complete) &&
            (shouldPublishPriority || state.complete || hasStablePageToPublish || (
                hasStableBlockToPublish && this._isContinuousPublicationReady(state)
            ))
        ) {
            if (state.mode === 'paginated') {
                this._finalizePaginatedPagesForPublication(state, publishedPageCount);
            }
            const isFinalPublication = state.complete && publishedPageCount >= pageCount;
            if (isFinalPublication) {
                this._lastCompleteSkeletonData = state.ctx.skeleton;
                this._completedHeadingCollapseSignature = this._getHeadingCollapseSignature();
                this._completedPageCount = state.ctx.skeleton?.pages.length;
                this._pendingInvalidationAnchor = null;
            }
            this._skeletonData = isFinalPublication
                ? state.ctx.skeleton
                : !this._isolateIncrementalPublications && state.mode === 'paginated'
                    ? this._createSharedPublishablePartialSkeleton(state, publishedPageCount)
                    : this._createPublishablePartialSkeleton(state, publishedPageCount);
            this._publishedHeadingCollapseSignature = this._getHeadingCollapseSignature();
            this._paginationMetrics = state.ctx.paginationMetrics ?? null;
            this._dirty$.next(true);
            didPublish = true;
            didPublishAnchor = shouldPublishPriority;
            state.publicationRevision++;
            state.anchorPublished ||= shouldPublishPriority;
            state.lastPublishedPageCount = state.mode === 'continuous'
                ? Math.min(1, publishedPageCount)
                : publishedPageCount;
            state.lastPublishedBlockCount = state.processedBlockCount;
            state.continuousPublicationScheduler?.reset();
        }

        const progress = this._getLayoutProgress(state, didPublish, didPublishAnchor);
        this._layoutProgress$.next(progress);

        if (progress.complete || state.cancelled) {
            this._activeLayout = null;
        }

        return progress;
    }

    private _isContinuousPublicationReady(state: IIncrementalLayoutState): boolean {
        const scheduler = state.continuousPublicationScheduler;
        // The initial output starts rendering immediately. Only later stable blocks are batched.
        return scheduler == null || state.publicationRevision === 0 ||
            scheduler.isReady(state.processedBlockCount - state.lastPublishedBlockCount, getLayoutNow(), state.lastPublishedBlockCount, state.totalBlockCount - state.lastPublishedBlockCount);
    }

    private _createPublishablePartialSkeleton(
        state: IIncrementalLayoutState,
        publishedPageCount: number
    ): IDocumentSkeletonCached {
        if (state.continuousInteraction) {
            this._continuousViewportState = state;
            return this._publishContinuousInteraction(state, state.continuousInteraction);
        }
        const source = state.ctx.skeleton;
        const previous = state.publicationBaseSkeleton;
        const preservesPreviousPagination =
            state.mode === 'paginated' &&
            state.priorityAnchor != null &&
            state.priorityPageIndex >= 0 &&
            previous != null;
        const stablePages = source.pages.slice(0, state.stablePageCount);
        if (state.mode === 'continuous' && this._batchContinuousPublications && !this._isolateIncrementalPublications) {
            state.continuousPublicationCache ??= { divides: new WeakMap(), tableRows: new WeakMap() };
        }
        const activePages = source.pages
            .slice(state.stablePageCount, Math.max(state.stablePageCount, publishedPageCount))
            .map((page) => clonePageFlow(page, state.continuousPublicationCache, state.stableLaidOutThrough));
        const startIndex = stablePages.at(-1)?.ed ?? -1;

        if (state.mode !== 'paginated' || state.finalizedPageCount < publishedPageCount) {
            updateBlockIndex(activePages, startIndex, state.ctx.docsConfig.documentCompatibilityPolicy);
        }
        // Continuous sections are represented as same-number page fragments while
        // layout is in progress. Final layout merges them before publication; do
        // the same on cloned foreground pages so the temporary page list has the
        // same physical-page identity as the previous complete skeleton.
        mergeContinuousDuplicatePages(activePages, state.mode === 'continuous');
        if (state.mode === 'continuous') {
            // Inline objects otherwise appear only when the complete tail is finalized.
            // Position publication-owned copies without moving the active layout's objects.
            const paragraphConfigCache = new Map([...state.ctx.paragraphConfigCache].map(([segmentId, configs]) => [
                segmentId,
                new Map([...configs].map(([index, config]) => [index, config.paragraphInlineSkeDrawings?.size
                    ? {
                        ...config,
                        paragraphInlineSkeDrawings: new Map([...config.paragraphInlineSkeDrawings].map(([id, drawing]) => [id, { ...drawing }])),
                    }
                    : config])),
            ]));
            updateInlineDrawingCoordsAndBorder({ ...state.ctx, paragraphConfigCache }, activePages);
        }

        const flowPages = [...stablePages, ...activePages];
        const currentPriorityPageIndex = state.priorityAnchor == null
            ? -1
            : this._findBodyPageIndex(flowPages, state.priorityAnchor);
        const previousPriorityPage = previous?.pages[state.priorityPageIndex];
        let publishedFlowPages = flowPages;
        if (
            preservesPreviousPagination &&
            !(state.interactionPageComplete && currentPriorityPageIndex === state.priorityPageIndex) &&
            currentPriorityPageIndex >= 0 &&
            publishedPageCount <= state.priorityPageIndex + 1
        ) {
            // A spanning table can temporarily paginate into extra fragments while
            // foreground layout is advancing toward the edit anchor. Publishing
            // those fragments changes the physical page beneath the viewport even
            // though every fragment is before the edited page. Keep the previously
            // completed bridge pages and atomically replace only the physical page
            // that contains the anchor. Background layout can then reconcile the
            // complete tail without making the caret page jump in the meantime.
            const retainedBridgePages = previous.pages
                .slice(state.stablePageCount, state.priorityPageIndex)
                .map(clonePageFlowForPublish);
            const priorityPage = clonePageFlowForPublish(flowPages[currentPriorityPageIndex]);
            const priorityPageStartIndex = retainedBridgePages.at(-1)?.ed ?? stablePages.at(-1)?.ed ?? -1;

            updateBlockIndex(
                [priorityPage],
                priorityPageStartIndex,
                state.ctx.docsConfig.documentCompatibilityPolicy
            );
            if (previousPriorityPage != null) {
                priorityPage.pageNumber = previousPriorityPage.pageNumber;
            }
            publishedFlowPages = [...stablePages, ...retainedBridgePages, priorityPage];
        }
        const unpublishedPageStart = Math.max(state.priorityPageIndex + 1, publishedPageCount);
        const currentPriorityPage = publishedFlowPages[state.priorityPageIndex];
        const mutationDelta = state.invalidation == null ? 0 : state.invalidation.newEnd - state.invalidation.oldEnd;
        const canRetainInteractionPages =
            preservesPreviousPagination &&
            state.reason === 'edit' &&
            state.reuseUnaffectedTail === false &&
            state.invalidation != null &&
            previousPriorityPage != null &&
            currentPriorityPage != null &&
            hasReusablePaginatedTailBoundary(
                previousPriorityPage,
                currentPriorityPage,
                state.invalidation,
                state.allowMetadataOnlyStructuralTailReuse
            );
        // Main publishes the edited page immediately so text input paints in the
        // command turn. When that page exits with the same pagination geometry,
        // keep only the nearby previous pages on screen until Worker handoff.
        // This is bounded O(1) presentation reuse, not the O(document pages)
        // canonical tail reuse deliberately disabled for the input path.
        const interactionPageSources = previous?.pages.slice(
            unpublishedPageStart,
            Math.min(previous.pages.length, state.priorityPageIndex + INTERACTION_PAGE_WINDOW_SIZE)
        ) ?? [];
        const retainedInteractionPages = canRetainInteractionPages
            ? interactionPageSources
                .map((page) => {
                    const retainedPage = clonePageFlowForPublish(page);
                    shiftPageCharacterOffsets(retainedPage, mutationDelta);
                    return retainedPage;
                })
            : [];
        // A wrap or paragraph split invalidates the next page's caret geometry,
        // but replacing its already-visible content with skeleton lines in the
        // input frame is unnecessarily disruptive. Keep a cloned, explicitly
        // non-interactive visual preview until Main or Worker publishes that page.
        const previewInteractionPages = !canRetainInteractionPages &&
            preservesPreviousPagination &&
            state.reason === 'edit' &&
            state.reuseUnaffectedTail === false &&
            state.invalidation != null
            ? interactionPageSources.map((page) => clonePageLayoutPreviewForPublish(page, mutationDelta))
            : [];
        const placeholderPages = preservesPreviousPagination
            ? previous.pages
                .slice(
                    unpublishedPageStart +
                    retainedInteractionPages.length +
                    previewInteractionPages.length
                )
                .map(clonePageLayoutPlaceholderForPublish)
            : [];
        const published: IDocumentSkeletonCached = {
            ...source,
            pages: [
                ...publishedFlowPages,
                ...retainedInteractionPages,
                ...previewInteractionPages,
                ...placeholderPages,
            ],
        };
        const publishedActivePages = publishedFlowPages.slice(stablePages.length);
        setPageParent([
            ...publishedActivePages,
            ...retainedInteractionPages,
            ...previewInteractionPages,
            ...placeholderPages,
        ], published);

        return published;
    }

    private _createSharedPublishablePartialSkeleton(
        state: IIncrementalLayoutState,
        publishedPageCount: number
    ): IDocumentSkeletonCached {
        const source = state.ctx.skeleton;
        const previous = state.publicationBaseSkeleton;
        let publishedPages = source.pages.slice(0, publishedPageCount);
        if (
            state.priorityAnchor == null ||
            state.priorityPageIndex < 0 ||
            previous == null
        ) {
            return { ...source, pages: publishedPages };
        }
        const currentPriorityPageIndex = this._findBodyPageIndex(
            source.pages,
            state.priorityAnchor
        );
        if (
            currentPriorityPageIndex >= 0 &&
            publishedPageCount <= state.priorityPageIndex + 1
        ) {
            const priorityPage = source.pages[currentPriorityPageIndex];
            const previousPriorityPage = previous.pages[state.priorityPageIndex];
            publishedPages = [
                ...source.pages.slice(0, state.stablePageCount),
                ...previous.pages.slice(state.stablePageCount, state.priorityPageIndex),
                previousPriorityPage == null
                    ? priorityPage
                    : { ...priorityPage, pageNumber: previousPriorityPage.pageNumber },
            ];
        }
        publishedPages.push(...previous.pages
            .slice(Math.max(state.priorityPageIndex + 1, publishedPageCount))
            .map(clonePageLayoutPlaceholderForPublish));
        return {
            ...source,
            pages: publishedPages,
        };
    }

    private _findPublishablePriorityPageIndex(state: IIncrementalLayoutState): number {
        const anchor = state.priorityAnchor;
        if (anchor == null) {
            return -1;
        }

        const directPageIndex = this._findBodyPageIndex(state.ctx.skeleton.pages, anchor);
        if (directPageIndex >= 0 || state.mode !== 'paginated') {
            return directPageIndex;
        }

        // Continuation pages keep block-relative indexes until publication. Resolve
        // the post-edit caret against finalized clones so an edit that moves it to
        // an adjacent page publishes that page, without exposing unrelated tail
        // pages or mutating the active layout session prematurely.
        const stablePages = state.ctx.skeleton.pages.slice(0, state.stablePageCount);
        const activePages = state.ctx.skeleton.pages
            .slice(state.stablePageCount)
            .map(clonePageFlowForPublish);
        updateBlockIndex(
            activePages,
            stablePages.at(-1)?.ed ?? -1,
            state.ctx.docsConfig.documentCompatibilityPolicy
        );
        return this._findBodyPageIndex([...stablePages, ...activePages], anchor);
    }

    private _finalizePaginatedPagesForPublication(
        state: IIncrementalLayoutState,
        publishedPageCount: number
    ): void {
        const { ctx } = state;
        const endPageIndex = state.reusedTail
            ? Math.min(publishedPageCount, state.priorityPageIndex + 1)
            : publishedPageCount;
        const pages = ctx.skeleton.pages.slice(state.finalizedPageCount, endPageIndex);
        if (pages.length > 0) {
            const startIndex = ctx.skeleton.pages[state.finalizedPageCount - 1]?.ed ?? -1;
            updateBlockIndex(pages, startIndex, ctx.docsConfig.documentCompatibilityPolicy);
            updateInlineDrawingCoordsAndBorder(ctx, pages);
            const previousPageIndex = state.finalizedPageCount - 1;
            if (previousPageIndex >= 0 && previousPageIndex < state.stablePageCount) {
                const previousPage = clonePageFlowForPublish(ctx.skeleton.pages[previousPageIndex]);
                previousPage.parent = ctx.skeleton;
                ctx.skeleton.pages[previousPageIndex] = previousPage;
            }
            updateParagraphBorders(
                ctx,
                ctx.skeleton.pages.slice(
                    Math.max(0, state.finalizedPageCount - 1),
                    Math.min(ctx.skeleton.pages.length, endPageIndex + 1)
                ),
                pages
            );
        }
        if (state.complete && publishedPageCount >= ctx.skeleton.pages.length) {
            updateParagraphBorders(ctx, ctx.skeleton.pages);
        }
        state.finalizedPageCount = state.reusedTail
            ? publishedPageCount
            : Math.max(state.finalizedPageCount, endPageIndex);
    }

    getLayoutProgress(): Nullable<IDocumentLayoutProgress> {
        return this._activeLayout == null
            ? this._externalLayoutProgress
            : this._getLayoutProgress(this._activeLayout);
    }

    /**
     * Opens a presentation barrier before an external executor starts layout.
     * The Main interaction snapshot remains authoritative inside its protected
     * page or block range while the external executor publishes a newer tail.
     */
    beginExternalLayout(options: {
        reason: DocumentLayoutReason;
        protectedRange?: IDocumentLayoutProtectedRange;
    }): void {
        this._continuousViewportState = undefined;
        this.cancelIncrementalLayout();
        this._paginatedDraft = undefined;
        const pages = this._skeletonData?.pages ?? [];
        const protectedRange = options.protectedRange;
        const protectedPageRange: IDocumentLayoutProtectedPageRange | undefined = protectedRange?.mode === 'paginated'
            ? protectedRange
            : undefined;
        if (protectedPageRange == null) {
            this._externalProtectedPages = null;
        } else {
            const protectedPages = new Map<number, {
                page: IDocumentSkeletonPage;
                checkpoint: string;
            }>();
            for (
                let pageIndex = protectedPageRange.startPageIndex;
                pageIndex <= protectedPageRange.endPageIndex;
                pageIndex++
            ) {
                const page = pages[pageIndex];
                if (page == null || page.isLayoutPlaceholder || page.isMaterializationPlaceholder) {
                    continue;
                }
                protectedPages.set(pageIndex, {
                    page,
                    checkpoint: serializePaginatedContinuationCheckpoint(serializeDocumentSkeletonPage(page)),
                });
            }
            this._externalProtectedPages = {
                range: protectedPageRange,
                pages: protectedPages,
                divergenceStartPageIndex: null,
                pendingPages: new Map(),
                publishedPageIndexes: new Set(),
            };
        }
        this._externalContinuousTablePatches = undefined;
        this._externalProtectedContinuousLayout = protectedRange?.mode === 'continuous'
            ? {
                range: protectedRange,
                drawingAnchorOffsets: indexDrawingAnchorOffsets(this._docViewModel.getBody()),
            }
            : null;
        const dataModel = this.getViewModel().getDataModel();
        const mode: DocumentLayoutMode = dataModel.documentStyle.documentFlavor === DocumentFlavor.MODERN
            ? 'continuous'
            : 'paginated';
        const totalBlockCount = this._getTopLevelBlocks(this.getViewModel().getChildren()).length;
        const firstPage = pages[0];
        this._externalLayoutProgress = {
            generation: ++this._layoutGeneration,
            publicationRevision: 0,
            didPublish: false,
            didPublishAnchor: false,
            // Retained geometry preserves the viewport, not progress for this new layout.
            publishedPageCount: 0,
            reason: options.reason,
            mode,
            complete: false,
            cancelled: false,
            anchorReady: false,
            laidOutThrough: -1,
            stableLaidOutThrough: -1,
            pageCount: pages.length,
            processedBlockCount: 0,
            totalBlockCount,
            estimatedPageCount: pages.length,
            estimatedHeight: mode === 'continuous'
                ? firstPage?.height ?? 0
                : pages.length * ((firstPage?.pageHeight ?? firstPage?.height ?? 0) + 14),
            elapsedTime: 0,
            maxBlockDuration: 0,
            interactionWindowComplete: false,
        };
        this._layoutProgress$.next(this._externalLayoutProgress);
    }

    cancelExternalLayout(): void {
        this._paginatedDraft = undefined;
        this._externalLayoutProgress = null;
        this._externalProtectedPages = null;
        this._externalProtectedContinuousLayout = null;
        this._externalContinuousTablePatches = undefined;
    }

    /**
     * Whether this skeleton owns a fully finalized layout that can be used as
     * stable geometry while a later incremental generation is still running.
     */
    hasCompleteLayout(): boolean {
        return this._lastCompleteSkeletonData != null;
    }

    getSkeletonData() {
        return this._skeletonData;
    }

    /** Invalidate measurements captured before the requested fonts finished loading. */
    invalidateFontMetrics(fontStyles: readonly string[]): void {
        for (const fontStyle of new Set(fontStyles)) {
            FontCache.clearFontMeasureCache(fontStyle);
        }
        this.makeDirty(true);
    }

    /**
     * Refreshes Custom Block viewport-only metrics without rebuilding document flow.
     * Pure presentation metrics are published as one batch. Flow metrics are only
     * replaced for compatible drawings; incompatible drawings retain their stable
     * flow geometry while callers schedule a normal layout generation.
     */
    refreshCustomBlockPresentationViewports(): IDocumentCustomBlockPresentationRefreshResult {
        const skeletonData = this._skeletonData;
        if (skeletonData == null) {
            return { didRefresh: false, requiresLayout: false };
        }

        const unitId = this._docViewModel.getDataModel().getUnitId();
        const updates: Array<{
            drawing: IDocumentSkeletonDrawing;
            flowCompatible: boolean;
            viewport: IDocsCustomBlockRenderViewport;
        }> = [];
        let requiresLayout = false;

        for (const page of skeletonData.pages) {
            if (page.isLayoutPlaceholder || page.isMaterializationPlaceholder) {
                continue;
            }

            for (const drawing of page.skeDrawings.values()) {
                if (drawing.customBlockRenderViewport == null) {
                    continue;
                }

                const fallbackWidth = drawing.drawingOrigin.docTransform.size.width ?? drawing.width;
                const fallbackHeight = drawing.drawingOrigin.docTransform.size.height ?? drawing.height;
                const viewport = getDocsCustomBlockRenderViewport(unitId, drawing.drawingId, {
                    blockLeft: drawing.aLeft,
                    fallbackHeight,
                    fallbackWidth,
                    pageMarginLeft: page.marginLeft,
                    pageMarginRight: page.marginRight,
                    pageWidth: page.pageWidth,
                });
                if (viewport == null) {
                    continue;
                }
                const flowCompatible = isSameLayoutMetric(viewport.width, drawing.width) &&
                    isSameLayoutMetric(viewport.height, drawing.height);
                requiresLayout ||= !flowCompatible;
                updates.push({ drawing, flowCompatible, viewport });
            }
        }

        for (const { drawing, flowCompatible, viewport } of updates) {
            const currentViewport = drawing.customBlockRenderViewport;
            drawing.customBlockRenderViewport = {
                bleedLeft: viewport.bleedLeft,
                bleedWidth: viewport.bleedWidth,
                contentHeight: flowCompatible ? viewport.contentHeight : currentViewport?.contentHeight,
                contentWidth: flowCompatible ? viewport.contentWidth : currentViewport?.contentWidth,
                height: flowCompatible ? viewport.height : currentViewport?.height,
                pageContentWidth: flowCompatible ? viewport.pageContentWidth : currentViewport?.pageContentWidth,
                viewScale: viewport.viewScale,
                viewportHeight: viewport.viewportHeight,
            };
        }
        if (updates.length > 0) {
            if (this._appliedContinuousWorkerLayout?.skeleton === skeletonData) {
                this._appliedContinuousWorkerLayout = null;
            }
            this._dirty$.next(true);
        }

        return { didRefresh: updates.length > 0, requiresLayout };
    }

    getAppliedPaginatedLayoutVersion(): string | undefined {
        return this._appliedPaginatedLayout?.version;
    }

    getAppliedContinuousLayoutVersion(): string | undefined {
        return this._appliedContinuousWorkerLayout?.version;
    }

    applyLayoutPublication(
        publication: IDocumentLayoutGeometryPublication,
        progress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange
    ): IDocumentLayoutApplyResult {
        const pageUpdates = publication.kind === 'page' ? this._resolvePaginatedPages(publication, progress, materializedPageRange) : undefined;
        if (pageUpdates === null) return { didReplaceProtectedPages: false, requiresFullPublication: true };
        if (publication.kind === 'page' && publication.referenceLayout !== undefined) {
            this._referenceLayoutSnapshot = publication.referenceLayout === null
                ? undefined
                : applyReferenceLayoutPatch(this._docViewModel.getSnapshot(), publication.referenceLayout) as IDocumentData;
        }
        const protectedContinuousLayout = publication.kind === 'block'
            ? this._externalProtectedContinuousLayout
            : null;
        const baseVersion = publication.kind === 'block' ? publication.block.baseLayoutVersion : undefined;
        const applied = this._appliedContinuousWorkerLayout;
        if (baseVersion != null && applied?.version !== baseVersion) {
            this._appliedContinuousWorkerLayout = null;
            return { didReplaceProtectedPages: false, requiresFullPublication: true };
        }

        if (publication.kind === 'block' && publication.block.tableOrder == null && !progress.complete) {
            this._externalContinuousTablePatches ??= new WeakMap();
        }
        const tablePatches = this._externalContinuousTablePatches;
        let stagedWorkerLayout = protectedContinuousLayout?.workerLayout;
        if (protectedContinuousLayout != null && publication.kind === 'block') {
            const { pageIndex } = publication.block;
            if (stagedWorkerLayout == null) {
                const baseline = baseVersion == null ? undefined : applied?.skeleton;
                if (baseVersion != null && baseline?.pages[pageIndex] == null) {
                    return { didReplaceProtectedPages: false, requiresFullPublication: true };
                }
                stagedWorkerLayout = {
                    baseline,
                    draft: baseline == null ? createExternalLayoutSkeleton(publication) : forkContinuousLayoutSkeleton(baseline, pageIndex),
                };
                protectedContinuousLayout.workerLayout = stagedWorkerLayout;
            }
            const { draft, baseline } = stagedWorkerLayout;
            if (baseline != null && applied?.skeleton !== baseline) {
                protectedContinuousLayout.workerLayout = undefined;
                return { didReplaceProtectedPages: false, requiresFullPublication: true };
            }
            updateExternalLayoutExtent(draft, publication);
            this._applyExternalLayoutResources(draft, publication.resources);
            const page = applyDocumentSkeletonContinuousBlock(draft, publication.block, this._docViewModel.getSnapshot(), {
                staging: true,
                tablePatches,
            });
            if (!progress.complete) {
                const foregroundUpdate = this._publishProtectedWorkerFlow(
                    publication,
                    page,
                    stagedWorkerLayout,
                    protectedContinuousLayout.range.endOffset,
                    protectedContinuousLayout.drawingAnchorOffsets
                );
                const visibleProgress = foregroundUpdate?.didPublishEmbeddedGeometry
                    ? { ...progress, didPublishEmbeddedGeometry: true }
                    : progress;
                this._externalLayoutProgress = visibleProgress;
                if (foregroundUpdate != null) {
                    this._publishedHeadingCollapseSignature = this._getHeadingCollapseSignature();
                    this._dirty$.next(true);
                }
                this._layoutProgress$.next(visibleProgress);
                return { didReplaceProtectedPages: false };
            }
            attachContinuousLayoutGeometry(page);
        }

        const skeletonData = stagedWorkerLayout?.draft ??
            (baseVersion == null ? this._skeletonData : applied?.skeleton) ??
            createExternalLayoutSkeleton(publication);
        if (applied?.skeleton === skeletonData) {
            // Consuming the complete layout for a patch invalidates its old version.
            this._appliedContinuousWorkerLayout = null;
            if (!progress.complete && this._lastCompleteSkeletonData === skeletonData) {
                this._lastCompleteSkeletonData = null;
            }
        }
        updateExternalLayoutExtent(skeletonData, publication);
        if (publication.kind === 'block') {
            if (stagedWorkerLayout == null) {
                this._applyExternalLayoutResources(skeletonData, publication.resources);
                applyDocumentSkeletonContinuousBlock(skeletonData, publication.block, this._docViewModel.getSnapshot(), { tablePatches });
            }
        } else {
            this._applyExternalLayoutResources(skeletonData, publication.resources);
            this._applyPublishedPages(skeletonData, pageUpdates!, progress, materializedPageRange);
        }
        if (publication.kind === 'page' && progress.didPublishAnchor && !progress.complete) {
            this._markUnpublishedPages(skeletonData, progress, materializedPageRange);
        }
        const protectedPages = this._externalProtectedPages;
        const didReplaceProtectedPages = progress.complete && (
            protectedPages?.divergenceStartPageIndex != null ||
            stagedWorkerLayout != null
        );
        if (progress.complete) {
            this._completeExternalLayout(skeletonData, publication, progress.pageCount);
        }

        this._skeletonData = skeletonData;
        this._externalLayoutProgress = progress.complete ? null : progress;
        this._publishedHeadingCollapseSignature = this._getHeadingCollapseSignature();
        this._dirty$.next(true);
        this._layoutProgress$.next(progress);
        return { didReplaceProtectedPages };
    }

    private _applyPublishedPages(
        skeletonData: IDocumentSkeletonCached,
        pageUpdates: IDocumentLayoutPagePublication[],
        progress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange
    ): void {
        const protectedPages = this._externalProtectedPages;
        if (protectedPages?.range.releaseOnReferenceProjection && (progress.complete || (progress.paginationRevision ?? 0) > 0)) {
            // A source pass may carry the imported field text. Once a projected page
            // arrives it is authoritative for this untouched page, including its caret.
            for (const { pageIndex } of pageUpdates) {
                protectedPages.pages.delete(pageIndex);
                protectedPages.pendingPages.delete(pageIndex);
            }
        }
        for (const pagePublication of pageUpdates) {
            const protectedPage = protectedPages?.pages.get(pagePublication.pageIndex);
            protectedPages?.publishedPageIndexes.add(pagePublication.pageIndex);
            // Reuse the Main page object only when the complete page geometry is
            // continuation-compatible. A divergent page inside the interaction
            // window stays behind the presentation barrier, while canonical pages
            // beyond that window remain independent and can publish progressively.
            // Completion replaces only the protected divergent pages atomically.
            if (protectedPage != null && protectedPages != null) {
                skeletonData.pages[pagePublication.pageIndex] = protectedPage.page;
                if (
                    protectedPages.range.releaseOnReferenceProjection ||
                    (this._referenceLayoutSnapshot != null && (progress.paginationRevision ?? 0) > 0) ||
                    protectedPage.checkpoint !==
                    serializePaginatedContinuationCheckpoint(pagePublication.page)
                ) {
                    const hydratedPage = hydrateDocumentSkeletonPage(
                        pagePublication.page,
                        skeletonData,
                        this.getLayoutSnapshot()
                    );
                    protectedPages.divergenceStartPageIndex = Math.min(
                        protectedPages.divergenceStartPageIndex ?? pagePublication.pageIndex,
                        pagePublication.pageIndex
                    );
                    protectedPages.pendingPages.set(pagePublication.pageIndex, hydratedPage);
                }
            } else if (
                materializedPageRange == null ||
                (
                    pagePublication.pageIndex >= materializedPageRange.startPageIndex &&
                    pagePublication.pageIndex <= materializedPageRange.endPageIndex
                )
            ) {
                skeletonData.pages[pagePublication.pageIndex] = hydrateDocumentSkeletonPage(
                    pagePublication.page,
                    skeletonData,
                    this.getLayoutSnapshot()
                );
            } else {
                skeletonData.pages[pagePublication.pageIndex] = hydrateDocumentSkeletonPageMaterializationPlaceholder(
                    pagePublication.page,
                    skeletonData
                );
            }
        }
        if (materializedPageRange != null) {
            this._compactMaterializedPages(skeletonData, materializedPageRange);
        }
    }

    private _markUnpublishedPages(
        skeletonData: IDocumentSkeletonCached,
        progress: IDocumentLayoutProgress,
        materializedPageRange?: IDocumentLayoutPageRange
    ): void {
        const placeholderPages: IDocumentSkeletonPage[] = [];
        for (let pageIndex = progress.publishedPageCount; pageIndex < skeletonData.pages.length; pageIndex++) {
            const currentPage = skeletonData.pages[pageIndex];
            if (currentPage == null || currentPage.isLayoutPlaceholder) {
                continue;
            }
            const protectedRange = this._externalProtectedPages?.range;
            if (
                protectedRange != null &&
                pageIndex >= protectedRange.startPageIndex &&
                pageIndex <= protectedRange.endPageIndex
            ) {
                continue;
            }

            // Keep visible edit previews non-interactive until the Worker publishes each page.
            const keepPreview = progress.reason === 'edit' &&
                materializedPageRange != null &&
                pageIndex >= materializedPageRange.startPageIndex &&
                pageIndex <= materializedPageRange.endPageIndex &&
                !currentPage.isMaterializationPlaceholder &&
                currentPage.sections.length > 0;
            const placeholderPage = keepPreview
                ? clonePageLayoutPreviewForPublish(currentPage, 0)
                : clonePageLayoutPlaceholderForPublish(currentPage);
            skeletonData.pages[pageIndex] = placeholderPage;
            placeholderPages.push(placeholderPage);
        }
        setPageParent(placeholderPages, skeletonData);
    }

    private _completeExternalLayout(
        skeletonData: IDocumentSkeletonCached,
        publication: IDocumentLayoutGeometryPublication,
        pageCount: number
    ): void {
        const protectedPages = this._externalProtectedPages;
        if (protectedPages?.divergenceStartPageIndex != null) {
            for (
                let pageIndex = protectedPages.divergenceStartPageIndex;
                pageIndex < pageCount;
                pageIndex++
            ) {
                const pendingPage = protectedPages.pendingPages.get(pageIndex);
                if (pendingPage == null) {
                    if (!protectedPages.publishedPageIndexes.has(pageIndex)) {
                        throw new Error(
                            `Paginated layout Worker completed without publishing page ${pageIndex} after a divergent Main boundary.`
                        );
                    }
                    continue;
                }
                skeletonData.pages[pageIndex] = pendingPage;
            }
        }
        skeletonData.pages.length = pageCount;
        if (publication.resources.skeListLevel != null) {
            skeletonData.skeListLevel = new Map(
                publication.resources.skeListLevel.map(([listId, levels]) => [
                    listId,
                    Array.from(
                        levels,
                        (level) => [...(level ?? [])]
                    ),
                ])
            );
        }
        if (publication.resources.drawingAnchor != null) {
            skeletonData.drawingAnchor = hydrateDrawingAnchors(
                publication.resources.drawingAnchor
            );
        }
        setPageParent(skeletonData.pages, skeletonData);
        const draft = this._paginatedDraft?.pages;
        if (draft) draft.length = pageCount;
        this._appliedPaginatedLayout = publication.kind === 'page' && publication.completedLayoutVersion && draft &&
            Array.from(draft).every((page) => page != null)
            ? { version: publication.completedLayoutVersion, pages: draft }
            : undefined;
        this._paginatedDraft = undefined;
        const completedVersion = publication.kind === 'block' ? publication.block.completedLayoutVersion : undefined;
        this._appliedContinuousWorkerLayout = completedVersion == null
            ? null
            : { version: completedVersion, skeleton: skeletonData };
        if (publication.kind === 'block') {
            this._continuousBodyText.set(skeletonData, this._docViewModel.getBody()?.dataStream ?? '');
        }
        this._continuousViewportState = undefined;
        this._continuousPreview = undefined;
        this._lastCompleteSkeletonData = skeletonData;
        this._completedHeadingCollapseSignature = this._getHeadingCollapseSignature();
        this._completedPageCount = skeletonData.pages.length;
        this._pendingInvalidationAnchor = null;
        this._externalProtectedPages = null;
        this._externalProtectedContinuousLayout = null;
        this._externalContinuousTablePatches = undefined;
    }

    private _resolvePaginatedPages(
        publication: Extract<IDocumentLayoutGeometryPublication, { kind: 'page' }>,
        progress: IDocumentLayoutProgress,
        visible?: IDocumentLayoutPageRange
    ): IDocumentLayoutPagePublication[] | null {
        const base = this._appliedPaginatedLayout;
        if (publication.baseLayoutVersion != null && publication.baseLayoutVersion !== base?.version) return null;
        if (this._paginatedDraft?.generation !== progress.generation) {
            this._paginatedDraft = { generation: progress.generation, pages: base?.pages.slice() ?? [], revisions: new Map() };
        }
        const draft = this._paginatedDraft;
        const updates = publication.pages.slice();
        const keep = (index: number) => !visible || (index >= visible.startPageIndex && index <= visible.endPageIndex);
        for (const range of publication.reusedPages ?? []) {
            for (let index = range.start; index < range.end; index++) {
                const revision = range.publicationRevision;
                if (revision != null && draft.revisions.get(index) !== revision) return null;
                const original = revision == null ? base?.pages[index] : draft.pages[index];
                if (!original) return null;
                let page = keep(index) ? original : compactPaginatedPage(original);
                if (range.offsetDelta) {
                    page = structuredClone(page);
                    shiftPageCharacterOffsets(page, range.offsetDelta);
                }
                updates.push({ pageIndex: index, page });
            }
        }
        for (const { pageIndex, page } of updates) {
            draft.pages[pageIndex] = keep(pageIndex) ? page : compactPaginatedPage(page);
            draft.revisions.set(pageIndex, progress.publicationRevision);
        }
        return updates;
    }

    applyLayoutPagePublication(
        publication: IDocumentLayoutPagePublication,
        materializedPageRange: IDocumentLayoutPageRange
    ): boolean {
        const skeletonData = this._skeletonData;
        if (skeletonData == null || publication.pageIndex >= skeletonData.pages.length) {
            return false;
        }

        skeletonData.pages[publication.pageIndex] = hydrateDocumentSkeletonPage(
            publication.page,
            skeletonData,
            this.getLayoutSnapshot()
        );
        const baseline = this._appliedPaginatedLayout;
        if (baseline && !this._externalLayoutProgress) {
            baseline.pages[publication.pageIndex] = publication.page;
            for (let index = 0; index < baseline.pages.length; index++) {
                if (index < materializedPageRange.startPageIndex || index > materializedPageRange.endPageIndex) {
                    baseline.pages[index] = compactPaginatedPage(baseline.pages[index]);
                }
            }
        }
        this._compactMaterializedPages(skeletonData, materializedPageRange);
        this._dirty$.next(true);
        this._layoutPageMaterialized$.next();
        return true;
    }

    private _compactMaterializedPages(
        skeletonData: IDocumentSkeletonCached,
        materializedPageRange: IDocumentLayoutPageRange
    ): void {
        const placeholders: IDocumentSkeletonPage[] = [];
        for (let pageIndex = 0; pageIndex < skeletonData.pages.length; pageIndex++) {
            if (
                pageIndex >= materializedPageRange.startPageIndex &&
                pageIndex <= materializedPageRange.endPageIndex
            ) {
                continue;
            }
            const page = skeletonData.pages[pageIndex];
            if (page.isLayoutPlaceholder || page.isMaterializationPlaceholder) {
                continue;
            }
            const placeholder = clonePageMaterializationPlaceholderForPublish(page);
            skeletonData.pages[pageIndex] = placeholder;
            placeholders.push(placeholder);
        }
        setPageParent(placeholders, skeletonData);
    }

    private _applyExternalLayoutResources(
        skeletonData: IDocumentSkeletonCached,
        resources: IDocumentLayoutResourcePublication
    ): void {
        if (resources.reset) {
            skeletonData.skeHeaders.clear();
            skeletonData.skeFooters.clear();
        }
        for (const [segmentId, pagesByWidth] of resources.skeHeaders) {
            let hydratedPagesByWidth = skeletonData.skeHeaders.get(segmentId);
            if (hydratedPagesByWidth == null) {
                hydratedPagesByWidth = new Map();
                skeletonData.skeHeaders.set(segmentId, hydratedPagesByWidth);
            }
            for (const [width, page] of pagesByWidth) {
                hydratedPagesByWidth.set(
                    width,
                    hydrateDocumentSkeletonPage(page, undefined, this.getLayoutSnapshot())
                );
            }
        }
        for (const [segmentId, pagesByWidth] of resources.skeFooters) {
            let hydratedPagesByWidth = skeletonData.skeFooters.get(segmentId);
            if (hydratedPagesByWidth == null) {
                hydratedPagesByWidth = new Map();
                skeletonData.skeFooters.set(segmentId, hydratedPagesByWidth);
            }
            for (const [width, page] of pagesByWidth) {
                hydratedPagesByWidth.set(
                    width,
                    hydrateDocumentSkeletonPage(page, undefined, this.getLayoutSnapshot())
                );
            }
        }
    }

    private _publishProtectedWorkerFlow(
        publication: IDocumentLayoutBlockGeometryPublication,
        workerPage: IDocumentSkeletonPage,
        workerLayout: IProtectedContinuousWorkerLayout,
        protectedEndOffset: number,
        drawingAnchorOffsets: ReadonlyMap<string, number | undefined>
    ): Pick<IDocumentLayoutProgress, 'didPublishEmbeddedGeometry'> | null {
        const foreground = this._skeletonData;
        const { pageIndex, flow, rewoundFrom } = publication.block;
        if (rewoundFrom != null && rewoundFrom <= protectedEndOffset) {
            // The local interaction window can now have different earlier lines
            // even if the single seam line still matches.
            workerLayout.didRewindProtectedFlow = true;
        }
        if (workerLayout.didRewindProtectedFlow) {
            return null;
        }
        const packetCursor = findUnprotectedFlowCursor(workerPage, flow, protectedEndOffset);
        const pendingCursor = workerLayout.pendingForegroundOffset == null
            ? null
            : findPendingFlowLine(workerPage, workerLayout.pendingForegroundOffset, protectedEndOffset);
        const cursor = packetCursor == null || (pendingCursor != null && compareFlowCursors(pendingCursor, packetCursor) < 0)
            ? pendingCursor
            : packetCursor;
        if (cursor == null) {
            return null;
        }
        const firstLine = workerPage.sections[cursor.sectionIndex].columns[cursor.columnIndex].lines[cursor.lineIndex];
        const start = firstLine.st;
        // Retain a logical position, since a later Worker patch can repaginate the draft.
        workerLayout.pendingForegroundOffset = Math.min(workerLayout.pendingForegroundOffset ?? start, start);

        const page = foreground?.pages[pageIndex];
        const baselinePage = workerLayout.baseline?.pages[pageIndex];
        if (foreground == null || page == null || page === baselinePage ||
            !hasCompatibleForegroundPage(foreground, page, workerLayout.draft, workerPage)) {
            return null;
        }

        const workerRetained = cursor.lineIndex > 0
            ? { ...cursor, lineIndex: cursor.lineIndex - 1 }
            : findRetainedFlowLine(workerPage, start);
        const mainRetained = findRetainedFlowLine(page, start);
        if (workerRetained == null || mainRetained == null) {
            return null;
        }
        const section = page.sections[mainRetained.sectionIndex];
        const column = section.columns[mainRetained.columnIndex];
        const baselineSection = baselinePage?.sections[mainRetained.sectionIndex];
        const workerSection = workerPage.sections[workerRetained.sectionIndex];
        const workerColumn = workerSection.columns[workerRetained.columnIndex];
        const mainBoundary = column.lines[mainRetained.lineIndex];
        const workerBoundary = workerColumn.lines[workerRetained.lineIndex];
        const crossesSection = cursor.sectionIndex !== workerRetained.sectionIndex ||
            firstLine.divides.some((divide) => divide.glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PAGE_BREAK));
        const hasCompatibleHeight = mainBoundary.lineHeight === workerBoundary.lineHeight ||
            (crossesSection && hasSameBoundaryContent(mainBoundary, workerBoundary));
        if (section === baselineSection || column === baselineSection?.columns[mainRetained.columnIndex] ||
            section.top !== workerSection.top || column.left !== workerColumn.left || column.width !== workerColumn.width ||
            mainBoundary.st !== workerBoundary.st || mainBoundary.ed !== workerBoundary.ed ||
            mainBoundary.top !== workerBoundary.top || !hasCompatibleHeight ||
            mainBoundary.width !== workerBoundary.width) {
            return null;
        }

        const mainTail = { ...mainRetained, lineIndex: mainRetained.lineIndex + 1 };
        const workerTail = { ...workerRetained, lineIndex: workerRetained.lineIndex + 1 };
        const top = Math.min(
            getFlowSuffixTop(page, mainTail.sectionIndex, mainTail.columnIndex, mainTail.lineIndex),
            getFlowSuffixTop(workerPage, workerTail.sectionIndex, workerTail.columnIndex, workerTail.lineIndex)
        );
        if (!Number.isFinite(top)) {
            return null;
        }
        const visibleAnchors = workerLayout.visibleDrawingAnchors ??= indexVisibleDrawingAnchorOffsets(page);
        const foregroundGeometry = mergeProtectedForegroundGeometry(
            page,
            workerPage,
            start,
            top,
            mainTail,
            workerTail,
            visibleAnchors,
            drawingAnchorOffsets
        );
        if (foregroundGeometry == null) {
            return null;
        }
        const didPublishEmbeddedGeometry = foregroundGeometry.skeDrawings !== page.skeDrawings ||
            foregroundGeometry.skeTables !== page.skeTables || foregroundGeometry.skeColumnGroups !== page.skeColumnGroups;
        const startsInPacket = workerTail.sectionIndex === flow.sectionIndex && workerTail.columnIndex === flow.columnIndex &&
            workerTail.lineIndex >= flow.lineIndex;
        const replacement = startsInPacket
            ? { ...flow, lines: flow.lines.slice(workerTail.lineIndex - flow.lineIndex) }
            : serializeContinuousFlow(workerPage, workerTail);
        applyDocumentSkeletonContinuousBlock(
            foreground,
            { ...publication.block, flow: { ...replacement, ...mainTail } },
            this._docViewModel.getSnapshot(),
            { foregroundGeometry }
        );
        for (const id of visibleAnchors.keys()) {
            if (!page.skeDrawings.has(id)) {
                visibleAnchors.delete(id);
            }
        }
        for (const id of page.skeDrawings.keys()) {
            const offset = drawingAnchorOffsets.get(id);
            if (offset != null && offset >= start) {
                visibleAnchors.set(id, offset);
            }
        }
        workerLayout.pendingForegroundOffset = undefined;
        return { didPublishEmbeddedGeometry };
    }

    /**
     * Returns a cloned snapshot of the most recent layout's bounded pagination counters.
     * These diagnostics describe renderer work and are not part of the document model.
     */
    getPaginationMetrics(): Nullable<IDocumentPaginationMetrics> {
        return this._paginationMetrics == null ? null : { ...this._paginationMetrics };
    }

    resetInitialWidth() {
        this._initialWidth = 0;
    }

    getActualSize() {
        const skeletonData = this.getSkeletonData();
        let actualWidth = 0;
        let actualHeight = 0;

        skeletonData?.pages.forEach((page) => {
            const { width, height } = page;
            actualWidth = Math.max(this._initialWidth, width);
            this._initialWidth = actualWidth;
            actualHeight += height;
        });

        return {
            actualWidth,
            actualHeight,
        };
    }

    private _getPageActualWidth(page: IDocumentSkeletonPage) {
        let maxWidth = Number.NEGATIVE_INFINITY;
        for (const section of page.sections) {
            for (const column of section.columns) {
                for (const line of column.lines) {
                    let lineWidth = 0;
                    for (const divide of line.divides) {
                        for (const glyph of divide.glyphGroup) {
                            lineWidth += glyph.width;
                        }
                    }
                    maxWidth = Math.max(maxWidth, lineWidth);
                }
            }
        }

        return maxWidth;
    }

    getPageSize() {
        return this.getViewModel().getDataModel().documentStyle.pageSize;
    }

    findPositionByGlyph(glyph: IDocumentSkeletonGlyph, segmentPage: number): Nullable<INodeSearch> {
        const divide = glyph.parent;
        const line = divide?.parent;
        const column = line?.parent;
        const section = column?.parent;
        const page = section?.parent;
        const skeletonData = this.getSkeletonData();

        if (!divide || !column || !section || !page || !skeletonData) {
            return;
        }

        const pageType = page.type;

        const glyphIndex = divide.glyphGroup.indexOf(glyph);

        const divideIndex = line.divides.indexOf(divide);

        const lineIndex = column.lines.indexOf(line);

        const columnIndex = section.columns.indexOf(column);

        const sectionIndex = page.sections.indexOf(section);

        let pageIndex = -1;

        const { path, segmentId } = getPagePath(page);

        switch (pageType) {
            case DocumentSkeletonPageType.HEADER:
            case DocumentSkeletonPageType.FOOTER: {
                pageIndex = 0;
                break;
            }

            case DocumentSkeletonPageType.BODY: {
                pageIndex = skeletonData.pages.indexOf(page);
                break;
            }

            case DocumentSkeletonPageType.NOTE:
            case DocumentSkeletonPageType.CELL: {
                pageIndex = typeof path[1] === 'number' ? path[1] : segmentPage;
                break;
            }

            default: {
                throw new Error('Invalid page type');
            }
        }

        return {
            glyph: glyphIndex,
            divide: divideIndex,
            line: lineIndex,
            column: columnIndex,
            section: sectionIndex,
            page: pageIndex,
            segmentPage,
            pageType,
            ...(pageType === DocumentSkeletonPageType.CELL && path[0] !== 'pages' && segmentId ? { segmentId } : {}),
            path,
        };
    }

    findCharIndexByPosition(position: INodePosition): Nullable<number> {
        const glyph = this.findGlyphByPosition(position);
        const divide = glyph?.parent;

        if (divide == null) {
            return;
        }

        const { st, glyphGroup } = divide;

        let index = st;

        for (const g of glyphGroup) {
            if (g === glyph) {
                break;
            }

            index += g.count;
        }

        return position.isBack ? index : (index + glyph!.count);
    }

    findNodePositionByCharIndex(charIndex: number, isBack: boolean = true, segmentId = '', segmentPIndex = -1): Nullable<INodePosition> {
        const nodes = this._findNodeByIndex(charIndex, segmentId, segmentPIndex, isBack);

        if (nodes == null) {
            return;
        }

        const skeletonData = this.getSkeletonData();

        if (!skeletonData) {
            return;
        }

        const pages = skeletonData.pages;

        const { glyph, divide, line, column, section, page, segmentPageIndex, pageType } = nodes;

        const { path, segmentId: ownerSegmentId } = getPagePath(page);

        let pageIndex = -1;

        switch (pageType) {
            case DocumentSkeletonPageType.HEADER:
            case DocumentSkeletonPageType.FOOTER: {
                pageIndex = 0;
                break;
            }

            case DocumentSkeletonPageType.BODY: {
                pageIndex = pages.indexOf(page);
                break;
            }

            case DocumentSkeletonPageType.NOTE:
            case DocumentSkeletonPageType.CELL: {
                pageIndex = typeof path[1] === 'number' ? path[1] : segmentPageIndex;
                break;
            }

            default: {
                throw new Error('Invalid page type');
            }
        }

        return {
            glyph: divide.glyphGroup.indexOf(glyph),
            divide: line.divides.indexOf(divide),
            line: column.lines.indexOf(line),
            column: section.columns.indexOf(column),
            section: page.sections.indexOf(section),
            page: pageIndex,
            pageType,
            segmentPage: segmentPageIndex,
            isBack,
            ...(pageType === DocumentSkeletonPageType.CELL && path[0] !== 'pages' && (segmentId || ownerSegmentId) ? { segmentId: segmentId || ownerSegmentId } : {}),
            path,
        };
    }

    findBodyPageIndexByCharIndex(charIndex: number): number {
        return this._findBodyPageIndex(this._skeletonData?.pages ?? [], charIndex);
    }

    findNodeByCharIndex(charIndex: number, segmentId = '', segmentPageIndex = -1): Nullable<IDocumentSkeletonGlyph> {
        const nodes = this._findNodeByIndex(charIndex, segmentId, segmentPageIndex);

        return nodes?.glyph;
    }

    findGlyphByPosition(position: Nullable<INodePosition>) {
        if (position == null) {
            return;
        }

        const skeletonData = this.getSkeletonData();

        if (skeletonData == null) {
            return;
        }

        const { pages, skeFooters, skeHeaders } = skeletonData;

        const { divide, line, column, section, segmentPage, pageType, path, segmentId } = position;

        let { glyph } = position;

        let skePage: Nullable<IDocumentSkeletonPage> = null;

        if (pageType === DocumentSkeletonPageType.HEADER || pageType === DocumentSkeletonPageType.FOOTER) {
            skePage = pages[segmentPage];
            const { headerId, footerId, pageWidth } = skePage;

            if (pageType === DocumentSkeletonPageType.HEADER) {
                const skeHeader = skeHeaders.get(headerId)?.get(skePage.headerLayoutKey ?? pageWidth);
                if (skeHeader == null) {
                    return;
                } else {
                    skePage = skeHeader;
                }
            } else if (pageType === DocumentSkeletonPageType.FOOTER) {
                const skeFooter = skeFooters.get(footerId)?.get(skePage.footerLayoutKey ?? pageWidth);
                if (skeFooter == null) {
                    return;
                } else {
                    skePage = skeFooter;
                }
            }
        } else if (pageType === DocumentSkeletonPageType.CELL && path[0] !== 'pages') {
            skePage = getSegmentPageFromRelativePath(skeletonData, segmentPage, path, segmentId);
        } else {
            skePage = getPageFromPath(skeletonData, path);
        }

        if (skePage == null) {
            return;
        }

        const glyphGroup =
            skePage.sections[section].columns[column].lines[line].divides[divide].glyphGroup;

        glyph = Math.min(glyph, glyphGroup.length - 1);

        if (glyphGroup[glyph].glyphType === GlyphType.LIST) {
            glyph += 1;
        }

        return glyphGroup[glyph];
    }

    findEditAreaByCoord(
        coord: Vector2,
        pageLayoutType: PageLayoutType,
        pageMarginLeft: number,
        pageMarginTop: number
    ): {
        editArea: DocumentEditArea;
        pageNumber: number;
        page: Nullable<IDocumentSkeletonPage>;
    } {
        const { x, y } = coord;
        let editArea = DocumentEditArea.BODY;
        let pageNumber = -1;
        let pageSkeleton = null;
        const skeletonData = this.getSkeletonData();

        if (skeletonData == null) {
            return {
                editArea,
                page: pageSkeleton,
                pageNumber,
            };
        }

        this._findLiquid.reset();

        const { pages } = skeletonData;

        for (let i = 0, len = pages.length; i < len; i++) {
            const page = pages[i];

            const { marginTop, marginBottom, pageWidth, pageHeight } = page;

            if (
                x > this._findLiquid.x && x < this._findLiquid.x + pageWidth &&
                y > this._findLiquid.y && y < this._findLiquid.y + marginTop
            ) {
                editArea = DocumentEditArea.HEADER;
                pageSkeleton = page;
                pageNumber = i;
                break;
            }

            if (
                x > this._findLiquid.x && x < this._findLiquid.x + pageWidth &&
                y > this._findLiquid.y + marginTop && y < this._findLiquid.y + pageHeight - marginBottom
            ) {
                editArea = DocumentEditArea.BODY;
                pageSkeleton = page;
                pageNumber = i;
                break;
            }

            if (
                x > this._findLiquid.x && x < this._findLiquid.x + pageWidth &&
                y > this._findLiquid.y + pageHeight - marginBottom && y < this._findLiquid.y + pageHeight
            ) {
                editArea = DocumentEditArea.FOOTER;
                pageSkeleton = page;
                pageNumber = i;
                break;
            }

            this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
        }

        return {
            editArea,
            page: pageSkeleton,
            pageNumber,
        };
    }

    findNodeByCoord(
        coord: Vector2,
        pageLayoutType: PageLayoutType,
        pageMarginLeft: number,
        pageMarginTop: number,
        restrictions?: IFindNodeRestrictions
    ): Nullable<INodeInfo> {
        const hit = this._findNodeByCoord(coord, pageLayoutType, pageMarginLeft, pageMarginTop, restrictions);
        const layout = this._activeLayout;
        if (hit != null && layout?.mode === 'continuous' && layout.reason === 'edit' && !layout.complete && !layout.anchorPublished) {
            // A continuous document has only one physical page. Its unaffected
            // paragraphs remain editable while the changed paragraph is laid out;
            // the page-based preview guard would otherwise disable the whole Doc.
            const dirtyStart = layout.invalidation?.oldStart ?? layout.priorityAnchor ?? 0;
            const paragraphEnd = hit.node.parent?.parent?.paragraphIndex;
            if (paragraphEnd == null || paragraphEnd >= dirtyStart) {
                return null;
            }
        }
        return hit;
    }

    private _findNodeByCoord(
        coord: Vector2,
        pageLayoutType: PageLayoutType,
        pageMarginLeft: number,
        pageMarginTop: number,
        restrictions?: IFindNodeRestrictions
    ): Nullable<INodeInfo> {
        const { x, y } = coord;

        const skeletonData = this.getSkeletonData();
        if (skeletonData == null) {
            return;
        }

        const cache: INearestCache = {
            nearestNodeList: [],
            nearestNodeDistanceList: [],
        };

        const { pages, skeHeaders, skeFooters } = skeletonData;
        const { editArea, page: targetPage, pageNumber } = this.findEditAreaByCoord(coord, pageLayoutType, pageMarginLeft, pageMarginTop);
        // Placeholder pages have no current caret geometry. Do not let nearest-
        // glyph fallback resolve their clicks against an adjacent editable page.
        if (targetPage?.isLayoutPlaceholder || targetPage?.isMaterializationPlaceholder) {
            return null;
        }
        const layout = this._activeLayout;
        if (targetPage == null && (layout != null || this._externalLayoutProgress != null)) {
            return null;
        }
        // Before Main publishes the edited page, retained geometry is only a
        // visual preview. Only its unaffected prefix still accepts new pointers;
        // ongoing native input continues through the logical selection instead.
        if (layout?.mode === 'paginated' && layout.reason === 'edit' && !layout.complete && !layout.anchorPublished && pageNumber >= layout.stablePageCount) {
            return null;
        }
        const pageLength = pages.length;

        this._findLiquid.reset();
        if (restrictions == null || restrictions.strict === false) {
            for (let pi = 0; pi < pageLength; pi++) {
                const page = pages[pi];
                let insideNoteArea = false;
                for (const note of page.notes ?? []) {
                    const left = this._findLiquid.x + note.left;
                    const top = this._findLiquid.y + note.top;
                    if (x < left || x > left + note.page.pageWidth || y < top || y > top + note.page.height) {
                        continue;
                    }
                    insideNoteArea = true;
                    const noteCache: INearestCache = { nearestNodeList: [], nearestNodeDistanceList: [] };
                    const match = this._collectNearestNode(note.page, DocumentSkeletonPageType.NOTE, page, note.noteId, pi, noteCache, x, y, pageLength);
                    if (match) {
                        return match;
                    }
                    cache.nearestNodeList.push(...noteCache.nearestNodeList);
                    cache.nearestNodeDistanceList.push(...noteCache.nearestNodeDistanceList);
                }
                if (insideNoteArea) {
                    return this._getNearestNode(cache.nearestNodeList, cache.nearestNodeDistanceList);
                }
                this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
            }
        }
        this._findLiquid.reset();
        if (restrictions == null) {
            for (let pi = 0; pi < pageLength; pi++) {
                const page = pages[pi];
                const { headerId, footerId, pageWidth } = page;

                let exactMatch: Nullable<INodeInfo> = null;

                if (editArea === DocumentEditArea.HEADER || editArea === DocumentEditArea.FOOTER) {
                    const headerSke = skeHeaders.get(headerId)?.get(page.headerLayoutKey ?? pageWidth) as IDocumentSkeletonPage;

                    if (headerSke) {
                        exactMatch = this._collectNearestNode(
                            headerSke,
                            DocumentSkeletonPageType.HEADER,
                            page,
                            headerId,
                            pi,
                            cache,
                            x,
                            y,
                            pageLength
                        );
                    }

                    const footerSke = skeFooters.get(footerId)?.get(page.footerLayoutKey ?? pageWidth) as IDocumentSkeletonPage;

                    if (footerSke) {
                        exactMatch = exactMatch ?? this._collectNearestNode(
                            footerSke,
                            DocumentSkeletonPageType.FOOTER,
                            page,
                            footerId,
                            pi,
                            cache,
                            x,
                            y,
                            pageLength
                        );
                    }
                } else {
                    const BODY_SEGMENT_ID = '';
                    exactMatch = this._collectNearestNode(
                        page,
                        DocumentSkeletonPageType.BODY,
                        page,
                        BODY_SEGMENT_ID,
                        pi,
                        cache,
                        x,
                        y,
                        pageLength
                    );
                }

                if (exactMatch) {
                    return exactMatch;
                }

                this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
            }
        } else {
            const { segmentId, segmentPage, strict } = restrictions;
            let exactMatch: Nullable<INodeInfo> = null;

            if (strict && this._docViewModel.getNoteTreeMap().has(segmentId)) {
                for (let pi = 0; pi < pageLength; pi++) {
                    const page = pages[pi];
                    for (const note of page.notes ?? []) {
                        if (note.noteId === segmentId) {
                            exactMatch = this._collectNearestNode(note.page, DocumentSkeletonPageType.NOTE, page, segmentId, pi, cache, x, y, pageLength);
                        }
                    }
                    this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
                }
                return exactMatch ?? this._getNearestNode(cache.nearestNodeList, cache.nearestNodeDistanceList);
            }

            if (strict === false) {
                for (let pi = 0; pi < pageLength; pi++) {
                    const page = pages[pi];
                    const { headerId, footerId, pageWidth } = page;

                    if (segmentId !== '' && !this._docViewModel.getNoteTreeMap().has(segmentId)) {
                        const headerSke = skeHeaders.get(headerId)?.get(page.headerLayoutKey ?? pageWidth) as IDocumentSkeletonPage;

                        if (headerSke) {
                            exactMatch = this._collectNearestNode(
                                headerSke,
                                DocumentSkeletonPageType.HEADER,
                                page,
                                headerId,
                                pi,
                                cache,
                                x,
                                y,
                                pageLength
                            );
                        }

                        const footerSke = skeFooters.get(footerId)?.get(page.footerLayoutKey ?? pageWidth) as IDocumentSkeletonPage;

                        if (footerSke) {
                            exactMatch = exactMatch ?? this._collectNearestNode(
                                footerSke,
                                DocumentSkeletonPageType.FOOTER,
                                page,
                                footerId,
                                pi,
                                cache,
                                x,
                                y,
                                pageLength
                            );
                        }
                    } else {
                        const BODY_SEGMENT_ID = '';
                        exactMatch = this._collectNearestNode(
                            page,
                            DocumentSkeletonPageType.BODY,
                            page,
                            BODY_SEGMENT_ID,
                            pi,
                            cache,
                            x,
                            y,
                            pageLength
                        );
                    }

                    if (exactMatch) {
                        return exactMatch;
                    }

                    this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
                }
            } else {
                for (let pi = 0; pi < pageLength; pi++) {
                    const page = pages[pi];

                    if (segmentId) {
                        if (segmentPage !== pi) {
                            this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
                            continue;
                        }

                        const { headerId, pageWidth } = page;

                        const segmentSke = segmentId === headerId ? skeHeaders.get(segmentId)?.get(page.headerLayoutKey ?? pageWidth) : skeFooters.get(segmentId)?.get(page.footerLayoutKey ?? pageWidth);
                        if (segmentSke) {
                            exactMatch = this._collectNearestNode(
                                segmentSke,
                                segmentId === headerId ? DocumentSkeletonPageType.HEADER : DocumentSkeletonPageType.FOOTER,
                                page,
                                segmentId,
                                segmentPage,
                                cache,
                                x,
                                y,
                                pageLength
                            );
                        }
                    } else {
                        const BODY_SEGMENT_ID = '';
                        exactMatch = this._collectNearestNode(
                            page,
                            DocumentSkeletonPageType.BODY,
                            page,
                            BODY_SEGMENT_ID,
                            pi,
                            cache,
                            x,
                            y,
                            pageLength
                        );
                    }

                    if (exactMatch) {
                        return exactMatch;
                    }

                    this._translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
                }
            }
        }

        return this._getNearestNode(cache.nearestNodeList, cache.nearestNodeDistanceList);
    }

    private _collectNearestNode(
        segmentPage: IDocumentSkeletonPage,
        pageType: DocumentSkeletonPageType,
        page: IDocumentSkeletonPage,
        segmentId: string,
        pi: number,
        cache: INearestCache,
        x: number,
        y: number,
        pageLength: number,
        nestLevel: number = 0,
        allowPageOverflow = false
    ): Nullable<INodeInfo> {
        this._findLiquid.translateSave();
        const { bounds, paddingLeft, paddingTop } = this._getHitTestPageLayout(segmentPage, pageType, page);
        const { left: pageLeft, right: pageRight, top: pageTop, bottom: pageBottom } = bounds;

        let pointInPage = allowPageOverflow || (x >= pageLeft
            && x <= pageRight
            && y >= pageTop
            && y <= pageBottom);

        // Handle the outmost page.
        if (nestLevel === 0 && pageType === DocumentSkeletonPageType.BODY) {
            // TODO: Use page margin top as page gap now, need to consider the page gap in the future.
            const halfMarginTop = page.originMarginTop / 2;
            pointInPage = (pi === 0 || y >= pageTop - halfMarginTop)
                && (pi === pageLength - 1 || y <= pageBottom + halfMarginTop);
        }

        if (segmentPage.cellTextDirection === 'tbRlV') {
            const physicalX = x;
            x = pageLeft + y - pageTop;
            y = pageTop + segmentPage.pageWidth - (physicalX - pageLeft);
        }

        this._findLiquid.translate(paddingLeft, paddingTop);

        if (pointInPage) {
            const textMatch = this._collectNearestTextNode(segmentPage, {
                segmentPage: pageType === DocumentSkeletonPageType.BODY ? -1 : pi,
                segmentId,
            }, cache, x, y, nestLevel);
            if (textMatch) {
                this._findLiquid.translateRestore();
                return textMatch;
            }
        }

        const tableMatch = pointInPage
            ? this._collectNearestTableNode(segmentPage, segmentId, pi, cache, x, y, pageLength, nestLevel)
            : undefined;
        const exactMatch = tableMatch ?? this._collectNearestColumnGroupNode(segmentPage, segmentId, pi, x, y, pageLength, nestLevel);
        this._findLiquid.translateRestore();
        return exactMatch;
    }

    private _getHitTestPageLayout(
        segmentPage: IDocumentSkeletonPage,
        pageType: DocumentSkeletonPageType,
        page: IDocumentSkeletonPage
    ): { bounds: IBoundRectNoAngle; paddingLeft: number; paddingTop: number } {
        const note = pageType === DocumentSkeletonPageType.NOTE
            ? page.notes?.find((fragment) => fragment.page === segmentPage)
            : undefined;
        const left = this._findLiquid.x + (note?.left ?? 0);
        const footerOffset = pageType === DocumentSkeletonPageType.FOOTER ? page.pageHeight - segmentPage.pageHeight : 0;
        const top = this._findLiquid.y + (note?.top ?? footerOffset);
        const bounds = {
            left,
            top,
            right: left + (note ? segmentPage.pageWidth : page.pageWidth),
            bottom: top + (note ? segmentPage.height : segmentPage.pageHeight),
        };
        let paddingLeft = page.marginLeft;
        let paddingTop = page.marginTop;
        switch (pageType) {
            case DocumentSkeletonPageType.NOTE:
                paddingLeft = note?.left ?? paddingLeft;
                paddingTop = note?.top ?? paddingTop;
                break;
            case DocumentSkeletonPageType.HEADER:
                // Header/footer stories inherit their owning physical page's left margin.
                paddingTop = segmentPage.marginTop;
                break;
            case DocumentSkeletonPageType.FOOTER:
                paddingTop = page.pageHeight - segmentPage.height - segmentPage.marginBottom;
                break;
        }
        return { bounds, paddingLeft, paddingTop };
    }

    private _collectNearestTableNode(
        segmentPage: IDocumentSkeletonPage,
        segmentId: string,
        pi: number,
        cache: INearestCache,
        x: number,
        y: number,
        pageLength: number,
        nestLevel: number
    ): Nullable<INodeInfo> {
        const { skeTables } = segmentPage;
        let exactMatch: Nullable<INodeInfo>;
        if (skeTables.size > 0) {
            const unitId = this._docViewModel.getDataModel().getUnitId?.() ?? '';
            for (const table of Array.from(skeTables.values()).reverse()) {
                const { top: tableTop, left: tableLeft, rows } = table;
                const sourceTableId = getTableIdAndSliceIndex(table.tableId).tableId;
                const viewport = getDocsTableRenderViewport(unitId, sourceTableId);

                this._findLiquid.translateSave();
                this._findLiquid.translate(tableLeft, tableTop);
                const pointInTable = x >= this._findLiquid.x && x <= this._findLiquid.x + table.width
                    && y >= this._findLiquid.y && y <= this._findLiquid.y + table.height;
                const tableCache: INearestCache = { nearestNodeList: [], nearestNodeDistanceList: [] };
                if (hasDocsTableHorizontalViewport(viewport)) {
                    // Hit-test coordinates already include this page's padding.
                    const visibleLeft = this._findLiquid.x - (viewport.leadingInsetLeft ?? 0);
                    const visibleRight = visibleLeft + viewport.viewportWidth;
                    if (x < visibleLeft || x > visibleRight) {
                        this._findLiquid.translateRestore();
                        continue;
                    }

                    this._findLiquid.translate(-viewport.scrollLeft, 0);
                }

                for (const row of rows) {
                    const { top: rowTop, cells, isRepeatRow } = row;

                    // Cursor should not in repeat row.
                    if (isRepeatRow) {
                        continue;
                    }

                    this._findLiquid.translateSave();
                    this._findLiquid.translate(0, rowTop);

                    for (const cell of cells) {
                        const { left: cellLeft } = cell;

                        this._findLiquid.translateSave();
                        this._findLiquid.translate(cellLeft, 0);

                        exactMatch = exactMatch ?? this._collectNearestNode(
                            cell,
                            DocumentSkeletonPageType.CELL,
                            cell,
                            segmentId,
                            pi,
                            tableCache,
                            x,
                            y,
                            pageLength,
                            nestLevel + 1
                        );

                        this._findLiquid.translateRestore();
                    }

                    this._findLiquid.translateRestore();
                }

                this._findLiquid.translateRestore();
                if (pointInTable) {
                    // Blank cell padding still belongs to the topmost painted table.
                    exactMatch ??= this._getNearestNode(tableCache.nearestNodeList, tableCache.nearestNodeDistanceList);
                }
                if (exactMatch) {
                    break;
                }
                cache.nearestNodeList.push(...tableCache.nearestNodeList);
                cache.nearestNodeDistanceList.push(...tableCache.nearestNodeDistanceList);
            }
        }

        return exactMatch;
    }

    private _collectNearestColumnGroupNode(
        segmentPage: IDocumentSkeletonPage,
        segmentId: string,
        pi: number,
        x: number,
        y: number,
        pageLength: number,
        nestLevel: number
    ): Nullable<INodeInfo> {
        const { skeColumnGroups } = segmentPage;
        let exactMatch: Nullable<INodeInfo>;
        if (skeColumnGroups && skeColumnGroups.size > 0) {
            for (const columnGroup of skeColumnGroups.values()) {
                const { top: columnGroupTop, left: columnGroupLeft, width: columnGroupWidth, height: columnGroupHeight, columns } = columnGroup;
                const absoluteColumnGroupLeft = this._findLiquid.x + columnGroupLeft;
                const absoluteColumnGroupTop = this._findLiquid.y + columnGroupTop;
                const allowOverflow = columnGroup.columnGroupSource?.clipContent === BooleanNumber.FALSE;

                if (
                    !allowOverflow && (x < absoluteColumnGroupLeft ||
                    x > absoluteColumnGroupLeft + columnGroupWidth ||
                    y < absoluteColumnGroupTop ||
                    y > absoluteColumnGroupTop + columnGroupHeight)
                ) {
                    continue;
                }

                this._findLiquid.translateSave();
                this._findLiquid.translate(columnGroupLeft, columnGroupTop);

                for (const column of columns) {
                    const absoluteColumnLeft = absoluteColumnGroupLeft + column.left;
                    const absoluteColumnTop = absoluteColumnGroupTop + column.top;
                    const bounds = allowOverflow
                        ? resolveUnclippedColumnHitBounds(column)
                        : { left: 0, top: 0, right: column.width, bottom: column.height };

                    if (
                        x < absoluteColumnLeft + bounds.left ||
                        x > absoluteColumnLeft + bounds.right ||
                        y < absoluteColumnTop + bounds.top ||
                        y > absoluteColumnTop + bounds.bottom
                    ) {
                        continue;
                    }

                    const nestedCache: INearestCache = {
                        nearestNodeList: [],
                        nearestNodeDistanceList: [],
                    };

                    this._findLiquid.translateSave();
                    this._findLiquid.translate(column.left, column.top);

                    exactMatch = exactMatch ?? this._collectNearestNode(
                        column.page,
                        DocumentSkeletonPageType.CELL,
                        column.page,
                        segmentId,
                        pi,
                        nestedCache,
                        x,
                        y,
                        pageLength,
                        nestLevel + 1,
                        allowOverflow
                    ) ?? this._getNearestNode(nestedCache.nearestNodeList, nestedCache.nearestNodeDistanceList);

                    this._findLiquid.translateRestore();
                }

                this._findLiquid.translateRestore();
            }
        }

        return exactMatch;
    }

    private _collectNearestTextNode(
        page: IDocumentSkeletonPage,
        segment: Pick<INodeInfo, 'segmentId' | 'segmentPage'>,
        cache: INearestCache,
        x: number,
        y: number,
        nestLevel: number
    ): Nullable<INodeInfo> {
        if (page.renderConfig?.useTextInkForHitTesting === BooleanNumber.TRUE) {
            return this._collectNearestInkNode(page, segment, cache, x, y, nestLevel);
        }
        let nearestDistanceY = Number.POSITIVE_INFINITY;
        const { x: originX, y: originY } = this._findLiquid;
        for (const section of page.sections) {
            for (const column of section.columns) {
                for (const line of column.lines) {
                    if (line.type === LineType.BLOCK) {
                        continue;
                    }
                    const startY = originY + (section.top ?? 0) + line.top;
                    const endY = startY + (line.lineHeight ?? 0);
                    const sameLine = y >= startY && y <= endY;
                    const distanceY = sameLine ? Number.NEGATIVE_INFINITY : Math.abs(y - endY);
                    if (distanceY > nearestDistanceY) {
                        continue;
                    }
                    for (const divide of line.divides) {
                        const divideLeft = originX + column.left + divide.left + divide.paddingLeft;
                        for (const glyph of divide.glyphGroup) {
                            if (!isHitTestAddressableGlyph(glyph)) {
                                continue;
                            }
                            const startX = divideLeft + glyph.left;
                            const endX = startX + glyph.width;
                            const contentTop = startY + (line.marginTop ?? 0) + (line.paddingTop ?? 0);
                            const node = {
                                node: glyph,
                                ...segment,
                                ratioX: x / (startX + endX),
                                ratioY: y / (startY + endY),
                                isInsideGlyph: x >= startX && x <= endX && y >= contentTop && y <= contentTop + line.contentHeight,
                            };
                            if (sameLine && x >= startX && x <= endX) {
                                return node;
                            }
                            if (distanceY < nearestDistanceY) {
                                nearestDistanceY = distanceY;
                                cache.nearestNodeList = [];
                                cache.nearestNodeDistanceList = [];
                            }
                            if (distanceY === nearestDistanceY) {
                                cache.nearestNodeList.push(node);
                                cache.nearestNodeDistanceList.push({ coordInPage: true, distance: Math.abs(x - endX), nestLevel });
                            }
                        }
                    }
                }
            }
        }
    }

    private _collectNearestInkNode(
        page: IDocumentSkeletonPage,
        segment: Pick<INodeInfo, 'segmentId' | 'segmentPage'>,
        cache: INearestCache,
        x: number,
        y: number,
        nestLevel: number
    ): Nullable<INodeInfo> {
        let nearestDistanceY = Number.POSITIVE_INFINITY;
        let positionedMatch: Nullable<INodeInfo>;
        let positionedDistance = Number.POSITIVE_INFINITY;
        let positionedMatchHasText = false;
        const { x: originX, y: originY } = this._findLiquid;
        for (const section of page.sections) {
            for (const column of section.columns) {
                for (const line of column.lines) {
                    if (line.type === LineType.BLOCK) {
                        continue;
                    }
                    const startY = originY + (section.top ?? 0) + line.top
                        + (line.marginTop ?? 0) + (line.paddingTop ?? 0);
                    const endY = startY + line.contentHeight;
                    const hitsLine = y >= startY && y <= endY;
                    for (const divide of line.divides) {
                        const divideLeft = originX + column.left + divide.left + divide.paddingLeft;
                        for (let index = 0; index < divide.glyphGroup.length; index++) {
                            const glyph = divide.glyphGroup[index];
                            if (!isHitTestAddressableGlyph(glyph)) {
                                continue;
                            }
                            const startX = divideLeft + glyph.left;
                            const endX = startX + glyph.width;
                            const { bBox, ts } = glyph;
                            let baseline = startY + line.asc;
                            if (page.renderConfig?.applyTextPosition === BooleanNumber.TRUE
                                && typeof ts?.pos === 'number' && Number.isFinite(ts.pos)) {
                                baseline -= ts.pos * 4 / 3;
                            }
                            if (ts?.va === BaselineOffset.SUPERSCRIPT) {
                                baseline -= bBox.spo;
                            } else if (ts?.va === BaselineOffset.SUBSCRIPT) {
                                baseline += bBox.sbo;
                            }
                            const hitsPaintedVerticalBounds = bBox.aba + bBox.abd > 0
                                && y >= baseline - bBox.aba && y <= baseline + bBox.abd;
                            const sameLine = hitsLine || hitsPaintedVerticalBounds;
                            const distanceY = sameLine ? Number.NEGATIVE_INFINITY : Math.abs(y - endY);
                            const node = {
                                node: glyph,
                                ...segment,
                                ratioX: x / (startX + endX),
                                ratioY: y / (startY + endY),
                                isInsideGlyph: x >= startX && x <= endX && sameLine,
                            };
                            const hitsGlyphAdvance = x >= startX && x <= endX;
                            if (sameLine) {
                                const usesPositionedAdvance = ts?.textAdvance !== undefined && glyph.content.length === 1 && !ts.textSkewX;
                                const previousGlyph = divide.glyphGroup[index - 1];
                                const nextGlyph = divide.glyphGroup[index + 1];
                                // Leader gaps should follow the nearer adjacent ink without attracting distant inline gaps.
                                const hitsNeighborAdvance = usesPositionedAdvance && glyph.content.trim().length > 0 && bBox.width > 0 && (
                                    (previousGlyph && x >= divideLeft + previousGlyph.left && x <= divideLeft + previousGlyph.left + previousGlyph.width)
                                    || (nextGlyph && x >= divideLeft + nextGlyph.left && x <= divideLeft + nextGlyph.left + nextGlyph.width)
                                );
                                if (hitsGlyphAdvance || hitsNeighborAdvance) {
                                    const glyphDistanceY = Math.max(baseline - bBox.aba - y, y - baseline - bBox.abd, 0);
                                    const paintedLeft = startX + (glyph.xOffset ?? 0);
                                    // bBox.width already includes the horizontal character scale.
                                    const glyphDistanceX = usesPositionedAdvance
                                        ? Math.max(paintedLeft - x, x - paintedLeft - bBox.width, 0)
                                        : 0;
                                    const distance = Math.hypot(glyphDistanceX, glyphDistanceY);
                                    const hasText = glyph.content.trim().length > 0;
                                    if (distance === 0 && hitsGlyphAdvance && hasText) {
                                        return node;
                                    }
                                    // Empty advances remain selectable, but must not steal overlapping visible text.
                                    if ((hasText && !positionedMatchHasText)
                                        || (hasText === positionedMatchHasText && distance < positionedDistance)) {
                                        positionedMatch = node;
                                        positionedDistance = distance;
                                        positionedMatchHasText = hasText;
                                    }
                                }
                            }
                            if (distanceY < nearestDistanceY) {
                                nearestDistanceY = distanceY;
                                cache.nearestNodeList = [];
                                cache.nearestNodeDistanceList = [];
                            }
                            if (distanceY === nearestDistanceY) {
                                cache.nearestNodeList.push(node);
                                cache.nearestNodeDistanceList.push({ coordInPage: true, distance: Math.abs(x - endX), nestLevel });
                            }
                        }
                    }
                }
            }
        }
        return positionedMatch;
    }

    private _getNearestNode(nearestNodeList: INodeInfo[], nearestNodeDistanceList: IDistance[]) {
        if (nearestNodeDistanceList.length === 0) {
            return;
        }

        if (nearestNodeDistanceList.length === 1) {
            return nearestNodeList[0];
        }

        let miniValue = nearestNodeDistanceList[0];

        for (let i = 1; i < nearestNodeDistanceList.length; i++) {
            const { distance, nestLevel, coordInPage } = nearestNodeDistanceList[i];

            if (nestLevel > miniValue.nestLevel) {
                miniValue = nearestNodeDistanceList[i];
                continue;
            }

            if (nestLevel === miniValue.nestLevel) {
                if (coordInPage === miniValue.coordInPage) {
                    if (distance < miniValue.distance) {
                        miniValue = nearestNodeDistanceList[i];
                        continue;
                    }
                } else {
                    if (coordInPage) {
                        miniValue = nearestNodeDistanceList[i];
                        continue;
                    }
                }
            }
        }

        const miniValueIndex = nearestNodeDistanceList.indexOf(miniValue);

        return nearestNodeList[miniValueIndex];
    }

    private _getPageBoundingBox(page: IDocumentSkeletonPage, pageLayoutType: PageLayoutType) {
        const { pageWidth, pageHeight } = page;
        const { x: startX, y: startY } = this._findLiquid;

        let endX = -1;
        let endY = -1;
        if (pageLayoutType === PageLayoutType.VERTICAL) {
            endX = pageWidth;
            endY = startY + pageHeight;
        } else if (pageLayoutType === PageLayoutType.HORIZONTAL) {
            endX = startX + pageWidth;
            endY = pageHeight;
        }

        return {
            startX,
            startY,
            endX,
            endY,
        };
    }

    private _translatePage(
        page: IDocumentSkeletonPage,
        pageLayoutType: PageLayoutType,
        pageMarginLeft: number,
        pageMarginTop: number
    ) {
        this._findLiquid.translatePage(page, pageLayoutType, pageMarginLeft, pageMarginTop);
    }

    private _getLayoutProgress(
        state: IIncrementalLayoutState,
        didPublish = false,
        didPublishAnchor = false
    ): IDocumentLayoutProgress {
        const pages = state.ctx.skeleton.pages;
        const pageCount = pages.length;
        const publicationComplete = state.complete && state.lastPublishedPageCount >= pageCount;
        const totalBlockCount = state.totalBlockCount;
        const processedBlockCount = state.processedBlockCount;
        const defaultEstimatedPageCount = Math.ceil(totalBlockCount / 20);
        const observedEstimatedPageCount = pageCount > 1 && processedBlockCount > 0
            ? Math.ceil(((pageCount - 1) * totalBlockCount) / processedBlockCount)
            : 0;
        const previousCompletePageCount = state.priorityAnchor == null
            ? 0
            : this._lastCompleteSkeletonData?.pages.length ?? 0;
        const estimatedPageCount = state.mode === 'paginated' && !publicationComplete
            ? previousCompletePageCount > 0
                ? Math.max(pageCount, previousCompletePageCount)
                : Math.max(
                    pageCount,
                    Math.min(
                        Math.max(defaultEstimatedPageCount, observedEstimatedPageCount),
                        Math.max(defaultEstimatedPageCount * 4, pageCount)
                    )
                )
            : pageCount;
        const firstPage = pages[0];
        const estimatedHeight = state.mode === 'continuous'
            ? publicationComplete
                ? (firstPage?.height ?? 0)
                : Math.max(
                    firstPage?.height ?? 0,
                    totalBlockCount * 32,
                    processedBlockCount > 0
                        ? ((firstPage?.height ?? 0) * totalBlockCount) / processedBlockCount
                        : 0
                )
            : estimatedPageCount * ((firstPage?.pageHeight ?? firstPage?.height ?? 0) + 14);

        return {
            generation: state.generation,
            publicationRevision: state.publicationRevision,
            paginationRevision: state.paginationRevision,
            didPublish,
            didPublishAnchor,
            publishedPageCount: state.lastPublishedPageCount,
            reason: state.reason,
            mode: state.mode,
            complete: publicationComplete,
            cancelled: state.cancelled,
            anchorReady: this._isPriorityAnchorReady(state),
            laidOutThrough: state.laidOutThrough,
            stableLaidOutThrough: state.complete ? state.laidOutThrough : state.stableLaidOutThrough,
            pageCount,
            processedBlockCount,
            totalBlockCount,
            estimatedPageCount,
            estimatedHeight,
            elapsedTime: getLayoutNow() - state.startedAt,
            maxBlockDuration: state.maxBlockDuration,
            interactionWindowComplete: state.interactionWindowComplete,
        };
    }

    private _tryConvergeUnaffectedTail(state: IIncrementalLayoutState): boolean {
        const invalidation = state.invalidation;
        const previous = this._lastCompleteSkeletonData;
        if (
            !state.reuseUnaffectedTail ||
            state.reusedTail ||
            state.referencePagination != null ||
            state.mode !== 'paginated' ||
            state.reason !== 'edit' ||
            invalidation == null ||
            previous == null ||
            state.priorityAnchor == null ||
            state.priorityPageIndex < 0 ||
            !this._isPriorityAnchorReady(state)
        ) {
            return false;
        }

        // Active pages carry block-local ranges until the normal publication
        // finalizer assigns body-absolute indexes. Finalize only the completed
        // prefix before comparing continuation checkpoints; the open last page
        // remains untouched and every page is finalized at most once.
        this._finalizePaginatedPagesForPublication(
            state,
            Math.max(0, state.ctx.skeleton.pages.length - 1)
        );

        const foreground = state.anchorPublished
            ? null
            : this._createPublishablePartialSkeleton(state, state.priorityPageIndex + 1);
        const currentPageIndex = foreground == null
            ? state.ctx.skeleton.pages.length - 2
            : state.priorityPageIndex;
        const currentPage = foreground?.pages[currentPageIndex] ?? state.ctx.skeleton.pages[currentPageIndex];
        if (currentPageIndex < state.priorityPageIndex || currentPage == null) {
            return false;
        }
        const currentPageEnd = currentPage.ed;
        const previousPageEnd = mapCurrentOffsetToPrevious(currentPageEnd, invalidation);
        const previousPageIndex = foreground == null
            ? previous.pages.findIndex((page, pageIndex) =>
                pageIndex >= state.priorityPageIndex &&
                page.ed === previousPageEnd
            )
            : state.priorityPageIndex;
        const previousPage = previous.pages[previousPageIndex];
        const mutationDelta = invalidation.newEnd - invalidation.oldEnd;
        if (
            previousPage == null ||
            !hasReusablePaginatedTailBoundary(
                previousPage,
                currentPage,
                invalidation,
                state.allowMetadataOnlyStructuralTailReuse
            )
        ) {
            return false;
        }

        const prefix = (foreground?.pages ?? state.ctx.skeleton.pages).slice(0, currentPageIndex + 1);
        const tail = previous.pages
            .slice(previousPageIndex + 1)
            .map((page) => {
                shiftPageCharacterOffsets(page, mutationDelta);
                return page;
            });

        state.ctx.skeleton.pages = [...prefix, ...tail];
        for (const [segmentId, pagesByWidth] of previous.skeHeaders) {
            state.ctx.skeleton.skeHeaders.set(segmentId, pagesByWidth);
        }
        for (const [segmentId, pagesByWidth] of previous.skeFooters) {
            state.ctx.skeleton.skeFooters.set(segmentId, pagesByWidth);
        }
        if (mutationDelta === 0) {
            // Reused pages retain their drawing anchors and list history as well
            // as their pixels. Later drawing moves and list edits consult these
            // resources even when the unchanged tail was never laid out again.
            for (const [segmentId, anchors] of previous.drawingAnchor ?? []) {
                let target = state.ctx.skeleton.drawingAnchor?.get(segmentId);
                if (target == null) {
                    target = new Map();
                    state.ctx.skeleton.drawingAnchor?.set(segmentId, target);
                }
                for (const [index, anchor] of anchors) {
                    if (!target.has(index) && (segmentId !== '' || index > previousPage.ed)) {
                        target.set(index, { ...anchor, elements: [...anchor.elements] });
                    }
                }
            }
            for (const [listId, levels] of previous.skeListLevel ?? []) {
                let target = state.ctx.skeleton.skeListLevel?.get(listId);
                if (target == null) {
                    target = [];
                    state.ctx.skeleton.skeListLevel?.set(listId, target);
                }
                levels.forEach((level, index) => {
                    const current = target[index] ?? [];
                    const existing = new Set(current.map(({ paragraph }) => paragraph.startIndex));
                    target[index] = [...current, ...(level ?? []).filter(({ paragraph }) =>
                        paragraph.startIndex > previousPage.ed && !existing.has(paragraph.startIndex)
                    )];
                });
            }
        }
        state.reusedTail = true;
        this._finishIncrementalLayout(state);
        return true;
    }

    private _isPriorityAnchorReady(state: IIncrementalLayoutState): boolean {
        const anchor = state.priorityAnchor;
        if (anchor == null || state.complete) {
            return true;
        }

        // Page-field retries cannot publish the caret page until pagination converges.
        if (state.ctx.fieldCountCandidates != null) {
            return false;
        }

        if (state.interactionPageComplete) {
            return true;
        }

        if (state.mode === 'continuous') {
            if (state.continuousInteraction && state.stableLaidOutThrough < state.continuousInteraction.endOffset) {
                return false;
            }
            if (state.laidOutThrough < anchor) {
                return false;
            }
            if (state.minimumPublicationHeight <= 0) {
                return true;
            }
            // Page heights are finalized on publication. Measure stable flow directly
            // so a large document can hand off after filling the viewport, not its tail.
            let height = state.continuousInteraction?.sectionTop ?? 0;
            for (const page of state.ctx.skeleton.pages) {
                for (const section of page.sections) {
                    let sectionHeight = 0;
                    for (const column of section.columns) {
                        for (let index = column.lines.length - 1; index >= 0; index--) {
                            const line = column.lines[index];
                            if (line.paragraphIndex <= state.stableLaidOutThrough) {
                                sectionHeight = Math.max(sectionHeight, line.top + line.lineHeight);
                                break;
                            }
                        }
                    }
                    height += sectionHeight;
                }
            }
            return height >= state.minimumPublicationHeight;
        }

        // A paginated page is not publishable merely because the edited paragraph
        // has been shaped. Page-level vertical alignment and pagination depend on
        // every block that still fits on that physical page. Wait until layout has
        // crossed the previous complete page boundary and stabilized the caret's
        // block so the published page can resolve the post-edit selection instead
        // of exposing only the paragraph immediately before it.
        if (state.priorityPageEnd != null) {
            const requiredOffset = Math.max(
                anchor,
                state.priorityPageEnd,
                state.invalidation?.newEnd ?? anchor
            );
            return state.stableLaidOutThrough >= requiredOffset &&
                state.ctx.skeleton.pages.length > Math.max(
                    state.stablePageCount + 1,
                    state.priorityPageIndex + 1
                );
        }

        // A fresh Worker mount can resume at an anchor beyond the first page.
        // Publishing its still-open page finalizes the available section height
        // to the content height and pushes subsequent blocks onto an extra page.
        if (state.stableLaidOutThrough < anchor || state.ctx.skeleton.pages.length < 2) {
            return false;
        }
        const anchorPageIndex = this._findPublishablePriorityPageIndex(state);
        return anchorPageIndex >= 0 && anchorPageIndex < state.ctx.skeleton.pages.length - 1;
    }

    private _tryReuseInteractionPageTail(
        state: IIncrementalLayoutState,
        paragraphNode: DataStreamTreeNode
    ): boolean {
        const candidate = state.interactionPageTail;
        if (candidate == null || paragraphNode.endIndex !== candidate.anchorEnd) {
            return false;
        }

        state.interactionPageTail = null;
        const currentPage = state.ctx.skeleton.pages[state.priorityPageIndex];
        const currentSection = currentPage?.sections[0];
        const currentColumn = currentSection?.columns[0];
        if (
            state.ctx.skeleton.pages.length !== state.priorityPageIndex + 1 ||
            currentPage == null ||
            currentPage.sections.length !== 1 ||
            currentSection?.columns.length !== 1 ||
            currentColumn == null ||
            currentPage.skeDrawings.size > 0 ||
            (!candidate.projectedParagraphOnly && currentPage.skeTables.size > 0) ||
            currentPage.skeColumnGroups.size > 0
        ) {
            return false;
        }

        const previousPage = candidate.previousPage;
        const suffixTables = candidate.projectedParagraphOnly
            ? new Map([...previousPage.skeTables].filter(([, table]) => table.st > candidate.previousAnchorEnd))
            : previousPage.skeTables;
        const shiftedPreviousPage = clonePageFlowForPublish({ ...previousPage, skeTables: suffixTables });
        shiftPageCharacterOffsets(
            shiftedPreviousPage,
            candidate.pageEnd - getLastBodyFlowCharIndex(candidate.previousPage)
        );
        const previousSection = shiftedPreviousPage.sections[0];
        const previousColumn = previousSection?.columns[0];
        if (shiftedPreviousPage.sections.length !== 1 || previousSection?.columns.length !== 1 || previousColumn == null) {
            return false;
        }

        const currentAnchorLines = currentColumn.lines.filter((line) => line.paragraphIndex === candidate.anchorEnd);
        const previousAnchorLines = previousColumn.lines.filter((line) => line.paragraphIndex === candidate.anchorEnd);
        const originalPreviousColumn = candidate.previousPage.sections[0]?.columns[0];
        const originalPreviousAnchorLines = originalPreviousColumn?.lines.filter(
            (line) => line.paragraphIndex === candidate.previousAnchorEnd
        ) ?? [];
        if (currentAnchorLines.length === 0 || previousAnchorLines.length === 0) {
            return false;
        }

        const hasSameLineGeometry = currentAnchorLines.length === previousAnchorLines.length && currentAnchorLines.every((line, index) => {
            const previousLine = previousAnchorLines[index];
            if (candidate.projectedParagraphOnly) {
                const marker = getLineListMarker(line);
                const previousMarker = getLineListMarker(previousLine);
                if (marker?.content !== previousMarker?.content || marker?.width !== previousMarker?.width) return false;
            }
            // Interior lines were reshaped together. Only the last line abuts the retained paragraph.
            const matchesSuffix = index < currentAnchorLines.length - 1 || (
                isSameLayoutMetric(line.contentHeight, previousLine.contentHeight) &&
                isSameLayoutMetric(line.paddingTop, previousLine.paddingTop) &&
                isSameLayoutMetric(line.paddingBottom, previousLine.paddingBottom)
            );
            return matchesSuffix && isSameLayoutMetric(line.top, previousLine.top) &&
                isSameLayoutMetric(line.marginTop, previousLine.marginTop) &&
                isSameLayoutMetric(
                    line.lineHeight - line.marginBottom,
                    previousLine.lineHeight - previousLine.marginBottom
                );
        });
        const currentLastAnchorLine = currentAnchorLines[currentAnchorLines.length - 1];
        const previousLastAnchorLine = previousAnchorLines[previousAnchorLines.length - 1];
        const suffixLines = previousColumn.lines.filter((line) => line.paragraphIndex > candidate.anchorEnd);
        if (hasSameLineGeometry) {
            for (let index = 0; index < currentAnchorLines.length; index++) {
                currentAnchorLines[index].asc = previousAnchorLines[index].asc;
                currentAnchorLines[index].dsc = previousAnchorLines[index].dsc;
                if (originalPreviousAnchorLines[index]?.bullet == null) {
                    delete currentAnchorLines[index].bullet;
                }
            }
            currentLastAnchorLine.lineHeight = previousLastAnchorLine.lineHeight;
        } else if (!candidate.projectedParagraphOnly || !state.sectionBreakConfig || state.ctx.noteReferences?.size ||
            !refitTableAfterWrappedParagraph(shiftedPreviousPage, previousAnchorLines, currentAnchorLines, suffixLines, state.ctx.viewModel.getBody()?.dataStream ?? '', state.sectionBreakConfig)) {
            return false;
        }
        currentLastAnchorLine.marginBottom = previousLastAnchorLine.marginBottom;
        currentLastAnchorLine.spaceBelowApply = previousLastAnchorLine.spaceBelowApply;

        for (const line of suffixLines) {
            line.parent = currentColumn;
            currentColumn.lines.push(line);
        }
        if (candidate.projectedParagraphOnly) {
            currentPage.skeDrawings = shiftedPreviousPage.skeDrawings;
            for (const [id, table] of shiftedPreviousPage.skeTables) {
                table.parent = currentPage;
                currentPage.skeTables.set(id, table);
            }
        }
        const previousSkeleton = candidate.previousSkeleton;
        const previousPageEnd = getLastBodyFlowCharIndex(candidate.previousPage);
        for (const [segmentId, anchors] of previousSkeleton.drawingAnchor ?? []) {
            let targetAnchors = state.ctx.skeletonResourceReference.drawingAnchor?.get(segmentId);
            if (targetAnchors == null) {
                targetAnchors = new Map();
                state.ctx.skeletonResourceReference.drawingAnchor?.set(segmentId, targetAnchors);
            }
            for (const [paragraphIndex, anchor] of anchors) {
                if (paragraphIndex <= candidate.previousAnchorEnd || paragraphIndex > previousPageEnd) {
                    continue;
                }
                const currentParagraphIndex = mapPreviousOffsetToCurrent(
                    paragraphIndex,
                    state.invalidation ?? undefined
                );
                targetAnchors.set(
                    currentParagraphIndex,
                    {
                        ...anchor,
                        paragraphIndex: currentParagraphIndex,
                        elements: suffixLines.filter((line) => line.paragraphIndex === currentParagraphIndex),
                    }
                );
            }
        }
        currentColumn.ed = previousColumn.ed;
        currentColumn.height = previousColumn.height;
        currentColumn.isFull = previousColumn.isFull;
        currentSection.ed = previousSection.ed;
        currentSection.height = previousSection.height;
        currentPage.ed = shiftedPreviousPage.ed;
        currentPage.height = shiftedPreviousPage.height;
        copyPageBoundaryMetadata(currentPage, shiftedPreviousPage);

        state.interactionPageComplete = true;
        state.interactionWindowComplete = candidate.terminal;
        state.laidOutThrough = Math.max(state.laidOutThrough, candidate.pageEnd);
        state.stableLaidOutThrough = Math.max(state.stableLaidOutThrough, candidate.pageEnd);
        state.processedBlockCount = candidate.terminal ? candidate.resumeBlockIndex : candidate.nextBlockIndex;
        state.layoutAnchor = null;

        const sections = state.ctx.viewModel.getChildren();
        if (candidate.terminal) {
            state.sectionIndex = candidate.resumeSectionIndex;
            state.paragraphIndex = candidate.resumeParagraphIndex;
            state.interactionWindowResume = {
                projectedParagraphOnly: candidate.projectedParagraphOnly,
                anchorEnd: candidate.anchorEnd,
                pageEnd: candidate.pageEnd,
                processedBlockCount: candidate.resumeBlockIndex,
                sectionIndex: candidate.resumeSectionIndex,
                paragraphIndex: candidate.resumeParagraphIndex,
            };
            return true;
        }
        if (candidate.nextSectionIndex >= sections.length) {
            this._finishIncrementalLayout(state);
            return true;
        }

        const sectionChanged = state.sectionIndex !== candidate.nextSectionIndex;
        state.sectionIndex = candidate.nextSectionIndex;
        state.paragraphIndex = candidate.nextParagraphIndex;
        if (sectionChanged) {
            state.sectionInitialized = false;
            state.sectionBreakConfig = null;
        } else if (state.sectionBreakConfig != null) {
            const nextPage = createSkeletonPage(
                state.ctx,
                state.sectionBreakConfig,
                state.ctx.skeletonResourceReference,
                getNextSkeletonPageNumber(candidate.previousPage, state.sectionBreakConfig)
            );
            const previousNextPage = candidate.previousSkeleton.pages[state.priorityPageIndex + 1];
            if (previousNextPage != null) {
                copyPageBoundaryMetadata(nextPage, previousNextPage);
            }
            state.ctx.skeleton.pages.push(nextPage);
        }
        return true;
    }

    private _prepareIncrementalHyphenation(state: IIncrementalLayoutState): boolean {
        if (!state.waitForHyphenationPatterns) {
            return true;
        }
        if (state.hyphenationError != null) {
            const error = state.hyphenationError;
            this.cancelIncrementalLayout(state.generation);
            throw error;
        }
        if (state.pendingHyphenation != null) {
            return false;
        }
        const { ctx } = state;
        const section = ctx.viewModel.getChildren()[state.sectionIndex];
        if (section == null) {
            return true;
        }
        const config = state.sectionBreakConfig ?? prepareSectionBreakConfig(ctx, state.sectionIndex);
        if (config.autoHyphenation !== BooleanNumber.TRUE) {
            return true;
        }
        const pending: Promise<void>[] = [];
        const prepareNode = (node: DataStreamTreeNode, viewModel: DocumentViewModel): void => {
            if (state.preparedHyphenationNodes.has(node)) {
                return;
            }
            const previousPendingCount = pending.length;
            if (node.nodeType === DataStreamTreeNodeType.PARAGRAPH) {
                const paragraph = viewModel.getParagraph(node.endIndex);
                const snapshot = viewModel.getSnapshot();
                const style = resolveDocumentParagraphStyle(snapshot.documentStyle, paragraph?.paragraphStyle, {
                    styles: snapshot.styles,
                    paragraphStyleId: paragraph?.styleId,
                });
                const lang = getHyphenationLanguage(ctx, node.content ?? '', style, config);
                if (lang !== Lang.UNKNOWN && !ctx.hyphen.hasPattern(lang)) {
                    pending.push(ctx.hyphen.loadPattern(lang));
                }
            }
            for (const child of node.children) {
                prepareNode(child, viewModel);
            }
            if (pending.length === previousPendingCount) {
                state.preparedHyphenationNodes.add(node);
            }
        };
        // Page creation shapes headers/footers synchronously, including in tables.
        for (const [ids, models] of [
            [config.headerIds, config.headerTreeMap],
            [config.footerIds, config.footerTreeMap],
        ] as const) {
            for (const id of Object.values(ids ?? {})) {
                const model = models?.get(id);
                for (const node of model?.getChildren() ?? []) {
                    prepareNode(node, model!);
                }
            }
        }
        const paragraph = section.children[state.paragraphIndex];
        if (paragraph != null) {
            prepareNode(paragraph, ctx.viewModel);
        }
        if (pending.length === 0) {
            return true;
        }
        // Both executors yield before publishing geometry with a missing rule set.
        // Only the current block is prepared; already loaded languages stay synchronous.
        state.pendingHyphenation = Promise.all(pending).then(() => {
            state.pendingHyphenation = null;
        }, (error: unknown) => {
            state.pendingHyphenation = null;
            state.hyphenationError = error instanceof Error ? error : new Error(String(error));
        });
        return false;
    }

    private _advanceIncrementalLayout(state: IIncrementalLayoutState): void {
        if (state.fieldRefresh) {
            state.fieldRefresh.next();
            return;
        }
        if (state.referencePagination) {
            state.referencePagination.next();
            return;
        }
        // A validated paragraph preview belongs only to Main's protected page.
        // Rebuild from the editable source if the caller requests canonical continuation.
        if (state.interactionWindowResume?.projectedParagraphOnly) {
            this._restartPagination(state, this._prepareLayoutContext(this._fieldInputs));
            return;
        }
        const { ctx } = state;

        if (state.interactionWindowResume != null) {
            this._resumeAfterSealedInteractionPage(state);
        }

        if (!this._prepareIncrementalHyphenation(state)) {
            return;
        }

        if (state.pendingSlicedTableBuild != null) {
            if (!stepTableSkeletonsBuild(state.pendingSlicedTableBuild)) {
                return;
            }

            const pending = state.pendingSlicedTableBuild;
            if (pending.result != null) {
                cachePrecomputedSlicedTableSkeletons(
                    ctx,
                    pending.tableNode,
                    pending.availableHeight,
                    pending.result
                );
            }
            if (state.pendingParagraphCheckpoint != null) {
                const tableAnchors = ctx.skeletonResourceReference.drawingAnchor?.get(pending.table.tableId);
                this._restoreIncrementalParagraphCheckpoint(ctx, state.pendingParagraphCheckpoint);
                // Restore the enclosing paragraph, not the completed table's
                // newly paginated anchors with its old unbounded measurements.
                if (tableAnchors != null) {
                    ctx.skeletonResourceReference.drawingAnchor?.set(pending.table.tableId, tableAnchors);
                }
            }
            state.pendingSlicedTableBuild = null;
            state.pendingParagraphCheckpoint = null;
            return;
        }

        const sections = ctx.viewModel.getChildren();

        // The bounded preview never becomes a canonical layout. Structural content,
        // a new section, or a caller continuing past handoff needs the full context.
        if (state.continuousInteraction) {
            const node = sections[state.sectionIndex]?.children[state.paragraphIndex];
            if (state.anchorPublished || !state.sectionInitialized || !node ||
                node.nodeType !== DataStreamTreeNodeType.PARAGRAPH || node.children.length || node.blocks.length ||
                /\p{Control}/u.test(node.content?.slice(0, -1) ?? '') ||
                state.ctx.viewModel.getCollapsedHeadingAtOffset(node.startIndex)) {
                this._restartPagination(state, this._prepareLayoutContext(this._fieldInputs));
                return;
            }
        }
        if (state.sectionIndex >= sections.length) {
            this._finishIncrementalLayout(state);
            return;
        }

        const sectionNode = sections[state.sectionIndex];
        if (!state.sectionInitialized) {
            this._initializeIncrementalSection(state, sectionNode);
        }

        const sectionBreakConfig = state.sectionBreakConfig;
        const curSkeletonPage = getLastPage(ctx.skeleton.pages);
        if (sectionBreakConfig == null || curSkeletonPage == null) {
            throw new Error('Incremental document layout failed to initialize a section page.');
        }

        const paragraphNode = sectionNode.children[state.paragraphIndex];
        const tableNode = paragraphNode && !ctx.viewModel.getCollapsedHeadingAtOffset(paragraphNode.startIndex) && paragraphNode.children.length === 1 &&
            paragraphNode.children[0].nodeType === DataStreamTreeNodeType.TABLE
            ? paragraphNode.children[0]
            : null;
        if (tableNode != null) {
            state.pendingTableBuild ??= startTableSkeletonBuild(
                ctx,
                curSkeletonPage,
                ctx.viewModel,
                tableNode,
                sectionBreakConfig
            );
            if (state.pendingTableBuild != null && !stepTableSkeletonBuild(state.pendingTableBuild)) {
                return;
            }
            if (state.pendingTableBuild != null) {
                const tableSkeleton = state.pendingTableBuild.tableSkeleton;
                cachePrecomputedTableSkeleton(
                    ctx,
                    tableNode,
                    tableSkeleton
                );
            }
        }

        const checkpoint = tableNode == null || state.mode !== 'paginated'
            ? null
            : this._captureIncrementalParagraphCheckpoint(ctx, curSkeletonPage);
        if (checkpoint != null) {
            ctx.deferSlicedTableLayout = (request) => {
                const pending = startTableSkeletonsBuild(
                    ctx,
                    request.curPage,
                    request.viewModel,
                    request.tableNode,
                    request.sectionBreakConfig,
                    request.availableHeight
                );
                if (pending == null) {
                    return false;
                }

                state.pendingSlicedTableBuild = pending;
                state.pendingParagraphCheckpoint = checkpoint;
                return true;
            };
        }

        let result: ReturnType<typeof dealWithSection>;
        try {
            result = dealWithSection(
                ctx,
                ctx.viewModel,
                sectionNode,
                curSkeletonPage,
                sectionBreakConfig,
                state.layoutAnchor,
                {
                    startParagraphIndex: state.paragraphIndex,
                    maxParagraphs: 1,
                    reuseParagraph: state.continuousTextBase
                        ? (node, page) => this._reuseContinuousParagraph(state, node, page)
                        : undefined,
                }
            );
        } finally {
            ctx.deferSlicedTableLayout = undefined;
        }

        if (state.pendingSlicedTableBuild != null) {
            // The provisional paragraph result is discarded. The deferred table
            // calculation continues from the exact split point on later slices.
            return;
        }

        state.pendingTableBuild = null;

        const lastPage = getLastPage(ctx.skeleton.pages);
        if (result.pages[0] === lastPage) {
            result.pages.shift();
        }
        ctx.skeleton.pages.push(...result.pages);

        state.paragraphIndex = result.nextParagraphIndex;
        // The anchor only selects the first block of a resumed section. Keeping it
        // would reset dealWithSection to that same block on every later slice.
        state.layoutAnchor = null;
        const previouslyLaidOutThrough = state.laidOutThrough;
        state.laidOutThrough = Math.max(state.laidOutThrough, paragraphNode?.endIndex ?? -1);
        if (paragraphNode != null) {
            // Laying out the current block finalizes the previous block's collapsed
            // spacing. The current block remains an unstable continuation boundary
            // until its successor has been laid out.
            state.stableLaidOutThrough = Math.max(state.stableLaidOutThrough, previouslyLaidOutThrough);
            state.processedBlockCount++;
        }

        const interaction = state.continuousInteraction;
        if (interaction && interaction.deferredWrapTop !== Infinity) {
            const last = curSkeletonPage.sections[0].columns[0].lines.at(-1);
            if (last && interaction.sectionTop + last.top + last.lineHeight >= interaction.deferredWrapTop) {
                this._restartPagination(state, this._prepareLayoutContext(this._fieldInputs));
                return;
            }
        }
        if (state.continuousInteraction && !ctx.isDirty && !result.complete && paragraphNode &&
            ctx.skeleton.pages.length === 1 && !curSkeletonPage.skeTables.size && !curSkeletonPage.skeDrawings.size) {
            this._reuseContinuousViewport(state, state.continuousInteraction);
        }

        const continuation = ctx.skeleton.pages.at(-1);
        if (this._batchContinuousPublications && state.mode === 'continuous' && !ctx.isDirty &&
            !result.complete && paragraphNode && continuation && curSkeletonPage !== continuation &&
            continuation.breakType === BreakType.PAGE && !ctx.noteReferences?.size &&
            !continuation.skeDrawings.size && !continuation.skeColumnGroups.size && hasOnlyExplicitPageBoundaryMarkers(continuation)) {
            const breaks = this._continuousBreaks.get(ctx.skeleton) ?? [];
            breaks.push({
                end: paragraphNode.endIndex,
                sectionIndex: state.sectionIndex,
                nextParagraph: state.paragraphIndex,
                processedBlocks: state.processedBlockCount,
                sealedSections: ctx.skeleton.pages.slice(0, -1).reduce((sum, page) => sum + page.sections.length, 0),
                pageNumberStart: sectionBreakConfig.pageNumberStart,
                continuation: clonePageFlowForPublish(continuation),
            });
            this._continuousBreaks.set(ctx.skeleton, breaks);
        }

        const projectedParagraphOnly = state.interactionPageTail?.projectedParagraphOnly;
        if (!ctx.isDirty && paragraphNode != null && this._tryReuseInteractionPageTail(state, paragraphNode)) {
            return;
        }
        if (projectedParagraphOnly) {
            this._restartPagination(state, this._prepareLayoutContext(this._fieldInputs));
            return;
        }
        if (state.continuousInteraction && (ctx.isDirty || ctx.skeleton.pages.length !== 1 || result.complete ||
            curSkeletonPage.skeTables.size || curSkeletonPage.skeDrawings.size)) {
            this._restartPagination(state, this._prepareLayoutContext(this._fieldInputs));
            return;
        }
        if (ctx.isDirty) {
            this._restartDirtyIncrementalLayout(state);
            return;
        }

        if (result.complete) {
            ctx.endnoteLayout?.finishSection(ctx.skeleton.pages, state.sectionIndex, sectionBreakConfig);
            const nextColumnProperties = state.sectionIndex + 1 < sections.length
                ? prepareSectionBreakConfig(ctx, state.sectionIndex + 1).columnProperties ?? []
                : [];
            if (
                sectionBreakConfig.sectionTypeNext === SectionType.CONTINUOUS &&
                (sectionBreakConfig.columnProperties?.length ?? 0) > 0 &&
                !hasSameColumnGeometry(sectionBreakConfig.columnProperties!, nextColumnProperties)
            ) {
                const completedPage = getLastPage(ctx.skeleton.pages);
                if (completedPage != null) {
                    balanceFinalContinuousColumnSection(completedPage);
                }
            }
            state.sectionIndex++;
            state.paragraphIndex = 0;
            state.sectionInitialized = false;
            state.sectionBreakConfig = null;
            state.layoutAnchor = null;
            state.pendingTableBuild = null;
            state.pendingSlicedTableBuild = null;
            state.pendingParagraphCheckpoint = null;
        }

        if (state.sectionIndex >= sections.length) {
            this._finishIncrementalLayout(state);
        }
    }

    private _resumeAfterSealedInteractionPage(state: IIncrementalLayoutState): void {
        const resume = state.interactionWindowResume;
        if (resume == null) {
            return;
        }
        state.interactionWindowResume = null;
        state.interactionWindowComplete = false;
        state.interactionPageComplete = false;

        const page = state.ctx.skeleton.pages[state.priorityPageIndex];
        const section = page?.sections[0];
        const column = section?.columns[0];
        if (page == null || section == null || column == null) {
            return;
        }
        const firstSuffixLine = column.lines.findIndex((line) => line.paragraphIndex > resume.anchorEnd);
        if (firstSuffixLine >= 0) {
            column.lines.splice(firstSuffixLine);
        }
        const anchorLine = column.lines.at(-1);
        if (anchorLine != null) {
            anchorLine.lineHeight = Math.max(0, anchorLine.lineHeight - anchorLine.marginBottom);
            anchorLine.marginBottom = 0;
        }
        column.ed = resume.anchorEnd;
        column.isFull = false;
        section.ed = resume.anchorEnd;
        page.ed = resume.anchorEnd;
        for (const anchors of state.ctx.skeletonResourceReference.drawingAnchor?.values() ?? []) {
            for (const paragraphIndex of anchors.keys()) {
                if (paragraphIndex > resume.anchorEnd && paragraphIndex <= resume.pageEnd) {
                    anchors.delete(paragraphIndex);
                }
            }
        }
        state.sectionIndex = resume.sectionIndex;
        state.paragraphIndex = resume.paragraphIndex;
        state.processedBlockCount = resume.processedBlockCount;
        state.laidOutThrough = resume.anchorEnd;
        state.stableLaidOutThrough = Math.min(state.stableLaidOutThrough, resume.anchorEnd);
    }

    private _captureIncrementalParagraphCheckpoint(
        ctx: ILayoutContext,
        currentPage: IDocumentSkeletonPage
    ): IIncrementalParagraphCheckpoint {
        const pageIndex = ctx.skeleton.pages.indexOf(currentPage);
        if (pageIndex < 0) {
            throw new Error('Cannot checkpoint a page outside the active document skeleton.');
        }

        return {
            pageIndex,
            page: clonePageFlowForPublish(currentPage),
            skeHeaders: new Map(
                [...ctx.skeleton.skeHeaders].map(([key, pages]) => [key, new Map(pages)])
            ),
            skeFooters: new Map(
                [...ctx.skeleton.skeFooters].map(([key, pages]) => [key, new Map(pages)])
            ),
            skeListLevel: new Map(
                [...ctx.skeletonResourceReference.skeListLevel!].map(([key, levels]) => [
                    key,
                    Array.from(levels, (level) => [...(level ?? [])]),
                ])
            ),
            drawingAnchor: new Map(
                [...ctx.skeletonResourceReference.drawingAnchor!].map(([key, anchors]) => [
                    key,
                    new Map([...anchors].map(([index, anchor]) => [
                        index,
                        { ...anchor, elements: [...anchor.elements] },
                    ])),
                ])
            ),
            layoutStartPointer: { ...ctx.layoutStartPointer },
            isDirty: ctx.isDirty,
            floatObjectsCache: new Map(
                [...ctx.floatObjectsCache].map(([key, value]) => [key, { ...value }])
            ),
            paragraphConfigCache: new Map(
                [...ctx.paragraphConfigCache].map(([key, configs]) => [
                    key,
                    new Map([...configs].map(([index, config]) => [index, { ...config }])),
                ])
            ),
            sectionBreakConfigCache: new Map(ctx.sectionBreakConfigCache),
            paragraphsOpenNewPage: new Set(ctx.paragraphsOpenNewPage),
            paginationMetrics: ctx.paginationMetrics == null ? undefined : { ...ctx.paginationMetrics },
        };
    }

    private _restoreIncrementalParagraphCheckpoint(
        ctx: ILayoutContext,
        checkpoint: IIncrementalParagraphCheckpoint
    ): void {
        const replaceMap = <K, V>(target: Map<K, V>, source: Map<K, V>) => {
            target.clear();
            for (const [key, value] of source) {
                target.set(key, value);
            }
        };

        ctx.skeleton.pages.splice(
            checkpoint.pageIndex,
            ctx.skeleton.pages.length - checkpoint.pageIndex,
            checkpoint.page
        );
        checkpoint.page.parent = ctx.skeleton;
        replaceMap(ctx.skeleton.skeHeaders, checkpoint.skeHeaders);
        replaceMap(ctx.skeleton.skeFooters, checkpoint.skeFooters);
        replaceMap(ctx.skeletonResourceReference.skeListLevel!, checkpoint.skeListLevel);
        replaceMap(ctx.skeletonResourceReference.drawingAnchor!, checkpoint.drawingAnchor);

        for (const key of Object.keys(ctx.layoutStartPointer)) {
            delete ctx.layoutStartPointer[key];
        }
        Object.assign(ctx.layoutStartPointer, checkpoint.layoutStartPointer);
        ctx.isDirty = checkpoint.isDirty;
        replaceMap(ctx.floatObjectsCache, checkpoint.floatObjectsCache);
        replaceMap(ctx.paragraphConfigCache, checkpoint.paragraphConfigCache);
        replaceMap(ctx.sectionBreakConfigCache, checkpoint.sectionBreakConfigCache);
        ctx.paragraphsOpenNewPage.clear();
        for (const paragraphIndex of checkpoint.paragraphsOpenNewPage) {
            ctx.paragraphsOpenNewPage.add(paragraphIndex);
        }
        ctx.paginationMetrics = checkpoint.paginationMetrics == null
            ? undefined
            : { ...checkpoint.paginationMetrics };
    }

    private _initializeIncrementalSection(
        state: IIncrementalLayoutState,
        sectionNode: ReturnType<DocumentViewModel['getChildren']>[number]
    ): void {
        const { ctx } = state;
        const { skeleton, skeletonResourceReference, viewModel } = ctx;
        const allSkeletonPages = skeleton.pages;
        const sectionBreakConfig = prepareSectionBreakConfig(ctx, state.sectionIndex);
        const {
            sectionType,
            columnProperties,
            columnSeparatorType,
            pageNumberStart = 1,
            evenAndOddHeaders,
        } = sectionBreakConfig;
        const explicitPageNumberStart = viewModel.getSectionBreak(sectionNode.endIndex)?.pageNumberStart;
        const layoutAnchor = state.layoutAnchor;
        // Modern documents have one logical flow. Imported legacy section
        // metadata must append to that flow instead of creating physical page
        // fragments. Keep the anchored first section on its established restore
        // path; after the anchor is consumed, subsequent sections are continuous.
        const effectiveSectionType = state.mode === 'continuous' && layoutAnchor == null
            ? SectionType.CONTINUOUS
            : getEffectiveSectionType(sectionType);

        let curSkeletonPage = getLastPage(allSkeletonPages);
        let reuseNextColumn = false;

        sectionBreakConfig.pageNumberStart = getSectionPageNumberStart(ctx, state.sectionIndex, curSkeletonPage, sectionBreakConfig);

        ctx.sectionBreakConfigCache.set(sectionNode.endIndex, sectionBreakConfig);

        if (
            effectiveSectionType === SectionType.NEXT_COLUMN &&
            layoutAnchor == null &&
            curSkeletonPage != null &&
            hasCompatiblePageGeometry(curSkeletonPage, sectionBreakConfig)
        ) {
            updateBlockIndex(allSkeletonPages, -1, ctx.docsConfig.documentCompatibilityPolicy);
            reuseNextColumn = this._addNewSectionByNextColumn(
                curSkeletonPage,
                columnProperties!,
                columnSeparatorType!
            );
        }

        const reuseExplicitPageBreak =
            layoutAnchor == null &&
            (effectiveSectionType === SectionType.NEXT_PAGE || effectiveSectionType === SectionType.CONTINUOUS) &&
            curSkeletonPage?.breakType === BreakType.PAGE &&
            hasOnlyExplicitPageBoundaryMarkers(curSkeletonPage);
        const hasCompatibleContinuousPage =
            effectiveSectionType === SectionType.CONTINUOUS &&
            !reuseExplicitPageBreak &&
            curSkeletonPage != null &&
            hasCompatiblePhysicalPage(curSkeletonPage, sectionBreakConfig);
        if (hasCompatibleContinuousPage) {
            updateBlockIndex(allSkeletonPages, -1, ctx.docsConfig.documentCompatibilityPolicy);
        }

        if (
            hasCompatibleContinuousPage &&
            curSkeletonPage != null &&
            (layoutAnchor != null || hasAvailableContinuousSectionSpace(curSkeletonPage))
        ) {
            if (layoutAnchor != null) {
                this._restoreContinuousSection(curSkeletonPage, columnProperties!, columnSeparatorType!);
            } else {
                this._addNewSectionByContinuous(curSkeletonPage, columnProperties!, columnSeparatorType!);
            }
        } else if (!reuseNextColumn && (layoutAnchor == null || curSkeletonPage == null)) {
            const previousSkeletonPage = allSkeletonPages[allSkeletonPages.length - 2];
            const reuseOverflowedSectionBoundary =
                effectiveSectionType === SectionType.NEXT_PAGE &&
                curSkeletonPage?.breakType === BreakType.SECTION &&
                previousSkeletonPage?.sectionId === curSkeletonPage.sectionId &&
                hasOnlyExplicitPageBoundaryMarkers(curSkeletonPage);
            const reuseBoundaryPage = reuseExplicitPageBreak || reuseOverflowedSectionBoundary;
            let nextPageNumber = reuseBoundaryPage
                ? explicitPageNumberStart ?? curSkeletonPage.pageNumber
                : curSkeletonPage == null
                    ? pageNumberStart
                    : explicitPageNumberStart ?? getNextSkeletonPageNumber(curSkeletonPage, sectionBreakConfig);
            if (reuseBoundaryPage) {
                allSkeletonPages.pop();
            }
            if (
                curSkeletonPage != null &&
                effectiveSectionType === SectionType.NEXT_PAGE &&
                explicitPageNumberStart != null &&
                evenAndOddHeaders === BooleanNumber.TRUE &&
                (allSkeletonPages.length + 1) % 2 !== explicitPageNumberStart % 2
            ) {
                allSkeletonPages.push(createSkeletonPage(
                    ctx,
                    { ...sectionBreakConfig, headerIds: {}, footerIds: {} },
                    skeletonResourceReference,
                    curSkeletonPage.pageNumber + 1
                ));
            }
            if (
                curSkeletonPage != null &&
                (effectiveSectionType === SectionType.EVEN_PAGE || effectiveSectionType === SectionType.ODD_PAGE) &&
                !isTargetPageParity(nextPageNumber, effectiveSectionType)
            ) {
                const fillerPage = createSkeletonPage(
                    ctx,
                    { ...sectionBreakConfig, headerIds: {}, footerIds: {} },
                    skeletonResourceReference,
                    nextPageNumber
                );
                allSkeletonPages.push(fillerPage);
                nextPageNumber++;
            }
            // The first page of a continuing section can have any printed number.
            sectionBreakConfig.pageNumberStart = nextPageNumber;
            curSkeletonPage = createSkeletonPage(
                ctx,
                sectionBreakConfig,
                skeletonResourceReference,
                nextPageNumber
            );
            allSkeletonPages.push(curSkeletonPage);
        }

        state.sectionBreakConfig = sectionBreakConfig;
        state.sectionInitialized = true;

        if (layoutAnchor != null) {
            state.paragraphIndex = 0;
            for (let index = 0; index < sectionNode.children.length; index++) {
                if (sectionNode.children[index].endIndex === layoutAnchor) {
                    state.paragraphIndex = index;
                    break;
                }
            }
        }
    }

    private _restartDirtyIncrementalLayout(state: IIncrementalLayoutState): void {
        const { ctx } = state;
        this._continuousBreaks.delete(ctx.skeleton);
        state.continuousTextBase = undefined;
        const layoutAnchor = ctx.layoutStartPointer[''];

        // Match the established full-layout retry bound, but keep every retry on the
        // incremental scheduler. A wrapped floating object can invalidate lines that
        // precede its anchor; completing that retry synchronously would reintroduce the
        // exact long main-thread task that incremental pagination is meant to remove.
        if (layoutAnchor == null || (state.dirtyRetries.get(layoutAnchor) ?? 0) >= 10) {
            resetContext(ctx);
            this._finishIncrementalLayout(state);
            return;
        }

        state.dirtyRetries.set(layoutAnchor, (state.dirtyRetries.get(layoutAnchor) ?? 0) + 1);
        resetContext(ctx);
        ctx.layoutStartPointer[''] = null;

        const sections = ctx.viewModel.getChildren();
        let sectionIndex = sections.findIndex(({ startIndex, endIndex }) =>
            layoutAnchor >= startIndex && layoutAnchor <= endIndex
        );
        if (sectionIndex < 0) {
            sectionIndex = 0;
        }
        const section = sections[sectionIndex];
        const paragraphIndex = Math.max(
            0,
            section?.children.findIndex(({ endIndex }) => endIndex === layoutAnchor) ?? 0
        );
        const processedBeforeSection = sections
            .slice(0, sectionIndex)
            .reduce((count, item) => count + item.children.length, 0);

        if (state.mode === 'continuous') {
            this._onContinuousLayoutInvalidated?.(section?.children[paragraphIndex]?.startIndex ?? 0);
            state.continuousPublicationCache = undefined;
        }

        // A float can invalidate a paragraph on an earlier page, outside the
        // single block passed to dealWithSection in this scheduler slice.
        rollbackSectionPages(layoutAnchor, ctx.skeleton.pages);
        state.sectionIndex = sectionIndex;
        state.paragraphIndex = paragraphIndex;
        state.sectionInitialized = false;
        state.sectionBreakConfig = null;
        state.layoutAnchor = layoutAnchor;
        state.laidOutThrough = layoutAnchor - 1;
        state.stableLaidOutThrough = -1;
        state.processedBlockCount = processedBeforeSection + paragraphIndex;
        state.pendingTableBuild = null;
        state.pendingSlicedTableBuild = null;
        state.pendingParagraphCheckpoint = null;
        state.complete = false;
        state.reusedTail = false;
        state.tailConvergencePageCount = ctx.skeleton.pages.length;
        state.interactionPageTail = null;
        state.interactionPageComplete = false;
        state.interactionWindowComplete = false;
        state.interactionWindowResume = null;

        const dirtyPageIndex = this._findBodyPageIndex(ctx.skeleton.pages, layoutAnchor);
        const stablePrefixCount = Math.max(0, dirtyPageIndex);
        state.stablePageCount = Math.min(state.stablePageCount, stablePrefixCount);
        state.finalizedPageCount = Math.min(state.finalizedPageCount, stablePrefixCount);
        state.lastPublishedPageCount = Math.min(state.lastPublishedPageCount, stablePrefixCount);
        state.lastPublishedBlockCount = Math.min(state.lastPublishedBlockCount, state.processedBlockCount);
        state.continuousPublicationScheduler?.reset();
        if (state.priorityPageIndex >= stablePrefixCount) {
            state.anchorPublished = false;
        }
    }

    private _finishIncrementalLayout(state: IIncrementalLayoutState): void {
        const { ctx } = state;
        const { skeleton } = ctx;
        if (state.mode === 'continuous') {
            const fragmentGeometry = skeleton.pages.map(clonePageFlowForPublish);
            updateBlockIndex(fragmentGeometry, -1, ctx.docsConfig.documentCompatibilityPolicy);
            fragmentGeometry.forEach((geometry, index) => {
                const page = skeleton.pages[index];
                if (page != null) {
                    page.height = geometry.height;
                    page.width = geometry.width;
                }
            });
        }
        removeDupPages(ctx);
        mergeContinuousDuplicatePages(skeleton.pages, state.mode === 'continuous');
        if (ctx.footnoteLayout) {
            const sections = ctx.viewModel.getChildren();
            const config = ctx.sectionBreakConfigCache.get(sections[sections.length - 1]?.endIndex ?? -1)
                ?? prepareSectionBreakConfig(ctx, sections.length - 1);
            ctx.footnoteLayout.finish(skeleton.pages, config);
            updateBlockIndex(skeleton.pages, -1, ctx.docsConfig.documentCompatibilityPolicy);
        }
        if (state.mode === 'continuous') {
            updateBlockIndex(skeleton.pages, -1, ctx.docsConfig.documentCompatibilityPolicy);
            updateInlineDrawingCoordsAndBorder(ctx, skeleton.pages);
            layoutPagelessDocumentNotes(ctx, prepareSectionBreakConfig(ctx, ctx.viewModel.getChildren().length - 1));
        }
        for (const hSkeMap of skeleton.skeHeaders.values()) {
            for (const page of hSkeMap.values()) {
                updateInlineDrawingCoordsAndBorder(ctx, [page]);
            }
        }
        for (const fSkeMap of skeleton.skeFooters.values()) {
            for (const page of fSkeMap.values()) {
                updateInlineDrawingCoordsAndBorder(ctx, [page]);
            }
        }
        const retry = this._prepareFieldCountRetry(ctx);
        if (retry != null) {
            if (state.reason === 'initial' && state.mode === 'paginated' && state.retainReferenceCheckpoint &&
                !ctx.footnoteLayout && !ctx.headerFooterReferenceResolver && !ctx.fieldCountCandidates && !retry.fieldCountCycle) {
                state.fieldRefresh = this._refreshFieldLayout(state, retry);
            } else {
                this._restartPagination(state, retry);
            }
            return;
        }
        this._finishFieldLayout(state);
    }

    private* _refreshFieldLayout(state: IIncrementalLayoutState, retry: ILayoutContext): Generator<void, void, void> {
        const reused = yield* refreshPageFields(state.ctx, retry);
        state.fieldRefresh = undefined;
        if (reused) {
            state.paginationRevision++;
            this._finishFieldLayout(state);
        } else {
            // A failed probe may have staged story resources; restart with a fresh context.
            this._restartPagination(state, this._prepareFieldCountRetry(state.ctx)!);
        }
    }

    private _restartPagination(state: IIncrementalLayoutState, retry: ILayoutContext): void {
        state.continuousTextBase = undefined;
        state.continuousPublicationCache = undefined;
        state.paginationRevision++;
        state.continuousInteraction = undefined;
        state.ctx = retry;
        state.sectionIndex = 0;
        state.paragraphIndex = 0;
        state.sectionInitialized = false;
        state.sectionBreakConfig = null;
        state.layoutAnchor = null;
        state.laidOutThrough = -1;
        state.stableLaidOutThrough = -1;
        state.processedBlockCount = 0;
        state.pendingTableBuild = null;
        state.pendingSlicedTableBuild = null;
        state.pendingParagraphCheckpoint = null;
        state.stablePageCount = 0;
        state.finalizedPageCount = 0;
        state.lastPublishedPageCount = 0;
        state.lastPublishedBlockCount = 0;
        state.continuousPublicationScheduler?.reset();
        state.anchorPublished = false;
        state.reuseUnaffectedTail = false;
        state.reusedTail = false;
        state.tailConvergencePageCount = 0;
        state.interactionPageTail = null;
        state.interactionPageComplete = false;
        state.interactionWindowComplete = false;
        state.interactionWindowResume = null;
    }

    private _finishFieldLayout(state: IIncrementalLayoutState): void {
        const { ctx } = state;
        const { skeleton } = ctx;
        this._fieldInputs = { fieldPageCount: ctx.fieldPageCount, headerFooterFieldPageNumbers: ctx.headerFooterFieldPageNumbers };
        if (state.mode === 'continuous') {
            this._continuousBodyText.set(skeleton, ctx.viewModel.getBody()?.dataStream ?? '');
        }
        if (ctx.headerFooterReferenceBodies?.size) {
            const { body: _body, ...resources } = ctx.viewModel.getSnapshot();
            this._fieldInputs.references = { resources, bodies: ctx.headerFooterReferenceBodies };
        }
        // Reference projection resolves fields against the finalized page offsets.
        if (state.mode === 'paginated' && hasDocumentReferenceLayout(ctx.viewModel.getDataModel())) {
            this._finalizePaginatedPagesForPublication(state, skeleton.pages.length);
            state.referencePagination = this._paginateReferenceLayout(state);
            return;
        }
        this._referenceLayoutSnapshot = undefined;
        setPageParent(ctx.skeleton.pages, ctx.skeleton);
        state.complete = true;
        state.stableLaidOutThrough = state.laidOutThrough;
    }

    getCompletedPageCount(): number | undefined {
        return this._completedPageCount;
    }

    private _prepareFieldCountRetry(ctx: ILayoutContext): ILayoutContext | null {
        if (!ctx.hasPageCountDependentFields && !ctx.headerFooterReferenceResolver) {
            return null;
        }
        const referenceBodies = new Map<string, IDocumentBody>();
        if (ctx.headerFooterReferenceResolver) {
            const document = ctx.viewModel.getSnapshot();
            const measuredPages = ctx.skeleton.pages.map(clonePageFlowForPublish);
            updateBlockIndex(measuredPages, -1, ctx.docsConfig.documentCompatibilityPolicy);
            const pages = measuredPages.map((page) => ({
                start: page.st,
                end: page.ed,
                label: formatNoteNumber(page.pageNumber, page.pageNumberFormat),
                number: page.pageNumber,
                headerId: page.headerId,
                footerId: page.footerId,
            }));
            ctx.skeleton.pages.forEach((page, index) => {
                for (const [kind, id] of [['headers', page.headerId], ['footers', page.footerId]] as const) {
                    if (id) {
                        const body = ctx.headerFooterReferenceResolver!(document, kind, id, pages[index], pages);
                        if (body) {
                            referenceBodies.set(getHeaderFooterReferencePageKey(kind, id, page), body);
                        }
                    }
                }
            });
        }
        const referenceSignature = (bodies?: Map<string, IDocumentBody>): string => JSON.stringify(
            [...(bodies ?? [])].sort(([left], [right]) => left.localeCompare(right))
        );
        const pageNumbers = new Map<string, IHeaderFooterFieldPageNumber[]>();
        for (const page of ctx.skeleton.pages) {
            for (const [story, id] of [['header', page.headerId], ['footer', page.footerId]] as const) {
                const trees = story === 'header' ? ctx.docsConfig.headerTreeMap : ctx.docsConfig.footerTreeMap;
                if (!id || !trees?.get(id)?.getBody()?.customRanges?.some((range) =>
                    range.rangeType === CustomRangeType.FIELD && range.properties?.fieldType === 'PAGE')) {
                    continue;
                }
                const key = JSON.stringify([story, id]);
                const numbers = pageNumbers.get(key) ?? [];
                if (!numbers.some((number) => number.pageNumber === page.pageNumber && number.pageNumberFormat === page.pageNumberFormat)) {
                    numbers.push({ pageNumber: page.pageNumber, pageNumberFormat: page.pageNumberFormat });
                }
                pageNumbers.set(key, numbers);
            }
        }
        const signature = (numbers?: Map<string, IHeaderFooterFieldPageNumber[]>): string => JSON.stringify(
            [...(numbers ?? [])].sort(([left], [right]) => left.localeCompare(right))
                .map(([key, values]) => [key, values.map((value) => JSON.stringify(value)).sort()])
        );
        const countStable = !ctx.hasPageCountDependentFields || (ctx.fieldPageCount === ctx.skeleton.pages.length && signature(ctx.headerFooterFieldPageNumbers) === signature(pageNumbers));
        if (countStable && referenceSignature(ctx.headerFooterReferenceBodies) === referenceSignature(referenceBodies)) {
            return null;
        }
        const retry = this._prepareLayoutContext();
        retry.fieldPageCount = ctx.skeleton.pages.length;
        retry.headerFooterFieldPageNumbers = pageNumbers;
        retry.headerFooterReferenceBodies = referenceBodies;
        retry.headerFooterMinimumMargins = ctx.headerFooterMinimumMargins;
        retry.fieldCountCandidates = ctx.fieldCountCandidates ?? new Set();
        if (ctx.fieldPageCount != null) {
            retry.fieldCountCandidates.add(ctx.fieldPageCount);
        }
        if (referenceBodies.size || ctx.headerFooterReferenceBodies?.size) {
            retry.headerFooterReferenceCandidates = ctx.headerFooterReferenceCandidates ?? new Set();
            retry.headerFooterReferenceCandidates.add(JSON.stringify([ctx.fieldPageCount, signature(ctx.headerFooterFieldPageNumbers), referenceSignature(ctx.headerFooterReferenceBodies)]));
            retry.fieldCountCycle = ctx.fieldCountCycle || retry.headerFooterReferenceCandidates.has(JSON.stringify([retry.fieldPageCount, signature(pageNumbers), referenceSignature(referenceBodies)]));
        } else {
            retry.fieldCountCycle = ctx.fieldCountCycle || retry.fieldCountCandidates.has(retry.fieldPageCount);
        }
        return retry;
    }

    private _prepareLayoutContext(fields?: PageFieldInputs): ILayoutContext {
        const viewModel = this.getViewModel();
        const dataModel = viewModel.getDataModel();
        const { headerTreeMap, footerTreeMap } = viewModel.getHeaderFooterTreeMap();
        const { documentStyle, drawings, lists: customLists = {} } = viewModel.getSnapshot();
        const lists = {
            ...PRESET_LIST_TYPE,
            ...customLists,
        };
        const {
            paragraphLineGapDefault = 0,
            defaultTabStop = 10.5,
            textStyle = {},
            adjustLineHeightInTable = BooleanNumber.FALSE,
        } = documentStyle;

        const docsConfig: IDocsConfig = {
            lineGap: this._lineGap,
            headerTreeMap,
            footerTreeMap,
            lists,
            drawings,

            localeService: this._localeService,
            documentCompatibilityPolicy: getDocumentCompatibilityPolicy(
                documentStyle.documentFlavor,
                documentStyle.fontMetricScaleEnabled !== BooleanNumber.FALSE
            ),
            paragraphLineGapDefault,
            defaultTabStop,
            documentTextStyle: textStyle,
            adjustLineHeightInTable,
        };

        const skeleton = getNullSkeleton();

        const { skeHeaders, skeFooters, skeListLevel, drawingAnchor } = skeleton;

        const skeletonResourceReference: ISkeletonResourceReference = {
            skeHeaders,
            skeFooters,
            skeListLevel,
            drawingAnchor,
        };

        const hasPageCountDependentFields = [...headerTreeMap.values(), ...footerTreeMap.values()].some((story) =>
            story.getBody()?.customRanges?.some((range) => range.rangeType === CustomRangeType.FIELD &&
                (range.properties?.fieldType === 'NUMPAGES' || range.properties?.fieldType === 'PAGE')));
        const headerFooterReferenceResolver = hasDocumentHeaderFooterReferenceLayout(dataModel)
            ? getDocumentHeaderFooterReferenceResolver(dataModel)
            : undefined;
        const ctx: ILayoutContext = {
            // Continuous layout merges all source sections into one logical page.
            // Printed labels and reference bodies still go through the normal field check.
            fieldPageCount: documentStyle.documentFlavor === DocumentFlavor.MODERN
                ? 1
                : fields ? fields.fieldPageCount : this.getCompletedPageCount(),
            hasPageCountDependentFields,
            pageFieldConfigs: hasPageCountDependentFields ? new WeakMap() : undefined,
            headerFooterMinimumMargins: hasPageCountDependentFields || headerFooterReferenceResolver ? new Map() : undefined,
            headerFooterReferenceResolver,
            viewModel,
            dataModel,
            noteReferences: resolveNoteReferences(dataModel.getSnapshot()),
            skeleton,
            skeletonResourceReference,
            docsConfig,
            modernPageWidth: this._modernPageWidth,
            modernHorizontalMargin: this._modernHorizontalMargin,
            layoutStartPointer: {
                '': null, // '' is the main document.
            },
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
            hyphen: this._hyphen,
            languageDetector: this._languageDetector,
        };
        if (fields) {
            ctx.headerFooterFieldPageNumbers = fields.headerFooterFieldPageNumbers;
            if (fields.references && headerFooterReferenceResolver) {
                const { body: _body, ...resources } = viewModel.getSnapshot();
                // Resume with the stories that shaped these page boundaries. The field
                // pass rechecks their values and reservations against the edited body.
                if (Tools.diffValue(fields.references.resources, resources)) {
                    ctx.headerFooterReferenceBodies = fields.references.bodies;
                }
            }
        }
        if (ctx.noteReferences?.size && documentStyle.documentFlavor === DocumentFlavor.TRADITIONAL) {
            ctx.footnoteLayout = new DocumentFootnoteLayout(ctx);
            ctx.endnoteLayout = new DocumentEndnoteLayout(ctx);
        }
        return ctx;
    }

    /**
     * \v COLUMN_BREAK
     * \f PAGE_BREAK
     * \0 DOCS_END
     * \t TAB
     *
     * Needs to be changed：
     * \r PARAGRAPH
     * \n SECTION_BREAK
     *
     * \b customBlock: Scenarios where customBlock, images, mentions, etc. do not participate in the document flow.
     *
     * Table
     * \x1A table start
     * \x1B table row start
     * \x1C table cell start
     * \x1D table cell end
     * \x1E table row end
     * \x1F table end
     *
     * Special ranges within the document flow:：hyperlinks，field，structured document tags， bookmark，comment
     * \x1F customRange start
     * \x1E customRange end
     *
     * Split the document according to SectionBreak and perform layout calculations.
     * @returns view model: skeleton
     */

    private _createSkeleton(ctx: ILayoutContext, _bounds?: IViewportInfo): IDocumentSkeletonCached {
        const retries = new Map<number, number>();
        while (true) {
            this._createSkeletonPass(ctx);
            const anchor = ctx.layoutStartPointer[''];
            if (!ctx.isDirty || anchor == null || (retries.get(anchor) ?? 0) >= 10) {
                break;
            }
            // Bound retries at the same paragraph, not across independent reflows
            // throughout a long document. Iterate instead of growing the call stack.
            retries.set(anchor, (retries.get(anchor) ?? 0) + 1);
            resetContext(ctx);
        }
        const { skeleton, viewModel } = ctx;
        // Calculate page and section position information
        removeDupPages(ctx);
        if (ctx.footnoteLayout) {
            const sections = viewModel.getChildren();
            const config = ctx.sectionBreakConfigCache.get(sections[sections.length - 1]?.endIndex ?? -1)
                ?? prepareSectionBreakConfig(ctx, sections.length - 1);
            ctx.footnoteLayout.finish(skeleton.pages, config);
        }
        updateBlockIndex(skeleton.pages, -1, ctx.docsConfig.documentCompatibilityPolicy);
        mergeContinuousDuplicatePages(
            skeleton.pages,
            ctx.dataModel.documentStyle.documentFlavor === DocumentFlavor.MODERN
        );
        if (ctx.dataModel.documentStyle.documentFlavor === DocumentFlavor.MODERN) {
            layoutPagelessDocumentNotes(ctx, prepareSectionBreakConfig(ctx, viewModel.getChildren().length - 1));
        }
        // Calculate inline drawing position and update.
        updateInlineDrawingCoordsAndBorder(ctx, skeleton.pages);
        for (const hSkeMap of skeleton.skeHeaders.values()) {
            for (const page of hSkeMap.values()) {
                updateInlineDrawingCoordsAndBorder(ctx, [page]);
            }
        }
        for (const fSkeMap of skeleton.skeFooters.values()) {
            for (const page of fSkeMap.values()) {
                updateInlineDrawingCoordsAndBorder(ctx, [page]);
            }
        }
        setPageParent(skeleton.pages, skeleton);

        return skeleton;
    }

    private _createSkeletonPass(ctx: ILayoutContext): void {
        const { viewModel, skeleton, skeletonResourceReference } = ctx;

        const allSkeletonPages = skeleton.pages;

        let startSectionIndex = 0;

        const layoutAnchor = ctx.layoutStartPointer[''];

        // Reset layoutStartPointer.
        ctx.layoutStartPointer[''] = null;

        if (layoutAnchor != null) {
            for (let sectionIndex = 0; sectionIndex < viewModel.getChildren().length; sectionIndex++) {
                const sectionNode = viewModel.getChildren()[sectionIndex];
                const { endIndex, startIndex } = sectionNode;
                if (layoutAnchor >= startIndex && layoutAnchor <= endIndex) {
                    startSectionIndex = sectionIndex;
                    break;
                }
            }
        }

        // Loop the sections with the start section index.
        for (let i = startSectionIndex, len = viewModel.getChildren().length; i < len; i++) {
            const sectionNode = viewModel.getChildren()[i];
            const sectionLayoutAnchor = i === startSectionIndex ? layoutAnchor : null;
            const sectionBreakConfig = prepareSectionBreakConfig(ctx, i);
            const { sectionType, columnProperties, columnSeparatorType, sectionTypeNext, pageNumberStart = 1, evenAndOddHeaders } = sectionBreakConfig;
            const explicitPageNumberStart = viewModel.getSectionBreak(sectionNode.endIndex)?.pageNumberStart;
            const effectiveSectionType = getEffectiveSectionType(sectionType);

            let curSkeletonPage = getLastPage(allSkeletonPages);
            let reuseCurrentPage = false;
            let reuseNextColumn = false;

            sectionBreakConfig.pageNumberStart = getSectionPageNumberStart(ctx, i, curSkeletonPage, sectionBreakConfig);

            ctx.sectionBreakConfigCache.set(sectionNode.endIndex, sectionBreakConfig);

            if (
                effectiveSectionType === SectionType.NEXT_COLUMN &&
                sectionLayoutAnchor == null &&
                curSkeletonPage != null &&
                hasCompatiblePageGeometry(curSkeletonPage, sectionBreakConfig)
            ) {
                updateBlockIndex(allSkeletonPages, -1, ctx.docsConfig.documentCompatibilityPolicy);
                reuseNextColumn = this._addNewSectionByNextColumn(
                    curSkeletonPage,
                    columnProperties!,
                    columnSeparatorType!
                );
            }

            const reuseExplicitPageBreak =
                sectionLayoutAnchor == null &&
                (effectiveSectionType === SectionType.NEXT_PAGE || effectiveSectionType === SectionType.CONTINUOUS) &&
                curSkeletonPage?.breakType === BreakType.PAGE &&
                hasOnlyExplicitPageBoundaryMarkers(curSkeletonPage);
            const hasCompatibleContinuousPage =
                effectiveSectionType === SectionType.CONTINUOUS &&
                !reuseExplicitPageBreak &&
                curSkeletonPage != null &&
                hasCompatiblePhysicalPage(curSkeletonPage, sectionBreakConfig);
            if (hasCompatibleContinuousPage) {
                updateBlockIndex(allSkeletonPages, -1, ctx.docsConfig.documentCompatibilityPolicy);
            }

            if (
                hasCompatibleContinuousPage &&
                curSkeletonPage != null &&
                (sectionLayoutAnchor != null || hasAvailableContinuousSectionSpace(curSkeletonPage))
            ) {
                if (sectionLayoutAnchor != null) {
                    this._restoreContinuousSection(curSkeletonPage, columnProperties!, columnSeparatorType!);
                } else {
                    this._addNewSectionByContinuous(curSkeletonPage, columnProperties!, columnSeparatorType!);
                }
                reuseCurrentPage = true;
            } else if (reuseNextColumn) {
                reuseCurrentPage = true;
            } else if (sectionLayoutAnchor == null || curSkeletonPage == null) {
                const previousSkeletonPage = allSkeletonPages[allSkeletonPages.length - 2];
                const reuseOverflowedSectionBoundary =
                    effectiveSectionType === SectionType.NEXT_PAGE &&
                    curSkeletonPage?.breakType === BreakType.SECTION &&
                    previousSkeletonPage?.sectionId === curSkeletonPage.sectionId &&
                    hasOnlyExplicitPageBoundaryMarkers(curSkeletonPage);
                const reuseBoundaryPage = reuseExplicitPageBreak || reuseOverflowedSectionBoundary;
                let nextPageNumber = reuseBoundaryPage
                    ? explicitPageNumberStart ?? curSkeletonPage.pageNumber
                    : curSkeletonPage == null
                        ? pageNumberStart
                        : explicitPageNumberStart ?? getNextSkeletonPageNumber(curSkeletonPage, sectionBreakConfig);
                if (reuseBoundaryPage) {
                    allSkeletonPages.pop();
                }
                if (
                    curSkeletonPage != null &&
                    effectiveSectionType === SectionType.NEXT_PAGE &&
                    explicitPageNumberStart != null &&
                    evenAndOddHeaders === 1 &&
                    (allSkeletonPages.length + 1) % 2 !== explicitPageNumberStart % 2
                ) {
                    allSkeletonPages.push(createSkeletonPage(
                        ctx,
                        { ...sectionBreakConfig, headerIds: {}, footerIds: {} },
                        skeletonResourceReference,
                        curSkeletonPage.pageNumber + 1
                    ));
                }
                if (
                    curSkeletonPage != null &&
                    (effectiveSectionType === SectionType.EVEN_PAGE || effectiveSectionType === SectionType.ODD_PAGE) &&
                    !isTargetPageParity(nextPageNumber, effectiveSectionType)
                ) {
                    const fillerPage = createSkeletonPage(
                        ctx,
                        { ...sectionBreakConfig, headerIds: {}, footerIds: {} },
                        skeletonResourceReference,
                        nextPageNumber
                    );
                    allSkeletonPages.push(fillerPage);
                    nextPageNumber++;
                }
                sectionBreakConfig.pageNumberStart = nextPageNumber;
                curSkeletonPage = createSkeletonPage(
                    ctx,
                    sectionBreakConfig,
                    skeletonResourceReference,
                    nextPageNumber
                );
            }

            // Calculate page layout, block structure
            const { pages } = dealWithSection(
                ctx,
                viewModel,
                sectionNode,
                curSkeletonPage,
                sectionBreakConfig,
                sectionLayoutAnchor
            );

            const nextColumnProperties = i + 1 < len
                ? prepareSectionBreakConfig(ctx, i + 1).columnProperties ?? []
                : [];
            if (
                sectionTypeNext === SectionType.CONTINUOUS &&
                columnProperties!.length > 0 &&
                !hasSameColumnGeometry(columnProperties!, nextColumnProperties)
            ) {
                balanceFinalContinuousColumnSection(pages.at(-1) ?? curSkeletonPage);
            }

            if (reuseCurrentPage) {
                const reusedFirstPage = pages.shift();
                if (reusedFirstPage && allSkeletonPages.length > 0) {
                    allSkeletonPages[allSkeletonPages.length - 1] = reusedFirstPage;
                }
            }

            allSkeletonPages.push(...pages);
            ctx.endnoteLayout?.finishSection(allSkeletonPages, i, sectionBreakConfig);

            // The page needs to be reflowed due to floating objects.
            if (ctx.isDirty) {
                break;
            }
        }
    }

    // A page with multiple sections only occurs in SectionType.CONTINUOUS
    private _addNewSectionByContinuous(
        curSkeletonPage: IDocumentSkeletonPage,
        columnProperties: ISectionColumnProperties[],
        columnSeparatorType: ColumnSeparatorType
    ) {
        const sections = curSkeletonPage.sections;
        const lastSection = sections[sections.length - 1];
        const {
            pageWidth,
            pageHeight,
            marginTop: curPageMT,
            marginBottom: curPageMB,
            marginLeft: curPageML,
            marginRight: curPageMR,
        } = curSkeletonPage;
        const pageContentWidth = pageWidth - curPageML - curPageMR;
        const pageContentHeight = pageHeight - curPageMT - curPageMB;
        const lastSectionBottom = Math.max((lastSection?.top || 0) + (lastSection?.height || 0), getEndnoteFlowBottom(curSkeletonPage));
        const newSection = createSkeletonSection(
            columnProperties,
            columnSeparatorType,
            lastSectionBottom,
            0,
            pageContentWidth,
            pageContentHeight - lastSectionBottom
        );
        newSection.parent = curSkeletonPage;
        sections.push(newSection);
    }

    private _addNewSectionByNextColumn(
        curSkeletonPage: IDocumentSkeletonPage,
        columnProperties: ISectionColumnProperties[],
        columnSeparatorType: ColumnSeparatorType
    ): boolean {
        const currentColumn = getLastNotFullColumnInfo(curSkeletonPage);
        const nextColumnIndex = currentColumn == null ? 0 : currentColumn.index + 1;
        const columnCount = columnProperties.length || 1;
        if (nextColumnIndex >= columnCount) {
            return false;
        }

        const {
            pageWidth,
            pageHeight,
            marginTop,
            marginBottom,
            marginLeft,
            marginRight,
        } = curSkeletonPage;
        const sectionTop = curSkeletonPage.sections[curSkeletonPage.sections.length - 1]?.top ?? 0;
        const newSection = createSkeletonSection(
            columnProperties,
            columnSeparatorType,
            sectionTop,
            0,
            pageWidth - marginLeft - marginRight,
            pageHeight - marginTop - marginBottom - sectionTop
        );
        newSection.columns.slice(0, nextColumnIndex).forEach((column) => {
            column.isFull = true;
        });
        newSection.parent = curSkeletonPage;
        curSkeletonPage.sections.push(newSection);
        return true;
    }

    private _restoreContinuousSection(
        curSkeletonPage: IDocumentSkeletonPage,
        columnProperties: ISectionColumnProperties[],
        columnSeparatorType: ColumnSeparatorType
    ) {
        const section = curSkeletonPage.sections[curSkeletonPage.sections.length - 1];
        if (section == null) {
            return;
        }

        const pageContentWidth = curSkeletonPage.pageWidth - curSkeletonPage.marginLeft - curSkeletonPage.marginRight;
        const pageContentHeight = curSkeletonPage.pageHeight - curSkeletonPage.marginTop - curSkeletonPage.marginBottom;
        const restoredSection = createSkeletonSection(
            columnProperties,
            columnSeparatorType,
            section.top,
            0,
            pageContentWidth,
            pageContentHeight - section.top
        );

        for (const column of restoredSection.columns.slice(section.columns.length)) {
            column.parent = section;
            section.columns.push(column);
        }
        section.colCount = restoredSection.colCount;
        section.height = restoredSection.height;
    }

    private _findNodeByIndex(charIndex: number, segmentId = '', segmentPageIndex = -1, preferLeadingProjection = false) {
        const skeletonData = this.getSkeletonData();

        if (skeletonData == null) {
            return;
        }

        const { pages, skeFooters, skeHeaders } = skeletonData;
        // Unlike repeated headers/footers, a note offset identifies one
        // fragment. Its previous physical page is only a presentation hint.
        const isRepeatedSegment = segmentId !== '' && (skeHeaders.has(segmentId) || skeFooters.has(segmentId));

        for (const page of pages) {
            const curPageIndex = pages.indexOf(page);
            if (isRepeatedSegment && segmentPageIndex >= 0 && curPageIndex !== segmentPageIndex) {
                continue;
            }

            const { pageWidth } = page;
            let segmentPage = page;

            if (segmentId) {
                const maybeHeaderSke = skeHeaders.get(segmentId)?.get(page.headerLayoutKey ?? pageWidth);
                const maybeFooterSke = skeFooters.get(segmentId)?.get(page.footerLayoutKey ?? pageWidth);
                const note = page.notes?.find((fragment) => fragment.noteId === segmentId &&
                    fragment.page.st <= charIndex && charIndex <= fragment.page.ed);
                if (note) {
                    segmentPage = note.page;
                } else if (maybeHeaderSke) {
                    segmentPage = maybeHeaderSke;
                } else if (maybeFooterSke) {
                    segmentPage = maybeFooterSke;
                } else {
                    continue;
                }
                segmentPage = resolveMostSpecificPageByCharIndex(segmentPage, charIndex);
            } else {
                segmentPage = resolveMostSpecificPageByCharIndex(page, charIndex);
            }

            const { sections, st, ed } = segmentPage;
            const segmentPageParent = segmentPage.parent as { page?: IDocumentSkeletonPage; parent?: { columnGroupId?: string } } | undefined;
            const isColumnSegmentPage = segmentId === '' &&
                segmentPageParent?.page === segmentPage &&
                segmentPageParent.parent?.columnGroupId;

            if (charIndex < st || charIndex > ed + Number(preferLeadingProjection)) {
                if (isColumnSegmentPage) {
                    const boundary = getBoundaryGlyphInPage(segmentPage, charIndex >= ed);

                    if (boundary) {
                        return {
                            page: segmentPage,
                            pageType: segmentPage.type,
                            segmentPageIndex,
                            ...boundary,
                        };
                    }
                }

                continue;
            }

            for (const section of sections) {
                const { columns, st, ed } = section;

                if (charIndex < st || charIndex > ed + Number(preferLeadingProjection)) {
                    continue;
                }

                for (const column of columns) {
                    const { lines, st, ed } = column;

                    if (charIndex < st || charIndex > ed + Number(preferLeadingProjection)) {
                        continue;
                    }

                    for (const line of lines) {
                        const { divides, st, ed } = line;
                        const divideLength = divides.length;

                        if (charIndex < st || charIndex > ed + Number(preferLeadingProjection)) {
                            continue;
                        }

                        for (let i = 0; i < divideLength; i++) {
                            const divide = divides[i];
                            const { glyphGroup, st, ed } = divide;

                            if (charIndex < st || charIndex > ed + Number(preferLeadingProjection)) {
                                continue;
                            }

                            // Some glyph.content's length maybe great than 1, so the charIndex is not equal to glyphIndex.
                            let delta = charIndex - st;

                            for (const glyph of glyphGroup) {
                                // Expanded reference text can paint several glyphs at one source boundary.
                                const isLeadingProjection = preferLeadingProjection && delta === 0 &&
                                    glyph.referenceSourceBoundary === true && Boolean(glyph.content?.length);
                                delta -= glyph.count;

                                if (delta < 0 || isLeadingProjection) {
                                    return {
                                        page: segmentPage,
                                        pageType: segmentPage.type,
                                        section,
                                        column,
                                        line,
                                        divide,
                                        glyph,
                                        segmentPageIndex: segmentId ? curPageIndex : segmentPageIndex,
                                    };
                                }
                            }
                        }
                    }
                }
            }

            if (isColumnSegmentPage) {
                const boundary = getBoundaryGlyphInPage(segmentPage, charIndex >= segmentPage.ed);

                if (boundary) {
                    return {
                        page: segmentPage,
                        pageType: segmentPage.type,
                        segmentPageIndex,
                        ...boundary,
                    };
                }
            }
        }
    }
}
