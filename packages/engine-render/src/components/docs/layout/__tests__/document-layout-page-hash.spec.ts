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

import { afterEach, describe, expect, it } from 'vitest';
import { createParagraphLayoutTestBed } from '../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../doc-skeleton';
import { hashDocumentSkeletonPageGeometry } from '../document-layout-page-hash';
import { hydrateDocumentSkeletonPage, serializeDocumentSkeletonPage, shiftPageCharacterOffsets } from '../document-layout-page-patch';

describe('paginated geometry fingerprint', () => {
    let skeleton: DocumentSkeleton | undefined;

    afterEach(() => {
        skeleton?.dispose();
    });

    it('allows a shifted tail to reuse a page while rejecting a change to the text, font or line position', () => {
        const { viewModel, sectionBreakConfig } = createParagraphLayoutTestBed('The compact page still has a precise caret.\r');
        skeleton = DocumentSkeleton.create(viewModel, sectionBreakConfig.localeService);
        skeleton.calculate();
        const page = skeleton.getSkeletonData()!.pages[0];
        const patch = serializeDocumentSkeletonPage(page, true);
        const shifted = hydrateDocumentSkeletonPage(patch);
        shiftPageCharacterOffsets(shifted, 171);
        const baseline = hashDocumentSkeletonPageGeometry(page);
        expect(hashDocumentSkeletonPageGeometry(shifted)).toBe(baseline);

        const line = shifted.sections[0].columns[0].lines[0];
        const glyph = line.divides[0].glyphGroup[0];
        const firstCharacter = glyph.content;
        glyph.content = '漢';
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
        glyph.content = firstCharacter;
        const fontStyle = glyph.fontStyle!;
        glyph.fontStyle = { ...fontStyle, originFontSize: fontStyle.originFontSize + 2 };
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
        glyph.fontStyle = fontStyle;
        line.top += 1;
        expect(hashDocumentSkeletonPageGeometry(shifted)).not.toBe(baseline);
    });
});
