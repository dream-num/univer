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

import type { IScale } from '@univerjs/core';
import { BaselineOffset, BooleanNumber, Injector } from '@univerjs/core';
import { describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonGlyph } from '../../../../basics/i-document-skeleton-cached';
import type { IExtensionConfig } from '../../../extension';
import { COLOR_BLACK_RGB } from '../../../../basics/const';
import { GlyphType } from '../../../../basics/i-document-skeleton-cached';
import { getFontStyleString } from '../../../../basics/tools';
import { Vector2 } from '../../../../basics/vector2';
import { UniverRenderingContext } from '../../../../context';
import { CheckboxShape } from '../../../../shape/checkbox';
import { registerDocCustomGlyphRenderer } from '../../custom-glyph-renderer';
import { FontAndBaseLine } from '../font-and-base-line';

type MockRenderContext = UniverRenderingContext & {
    save: ReturnType<typeof vi.fn>;
    restore: ReturnType<typeof vi.fn>;
    fillText: ReturnType<typeof vi.fn>;
    strokeText: ReturnType<typeof vi.fn>;
    translate: ReturnType<typeof vi.fn>;
    transform: ReturnType<typeof vi.fn>;
    rotate: ReturnType<typeof vi.fn>;
    scale: ReturnType<typeof vi.fn>;
    measureText: ReturnType<typeof vi.fn>;
    getScale: ReturnType<typeof vi.fn>;
    createLinearGradient: ReturnType<typeof vi.fn>;
    createRadialGradient: ReturnType<typeof vi.fn>;
    createPattern: ReturnType<typeof vi.fn>;
    _context: {
        createConicGradient: ReturnType<typeof vi.fn>;
    };
};

type GlyphOverrides = Omit<Partial<IDocumentSkeletonGlyph>, 'bBox' | 'parent'> & {
    bBox?: Partial<IDocumentSkeletonGlyph['bBox']>;
    parent?: IDocumentSkeletonGlyph['parent'] | null;
};

interface ITestableFontAndBaseLine {
    _clamp: (value: number, min: number, max: number) => number;
    _colorWithOpacity: (color: string, opacity?: number) => string;
    _getTextFillImage: (source: string) => HTMLImageElement | null;
    _normalizeGradientStops: (stops: undefined, fallbackColor: string) => unknown;
    _textFillImageCache: Map<string, unknown>;
    draw: FontAndBaseLine['draw'];
    extensionOffset: IExtensionConfig;
    parent: { onTextFillImageLoaded?: () => void };
}

const DEFAULT_SCALE: IScale = { scaleX: 1, scaleY: 1 };

function createContext(): MockRenderContext {
    const gradient = {
        addColorStop: vi.fn(),
    };
    return {
        fillStyle: '',
        filter: 'none',
        font: '10px Arial',
        globalCompositeOperation: 'source-over',
        shadowColor: 'transparent',
        shadowBlur: 0,
        shadowOffsetX: 0,
        shadowOffsetY: 0,
        strokeStyle: '',
        lineWidth: 1,
        save: vi.fn(),
        restore: vi.fn(),
        fillText: vi.fn(),
        strokeText: vi.fn(),
        translate: vi.fn(),
        transform: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
        getScale: vi.fn(() => ({ scaleX: 1, scaleY: 1 })),
        canvas: { clientWidth: 100, width: 100 },
        createLinearGradient: vi.fn(() => gradient),
        createRadialGradient: vi.fn(() => gradient),
        createPattern: vi.fn(() => ({ setTransform: vi.fn() })),
        _context: {
            createConicGradient: vi.fn(() => gradient),
        },
    } as unknown as MockRenderContext;
}

function createGlyph(content: string, overrides?: GlyphOverrides): IDocumentSkeletonGlyph {
    const baseGlyph = {
        content,
        raw: content,
        width: 16,
        left: 0,
        xOffset: 0,
        glyphType: GlyphType.WORD,
        streamType: 'LETTER',
        count: 1,
        adjustability: {
            stretchability: [0, 0],
            shrinkability: [0, 0],
        },
        isJustifiable: false,
        parent: {
            parent: {},
        },
        bBox: {
            width: 10,
            aba: 10,
            abd: 2,
            sbo: 2,
            spo: 3,
        },
        fontStyle: {
            fontString: '12px Arial',
        },
        ts: {
            fs: 12,
            cl: { rgb: '#223344' },
        },
    };

    return {
        ...baseGlyph,
        ...overrides,
        parent: overrides?.parent === null ? undefined : overrides?.parent ?? baseGlyph.parent,
        bBox: {
            ...baseGlyph.bBox,
            ...overrides?.bBox,
        },
    } as unknown as IDocumentSkeletonGlyph;
}

describe('docs font and baseline extension', () => {
    it('paints stacked scripts and graphemes upright while preserving ordinary vertical text', () => {
        const extension = new FontAndBaseLine();
        const context = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { vertexAngle: 90, centerAngle: 90, stackedText: true },
        };
        for (const content of ['A', '1', '（', 'ー', '한', 'é', '👩‍💻']) {
            extension.draw(context, DEFAULT_SCALE, createGlyph(content));
            expect(context.fillText).toHaveBeenCalledWith(content, 12, 20);
        }
        expect(context.rotate).not.toHaveBeenCalled();

        extension.extensionOffset.renderConfig = { vertexAngle: 90, centerAngle: 90 };
        extension.draw(context, DEFAULT_SCALE, createGlyph('A'));
        expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2);
    });

    it.each([90, 200])('paints character width scaling at the glyph origin without changing baseline: %s', (sa) => {
        const extension = new FontAndBaseLine();
        const context = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { vertexAngle: 0, centerAngle: 0 },
        };
        extension.draw(context, DEFAULT_SCALE, createGlyph('AB', { ts: { fs: 12, sa } }));
        expect(context.translate).toHaveBeenCalledWith(12, 20);
        expect(context.scale).toHaveBeenCalledWith(sa / 100, 1);
        expect(context.fillText).toHaveBeenCalledWith('AB', 0, 0);
        expect(context.save.mock.calls.length).toBe(context.restore.mock.calls.length);
    });

    it('uses the measured kerning mode and resets it for legacy text', () => {
        const extension = new FontAndBaseLine();
        const context = createContext();
        context.fontKerning = 'auto';
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { vertexAngle: 0, centerAngle: 0 },
        };
        for (const fontKerning of ['normal', 'none', undefined] as const) {
            extension.draw(context, DEFAULT_SCALE, createGlyph('AV', {
                fontStyle: { ...getFontStyleString({ fs: 12, ff: 'Arial' }), fontKerning },
            }));
            expect(context.fontKerning).toBe(fontKerning ?? 'auto');
        }
    });

    it('writes kerning only when the current canvas state needs to change', () => {
        const extension = new FontAndBaseLine();
        const CanvasContext = createContext();
        let currentKerning: CanvasFontKerning = 'auto';
        const setKerning = vi.fn((value: CanvasFontKerning) => {
            currentKerning = value;
        });
        Object.defineProperty(CanvasContext, 'fontKerning', {
            get: () => currentKerning,
            set: setKerning,
        });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
        };
        const legacy = createGlyph('AV');
        for (let index = 0; index < 100; index++) {
            extension.draw(CanvasContext, DEFAULT_SCALE, legacy);
        }
        expect(setKerning).not.toHaveBeenCalled();
        expect(CanvasContext.fillText).toHaveBeenCalledTimes(100);

        const normal = createGlyph('AV', { fontStyle: { ...legacy.fontStyle!, fontKerning: 'normal' } });
        extension.draw(CanvasContext, DEFAULT_SCALE, normal);
        extension.draw(CanvasContext, DEFAULT_SCALE, normal);
        expect(setKerning.mock.calls).toEqual([['normal']]);
        extension.draw(CanvasContext, DEFAULT_SCALE, legacy);
        expect(setKerning.mock.calls).toEqual([['normal'], ['auto']]);

        // A restore or another extension can change native state between glyphs.
        currentKerning = 'none';
        extension.draw(CanvasContext, DEFAULT_SCALE, legacy);
        expect(setKerning.mock.calls).toEqual([['normal'], ['auto'], ['auto']]);

        const OtherCanvasContext = createContext();
        OtherCanvasContext.fontKerning = 'none';
        extension.draw(OtherCanvasContext, DEFAULT_SCALE, legacy);
        expect(OtherCanvasContext.fontKerning).toBe('auto');
        expect(OtherCanvasContext.fillText).toHaveBeenCalledWith('AV', 12, 20);
    });

    it.each([undefined, null])('leaves unsupported canvas kerning untouched: %s', (currentKerning) => {
        const extension = new FontAndBaseLine();
        const CanvasContext = createContext();
        const setKerning = vi.fn();
        Object.defineProperty(CanvasContext, 'fontKerning', {
            get: () => currentKerning,
            set: setKerning,
        });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
        };
        extension.draw(CanvasContext, DEFAULT_SCALE, createGlyph('AV'));
        expect(setKerning).not.toHaveBeenCalled();
        expect(CanvasContext.fillText).toHaveBeenCalledWith('AV', 12, 20);
    });

    it.each([0, 90])('paints tracked glyph segments using layout positions at %s degrees without native letterSpacing', (angle) => {
        const extension = new FontAndBaseLine();
        const context = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { vertexAngle: angle, centerAngle: angle },
        };
        const glyph = createGlyph('ก้ข', {
            textSpacing: { content: 'ก้ข', segments: [{ content: 'ก้', left: 0 }, { content: 'ข', left: 7 }] },
        });
        extension.draw(context, DEFAULT_SCALE, glyph);
        const x = angle === 0 ? 12 : 0;
        const y = angle === 0 ? 20 : 0;
        expect(context.fillText.mock.calls).toEqual([['ก้', x, y], ['ข', x + 7, y]]);
        context.fillText.mockClear();
        extension.draw(context, DEFAULT_SCALE, { ...glyph, content: 'Updated field' });
        expect(context.fillText).toHaveBeenCalledWith('Updated field', x, y);
    });

    it('keeps existing document text colors unchanged', () => {
        const screenExtension = new FontAndBaseLine();
        const ScreenContext = createContext();
        ScreenContext.__mode = 'rendering';
        screenExtension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        screenExtension.draw(ScreenContext, DEFAULT_SCALE, createGlyph('Header', {
            ts: { fs: 12 },
        }));

        expect(ScreenContext.fillStyle).toBe(COLOR_BLACK_RGB);

        screenExtension.draw(ScreenContext, DEFAULT_SCALE, createGlyph('Explicit black', {
            ts: { fs: 12, cl: { rgb: '#000000' } },
        }));

        expect(ScreenContext.fillStyle).toBe('#000000');

        for (const rgb of ['auto', '#auto']) {
            ScreenContext.fillStyle = '#ffffff';
            screenExtension.draw(ScreenContext, DEFAULT_SCALE, createGlyph('Automatic color', {
                ts: { fs: 12, cl: { rgb } },
            }));
            expect(ScreenContext.fillStyle).toBe(COLOR_BLACK_RGB);
        }
    });

    it.each([
        { fs: 8, rise: 3, thickness: 0.48 },
        { fs: 11, rise: 3.92, thickness: 0.8 },
        { fs: 16, rise: 5.84, thickness: 1.12 },
        { fs: 22, rise: 8.08, thickness: 1.44 },
    ])('draws a $fs pt footnote separator above the baseline with scalable thickness', ({ fs, rise, thickness }) => {
        const extension = new FontAndBaseLine();
        const SeparatorContext = Object.assign(createContext(), {
            fillRect: vi.fn(),
        });
        extension.extensionOffset = { spanPointWithFont: Vector2.create(12, 20) };
        extension.draw(SeparatorContext, DEFAULT_SCALE, createGlyph(' ', {
            noteSeparator: true,
            width: 192,
            fontStyle: getFontStyleString({ ff: 'Univers', fs }),
        }));
        expect(SeparatorContext.fillRect).toHaveBeenCalledOnce();
        const [left, top, width, height] = SeparatorContext.fillRect.mock.calls[0];
        expect(left).toBe(12);
        expect(width).toBe(192);
        // Word's native PDF measurements are quantized to 1/600 inch (0.16 CSS px).
        expect(Math.abs(20 - top - height / 2 - rise)).toBeLessThan(0.16);
        expect(Math.abs(height - thickness)).toBeLessThan(0.08);
        expect(SeparatorContext.fillStyle).toBe('#223344');
        expect(SeparatorContext.fillText).not.toHaveBeenCalled();
        expect(SeparatorContext.restore).toHaveBeenCalledOnce();
    });

    it('does not paint positioned tabs when no leader is configured', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('\t', {
            glyphType: GlyphType.TAB,
            ts: { textAdvance: 20 },
        }));

        expect(TestContext.fillText).not.toHaveBeenCalled();
    });

    it('renders a text outline after the glyph fill', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const paintOrder: string[] = [];
        TestContext.strokeText.mockImplementation(() => paintOrder.push('stroke'));
        TestContext.fillText.mockImplementation(() => paintOrder.push('fill'));
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { paintTextOutline: BooleanNumber.TRUE, vertexAngle: 0, centerAngle: 0 },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: {
                fs: 12,
                cl: { rgb: '#ff0000' },
                textOutline: {
                    color: '#ff0000',
                    width: 1.25,
                    lineCap: 'square',
                    lineJoin: 'bevel',
                    miterLimit: 2,
                },
            },
        }));

        expect(TestContext.strokeText).toHaveBeenCalledWith('A', 12, 20);
        expect(TestContext.strokeStyle).toBe('#ff0000');
        expect(TestContext.lineWidth).toBe(1.25);
        expect(TestContext.lineCap).toBe('square');
        expect(TestContext.lineJoin).toBe('bevel');
        expect(TestContext.miterLimit).toBe(2);
        expect(paintOrder).toEqual(['fill', 'stroke']);
    });

    it('renders characters at their fixed layout advances', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('AB', {
            ts: { fs: 12, sa: 50, textAdvance: 20 },
        }));

        expect(TestContext.translate).toHaveBeenCalledWith(12, 20);
        expect(TestContext.transform).toHaveBeenCalledWith(0.5, 0, 0, 1, 0, 0);
        expect(TestContext.fillText).toHaveBeenNthCalledWith(1, 'A', 0, 0);
        expect(TestContext.fillText).toHaveBeenNthCalledWith(2, 'B', 40, 0);
    });

    it('paints source glyphs with a horizontal shear without changing their advances', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('AB', {
            ts: { fs: 12, textAdvance: 20, textSkewX: -0.25 },
        }));

        expect(TestContext.translate).toHaveBeenCalledWith(12, 20);
        expect(TestContext.transform).toHaveBeenCalledWith(1, 0, -0.25, 1, 0, 0);
        expect(TestContext.fillText).toHaveBeenNthCalledWith(1, 'A', 0, 0);
        expect(TestContext.fillText).toHaveBeenNthCalledWith(2, 'B', 20, 0);
    });

    it('repeats glyph paint at source-relative offsets', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12, textPaintOffsets: [{ x: 0.4, y: 0.1 }] },
        }));

        expect(TestContext.fillText).toHaveBeenNthCalledWith(1, 'A', 12, 20);
        expect(TestContext.fillText).toHaveBeenNthCalledWith(2, 'A', 12.4, 20.1);
    });

    it('reconstructs the source glyph raster scale relative to the current document transform', () => {
        const extension = new FontAndBaseLine();
        const nativeContext = createContext();
        const getTransform = vi.fn(() => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }));
        const TestContext = new UniverRenderingContext(Object.assign(nativeContext, { getTransform }));
        let font = nativeContext.font;
        const fontStack: string[] = [];
        const readFont = vi.fn(() => font);
        const writeFont = vi.fn((value: string) => {
            font = value;
        });
        Object.defineProperty(nativeContext, 'font', { get: readFont, set: writeFont });
        nativeContext.save.mockImplementation(() => {
            fontStack.push(font);
        });
        nativeContext.restore.mockImplementation(() => {
            font = fontStack.pop() ?? font;
        });
        const paintedFonts: string[] = [];
        nativeContext.fillText.mockImplementation(() => paintedFonts.push(font));
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12, fontRenderScale: 0.5 },
        }));

        expect(nativeContext.translate).toHaveBeenCalledWith(12, 20);
        expect(nativeContext.scale).toHaveBeenCalledWith(0.5, 0.5);
        expect(nativeContext.fillText).toHaveBeenCalledWith('A', 0, 0);
        expect(paintedFonts).toEqual(['24px Arial']);
        expect(TestContext.font).toBe('12px Arial');
        // Native restore already restores the font; assigning it again invalidates the normalized cache.
        expect(writeFont.mock.calls.map(([value]) => value)).toEqual(['12px Arial', '24px Arial']);
        expect(readFont.mock.calls.length).toBe(3);

        getTransform.mockReturnValue({ a: 0.5, b: 0, c: 0, d: 0.5, e: 0, f: 0 });
        nativeContext.translate.mockClear();
        nativeContext.scale.mockClear();
        nativeContext.fillText.mockClear();
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12, fontRenderScale: 0.5 },
        }));

        expect(nativeContext.translate).not.toHaveBeenCalled();
        expect(nativeContext.scale).not.toHaveBeenCalled();
        expect(nativeContext.fillText).toHaveBeenCalledWith('A', 12, 20);
    });

    it.each([1.000296950340271, 1.25, 2])('preserves the source font size at fractional canvas density %s', (pixelRatio) => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const canvasWidth = 721;
        const logicalWidth = canvasWidth / pixelRatio;
        Object.assign(TestContext.canvas, {
            width: canvasWidth,
            clientWidth: Math.round(logicalWidth),
            style: { width: `${logicalWidth}px` },
        });
        TestContext.getScale.mockReturnValue({ scaleX: pixelRatio, scaleY: pixelRatio });
        const paintedFonts: string[] = [];
        TestContext.fillText.mockImplementation(() => paintedFonts.push(TestContext.font));
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: { vertexAngle: 0, centerAngle: 0 },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12, fontRenderScale: 1 },
        }));

        expect(paintedFonts).toEqual(['12px Arial']);
        expect(TestContext.scale).not.toHaveBeenCalled();
    });

    it.each([undefined, BooleanNumber.TRUE])('isolates registered glyph painters from ordinary text (outline: %s)', (paintTextOutline) => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const renderer = vi.fn(() => true);
        const strokeRenderer = vi.fn(() => true);
        const registration = registerDocCustomGlyphRenderer({ fontFamily: 'SharedFont', renderer, strokeRenderer });
        const glyph = createGlyph('A', {
            ts: { fs: 12, ff: 'SharedFont', textOutline: { color: '#123456', width: 1 } },
        });
        const offset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
        };
        try {
            extension.extensionOffset = { ...offset, renderConfig: { paintTextOutline } };
            extension.draw(TestContext, DEFAULT_SCALE, glyph);
            expect(renderer).not.toHaveBeenCalled();
            expect(strokeRenderer).not.toHaveBeenCalled();
            expect(TestContext.fillText).toHaveBeenCalledWith('A', 12, 20);

            extension.extensionOffset = {
                ...offset,
                renderConfig: { paintTextOutline, useCustomGlyphRenderer: BooleanNumber.TRUE },
            };
            TestContext.fillText.mockClear();
            extension.draw(TestContext, DEFAULT_SCALE, glyph);
            expect(renderer).toHaveBeenCalledTimes(1);
            expect(TestContext.fillText).not.toHaveBeenCalled();
            expect(strokeRenderer).toHaveBeenCalledTimes(paintTextOutline === BooleanNumber.TRUE ? 1 : 0);

            extension.extensionOffset = { ...offset, renderConfig: { paintTextOutline } };
            extension.draw(TestContext, DEFAULT_SCALE, glyph);
            expect(renderer).toHaveBeenCalledTimes(1);
            expect(strokeRenderer).toHaveBeenCalledTimes(paintTextOutline === BooleanNumber.TRUE ? 1 : 0);
            expect(TestContext.fillText).toHaveBeenCalledWith('A', 12, 20);
        } finally {
            registration.dispose();
        }
    });

    it('uses a registered runtime glyph painter for the primary font family', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const renderer = vi.fn(() => true);
        const registration = registerDocCustomGlyphRenderer({ fontFamily: 'PdfOutline', renderer });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                useCustomGlyphRenderer: BooleanNumber.TRUE,
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { customGlyphKey: 'pdf-glyph-1', fs: 12, ff: '"PdfOutline", serif', bl: 1, it: 1 },
        }));

        expect(renderer).toHaveBeenCalledWith({
            bold: true,
            italic: true,
            content: 'A',
            context: TestContext,
            fontSizePx: 12,
            glyphKey: 'pdf-glyph-1',
            x: 12,
            y: 20,
        });
        expect(TestContext.fillText).not.toHaveBeenCalled();

        registration.dispose();
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12, ff: '"PdfOutline", serif' },
        }));
        expect(TestContext.fillText).toHaveBeenCalledWith('A', 12, 20);
    });

    it('strokes the registered glyph outline and releases both painters on disposal', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const renderer = vi.fn(() => true);
        const strokeRenderer = vi.fn(() => {
            expect(TestContext.strokeStyle).toBe('#123456');
            expect(TestContext.lineWidth).toBe(0.16);
            return true;
        });
        const registration = registerDocCustomGlyphRenderer({ fontFamily: 'PdfOutline', renderer, strokeRenderer });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                useCustomGlyphRenderer: BooleanNumber.TRUE,
                paintTextOutline: BooleanNumber.TRUE,
                vertexAngle: 0,
                centerAngle: 0,
            },
        };
        const glyph = createGlyph('A', {
            ts: { fs: 12, ff: '"PdfOutline", serif', textOutline: { color: '#123456', width: 0.16 } },
        });

        extension.draw(TestContext, DEFAULT_SCALE, glyph);

        expect(strokeRenderer).toHaveBeenCalledWith({
            bold: false,
            italic: false,
            content: 'A',
            context: TestContext,
            fontSizePx: 12,
            x: 12,
            y: 20,
        });
        expect(renderer.mock.invocationCallOrder[0]).toBeLessThan(strokeRenderer.mock.invocationCallOrder[0]);
        expect(TestContext.fillText).not.toHaveBeenCalled();
        expect(TestContext.strokeText).not.toHaveBeenCalled();

        strokeRenderer.mockReturnValue(false);
        extension.draw(TestContext, DEFAULT_SCALE, glyph);
        expect(TestContext.strokeText).toHaveBeenCalledWith('A', 12, 20);

        registration.dispose();
        extension.draw(TestContext, DEFAULT_SCALE, glyph);
        expect(renderer).toHaveBeenCalledTimes(2);
        expect(strokeRenderer).toHaveBeenCalledTimes(2);
        expect(TestContext.fillText).toHaveBeenCalledWith('A', 12, 20);
        expect(TestContext.strokeText).toHaveBeenCalledTimes(2);
    });

    it('uses the resolved glyph font family when the source text style omits it', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const renderer = vi.fn(() => true);
        const registration = registerDocCustomGlyphRenderer({ fontFamily: 'PdfOutline', renderer });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                useCustomGlyphRenderer: BooleanNumber.TRUE,
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: { fs: 12 },
            fontStyle: {
                fontFamily: '"PdfOutline", serif',
                fontSize: 12,
                fontString: '12px "PdfOutline", serif',
                fontCache: '12px "PdfOutline", serif',
                originFontSize: 12,
            },
        }));

        expect(renderer).toHaveBeenCalled();
        expect(TestContext.fillText).not.toHaveBeenCalled();
        registration.dispose();
    });

    it('resolves custom glyph renderers for list glyphs from resolved fontStyle before raw ts.ff', () => {
        const injector = new Injector([[FontAndBaseLine]]);
        const extension = injector.get(FontAndBaseLine);
        const TestContext = createContext();
        const symbolRenderer = vi.fn(() => true);
        const fallbackRenderer = vi.fn(() => true);
        const symbolReg = registerDocCustomGlyphRenderer({ fontFamily: 'Symbol', renderer: symbolRenderer });
        const fallbackReg = registerDocCustomGlyphRenderer({ fontFamily: 'Calibri', renderer: fallbackRenderer });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                useCustomGlyphRenderer: BooleanNumber.TRUE,
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        try {
            extension.draw(TestContext, DEFAULT_SCALE, createGlyph('\u2022', {
                glyphType: GlyphType.LIST,
                ts: { ff: 'Symbol', fs: 12 },
                fontStyle: {
                    fontFamily: 'Calibri',
                    fontSize: 12,
                    fontString: '12px Calibri',
                    fontCache: '12px Calibri',
                    originFontSize: 12,
                },
            }));

            expect(symbolRenderer).not.toHaveBeenCalled();
            expect(fallbackRenderer).toHaveBeenCalledOnce();
        } finally {
            injector.dispose();
            symbolReg.dispose();
            fallbackReg.dispose();
        }
    });

    it('renders public glow and outer shadow behind the source text without canvas filters', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const effectsDuringDraw: Array<{ composite: string; color: string; blur: number; offsetX: number; offsetY: number }> = [];
        TestContext.fillText.mockImplementation(() => {
            effectsDuringDraw.push({
                composite: TestContext.globalCompositeOperation,
                color: TestContext.shadowColor,
                blur: TestContext.shadowBlur,
                offsetX: TestContext.shadowOffsetX,
                offsetY: TestContext.shadowOffsetY,
            });
        });
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        };

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: {
                fs: 12,
                cl: { rgb: '#223344' },
                glow: {
                    color: '#5b9bd5',
                    radius: 4,
                },
                outerShadow: {
                    color: '#000000',
                    opacity: 0.4,
                    blurRadius: 3,
                    distance: 2,
                    direction: 0,
                },
            },
        }));

        expect(TestContext.fillText).toHaveBeenCalledTimes(2);
        expect(effectsDuringDraw[0]).toEqual({
            composite: 'source-over',
            color: '#5b9bd5',
            blur: 2,
            offsetX: 0,
            offsetY: 0,
        });
        expect(effectsDuringDraw[1]).toEqual({
            composite: 'source-over',
            color: 'rgba(0,0,0,0.4)',
            blur: 3,
            offsetX: 2,
            offsetY: 0,
        });
        expect(TestContext.filter).toBe('none');
        expect(TestContext.save).toHaveBeenCalledTimes(1);
        expect(TestContext.restore).toHaveBeenCalledTimes(1);
    });

    it('handles text drawing with baseline offsets and vertical text branch', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A'));
        expect(TestContext.fillText).toHaveBeenCalledWith('A', 12, 20);

        const superscript = createGlyph('S', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                va: BaselineOffset.SUPERSCRIPT,
            },
        });
        extension.draw(TestContext, DEFAULT_SCALE, superscript);
        expect(TestContext.fillText).toHaveBeenCalledWith('S', 12, 17);

        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;
        const positioned = createGlyph('P', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                pos: 3,
            },
        });
        extension.draw(TestContext, DEFAULT_SCALE, positioned);
        expect(TestContext.fillText).toHaveBeenCalledWith('P', 12, 20);
        extension.extensionOffset.renderConfig!.applyTextPosition = BooleanNumber.TRUE;
        extension.draw(TestContext, DEFAULT_SCALE, positioned);
        expect(TestContext.fillText).toHaveBeenCalledWith('P', 12, 16);

        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(12, 20),
            spanStartPoint: Vector2.create(10, 10),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;
        const subscript = createGlyph('s', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                va: BaselineOffset.SUBSCRIPT,
            },
        });
        extension.draw(TestContext, DEFAULT_SCALE, subscript);
        expect(TestContext.fillText).toHaveBeenCalledWith('s', 12, 22);

        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(16, 26),
            spanStartPoint: Vector2.create(16, 26),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 90,
                centerAngle: 90,
            },
        } as IExtensionConfig;
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('X'));
        expect(TestContext.rotate).toHaveBeenCalled();

        TestContext.fillText.mockClear();
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('阿', {
            bBox: {
                width: 12,
                aba: 10,
                abd: 2,
                ba: 10,
                bd: 2,
                sp: 0,
                sbr: 0,
                sbo: 2,
                spr: 0,
                spo: 3,
            },
        }));
        expect(TestContext.fillText).toHaveBeenCalledWith('阿', 18, 22);
    });

    it('renders checkbox list glyphs and clears cache', () => {
        const extension = new FontAndBaseLine();
        const TestContext = createContext();
        const checkSpy = vi.spyOn(CheckboxShape, 'drawWith').mockImplementation(() => undefined);

        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(30, 50),
            spanStartPoint: Vector2.create(24, 44),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;

        const checkedGlyph = createGlyph('\u2611', {
            glyphType: GlyphType.LIST,
            bBox: {
                width: 18,
                aba: 14,
                abd: 4,
            },
            ts: {
                fs: 10,
                cl: { rgb: '#111111' },
            },
        });
        extension.draw(TestContext, DEFAULT_SCALE, checkedGlyph);
        expect(TestContext.translate).toHaveBeenCalledWith(29.5, 35.5);
        expect(checkSpy).toHaveBeenCalledWith(TestContext, {
            width: 18,
            height: 18,
            checked: true,
        });

        extension.clearCache();
        extension.extensionOffset = {
            renderConfig: {},
        } as IExtensionConfig;
        TestContext.fillText.mockClear();
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', { parent: null }));
        expect(TestContext.fillText).not.toHaveBeenCalled();
    });

    it('renders solid and gradient text fills with normalized colors', () => {
        const extension = new FontAndBaseLine() as unknown as ITestableFontAndBaseLine;
        const TestContext = createContext();
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(10, 24),
            spanStartPoint: Vector2.create(10, 24),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('S', {
            ts: {
                fs: 12,
                cl: { rgb: '#000000' },
                textFill: {
                    type: 'solid',
                    color: '#abc',
                    opacity: 0.5,
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.fillStyle).toBe('rgba(170, 187, 204, 0.5)');

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('L', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'gradient',
                    color: '#123456',
                    opacity: 0.5,
                    gradient: {
                        type: 'linear',
                        angle: 45,
                        stops: [
                            { offset: 0, color: '#000000', opacity: 1 },
                            { offset: 100, color: '#ffffff', opacity: 0.5 },
                        ],
                    },
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.createLinearGradient).toHaveBeenCalled();

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('R', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'gradient',
                    color: '#123456',
                    gradient: { type: 'radial' },
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('D', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'gradient',
                    color: '#123456',
                    gradient: { type: 'diamond' },
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.createRadialGradient).toHaveBeenCalledTimes(2);

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('A', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'gradient',
                    color: '#123456',
                    gradient: { type: 'angular', angle: 180 },
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext._context.createConicGradient).toHaveBeenCalled();

        expect(extension._normalizeGradientStops(undefined, '#010203')).toEqual([
            { color: '#010203', offset: 0, opacity: undefined },
            { color: '#ffffff', offset: 1, opacity: undefined },
        ]);
        expect(extension._colorWithOpacity('#123456', 0.25)).toBe('rgba(18, 52, 86, 0.25)');
        expect(extension._colorWithOpacity('rgb(1,2,3)', 0.25)).toBe('rgb(1,2,3)');
        expect(extension._clamp(2, 0, 1)).toBe(1);
    });

    it('renders picture text fills from cached images and ignores unsupported fill cases', () => {
        const extension = new FontAndBaseLine() as unknown as ITestableFontAndBaseLine;
        const TestContext = createContext();
        const image = document.createElement('canvas') as HTMLCanvasElement & {
            complete: boolean;
            naturalWidth: number;
            naturalHeight: number;
        };
        image.width = 4;
        image.height = 4;
        image.complete = true;
        image.naturalWidth = 4;
        image.naturalHeight = 4;
        extension._textFillImageCache.set('cached-image', image);
        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(10, 24),
            spanStartPoint: Vector2.create(10, 24),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 0,
                centerAngle: 0,
            },
        } as IExtensionConfig;

        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('P', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'picture',
                    picture: {
                        source: 'cached-image',
                        mode: 'tile',
                        scaleX: 0.5,
                        scaleY: 0.5,
                        offsetX: 1,
                        offsetY: 1,
                        opacity: 0.75,
                    },
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.createPattern).toHaveBeenCalled();

        TestContext.fillText.mockClear();
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('N', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: { type: 'none' },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.fillText).not.toHaveBeenCalled();

        extension.extensionOffset = {
            spanPointWithFont: Vector2.create(10, 24),
            spanStartPoint: Vector2.create(10, 24),
            centerPoint: Vector2.create(8, 8),
            renderConfig: {
                vertexAngle: 90,
                centerAngle: 90,
            },
        } as IExtensionConfig;
        extension.draw(TestContext, DEFAULT_SCALE, createGlyph('V', {
            ts: {
                fs: 12,
                cl: { rgb: '#111111' },
                textFill: {
                    type: 'solid',
                    color: '#ff0000',
                },
            } as IDocumentSkeletonGlyph['ts'],
        }));
        expect(TestContext.fillText).toHaveBeenCalled();
    });

    it('loads picture text fills without forcing anonymous CORS mode', () => {
        const extension = new FontAndBaseLine() as unknown as ITestableFontAndBaseLine;
        const NativeImage = window.Image;
        class TestImage {
            complete = false;
            crossOrigin: string | null = null;
            src = '';
        }
        window.Image = TestImage as never;

        try {
            extension._getTextFillImage('https://github.com/dream-num.png');
            const image = extension._textFillImageCache.get('https://github.com/dream-num.png') as TestImage;

            expect(image.crossOrigin).toBeNull();
            expect(image.src).toBe('https://github.com/dream-num.png');
        } finally {
            window.Image = NativeImage;
        }
    });

    it('notifies the document when a picture text fill finishes loading', () => {
        const extension = new FontAndBaseLine() as unknown as ITestableFontAndBaseLine;
        const onTextFillImageLoaded = vi.fn();
        extension.parent = { onTextFillImageLoaded };
        const NativeImage = window.Image;
        class TestImage {
            complete = false;
            onload: (() => void) | null = null;
            src = '';
        }
        window.Image = TestImage as never;

        try {
            extension._getTextFillImage('https://example.com/text-fill.png');
            const image = extension._textFillImageCache.get('https://example.com/text-fill.png') as TestImage;

            expect(image.onload).toBeTypeOf('function');
            image.onload?.();
            expect(onTextFillImageLoaded).toHaveBeenCalledOnce();
        } finally {
            window.Image = NativeImage;
        }
    });

    it('notifies every document waiting for the same picture text fill', () => {
        const extension = new FontAndBaseLine() as unknown as ITestableFontAndBaseLine;
        const firstDocumentLoaded = vi.fn();
        const secondDocumentLoaded = vi.fn();
        const NativeImage = window.Image;
        class TestImage {
            complete = false;
            onload: (() => void) | null = null;
            src = '';
        }
        window.Image = TestImage as never;

        try {
            extension.parent = { onTextFillImageLoaded: firstDocumentLoaded };
            extension._getTextFillImage('https://example.com/shared-text-fill.png');
            extension.parent = { onTextFillImageLoaded: secondDocumentLoaded };
            extension._getTextFillImage('https://example.com/shared-text-fill.png');

            const image = extension._textFillImageCache.get('https://example.com/shared-text-fill.png') as TestImage;
            image.onload?.();

            expect(firstDocumentLoaded).toHaveBeenCalledOnce();
            expect(secondDocumentLoaded).toHaveBeenCalledOnce();
        } finally {
            window.Image = NativeImage;
        }
    });
});
