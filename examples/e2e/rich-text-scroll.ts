import type { ICellData, ITextRun } from '@univerjs/core';
import type { Documents, Spreadsheet } from '@univerjs/engine-render';
import { BooleanNumber, HorizontalAlign, LocaleType, TextDecoration, WrapStrategy } from '@univerjs/core';
import { IRenderManagerService } from '@univerjs/engine-render';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver } from '@univerjs/presets';

function richCell(text: string, runs: number, shrink: boolean): ICellData {
    const textRuns: ITextRun[] = Array.from({ length: runs }, (_, i) => ({
        st: Math.floor(i * text.length / runs),
        ed: Math.floor((i + 1) * text.length / runs),
        ts: { bl: i % 2 ? BooleanNumber.FALSE : BooleanNumber.TRUE },
    }));
    return {
        s: { ff: 'Arial', fs: 10, tb: WrapStrategy.CLIP, stf: shrink ? BooleanNumber.TRUE : BooleanNumber.FALSE },
        p: { id: crypto.randomUUID(), documentStyle: {}, body: { dataStream: `${text}\r\n`, paragraphs: [{ startIndex: text.length, paragraphId: 'p' }], textRuns } },
    };
}

const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: enUS },
    presets: [UniverSheetsCorePreset({ container: 'app' })],
});
const text = 'Rich text scroll sample';
const params = new URLSearchParams(location.search);
const denseShrink = params.has('dense-shrink');
const wave = params.has('wave');
const allDecorated = wave || params.has('all-decorated');
const decorationColor = '#7246ab';
const runs = Number(params.get('runs') ?? 1);
const cells = Array.from({ length: denseShrink ? 100 : 48 }, (_, row) => Array.from({ length: 20 }, (_, col) => {
    const cell = richCell(denseShrink ? `R${row + 1} C${col + 1} · ${wave ? '好👨‍👨‍👦ी שָׁל :) Rôj' : 'Sample text'}` : text, runs, denseShrink || col === 0);
    if (wave) Object.assign(cell.s!, { ht: HorizontalAlign.CENTER, it: BooleanNumber.TRUE });
    if (denseShrink && (allDecorated || (row % 4 === 0 && col % 2 === 0))) {
        const styles = cell.p!.body!.textRuns!;
        styles[0].ts!.ul = allDecorated
            ? { s: BooleanNumber.TRUE, c: BooleanNumber.FALSE, cl: { rgb: decorationColor } }
            : { s: BooleanNumber.TRUE };
        styles[styles.length - 1].ts!.st = { s: BooleanNumber.TRUE };
        if (wave) {
            styles[0].ts!.ul.t = TextDecoration.WAVE;
            styles[styles.length - 1].ts!.st!.t = TextDecoration.WAVE;
        }
    }
    return cell;
}));
const book = univerAPI.createWorkbook({
    id: 'scroll-test',
    sheetOrder: ['sheet'],
    sheets: { sheet: {
        id: 'sheet',
        name: 'Rich text',
        rowCount: cells.length,
        columnCount: 20,
        defaultRowHeight: 27,
        defaultColumnWidth: 112,
        cellData: cells,
        ...(denseShrink ? {
            // Isolate text repairs from platform-specific gridline repainting.
            showGridlines: BooleanNumber.FALSE,
            mergeData: [{ startRow: 5, endRow: 20, startColumn: 0, endColumn: 8 }],
        } : {}),
    } },
});
const sheet = book.getActiveSheet();
const renders = univer.__getInjector().get(IRenderManagerService);
const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

async function countFullRedraws(spreadsheet: Spreadsheet, draw: () => Promise<void>): Promise<number> {
    const original = spreadsheet.refreshCacheCanvas;
    let count = 0;
    spreadsheet.refreshCacheCanvas = function (...args) {
        count++;
        return original.apply(this, args);
    };
    try {
        await draw();
        return count;
    } finally {
        spreadsheet.refreshCacheCanvas = original;
    }
}

async function testSheet() {
    await document.fonts.ready;
    await settle();
    const render = renders.getRenderUnitById(book.getId())!;
    const spreadsheet = render.mainComponent as Spreadsheet;
    const viewport = render.scene.getMainViewport()!;
    const canvas = render.engine.getCanvas().getCanvasEle();
    while (!spreadsheet.getSkeleton()?.stylesCache.fontMatrix.getValue(0, 0)?.documentSkeleton) await settle();
    const getShrink = () => {
        const font = spreadsheet.getSkeleton()!.stylesCache.fontMatrix.getValue(0, 0);
        if (!font?.documentSkeleton) throw new Error('A1 has no prepared rich text');
        return font.shrinkScale ?? 1;
    };
    const force = async () => {
        const redraws = await countFullRedraws(spreadsheet, async () => {
            spreadsheet.makeForceDirty(true);
            await settle();
        });
        if (!redraws) throw new Error('Missing full redraw for the reference frame');
    };
    // Use the same glyphs and column on both sides of the actual font-dependent width threshold.
    async function findBoundary() {
        let lo = 48;
        let hi = 280;

        while (hi - lo > 1) {
            const width = (hi + lo) >>> 1;
            sheet.setColumnWidth(0, width);
            await force();
            if (getShrink() < 1) lo = width;
            else hi = width;
        }
        sheet.setColumnWidth(0, hi);
        await force();
        const rect = sheet.getRange('A1').getCellRect();
        const origin = canvas.getBoundingClientRect();
        return { x: origin.left + rect.right, y: origin.top + rect.top / 2, width: hi, scale: getShrink() };
    }

    async function documentPaint(scrollOffsets?: number[]) {
        const docs = spreadsheet.fontExtension.getDocuments() as Documents;
        const original = docs.render;
        let native = 0;
        let wrapped = 0;
        let nativeShrinkGlyphs = 0;
        docs.render = function (ctx, ...args) {
            const target = ctx.canvas.getContext('2d')!;
            if (ctx._context === target) native++;
            else wrapped++;
            const cell = spreadsheet.getSkeleton()!.stylesCache.fontMatrix.getValue(0, 0);
            if (!cell?.shrinkScale || cell.documentSkeleton !== this.getSkeleton()) {
                return original.call(this, ctx, ...args);
            }
            // Count glyphs painted on the sheet canvas, excluding offscreen bitmap generation.
            const fillText = target.fillText;
            target.fillText = function (...textArgs) {
                nativeShrinkGlyphs++;
                return fillText.apply(this, textArgs);
            };
            try {
                return original.call(this, ctx, ...args);
            } finally {
                target.fillText = fillText;
            }
        };
        try {
            if (!scrollOffsets) {
                await force();
            } else {
                for (const y of scrollOffsets) {
                    viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: y });
                    await settle();
                }
            }
            return { native, wrapped, nativeShrinkGlyphs };
        } finally {
            docs.render = original;
        }
    }

    async function pixels(snapshot?: ImageBitmap) {
        // Snapshot before readback so Chromium keeps the renderer's canvas on its original backend.
        const before = snapshot ?? await createImageBitmap(canvas);
        await force();
        const after = await createImageBitmap(canvas);
        const readback = document.createElement('canvas');
        readback.width = canvas.width;
        readback.height = canvas.height;
        const ctx = readback.getContext('2d', { willReadFrequently: true })!;
        function read(frame: ImageBitmap) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(frame, 0, 0);
            frame.close();
            // Keep the worksheet and headers, excluding the animated scrollbars.
            const bar = Math.ceil((viewport.getScrollBar()?.totalSize ?? 0) * devicePixelRatio);
            return ctx.getImageData(0, 0, canvas.width - bar, canvas.height - bar).data;
        }
        const a = read(before);
        const b = read(after);
        let count = 0;
        let maxDelta = 0;
        for (let i = 0; i < a.length; i += 4) {
            let delta = 0;
            for (let k = 0; k < 4; k++) delta = Math.max(delta, Math.abs(a[i + k] - b[i + k]));
            if (delta) count++;
            maxDelta = Math.max(maxDelta, delta);
        }
        return { count, maxDelta };
    }

    return {
        findBoundary,
        documentPaint,
        async reusedDecorations(zoom: number) {
            const proto = CanvasRenderingContext2D.prototype;
            const clear = proto.clearRect;
            const blit = proto.drawImage;
            const copied = new WeakSet<HTMLCanvasElement>();
            let reused = 0;
            proto.clearRect = function (...rect) {
                copied.delete(this.canvas);
                return clear.apply(this, rect);
            };
            proto.drawImage = function (source: CanvasImageSource, ...coords: number[]) {
                // Observe consecutive copies of one underline bitmap without an intervening repaint.
                if (source instanceof HTMLCanvasElement && source.width <= 128 && source.height <= 16
                    && source.getContext('2d')?.strokeStyle === decorationColor) {
                    if (copied.has(source)) reused++;
                    copied.add(source);
                }
                return Reflect.apply(blit, this, [source, ...coords]);
            };
            try {
                sheet.zoom(zoom);
                await settle();
                await force();
                return reused;
            } finally {
                proto.clearRect = clear;
                proto.drawImage = blit;
            }
        },
        scrollShrunkCells: async () => {
            await force();
            let outboundY = 0;
            let outboundFrame: ImageBitmap | undefined;
            const redraws = await countFullRedraws(spreadsheet, async () => {
                for (let i = 1; i <= 24; i++) {
                    viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: Math.min(i, 24 - i) * 60 });
                    await settle();
                    if (i === 12) {
                        outboundY = viewport.viewportScrollY;
                        outboundFrame = await createImageBitmap(canvas);
                    }
                }
            });
            const returnY = viewport.viewportScrollY;
            if (!outboundFrame) throw new Error('Missing outbound scroll frame');
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: outboundY });
            await settle();
            const outboundPixels = await pixels(outboundFrame);
            viewport.scrollToViewportPos({ viewportScrollX: 0, viewportScrollY: 0 });
            await settle();
            let shrunk = 0;
            spreadsheet.getSkeleton()!.stylesCache.fontMatrix.forValue((_row, _col, font) => {
                if (font.shrinkScale) shrunk++;
            });
            return { redraws, shrunk, outboundY, returnY, outboundPixels };
        },
        pixels,
        width: () => sheet.getColumnWidth(0),
        scale: getShrink,
        runCount: () => sheet.getSheet().getCellRaw(0, 0)?.p?.body?.textRuns?.length,
        edit: async (value = 'Edited rich text sample') => {
            sheet.getRange('B2').setValueForCell(richCell(value, runs, false));
            await settle();
            return sheet.getSheet().getCellRaw(1, 1)?.p?.body?.dataStream;
        },
        scroll: async (x: number, y: number) => {
            viewport.scrollToViewportPos({ viewportScrollX: x, viewportScrollY: y });
            await settle();
            return [viewport.viewportScrollX, viewport.viewportScrollY];
        },
        zoom: async (value: number) => {
            sheet.zoom(value);
            await settle();
            return sheet.getSheet().getZoomRatio();
        },
    };
}

declare global {
    interface Window {
        scrollTest: Awaited<ReturnType<typeof testSheet>>;
    }
}

testSheet().then((test) => {
    window.scrollTest = test;
});
