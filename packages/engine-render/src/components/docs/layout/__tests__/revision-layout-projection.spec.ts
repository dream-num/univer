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

import type { DocumentDataModel, IDocumentBody } from '@univerjs/core';
import {
    ColorKit,
    CustomRangeType,
    DocumentBlockRangeType,
    DocumentFlavor,
    SpacingRule,
    TextX,
    ThemeService,
    DataStreamTreeTokenType as Token,
} from '@univerjs/core';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { PageLayoutType } from '../../../../basics/i-document-skeleton-cached';
import { Vector2 } from '../../../../basics/vector2';
import { CanvasColorService, ICanvasColorService } from '../../../../services/canvas-color.service';
import { createParagraphLayoutTestBed } from '../block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../doc-skeleton';
import {
    getDocumentReviewView,
    getDocumentRevisionLayout,
    getReviewMarkerInset,
    getRevisionThemeColors,
    projectDocumentRevisionBody,
    projectDocumentRevisionSnapshot,
    setDocumentReviewFilter,
    setDocumentReviewView,
    setDocumentRevisionAppearance,
} from '../revision-layout-projection';

it.each(['original', 'current'] as const)('projects merged rows and their text together in %s without changing the document', (view) => {
    const cell = (text: string) => `${Token.TABLE_CELL_START}${text}\r\n${Token.TABLE_CELL_END}`;
    const row = (text: string) => Token.TABLE_ROW_START + cell('') + cell(text) + Token.TABLE_ROW_END;
    const table = Token.TABLE_START + row('A') + row('B') + row('C') + Token.TABLE_END;
    const start = view === 'current' ? 1 : 1 + row('A').length;
    const dataStream = `${table}\r\n`;
    const { dataModel } = createParagraphLayoutTestBed('', {
        body: {
            dataStream,
            paragraphs: Array.from(dataStream.matchAll(/\r/g), (m, i) => ({ startIndex: m.index!, paragraphId: `p${i}` })),
            sectionBreaks: Array.from(dataStream.matchAll(/\n/g), (m, i) => ({ startIndex: m.index!, sectionId: `s${i}` })),
            tables: [{ tableId: 't', startIndex: 0, endIndex: table.length }],
            revisions: { row: {
                kind: view === 'current' ? 'deleteTableRow' : 'insert',
                tableRow: { tableId: 't' },
                author: { name: 'Alice' },
                spans: [{ start, end: start + 1 }],
            } },
        },
        tableSource: { t: {
            tableId: 't',
            tableColumns: [{}, {}],
            tableRows: [0, 1, 2].map((i) => ({ tableCells: [{ rowSpan: i ? 0 : 3, columnSpan: i ? 0 : 1 }, {}] })),
        } },
    });
    setDocumentReviewView(dataModel, view);
    const projected = projectDocumentRevisionSnapshot(dataModel)!.document;
    expect(projected.tableSource!.t.tableRows.map((r) => r.tableCells[0].rowSpan)).toEqual([2, 0]);
    expect(projected.body!.dataStream).toBe(dataStream.replace(row(view === 'current' ? 'A' : 'B'), ''));
    expect(dataModel.getBody()!.dataStream).toBe(dataStream);
    expect(dataModel.getSnapshot().tableSource!.t.tableRows[0].tableCells[0].rowSpan).toBe(3);
});

it('maps inline deletions before and on terminators like the rich text projection', () => {
    const author = { name: 'Ada' };
    const body: IDocumentBody = {
        dataStream: 'ab\rcd\ref\r\n',
        paragraphs: [2, 5, 8].map((startIndex) => ({ startIndex, paragraphId: String(startIndex) })),
        sectionBreaks: [{ startIndex: 9, sectionId: 'last' }],
        revisions: {
            first: { kind: 'delete', author, at: { offset: 0, bias: 'left' }, fragment: { dataStream: '旧' } },
            second: { kind: 'delete', author, at: { offset: 2, bias: 'left' }, fragment: { dataStream: '稿' } },
            third: { kind: 'delete', author, at: { offset: 2, bias: 'right' }, fragment: { dataStream: '🙂' } },
            last: { kind: 'delete', author, at: { offset: 7, bias: 'left' }, fragment: { dataStream: 'xyz' } },
        },
    };
    const apply = vi.spyOn(TextX, 'apply');
    onTestFinished(() => apply.mockRestore());
    const projected = projectDocumentRevisionBody(body, 'allMarkup', false)!;
    expect(apply).not.toHaveBeenCalled();
    const rich = projectDocumentRevisionBody({ ...body, renderedPageBreaks: [4] }, 'allMarkup', false)!;
    expect(apply).toHaveBeenCalledOnce();
    expect(projected.body.paragraphs?.map((item) => item.startIndex)).toEqual([6, 9, 15]);
    expect(projected.body.sectionBreaks?.[0].startIndex).toBe(16);
    expect(rich.body).toMatchObject(projected.body);
    expect(projected.offsets).toEqual(rich.offsets);
    expect(body.paragraphs?.[0].startIndex).toBe(2);
});

it('projects a pending callout background to its base in Original and keeps the live setting intact', () => {
    const body: IDocumentBody = {
        dataStream: '\x10A\r\x11\r\n',
        blockRanges: [{ startIndex: 0, endIndex: 3, blockId: 'note', blockType: DocumentBlockRangeType.CALLOUT }],
        blockSettings: [{ startIndex: 0, key: 'backgroundColor', value: '#ffeedd' }],
        revisions: { shade: { kind: 'format', author: { name: 'Ada' }, target: 'blockSetting', properties: [{ key: 'backgroundColor', after: '#ffeedd' }], spans: [{ start: 0, end: 1 }] } },
    };
    expect(projectDocumentRevisionBody(body, 'original')?.body.blockSettings).toBeUndefined();
    expect(projectDocumentRevisionBody(body, 'allMarkup')?.body.blockSettings).toEqual(body.blockSettings);
    expect(body.blockSettings?.[0].value).toBe('#ffeedd');
});

it('hits the change bar beside a footnote and leaves the surrounding margin available to the body', () => {
    const paragraphStyle = { spacingRule: SpacingRule.EXACT, lineSpacing: 18 };
    function noteBody(): IDocumentBody {
        return {
            dataStream: 'one\rtwo\r\n',
            paragraphs: [3, 7].map((startIndex) => ({ startIndex, paragraphId: String(startIndex), paragraphStyle })),
            sectionBreaks: [{ startIndex: 8, sectionId: 'note-section' }],
        };
    }
    const { injector, dataModel } = createParagraphLayoutTestBed('First\uFFFC\rNext\uFFFC', {
        body: {
            paragraphs: [
                { startIndex: 6, paragraphId: 'first', paragraphStyle },
                { startIndex: 12, paragraphId: 'next', paragraphStyle: { ...paragraphStyle, pageBreakBefore: 1 } },
            ],
            customRanges: [5, 11].map((index, n) => ({
                startIndex: index,
                endIndex: index,
                rangeId: `note-${n}`,
                rangeType: CustomRangeType.FOOTNOTE,
                wholeEntity: true,
                properties: { noteId: `note-${n}` },
            })),
        },
        notes: {
            'note-0': { noteId: 'note-0', type: 'footnote', body: { ...noteBody(), revisions: {
                inserted: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 0, end: 3 }] },
            } } },
            'note-1': { noteId: 'note-1', type: 'footnote', body: noteBody() },
        },
        documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, marginTop: 60, marginBottom: 60 },
    });
    const skeleton = injector.get(DocumentSkeleton);
    onTestFinished(() => skeleton.dispose());
    for (const view of ['allMarkup', 'simpleMarkup', 'current'] as const) {
        setDocumentReviewView(dataModel, view);
        skeleton.makeDirty(true);
        skeleton.calculate();
        const { pages } = skeleton.getSkeletonData()!;
        expect(pages).toHaveLength(2);
        for (const [index, page] of pages.entries()) {
            const note = page.notes![0];
            const section = note.page.sections[0];
            const column = section.columns[0];
            const markerX = note.left + column.left - getReviewMarkerInset(note.page.marginLeft) + 1;
            const pageTop = index === 0 ? 0 : pages[0].pageHeight;
            for (const [lineIndex, line] of column.lines.entries()) {
                const y = pageTop + note.top + section.top + line.top + line.lineHeight / 2;
                const coord = Vector2.create(markerX, y);
                const hit = skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 0);
                const restricted = skeleton.findNodeByCoord(coord, PageLayoutType.VERTICAL, 0, 0, { segmentId: note.noteId, segmentPage: index, strict: true });
                if (index === 0 && lineIndex === 0 && view !== 'current') {
                    expect(hit).toMatchObject({ reviewMarker: 'inserted', segmentId: note.noteId });
                    expect(restricted?.reviewMarker).toBe('inserted');
                } else {
                    expect(hit?.segmentId).toBe('');
                    expect(restricted?.reviewMarker).toBeUndefined();
                }
                const within = skeleton.findNodeByCoord(Vector2.create(note.left + 12, y), PageLayoutType.VERTICAL, 0, 0);
                expect(within?.segmentId).toBe(note.noteId);
                expect(within?.reviewMarker).toBeUndefined();
                const outside = skeleton.findNodeByCoord(Vector2.create(markerX - 12, y), PageLayoutType.VERTICAL, 0, 0);
                expect(outside?.segmentId).toBe('');
            }
        }
    }
});

it('lays out header, footer and note revisions in their own coordinates when the main body has no changes', () => {
    function story(id: string): IDocumentBody {
        return {
            dataStream: 'axb\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: id }],
            sectionBreaks: [{ startIndex: 4, sectionId: id }],
            revisions: {
                [`${id}-old`]: { kind: 'delete', author: { name: 'A' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'old' } },
                [`${id}-new`]: { kind: 'insert', author: { name: 'B' }, spans: [{ start: 1, end: 2 }] },
            },
        };
    }
    const { injector, dataModel } = createParagraphLayoutTestBed('Body\uFFFC\rSecond', {
        body: {
            paragraphs: [{ startIndex: 5, paragraphId: 'first' }, { startIndex: 12, paragraphId: 'second', paragraphStyle: { pageBreakBefore: 1 } }],
            customRanges: [{ startIndex: 4, endIndex: 4, rangeId: 'n', rangeType: CustomRangeType.FOOTNOTE, wholeEntity: true, properties: { noteId: 'n' } }],
        },
        headers: { h: { headerId: 'h', body: story('h') } },
        footers: { f: { footerId: 'f', body: story('f') } },
        notes: { n: { noteId: 'n', type: 'footnote', body: story('n') } },
        documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultHeaderId: 'h', defaultFooterId: 'f', marginTop: 60, marginBottom: 60 },
    });
    const skeleton = injector.get(DocumentSkeleton);
    onTestFinished(() => skeleton.dispose());
    const original = JSON.stringify(dataModel.getSnapshot());
    expect(getDocumentReviewView(dataModel)).toBe('allMarkup');
    for (const [view, text] of [['allMarkup', 'aoldxb'], ['simpleMarkup', 'axb'], ['original', 'aoldb'], ['current', 'axb']] as const) {
        setDocumentReviewView(dataModel, view);
        skeleton.makeDirty(true);
        skeleton.calculate();
        const data = skeleton.getSkeletonData()!;
        expect(data.pages).toHaveLength(2);
        const page = data.pages[0];
        const stories = [
            ['h', data.skeHeaders.get('h')!.get(page.headerLayoutKey ?? page.pageWidth)!],
            ['f', data.skeFooters.get('f')!.get(page.footerLayoutKey ?? page.pageWidth)!],
            ['n', page.notes!.find((note) => note.noteId === 'n')!.page],
        ] as const;
        for (const [id, rendered] of stories) {
            const lines = rendered.sections.flatMap((section) => section.columns.flatMap((column) => column.lines));
            const glyphs = lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup));
            expect(glyphs.map((glyph) => glyph.content).join(''), id).toContain(text);
            expect(lines.some((line) => line.reviewMarker?.revisionId.startsWith(id)), id).toBe(view === 'allMarkup' || view === 'simpleMarkup');
            if (view === 'allMarkup' || view === 'original') {
                const pos = skeleton.findNodePositionByRevision({ revisionId: `${id}-old`, offset: 1 }, true);
                expect(pos && skeleton.findGlyphByPosition(pos)?.content, id).toBe('l');
                if (id !== 'n') {
                    const repeated = skeleton.findNodePositionByRevision({ revisionId: `${id}-old`, offset: 1 }, true, 1);
                    expect(repeated?.segmentPage).toBe(1);
                    expect(repeated && skeleton.findGlyphByPosition(repeated)?.content).toBe('l');
                }
            }
        }
    }
    expect(JSON.stringify(dataModel.getSnapshot())).toBe(original);
});

it('preserves unmarked styles before, between and after sparse review runs', () => {
    const { dataModel } = createParagraphLayoutTestBed('ABCDEFGHIJK', { body: {
        textRuns: [
            { st: 0, ed: 2, ts: { bl: 1 } },
            { st: 2, ed: 4, ts: { it: 1, st: { s: 1 } } },
            { st: 4, ed: 6, ts: { ul: { s: 1 } } },
            { st: 6, ed: 8, ts: { fs: 18 } },
            { st: 8, ed: 9, ts: { fs: 17 } },
            { st: 9, ed: 10, ts: { fs: 16 } },
            { st: 10, ed: 11, ts: { fs: 15 } },
        ],
        revisions: { i: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 2, end: 3 }, { start: 6, end: 7 }] } },
    } });
    const body = dataModel.getBody()!;
    const runs = projectDocumentRevisionBody(body, 'allMarkup')!.body.textRuns!;
    for (let index = 0; index < 11; index++) {
        const source = body.textRuns!.find((run) => run.st <= index && index < run.ed)!.ts;
        const projected = runs.find((run) => run.st <= index && index < run.ed)?.ts;
        if (index === 2 || index === 6) {
            expect(projected).toMatchObject({ ...source, ul: { s: 1 }, cl: { rgb: expect.any(String) } });
        } else {
            expect(projected, `style at offset ${index}`).toEqual(source);
        }
    }
});

it('keeps imported author colors after earlier changes have been resolved', () => {
    const { dataModel } = createParagraphLayoutTestBed('ABC', { body: { revisions: {
        a: { kind: 'delete', author: { name: '甲' }, source: { part: 'word/document.xml', authorIndex: 0 }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'X' } },
        b: { kind: 'insert', author: { name: '乙' }, source: { part: 'word/document.xml', authorIndex: 1 }, spans: [{ start: 1, end: 2 }] },
    } } });
    const body = dataModel.getBody()!;
    expect(projectDocumentRevisionBody(body, 'allMarkup')!.body.textRuns).toEqual(expect.arrayContaining([
        expect.objectContaining({ st: 1, ed: 2, ts: { cl: { rgb: '#D13438' }, st: { s: 1 } } }),
        expect.objectContaining({ st: 2, ed: 3, ts: { cl: { rgb: '#0078D4' }, ul: { s: 1 } } }),
    ]));
    const remaining = { ...body, revisions: { b: body.revisions!.b } };
    expect(projectDocumentRevisionBody(remaining, 'allMarkup')!.body.textRuns).toContainEqual(
        expect.objectContaining({ st: 1, ed: 2, ts: { cl: { rgb: '#0078D4' }, ul: { s: 1 } } })
    );
});

function projectedRevisionColors(model: DocumentDataModel) {
    const colors = new Map<string, string>();
    for (const { body, markedRuns } of projectDocumentRevisionSnapshot(model)!.layouts.values()) {
        for (const { from, run } of markedRuns) {
            const style = body.textRuns!.find((text) => text.st <= from && text.ed > from)!.ts;
            colors.set(run.revisionId!, style!.cl!.rgb!);
        }
    }
    return colors;
}

it.each([false, true])('uses all twenty colors before sharing any among 64 reviewers (Word indices: %s)', (imported) => {
    const revisions: NonNullable<IDocumentBody['revisions']> = {};
    for (let n = 0; n < 64; n++) {
        const id = `writer-${String(n).padStart(2, '0')}`;
        revisions[id] = {
            kind: 'insert',
            author: imported ? { name: id } : { id, name: 'Reviewer' },
            source: imported ? { part: 'word/document.xml', authorIndex: n } : undefined,
            spans: [{ start: n, end: n + 1 }],
        };
    }
    const { dataModel } = createParagraphLayoutTestBed('X'.repeat(64), { body: { revisions } });
    const assigned = [...projectedRevisionColors(dataModel).values()];
    expect(assigned).toHaveLength(64);
    expect(new Set(assigned.slice(0, 20)).size).toBe(20);
    const usage = Array.from(new Set(assigned), (color) => assigned.filter((value) => value === color).length);
    expect(usage.filter((count) => count === 3)).toHaveLength(16);
    expect(usage.filter((count) => count === 4)).toHaveLength(4);
    if (imported) expect(assigned.slice(20)).toEqual(assigned.slice(0, -20));
});

it('resolves colliding accounts across stories before applying local filters, independent of replay order', () => {
    const author = { id: 'user-A', name: 'Alex' };
    const peer = { id: 'user-U', name: 'Alex' };
    const revisions: NonNullable<IDocumentBody['revisions']> = {
        one: { kind: 'insert', author, spans: [{ start: 0, end: 1 }] },
        two: { kind: 'insert', author: peer, spans: [{ start: 1, end: 2 }] },
        imported: { kind: 'insert', author: { name: 'Alex' }, source: { part: 'word/document.xml', authorIndex: 0 }, spans: [{ start: 2, end: 3 }] },
    };
    const notes = { note: { noteId: 'note', type: 'footnote', body: {
        dataStream: '\r\n',
        revisions: { removed: { kind: 'delete', author: { ...peer, name: 'New name' }, at: { offset: 0, bias: 'left' }, fragment: { dataStream: 'X' } } },
    } } };
    const first = createParagraphLayoutTestBed('ABC', { body: { revisions }, notes }).dataModel;
    const second = createParagraphLayoutTestBed('ABC', {
        body: { revisions: Object.fromEntries(Object.entries(revisions).reverse()) },
        notes,
    }).dataModel;
    const colors = projectedRevisionColors(first);
    expect(projectedRevisionColors(second)).toEqual(colors);
    expect(new Set(colors.values()).size).toBe(3);
    expect(colors.get('two')).toBe(colors.get('removed'));
    expect(colors.get('imported')).toBe('#D13438');

    setDocumentReviewFilter(first, { author: peer.id, kind: 'delete' });
    expect([...projectedRevisionColors(first)]).toEqual([['removed', colors.get('two')]]);
    expect(projectedRevisionColors(second)).toEqual(colors);
});

it('keeps all twenty authors legible and distinct when a custom theme repeats a shade', () => {
    const revisions = Object.fromEntries(Array.from({ length: 20 }, (_, n) => [String(n), {
        kind: 'insert',
        author: { name: String(n) },
        source: { part: 'word/document.xml', authorIndex: n },
        spans: [{ start: n, end: n + 1 }],
    }]));
    const { dataModel, injector } = createParagraphLayoutTestBed('X'.repeat(20), { body: { revisions } });
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    const canvas = injector.get(ICanvasColorService);
    const theme = injector.get(ThemeService);
    const base = theme.getCurrentTheme();
    theme.setTheme({ ...base, blue: { ...base.blue, 700: '#7A59D7' }, red: { ...base.red, 700: '#7A59D7' } });
    const authorColors = [...projectedRevisionColors(dataModel).values()];
    for (const dark of [false, true]) {
        theme.setDarkMode(dark);
        const palette = getRevisionThemeColors(theme, canvas);
        for (const marker of ['expandedMargin', 'simpleMargin']) {
            const ink = canvas.getRenderColor(palette.get(marker)!);
            expect(ColorKit.getContrastRatio(ink, canvas.getRenderColor('gray.0'))).toBeGreaterThanOrEqual(3);
        }
        const colors = authorColors.map((color) => canvas.getRenderColor(palette.get(color)!));
        expect(new Set(colors).size).toBe(20);
        for (const color of colors) expect(ColorKit.getContrastRatio(color, canvas.getRenderColor('gray.0'))).toBeGreaterThanOrEqual(4.5);
    }
});

it('shows text-box-only changes on opening and falls back to the default colors for an empty palette', () => {
    const { dataModel } = createParagraphLayoutTestBed('A');
    const body: IDocumentBody = { dataStream: 'Z\r\n', revisions: { added: { kind: 'insert', author: { name: 'A' }, spans: [{ start: 0, end: 1 }] } } };
    const snapshot = dataModel.getSnapshot();
    dataModel.reset({ ...snapshot, drawings: { box: { drawingId: 'box', textBox: { body } } as NonNullable<typeof snapshot.drawings>[string] } });
    expect(getDocumentReviewView(dataModel)).toBe('allMarkup');
    const color = getDocumentRevisionLayout(dataModel, true, body)!.body.textRuns![0].ts!.cl!.rgb;
    setDocumentRevisionAppearance(dataModel, { authorColors: [] });
    expect(getDocumentRevisionLayout(dataModel, true, body)!.body.textRuns![0].ts!.cl!.rgb).toBe(color);
});

it('preserves the document palette when projecting a supplied body with an additional reviewer', () => {
    const { dataModel } = createParagraphLayoutTestBed('A', { body: { revisions: {
        first: { kind: 'insert', author: { id: 'user-A', name: 'Alex' }, spans: [{ start: 0, end: 1 }] },
    } } });
    const original = getDocumentRevisionLayout(dataModel)!.body.textRuns![0].ts!.cl!.rgb;
    const additional: IDocumentBody = { dataStream: 'B', revisions: {
        second: { kind: 'insert', author: { id: 'user-U', name: 'Alex' }, spans: [{ start: 0, end: 1 }] },
    } };
    const color = getDocumentRevisionLayout(dataModel, true, additional)!.body.textRuns![0].ts!.cl!.rgb;
    expect(color).toMatch(/^#[\dA-F]{6}$/);
    expect(color).not.toBe(original);
});

describe.each([DocumentFlavor.TRADITIONAL, DocumentFlavor.MODERN])('revision layout in document flavor %s', (documentFlavor) => {
    it.each([false, true])('retains legacy RTL emphasis and resolves absent Word Bi formatting (Word resource %s)', (wordSource) => {
        const { injector, dataModel } = createParagraphLayoutTestBed('AB', {
            documentStyle: { documentFlavor, textStyle: { bl: 1, it: 1 } },
            resources: [{ name: 'DOC_WORD_STYLES_PLUGIN', data: wordSource ? '{"stylesXml":"<w:styles/>"}' : '' }],
            body: { textRuns: [{ st: 0, ed: 1, ts: { rtl: 1 } }, { st: 1, ed: 2, ts: { complexScript: true } }] },
        });
        const skeleton = injector.get(DocumentSkeleton);
        onTestFinished(() => skeleton.dispose());
        skeleton.calculate();
        const glyphs = skeleton.getSkeletonData()!.pages[0].sections[0].columns[0].lines[0].divides[0].glyphGroup;
        expect(glyphs.find(({ content }) => content === 'A')?.fontStyle?.fontString).toMatch(wordSource ? /^normal normal / : /^italic bold /);
        expect(glyphs.find(({ content }) => content === 'B')?.fontStyle?.fontString).toMatch(/^normal normal /);
        expect(dataModel.getSnapshot().documentStyle.textStyle).toEqual({ bl: 1, it: 1 });
    });

    it('uses the deleted and inserted fragments’ complex-script emphasis in each review view', () => {
        const { injector, dataModel } = createParagraphLayoutTestBed('Aא', {
            documentStyle: { documentFlavor },
            body: {
                textRuns: [{ st: 0, ed: 1, ts: { it: 1 } }, { st: 1, ed: 2, ts: { it: 1, complexScript: true, complexScriptBold: true, complexScriptItalic: false } }],
                revisions: {
                    d: { kind: 'delete', author: { name: 'Ada' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'ع', textRuns: [{ st: 0, ed: 1, ts: { bl: 1, rtl: 1, complexScriptBold: false, complexScriptItalic: true } }] } },
                    i: { kind: 'insert', author: { name: 'Bea' }, spans: [{ start: 1, end: 2 }] },
                },
            },
        });
        const skeleton = injector.get(DocumentSkeleton);
        onTestFinished(() => skeleton.dispose());
        const before = JSON.stringify(dataModel.getSnapshot());
        for (const [view, visible] of [['allMarkup', 'Aعא'], ['original', 'Aع'], ['simpleMarkup', 'Aא'], ['current', 'Aא']] as const) {
            setDocumentReviewView(dataModel, view);
            skeleton.makeDirty(true);
            skeleton.calculate();
            const glyphs = skeleton.getSkeletonData()!.pages.flatMap((page) => page.sections.flatMap((section) =>
                section.columns.flatMap((column) => column.lines.flatMap((line) => line.divides.flatMap((divide) => divide.glyphGroup)))));
            const text = glyphs.filter(({ content }) => ['A', 'ع', 'א'].includes(content));
            expect(text.map(({ content }) => content).join('')).toBe(visible);
            for (const glyph of text) {
                expect(glyph.fontStyle?.fontString).toMatch(glyph.content === 'א' ? /^normal bold / : /^italic normal /);
            }
        }
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(before);
    });

    it('shapes inline deletions at their source anchor and preserves the editable model in every view', () => {
        const { injector, dataModel } = createParagraphLayoutTestBed('AyzB', {
            documentStyle: { documentFlavor },
            body: { paragraphs: [{ startIndex: 4, paragraphId: 'para_layout_test', paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 18 } }], revisions: {
                d: { kind: 'delete', author: { name: 'Ada' }, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'old' } },
                i: { kind: 'insert', author: { name: 'Bea' }, spans: [{ start: 1, end: 3 }] },
            } },
        });
        const skeleton = injector.get(DocumentSkeleton);
        onTestFinished(() => skeleton.dispose());
        const snapshot = JSON.stringify(dataModel.getSnapshot());
        function lines() {
            return skeleton.getSkeletonData()!.pages.flatMap((p) => p.sections.flatMap((s) => s.columns.flatMap((c) => c.lines)));
        }
        function glyphs() {
            return lines().flatMap((line) => line.divides.flatMap((d) => d.glyphGroup));
        }
        skeleton.calculate();
        expect(glyphs().map((g) => g.content).join('')).toContain('AoldyzB');
        const deleted = glyphs().filter((g) => g.reviewLocation?.revisionId === 'd');
        expect(deleted.map((g) => g.content).join('')).toBe('old');
        expect(deleted.every((g) => g.count === 0)).toBe(true);
        const middle = skeleton.findNodePositionByRevision({ revisionId: 'd', offset: 1 }, true);
        expect(middle && skeleton.findGlyphByPosition(middle)?.content).toBe('l');
        const afterMiddle = skeleton.findAdjacentRevisionCaret(1, middle, true, 1, '', -1)!;
        expect(afterMiddle).toMatchObject({ fragmentPosition: { revisionId: 'd', offset: 1 }, isBack: false });
        expect(skeleton.findCharIndexByPosition(afterMiddle)).toBe(1);
        expect(skeleton.getRevisionDisplayOffset(1, afterMiddle, '')).toBe(3);
        expect(skeleton.findAdjacentRevisionCaret(1, afterMiddle, false, 1, '', -1)).toEqual(middle);
        expect(lines().some((line) => line.reviewMarker?.revisionId === 'd' && line.reviewMarker.expanded)).toBe(true);
        setDocumentReviewFilter(dataModel, { author: 'Bea' });
        skeleton.makeDirty(true);
        skeleton.calculate();
        expect(glyphs().map((glyph) => glyph.content).join('')).toContain('AyzB');
        expect(glyphs().filter((glyph) => glyph.reviewLocation).every((glyph) => glyph.reviewLocation?.revisionId === 'i')).toBe(true);
        expect(skeleton.findAdjacentRevisionCaret(1, skeleton.findNodePositionByCharIndex(1), true, 1, '', -1)).toBeUndefined();
        expect(lines().some((line) => line.reviewMarker?.revisionId === 'i')).toBe(true);
        setDocumentReviewFilter(dataModel, {});
        for (const [view, visible] of [['simpleMarkup', 'AyzB'], ['original', 'AoldB'], ['current', 'AyzB']] as const) {
            setDocumentReviewView(dataModel, view);
            skeleton.makeDirty(true);
            skeleton.calculate();
            expect(glyphs().map((g) => g.content).join('')).toContain(visible);
            expect(lines().some((l) => l.reviewMarker?.revisionId === 'd')).toBe(view === 'simpleMarkup');
            const page = skeleton.getSkeletonData()!.pages[0];
            const section = page.sections[0];
            const column = section.columns[0];
            const firstLine = column.lines[0];
            const marginPoint = Vector2.FromArray([
                page.marginLeft + column.left - getReviewMarkerInset(page.marginLeft) + 1,
                page.marginTop + section.top + firstLine.top + firstLine.lineHeight / 2,
            ]);
            const hit = skeleton.findNodeByCoord(marginPoint, PageLayoutType.VERTICAL, 0, 0);
            if (view === 'simpleMarkup') expect(hit?.reviewMarker).toBe('d');
            else expect(hit?.reviewMarker).toBeUndefined();
        }
        expect(JSON.stringify(dataModel.getSnapshot())).toBe(snapshot);
    });
});
