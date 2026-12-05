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

import type { ICustomRangeForInterceptor } from '@univerjs/core';
import {
    BlockType,
    BooleanNumber,
    characterSpacingControlType,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocStyleType,
    DocumentFlavor,
    MODERN_DOCUMENT_DEFAULT_MARGIN,
    NamedStyleType,
    PositionedObjectLayoutType,
    SpecialCharacterKind,
    TabStopAlignment,
} from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import { getFontStyleString } from '../../../../../../basics/tools';
import { setDocsCustomBlockRenderViewportProvider } from '../../../../custom-block-render-viewport';
import { getDocumentCompatibilityPolicy } from '../../../../document-compatibility';
import { Lang } from '../../../hyphenation/lang';
import { BreakPointType } from '../../../line-breaker/break';
import { createSkeletonLetterGlyph } from '../../../model/glyph';
import { resolveNoteReferences } from '../../../note-numbering';
import { FontCache } from '../../../shaping-engine/font-cache';
import { clearFontCreateConfigCache } from '../../../tools';
import { lineBreaking } from '../linebreaking';
import { shaping } from '../shaping';
import { createParagraphLayoutTestBed } from './create-paragraph-layout-test-bed';
import wordUrlHyphenBreaks from './fixtures/word-url-hyphen-breaks.json';

describe('shaping', () => {
    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('selects independent complex-script emphasis inside mixed text in flavor %s', (documentFlavor) => {
        const content = 'Aא بب7';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor, textStyle: { bl: 1, complexScriptBold: false, complexScriptItalic: true } },
            body: { textRuns: [
                { st: 0, ed: 4, ts: { fontHint: 'cs', bidiLang: 'ar-SA' } },
                { st: 4, ed: 5, ts: { rtl: 1 } },
                { st: 5, ed: 6, ts: { complexScript: true } },
            ] },
        });
        const saved = JSON.stringify(bed.dataModel.getSnapshot());
        const glyphs = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig)
            .flatMap((item) => item.glyphs)
            .filter((glyph) => content.includes(glyph.content) && glyph.content !== '');
        expect(glyphs.map((glyph) => [glyph.content, glyph.fontStyle?.fontString.split(' ').slice(0, 2).join(' ')])).toEqual([
            ['A', 'normal bold'],
            ['א', 'normal bold'],
            [' ', 'normal bold'],
            ['ب', 'normal bold'],
            ['ب', 'italic normal'],
            ['7', 'italic normal'],
        ]);
        expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(saved);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        ['X', '9', 'é', 'e\u0301'].flatMap((suffix) => [false, true].map((field) =>
            ({ documentFlavor, suffix, field })))))('breaks before a Word fullwidth parenthesis after a word ($documentFlavor/$suffix/field=$field)', ({ documentFlavor, suffix, field }) => {
        const prefix = 'Reference 10-';
        const word = `20${suffix}`;
        const content = `${prefix}${field ? `\x1F${word}\x1E` : word}（978-1-23456-789-0）．`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
            body: { customRanges: field
                ? [{
                    rangeId: 'word-before-parenthesis',
                    rangeType: CustomRangeType.FIELD,
                    startIndex: prefix.length,
                    endIndex: prefix.length + 1 + word.length,
                    properties: { fieldType: 'REF', instruction: 'REF word_target', cachedResult: word },
                }]
                : [] },
        });
        try {
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const points = result.map((item) => (offset += item.glyphs.reduce((sum, glyph) => sum + glyph.count, 0)));
            expect(points.includes(content.indexOf('（'))).toBe(documentFlavor === DocumentFlavor.TRADITIONAL);
            expect(result.map((item) => item.text).join('').replace(/[\x1E\x1F]/g, '')).toBe(`${content.replace(/[\x1E\x1F]/g, '')}\r`);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['X', '9', 'é', 'e\u0301'])('retains a Word word beside an ASCII parenthesis: %s', (suffix) => {
        const content = `Reference 20${suffix}(978-1-23456-789-0)`;
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
        try {
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const points = result.map((item) => (offset += item.glyphs.reduce((sum, glyph) => sum + glyph.count, 0)));
            expect(points).not.toContain(content.indexOf('('));
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['\u00A0', '\u2060'])('retains an explicit Word no-break control before a fullwidth parenthesis: %s', (joiner) => {
        const content = `Reference 20X${joiner}（978-1-23456-789-0）`;
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
        try {
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const points = result.map((item) => (offset += item.glyphs.reduce((sum, glyph) => sum + glyph.count, 0)));
            expect(points).not.toContain(content.indexOf('（'));
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [
            characterSpacingControlType.compressPunctuation,
            characterSpacingControlType.compressPunctuationAndJapaneseKana,
            characterSpacingControlType.doNotCompress,
        ].flatMap((characterSpacingControl) =>
            ['（word）', '(word)', 'word', ' word', '字', ' 字', '9', '．（word）'].map((suffix) =>
                ({ documentFlavor, characterSpacingControl, suffix })))))('keeps a Word fullwidth stop with following text ($documentFlavor/$characterSpacingControl/$suffix)', ({ documentFlavor, characterSpacingControl, suffix }) => {
        const content = `Reference 10-20．${suffix}`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor, characterSpacingControl },
        });
        try {
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const breaks = result.map((item) => (offset += item.glyphs.reduce((total, glyph) => total + glyph.count, 0)));
            const stop = content.indexOf('．');
            const next = stop + 1 + Number(suffix.startsWith(' '));
            if (documentFlavor === DocumentFlavor.TRADITIONAL) {
                expect(breaks.some((position) => position > stop && position <= next)).toBe(false);
            } else if (suffix !== '．（word）') {
                expect(breaks.some((position) => position > stop && position <= next)).toBe(true);
            }
            expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each(['.', '。', '，', '）'])('retains a break after other Word punctuation: %s', (punctuation) => {
        const content = `Reference 10-20${punctuation}（978-1-23456-789-0）．`;
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
        try {
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const breaks = result.map((item) => (offset += item.glyphs.reduce((total, glyph) => total + glyph.count, 0)));
            expect(breaks).toContain(content.indexOf('（'));
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('retains a manual break after a Word fullwidth stop', () => {
        const content = 'Reference 10-20．\v（word）';
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL } });
        try {
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            expect(result.find((item) => item.text === '20．')?.breakPointType).toBe(BreakPointType.Mandatory);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        ['7', '168', '12345'].flatMap((number) => [false, true].map((field) => ({ documentFlavor, number, field })))))('keeps Word ellipsis and numeric reference labels together ($documentFlavor/$number/field=$field)', ({ documentFlavor, number, field }) => {
        const previousContext = Reflect.get(FontCache, '_context');
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(text: string) {
                return { width: text.length * 8, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 3, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3 };
            },
        } as unknown as CanvasRenderingContext2D);
        const prefix = `9  Special Arrangements${'\u2026'.repeat(28)}`;
        const content = `${prefix}${field ? `\x1F${number}\x1E` : number}`;
        const numberStart = prefix.length + Number(field);
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
            body: { customRanges: field
                ? [{
                    rangeId: 'reference-page-label',
                    rangeType: CustomRangeType.FIELD,
                    startIndex: prefix.length,
                    endIndex: numberStart + number.length,
                    properties: { fieldType: 'SEQ', instruction: `SEQ Figure \\r ${number}`, cachedResult: number, dirty: BooleanNumber.FALSE },
                }]
                : [] },
        });
        try {
            clearFontCreateConfigCache();
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const shaped = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const ordinaryBreaks = shaped.flatMap((item) => {
                offset += item.glyphs.reduce((total, glyph) => total + glyph.count, 0);
                return item.breakPointType === BreakPointType.Normal ? [offset] : [];
            });
            expect(ordinaryBreaks.some((position) => position >= prefix.length && position <= numberStart))
                .toBe(documentFlavor !== DocumentFlavor.TRADITIONAL);
            expect(shaped.flatMap((item) => item.glyphs).map((glyph) => glyph.raw).join('')).toBe(`${content}\r\n`);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            canvas.mockRestore();
            Reflect.set(FontCache, '_context', previousContext);
            FontCache.invalidateMetrics(() => true);
            clearFontCreateConfigCache();
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) =>
        [' ', '\v'].map((separator) => ({ documentFlavor, separator }))))('retains explicit breaks between ellipsis and reference labels ($documentFlavor/$separator)', ({ documentFlavor, separator }) => {
        const previousContext = Reflect.get(FontCache, '_context');
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(text: string) {
                return { width: text.length * 8, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 3, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3 };
            },
        } as unknown as CanvasRenderingContext2D);
        const content = `Label\u2026${separator}168`;
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor } });
        try {
            clearFontCreateConfigCache();
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const shaped = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const breaks = shaped.map((item) => {
                offset += item.glyphs.reduce((total, glyph) => total + glyph.count, 0);
                return offset;
            });
            expect(breaks).toContain(content.indexOf('168'));
            if (separator === '\v') {
                expect(shaped.find((item) => item.text === 'Label\u2026')?.breakPointType).toBe(BreakPointType.Mandatory);
            }
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            canvas.mockRestore();
            Reflect.set(FontCache, '_context', previousContext);
            FontCache.invalidateMetrics(() => true);
            clearFontCreateConfigCache();
        }
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, marked: false },
        { documentFlavor: DocumentFlavor.MODERN, marked: false },
        { documentFlavor: DocumentFlavor.TRADITIONAL, marked: true },
        { documentFlavor: DocumentFlavor.MODERN, marked: true },
    ])('distinguishes a literal hyphen from an optional object in $documentFlavor when marked=$marked', ({ documentFlavor, marked }) => {
        const previousContext = Reflect.get(FontCache, '_context');
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
            font: '',
            measureText(text: string) {
                return { width: Array.from(text).reduce((width, char) => width + (char === '\u00AD' ? 0 : 5), 0), fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 3, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3 };
            },
        } as unknown as CanvasRenderingContext2D);
        const content = 'A😀\u00ADB';
        const index = content.indexOf('\u00AD');
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
            body: { customRanges: [
                { rangeId: 'outer-bookmark', rangeType: CustomRangeType.BOOKMARK, startIndex: 0, endIndex: content.length - 1, properties: { bookmarkId: 'target' } },
                ...(marked ? [{ rangeId: 'optional', rangeType: CustomRangeType.CUSTOM, startIndex: index, endIndex: index, wholeEntity: true, properties: { kind: SpecialCharacterKind.OPTIONAL_HYPHEN } }] : []),
            ] },
        });
        try {
            clearFontCreateConfigCache();
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const glyphs = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig).flatMap((item) => item.glyphs);
            expect(glyphs.map((glyph) => glyph.raw).join('')).toBe(`${content}\r\n`);
            expect(glyphs.find((glyph) => glyph.raw === '\u00AD')).toMatchObject({ content: marked ? '\u00AD' : '-', count: 1, width: marked ? 0 : 5 });
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            canvas.mockRestore();
            Reflect.set(FontCache, '_context', previousContext);
            FontCache.invalidateMetrics(() => true);
            clearFontCreateConfigCache();
        }
    });

    it.each([false, true])('keeps Latin inter-word spaces narrow around East Asian quoted text (cross-run hints: %s)', (crossRunHints) => {
        const previousContext = Reflect.get(FontCache, '_context');
        Reflect.set(FontCache, '_context', null);
        FontCache.invalidateMetrics(() => true);
        const context = {
            font: '',
            measureText(this: CanvasRenderingContext2D, text: string) {
                const match = this.font.match(/([\d.]+)(pt|px)/);
                const em = match ? Number(match[1]) * (match[2] === 'pt' ? 4 / 3 : 1) : 16;
                return { width: text.length * em / 4, fontBoundingBoxAscent: em * 0.8, fontBoundingBoxDescent: em * 0.2, actualBoundingBoxAscent: em * 0.8, actualBoundingBoxDescent: em * 0.2 };
            },
        } as unknown as CanvasRenderingContext2D;
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
        const content = 'J. Smith, “Reference Study,” Document';
        const quotedStart = content.indexOf('“');
        const quotedEnd = content.indexOf('”') + 1;
        const style = { ff: 'Arial', eastAsiaFontFamily: 'Arial', fs: 11 };
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, balanceSingleByteDoubleByteWidth: BooleanNumber.TRUE },
            body: { textRuns: crossRunHints
                ? [{ st: 0, ed: quotedStart, ts: { ...style, fontHint: 'default' } }, { st: quotedStart, ed: quotedEnd, ts: { ...style, fontHint: 'eastAsia' } }, { st: quotedEnd, ed: content.length, ts: { ...style, fontHint: 'default' } }]
                : [{ st: 0, ed: content.length, ts: { ...style, fontHint: 'eastAsia' } }] },
        });
        try {
            clearFontCreateConfigCache();
            bed.sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.TRADITIONAL);
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const spaces = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig)
                .flatMap((item) => item.glyphs)
                .filter((glyph) => glyph.content === ' ');
            expect(spaces).toHaveLength(4);
            // Word's measured J. Smith / Reference Study gaps are narrower than the gaps next to hinted quotes.
            expect(spaces.map((glyph) => glyph.width)).toEqual([11 / 3, 22 / 3, 11 / 3, 22 / 3]);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            canvas.mockRestore();
            Reflect.set(FontCache, '_context', previousContext);
            FontCache.invalidateMetrics(() => true);
            clearFontCreateConfigCache();
        }
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, type: 'footnote' as const },
        { documentFlavor: DocumentFlavor.MODERN, type: 'footnote' as const },
        { documentFlavor: DocumentFlavor.TRADITIONAL, type: 'endnote' as const },
        { documentFlavor: DocumentFlavor.MODERN, type: 'endnote' as const },
    ])('shapes a $type directly after a quote in $documentFlavor documents', ({ documentFlavor, type }) => {
        const prefix = 'Word"';
        const content = `${prefix}\uFFFCafter`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
            body: {
                customRanges: [{ startIndex: prefix.length, endIndex: prefix.length, rangeId: 'note', rangeType: type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE, wholeEntity: true, properties: { noteId: 'note' } }],
            },
            notes: {
                note: { noteId: 'note', type, body: { dataStream: 'Explanation\r\n', paragraphs: [{ startIndex: 11 }], sectionBreaks: [{ startIndex: 12 }] } },
            },
        });
        try {
            bed.ctx.noteReferences = resolveNoteReferences(bed.dataModel.getSnapshot());
            const glyphs = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig).flatMap((item) => item.glyphs);
            expect(glyphs.map((glyph) => glyph.raw).join('')).toBe(`${content}\r\n`);
            expect(glyphs.filter((glyph) => glyph.noteId === 'note')).toMatchObject([{ content: type === 'footnote' ? '1' : 'i', raw: '\uFFFC', count: 1 }]);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { content: '오늘 전략을', inherited: 1, direct: undefined, lines: ['오늘 전략', '을'] },
        { content: '오늘 전략을', inherited: 1, direct: 0, lines: ['오늘 ', '전략을'] },
        { content: '오늘 전략을', inherited: 0, direct: 1, lines: ['오늘 전략', '을'] },
        { content: 'ab cdef', inherited: 1, direct: undefined, lines: ['ab cd', 'ef'] },
        { content: 'ab cdef', inherited: 1, direct: 0, lines: ['ab ', 'cdef'] },
    ])('honors inherited wrapping and direct overrides: $content / $inherited / $direct', ({ content, inherited, direct, lines }) => {
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: DocumentFlavor.DRAWINGML,
                defaultParagraphStyle: { wordWrap: inherited },
                pageSize: { width: 90, height: 600 },
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            body: {
                textRuns: [{ st: 0, ed: content.length, ts: { textAdvance: 10 } }],
                paragraphs: [{ startIndex: content.length, paragraphStyle: { wordWrap: direct, snapToGrid: BooleanNumber.FALSE } }],
            },
        });
        try {
            const shaped = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            const pages = lineBreaking(bed.ctx, bed.viewModel, shaped, bed.curPage, bed.paragraphNode, bed.sectionBreakConfig, null);
            expect(pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))
                .map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/\r$/, ''))).toEqual(lines);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { flavor: DocumentFlavor.MODERN, lines: ['오늘 ', '전략을'] },
        { flavor: DocumentFlavor.TRADITIONAL, lines: ['오늘 ', '전략을'] },
        { flavor: DocumentFlavor.UNSPECIFIED, lines: ['오늘 전략', '을'] },
        { flavor: DocumentFlavor.DRAWINGML, lines: ['오늘 ', '전략을'] },
        { flavor: undefined, lines: ['오늘 ', '전략을'] },
    ])('wraps Korean words according to the host layout: $flavor', ({ flavor, lines }) => {
        const content = '오늘 전략을';
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: flavor,
                pageSize: { width: 50 + 2 * (flavor == null || flavor === DocumentFlavor.MODERN ? MODERN_DOCUMENT_DEFAULT_MARGIN : 20), height: 600 },
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            body: {
                textRuns: [{ st: 0, ed: content.length, ts: { textAdvance: 10 } }],
                paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }],
            },
        });
        try {
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const actual = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))
                .map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/\r$/, ''));
            expect(actual).toEqual(lines);
            expect(dataModel.getBody()?.dataStream).toBe(`${content}\r\n`);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each([DocumentFlavor.MODERN, DocumentFlavor.TRADITIONAL])('splits oversized Korean words only between graphemes: %s', (flavor) => {
        const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text) => ({
            width: [...segmenter.segment(text)].length * 10,
            fontBoundingBoxAscent: 10,
            fontBoundingBoxDescent: 2,
            actualBoundingBoxAscent: 10,
            actualBoundingBoxDescent: 2,
        }));
        const content = '한글단어'.normalize('NFD').repeat(128);
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig, curPage } = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor: flavor,
                pageSize: { width: 20 + 2 * (flavor === DocumentFlavor.MODERN ? MODERN_DOCUMENT_DEFAULT_MARGIN : 20), height: 600 },
                renderConfig: { zeroWidthParagraphBreak: BooleanNumber.TRUE },
            },
            body: {
                paragraphs: [{ startIndex: content.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }],
            },
        });
        try {
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const lines = pages.flatMap((page) => page.sections.flatMap((section) => section.columns.flatMap((column) => column.lines)))
                .map((line) => line.divides.flatMap((divide) => divide.glyphGroup.map((glyph) => glyph.content)).join('').replace(/\r$/, ''));
            expect(lines).toEqual(Array.from({ length: 128 }, () => ['한글', '단어'].map((text) => text.normalize('NFD'))).flat());
        } finally {
            measure.mockRestore();
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each([
        { content: '/\t/\t/\t/', positions: [0, 100, 200, 300] },
        { content: '/\t/1\t/\t/', positions: [0, 100, 200, 300] },
        { content: '/1\t/1\t/1\t/', positions: [0, 100, 200, 300] },
        { content: '\t/\t/\t/', positions: [100, 200, 300] },
        { content: '/\t\t/\t/', positions: [0, 200, 300] },
    ])(
        'keeps fixed tab anchors after preceding text changes: $content',
        ({ content, positions }) => {
            const testBed = createParagraphLayoutTestBed(content, {
                documentStyle: { pageSize: { width: 800, height: 600 } },
                body: {
                    textRuns: Array.from(content, (character, index) => ({
                        st: index,
                        ed: index + 1,
                        ts: { textAdvance: character === '\t' ? 92 : 8 },
                    })),
                    paragraphs: [{
                        startIndex: content.length,
                        paragraphStyle: {
                            tabStops: [100, 200, 300].map((offset) => ({ offset, alignment: TabStopAlignment.START })),
                            fixedTabStops: BooleanNumber.TRUE,
                        },
                    }],
                },
            });
            const { ctx, paragraphNode, viewModel, sectionBreakConfig, curPage } = testBed;
            const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            const pages = lineBreaking(ctx, viewModel, shaped, curPage, paragraphNode, sectionBreakConfig, null);
            const glyphs = pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup;

            expect(glyphs.filter((glyph) => glyph.content === '/').map((glyph) => glyph.left))
                .toEqual(positions);
        }
    );

    it.each([
        { content: 'that require tool us', fixed: true, expectedAscent: 12, expectedDescent: 4 },
        { content: 'that require tool us ', fixed: true, expectedAscent: 12, expectedDescent: 4 },
        { content: '', fixed: true, expectedAscent: 17, expectedDescent: 0 },
        { content: 'that require tool us', fixed: false, expectedAscent: 17, expectedDescent: 0 },
    ])('preserves surviving positioned text metrics after paragraph merging: $content / $fixed', ({
        content,
        fixed,
        expectedAscent,
        expectedDescent,
    }) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: {
                paragraphs: [{
                    startIndex: content.length,
                    paragraphId: 'merged-positioned-paragraph',
                    paragraphStyle: { textStyle: { lineAscent: 17, lineDescent: 0 } },
                }],
                textRuns: [
                    ...(content.length ? [{ st: 0, ed: content.length, ts: { lineAscent: 12, lineDescent: 4 } }] : []),
                    { st: content.length, ed: content.length + 1, ts: { lineAscent: 17, lineDescent: 0 } },
                ],
            },
            documentStyle: {
                renderConfig: {
                    zeroWidthParagraphBreak: BooleanNumber.TRUE,
                    topAlignExactLineSpacing: fixed ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                },
                documentFlavor: DocumentFlavor.TRADITIONAL,
            },
        });
        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
            .flatMap((item) => item.glyphs);
        const paragraphMark = glyphs.find((glyph) => glyph.content === '\r');

        expect(paragraphMark?.bBox.ba).toBe(expectedAscent);
        expect(paragraphMark?.bBox.bd).toBe(expectedDescent);
        expect(viewModel.getDataModel().getBody()?.textRuns?.slice(-1)[0].ts)
            .toEqual({ lineAscent: 17, lineDescent: 0 });
    });

    it.each(['…', '….', '....', ',...'])('keeps spaced trailing punctuation with its preceding Word token (%s)', (punctuation) => {
        const content = `Before word ${punctuation} after`;
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        try {
            const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            expect(result.map((item) => item.text)).toContain(`word ${punctuation} `);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
        }
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, separator: '  ', joined: true },
        { flavor: DocumentFlavor.MODERN, separator: ' ', joined: false },
        { flavor: DocumentFlavor.TRADITIONAL, separator: '\t', joined: false },
        { flavor: DocumentFlavor.TRADITIONAL, separator: '\v', joined: false },
    ])('preserves the mode and authored boundaries around ellipses: %s', ({ flavor, separator, joined }) => {
        const content = `Before word${separator}… after`;
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: flavor } });
        const before = JSON.stringify(bed.dataModel.getSnapshot());
        try {
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            expect(result.some((item) => item.text.includes(`word${separator}…`))).toBe(joined);
            expect(result.map((item) => item.text).join('')).toBe(`${content.replace('\v', '')}\r`);
            if (separator === '\v') {
                expect(result.find((item) => item.text.endsWith('word'))?.breakPointType).toBe(BreakPointType.Mandatory);
            }
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, enabled: BooleanNumber.TRUE, sa: 100, sc: 0 },
        { flavor: DocumentFlavor.TRADITIONAL, enabled: BooleanNumber.TRUE, sa: 50, sc: 1.5 },
        { flavor: DocumentFlavor.TRADITIONAL, enabled: BooleanNumber.FALSE, sa: 100, sc: 0 },
        { flavor: DocumentFlavor.TRADITIONAL, enabled: undefined, sa: 100, sc: 0 },
        { flavor: DocumentFlavor.MODERN, enabled: BooleanNumber.TRUE, sa: 100, sc: 0 },
    ])('balances authored Latin whitespace only with Word compatibility enabled: %j', ({ flavor, enabled, sa, sc }) => {
        // Native Word COM: leading/trailing and consecutive spaces become half-em;
        // an isolated inter-word space keeps its font advance, even in the same run.
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue({
            width: 6,
            fontBoundingBoxAscent: 10,
            fontBoundingBoxDescent: 2,
            actualBoundingBoxAscent: 0,
            actualBoundingBoxDescent: 0,
        });
        const content = ' A B  C ';
        const shape = (balanceSingleByteDoubleByteWidth?: BooleanNumber) => {
            clearFontCreateConfigCache();
            const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
                documentStyle: { documentFlavor: flavor, balanceSingleByteDoubleByteWidth },
                body: { textRuns: [
                    { st: 0, ed: 5, ts: { ff: 'Calibri', fs: 12, sa, sc } },
                    { st: 5, ed: content.length, ts: { ff: 'Calibri', fs: 24, sa, sc } },
                ] },
            });
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(flavor);
            const before = JSON.stringify(dataModel.getSnapshot());
            const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs);
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
            expect(glyphs.map((glyph) => glyph.content).join('')).toBe(`${content}\r`);
            return glyphs;
        };
        try {
            const ordinary = shape(BooleanNumber.FALSE);
            const balanced = shape(enabled);
            for (let index = 0; index < content.length; index++) {
                if (flavor === DocumentFlavor.TRADITIONAL && enabled === BooleanNumber.TRUE && [0, 4, 5, 7].includes(index)) {
                    const halfEm = (index < 5 ? 12 : 24) / 0.75 / 2 * sa / 100;
                    expect(balanced[index].width).toBeCloseTo(halfEm + sc / 0.75);
                    expect(balanced[index].bBox.width).toBeCloseTo(halfEm);
                } else {
                    expect(balanced[index].width).toBe(ordinary[index].width);
                }
            }
        } finally {
            measure.mockRestore();
            clearFontCreateConfigCache();
        }
    });

    it('keeps hidden runs in source offsets and honors explicit visible overrides', () => {
        const content = 'A隐藏😀Visible';
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { textStyle: { hidden: true }, documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { textRuns: [
                { st: 0, ed: 1, ts: { hidden: false } },
                { st: 1, ed: 5, ts: { fs: 80 } },
                { st: 5, ed: content.length + 1, ts: { hidden: false } },
            ] },
        });
        const shaped = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const glyphs = shaped.flatMap((item) => item.glyphs);
        const hidden = glyphs.filter((glyph) => glyph.ts?.hidden);
        expect(hidden.map((glyph) => glyph.raw).join('')).toContain('隐藏😀');
        expect(hidden.every((glyph) => glyph.width === 0 && glyph.bBox.ba === 0 && glyph.bBox.bd === 0)).toBe(true);
        expect(glyphs.map((glyph) => glyph.content).join('')).toContain('AVisible');
        expect(shaped.map((item) => item.text).join('')).not.toContain('隐藏');
        expect(glyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(paragraphNode.content!.length);
        expect(dataModel.getSnapshot().body?.dataStream).toBe(`${content}\r\n`);
    });

    it.each([PositionedObjectLayoutType.INLINE, PositionedObjectLayoutType.WRAP_SQUARE])('keeps effect extents separate from drawing geometry (%s)', (layoutType) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('\b', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { customBlocks: [{ startIndex: 0, blockId: 'effects' }] },
            drawings: {
                effects: {
                    drawingId: 'effects',
                    layoutType,
                    effectExtent: { left: 2, top: 3, right: 7, bottom: 11 },
                    docTransform: { size: { width: 40, height: 50 }, positionH: {}, positionV: {}, angle: 0 },
                },
            },
        });
        const glyph = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig).flatMap((item) => item.glyphs)[0];
        expect(glyph.width).toBe(layoutType === PositionedObjectLayoutType.INLINE ? 49 : 0);
        expect(glyph.bBox.ba).toBe(layoutType === PositionedObjectLayoutType.INLINE ? 53 : 0);
        expect(glyph.bBox.bd).toBe(layoutType === PositionedObjectLayoutType.INLINE ? 11 : 0);
        expect(viewModel.getDataModel().getSnapshot().drawings?.effects.docTransform.size).toEqual({ width: 40, height: 50 });
    });

    it.each([PositionedObjectLayoutType.INLINE, PositionedObjectLayoutType.WRAP_SQUARE, PositionedObjectLayoutType.WRAP_NONE])(
        'resolves pictures and run styles after a wrapped table: %s',
        (layoutType) => {
            const table = '\x1A\x1B\x1CCell\r\n\x1D\x0E\x0F';
            const content = `${table}\bTail`;
            const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
                body: {
                    paragraphs: [
                        { startIndex: 7, paragraphId: 'cell' },
                        { startIndex: content.length, paragraphId: 'table-tail' },
                    ],
                    customBlocks: [{ startIndex: table.length, blockId: 'tail-picture' }],
                    textRuns: [
                        { st: 0, ed: table.length, ts: { ff: 'Arial', fs: 9 } },
                        { st: table.length, ed: content.length + 1, ts: { ff: 'Cambria', fs: 18 } },
                    ],
                },
                drawings: {
                    'tail-picture': {
                        drawingId: 'tail-picture',
                        layoutType,
                        docTransform: { size: { width: 40, height: 50 }, positionH: {}, positionV: {}, angle: 0 },
                    },
                },
            });
            expect(paragraphNode.startIndex).toBe(0);
            expect(paragraphNode.content).toBe('\bTail\r\n');
            const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs);
            expect(glyphs[0].drawingId).toBe('tail-picture');
            expect(glyphs[0].width).toBe(layoutType === PositionedObjectLayoutType.INLINE ? 40 : 0);
            expect(glyphs.find((glyph) => glyph.content === 'T')?.ts).toMatchObject({ ff: 'Cambria', fs: 18 });
        }
    );

    it.each([undefined, 'Heading5'])('preserves resolved Word heading formatting while retaining native presets: %s', (styleId) => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Title', {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: {
                paragraphs: [{
                    startIndex: 5,
                    paragraphId: 'heading-font',
                    styleId,
                    paragraphStyle: {
                        namedStyleType: NamedStyleType.HEADING_5,
                        textStyle: { ff: 'Cambria', fs: 12 },
                    },
                }],
            },
        });
        const glyph = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)[0].glyphs[0];
        expect(glyph.ts?.ff).toBe('Cambria');
        expect(glyph.ts?.fs).toBe(12);
        expect(glyph.ts?.bl === BooleanNumber.TRUE).toBe(styleId == null);
    });

    it('uses the document font classification for missing glyph fallback without changing authored runs', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('中', {
            documentStyle: {
                documentFlavor: 1,
                fontFamilyClasses: { 'Authored Roman': 'roman' },
            },
            body: { textRuns: [{ st: 0, ed: 1, ts: { ff: 'Authored Roman', fs: 12 } }] },
        });
        const glyph = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)[0].glyphs[0];
        expect(glyph.fontStyle?.fontFamily).toBe('"Authored Roman", serif');
        expect(glyph.ts?.ff).toBe('Authored Roman');
        expect(viewModel.getDataModel().getBody()?.textRuns?.[0].ts?.ff).toBe('Authored Roman');
    });

    it.each([
        { documentFlavor: DocumentFlavor.TRADITIONAL, noteLabel: undefined },
        { documentFlavor: DocumentFlavor.MODERN, noteLabel: undefined },
        { documentFlavor: DocumentFlavor.TRADITIONAL, noteLabel: '3' },
        { documentFlavor: DocumentFlavor.MODERN, noteLabel: '3' },
    ])('keeps Latin substitutes ahead of the East Asian slot in $documentFlavor with note label $noteLabel', ({ documentFlavor, noteLabel }) => {
        const bed = createParagraphLayoutTestBed('A中', {
            documentStyle: {
                documentFlavor,
                fontFamilyClasses: { 'Unavailable Author Font': 'auto' },
                fontFamilyFallbacks: { 'Unavailable Author Font': 'Alternate Family' },
                textStyle: { ff: 'Unavailable Author Font', eastAsiaFontFamily: 'SimSun', fs: 13, bl: 1 },
            },
        });
        try {
            bed.ctx.noteLabel = noteLabel;
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const glyphs = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig)
                .flatMap((item) => item.glyphs);
            const latin = glyphs.find((glyph) => glyph.content === 'A')!;
            const eastAsian = glyphs.find((glyph) => glyph.content === '中')!;
            expect(latin.fontStyle?.fontFamily).toBe('"Unavailable Author Font", "Alternate Family", Calibri, SimSun');
            expect(eastAsian.fontStyle?.fontFamily.split(',')[0].trim()).toBe('SimSun');
            if (noteLabel != null) {
                const label = glyphs.find((glyph) => glyph.content === noteLabel && glyph.count === 0)!;
                expect(label.fontStyle?.fontFamily).toBe(latin.fontStyle?.fontFamily);
                expect(label.ts?.ff).toBe('Unavailable Author Font');
            }
            expect(latin.ts?.ff).toBe('Unavailable Author Font');
            expect(eastAsian.ts?.eastAsiaFontFamily).toBe('SimSun');
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('uses document font alternates for rendering without replacing authored run fonts', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello', {
            documentStyle: {
                documentFlavor: 1,
                fontFamilyFallbacks: { 'Mind Meridian': 'Cambria', Cambria: 'Mind Meridian' },
            },
            body: { textRuns: [{ st: 0, ed: 5, ts: { ff: 'Mind Meridian', fs: 12 } }] },
        });
        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
            .flatMap((item) => item.glyphs);
        expect(glyphs[0].fontStyle?.fontFamily).toBe('"Mind Meridian", Cambria');
        expect(glyphs[0].fontStyle?.fontString).toContain('12pt "Mind Meridian", Cambria');
        expect(glyphs[0].ts?.ff).toBe('Mind Meridian');
        expect(viewModel.getDataModel().getBody()?.textRuns?.[0].ts?.ff).toBe('Mind Meridian');
    });

    it.each(['Ae\u0301👩‍💻', 'Aمرحبا', '中\uFE00A', 'A中A'])('preserves source graphemes and inherited tracking in %s', (content) => {
        const textStyle = { ff: 'Tracking shaping', fs: 12, sc: -3 };
        const font = getFontStyleString(textStyle).fontString;
        for (const text of ['A', 'e\u0301', '👩‍💻', 'مرحبا', '中\uFE00', '中']) {
            FontCache.setFontMeasureCache(font, text, {
                width: 10,
                fontBoundingBoxAscent: 12,
                fontBoundingBoxDescent: 3,
                actualBoundingBoxAscent: 10,
                actualBoundingBoxDescent: 2,
            });
        }
        try {
            clearFontCreateConfigCache();
            const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
                documentStyle: { textStyle, spaceWidthEastAsian: content === 'A中A' ? BooleanNumber.TRUE : BooleanNumber.FALSE },
            });
            const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs)
                .filter((glyph) => glyph.streamType === DataStreamTreeTokenType.LETTER);
            expect(glyphs.map((glyph) => glyph.content).join('')).toBe(content);
            expect(glyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(content.length);
            if (content === 'A中A') {
                const advance = 10 + textStyle.sc / 0.75;
                expect(glyphs.map((glyph) => glyph.width)).toEqual([advance, advance + 5, advance]);
            } else {
                const advance = 10 + textStyle.sc / 0.75;
                expect(glyphs.map((glyph) => glyph.width)).toEqual(content === 'Ae\u0301👩‍💻' ? [advance, advance, advance] : [advance, advance]);
            }
        } finally {
            FontCache.clearFontMeasureCache(font);
            clearFontCreateConfigCache();
        }
    });

    it.each([DocumentFlavor.UNSPECIFIED, DocumentFlavor.DRAWINGML])('selects font metrics from runtime layout semantics: %s', (documentFlavor) => {
        const measuredWidth = 6.1572265625;
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue({
            width: measuredWidth,
            fontBoundingBoxAscent: 11,
            fontBoundingBoxDescent: 3,
            actualBoundingBoxAscent: 11,
            actualBoundingBoxDescent: 3,
        });
        try {
            clearFontCreateConfigCache();
            const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('h', {
                documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            });
            sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(documentFlavor);
            const glyph = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs)
                .find((item) => item.content === 'h')!;
            expect(glyph.width).toBe(documentFlavor === DocumentFlavor.DRAWINGML ? 6.125 : measuredWidth);
            expect(glyph.bBox.width).toBe(glyph.width);
            const explicit = createSkeletonLetterGlyph('h', {
                fontStyle: glyph.fontStyle!,
                textStyle: {},
                charSpace: 0,
                snapToGrid: BooleanNumber.FALSE,
                documentCompatibilityPolicy: sectionBreakConfig.documentCompatibilityPolicy,
            }, 6.157);
            expect(explicit.width).toBe(6.157);
        } finally {
            measure.mockRestore();
        }
    });

    it.each([
        [undefined, undefined, true],
        [BooleanNumber.FALSE, undefined, false],
        [BooleanNumber.FALSE, BooleanNumber.TRUE, true],
        [BooleanNumber.TRUE, BooleanNumber.FALSE, false],
    ] as const)('resolves link wrapping from document %s and paragraph %s', (defaultWordWrap, wordWrap, allowBreaks) => {
        const link = 'http://www.swsresearch.com';
        const content = `公司${link}网站`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { defaultParagraphStyle: { wordWrap: defaultWordWrap } },
            body: { paragraphs: [{ startIndex: content.length, paragraphId: 'link', paragraphStyle: { wordWrap } }] },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
        expect(result.some((item) => item.text === link)).toBe(!allowBreaks);
    });

    it.each(wordUrlHyphenBreaks.cases.flatMap((control) => [BooleanNumber.FALSE, BooleanNumber.TRUE].map((wordWrap) =>
        ({ ...control, wordWrap }))))('retains the Word hyphen break inside a traditional bibliography URL ($sourceField/$wordWrap)', ({ url, wordBreakAfter, wordWrap }) => {
        const content = `Reference ${url} continues`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
            body: { paragraphs: [{ startIndex: content.length, paragraphStyle: { wordWrap } }] },
        });
        try {
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            let offset = 0;
            const points = result.map((item) => (offset += item.text.length));
            expect(points).toContain(content.indexOf(url) + wordBreakAfter.length);
            expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it.each([
        'https://example.org/2026-10-30/study',
        '<https://example.org/2026-10-30/study>',
        'www.example.org/2026-10-30/study',
    ])('keeps numeric hyphens inside a traditional URL protected: %s', (url) => {
        const content = `Reference ${url} continues`;
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const before = JSON.stringify(bed.dataModel.getSnapshot());
        const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
        let offset = 0;
        const points = result.map((item) => (offset += item.text.length));
        const start = content.indexOf(url);

        expect(points.some((position) => position > start && position < start + url.length)).toBe(false);
        expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
        expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        bed.viewModel.dispose();
        bed.dataModel.dispose();
    });

    it('honors disabled East Asian spacing while preserving the default and explicit enabled spacing', () => {
        // Node has no canvas font measurements; keep the browser boundary deterministic.
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue({
            width: 24,
            fontBoundingBoxAscent: 20,
            fontBoundingBoxDescent: 4,
            actualBoundingBoxAscent: 20,
            actualBoundingBoxDescent: 4,
        });
        const shape = (spaceWidthEastAsian?: BooleanNumber) => {
            const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('中A文2字 文 A', {
                documentStyle: { spaceWidthEastAsian },
            });
            return shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs)
                .map(({ content, width, xOffset, adjustability }) => ({ content, width, xOffset, adjustability }));
        };
        try {
            const disabled = shape(BooleanNumber.FALSE);
            const enabled = shape(BooleanNumber.TRUE);
            expect(shape()).toEqual(enabled);
            expect(disabled.map((glyph) => glyph.content)).toEqual(enabled.map((glyph) => glyph.content));
            const plainWidth = disabled[0].width;
            expect(plainWidth).toBeGreaterThan(0);
            expect(enabled[0].width - disabled[0].width).toBeCloseTo(plainWidth / 4);
            expect(enabled[2].width - disabled[2].width).toBeCloseTo(plainWidth / 2);
            expect(enabled[4].xOffset - disabled[4].xOffset).toBeCloseTo(plainWidth / 4);
            expect(enabled.slice(5)).toEqual(disabled.slice(5));
        } finally {
            measure.mockRestore();
        }
    });

    it('uses paragraph text style for an empty traditional paragraph mark', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('', {
            documentStyle: {
                documentFlavor: 1,
                textStyle: { ff: 'Arial', fs: 11 },
            },
            body: {
                textRuns: [],
                paragraphs: [{
                    startIndex: 0,
                    paragraphId: 'compact-empty-paragraph',
                    paragraphStyle: { textStyle: { ff: 'Arial', fs: 3 } },
                }],
            },
        });

        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
            .flatMap((item) => item.glyphs);
        const paragraphMark = glyphs.find((glyph) => glyph.streamType === DataStreamTreeTokenType.PARAGRAPH);

        expect(paragraphMark?.fontStyle?.originFontSize).toBe(3);
        expect(paragraphMark?.ts).toMatchObject({ ff: 'Arial', fs: 3 });
    });

    it('shapes plain English text', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello world');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        expect(result[0].text).toBeDefined();
        expect(result[0].glyphs.length).toBeGreaterThan(0);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('keeps slash-connected Western words together only in traditional layout (%s)', (documentFlavor) => {
        const content = 'Case Breyer/Duitsland follows';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
        expect(result.some((item) => item.text === 'Breyer/')).toBe(documentFlavor === DocumentFlavor.MODERN);
        if (documentFlavor === DocumentFlavor.TRADITIONAL) {
            expect(result.some((item) => item.text === 'Breyer/Duitsland ')).toBe(true);
        }
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('allows Word signed-value breaks only in traditional CJK layout (%s)', (documentFlavor) => {
        const content = '甲-3.09%、-0.57%、+3.47%、乙';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(result.map((item) => item.text)).toEqual(documentFlavor === DocumentFlavor.TRADITIONAL
            ? ['甲', '-3.09%、', '-0.57%、', '+3.47%、', '乙\r']
            : ['甲-3.09%、-0.57%、+3.47%、', '乙\r']);
    });

    it.each(['、', '，'])('breaks signed lists at CJK separators without requiring a Han letter (%s)', (separator) => {
        const content = `-3.09%${separator}-0.57%${separator}+3.47%`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(result.map((item) => item.text)).toEqual([`-3.09%${separator}`, `-0.57%${separator}`, '+3.47%\r']);
    });

    it('keeps opening parentheses with signed values in traditional CJK text', () => {
        const content = '甲（-3.09）、（+3.47）乙';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        expect(result.map((item) => item.text)).toEqual(['甲', '（-3.09）、', '（+3.47）', '乙\r']);
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.doNotCompress, expected: true },
        { flavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.compressPunctuation, expected: false },
        { flavor: DocumentFlavor.TRADITIONAL, compression: undefined, expected: false },
        { flavor: DocumentFlavor.MODERN, compression: characterSpacingControlType.doNotCompress, expected: false },
    ])('uses Word numeric-hyphen breaks with uncompressed punctuation: %j', ({ flavor, compression, expected }) => {
        // Word COM: at 50pt, doNotCompress yields "甲甲甲-" / "2.19%，乙";
        // compressPunctuation keeps the minus on the following numeric line.
        const content = '甲甲甲-2.19%，乙+3.4%，（-5.6%）';
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor: flavor, characterSpacingControl: compression },
        });
        const before = JSON.stringify(dataModel.getSnapshot());
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        let offset = 0;
        const breaks = result.map((item) => (offset += item.text.length));
        expect(result.map((item) => item.text).join('')).toBe(`${content}\r`);
        expect(breaks.includes(content.indexOf('-') + 1)).toBe(expected);
        expect(breaks.includes(content.lastIndexOf('-') + 1)).toBe(expected);
        expect(breaks.includes(content.indexOf('+') + 1)).toBe(false);
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it.each([
        { flavor: DocumentFlavor.TRADITIONAL, content: '978-1-23456-789-0', expected: [4, 6, 12, 16] },
        { flavor: DocumentFlavor.MODERN, content: '978-1-23456-789-0', expected: [] },
        { flavor: DocumentFlavor.TRADITIONAL, content: '-12.5 +34', expected: [] },
        { flavor: DocumentFlavor.TRADITIONAL, content: '978\u20111\u201123456\u2011789\u20110', expected: [] },
    ])('breaks hyphenated numeric references like Word without splitting signs: %j', ({ flavor, content, expected }) => {
        // Word wraps bibliography ISBNs after their numeric hyphens, even with punctuation compression enabled.
        const bed = createParagraphLayoutTestBed(content, { documentStyle: { documentFlavor: flavor } });
        const before = JSON.stringify(bed.dataModel.getSnapshot());
        const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
        let offset = 0;
        const breaks = result.flatMap((item) => {
            offset += item.glyphs.reduce((total, glyph) => total + glyph.count, 0);
            return item.breakPointType === BreakPointType.Normal && /[-\u2011]/.test(content[offset - 1] || '') ? [offset] : [];
        });
        expect(breaks).toEqual(expected);
        expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        bed.viewModel.dispose();
        bed.dataModel.dispose();
    });

    it('shapes text with spaces', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello world test');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('shapes a hidden measured whole entity as one atomic glyph', () => {
        const source = String.raw`\sqrt{x^2 + 1}+\sum_{i=1}^{n} i^2`;
        const prefix = 'Formula: ';
        const content = `${prefix}${source} after`;
        const range: ICustomRangeForInterceptor = {
            startIndex: prefix.length,
            endIndex: prefix.length + source.length - 1,
            rangeId: 'formula-1',
            rangeType: CustomRangeType.CUSTOM,
            wholeEntity: true,
            show: false,
            glyphAscentEm: 1.75,
            glyphDescentEm: 1.25,
            glyphWidthEm: 7.25,
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: { customRanges: [range] },
        });
        vi.spyOn(viewModel, 'getCustomRange').mockImplementation((index) =>
            index >= range.startIndex && index <= range.endIndex ? range : undefined
        );

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const allGlyphs = result.flatMap((item) => item.glyphs);
        const formulaGlyph = allGlyphs.find((glyph) => glyph.raw === source);
        let breakPosition = 0;
        const breakPositions = result.map((item) => {
            breakPosition += item.text.length;
            return breakPosition;
        });

        expect(formulaGlyph).toBeDefined();
        if (!formulaGlyph?.fontStyle) {
            throw new Error('Expected the measured whole entity to produce a font-backed glyph.');
        }
        const emSize = formulaGlyph.fontStyle.originFontSize / 0.75;
        expect(formulaGlyph.content).toBe('\u200B');
        expect(formulaGlyph.count).toBe(source.length);
        expect(formulaGlyph.glyphId).toBe(range.rangeId);
        expect(formulaGlyph.width).toBeCloseTo(emSize * 7.25);
        expect(formulaGlyph.bBox.ba).toBeCloseTo(emSize * 1.75);
        expect(formulaGlyph.bBox.bd).toBeCloseTo(emSize * 1.25);
        expect(allGlyphs.filter((glyph) => glyph.raw === source)).toHaveLength(1);
        expect(breakPositions.some((position) =>
            position > range.startIndex && position <= range.endIndex
        )).toBe(false);
    });

    it('preserves the model text for a one-character measured whole entity', () => {
        const content = 'axb';
        const range: ICustomRangeForInterceptor = {
            startIndex: 1,
            endIndex: 1,
            rangeId: 'formula-1',
            rangeType: CustomRangeType.CUSTOM,
            wholeEntity: true,
            show: false,
            glyphAscentEm: 1,
            glyphDescentEm: 0,
            glyphWidthEm: 1,
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: { customRanges: [range] },
        });
        vi.spyOn(viewModel, 'getCustomRange').mockImplementation((index) =>
            index === range.startIndex ? range : undefined
        );

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.map((item) => item.text).join('')).toBe(`${content}${DataStreamTreeTokenType.PARAGRAPH}`);
        expect(result.flatMap((item) => item.glyphs).filter((glyph) => glyph.raw === 'x')).toHaveLength(1);
    });

    it('keeps a hidden whole entity on the normal path until all glyph metrics are ready', () => {
        const source = 'abc';
        const range: ICustomRangeForInterceptor = {
            startIndex: 0,
            endIndex: source.length - 1,
            rangeId: 'formula-1',
            rangeType: CustomRangeType.CUSTOM,
            wholeEntity: true,
            show: false,
            glyphWidthEm: 3,
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(source, {
            body: { customRanges: [range] },
        });
        vi.spyOn(viewModel, 'getCustomRange').mockImplementation((index) =>
            index >= range.startIndex && index <= range.endIndex ? range : undefined
        );

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const sourceGlyphs = result.flatMap((item) => item.glyphs).filter((glyph) => source.includes(glyph.raw));

        expect(sourceGlyphs.map((glyph) => glyph.raw).join('')).toBe(source);
        expect(sourceGlyphs).toHaveLength(source.length);
    });

    it('keeps visible whole-entity text on the normal shaping path', () => {
        const source = 'abc';
        const range: ICustomRangeForInterceptor = {
            startIndex: 0,
            endIndex: source.length - 1,
            rangeId: 'mention-1',
            rangeType: CustomRangeType.CUSTOM,
            wholeEntity: true,
            glyphWidthEm: 3,
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(source, {
            body: { customRanges: [range] },
        });
        vi.spyOn(viewModel, 'getCustomRange').mockImplementation((index) =>
            index >= range.startIndex && index <= range.endIndex ? range : undefined
        );

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const sourceGlyphs = result.flatMap((item) => item.glyphs).filter((glyph) => source.includes(glyph.raw));

        expect(sourceGlyphs.map((glyph) => glyph.raw).join('')).toBe(source);
        expect(sourceGlyphs).toHaveLength(source.length);
    });

    it('does not add per-character custom-range discovery reads for plain text', () => {
        const content = 'a'.repeat(200);
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content);
        const getCustomRange = vi.spyOn(viewModel, 'getCustomRange');

        shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(getCustomRange.mock.calls.length).toBeLessThanOrEqual(paragraphNode.content!.length * 2);
    });

    it('shapes text with tab characters', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello\tworld');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        const tabGlyph = allGlyphs.find((g) => g.content === '\t');
        expect(tabGlyph).toBeDefined();
    });

    it('shapes CJK text', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('你好世界');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('shapes mixed CJK and Latin text', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello你好');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('shapes text with emoji', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello \uD83D\uDE00');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        const emojiGlyph = allGlyphs.find((g) => g.content === '\uD83D\uDE00');
        expect(emojiGlyph).toBeDefined();
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('preserves offsets across mixed script dispatch in %s', (documentFlavor) => {
        const content = 'Latin😀مرحبا你好ཀཁกข\tEnd';
        const { dataModel, viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            documentStyle: { documentFlavor },
        });
        const before = JSON.stringify(dataModel.getSnapshot());
        const source = paragraphNode.content!;
        try {
            const glyphs = shaping(ctx, source, viewModel, paragraphNode, sectionBreakConfig)
                .flatMap((item) => item.glyphs);
            expect(glyphs.map((glyph) => glyph.raw).join('')).toBe(source);
            expect(glyphs.reduce((count, glyph) => count + glyph.count, 0)).toBe(source.length);
            expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
        } finally {
            viewModel.dispose();
            dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('shapes text with Arabic characters', () => {
        const arabicText = '\u0645\u0631\u062D\u0628\u0627'; // 'مرحبا'
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(arabicText);

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('keeps Arabic glyph groups in logical order for canvas text shaping', () => {
        const arabicText = '\u0627\u0637\u0644\u0627\u0639\u064A\u0647';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(arabicText);

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.some((glyph) => glyph.content === arabicText)).toBe(true);
        expect(allGlyphs.some((glyph) => glyph.content === '\u0647\u064A\u0639\u0627\u0644\u0637\u0627')).toBe(false);
    });

    it('returns breakPointType for each shaped text', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello world');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        for (const shapedText of result) {
            expect(shapedText.breakPointType).toBeDefined();
        }
    });

    it('shapes Tibetan text', () => {
        const tibetanText = '\u0F40\u0F41';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(tibetanText);

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('shapes Thai text', () => {
        const thaiText = '\u0E01\u0E02';
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(thaiText);

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it.each(['），', '》、', '”）'])('distinguishes fixed punctuation pairs from traditional line compression: %s', (pair) => {
        const measure = vi.spyOn(FontCache, 'getTextSize').mockReturnValue({
            width: 20,
            ba: 18,
            bd: 4,
            aba: 18,
            abd: 4,
            sp: 0,
            sbr: 0,
            sbo: 0,
            spr: 0,
            spo: 0,
        });
        try {
            for (const { documentFlavor, compression } of [
                { documentFlavor: DocumentFlavor.TRADITIONAL, compression: undefined },
                { documentFlavor: DocumentFlavor.TRADITIONAL, compression: characterSpacingControlType.doNotCompress },
                { documentFlavor: DocumentFlavor.MODERN, compression: undefined },
                { documentFlavor: undefined, compression: undefined },
            ]) {
                const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(pair, {
                    documentStyle: { documentFlavor, characterSpacingControl: compression, textStyle: { ff: 'Arial', fs: 15 } },
                    body: { paragraphs: [{ startIndex: pair.length, paragraphStyle: { snapToGrid: BooleanNumber.FALSE } }] },
                });
                const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
                    .flatMap((item) => item.glyphs)
                    .filter((glyph) => pair.includes(glyph.content) && glyph.content !== '');
                expect(glyphs.map((glyph) => glyph.content).join('')).toBe(pair);
                const compressPair = documentFlavor === DocumentFlavor.TRADITIONAL
                    ? compression === characterSpacingControlType.doNotCompress
                    : pair !== '”）';
                expect(glyphs.reduce((sum, glyph) => sum + glyph.width, 0)).toBe(compressPair ? 30 : 40);
                // Deferred compression remains available to the line fitter, not permanently discarded.
                expect(glyphs.reduce((sum, glyph) => sum + glyph.adjustability.shrinkability[1], 0)).toBe(compressPair ? 10 : 20);
            }
        } finally {
            measure.mockRestore();
        }
    });

    it('preserves authoritative advances for consecutive CJK punctuation', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('）：', {
            body: {
                textRuns: [{
                    st: 0,
                    ed: 2,
                    ts: { textAdvance: 10 },
                }],
            },
        });
        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const glyphs = result.flatMap((item) => item.glyphs).filter((glyph) => glyph.content && glyph.content !== '\r');

        expect(glyphs.map((glyph) => glyph.width)).toEqual([10, 10]);
        expect(glyphs.map((glyph) => glyph.xOffset)).toEqual([0, 0]);
    });

    it('adds CJK Latin spacing for mixed text', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A好B');

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        expect(result.length).toBeGreaterThan(0);
        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('does not add CJK Latin spacing when fixed advances define the source layout', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('好5号', {
            body: {
                textRuns: [{
                    st: 0,
                    ed: 3,
                    ts: { textAdvance: 10 },
                }],
            },
        });

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
        const allGlyphs = result.flatMap((item) => item.glyphs).filter((glyph) => glyph.content && glyph.content !== '\r');

        expect(allGlyphs.map((glyph) => ({
            content: glyph.content,
            width: glyph.width,
            xOffset: glyph.xOffset,
        }))).toEqual([
            { content: '好', width: 10, xOffset: 0 },
            { content: '5', width: 10, xOffset: 0 },
            { content: '号', width: 10, xOffset: 0 },
        ]);
    });

    it('shapes paragraph break with zero width when configured', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('Hello');
        sectionBreakConfig.renderConfig = {
            ...sectionBreakConfig.renderConfig,
            zeroWidthParagraphBreak: BooleanNumber.TRUE,
        };

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        const paragraphGlyph = allGlyphs.find((g) => g.content === '\r');
        expect(paragraphGlyph).toBeDefined();
        expect(paragraphGlyph!.width).toBe(0);
    });

    it.each([undefined, BooleanNumber.FALSE])('preserves explicit custom-range metrics on a DrawingML paragraph mark (%s)', (zeroWidthParagraphBreak) => {
        clearFontCreateConfigCache();
        const range: ICustomRangeForInterceptor = {
            startIndex: 1,
            endIndex: 1,
            rangeId: 'paragraph-custom-metrics',
            rangeType: CustomRangeType.CUSTOM,
            glyphWidthEm: 2,
            glyphAscentEm: 1.5,
            glyphDescentEm: 0.5,
        };
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('A', {
            documentStyle: { textStyle: { fs: 12 }, renderConfig: { zeroWidthParagraphBreak } },
            body: { customRanges: [range] },
        });
        sectionBreakConfig.documentCompatibilityPolicy = getDocumentCompatibilityPolicy(DocumentFlavor.DRAWINGML);
        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
            .flatMap((item) => item.glyphs);
        const mark = glyphs.find((glyph) => glyph.content === '\r')!;
        expect(mark.width).toBe(32);
        expect(mark.bBox.ba).toBe(24);
        expect(mark.bBox.bd).toBe(8);
        expect(glyphs.map((glyph) => glyph.content).join('')).toBe('A\r');
    });

    it('reserves one story position and no ink width for a Word annotation information mark', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { ctx, paragraphNode, viewModel, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: { customBlocks: [{ startIndex: 1, blockId: 'annotation-1', blockType: BlockType.ANNOTATION_REFERENCE }] },
        });
        const glyphs = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig)
            .flatMap((item) => item.glyphs);
        expect(glyphs.find((g) => g.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK)).toMatchObject({ width: 0, count: 1 });
    });

    it('shapes custom block when drawing is not found', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content);

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('falls back when a custom block references a missing drawing', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 1, blockId: 'missing' }],
            },
            drawings: {},
        });

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        expect(allGlyphs.length).toBeGreaterThan(0);
    });

    it('shapes inline custom block and splits shaped texts', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 1, blockId: 'b1' }],
            },
            drawings: {
                b1: {
                    drawingId: 'd1',
                    layoutType: PositionedObjectLayoutType.INLINE,
                    docTransform: {
                        angle: 0,
                        size: { width: 100, height: 100 },
                    },
                },
            },
        });

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        const customBlockGlyph = allGlyphs.find((g) => g.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK);
        expect(customBlockGlyph).toBeDefined();
        expect(customBlockGlyph!.width).toBeGreaterThan(0);
        expect(result.length).toBeGreaterThan(1);
    });

    it.each([0, 90])('rotates measured inline object bounds after resolving its unrotated size (%s degrees)', (angle) => {
        const bed = createParagraphLayoutTestBed('\b', {
            body: { customBlocks: [{ startIndex: 0, blockId: 'autofit' }] },
            drawings: { autofit: {
                drawingId: 'autofit',
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: { angle, size: { width: 100, height: 60 } },
            } },
        });
        const unregister = setDocsCustomBlockRenderViewportProvider((_unitId, blockId, input) => {
            if (blockId !== 'autofit') {
                return null;
            }
            expect(input).toMatchObject({ fallbackWidth: 100, fallbackHeight: 60 });
            return { width: 120, height: 80 };
        });
        try {
            const glyph = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig)
                .flatMap((run) => run.glyphs)
                .find((item) => item.drawingId === 'autofit')!;
            expect(glyph.width).toBeCloseTo(angle === 0 ? 120 : 80);
            expect(glyph.bBox.ba + glyph.bBox.bd).toBeCloseTo(angle === 0 ? 80 : 120);
        } finally {
            unregister();
            bed.viewModel.dispose();
            bed.dataModel.dispose();
        }
    });

    it('shapes floating custom block without splitting', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 1, blockId: 'b1' }],
            },
            drawings: {
                b1: {
                    drawingId: 'd1',
                    layoutType: PositionedObjectLayoutType.WRAP_NONE,
                    docTransform: {
                        angle: 0,
                        size: { width: 100, height: 100 },
                    },
                },
            },
        });

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        const customBlockGlyph = allGlyphs.find((g) => g.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK);
        expect(customBlockGlyph).toBeDefined();
        expect(customBlockGlyph!.width).toBe(0);
    });

    it('shapes column group tokens as zero-width placeholders', () => {
        const columnTokens = [
            DataStreamTreeTokenType.COLUMN_GROUP_START,
            DataStreamTreeTokenType.COLUMN_START,
            DataStreamTreeTokenType.COLUMN_END,
            DataStreamTreeTokenType.COLUMN_GROUP_END,
        ];
        for (const token of columnTokens) {
            const glyph = createSkeletonLetterGlyph(token, {
                fontStyle: getFontStyleString({}),
                textStyle: {},
                charSpace: 0,
                snapToGrid: BooleanNumber.FALSE,
            });

            expect(glyph.raw).toBe(token);
            expect(glyph.streamType).toBe(token);
            expect(glyph.width).toBe(0);
            expect(glyph.content).toBe('');
        }
    });

    it('keeps top-bottom custom block as an anchor glyph instead of occupying document flow', () => {
        const content = `A${DataStreamTreeTokenType.CUSTOM_BLOCK}B`;
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed(content, {
            body: {
                customBlocks: [{ startIndex: 1, blockId: 'b1' }],
            },
            drawings: {
                b1: {
                    drawingId: 'd1',
                    layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
                    docTransform: {
                        angle: 0,
                        size: { width: 100, height: 120 },
                    },
                },
            },
        });

        const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);

        const allGlyphs = result.flatMap((r) => r.glyphs);
        const customBlockGlyph = allGlyphs.find((g) => g.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK);
        expect(customBlockGlyph).toBeDefined();
        expect(customBlockGlyph!.width).toBe(0);
        expect(customBlockGlyph!.bBox.ba + customBlockGlyph!.bBox.bd).toBe(0);
    });

    it.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN].flatMap((documentFlavor) => [
        { name: 'document-default', defaultValue: 1, base: undefined, derived: undefined, direct: undefined, allowed: false },
        { name: 'document-allow', defaultValue: 0, base: undefined, derived: undefined, direct: undefined, allowed: true },
        { name: 'named-allow', defaultValue: 1, base: 0, derived: undefined, direct: undefined, allowed: true },
        { name: 'named-suppress', defaultValue: 0, base: 1, derived: undefined, direct: undefined, allowed: false },
        { name: 'derived-allow', defaultValue: 1, base: 1, derived: 0, direct: undefined, allowed: true },
        { name: 'derived-suppress', defaultValue: 0, base: 0, derived: 1, direct: undefined, allowed: false },
        { name: 'direct-allow', defaultValue: 1, base: 1, derived: 1, direct: 0, allowed: true },
        { name: 'direct-suppress', defaultValue: 0, base: 0, derived: 0, direct: 1, allowed: false },
    ].map((testCase) => ({ documentFlavor, ...testCase }))))('inherits hyphenation suppression through document and paragraph styles ($documentFlavor/$name)', async ({ documentFlavor, defaultValue, base, derived, direct, allowed }) => {
        const content = 'The extraordinary bibliography references discuss automatic hyphenation of scientific documents.';
        const bed = createParagraphLayoutTestBed(content, {
            documentStyle: {
                documentFlavor,
                autoHyphenation: BooleanNumber.TRUE,
                defaultParagraphStyle: { suppressHyphenation: defaultValue },
            },
            styles: {
                Base: { type: DocStyleType.paragraph, paragraphStyle: { suppressHyphenation: base } },
                Derived: { type: DocStyleType.paragraph, basedOn: 'Base', paragraphStyle: { suppressHyphenation: derived } },
            },
            body: { paragraphs: [{ startIndex: content.length, styleId: 'Derived', paragraphStyle: { suppressHyphenation: direct } }] },
        });
        try {
            const language = bed.ctx.languageDetector.detect(content);
            expect(language).not.toBe(Lang.UNKNOWN);
            await bed.ctx.hyphen.loadPattern(language);
            const before = JSON.stringify(bed.dataModel.getSnapshot());
            const result = shaping(bed.ctx, bed.paragraphNode.content!, bed.viewModel, bed.paragraphNode, bed.sectionBreakConfig);
            expect(result.some((part) => part.breakPointType === BreakPointType.Hyphen)).toBe(allowed);
            expect(JSON.stringify(bed.dataModel.getSnapshot())).toBe(before);
        } finally {
            bed.viewModel.dispose();
            bed.dataModel.dispose();
            clearFontCreateConfigCache();
        }
    });

    it('loads hyphen pattern when language pattern is not available', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('test');
        sectionBreakConfig.autoHyphenation = BooleanNumber.TRUE;
        const paragraph = viewModel.getParagraph(paragraphNode.endIndex)!;
        paragraph.paragraphStyle = { ...paragraph.paragraphStyle, suppressHyphenation: BooleanNumber.FALSE };

        const hasPattern = vi.spyOn(ctx.hyphen, 'hasPattern').mockReturnValue(false);
        const loadPattern = vi.spyOn(ctx.hyphen, 'loadPattern').mockResolvedValue();
        const detect = vi.spyOn(ctx.languageDetector, 'detect').mockReturnValue(Lang.Fr);
        try {
            shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            expect(loadPattern).toHaveBeenCalledWith(Lang.Fr);
        } finally {
            hasPattern.mockRestore();
            loadPattern.mockRestore();
            detect.mockRestore();
        }
    });

    it('uses hyphen enhancer when hyphenation is enabled and pattern exists', () => {
        const { viewModel, ctx, paragraphNode, sectionBreakConfig } = createParagraphLayoutTestBed('hyphenation');
        sectionBreakConfig.autoHyphenation = BooleanNumber.TRUE;
        const paragraph = viewModel.getParagraph(paragraphNode.endIndex)!;
        paragraph.paragraphStyle = { ...paragraph.paragraphStyle, suppressHyphenation: BooleanNumber.FALSE };

        const loadPattern = vi.spyOn(ctx.hyphen, 'loadPattern');
        const detect = vi.spyOn(ctx.languageDetector, 'detect').mockReturnValue(Lang.EnUs);
        try {
            const result = shaping(ctx, paragraphNode.content!, viewModel, paragraphNode, sectionBreakConfig);
            expect(result.map((run) => run.text)).toEqual(['hy', 'phen', 'ation\r']);
            expect(loadPattern).not.toHaveBeenCalled();
        } finally {
            loadPattern.mockRestore();
            detect.mockRestore();
        }
    });
});
