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

import type {
    DocumentDataModel,
    IBullet,
    ICustomRangeForInterceptor,
    IDocDrawingBase,
    IDocStyles,
    IDocumentBody,
    IDocumentData,
    IDocumentStyle,
    IMargin,
    INumberUnit,
    IObjectPositionH,
    IObjectPositionV,
    IParagraph,
    IParagraphBorder,
    IParagraphStyle,
    Nullable,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import {
    AlignTypeH,
    AlignTypeV,
    BooleanNumber,
    ColumnSeparatorType,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocStyleType,
    DocumentFlavor,
    GridType,
    HorizontalAlign,
    mergeWith,
    MODERN_DOCUMENT_DEFAULT_MARGIN,
    MODERN_DOCUMENT_WIDTH,
    ModernDocumentWidthMode,
    NAMED_STYLE_MAP,
    NumberUnitType,
    ObjectMatrix,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PageOrientType,
    resolveDocumentParagraphBullet,
    resolveDocumentParagraphStyle,
    resolveDocumentTextStyle,
    resolveSectionHeaderFooterReferences,
    SectionType,
    SpacingRule,
    VerticalAlign,
    WrapStrategy,
} from '@univerjs/core';
import type {
    IDocumentSkeletonCached,
    IDocumentSkeletonColumn,
    IDocumentSkeletonDivide,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonFontStyle,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonHeaderFooter,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonParagraphBorders,
    IDocumentSkeletonRow,
    IDocumentSkeletonSection,
    IDocumentSkeletonTable,
    ISkeletonResourceReference,
} from '../../../basics/i-document-skeleton-cached';
import type { IDocsConfig, IParagraphConfig, ISectionBreakConfig } from '../../../basics/interfaces';
import type { IBoundRectNoAngle } from '../../../basics/vector2';
import type { IDocumentCompatibilityPolicy } from '../document-compatibility';
import type {
    IDocumentLayoutParagraph,
    IDocumentLayoutParagraphStyle,
    IDocumentLayoutSectionBreak,
    IDocumentLayoutStyle,
    IDocumentLayoutTextStyle,
} from '../document-layout-presentation';
import type { DocumentHeaderFooterReferenceResolver } from '../header-footer-reference';
import type { DataStreamTreeNode } from '../view-model/data-stream-tree-node';
import type { DocumentViewModel } from '../view-model/document-view-model';
import type { DocumentEndnoteLayout } from './endnote-layout';
import type { DocumentFootnoteLayout } from './footnote-layout';
import type { Hyphen } from './hyphenation/hyphen';
import type { LanguageDetector } from './hyphenation/language-detector';
import type { INoteReferenceLayout } from './note-numbering';
import { DEFAULT_DOCUMENT_FONTSIZE } from '../../../basics/const';
import { GlyphType, LineType } from '../../../basics/i-document-skeleton-cached';
import { isFunction, ptToPixel, resolveDocumentDefaultFont, resolveTextStyleEastAsiaFont } from '../../../basics/tools';
import { getDocumentCompatibilityPolicy, getDocumentFontStyle, isTraditionalDocumentCompatibility } from '../document-compatibility';
import { getDocumentLayoutPresentation } from '../document-layout-presentation';
import { getDocPageCenterOffset } from '../liquid';
import {
    getDocsTableRenderViewport,
    getDocsTableViewportLeft,
    hasDocsTableHorizontalViewport,
} from '../table-render-viewport';
import { updateInlineDrawingPosition } from './block/paragraph/layout-ruler';
import { getGlyphGroupFontBoundingBox, internLayoutGlyphStyle } from './model/glyph';
import { getCustomDecorationStyle } from './style/custom-decoration';
import { getCustomRangeStyle } from './style/custom-range';

export function getLastPage(pages: IDocumentSkeletonPage[]) {
    return pages[pages.length - 1];
}

export function getLastSection(page: IDocumentSkeletonPage) {
    return page.sections?.[page.sections.length - 1];
}

export function getLastColumn(page: IDocumentSkeletonPage) {
    const columns = getLastSection(page).columns;
    return columns?.[columns.length - 1];
}

export function getLastLine(page: IDocumentSkeletonPage) {
    const lines = getLastNotFullColumnInfo(page)?.column.lines;
    return lines?.[lines.length - 1];
}

export function getLastLineByColumn(column: IDocumentSkeletonColumn) {
    return column.lines[column.lines.length - 1];
}

export function getPageContentWidth(page: IDocumentSkeletonPage) {
    const { pageWidth, marginLeft: pageMarginLeft, marginRight: pageMarginRight } = page;

    return pageWidth - pageMarginLeft - pageMarginRight;
}

export function getPreLine(line: IDocumentSkeletonLine) {
    const column = line.parent;
    const index = column?.lines.indexOf(line);
    if (!index || index === -1 || index - 1 < 0) {
        return;
    }

    return column?.lines[index - 1];
}

export function getColumnByDivide(divide: IDocumentSkeletonDivide) {
    const column = divide.parent?.parent;
    if (column) {
        return column;
    }
}

export function getLastNotFullColumnInfo(page: IDocumentSkeletonPage) {
    const section = getLastSection(page);
    for (let i = 0; i < section.columns.length; i++) {
        const column = section.columns[i];
        if (!column.isFull) {
            return {
                column,
                isLast: i === section.columns.length - 1,
                index: i,
            };
        }
    }
}

export function getLastNotFullDivideInfo(page: IDocumentSkeletonPage) {
    const line = getLastLine(page);
    if (!line) {
        return;
    }
    for (let i = 0; i < line.divides.length; i++) {
        const divide = line.divides[i];
        if (!divide.isFull) {
            return {
                divide,
                isLast: i === line.divides.length - 1,
                index: i,
            };
        }
    }
}

export function getNextDivide(curLine: IDocumentSkeletonLine, curDivide: IDocumentSkeletonDivide) {
    const index = curLine.divides.indexOf(curDivide);
    if (index === -1) {
        return;
    }
    return curLine.divides[index + 1];
}

export function getLastRemainingDivide(curLine: IDocumentSkeletonLine) {
    // Except for divide, the other elements will not be created in advance.
    if (!curLine) {
        return;
    }
    for (let i = 0; i < curLine.divides.length; i++) {
        const curDivide = curLine.divides[i];
        const nextDivide = curLine.divides[i + 1];
        if (curDivide.glyphGroup.length === 0) {
            return curDivide;
        }
        if (!nextDivide || nextDivide.glyphGroup.length === 0) {
            return curDivide;
        }
    }
}

export function getLastSpan(page: IDocumentSkeletonPage) {
    const glyphGroup = getLastNotFullDivideInfo(page)?.divide.glyphGroup;
    return glyphGroup?.[glyphGroup.length - 1];
}

export function isColumnFull(page: IDocumentSkeletonPage) {
    const section = getLastSection(page);
    const columnsLen = section.columns.length;
    for (let i = 0; i < columnsLen; i++) {
        const column = section.columns[i];
        if (!column.isFull) {
            return false;
        }
    }
    return true;
}

export function isBlankPage(page: IDocumentSkeletonPage) {
    if (page.sections.length > 1) {
        return false;
    }

    const section = getLastSection(page);
    const columnsLen = section.columns.length;

    for (let i = 0; i < columnsLen; i++) {
        const column = section.columns[i];
        const state = isBlankColumn(column);

        if (!state) {
            return false;
        }
    }

    return true;
}

export function isBlankColumn(column: IDocumentSkeletonColumn) {
    const lines = column.lines;
    if (lines.length > 1) {
        return false;
    }

    const line = lines[lines.length - 1];

    return isLineBlank(line);
}

function isLineBlank(line?: IDocumentSkeletonLine) {
    if (!line) {
        return true;
    }

    for (let i = 0; i < line.divides.length; i++) {
        const spanCount = line.divides[i].glyphGroup.length;
        if (spanCount > 1) {
            return false;
        }
        if (spanCount === 1) {
            const lastSpan = line.divides[i].glyphGroup[0];
            const { glyphType, raw, streamType, width } = lastSpan;
            const isZeroWidthColumnBreak =
                width === 0 &&
                (raw === DataStreamTreeTokenType.COLUMN_BREAK ||
                    streamType === DataStreamTreeTokenType.COLUMN_BREAK);
            if (glyphType !== GlyphType.TAB && glyphType !== GlyphType.LIST && !isZeroWidthColumnBreak) {
                return false;
            }
        }
    }

    return true;
}

export function getNumberUnitValue(unitValue: Nullable<INumberUnit>, benchMark: number) {
    if (!unitValue) {
        return 0;
    }

    const { v: value, u: unit } = unitValue;

    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 0;
    }

    if (!unit) {
        return value;
    }

    if (unit === NumberUnitType.PIXEL) {
        return value;
    }

    if ((unit === NumberUnitType.CHARACTER || unit === NumberUnitType.LINE) && value === 0 && Number.isFinite(unitValue.fallback)) {
        return unitValue.fallback!;
    }

    return value * benchMark;
}

export function resolveParagraphCharacterIndents(
    ctx: ILayoutContext,
    glyphs: IDocumentSkeletonGlyph[],
    style: IDocumentLayoutParagraphStyle
): IDocumentLayoutParagraphStyle {
    const keys = ['indentStart', 'indentEnd', 'indentFirstLine', 'hanging'] as const;
    if (!keys.some((key) => style[key]?.u === NumberUnitType.CHARACTER)) {
        return style;
    }
    const snapshot = ctx.dataModel.getSnapshot();
    const documentStyle = ctx.dataModel.documentStyle;
    const normal = resolveDocumentTextStyle(snapshot.styles, documentStyle.defaultParagraphStyleId);
    // Word uses Normal for side indents and the first body run for first-line indents.
    const sideSize = ptToPixel(normal.fs ?? documentStyle.textStyle?.fs ?? 11);
    const firstGlyph = glyphs.find((glyph) => glyph.glyphType !== GlyphType.LIST && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH);
    const firstSize = ptToPixel(firstGlyph?.fontStyle?.originFontSize ?? style.textStyle?.fs ?? normal.fs ?? documentStyle.textStyle?.fs ?? 11);
    const startIsCharacters = style.indentStart?.u === NumberUnitType.CHARACTER && style.indentStart.v !== 0;
    const hangingIsCharacters = style.hanging?.u === NumberUnitType.CHARACTER && style.hanging.v !== 0;
    const resolved = { ...style };
    for (const key of keys) {
        if (style[key]?.u === NumberUnitType.CHARACTER) {
            resolved[key] = { v: getNumberUnitValue(style[key], key === 'indentStart' || key === 'indentEnd' ? sideSize : firstSize) };
        }
    }
    if (hangingIsCharacters || (startIsCharacters && resolved.hanging?.v)) {
        resolved.indentStart = { v: (startIsCharacters ? resolved.indentStart?.v ?? 0 : 0) + getNumberUnitValue(resolved.hanging, firstSize) };
    }
    return resolved;
}

// Return charSpaceApply, choose between grid or font to calculate the length of a tab, where one tab represents a length of 1 character.
export function getCharSpaceApply(
    charSpace: number = 0,
    defaultTabStop: number,
    gridType = GridType.LINES,
    snapToGrid = BooleanNumber.TRUE
) {
    let charSpaceApply = 1;

    if (validationGrid(gridType, snapToGrid)) {
        // When the character grid is enabled, the reference for defaultTabStop is charSpace.
        charSpaceApply = charSpace;
    }
    charSpaceApply *= defaultTabStop; // Multiply it by the value set for defaultTabStop.

    return charSpaceApply;
}

export function validationGrid(gridType = GridType.LINES, snapToGrid = BooleanNumber.FALSE) {
    return (
        snapToGrid === BooleanNumber.TRUE &&
        (gridType === GridType.LINES_AND_CHARS || gridType === GridType.SNAP_TO_CHARS)
    );
}

export function reachesNextDocumentGridLine(lineSpacing: number, spaceBelow: number, linePitch: number) {
    return linePitch > 0 &&
        lineSpacing * linePitch + Math.max(0, spaceBelow) >=
        (Math.floor(lineSpacing + 1e-6) + 1) * linePitch - 1e-6;
}

export function getLineHeightConfig(sectionBreakConfig: ISectionBreakConfig, paragraphConfig: IParagraphConfig) {
    const { paragraphStyle = {}, useWordStyleLineHeight = false, isInsideTable = false } = paragraphConfig;
    const {
        linePitch = 15.6,
        paragraphLineGapDefault = 0,
        adjustLineHeightInTable = BooleanNumber.FALSE,
    } = sectionBreakConfig;
    const gridType = sectionBreakConfig.gridType ?? (useWordStyleLineHeight ? GridType.DEFAULT : GridType.LINES);
    const hasLineGrid = gridType === GridType.LINES || gridType === GridType.LINES_AND_CHARS;
    const defaultSnapToGrid = useWordStyleLineHeight && (
        !hasLineGrid || (isInsideTable && adjustLineHeightInTable !== BooleanNumber.TRUE)
    )
        ? BooleanNumber.FALSE
        : BooleanNumber.TRUE;
    const { lineSpacing: requestedLineSpacing = 0, spacingRule: requestedSpacingRule = SpacingRule.AUTO, snapToGrid = defaultSnapToGrid } = paragraphStyle;
    const hasValidLineSpacing = Number.isFinite(requestedLineSpacing) && requestedLineSpacing > 0;
    const lineSpacing = hasValidLineSpacing ? requestedLineSpacing : 0;
    const spacingRule = hasValidLineSpacing ? requestedSpacingRule : SpacingRule.AUTO;

    // Flavored docs use Word-style single spacing by default.
    // Embedded sheet/slides documents keep the legacy grid-based fallback.
    let lineSpacingApply = lineSpacing;
    if (useWordStyleLineHeight && lineSpacing === 0 && spacingRule === SpacingRule.AUTO) {
        lineSpacingApply = 1;
    } else if (
        !useWordStyleLineHeight &&
        (gridType === GridType.LINES || gridType === GridType.LINES_AND_CHARS) &&
        lineSpacing === 0 &&
        spacingRule === SpacingRule.AUTO
    ) {
        lineSpacingApply = 1;
    }

    return { paragraphLineGapDefault, linePitch, gridType, lineSpacing: lineSpacingApply, spacingRule, snapToGrid, useWordStyleLineHeight };
}

export function getCharSpaceConfig(sectionBreakConfig: ISectionBreakConfig, paragraphConfig: IParagraphConfig) {
    const { paragraphStyle = {} } = paragraphConfig;

    const {
        charSpace = 0,
        gridType = GridType.LINES,
        defaultTabStop = 36,
        documentTextStyle = {},
    } = sectionBreakConfig;

    const { fs: documentFontSize = DEFAULT_DOCUMENT_FONTSIZE } = documentTextStyle;

    const {
        snapToGrid = BooleanNumber.TRUE,
        defaultTabStop: paragraphDefaultTabStop,
    } = paragraphStyle;

    return {
        charSpace,
        documentFontSize,
        defaultTabStop: paragraphDefaultTabStop ?? defaultTabStop,
        gridType,
        snapToGrid,
    };
}

/**
 * Reconciles visible glyph flow with the model's paragraph endpoint.
 *
 * Imported documents can contain non-rendering flow tokens between paragraphs.
 * Counting only visible glyphs then shifts every following caret and hit-test
 * offset. A complete paragraph provides a model-owned checkpoint from which its
 * visible range can be derived without changing the layout algorithm.
 */
function getParagraphLogicalStartAnchors(pages: IDocumentSkeletonPage[]): Map<IDocumentSkeletonLine, number> {
    const paragraphs = new Map<number, {
        firstLine: IDocumentSkeletonLine;
        glyphCount: number;
        paragraphEndGlyphCount?: number;
        terminal?: string;
    }>();

    for (const page of pages) {
        for (const section of page.sections) {
            for (const column of section.columns) {
                for (const line of column.lines) {
                    const paragraph = paragraphs.get(line.paragraphIndex);
                    let glyphCount = paragraph?.glyphCount ?? 0;
                    let paragraphEndGlyphCount = paragraph?.paragraphEndGlyphCount;
                    for (const divide of line.divides) {
                        for (const glyph of divide.glyphGroup) {
                            if (glyph.glyphType === GlyphType.LIST) {
                                continue;
                            }
                            glyphCount += glyph.count;
                            if ((glyph.raw ?? glyph.streamType) === DataStreamTreeTokenType.PARAGRAPH) {
                                paragraphEndGlyphCount = glyphCount;
                            }
                        }
                    }
                    const lastDivide = line.divides[line.divides.length - 1];
                    const lastGlyph = lastDivide?.glyphGroup[lastDivide.glyphGroup.length - 1];
                    paragraphs.set(line.paragraphIndex, {
                        firstLine: paragraph?.firstLine ?? line,
                        glyphCount,
                        paragraphEndGlyphCount,
                        terminal: lastGlyph?.raw ?? lastGlyph?.streamType,
                    });
                }
            }
        }
    }

    const anchors = new Map<IDocumentSkeletonLine, number>();
    for (const [paragraphIndex, paragraph] of paragraphs) {
        const { firstLine, glyphCount, paragraphEndGlyphCount, terminal } = paragraph;
        if (!firstLine.paragraphStart || paragraphIndex < 0) {
            continue;
        }

        if (
            terminal !== DataStreamTreeTokenType.PARAGRAPH &&
            terminal !== DataStreamTreeTokenType.SECTION_BREAK &&
            terminal !== DataStreamTreeTokenType.DOCS_END
        ) {
            continue;
        }

        // paragraphIndex points at the paragraph mark, not at a following section
        // terminator that shaping may append to the same line (including in cells).
        anchors.set(firstLine, paragraphIndex - (paragraphEndGlyphCount ?? glyphCount) + 1);
    }

    return anchors;
}

export function getLineMetricGlyphs(
    glyphGroup: IDocumentSkeletonGlyph[],
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy,
    previousGlyphs: IDocumentSkeletonGlyph[] = []
): IDocumentSkeletonGlyph[] {
    if (documentCompatibilityPolicy?.mode !== 'drawingml') {
        return glyphGroup;
    }
    const hasText = (glyph: IDocumentSkeletonGlyph) =>
        glyph.content && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH && glyph.glyphType !== GlyphType.LIST;
    // An empty line needs the paragraph-end font; a populated DrawingML line does not.
    return glyphGroup.some(hasText) || previousGlyphs.some(hasText)
        ? glyphGroup.filter((glyph) => glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH)
        : glyphGroup;
}

export function getDrawingMLLineBaseline(lineHeight: number, ascent: number, descent: number): number {
    const bottomAlignedBaseline = lineHeight - descent;
    // Preserve the quarter-line descent without crossing either natural font edge near its line height.
    return Math.min(Math.max(lineHeight * 0.75, Math.min(ascent, bottomAlignedBaseline)), Math.max(ascent, bottomAlignedBaseline));
}

export function updateBlockIndex(
    pages: IDocumentSkeletonPage[],
    start: number = -1,
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy
) {
    let prePageStartIndex = start;
    const paragraphLogicalStartAnchors = getParagraphLogicalStartAnchors(pages);
    // Real docs declare a classic/modern compatibility mode, so their measured layout column
    // width can be reused. Embedded editors (including DrawingML text) must fall back to
    // content width; otherwise a sheet cell editor may stretch to the far edge of the canvas.
    const shouldUseLayoutColumnWidth = documentCompatibilityPolicy?.mode !== 'unspecified' && documentCompatibilityPolicy?.mode !== 'drawingml';

    for (const page of pages) {
        const { sections, skeTables, skeColumnGroups = new Map() } = page;
        const pageStartIndex = prePageStartIndex;
        const pageEndIndex = pageStartIndex;
        let preSectionStartIndex = pageStartIndex;
        let maxContentWidth = Number.NEGATIVE_INFINITY;
        let contentHeight = 0;

        for (const section of sections) {
            collapseRedundantColumnBreakOverflow(section);
            const { columns } = section;
            const sectionStartIndex = preSectionStartIndex;
            const sectionEndIndex = pageStartIndex;
            let preColumnStartIndex = sectionStartIndex;
            let maxSectionHeight = Number.NEGATIVE_INFINITY;
            let sectionWidth = 0;

            for (const column of columns) {
                const { lines } = column;
                const columStartIndex = preColumnStartIndex;
                const columnEndIndex = columStartIndex;
                let preLineStartIndex = columStartIndex;
                let columnHeight = 0;
                let maxColumnWidth = Number.NEGATIVE_INFINITY;
                // const preLine: Nullable<IDocumentSkeletonLine> = null;

                for (const line of lines) {
                    const { divides, lineHeight, top, isBehindTable, tableId } = line;
                    let lineStartIndex = preLineStartIndex;
                    if (isBehindTable && tableId) {
                        const table = skeTables.get(tableId);
                        if (table) {
                            lineStartIndex = table.ed;
                        }
                    }
                    const paragraphLogicalStart = paragraphLogicalStartAnchors.get(line);
                    if (paragraphLogicalStart != null) {
                        lineStartIndex = Math.max(lineStartIndex, paragraphLogicalStart - 1);
                    }

                    if (line.type === LineType.BLOCK && divides.length === 0) {
                        line.st = Math.max(line.st, lineStartIndex + 1);
                        line.ed = Math.max(line.ed, line.st);
                        line.width = 0;
                        line.asc = 0;
                        line.dsc = 0;
                        columnHeight = top + lineHeight;
                        preLineStartIndex = Math.max(preLineStartIndex, line.ed);
                        continue;
                    }

                    const lineEndIndex = lineStartIndex;
                    let preDivideStartIndex = lineStartIndex;
                    let actualWidth = 0;
                    columnHeight = top + lineHeight;
                    const divideLength = divides.length;
                    let lineHasGlyph = false;

                    for (let i = 0; i < divideLength; i++) {
                        const divide = divides[i];
                        const { glyphGroup } = divide;

                        const divStartIndex = preDivideStartIndex;
                        let divEndIndex = divStartIndex;

                        for (const glyph of glyphGroup) {
                            const increaseValue = glyph.glyphType === GlyphType.LIST ? 0 : glyph.count;

                            divEndIndex += increaseValue;

                            if (i === divideLength - 1) {
                                actualWidth += glyph.width;
                            }
                        }

                        // When the width is set to Infinity, the last divide should also be Infinity, and an actual width needs to be calculated.
                        // Use to fix issue: https://github.com/dream-num/univer/issues/2002
                        // Because the Chinese punctuation marks at the beginning and end of the line are squeezed and narrowed,
                        // the extruded width needs to be added when calculating the overall width.
                        if (glyphGroup.length === 0) {
                            continue;
                        }

                        lineHasGlyph = true;

                        if (glyphGroup[0].xOffset !== 0 && i === divideLength - 1) {
                            actualWidth -= glyphGroup[0].xOffset;
                        }

                        if (i === divideLength - 1) {
                            // if (divide.width === Infinity) {
                            //     divide.width = actualWidth;
                            // } else {
                            //     actualWidth += divide.width;
                            // }
                            actualWidth += divide.left;
                        }

                        divide.st = divStartIndex + 1;
                        divide.ed = divEndIndex >= divide.st ? divEndIndex : divide.st;

                        preDivideStartIndex = divide.ed;
                    }

                    line.st = lineHasGlyph ? lineStartIndex + 1 : lineStartIndex;
                    line.ed = preDivideStartIndex >= line.st ? preDivideStartIndex : line.st;
                    line.width = actualWidth;
                    const { boundingBoxAscent, boundingBoxDescent } = getGlyphGroupFontBoundingBox(
                        documentCompatibilityPolicy,
                        ...divides.map((divide) => divide.glyphGroup)
                    );
                    line.asc = boundingBoxAscent;
                    line.dsc = boundingBoxDescent;
                    if (isTraditionalDocumentCompatibility(documentCompatibilityPolicy) && lineHeight > 0 &&
                        boundingBoxAscent + boundingBoxDescent === 0 &&
                        divides.every((divide) => divide.glyphGroup.every((glyph) =>
                            glyph.content === ' ' || glyph.content === '\t' || glyph.content === '\u3000' ||
                            (glyph.width === 0 && (glyph.raw === DataStreamTreeTokenType.CUSTOM_RANGE_START ||
                                glyph.raw === DataStreamTreeTokenType.CUSTOM_RANGE_END))))) {
                        // A completed whitespace line still needs a font baseline for decorations.
                        for (const divide of divides) {
                            for (const glyph of divide.glyphGroup) {
                                line.asc = Math.max(line.asc, glyph.bBox.ba);
                                line.dsc = Math.max(line.dsc, glyph.bBox.bd);
                            }
                        }
                    }
                    if (line.drawingMLBaselineHeight != null) {
                        const lineBoxHeight = line.paddingTop + line.contentHeight + line.paddingBottom;
                        line.paddingTop = getDrawingMLLineBaseline(line.drawingMLBaselineHeight, boundingBoxAscent, boundingBoxDescent) - boundingBoxAscent;
                        line.paddingBottom = lineBoxHeight - line.contentHeight - line.paddingTop;
                    }
                    maxColumnWidth = Math.max(maxColumnWidth, actualWidth);
                    // Please do not use pre line's top and height to calculate the current's top,
                    // because of float objects will between lines.
                    preLineStartIndex = line.ed;
                }
                column.st = columStartIndex + 1;
                column.ed = preLineStartIndex;
                const lastLine = lines[lines.length - 1];
                if (lastLine?.drawingMLNormalLineHeight != null) {
                    // Automatic spacing is a baseline interval. Its trailing leading does not enlarge the text body.
                    const terminalHeight = Math.max(lastLine.drawingMLNormalLineHeight, lastLine.paddingTop + lastLine.asc + lastLine.dsc);
                    const lineBoxHeight = lastLine.paddingTop + lastLine.contentHeight + lastLine.paddingBottom;
                    columnHeight -= Math.max(0, lineBoxHeight - terminalHeight);
                }
                column.height = columnHeight;

                const measuredColumnWidth = shouldUseLayoutColumnWidth && Number.isFinite(column.width) && column.width > 0
                    ? column.width
                    : maxColumnWidth;
                column.width = measuredColumnWidth;
                sectionWidth += measuredColumnWidth;

                maxSectionHeight = Math.max(maxSectionHeight, column.height);

                preColumnStartIndex = column.ed;
            }

            section.st = sectionStartIndex + 1;
            section.ed = preColumnStartIndex;
            section.height = maxSectionHeight;
            contentHeight += maxSectionHeight;

            maxContentWidth = Math.max(maxContentWidth, sectionWidth);

            preSectionStartIndex = section.ed;
        }

        // Some tables may across pages, so we need to calculate the page's end index by the tables.
        for (const table of skeTables.values()) {
            const { ed } = table;

            preSectionStartIndex = Math.max(preSectionStartIndex, ed);
        }

        for (const columnGroup of skeColumnGroups.values()) {
            const { ed } = columnGroup;

            preSectionStartIndex = Math.max(preSectionStartIndex, ed);
        }

        page.st = pageStartIndex + 1;
        page.ed = preSectionStartIndex;
        page.height = contentHeight;
        page.width = maxContentWidth;

        prePageStartIndex = page.ed;
    }
}

function collapseRedundantColumnBreakOverflow(section: IDocumentSkeletonSection) {
    const expectedColumnCount = section.colCount || section.columns.length;
    if (expectedColumnCount <= 0 || section.columns.length <= expectedColumnCount) {
        return;
    }

    const targetColumn = section.columns[expectedColumnCount - 1];
    if (!targetColumn) {
        return;
    }

    const overflowColumns = section.columns.slice(expectedColumnCount);
    if (!overflowColumns.some((column) => column.lines.length > 0)) {
        return;
    }

    const targetHeight = targetColumn.height ?? 0;
    const overflowLines = overflowColumns.flatMap((column) => column.lines);
    overflowLines.forEach((line) => {
        line.top += targetHeight;
        line.parent = targetColumn;
    });
    targetColumn.lines.push(...overflowLines);
    targetColumn.height = Math.max(
        ...overflowColumns.map((column) => targetHeight + (column.height ?? 0)),
        targetHeight
    );
    targetColumn.isFull = overflowColumns.some((column) => column.isFull);
    section.columns.splice(expectedColumnCount);
}

export function isParagraphEnd(line: IDocumentSkeletonLine) {
    const lastDivide = line.divides[line.divides.length - 1];
    const lastGlyph = lastDivide?.glyphGroup[lastDivide.glyphGroup.length - 1];

    return line.ed >= line.paragraphIndex || lastGlyph?.streamType === DataStreamTreeTokenType.PARAGRAPH;
}

function isSameParagraphBorder(first?: IParagraphBorder, second?: IParagraphBorder) {
    if (first === second) {
        return true;
    }
    if (!first || !second) {
        return false;
    }

    return first.color.rgb === second.color.rgb &&
        first.color.th === second.color.th &&
        first.width === second.width &&
        first.padding === second.padding &&
        first.dashStyle === second.dashStyle &&
        first.style === second.style;
}

export function hasSameParagraphBorderSet(first: IDocumentSkeletonParagraphBorders, second: IDocumentSkeletonParagraphBorders) {
    return isSameParagraphBorder(first.borderTop, second.borderTop) &&
        isSameParagraphBorder(first.borderBottom, second.borderBottom) &&
        isSameParagraphBorder(first.borderLeft, second.borderLeft) &&
        isSameParagraphBorder(first.borderRight, second.borderRight) &&
        isSameParagraphBorder(first.borderBetween, second.borderBetween);
}

export function updateInlineDrawingCoordsAndBorder(ctx: ILayoutContext, pages: IDocumentSkeletonPage[]) {
    lineIterator(pages, (line, _, __, page) => {
        const { segmentId } = page;
        const paragraphConfig = ctx.paragraphConfigCache.get(segmentId)?.get(line.paragraphIndex);

        const affectInlineDrawings = paragraphConfig?.paragraphInlineSkeDrawings;
        const affectNonInlineDrawings = paragraphConfig?.paragraphNonInlineSkeDrawings;
        const drawingAnchor = ctx.skeletonResourceReference?.drawingAnchor?.get(segmentId)?.get(line.paragraphIndex);
        // Update inline drawings after the line is layout.
        if (affectInlineDrawings && affectInlineDrawings.size > 0) {
            updateInlineDrawingPosition(
                line,
                affectInlineDrawings,
                ctx.dataModel.getUnitId?.() ?? '',
                drawingAnchor?.top,
                affectNonInlineDrawings,
                paragraphConfig?.documentCompatibilityPolicy,
                drawingAnchor?.left,
                ctx.dataModel.documentStyle.documentFlavor === DocumentFlavor.TRADITIONAL
            );
        }

        const paragraphStyle = paragraphConfig?.paragraphStyle;
        const paragraphBackgroundColor = paragraphStyle?.shading?.backgroundColor;
        if (paragraphBackgroundColor) {
            line.backgroundColor = paragraphBackgroundColor;
        }
    });

    updateParagraphBorders(ctx, pages);
}

export function updateParagraphBorders(
    ctx: ILayoutContext,
    pages: IDocumentSkeletonPage[],
    targetPages: IDocumentSkeletonPage[] = pages
) {
    const targetPageSet = new Set(targetPages);
    const renderLines: Array<{
        line: IDocumentSkeletonLine;
        paragraphBorders?: IDocumentSkeletonParagraphBorders;
        segmentId?: string;
        target: boolean;
    }> = [];
    const bordersByParagraphStyle = new Map<IDocumentLayoutParagraphStyle, IDocumentSkeletonParagraphBorders>();

    lineIterator(pages, (line, _, __, page) => {
        const { segmentId } = page;
        const paragraphConfig = ctx.paragraphConfigCache.get(segmentId)?.get(line.paragraphIndex);
        const paragraphStyle = paragraphConfig?.paragraphStyle;
        let paragraphBorders = paragraphStyle == null ? undefined : bordersByParagraphStyle.get(paragraphStyle);
        if (paragraphStyle && !paragraphBorders && (paragraphStyle.borderTop ||
                paragraphStyle.borderBottom ||
                paragraphStyle.borderLeft ||
                paragraphStyle.borderRight ||
                paragraphStyle.borderBetween)) {
            paragraphBorders = {
                borderTop: paragraphStyle.borderTop,
                borderBottom: paragraphStyle.borderBottom,
                borderLeft: paragraphStyle.borderLeft,
                borderRight: paragraphStyle.borderRight,
                borderBetween: paragraphStyle.borderBetween,
            };
            bordersByParagraphStyle.set(paragraphStyle, paragraphBorders);
        }
        const target = targetPageSet.has(page);
        if (target && paragraphConfig) {
            line.paragraphBorders = paragraphBorders;
        }

        // A floating object's zero-height anchor is not an extra bordered text line.
        if (line.lineHeight === 0) {
            if (target) {
                line.borderTop = line.borderBottom = line.borderBetween = line.borderLeft = line.borderRight = undefined;
            }
            return;
        }

        renderLines.push({
            line,
            paragraphBorders: paragraphConfig ? paragraphBorders : line.paragraphBorders,
            segmentId,
            target,
        });
    });

    renderLines.forEach(({ line, paragraphBorders, segmentId, target }, index) => {
        const previous = renderLines[index - 1];
        const next = renderLines[index + 1];
        const updateTop = target || previous?.target === true;
        const updateBottom = target || next?.target === true;
        if (!target && !updateTop && !updateBottom) {
            return;
        }

        const hasMatchingPrevious = line.paragraphStart &&
            previous != null &&
            previous.segmentId === segmentId &&
            previous.line.paragraphIndex !== line.paragraphIndex &&
            previous.paragraphBorders != null &&
            paragraphBorders != null &&
            isParagraphEnd(previous.line) &&
            hasSameParagraphBorderSet(previous.paragraphBorders, paragraphBorders);
        const hasMatchingNext = isParagraphEnd(line) &&
            next != null &&
            next.segmentId === segmentId &&
            next.line.paragraphIndex !== line.paragraphIndex &&
            next.paragraphBorders != null &&
            paragraphBorders != null &&
            hasSameParagraphBorderSet(paragraphBorders, next.paragraphBorders);

        if (updateTop) {
            line.borderTop = (line.paragraphStart || (line.borderTopSpace ?? 0) > 0) && !hasMatchingPrevious
                ? paragraphBorders?.borderTop
                : undefined;
        }
        if (target) {
            line.borderLeft = paragraphBorders?.borderLeft;
            line.borderRight = paragraphBorders?.borderRight;
        }
        if (updateBottom) {
            line.borderBetween = undefined;
            line.borderBottom = undefined;
            if (isParagraphEnd(line)) {
                if (hasMatchingNext) {
                    line.borderBetween = paragraphBorders.borderBetween;
                } else if (paragraphBorders?.borderBottom) {
                    line.borderBottom = paragraphBorders.borderBottom;
                }
            }
        }
    });
}

export function glyphIterator(
    pages: IDocumentSkeletonPage[],
    cb: (
        glyph: IDocumentSkeletonGlyph,
        divide: IDocumentSkeletonDivide,
        line: IDocumentSkeletonLine,
        column: IDocumentSkeletonColumn,
        section: IDocumentSkeletonSection,
        page: IDocumentSkeletonPage
    ) => void
) {
    for (const page of pages) {
        const { sections } = page;

        for (const section of sections) {
            const { columns } = section;

            for (const column of columns) {
                const { lines } = column;

                for (const line of lines) {
                    const { divides } = line;
                    const divideLength = divides.length;
                    for (let i = 0; i < divideLength; i++) {
                        const divide = divides[i];
                        const { glyphGroup } = divide;

                        for (const glyph of glyphGroup) {
                            if (cb && isFunction(cb)) {
                                cb(glyph, divide, line, column, section, page);
                            }
                        }
                    }
                }
            }
        }
    }
}

export function lineIterator(
    pagesOrCells: (IDocumentSkeletonPage)[],
    cb: (
        line: IDocumentSkeletonLine,
        column: IDocumentSkeletonColumn,
        section: IDocumentSkeletonSection,
        page: IDocumentSkeletonPage
    ) => void
) {
    for (const pageOrCell of pagesOrCells) {
        const { sections } = pageOrCell;

        for (const section of sections) {
            const { columns } = section;

            for (const column of columns) {
                const { lines } = column;

                for (const line of lines) {
                    if (cb && isFunction(cb)) {
                        cb(line, column, section, pageOrCell);
                    }
                }
            }
        }
    }
}

export type DocumentSkeletonLineSource = 'page' | 'table-cell' | 'column';

export interface IDocumentSkeletonLineIteratorOptions {
    pageAlignmentWidth?: number;
    docsLeft?: number;
    includeTableCells?: boolean;
    /** Visit all nested lines in layout coordinates, including horizontally clipped cells. */
    includeUnclippedDescendants?: boolean;
    pageMarginTop?: number;
    tableCellInsetX?: number;
    unitId?: string;
}

export interface IDocumentSkeletonLineContext {
    clipLeft?: number;
    clipRight?: number;
    /** An ancestor projects coordinates through a rotated cell or nested column path. */
    hasAncestorTransform?: boolean;
    column: IDocumentSkeletonColumn;
    line: IDocumentSkeletonLine;
    lineWidth: number;
    page: IDocumentSkeletonPage;
    pageIndex: number;
    pageLeft: number;
    section: IDocumentSkeletonSection;
    sectionTop: number;
    source: DocumentSkeletonLineSource;
    visualLeft?: number;
    visualWidth?: number;
}

export type DocumentSkeletonTableSource = 'page' | 'table-cell' | 'column' | 'header' | 'footer';
type HeaderFooterSkeletonMap = Map<string, Map<number | string, IDocumentSkeletonPage>>;

export interface IDocumentSkeletonTableCellGeometry {
    cell: IDocumentSkeletonPage;
    cellRect: IBoundRectNoAngle;
    clipLeft: number;
    clipRight: number;
    columnIndex: number;
    pageLeft: number;
    pageTop: number;
    row: IDocumentSkeletonRow;
    rowIndex: number;
    visualLeft: number;
    visualWidth: number;
}

export interface IDocumentSkeletonTableContext {
    cells: IDocumentSkeletonTableCellGeometry[];
    page: IDocumentSkeletonPage;
    pageIndex: number;
    pageLeft: number;
    pageTop: number;
    rootPage: IDocumentSkeletonPage;
    source: DocumentSkeletonTableSource;
    table: IDocumentSkeletonTable;
    tableId: string;
    tableRect: IBoundRectNoAngle;
}

export interface IDocumentSkeletonTableIteratorOptions {
    pageAlignmentWidth?: number;
    includeCells?: boolean;
    docsLeft?: number;
    docsTop?: number;
    pageMarginTop?: number;
    resolveViewport?: boolean;
    skeFooters?: HeaderFooterSkeletonMap;
    skeHeaders?: HeaderFooterSkeletonMap;
    tableCellInsetX?: number;
    unitId?: string;
}

export function documentSkeletonTableIterator(
    pages: IDocumentSkeletonPage[],
    options: IDocumentSkeletonTableIteratorOptions = {}
): IDocumentSkeletonTableContext[] {
    const {
        docsLeft = 0,
        docsTop = 0,
        includeCells = true,
        pageMarginTop = 0,
        resolveViewport = true,
        skeFooters,
        skeHeaders,
        tableCellInsetX = 0,
        unitId = '',
    } = options;
    const contexts: IDocumentSkeletonTableContext[] = [];
    let rootPageDocumentTop = docsTop;

    pages.forEach((rootPage, pageIndex) => {
        const rootPageHeight = rootPage.pageHeight === Infinity ? 0 : rootPage.pageHeight;
        const rootPageTop = rootPageDocumentTop + rootPage.marginTop;
        const rootPageLeft = rootPage.marginLeft + docsLeft + getDocPageCenterOffset(rootPage, options.pageAlignmentWidth);

        collectPageTables({
            contexts,
            docsLeft,
            includeCells,
            page: rootPage,
            pageIndex,
            pageLeft: rootPageLeft,
            pageTop: rootPageTop,
            rootPage,
            source: 'page',
            resolveViewport,
            tableCellInsetX,
            unitId,
        });

        const headerPage = rootPage.headerId == null ? undefined : skeHeaders?.get(rootPage.headerId)?.get(rootPage.headerLayoutKey ?? rootPage.pageWidth);
        if (headerPage != null) {
            collectPageTables({
                contexts,
                docsLeft,
                includeCells,
                page: headerPage,
                pageIndex,
                pageLeft: rootPageLeft,
                pageTop: rootPageDocumentTop + headerPage.marginTop,
                rootPage,
                source: 'header',
                resolveViewport,
                tableCellInsetX,
                unitId,
            });
        }

        const footerPage = rootPage.footerId == null ? undefined : skeFooters?.get(rootPage.footerId)?.get(rootPage.footerLayoutKey ?? rootPage.pageWidth);
        if (footerPage != null) {
            collectPageTables({
                contexts,
                docsLeft,
                includeCells,
                page: footerPage,
                pageIndex,
                pageLeft: rootPageLeft,
                pageTop: rootPageDocumentTop + rootPage.pageHeight - footerPage.height - footerPage.marginBottom,
                rootPage,
                source: 'footer',
                resolveViewport,
                tableCellInsetX,
                unitId,
            });
        }

        rootPage.skeColumnGroups?.forEach((columnGroup) => {
            columnGroup.columns.forEach((columnGroupColumn) => {
                const nestedPage = columnGroupColumn.page;
                const nestedPageLeft = rootPageLeft + columnGroup.left + columnGroupColumn.left + nestedPage.marginLeft;
                const nestedPageTop = rootPageTop + columnGroup.top + columnGroupColumn.top + nestedPage.marginTop;

                collectPageTables({
                    contexts,
                    docsLeft,
                    includeCells,
                    page: nestedPage,
                    pageIndex,
                    pageLeft: nestedPageLeft,
                    pageTop: nestedPageTop,
                    rootPage,
                    source: 'column',
                    resolveViewport,
                    tableCellInsetX,
                    unitId,
                });
            });
        });

        rootPageDocumentTop += rootPageHeight + pageMarginTop;
    });

    return contexts;
}

export function documentSkeletonLineIterator(
    pages: IDocumentSkeletonPage[],
    options: IDocumentSkeletonLineIteratorOptions,
    cb: (context: IDocumentSkeletonLineContext) => void
) {
    const {
        docsLeft = 0,
        includeUnclippedDescendants = false,
        pageMarginTop = 0,
        tableCellInsetX = 0,
        unitId = '',
    } = options;

    const visit = (page: IDocumentSkeletonPage, placement: IVisitPageLineOptions): void => {
        visitPageLines(page, placement, cb);
        if (!includeUnclippedDescendants && placement.source !== 'page') {
            return;
        }
        const { pageIndex, pageLeft, pageTop } = placement;
        const hasAncestorTransform = placement.hasAncestorTransform || page.cellTextDirection === 'tbRlV';

        const tables = options.includeTableCells === false ? undefined : page.skeTables;
        tables?.forEach((table) => {
            const viewport = includeUnclippedDescendants ? null : getDocsTableRenderViewport(unitId, getSourceTableId(table.tableId));
            const hasHorizontalViewport = hasDocsTableHorizontalViewport(viewport);
            const tableLeft = pageLeft + table.left;
            const tableTop = pageTop + table.top;
            const tableViewportLeft = getDocsTableViewportLeft(viewport, tableLeft, docsLeft);
            const tableViewportRight = tableViewportLeft + (hasHorizontalViewport ? viewport.viewportWidth : table.width);
            const tableScrollLeft = hasHorizontalViewport ? viewport.scrollLeft : 0;

            table.rows.forEach((row) => {
                row.cells.forEach((cell) => {
                    const cellTop = tableTop + row.top + cell.marginTop;
                    const cellLeft = tableLeft + cell.left - tableScrollLeft + cell.marginLeft;
                    if (includeUnclippedDescendants) {
                        visit(cell, { hasAncestorTransform, pageIndex, pageLeft: cellLeft, pageTop: cellTop, source: 'table-cell' });
                        return;
                    }

                    const cellContentRight = cellLeft + cell.pageWidth - cell.marginLeft - cell.marginRight;
                    const visualLeft = cellLeft + tableCellInsetX;
                    const visualRight = cellContentRight - tableCellInsetX;
                    const visualWidth = Math.max(0, visualRight - visualLeft);
                    const clipLeft = tableViewportLeft;
                    const clipRight = Math.min(cellContentRight, tableViewportRight);

                    if (visualWidth <= 0 || Math.min(visualRight, clipRight) <= Math.max(visualLeft, clipLeft)) {
                        return;
                    }

                    visit(cell, {
                        clipLeft,
                        clipRight,
                        pageIndex,
                        pageLeft: cellLeft,
                        pageTop: cellTop,
                        source: 'table-cell',
                        visualLeft,
                        visualWidth,
                    });
                });
            });
        });

        page.skeColumnGroups?.forEach((columnGroup) => {
            columnGroup.columns.forEach((columnGroupColumn) => {
                const nestedPage = columnGroupColumn.page;
                const nestedPageLeft = pageLeft + columnGroup.left + columnGroupColumn.left + nestedPage.marginLeft;
                const nestedPageTop = pageTop + columnGroup.top + columnGroupColumn.top + nestedPage.marginTop;
                const visualWidth = Math.max(0, columnGroupColumn.width - nestedPage.marginLeft - nestedPage.marginRight);

                visit(nestedPage, {
                    ...(includeUnclippedDescendants ? { hasAncestorTransform: hasAncestorTransform || placement.source !== 'page' } : {}),
                    pageIndex,
                    pageLeft: nestedPageLeft,
                    pageTop: nestedPageTop,
                    source: 'column',
                    getBounds: (_linePage, column) => ({
                        lineWidth: Math.max(getFiniteWidth(column.width), visualWidth - column.left),
                        visualLeft: nestedPageLeft + column.left,
                        visualWidth: Math.max(getFiniteWidth(column.width), visualWidth - column.left),
                    }),
                });
            });
        });
    };

    let pageDocumentTop = 0;
    pages.forEach((page, pageIndex) => {
        const pageHeight = page.pageHeight === Infinity ? 0 : page.pageHeight;
        const pageTop = pageDocumentTop + page.marginTop;
        pageDocumentTop += pageHeight + pageMarginTop;
        const pageLeft = page.marginLeft + getDocPageCenterOffset(page, options.pageAlignmentWidth);
        visit(page, {
            pageIndex,
            pageLeft,
            pageTop,
            source: 'page',
            getBounds: (linePage, column, section) => getPageLineBounds(linePage, column, section.columns.length, pageLeft),
        });
    });
}

export function getDocumentSkeletonNestedPageOffset(page: IDocumentSkeletonPage): { left: number; top: number } | undefined {
    const parent = page.parent as {
        left?: number;
        page?: IDocumentSkeletonPage;
        parent?: {
            columnGroupId?: string;
            columns?: unknown[];
            left?: number;
            top?: number;
        };
        top?: number;
    } | undefined;

    if (parent?.page === page && parent.parent?.columnGroupId && parent.parent.columns?.includes(parent)) {
        return {
            left: (parent.parent.left ?? 0) + (parent.left ?? 0),
            top: (parent.parent.top ?? 0) + (parent.top ?? 0),
        };
    }
}

export interface IDocumentSkeletonColumnPagePathInfo {
    columnGroupId: string;
    columnIndex: number;
    pageIndex: number;
}

export function getDocumentSkeletonColumnPagePathInfo(
    position: { path?: (string | number)[] }
): IDocumentSkeletonColumnPagePathInfo | undefined {
    const { path } = position;
    const pagesIndex = path?.indexOf('pages') ?? -1;
    const columnGroupIndex = path?.indexOf('skeColumnGroups') ?? -1;
    const columnsIndex = path?.indexOf('columns') ?? -1;

    if (
        pagesIndex === -1 ||
        columnGroupIndex === -1 ||
        columnsIndex === -1 ||
        path?.[columnsIndex + 2] !== 'page'
    ) {
        return;
    }

    const pageIndex = path?.[pagesIndex + 1];
    const columnGroupId = path?.[columnGroupIndex + 1];
    const columnIndex = path?.[columnsIndex + 1];

    if (typeof pageIndex !== 'number' || typeof columnGroupId !== 'string' || typeof columnIndex !== 'number') {
        return;
    }

    return {
        columnGroupId,
        columnIndex,
        pageIndex,
    };
}

export function compareDocumentSkeletonNestedPagePathOrder(
    pos1: { path?: (string | number)[] },
    pos2: { path?: (string | number)[] }
): boolean | undefined {
    const columnGroupOrder1 = getDocumentSkeletonColumnPagePathInfo(pos1);
    const columnGroupOrder2 = getDocumentSkeletonColumnPagePathInfo(pos2);

    if (
        columnGroupOrder1 &&
        columnGroupOrder2 &&
        columnGroupOrder1.pageIndex === columnGroupOrder2.pageIndex &&
        columnGroupOrder1.columnGroupId === columnGroupOrder2.columnGroupId &&
        columnGroupOrder1.columnIndex !== columnGroupOrder2.columnIndex
    ) {
        return columnGroupOrder1.columnIndex < columnGroupOrder2.columnIndex;
    }
}

interface IVisitPageLineOptions {
    clipLeft?: number;
    clipRight?: number;
    hasAncestorTransform?: boolean;
    getBounds?: (
        page: IDocumentSkeletonPage,
        column: IDocumentSkeletonColumn,
        section: IDocumentSkeletonSection
    ) => Partial<Pick<IDocumentSkeletonLineContext, 'lineWidth' | 'visualLeft' | 'visualWidth'>> | undefined;
    pageIndex: number;
    pageLeft: number;
    pageTop: number;
    source: DocumentSkeletonLineSource;
    visualLeft?: number;
    visualWidth?: number;
}

function visitPageLines(
    page: IDocumentSkeletonPage,
    options: IVisitPageLineOptions,
    cb: (context: IDocumentSkeletonLineContext) => void
) {
    page.sections.forEach((section) => {
        section.columns.forEach((column) => {
            const bounds = options.getBounds?.(page, column, section);
            column.lines.forEach((line) => {
                cb({
                    ...(options.hasAncestorTransform ? { hasAncestorTransform: true } : {}),
                    clipLeft: options.clipLeft,
                    clipRight: options.clipRight,
                    column,
                    line,
                    lineWidth: bounds?.lineWidth ?? bounds?.visualWidth ?? getFiniteWidth(column.width),
                    page,
                    pageIndex: options.pageIndex,
                    pageLeft: options.pageLeft,
                    section,
                    sectionTop: options.pageTop + section.top,
                    source: options.source,
                    visualLeft: bounds?.visualLeft ?? options.visualLeft,
                    visualWidth: bounds?.visualWidth ?? options.visualWidth,
                });
            });
        });
    });
}

function getPageLineBounds(
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    columnCount: number,
    pageLeft: number
): Pick<IDocumentSkeletonLineContext, 'lineWidth' | 'visualLeft' | 'visualWidth'> | undefined {
    if (columnCount !== 1 || !Number.isFinite(page.pageWidth)) {
        return;
    }

    const visualLeft = pageLeft + column.left;
    const visualRight = page.pageWidth - page.marginRight;
    const visualWidth = Math.max(0, visualRight - visualLeft);
    const lineWidth = Math.max(0, page.pageWidth - page.marginLeft - page.marginRight);
    return visualWidth > 0 ? { lineWidth, visualLeft, visualWidth } : undefined;
}

interface ICollectPageTablesOptions {
    contexts: IDocumentSkeletonTableContext[];
    docsLeft: number;
    includeCells: boolean;
    page: IDocumentSkeletonPage;
    pageIndex: number;
    pageLeft: number;
    pageTop: number;
    rootPage: IDocumentSkeletonPage;
    resolveViewport: boolean;
    source: DocumentSkeletonTableSource;
    tableCellInsetX: number;
    unitId: string;
}

function collectPageTables(options: ICollectPageTablesOptions): void {
    const {
        contexts,
        docsLeft,
        includeCells,
        page,
        pageIndex,
        pageLeft,
        pageTop,
        resolveViewport,
        rootPage,
        source,
        tableCellInsetX,
        unitId,
    } = options;

    page.skeTables?.forEach((table, tableId) => {
        const effectiveTableId = table.tableId ?? tableId;
        const tableLeft = pageLeft + table.left;
        const tableTop = pageTop + table.top;
        const sourceTableId = getSourceTableId(effectiveTableId);
        const viewport = resolveViewport ? getDocsTableRenderViewport(unitId, sourceTableId) : null;
        const hasHorizontalViewport = hasDocsTableHorizontalViewport(viewport);
        const tableViewportLeft = getDocsTableViewportLeft(viewport, pageLeft + table.left, docsLeft);
        const tableViewportRight = tableViewportLeft + (hasHorizontalViewport ? viewport.viewportWidth : table.width);
        const tableScrollLeft = hasHorizontalViewport ? viewport.scrollLeft : 0;
        const cells: IDocumentSkeletonTableCellGeometry[] = [];
        const nestedCells: Array<{ cell: IDocumentSkeletonPage; pageLeft: number; pageTop: number }> = [];

        table.rows.forEach((row, rowIndex) => {
            row.cells.forEach((cell, columnIndex) => {
                if ((!includeCells && !cell.skeTables?.size) ||
                    (cell as IDocumentSkeletonPage & { isMergedCellCovered?: boolean }).isMergedCellCovered) {
                    return;
                }

                const cellMarginLeft = cell.marginLeft ?? 0;
                const cellMarginRight = cell.marginRight ?? 0;
                const cellMarginTop = cell.marginTop ?? 0;
                const cellMarginBottom = cell.marginBottom ?? 0;
                const cellPageWidth = cell.pageWidth ?? 0;
                const cellPageHeight = cell.pageHeight ?? 0;
                const cellTop = tableTop + (row.top ?? 0) + cellMarginTop;
                const cellLeft = tableLeft + (cell.left ?? 0) - tableScrollLeft + cellMarginLeft;
                const cellContentRight = cellLeft + cellPageWidth - cellMarginLeft - cellMarginRight;
                const visualLeft = cellLeft + tableCellInsetX;
                const visualRight = cellContentRight - tableCellInsetX;
                const visualWidth = Math.max(0, visualRight - visualLeft);
                const clipLeft = tableViewportLeft;
                const clipRight = Math.min(cellContentRight, tableViewportRight);

                if (cell.skeTables?.size) {
                    nestedCells.push({ cell, pageLeft: cellLeft, pageTop: cellTop });
                }

                if (includeCells && visualWidth > 0 && Math.min(visualRight, clipRight) > Math.max(visualLeft, clipLeft)) {
                    cells.push({
                        cell,
                        cellRect: {
                            bottom: cellTop + cellPageHeight - cellMarginBottom - cellMarginTop,
                            left: Math.max(cellLeft, tableViewportLeft),
                            right: Math.min(cellContentRight, tableViewportRight),
                            top: cellTop,
                        },
                        clipLeft,
                        clipRight,
                        columnIndex,
                        pageLeft: cellLeft,
                        pageTop: cellTop,
                        row,
                        rowIndex,
                        visualLeft,
                        visualWidth,
                    });
                }
            });
        });

        contexts.push({
            cells,
            page,
            pageIndex,
            pageLeft,
            pageTop,
            rootPage,
            source,
            table,
            tableId: effectiveTableId,
            tableRect: {
                bottom: tableTop + table.height,
                left: tableLeft,
                right: tableLeft + table.width,
                top: tableTop,
            },
        });

        nestedCells.forEach(({ cell, pageLeft: nestedPageLeft, pageTop: nestedPageTop }) => {
            collectPageTables({
                ...options,
                page: cell,
                pageLeft: nestedPageLeft,
                pageTop: nestedPageTop,
                source: 'table-cell',
            });
        });
    });
}

function getSourceTableId(tableId: string): string {
    return tableId.includes('#-#') ? tableId.split('#-#')[0] : tableId;
}

function getFiniteWidth(width: number | undefined): number {
    return Number.isFinite(width) ? width! : 0;
}

export function columnIterator(
    pages: IDocumentSkeletonPage[],
    iteratorFunction: (column: IDocumentSkeletonColumn) => void
) {
    for (const page of pages) {
        const { sections } = page;

        for (const section of sections) {
            const { columns } = section;

            for (const column of columns) {
                if (iteratorFunction && isFunction(iteratorFunction)) {
                    iteratorFunction(column);
                }
            }
        }
    }
}

export function getPositionHorizon(
    positionH: IObjectPositionH,
    column: IDocumentSkeletonColumn,
    page: IDocumentSkeletonPage,
    objectWidth: number,
    isPageBreak: boolean = false,
    storyPage?: Pick<IStoryPageGeometry, 'pageWidth' | 'marginLeft' | 'marginRight'>
) {
    const { relativeFrom, align, posOffset, percent } = positionH;
    const horizontalPage = storyPage ?? page;

    if (align != null) {
        if (relativeFrom === ObjectRelativeFromH.COLUMN) {
            const { width, left } = column;
            let absoluteLeft = left;
            if (align === AlignTypeH.RIGHT) {
                absoluteLeft = left + width - objectWidth;
            } else if (align === AlignTypeH.CENTER) {
                absoluteLeft = left + width / 2 - objectWidth / 2;
            }
            return absoluteLeft;
        }
        if (relativeFrom === ObjectRelativeFromH.LEFT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.MARGIN) {
            const { pageWidth, marginLeft, marginRight } = horizontalPage;
            if (!Number.isFinite(pageWidth)) {
                return marginLeft;
            }
            const marginWidth = pageWidth - marginLeft - marginRight;
            let absoluteLeft = marginLeft;
            if (align === AlignTypeH.RIGHT) {
                absoluteLeft = marginLeft + marginWidth - objectWidth;
            } else if (align === AlignTypeH.CENTER) {
                absoluteLeft = marginLeft + marginWidth / 2 - objectWidth / 2;
            }
            return absoluteLeft;
        } else if (relativeFrom === ObjectRelativeFromH.RIGHT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.PAGE) {
            const { pageWidth } = horizontalPage;
            if (!Number.isFinite(pageWidth)) {
                return 0;
            }
            let absoluteLeft = 0;
            if (align === AlignTypeH.RIGHT) {
                absoluteLeft = pageWidth - objectWidth;
            } else if (align === AlignTypeH.CENTER) {
                absoluteLeft = pageWidth / 2 - objectWidth / 2;
            }
            return absoluteLeft;
        }
    } else if (posOffset != null) {
        let absoluteLeft = 0;
        const { marginLeft } = horizontalPage;
        if (relativeFrom === ObjectRelativeFromH.COLUMN) {
            absoluteLeft = (isPageBreak ? 0 : column?.left || 0) + posOffset;
        } else if (relativeFrom === ObjectRelativeFromH.LEFT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.MARGIN) {
            absoluteLeft = posOffset + marginLeft;
        } else if (relativeFrom === ObjectRelativeFromH.RIGHT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.PAGE) {
            absoluteLeft = posOffset;
        }

        return absoluteLeft;
    } else if (percent != null) {
        const { pageWidth, marginLeft, marginRight } = horizontalPage;
        if (relativeFrom === ObjectRelativeFromH.LEFT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.MARGIN) {
            if (!Number.isFinite(pageWidth)) {
                return marginLeft;
            }
            return marginLeft + percent * (pageWidth - marginLeft - marginRight);
        } else if (relativeFrom === ObjectRelativeFromH.RIGHT_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromH.PAGE) {
            if (!Number.isFinite(pageWidth)) {
                return 0;
            }
            return percent * pageWidth;
        }
    } else if (relativeFrom === ObjectRelativeFromH.COLUMN) {
        return isPageBreak ? 0 : column?.left || 0;
    } else if (relativeFrom === ObjectRelativeFromH.MARGIN) {
        return horizontalPage.marginLeft;
    } else if (relativeFrom === ObjectRelativeFromH.PAGE) {
        return 0;
    }
}

export interface IStoryPageGeometry {
    pageWidth: number;
    marginLeft: number;
    marginRight: number;
    pageHeight: number;
    marginTop: number;
    marginBottom: number;
    storyOriginTop: number;
}

export function getPositionVertical(
    positionV: IObjectPositionV,
    page: Pick<IDocumentSkeletonPage, 'pageHeight' | 'marginTop' | 'marginBottom'>,
    lineTop: number,
    lineHeight: number,
    objectHeight: number,
    blockAnchorTop?: number,
    isPageBreak: boolean = false,
    storyPage?: Pick<IStoryPageGeometry, 'pageHeight' | 'marginTop' | 'marginBottom' | 'storyOriginTop'>
) {
    const { relativeFrom, align, posOffset, percent } = positionV;
    const storyOriginTop = storyPage != null && Number.isFinite(storyPage.storyOriginTop)
        ? storyPage.storyOriginTop
        : undefined;

    if (align != null) {
        if (relativeFrom === ObjectRelativeFromV.LINE) {
            let absoluteTop = lineTop;
            if (align === AlignTypeV.BOTTOM) {
                absoluteTop = lineTop + lineHeight - objectHeight;
            } else if (align === AlignTypeV.CENTER) {
                absoluteTop = lineTop + lineHeight / 2 - objectHeight / 2;
            }
            return absoluteTop;
        } else if (relativeFrom === ObjectRelativeFromV.TOP_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.MARGIN) {
            const { pageHeight, marginTop = 0, marginBottom = 0 } = storyPage ?? page;
            const topAlignedTop = storyOriginTop != null ? marginTop - storyOriginTop : 0;
            // An auto-height cell or pageless area has no lower edge during measurement.
            if (!Number.isFinite(pageHeight)) {
                return topAlignedTop;
            }
            const availableHeight = pageHeight - marginTop - marginBottom - objectHeight;
            if (align === AlignTypeV.BOTTOM) {
                return topAlignedTop + availableHeight;
            }
            if (align === AlignTypeV.CENTER) {
                return topAlignedTop + availableHeight / 2;
            }
            return topAlignedTop;
        } else if (relativeFrom === ObjectRelativeFromV.BOTTOM_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.PAGE) {
            const { pageHeight } = storyPage ?? page;
            if (!Number.isFinite(pageHeight)) {
                return 0;
            }
            let absoluteTop = 0;
            if (align === AlignTypeV.BOTTOM) {
                absoluteTop = pageHeight - objectHeight;
            } else if (align === AlignTypeV.CENTER) {
                absoluteTop = pageHeight / 2 - objectHeight / 2;
            }
            return storyOriginTop != null ? absoluteTop - storyOriginTop : absoluteTop;
        }
    } else if (posOffset != null) {
        let absoluteTop = 0;
        const { marginTop } = page;

        if (relativeFrom === ObjectRelativeFromV.LINE) {
            absoluteTop = (lineTop || 0) + posOffset;
        } else if (relativeFrom === ObjectRelativeFromV.TOP_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.MARGIN) {
            absoluteTop = posOffset;
        } else if (relativeFrom === ObjectRelativeFromV.BOTTOM_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.PAGE) {
            absoluteTop = posOffset - (storyOriginTop ?? marginTop);
        } else if (relativeFrom === ObjectRelativeFromV.PARAGRAPH) {
            absoluteTop = (isPageBreak ? 0 : blockAnchorTop == null ? lineTop : blockAnchorTop) + posOffset;
        }
        return absoluteTop;
    } else if (percent != null) {
        if (relativeFrom === ObjectRelativeFromV.TOP_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.MARGIN) {
            const { pageHeight, marginTop = 0, marginBottom = 0 } = storyPage ?? page;
            const topAlignedTop = storyOriginTop != null ? marginTop - storyOriginTop : 0;
            if (!Number.isFinite(pageHeight)) {
                return topAlignedTop;
            }
            return topAlignedTop + percent * (pageHeight - marginTop - marginBottom);
        } else if (relativeFrom === ObjectRelativeFromV.BOTTOM_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.INSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.OUTSIDE_MARGIN) {
            // TODO
        } else if (relativeFrom === ObjectRelativeFromV.PAGE) {
            const { pageHeight } = storyPage ?? page;
            if (!Number.isFinite(pageHeight)) {
                return 0;
            }
            const absoluteTop = percent * pageHeight;
            return storyOriginTop != null ? absoluteTop - storyOriginTop : absoluteTop;
        }
    } else if (storyOriginTop != null && relativeFrom === ObjectRelativeFromV.PAGE) {
        return -storyOriginTop;
    }
}

export function getGlyphGroupWidth(divide: IDocumentSkeletonDivide, excludeTrailingSpaces = false) {
    let width = 0;
    const glyphs = divide.glyphGroup;
    let end = glyphs.length;
    if (excludeTrailingSpaces) {
        while (end > 0) {
            const glyph = glyphs[end - 1];
            // Word excludes trailing ordinary/full-width spaces from alignment,
            // including those followed by paragraph or custom-range markers.
            // NBSP and tabs still occupy their authored advance.
            if (glyph.width !== 0 && glyph.content !== ' ' && glyph.content !== '\u3000' &&
                glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH) {
                break;
            }
            end--;
        }
    }

    for (let i = 0; i < end; i++) {
        width += glyphs[i].width;
    }

    return width;
}

interface IFontCreateConfig {
    glyphStylePool?: ISectionBreakConfig['glyphStylePool'];
    stackedText?: boolean;
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy;
    fontStyle: IDocumentSkeletonFontStyle;
    textStyle: IDocumentLayoutTextStyle;
    eastAsiaFontScheme?: IDocumentStyle['eastAsiaFontScheme'];
    charSpace: number;
    gridType: GridType;
    snapToGrid: BooleanNumber;
    pageWidth: number;
    balanceSingleByteDoubleByteWidth?: BooleanNumber;
}

interface IFontCreateConfigCache {
    configs: ObjectMatrix<IFontCreateConfig>;
    paragraphNode: DataStreamTreeNode;
    paragraph: IDocumentLayoutParagraph;
    sectionBreakConfig: ISectionBreakConfig;
}

let fontCreateConfigCache = new WeakMap<DocumentViewModel, IFontCreateConfigCache>();

export function clearFontCreateConfigCache() {
    fontCreateConfigCache = new WeakMap();
}

export function getFontConfigFromLastGlyph(
    glyph: IDocumentSkeletonGlyph,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphStyle: IDocumentLayoutParagraphStyle
) {
    const { ts, fontStyle } = glyph;
    const {
        gridType = GridType.LINES,
        charSpace = 0,
        pageSize = {
            width: Number.POSITIVE_INFINITY,
            height: Number.POSITIVE_INFINITY,
        },
        marginRight = 0,
        marginLeft = 0,
    } = sectionBreakConfig;
    const { snapToGrid = BooleanNumber.TRUE } = paragraphStyle;
    const pageWidth = pageSize.width || Number.POSITIVE_INFINITY - marginLeft - marginRight;

    const result = {
        documentCompatibilityPolicy: sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy(),
        stackedText: sectionBreakConfig.renderConfig?.stackedText,
        fontStyle: fontStyle!,
        textStyle: ts!,
        eastAsiaFontScheme: sectionBreakConfig.eastAsiaFontScheme,
        balanceSingleByteDoubleByteWidth: sectionBreakConfig.balanceSingleByteDoubleByteWidth,
        charSpace,
        gridType,
        snapToGrid,
        pageWidth,
    };

    return result;
}

function getBulletParagraphTextStyle(bullet: IBullet, viewModel: DocumentViewModel) {
    const { listType } = bullet;
    const lists = viewModel.getDataModel().getBulletPresetList();

    return lists[listType]?.nestingLevel?.[0]?.paragraphProperties?.textStyle;
}

const DEFAULT_TEXT_RUN = { ts: {}, st: 0, ed: 0 };

function isTocHyperlinkCharacterStyle(
    index: number,
    viewModel: DocumentViewModel,
    style: IDocStyles[string] | undefined
): boolean {
    if (style?.type !== DocStyleType.character || !/^(?:followed)?hyperlink$/i.test(style.name ?? '')) {
        return false;
    }
    const ranges = viewModel.getBody()?.customRanges ?? [];
    // Word ignores the built-in link character style only in a TOC-owned hyperlink.
    return ranges.some((link) => link.rangeType === CustomRangeType.HYPERLINK &&
        link.startIndex <= index && index <= link.endIndex &&
        ranges.some((field) => field.rangeType === CustomRangeType.FIELD &&
            field.properties?.fieldType === 'TOC' &&
            field.startIndex < link.startIndex && link.endIndex <= field.endIndex));
}

export function getLayoutBaseParagraphStyle(
    section: ISectionBreakConfig,
    snapshot: IDocumentData,
    paragraph: Pick<IParagraph, 'paragraphStyle' | 'styleId'>
): Readonly<IParagraphStyle> {
    return section.getBaseParagraphStyle?.(snapshot, paragraph) ??
        resolveDocumentParagraphStyle(snapshot.documentStyle, paragraph.paragraphStyle, {
            styles: snapshot.styles,
            paragraphStyleId: paragraph.styleId,
        });
}

export function getFontCreateConfig(
    index: number,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IDocumentLayoutParagraph,
    includeCustomRangeStyle = true
) {
    const {
        gridType = GridType.LINES,
        charSpace = 0,
        documentTextStyle = {},
        pageSize = {
            width: Number.POSITIVE_INFINITY,
            height: Number.POSITIVE_INFINITY,
        },
        marginRight = 0,
        marginLeft = 0,
        // localeService,
        renderConfig = {},
    } = sectionBreakConfig;
    const snapshot = viewModel.getSnapshot?.();
    const { isRenderStyle } = renderConfig;
    const startIndex = paragraphNode.contentStartIndex;
    const originTextRun = viewModel.getTextRun(index + startIndex);

    const textRun = isRenderStyle === BooleanNumber.FALSE
        ? DEFAULT_TEXT_RUN
        : originTextRun ?? DEFAULT_TEXT_RUN;
    const characterStyleId = isRenderStyle === BooleanNumber.FALSE ? undefined : originTextRun?.sId;
    const customDecoration = viewModel.getCustomDecoration(index + startIndex);
    const showCustomDecoration = customDecoration && (customDecoration.show !== false);
    const customDecorationStyle = showCustomDecoration ? getCustomDecorationStyle(customDecoration) : null;
    const customRange = includeCustomRangeStyle ? viewModel.getCustomRange(index + startIndex) : null;
    const showCustomRange = customRange && (customRange.show !== false);
    const customRangeStyle = showCustomRange ? getCustomRangeStyle(customRange) : null;
    const isNoteReference = customRange?.rangeType === CustomRangeType.FOOTNOTE || customRange?.rangeType === CustomRangeType.ENDNOTE;
    const characterStyle = characterStyleId == null ? undefined : snapshot?.styles?.[characterStyleId];
    const ignoreCharacterStyle = isTocHyperlinkCharacterStyle(index + startIndex, viewModel, characterStyle);
    const canCache = !showCustomRange && !showCustomDecoration &&
        !ignoreCharacterStyle && index + startIndex !== paragraph.startIndex;
    const { st, ed } = textRun;
    let textStyle: IDocumentLayoutTextStyle = textRun.ts ?? {};
    let context = fontCreateConfigCache.get(viewModel);
    if (context == null || context.paragraphNode !== paragraphNode ||
        context.paragraph !== paragraph || context.sectionBreakConfig !== sectionBreakConfig) {
        context = { configs: new ObjectMatrix(), paragraphNode, paragraph, sectionBreakConfig };
        fontCreateConfigCache.set(viewModel, context);
    }
    const cache = context.configs.getValue(st, ed);
    // A symbol font applies only at its encoded character, even inside a shared run.
    if (canCache && cache && !cache.textStyle.symbol) {
        return cache;
    }

    const bullet = resolveDocumentParagraphBullet(snapshot ?? {}, paragraph);
    const paragraphStyle = snapshot
        ? getLayoutBaseParagraphStyle(sectionBreakConfig, snapshot, paragraph)
        : paragraph.paragraphStyle ?? {};
    const { snapToGrid = BooleanNumber.TRUE, namedStyleType, textStyle: paragraphTextStyle } = paragraphStyle;
    const bulletTextStyle = bullet ? getBulletParagraphTextStyle(bullet, viewModel) : null;
    // Apply named style if it exists
    // A named Word style owns its formatting; its outline role does not select an SDK preset.
    const namedStyle = namedStyleType && paragraph.styleId == null ? NAMED_STYLE_MAP[namedStyleType] : null;
    const characterTextStyle = ignoreCharacterStyle
        ? undefined
        : resolveDocumentTextStyle(snapshot?.styles, characterStyleId);

    textStyle = {
        // Note superscript is a default; imported and inherited marker formatting takes precedence.
        ...(isNoteReference ? customRangeStyle : undefined),
        ...documentTextStyle,
        ...namedStyle,
        ...paragraphTextStyle,
        ...characterTextStyle,
        ...textStyle,
        ...(index + startIndex === paragraph.startIndex ? paragraphStyle.paragraphMarkTextStyle : undefined),
        ...customDecorationStyle,
        ...(isNoteReference ? undefined : customRangeStyle),
        ...bulletTextStyle,
    };

    if (!textStyle.ff && snapshot?.documentStyle?.defaultFontTheme) {
        textStyle = resolveDocumentDefaultFont(textStyle, snapshot.documentStyle, sectionBreakConfig.localeService.getCurrentLocale());
    }
    textStyle = resolveTextStyleEastAsiaFont(textStyle, sectionBreakConfig.eastAsiaFontScheme);
    const symbol = textStyle.symbol;
    if (symbol?.font && snapshot?.body?.dataStream.charCodeAt(index + startIndex) === symbol.code) {
        textStyle = { ...textStyle, ff: symbol.font, fontHint: 'default' };
    }
    const fontStyle = getDocumentFontStyle(
        textStyle,
        sectionBreakConfig.fontFamilyFallbacks,
        sectionBreakConfig.fontFamilyClasses,
        sectionBreakConfig.documentCompatibilityPolicy
    );

    const mixTextStyle: IDocumentLayoutTextStyle = {
        ...documentTextStyle,
        ...textStyle,
    };

    const pageWidth = pageSize.width || Number.POSITIVE_INFINITY - marginLeft - marginRight;

    const glyphStylePool = sectionBreakConfig.glyphStylePool;
    const result = {
        glyphStylePool,
        fontStyle: internLayoutGlyphStyle(glyphStylePool?.fontStyles, fontStyle),
        stackedText: renderConfig.stackedText,
        textStyle: internLayoutGlyphStyle(glyphStylePool?.textStyles, mixTextStyle),
        eastAsiaFontScheme: sectionBreakConfig.eastAsiaFontScheme,
        balanceSingleByteDoubleByteWidth: sectionBreakConfig.balanceSingleByteDoubleByteWidth,
        charSpace,
        gridType,
        snapToGrid,
        documentCompatibilityPolicy: sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy(),
        pageWidth,
    };

    if (canCache) {
        context.configs.setValue(st, ed, result);
    }

    return result;
}

export function getCustomRangeGlyphWidth(
    index: number,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    config: IFontCreateConfig
): number | undefined {
    return getCustomRangeGlyphMetrics(index, viewModel, paragraphNode, config)?.width;
}

/**
 * Returns whether a custom range should occupy one measured glyph in the
 * document skeleton while preserving its complete source text in the model.
 *
 * Visible whole-entity ranges such as mentions keep their existing shaping.
 * The atomic behavior is reserved for hidden ranges whose renderer provides
 * explicit glyph metrics, such as an inline formula.
 */
export function isMeasuredWholeEntityRange(
    customRange: Nullable<ICustomRangeForInterceptor>
): customRange is ICustomRangeForInterceptor {
    if (!customRange?.wholeEntity || customRange.show !== false) {
        return false;
    }

    return [
        customRange.glyphAscentEm,
        customRange.glyphDescentEm,
        customRange.glyphWidthEm,
    ].every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

export function getCustomRangeGlyphMetrics(
    index: number,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    config: IFontCreateConfig
): { ascent?: number; descent?: number; width?: number } | undefined {
    const customRange = viewModel.getCustomRange(index + paragraphNode.contentStartIndex);
    if (!customRange) {
        return undefined;
    }

    return getCustomRangeGlyphMetricsFromRange(customRange, config);
}

export function getCustomRangeGlyphMetricsFromRange(
    customRange: ICustomRangeForInterceptor,
    config: IFontCreateConfig
): { ascent?: number; descent?: number; width?: number } | undefined {
    const fontSize = ptToPixel(config.fontStyle.originFontSize);
    const toPixels = (value: unknown) =>
        typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value * fontSize : undefined;
    const metrics = {
        ascent: toPixels(customRange.glyphAscentEm),
        descent: toPixels(customRange.glyphDescentEm),
        width: toPixels(customRange.glyphWidthEm),
    };

    return metrics.ascent == null && metrics.descent == null && metrics.width == null ? undefined : metrics;
}

// Generate an empty doc skeleton with the initial states.
export function getNullSkeleton(): IDocumentSkeletonCached {
    return {
        pages: [],
        left: 0,
        top: 0,
        st: 0,
        skeHeaders: new Map(),
        skeFooters: new Map(),
        skeListLevel: new Map(), // TODO: Move to context management?
        drawingAnchor: new Map(), // TODO: Move to context management
    };
}

export function setPageParent(pages: IDocumentSkeletonPage[], parent: IDocumentSkeletonCached) {
    for (const page of pages) {
        page.parent = parent;
        for (const note of page.notes ?? []) {
            note.parent = page;
            note.page.parent = note;
        }
    }
}

export enum FloatObjectType {
    IMAGE = 'IMAGE',
    TABLE = 'TABLE',
}

export interface IFloatObject {
    id: string;
    top: number;
    left: number;
    width: number;
    height: number;
    angle: number;
    behindDoc?: BooleanNumber;
    layoutType?: PositionedObjectLayoutType;
    effectExtent?: IDocDrawingBase['effectExtent'];
    distT?: number;
    distB?: number;
    distL?: number;
    distR?: number;
    type: FloatObjectType;
    positionV: IObjectPositionV;
}

// The context state of the layout process, which is used to store some cache and intermediate states in the typesetting process,
// as well as identifying information such as the pointer of the layout.
export interface IDocumentPaginationMetrics {
    /** Paragraphs that entered the Word-compatible pagination decision path. */
    constrainedParagraphs: number;
    /** Paragraphs that stayed on the no-constraint fast path. */
    noConstraintParagraphs: number;
    /** Already-shaped lines inspected by pagination checkpoints. */
    measuredLineCount: number;
    /** Bounded local pagination adjustments; at most one per paragraph or keep chain. */
    retryCount: number;
    /** Already-shaped lines moved by a pagination adjustment. */
    movedLineCount: number;
    /** Paragraphs inspected while walking backward through keep-next chains. */
    keepNextScanCount: number;
    /** Largest number of line references retained by one local checkpoint. */
    peakCheckpointLineCount: number;
}

export interface IHeaderFooterFieldPageNumber {
    pageNumber: number;
    pageNumberFormat?: string;
}

export interface IFloatColumnTrack {
    readonly pageNumber: number;
    readonly sectionIndex: number;
    readonly columnIndex: number;
}

export interface ICommittedLineTailSlot {
    line?: IDocumentSkeletonLine;
}

export interface IFloatObjectCacheEntry {
    count: number;
    page: IDocumentSkeletonPage;
    columnTrack?: IFloatColumnTrack;
    floatObject: IFloatObject;
    skeDrawing?: IDocumentSkeletonDrawing;
    detached?: boolean;
}

export const MAX_DIRTY_LAYOUT_RETRIES = 10;
export const TABLE_SLICE_DELIMITER = '#-#';

export function isMatchingTableSliceKey(
    tableKey: string,
    table: Pick<IDocumentSkeletonTable, 'tableSource'> | undefined,
    baseTableId: string
): boolean {
    return tableKey === baseTableId
        || tableKey.startsWith(`${baseTableId}${TABLE_SLICE_DELIMITER}`)
        || table?.tableSource?.tableId === baseTableId;
}

export enum DirtyLayoutStep {
    RETRY = 'retry',
    FINAL_PASS = 'final-pass',
    STOP = 'stop',
}

export function getDirtyLayoutRetryStep(
    retryCount: number,
    isExhausted = false
): DirtyLayoutStep {
    if (retryCount < MAX_DIRTY_LAYOUT_RETRIES) {
        return DirtyLayoutStep.RETRY;
    }
    return isExhausted ? DirtyLayoutStep.STOP : DirtyLayoutStep.FINAL_PASS;
}

export interface ILayoutContext {
    /** Physical host-page geometry for floating objects in the current header or footer story. */
    storyPageGeometry?: IStoryPageGeometry;
    headerFooterReferenceResolver?: DocumentHeaderFooterReferenceResolver;
    headerFooterReferenceBodies?: Map<string, IDocumentBody>;
    headerFooterReferenceCandidates?: Set<string>;
    headerFooterFieldContext?: {
        pageNumber: number;
        pageCount?: number;
        pageNumberFormat?: string;
        pageNumbers?: IHeaderFooterFieldPageNumber[];
    };
    headerFooterFieldPageNumbers?: Map<string, IHeaderFooterFieldPageNumber[]>;
    fieldPageCount?: number;
    hasPageCountDependentFields?: boolean;
    fieldCountCandidates?: Set<number>;
    fieldCountCycle?: boolean;
    headerFooterMinimumMargins?: Map<string, number>;
    pageFieldConfigs?: WeakMap<IDocumentSkeletonHeaderFooter, ISectionBreakConfig>;
    noteReferences?: ReadonlyMap<number, INoteReferenceLayout>;
    footnoteLayout?: DocumentFootnoteLayout;
    endnoteLayout?: DocumentEndnoteLayout;
    /** Virtual marker in a note body; it never consumes a persisted character. */
    noteLabel?: string;
    noteReferenceTextStyle?: IDocumentLayoutTextStyle;
    /** Preserve the local note segment when the paragraph/table pipeline opens a continuation page. */
    noteSegmentId?: string;
    footnoteFirstColumn?: { index: number; top: number };
    // The view model of current layout document.
    viewModel: DocumentViewModel;
    // The data model of current layout document.
    dataModel: DocumentDataModel;
    // The document style: pageSize, renderConfig, etc.
    // documentStyle: IDocumentStyle;
    // Configuration for document layout.
    docsConfig: IDocsConfig;
    modernPageWidth?: number;
    modernHorizontalMargin?: number;
    // The initial layout skeleton, it will be the empty skeleton if it's the first layout.
    skeleton: IDocumentSkeletonCached;
    // The position coordinates of the layout,
    // which are used to indicate which section and paragraph are currently layout,
    // and used to support the starting point of the reflow when re-layout.
    // Layout from the beginning if the paragraphIndex is null.
    layoutStartPointer: Record<string, Nullable<number>>;
    // It is used to identify whether it is a re-layout,
    // and if it is a re-layout, the skeleton needs to be backtracked to the layoutStartPointer states.
    isDirty: boolean;
    // Used to store the resource of document and resource cache.
    skeletonResourceReference: ISkeletonResourceReference;
    // Positioned float objects cache.
    floatObjectsCache: Map<string, IFloatObjectCacheEntry>;
    // Floats whose prepositioned obstacle in a column track pushed their own anchor into a later
    // column/page: keyed by `${segmentId}\0${page}\0${sec}\0${col}`.
    notAllowedFloatObstacles?: Map<string, Set<string>>;
    // Dirty-relayout anchors that exhausted the retry bound and must complete on a final converging pass
    // without rolling back or dropping subsequent document content: keyed by `${segmentId}\0${anchor}`.
    exhaustedDirtyAnchors?: Set<string>;
    // Bounded per-segment tail-line undo and pending-float commit slots, cleared on context reset or rollback.
    committedLineUndoWindows?: Map<string, ICommittedLineTailSlot[]>;
    paragraphConfigCache: Map<string, Map<number, IParagraphConfig>>;
    paragraphConfigCheckpoint?: Map<string, Map<number, IParagraphConfig | undefined>>;
    glyphStylePool?: ISectionBreakConfig['glyphStylePool'];
    getBaseParagraphStyle?: ISectionBreakConfig['getBaseParagraphStyle'];
    sectionBreakConfigCache: Map<number, ISectionBreakConfig>;
    paragraphsOpenNewPage: Set<number>;
    paginationMetrics?: IDocumentPaginationMetrics;
    /**
     * Incremental layout may defer an expensive split-table calculation after
     * the normal line-layout path has resolved its exact pagination context.
     * Synchronous callers leave this unset.
     */
    deferSlicedTableLayout?: (request: {
        curPage: IDocumentSkeletonPage;
        viewModel: DocumentViewModel;
        tableNode: DataStreamTreeNode;
        sectionBreakConfig: ISectionBreakConfig;
        availableHeight: number;
    }) => boolean;
    // Use for hyphenation.
    hyphen: Hyphen;
    // Use for detect language for paragraph content.
    languageDetector: LanguageDetector;
}

const DEFAULT_SECTION_BREAK: IDocumentLayoutSectionBreak = {
    sectionId: 'section_render_default',
    columnProperties: [],
    columnSeparatorType: ColumnSeparatorType.NONE,
    sectionType: SectionType.SECTION_TYPE_UNSPECIFIED,
    startIndex: 0,
};

export const DEFAULT_PAGE_SIZE = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };

const DEFAULT_MODERN_DOCUMENT_STYLE: IDocumentStyle = {
    pageNumberStart: 1,
    pageSize: {
        width: MODERN_DOCUMENT_WIDTH[ModernDocumentWidthMode.MEDIUM],
        height: Number.POSITIVE_INFINITY,
    },
    marginTop: MODERN_DOCUMENT_DEFAULT_MARGIN,
    marginBottom: MODERN_DOCUMENT_DEFAULT_MARGIN,
    marginRight: MODERN_DOCUMENT_DEFAULT_MARGIN,
    marginLeft: MODERN_DOCUMENT_DEFAULT_MARGIN,
    renderConfig: {
        vertexAngle: 0,
        centerAngle: 0,
        background: {
            rgb: '#FFFFFF',
        },
    },
    defaultHeaderId: '',
    defaultFooterId: '',
    evenPageHeaderId: '',
    evenPageFooterId: '',
    firstPageHeaderId: '',
    firstPageFooterId: '',
    evenAndOddHeaders: BooleanNumber.FALSE,
    useFirstPageHeaderFooter: BooleanNumber.FALSE,
    marginHeader: 0,
    marginFooter: 0,
};

const DEFAULT_MODERN_SECTION_BREAK: Partial<IDocumentLayoutSectionBreak> = {
    columnProperties: [],
    columnSeparatorType: ColumnSeparatorType.NONE,
    sectionType: SectionType.SECTION_TYPE_UNSPECIFIED,
    defaultHeaderId: '',
    defaultFooterId: '',
    evenPageHeaderId: '',
    evenPageFooterId: '',
    firstPageHeaderId: '',
    firstPageFooterId: '',
    evenAndOddHeaders: BooleanNumber.FALSE,
    useFirstPageHeaderFooter: BooleanNumber.FALSE,
};

export function prepareSectionBreakConfig(ctx: ILayoutContext, nodeIndex: number) {
    const { viewModel, dataModel, docsConfig } = ctx;
    const sectionNode = viewModel.getChildren()[nodeIndex];
    const presentation = getDocumentLayoutPresentation(dataModel);
    let documentStyle: IDocumentLayoutStyle = presentation
        ? presentation.getSnapshot(dataModel.getSnapshot()).documentStyle
        : dataModel.documentStyle;
    const { documentFlavor } = documentStyle;
    const explicitSectionBreak = viewModel.getSectionBreak(sectionNode.endIndex);
    let sectionBreak = explicitSectionBreak || DEFAULT_SECTION_BREAK;
    const sectionBreaks = viewModel.getChildren().map((node) => viewModel.getSectionBreak(node.endIndex) || DEFAULT_SECTION_BREAK);
    sectionBreak = {
        ...sectionBreak,
        ...resolveSectionHeaderFooterReferences(documentStyle, sectionBreaks, nodeIndex),
    };

    // If the configuration is in modern mode, use the style configuration of modern mode to overwrite the original configuration.
    // In modern mode, there are no pages, no sections, no columns. There are no headers and footers, and margins are all defaults.
    let declaredMargins: IMargin | undefined;
    if (documentFlavor === DocumentFlavor.MODERN) {
        const modernPageWidth = ctx.modernPageWidth ?? documentStyle.pageSize?.width ?? DEFAULT_MODERN_DOCUMENT_STYLE.pageSize!.width;
        const modernPageSize = {
            ...DEFAULT_MODERN_DOCUMENT_STYLE.pageSize!,
            width: modernPageWidth,
        };
        const firstSectionBreak = sectionBreaks[0];
        const effectiveMarginLeft = ctx.modernHorizontalMargin ??
            firstSectionBreak?.marginLeft ??
            DEFAULT_MODERN_DOCUMENT_STYLE.marginLeft!;
        const effectiveMarginRight = ctx.modernHorizontalMargin ??
            firstSectionBreak?.marginRight ??
            DEFAULT_MODERN_DOCUMENT_STYLE.marginRight!;
        const rawMarginLeft = sectionBreak.marginLeft ?? DEFAULT_MODERN_DOCUMENT_STYLE.marginLeft!;
        const rawMarginRight = sectionBreak.marginRight ?? DEFAULT_MODERN_DOCUMENT_STYLE.marginRight!;
        if (
            nodeIndex > 0 &&
            (rawMarginLeft !== effectiveMarginLeft || rawMarginRight !== effectiveMarginRight)
        ) {
            declaredMargins = {
                marginTop: sectionBreak.marginTop ?? DEFAULT_MODERN_DOCUMENT_STYLE.marginTop!,
                marginBottom: sectionBreak.marginBottom ?? DEFAULT_MODERN_DOCUMENT_STYLE.marginBottom!,
                marginLeft: rawMarginLeft,
                marginRight: rawMarginRight,
            };
        }
        // Imported sections can retain their own paper size and margins. Continuous
        // mode merges every section onto pages[0] rendered with section 0's horizontal
        // margins, so all sections must share those effective horizontal margins from
        // layout while preserving raw section margins on declaredMargins for cache checks.
        const modernLayout = {
            pageSize: modernPageSize,
            marginLeft: effectiveMarginLeft,
            marginRight: effectiveMarginRight,
        };
        sectionBreak = Object.assign({}, sectionBreak, DEFAULT_MODERN_SECTION_BREAK, modernLayout);
        documentStyle = Object.assign({}, documentStyle, DEFAULT_MODERN_DOCUMENT_STYLE, modernLayout);
    }

    const {
        pageNumberStart: global_pageNumberStart = 1, // pageNumberStart
        pageNumberFormat: globalPageNumberFormat,
        pageSize: global_pageSize = DEFAULT_PAGE_SIZE,
        pageOrient: global_pageOrient = PageOrientType.PORTRAIT,
        defaultHeaderId: global_defaultHeaderId,
        defaultFooterId: global_defaultFooterId,
        evenPageHeaderId: global_evenPageHeaderId,
        evenPageFooterId: global_evenPageFooterId,
        firstPageHeaderId: global_firstPageHeaderId,
        firstPageFooterId: global_firstPageFooterId,
        useFirstPageHeaderFooter: global_useFirstPageHeaderFooter,
        evenAndOddHeaders: global_evenAndOddHeaders,

        marginTop: global_marginTop = 0,
        marginBottom: global_marginBottom = 0,
        marginRight: global_marginRight = 0,
        marginLeft: global_marginLeft = 0,
        marginHeader: global_marginHeader = 0,
        marginFooter: global_marginFooter = 0,

        autoHyphenation = BooleanNumber.FALSE,
        spaceWidthEastAsian,
        doNotHyphenateCaps = BooleanNumber.FALSE,
        consecutiveHyphenLimit = Number.POSITIVE_INFINITY,
        hyphenationZone,

        renderConfig: global_renderConfig = {
            horizontalAlign: HorizontalAlign.LEFT,
            verticalAlign: VerticalAlign.TOP,
            centerAngle: 0,
            vertexAngle: 0,
            wrapStrategy: WrapStrategy.UNSPECIFIED,
        },
    } = documentStyle;
    const globalCharSpace = 0;
    const globalLinePitch = 15.6;
    const globalGridType = documentFlavor === DocumentFlavor.TRADITIONAL ? GridType.DEFAULT : GridType.LINES;
    const {
        sectionId,
        charSpace = globalCharSpace, // charSpace
        linePitch = globalLinePitch, // linePitch pt
        gridType = globalGridType, // gridType

        pageNumberStart = global_pageNumberStart,
        pageNumberFormat = globalPageNumberFormat,
        pageSize = global_pageSize,
        pageOrient = global_pageOrient,
        marginTop = global_marginTop,
        marginBottom = global_marginBottom,
        marginRight = global_marginRight,
        marginLeft = global_marginLeft,
        marginHeader = global_marginHeader,
        marginFooter = global_marginFooter,

        defaultHeaderId = global_defaultHeaderId,
        defaultFooterId = global_defaultFooterId,
        evenPageHeaderId = global_evenPageHeaderId,
        evenPageFooterId = global_evenPageFooterId,
        firstPageHeaderId = global_firstPageHeaderId,
        firstPageFooterId = global_firstPageFooterId,
        useFirstPageHeaderFooter = documentFlavor === DocumentFlavor.TRADITIONAL && explicitSectionBreak
            ? BooleanNumber.FALSE
            : global_useFirstPageHeaderFooter,
        evenAndOddHeaders = global_evenAndOddHeaders,

        columnProperties = [],
        columnSeparatorType = ColumnSeparatorType.NONE,
        contentDirection,
        sectionType,
        textDirection,
        renderConfig = global_renderConfig,
    } = sectionBreak;

    const sectionNodeNext = viewModel.getChildren()[nodeIndex + 1];
    const sectionTypeNext = viewModel.getSectionBreak(sectionNodeNext?.endIndex)?.sectionType;

    const headerIds = { defaultHeaderId, evenPageHeaderId, firstPageHeaderId };
    const footerIds = { defaultFooterId, evenPageFooterId, firstPageFooterId };

    if (pageSize.width === null) {
        pageSize.width = Number.POSITIVE_INFINITY;
    }

    if (pageSize.height === null) {
        pageSize.height = Number.POSITIVE_INFINITY;
    }

    const sectionBreakConfig: ISectionBreakConfig = {
        getBaseParagraphStyle: ctx.getBaseParagraphStyle,
        glyphStylePool: ctx.glyphStylePool,
        sectionId,
        fontFamilyFallbacks: documentStyle.fontFamilyFallbacks,
        fontFamilyClasses: documentStyle.fontFamilyClasses,
        eastAsiaFontScheme: documentStyle.eastAsiaFontScheme,
        balanceSingleByteDoubleByteWidth: documentStyle.balanceSingleByteDoubleByteWidth,
        charSpace,
        linePitch,
        gridType,

        pageNumberStart,
        pageNumberFormat,
        pageSize,
        pageOrient,
        marginTop,
        marginBottom,
        marginRight,
        marginLeft,
        marginHeader,
        marginFooter,
        ...(declaredMargins ? { declaredMargins } : {}),

        headerIds,
        footerIds,

        useFirstPageHeaderFooter,
        evenAndOddHeaders,

        columnProperties,
        columnSeparatorType,
        contentDirection,
        sectionType,
        sectionTypeNext,
        textDirection,
        renderConfig: viewModel.getLayoutRenderConfig(renderConfig),

        autoHyphenation,
        spaceWidthEastAsian,
        doNotHyphenateCaps,
        consecutiveHyphenLimit,
        hyphenationZone,

        ...docsConfig,
    };

    return sectionBreakConfig;
}

export function clearCommittedLineUndoWindow(
    ctx: Pick<ILayoutContext, 'committedLineUndoWindows'>,
    segmentId?: string
): void {
    if (ctx.committedLineUndoWindows == null) {
        return;
    }
    if (segmentId === undefined) {
        ctx.committedLineUndoWindows.clear();
        return;
    }
    ctx.committedLineUndoWindows.delete(segmentId);
}

export function resetContext(ctx: ILayoutContext, segmentId?: string) {
    ctx.isDirty = false;
    ctx.skeleton.drawingAnchor?.clear();
    clearCommittedLineUndoWindow(ctx, segmentId);
}

function getNotAllowedFloatColumnKey(
    segmentId: string,
    track: IFloatColumnTrack
): string {
    return `${segmentId}\0${track.pageNumber}\0${track.sectionIndex}\0${track.columnIndex}`;
}

export function getFloatColumnTrack(
    page: IDocumentSkeletonPage,
    column?: IDocumentSkeletonColumn
): IFloatColumnTrack {
    if (column != null) {
        const section = column.parent;
        if (section != null) {
            const sectionIndex = page.sections.indexOf(section);
            if (sectionIndex >= 0) {
                const columnIndex = section.columns.indexOf(column);
                if (columnIndex >= 0) {
                    return { pageNumber: page.pageNumber, sectionIndex, columnIndex };
                }
            }
        }
        for (let sectionIndex = 0; sectionIndex < page.sections.length; sectionIndex++) {
            const columnIndex = page.sections[sectionIndex].columns.indexOf(column);
            if (columnIndex >= 0) {
                return { pageNumber: page.pageNumber, sectionIndex, columnIndex };
            }
        }
    }
    return { pageNumber: page.pageNumber, sectionIndex: 0, columnIndex: 0 };
}

export function compareFloatColumnTracks(a: IFloatColumnTrack, b: IFloatColumnTrack): number {
    if (a.pageNumber !== b.pageNumber) {
        return a.pageNumber - b.pageNumber;
    }
    if (a.sectionIndex !== b.sectionIndex) {
        return a.sectionIndex - b.sectionIndex;
    }
    return a.columnIndex - b.columnIndex;
}

export function markFloatNotAllowedInColumn(
    ctx: Pick<ILayoutContext, 'notAllowedFloatObstacles'>,
    segmentId: string,
    track: IFloatColumnTrack,
    floatId: string
): void {
    ctx.notAllowedFloatObstacles ??= new Map();
    const key = getNotAllowedFloatColumnKey(segmentId, track);
    let blocked = ctx.notAllowedFloatObstacles.get(key);
    if (blocked == null) {
        blocked = new Set();
        ctx.notAllowedFloatObstacles.set(key, blocked);
    }
    blocked.add(floatId);
}

export function isFloatNotAllowedInColumn(
    ctx: Pick<ILayoutContext, 'notAllowedFloatObstacles'>,
    segmentId: string,
    track: IFloatColumnTrack,
    floatId: string
): boolean {
    const blocked = ctx.notAllowedFloatObstacles?.get(getNotAllowedFloatColumnKey(segmentId, track));
    return blocked?.has(floatId) === true;
}

function getExhaustedDirtyAnchorKey(segmentId: string, anchor: number): string {
    return `${segmentId}\0${anchor}`;
}

export function markDirtyAnchorExhausted(
    ctx: Pick<ILayoutContext, 'exhaustedDirtyAnchors'>,
    segmentId: string,
    anchor: number
): void {
    ctx.exhaustedDirtyAnchors ??= new Set();
    ctx.exhaustedDirtyAnchors.add(getExhaustedDirtyAnchorKey(segmentId, anchor));
}

export function isDirtyAnchorExhausted(
    ctx: Pick<ILayoutContext, 'exhaustedDirtyAnchors'>,
    segmentId: string,
    anchor: number
): boolean {
    return ctx.exhaustedDirtyAnchors?.has(getExhaustedDirtyAnchorKey(segmentId, anchor)) === true;
}

export function markDetachedFloatObjects(
    ctx: Pick<ILayoutContext, 'floatObjectsCache'>,
    removedPages: readonly IDocumentSkeletonPage[]
): void {
    if (removedPages.length === 0 || ctx.floatObjectsCache.size === 0) {
        return;
    }
    const removedSet = new Set(removedPages);
    for (const [id, entry] of ctx.floatObjectsCache) {
        if (!removedSet.has(entry.page)) {
            continue;
        }
        if (entry.skeDrawing == null) {
            entry.skeDrawing = entry.page.skeDrawings.get(id);
        }
        entry.detached = true;
    }
}

export function restoreDetachedFloatDrawings(
    ctx: Pick<ILayoutContext, 'floatObjectsCache'>,
    page: IDocumentSkeletonPage
): void {
    if (ctx.floatObjectsCache == null || ctx.floatObjectsCache.size === 0) {
        return;
    }
    for (const [id, entry] of ctx.floatObjectsCache) {
        if (
            entry.detached === true
            && entry.skeDrawing != null
            && entry.page !== page
            && entry.page.type === page.type
            && entry.page.segmentId === page.segmentId
            && entry.page.pageNumber === page.pageNumber
        ) {
            if (!page.skeDrawings.has(id)) {
                page.skeDrawings.set(id, entry.skeDrawing);
            }
            entry.page = page;
            entry.detached = false;
        }
    }
}

export function mergeByV<T = unknown>(object: unknown, originObject: unknown, type: 'max' | 'min') {
    const mergeIterator = (obj: unknown, originObj: unknown, key: string) => {
        if (key !== 'v') {
            if (typeof originObj === 'object') {
                return mergeWith(obj, originObj, mergeIterator);
            } else {
                return originObj ?? obj;
            }
        }
        if (typeof originObj === 'number') {
            if (typeof obj === 'number') {
                return type === 'max' ? Math.max(originObj, obj) : Math.min(originObj, obj);
            }
        }
        return originObj ?? obj;
    };
    return mergeWith(object, originObject, mergeIterator) as T;
}

export function getPageFromPath(skeletonData: IDocumentSkeletonCached, path: (string | number)[]): Nullable<IDocumentSkeletonPage> {
    const pathCopy = [...path];
    let page: Nullable<IDocumentSkeletonPage> = null;

    while (pathCopy.length > 0) {
        const field = pathCopy.shift();

        if (field === 'pages') {
            const pageIndex = pathCopy.shift() as number;
            page = skeletonData.pages[pageIndex];
        } else if (field === 'skeTables') {
            if (page == null) {
                return null;
            }

            const tableId = pathCopy.shift() as string;
            pathCopy.shift(); // rows
            const rowIndex = pathCopy.shift() as number;
            pathCopy.shift(); // cells
            const cellIndex = pathCopy.shift() as number;

            page = page.skeTables?.get(tableId)?.rows[rowIndex]?.cells[cellIndex];
        } else if (field === 'notes') {
            if (page == null) {
                return null;
            }
            const footnoteIndex = pathCopy.shift() as number;
            pathCopy.shift(); // page
            page = page.notes?.[footnoteIndex]?.page;
        } else if (field === 'skeColumnGroups') {
            if (page == null) {
                return null;
            }

            const columnGroupId = pathCopy.shift() as string;
            pathCopy.shift(); // columns
            const columnIndex = pathCopy.shift() as number;
            pathCopy.shift(); // page

            page = page.skeColumnGroups?.get(columnGroupId)?.columns[columnIndex]?.page;
        }
    }

    return page;
}
