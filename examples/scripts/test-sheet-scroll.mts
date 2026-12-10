import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({
    root: fileURLToPath(new URL('../e2e', import.meta.url)),
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
});
try {
    await server.listen();
    const browser = await chromium.launch({ channel: 'chrome' });
    try {
        for (const runs of [1, 6]) {
            const page = await browser.newPage({ viewport: { width: 1370, height: 840 }, deviceScaleFactor: 1.6 });
            const errors: string[] = [];
            page.on('pageerror', (error) => errors.push(error.message));
            await page.goto(`${server.resolvedUrls!.local[0]}?runs=${runs}`);
            await page.waitForFunction(() => window.scrollTest, undefined, { timeout: 60_000 });
            assert.equal(await page.evaluate(() => window.scrollTest.runCount()), runs);
            const boundary = await page.evaluate(() => window.scrollTest.findBoundary());
            assert.equal(boundary.scale, 1, JSON.stringify(boundary));
            await page.mouse.move(boundary.x, boundary.y);
            await page.mouse.down();
            await page.mouse.move(boundary.x - 12, boundary.y, { steps: 3 });
            await page.mouse.move(boundary.x - 1, boundary.y, { steps: 2 });
            await page.mouse.up();
            await page.waitForFunction((width) => window.scrollTest.width() < width && window.scrollTest.scale() < 1, boundary.width);
            const checkPixels = async () => {
                const { count, maxDelta } = await page.evaluate(() => window.scrollTest.pixels());
                assert.ok(count <= 1 && maxDelta <= 5, `${count} different pixels, maximum channel delta ${maxDelta}`);
            };
            await checkPixels();
            assert.equal(await page.evaluate(() => window.scrollTest.edit()), 'Edited rich text sample\r\n');
            await checkPixels();
            const paint = await page.evaluate(() => window.scrollTest.documentPaint());
            assert.ok(paint.native > 0);
            assert.equal(paint.wrapped, 0, 'Unit-zoom full paints must bypass the glyph cache');
            for (const zoom of [1, 0.75, 0.8, 0.9, 1.1, 1.25]) {
                assert.equal(await page.evaluate((z) => window.scrollTest.zoom(z), zoom), zoom);
                const full = await page.evaluate(() => window.scrollTest.documentPaint());
                assert.ok(full.nativeShrinkGlyphs > 0, `Shrink-to-fit text bypassed native glyph painting at zoom ${zoom}`);
                for (const [x, y] of [[0, 97], [43, 0], [87, 153], [0, 0]]) {
                    const actual = await page.evaluate(([x, y]) => window.scrollTest.scroll(x, y), [x, y]);
                    assert.deepEqual(actual, [x, y]);
                    await checkPixels();
                }
            }
            assert.deepEqual(errors, []);
            await page.close();
        }
        for (const dpr of [1.6, 2]) {
            const page = await browser.newPage({ viewport: { width: 1370, height: 840 }, deviceScaleFactor: dpr });
            await page.goto(`${server.resolvedUrls!.local[0]}?dense-shrink&runs=2`);
            await page.waitForFunction(() => window.scrollTest, undefined, { timeout: 60_000 });
            assert.equal(await page.evaluate(() => window.scrollTest.zoom(0.9)), 0.9);
            const { redraws, shrunk } = await page.evaluate(() => window.scrollTest.scrollShrunkCells());
            assert.ok(shrunk > 100, `Only ${shrunk} cells actually shrank`);
            assert.equal(redraws, 0, 'Scrolled ordinary shrink-to-fit cells should repair the exposed strip');
            for (const zoom of [0.75, 1]) {
                assert.equal(await page.evaluate((z) => window.scrollTest.zoom(z), zoom), zoom);
                for (const x of [43, 87, 0]) {
                    assert.deepEqual(await page.evaluate((x) => window.scrollTest.scroll(x, 0), x), [x, 0]);
                    const pixels = await page.evaluate(() => window.scrollTest.pixels());
                    // Decorated native text can round a few antialiased components by one level.
                    const roundingOnly = pixels.count <= 4 && pixels.maxDelta <= 1;
                    const isolatedPixel = pixels.count <= 1 && pixels.maxDelta <= 5;
                    assert.ok(roundingOnly || isolatedPixel, JSON.stringify({ dpr, zoom, x, ...pixels }));
                }
            }
            await page.close();
        }
        for (const dpr of [1.25, 1.6]) {
            const page = await browser.newPage({ viewport: { width: 1370, height: 840 }, deviceScaleFactor: dpr });
            await page.goto(`${server.resolvedUrls!.local[0]}?dense-shrink&all-decorated&runs=2`);
            await page.waitForFunction(() => window.scrollTest, undefined, { timeout: 60_000 });
            if (dpr === 1.25) {
                const reused = await page.evaluate(() => window.scrollTest.reusedDecorations(1.25));
                assert.ok(reused > 0, 'Repeated underlines should reuse their painted pixels');
                assert.deepEqual(await page.evaluate(() => window.scrollTest.scroll(43, 97)), [43, 97]);
            } else {
                const paint = await page.evaluate(() => window.scrollTest.documentPaint([60, 120, 180, 120, 60, 0]));
                assert.ok(paint.native > 0);
                assert.equal(paint.wrapped, 0, 'Unit-zoom document text should scroll on the native sheet canvas');
            }
            const pixels = await page.evaluate(() => window.scrollTest.pixels());
            assert.ok(pixels.count <= 4 && pixels.maxDelta <= 1, JSON.stringify({ dpr, ...pixels }));
            await page.close();
        }
    } finally {
        await browser.close();
    }
} finally {
    await server.close();
}
