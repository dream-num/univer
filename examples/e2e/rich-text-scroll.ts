import type { ICellData, ITextRun } from '@univerjs/core';
import type { Documents, Spreadsheet } from '@univerjs/engine-render';
import { BooleanNumber, LocaleType, WrapStrategy } from '@univerjs/core';
import { IRenderManagerService } from '@univerjs/engine-render';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver } from '@univerjs/presets';
import '../src/sheets/global.css';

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
const runs = Number(new URLSearchParams(location.search).get('runs') ?? 1);
const cells = Array.from({ length: 48 }, () => Array.from({ length: 20 }, (_, col) => richCell(text, runs, col === 0)));
const book = univerAPI.createWorkbook({
    id: 'scroll-test',
    sheetOrder: ['sheet'],
    sheets: { sheet: { id: 'sheet', name: 'Rich text', rowCount: cells.length, columnCount: 20, defaultRowHeight: 27, defaultColumnWidth: 112, cellData: cells } },
});
const sheet = book.getActiveSheet();
const renders = univer.__getInjector().get(IRenderManagerService);
const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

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
        const original = spreadsheet.refreshCacheCanvas;
        let redraws = 0;
        spreadsheet.refreshCacheCanvas = function (...args) {
            redraws++;
            return original.apply(this, args);
        };
        try {
            spreadsheet.makeForceDirty(true);
            await settle();
            if (!redraws) throw new Error('Missing full redraw for the reference frame');
        } finally {
            spreadsheet.refreshCacheCanvas = original;
        }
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

    async function fullPaint() {
        const docs = spreadsheet.fontExtension.getDocuments() as Documents;
        const original = docs.render;
        let native = 0;
        let wrapped = 0;
        docs.render = function (ctx, ...args) {
            if (ctx._context === ctx.canvas.getContext('2d')) native++;
            else wrapped++;
            return original.call(this, ctx, ...args);
        };
        try {
            await force();
            return { native, wrapped };
        } finally {
            docs.render = original;
        }
    }

    async function pixels() {
        // Snapshot before readback so Chromium keeps the renderer's canvas on its original backend.
        const before = await createImageBitmap(canvas);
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
        fullPaint,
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
