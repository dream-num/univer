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
    BulletAlignment,
    ColumnSeparatorType,
    DataStreamTreeTokenType,
    IColorStyle,
    IDocDrawingBase,
    IMargin,
    INestingLevel,
    IParagraphBorder,
    IParagraphProperties,
    ITable,
    ITableRow,
    PageOrientType,
    TabStopLeader,
} from '@univerjs/core';
import type {
    IDocumentLayoutColumnGroup,
    IDocumentLayoutParagraph,
    IDocumentLayoutRenderConfig,
    IDocumentLayoutTextStyle,
} from '../components/docs/document-layout-presentation';
import type { BreakPointType } from '../components/docs/layout/line-breaker/break';

export interface IDocumentSkeletonCached extends ISkeletonResourceReference {
    pages: IDocumentSkeletonPage[];
    left: number;
    top: number;
    st: number; // startIndex
    ed?: number; // endIndex
    parent?: unknown;
}

export interface IParagraphList {
    /** Child counters closed by this parent, retained across Worker transfer for earlier edit checkpoints. */
    closedLevels?: IParagraphList[][];
    bullet: IDocumentSkeletonBullet;
    paragraph: IDocumentLayoutParagraph;
}

export interface IDocumentSkeletonParagraphBorders {
    borderTop?: IParagraphBorder;
    borderBottom?: IParagraphBorder;
    borderLeft?: IParagraphBorder;
    borderRight?: IParagraphBorder;
    borderBetween?: IParagraphBorder;
}

export interface ISkeletonResourceReference {
    skeHeaders: Map<string, Map<number | string, IDocumentSkeletonHeaderFooter>>; // id:{ width: IDocumentSkeletonHeaderFooter }
    skeFooters: Map<string, Map<number | string, IDocumentSkeletonHeaderFooter>>;
    /* Global cache, does not participate in rendering, only helps skeleton generation */
    skeListLevel?: Map<string, IParagraphList[][]>; // ordered list cache, id: { level: max(width) bullet }
    drawingAnchor?: Map<string, Map<number, IDocumentSkeletonDrawingAnchor>>; // Anchor point to assist floating element positioning
}

export interface IDocumentSkeletonDrawingAnchor {
    left?: number;
    elements: IDocumentSkeletonLine[]; // element: lines, tr
    paragraphIndex: number; // block id
    top: number; // relative height for previous block
}

// export interface IDocumentSkeletonHeaderFooterBase {
//     lines: IDocumentSkeletonLine[];
//     skeDrawings: Map<string, IDocumentSkeletonDrawing>;
//     height: number; // total length of footer or header
//     st: number; // startIndex
//     ed: number; // endIndex
//     marginLeft: number;
// }

export enum DocumentSkeletonPageType {
    BODY,
    HEADER,
    FOOTER,
    CELL,
    NOTE,
};

/** Visible divide ranges relative to the physical page start, including nested cell ownership. */
export interface IDocumentPageCharacterIndex {
    ranges: number[];
    children?: { start: number; end: number; index: IDocumentPageCharacterIndex }[];
}

export interface IDocumentSkeletonPage {
    characterIndex?: IDocumentPageCharacterIndex;
    /**
     * Preserves page geometry while incremental pagination rebuilds a later page.
     * A placeholder can retain cloned flow nodes as a non-interactive visual preview;
     * coordinate lookup must still treat the page as non-editable.
     */
    isLayoutPlaceholder?: boolean;
    /** Canonical page geometry is available in the layout executor but not materialized on Main. */
    isMaterializationPlaceholder?: boolean;
    /** Stable id of the document section that owns this body page. */
    sectionId?: string;
    sections: IDocumentSkeletonSection[];
    headerId: string;
    footerId: string;
    /** Per-page field geometry; plain stories keep the legacy width cache key. */
    fieldsResolved?: boolean;
    headerLayoutKey?: string;
    footerLayoutKey?: string;
    // page
    pageWidth: number; // default Infinity, The current page width follows the snapshot configuration, determined jointly by documentStyle and sectionBreak, representing the static limit for each page, unrelated to the actual content's text width.
    pageHeight: number; // default Infinity, The current page's height follows the snapshot configuration, jointly determined by documentStyle and sectionBreak, representing the static limit for each page, unrelated to the total height of the actual content's text.
    pageOrient: PageOrientType; // Paper orientation, whether it's portrait (vertical) or landscape (horizontal)
    marginLeft: number; // The current page's padding, used to accommodate column title space, follows the snapshot configuration, jointly determined by documentStyle and sectionBreak. It represents the static limit for each page, which may vary per page.
    marginRight: number;
    originMarginTop: number; // The margin top in document style config, used to draw margin identifier.
    marginTop: number;
    originMarginBottom: number; // The margin bottom in document style config, used to draw margin identifier.
    marginBottom: number;

    left: number; // Only use for cell.
    /** Cell lines use logical axes; the page bounds remain physical after layout. */
    cellTextDirection?: 'tbRlV';

    pageNumber: number; // page number
    pageNumberStart: number; // start page number
    pageNumberFormat?: string;
    verticalAlign: boolean; // vertical align, only effective for one page
    angle: number; // rotation angle, only effective for one page
    width: number; // actual or content width，default 0
    height: number; // actual or content height, default 0

    breakType: BreakType; // type of page break
    /** Internal layout provenance used to distinguish a forced boundary from natural overflow. */
    isExplicitPageBreak?: boolean;
    /** Internal layout provenance for a page opened because content exhausted the previous page. */
    isNaturalPageOverflow?: boolean;
    /** Note fragments use their own segment offsets, independent of body character indices. */
    notes?: IDocumentSkeletonNote[];
    /** Space reserved on this body page for footnotes, including separators and continuation notices. */
    footnoteHeight?: number;
    /** Positioned separators and continuation notices for both footnotes and endnotes. */
    noteDecorations?: IDocumentSkeletonNoteDecoration[];
    st: number; // startIndex
    ed: number; // endIndex
    /** Whether this cell page is only a layout placeholder covered by a merged cell. */
    isMergedCellCovered?: boolean;
    /** Identity of the sole editable paragraph when a retained cell was laid out empty. */
    emptyCellParagraphId?: string;
    skeDrawings: Map<string, IDocumentSkeletonDrawing>;
    skeTables: Map<string, IDocumentSkeletonTable>; // table skeletons in the page
    skeColumnGroups: Map<string, IDocumentSkeletonColumnGroup>; // column group skeletons in the page
    segmentId: string; // header/footer id if header/footer, empty string if body page
    type: DocumentSkeletonPageType; // page type: header, footer, body, or cell
    renderConfig?: IDocumentLayoutRenderConfig;
    parent?: IDocumentSkeletonCached | IDocumentSkeletonRow | IDocumentSkeletonColumnGroupColumn | IDocumentSkeletonNote;
}

export interface IDocumentSkeletonNoteDecoration {
    noteType?: 'footnote' | 'endnote';
    kind: 'separator' | 'continuationSeparator' | 'continuationNotice';
    left: number;
    top: number;
    page: IDocumentSkeletonPage;
}

export interface IDocumentSkeletonNote {
    noteType?: 'footnote' | 'endnote';
    noteId: string;
    referenceIndex: number;
    continued: boolean;
    left: number;
    top: number;
    page: IDocumentSkeletonPage;
    parent?: IDocumentSkeletonPage;
}

export interface IDocumentSkeletonHeaderFooter extends IDocumentSkeletonPage {}

export type IDocumentSectionPageGeometry = Pick<
    IDocumentSkeletonPage,
    'pageWidth' | 'pageHeight' | 'pageOrient' | 'originMarginTop' | 'originMarginBottom' |
    'marginLeft' | 'marginRight' | 'marginTop' | 'marginBottom'
>;

export interface IDocumentSkeletonSection {
    /** Original geometry when a continuous section was merged into a page with different margins or dimensions. */
    sourcePageGeometry?: IDocumentSectionPageGeometry;
    /** Authored margins when this section continued on a physical page with different margins. */
    declaredMargins?: IMargin;
    columns: IDocumentSkeletonColumn[];
    colCount: number; // column count
    // section coordinate system relative to page
    height: number; // set height, if not specified, same as pageContentHeight = pageHeight - marginTop - marginBottom
    top: number; // calculate next section start position based on previous height
    st: number; // startIndex
    ed: number; // endIndex
    parent?: IDocumentSkeletonPage;
}

export interface IDocumentSkeletonTable {
    reviewMarker?: IDocumentSkeletonLine['reviewMarker'];
    rows: IDocumentSkeletonRow[];
    width: number; // calculate table width based on table settings or column widths
    height: number; // calculate total table height based on row count and row height
    top: number; // calculate table top based on the paragraph it belongs to
    left: number; // calculate left value based on outer container width, align, and indent
    st: number; // startIndex
    ed: number; // endIndex
    tableId: string; // table id
    tableSource: ITable;
    hasPageBreak?: boolean;
    parent?: IDocumentSkeletonPage;
}

export interface IDocumentSkeletonRow {
    cells: IDocumentSkeletonPage[];
    index: number; // row index
    height: number; // actual height
    top: number; // top relative to table top edge
    st: number; // startIndex
    ed: number; // endIndex
    rowSource: ITableRow;
    parent?: IDocumentSkeletonTable;
    isRepeatRow: boolean; // whether it is a repeated header row
}

export interface IDocumentSkeletonColumnGroup {
    columns: IDocumentSkeletonColumnGroupColumn[];
    width: number;
    height: number;
    top: number;
    left: number;
    st: number;
    ed: number;
    columnGroupId: string;
    columnGroupSource: IDocumentLayoutColumnGroup;
    parent?: IDocumentSkeletonPage;
}

export interface IDocumentSkeletonColumnGroupColumn {
    columnId: string;
    left: number;
    top: number;
    width: number;
    height: number;
    st: number;
    ed: number;
    page: IDocumentSkeletonPage;
    parent?: IDocumentSkeletonColumnGroup;
}

export interface IDocumentSkeletonColumn {
    lines: IDocumentSkeletonLine[];
    // column coordinate system relative to section
    left: number;
    width: number; // (columnWidth + spaceWidth) + ... = page.Width
    height?: number; // actual height
    spaceWidth: number;
    separator: ColumnSeparatorType; // type
    st: number; // startIndex
    ed: number; // endIndex
    drawingLRIds: []; // element ids affecting rows and columns, left and right
    isFull: boolean; // whether content is full
    parent?: IDocumentSkeletonSection;
}

export interface IDocumentSkeletonLine {
    /** The first visible change on this line is the target of its margin bar. */
    reviewMarker?: { revisionId: string; expanded: boolean };
    paragraphIndex: number; // ID number associated with block
    type: LineType; // line type, can be paragraph or other block
    // line coordinate system relative to column
    divides: IDocumentSkeletonDivide[]; // divides affected by objects, splitting line into N parts
    divideLen: number; // number of parts divided by objects
    lineHeight: number; // total line height lineHeight = max(glyph.fontBoundingBoxAscent + glyph.fontBoundingBoxDescent, glyph2.....) + space
    contentHeight: number; // line content height, contentHeight = max(glyph.fontBoundingBoxAscent + glyph.fontBoundingBoxDescent, glyph2.....)
    top: number; // top paragraph(spaceAbove, spaceBelow, lineSpacing*PreLineHeight)
    asc: number; // =max(glyph.textMetrics.ba) alphabet alignment, needs calibration
    dsc: number; // =max(glyph.textMetrics.bd) alphabet alignment, needs calibration
    drawingMLBaselineHeight?: number; // Recomputed as the final glyph metrics grow.
    drawingMLNormalLineHeight?: number; // Minimum terminal extent for expanded automatic line spacing.
    paddingTop: number; // paddingTop distance from content to top
    paddingBottom: number; // paddingBottom distance from content to bottom
    marginTop: number; // marginTop paragraph spaceAbove
    marginBottom: number; // marginBottom paragraph spaceBelow
    spaceBelowApply: number; // spaceBelowApply calculated bottom spacing, only for calculation
    st: number; // startIndex
    ed: number; // endIndex
    lineIndex: number; // lineIndex
    paragraphStart: boolean; // Paragraph start, default false
    isBehindTable: boolean; // In DataStream, if paragraph contains table, the first line isBehindTable is true and tableId is not empty, mainly used to calculate st\ed.
    tableId: string; // tableId if paragraph contains table, tableId is not empty, mainly used to calculate st\ed.

    borderBetween?: IParagraphBorder; // borderBetween
    borderTop?: IParagraphBorder; // borderTop
    borderBottom?: IParagraphBorder; // borderBottom
    borderLeft?: IParagraphBorder; // borderLeft
    borderRight?: IParagraphBorder; // borderRight
    paragraphBorders?: IDocumentSkeletonParagraphBorders;
    paragraphPaddingLeft?: number;
    paragraphPaddingRight?: number;
    paragraphBorderPaddingLeft?: number;
    borderTopSpace?: number;
    borderBottomSpace?: number;
    minimumLineLeading?: number; // Minimum spacing before the natural font box, outside its paragraph border.
    backgroundColor?: IColorStyle; // backgroundColor
    bullet?: IDocumentSkeletonBullet; // unordered and ordered list bullet
    width?: number; // the actual width of a line
    // dtId: string[]; // drawingTBIds element ids affecting rows, splitting divides, affecting top and bottom
    // bmt: number; // benchmarkTop, drawing position is relative to paragraph position, after paragraph crosses page, a calibration is needed
    parent?: IDocumentSkeletonColumn;
}

export interface IDocumentSkeletonDivide {
    // divide: Used to adapt to inserted objects, images, tables, etc., for mixed text and graphics layout
    glyphGroup: IDocumentSkeletonGlyph[]; // glyphGroup
    width: number; // width: Total width after division
    left: number; // left: Offset position after division by objects | d1 | | d2 |
    paddingLeft: number; // paddingLeft: Alignment offset calculated based on horizonAlign and width
    isFull: boolean; // isFull: Whether content is full
    st: number; // startIndex
    ed: number; // endIndex
    breakType?: BreakPointType;
    parent?: IDocumentSkeletonLine;
    glyphGroupWidth?: number; // glyphGroupWidth: Total width of glyphGroup, pre-calculated to avoid recalculation each time
}

export interface IAdjustability {
    // The left and right strechability
    stretchability: [number, number];
    // The left and right shrinkability
    shrinkability: [number, number];
}

export interface IDocumentSkeletonGlyph {
    // word or letter or image or custom
    glyphId?: string; // elementId, For custom cases
    glyphType: GlyphType; // GlyphType
    streamType: DataStreamTreeTokenType;
    width: number; // cum width
    bBox: IDocumentSkeletonBoundingBox; // bBox: size of glyph
    xOffset: number; // xOffset, adjust text align in glyph
    /** Automatic CJK/Latin gaps on the left and right; omitted at a wrapped line edge. */
    autoSpacing?: [number, number];
    /** Left-side punctuation space removed during shaping, restorable at a new line boundary. */
    leadingPunctuationCompression?: number;
    left: number; // left
    count: number; // count, content length，default 1
    content: string; // content
    /** Runtime text reserved for shared page-field fitting; content keeps the displayed value. */
    fieldLayoutContent?: string;
    /** Painted reference expansion that does not advance the original source offset. */
    referenceSourceBoundary?: boolean;
    /** A Word manual line break that preserves the preceding text's natural spacing. */
    suppressLineExpansion?: boolean;
    /** Original rich-text location of an inline tracked change for panel selection and hit testing. */
    reviewLocation?: { revisionId: string; source: 'body' | 'fragment'; offset: number; length: number };
    raw: string;
    adjustability: IAdjustability; // The adjustability of the glyph.
    isJustifiable: boolean; // Whether this glyph is justifiable for CJK scripts.
    ts?: IDocumentLayoutTextStyle; // text style
    fontStyle?: IDocumentSkeletonFontStyle; // fontStyle : IDocumentLayoutTextStyle convert to canvas font
    parent?: IDocumentSkeletonDivide;
    url?: string; // image url
    featureId?: string; // support interaction for feature ,eg. hyperLine person
    drawingId?: string; // drawing.drawingId
    noteId?: string;
    noteSeparator?: boolean;
    fauxBoldStrokeWidth?: number;
    /** Runtime-only advance adjustment, recomputed when a shaped word is split across lines. */
    kerningAdjustment?: number;
    tabLeader?: TabStopLeader;
    tabAlignedTextWidth?: number;
    /** Layout width of the first breakable group after a Word alignment tab. */
    tabFirstTokenWidth?: number;
    /** Width of the first breakable numeric group after an alignment tab. */
    tabAlignedNumberWidth?: number;
    /** Runtime-only positions for tracked text that shares one shaping glyph. */
    textSpacing?: { content: string; segments: Array<{ content: string; left: number }> };
}

export interface IDocumentSkeletonBullet {
    listId: string; // listId
    symbol: string; // symbol list content
    ts: IDocumentLayoutTextStyle; // text style
    fontStyle?: IDocumentSkeletonFontStyle; // fontStyle converted from IDocumentLayoutTextStyle to canvas font
    startIndexItem: number; // startIndexItem, list start index
    startNumber?: number; // zero-based start number retained across a restarted sequence
    counterStartsApplied?: readonly string[];
    // bBox: IDocumentSkeletonBoundingBox; // bBox text position information
    nestingLevel?: INestingLevel;
    bulletAlign?: BulletAlignment;
    bulletType?: boolean; // bulletType false unordered, true ordered;
    compactSpacing?: boolean;
    preserveTextLineHeight?: boolean;
    imageSource?: string;
    paragraphProperties?: IParagraphProperties;
    // bp: number; // bulletPosition distance from list to page edge
    // ti: number; // textIndent distance from content to list, take Max(textIndent, followWith+)
    // fw: number; // followWidth spacing distance from content to list
}

export interface IDocumentSkeletonDrawing {
    drawingId: string;
    aLeft: number; // relative to page left
    aTop: number; // relative to page top
    width: number;
    height: number;
    angle: number; // rotation
    initialState: boolean; // whether initialized
    drawingOrigin: IDocDrawingBase;
    wrapPolygonTopOffset?: number; // Original fragment's top in the merged page.
    columnLeft: number;
    blockAnchorLeft?: number; // Paragraph indent used by floating column anchors.
    normalizeTraditionalColumnAnchor?: boolean; // Preserve the legacy paragraph/column origin when editing positions.
    pageAnchorLeft?: number; // Container margin removed when normalizing floating page/margin coordinates to content origin.
    isPageBreak: boolean;
    lineTop: number;
    lineHeight: number;
    blockAnchorTop: number; // The paragraph top.
    customBlockRenderViewport?: {
        bleedLeft?: number;
        bleedWidth?: number;
        contentHeight?: number;
        contentWidth?: number;
        height?: number;
        pageContentWidth?: number;
        viewScale?: number;
        viewportHeight?: number;
    };
}

export interface IDocumentSkeletonFontStyle {
    fontKerning?: CanvasFontKerning;
    fontString: string;
    fontSize: number;
    originFontSize: number;
    fontFamily: string;
    fontCache: string;
}

export interface IDocumentSkeletonBoundingBox {
    width: number; // width
    ba: number; // boundingBoxAscent
    bd: number; // boundingBoxDescent
    /** Font metrics retained for the caret when ba/bd are overridden for fixed line layout. */
    fontAscent?: number;
    fontDescent?: number;
    normalLineHeight?: number; // Normal font spacing, including leading when available, for Word AUTO spacing.
    lineLeading?: number; // Word font leading included in the shared baseline beside inline objects.
    aba: number; // actualBoundingBoxAscent
    abd: number; // actualBoundingBoxDescent
    sp: number; // strikeoutPosition
    sbr: number; // subscriptSizeRatio
    sbo: number; // subscriptOffset
    spr: number; // superscriptSizeRatio
    spo: number; // superscriptOffset
}

export enum SkeletonType {
    GLYPH,
    DIVIDE,
    LINE,
    COLUMN,
    SECTION,
    PAGE,
    DRAWING,
    BULLET,
    HEADER,
    FOOTER,
    ALL,
}

export enum BreakType {
    SECTION,
    PAGE,
    COLUMN,
}

export enum LineType {
    PARAGRAPH,
    BLOCK,
}

export enum GlyphType {
    LETTER,
    WORD,
    LIST,
    PLACEHOLDER,
    TAB,
    IMAGE,
    AT,
    MATH,
    MULTI_LINE,
    CUSTOM,
}

/**
 * Determining the text layout, whether it's vertical or horizontal,
 * data storage is primarily horizontal,
 * and vertical layout is supported through rendering and drawing.
 */
export enum PageLayoutType {
    VERTICAL,
    HORIZONTAL,
    AUTO,
}
