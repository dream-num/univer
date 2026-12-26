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

import type { IParagraph } from '@univerjs/core';
import { CustomRangeType, DataStreamTreeTokenType, SpecialCharacterKind, Tools } from '@univerjs/core';
import type { ISectionBreakConfig } from '../../../../../basics/interfaces';
import type { DataStreamTreeNode } from '../../../view-model/data-stream-tree-node';
import type { DocumentViewModel } from '../../../view-model/document-view-model';
import {
    getFirstGrapheme,
    hasArabic,
    hasSpace,
    hasThai,
    hasTibetan,
    startWithEmoji,
} from '../../../../../basics/tools';
import { createSkeletonLetterGlyph, createSkeletonWordGlyph } from '../../model/glyph';
import { getCustomRangeGlyphMetrics, getFontCreateConfig } from '../../tools';

// Handle English word, English punctuation, number characters.
// https://en.wikipedia.org/wiki/CJK_characters
export function otherHandler(
    index: number,
    charArray: string,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IParagraph
) {
    const glyphGroup = [];
    let step = 0;
    let src = charArray;

    while (src.length) {
        const config = getFontCreateConfig(index + step, viewModel, paragraphNode, sectionBreakConfig, paragraph);
        // Keep ordinary ASCII cheap, but never expose a caret stop inside a combining sequence.
        const char = src.match(/^\p{ASCII}(?![\p{Mark}\u200D])/u)?.[0] ?? getFirstGrapheme(src);

        if (char == null) {
            break;
        }

        // Let the paragraph shaper resolve adjacent inline objects and note references.
        if (step > 0 && (char === DataStreamTreeTokenType.CUSTOM_BLOCK || char === '\uFFFC')) {
            break;
        }

        if (hasSpace(char) || startWithEmoji(charArray.substring(step)) || (config.textStyle.sc && hasArabic(char))) {
            break;
        }

        let rendered = char;
        if (char === '\u00AD' && sectionBreakConfig.documentCompatibilityPolicy?.mode !== 'drawingml') {
            const offset = paragraphNode.contentStartIndex + index + step;
            const optional = viewModel.getBody()?.customRanges?.some((range) =>
                range.rangeType === CustomRangeType.CUSTOM && range.wholeEntity === true &&
                range.startIndex === offset && range.endIndex === offset &&
                range.properties?.kind === SpecialCharacterKind.OPTIONAL_HYPHEN);
            // Word paints literal U+00AD; only an explicit optional-hyphen object is discretionary.
            if (!optional) {
                rendered = '-';
            }
        }
        const glyph = createSkeletonLetterGlyph(rendered, config, getCustomRangeGlyphMetrics(index + step, viewModel, paragraphNode, config));
        glyph.raw = char;

        glyphGroup.push(glyph);

        src = src.substring(char.length);

        step += char.length;
    }

    return {
        step,
        glyphGroup,
    };
}

export function ArabicHandler(
    index: number,
    charArray: string,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IParagraph
) {
    const config = getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
    const start = paragraphNode.contentStartIndex + index;
    let run = viewModel.getTextRun(start);
    let step = 0;
    while (step < charArray.length && hasArabic(charArray[step])) {
        if (step && (!run || start + step >= run.ed)) {
            const next = viewModel.getTextRun(start + step);
            if (next !== run) {
                const font = getFontCreateConfig(index + step, viewModel, paragraphNode, sectionBreakConfig, paragraph);
                if (!Tools.diffValue(font.fontStyle, config.fontStyle)) break;
                run = next;
            }
        }
        step++;
    }

    return {
        step,
        glyphGroup: [createSkeletonLetterGlyph(charArray.slice(0, step), config)],
    };
}

export function emojiHandler(
    index: number,
    charArray: string,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IParagraph
) {
    const config = getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
    const firstGrapheme = getFirstGrapheme(charArray) || charArray[0];

    return {
        step: firstGrapheme.length,
        glyphGroup: [createSkeletonLetterGlyph(firstGrapheme, config)],
    };
}

export function TibetanHandler(
    index: number,
    charArray: string,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IParagraph
) {
    // Combine Tibetan phrases
    const config = getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
    const glyph = [];
    let step = 0;
    for (let i = 0; i < charArray.length; i++) {
        const newChar = charArray[i];
        if (hasTibetan(newChar)) {
            glyph.push(newChar);
            step++;
        } else {
            break;
        }
    }

    return {
        step,
        glyphGroup: [createSkeletonWordGlyph(glyph.join(''), config)],
    };
}

export function ThaiHandler(
    index: number,
    charArray: string,
    viewModel: DocumentViewModel,
    paragraphNode: DataStreamTreeNode,
    sectionBreakConfig: ISectionBreakConfig,
    paragraph: IParagraph
) {
    // Combine Thai phrases so complex text layout works correctly.
    const config = getFontCreateConfig(index, viewModel, paragraphNode, sectionBreakConfig, paragraph);
    const glyph = [];
    let step = 0;
    for (let i = 0; i < charArray.length; i++) {
        const newChar = charArray[i];
        if (hasThai(newChar)) {
            glyph.push(newChar);
            step++;
        } else {
            break;
        }
    }

    return {
        step,
        glyphGroup: [createSkeletonWordGlyph(glyph.join(''), config)],
    };
}
