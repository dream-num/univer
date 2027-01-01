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
    BooleanNumber,
    GridType,
    IDocStyleBase,
    IDocumentData,
    IDocumentLayout,
    IDocumentStyle,
    IMargin,
    IOffset,
    IParagraph,
    IParagraphStyle,
    IReferenceSource,
    IScale,
    ISectionBreakBase,
    ISize,
    ITransformState,
    LocaleService,
} from '@univerjs/core';
import type { IDocumentCompatibilityPolicy } from '../components/docs/document-compatibility';
import type {
    IDocumentLayoutParagraphStyle,
    IDocumentLayoutRenderConfig,
    IDocumentLayoutTextStyle,
} from '../components/docs/document-layout-presentation';
import type { DataStreamTreeNode } from '../components/docs/view-model/data-stream-tree-node';
import type { DocumentViewModel } from '../components/docs/view-model/document-view-model';
import type {
    DocumentSkeletonPageType,
    IDocumentSkeletonBullet,
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonFontStyle,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonHeaderFooter,
    IDocumentSkeletonLine,
    IDocumentSkeletonTable,
} from './i-document-skeleton-cached';
import type { ITransformerConfig } from './transformer-config';
import type { Vector2 } from './vector2';

export interface IObjectFullState extends ITransformState {
    strokeWidth?: number;
    zIndex?: number;
    forceRender?: boolean;
    debounceParentDirty?: boolean;
    transformerConfig?: ITransformerConfig;
    printable?: boolean;
}

export interface IRect extends ISize, IOffset {
    points: Vector2[];
}

/**
 * width
 * height
 * scaleX
 * scaleY
 */
export interface ISceneTransformState extends ISize, IScale {}

/**
 * Bad design! should use Bit Flags!
 */
export enum TRANSFORM_CHANGE_OBSERVABLE_TYPE {
    translate,
    resize,
    scale,
    skew,
    flip,
    all,
}

export interface ITransformChangeState {
    type: TRANSFORM_CHANGE_OBSERVABLE_TYPE;
    value: IObjectFullState
        | ISceneTransformState;
    preValue: IObjectFullState
        | ISceneTransformState;
}

export interface IFontLocale {
    fontList: string[];
    defaultFontSize: number;
}

export interface IDocsConfig extends IReferenceSource, IDocumentLayout {
    lineGap?: number;
    localeService: LocaleService;
    documentTextStyle?: IDocumentLayoutTextStyle;
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy;
    headerTreeMap: Map<string, DocumentViewModel>;
    footerTreeMap: Map<string, DocumentViewModel>;
}

export interface IHeaderIds {
    defaultHeaderId?: string;
    evenPageHeaderId?: string;
    firstPageHeaderId?: string;
}

export interface IFooterIds {
    defaultFooterId?: string;
    evenPageFooterId?: string;
    firstPageFooterId?: string;
}

export interface ISectionBreakConfig extends IDocStyleBase, ISectionBreakBase, IDocsConfig {
    glyphStylePool?: ILayoutGlyphStylePool;
    getBaseParagraphStyle?: (snapshot: IDocumentData, paragraph: Pick<IParagraph, 'paragraphStyle' | 'styleId'>) => Readonly<IParagraphStyle>;
    renderConfig?: IDocumentLayoutRenderConfig;
    sectionId: string;
    /** Cell continuation pages retain their segment and physical row-slice budgets. */
    cellTableId?: string;
    /** Absolute final paragraph mark excluded by this cell's w:hideMark property. */
    cellHiddenEndMarkIndex?: number;
    cellPageHeights?: readonly number[];
    fontFamilyFallbacks?: Record<string, string>;
    fontFamilyClasses?: IDocumentStyle['fontFamilyClasses'];
    eastAsiaFontScheme?: IDocumentStyle['eastAsiaFontScheme'];
    headerIds?: IHeaderIds;
    footerIds?: IFooterIds;
    useFirstPageHeaderFooter?: BooleanNumber;
    evenAndOddHeaders?: BooleanNumber;
    /** Authored section margins when Modern continuous layout overrides effective horizontal margins. */
    declaredMargins?: IMargin;
}

export interface IParagraphTableCache {
    tableId: string;
    table: IDocumentSkeletonTable;
    hasPositioned: boolean;
    isSlideTable: boolean;
    tableNode: DataStreamTreeNode;
}

export interface IColumnParagraphFragmentAnchor {
    readonly top: number;
    readonly creatorLine: IDocumentSkeletonLine;
    readonly layoutContext: object;
}

export interface IParagraphConfig {
    paragraphIndex: number;
    isInsideTable?: boolean;
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy;
    useWordStyleLineHeight?: boolean;
    paragraphMarkNormalLineHeight?: number;
    usePptxFontSizeLineHeight?: boolean;
    usePptxNominalFontLineHeight?: boolean;
    usePptxCompatibleLineSpacing?: boolean;
    usePptxPercentageLineSpacing?: boolean;
    pptxPercentageFontSize?: number;
    usePptxNormAutofitLineHeight?: boolean;
    pptxEmptyParagraphFontSize?: number;
    pptxHasExplicitEndParaFontSize?: boolean;
    sumPptxParagraphSpacing?: boolean;
    docxFallbackAnchorLeft?: IDocumentLayoutParagraphStyle['indentStart'];
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>;
    paragraphInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>;
    topBottomCustomBlockFlowBottom?: number;
    traditionalParagraphTopBottomDrawingIds?: ReadonlySet<string>;
    traditionalParagraphColumnAnchorTops?: WeakMap<IDocumentSkeletonColumn, IColumnParagraphFragmentAnchor>;
    skeTablesInParagraph?: IParagraphTableCache[];
    // headerAndFooterAffectSkeDrawings?: Map<string, IDocumentSkeletonDrawing>;
    bulletSkeleton?: IDocumentSkeletonBullet;
    // pageContentWidth: number;
    // pageContentHeight: number;
    paragraphStyle?: IDocumentLayoutParagraphStyle;
    borderTopSpace?: number;
    borderBottomSpace?: number;
    skeHeaders: Map<string, Map<number | string, IDocumentSkeletonHeaderFooter>>;
    skeFooters: Map<string, Map<number | string, IDocumentSkeletonHeaderFooter>>;
    pDrawingAnchor?: Map<number, IDocumentSkeletonDrawingAnchor>;
    // sectionBreakConfig: ISectionBreakConfig;
}

export interface ILayoutStyleCache<T> {
    buckets: Map<string, T | T[]>;
    size: number;
}

export interface ILayoutGlyphStylePool {
    fontStyles: ILayoutStyleCache<IDocumentSkeletonFontStyle>;
    textStyles: ILayoutStyleCache<IDocumentLayoutTextStyle>;
}

export interface IFontCreateConfig {
    glyphStylePool?: ILayoutGlyphStylePool;
    stackedText?: boolean;
    fontStyle: IDocumentSkeletonFontStyle;
    textStyle: IDocumentLayoutTextStyle;
    eastAsiaFontScheme?: IDocumentStyle['eastAsiaFontScheme'];
    charSpace: number;
    snapToGrid: BooleanNumber;
    documentCompatibilityPolicy?: IDocumentCompatibilityPolicy;
    gridType?: GridType;
    balanceSingleByteDoubleByteWidth?: BooleanNumber;
    balanceSpaceWidth?: boolean;
    pageWidth?: number;
}

// export interface IPageConfig {
//     pageNumberStart: number;
//     pageSize: ISize;
//     headerIds: IHeaderIds;
//     footerIds: IFooterIds;
//     footers?: IFooters;
//     headers?: IHeaders;
//     useFirstPageHeaderFooter?: boolean;
//     evenAndOddHeaders?: boolean;
// }

export interface INodeInfo {
    node: IDocumentSkeletonGlyph;
    /** Editable offset of a caret placed on retained, offset-shifted body text. */
    caretOffset?: number;
    /** The pointer is inside the glyph's content box, excluding line spacing and paragraph margins. */
    isInsideGlyph?: boolean;
    ratioX: number;
    ratioY: number;
    segmentId: string;
    segmentPage: number; // The index of the page where node is located.
}

export interface INodeSearch {
    glyph: number;
    divide: number;
    line: number;
    column: number;
    section: number;
    page: number;
    segmentPage: number; // The index of the page where the header and footer reside.
    pageType: DocumentSkeletonPageType;
    segmentId?: string;
    path: (string | number)[];
}

export interface INodePosition extends INodeSearch {
    isBack: boolean;
}

export interface IAfterRender$Info {
    frameTimeMetric: Record<string, number | number[]>;
    tags: { scrolling: boolean } & Record<string, any>;
}

export type ITimeMetric = [string, number];
