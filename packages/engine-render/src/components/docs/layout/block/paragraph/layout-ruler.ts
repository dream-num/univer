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

import type { INumberUnit, IParagraphProperties, ITabStop, ITextStyle, Nullable } from '@univerjs/core';
import {
    BooleanNumber,
    characterSpacingControlType,
    DataStreamTreeTokenType,
    FollowNumberWithType,
    GridType,
    HorizontalAlign,
    NAMED_STYLE_SPACE_MAP,
    NumberUnitType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    SectionType,
    SpacingRule,
    TableTextWrapType,
    TabStopAlignment,
    WrapStrategy,
} from '@univerjs/core';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDivide,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
    IDocumentSkeletonTable,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig, IParagraphTableCache, ISectionBreakConfig } from '../../../../../basics/interfaces';
import type { IWrapDrawingOverlayEntry } from '../../model/line';
import type {
    IFloatColumnTrack,
    IFloatObject,
    ILayoutContext,
    IStoryPageGeometry,
} from '../../tools';
import type { IDrawingPlacement, IDrawingPlacementOptions } from './float-placement';
import type { IAppliedFloatReflowResult } from './float-reflow';
import type { ICommittedLineUndoRecord } from './line-commit-undo';
import { cjk } from '../../../../../basics/cjk-regexp';
import {
    DocumentSkeletonPageType,
    GlyphType,
    LineType,
} from '../../../../../basics/i-document-skeleton-cached';
import { isCjkLeftAlignedPunctuation, isWesternHangingPunctuation, ptToPixel } from '../../../../../basics/tools';
import { getDocsCustomBlockRenderViewport } from '../../../custom-block-render-viewport';
import {
    getDocumentCompatibilityPolicy,
    getNominalFontLineHeight,
    isLegacyWordCompatibilityMode,
    isTraditionalDocumentCompatibility,
    shouldAllowImportedTableMarginOverflow,
} from '../../../document-compatibility';
import { BreakPointType } from '../../line-breaker/break';
import {
    addGlyphToDivide,
    applyGlyphKerning,
    createSkeletonBulletGlyph,
    getGlyphGroupFontBoundingBox,
    getGlyphGroupShrinkability,
    getGlyphGroupStretchability,
    getGlyphPairKerningAdjustment,
    getInlineDrawingTextPositionOffsetPx,
    getTextHorizontalScale,
    preserveLineStartPunctuationSpace,
} from '../../model/glyph';
import {
    calculateLineTopByDrawings,
    createAndUpdateBlockAnchor,
    createSkeletonLine,
    setLineMarginBottom,
    TRADITIONAL_TABLE_WRAP_MIN_WIDTH,
    updateDivideInfo,
} from '../../model/line';
import { createSkeletonPage, getNextSkeletonPageNumber } from '../../model/page';
import { setColumnFullState } from '../../model/section';
import { FontCache } from '../../shaping-engine/font-cache';
import {
    FloatObjectType,
    getCharSpaceApply,
    getCharSpaceConfig,
    getDrawingMLLineBaseline,
    getFloatColumnTrack,
    getLastLineByColumn,
    getLastNotFullColumnInfo,
    getLastNotFullDivideInfo,
    getLastPage,
    getLastSection,
    getLineHeightConfig,
    getNumberUnitValue,
    getPositionHorizon,
    getPositionVertical,
    isBlankColumn,
    isColumnFull,
    isFloatNotAllowedInColumn,
    isMatchingTableSliceKey,
    reachesNextDocumentGridLine,
    resolveParagraphCharacterIndents,
} from '../../tools';
import {
    cachePrecomputedTableSkeleton,
    createTableSkeletons,
    getTableLeft,
    isSameTableLayoutWidth,
    remeasureTableForColumn,
} from '../table';
import {
    applyDrawingPlacement,
    createAnchorContext,
    createFloatObjectFromPlacement,
    evaluateDrawingPlacement,
    getValidColumnFragmentAnchorTop,
    isColumnCrossPageParagraph,
    setColumnFragmentAnchorTop,
    shouldSkipAnchorPlacement,
    usesVerticalPagePaperCoordinate,
} from './float-placement';
import { applyFloatReflowDecisions, evaluateFloatReflowDecisions } from './float-reflow';
import {
    attachCommittedLineUndo,
    createCommittedLineUndoRecord,
    getCommittedLineUndoRecord,
    recordBlockAnchorWriteForUndo,
    recordDrawingWriteForUndo,
    recordTopBottomFlowBottomWriteForUndo,
    undoCommittedLine,
} from './line-commit-undo';

const LINE_LAYOUT_OVERFLOW_TOLERANCE = 2;
const MIN_LINE_WIDTH_TOLERANCE = 1;
const MAX_LINE_WIDTH_TOLERANCE = 3;
const RELATIVE_LINE_WIDTH_TOLERANCE = 0.01;

interface IDefaultSpanMetrics {
    lineHeight: number;
    hasInlineCustomBlock: boolean;
    hasVisibleGlyph?: boolean;
    hasListGlyph?: boolean;
    normalLineHeight?: number;
    drawingMLLineHeight?: number;
    paragraphEnd?: boolean;
}

function isBeyondDivideWidth(width: number, divideWidth: number, lineWrapTolerance?: number) {
    const defaultTolerance = Math.min(
        MAX_LINE_WIDTH_TOLERANCE,
        Math.max(MIN_LINE_WIDTH_TOLERANCE, divideWidth * RELATIVE_LINE_WIDTH_TOLERANCE)
    );

    const tolerance = lineWrapTolerance != null && Number.isFinite(lineWrapTolerance) && lineWrapTolerance >= 0
        ? lineWrapTolerance
        : defaultTolerance;

    return width - divideWidth > tolerance + 1e-6;
}

function isGlyphGroupBeyondDivideWidth(
    glyphGroup: IDocumentSkeletonGlyph[],
    offsetLeft: number,
    divideWidth: number,
    hangingPunctuation = false,
    precedingGlyphs?: IDocumentSkeletonGlyph[],
    preserveWordSpacing = false,
    lineWrapTolerance?: number,
    includeParagraphMark = false,
    justifyWordSpacing = false,
    wordCompatibilityMode?: number,
    allowLegacyClosingParen = false
) {
    let trailingIndex = glyphGroup.length - 1;
    while (trailingIndex >= 0 && (
        glyphGroup[trailingIndex].width === 0 ||
        glyphGroup[trailingIndex].content === DataStreamTreeTokenType.PARAGRAPH ||
        glyphGroup[trailingIndex].streamType === DataStreamTreeTokenType.SECTION_BREAK
    )) {
        trailingIndex--;
    }
    if (trailingIndex < 0) {
        // A paragraph terminator remains on its line even after an oversized inline object.
        return false;
    }
    // A candidate line has no adjacent Latin glyph beyond either outer edge.
    const trailingAutoSpacing = glyphGroup[trailingIndex].autoSpacing?.[1] ?? 0;
    const leadingAutoSpacing = offsetLeft === 0 ? glyphGroup[0].autoSpacing?.[0] ?? 0 : 0;
    const width = __getGlyphGroupWidth(glyphGroup, includeParagraphMark) - trailingAutoSpacing - leadingAutoSpacing;
    const trailingGlyph = glyphGroup[trailingIndex];
    let trailingSpace = 0;
    let punctuationIndex = trailingIndex;
    if (preserveWordSpacing) {
        while (punctuationIndex >= 0 && glyphGroup[punctuationIndex].content === DataStreamTreeTokenType.SPACE) {
            trailingSpace += glyphGroup[punctuationIndex].width;
            punctuationIndex--;
        }
    }
    const punctuationGlyph = glyphGroup[punctuationIndex];
    const alternateLanguage = punctuationGlyph?.ts?.altLang;
    // ASCII punctuation uses the primary run language; CJK punctuation can use the alternate language.
    const punctuationLanguage = !/^[.,]$/.test(punctuationGlyph?.content ?? '')
        && /^(?:ja|zh|ko)(?:-|$)/i.test(alternateLanguage ?? '')
        ? alternateLanguage
        : punctuationGlyph?.ts?.lang;
    if (preserveWordSpacing) {
        const overflow = offsetLeft + width - trailingSpace - divideWidth;
        if (overflow <= 1e-6) {
            return false;
        }
        let hanging = 0;
        if (hangingPunctuation && punctuationGlyph && justifyWordSpacing && isWesternHangingPunctuation(punctuationGlyph.content)) {
            // Word justification can place the complete punctuation advance outside the text extent.
            hanging = punctuationGlyph.width;
        } else if (allowLegacyClosingParen && punctuationGlyph?.content === ')') {
            // Word 2003–2010 can keep a closing parenthesis outside the text extent.
            hanging = punctuationGlyph.width;
        } else if (hangingPunctuation && punctuationGlyph && /^[.,]$/.test(punctuationGlyph.content) &&
            (punctuationLanguage == null || /^(?:ja|zh|ko)(?:-|$)/i.test(punctuationLanguage) ||
                (wordCompatibilityMode != null && isLegacyWordCompatibilityMode(wordCompatibilityMode)))) {
            // Word 2003–2010 also hangs Latin punctuation with the authored overflow flag.
            hanging = punctuationGlyph.width * 0.8;
        }
        if (!justifyWordSpacing) {
            return overflow - hanging > 1e-6;
        }
        const preceding = precedingGlyphs ?? [];
        if (glyphGroup.some((glyph) => glyph.glyphType === GlyphType.TAB)) {
            return true;
        }
        let lastTab = preceding.length - 1;
        while (lastTab >= 0 && preceding[lastTab].glyphType !== GlyphType.TAB) {
            lastTab--;
        }
        // Word can tighten justified spaces by one quarter, including on the
        // terminal line without punctuation, but chooses the closer legal break.
        const spaces = [...preceding.slice(lastTab + 1), ...glyphGroup.slice(0, trailingIndex + 1)]
            .filter((glyph) => glyph.content === DataStreamTreeTokenType.SPACE);
        const shrink = spaces.reduce((sum, glyph) => sum + glyph.width / 4, 0) - trailingSpace / 4;
        return overflow - hanging > shrink + 1e-6
            || overflow + trailingSpace - hanging > Math.max(0, divideWidth - offsetLeft) + 1e-6;
    }
    if (!isBeyondDivideWidth(offsetLeft + width, divideWidth, lineWrapTolerance)) {
        return false;
    }
    const trailingShrinkability = Math.max(0, (trailingGlyph?.adjustability?.shrinkability?.[1] ?? 0) - trailingAutoSpacing / 2);
    // JLREQ hanging punctuation covers full stops and commas, not closing brackets.
    // Keep punctuation compression and the legacy behavior for unspecified languages separate.
    const permitsHanging = trailingGlyph && (/^ja(?:-|$)/i.test(punctuationLanguage ?? '')
        ? /^[。．、，]$/.test(trailingGlyph.content)
        : isCjkLeftAlignedPunctuation(trailingGlyph.content));
    const trailingHangingWidth = hangingPunctuation && permitsHanging
        ? trailingGlyph.width
        : 0;
    const hangingExtra = Math.max(0, trailingHangingWidth - trailingShrinkability);
    // ponytail: Other scripts retain the closer-break rule until covered by matching source-document fixtures.
    const wordFitsWithPunctuationCompression = precedingGlyphs !== undefined
        && offsetLeft <= divideWidth
        && glyphGroup.some((glyph) => /[a-z\d]/i.test(glyph.content))
        && glyphGroup.every((glyph) => !cjk.hasCJKText(glyph.content))
        && offsetLeft + width - getGlyphGroupShrinkability(precedingGlyphs, true)
        - getGlyphGroupShrinkability(glyphGroup, true) - hangingExtra <= divideWidth + MIN_LINE_WIDTH_TOLERANCE;
    const precedingLineCanStretch = precedingGlyphs !== undefined
        && (glyphGroup[0].autoSpacing?.[0] ?? 0) > 0
        && offsetLeft < divideWidth
        && divideWidth - offsetLeft <= getGlyphGroupStretchability(precedingGlyphs);
    // ponytail: Native legacy-report fixtures allow a Han glyph after a Western
    // word's explicit space to use remaining punctuation compression. Other
    // already-compressed boundaries keep the closer-break rule until verified.
    const spacedWesternWordFits = precedingGlyphs !== undefined
        && offsetLeft > divideWidth
        && precedingGlyphs[precedingGlyphs.length - 1]?.content === ' '
        && /[a-z\d]/i.test(precedingGlyphs[precedingGlyphs.length - 2]?.content ?? '')
        && cjk.hasCJKText(glyphGroup[0].content)
        && offsetLeft + width - getGlyphGroupShrinkability(precedingGlyphs, true)
        - getGlyphGroupShrinkability(glyphGroup, true) - hangingExtra <= divideWidth + MIN_LINE_WIDTH_TOLERANCE;

    // Prefer the closer legal break: do not compress more than leaving the group on the next line would expand.
    // Keep a Western word when punctuation alone can accommodate it, without extending an already compressed line.
    // Line-end punctuation already sheds its trailing space before line-wide justification.
    // At a Western-to-Han boundary, retain a line that can fill using its existing adjustable gaps.
    // Fixed tab anchors cannot borrow space from text on their other side.
    const shrinkability = precedingGlyphs !== undefined
        && (wordFitsWithPunctuationCompression || spacedWesternWordFits
            || (!precedingLineCanStretch
                && offsetLeft + width - trailingShrinkability - hangingExtra - divideWidth <= divideWidth - offsetLeft))
        && !precedingGlyphs.some((glyph) => glyph.glyphType === GlyphType.TAB)
        && !glyphGroup.some((glyph) => glyph.glyphType === GlyphType.TAB)
        ? getGlyphGroupShrinkability(precedingGlyphs) + getGlyphGroupShrinkability(glyphGroup) - (trailingAutoSpacing + leadingAutoSpacing) / 2
        : trailingShrinkability;
    return isBeyondDivideWidth(offsetLeft + width - shrinkability - hangingExtra, divideWidth, lineWrapTolerance);
}

export function layoutParagraph(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType = BreakPointType.Normal,
    renderBullet = isParagraphFirstShapedText,
    startNewLine = false,
    markerTextStyle?: Pick<ITextStyle, 'cl' | 'ul'>
) {
    paragraphConfig.documentCompatibilityPolicy ??= sectionBreakConfig.documentCompatibilityPolicy;
    if (isParagraphFirstShapedText && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        _resolveCharacterIndents(ctx, glyphGroup, paragraphConfig);
    }
    if (isParagraphFirstShapedText || startNewLine) {
        // elementIndex === 0 means the first character at the beginning of a paragraph, needs a new line to distinguish from the previous paragraph
        if (renderBullet && paragraphConfig.bulletSkeleton) {
            const { bulletSkeleton, paragraphStyle = {} } = paragraphConfig;
            const directParagraphHanging = paragraphStyle.hanging;
            // If it is the beginning of a paragraph, bullet needs to be added
            const { gridType = GridType.LINES, charSpace = 0, defaultTabStop = 10.5 } = sectionBreakConfig;

            const { snapToGrid = BooleanNumber.TRUE } = paragraphStyle;

            const charSpaceApply = getCharSpaceApply(charSpace, defaultTabStop, gridType, snapToGrid);
            const resolvedBulletSkeleton = markerTextStyle
                ? { ...bulletSkeleton, ts: { ...markerTextStyle, ...bulletSkeleton.ts } }
                : bulletSkeleton;
            const bulletGlyph = createSkeletonBulletGlyph(glyphGroup[0], resolvedBulletSkeleton, charSpaceApply, paragraphConfig.documentCompatibilityPolicy ?? sectionBreakConfig.documentCompatibilityPolicy);
            const paragraphProperties = bulletSkeleton.paragraphProperties || {};
            const followNumberWith = bulletSkeleton.nestingLevel?.followNumberWith;
            const wordSeparator = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
                followNumberWith != null;
            const bulletParagraphStyle = {
                ...paragraphProperties,
                hanging: paragraphProperties.hanging ?? { v: wordSeparator ? 0 : bulletGlyph.width },
            } as IParagraphProperties;

            paragraphConfig.paragraphStyle = {
                ...bulletParagraphStyle,
                ...paragraphConfig.paragraphStyle,
            };

            const hangingWidth = getNumberUnitValue(paragraphConfig.paragraphStyle.hanging, charSpaceApply);
            if (hangingWidth > 0) {
                // Word list-level indents are authored positions, not a minimum of two default tab stops.
                const hasAuthoredHanging = directParagraphHanging != null ||
                    (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
                        paragraphProperties.hanging != null);
                bulletGlyph.width = hasAuthoredHanging
                    ? hangingWidth
                    : Math.max(bulletGlyph.width, hangingWidth);
            }

            if (wordSeparator) {
                const style = paragraphConfig.paragraphStyle;
                const origin = __getIndentPadding(
                    style.indentFirstLine,
                    style.hanging,
                    style.indentStart,
                    style.indentEnd,
                    charSpaceApply,
                    true
                ).paddingLeft;
                let end = origin + (bulletGlyph.xOffset ?? 0) + bulletGlyph.bBox.width;
                if (followNumberWith === FollowNumberWithType.TAB && charSpaceApply > 0) {
                    const stop = getParagraphTabStops(ctx, sectionBreakConfig, paragraphConfig)
                        ?.filter((stop) => !stop.clear && stop.offset > end)
                        .sort((left, right) => left.offset - right.offset)[0];
                    end = stop?.offset ?? (Math.floor(end / charSpaceApply) + 1) * charSpaceApply;
                } else if (followNumberWith === FollowNumberWithType.SPACE) {
                    end += FontCache.getTextSize(' ', bulletGlyph.fontStyle!, true).width *
                        getTextHorizontalScale(bulletGlyph.ts?.sa);
                }
                bulletGlyph.width = Math.max(0, end - origin);
            }

            _lineOperator(ctx, [bulletGlyph, ...glyphGroup], pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType);
        } else {
            _lineOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType);
        }
    } else {
        _divideOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType);
    }

    if (breakPointType === BreakPointType.Mandatory) {
        const divideInfo = getLastNotFullDivideInfo(getLastPage(pages));
        if (divideInfo) {
            updateDivideInfo(divideInfo.divide, { isFull: true, breakType: breakPointType });
        }
    }

    return [...pages];
}

function isGlyphGroupEndWithWhiteSpaces(glyphGroup: IDocumentSkeletonGlyph[], drawingML = false) {
    if (glyphGroup.length <= 1) {
        return false;
    }

    let isInWhiteSpace = false;

    for (const g of glyphGroup) {
        if (g.content === DataStreamTreeTokenType.SPACE || (drawingML && g.content === '\u3000')) {
            isInWhiteSpace = true;
        }

        if (isInWhiteSpace &&
            g.content !== DataStreamTreeTokenType.SPACE && !(drawingML && g.content === '\u3000') &&
            g.content !== DataStreamTreeTokenType.PARAGRAPH &&
            g.streamType !== DataStreamTreeTokenType.SECTION_BREAK && g.streamType !== DataStreamTreeTokenType.PAGE_BREAK) {
            return false;
        }
    }

    return isInWhiteSpace;
}

function isGlyphGroupBeyondContentBox(glyphGroup: IDocumentSkeletonGlyph[], left: number, divideWidth: number, drawingML = false) {
    if (glyphGroup.length <= 1) {
        return false;
    }

    let width = left;
    let isBeyondContentBox = false;

    for (const g of glyphGroup) {
        if (
            g.content === DataStreamTreeTokenType.SPACE ||
            (drawingML && g.content === '\u3000') ||
            g.content === DataStreamTreeTokenType.PARAGRAPH ||
            g.streamType === DataStreamTreeTokenType.SECTION_BREAK
        ) {
            break;
        }
        width += g.width;

        if (width > divideWidth) {
            isBeyondContentBox = true;
            break;
        }
    }

    return isBeyondContentBox;
}

function shouldKeepOverflowingTextOnLine(sectionBreakConfig: ISectionBreakConfig): boolean {
    const wrapStrategy = sectionBreakConfig.renderConfig?.wrapStrategy;

    return wrapStrategy === WrapStrategy.CLIP || wrapStrategy === WrapStrategy.OVERFLOW;
}

// Gets the number of consecutive lines ending with a hyphen.
function _getConsecutiveHyphenLineCount(divide: IDocumentSkeletonDivide) {
    const column = divide.parent?.parent;

    if (column == null) {
        return 0;
    }

    let count = 0;

    for (let i = column.lines.length - 1; i >= 0; i--) {
        const line = column.lines[i];
        const lastDivide = line.divides[line.divides.length - 1];
        if (lastDivide.breakType === BreakPointType.Hyphen) {
            count++;
        } else {
            break;
        }
    }

    return count;
}

function _popHyphenSlice(divide: IDocumentSkeletonDivide) {
    const glyphGroup: IDocumentSkeletonGlyph[] = [];

    let lastGlyph = divide.glyphGroup.pop();

    while (lastGlyph && lastGlyph.content !== ' ') {
        glyphGroup.unshift(lastGlyph);

        lastGlyph = divide.glyphGroup.pop();
    }

    // The separator belongs to the source stream, even when the word moves.
    if (lastGlyph) {
        divide.glyphGroup.push(lastGlyph);
    }

    // If the hyphenated word slice is the first word slice of the divide,
    // ignore this rule and recovery divide.
    if (!divide.glyphGroup.some((glyph) => glyph.content !== ' ')) {
        divide.glyphGroup.push(...glyphGroup);

        glyphGroup.length = 0;
    }

    return glyphGroup;
}

function _divideOperator(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType = BreakPointType.Normal,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    const lastPage = getLastPage(pages);
    const divideInfo = getLastNotFullDivideInfo(lastPage); // Get the first divide in the latest line that is not full.
    ctx.footnoteLayout?.updateReferenceGlyphs(lastPage, glyphGroup, sectionBreakConfig, paragraphConfig);
    if (divideInfo) {
        const { divide, isLast } = divideInfo;
        const fit = _fitGlyphsToDivide(ctx, divide, glyphGroup, sectionBreakConfig, paragraphConfig);
        const { preOffsetLeft } = fit;
        const { hyphenationZone } = sectionBreakConfig;
        if (fit.beyondWidth) {
            if (fit.alignmentTab && !shouldKeepOverflowingTextOnLine(sectionBreakConfig)) {
                const retry = tryMoveWordAlignmentTabToNextLine(divide, glyphGroup, fit.alignmentTab);
                if (retry) {
                    updateDivideInfo(divide, { isFull: true });
                    _divideOperator(ctx, retry, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
                    return;
                }
            }
            _appendOverflowingGlyphs(
                ctx,
                glyphGroup,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                isParagraphFirstShapedText,
                divideInfo,
                fit,
                breakPointType,
                defaultSpanMetrics
            );
        } else if ( // Determine if first word slice appears inside the hyphenation zone.
            isLast &&
            hyphenationZone &&
            hyphenationZone > 0 &&
            preOffsetLeft >= divide.width - hyphenationZone &&
            breakPointType === BreakPointType.Hyphen &&
            divide.breakType === BreakPointType.Normal
        ) {
            updateDivideInfo(divide, {
                isFull: true,
            });

            _divideOperator(
                ctx,
                glyphGroup,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                isParagraphFirstShapedText,

                breakPointType,
                defaultSpanMetrics
            );
        } else {
            _appendFittingGlyphs(
                ctx,
                glyphGroup,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                isParagraphFirstShapedText,
                divide,
                preOffsetLeft,
                breakPointType,
                defaultSpanMetrics
            );
        }
    } else {
        _lineOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
    }
}

function _fitGlyphsToDivide(
    ctx: ILayoutContext,
    divide: IDocumentSkeletonDivide,
    glyphGroup: IDocumentSkeletonGlyph[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig
) {
    const compressLineStart = paragraphConfig.paragraphStyle?.topLinePunct
        ?? (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) ? BooleanNumber.FALSE : BooleanNumber.TRUE);
    if (divide.glyphGroup.length === 0 && glyphGroup.length > 0 && compressLineStart === BooleanNumber.FALSE) {
        // Set the same uncompressed width before fitting and before line-wide justification.
        preserveLineStartPunctuationSpace(glyphGroup[0]);
    }
    const tabStops = getParagraphTabStops(ctx, sectionBreakConfig, paragraphConfig);
    const wordCompatibilityMode = Number(ctx.dataModel.documentStyle.compatibilitySettings?.compatibilityMode);
    // Word 2013 compatibility uses the exact column edge for authored tab stops.
    const columnTabTolerance = wordCompatibilityMode >= 15 ? 0 : 1 / 15;
    const legacyWordLayout = isLegacyWordCompatibilityMode(wordCompatibilityMode);
    _adjustExplicitTabStop(divide, glyphGroup, paragraphConfig, tabStops, columnTabTolerance, legacyWordLayout);
    const lastGlyph = divide?.glyphGroup?.[divide.glyphGroup.length - 1];
    const lastWidth = lastGlyph?.width || 0;
    const lastLeft = lastGlyph?.left || 0;
    const preOffsetLeft = lastWidth + lastLeft;
    const wrapIncomingTab = _adjustIncomingTabStops(divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig, tabStops, columnTabTolerance, legacyWordLayout);
    const fitOffsetLeft = preOffsetLeft + getGlyphPairKerningAdjustment(lastGlyph, glyphGroup[0]) -
        (lastGlyph?.kerningAdjustment ?? 0);
    const drawingML = sectionBreakConfig.documentCompatibilityPolicy?.mode === 'drawingml';
    const hangingPunctuation = paragraphConfig.paragraphStyle?.hangingPunctuation === BooleanNumber.TRUE;
    // Word line fitting must not borrow the legacy 1–3px allowance in addition
    // to punctuation hanging/compression; small overflows accumulate across lines.
    const lineWrapTolerance = sectionBreakConfig.renderConfig?.lineWrapTolerance
        ?? (drawingML || isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) ? 0 : undefined);
    const compression = sectionBreakConfig.characterSpacingControl ?? ctx.dataModel.documentStyle.characterSpacingControl;
    const horizontalAlign = paragraphConfig.paragraphStyle?.horizontalAlign;
    const westernLine = !glyphGroup.some((glyph) => cjk.hasCJKText(glyph.content))
        && !divide.glyphGroup.some((glyph) => cjk.hasCJKText(glyph.content));
    const preserveWordSpacing = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && (horizontalAlign == null || horizontalAlign === HorizontalAlign.UNSPECIFIED || horizontalAlign === HorizontalAlign.LEFT
            || horizontalAlign === HorizontalAlign.JUSTIFIED || horizontalAlign === HorizontalAlign.BOTH)
        && preOffsetLeft + __getGlyphGroupWidth(glyphGroup) > divide.width
        && westernLine;
    const justifyWordSpacing = preserveWordSpacing
        // Word 2003–2010 wrap before a word that would require tighter spaces.
        && wordCompatibilityMode >= 15
        && (horizontalAlign === HorizontalAlign.JUSTIFIED || horizontalAlign === HorizontalAlign.BOTH);
    // East Asian punctuation contracts before horizontal alignment, including
    // centered and right-aligned cell text that would otherwise wrap.
    const allowLineCompression = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && compression !== characterSpacingControlType.doNotCompress
        && (horizontalAlign === HorizontalAlign.LEFT || (!westernLine && (horizontalAlign === HorizontalAlign.CENTER || horizontalAlign === HorizontalAlign.RIGHT))
            || horizontalAlign === HorizontalAlign.JUSTIFIED || horizontalAlign === HorizontalAlign.BOTH || horizontalAlign === HorizontalAlign.DISTRIBUTED);

    const beyondWidth = isGlyphGroupBeyondDivideWidth(
        glyphGroup,
        fitOffsetLeft,
        getExplicitTabFitWidth(divide, glyphGroup, preOffsetLeft, paragraphConfig, tabStops, columnTabTolerance, legacyWordLayout),
        hangingPunctuation,
        allowLineCompression || justifyWordSpacing ? divide.glyphGroup : undefined,
        preserveWordSpacing,
        lineWrapTolerance,
        !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy),
        justifyWordSpacing,
        wordCompatibilityMode,
        legacyWordLayout && paragraphConfig.paragraphStyle?.hangingPunctuation !== BooleanNumber.FALSE
    );
    return {
        preOffsetLeft,
        fitOffsetLeft,
        drawingML,
        hangingPunctuation,
        allowLineCompression,
        preserveWordSpacing,
        lineWrapTolerance,
        beyondWidth: wrapIncomingTab || beyondWidth,
        alignmentTab: wrapIncomingTab || beyondWidth
            ? getLastWordAlignmentTab(divide, paragraphConfig, tabStops, columnTabTolerance)
            : undefined,
        wordCompatibilityMode,
    };
}

function _appendOverflowingGlyphs(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    divideInfo: NonNullable<ReturnType<typeof getLastNotFullDivideInfo>>,
    fit: ReturnType<typeof _fitGlyphsToDivide>,
    breakPointType: BreakPointType,
    defaultSpanMetrics?: IDefaultSpanMetrics
): void {
    const lastPage = getLastPage(pages);
    const { divide, isLast } = divideInfo;
    const {
        preOffsetLeft,
        fitOffsetLeft,
        drawingML,
        hangingPunctuation,
        allowLineCompression,
        preserveWordSpacing,
        lineWrapTolerance,
        wordCompatibilityMode,
    } = fit;
    if (
        divide?.glyphGroup.length === 0 &&
        // A retained pagination marker must stay with the oversized picture;
        // laying it out alone would reserve the picture's line height twice.
        glyphGroup.find((glyph) => !__isIgnorableZeroSizeGlyph(glyph))?.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK
    ) {
        _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        updateDivideInfo(divide, { breakType: breakPointType });
        return;
    }

    if (shouldKeepOverflowingTextOnLine(sectionBreakConfig)) {
        _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        updateDivideInfo(divide, { breakType: breakPointType });
        return;
    }

    // width exceeds divide width
    updateDivideInfo(divide, {
        isFull: true,
    });
    const sealAlignmentTab = () => {
        if (fit.alignmentTab) {
            alignWordTabOnSealedDivide(divide, fit.alignmentTab);
        }
    };
    const hyphenLineCount = _getConsecutiveHyphenLineCount(divideInfo.divide);
    const { consecutiveHyphenLimit = Number.POSITIVE_INFINITY } = sectionBreakConfig;

    // There are two main ways to deal with word or number strings exceeding divide width
    // 1. If you end with a line break(\r), you need to append a line break(\r) to the end of divide, even if it exceeds the divide width.
    // 2. In a blank line, if the English word or consecutive number exceeds the width of the divide, the English word and number string will be split, and some of them will be added to the previous line, and the rest will be placed in the new line.
    // There is a boundary case, that is, the width of the English character exceeds the width of the divide, and this character needs to be appended to the previous line.
    if (
        divideInfo.isLast &&
        glyphGroup.length === 1 &&
        (glyphGroup[0].content === DataStreamTreeTokenType.SPACE ||
            (drawingML && glyphGroup[0].content === '\u3000') ||
            glyphGroup[0].content === DataStreamTreeTokenType.PARAGRAPH)
    ) {
        _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        sealAlignmentTab();
    } else if (
        // If a line of text ends with consecutive spaces, the spaces should not be placed on the second line.
        divideInfo.isLast && !isGlyphGroupBeyondContentBox(glyphGroup, fitOffsetLeft, divide.width, drawingML) &&
        isGlyphGroupEndWithWhiteSpaces(glyphGroup, drawingML)
    ) {
        _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        sealAlignmentTab();
    } else if (
        !isLast &&
        divide?.glyphGroup.length === 0 &&
        glyphGroup.length === 1 &&
        glyphGroup[0].streamType === DataStreamTreeTokenType.CUSTOM_BLOCK &&
        glyphGroup[0].width > divide.width
    ) {
        _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        updateDivideInfo(divide, { breakType: breakPointType });
    } else if (!isLast && divide?.glyphGroup.length === 0) {
        // A wrap drawing can leave a sliver before another usable divide.
        // Preserve the shaped word and try the next divide instead of
        // forcing a single glyph into that sliver.
        _divideOperator(
            ctx,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            isParagraphFirstShapedText,
            breakPointType,
            defaultSpanMetrics
        );
    } else if (
        divide?.glyphGroup.length === 0 ||
        // Word 2013+ fills the line before splitting an oversized URL continuation.
        (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
            wordCompatibilityMode >= 15 &&
            divide.breakType === BreakPointType.Link &&
            __getGlyphGroupWidth(glyphGroup) > divide.parent!.parent!.width)
    ) {
        const line = divide.parent!;
        const column = line.parent!;
        const section = column.parent!;
        const wordWidth = __getGlyphGroupWidth(glyphGroup);
        if (
            isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!) &&
            wordWidth < column.width &&
            calculateLineTopByDrawings(line.lineHeight, line.top, lastPage, null, null, column.left, column.width, section.top, wordWidth - 0.001) > line.top
        ) {
            // Preserve the shaped word when the obstacle, rather than the
            // column, is too narrow. Normal long-word breaking still applies.
            sealAlignmentTab();
            _lineOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
            return;
        }
        const sliceGlyphGroup: IDocumentSkeletonGlyph[] = [];
        const firstGlyph = glyphGroup[0];
        // shortcut: mixed metrics keep whole-suffix layout until continuation heights can be preserved without rescanning.
        const uniformMetrics = glyphGroup.every((glyph) =>
            !glyph.noteId &&
            (__isStructuralTerminatorGlyph(glyph)
                ? glyph.bBox.ba <= firstGlyph.bBox.ba && glyph.bBox.bd <= firstGlyph.bBox.bd &&
                    (glyph.bBox.normalLineHeight ?? 0) <= (firstGlyph.bBox.normalLineHeight ?? 0)
                : glyph.glyphType === GlyphType.LETTER && glyph.fontStyle?.fontString === firstGlyph.fontStyle?.fontString &&
                    glyph.bBox.ba === firstGlyph.bBox.ba && glyph.bBox.bd === firstGlyph.bBox.bd &&
                    glyph.bBox.normalLineHeight === firstGlyph.bBox.normalLineHeight)
        );
        const snapshot = ctx.viewModel.getSnapshot();
        // Word chooses divides using the remaining word width, including floats in later pages and stories.
        const canStreamGlyphs = uniformMetrics && (!isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
            || (lastPage.skeDrawings.size === 0 && lastPage.skeTables.size === 0
                && [snapshot.drawings, snapshot.tableSource, snapshot.headers, snapshot.footers].every((source) => !source || Object.keys(source).length === 0)));

        let consumed = 0;
        while (consumed < glyphGroup.length) {
            sliceGlyphGroup.push(glyphGroup[consumed++]);

            if (isGlyphGroupBeyondDivideWidth(
                sliceGlyphGroup,
                fitOffsetLeft,
                divide.width,
                hangingPunctuation && glyphGroup.length === 0,
                allowLineCompression ? [] : undefined,
                preserveWordSpacing,
                lineWrapTolerance,
                !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy),
                false,
                wordCompatibilityMode
            )) {
                // To avoid infinity loop when width is less than one char's width.
                if (sliceGlyphGroup.length > 1 || divide.glyphGroup.length > 0) { // || (sliceGlyphGroup.length > 0 && sliceGlyphGroup[sliceGlyphGroup.length - 1].drawingId)) {
                    sliceGlyphGroup.pop();
                    consumed--;
                }
                break;
            }
        }
        glyphGroup.splice(0, consumed);

        if (sliceGlyphGroup.length > 0) {
            // An oversized first glyph still owns its paragraph terminator;
            // moving the terminator alone would create a spurious blank line.
            if (glyphGroup.every(__isStructuralTerminatorGlyph)) {
                sliceGlyphGroup.push(...glyphGroup.splice(0));
            }
            _commitGlyphsToDivide(ctx, divide, sliceGlyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
        }
        sealAlignmentTab();

        if (glyphGroup.length) {
            if (!canStreamGlyphs) {
                _divideOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, false, breakPointType, defaultSpanMetrics);
                return;
            }
            // The word already exceeds an empty line; consume its emergency breaks without rescanning the entire suffix.
            let tail = glyphGroup.length;
            while (tail > 0) {
                const glyph = glyphGroup[tail - 1];
                if (glyph.content !== DataStreamTreeTokenType.SPACE && !(drawingML && glyph.content === '\u3000') && !__isStructuralTerminatorGlyph(glyph)) {
                    break;
                }
                tail--;
            }
            for (let index = 0; index < glyphGroup.length && index <= tail; index++) {
                _divideOperator(
                    ctx,
                    index === tail ? glyphGroup.slice(index) : [glyphGroup[index]],
                    pages,
                    sectionBreakConfig,
                    paragraphConfig,
                    false,
                    index === tail || index === glyphGroup.length - 1 ? breakPointType : BreakPointType.Normal,
                    defaultSpanMetrics
                );
            }
        }
    } else if (hyphenLineCount > consecutiveHyphenLimit) {
        const hyphenSliceGlyphGroup = _popHyphenSlice(divide);
        sealAlignmentTab();

        if (hyphenSliceGlyphGroup.length > 0) {
            updateDivideInfo(divide, {
                breakType: BreakPointType.Normal,
            });

            _divideOperator(ctx, hyphenSliceGlyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, BreakPointType.Hyphen);
        }

        _divideOperator(
            ctx,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            isParagraphFirstShapedText,

            breakPointType,
            defaultSpanMetrics
        );
    } else {
        sealAlignmentTab();
        _divideOperator(
            ctx,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            isParagraphFirstShapedText,

            breakPointType,
            defaultSpanMetrics
        );
    }
}

interface IPendingTopBottomCommit {
    readonly drawings: Map<string, IDocumentSkeletonDrawing>;
    readonly blockAnchorTop: number;
    readonly sameColumnAnchorTop: number | undefined;
    readonly paragraphAnchorLeft: number;
    readonly isTraditional: boolean;
    readonly sectionTop: number;
}

interface IPendingLineFloatCommit {
    readonly ownedEvaluated?: IEvaluatedDrawingBatch;
    readonly deferredTopBottom?: IPendingTopBottomCommit;
}

function _popCommittedLine(
    ctx: ILayoutContext,
    column: IDocumentSkeletonColumn,
    paragraphConfig: IParagraphConfig
): IDocumentSkeletonLine | undefined {
    const popped = column.lines.pop();
    if (popped != null) {
        undoCommittedLine(ctx, column, popped, paragraphConfig);
    }
    return popped;
}

// Preserve word and custom-block boundaries when moving an open line's already-placed glyphs
// across a column break so replaying never fuses multiple words with a trailing float anchor.
function _splitGlyphsIntoReplayChunks(glyphs: IDocumentSkeletonGlyph[]): IDocumentSkeletonGlyph[][] {
    const chunks: IDocumentSkeletonGlyph[][] = [];
    let index = 0;

    if (glyphs.length > 1 && glyphs[0].glyphType === GlyphType.LIST) {
        chunks.push([glyphs[0], glyphs[1]]);
        index = 2;
    }

    let current: IDocumentSkeletonGlyph[] = [];
    for (; index < glyphs.length; index++) {
        const glyph = glyphs[index];
        if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK) {
            if (current.length > 0) {
                chunks.push(current);
                current = [];
            }
            chunks.push([glyph]);
            continue;
        }
        current.push(glyph);
        if (
            glyph.content === DataStreamTreeTokenType.SPACE
            || glyph.content === '\u3000'
            || glyph.content === DataStreamTreeTokenType.TAB
        ) {
            chunks.push(current);
            current = [];
        }
    }
    if (current.length > 0) {
        chunks.push(current);
    }
    return chunks;
}

// Commit owned line floats strictly when their anchor CUSTOM_BLOCK actually lands in a divide,
// and position any remaining non-inline floating anchors (including ObjectRelativeFromV.LINE) on that line.
function _commitGlyphsToDivide(
    ctx: ILayoutContext,
    divide: IDocumentSkeletonDivide,
    glyphs: IDocumentSkeletonGlyph[],
    preOffsetLeft: number,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig
): void {
    const currentLine = divide.parent;
    const column = currentLine?.parent;
    const drawingsById = paragraphConfig.paragraphNonInlineSkeDrawings;
    if (currentLine != null && column != null && drawingsById != null && drawingsById.size > 0) {
        let customBlockIds: Set<string> | undefined;
        for (const glyph of glyphs) {
            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width === 0 && glyph.drawingId != null) {
                customBlockIds ??= new Set();
                customBlockIds.add(glyph.drawingId);
            }
        }

        if (customBlockIds != null) {
            const handledIds = new Set<string>();
            const undoRecord = getCommittedLineUndoRecord<IPendingLineFloatCommit>(ctx, currentLine);
            const pending = undoRecord?.pendingFloatCommit;

            if (pending?.ownedEvaluated != null) {
                const matchedDrawings = new Map<string, IDocumentSkeletonDrawing>();
                const matchedPlacements = new Map<string, IDrawingPlacement>();
                for (const drawingId of customBlockIds) {
                    const drawing = pending.ownedEvaluated.drawings.get(drawingId);
                    const placement = pending.ownedEvaluated.placements.get(drawingId);
                    if (drawing != null && placement != null) {
                        matchedDrawings.set(drawingId, drawing);
                        matchedPlacements.set(drawingId, placement);
                        pending.ownedEvaluated.drawings.delete(drawingId);
                        pending.ownedEvaluated.placements.delete(drawingId);
                        handledIds.add(drawingId);
                    }
                }
                if (matchedDrawings.size > 0) {
                    __commitEvaluatedDrawings(ctx, column, paragraphConfig.paragraphIndex, {
                        drawings: matchedDrawings,
                        placements: matchedPlacements,
                        segmentId: pending.ownedEvaluated.segmentId,
                    }, {
                        runRelayoutCheck: true,
                        overwriteTopBottomPosition: false,
                        applyLineAnchorLeftOverride: true,
                        undoRecord,
                        excludeLine: currentLine,
                    });
                }
            }

            if (pending?.deferredTopBottom != null) {
                const matchedTopBottom: IDocumentSkeletonDrawing[] = [];
                for (const drawingId of customBlockIds) {
                    const drawing = pending.deferredTopBottom.drawings.get(drawingId);
                    if (drawing != null) {
                        matchedTopBottom.push(drawing);
                        pending.deferredTopBottom.drawings.delete(drawingId);
                        handledIds.add(drawingId);
                    }
                }
                if (matchedTopBottom.length > 0) {
                    __updateAndPositionDrawings(
                        ctx,
                        currentLine.top,
                        currentLine.lineHeight,
                        column,
                        matchedTopBottom,
                        paragraphConfig.paragraphIndex,
                        {
                            isParagraphFirstShapedText: true,
                            normalizeTraditionalColumnAnchor: true,
                        },
                        pending.deferredTopBottom.blockAnchorTop,
                        pending.deferredTopBottom.paragraphAnchorLeft,
                        true,
                        pending.deferredTopBottom.sameColumnAnchorTop,
                        undoRecord
                    );
                    if (!pending.deferredTopBottom.isTraditional) {
                        recordTopBottomFlowBottomWriteForUndo(undoRecord, paragraphConfig);
                        __updateTopBottomCustomBlockFlowBottom(
                            paragraphConfig,
                            matchedTopBottom,
                            pending.deferredTopBottom.sectionTop
                        );
                    }
                }
            }

            if (
                undoRecord != null
                && pending != null
                && (pending.ownedEvaluated == null || pending.ownedEvaluated.drawings.size === 0)
                && (pending.deferredTopBottom == null || pending.deferredTopBottom.drawings.size === 0)
            ) {
                undoRecord.pendingFloatCommit = undefined;
            }

            if (handledIds.size < customBlockIds.size) {
                _positionAppendedLineDrawings(ctx, currentLine, glyphs, sectionBreakConfig, paragraphConfig, handledIds);
            }
        }
    }

    addGlyphToDivide(divide, glyphs, preOffsetLeft);
}

function _tryBreakNotAllowedFloatToNextColumn(
    ctx: ILayoutContext,
    lastPage: IDocumentSkeletonPage,
    currentLine: IDocumentSkeletonLine | undefined,
    lineGlyphs: IDocumentSkeletonGlyph[],
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    breakPointType: BreakPointType,
    defaultSpanMetrics?: IDefaultSpanMetrics
): boolean {
    const currentColumn = currentLine?.parent;
    if (currentLine == null || currentColumn == null) {
        return false;
    }
    const currentColumnTrack = getFloatColumnTrack(lastPage, currentColumn);
    if (!_hasNotAllowedFloatInGlyphs(ctx, lastPage, currentColumnTrack, glyphGroup, paragraphConfig)) {
        return false;
    }

    if (_hasColumnContentForFloatBreak(lastPage, currentColumn, currentLine)) {
        _popCommittedLine(ctx, currentColumn, paragraphConfig);
        setColumnFullState(currentColumn, true);
        const replayChunks = _splitGlyphsIntoReplayChunks(lineGlyphs);
        if (replayChunks.length === 0) {
            _columnOperator(
                ctx,
                glyphGroup,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                currentLine.paragraphStart,
                breakPointType,
                defaultSpanMetrics
            );
            return true;
        }
        _columnOperator(
            ctx,
            replayChunks[0],
            pages,
            sectionBreakConfig,
            paragraphConfig,
            currentLine.paragraphStart,
            BreakPointType.Normal,
            defaultSpanMetrics
        );
        for (let i = 1; i < replayChunks.length; i++) {
            _divideOperator(
                ctx,
                replayChunks[i],
                pages,
                sectionBreakConfig,
                paragraphConfig,
                false,
                BreakPointType.Normal,
                defaultSpanMetrics
            );
        }
        _divideOperator(
            ctx,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            false,
            breakPointType,
            defaultSpanMetrics
        );
        return true;
    }

    if (__hasFlowGlyph(lineGlyphs)) {
        // Line 0 already committed visible flow text in this column while the float is
        // forbidden here: keep Line 0 in place and move only the float's glyph group to
        // the next column so the float never overlays unwrapped text on this line.
        for (const lineDivide of currentLine.divides) {
            updateDivideInfo(lineDivide, {
                isFull: true,
            });
        }
        setColumnFullState(currentColumn, true);
        _columnOperator(
            ctx,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            false,
            breakPointType,
            defaultSpanMetrics
        );
        return true;
    }

    return false;
}

function _appendFittingGlyphs(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    divide: IDocumentSkeletonDivide,
    preOffsetLeft: number,
    breakPointType: BreakPointType,
    defaultSpanMetrics?: IDefaultSpanMetrics
): void {
    const lastPage = getLastPage(pages);
    const currentLine = divide.parent;
    if (currentLine?.parent?.parent && ctx.footnoteLayout && glyphGroup.some((glyph) => glyph.noteId)) {
        const bodyBottom = currentLine.parent.parent.top + currentLine.top + currentLine.lineHeight;
        const bodyLimit = ctx.footnoteLayout.getBodyLimit(lastPage, pages, sectionBreakConfig, bodyBottom, glyphGroup);
        if (bodyBottom > bodyLimit + LINE_LAYOUT_OVERFLOW_TOLERANCE) {
            const column = currentLine.parent;
            const cachedGlyphs = __getGlyphGroupByLine(currentLine);
            _popCommittedLine(ctx, column, paragraphConfig);
            const previousLine = column.lines[column.lines.length - 1];
            const previousBottom = column.parent!.top + (previousLine == null ? 0 : previousLine.top + previousLine.lineHeight);
            ctx.footnoteLayout.getBodyLimit(lastPage, pages, sectionBreakConfig, previousBottom);
            _pageOperator(ctx, [...cachedGlyphs, ...glyphGroup], pages, sectionBreakConfig, paragraphConfig, currentLine.paragraphStart, breakPointType, defaultSpanMetrics);
            return;
        }
    }
    const lineGlyphs = currentLine ? __getGlyphGroupByLine(currentLine) : [];
    if (_tryBreakNotAllowedFloatToNextColumn(
        ctx,
        lastPage,
        currentLine,
        lineGlyphs,
        glyphGroup,
        pages,
        sectionBreakConfig,
        paragraphConfig,
        breakPointType,
        defaultSpanMetrics
    )) {
        return;
    }
    if (currentLine?.parent &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        __isPositionedCustomBlockOnlyLine(lineGlyphs, paragraphConfig.paragraphNonInlineSkeDrawings) &&
        glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH && glyph.bBox.ba + glyph.bBox.bd > 0) &&
        ctx.viewModel.getSelfOrHeaderFooterViewModel(lastPage.segmentId).getParagraph(paragraphConfig.paragraphIndex) != null) {
        // The mark can arrive after a heightless anchor fragment. Re-layout the
        // complete paragraph so its real height also participates in pagination.
        _popCommittedLine(ctx, currentLine.parent, paragraphConfig);
        _lineOperator(ctx, [...lineGlyphs, ...glyphGroup], pages, sectionBreakConfig, paragraphConfig, currentLine.paragraphStart, breakPointType);
        return;
    }

    if (currentLine?.parent && __isNullLine(currentLine) && __hasFlowGlyph(glyphGroup)) {
        const cachedGlyphs = __getGlyphGroupByLine(currentLine);
        if (cachedGlyphs.length > 0 && cachedGlyphs.every((glyph) => glyph.streamType === DataStreamTreeTokenType.PAGE_BREAK)) {
            // A skipped rendered-page hint has no font metrics. Let the first real text
            // establish its line, including normal font leading and available page height.
            _popCommittedLine(ctx, currentLine.parent, paragraphConfig);
            _lineOperator(ctx, [...cachedGlyphs, ...glyphGroup], pages, sectionBreakConfig, paragraphConfig, currentLine.paragraphStart, breakPointType, defaultSpanMetrics);
            return;
        }
    }

    if (
        currentLine &&
        __isPositionedCustomBlockOnlyLine(lineGlyphs, paragraphConfig.paragraphNonInlineSkeDrawings) &&
        __hasFlowGlyph(glyphGroup)
    ) {
        for (const lineDivide of currentLine.divides) {
            updateDivideInfo(lineDivide, {
                isFull: true,
            });
        }
        _lineOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, false, breakPointType);
        return;
    }

    const reflowMetrics = currentLine
        ? _getExpandedLineMetrics(ctx, currentLine, lineGlyphs, glyphGroup, sectionBreakConfig, paragraphConfig)
        : undefined;
    if (currentLine && reflowMetrics) {
        // Rebuild the complete line with the incoming run's metrics.
        const spanGroupCached = lineGlyphs;
        const spanGroupCachedLen = spanGroupCached.length;
        let newGlyphGroup = [];
        let startIndex = 1;

        if (spanGroupCachedLen > 2 && spanGroupCached[0].glyphType === GlyphType.LIST) {
            newGlyphGroup = [spanGroupCached[0], spanGroupCached[1]];
            startIndex = 2;
        } else {
            newGlyphGroup = [spanGroupCached[0]];
        }
        const column = currentLine.parent!;

        const { paragraphStart: lineIsStart } = _popCommittedLine(ctx, column, paragraphConfig)!; // Delete the previous line and recalculate according to the maximum content height

        _lineOperator(
            ctx,
            newGlyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            lineIsStart,

            breakPointType,
            reflowMetrics
        );

        for (let i = startIndex; i < spanGroupCached.length; i++) {
            // TODO: @jocs Here you may see non-breakpoints appearing at the end of the line.
            _divideOperator(
                ctx,
                [spanGroupCached[i]],
                pages,
                sectionBreakConfig,
                paragraphConfig,
                isParagraphFirstShapedText,
                BreakPointType.Normal,
                reflowMetrics
            );
        }

        // Replaying a zero-height page hint can rebuild the line again.
        // Keep the complete mixed-run metrics throughout that replay.
        _divideOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, reflowMetrics);

        return;
    }

    _commitGlyphsToDivide(ctx, divide, glyphGroup, preOffsetLeft, sectionBreakConfig, paragraphConfig);
    updateDivideInfo(divide, { breakType: breakPointType });
}

function _partitionAppendedLineDrawings(
    glyphGroup: IDocumentSkeletonGlyph[],
    drawingsById: Map<string, IDocumentSkeletonDrawing>,
    excludeDrawingIds?: ReadonlySet<string>
): {
    nonFlowDrawings: IDocumentSkeletonDrawing[];
    relativeLineDrawings: IDocumentSkeletonDrawing[];
    topBottomDrawings: IDocumentSkeletonDrawing[];
    otherFlowDrawings: IDocumentSkeletonDrawing[];
} {
    const nonFlowDrawings: IDocumentSkeletonDrawing[] = [];
    const relativeLineDrawings: IDocumentSkeletonDrawing[] = [];
    const topBottomDrawings: IDocumentSkeletonDrawing[] = [];
    const otherFlowDrawings: IDocumentSkeletonDrawing[] = [];
    const seenDrawingIds = new Set<string>();

    for (const glyph of glyphGroup) {
        if (glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK || glyph.width !== 0 || glyph.drawingId == null) {
            continue;
        }
        if (seenDrawingIds.has(glyph.drawingId) || excludeDrawingIds?.has(glyph.drawingId)) {
            continue;
        }
        seenDrawingIds.add(glyph.drawingId);
        const drawing = drawingsById.get(glyph.drawingId);
        const drawingOrigin = drawing?.drawingOrigin;
        if (drawing == null || drawingOrigin == null || drawingOrigin.layoutType === PositionedObjectLayoutType.INLINE) {
            continue;
        }
        if (drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_NONE) {
            nonFlowDrawings.push(drawing);
        } else if (drawingOrigin.docTransform.positionV.relativeFrom === ObjectRelativeFromV.LINE) {
            relativeLineDrawings.push(drawing);
        } else if (drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
            topBottomDrawings.push(drawing);
        } else {
            otherFlowDrawings.push(drawing);
        }
    }

    return { nonFlowDrawings, relativeLineDrawings, topBottomDrawings, otherFlowDrawings };
}

function _positionAppendedLineDrawings(
    ctx: ILayoutContext,
    currentLine: IDocumentSkeletonLine,
    glyphGroup: IDocumentSkeletonGlyph[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    excludeDrawingIds?: ReadonlySet<string>
): void {
    const column = currentLine.parent;
    const drawingsById = paragraphConfig.paragraphNonInlineSkeDrawings;
    if (column == null || drawingsById == null || drawingsById.size === 0) {
        return;
    }

    const {
        nonFlowDrawings,
        relativeLineDrawings,
        topBottomDrawings,
        otherFlowDrawings,
    } = _partitionAppendedLineDrawings(glyphGroup, drawingsById, excludeDrawingIds);

    if (
        nonFlowDrawings.length === 0
        && relativeLineDrawings.length === 0
        && topBottomDrawings.length === 0
        && otherFlowDrawings.length === 0
    ) {
        return;
    }

    const paragraphAnchorLeft = __getParagraphAnchorLeft(
        sectionBreakConfig,
        paragraphConfig,
        paragraphConfig.paragraphStyle?.indentStart,
        column.parent?.parent?.type
    );
    const { pDrawingAnchor, paragraphIndex } = paragraphConfig;
    const lineUndoRecord = getCommittedLineUndoRecord(ctx, currentLine);

    if (nonFlowDrawings.length > 0) {
        const evaluated = __evaluateDrawingCandidates(
            ctx,
            currentLine.top,
            currentLine.lineHeight,
            column,
            {
                isParagraphFirstShapedText: true,
                normalizeTraditionalColumnAnchor: false,
            },
            pDrawingAnchor?.get(paragraphIndex)?.top,
            nonFlowDrawings,
            paragraphAnchorLeft
        );
        if (evaluated != null) {
            __commitEvaluatedDrawings(ctx, column, paragraphIndex, evaluated, {
                runRelayoutCheck: false,
                overwriteTopBottomPosition: false,
                applyLineAnchorLeftOverride: false,
                undoRecord: lineUndoRecord,
            });
        }
    }

    if (relativeLineDrawings.length > 0) {
        __updateAndPositionDrawings(
            ctx,
            currentLine.top,
            currentLine.lineHeight,
            column,
            relativeLineDrawings,
            paragraphIndex,
            {
                isParagraphFirstShapedText: true,
                normalizeTraditionalColumnAnchor: true,
            },
            undefined,
            paragraphAnchorLeft,
            false,
            undefined,
            lineUndoRecord
        );
    }

    if (topBottomDrawings.length > 0) {
        const isTraditional = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy);
        const fragmentAnchorTop = isTraditional
            ? getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)
            : undefined;
        const fallbackAnchorTop = pDrawingAnchor?.get(paragraphIndex)?.top ?? currentLine.top;
        __updateAndPositionDrawings(
            ctx,
            currentLine.top,
            currentLine.lineHeight,
            column,
            topBottomDrawings,
            paragraphIndex,
            {
                isParagraphFirstShapedText: true,
                normalizeTraditionalColumnAnchor: true,
            },
            fallbackAnchorTop,
            paragraphAnchorLeft,
            true,
            fragmentAnchorTop,
            lineUndoRecord
        );
    }

    if (otherFlowDrawings.length > 0) {
        __updateAndPositionDrawings(
            ctx,
            currentLine.top,
            currentLine.lineHeight,
            column,
            otherFlowDrawings,
            paragraphIndex,
            {
                isParagraphFirstShapedText: true,
                normalizeTraditionalColumnAnchor: true,
            },
            pDrawingAnchor?.get(paragraphIndex)?.top,
            paragraphAnchorLeft,
            false,
            undefined,
            lineUndoRecord
        );
    }
}

function _getExpandedLineMetrics(
    ctx: ILayoutContext,
    currentLine: IDocumentSkeletonLine,
    lineGlyphs: IDocumentSkeletonGlyph[],
    glyphGroup: IDocumentSkeletonGlyph[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig
): IDefaultSpanMetrics | undefined {
    if (__isNullLine(currentLine) || !__hasFlowGlyph(lineGlyphs)
        || isNonFlowFloatingAnchor(glyphGroup, paragraphConfig.paragraphNonInlineSkeDrawings)) {
        return;
    }
    const maxBox = getGlyphGroupFontBoundingBox(paragraphConfig.documentCompatibilityPolicy, lineGlyphs, glyphGroup);
    const { paragraphLineGapDefault, linePitch, lineSpacing, spacingRule, snapToGrid, gridType } =
        getLineHeightConfig(sectionBreakConfig, paragraphConfig);
    const { boundingBoxAscent, boundingBoxDescent } = maxBox;
    const visibleBox = lineGlyphs.some(__isStructuralTerminatorGlyph) || glyphGroup.some(__isStructuralTerminatorGlyph)
        ? getGlyphGroupFontBoundingBox(
            paragraphConfig.documentCompatibilityPolicy,
            lineGlyphs.filter((glyph) => !__isStructuralTerminatorGlyph(glyph)),
            glyphGroup.filter((glyph) => !__isStructuralTerminatorGlyph(glyph))
        )
        : maxBox;
    const { normalLineHeight: visibleNormalLineHeight, boundingBoxAscent: visibleAscent, boundingBoxDescent: visibleDescent } = visibleBox;
    const spanLineHeight = boundingBoxAscent + boundingBoxDescent;
    const hasInlineCustomBlock = [lineGlyphs, glyphGroup].some((group) => group.some((glyph) =>
        glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width !== 0
    ));
    const hasListGlyph = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && [lineGlyphs, glyphGroup].some((group) => group.some((glyph) => glyph.glyphType === GlyphType.LIST));
    const includeInlineParagraphLeading = hasInlineCustomBlock &&
        (spacingRule === SpacingRule.AUTO || !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy));
    let normalLineHeight = includeInlineParagraphLeading
        ? maxBox.normalLineHeight || paragraphConfig.paragraphMarkNormalLineHeight || 0
        : visibleNormalLineHeight;
    if (hasListGlyph) {
        normalLineHeight = getListTextLineHeight(paragraphConfig.documentCompatibilityPolicy, lineGlyphs, glyphGroup);
    }
    const drawingMLLineHeight = getDrawingMLNominalLineHeight([...lineGlyphs, ...glyphGroup], sectionBreakConfig, hasInlineCustomBlock);
    // Word compares a mixed marker/font box to the grid pitch at twip precision.
    const { contentHeight, paddingTop, paddingBottom } = getLineHeightMetrics(
        spanLineHeight,
        paragraphLineGapDefault,
        linePitch,
        gridType,
        lineSpacing,
        spacingRule,
        snapToGrid,
        paragraphConfig.useWordStyleLineHeight,
        !hasInlineCustomBlock && !hasListGlyph,
        hasInlineCustomBlock && !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
            ? undefined
            : normalLineHeight || undefined,
        hasListGlyph && Math.round(spanLineHeight * 15) >= Math.round(linePitch * 15),
        drawingMLLineHeight,
        sectionBreakConfig.renderConfig?.topAlignExactLineSpacing === BooleanNumber.TRUE,
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
    );

    // Extra font leading can change the line extent without changing its
    // font box. Keep the existing font-box tolerance for paragraph marks.
    const expandsFontLeading = spacingRule !== SpacingRule.EXACT && (normalLineHeight > spanLineHeight || hasInlineCustomBlock || hasListGlyph || drawingMLLineHeight != null) &&
        contentHeight + paddingTop + paddingBottom - currentLine.contentHeight -
        currentLine.paddingTop - currentLine.paddingBottom +
        (currentLine.borderTopSpace ?? 0) + (currentLine.borderBottomSpace ?? 0) > 1e-6;
    const paragraphEnd = lineGlyphs.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH) ||
        glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH);
    const expandsBorder = paragraphEnd && (paragraphConfig.borderBottomSpace ?? 0) > (currentLine.borderBottomSpace ?? 0);
    const expandsVisibleText = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && visibleAscent + visibleDescent - currentLine.contentHeight > 1e-6;

    const wrapAfterSpacing = _getLegacyParagraphWrapSpacing(ctx, paragraphConfig, paragraphEnd, currentLine.spaceBelowApply);
    const column = currentLine.parent;
    const section = column?.parent;
    const page = section?.parent;
    const clearsParagraphSpacing = wrapAfterSpacing > 0 && page && column && section &&
        calculateLineTopByDrawings(
            currentLine.lineHeight,
            currentLine.top,
            page,
            paragraphConfig.skeHeaders?.get(page.headerId)?.get(page.headerLayoutKey ?? page.pageWidth),
            paragraphConfig.skeFooters?.get(page.footerId)?.get(page.footerLayoutKey ?? page.pageWidth),
            column.left,
            column.width,
            section.top,
            0,
            wrapAfterSpacing
        ) > currentLine.top;
    const cellContinuationSpacingOverflows = paragraphEnd && !currentLine.paragraphStart &&
        page?.type === DocumentSkeletonPageType.CELL && section != null && column != null && column.lines.length > 1 &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        paragraphConfig.paragraphStyle?.afterAutoSpacing !== BooleanNumber.TRUE &&
        currentLine.top + currentLine.lineHeight + Math.max(0, currentLine.spaceBelowApply - currentLine.marginBottom) >
        section.height + 1e-6;

    if (contentHeight - currentLine.contentHeight > LINE_LAYOUT_OVERFLOW_TOLERANCE || expandsVisibleText || expandsFontLeading || expandsBorder || clearsParagraphSpacing || cellContinuationSpacingOverflows) {
        return {
            lineHeight: boundingBoxAscent + boundingBoxDescent,
            hasInlineCustomBlock,
            hasVisibleGlyph: [lineGlyphs, glyphGroup].some((group) => group.some((glyph) => glyph.ts?.hidden !== true)),
            hasListGlyph,
            normalLineHeight: normalLineHeight || undefined,
            drawingMLLineHeight,
            paragraphEnd,
        };
    }
}

function _getLegacyParagraphWrapSpacing(
    ctx: ILayoutContext,
    paragraphConfig: IParagraphConfig,
    paragraphEnd: boolean,
    spaceBelow: number = 0
): number {
    const mode = Number(ctx.dataModel.documentStyle.compatibilitySettings?.compatibilityMode);
    return paragraphEnd && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) && isLegacyWordCompatibilityMode(mode)
        ? Math.max(0, spaceBelow)
        : 0;
}

function getParagraphTabStops(
    ctx: ILayoutContext,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig
): ITabStop[] | undefined {
    const style = paragraphConfig.paragraphStyle;
    const stops = style?.tabStops;
    const noTabHangInd = ctx.dataModel.documentStyle.compatibilityFlags?.noTabHangInd;
    if (!isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) ||
        noTabHangInd === BooleanNumber.TRUE || !style?.hanging?.v) {
        return stops;
    }
    const { charSpace, defaultTabStop } = getCharSpaceConfig(sectionBreakConfig, paragraphConfig);
    const step = getCharSpaceApply(charSpace, defaultTabStop, sectionBreakConfig.gridType, style.snapToGrid);
    const hanging = getNumberUnitValue(style.hanging, step);
    const offset = getNumberUnitValue(style.indentStart, step);
    if (hanging <= 0 || !Number.isFinite(offset) || stops?.some((stop) => !stop.clear && stop.offset === offset)) {
        return stops;
    }
    // Word treats the hanging-indent position as a custom stop, ahead of the default grid.
    return [...(stops ?? []), { offset, alignment: TabStopAlignment.START }];
}

function isAlignmentTabStop(stop: ITabStop): boolean {
    return stop.alignment === TabStopAlignment.CENTER || stop.alignment === TabStopAlignment.END;
}

function getNextExplicitTabStop(tabStops: ITabStop[] | undefined, position: number): ITabStop | undefined {
    return tabStops?.filter((stop) => !stop.clear && stop.offset > position)
        .sort((left, right) => left.offset - right.offset)[0];
}

function getLastWordAlignmentTab(
    divide: IDocumentSkeletonDivide,
    paragraphConfig: IParagraphConfig,
    tabStops: ITabStop[] | undefined,
    columnTabTolerance: number
) {
    if (!tabStops?.length || paragraphConfig.paragraphStyle?.fixedTabStops === BooleanNumber.TRUE ||
        !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        return;
    }
    let index = -1;
    for (let i = divide.glyphGroup.length - 1; i >= 0; i--) {
        if (divide.glyphGroup[i].glyphType === GlyphType.TAB) {
            index = i;
            break;
        }
    }
    const tab = divide.glyphGroup[index];
    if (!tab || tab.ts?.positionedTab) {
        return;
    }
    const origin = divide.left + divide.paddingLeft;
    const start = origin + tab.left;
    const stop = getNextExplicitTabStop(tabStops, start);
    if (stop && isAlignmentTabStop(stop)) {
        const boundary = getExplicitTabBoundary(divide, paragraphConfig, origin, start, stop, columnTabTolerance);
        return { index, start, stop, boundary };
    }
}

function getLastVisibleGlyphIndexAfterTab(glyphs: IDocumentSkeletonGlyph[], tabIndex: number): number {
    let last = glyphs.length - 1;
    while (last > tabIndex && (glyphs[last].width === 0 || !glyphs[last].content.trim())) {
        last -= 1;
    }
    return last;
}

function tryMoveWordAlignmentTabToNextLine(
    divide: IDocumentSkeletonDivide,
    followingGlyphs: IDocumentSkeletonGlyph[],
    alignmentTab: NonNullable<ReturnType<typeof getLastWordAlignmentTab>>
): IDocumentSkeletonGlyph[] | undefined {
    const { index } = alignmentTab;
    const glyphs = divide.glyphGroup;
    if (getLastVisibleGlyphIndexAfterTab(glyphs, index) !== index) {
        return;
    }
    // The break is before the tab, provided the old divide has something to
    // keep. On an empty line the usual long-word fallback makes progress.
    const hasTextBefore = glyphs.slice(0, index).some((glyph) => glyph.width > 0);
    const hasTextAfter = followingGlyphs.some((glyph) => glyph.width > 0 && glyph.content.trim());
    if (hasTextBefore && hasTextAfter) {
        return [...glyphs.splice(index), ...followingGlyphs];
    }
}

function alignWordTabOnSealedDivide(
    divide: IDocumentSkeletonDivide,
    alignmentTab: NonNullable<ReturnType<typeof getLastWordAlignmentTab>>
): void {
    const { index, start, stop, boundary } = alignmentTab;
    const glyphs = divide.glyphGroup;
    const tab = glyphs[index];
    if (!tab || tab.tabAlignedNumberWidth != null) {
        return;
    }
    const last = getLastVisibleGlyphIndexAfterTab(glyphs, index);
    if (last <= index) {
        return;
    }
    // Only the part of the field that stayed in this divide contributes to alignment.
    const lastGlyph = glyphs[last];
    const visibleWidth = lastGlyph.left + lastGlyph.width - tab.left - tab.width;
    const width = Math.max(0, getWordAlignmentTabOffset(stop, start, visibleWidth, boundary) - start);
    const delta = width - tab.width;
    tab.width = width;
    tab.bBox.width = width;
    for (let indexAfterTab = index + 1; indexAfterTab < glyphs.length; indexAfterTab++) {
        glyphs[indexAfterTab].left += delta;
    }
}

function _adjustIncomingTabStops(
    divide: IDocumentSkeletonDivide,
    glyphs: IDocumentSkeletonGlyph[],
    offsetLeft: number,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    tabStops: ITabStop[] | undefined,
    columnTabTolerance: number,
    allowNumericTabOverflow: boolean
): boolean {
    if (!isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) ||
        !glyphs.some((glyph) => glyph.glyphType === GlyphType.TAB)) {
        return false;
    }
    const { charSpace, defaultTabStop } = getCharSpaceConfig(sectionBreakConfig, paragraphConfig);
    const step = getCharSpaceApply(charSpace, defaultTabStop, sectionBreakConfig.gridType, paragraphConfig.paragraphStyle?.snapToGrid);
    if (!Number.isFinite(step) || step <= 0) {
        return false;
    }
    const origin = divide.left + divide.paddingLeft;
    const allowWordAlignment = paragraphConfig.paragraphStyle?.fixedTabStops !== BooleanNumber.TRUE;
    let wrapTab = false;
    let position = origin + offsetLeft;
    for (const glyph of glyphs) {
        const positionedWidth = glyph.ts?.positionedTab == null
            ? undefined
            : getPositionedTabWidth(divide, glyph, position - divide.left - divide.paddingLeft);
        if (positionedWidth != null && positionedWidth > 0) {
            glyph.width = positionedWidth;
            glyph.bBox.width = positionedWidth;
        } else if (glyph.glyphType === GlyphType.TAB && glyph.ts?.positionedTab == null) {
            const stop = getNextExplicitTabStop(tabStops, position);
            // Resolve before fitting: a provisional default-width tab can create a false line break.
            if (stop) {
                const followingWidth = glyph.tabAlignedTextWidth ?? 0;
                const width = getExplicitTabOffset(divide, paragraphConfig, origin, position, stop, followingWidth, columnTabTolerance, glyph, allowNumericTabOverflow) - position;
                const wordAlignment = allowWordAlignment && isAlignmentTabStop(stop);
                if (width > 0 || wordAlignment) {
                    glyph.width = Math.max(0, width);
                    glyph.tabLeader = stop.leader;
                }
                const fullColumnWidth = divide.parent?.parent?.width ?? divide.width;
                if (wordAlignment && width <= 0 && glyph.tabFirstTokenWidth && position > origin &&
                    glyph.tabFirstTokenWidth <= fullColumnWidth &&
                    !(allowNumericTabOverflow && glyph.tabAlignedNumberWidth != null)) {
                    const boundary = getExplicitTabBoundary(divide, paragraphConfig, origin, position, stop, columnTabTolerance);
                    wrapTab ||= position + glyph.tabFirstTokenWidth > Math.max(origin + divide.width, boundary);
                }
            } else {
                // Default stops are a grid measured from the column/cell origin, not fixed-width spaces.
                glyph.width = (Math.floor(position / step) + 1) * step - position;
            }
            glyph.bBox.width = glyph.width;
        }
        position += glyph.width;
    }
    return wrapTab;
}

function getPositionedTabWidth(divide: IDocumentSkeletonDivide, tabGlyph: IDocumentSkeletonGlyph, offset: number): number | undefined {
    const positionedTab = tabGlyph.ts?.positionedTab;
    const line = divide.parent;
    if (positionedTab == null || line?.parent == null) {
        return;
    }
    const columnWidth = line.parent.width;
    const start = positionedTab.relativeTo === 'indent' ? line.paragraphPaddingLeft ?? 0 : 0;
    const end = columnWidth - (positionedTab.relativeTo === 'indent' ? line.paragraphPaddingRight ?? 0 : 0);
    const followingWidth = tabGlyph.tabAlignedTextWidth ?? 0;
    let target = start;
    if (positionedTab.alignment === TabStopAlignment.END) {
        target = end - followingWidth;
    } else if (positionedTab.alignment === TabStopAlignment.CENTER) {
        target = (start + end - followingWidth) / 2;
    }
    return target - divide.left - divide.paddingLeft - offset;
}

function getExplicitTabBoundary(divide: IDocumentSkeletonDivide, paragraphConfig: IParagraphConfig, origin: number, tabStart: number, stop: ITabStop, columnTabTolerance: number): number {
    const boundary = origin + divide.width;
    const line = divide.parent;
    const columnWidth = line?.parent?.width;
    const rightIndent = line?.paragraphPaddingRight ?? 0;
    // A tab can extend past the right indent only if it starts inside the paragraph.
    if (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        paragraphConfig.paragraphStyle?.fixedTabStops !== BooleanNumber.TRUE &&
        rightIndent > 0 &&
        tabStart <= boundary + 1e-6 &&
        stop.offset > boundary &&
        columnWidth != null && stop.offset <= columnWidth + columnTabTolerance + 1e-6 &&
        Math.abs(boundary - (columnWidth - rightIndent)) < 1e-6) {
        return columnWidth;
    }
    return boundary;
}

function getExplicitTabOffset(
    divide: IDocumentSkeletonDivide,
    paragraphConfig: IParagraphConfig,
    origin: number,
    tabStart: number,
    stop: ITabStop,
    followingWidth: number,
    columnTabTolerance: number,
    tab: IDocumentSkeletonGlyph,
    allowNumericTabOverflow: boolean
): number {
    const { tabAlignedNumberWidth: numberWidth } = tab;
    const boundary = getExplicitTabBoundary(divide, paragraphConfig, origin, tabStart, stop, columnTabTolerance);
    const target = Math.min(stop.offset, boundary);
    if (stop.alignment === TabStopAlignment.END &&
        numberWidth != null && numberWidth > 0 && numberWidth <= divide.width &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        paragraphConfig.paragraphStyle?.fixedTabStops !== BooleanNumber.TRUE &&
        tabStart <= target && target - followingWidth < tabStart &&
        (allowNumericTabOverflow || tabStart + numberWidth <= boundary + 1e-6)) {
        // A page list can wrap after its first number when the whole list cannot align to the stop.
        return Math.max(tabStart, target - numberWidth);
    }
    if (isAlignmentTabStop(stop) && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        paragraphConfig.paragraphStyle?.fixedTabStops !== BooleanNumber.TRUE) {
        return getWordAlignmentTabOffset(stop, tabStart, followingWidth, boundary);
    }
    if (stop.alignment === TabStopAlignment.END) {
        return target - followingWidth;
    }
    if (stop.alignment === TabStopAlignment.CENTER) {
        return Math.min(target - followingWidth / 2, boundary - followingWidth);
    }
    return target;
}

function getWordAlignmentTabOffset(stop: ITabStop, tabStart: number, fieldWidth: number, boundary: number): number {
    const alignmentWidth = stop.alignment === TabStopAlignment.CENTER ? fieldWidth / 2 : fieldWidth;
    // The column boundary remains the usable stop for imported positions just
    // outside the column, including the permitted legacy twip roundoff.
    const offset = Math.min(stop.offset, boundary) - alignmentWidth;
    return offset + fieldWidth > boundary && offset > tabStart
        ? boundary - fieldWidth
        : offset;
}

function getExplicitTabFitWidth(
    divide: IDocumentSkeletonDivide,
    glyphs: IDocumentSkeletonGlyph[],
    offsetLeft: number,
    paragraphConfig: IParagraphConfig,
    tabStops: ITabStop[] | undefined,
    columnTabTolerance: number,
    allowNumericTabOverflow: boolean
): number {
    if (!isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        return divide.width;
    }
    const origin = divide.left + divide.paddingLeft;
    let tab: IDocumentSkeletonGlyph | undefined;
    let tabLeft = 0;
    for (const glyph of divide.glyphGroup) {
        if (glyph.glyphType === GlyphType.TAB) {
            tab = glyph;
            tabLeft = origin + glyph.left;
        }
    }
    let position = origin + offsetLeft;
    for (const glyph of glyphs) {
        if (glyph.glyphType === GlyphType.TAB) {
            tab = glyph;
            tabLeft = position;
        }
        position += glyph.width;
    }
    if (tab == null || tab.ts?.positionedTab != null) {
        return divide.width;
    }
    const tabStart = tabLeft;
    const stop = getNextExplicitTabStop(tabStops, tabStart);
    if (stop == null) {
        return divide.width;
    }
    const boundary = getExplicitTabBoundary(divide, paragraphConfig, origin, tabStart, stop, columnTabTolerance);
    const numberWidth = tab.tabAlignedNumberWidth;
    // Older Word modes let the first numeric group extend beyond the right margin.
    const overflowEdge = allowNumericTabOverflow && stop.alignment === TabStopAlignment.END &&
        paragraphConfig.paragraphStyle?.fixedTabStops !== BooleanNumber.TRUE &&
        tabStart <= Math.min(stop.offset, boundary) && numberWidth != null && numberWidth <= divide.width
        ? tabStart + numberWidth
        : boundary;
    return Math.max(divide.width, boundary - origin, overflowEdge - origin);
}

function _adjustExplicitTabStop(
    divide: IDocumentSkeletonDivide,
    followingGlyphs: IDocumentSkeletonGlyph[],
    paragraphConfig: IParagraphConfig,
    tabStops = paragraphConfig.paragraphStyle?.tabStops,
    columnTabTolerance = 1 / 15,
    allowNumericTabOverflow = false
): void {
    let tabIndex = divide.glyphGroup.length - 1;
    while (tabIndex >= 0 && isCustomRangeMarker(divide.glyphGroup[tabIndex])) {
        tabIndex -= 1;
    }
    const tabGlyph = divide.glyphGroup[tabIndex];
    if (tabGlyph?.glyphType !== GlyphType.TAB) {
        return;
    }
    const previousWidth = tabGlyph.width;

    const positionedTab = tabGlyph.ts?.positionedTab;
    if (positionedTab != null) {
        const width = getPositionedTabWidth(divide, tabGlyph, tabGlyph.left);
        if (width != null && width > 0) {
            tabGlyph.width = width;
            tabGlyph.bBox.width = width;
            tabGlyph.tabLeader = positionedTab.leader;
            shiftTrailingRangeMarkers(divide.glyphGroup, tabIndex, width - previousWidth);
        }
        return;
    }

    if (!tabStops?.length) {
        return;
    }

    const usesFixedTabStops = paragraphConfig.paragraphStyle?.fixedTabStops === BooleanNumber.TRUE;
    const origin = !usesFixedTabStops && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        ? divide.left + divide.paddingLeft
        : 0;
    const tabLeft = origin + tabGlyph.left;
    const sortedTabStops = [...tabStops].filter(({ clear }) => !clear).sort((left, right) => left.offset - right.offset);
    const tabStop = usesFixedTabStops
        ? sortedTabStops[divide.glyphGroup.filter((glyph) => glyph.glyphType === GlyphType.TAB).length - 1]
        : sortedTabStops.find(({ offset }) => offset > tabLeft);
    if (!tabStop) {
        return;
    }

    const followingWidth = tabGlyph.tabAlignedTextWidth
        ?? followingGlyphs.reduce((width, glyph) => width + glyph.width, 0);

    const width = getExplicitTabOffset(divide, paragraphConfig, origin, tabLeft, tabStop, followingWidth, columnTabTolerance, tabGlyph, allowNumericTabOverflow) - tabLeft;
    const canCollapse = usesFixedTabStops ||
        (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
            isAlignmentTabStop(tabStop));
    if (width <= 0 && !canCollapse) {
        return;
    }

    const tabWidth = Math.max(0, width);
    tabGlyph.width = tabWidth;
    tabGlyph.bBox.width = tabWidth;
    tabGlyph.tabLeader = tabStop.leader;
    shiftTrailingRangeMarkers(divide.glyphGroup, tabIndex, tabWidth - previousWidth);
}

function isCustomRangeMarker(glyph: IDocumentSkeletonGlyph | undefined): boolean {
    return glyph?.width === 0 &&
        (glyph.raw === DataStreamTreeTokenType.CUSTOM_RANGE_START || glyph.raw === DataStreamTreeTokenType.CUSTOM_RANGE_END);
}

function shiftTrailingRangeMarkers(glyphs: IDocumentSkeletonGlyph[], tabIndex: number, delta: number): void {
    if (!delta) {
        return;
    }
    for (let index = tabIndex + 1; index < glyphs.length; index += 1) {
        glyphs[index].left += delta;
    }
}

function getListTextLineHeight(
    policy: IParagraphConfig['documentCompatibilityPolicy'],
    ...groups: IDocumentSkeletonGlyph[][]
): number {
    // Word expands the line to fit the marker, but scales extra leading by the text font.
    const metrics = getGlyphGroupFontBoundingBox(policy, ...groups.map((group) => group.filter((glyph) => glyph.glyphType !== GlyphType.LIST)));
    return Math.max(metrics.normalLineHeight, metrics.boundingBoxAscent + metrics.boundingBoxDescent);
}

function _getStructuralLineFlags(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    lastPage: IDocumentSkeletonPage,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    preLine: IDocumentSkeletonLine | undefined
) {
    const { paragraphStyle: originParagraphStyle = {}, paragraphNonInlineSkeDrawings, skeTablesInParagraph, paragraphIndex } = paragraphConfig;
    // Floating objects do not consume a line, but their authored paragraph mark does.
    // A temporary anchor fragment preceding text in the same paragraph has no such mark.
    const hasAuthoredParagraphMark = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH && glyph.bBox.ba + glyph.bBox.bd > 0) &&
        ctx.viewModel.getSelfOrHeaderFooterViewModel(lastPage.segmentId).getParagraph(paragraphIndex) != null;
    const isZeroWidthNonFlowFloatingAnchorLine = !hasAuthoredParagraphMark &&
        isNonFlowFloatingAnchor(glyphGroup, paragraphNonInlineSkeDrawings);
    // Imported tables have a structural terminator in addition to any authored following paragraph.
    const isStructuralTableAnchorLine = isParagraphFirstShapedText &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!) &&
        (skeTablesInParagraph?.length ?? 0) > 0 &&
        glyphGroup.length > 0 &&
        glyphGroup.every(__isStructuralTerminatorGlyph) &&
        ctx.viewModel.getSelfOrHeaderFooterViewModel(lastPage.segmentId).getParagraph(paragraphIndex) == null;
    // A frame's table continuation is structural, but authored blank paragraphs
    // elsewhere in the same frame still contribute their normal spacing.
    const isEmptyFramedParagraph = isParagraphFirstShapedText &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!) &&
        (originParagraphStyle.paragraphFrame === BooleanNumber.TRUE ||
            (originParagraphStyle.paragraphFrame != null && typeof originParagraphStyle.paragraphFrame === 'object' &&
                (skeTablesInParagraph?.length ?? 0) > 0)) &&
        glyphGroup.length > 0 &&
        glyphGroup.every(__isStructuralTerminatorGlyph);
    // A standalone manual page boundary must not overflow as an empty line
    // before the break is applied. Authored blank paragraphs remain normal lines.
    const isStandalonePageBoundary = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        !(lastPage.type === DocumentSkeletonPageType.CELL && preLine == null &&
            glyphGroup.some((glyph) => __isStructuralTerminatorGlyph(glyph) && glyph.bBox.ba + glyph.bBox.bd > 0)) &&
        paragraphConfig.bulletSkeleton == null &&
        glyphGroup.some((glyph) => glyph.raw === DataStreamTreeTokenType.PAGE_BREAK) &&
        glyphGroup.every((glyph) => glyph.raw === DataStreamTreeTokenType.PAGE_BREAK ||
            __isStructuralTerminatorGlyph(glyph) || isCustomRangeMarker(glyph));
    const body = ctx.viewModel?.getBody?.();
    // A standalone continuous section mark ends the section without another text line.
    const isEmptyContinuousSectionParagraph = isParagraphFirstShapedText &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        lastPage.type === DocumentSkeletonPageType.BODY &&
        paragraphConfig.bulletSkeleton == null &&
        glyphGroup.length > 0 && glyphGroup.every(__isStructuralTerminatorGlyph) &&
        body?.sectionBreaks?.some((section) => section.sectionType === SectionType.CONTINUOUS &&
            section.startIndex === paragraphIndex + 1 && section.startIndex < body.dataStream.length - 1) === true;
    return {
        hasAuthoredParagraphMark,
        isZeroWidthNonFlowFloatingAnchorLine,
        isStructuralTableAnchorLine,
        isEmptyFramedParagraph,
        isStandalonePageBoundary,
        isEmptyContinuousSectionParagraph,
    };
}

function _isPositionedCustomBlockOnly(
    glyphGroup: IDocumentSkeletonGlyph[],
    paragraphNonInlineSkeDrawings: IParagraphConfig['paragraphNonInlineSkeDrawings'],
    hasAuthoredParagraphMark: boolean
): boolean {
    return !hasAuthoredParagraphMark && glyphGroup.length > 0 &&
        paragraphNonInlineSkeDrawings != null &&
        paragraphNonInlineSkeDrawings.size > 0 &&
        glyphGroup.every((glyph) => {
            if (!glyph) {
                return false;
            }

            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK) {
                return [...paragraphNonInlineSkeDrawings.values()].some((drawing) => drawing.drawingId === glyph.drawingId);
            }

            return glyph.streamType === DataStreamTreeTokenType.PARAGRAPH || glyph.raw === DataStreamTreeTokenType.PARAGRAPH;
        });
}

function _shouldSuppressPageTopSpacing(
    lastPage: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    paragraphConfig: IParagraphConfig,
    preLine: IDocumentSkeletonLine | undefined,
    firstPageNumber: number,
    startsSection: boolean,
    wordCompatibilityMode: number
): boolean {
    return isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!) &&
        lastPage.pageNumber > firstPageNumber &&
        !startsSection &&
        !(lastPage.type === DocumentSkeletonPageType.BODY && !paragraphConfig.isInsideTable &&
            paragraphConfig.paragraphStyle?.pageBreakBefore === BooleanNumber.TRUE &&
            wordCompatibilityMode > 0 && wordCompatibilityMode < 15) &&
        lastPage.type !== DocumentSkeletonPageType.HEADER &&
        lastPage.type !== DocumentSkeletonPageType.FOOTER &&
        (!paragraphConfig.isInsideTable || lastPage.type === DocumentSkeletonPageType.CELL) &&
        (preLine == null || (preLine.top === 0 && preLine.lineHeight === 0 &&
            !__hasFlowGlyph(__getGlyphGroupByLine(preLine)))) &&
        (column.parent?.top ?? 0) === 0;
}

function _collapseSectionBeforeSpacing(ctx: ILayoutContext, previousParagraphIndex: number, marginTop: number): number {
    // Word collapses before-spacing against the preceding section's final paragraph.
    for (let index = ctx.skeleton.pages.length - 1; index >= 0; index--) {
        const previousPage = ctx.skeleton.pages[index];
        const previousColumns = getLastSection(previousPage)?.columns ?? [];
        const previousLine = previousColumns.slice().reverse().map(getLastLineByColumn).find((line) => line != null);
        if (previousLine) {
            return previousLine.paragraphIndex === previousParagraphIndex
                ? Math.max(0, marginTop - previousLine.spaceBelowApply)
                : marginTop;
        }
    }
    return marginTop;
}

function _snapPreviousParagraphLineToGrid(
    preLine: IDocumentSkeletonLine | undefined,
    paragraphConfig: IParagraphConfig,
    lineConfig: ReturnType<typeof getLineHeightConfig>,
    snapMultilineParagraphToWholeGrid: boolean
) {
    const { paragraphIndex } = paragraphConfig;
    const { paragraphLineGapDefault, linePitch, gridType, lineSpacing, spacingRule, snapToGrid } = lineConfig;
    if (snapMultilineParagraphToWholeGrid && preLine?.paragraphIndex === paragraphIndex) {
        const preLineGlyphs = __getGlyphGroupByLine(preLine);
        const preLineHasInlineCustomBlock = preLineGlyphs.some(
            (glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width !== 0
        );
        if (__hasFlowGlyph(preLineGlyphs) && !preLineHasInlineCustomBlock) {
            const preLineMetrics = getLineHeightMetrics(
                preLine.contentHeight,
                paragraphLineGapDefault,
                linePitch,
                gridType,
                lineSpacing,
                spacingRule,
                snapToGrid,
                paragraphConfig.useWordStyleLineHeight,
                true,
                undefined,
                true
            );
            const heightDelta = preLineMetrics.lineSpacingApply -
                (preLine.paddingTop + preLine.contentHeight + preLine.paddingBottom);
            if (heightDelta > LINE_LAYOUT_OVERFLOW_TOLERANCE) {
                preLine.paddingTop += heightDelta / 2;
                preLine.paddingBottom += heightDelta / 2;
                preLine.lineHeight += heightDelta;
            }
        }
    }
}

function _getParagraphContentMetrics(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    lastPage: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    const preLine = getLastLineByColumn(column);

    const { boundingBoxAscent, boundingBoxDescent, normalLineHeight: glyphNormalLineHeight } = getGlyphGroupFontBoundingBox(
        paragraphConfig.documentCompatibilityPolicy,
        glyphGroup
    );
    const glyphLineHeight = defaultSpanMetrics?.lineHeight || (boundingBoxAscent + boundingBoxDescent);
    const hasListGlyph = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && (defaultSpanMetrics?.hasListGlyph || glyphGroup.some((glyph) => glyph.glyphType === GlyphType.LIST));
    const ascent = boundingBoxAscent;
    const descent = boundingBoxDescent;

    const {
        paragraphStyle: originParagraphStyle = {},
        paragraphNonInlineSkeDrawings,
        paragraphIndex,
    } = paragraphConfig;
    const {
        hasAuthoredParagraphMark,
        isZeroWidthNonFlowFloatingAnchorLine,
        isStructuralTableAnchorLine,
        isEmptyFramedParagraph,
        isStandalonePageBoundary,
        isEmptyContinuousSectionParagraph,
    } = _getStructuralLineFlags(ctx, glyphGroup, lastPage, paragraphConfig, isParagraphFirstShapedText, preLine);
    const { namedStyleType } = originParagraphStyle;
    const namedStyle = namedStyleType !== undefined ? NAMED_STYLE_SPACE_MAP[namedStyleType] : null;
    const paragraphStyle = {
        ...originParagraphStyle,
        spaceAbove: originParagraphStyle.spaceAbove ?? namedStyle?.spaceAbove,
        spaceBelow: originParagraphStyle.spaceBelow ?? namedStyle?.spaceBelow,
    };

    const {
        spaceAbove,
        spaceBelow,
    } = paragraphStyle;

    const {
        paragraphLineGapDefault,
        linePitch,
        lineSpacing,
        spacingRule,
        snapToGrid,
        gridType,
    } = getLineHeightConfig(
        sectionBreakConfig,
        paragraphConfig
    );
    const hasInlineCustomBlock = defaultSpanMetrics?.hasInlineCustomBlock ||
        glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width !== 0);
    const fontLineHeight = hasInlineCustomBlock && spacingRule !== SpacingRule.AUTO &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        ? getGlyphGroupFontBoundingBox(
            paragraphConfig.documentCompatibilityPolicy,
            glyphGroup.filter((glyph) => !__isStructuralTerminatorGlyph(glyph))
        ).normalLineHeight
        : glyphNormalLineHeight;
    const normalLineHeight = Math.max(
        defaultSpanMetrics?.normalLineHeight ?? 0,
        hasListGlyph ? getListTextLineHeight(paragraphConfig.documentCompatibilityPolicy, glyphGroup) : fontLineHeight
    ) || (hasInlineCustomBlock ? paragraphConfig.paragraphMarkNormalLineHeight : undefined);
    const snapMultilineParagraphToWholeGrid = snapToGrid === BooleanNumber.TRUE &&
        !isParagraphFirstShapedText &&
        !hasInlineCustomBlock &&
        reachesNextDocumentGridLine(lineSpacing, getNumberUnitValue(spaceBelow, lineSpacing), linePitch) &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!);
    const positionedCustomBlockOnly = _isPositionedCustomBlockOnly(glyphGroup, paragraphNonInlineSkeDrawings, hasAuthoredParagraphMark);
    const drawingMLLineHeight = defaultSpanMetrics?.drawingMLLineHeight ??
        getDrawingMLNominalLineHeight(glyphGroup, sectionBreakConfig, hasInlineCustomBlock);
    let { paddingTop, paddingBottom, contentHeight, lineSpacingApply } = getLineHeightMetrics(
        glyphLineHeight,
        paragraphLineGapDefault,
        linePitch,
        gridType,
        lineSpacing,
        spacingRule,
        snapToGrid,
        paragraphConfig.useWordStyleLineHeight,
        !hasInlineCustomBlock && !hasListGlyph,
        hasInlineCustomBlock && !isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
            ? undefined
            : normalLineHeight,
        snapMultilineParagraphToWholeGrid || (
            hasInlineCustomBlock && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy!)
        ) || (hasListGlyph && Math.round(glyphLineHeight * 15) >= Math.round(linePitch * 15)),
        drawingMLLineHeight,
        sectionBreakConfig.renderConfig?.topAlignExactLineSpacing === BooleanNumber.TRUE,
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
    );
    const wordAutoLeading = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        && spacingRule === SpacingRule.AUTO && lineSpacing > 1
        && (snapToGrid === BooleanNumber.FALSE || (gridType !== GridType.LINES && gridType !== GridType.LINES_AND_CHARS))
        ? Math.max(0, lineSpacingApply - contentHeight)
        : 0;
    if (wordAutoLeading > 0) {
        // Keep natural font leading centered; additional multiple-line leading goes below it.
        const naturalFontLeading = Math.min(wordAutoLeading, Math.max(0, (normalLineHeight ?? 0) - contentHeight));
        paddingTop = naturalFontLeading / 2;
        paddingBottom = wordAutoLeading - paddingTop;
    }
    const drawingMLBaselineHeight = !positionedCustomBlockOnly && !isZeroWidthNonFlowFloatingAnchorLine &&
        drawingMLLineHeight != null && (spacingRule === SpacingRule.EXACT || (spacingRule === SpacingRule.AUTO && lineSpacing > 1)) &&
        (snapToGrid === BooleanNumber.FALSE || (gridType !== GridType.LINES && gridType !== GridType.LINES_AND_CHARS))
        ? lineSpacingApply
        : undefined;
    if (drawingMLBaselineHeight != null) {
        paddingTop = getDrawingMLLineBaseline(drawingMLBaselineHeight, ascent, descent) - ascent;
        paddingBottom = lineSpacingApply - contentHeight - paddingTop;
    }

    _snapPreviousParagraphLineToGrid(
        preLine,
        paragraphConfig,
        getLineHeightConfig(sectionBreakConfig, paragraphConfig),
        snapMultilineParagraphToWholeGrid
    );

    if (positionedCustomBlockOnly) {
        paddingTop = 0;
        paddingBottom = 0;
        contentHeight = 0.01;
        lineSpacingApply = 0.01;
    }

    return {
        preLine,
        paragraphIndex,
        paragraphStyle,
        spaceAbove,
        spaceBelow,
        spacingRule,
        gridType,
        snapToGrid,
        hasInlineCustomBlock,
        positionedCustomBlockOnly,
        drawingMLLineHeight,
        drawingMLBaselineHeight,
        isZeroWidthNonFlowFloatingAnchorLine,
        isStructuralTableAnchorLine,
        isEmptyFramedParagraph,
        isStandalonePageBoundary,
        isEmptyContinuousSectionParagraph,
        paddingTop,
        paddingBottom,
        contentHeight,
        normalLineHeight,
        lineSpacingApply,
    };
}

function _getParagraphLineMetrics(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    lastPage: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    const metrics = _getParagraphContentMetrics(
        ctx,
        glyphGroup,
        lastPage,
        column,
        sectionBreakConfig,
        paragraphConfig,
        isParagraphFirstShapedText,
        defaultSpanMetrics
    );
    const {
        preLine,
        paragraphIndex,
        paragraphStyle,
        spaceAbove,
        spaceBelow,
        spacingRule,
        gridType,
        snapToGrid,
        hasInlineCustomBlock,
        positionedCustomBlockOnly,
        drawingMLLineHeight,
        drawingMLBaselineHeight,
        isZeroWidthNonFlowFloatingAnchorLine,
        isStructuralTableAnchorLine,
        isEmptyFramedParagraph,
        isStandalonePageBoundary,
        isEmptyContinuousSectionParagraph,
        normalLineHeight,
    } = metrics;
    let { paddingTop, paddingBottom, contentHeight, lineSpacingApply } = metrics;

    const isHiddenParagraph = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        !defaultSpanMetrics?.hasVisibleGlyph &&
        glyphGroup.length > 0 && glyphGroup.every((glyph) => glyph.ts?.hidden === true);
    const suppressCellAutoSpaceAbove = lastPage.type === DocumentSkeletonPageType.CELL && preLine == null &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        paragraphStyle.beforeAutoSpacing === BooleanNumber.TRUE;
    const suppressHtmlAutoSpaceAbove = paragraphStyle.beforeAutoSpacing === BooleanNumber.TRUE &&
        (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) || paragraphConfig.documentCompatibilityPolicy?.mode === 'modern') &&
        ctx.dataModel.documentStyle.compatibilityFlags?.doNotUseHTMLParagraphAutoSpacing !== BooleanNumber.TRUE &&
        (preLine == null || (preLine.top === 0 && preLine.lineHeight === 0 && !__hasFlowGlyph(__getGlyphGroupByLine(preLine)))) &&
        (column.parent?.top ?? 0) === 0;
    const firstPageNumber = lastPage.type === DocumentSkeletonPageType.BODY ? sectionBreakConfig.pageNumberStart ?? 1 : 1;
    const startingSection = lastPage.type === DocumentSkeletonPageType.BODY && preLine == null
        ? ctx.viewModel.getChildren().find((section, index) => index > 0 && section.children[0]?.endIndex === paragraphIndex)
        : undefined;
    const hasInlineTableBoundary = isParagraphFirstShapedText &&
        paragraphConfig.skeTablesInParagraph?.find((item) => !item.hasPositioned)?.table.tableSource.textWrap === TableTextWrapType.NONE;
    // Inline tables are attached to the following paragraph in the view model.
    // Spacing on opposite sides of that table must not collapse together.
    const spaceBeforeTable = hasInlineTableBoundary ? Math.max(0, preLine?.spaceBelowApply ?? 0) : 0;
    let { marginTop, spaceBelowApply } = isHiddenParagraph
        ? { marginTop: 0, spaceBelowApply: preLine?.spaceBelowApply ?? 0 }
        : __getParagraphSpace(
            sectionBreakConfig.documentCompatibilityPolicy?.mode === 'drawingml' ||
            (isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
                ctx.dataModel?.documentStyle.compatibilityFlags?.doNotUseHTMLParagraphAutoSpacing === BooleanNumber.TRUE),
            lineSpacingApply,
            suppressCellAutoSpaceAbove || suppressHtmlAutoSpaceAbove ? undefined : spaceAbove,
            spaceBelow,
            isParagraphFirstShapedText,
            hasInlineTableBoundary ? undefined : preLine,
            !hasInlineTableBoundary && _shouldSuppressPageTopSpacing(lastPage, column, paragraphConfig, preLine, firstPageNumber, startingSection != null, Number(ctx.dataModel?.documentStyle.compatibilitySettings?.compatibilityMode)),
            drawingMLLineHeight,
            isTraditionalDocumentCompatibility(sectionBreakConfig.documentCompatibilityPolicy)
        );

    if (preLine) {
        marginTop += sectionBreakConfig.lineGap ?? 0;
    }

    if (startingSection && marginTop > 0 && isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        marginTop = _collapseSectionBeforeSpacing(ctx, startingSection.children[0].startIndex - 2, marginTop);
    }

    if (positionedCustomBlockOnly) {
        spaceBelowApply = 0;
    }

    const isHiddenCellEndMark = lastPage.type === DocumentSkeletonPageType.CELL &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        sectionBreakConfig.cellHiddenEndMarkIndex === paragraphIndex &&
        paragraphConfig.bulletSkeleton == null &&
        glyphGroup.length > 0 && glyphGroup.every(__isStructuralTerminatorGlyph);
    if (isZeroWidthNonFlowFloatingAnchorLine || isStructuralTableAnchorLine || isEmptyFramedParagraph ||
        isStandalonePageBoundary || isHiddenCellEndMark || isEmptyContinuousSectionParagraph) {
        paddingTop = 0;
        paddingBottom = 0;
        contentHeight = 0;
        lineSpacingApply = 0;
        marginTop = 0;
        spaceBelowApply = 0;
    }

    if (isHiddenParagraph) {
        // Hidden paragraph marks do not reserve fixed/minimum line spacing.
        // Carry the preceding visible paragraph's spacing across hidden content.
        paddingTop = 0;
        paddingBottom = 0;
        contentHeight = 0;
        lineSpacingApply = 0;
    }

    const firstFlowLine = isParagraphFirstShapedText ||
        (preLine?.paragraphStart && preLine.paragraphIndex === paragraphIndex && preLine.lineHeight === 0);
    const borderTopSpace = lineSpacingApply > 0.01 && firstFlowLine ? paragraphConfig.borderTopSpace ?? 0 : 0;
    const paragraphEnd = defaultSpanMetrics?.paragraphEnd || glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH);
    const borderBottomSpace = lineSpacingApply > 0.01 && paragraphEnd ? paragraphConfig.borderBottomSpace ?? 0 : 0;
    const minimumLineLeading = spacingRule === SpacingRule.AT_LEAST &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        ? Math.max(0, paddingTop - paddingBottom)
        : 0;
    paddingTop += borderTopSpace;
    paddingBottom += borderBottomSpace;

    return {
        paragraphStyle,
        spacingRule,
        drawingMLLineHeight,
        drawingMLBaselineHeight,
        gridType,
        snapToGrid,
        hasInlineCustomBlock,
        positionedCustomBlockOnly,
        isStandalonePageBoundary,
        paddingTop,
        paddingBottom,
        contentHeight,
        normalLineHeight,
        marginTop,
        spaceBeforeTable,
        spaceBelowApply,
        paragraphEnd,
        borderTopSpace,
        borderBottomSpace,
        minimumLineLeading,
    };
}

function _positionLineDrawings(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    column: IDocumentSkeletonColumn,
    lastPage: IDocumentSkeletonPage,
    paragraphConfig: IParagraphConfig,
    lineTop: number,
    lineHeight: number,
    paragraphAnchorLeft: number,
    isParagraphFirstShapedText: boolean
) {
    const preLine = getLastLineByColumn(column);
    const { segmentId } = lastPage;
    const { paragraphNonInlineSkeDrawings, pDrawingAnchor, paragraphIndex } = paragraphConfig;
    const glyphGroupCustomBlockIds = new Set(glyphGroup
        .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.drawingId != null)
        .map((glyph) => glyph.drawingId!));
    // Handle float object relative to line.
    // FIXME: @jocs, it will not update the last line's drawings.
    if (preLine) {
        const drawingsInLine = _getCustomBlockIdsInLine(preLine);
        if (drawingsInLine.length > 0) {
            const affectDrawings = ctx.paragraphConfigCache.get(segmentId)?.get(preLine.paragraphIndex)?.paragraphNonInlineSkeDrawings;
            const relativeLineDrawings = ([...(affectDrawings?.values() ?? [])])
                .filter((drawing) => drawing.drawingOrigin.docTransform.positionV.relativeFrom === ObjectRelativeFromV.LINE)
                .filter((drawing) => drawingsInLine.includes(drawing.drawingId));

            if (relativeLineDrawings.length > 0) {
                __updateAndPositionDrawings(
                    ctx,
                    preLine.top,
                    preLine.lineHeight,
                    column,
                    relativeLineDrawings,
                    preLine.paragraphIndex,
                    {
                        isParagraphFirstShapedText,
                        normalizeTraditionalColumnAnchor: true,
                    }
                );
            }
        }
    }

    let deferredTopBottomAnchorDrawings: IDocumentSkeletonDrawing[] = [];
    let ownedEvaluated: IEvaluatedDrawingBatch | undefined;
    let inheritedEvaluated: IEvaluatedDrawingBatch | undefined;
    const trialPlacements = new Map<string, IDrawingPlacement>();
    const ownedTrialPlacements = new Map<string, IDrawingPlacement>();
    const currentTrack = getFloatColumnTrack(lastPage, column);

    if (paragraphNonInlineSkeDrawings != null && paragraphNonInlineSkeDrawings.size > 0) {
        let targetDrawings = [...paragraphNonInlineSkeDrawings.values()]
            .filter((drawing) => drawing.drawingOrigin.docTransform.positionV.relativeFrom !== ObjectRelativeFromV.LINE);

        deferredTopBottomAnchorDrawings = targetDrawings.filter((drawing) =>
            glyphGroupCustomBlockIds.has(drawing.drawingId) &&
            drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
        );
        targetDrawings = targetDrawings.filter((drawing) =>
            drawing.drawingOrigin.layoutType !== PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
        );

        const ownedTargetDrawings = targetDrawings.filter((drawing) => glyphGroupCustomBlockIds.has(drawing.drawingId));
        const inheritedTargetDrawings = targetDrawings.filter((drawing) =>
            !glyphGroupCustomBlockIds.has(drawing.drawingId)
            && !isFloatNotAllowedInColumn(ctx, segmentId, currentTrack, drawing.drawingId)
        );
        const anchorTop = pDrawingAnchor?.get(paragraphIndex)?.top;

        // Evaluate non-top-bottom float candidates into a read-only trial overlay so line-top, table,
        // and divide placement can see them without mutating page.skeDrawings before commit.
        // Skip floats forbidden in this column track unless the column is still empty and must host
        // the owned float without breaking to avoid blank-column loops or text overlap.
        const allowForbiddenOwnedInEmptyColumn = !_hasColumnContentForFloatBreak(lastPage, column);
        if (ownedTargetDrawings.length > 0) {
            ownedEvaluated = __evaluateDrawingCandidates(
                ctx,
                lineTop,
                lineHeight,
                column,
                {
                    isParagraphFirstShapedText: true,
                    normalizeTraditionalColumnAnchor: true,
                },
                anchorTop,
                ownedTargetDrawings,
                paragraphAnchorLeft
            );
            ownedEvaluated?.placements.forEach((placement, id) => {
                if (allowForbiddenOwnedInEmptyColumn || !isFloatNotAllowedInColumn(ctx, segmentId, currentTrack, id)) {
                    trialPlacements.set(id, placement);
                    ownedTrialPlacements.set(id, placement);
                }
            });
        }
        if (inheritedTargetDrawings.length > 0) {
            inheritedEvaluated = __evaluateDrawingCandidates(
                ctx,
                lineTop,
                lineHeight,
                column,
                {
                    isParagraphFirstShapedText,
                    normalizeTraditionalColumnAnchor: true,
                },
                anchorTop,
                inheritedTargetDrawings,
                paragraphAnchorLeft
            );
            inheritedEvaluated?.placements.forEach((placement, id) => trialPlacements.set(id, placement));
        }
    }

    return {
        deferredTopBottomAnchorDrawings,
        ownedEvaluated,
        inheritedEvaluated,
        trialOverlay: trialPlacements.size > 0 ? trialPlacements : undefined,
        ownedTrialOverlay: ownedTrialPlacements.size > 0 ? ownedTrialPlacements : undefined,
    };
}

function _hasColumnContentForFloatBreak(
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    excludedLine?: IDocumentSkeletonLine
): boolean {
    const hasOtherLine = excludedLine == null
        ? column.lines.length > 0
        : column.lines.some((line) => line !== excludedLine);
    if (hasOtherLine) {
        return true;
    }
    if (page.skeTables.size === 0) {
        return false;
    }
    const columnRight = column.left + column.width;
    for (const table of page.skeTables.values()) {
        if (table.left < columnRight && table.left + table.width > column.left) {
            return true;
        }
    }
    return false;
}

function _hasNotAllowedFloatInGlyphs(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage,
    columnTrack: IFloatColumnTrack,
    glyphGroup: IDocumentSkeletonGlyph[],
    paragraphConfig: IParagraphConfig
): boolean {
    const drawings = paragraphConfig.paragraphNonInlineSkeDrawings;
    if (drawings == null || drawings.size === 0 || ctx.notAllowedFloatObstacles == null || ctx.notAllowedFloatObstacles.size === 0) {
        return false;
    }
    for (const glyph of glyphGroup) {
        if (glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK || glyph.drawingId == null) {
            continue;
        }
        const drawing = drawings.get(glyph.drawingId);
        if (drawing == null) {
            continue;
        }
        const layoutType = drawing.drawingOrigin.layoutType;
        if (layoutType === PositionedObjectLayoutType.INLINE || layoutType === PositionedObjectLayoutType.WRAP_NONE) {
            continue;
        }
        if (isFloatNotAllowedInColumn(ctx, page.segmentId, columnTrack, drawing.drawingId)) {
            return true;
        }
    }
    return false;
}

function _hasNotAllowedFloatTableForLine(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage,
    columnTrack: IFloatColumnTrack,
    paragraphConfig: IParagraphConfig
): boolean {
    const tables = paragraphConfig.skeTablesInParagraph;
    if (tables == null || tables.length === 0 || ctx.notAllowedFloatObstacles == null || ctx.notAllowedFloatObstacles.size === 0) {
        return false;
    }
    const pendingTable = tables.find((item) => !item.hasPositioned);
    if (pendingTable == null || pendingTable.table.tableSource.textWrap !== TableTextWrapType.WRAP) {
        return false;
    }
    return isFloatNotAllowedInColumn(ctx, page.segmentId, columnTrack, pendingTable.tableId);
}

function _getOrCreateLineColumn(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    breakPointType: BreakPointType
) {
    let lastPage = getLastPage(pages);
    let columnInfo = getLastNotFullColumnInfo(lastPage);
    if (!columnInfo || !columnInfo.column) {
        const lastSection = getLastSection(lastPage);
        const lastColumnIndex = lastSection.columns.length - 1;
        const lastColumn = lastSection.columns[lastColumnIndex];
        if (lastColumn && isBlankColumn(lastColumn)) {
            setColumnFullState(lastColumn, false);
            columnInfo = {
                column: lastColumn,
                index: lastColumnIndex,
                isLast: true,
            };
        }
    }
    if (!columnInfo || !columnInfo.column) {
        // If the column does not exist, use a fallback strategy and add a new page.
        _pageOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, true, breakPointType);
        lastPage = getLastPage(pages);
        columnInfo = getLastNotFullColumnInfo(lastPage);
    }
    return columnInfo;
}

function _clearOverflowedParagraphDrawings(
    ctx: ILayoutContext,
    abandonedPage: IDocumentSkeletonPage,
    destinationPage: IDocumentSkeletonPage,
    paragraphNonInlineSkeDrawings: IParagraphConfig['paragraphNonInlineSkeDrawings'],
    isParagraphFirstShapedText: boolean
): void {
    if (
        abandonedPage === destinationPage
        || !isParagraphFirstShapedText
        || !paragraphNonInlineSkeDrawings
        || paragraphNonInlineSkeDrawings.size === 0
    ) {
        return;
    }
    for (const drawing of paragraphNonInlineSkeDrawings.values()) {
        if (abandonedPage.skeDrawings.has(drawing.drawingId)) {
            abandonedPage.skeDrawings.delete(drawing.drawingId);
        }

        const cached = ctx.floatObjectsCache.get(drawing.drawingId);
        if (cached?.page === abandonedPage) {
            ctx.floatObjectsCache.delete(drawing.drawingId);
        }
    }
}

function _reflowCompletedWhitespaceLine(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType: BreakPointType,
    defaultSpanMetrics: IDefaultSpanMetrics | undefined,
    column: IDocumentSkeletonColumn
): boolean {
    const preLine = getLastLineByColumn(column);
    if (preLine?.paragraphIndex === paragraphConfig.paragraphIndex && preLine.lineHeight === 0 &&
        preLine.divides.every((divide) => divide.isFull) &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        const previousGlyphs = __getGlyphGroupByLine(preLine);
        const isWhitespaceOnly = previousGlyphs.length > 0 && previousGlyphs.every((glyph) =>
            glyph.content === ' ' || glyph.content === '\t' || glyph.content === '\u3000' || isCustomRangeMarker(glyph));
        let ascent = 0;
        let descent = 0;
        let normalLineHeight = 0;
        for (const glyph of previousGlyphs) {
            ascent = Math.max(ascent, glyph.bBox.ba);
            descent = Math.max(descent, glyph.bBox.bd);
            normalLineHeight = Math.max(normalLineHeight, glyph.bBox.normalLineHeight ?? 0);
        }
        if (isWhitespaceOnly && ascent + descent > 0) {
            // Measure the completed soft line, after it can no longer acquire text.
            // Rebuild it through normal pagination before placing the next line.
            _popCommittedLine(ctx, column, paragraphConfig);
            _lineOperator(
                ctx,
                previousGlyphs,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                preLine.paragraphStart,
                BreakPointType.Normal,
                {
                    lineHeight: ascent + descent,
                    hasInlineCustomBlock: false,
                    normalLineHeight,
                }
            );
            const completedLine = getLastNotFullDivideInfo(getLastPage(pages))?.divide.parent;
            for (const divide of completedLine?.divides ?? []) {
                updateDivideInfo(divide, { isFull: true });
            }
            _lineOperator(
                ctx,
                glyphGroup,
                pages,
                sectionBreakConfig,
                paragraphConfig,
                isParagraphFirstShapedText,
                breakPointType,
                defaultSpanMetrics
            );
            return true;
        }
    }
    return false;
}

function _getLineOverflowHeight(
    lastPage: IDocumentSkeletonPage,
    paragraphConfig: IParagraphConfig,
    glyphGroup: IDocumentSkeletonGlyph[],
    isParagraphFirstShapedText: boolean,
    metrics: ReturnType<typeof _getParagraphLineMetrics>,
    lineHeight: number
): number {
    const {
        paragraphStyle,
        paragraphEnd,
        spaceBelowApply,
        borderBottomSpace,
        spacingRule,
        paddingBottom,
        contentHeight,
        normalLineHeight,
    } = metrics;
    // Empty paragraphs and a wrapped paragraph's final continuation carry their
    // after-spacing with the mark. Short sibling cells can end at the page edge.
    const cellParagraphEndSpace = lastPage.type === DocumentSkeletonPageType.CELL &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        glyphGroup.length > 0 &&
        ((isParagraphFirstShapedText && glyphGroup.every((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH)) ||
            (!isParagraphFirstShapedText && paragraphEnd && paragraphStyle.afterAutoSpacing !== BooleanNumber.TRUE))
        ? Math.max(0, spaceBelowApply)
        : 0;
    // Blank trailing spacing below the natural font line box may overhang the
    // body margin for auto and grid-snapped at-least lines; keep exact heights and borders inside.
    if (
        lastPage.type === DocumentSkeletonPageType.BODY &&
        borderBottomSpace === 0 &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy) &&
        (spacingRule === SpacingRule.AUTO || spacingRule === SpacingRule.AT_LEAST)
    ) {
        const fontLeading = Math.max(0, (normalLineHeight ?? 0) - contentHeight);
        return lineHeight - Math.max(0, paddingBottom - fontLeading / 2);
    }
    return lineHeight + cellParagraphEndSpace;
}

function _getLineOverflowTolerance(lastPage: IDocumentSkeletonPage, paragraphConfig: IParagraphConfig): number {
    // Visible text must fit paginated body and cell bounds; blank trailing leading is excluded above.
    return (lastPage.type === DocumentSkeletonPageType.CELL ||
        lastPage.type === DocumentSkeletonPageType.BODY) &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)
        ? 1e-6
        : LINE_LAYOUT_OVERFLOW_TOLERANCE;
}

function _lineOperator(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType: BreakPointType = BreakPointType.Normal,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    let lastPage = getLastPage(pages);
    ctx.footnoteLayout?.updateReferenceGlyphs(lastPage, glyphGroup, sectionBreakConfig, paragraphConfig);
    const columnInfo = _getOrCreateLineColumn(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, breakPointType);
    lastPage = getLastPage(pages);
    // Todo: columnInfo does not exist when demo4 is imported, return first
    if (!columnInfo) {
        return;
    }

    const column = columnInfo.column;

    // If the page width < marginLeft + marginRight, will trigger infinity loop, so return it first.
    // The best solution is to do data checks and data repairs, and pass the correct data to the render layer.
    if (column.width <= 0) {
        console.error('The column width is less than 0, need to adjust page width to make it great than 0');
        return;
    }

    const preLine = getLastLineByColumn(column);

    if (_reflowCompletedWhitespaceLine(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics, column)) {
        return;
    }

    // When an earlier pass proved a float cannot coexist with its own anchor in this column track,
    // move the anchor line and float together to the next column (or page) unless this column is still empty.
    const columnTrack = getFloatColumnTrack(lastPage, column);
    if (
        _hasColumnContentForFloatBreak(lastPage, column)
        && (
            _hasNotAllowedFloatInGlyphs(ctx, lastPage, columnTrack, glyphGroup, paragraphConfig)
            || _hasNotAllowedFloatTableForLine(ctx, lastPage, columnTrack, paragraphConfig)
        )
    ) {
        setColumnFullState(column, true);
        _columnOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
        return;
    }

    const previousLineHeight = preLine?.lineHeight;
    const previousLineMarginBottom = preLine?.marginBottom;
    const {
        paragraphNonInlineSkeDrawings,
        skeTablesInParagraph,
        skeHeaders,
        skeFooters,
        pDrawingAnchor,
        paragraphIndex,
    } = paragraphConfig;
    const lineMetrics = _getParagraphLineMetrics(ctx, glyphGroup, lastPage, column, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, defaultSpanMetrics);
    const {
        paragraphStyle,
        spacingRule,
        drawingMLLineHeight,
        drawingMLBaselineHeight,
        gridType,
        snapToGrid,
        hasInlineCustomBlock,
        positionedCustomBlockOnly,
        isStandalonePageBoundary,
        paddingTop,
        paddingBottom,
        contentHeight,
        marginTop,
        spaceBeforeTable,
        spaceBelowApply,
        paragraphEnd,
        borderTopSpace,
        borderBottomSpace,
        minimumLineLeading,
    } = lineMetrics;
    const { indentFirstLine, hanging, indentStart, indentEnd } = paragraphStyle;

    const lineHeight = marginTop + paddingTop + contentHeight + paddingBottom;
    const { charSpace, defaultTabStop } = getCharSpaceConfig(sectionBreakConfig, paragraphConfig);
    const charSpaceApply = getCharSpaceApply(charSpace, defaultTabStop, gridType, snapToGrid);
    const paragraphAnchorLeft = __getParagraphAnchorLeft(sectionBreakConfig, paragraphConfig, indentStart, lastPage.type);

    let section = column.parent;
    if (!section) {
        // Fallback, point to the last section of the current page
        section = getLastSection(lastPage);
    }
    const preLineHeight = preLine?.lineHeight || 0;
    const initialFootnoteTop = lastPage.type === DocumentSkeletonPageType.NOTE && lastPage.pageNumber === 1 && columnInfo.index === ctx.footnoteFirstColumn?.index
        ? ctx.footnoteFirstColumn.top
        : 0;
    const preTop = preLine?.top ?? initialFootnoteTop;
    const lineTop = preLineHeight + preTop;

    const { pageWidth, headerId, footerId } = lastPage;
    const headerPage = skeHeaders?.get(headerId)?.get(lastPage.headerLayoutKey ?? pageWidth);
    const footerPage = skeFooters?.get(footerId)?.get(lastPage.footerLayoutKey ?? pageWidth);

    let needOpenNewPageByTableLayout = false;

    const {
        deferredTopBottomAnchorDrawings,
        ownedEvaluated,
        inheritedEvaluated,
        trialOverlay,
        ownedTrialOverlay,
    } = _positionLineDrawings(
        ctx,
        glyphGroup,
        column,
        lastPage,
        paragraphConfig,
        lineTop,
        lineHeight,
        paragraphAnchorLeft,
        isParagraphFirstShapedText
    );

    const pendingTableInLine = skeTablesInParagraph?.find((item) => !item.hasPositioned);
    if (skeTablesInParagraph != null && skeTablesInParagraph.length > 0) {
        needOpenNewPageByTableLayout = _updateAndPositionTable(
            ctx,
            lineTop + spaceBeforeTable,
            lineHeight,
            lastPage,
            pages,
            column,
            section,
            skeTablesInParagraph,
            paragraphConfig.paragraphIndex,
            sectionBreakConfig,
            pDrawingAnchor?.get(paragraphIndex)?.top,
            trialOverlay
        );
    }

    const hasSameParagraphTopBottomDrawingWithInline = hasInlineCustomBlock &&
        paragraphNonInlineSkeDrawings != null &&
        [...paragraphNonInlineSkeDrawings.values()].some(
            (drawing) => drawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
        );
    // An inline table can move below a float without intersecting its old anchor line.
    // Only the latest positioned slice on this page/column governs following flow.
    let tableFlowTop = lineTop;
    for (const item of skeTablesInParagraph ?? []) {
        if (item.hasPositioned && item.table.parent === lastPage && item.table.tableSource.textWrap === TableTextWrapType.NONE) {
            tableFlowTop = Math.max(lineTop, item.table.top + item.table.height - section.top);
        }
    }
    const isTraditional = isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy);
    const minimumTableWrapWidth = isTraditional
        ? Math.max(TRADITIONAL_TABLE_WRAP_MIN_WIDTH, Math.min(__getGlyphGroupWidth(glyphGroup) - 0.001, column.width - 1))
        : 0;
    const legacyParagraphWrapSpacing = _getLegacyParagraphWrapSpacing(ctx, paragraphConfig, paragraphEnd, spaceBelowApply);
    const calculatedLineTop = positionedCustomBlockOnly
        ? tableFlowTop
        : calculateLineTopByDrawings(
            lineHeight,
            tableFlowTop,
            lastPage,
            headerPage,
            footerPage,
            column.left,
            column.width,
            section.top,
            minimumTableWrapWidth,
            legacyParagraphWrapSpacing,
            undefined,
            trialOverlay
        ); // WRAP_TOP_AND_BOTTOM drawing and WRAP NONE table will change the starting top of the line
    // Modern flow-stacked custom blocks advance via topBottomCustomBlockFlowBottom;
    // Traditional Word drawings anchor relative to their owning paragraph origin (excluding own wrap displacement).
    const previousTopBottomCustomBlockFlowBottom = deferredTopBottomAnchorDrawings.length > 0 && !isTraditional
        ? paragraphConfig.topBottomCustomBlockFlowBottom
        : undefined;
    const newLineTop = previousTopBottomCustomBlockFlowBottom == null
        ? calculatedLineTop
        : Math.max(calculatedLineTop, previousTopBottomCustomBlockFlowBottom);

    // Word keeps an inline drawing below a top-bottom floating drawing from the
    // same paragraph and clips the inline drawing at the physical page bottom.
    const clipsSameParagraphInlineDrawing = hasSameParagraphTopBottomDrawingWithInline && newLineTop < section.height;
    const footnoteBodyLimit = ctx.footnoteLayout?.getBodyLimit(
        lastPage,
        pages,
        sectionBreakConfig,
        section.top + newLineTop + lineHeight,
        glyphGroup
    );
    const availableSectionHeight = footnoteBodyLimit == null ? section.height : Math.min(section.height, footnoteBodyLimit - section.top);
    const lineOverflowTolerance = _getLineOverflowTolerance(lastPage, paragraphConfig);
    const lineOverflowsSection = !clipsSameParagraphInlineDrawing &&
        _getLineOverflowHeight(lastPage, paragraphConfig, glyphGroup, isParagraphFirstShapedText, lineMetrics, lineHeight) + newLineTop - availableSectionHeight > lineOverflowTolerance;

    const moveLineToNextColumn = lineOverflowsSection &&
        (column.lines.length > 0 || initialFootnoteTop > 0 || section.top > 0 || (lastPage.footnoteHeight ?? 0) > 0 || footnoteBodyLimit === -1) &&
        lastPage.sections.length > 0;
    // A rejected float must not invalidate text on the page it is about to leave.
    if ((!moveLineToNextColumn || needOpenNewPageByTableLayout) && pendingTableInLine?.hasPositioned &&
        !pendingTableInLine.isSlideTable && pendingTableInLine.table.tableSource.textWrap === TableTextWrapType.WRAP) {
        _checkWrapTableRelayout(ctx, pendingTableInLine.table, column, paragraphIndex, pendingTableInLine.tableId);
    }
    if (moveLineToNextColumn || needOpenNewPageByTableLayout) {
        _advanceOverflowingLineToNextColumn({
            ctx,
            lastPage,
            section,
            column,
            preLine,
            previousLineHeight,
            previousLineMarginBottom,
            lineOverflowTolerance,
            needOpenNewPageByTableLayout,
            pendingTableInLine,
            glyphGroup,
            pages,
            sectionBreakConfig,
            paragraphConfig,
            isParagraphFirstShapedText,
            breakPointType,
            defaultSpanMetrics,
        });
        return;
    }

    const lineUndoRecord = createCommittedLineUndoRecord<IPendingLineFloatCommit>(lastPage, column, paragraphIndex);

    // Commit inherited (non-owned) float candidates now that the line stays in this column.
    // Owned candidates stay pending until their anchor CUSTOM_BLOCK actually lands in a divide.
    if (inheritedEvaluated != null) {
        __commitEvaluatedDrawings(ctx, column, paragraphIndex, inheritedEvaluated, {
            runRelayoutCheck: true,
            overwriteTopBottomPosition: false,
            applyLineAnchorLeftOverride: true,
            undoRecord: lineUndoRecord,
        });
    }

    // Line does not exceed column height, or line exceeds column height but there is no other content in the column, or line exceeds page height but there is no other content on the page;
    const lineIndex = preLine ? preLine.lineIndex + 1 : 0;
    let { paddingLeft, paddingRight, paragraphPaddingLeft, paragraphPaddingRight, paragraphBorderPaddingLeft } = __getIndentPadding(
        indentFirstLine,
        hanging,
        indentStart,
        indentEnd,
        charSpaceApply,
        isParagraphFirstShapedText
    );

    // If the width is insufficient to accommodate the margin, leave 1px width for placeholder.
    if (paddingLeft + paddingRight >= column.width) {
        const leftPercent = paddingLeft / (paddingLeft + paddingRight);
        paddingLeft = column.width * leftPercent - 0.5;
        paddingRight = column.width - paddingLeft - 0.5;
    }

    if (paragraphPaddingLeft + paragraphPaddingRight >= column.width) {
        const leftPercent = paragraphPaddingLeft / (paragraphPaddingLeft + paragraphPaddingRight);
        paragraphPaddingLeft = column.width * leftPercent - 0.5;
        paragraphPaddingRight = column.width - paragraphPaddingLeft - 0.5;
    }

    const newLine = createSkeletonLine(
        paragraphIndex,
        LineType.PARAGRAPH,
        {
            lineHeight,
            contentHeight,
            lineTop: newLineTop,
            paddingLeft,
            paddingRight,
            paddingTop,
            paddingBottom,
            marginTop,
            spaceBelowApply,
        },
        column.width,
        lineIndex,
        isParagraphFirstShapedText,
        paragraphConfig,
        lastPage,
        headerPage,
        footerPage,
        column.left,
        section.top,
        ownedTrialOverlay
    );
    if (drawingMLBaselineHeight != null) {
        newLine.drawingMLBaselineHeight = drawingMLBaselineHeight;
        if (spacingRule === SpacingRule.AUTO) {
            newLine.drawingMLNormalLineHeight = drawingMLLineHeight;
        }
    }

    column.lines.push(newLine);
    newLine.parent = column;
    attachCommittedLineUndo(ctx, lineUndoRecord, newLine);
    newLine.paragraphPaddingLeft = paragraphPaddingLeft;
    newLine.paragraphPaddingRight = paragraphPaddingRight;
    newLine.paragraphBorderPaddingLeft = Math.min(paragraphPaddingLeft, paragraphBorderPaddingLeft);
    if (borderTopSpace > 0) {
        newLine.borderTopSpace = borderTopSpace;
    }
    if (borderBottomSpace > 0) {
        newLine.borderBottomSpace = borderBottomSpace;
    }
    if (minimumLineLeading > 0) {
        newLine.minimumLineLeading = minimumLineLeading;
    }
    const blockAnchorTop = deferredTopBottomAnchorDrawings.length > 0 ? newLineTop : lineTop;
    _registerCommittedLineAnchorsAndPendingFloats({
        ctx,
        lastPage,
        section,
        column,
        newLine,
        lineUndoRecord,
        paragraphConfig,
        isStandalonePageBoundary,
        isTraditional,
        positionedCustomBlockOnly,
        blockAnchorTop,
        paragraphAnchorLeft,
        calculatedLineTop,
        lineHeight,
        tableFlowTop,
        headerPage,
        footerPage,
        minimumTableWrapWidth,
        legacyParagraphWrapSpacing,
        ownedEvaluated,
        deferredTopBottomAnchorDrawings,
    });

    _divideOperator(
        ctx,
        glyphGroup,
        pages,
        sectionBreakConfig,
        paragraphConfig,
        isParagraphFirstShapedText,

        breakPointType,
        defaultSpanMetrics
    );
}

function _advanceOverflowingLineToNextColumn(params: {
    ctx: ILayoutContext;
    lastPage: IDocumentSkeletonPage;
    section: IDocumentSkeletonSection;
    column: IDocumentSkeletonColumn;
    preLine: IDocumentSkeletonLine | undefined;
    previousLineHeight: number | undefined;
    previousLineMarginBottom: number | undefined;
    lineOverflowTolerance: number;
    needOpenNewPageByTableLayout: boolean;
    pendingTableInLine: NonNullable<IParagraphConfig['skeTablesInParagraph']>[number] | undefined;
    glyphGroup: IDocumentSkeletonGlyph[];
    pages: IDocumentSkeletonPage[];
    sectionBreakConfig: ISectionBreakConfig;
    paragraphConfig: IParagraphConfig;
    isParagraphFirstShapedText: boolean;
    breakPointType: BreakPointType;
    defaultSpanMetrics?: IDefaultSpanMetrics;
}): void {
    const {
        ctx,
        lastPage,
        section,
        column,
        preLine,
        previousLineHeight,
        previousLineMarginBottom,
        lineOverflowTolerance,
        needOpenNewPageByTableLayout,
        pendingTableInLine,
        glyphGroup,
        pages,
        sectionBreakConfig,
        paragraphConfig,
        isParagraphFirstShapedText,
        breakPointType,
        defaultSpanMetrics,
    } = params;
    const { pDrawingAnchor, paragraphIndex, paragraphNonInlineSkeDrawings } = paragraphConfig;

    // Cell after-spacing contributes to the fragment's height when it fits.
    // Never let a trial next paragraph inflate the fragment beyond its capacity.
    const keepCellAfterSpacing = lastPage.type === DocumentSkeletonPageType.CELL && preLine != null &&
        preLine.top + preLine.lineHeight <= section.height + lineOverflowTolerance;
    if (!keepCellAfterSpacing && preLine && previousLineHeight != null &&
        isTraditionalDocumentCompatibility(paragraphConfig.documentCompatibilityPolicy)) {
        preLine.lineHeight = previousLineHeight;
        preLine.marginBottom = previousLineMarginBottom ?? 0;
    }
    // A provisional floating-only line may have recorded this paragraph on
    // the old page before its real mark made the complete first line overflow.
    if (isParagraphFirstShapedText) {
        pDrawingAnchor?.delete(paragraphIndex);
    }
    // Revert a floating table committed during this line attempt before retrying in the next column/page.
    // Fitted inline tables precede the following paragraph and stay on the current page when that paragraph overflows.
    if (
        !needOpenNewPageByTableLayout &&
        pendingTableInLine?.hasPositioned &&
        pendingTableInLine.table.parent === lastPage &&
        pendingTableInLine.table.tableSource.textWrap === TableTextWrapType.WRAP
    ) {
        lastPage.skeTables.delete(pendingTableInLine.tableId);
        pendingTableInLine.table.parent = undefined;
        pendingTableInLine.hasPositioned = false;
    }
    setColumnFullState(column, true);
    _columnOperator(
        ctx,
        glyphGroup,
        pages,
        sectionBreakConfig,
        paragraphConfig,
        isParagraphFirstShapedText,
        breakPointType,
        defaultSpanMetrics
    );

    _clearOverflowedParagraphDrawings(
        ctx,
        lastPage,
        getLastPage(pages),
        paragraphNonInlineSkeDrawings,
        isParagraphFirstShapedText
    );
}

function _registerCommittedLineAnchorsAndPendingFloats(params: {
    ctx: ILayoutContext;
    lastPage: IDocumentSkeletonPage;
    section: IDocumentSkeletonSection;
    column: IDocumentSkeletonColumn;
    newLine: IDocumentSkeletonLine;
    lineUndoRecord: ICommittedLineUndoRecord<IPendingLineFloatCommit>;
    paragraphConfig: IParagraphConfig;
    isStandalonePageBoundary: boolean;
    isTraditional: boolean;
    positionedCustomBlockOnly: boolean;
    blockAnchorTop: number;
    paragraphAnchorLeft: number;
    calculatedLineTop: number;
    lineHeight: number;
    tableFlowTop: number;
    headerPage: Nullable<IDocumentSkeletonPage>;
    footerPage: Nullable<IDocumentSkeletonPage>;
    minimumTableWrapWidth: number;
    legacyParagraphWrapSpacing: number;
    ownedEvaluated: IEvaluatedDrawingBatch | undefined;
    deferredTopBottomAnchorDrawings: IDocumentSkeletonDrawing[];
}): void {
    const {
        ctx,
        lastPage,
        section,
        column,
        newLine,
        lineUndoRecord,
        paragraphConfig,
        isStandalonePageBoundary,
        isTraditional,
        positionedCustomBlockOnly,
        blockAnchorTop,
        paragraphAnchorLeft,
        calculatedLineTop,
        lineHeight,
        tableFlowTop,
        headerPage,
        footerPage,
        minimumTableWrapWidth,
        legacyParagraphWrapSpacing,
        ownedEvaluated,
        deferredTopBottomAnchorDrawings,
    } = params;
    const { pDrawingAnchor, paragraphIndex } = paragraphConfig;

    // A leading page break is not the paragraph's content anchor on the destination page.
    if (!isStandalonePageBoundary) {
        recordBlockAnchorWriteForUndo(lineUndoRecord, pDrawingAnchor, paragraphIndex);
        createAndUpdateBlockAnchor(paragraphIndex, newLine, blockAnchorTop, pDrawingAnchor);
        const paragraphDrawingAnchor = pDrawingAnchor?.get(paragraphIndex);
        if (paragraphDrawingAnchor) {
            paragraphDrawingAnchor.left = paragraphAnchorLeft;
        }
        const ownParagraphTopBottomIds = isTraditional
            ? paragraphConfig.traditionalParagraphTopBottomDrawingIds
            : undefined;
        if (
            ownParagraphTopBottomIds
            && ownParagraphTopBottomIds.size > 0
            && getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx) === undefined
        ) {
            const hasOwnDrawingOnPage = [...ownParagraphTopBottomIds].some((drawingId) => lastPage.skeDrawings.has(drawingId));
            const columnAnchorOriginTop = positionedCustomBlockOnly || !hasOwnDrawingOnPage
                ? calculatedLineTop
                : calculateLineTopByDrawings(
                    lineHeight,
                    tableFlowTop,
                    lastPage,
                    headerPage,
                    footerPage,
                    column.left,
                    column.width,
                    section.top,
                    minimumTableWrapWidth,
                    legacyParagraphWrapSpacing,
                    ownParagraphTopBottomIds
                );
            setColumnFragmentAnchorTop(paragraphConfig, column, columnAnchorOriginTop, newLine, ctx);
        }
    }

    if (ownedEvaluated != null || deferredTopBottomAnchorDrawings.length > 0) {
        const sameColumnAnchorTop = deferredTopBottomAnchorDrawings.length > 0 && isTraditional
            ? getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)
            : undefined;
        lineUndoRecord.pendingFloatCommit = {
            ownedEvaluated,
            deferredTopBottom: deferredTopBottomAnchorDrawings.length > 0
                ? {
                    drawings: new Map(deferredTopBottomAnchorDrawings.map((drawing) => [drawing.drawingId, drawing])),
                    blockAnchorTop,
                    sameColumnAnchorTop,
                    paragraphAnchorLeft,
                    isTraditional,
                    sectionTop: section.top,
                }
                : undefined,
        };
    }
}

interface IEvaluatedDrawingBatch {
    drawings: Map<string, IDocumentSkeletonDrawing>;
    placements: Map<string, IDrawingPlacement>;
    segmentId: string;
}

interface ICommitDrawingBatchOptions {
    runRelayoutCheck: boolean;
    overwriteTopBottomPosition: boolean;
    applyLineAnchorLeftOverride: boolean;
    undoRecord?: ICommittedLineUndoRecord;
    excludeLine?: IDocumentSkeletonLine;
}

function __commitEvaluatedDrawings(
    ctx: ILayoutContext,
    column: IDocumentSkeletonColumn,
    paragraphIndex: number,
    evaluated: IEvaluatedDrawingBatch,
    options: ICommitDrawingBatchOptions
): void {
    const page = column.parent?.parent;
    if (page == null || evaluated.drawings.size === 0) {
        return;
    }

    const { drawings, placements, segmentId } = evaluated;
    let reflowResult: IAppliedFloatReflowResult | undefined;

    if (options.runRelayoutCheck) {
        const floatObjects: IFloatObject[] = [];
        for (const placement of placements.values()) {
            const floatObject = createFloatObjectFromPlacement(placement);
            if (floatObject != null) {
                floatObjects.push(floatObject);
            }
        }
        reflowResult = _reLayoutCheck(ctx, floatObjects, column, paragraphIndex, options.excludeLine);
    }

    // Keep committed same-column drawing geometry when relayout limit stops further
    // repositioning in that same column, and do not re-publish floats just revoked by NotReached.
    const drawingsToCommit = new Map<string, IDocumentSkeletonDrawing>();
    for (const [drawingId, drawing] of drawings) {
        if (reflowResult?.retainedIds.has(drawingId) || reflowResult?.omittedIds.has(drawingId)) {
            continue;
        }
        const placement = placements.get(drawingId);
        if (placement == null) {
            continue;
        }
        recordDrawingWriteForUndo(options.undoRecord, page, drawing);
        applyDrawingPlacement(drawing, placement);
        if (
            options.applyLineAnchorLeftOverride &&
            drawing.drawingOrigin.docTransform.positionV.relativeFrom === ObjectRelativeFromV.LINE
        ) {
            drawing.blockAnchorLeft = ctx.skeletonResourceReference?.drawingAnchor?.get(segmentId)?.get(paragraphIndex)?.left ?? drawing.blockAnchorLeft;
        }
        drawingsToCommit.set(drawingId, drawing);
    }

    if (drawingsToCommit.size === 0) {
        return;
    }

    __updateDrawingPosition(
        column,
        drawingsToCommit,
        options.overwriteTopBottomPosition
    );

    for (const drawingId of drawingsToCommit.keys()) {
        const cached = ctx.floatObjectsCache.get(drawingId);
        if (cached?.page === page) {
            cached.skeDrawing = page.skeDrawings.get(drawingId);
            cached.detached = false;
        }
    }
}

function __updateAndPositionDrawings(
    ctx: ILayoutContext,
    lineTop: number,
    lineHeight: number,
    column: IDocumentSkeletonColumn,
    targetDrawings: IDocumentSkeletonDrawing[],
    paragraphIndex: number,
    placementOptions: IDrawingPlacementOptions,
    drawingAnchorTop?: number,
    drawingAnchorLeft = 0,
    overwriteTopBottomPosition = false,
    fragmentAnchorTop?: number,
    undoRecord?: ICommittedLineUndoRecord
): void {
    if (targetDrawings.length === 0) {
        return;
    }

    const evaluated = __evaluateDrawingCandidates(
        ctx,
        lineTop,
        lineHeight,
        column,
        placementOptions,
        drawingAnchorTop,
        targetDrawings,
        drawingAnchorLeft,
        fragmentAnchorTop
    );

    if (evaluated == null || evaluated.drawings.size === 0) {
        return;
    }

    __commitEvaluatedDrawings(ctx, column, paragraphIndex, evaluated, {
        runRelayoutCheck: true,
        overwriteTopBottomPosition,
        applyLineAnchorLeftOverride: true,
        undoRecord,
    });
}

function _checkWrapTableRelayout(
    ctx: ILayoutContext,
    table: IDocumentSkeletonTable,
    column: IDocumentSkeletonColumn,
    paragraphIndex: number,
    floatId: string = table.tableId
) {
    const { top, left, width, height, tableSource } = table;
    const floatObject: IFloatObject = {
        id: floatId,
        top,
        left,
        width,
        height,
        angle: 0,
        type: FloatObjectType.TABLE,
        positionV: tableSource.position.positionV,
    };

    const result = _reLayoutCheck(ctx, [floatObject], column, paragraphIndex);
    const page = column.parent?.parent;
    if (result?.omittedIds.has(floatId) && page != null) {
        for (const [tableId, entry] of page.skeTables.entries()) {
            if (isMatchingTableSliceKey(tableId, entry, floatId)) {
                page.skeTables.delete(tableId);
            }
        }
    }
}

function __getWrapTableLeft(
    table: IDocumentSkeletonTable,
    column: IDocumentSkeletonColumn,
    page: IDocumentSkeletonPage,
    isPageBreak = false,
    storyPage?: IStoryPageGeometry
): number {
    const { positionH } = table.tableSource.position;
    const { width } = table;
    // An omitted table offset starts at its anchor, not at the physical page edge.
    const horizontalPosition = positionH.align == null && positionH.posOffset == null && positionH.percent == null
        ? { ...positionH, posOffset: 0 }
        : positionH;
    // Page and margin anchors use page coordinates; table skeletons use the content origin.
    const horizontalOrigin = positionH.relativeFrom === ObjectRelativeFromH.PAGE ||
        positionH.relativeFrom === ObjectRelativeFromH.MARGIN
        ? (storyPage ? storyPage.marginLeft : page.marginLeft)
        : 0;
    const computedLeft = (getPositionHorizon(horizontalPosition, column, page, width, isPageBreak, storyPage) ?? 0) - horizontalOrigin;
    // Word keeps an oversized, aligned nested table at the cell's content start.
    // Explicit offsets still allow authored positioning outside that cell.
    return page.type === DocumentSkeletonPageType.CELL && positionH.align != null
        ? Math.max(0, computedLeft)
        : computedLeft;
}

function __getWrapTablePosition(
    table: IDocumentSkeletonTable,
    column: IDocumentSkeletonColumn,
    lineTop: number,
    lineHeight: number,
    drawingAnchorTop?: number,
    compatibility?: ISectionBreakConfig['documentCompatibilityPolicy'],
    storyPage?: IStoryPageGeometry
) {
    const page = column.parent?.parent;
    const sectionTop = column.parent?.top ?? 0;
    if (page == null) {
        return;
    }

    const isPageBreak = isColumnCrossPageParagraph(column);
    const { positionV } = table.tableSource.position;

    const left = __getWrapTableLeft(table, column, page, isPageBreak, storyPage);
    let computedTop = getPositionVertical(
        positionV,
        page,
        sectionTop + lineTop,
        lineHeight,
        table.height,
        drawingAnchorTop == null ? undefined : sectionTop + drawingAnchorTop,
        isPageBreak,
        storyPage
    ) ?? 0;
    if (positionV.relativeFrom === ObjectRelativeFromV.PAGE && page.type === DocumentSkeletonPageType.BODY &&
        isTraditionalDocumentCompatibility(compatibility) && Number.isFinite(page.pageHeight)) {
        // Alignments and percentages are paper-relative; numeric offsets already include the body-origin translation.
        if (usesVerticalPagePaperCoordinate(positionV)) {
            computedTop -= page.marginTop;
        }
        if (table.height <= page.pageHeight) {
            computedTop = Math.max(-page.marginTop, Math.min(computedTop, page.pageHeight - page.marginTop - table.height));
        }
    }
    const top =
        page.type === DocumentSkeletonPageType.CELL &&
        (positionV.relativeFrom === ObjectRelativeFromV.PARAGRAPH ||
            positionV.relativeFrom === ObjectRelativeFromV.LINE)
            ? Math.max(0, computedTop)
            : computedTop;

    return { left, top };
}

function __avoidFlowAffectingDrawingsForTable(
    table: IDocumentSkeletonTable,
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    trialOverlay?: ReadonlyMap<string, IWrapDrawingOverlayEntry>
) {
    const columnLeft = column.left ?? 0;
    const tableTop = table.top;
    const tableBottom = table.top + table.height;
    const tableRight = table.left + table.width;

    const visitDrawing = (
        layoutType: PositionedObjectLayoutType | undefined,
        aLeft: number,
        aTop: number,
        width: number,
        height: number,
        distR = 0
    ) => {
        if (
            layoutType == null ||
            layoutType === PositionedObjectLayoutType.INLINE ||
            layoutType === PositionedObjectLayoutType.WRAP_NONE ||
            layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
        ) {
            return;
        }

        const drawingBottom = aTop + height;
        if (aTop >= tableBottom || drawingBottom <= tableTop) {
            return;
        }

        const drawingRight = aLeft + width + distR;
        if (aLeft >= tableRight || drawingRight <= table.left) {
            return;
        }

        if (drawingRight + table.width <= columnLeft + column.width) {
            table.left = Math.max(table.left, drawingRight);
        }
    };

    const visitedIds = trialOverlay != null ? new Set<string>() : undefined;
    for (const [key, drawing] of page.skeDrawings) {
        const candidate = trialOverlay?.get(key) ?? trialOverlay?.get(drawing.drawingId);
        if (visitedIds != null) {
            visitedIds.add(key);
            visitedIds.add(drawing.drawingId);
        }
        if (candidate != null) {
            visitDrawing(
                candidate.layoutType,
                candidate.aLeft,
                candidate.aTop,
                candidate.width,
                candidate.height,
                candidate.distR
            );
            continue;
        }
        visitDrawing(
            drawing.drawingOrigin?.layoutType,
            drawing.aLeft,
            drawing.aTop,
            drawing.width,
            drawing.height,
            drawing.drawingOrigin?.distR
        );
    }

    if (trialOverlay != null) {
        trialOverlay.forEach((candidate) => {
            if (visitedIds!.has(candidate.drawingId)) {
                return;
            }
            visitedIds!.add(candidate.drawingId);
            visitDrawing(
                candidate.layoutType,
                candidate.aLeft,
                candidate.aTop,
                candidate.width,
                candidate.height,
                candidate.distR
            );
        });
    }
}

function __avoidNonOverlappingFloatingTables(
    table: IDocumentSkeletonTable,
    page: IDocumentSkeletonPage
) {
    for (const floatingTable of page.skeTables.values()) {
        if (
            floatingTable.tableSource?.textWrap !== TableTextWrapType.WRAP ||
            floatingTable.tableSource.overlap !== BooleanNumber.FALSE
        ) {
            continue;
        }

        const tableRight = table.left + table.width;
        const floatingTableRight = floatingTable.left + floatingTable.width;
        if (table.left >= floatingTableRight || tableRight <= floatingTable.left) {
            continue;
        }

        table.top = Math.max(
            table.top,
            floatingTable.top +
                floatingTable.height +
                (floatingTable.tableSource.dist?.distB ?? 0)
        );
    }
}

function _updateAndPositionTable(
    ctx: ILayoutContext,
    lineTop: number,
    lineHeight: number,
    page: IDocumentSkeletonPage,
    pages: IDocumentSkeletonPage[],
    column: IDocumentSkeletonColumn,
    section: IDocumentSkeletonSection,
    skeTablesInParagraph: IParagraphTableCache[],
    paragraphIndex: number,
    sectionBreakConfig: ISectionBreakConfig,
    drawingAnchorTop?: number,
    trialOverlay?: ReadonlyMap<string, IWrapDrawingOverlayEntry>
): boolean {
    if (skeTablesInParagraph.length === 0) {
        return false;
    }

    // Paragraph will only have one table, but will have multiple table slices.
    const firstUnPositionedTable = skeTablesInParagraph.find((table) => table.hasPositioned === false);

    if (firstUnPositionedTable == null) {
        return false;
    }

    const { tableId, tableNode } = firstUnPositionedTable;
    if (!firstUnPositionedTable.isSlideTable && section.columns.length > 1) {
        firstUnPositionedTable.table = remeasureTableForColumn(ctx, page, tableNode, sectionBreakConfig, firstUnPositionedTable.table);
    }
    const { table } = firstUnPositionedTable;
    const { tableSource } = table;

    let hasWrapTablePosition = false;
    if (firstUnPositionedTable.isSlideTable === false || tableSource.textWrap === TableTextWrapType.NONE) {
        switch (tableSource.textWrap) {
            case TableTextWrapType.NONE: {
                table.top = section.top + lineTop;
                table.left = column.left + getTableLeft(
                    column.width,
                    table.width,
                    tableSource.align,
                    tableSource.indent,
                    shouldAllowImportedTableMarginOverflow(sectionBreakConfig.documentCompatibilityPolicy ?? getDocumentCompatibilityPolicy(), tableSource)
                );
                __avoidFlowAffectingDrawingsForTable(table, page, column, trialOverlay);
                __avoidNonOverlappingFloatingTables(table, page);
                break;
            }
            case TableTextWrapType.WRAP: {
                const storyPage = page.type === DocumentSkeletonPageType.HEADER || page.type === DocumentSkeletonPageType.FOOTER
                    ? ctx.storyPageGeometry
                    : undefined;
                const wrapTablePosition = __getWrapTablePosition(
                    table,
                    column,
                    lineTop,
                    lineHeight,
                    drawingAnchorTop,
                    sectionBreakConfig.documentCompatibilityPolicy,
                    storyPage
                );
                if (wrapTablePosition != null) {
                    table.top = wrapTablePosition.top;
                    table.left = wrapTablePosition.left;
                    hasWrapTablePosition = true;
                }
                break;
            }
            default: {
                throw new Error(`Unsupported table text wrap type: ${tableSource.textWrap}`);
            }
        }
    } else if (tableSource.textWrap === TableTextWrapType.WRAP) {
        table.top = section.top;
        if (tableSource.position.positionH.relativeFrom === ObjectRelativeFromH.COLUMN) {
            table.left = __getWrapTableLeft(table, column, page);
        }
    }

    const { top, left, height } = table;
    const localTop = top - section.top;

    // A short table and its note must move together. Waiting until the trailing
    // paragraph overflows leaves the table on the old page without its note.
    // Tables that already exceed the remaining body space still use row pagination below.
    if (ctx.footnoteLayout && localTop + height <= section.height && (column.lines.length > 0 || firstUnPositionedTable.isSlideTable) &&
        tableSource.textWrap === TableTextWrapType.NONE) {
        const bodyLimit = ctx.footnoteLayout.getTableBodyLimit(page, pages, sectionBreakConfig, table);
        if (top + height > bodyLimit + LINE_LAYOUT_OVERFLOW_TOLERANCE) {
            const previousLine = column.lines[column.lines.length - 1];
            const bodyBottom = previousLine ? section.top + previousLine.top + previousLine.lineHeight : section.top;
            ctx.footnoteLayout.getBodyLimit(page, pages, sectionBreakConfig, bodyBottom);
            return true;
        }
    }

    const verticalPosition = tableSource.position?.positionV;
    const documentStyle = ctx.dataModel?.documentStyle;
    const legacyWordLayout = isLegacyWordCompatibilityMode(Number(documentStyle?.compatibilitySettings?.compatibilityMode));
    const floating = tableSource.textWrap === TableTextWrapType.WRAP;
    // Legacy Word can keep an intact table in the bottom margin. Oversized tables still paginate by body height.
    const usesPhysicalPageBounds = floating && verticalPosition?.relativeFrom === ObjectRelativeFromV.PAGE &&
        (top < 0 || (legacyWordLayout && page.type === DocumentSkeletonPageType.BODY &&
            height <= page.pageHeight && localTop + height > section.height));
    const fitsPhysicalPage = usesPhysicalPageBounds &&
        top + height <= page.pageHeight - page.marginTop + LINE_LAYOUT_OVERFLOW_TOLERANCE;
    // Keep an already split Word table on its anchor page when there is room
    // for its first rows. Choose the row break using the current layout.
    const renderedTableBreak = floating && legacyWordLayout &&
        ctx.viewModel.getSelfOrHeaderFooterViewModel(page.segmentId).getBody()?.renderedPageBreaks?.some((index) => !tableNode.exclude(index)) === true;
    const keepFloatingTableTogether = floating &&
        documentStyle?.compatibilityFlags?.doNotBreakWrappedTables === BooleanNumber.TRUE;
    const canPaginateTable = (tableSource.textWrap === TableTextWrapType.NONE ||
        (page.type === DocumentSkeletonPageType.BODY &&
            isTraditionalDocumentCompatibility(sectionBreakConfig.documentCompatibilityPolicy))) &&
        ((localTop + height > section.height && !fitsPhysicalPage && !keepFloatingTableTogether) || table.hasPageBreak === true) &&
        firstUnPositionedTable.isSlideTable === false;
    // Word keeps wrapped tables intact inside their anchored column in multi-column
    // sections instead of flowing rows into the adjacent column.
    const canSliceTable = canPaginateTable && (!floating || section.columns.length <= 1 || table.hasPageBreak === true);
    const isTextAnchoredVertical = verticalPosition?.relativeFrom === ObjectRelativeFromV.PARAGRAPH ||
        verticalPosition?.relativeFrom === ObjectRelativeFromV.LINE;
    if (canPaginateTable &&
        floating && !renderedTableBreak &&
        isTextAnchoredVertical &&
        table.hasPageBreak !== true) {
        if (column.lines.length > 0) {
            const nextPosition = __getWrapTablePosition(table, column, 0, lineHeight, 0);
            // A text-anchored float that fits a fresh column moves with its anchor;
            // only oversized floats fall through to row slicing.
            if (nextPosition != null && nextPosition.top - section.top + height <= section.height + LINE_LAYOUT_OVERFLOW_TOLERANCE) {
                return true;
            }
        }
        const pageHasContent = page.sections.some((sec) => sec.columns.some((col) => col.lines.length > 0));
        if (!canSliceTable && pageHasContent) {
            return true;
        }
    }
    if (canSliceTable) {
        // Need split table.
        skeTablesInParagraph.pop();
        // A page-edge float can occupy the margins, including when its content
        // requires slicing. Its first slice must use the same bounds as an intact float.
        const availableHeight = usesPhysicalPageBounds
            ? page.pageHeight - page.marginTop - top
            : section.height - localTop;
        const tableLayoutPage = usesPhysicalPageBounds ? { ...page, marginTop: 0, marginBottom: 0 } : page;
        // TODO: handle nested table.
        const viewModel = ctx.viewModel.getSelfOrHeaderFooterViewModel(page.segmentId);

        // Slicing reuses the measured paragraphs and their bullet cache. Keep the
        // corresponding list counters so numbering also continues after the table.
        cachePrecomputedTableSkeleton(ctx, tableNode, table);

        const {
            fromCurrentPage,
            skeTables,
        } = createTableSkeletons(
            ctx,
            tableLayoutPage,
            viewModel,
            tableNode,
            sectionBreakConfig,
            availableHeight
        );
        if (!fromCurrentPage && skeTables.length > 0 && section.columns.length > 1 && column.lines.length > 0) {
            const nextColumn = section.columns[section.columns.indexOf(column) + 1] ?? section.columns[0];
            if (!isSameTableLayoutWidth(nextColumn.width, column.width)) {
                // No slice was placed here, so the table starts with the next column's width.
                skeTablesInParagraph.push(firstUnPositionedTable);
                return true;
            }
        }

        // Reset the position of the first table.
        skeTables.forEach((table, i) => {
            table.top = i === 0 && fromCurrentPage ? top : 0;
            table.left = left;
        });

        if (fromCurrentPage) {
            const firstTable = skeTables.shift()!;

            if (hasWrapTablePosition) {
                _checkWrapTableRelayout(ctx, firstTable, column, paragraphIndex, tableId);
            }

            // The first published slice supersedes an intact table retained for text wrapping.
            page.skeTables.delete(tableId);
            page.skeTables.set(firstTable.tableId, firstTable);
            firstTable.parent = page;
            ctx.footnoteLayout?.getTableBodyLimit(page, pages, sectionBreakConfig, firstTable);
            skeTablesInParagraph.push({
                table: firstTable,
                tableId: firstTable.tableId,
                hasPositioned: true,
                isSlideTable: true,
                tableNode,

            });
        }

        skeTablesInParagraph.push(...skeTables.map((table) => {
            return {
                table,
                tableId: table.tableId,
                hasPositioned: false,
                isSlideTable: true,
                tableNode,
            };
        }));

        return true;
    } else {
        page.skeTables.set(tableId, table);
        table.parent = page;
        ctx.footnoteLayout?.getTableBodyLimit(page, pages, sectionBreakConfig, table);
        firstUnPositionedTable.hasPositioned = true;

        if (
            floating &&
            (
                (tableSource.overlap === BooleanNumber.FALSE && top + height >= section.top + section.height) ||
                (
                    section.columns.length > 1 &&
                    page.type === DocumentSkeletonPageType.BODY &&
                    page.isNaturalPageOverflow === true &&
                    // In legacy Word layout the following text can use the next column.
                    !legacyWordLayout &&
                    isTextAnchoredVertical &&
                    localTop + height > section.height + LINE_LAYOUT_OVERFLOW_TOLERANCE
                )
            )
        ) {
            const nextParagraphEnd = ctx.viewModel.getBody()?.dataStream.indexOf(
                DataStreamTreeTokenType.PARAGRAPH,
                paragraphIndex + 1
            );
            if (nextParagraphEnd != null && nextParagraphEnd >= 0) {
                ctx.paragraphsOpenNewPage.add(nextParagraphEnd);
            }
        }

        const isLastTable = firstUnPositionedTable === skeTablesInParagraph[skeTablesInParagraph.length - 1];

        return !isLastTable;
    }
}

function _getCustomBlockIdsInLine(line: IDocumentSkeletonLine) {
    const customBlockIds: string[] = [];

    for (const divide of line.divides) {
        for (const glyph of divide.glyphGroup) {
            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK) {
                customBlockIds.push(glyph.drawingId!);
            }
        }
    }

    return customBlockIds;
}

function __updateTopBottomCustomBlockFlowBottom(
    paragraphConfig: IParagraphConfig,
    drawings: IDocumentSkeletonDrawing[],
    sectionTop: number
) {
    for (const drawing of drawings) {
        const { drawingOrigin } = drawing;
        if (
            drawingOrigin.layoutType !== PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM ||
            drawingOrigin.behindDoc === BooleanNumber.TRUE
        ) {
            continue;
        }

        const bottom = drawing.aTop + drawing.height + (drawingOrigin.distB ?? 0) - sectionTop;
        paragraphConfig.topBottomCustomBlockFlowBottom = Math.max(
            paragraphConfig.topBottomCustomBlockFlowBottom ?? Number.NEGATIVE_INFINITY,
            bottom
        );
    }
}

export function isNonFlowFloatingAnchor(
    glyphGroup: IDocumentSkeletonGlyph[],
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>
): boolean {
    return __getZeroWidthNonFlowFloatingAnchorDrawings(glyphGroup, paragraphNonInlineSkeDrawings).length > 0;
}

function __isPositionedCustomBlockOnlyLine(
    glyphGroup: IDocumentSkeletonGlyph[],
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>
) {
    let hasPositionedCustomBlock = false;

    for (const glyph of glyphGroup) {
        if (__isStructuralTerminatorGlyph(glyph) || __isIgnorableZeroSizeGlyph(glyph)) {
            continue;
        }

        if (glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK || glyph.drawingId == null) {
            return false;
        }

        const drawingOrigin = paragraphNonInlineSkeDrawings?.get(glyph.drawingId)?.drawingOrigin;
        if (drawingOrigin == null || drawingOrigin.layoutType === PositionedObjectLayoutType.INLINE) {
            return false;
        }

        hasPositionedCustomBlock = true;
    }

    return hasPositionedCustomBlock;
}

function __getZeroWidthNonFlowFloatingAnchorDrawings(
    glyphGroup: IDocumentSkeletonGlyph[],
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>
) {
    const drawings: IDocumentSkeletonDrawing[] = [];

    for (const glyph of glyphGroup) {
        if (__isStructuralTerminatorGlyph(glyph)) {
            continue;
        }

        if (__isIgnorableZeroSizeGlyph(glyph)) {
            continue;
        }

        if (glyph.streamType !== DataStreamTreeTokenType.CUSTOM_BLOCK || glyph.width !== 0 || glyph.drawingId == null) {
            return [];
        }

        const drawing = paragraphNonInlineSkeDrawings?.get(glyph.drawingId);
        const drawingOrigin = drawing?.drawingOrigin;
        if (drawing == null || drawingOrigin == null) {
            return [];
        }

        if (drawingOrigin.layoutType !== PositionedObjectLayoutType.WRAP_NONE) {
            return [];
        }

        drawings.push(drawing);
    }

    return drawings;
}

function __isIgnorableZeroSizeGlyph(glyph: IDocumentSkeletonGlyph) {
    return glyph.content === '' &&
        glyph.drawingId == null &&
        glyph.width === 0 &&
        glyph.bBox.ba + glyph.bBox.bd === 0;
}

function __isStructuralTerminatorGlyph(glyph: IDocumentSkeletonGlyph) {
    return (
        glyph.streamType === DataStreamTreeTokenType.PARAGRAPH ||
        glyph.streamType === DataStreamTreeTokenType.SECTION_BREAK ||
        glyph.streamType === DataStreamTreeTokenType.DOCS_END
    );
}

function __hasFlowGlyph(glyphGroup: IDocumentSkeletonGlyph[]) {
    return glyphGroup.some((glyph) => {
        if (__isStructuralTerminatorGlyph(glyph)) {
            return false;
        }

        if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK) {
            return glyph.width !== 0;
        }

        return glyph.content !== '' || glyph.width > 0 || glyph.bBox.ba + glyph.bBox.bd > 0;
    });
}

function _reLayoutCheck(
    ctx: ILayoutContext,
    floatObjects: IFloatObject[],
    column: IDocumentSkeletonColumn,
    paragraphIndex: number,
    excludeLine?: IDocumentSkeletonLine
): IAppliedFloatReflowResult | undefined {
    const page = column.parent?.parent;
    if (page == null) {
        return undefined;
    }

    const decisions = evaluateFloatReflowDecisions(ctx, floatObjects, column, paragraphIndex, excludeLine);
    if (decisions.length === 0) {
        return undefined;
    }

    return applyFloatReflowDecisions(ctx, page, column, decisions);
}

export const __testing = {
    reLayoutCheck: _reLayoutCheck,
    getWrapTablePosition: __getWrapTablePosition,
    avoidFlowAffectingDrawingsForTable: __avoidFlowAffectingDrawingsForTable,
    avoidNonOverlappingFloatingTables: __avoidNonOverlappingFloatingTables,
    isGlyphGroupBeyondDivideWidth,
    checkPageBreak: isColumnCrossPageParagraph,
    updateAndPositionTable: _updateAndPositionTable,
    adjustExplicitTabStop: _adjustExplicitTabStop,
};

function _columnOperator(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType = BreakPointType.Normal,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    const lastPage = getLastPage(pages);
    const columnIsFull = isColumnFull(lastPage);

    if (columnIsFull === true) {
        _pageOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
    } else {
        _lineOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
    }
}

function _pageOperator(
    ctx: ILayoutContext,
    glyphGroup: IDocumentSkeletonGlyph[],
    pages: IDocumentSkeletonPage[],
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    isParagraphFirstShapedText: boolean,
    breakPointType = BreakPointType.Normal,
    defaultSpanMetrics?: IDefaultSpanMetrics
) {
    const curSkeletonPage: IDocumentSkeletonPage = getLastPage(pages);
    const { skeHeaders, skeFooters } = paragraphConfig;

    const nextPage = createSkeletonPage(
        ctx,
        sectionBreakConfig,
        { skeHeaders, skeFooters },
        getNextSkeletonPageNumber(curSkeletonPage, sectionBreakConfig),
        undefined,
        curSkeletonPage
    );
    nextPage.isNaturalPageOverflow = true;
    pages.push(nextPage);
    _columnOperator(ctx, glyphGroup, pages, sectionBreakConfig, paragraphConfig, isParagraphFirstShapedText, breakPointType, defaultSpanMetrics);
}

function _resolveCharacterIndents(
    ctx: ILayoutContext,
    glyphs: IDocumentSkeletonGlyph[],
    paragraphConfig: IParagraphConfig
): void {
    const style = paragraphConfig.paragraphStyle;
    if (!style) {
        return;
    }
    paragraphConfig.paragraphStyle = resolveParagraphCharacterIndents(ctx, glyphs, style);
}

/**
 * 17.3.1.12 ind (Paragraph Indentation)
 */
function __getIndentPadding(
    indentFirstLine: Nullable<INumberUnit>,
    hanging: Nullable<INumberUnit>,
    indentStart: Nullable<INumberUnit>,
    indentEnd: Nullable<INumberUnit>,
    charSpaceApply: number,
    isParagraphFirstShapedText = false
) {
    const indentFirstLineNumber = getNumberUnitValue(indentFirstLine, charSpaceApply);
    const hangingNumber = getNumberUnitValue(hanging, charSpaceApply);
    const indentStartNumber = getNumberUnitValue(indentStart, charSpaceApply);
    const indentEndNumber = getNumberUnitValue(indentEnd, charSpaceApply);

    let paddingLeft = indentStartNumber;
    const paddingRight = indentEndNumber;

    if (isParagraphFirstShapedText) {
        if (indentFirstLineNumber > 0) {
            paddingLeft += indentFirstLineNumber;
        } else if (hangingNumber > 0) {
            paddingLeft -= hangingNumber;
        }
    }

    return {
        paddingLeft,
        paddingRight,
        paragraphPaddingLeft: indentStartNumber,
        paragraphPaddingRight: indentEndNumber,
        // Word paragraph borders enclose hanging text, including on a wrapped final line.
        paragraphBorderPaddingLeft: indentStartNumber - (indentFirstLineNumber > 0 ? 0 : Math.max(0, hangingNumber)),
    };
}

function __getParagraphSpace(
    addAdjacentParagraphSpacing: boolean,
    lineSpacing: number = 0,
    spaceAbove: Nullable<INumberUnit>,
    spaceBelow: Nullable<INumberUnit>,
    isParagraphFirstShapedText: boolean,
    preLine?: IDocumentSkeletonLine,
    suppressSpaceAbove = false,
    drawingMLLineHeight?: number,
    wordLineUnits = false
) {
    // Unable to read the paragraph information from the previous line,
    // So add the spaceBelowApply information to each line when creating a new line.
    // `SpaceBelowApply` will not participate in the current line height calculation.
    const spaceBelowApply = getParagraphSpaceValue(spaceBelow, lineSpacing, drawingMLLineHeight, wordLineUnits);

    if (isParagraphFirstShapedText) {
        let marginTop = suppressSpaceAbove ? 0 : getParagraphSpaceValue(spaceAbove, lineSpacing, drawingMLLineHeight, wordLineUnits);

        if (preLine) {
            const { spaceBelowApply: preSpaceBelowApply } = preLine;
            if (addAdjacentParagraphSpacing) {
                // DrawingML and Word's fixed-spacing compatibility option add adjacent spacing.
                marginTop += preSpaceBelowApply;
            } else if (marginTop < preSpaceBelowApply) {
                const maxValue = Math.max(preSpaceBelowApply, marginTop);
                // spaceBelow and spaceAbove compare the size, the larger one takes effect
                // 17.3.1.33 spacing (Spacing Between Lines and Above/Below Paragraph)
                // Reflowing the following line can visit this paragraph boundary
                // again. Replace the applied spacing instead of accumulating it.
                preLine.lineHeight += maxValue - (preLine.marginBottom ?? 0);
                setLineMarginBottom(preLine, maxValue);
                // Remove the marginTop of the current line.
                marginTop = 0;
            }
        }
        return {
            marginTop,
            spaceBelowApply,
        };
    }

    return {
        marginTop: 0,
        spaceBelowApply,
    };
}

function getParagraphSpaceValue(value: Nullable<INumberUnit>, lineSpacing: number, drawingMLLineHeight?: number, wordLineUnits = false): number {
    // Word measures paragraph line units as 12 points, independently of selected line spacing.
    if (wordLineUnits && value?.u === NumberUnitType.LINE) {
        return getNumberUnitValue(value, ptToPixel(12));
    }
    // DrawingML paragraph percentages use a normal line, independent of the paragraph's line spacing.
    const relativeToNormalLine = drawingMLLineHeight != null &&
        (value?.u === NumberUnitType.LINE || value?.u === NumberUnitType.PERCENT);
    return getNumberUnitValue(value, relativeToNormalLine ? drawingMLLineHeight : lineSpacing);
}

function __getParagraphAnchorLeft(
    sectionBreakConfig: ISectionBreakConfig,
    paragraphConfig: IParagraphConfig,
    indentStart: Nullable<INumberUnit>,
    pageType: DocumentSkeletonPageType | undefined
) {
    // A header/footer column starts at the story edge, independently of paragraph indentation.
    if (pageType === DocumentSkeletonPageType.HEADER || pageType === DocumentSkeletonPageType.FOOTER) {
        return 0;
    }

    const { paragraphStyle = {} } = paragraphConfig;
    const { snapToGrid = BooleanNumber.TRUE } = paragraphStyle;
    const { gridType = GridType.LINES } = sectionBreakConfig;
    const { charSpace, defaultTabStop } = getCharSpaceConfig(sectionBreakConfig, paragraphConfig);
    const charSpaceApply = getCharSpaceApply(charSpace, defaultTabStop, gridType, snapToGrid);
    const paragraphAnchorLeft = getNumberUnitValue(indentStart, charSpaceApply);

    if (paragraphAnchorLeft > 0) {
        return paragraphAnchorLeft;
    }

    return getNumberUnitValue(paragraphConfig.docxFallbackAnchorLeft, charSpaceApply);
}

function getDrawingMLNominalLineHeight(
    glyphGroup: IDocumentSkeletonGlyph[],
    sectionBreakConfig: ISectionBreakConfig,
    hasInlineCustomBlock = false
): number | undefined {
    if (sectionBreakConfig.documentCompatibilityPolicy?.mode !== 'drawingml' || hasInlineCustomBlock ||
        glyphGroup.some((glyph) => glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width !== 0)) {
        return undefined;
    }
    const textGlyphs = glyphGroup.filter((glyph) =>
        glyph.content && glyph.streamType !== DataStreamTreeTokenType.PARAGRAPH && glyph.glyphType !== GlyphType.LIST
    );
    const fontSize = Math.max(0, ...(textGlyphs.length ? textGlyphs : glyphGroup)
        .map((glyph) => glyph.fontStyle?.originFontSize ?? 0)
        .filter((size) => Number.isFinite(size) && size > 0));
    return getNominalFontLineHeight(fontSize, sectionBreakConfig.documentCompatibilityPolicy);
}

export function getLineHeightMetrics(
    glyphLineHeight: number,
    paragraphLineGapDefault: number,
    linePitch: number,
    gridType: GridType,
    lineSpacing: number,
    spacingRule: SpacingRule,
    snapToGrid: BooleanNumber,
    useWordStyleLineHeight = true,
    scaleAutoLineSpacingByGlyphHeight = true,
    normalLineHeight?: number,
    snapAutoLineSpacingToWholeGridLines = false,
    drawingMLLineHeight?: number,
    topAlignExactLineSpacing = false,
    minimumSpacingBeforeText = false
) {
    const usesLineGridType = gridType === GridType.LINES || gridType === GridType.LINES_AND_CHARS;
    const hasNoLineGrid = !usesLineGridType || snapToGrid === BooleanNumber.FALSE;
    if (hasNoLineGrid && ((!useWordStyleLineHeight && spacingRule === SpacingRule.EXACT) ||
        (drawingMLLineHeight != null && spacingRule === SpacingRule.AUTO))) {
        const lineSpacingApply = spacingRule === SpacingRule.EXACT
            ? scaleAutoLineSpacingByGlyphHeight ? lineSpacing : Math.max(lineSpacing, glyphLineHeight)
            : lineSpacing * drawingMLLineHeight!;
        const padding = (lineSpacingApply - glyphLineHeight) / 2;
        return {
            paddingTop: padding,
            paddingBottom: padding,
            contentHeight: glyphLineHeight,
            lineSpacingApply,
        };
    }
    if (!useWordStyleLineHeight) {
        let paddingTop = paragraphLineGapDefault;
        let paddingBottom = paragraphLineGapDefault;

        if (!usesLineGridType || snapToGrid === BooleanNumber.FALSE) {
            if (spacingRule === SpacingRule.AUTO) {
                return {
                    paddingTop,
                    paddingBottom,
                    contentHeight: lineSpacing * glyphLineHeight,
                    lineSpacingApply: glyphLineHeight,
                };
            }

            return {
                paddingTop,
                paddingBottom,
                contentHeight: Math.max(lineSpacing, glyphLineHeight),
                lineSpacingApply: lineSpacing,
            };
        }

        let lineSpacingApply = 0;
        if (spacingRule === SpacingRule.AUTO) {
            lineSpacingApply = lineSpacing * linePitch;
        } else {
            lineSpacingApply = lineSpacing;
        }

        if (glyphLineHeight + paragraphLineGapDefault * 2 < lineSpacingApply) {
            paddingTop = paddingBottom = (lineSpacingApply - glyphLineHeight) / 2;
        } else {
            lineSpacingApply = glyphLineHeight;
        }

        return {
            paddingTop,
            paddingBottom,
            contentHeight: glyphLineHeight,
            lineSpacingApply,
        };
    }

    const usesDocumentGrid =
        spacingRule === SpacingRule.AUTO
        && snapToGrid === BooleanNumber.TRUE
        && usesLineGridType;

    if (spacingRule === SpacingRule.AUTO) {
        // Inline objects keep their physical extent, but adjacent text still
        // contributes the paragraph's additional multiple-line leading.
        const gridLineSpacing = snapAutoLineSpacingToWholeGridLines
            ? Math.ceil(lineSpacing - 1e-6) * linePitch
            : lineSpacing * linePitch;
        const gridFontLineHeight = Math.max(glyphLineHeight, normalLineHeight ?? 0);
        let lineSpacingApply = usesDocumentGrid
            ? scaleAutoLineSpacingByGlyphHeight || snapAutoLineSpacingToWholeGridLines
                ? gridFontLineHeight > gridLineSpacing + 1e-6
                    ? Math.ceil((gridFontLineHeight - 1e-6) / linePitch) * linePitch
                    : gridLineSpacing
                : Math.max(glyphLineHeight, gridLineSpacing)
            : scaleAutoLineSpacingByGlyphHeight
                ? lineSpacing * Math.max(glyphLineHeight, normalLineHeight ?? 0)
                : Math.max(glyphLineHeight, normalLineHeight ?? 0) + Math.max(0, lineSpacing - 1) * (normalLineHeight ?? 0);
        if (
            !usesDocumentGrid
            && scaleAutoLineSpacingByGlyphHeight
            && normalLineHeight == null
            && lineSpacing <= 1.05
            && glyphLineHeight >= 30
        ) {
            lineSpacingApply *= 1.18;
        }
        const padding = (lineSpacingApply - glyphLineHeight) / 2;

        return {
            paddingTop: padding,
            paddingBottom: padding,
            contentHeight: glyphLineHeight,
            lineSpacingApply,
        };
    }

    if (spacingRule === SpacingRule.AT_LEAST) {
        const naturalLineHeight = Math.max(glyphLineHeight, normalLineHeight ?? 0);
        const usesGrid = minimumSpacingBeforeText &&
            snapToGrid === BooleanNumber.TRUE &&
            usesLineGridType &&
            linePitch > 0;
        const baseLineHeight = usesGrid
            ? Math.ceil((naturalLineHeight - 1e-6) / linePitch) * linePitch
            : naturalLineHeight;
        const lineSpacingApply = Math.max(lineSpacing, baseLineHeight);
        // Word places excess minimum spacing above the natural/grid line box.
        const paddingBottom = ((minimumSpacingBeforeText ? baseLineHeight : lineSpacingApply) - glyphLineHeight) / 2;

        return {
            paddingTop: lineSpacingApply - glyphLineHeight - paddingBottom,
            paddingBottom,
            contentHeight: glyphLineHeight,
            lineSpacingApply,
        };
    }

    // An explicit Word EXACT line box overrides the document grid pitch.
    let exactLineSpacingApply = lineSpacing;
    if (!scaleAutoLineSpacingByGlyphHeight) {
        exactLineSpacingApply = Math.max(exactLineSpacingApply, glyphLineHeight);
    }

    // EXACT follows the requested line box height even when it is smaller than the glyph box.
    // Negative padding lets subsequent lines advance by the exact value, which is closer to Word.
    const exactPadding = (exactLineSpacingApply - glyphLineHeight) / 2;

    return {
        paddingTop: topAlignExactLineSpacing ? 0 : exactPadding,
        paddingBottom: topAlignExactLineSpacing ? exactLineSpacingApply - glyphLineHeight : exactPadding,
        contentHeight: glyphLineHeight,
        lineSpacingApply: exactLineSpacingApply,
    };
}

export function updateInlineDrawingPosition(
    line: IDocumentSkeletonLine,
    paragraphInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>,
    unitId = '',
    blockAnchorTop?: number,
    paragraphNonInlineSkeDrawings?: Map<string, IDocumentSkeletonDrawing>,
    documentCompatibilityPolicy?: IParagraphConfig['documentCompatibilityPolicy'],
    blockAnchorLeft = 0,
    normalizeTraditionalColumnAnchor = false
) {
    const column = line.parent;
    const section = column?.parent;
    const page = line?.parent?.parent?.parent;

    if (page == null || column == null) {
        return;
    }

    const isPageBreak = isColumnCrossPageParagraph(column);

    const drawings: Map<string, IDocumentSkeletonDrawing> = new Map();
    const { top, lineHeight, marginBottom = 0 } = line;
    const sectionTop = section?.top ?? 0;
    const lineTop = sectionTop + top;
    const baseline = isTraditionalDocumentCompatibility(documentCompatibilityPolicy)
        ? lineTop + line.marginTop + line.paddingTop +
            getGlyphGroupFontBoundingBox(documentCompatibilityPolicy, ...line.divides.map((divide) => divide.glyphGroup)).boundingBoxAscent
        : undefined;

    for (const divide of line.divides) {
        for (const glyph of divide.glyphGroup) {
            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK && glyph.width !== 0) {
                const { drawingId } = glyph;

                if (drawingId == null) {
                    continue;
                }

                const drawing = paragraphInlineSkeDrawings?.get(drawingId);

                const drawingOrigin = drawing?.drawingOrigin;

                if (drawingOrigin == null || drawing == null) {
                    continue;
                }

                const { docTransform } = drawingOrigin;

                const { size, angle } = docTransform;
                const { width = 0, height = 0 } = size;
                const glyphHeight = glyph.bBox.bd + glyph.bBox.ba;
                const glyphLeft = divide.left + divide.paddingLeft + glyph.left;
                const blockLeft = column.left + glyphLeft;
                const viewport = getDocsCustomBlockRenderViewport(unitId, drawingId, {
                    blockLeft,
                    fallbackHeight: height,
                    fallbackWidth: width,
                    pageMarginLeft: page.marginLeft,
                    pageMarginRight: page.marginRight,
                    pageWidth: page.pageWidth,
                });
                const drawingWidth = viewport?.width ?? width;
                const drawingHeight = viewport?.height ?? height;
                const extent = drawingOrigin.effectExtent;
                const effectOffsetX = ((extent?.left ?? 0) - (extent?.right ?? 0)) / 2;
                const effectOffsetY = ((extent?.top ?? 0) - (extent?.bottom ?? 0)) / 2;
                drawing.aLeft = viewport
                    ? blockLeft + (viewport.offsetLeft ?? 0) + (extent?.left ?? 0)
                    : blockLeft + 0.5 * glyph.width - 0.5 * drawingWidth + effectOffsetX || 0;
                if (glyph.width > divide.width) {
                    for (const positionedDrawing of paragraphNonInlineSkeDrawings?.values() ?? []) {
                        const positionedOrigin = positionedDrawing.drawingOrigin;
                        if (
                            positionedOrigin == null ||
                            positionedOrigin.layoutType === PositionedObjectLayoutType.INLINE ||
                            positionedOrigin.layoutType === PositionedObjectLayoutType.WRAP_NONE ||
                            positionedOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
                        ) {
                            continue;
                        }

                        const positionedBottom = positionedDrawing.aTop + positionedDrawing.height;
                        const lineBottom = lineTop + lineHeight;
                        if (positionedDrawing.aTop >= lineBottom || positionedBottom <= lineTop) {
                            continue;
                        }

                        const positionedRight = positionedDrawing.aLeft + positionedDrawing.width;
                        const drawingRight = drawing.aLeft + drawingWidth;
                        if (positionedDrawing.aLeft < drawingRight && positionedRight > drawing.aLeft) {
                            drawing.aLeft = Math.max(
                                drawing.aLeft,
                                positionedDrawing.aLeft + positionedDrawing.width + (positionedOrigin.distR ?? 0)
                            );
                        }
                    }
                }
                const textPositionOffsetY = getInlineDrawingTextPositionOffsetPx(documentCompatibilityPolicy, glyph);
                drawing.width = drawingWidth;
                drawing.height = drawingHeight;
                // Inline pictures sit on the text baseline, not below its descenders or leading.
                drawing.aTop = (baseline == null
                    ? lineTop + lineHeight - 0.5 * glyphHeight - 0.5 * drawingHeight - marginBottom + effectOffsetY
                    : baseline - glyph.bBox.ba + 0.5 * (glyphHeight - drawingHeight) + effectOffsetY) - textPositionOffsetY;
                drawing.angle = angle;
                drawing.customBlockRenderViewport = viewport
                    ? {
                        bleedLeft: viewport.bleedLeft,
                        bleedWidth: viewport.bleedWidth,
                        contentHeight: viewport.contentHeight,
                        contentWidth: viewport.contentWidth,
                        height: viewport.height,
                        pageContentWidth: viewport.pageContentWidth,
                        viewScale: viewport.viewScale,
                        viewportHeight: viewport.viewportHeight,
                    }
                    : undefined;
                drawing.isPageBreak = isPageBreak;
                drawing.lineTop = lineTop;
                drawing.columnLeft = column.left;
                drawing.blockAnchorTop = blockAnchorTop == null ? lineTop : sectionTop + blockAnchorTop;
                drawing.blockAnchorLeft = blockAnchorLeft;
                drawing.normalizeTraditionalColumnAnchor = normalizeTraditionalColumnAnchor;
                drawing.pageAnchorLeft = normalizeTraditionalColumnAnchor ? page.marginLeft : 0;
                drawing.lineHeight = line.lineHeight;

                drawings.set(drawing.drawingId, drawing);
            }
        }
    }
    const res = new Map([...page.skeDrawings, ...drawings]);
    page.skeDrawings = res;
}

function __evaluateDrawingCandidates(
    ctx: ILayoutContext,
    lineTop: number,
    lineHeight: number,
    column: IDocumentSkeletonColumn,
    placementOptions: IDrawingPlacementOptions,
    blockAnchorTop?: number,
    needPositionDrawings: IDocumentSkeletonDrawing[] = [],
    blockAnchorLeft = 0,
    fragmentAnchorTop?: number
): IEvaluatedDrawingBatch | undefined {
    if (needPositionDrawings.length === 0) {
        return;
    }

    const anchorContext = createAnchorContext({
        ctx,
        column,
        lineTop,
        lineHeight,
        paragraphLeft: blockAnchorLeft,
        blockAnchorTop,
        fragmentAnchorTop,
    });
    if (anchorContext == null || shouldSkipAnchorPlacement(anchorContext, placementOptions.isParagraphFirstShapedText)) {
        return;
    }

    const { page } = anchorContext;
    const drawings: Map<string, IDocumentSkeletonDrawing> = new Map();
    const placements: Map<string, IDrawingPlacement> = new Map();

    for (const drawing of needPositionDrawings) {
        const { drawingOrigin } = drawing;
        if (!drawingOrigin) {
            continue;
        }

        const { size } = drawingOrigin.docTransform;
        const viewport = drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM
            ? getDocsCustomBlockRenderViewport(ctx.dataModel.getUnitId?.() ?? '', drawing.drawingId, {
                fallbackHeight: size.height ?? 0,
                fallbackWidth: size.width ?? 0,
                pageMarginLeft: page.marginLeft,
                pageMarginRight: page.marginRight,
                pageWidth: page.pageWidth,
            })
            : null;
        const placement = evaluateDrawingPlacement(
            anchorContext,
            placementOptions,
            drawing.drawingId,
            drawingOrigin,
            viewport,
            drawing.wrapPolygonTopOffset
        );
        if (placement == null) {
            return;
        }

        drawings.set(drawing.drawingId, drawing);
        placements.set(drawing.drawingId, placement);
    }

    return { drawings, placements, segmentId: page.segmentId };
}

// Update the absolute position of paragraphNonInlineSkeDrawings, relative to the first line layout of the paragraph
function __updateDrawingPosition(
    column: IDocumentSkeletonColumn,
    drawings?: Map<string, IDocumentSkeletonDrawing>,
    overwriteTopBottomPosition = false
) {
    const page = column.parent?.parent;
    if (drawings == null || drawings.size === 0 || page == null) {
        return;
    }

    for (const drawing of drawings.values()) {
        const originDrawing = page.skeDrawings.get(drawing.drawingId);

        if (originDrawing) {
            // If it's a layout that splits the text up and down,
            // choose an image that is closer to the bottom for the layout.
            if (originDrawing.drawingOrigin.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
                if (overwriteTopBottomPosition) {
                    page.skeDrawings.set(drawing.drawingId, drawing);
                } else {
                    const lowerDrawing = originDrawing.aTop > drawing.aTop ? originDrawing : drawing;
                    page.skeDrawings.set(drawing.drawingId, lowerDrawing);
                }
            } else {
                page.skeDrawings.set(drawing.drawingId, drawing);
            }
        } else {
            page.skeDrawings.set(drawing.drawingId, drawing);
        }
    }
}

function __getGlyphGroupWidth(glyphGroup: IDocumentSkeletonGlyph[], includeParagraphMark = false) {
    applyGlyphKerning(glyphGroup);
    const glyphGroupLen = glyphGroup.length;
    let width = 0;

    for (let i = 0; i < glyphGroupLen; i++) {
        const glyph = glyphGroup[i];
        // Word end marks do not consume line width. Other hosts may request a visible advance.
        if (glyph.streamType === DataStreamTreeTokenType.SECTION_BREAK ||
            (!includeParagraphMark && glyph.content === DataStreamTreeTokenType.PARAGRAPH)) {
            continue;
        }
        width += glyph.width;
    }
    return width;
}

function __getGlyphGroupByLine({ divides }: IDocumentSkeletonLine) {
    return divides.flatMap((divide) => divide.glyphGroup);
}

function __isNullLine(line: IDocumentSkeletonLine) {
    const glyphGroup = __getGlyphGroupByLine(line);

    return glyphGroup.every((glyph) => !glyph.content && !glyph.drawingId);
}
