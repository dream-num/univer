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

import type { ImageSourceType } from '../../services/image-io/image-io.service';
import type { IResources } from '../../services/resource-manager/type';
import type { ISize } from '../../shared/shape';
import type { Nullable } from '../../shared/types';
import type {
    BooleanNumber,
    CellValueType,
    HorizontalAlign,
    TextDirection,
    VerticalAlign,
    WrapStrategy,
} from '../enum';
import type { IDrawingParam } from './i-drawing';
import type { IMention } from './i-mention';
import type { IColorStyle, IGlowEffect, IShadowEffect, IStyleBase } from './i-style-data';

// Attention: all dimensional units, unless otherwise stated, refer to pt，1 pt = 1 / 72 in
/**
 * Properties of document
 */
export interface IDocumentData extends IReferenceSource {
    /** unit ID */
    id: string;
    /** Revision of this document. Would be used in collaborated editing. Starts with zero. */
    rev?: number;
    locale?: string;
    title?: string;
    /** Document creator stored in file properties, independent of individual revision authors. */
    creator?: string;
    /** Organization associated with the document, used by built-in property fields. */
    company?: string;
    /** Editable metadata referenced by document-property fields. */
    customProperties?: Record<string, IDocumentCustomProperty>;
    body?: IDocumentBody; // Rich text.
    /** Review discussions survive the decision on their source revision. */
    review?: IDocumentReview;
    /** Independent rich-text segments addressed by footnote or endnote references in the main body. */
    notes?: Record<string, IDocumentNote>;
    noteSettings?: INoteSettings;
    documentStyle: IDocumentStyle;
    /** OOXML-compatible named document styles keyed by stable style id. */
    styles?: IDocStyles;
    settings?: IDocumentSettings;
    // The type of data depends on how the plug-in is defined
    resources?: IResources;
    disabled?: boolean;
}

export type IDocumentCustomProperty =
    | { type: 'string' | 'date'; value: string }
    | { type: 'integer' | 'number'; value: number }
    | { type: 'boolean'; value: boolean };

export interface IReferenceSource {
    tableSource?: ITables; // Table
    footers?: IFooters;
    headers?: IHeaders;
    footnotes?: Record<string, IDocxNoteStory>;
    endnotes?: Record<string, IDocxNoteStory>;
    lists?: ILists;
    drawings?: IDrawings;
    drawingsOrder?: string[];
    headerFooterDrawingsOrder?: string[];
}

export interface IDocumentSettings {
    zoomRatio?: number;
}

/** Settings inherit from the document into each section; absent values do not reset inheritance. */
export interface IFootnoteProperties {
    position?: 'pageBottom' | 'beneathText';
    /** OOXML ST_NumberFormat name, shared by the import/export and numbering engines. */
    numberFormat?: string;
    startNumber?: number;
    restart?: 'continuous' | 'eachSect' | 'eachPage';
    /** Zero matches the body section's column count. */
    columnCount?: number;
}

/** Editable note decorations may contain tables as well as ordinary paragraphs. */
export interface IDocumentNoteDecoration extends IDocumentBody {
    tableSource?: ITables;
}

export interface IFootnoteSettings extends IFootnoteProperties {
    separator?: IDocumentNoteDecoration;
    continuationSeparator?: IDocumentNoteDecoration;
    continuationNotice?: IDocumentNoteDecoration;
}

export type DocumentNoteType = 'footnote' | 'endnote';

export interface IEndnoteProperties extends Omit<IFootnoteProperties, 'position' | 'restart' | 'columnCount'> {
    position?: 'docEnd' | 'sectEnd';
    restart?: 'continuous' | 'eachSect';
}

export interface IEndnoteSettings extends IEndnoteProperties {
    separator?: IDocumentNoteDecoration;
    continuationSeparator?: IDocumentNoteDecoration;
    continuationNotice?: IDocumentNoteDecoration;
}

export interface INoteSettings {
    footnote?: IFootnoteSettings;
    endnote?: IEndnoteSettings;
}

export interface INoteProperties {
    footnote?: IFootnoteProperties;
    endnote?: IEndnoteProperties;
}

/** Notes have editable content, but no independent page setup or nested notes. */
export interface IDocumentNote {
    noteId: string;
    type: DocumentNoteType;
    body: IDocumentBody;
    tableSource?: ITables;
    drawings?: IDrawings;
    drawingsOrder?: string[];
    lists?: ILists;
    /** Custom marks do not consume a number in the automatic sequence. */
    customMark?: string;
    /** Style of the generated note marker; it does not affect text inserted at body offset zero. */
    referenceTextStyle?: ITextStyle;
    /** False suppresses the generated prefix. Explicit note markers retain their own positions in the body. */
    showBodyReference?: boolean;
}

export type IFootnoteCustomRange = ICustomRange<{ noteId: string }>;

/** A note story keyed by its OOXML id, independently of its displayed number. */
export interface IDocxNoteStory {
    noteId: string;
    type: 'normal' | 'separator' | 'continuationSeparator' | 'continuationNotice';
    body: IDocumentBody;
    tableSource?: ITables;
}
/**
 * Set of headers
 */
export interface IHeaders {
    [headerId: string]: IHeaderData;
}

/**
 * Set of footer
 */
export interface IFooters {
    [footerId: string]: IFooterData;
}

export interface ITables {
    [tableId: string]: ITable;
}

/**
 * Set of lists
 */
export interface ILists {
    [listType: string]: IListData;
}

/**
 * Set of Drawings
 */
export interface IDrawings {
    [drawingId: string]: IDocDrawingBase;
}

/**
 * Set of IStyles
 */
export interface IDocStyles {
    [styleId: string]: IDocStyle;
}

export interface IDocumentRevisionAuthor {
    name: string;
    id?: string;
}

export interface IDocumentRevisionSpan {
    /** Half-open UTF-16 interval in the containing body. */
    start: number;
    end: number;
}

interface IDocumentRevisionBase {
    /** All endpoints of one tracked move in this story share the Word range name. */
    moveId?: string;
    /** Full named move interval, including ordinary runs and independently reviewed children. */
    moveRange?: IDocumentRevisionSpan & { children: string[]; tableId?: string; nestedText?: true };
    author: IDocumentRevisionAuthor;
    date?: string;
    source?: { part: string; id?: string; order?: number; authorIndex?: number; noteTerminalMarkId?: number };
}

export interface IDocumentInsertRevision extends IDocumentRevisionBase {
    kind: 'insert' | 'insertParagraphMark';
    /** Identity transferred to the left paragraph by an interior split. */
    splitParagraphId?: string;
    /** ID allocated by this insertion. For an interior split it identifies the right remainder. */
    createdParagraphId?: string;
    /** Start of a moved run when a peer insertion precedes the first remaining owned span. */
    moveStart?: number;
    /** Final paragraph retained for this suggestion after a move is rejected. */
    trailingParagraphId?: string;
    /** A row is anchored on its opening token. Text inside it has independent ownership. */
    tableRow?: {
        tableId: string;
        /** Empty terminal paragraph created when appending a table after the last paragraph. */
        trailingParagraphId?: string;
    };
    /** A cell is anchored on its opening token, independently of its text. */
    tableCell?: { tableId: string; controlContents?: true };
    spans: IDocumentRevisionSpan[];
}

export interface IDocumentDeletedTableRowRevision extends IDocumentRevisionBase {
    kind: 'deleteTableRow';
    tableRow: { tableId: string; nativeIds?: Array<string | null> };
    tableCell?: never;
    spans: IDocumentRevisionSpan[];
}

export interface IDocumentDeletedTableCellRevision extends IDocumentRevisionBase {
    kind: 'deleteTableCell';
    tableCell: { tableId: string; controlContents?: true };
    tableRow?: never;
    spans: IDocumentRevisionSpan[];
}

export interface IDocumentFormatRevisionSpan extends IDocumentRevisionSpan {
    /** Pending property paths on this slice when only part of a compound text change was accepted. */
    propertyKeys?: string[];
}

export interface IDocumentDeleteRevision extends IDocumentRevisionBase {
    kind: 'delete' | 'deleteParagraphMark';
    at: { offset: number; bias: 'left' | 'right' };
    order?: number;
    fragment: IDocumentBody;
    /** Cache state of a whole field result that was stale before a tracked refresh. */
    previousFieldCache?: { rangeId: string; dirty?: number; cachedResult?: string };
    /** A zero-width deletion of this imported root comment's reference. */
    commentReferenceId?: string;
    /** Ownership within the deleted fragment, relative to fragment.dataStream. */
    sourceSpans?: Array<IDocumentRevisionSpan & { revisionId: string }>;
    /** Text before a moved run held by this deletion, relative to the fragment. Its author remains independent. */
    movePrefixes?: Array<IDocumentRevisionSpan & { revisionId: string }>;
    /** Formatting proposals on text held in this deletion, relative to the fragment. */
    sourceFormats?: Array<IDocumentFormatRevisionSpan & { revisionId: string }>;
}

export interface IDocumentFormatRevision extends IDocumentRevisionBase {
    kind: 'format';
    target: 'blockSetting' | 'fieldCode' | 'textRun' | 'paragraph' | 'section' | 'table' | 'tableGrid' | 'tableRow' | 'tableCell';
    /** Native grid and preferred-width revisions from one resize share a review card. */
    tableSizeRevisionId?: string;
    /** Table-format spans point to the table, row or cell's opening sentinel. */
    tableId?: string;
    spans: IDocumentFormatRevisionSpan[];
    /**
     * An absent style value means inheritance. A field code edit stores one UTF-16 { offset, text }
     * segment under the instruction key, in before for a deletion or after for an insertion.
     */
    properties: Array<{ key: string; parent?: 'ts' | 'paragraphStyle'; before?: unknown; after?: unknown; previousRevisionId?: string }>;
}

export type IDocumentRevision = IDocumentInsertRevision | IDocumentDeleteRevision | IDocumentFormatRevision | IDocumentDeletedTableRowRevision | IDocumentDeletedTableCellRevision;

/** A source item that cannot be reviewed individually in the editor. */
export interface IDocumentReviewDiagnostic {
    kind: string;
    /** Path inside the imported DOCX package. */
    part: string;
    /** Source w:id, when present. */
    id?: string | null;
    /** Byte offset in the source XML part, independent of editor positions. */
    offset?: number;
    drawingId?: string;
    segmentId?: string;
}

export interface IDocumentReview {
    compatibility?: IDocumentReviewDiagnostic[];
    replies?: Record<string, {
        revisionId: string;
        author: IDocumentRevisionAuthor;
        body: IDocumentBody;
        parentId?: string;
        date?: string;
    }>;
    decisions?: Record<string, {
        result: 'accepted' | 'rejected' | 'invalidated';
        author: IDocumentRevisionAuthor;
        date?: string;
        segmentId?: string;
        commentReferenceId?: string;
        commentReferenceSourceId?: string;
        /** Word text runs originally separated by this point reference, in document order. */
        enclosingDeletionIds?: [string, string];
        /** Source revision IDs resolved in the same visible Word card, stored on its leading entry. */
        groupRevisionIds?: string[];
    }>;
}

/**
 * Properties of document body
 * Contain three update types: range overlay, range mutual exclusion, and placeholder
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
 */
export interface IDocumentBody {
    dataStream: string;
    /** Plugin settings on block opening tokens. A null in a retain restores the plugin's base value. */
    blockSettings?: Array<{ startIndex: number; key: 'language' | 'backgroundColor'; value: string | null }>;
    /** Pending tracked changes keyed by stable document-wide identity. */
    revisions?: Record<string, IDocumentRevision>;

    /**
     * UTF-16 offsets of soft page-break tokens (`\f`) produced by the layout engine that last
     * saved the source document. Renderers may honor them for traditional/paginated fidelity;
     * exporters must keep them soft rather than converting them to authored page breaks.
     */
    renderedPageBreaks?: number[];

    textRuns?: ITextRun[]; // textRun style，interaction

    paragraphs?: IParagraph[]; // paragraph

    sectionBreaks?: ISectionBreak[]; // SectionBreak https://support.microsoft.com/en-us/office/insert-a-section-break-eef20fd8-e38c-4ba6-a027-e503bdf8375c

    customBlocks?: ICustomBlock[]; // customBlock user-defined block through plug-in

    /**
     * Opaque DOCX runs represented by custom-block sentinels for lossless round-trip.
     * They participate in text offsets like regular custom blocks but are not rendered as drawings.
     */
    docxRawCustomBlocks?: ICustomBlock[];

    /** Opaque DOCX XML anchored at a document offset for lossless round-trip. */
    docxRawBlocks?: IDocxRawBlock[];

    /** Document ranges excluded from generated DOCX content because their raw XML is preserved separately. */
    docxExportExcludedRanges?: IDocxExportExcludedRange[];

    tables?: ICustomTable[]; // Table

    columnGroups?: ICustomColumnGroup[]; // ColumnGroup

    blockRanges?: IDocumentBlockRange[]; // Generic structured block range, e.g. callout, quote, code.

    // tableOfContents?: { [index: number]: ITableOfContent }; // tableOfContents
    // links?: { [index: number]: IHyperlink }; // links

    customRanges?: ICustomRange[]; // plugin register，implement special logic for streams， hyperlink, field，structured document tags， bookmark，comment

    customDecorations?: ICustomDecoration[];

    /**
     * for copy/paste, data of custom-range and other module
     * it won't save to disk
     */
    payloads?: Record<string, string>;
}

/**
 * The top-level block types in a document body.
 * These block types are used to represent the structure of the document and can be used to identify different sections or elements within the document.
 */
export enum DocumentBlockType {
    PARAGRAPH = 'paragraph',
    BLOCK_RANGE = 'blockRange',
    TABLE = 'table',
    CUSTOM_BLOCK = 'customBlock',
    COLUMN_GROUP = 'columnGroup',
}

export interface IDocStyle {
    name: string;
    /** Whether this is a user-defined style, independent of its display name. */
    customStyle?: boolean;
    /** Alternate names used by named-style references and directories. */
    aliases?: string[];
    basedOn?: string;
    link?: string;
    type: DocStyleType;
    textStyle?: ITextStyle;
    paragraphStyle?: IParagraphStyle;
    /** Authored table defaults inherited through basedOn. */
    tableProperties?: Pick<ITable, 'cellSpacing'>;
    /** Authored row defaults inherited through the named table style. */
    rowProperties?: Pick<ITableRow, 'cellSpacing'>;
    /** Typography inherited by the matching regions of a named table style. */
    conditionalStyles?: Partial<Record<
        'wholeTable' | 'firstRow' | 'lastRow' | 'firstCol' | 'lastCol' |
        'band1Horz' | 'band2Horz' | 'band1Vert' | 'band2Vert' |
        'nwCell' | 'neCell' | 'swCell' | 'seCell',
        Pick<IDocStyle, 'textStyle' | 'paragraphStyle'>
    >>;
    /** Numbering properties inherited by paragraphs using this style; null disables numbering. */
    bullet?: Partial<IBullet> | null;
}

export enum DocStyleType {
    character,
    paragraph,
    table,
    numbering,
}

/**
 * Properties of doc footer
 */
export interface IFooterData extends IReferenceSource {
    footerId: string;
    body: IDocumentBody;
}

/**
 * Properties of doc header
 */
export interface IHeaderData extends IReferenceSource {
    headerId: string;
    body: IDocumentBody;
}

/**
 * The properties of a list which describe the look and feel of bullets belonging to paragraphs associated with a list.
 */
export interface IListData {
    listType: string;
    nestingLevel: INestingLevel[];
    /** Imported list instances that continue the same counters. Other list IDs start independently. */
    counterIds?: string[];
    /** Imported instance/level restart offsets, applied once when that instance and level first occur. */
    counterStarts?: Record<string, Record<number, number>>;
}

/**
 * Contains properties describing the look and feel of a list bullet at a given level of nesting.
 */
export interface INestingLevel {
    paragraphProperties?: IParagraphStyle;
    bulletAlignment: BulletAlignment; // ordered list support lvlJc
    // The glyph format contains one or more placeholders, and these placeholder are replaced with the appropriate values depending on the glyphType or glyphSymbol. The placeholders follow the pattern %[nestingLevel]. Furthermore, placeholders can have prefixes and suffixes. Thus, the glyph format follows the pattern <prefix>%[nestingLevel]<suffix>. Note that the prefix and suffix are optional and can be arbitrary strings.
    //  <prefix>%[nestingLevel]<suffix>
    glyphFormat: string; // https://developers.google.com/docs/api/reference/rest/v1/documents#nestinglevel，ms word lvlText
    /** Separator after the number, corresponding to OOXML w:suff. */
    followNumberWith?: FollowNumberWithType;
    textStyle?: ITextStyle;
    startNumber: number; // zero-based offset; 0 renders the first ordered item as 1

    // Union field glyph_kind can be only one of the following:
    glyphType?: ListGlyphType; // ordered list string is to support custom rules https://developers.google.com/docs/api/reference/rest/v1/documents#glyphtype， ms numFmt: GlyphType
    glyphSymbol?: string; // the tag of the unordered list
    /** Display all numbered placeholders as decimal values, matching Word's w:isLgl. */
    isLegal?: boolean;
    // End of list of possible types for union field glyph_kind.
}

/**
 * Follow the space after the list
 */
export enum FollowNumberWithType {
    TAB,
    SPACE,
    NOTHING,
}

/**
 * An enumeration of the supported glyph types.
 */
export enum ListGlyphType {
    BULLET, // The glyph type is unspecified or unsupported.
    NONE, // An empty string.
    DECIMAL, // A number, like 1, 2, or 3.
    DECIMAL_ZERO, // A number where single digit numbers are prefixed with a zero, like 01, 02, or 03. Numbers with more than one digit are not prefixed with a zero.
    UPPER_LETTER, // An uppercase letter, like A, B, or C.
    LOWER_LETTER, // A lowercase letter, like a, b, or c.
    UPPER_ROMAN, // An uppercase Roman numeral, like I, II, or III.
    LOWER_ROMAN, // A lowercase Roman numeral, like i, ii, or iii.

    /**
     * Not yet achieved, aligned with Excel's standards.
     * 17.18.59 ST_NumberFormat (Numbering Format)
     */
    ORDINAL = 8,
    CARDINAL_TEXT = 9,
    ORDINAL_TEXT = 10,
    HEX = 11,
    CHICAGO = 12,
    IDEOGRAPH_DIGITAL = 13,
    JAPANESE_COUNTING = 14,
    AIUEO = 15,
    IROHA = 16,
    DECIMAL_FULL_WIDTH = 17,
    DECIMAL_HALF_WIDTH = 18,
    JAPANESE_LEGAL = 19,
    JAPANESE_DIGITAL_TEN_THOUSAND = 20,
    DECIMAL_ENCLOSED_CIRCLE = 21,
    DECIMAL_FULL_WIDTH2 = 22,
    AIUEO_FULL_WIDTH = 23,
    IROHA_FULL_WIDTH = 24,
    GANADA = 25,
    CHOSUNG = 26,
    DECIMAL_ENCLOSED_FULLSTOP = 27,
    DECIMAL_ENCLOSED_PAREN = 28,
    DECIMAL_ENCLOSED_CIRCLE_CHINESE = 29,
    IDEOGRAPH_ENCLOSED_CIRCLE = 30,
    IDEOGRAPH_TRADITIONAL = 31,
    IDEOGRAPH_ZODIAC = 32,
    IDEOGRAPH_ZODIAC_TRADITIONAL = 33,
    TAIWANESE_COUNTING = 34,
    IDEOGRAPH_LEGAL_TRADITIONAL = 35,
    TAIWANESE_COUNTING_THOUSAND = 36,
    TAIWANESE_DIGITAL = 37,
    CHINESE_COUNTING = 38,
    CHINESE_LEGAL_SIMPLIFIED = 39,
    CHINESE_COUNTING_THOUSAND = 40,
    KOREAN_DIGITAL = 41,
    KOREAN_COUNTING = 42,
    KOREAN_LEGAL = 43,
    KOREAN_DIGITAL2 = 44,
    VIETNAMESE_COUNTING = 45,
    RUSSIAN_LOWER = 46,
    RUSSIAN_UPPER = 47,
    NUMBER_IN_DASH = 48,
    HEBREW1 = 49,
    HEBREW2 = 50,
    ARABIC_ALPHA = 51,
    ARABIC_ABJAD = 52,
    HINDI_VOWELS = 53,
    HINDI_CONSONANTS = 54,
    HINDI_NUMBERS = 55,
    HINDI_COUNTING = 56,
    THAI_LETTERS = 57,
    THAI_NUMBERS = 58,
    THAI_COUNTING = 59,
    CUSTOM = 60,
}

/**
 * The types of alignment for a bullet.
 */
export enum BulletAlignment {
    BULLET_ALIGNMENT_UNSPECIFIED, // The bullet alignment is unspecified.
    START, // bullet is aligned to the start of the space allotted for rendering the bullet. Left-aligned for LTR text, right-aligned otherwise.
    CENTER, // The bullet is aligned to the center of the space allotted for rendering the bullet.
    END, // The bullet is aligned to the end of the space allotted for rendering the bullet. Right-aligned for LTR text, left-aligned otherwise.

    //Not achieved, aligned with Excel's standards.
    BOTH, // The bullet is aligned such that it is equidistant from both the start and end of the space allotted for rendering the bullet.
}

// /**
//  * Properties of block element
//  */
// export interface IBlockElement {
//     blockId: string; // blockId
//     st: number; // startIndex
//     ed: number; // endIndex
//     blockType: BlockType; // blockType
//     // Union field content can be only one of the following:
//     paragraph?: IParagraph; // paragraph
//     table?: ITable; // table
//     sectionBreak?: ISectionBreak; // SectionBreak https://support.microsoft.com/en-us/office/insert-a-section-break-eef20fd8-e38c-4ba6-a027-e503bdf8375c
//     tableOfContents?: IDocumentBody; // tableOfContents
//     customBlock?: ICustomBlock; // customBlock user-defined block through plug-in
// }

export interface IMargin {
    /** Top page margin in 96-DPI layout pixels. */
    marginTop?: number;
    /** Bottom page margin in 96-DPI layout pixels. */
    marginBottom?: number;
    /** Right page margin in 96-DPI layout pixels. */
    marginRight?: number;
    /** Left page margin in 96-DPI layout pixels. */
    marginLeft?: number;
}

export interface ITableOfContent {}

export interface IHyperlink {
    url?: string;
    bookmarkId?: string; // bookmarkId
    headingId?: string; // headingId
    /** Use authored text formatting instead of the default link color and underline. */
    textStyleMode?: 'link' | 'text';
    /** Navigation supplied by the enclosing reference field's hyperlink switch. */
    referenceFieldLink?: boolean;
}

/**
 * A ParagraphElement that represents a run of text that all has the same styling.
 */
export interface ITextRun {
    // ct?: string; // content
    // len: number;
    /** Inclusive character index of the first styled character. */
    st: number;
    /** Exclusive character boundary after the last styled character. */
    ed: number;
    sId?: string; // styleID
    ts?: ITextStyle; // textStyle
    // tab?: BooleanNumber; // if tab，default is false
}

/**
 * Block element, link like, disabled to self nested
 */
export interface ICustomRange<T extends Record<string, any> = Record<string, any>> {
    /** Inclusive index of the first character covered by this annotation. */
    startIndex: number;
    /** Inclusive index of the last character covered by this annotation. */
    endIndex: number;
    rangeId: string;
    rangeType: CustomRangeType | number;
    /**
     * display as a whole-entity
     */
    wholeEntity?: boolean;
    /**
     * properties of custom range,
     * for example, hyperlink: `{ url: string }`
     */
    properties?: T;
}

export type IHyperLinkCustomRange = ICustomRange<IHyperlink>;

export enum SpecialCharacterKind {
    NON_BREAKING_HYPHEN = 'nonBreakingHyphen',
    OPTIONAL_HYPHEN = 'optionalHyphen',
    EM_SPACE = 'emSpace',
    EN_SPACE = 'enSpace',
}

/** A single editable character atom, distinct from an ordinary Unicode text character. */
export interface ISpecialCharacterCustomRange extends ICustomRange<{ kind: SpecialCharacterKind }> {
    rangeType: CustomRangeType.CUSTOM;
    wholeEntity: true;
    properties: { kind: SpecialCharacterKind };
}

/** Legacy Word form field settings. Macro names are retained as data, never executed by the SDK. */
export interface IFormFieldData {
    name?: string;
    enabled?: BooleanNumber;
    calcOnExit?: BooleanNumber;
    entryMacro?: string;
    exitMacro?: string;
    helpText?: { type?: 'text' | 'autoText'; value?: string };
    statusText?: { type?: 'text' | 'autoText'; value?: string };
    tabIndex?: number;
    textInput?: { type?: string; default?: string; maxLength?: number; format?: string };
    checkBox?: { size?: number; sizeAuto?: BooleanNumber; default?: BooleanNumber; checked?: BooleanNumber };
    ddList?: { default?: number; result?: number; entries?: string[] };
}

export interface IFieldRangeProperties {
    /** Field instruction text; nested field structure is retained in instructionParts. */
    instruction: string;
    /** Editable character styles at UTF-16 offsets within instruction, separate from the visible result. */
    instructionTextRuns?: ITextRun[];
    /** Text and nested fields occurring inside the instruction, separate from its visible result. */
    instructionParts?: Array<string | {
        instruction: string;
        cachedResult?: string;
        dirty?: BooleanNumber;
        locked?: BooleanNumber;
        instructionTextRuns?: ITextRun[];
        instructionParts?: IFieldRangeProperties['instructionParts'];
    }>;
    /** Upper-case first token of `instruction`, used only for field dispatch. */
    fieldType: string;
    sourceKind?: 'complex' | 'simple';
    dirty?: BooleanNumber;
    locked?: BooleanNumber;
    formData?: IFormFieldData;
    cachedResult?: string;
}

/** A field range includes its CUSTOM_RANGE_START/END sentinels and may contain nested fields. */
export type IFieldCustomRange = ICustomRange<IFieldRangeProperties> & {
    rangeType: CustomRangeType.FIELD;
    wholeEntity?: false;
};

export type SdtKind =
    | 'richText'
    | 'text'
    | 'checkbox'
    | 'date'
    | 'dropDownList'
    | 'comboBox'
    | 'picture'
    | 'group'
    | 'repeatingSection'
    | 'repeatingSectionItem'
    | 'docPartObj';

export type SdtLock = 'unlocked' | 'sdtLocked' | 'contentLocked' | 'sdtContentLocked';
export type SdtPlacement = 'inline' | 'block' | 'table' | 'row' | 'cell' | 'header' | 'footer';

export interface ISdtListItem {
    displayText?: string;
    value: string;
}

export interface ISdtRangeProperties {
    kind: SdtKind;
    placement: SdtPlacement;
    alias?: string;
    tag?: string;
    ooxmlId?: string;
    lock?: SdtLock;
    appearance?: string;
    color?: string;
    showingPlaceholder?: boolean;
    temporary?: boolean;
    placeholder?: string;
    /** Imported OOXML placeholder reference and its original display text; not user-facing configuration. */
    placeholderDocPart?: { name?: string; text?: string };
    checkbox?: {
        checked: boolean;
        checkedState?: { value?: string; font?: string };
        uncheckedState?: { value?: string; font?: string };
    };
    text?: {
        /** Whether a plain-text content control accepts paragraph breaks. */
        multiLine?: boolean;
    };
    date?: {
        fullDate?: string;
        format?: string;
        locale?: string;
        calendar?: string;
        storage?: string;
    };
    listItems?: ISdtListItem[];
    repeatingSection?: {
        sectionTitle?: string;
        doNotAllowInsertDelete?: boolean;
    };
    docPart?: {
        gallery?: string;
        category?: string;
        unique?: boolean;
    };
    dataBinding?: {
        prefixMappings?: string;
        xpath?: string;
        storeItemID?: string;
        /** Visible result captured during import, used to detect direct text edits. */
        cachedResult?: string;
        /** Set after a content-control interaction so export updates the bound custom XML node. */
        dirty?: boolean;
    };
    /** Original property XML retained for lossless OOXML round-trip. */
    rawSdtPr?: string;
    /** Original end-run properties retained for lossless OOXML round-trip. */
    rawSdtEndPr?: string;
}

/** A Word structured document tag. SDTs may nest and span structural table tokens. */
export type ISdtCustomRange = ICustomRange<ISdtRangeProperties> & {
    rangeType: CustomRangeType.SDT;
    wholeEntity?: false;
    properties: ISdtRangeProperties;
};

export type IMentionCustomRange = ICustomRange<IMention>;

export enum DocumentBlockRangeType {
    CALLOUT = 'callout',
    QUOTE = 'quote',
    CODE = 'code',
}

export interface IDocumentBlockRange {
    /** Inclusive index that must point at a `BLOCK_START` sentinel. */
    startIndex: number;
    /** Inclusive index that must point at the matching `BLOCK_END` sentinel. */
    endIndex: number;
    blockId: string;
    blockType: DocumentBlockRangeType;
    /** Plugin defaults carried with a proposed whole-block insertion and its undo fragment. */
    initialConfig?: Record<string, string | number | boolean>;
}

export enum CustomRangeType {
    HYPERLINK,
    FIELD, // 17.16 Fields and Hyperlinks
    SDT, // 17.5.2 Structured Document Tags
    BOOKMARK,
    COMMENT,
    CUSTOM,
    MENTION,
    UNI_FORMULA,
    FOOTNOTE,
    ENDNOTE,

    DELTED = 9999,
}

export enum DocxBreakType {
    COLUMN = 'column',
    TEXT_WRAPPING = 'textWrapping',
}

/**
 * Custom Block
 */
export interface ICustomBlock {
    /** Index that must point at exactly one `CUSTOM_BLOCK` sentinel. */
    startIndex: number;
    blockType?: BlockType;
    // A unique ID associated with a custom block.
    blockId: string;
    /** A note reference in the body, or the matching number/rule inside a note story. */
    noteType?: 'footnote' | 'endnote' | 'separator' | 'continuationSeparator';
    noteId?: string;

    /** Original DOCX run XML retained by the exchange layer for lossless round-trip. */
    docxRawXml?: string;

    /** Original DOCX text style retained by the exchange layer for lossless round-trip. */
    docxExportTs?: ITextStyle;
}

export interface IDocxRawBlock {
    startIndex: number;
    xml: string;
}

export interface IDocxExportExcludedRange {
    start: number;
    end: number;
}

export enum CustomDecorationType {
    COMMENT,
    DELETED = 9999,
}

export interface ICustomDecoration {
    /** Inclusive index of the first decorated character. */
    startIndex: number;
    /** Inclusive index of the last decorated character. */
    endIndex: number;
    id: string;
    type: CustomDecorationType;
}

/**
 * Type of block
 */
export enum BlockType {
    DRAWING,
    CUSTOM,
    /** A Word annotation information mark occupying one position in the main document story. */
    ANNOTATION_REFERENCE,
}

export interface IHeaderAndFooterBase {
    defaultHeaderId?: string; // defaultHeaderId or the odd page header id
    defaultFooterId?: string; // defaultFooterId or the odd page footer id
    evenPageHeaderId?: string; // evenPageHeaderId
    evenPageFooterId?: string; // evenPageFooterId
    firstPageHeaderId?: string; // firstPageHeaderId
    firstPageFooterId?: string; // firstPageFooterId
    useFirstPageHeaderFooter?: BooleanNumber; // useFirstPageHeaderFooter
    evenAndOddHeaders?: BooleanNumber; // useEvenPageHeaderFooter,
}

export enum DocumentFlavor {
    UNSPECIFIED,
    TRADITIONAL,
    MODERN,
    /** DrawingML text semantics for host-prepared shape and slide text models. */
    DRAWINGML,
}

/** Page border geometry is expressed in 96-DPI layout pixels. */
export interface IPageBorder {
    /** Word line/art border style name; separate from table dash patterns. */
    style?: string;
    width?: number;
    padding?: number;
    color?: IColorStyle;
}

export interface IPageBorders {
    offsetFrom?: 'page' | 'text';
    display?: 'allPages' | 'firstPage' | 'notFirstPage';
    zOrder?: 'front' | 'back';
    top?: IPageBorder;
    left?: IPageBorder;
    bottom?: IPageBorder;
    right?: IPageBorder;
}

/** Basics properties of doc style. */
export interface IDocStyleBase extends IMargin {
    pageBorders?: IPageBorders;
    pageNumberStart?: number; // pageNumberStart
    /** OOXML printed page-number format; omitted means decimal. */
    pageNumberFormat?: string;
    /** Page size in 96-DPI layout pixels. */
    pageSize?: ISize;

    pageOrient?: PageOrientType;

    documentFlavor?: DocumentFlavor;

    /** Distance from the page edge to the header, in 96-DPI layout pixels. */
    marginHeader?: number;
    /** Distance from the page edge to the footer, in 96-DPI layout pixels. */
    marginFooter?: number;

    renderConfig?: IDocumentRenderConfig;
}

export interface IDocumentLayout {

    defaultTabStop?: number; // 17.15.1.25 defaultTabStop (Distance Between Automatic Tab Stops)   0.5 in  = 36pt，this value should be converted to the default font size when exporting
    characterSpacingControl?: characterSpacingControlType; // characterSpacingControl 17.18.7 ST_CharacterSpacing (Character-Level Whitespace Compression Settings)，default compressPunctuation
    /** Use the legacy East Asian Word layout rules stored as OOXML `useFELayout`. */
    useFELayout?: BooleanNumber;
    /** OOXML `splitPgBreakAndParaMark`: move a trailing paragraph mark after a manual page break. */
    splitPageBreakAndParagraphMark?: BooleanNumber;
    /** Preserve the OOXML half/full-width space compatibility switch. */
    balanceSingleByteDoubleByteWidth?: BooleanNumber;
    /** Align automatic line height inside tables to the active document line grid. */
    adjustLineHeightInTable?: BooleanNumber;
    paragraphLineGapDefault?: number; // paragraphLineGapDefault default line spacing
    spaceWidthEastAsian?: BooleanNumber; // add space between east asian and English

    autoHyphenation?: BooleanNumber; // 17.15.1.10 autoHyphenation (Automatically Hyphenate Document Contents When Displayed)
    consecutiveHyphenLimit?: number; // 17.15.1.22 consecutiveHyphenLimit (Maximum Number of Consecutively Hyphenated Lines)
    doNotHyphenateCaps?: BooleanNumber; // 17.15.1.37 doNotHyphenateCaps (Do Not Hyphenate Words in ALL CAPITAL LETTERS)
    hyphenationZone?: number; // 17.15.1.53 hyphenationZone (Hyphenation Zone)
}

export enum GridType {
    // open xml $17.18.14 ST_DocGrid (Document Grid Types)
    DEFAULT,
    LINES,
    LINES_AND_CHARS,
    SNAP_TO_CHARS,
}

export interface IDocumentStyle extends IDocStyleBase, IDocumentLayout, IHeaderAndFooterBase {
    /** Imported Word on/off compatibility flags, keyed by their OOXML local names. */
    compatibilityFlags?: Record<string, BooleanNumber>;
    /** Imported OOXML compatSetting values, including the Word compatibilityMode. */
    compatibilitySettings?: Record<string, string>;
    textStyle?: ITextStyle; // default style for text
    /** Theme group used only when no document, named-style or direct font family is declared. */
    defaultFontTheme?: 'major' | 'minor';
    /** Editable Latin theme families; omitted entries inherit the application's Office theme. */
    latinFontScheme?: { major?: string; minor?: string };
    /** Document-declared alternate families, tried only after the authored font is unavailable. */
    fontFamilyFallbacks?: Record<string, string>;
    /** Document-declared font classifications used when an authored font lacks a glyph. */
    fontFamilyClasses?: Record<string, 'auto' | 'decorative' | 'modern' | 'roman' | 'script' | 'swiss'>;
    /** Editable East Asian major/minor theme fonts and language-specific script mappings. */
    eastAsiaFontScheme?: {
        major: { fontFamily?: string; scriptFonts?: Record<string, string> };
        minor: { fontFamily?: string; scriptFonts?: Record<string, string> };
        language?: string;
    };
    defaultParagraphStyle?: IDocumentDefaultParagraphStyle; // default style inherited by paragraphs
    /** Named paragraph style inherited when a paragraph has no explicit style reference. */
    defaultParagraphStyleId?: string;
    /** Named table style inherited when a table has no explicit style reference. */
    defaultTableStyleId?: string;
    background?: IDocumentBackground; // Page background image.
}

export interface IDocumentBackground {
    source?: string;
    sourceType?: ImageSourceType;
}

/**
 * the alignment mode is returned with respect to the offset of the sheet cell,
 * because the document needs to render the layout for cells and
 * support alignment across multiple cells (e.g., horizontal alignment of long text in overflow mode).
 * The alignment mode of the document itself cannot meet this requirement,
 * so an additional renderConfig needs to be added during the rendering of the document component.
 * This means that there are two coexisting alignment modes.
 * In certain cases, such as in an editor, conflicts may arise,
 * requiring only one alignment mode to be retained.
 * By removing the relevant configurations in renderConfig,
 * the alignment mode of the sheet cell can be modified.
 * The alternative alignment mode is applied to paragraphs within the document.
 */
export interface IDocumentRenderConfig {
    // The following are the attributes used for secondary processing of skeleton, generally not related to word
    verticalAlign?: VerticalAlign; // VerticalAlignment, only valid for pages, word does not have this arrangement, used for secondary calculation
    centerAngle?: number; // Page text rotate, only valid for pages, word does not have this arrangement, it is used for secondary calculation
    vertexAngle?: number; // Page text rotate, only valid for pages, word does not have this arrangement, it is used for secondary calculation
    horizontalAlign?: HorizontalAlign; // HorizontalAlignment, only valid for pages, word does not have this arrangement, used for secondary calculations
    isRotateNonEastAsian?: BooleanNumber; // Word is not rotate non-eastAsian
    background?: IColorStyle; // background
    wrapStrategy?: WrapStrategy; // wrap to the next line, for sheet cell
    cellValueType?: CellValueType; // sheet cell type, In a spreadsheet cell, without any alignment settings applied, text should be left-aligned, numbers should be right-aligned, and Boolean values should be center-aligned.
    isRenderStyle?: BooleanNumber; // Whether to render the style(textRuns), used in formula bar editor. the default value is TRUE.
    zeroWidthParagraphBreak?: BooleanNumber; // Override paragraph-mark width; DrawingML defaults to zero without custom glyph metrics.
    shapeTextOpticalVerticalAlign?: BooleanNumber; // Align shape text by visible glyph bounds instead of the font line box.
    lineWrapTolerance?: number; // Allowed line-width overflow in layout pixels; 0 enforces the content-box boundary.
}

export interface ISectionBreakBase {
    noteProperties?: INoteProperties;
    /** Defer section-end notes to the next section that does not suppress them. */
    suppressEndnotes?: boolean;
    // docGrid (Document Grid), open xml $17.6.5
    charSpace?: number; // charSpace
    linePitch?: number; // linePitch
    gridType?: GridType; // gridType

    columnProperties?: ISectionColumnProperties[]; // columnProperties 17.6.4 cols (Column Definitions)
    columnSeparatorType?: ColumnSeparatorType; // ColumnSeparatorType
    contentDirection?: TextDirection; // contentDirection
    sectionType?: SectionType; // sectionType 17.6.22 type (Section Type)
    // deprecated: The attribute does not exist in Word and should be deprecated.
    sectionTypeNext?: SectionType; // sectionType
    textDirection?: TextDirectionType; // textDirection
}

/**
 * Properties of section break
 */
export interface ISectionBreak extends IDocStyleBase, ISectionBreakBase, IHeaderAndFooterBase {
    /** Source Word left margin before adding the binding gutter, in layout pixels. */
    docxMarginLeft?: number;
    docxGutter?: number;
    /** Stable identity of the section-break metadata entry. */
    sectionId: string;
    startIndex: number;
}

/**
 * Represents how the start of the current section is positioned relative to the previous section.
 */
export enum SectionType {
    SECTION_TYPE_UNSPECIFIED, // The section type is unspecified.
    CONTINUOUS, // The section starts immediately after the last paragraph of the previous section.
    NEXT_COLUMN, // The section starts in the next column, or on the next page when no column remains.
    NEXT_PAGE, // The section starts on the next page.
    EVEN_PAGE, // The section starts on the next even-numbered page.
    ODD_PAGE, // The section starts on the next odd-numbered page.
}

/**
 * The style of column separators between columns.
 */
export enum ColumnSeparatorType {
    COLUMN_SEPARATOR_STYLE_UNSPECIFIED, // An unspecified column separator style.
    NONE, // No column separator lines between columns.
    BETWEEN_EACH_COLUMN, // Renders a column separator line between each column.
}

/**
 * Direction of text
 */
export enum TextDirectionType {
    NORMAL, // Horizontal
    TBRL, // Vertical
    LRTBV, // Rotate Asian characters 270°
}

/**
 * Properties of section column
 */
export interface ISectionColumnProperties {
    /** Column width in 96-DPI layout pixels. */
    width: number;
    /** Trailing space after the column in 96-DPI layout pixels. */
    paddingEnd: number;
}

export interface IParagraph {
    // elements: IElement[]; // elements
    startIndex: number;
    paragraphId: string;
    /** Collapse the following heading section in modern documents; content remains in the snapshot. */
    headingCollapsed?: boolean;
    /** Optional stable named-style reference. Direct paragraph style has higher precedence. */
    styleId?: string;
    paragraphStyle?: IParagraphStyle; // paragraphStyle
    /**
     * Direct numbering overrides. Omitted properties inherit from the named style and null disables numbering.
     * Use `resolveDocumentParagraphBullet(document, paragraph)` to read the effective list and nesting level.
     */
    bullet?: Partial<IBullet> | null;
    /** Imported resolved numbering, used to distinguish later edits from unchanged inheritance. */
    sourceBullet?: IBullet | null;
    /** Imported direct numbering. Absent inherits from the style; null explicitly disables numbering. */
    directBullet?: IBullet | null;
    // dIds?: string[]; // drawingIds drawingId
}

// export interface IElementsOrder {
//     elementId: string; // elementId
//     paragraphElementType: ParagraphElementType; // paragraphElementType
// }

// /**
//  * Properties of paragraph
//  */
// export interface IElement {
//     eId: string; // elementId
//     st: number; // startIndex
//     ed: number; // endIndex
//     et: ParagraphElementType; // ParagraphElementType
//     // Union field content can be only one of the following:
//     tr?: ITextRun; // textRun
//     // dr?: IDrawing; // inlineDrawing https://developers.google.com/docs/api/reference/rest/v1/documents#InlineObjectElement
//     // https://developers.google.com/docs/api/reference/rest/v1/documents#AutoText
//     autoText?: {}; // autoText
//     pageBreak?: {}; // pageBreak
//     columnBreak?: {}; // columnBreak
//     footnoteReference?: {}; // footnoteReference
//     horizontalRule?: {}; // horizontalRule
//     equation?: {}; // equation
//     person?: {}; // person
//     richLink?: {}; // richLink
//     custom?: ICustomElement; // custom element
// }

// export interface ICustomElement {
//     size: ISize;
// }

// /**
//  * Types of paragraph element
//  */
export enum ParagraphElementType {
    TEXT_RUN,
    AUTO_TEXT,
    PAGE_BREAK,
    COLUMN_BREAK,
    FOOT_NOTE_REFERENCE,
    HORIZONTAL_RULE,
    EQUATION,
    DRAWING,
    PERSON,
    RICH_LINK,
}

/**
 * Properties of list
 */
export interface IBullet {
    listType: string; // listType orderList or bulletList etc.
    listId: string; // listId
    nestingLevel: number; // nestingLevel
    startNumber?: number; // zero-based start number for a restarted ordered-list sequence
    image?: {
        source: string;
    }; // Image used as the list marker.
    textStyle?: ITextStyle; // textStyle
}

/**
 * Properties of Drawing
 * 20.4.2.8 inline (Inline DrawingML Object)
 * 20.4.2.15 wrapNone (No Text Wrapping)
 * 20.4.2.16 wrapPolygon (Wrapping Polygon)
 * 20.4.2.17 wrapSquare (Square Wrapping)
 * 20.4.2.18 wrapThrough (Through Wrapping)
 * 20.4.2.19 wrapTight (Tight Wrapping)
 * 20.4.2.20 wrapTopAndBottom (Top and Bottom Wrapping)
 */
export interface IDocDrawingBase extends IDrawingParam {
    drawingId: string;
    /** Editable text inside the drawing, with its own offsets and revision records. */
    textBox?: { body: IDocumentBody };

    title?: string;

    description?: string;

    // embeddedObjectBorder?: IDocsBorder;

    docTransform: IDocDrawingPosition;

    layoutType: PositionedObjectLayoutType;

    behindDoc?: BooleanNumber; // wrapNone
    /** Keeps the anchor constrained to its containing table cell when enabled. */
    layoutInCell?: BooleanNumber;
    /** Allows this floating object to overlap other floating objects. */
    allowOverlap?: BooleanNumber;
    /** WordprocessingML stacking order for anchored objects. */
    relativeHeight?: number;
    start?: number[]; // wrapPolygon
    lineTo?: number[][]; // wrapPolygon
    wrapText?: WrapTextType; // wrapSquare | wrapThrough | wrapTight
    distL?: number; // wrapSquare | wrapThrough | wrapTight
    distR?: number; // wrapSquare | wrapThrough | wrapTight
    distT?: number; // wrapSquare | wrapTopAndBottom
    distB?: number; // wrapSquare | wrapTopAndBottom
    /** Effect bounds outside the drawing box, in layout pixels (OOXML wp:effectExtent). */
    effectExtent?: { left?: number; top?: number; right?: number; bottom?: number };
    /** Picture-local DrawingML size / layout size; retained on resize without changing the layout box. */
    drawingMLSizeScale?: { width: number; height: number };
}

/**
 * Types of wrap text
 */
export enum WrapTextType {
    BOTH_SIDES,
    LEFT,
    RIGHT,
    LARGEST,
}

/**
 * Controls how a positioned object participates in document text layout.
 *
 * `WRAP_NONE` does not by itself determine whether the object is in front of or behind text. Drawing data uses
 * `behindDoc` for that stacking choice.
 */
export enum PositionedObjectLayoutType {
    /** Places the object in the text flow like a character and lets it affect the containing line's metrics. */
    INLINE,
    /** Floats the object without reflowing text. The object and text can overlap. */
    WRAP_NONE,
    /** Floats the object and wraps text around the custom polygon defined by its wrap path. */
    WRAP_POLYGON,
    /** Floats the object and wraps text around its rectangular bounds. */
    WRAP_SQUARE,
    /** Floats the object and allows text to flow through eligible open regions in its wrap contour. */
    WRAP_THROUGH,
    /** Floats the object and wraps text closely around its contour instead of its rectangular bounds. */
    WRAP_TIGHT,
    /** Floats the object in a horizontal band, leaving text only above and below it. */
    WRAP_TOP_AND_BOTTOM,
}

/**
 * Properties of a draw object
 */
export interface IDocDrawingPosition {
    size: ISize;
    positionH: IObjectPositionH;
    positionV: IObjectPositionV;
    angle: number;
    /** Horizontal flip persisted with the document drawing transform. */
    flipX?: boolean;
    /** Vertical flip persisted with the document drawing transform. */
    flipY?: boolean;
}

/**
 * Properties of text style
 */
export type DocTextFillType = 'none' | 'solid' | 'gradient' | 'picture';

export type DocTextFillGradientType = 'linear' | 'radial' | 'angular' | 'diamond';

export type DocTextFillPictureMode = 'stretch' | 'tile';

export interface IDocTextFillGradientStop {
    /**
     * Offset in percent. Values in the 0-1 range are also accepted by renderers
     * for compatibility and normalized to percent.
     */
    offset: number;
    color: string;
    opacity?: number;
}

export interface IDocTextFill {
    /**
     * Hidden renderer-level text fill. Normal document UI does not expose it,
     * but rich-text renderers honor it when present on a run style.
     */
    type: DocTextFillType;
    color?: string;
    opacity?: number;
    gradient?: {
        type?: DocTextFillGradientType;
        angle?: number;
        stops?: IDocTextFillGradientStop[];
    };
    picture?: {
        source?: string;
        sourceType?: ImageSourceType;
        opacity?: number;
        mode?: DocTextFillPictureMode;
        scaleX?: number;
        scaleY?: number;
        offsetX?: number;
        offsetY?: number;
    };
}

export interface IDocTextOutline {
    color?: string;
    width?: number;
}

export interface IDocTextColor extends IColorStyle {
    /** Key in the document's DOC_WORD_STYLES_PLUGIN textColors. An absent or unmatched binding uses rgb. */
    themeRef?: string;
}

export interface ITextStyle extends IStyleBase {
    /** Word highlight palette token retained alongside the editable background color. */
    highlightColor?: string;
    /** Authored Word shading fill, which may be covered by highlighting. */
    shadingFill?: string;
    /** Apply complex-script formatting to the entire run (OOXML cs). Absent inherits. */
    complexScript?: boolean;
    /** Right-to-left run formatting (OOXML rtl). Absent inherits. */
    rtl?: BooleanNumber;
    /** Independent bold and italic settings for complex-script text. Absent inherits. */
    complexScriptBold?: boolean;
    complexScriptItalic?: boolean;
    cl?: Nullable<IDocTextColor>;
    /** Retain text in the document without painting it or reserving layout space (OOXML vanish). Absent inherits. */
    hidden?: boolean;
    /** Word font-type hint for characters shared by Latin, East Asian and complex scripts. */
    fontHint?: 'default' | 'eastAsia' | 'cs';
    /** East Asian theme binding; null explicitly selects the authored font family instead. */
    eastAsiaFontTheme?: 'major' | 'minor' | null;
    /** Alignment tab anchored to the page margins or paragraph indents. Applies only to a tab character. */
    positionedTab?: { alignment: TabStopAlignment; relativeTo: 'margin' | 'indent'; leader?: TabStopLeader };
    /** Original font-specific OOXML symbol; only applies to the matching character. */
    symbol?: { font: string; code: number };
    /** Authored text language (BCP 47), used by language-sensitive text layout. Absent inherits. */
    lang?: string;
    /** Alternate language from the authored text properties (BCP 47). Absent inherits. */
    altLang?: string;
    /** Language for complex-script text (BCP 47), independent of its writing direction. Absent inherits. */
    bidiLang?: string;
    /** Minimum font size for pair kerning, in the same units as fs. Zero disables it; absent inherits. */
    kerning?: number;
    /** Display capital letters without changing the source text. Absent inherits. */
    caps?: boolean;
    /** Display lowercase letters as smaller capitals without changing source text. Absent inherits. */
    smallCaps?: boolean;
    /** Exclude the run from spelling and grammar checks. Absent inherits the style setting. */
    noProof?: boolean;

    // bo?: BaselineOffset; // BaselineOffset, sup, sub
    sc?: number; // character spacing in points
    pos?: number; // position
    sa?: number; // Horizontal character scale in percent; omitted means 100.
    textFill?: IDocTextFill;
    textOutline?: IDocTextOutline;
    /**
     * DrawingML-style glow around the rendered glyphs.
     *
     * This is primarily intended for embedded rich text such as Shape text. A standalone document product may
     * preserve and render the value without exposing dedicated authoring controls.
     */
    glow?: IGlowEffect;
    /**
     * DrawingML-style outer shadow around the rendered glyphs.
     *
     * This is primarily intended for embedded rich text such as Shape text. A standalone document product may
     * preserve and render the value without exposing dedicated authoring controls.
     */
    outerShadow?: IShadowEffect;
}

export interface IIndentStart {
    indentFirstLine?: INumberUnit; // indentFirstLine，17.3.1.12 ind (Paragraph Indentation)
    hanging?: INumberUnit; // hanging，offset of first word except first line
    indentStart?: INumberUnit; // indentStart
    tabStops?: ITabStop[]; // tabStops
    indentEnd?: INumberUnit; // indentEnd
}

/**
 * Vertical alignment of text runs inside a paragraph line box.
 * This is the normalized form of DrawingML `fontAlgn`.
 */
export type ParagraphFontAlign = 'auto' | 'top' | 'center' | 'baseline' | 'bottom';

/**
 * Properties of paragraph style
 */
export interface IParagraphStyle extends IParagraphProperties {
    // Not achieved, aligned with Excel's standards.
    textStyle?: ITextStyle; // paragraph textStyle
    /** Formatting of the paragraph terminator only, not inherited by body text. */
    paragraphMarkTextStyle?: ITextStyle;
    /** Named character style of the paragraph terminator, below its direct formatting. */
    paragraphMarkStyleId?: string;
}

/**
 * Paragraph properties that may be inherited from the document defaults.
 * Paragraph identity and named/text styles have their own inheritance mechanisms.
 */
export type IDocumentDefaultParagraphStyle = Omit<IParagraphStyle, 'headingId' | 'namedStyleType' | 'outlineLevel' | 'textStyle' | 'paragraphMarkTextStyle' | 'paragraphMarkStyleId'>;

export interface IParagraphProperties extends IIndentStart {
    headingId?: string; // headingId
    namedStyleType?: NamedStyleType; // namedStyleType
    /** Zero-based OOXML outline level used by TOC generation; 9 denotes body text. */
    outlineLevel?: number;
    defaultTabStop?: number; // Distance between automatic tab stops for this paragraph.
    /** Whether East Asian kinsoku line-breaking rules apply to this paragraph. */
    eastAsianLineBreak?: BooleanNumber;
    /** Whether punctuation may hang outside the paragraph text bounds. */
    hangingPunctuation?: BooleanNumber;
    /** Whether full-width punctuation at a line start may be compressed (OOXML topLinePunct). */
    topLinePunct?: BooleanNumber;
    fontAlign?: ParagraphFontAlign;
    horizontalAlign?: HorizontalAlign; // Horizontal alignment
    lineSpacing?: number; // lineSpacing 17.3.1.33 spacing (Spacing Between Lines and Above/Below Paragraph)
    direction?: TextDirection; // direction
    spacingRule?: SpacingRule; // SpacingRule
    snapToGrid?: BooleanNumber; // snapToGrid 17.3.2.34 snapToGrid (Use Document Grid Settings For Inter-Character Spacing)
    spaceAbove?: INumberUnit; // spaceAbove before beforeLines (Spacing Above Paragraph)
    spaceBelow?: INumberUnit; // spaceBelow after afterLines (Spacing Below Paragraph)
    /** Whether the layout engine should derive paragraph-before spacing from the active compatibility policy. */
    beforeAutoSpacing?: BooleanNumber;
    /** Whether the layout engine should derive paragraph-after spacing from the active compatibility policy. */
    afterAutoSpacing?: BooleanNumber;
    /** Suppresses spacing between consecutive paragraphs that share the same named style. */
    contextualSpacing?: BooleanNumber;
    borderBetween?: IParagraphBorder; // borderBetween
    borderTop?: IParagraphBorder; // borderTop
    borderBottom?: IParagraphBorder; // borderBottom
    borderLeft?: IParagraphBorder; // borderLeft
    borderRight?: IParagraphBorder; // borderRight
    /**
     * Keeps all measured lines of this paragraph on one physical page when they fit.
     *
     * `undefined` inherits, `TRUE` enables, and an explicit `FALSE` disables an
     * inherited value. An oversized paragraph still splits after starting on a
     * fresh page. This Word-compatible pagination rule is rendered only by
     * Traditional Docs.
     *
     * OOXML: 17.3.1.14 `keepLines`.
     */
    keepLines?: BooleanNumber;
    /**
     * Keeps this paragraph with the following paragraph when they fit together.
     *
     * Consecutive `TRUE` values form a bounded keep chain. Set the final
     * paragraph to `FALSE` when it must terminate an inherited or authored chain.
     * `undefined` inherits. This Word-compatible pagination rule is rendered only
     * by Traditional Docs.
     *
     * OOXML: 17.3.1.15 `keepNext`.
     */
    keepNext?: BooleanNumber;
    /**
     * Starts this paragraph on the next physical page unless it is already at a
     * page boundary.
     *
     * `undefined` inherits, `TRUE` enables, and an explicit `FALSE` disables an
     * inherited value. Use a Section Break instead when the following content
     * also needs different page geometry, columns, headers, or footers. This
     * Word-compatible pagination rule is rendered only by Traditional Docs.
     *
     * OOXML: 17.3.1.23 `pageBreakBefore`.
     */
    pageBreakBefore?: BooleanNumber;
    /** Allow words to split across lines. Absent inherits; DOCX w:wordWrap uses the inverse value. */
    wordWrap?: BooleanNumber;
    /**
     * Avoids leaving a single measured first or last line on a separate page
     * when the paragraph can be adjusted without violating stronger keep rules.
     *
     * `undefined` inherits, `TRUE` enables, and an explicit `FALSE` disables an
     * inherited value. This Word-compatible pagination rule is rendered only by
     * Traditional Docs.
     *
     * OOXML: 17.3.1.44 `widowControl`.
     */
    widowControl?: BooleanNumber;
    shading?: IShading; // shading
    suppressHyphenation?: BooleanNumber; // 17.3.1.34 suppressAutoHyphens (Suppress Hyphenation for Paragraph)
    /** Positioned Word frame metadata; legacy snapshots may contain only a presence flag. */
    paragraphFrame?: BooleanNumber | {
        horizontalSpace?: number;
        wrap?: string;
        verticalAnchor?: string;
        horizontalAnchor?: string;
        x?: string;
        y?: string;
        xAlign?: string;
        yAlign?: string;
    };
}

/**
 * Types of name style
 */
export enum NamedStyleType {
    NAMED_STYLE_TYPE_UNSPECIFIED, // The type of named style is unspecified.
    NORMAL_TEXT, // Normal text.
    TITLE, // Title.
    SUBTITLE, // Subtitle.
    HEADING_1, // Heading 1.
    HEADING_2, // Heading 2.
    HEADING_3, // Heading 3.
    HEADING_4, // Heading 4.
    HEADING_5, // Heading 5.
}

// export enum Alignment {
//     ALIGNMENT_UNSPECIFIED, //The paragraph alignment is inherited from the parent.
//     START, //The paragraph is aligned to the start of the line. Left-aligned for LTR text, right-aligned otherwise.
//     CENTER, // The paragraph is centered.
//     END, //The paragraph is aligned to the end of the line. Right-aligned for LTR text, left-aligned otherwise.
//     JUSTIFIED, // The paragraph is justified.
// }

export enum SpacingRule {
    // 17.18.48 ST_LineSpacingRule (Line Spacing Rule)

    /**
     * Specifies that the line spacing of the parent object shall be automatically determined by the size of its contents, with no predetermined minimum or maximum size.
     */
    AUTO,
    /**
     * Specifies that the height of the line shall be at least the value specified, but might be expanded to fit its content as needed.
     */
    AT_LEAST,
    /**
     * Specifies that the height of the line shall be exactly the value specified, regardless of the size of the contents of the contents.
     */
    EXACT,
}

/**
 * Properties of doc border
 */
export interface IDocsBorder {
    color: IColorStyle; // color
    width: number; // width
    dashStyle: DashStyleType; // dashStyle
}

/**
 * Properties of paragraph border
 */
export interface IParagraphBorder extends IDocsBorder {
    padding: number; // padding
    /** Word line border style; preserves compound strokes beyond the legacy dash pattern. */
    style?: string;
}

/**
 * The kinds of dashes with which linear geometry can be rendered.
 */
export enum DashStyleType {
    DASH_STYLE_UNSPECIFIED, // Unspecified dash style.
    SOLID, // Solid line. Corresponds to ECMA-376 ST_PresetLineDashVal value 'solid'. This is the default dash style.
    DOT, // Dotted line. Corresponds to ECMA-376 ST_PresetLineDashVal value 'dot'.
    DASH, // Dashed line. Corresponds to ECMA-376 ST_PresetLineDashVal value 'dash'.
}

/**
 * A tab stop within a paragraph.
 */
export interface ITabStop {
    offset: number; // offset
    alignment: TabStopAlignment; // alignment
    leader?: TabStopLeader; // leader drawn between the preceding text and this tab stop
    clear?: boolean; // removes an inherited stop at this position; not a layout stop
}

/**
 * The alignment of the tab stop.
 */
export enum TabStopAlignment {
    TAB_STOP_ALIGNMENT_UNSPECIFIED, // The tab stop alignment is unspecified.
    START, // The tab stop is aligned to the start of the line. This is the default.
    CENTER, // The tab stop is aligned to the center of the line.
    END, // The tab stop is aligned to the end of the line.
}

export enum TabStopLeader {
    TAB_STOP_LEADER_UNSPECIFIED,
    NONE,
    DOT,
    HYPHEN,
    UNDERSCORE,
    HEAVY,
    MIDDLE_DOT,
}

/**
 * Properties of shading
 */
export interface IShading {
    backgroundColor: IColorStyle; // backgroundColor
}

export interface IDistFromText {
    distT: number; // distance between top text and table.
    distB: number; // distance between bottom text and table.
    distL: number; // distance between left text and table.
    distR: number; // distance between right text and table.
}

export interface ITableAnchor {
    positionH: IObjectPositionH; // horizontal Anchor (Table Horizontal Anchor)
    positionV: IObjectPositionV;
}

export enum TableSizeType {
    UNSPECIFIED,
    SPECIFIED,
}
export interface IWidthInTableSize {
    type: TableSizeType;
    width: INumberUnit;
}

// 17.18.45 ST_JcTable (Table Alignment Type)
export enum TableAlignmentType {
    START,
    CENTER,
    END,
}

// 17.18.87 ST_TblLayoutType (Table Layout Type)
export enum TableLayoutType {
    AUTO_FIT,
    FIXED,
}

export enum TableTextWrapType {
    NONE,
    WRAP,
}

export interface ICustomTable {
    /** Inclusive index that must point at a `TABLE_START` sentinel. */
    startIndex: number;
    /** Exclusive boundary immediately after the matching `TABLE_END` sentinel. */
    endIndex: number;
    // A unique ID associated with a table.
    tableId: string;
}

export interface ICustomColumnGroup {
    /** Inclusive index that must point at a `COLUMN_GROUP_START` sentinel. */
    startIndex: number;
    /** Inclusive index that must point at the matching `COLUMN_GROUP_END` sentinel. */
    endIndex: number;
    // A unique ID associated with a column group.
    columnGroupId: string;
    columns?: IColumn[];
    gap?: INumberUnit;
    layout?: ColumnLayoutType;
    responsive?: ColumnResponsiveType;
    version?: number;
}

export enum ColumnLayoutType {
    FIXED = 'fixed',
    AUTO = 'auto',
}

export enum ColumnResponsiveType {
    STACK = 'stack',
    SHRINK = 'shrink',
}

export interface IColumnGroup {
    columnGroupId: string;
    columns: IColumn[];
    gap: INumberUnit;
    layout: ColumnLayoutType;
    responsive: ColumnResponsiveType;
    version?: number;
}

export interface IColumn {
    columnId: string;
    widthRatio: number;
    minWidth?: INumberUnit;
}

/**
 * Properties of table
 */
export interface ITable {
    /** Named table style in the document's styles collection. */
    styleId?: string;
    tableRows: ITableRow[]; // tableRows
    tableColumns: ITableColumn[]; // tableColumns
    align: TableAlignmentType; // 17.4.28 jc (Table Alignment)
    indent: INumberUnit; // left align only. leftIndent
    /** Imported pre-2013 Word text-to-frame indent correction for top-level tables. */
    legacyIndentAdjustment?: INumberUnit;
    textWrap: TableTextWrapType; // 17.4.57 tblpPr (Floating Table Positioning)
    position: ITableAnchor; // 17.4.57 tblpPr (Floating Table Positioning)
    dist: IDistFromText; // 17.4.57 tblpPr (Floating Table Positioning)
    size: IWidthInTableSize & {
        /** Grid associated with the original cell preferred widths before resizing a Word table. */
        sourceColumnWidths?: number[];
    };
    tableId: string;
    cellMargin?: ITableCellMargin; // cellMargin
    /** Default distance between cell edges, outside the table text margins. */
    cellSpacing?: INumberUnit;
    /** Default table edges; explicit cell borders override these values. */
    borderDefaults?: ITableBorderDefaults;
    layout?: TableLayoutType; // 17.4.52 tblLayout (Table Layout)
    overlap?: BooleanNumber; // 17.4.56 tblOverlap (Floating Table Allows Other Tables to Overlap)
    description?: string; // 17.4.46 tblDescription (Table Description)
}

// Specifies the meaning of the height specified for this table row
// The meaning of the value of the val attribute is defined based on the value of the hRule
// attribute for this table row as follows:
//  If the value of hRule is auto, then the table row's height should be automatically
// determined based on the height of its contents. The h value is ignored.
//  If the value of hRule is atLeast, then the table row's height should be at least
// the value the h attribute.
//  If the value of hRule is exact, then the table row's height should be exactly the
// value of the h attribute.
export enum TableRowHeightRule {
    AUTO,
    AT_LEAST,
    EXACT,
}

export interface ITableColumn { // Merge/split columns, HTML merge cells
    size: IWidthInTableSize;
}

export interface ITableRowSize {
    val: INumberUnit;
    hRule: TableRowHeightRule;
}

/**
 * Properties of row of table
 */
export interface ITableRow {
    /** Preferred width of the table for this row (Word tblPrEx/tblW). */
    preferredTableWidth?: IWidthInTableSize;
    /** Row cell spacing inside the table text margins; overrides table defaults. */
    cellSpacing?: INumberUnit;
    /** Row-specific table default spacing outside the text margins (OOXML tblPrEx). */
    defaultCellSpacing?: INumberUnit;
    /** Authored row-level default margins (OOXML tblPrEx); imported cells contain resolved margins. */
    cellMargin?: ITableCellMargin;
    /** Row-specific table edges; imported cells also contain their resolved borders. */
    borderDefaults?: ITableBorderDefaults;
    /**
     * Rows do not persist stream offsets. Their ordinal position must match the
     * corresponding `TABLE_ROW_START`/`TABLE_ROW_END` pair in `dataStream`.
     */
    tableCells: ITableCell[]; // tableCells
    /** Number of table-grid columns omitted before the first cell in this row. */
    gridBefore?: number;
    /** Number of table-grid columns omitted after the last cell in this row. */
    gridAfter?: number;
    /** Preferred width of the omitted leading grid columns (OOXML wBefore). */
    widthBefore?: IWidthInTableSize;
    /** Preferred width of the omitted trailing grid columns (OOXML wAfter). */
    widthAfter?: IWidthInTableSize;
    // If omitted, then the table row shall automatically resize its height to the height required by its contents
    // (the equivalent of an hRule value of auto)
    trHeight: ITableRowSize; // 17.4.80 trHeight (Table Row Height)
    cantSplit?: BooleanNumber; // allowBreakAcrossPages, the default is true.
    isFirstRow?: BooleanNumber; // isFirstRow.
    repeatHeaderRow?: BooleanNumber; // Show header row in different pages. only for the first row.
}

/**
 * Properties of table cell
 */
export interface ITableCell {
    /**
     * Cells do not persist stream offsets. Their ordinal position must match the
     * corresponding `TABLE_CELL_START`/`TABLE_CELL_END` pair in the row stream.
     */
    margin?: ITableCellMargin; // margin
    rowSpan?: number; // rowSpan
    columnSpan?: number; // columnSpan
    backgroundColor?: IColorStyle; // backgroundColor
    borderLeft?: ITableCellBorder; // borderLeft
    borderRight?: ITableCellBorder; // borderRight
    borderTop?: ITableCellBorder; // borderTop
    borderBottom?: ITableCellBorder; // borderBottom
    size?: IWidthInTableSize; // size
    /** Original OOXML cell-width unit; retained for percentage-width conversion and export. */
    tcWidthType?: 'auto' | 'dxa' | 'nil' | 'pct';
    /** Imported cell preference, used to preserve a subsequent explicit cell-width edit. */
    sourceCellWidth?: { value: number; type: NonNullable<ITableCell['tcWidthType']> };
    tcFitText?: BooleanNumber; // 17.4.67 tcFitText (Fit Text Within Cell)
    /** Exclude the cell's final paragraph mark from content height (OOXML w:hideMark). */
    tcHideMark?: BooleanNumber;
    /** OOXML table-cell writing direction; independent of paragraph bidirectional ordering. */
    textDirection?: 'lrTb' | 'tbRl' | 'btLr' | 'lrTbV' | 'tbRlV' | 'tbLrV';
    // hAlign: use paragraph align to instead.
    vAlign?: VerticalAlignmentType; // 17.4.83 vAlign (Table Cell Vertical Alignment)
}

export interface ITableCellMargin {
    start: INumberUnit; // start
    end: INumberUnit; // end
    top: INumberUnit; // top
    bottom: INumberUnit; // bottom
}

/**
 * Properties of cell border
 */
export interface ITableBorderDefaults {
    top?: ITableCellBorder;
    left?: ITableCellBorder;
    bottom?: ITableCellBorder;
    right?: ITableCellBorder;
    insideHorizontal?: ITableCellBorder;
    insideVertical?: ITableCellBorder;
}

export interface ITableCellBorder {
    color: IColorStyle; // color
    width?: INumberUnit; // width
    dashStyle?: DashStyleType; // dashStyle
    /**
     * Resolved outer table top when borderTop inherits the table's insideH edge.
     * At the top of a traditional table page fragment, use this instead of the
     * internal edge. Absent for explicit cell borders and legacy snapshots.
     * Replacing or editing the cell border must discard this inheritance.
     */
    tableTopBorder?: ITableCellBorder;
    /** Resolved outer bottom for an inherited insideH edge; follows the same editing rules as tableTopBorder. */
    tableBottomBorder?: ITableCellBorder;
}

// 17.18.101ST_VerticalJc (Vertical Alignment Type)
/**
 * The content alignments for a Shape or TableCell. The supported alignments correspond to predefined text anchoring types from the ECMA-376 standard.
 */
export enum VerticalAlignmentType {
    CONTENT_ALIGNMENT_UNSPECIFIED, // An unspecified content alignment. The content alignment is inherited from the parent if one exists.
    BOTH,
    TOP, // An alignment that aligns the content to the top of the content holder. Corresponds to ECMA-376 ST_TextAnchoringType 't'.
    CENTER, // An alignment that aligns the content to the middle of the content holder. Corresponds to ECMA-376 ST_TextAnchoringType 'ctr'.
    BOTTOM, // An alignment that aligns the content to the bottom of the content holder. Corresponds to ECMA-376 ST_TextAnchoringType 'b'.
}

/**
 * Types of font style
 */
export enum FontStyleType {
    NORMAL = 'normal',
    BOLD = 'bold',
    ITALIC = 'italic',
}

export interface INumberUnit {
    v: number; // value
    u?: NumberUnitType; // unit
    /** Absolute document length used when a relative value is zero or cleared. */
    fallback?: number;
}

export interface IObjectPositionH {
    relativeFrom: ObjectRelativeFromH;
    // Union field properties can be only one of the following:
    align?: AlignTypeH;
    posOffset?: number;
    percent?: number;
}

export interface IObjectPositionV {
    relativeFrom: ObjectRelativeFromV;
    // Union field properties can be only one of the following:
    align?: AlignTypeV;
    posOffset?: number;
    percent?: number;
}

// 20.4.3.4 ST_RelFromH (Horizontal Relative Positioning)
export enum ObjectRelativeFromH {
    PAGE,
    COLUMN,
    CHARACTER,
    MARGIN,
    INSIDE_MARGIN,
    OUTSIDE_MARGIN,
    LEFT_MARGIN,
    RIGHT_MARGIN,
}

// 20.4.3.4 ST_RelFromH (Vertical Relative Positioning)
export enum ObjectRelativeFromV {
    PAGE,
    PARAGRAPH,
    LINE,
    MARGIN,
    TOP_MARGIN,
    BOTTOM_MARGIN,
    INSIDE_MARGIN,
    OUTSIDE_MARGIN,
}
export enum NumberUnitType {
    POINT,
    LINE,
    CHARACTER,
    PIXEL,
    PERCENT,
}

// 20.4.3.1 ST_AlignH (Relative Horizontal Alignment Positions)
export enum AlignTypeH {
    CENTER,
    INSIDE,
    LEFT,
    OUTSIDE,
    RIGHT,
    BOTH,
    DISTRIBUTE,
}

// 20.4.3.2 ST_AlignV (Vertical Alignment Definition)
export enum AlignTypeV {
    BOTTOM,
    CENTER,
    INSIDE,
    OUTSIDE,
    TOP,
}

export enum characterSpacingControlType {
    compressPunctuation,
    compressPunctuationAndJapaneseKana,
    doNotCompress,
}

/**
 * Paper orientation, whether it's portrait (vertical) or landscape (horizontal)
 */
export enum PageOrientType {
    PORTRAIT,
    LANDSCAPE,
}

export enum PaperType {
    Letter = 'Letter',
    Tabloid = 'Tabloid',
    Legal = 'Legal',
    Statement = 'Statement',
    Executive = 'Executive',
    Folio = 'Folio',
    A3 = 'A3',
    A4 = 'A4',
    A5 = 'A5',
    B4 = 'B4',
    B5 = 'B5',
}

export const PAPER_TYPES: PaperType[] = [
    PaperType.A3,
    PaperType.A4,
    PaperType.A5,
    PaperType.B4,
    PaperType.B5,
    PaperType.Letter,
    PaperType.Tabloid,
    PaperType.Legal,
    PaperType.Statement,
    PaperType.Executive,
    PaperType.Folio,
];
// #region - tech dept
