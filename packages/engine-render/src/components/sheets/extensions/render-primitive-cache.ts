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

import { Disposable } from '@univerjs/core';
import type { IBoundRectNoAngle } from '../../../basics/vector2';
import type { UniverRenderingContext } from '../../../context';
import { createCanvasElement } from '../../../basics/tools';
import { FontCache } from '../../docs/layout/shaping-engine/font-cache';

const MAX_ENTRIES = 128;
const MAX_PIXELS = 512 * 1024;
const MAX_STROKE_PIXELS = 128 * 1024;
const MAX_CANVASES = 1024;
const TEXT_PAGE_WIDTH = 256;
const TEXT_PAGE_HEIGHT = 64;
const TEXT_RASTER_POOL_SIZE = 64;
const TEXT_STROKE_WIDTH = 128;
const TEXT_STROKE_HEIGHT = 16;

interface ITextPageRow {
    y: number;
    height: number;
    free: Array<{ x: number; width: number }>;
}

interface ITextPage {
    canvas: HTMLCanvasElement;
    context: CanvasRenderingContext2D;
    rows: ITextPageRow[];
    entries: number;
}

interface ITextSlot {
    page: ITextPage;
    row: ITextPageRow;
    x: number;
    width: number;
    height: number;
}

interface IStrokePath {
    points: Array<[number, number]>;
    closed: boolean;
    unsupported: boolean;
}

interface IStrokeBitmap {
    canvas: HTMLCanvasElement;
    pixels: number;
    offsetX?: number;
    offsetY?: number;
    slot?: ITextSlot;
}

const TEXT_PROPERTIES = [
    'lang',
    'font',
    'textAlign',
    'textBaseline',
    'direction',
    'fontKerning',
    'fontStretch',
    'fontVariantCaps',
    'letterSpacing',
    'wordSpacing',
    'textRendering',
] as const;

function canCrossTextRasterBoundary(position: number, boundary: number, coordinate: number, scale: number, translation: number): boolean {
    const distance = Math.abs(position - boundary);
    const product = coordinate * scale;
    const precision = (Math.abs(product) + Math.abs(translation)) * 2 ** -23;
    return distance <= precision && (distance !== 0 || Math.fround(Math.fround(product) + Math.fround(translation)) !== position);
}

/** Rasterize at a stable local origin, retaining the native physical resolution and antialiasing. */
export class RenderPrimitiveCache extends Disposable {
    private readonly _bitmaps = new Map<string, IStrokeBitmap>();
    private _contexts = new WeakMap<CanvasRenderingContext2D, CanvasRenderingContext2D>();
    private _pixels = 0;
    private _canvasCount = 0;
    private _fontRevision = -1;
    private _fonts?: FontFaceSet;
    private _textClipBound?: IBoundRectNoAngle;
    private _rasterClipBound?: IBoundRectNoAngle;
    private _stabilizeText = false;
    private _textClipRepairCanvas?: HTMLCanvasElement;
    private readonly _recentTextStrokes = new Set<string>();
    private readonly _textStrokeCanvases: HTMLCanvasElement[] = [];
    private _nextTextStroke = 0;
    private _lastTextHadStroke = false;
    private _adjacentDecoratedText = false;
    private readonly _textPages = new Set<ITextPage>();
    private readonly _pendingTextBitmaps = new Set<IStrokeBitmap>();
    private readonly _textRasterPool: HTMLCanvasElement[] = [];
    private _drawDepth = 0;

    constructor(private readonly _maxEntries = MAX_ENTRIES) {
        super();
    }

    draw(ctx: UniverRenderingContext, draw: () => void, textClipBound?: IBoundRectNoAngle, rasterClipBound?: IBoundRectNoAngle, stabilizeText = false): void {
        const original = ctx._context;
        const colorSpace = original?.getContextAttributes?.()?.colorSpace;
        if (this._disposed || ctx.__mode === 'printing' || !original || typeof document === 'undefined'
            || (colorSpace && colorSpace !== 'srgb')) {
            draw();
            return;
        }
        if (this._drawDepth === 0 && stabilizeText && textClipBound) {
            this._adjacentDecoratedText = this._lastTextHadStroke;
            this._lastTextHadStroke = false;
        }
        const previousTextClipBound = this._textClipBound;
        const previousRasterClipBound = this._rasterClipBound;
        const previousStabilizeText = this._stabilizeText;
        this._textClipBound = textClipBound;
        this._rasterClipBound = rasterClipBound;
        this._stabilizeText = stabilizeText;
        ctx._context = this._getContext(original);
        this._drawDepth++;
        try {
            draw();
        } finally {
            ctx._context = original;
            this._textClipBound = previousTextClipBound;
            this._rasterClipBound = previousRasterClipBound;
            this._stabilizeText = previousStabilizeText;
            if (--this._drawDepth === 0) {
                // Keep pages immutable while the caller interleaves text and other extensions.
                this._flushTextBitmaps();
            }
        }
    }

    clear(): void {
        const canvases = new Set(Array.from(this._bitmaps.values(), (bitmap) => bitmap.canvas));
        for (const canvas of this._textStrokeCanvases) {
            canvases.add(canvas);
        }
        for (const page of this._textPages) {
            canvases.add(page.canvas);
        }
        for (const canvas of this._textRasterPool) {
            canvases.add(canvas);
        }
        for (const canvas of canvases) {
            canvas.width = 0;
            canvas.height = 0;
        }
        this._bitmaps.clear();
        this._recentTextStrokes.clear();
        this._textStrokeCanvases.length = 0;
        this._nextTextStroke = 0;
        this._lastTextHadStroke = false;
        this._adjacentDecoratedText = false;
        this._textPages.clear();
        this._pendingTextBitmaps.clear();
        this._textRasterPool.length = 0;
        this._contexts = new WeakMap();
        this._pixels = 0;
        this._canvasCount = 0;
        if (this._textClipRepairCanvas) {
            this._textClipRepairCanvas.width = 0;
            this._textClipRepairCanvas.height = 0;
            this._textClipRepairCanvas = undefined;
        }
    }

    override dispose(): void {
        this.clear();
        super.dispose();
    }

    private _getContext(native: CanvasRenderingContext2D): CanvasRenderingContext2D {
        const existing = this._contexts.get(native);
        if (existing) {
            return existing;
        }
        const path: IStrokePath = { points: [], closed: false, unsupported: false };
        const methods = new Map<PropertyKey, (...args: unknown[]) => unknown>();
        const proxy = new Proxy(native, {
            get: (target, key) => {
                const value: unknown = Reflect.get(target, key, target);
                if (typeof value !== 'function') {
                    return value;
                }
                const cached = methods.get(key);
                if (cached) {
                    return cached;
                }
                let method = value.bind(target) as (...args: unknown[]) => unknown;
                if (key === 'beginPath') {
                    method = () => {
                        path.points.length = 0;
                        path.closed = false;
                        path.unsupported = false;
                        target.beginPath();
                    };
                } else if (key === 'moveTo' || key === 'lineTo') {
                    method = (...args) => {
                        if (key === 'moveTo' && path.points.length) {
                            path.unsupported = true;
                        }
                        path.points.push([args[0] as number, args[1] as number]);
                        Reflect.apply(value, target, args);
                    };
                } else if (key === 'closePath') {
                    method = () => {
                        if (path.points.length < 2) {
                            path.unsupported = true;
                        }
                        path.closed = true;
                        target.closePath();
                    };
                } else if (key === 'stroke') {
                    method = (...args) => this._stroke(target, path, args);
                } else if (key === 'fillText') {
                    method = (...args) => this._fillText(target, args);
                } else if (['translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'restore'].includes(String(key))) {
                    method = (...args) => {
                        if (path.points.length) {
                            path.unsupported = true;
                        }
                        Reflect.apply(value, target, args);
                    };
                } else if (['arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'bezierCurveTo', 'quadraticCurveTo'].includes(String(key))) {
                    method = (...args) => {
                        path.unsupported = true;
                        Reflect.apply(value, target, args);
                    };
                }
                methods.set(key, method);
                return method;
            },
            set: (target, key, value) => Reflect.set(target, key, value, target),
        });
        this._contexts.set(native, proxy);
        return proxy;
    }

    private _stroke(native: CanvasRenderingContext2D, path: IStrokePath, args: unknown[]): void {
        const m = native.getTransform();
        // At scaled zoom a document's decoration strokes also need translation-stable antialiasing.
        if (this._disposed || (this._textClipBound && !this._stabilizeText) || args.length || path.unsupported || path.points.length !== 2 || m.a !== m.d || m.a <= 0 || m.b || m.c
            || native.shadowBlur || native.shadowOffsetX || native.shadowOffsetY
            || !['rgba(0, 0, 0, 0)', 'transparent', '#00000000'].includes(native.shadowColor)
            || (native.filter && native.filter !== 'none') || typeof native.strokeStyle !== 'string'
            || !['source-over', 'destination-out'].includes(native.globalCompositeOperation)) {
            Reflect.apply(native.stroke, native, args);
            return;
        }
        const x0 = path.points[0][0] * m.a + m.e;
        const y0 = path.points[0][1] * m.d + m.f;
        const x1 = path.points[1][0] * m.a + m.e;
        const y1 = path.points[1][1] * m.d + m.f;
        const padding = Math.ceil(native.lineWidth * m.a / 2) + 2;
        const left = Math.floor(Math.min(x0, x1)) - padding;
        const top = Math.floor(Math.min(y0, y1)) - padding;
        const width = Math.ceil(Math.max(x0, x1)) - left + padding;
        const height = Math.ceil(Math.max(y0, y1)) - top + padding;
        if (!Number.isFinite(width * height) || width * height > MAX_STROKE_PIXELS) {
            native.stroke();
            return;
        }
        const localX0 = x0 - left;
        const localY0 = y0 - top;
        const localX1 = x1 - left;
        const localY1 = y1 - top;
        const dash = native.getLineDash();
        const shortDecoration = this._stabilizeText && this._textClipBound && y0 === y1 && x0 !== x1
            && width <= TEXT_STROKE_WIDTH && height <= TEXT_STROKE_HEIGHT;
        if (shortDecoration) this._lastTextHadStroke = true;
        // Isolated decorated cells do not justify per-stroke keys and persistent bitmap allocations.
        let key = shortDecoration && !this._adjacentDecoratedText
            ? undefined
            : JSON.stringify([
                Math.round(localX0 * 1e6) / 1e6,
                Math.round(localY0 * 1e6) / 1e6,
                Math.round(localX1 * 1e6) / 1e6,
                Math.round(localY1 * 1e6) / 1e6,
                width,
                height,
                native.lineWidth * m.a,
                native.strokeStyle,
                native.lineCap,
                native.lineJoin,
                native.miterLimit,
                dash.map((value) => value * m.a),
                native.lineDashOffset * m.a,
                path.closed,
            ]);
        let bitmap = key === undefined ? undefined : this._bitmaps.get(key);
        if (!bitmap && shortDecoration && key !== undefined && !this._recentTextStrokes.delete(key)) {
            // Admit a repeated physical stroke; keep first occurrences off the bitmap eviction queue.
            if (this._recentTextStrokes.size >= Math.min(this._maxEntries, TEXT_RASTER_POOL_SIZE)) {
                this._recentTextStrokes.clear();
            }
            this._recentTextStrokes.add(key);
            key = undefined;
        }
        const useScratch = key === undefined;
        if (!bitmap) {
            let canvas: HTMLCanvasElement;
            if (useScratch) {
                canvas = this._getTextStrokeCanvas(this._adjacentDecoratedText);
            } else {
                this._trim(width * height);
                canvas = createCanvasElement();
                canvas.width = width;
                canvas.height = height;
            }
            const paint = canvas.getContext('2d');
            if (!paint) {
                native.stroke();
                return;
            }
            if (useScratch) {
                paint.setTransform(1, 0, 0, 1, 0, 0);
                paint.clearRect(0, 0, width, height);
            }
            paint.setTransform(m.a, 0, 0, m.d, 0, 0);
            paint.lineWidth = native.lineWidth;
            paint.strokeStyle = native.strokeStyle;
            paint.lineCap = native.lineCap;
            paint.lineJoin = native.lineJoin;
            paint.miterLimit = native.miterLimit;
            paint.setLineDash(dash);
            paint.lineDashOffset = native.lineDashOffset;
            paint.beginPath();
            paint.moveTo(localX0 / m.a, localY0 / m.d);
            paint.lineTo(localX1 / m.a, localY1 / m.d);
            if (path.closed) {
                paint.closePath();
            }
            const halfWidth = native.lineWidth * m.a / 2;
            const horizontal = localY0 === localY1 && localX0 !== localX1;
            const vertical = localX0 === localX1 && localY0 !== localY1;
            const center = horizontal ? localY0 : localX0;
            const low = center - halfWidth;
            const high = center + halfWidth;
            // DOMMatrix's Float32 scale can slightly shift otherwise integral physical edges.
            const lowPixel = Math.round(low);
            const highPixel = Math.round(high);
            if ((horizontal || vertical) && !dash.length && native.lineCap === 'butt'
                && (!path.closed || native.lineJoin === 'miter')
                && Math.abs(low - lowPixel) <= 1e-6 && Math.abs(high - highPixel) <= 1e-6 && highPixel > lowPixel) {
                // Native software strokes can leave length-dependent gaps even on pixel-aligned straight lines.
                paint.setTransform(1, 0, 0, 1, 0, 0);
                paint.fillStyle = native.strokeStyle;
                paint.fillRect(
                    horizontal ? Math.min(localX0, localX1) : lowPixel,
                    vertical ? Math.min(localY0, localY1) : lowPixel,
                    horizontal ? Math.abs(localX1 - localX0) : highPixel - lowPixel,
                    vertical ? Math.abs(localY1 - localY0) : highPixel - lowPixel
                );
            } else {
                paint.stroke();
            }
            bitmap = { canvas, pixels: width * height };
            if (key !== undefined) {
                this._bitmaps.set(key, bitmap);
                this._pixels += bitmap.pixels;
                this._canvasCount++;
            }
        }
        const smoothing = native.imageSmoothingEnabled;
        native.setTransform(1, 0, 0, 1, 0, 0);
        native.imageSmoothingEnabled = false;
        try {
            if (useScratch) {
                native.drawImage(bitmap.canvas, 0, 0, width, height, left, top, width, height);
            } else {
                native.drawImage(bitmap.canvas, left, top);
            }
        } finally {
            native.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
            native.imageSmoothingEnabled = smoothing;
        }
    }

    private _getTextStrokeCanvas(rotate: boolean): HTMLCanvasElement {
        // Rotate surfaces so consecutive GPU copies need not wait for one source to be rewritten.
        const index = rotate ? this._nextTextStroke : 0;
        if (rotate) {
            this._nextTextStroke = (index + 1) % Math.max(1, Math.min(this._maxEntries, TEXT_RASTER_POOL_SIZE));
        }
        let canvas = this._textStrokeCanvases[index];
        if (!canvas) {
            canvas = createCanvasElement();
            canvas.width = TEXT_STROKE_WIDTH;
            canvas.height = TEXT_STROKE_HEIGHT;
            this._textStrokeCanvases[index] = canvas;
        }
        return canvas;
    }

    private _fillText(native: CanvasRenderingContext2D, args: unknown[]): void {
        const m = native.getTransform();
        const fallback = () => Reflect.apply(native.fillText, native, args);
        if (this._disposed || args.length !== 3 || typeof args[0] !== 'string' || m.a !== m.d || m.a <= 0 || m.b || m.c
            || native.shadowBlur || native.shadowOffsetX || native.shadowOffsetY
            || !['rgba(0, 0, 0, 0)', 'transparent', '#00000000'].includes(native.shadowColor)
            || (native.filter && native.filter !== 'none') || typeof native.fillStyle !== 'string'
            || native.globalCompositeOperation !== 'source-over' || !document.fonts
            || native.canvas.ownerDocument !== document
            || !['ltr', 'rtl', 'inherit'].includes(native.direction)
            || document.fonts.status === 'loading') {
            fallback();
            return;
        }
        if (!this._fonts) {
            const fonts = document.fonts;
            this._fonts = fonts;
            const clear = () => this.clear();
            fonts.addEventListener('loadingdone', clear);
            fonts.addEventListener('loadingerror', clear);
            this.disposeWithMe({ dispose: () => {
                fonts.removeEventListener('loadingdone', clear);
                fonts.removeEventListener('loadingerror', clear);
            } });
        }
        if (this._fontRevision !== FontCache.metricsRevision) {
            this.clear();
            this._fontRevision = FontCache.metricsRevision;
        }
        const text = args[0];
        const px = (args[1] as number) * m.a + m.e;
        const py = (args[2] as number) * m.d + m.f;
        const ix = Math.floor(px);
        const iy = Math.floor(py);
        const metrics = native.measureText(text);
        const clip = this._rasterClipBound;
        // Canvas clipping does not prevent glyph raster allocation; retain its physical antialiasing halo.
        if (px + metrics.actualBoundingBoxRight * m.a < (clip?.left ?? 0) - 2
            || px - metrics.actualBoundingBoxLeft * m.a > (clip?.right ?? native.canvas.width) + 2
            || py + metrics.actualBoundingBoxDescent * m.d < (clip?.top ?? 0) - 2
            || py - metrics.actualBoundingBoxAscent * m.d > (clip?.bottom ?? native.canvas.height) + 2) {
            return;
        }
        let unstablePosition = false;
        if (this._textClipBound) {
            if (this._stabilizeText) {
                // A Float32 transform can cross a glyph raster boundary after an integer scroll.
                // Horizontal quarter-pixel positions switch at their midpoints (odd eighths).
                unstablePosition = canCrossTextRasterBoundary(px, (Math.floor(px * 4) + 0.5) / 4, args[1] as number, m.a, m.e)
                    || canCrossTextRasterBoundary(py, Math.round(py * 4) / 4, args[2] as number, m.d, m.f);
            }
            const left = px - metrics.actualBoundingBoxLeft * m.a;
            const right = px + metrics.actualBoundingBoxRight * m.a;
            const top = py - metrics.actualBoundingBoxAscent * m.d;
            const bottom = py + metrics.actualBoundingBoxDescent * m.d;
            const clip = this._textClipBound;
            const nativeCoverage = !unstablePosition && right > clip.left && left < clip.right && bottom > clip.top && top < clip.bottom;
            if (nativeCoverage
                || right < clip.left - 2 || left > clip.right + 2 || bottom < clip.top - 2 || top > clip.bottom + 2) {
                fallback();
                return;
            }
        }
        const values = TEXT_PROPERTIES.map((property) => Reflect.get(native, property));
        const language = native.canvas.closest('[lang]')?.getAttribute('lang') ?? document.documentElement.lang;
        if (native.direction === 'inherit' && !['ltr', 'rtl'].includes(native.canvas.dir)) {
            fallback();
            return;
        }
        const direction = native.direction === 'inherit' ? (native.canvas.dir as 'ltr' | 'rtl') : native.direction;
        if (this._textClipBound && !unstablePosition) {
            const left = Math.max(0, Math.floor(px - metrics.actualBoundingBoxLeft * m.a) - 2);
            const top = Math.max(0, Math.floor(py - metrics.actualBoundingBoxAscent * m.d) - 2);
            const width = Math.min(native.canvas.width, Math.ceil(px + metrics.actualBoundingBoxRight * m.a) + 2) - left;
            const height = Math.min(native.canvas.height, Math.ceil(py + metrics.actualBoundingBoxDescent * m.d) + 2) - top;
            if (!Number.isFinite(width * height) || width <= 0 || height <= 0 || width * height > MAX_STROKE_PIXELS) {
                fallback();
                return;
            }
            // A local glyph origin changes native Float32 antialiasing. Reuse one viewport-sized repair surface.
            const canvas = this._textClipRepairCanvas ??= createCanvasElement();
            if (canvas.width !== native.canvas.width || canvas.height !== native.canvas.height) {
                canvas.width = native.canvas.width;
                canvas.height = native.canvas.height;
            }
            canvas.dir = direction;
            canvas.lang = language;
            const paint = canvas.getContext('2d');
            if (!paint) {
                canvas.width = 0;
                canvas.height = 0;
                this._textClipRepairCanvas = undefined;
                fallback();
                return;
            }
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.clearRect(left, top, width, height);
            TEXT_PROPERTIES.forEach((property, index) => {
                if (values[index] !== undefined) {
                    Reflect.set(paint, property, values[index]);
                }
            });
            paint.direction = direction;
            paint.fillStyle = native.fillStyle;
            paint.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
            paint.fillText(text, args[1] as number, args[2] as number);
            native.save();
            try {
                native.setTransform(1, 0, 0, 1, 0, 0);
                native.imageSmoothingEnabled = false;
                native.drawImage(canvas, left, top, width, height, left, top, width, height);
            } finally {
                native.restore();
            }
            return;
        }
        const key = JSON.stringify([
            'text',
            text,
            native.fillStyle,
            m.a,
            values,
            direction,
            language,
            Math.round((px - ix) * 1e6) / 1e6,
            Math.round((py - iy) * 1e6) / 1e6,
        ]);
        let bitmap = this._bitmaps.get(key);
        if (!bitmap) {
            const left = Math.floor(px - metrics.actualBoundingBoxLeft * m.a) - 2;
            const top = Math.floor(py - metrics.actualBoundingBoxAscent * m.d) - 2;
            const width = Math.ceil(px + metrics.actualBoundingBoxRight * m.a) - left + 2;
            const height = Math.ceil(py + metrics.actualBoundingBoxDescent * m.d) - top + 2;
            if (!Number.isFinite(width * height) || width <= 0 || height <= 0 || width * height > MAX_STROKE_PIXELS) {
                fallback();
                return;
            }
            const poolIndex = this._textRasterPool.findIndex((canvas) => canvas.width === width && canvas.height === height);
            const reused = poolIndex >= 0;
            const canvas = reused ? this._textRasterPool.splice(poolIndex, 1)[0] : createCanvasElement();
            this._trim(reused ? 0 : width * height);
            if (!reused) {
                canvas.width = width;
                canvas.height = height;
                this._pixels += width * height;
                this._canvasCount++;
            }
            canvas.dir = direction;
            canvas.lang = language;
            let paint: CanvasRenderingContext2D | null;
            try {
                paint = canvas.getContext('2d');
            } catch (error) {
                this._discardCanvas(canvas);
                throw error;
            }
            if (!paint) {
                this._discardCanvas(canvas);
                fallback();
                return;
            }
            try {
                paint.setTransform(1, 0, 0, 1, 0, 0);
                paint.clearRect(0, 0, width, height);
                TEXT_PROPERTIES.forEach((property, index) => {
                    if (values[index] !== undefined) {
                        Reflect.set(paint, property, values[index]);
                    }
                });
                paint.direction = direction;
                paint.fillStyle = native.fillStyle;
                paint.setTransform(m.a, 0, 0, m.d, px - left, py - top);
                paint.fillText(text, 0, 0);
            } catch (error) {
                this._discardCanvas(canvas);
                throw error;
            }
            bitmap = { canvas, pixels: width * height, offsetX: left - ix, offsetY: top - iy };
            this._bitmaps.set(key, bitmap);
            // A shared page needs room for both the source raster and its destination.
            if (this._maxEntries > 1 && width <= TEXT_PAGE_WIDTH && height <= TEXT_PAGE_HEIGHT) {
                this._pendingTextBitmaps.add(bitmap);
            }
        }
        // Matrix readback can lose precision; restore the caller's native transform from its save stack.
        native.save();
        try {
            native.setTransform(1, 0, 0, 1, 0, 0);
            native.imageSmoothingEnabled = false;
            const slot = bitmap.slot;
            if (slot) {
                native.drawImage(bitmap.canvas, slot.x, slot.row.y, slot.width, slot.height, ix + bitmap.offsetX!, iy + bitmap.offsetY!, slot.width, slot.height);
            } else {
                native.drawImage(bitmap.canvas, ix + bitmap.offsetX!, iy + bitmap.offsetY!);
            }
        } finally {
            native.restore();
        }
    }

    private _flushTextBitmaps(): void {
        for (const bitmap of this._pendingTextBitmaps) {
            const { width, height } = bitmap.canvas;
            const rowHeight = Math.ceil(height / 2) * 2;
            let slot = this._takeTextSlot(width, height, rowHeight);
            if (!slot) {
                this._trim(TEXT_PAGE_WIDTH * TEXT_PAGE_HEIGHT, false);
                if (!this._pendingTextBitmaps.has(bitmap)) {
                    continue;
                }
                const canvas = createCanvasElement();
                canvas.width = TEXT_PAGE_WIDTH;
                canvas.height = TEXT_PAGE_HEIGHT;
                let context: CanvasRenderingContext2D | null;
                try {
                    context = canvas.getContext('2d');
                } catch {
                    context = null;
                }
                if (!context) {
                    canvas.width = 0;
                    canvas.height = 0;
                    this._pendingTextBitmaps.delete(bitmap);
                    continue;
                }
                this._textPages.add({ canvas, context, rows: [], entries: 0 });
                this._pixels += canvas.width * canvas.height;
                this._canvasCount++;
                slot = this._takeTextSlot(width, height, rowHeight)!;
            }
            this._pendingTextBitmaps.delete(bitmap);
            const canvas = bitmap.canvas;
            try {
                slot.page.context.clearRect(slot.x, slot.row.y, width, height);
                slot.page.context.drawImage(canvas, slot.x, slot.row.y);
            } catch {
                // Retain the original standalone raster if the platform cannot upload it.
                this._releaseTextSlot(slot);
                continue;
            }
            bitmap.canvas = slot.page.canvas;
            bitmap.slot = slot;
            this._recycleTextRaster(canvas);
        }
    }

    private _takeTextSlot(width: number, height: number, rowHeight: number): ITextSlot | undefined {
        for (const page of this._textPages) {
            let row = page.rows.find((row) => row.height === rowHeight && row.free.some((space) => space.width >= width));
            if (!row) {
                const last = page.rows[page.rows.length - 1];
                const y = last ? last.y + last.height : 0;
                if (y + rowHeight > page.canvas.height) {
                    continue;
                }
                row = { y, height: rowHeight, free: [{ x: 0, width: page.canvas.width }] };
                page.rows.push(row);
            }
            const index = row.free.findIndex((space) => space.width >= width);
            const space = row.free[index];
            const x = space.x;
            space.x += width;
            space.width -= width;
            if (!space.width) {
                row.free.splice(index, 1);
            }
            page.entries++;
            return { page, row, x, width, height };
        }
    }

    private _releaseTextSlot(slot: ITextSlot): void {
        const { page, row } = slot;
        let { x, width } = slot;
        for (let i = row.free.length - 1; i >= 0; i--) {
            const space = row.free[i];
            if (space.x + space.width === x) {
                x = space.x;
                width += space.width;
                row.free.splice(i, 1);
            } else if (x + width === space.x) {
                width += space.width;
                row.free.splice(i, 1);
            }
        }
        row.free.push({ x, width });
        if (--page.entries === 0) {
            this._discardCanvas(page.canvas);
            this._textPages.delete(page);
        }
    }

    private _recycleTextRaster(canvas: HTMLCanvasElement): void {
        if (this._textRasterPool.length < TEXT_RASTER_POOL_SIZE && canvas.width <= TEXT_PAGE_WIDTH && canvas.height <= TEXT_PAGE_HEIGHT) {
            this._textRasterPool.push(canvas);
        } else {
            this._discardCanvas(canvas);
        }
    }

    private _discardCanvas(canvas: HTMLCanvasElement): void {
        this._pixels -= canvas.width * canvas.height;
        this._canvasCount--;
        canvas.width = 0;
        canvas.height = 0;
    }

    private _trim(incoming: number, addEntry = true): void {
        const entryLimit = addEntry ? this._maxEntries : Number.POSITIVE_INFINITY;
        const incomingCanvases = incoming > 0 ? 1 : 0;
        const canvasLimit = Math.min(MAX_CANVASES, this._maxEntries);
        while (this._bitmaps.size >= entryLimit || this._pixels + incoming > MAX_PIXELS
            || this._canvasCount + incomingCanvases > canvasLimit) {
            if ((this._pixels + incoming > MAX_PIXELS || this._canvasCount + incomingCanvases > canvasLimit)
                && this._textRasterPool.length) {
                const canvas = this._textRasterPool.pop()!;
                this._discardCanvas(canvas);
                continue;
            }
            const key = this._bitmaps.keys().next().value;
            if (key === undefined) {
                break;
            }
            const bitmap = this._bitmaps.get(key)!;
            this._bitmaps.delete(key);
            this._pendingTextBitmaps.delete(bitmap);
            if (bitmap.slot) {
                this._releaseTextSlot(bitmap.slot);
            } else if (bitmap.offsetX !== undefined) {
                this._recycleTextRaster(bitmap.canvas);
            } else {
                this._discardCanvas(bitmap.canvas);
            }
        }
    }
}
