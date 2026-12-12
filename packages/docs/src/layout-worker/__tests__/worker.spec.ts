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

import {
    createDocumentModelWithStyle,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    Injector,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    PresetListType,
    SpacingRule,
} from '@univerjs/core';
import { getDocsCustomBlockRenderViewport } from '@univerjs/engine-render';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDocLayoutStepResult } from '../protocol';
import { DocLayoutSessionStatus } from '../protocol';
import { DocsLayoutWorkerRuntime } from '../worker';

const MOUNT = { unitId: 'scheduling', mountId: 'view', mountEpoch: 1, viewportEpoch: 1 };
const VIEWPORT = { startPageIndex: 0, endPageIndex: 4 };
const LIMITS = { maxMaterializedPages: 4, maxPlaceholderPages: 64 };

async function openDocument(options: { numberedHeader?: boolean; inlineBlock?: boolean } = {}) {
    const injector = new Injector();
    const runtime = injector.createInstance(DocsLayoutWorkerRuntime);
    const content = Array.from({ length: 135 }, (_, index) => `Paragraph ${index}: text for pagination.\r`).join('');
    const model = createDocumentModelWithStyle(content, {});
    model.updateDocumentStyle({
        documentFlavor: DocumentFlavor.TRADITIONAL,
        pageSize: { width: 240, height: 100 },
        marginTop: 8,
        marginBottom: 8,
    });
    const snapshot = structuredClone(model.getSnapshot());
    snapshot.id = MOUNT.unitId;
    snapshot.body!.sectionBreaks![0].sectionId = 'scheduling-section';
    snapshot.body!.paragraphs = [...snapshot.body!.dataStream.matchAll(/\r/g)].map((match, index) => ({
        startIndex: match.index!,
        paragraphId: String(index),
        paragraphStyle: { spacingRule: SpacingRule.EXACT, lineSpacing: 42 },
    }));
    if (options.inlineBlock) {
        snapshot.body!.dataStream = DataStreamTreeTokenType.CUSTOM_BLOCK + snapshot.body!.dataStream.slice(1);
        snapshot.body!.customBlocks = [{ startIndex: 0, blockId: 'embed' }];
        snapshot.drawings = {
            embed: {
                drawingId: 'embed',
                drawingType: DrawingTypeEnum.DRAWING_BLOCK,
                unitId: snapshot.id,
                subUnitId: snapshot.id,
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: {
                    angle: 0,
                    positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 0 },
                    size: { width: 10, height: 10 },
                },
            },
        };
    }
    if (options.numberedHeader) {
        snapshot.documentStyle.defaultHeaderId = 'header';
        snapshot.headers = {
            header: {
                headerId: 'header',
                body: {
                    dataStream: '\u001F9\u001E\r\n',
                    paragraphs: [{
                        paragraphId: 'numbered',
                        startIndex: 3,
                        bullet: { listType: PresetListType.ORDER_LIST, listId: 'list', nestingLevel: 0 },
                    }],
                    customRanges: [{
                        rangeType: CustomRangeType.FIELD,
                        rangeId: 'count',
                        startIndex: 0,
                        endIndex: 2,
                        properties: { fieldType: 'NUMPAGES' },
                    }],
                },
            },
        };
    }
    model.dispose();
    onTestFinished(() => {
        runtime.dispose();
        injector.dispose();
    });
    const createSession = (sessionEpoch: number) => runtime.createSession({
        unitId: MOUNT.unitId,
        sessionEpoch,
        snapshot: structuredClone(snapshot),
        modelRevision: 0,
        locale: LocaleType.EN_US,
        localeData: {},
        direction: 'ltr',
    });
    await createSession(1);
    const start = (mount = MOUNT, width?: number) => runtime.startLayout({
        ...mount,
        customBlockViewports: width == null ? undefined : { embed: { width, height: 15 } },
        baseRevision: 0,
        modelRevision: 0,
        metricsRevision: 0,
        reason: 'initial',
        budgetMs: 32,
        materializedPageRange: VIEWPORT,
        mutations: [],
    });
    const result = await start();
    if (result.status !== DocLayoutSessionStatus.ACCEPTED) {
        throw new Error('Expected the layout Worker to accept a synchronized document.');
    }
    return { runtime, firstStep: result.step, start, createSession };
}

describe('DocsLayoutWorkerRuntime paginated scheduling', () => {
    beforeEach(() => {
        vi.stubGlobal('document', undefined);
        vi.stubGlobal('OffscreenCanvas', class {
            getContext() {
                return {
                    measureText: (text: string) => ({
                        width: text.length * 5,
                        actualBoundingBoxAscent: 10,
                        actualBoundingBoxDescent: 3,
                        fontBoundingBoxAscent: 10,
                        fontBoundingBoxDescent: 3,
                    }),
                };
            }
        });
        let time = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => ++time);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('reduces Worker round trips without gaps or changes to canonical page geometry', async () => {
        const run = async (batch: boolean) => {
            const { runtime, firstStep } = await openDocument();
            const count = { steps: 0, largestPublication: 0 };
            const pageIndexes: number[] = [];
            let result = firstStep;
            while (true) {
                if (result.publication?.kind === 'page') {
                    count.largestPublication = Math.max(count.largestPublication, result.publication.pages.length);
                    const materialized = result.publication.pages.filter(({ page }) => !page.isMaterializationPlaceholder);
                    expect(materialized.length).toBeLessThanOrEqual(LIMITS.maxMaterializedPages);
                    expect(result.publication.pages.length).toBeLessThanOrEqual(LIMITS.maxPlaceholderPages);
                    pageIndexes.push(...result.publication.pages.map(({ pageIndex }) => pageIndex));
                }
                if (result.progress.complete) {
                    break;
                }
                expect(++count.steps).toBeLessThan(400);
                result = await runtime.stepLayout({
                    ...MOUNT,
                    generation: result.progress.generation,
                    budgetMs: 128,
                    materializedPageRange: VIEWPORT,
                    ...(batch ? { publicationLimits: LIMITS } : {}),
                });
            }
            expect(pageIndexes).toEqual(Array.from({ length: result.progress.pageCount }, (_, index) => index));
            const pages = [];
            for (const pageIndex of pageIndexes) {
                const { page } = await runtime.getLayoutPage({ ...MOUNT, pageIndex });
                expect(page?.page.isMaterializationPlaceholder).toBeFalsy();
                pages.push(page);
            }
            return { ...count, geometry: createHash('sha256').update(JSON.stringify(pages)).digest('hex') };
        };

        const baseline = await run(false);
        const batched = await run(true);
        expect(batched.steps).toBeLessThan(baseline.steps);
        expect(batched.largestPublication).toBeGreaterThan(baseline.largestPublication);
        expect(batched.geometry).toBe(baseline.geometry);
    });

    it('keeps computing provisional page counts until a field retry can publish or its budget expires', async () => {
        const { runtime, firstStep } = await openDocument({ numberedHeader: true });
        const request = {
            ...MOUNT,
            generation: firstStep.progress.generation,
            materializedPageRange: VIEWPORT,
            publicationLimits: LIMITS,
            budgetMs: 10_000,
        };
        let result = firstStep;
        const pages: number[] = [];
        for (let i = 0; i < 200 && !result.progress.complete; i++) {
            const revision = result.progress.paginationRevision;
            const started = performance.now();
            result = await runtime.stepLayout(request);
            expect(result.progress.cancelled).toBe(false);
            if (revision !== result.progress.paginationRevision) {
                pages.length = 0;
            } else if (!result.publication && revision) {
                expect(performance.now() - started).toBeGreaterThanOrEqual(request.budgetMs);
            }
            if (result.publication?.kind === 'page') {
                pages.push(...result.publication.pages.map(({ pageIndex }) => pageIndex));
            }
        }
        expect(result.progress.complete).toBe(true);
        expect(result.progress.paginationRevision).toBeGreaterThan(0);
        expect(pages).toEqual(Array.from({ length: result.progress.pageCount }, (_, index) => index));
    });

    it.each(['replace session', 'replace mount', 'dispose session'])('discards a pending slice on %s', async (change) => {
        const { runtime, firstStep, start, createSession } = await openDocument();
        const pending = runtime.stepLayout({
            ...MOUNT,
            generation: firstStep.progress.generation,
            budgetMs: 128,
            materializedPageRange: VIEWPORT,
            publicationLimits: LIMITS,
        });
        if (change === 'dispose session') {
            await runtime.disposeSession({ unitId: MOUNT.unitId, sessionEpoch: 1 });
            expect(await start()).toEqual({ status: DocLayoutSessionStatus.NOT_FOUND });
        } else {
            if (change === 'replace session') {
                await createSession(2);
            }
            const next = await start(change === 'replace mount' ? { ...MOUNT, mountEpoch: 2 } : MOUNT);
            expect(next).toMatchObject({
                status: DocLayoutSessionStatus.ACCEPTED,
                step: { progress: { cancelled: false } },
            });
        }
        expect(await pending).toMatchObject({
            publication: null,
            progress: { cancelled: true, didPublish: false },
        });
    });

    it('isolates inline block geometry between mounts and releases the viewport while yielding', async () => {
        const { runtime, start } = await openDocument({ inlineBlock: true });
        const views = [
            { mount: MOUNT, width: 30 },
            { mount: { ...MOUNT, mountId: 'second' }, width: 60 },
        ];
        const pending = views.map(({ mount, width }) => start(mount, width));
        expect(getDocsCustomBlockRenderViewport(MOUNT.unitId, 'embed', { fallbackWidth: 10, fallbackHeight: 10 })).toBeNull();
        const results = await Promise.all(pending);
        for (const [index, { mount, width }] of views.entries()) {
            const result = results[index];
            if (result.status !== DocLayoutSessionStatus.ACCEPTED) {
                throw new Error('Expected both document mounts to start.');
            }
            let step = result.step;
            for (let i = 0; i < 10 && !step.progress.publishedPageCount; i++) {
                step = await runtime.stepLayout({ ...mount, generation: step.progress.generation, budgetMs: 32 });
            }
            const { page } = await runtime.getLayoutPage({ ...mount, pageIndex: 0 });
            const drawing = page?.page.skeDrawings.find(([id]) => id === 'embed')?.[1];
            expect(drawing?.width).toBe(width);
        }
    });

    it('keeps computed pages private until publication and discards a superseded batch', async () => {
        const { runtime, firstStep, start } = await openDocument();
        const generation = firstStep.progress.generation;
        const request = { ...MOUNT, generation, budgetMs: 128, materializedPageRange: VIEWPORT };
        let last: IDocLayoutStepResult = firstStep;
        while (last.progress.publishedPageCount < 5) {
            last = await runtime.stepLayout(request);
            expect(last.progress.cancelled || last.progress.complete).toBe(false);
        }
        const nextIndex = last.progress.publishedPageCount;
        const pending = runtime.stepLayout({ ...request, publicationLimits: LIMITS });
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: nextIndex - 1 })).page?.pageIndex).toBe(nextIndex - 1);
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: nextIndex })).page).toBeNull();
        await runtime.cancelLayout({ ...MOUNT, generation });
        const next = start();
        const discarded = await pending;
        expect(discarded.progress.cancelled).toBe(true);
        expect(discarded.publication).toBeNull();
        const restarted = await next;
        expect(restarted.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        if (restarted.status === DocLayoutSessionStatus.ACCEPTED) {
            expect(restarted.step.progress.generation).not.toBe(generation);
            expect(restarted.step.progress.cancelled).toBe(false);
        }
    });
});
