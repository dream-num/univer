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

import { DataStreamTreeTokenType } from '@univerjs/core';
import type { IDocumentSkeletonDivide, IDocumentSkeletonGlyph } from '../../../basics/i-document-skeleton-cached';
import type { IDocumentPageReferenceResult } from '../document-reference-layout';
import { getGlyphPairKerningAdjustment } from './model/glyph';
import { FontCache } from './shaping-engine/font-cache';

function fitPageReference(original: IDocumentSkeletonGlyph[], first: number, value: string): IDocumentSkeletonGlyph[] | undefined {
    const next: IDocumentSkeletonGlyph[] = [];
    let length = 0;
    let j = first;
    for (; j < original.length && length < value.length; j++) {
        const glyph = original[j];
        const font = glyph.fontStyle;
        const text = value.slice(length, length + glyph.count);
        if (!font || !glyph.count || !/^\d+$/.test(glyph.content) || glyph.raw !== glyph.content || glyph.count !== text.length ||
            glyph.count !== glyph.content.length || glyph.textSpacing || glyph.ts?.customGlyphKey || glyph.referenceSourceBoundary) {
            break;
        }
        if (text !== glyph.content) {
            const before = FontCache.getTextSize(glyph.content, font, true);
            const after = FontCache.getTextSize(text, font, true);
            if (before.width <= 0 || before.width !== after.width || before.ba !== after.ba || before.bd !== after.bd) break;
        }
        next.push(text === glyph.content ? glyph : { ...glyph, raw: text, content: text });
        length += text.length;
    }
    if (length !== value.length || original[j]?.raw !== DataStreamTreeTokenType.CUSTOM_RANGE_END ||
        next.every((glyph, k) => glyph === original[first + k])) {
        return undefined;
    }
    if (next.some((glyph, k) => k > 0 &&
        getGlyphPairKerningAdjustment(next[k - 1], glyph) !== getGlyphPairKerningAdjustment(original[first + k - 1], original[first + k]))) {
        return undefined;
    }
    return next;
}

/** Publish a whole result only when it fits its original line with identical advances. */
export function resolvePageReferenceGlyphs(
    divide: IDocumentSkeletonDivide,
    results: ReadonlyMap<number, IDocumentPageReferenceResult>
): IDocumentSkeletonGlyph[] {
    const original = divide.glyphGroup;
    let painted = original;
    let offset = divide.st;
    for (let i = 0; i < original.length; i++) {
        const marker = original[i];
        const result = marker.raw === DataStreamTreeTokenType.CUSTOM_RANGE_START ? results.get(offset) : undefined;
        offset += marker.count;
        if (!result || result.end > divide.ed || result.value.length !== result.end - result.start - 1) continue;

        const next = fitPageReference(original, i + 1, result.value);
        if (!next) continue;
        if (painted === original) painted = original.slice();
        for (let k = 0; k < next.length; k++) painted[i + 1 + k] = next[k];
    }
    return painted;
}
