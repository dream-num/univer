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
    BooleanNumber,
    createDocumentModelWithStyle,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentDataModel,
    DocumentFlavor,
    DrawingTypeEnum,
    Injector,
    JSONX,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    PresetListType,
    SpacingRule,
    TextX,
    TextXActionType,
} from '@univerjs/core';
import {
    DocumentSkeleton,
    DocumentViewModel,
    getDocsCustomBlockRenderViewport,
    registerDocumentReferenceLayoutResolver,
} from '@univerjs/engine-render';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDocLayoutStepResult } from '../../common/doc-layout-executor';
import { DocLayoutSessionStatus } from '../../common/doc-layout-executor';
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

async function createWorkerSession(options: {
    pageCount: number;
    flavor?: DocumentFlavor;
    prefix?: string;
    sectionId?: string;
}) {
    const flavor = options.flavor ?? DocumentFlavor.TRADITIONAL;
    const prefix = options.prefix ?? 'Page ';
    const injector = new Injector();
    const runtime = injector.createInstance(DocsLayoutWorkerRuntime);
    const content = Array.from({ length: options.pageCount }, (_, i) => `${prefix}${i}`).join('\r');
    const model = createDocumentModelWithStyle(content, {});
    model.updateDocumentStyle({
        documentFlavor: flavor,
        autoHyphenation: BooleanNumber.FALSE,
        pageSize: flavor === DocumentFlavor.MODERN ? { width: 594, height: 840 } : { width: 240, height: 180 },
        marginTop: flavor === DocumentFlavor.MODERN ? 20 : 8,
        marginBottom: flavor === DocumentFlavor.MODERN ? 20 : 8,
    });
    const snapshot = structuredClone(model.getSnapshot());
    snapshot.id = MOUNT.unitId;
    if (options.sectionId != null && snapshot.body?.sectionBreaks?.[0]) {
        snapshot.body.sectionBreaks[0].sectionId = options.sectionId;
    }
    if (flavor === DocumentFlavor.TRADITIONAL) {
        snapshot.body!.paragraphs = Array.from({ length: options.pageCount }, (_, i) => {
            const label = `${prefix}${i}`;
            return {
                startIndex: content.indexOf(label) + label.length,
                paragraphId: `p-${i}`,
                paragraphStyle: i > 0 ? { pageBreakBefore: BooleanNumber.TRUE } : {},
            };
        });
    }
    model.dispose();
    onTestFinished(() => {
        runtime.dispose();
        injector.dispose();
    });
    await runtime.createSession({
        unitId: MOUNT.unitId,
        sessionEpoch: 1,
        snapshot,
        modelRevision: 0,
        locale: LocaleType.EN_US,
        localeData: {},
        direction: 'ltr',
    });
    return { runtime, content };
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

    it.each([
        { field: 'maxMaterializedPages', invalidLimits: { maxMaterializedPages: 0, maxPlaceholderPages: 64 } },
        { field: 'maxPlaceholderPages', invalidLimits: { maxMaterializedPages: 4, maxPlaceholderPages: 0 } },
    ])('rejects $field=0 in Worker batching before advancing the final page and allows retrying', async ({ field, invalidLimits }) => {
        const run = async (withInvalidAttempt: boolean) => {
            const { runtime } = await createWorkerSession({ pageCount: 3, sectionId: 'three-page-section' });
            const visible = { startPageIndex: 0, endPageIndex: 2 };
            const started = await runtime.startLayout({
                ...MOUNT,
                baseRevision: 0,
                modelRevision: 0,
                metricsRevision: 0,
                reason: 'initial',
                budgetMs: 128,
                materializedPageRange: visible,
                mutations: [],
            });
            if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
                throw new Error('Expected Worker to accept three-page document.');
            }
            const generation = started.step.progress.generation;
            expect(started.step.progress).toMatchObject({ publishedPageCount: 2, complete: false, anchorReady: true });

            if (withInvalidAttempt) {
                await expect(runtime.stepLayout({
                    ...MOUNT,
                    generation,
                    budgetMs: 128,
                    materializedPageRange: visible,
                    publicationLimits: invalidLimits,
                })).rejects.toThrowError(new RegExp(field));
            }

            const finalStep = await runtime.stepLayout({
                ...MOUNT,
                generation,
                budgetMs: 128,
                materializedPageRange: visible,
                publicationLimits: LIMITS,
            });
            expect(finalStep.progress).toMatchObject({
                cancelled: false,
                complete: true,
                publishedPageCount: 3,
            });
            expect(finalStep.publication).toMatchObject({
                kind: 'page',
                pages: [{ pageIndex: 2 }],
            });
            return finalStep.publication;
        };

        const control = await run(false);
        const retried = await run(true);
        expect(retried).toEqual(control);
    });

    it.each([true, false])('clears complete and didPublishAnchor when cancelling the final slice during yield (batched: %s)', async (batched) => {
        const { runtime } = await createWorkerSession({ pageCount: 3 });
        const visible = { startPageIndex: 0, endPageIndex: 2 };
        const started = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            reason: 'initial',
            budgetMs: 128,
            materializedPageRange: visible,
            mutations: [],
        });
        if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept three-page document.');
        }
        const generation = started.step.progress.generation;
        expect(started.step.progress).toMatchObject({ publishedPageCount: 2, complete: false });

        const pendingFinal = runtime.stepLayout({
            ...MOUNT,
            generation,
            budgetMs: 128,
            materializedPageRange: visible,
            ...(batched ? { publicationLimits: LIMITS } : {}),
        });
        await runtime.cancelLayout({ ...MOUNT, generation });
        const result = await pendingFinal;
        expect(result.publication).toBeNull();
        expect(result.progress).toMatchObject({
            cancelled: true,
            complete: false,
            didPublish: false,
            didPublishAnchor: false,
        });
    });

    it('bounds distant edit anchor packets to explicit limits through DocsLayoutWorkerRuntime', async () => {
        const pageCount = 96;
        const { runtime, content } = await createWorkerSession({ pageCount });
        const anchorPageIndex = 80;
        const priorityAnchor = content.indexOf(`Page ${anchorPageIndex}`);
        const visible = { startPageIndex: 76, endPageIndex: 80 };
        const started = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            reason: 'edit',
            anchor: 0,
            priorityAnchor,
            budgetMs: 0,
            materializedPageRange: visible,
            mutations: [],
        });
        if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept 96-page edit.');
        }

        const delivered: number[] = [];
        let anchorBatchCount = 0;
        let current = started.step;
        for (let iter = 0; iter < 100; iter++) {
            if (current.publication?.kind === 'page') {
                const batch = current.publication.pages;
                const materialized = batch.filter(({ page }) => !page.isMaterializationPlaceholder);
                expect(batch.length).toBeLessThanOrEqual(LIMITS.maxPlaceholderPages);
                expect(materialized.length).toBeLessThanOrEqual(LIMITS.maxMaterializedPages);
                delivered.push(...batch.map(({ pageIndex }) => pageIndex));

                if (current.progress.didPublishAnchor) {
                    anchorBatchCount++;
                    const anchorPage = batch.find(({ pageIndex }) => pageIndex === anchorPageIndex);
                    expect(anchorPage).toBeDefined();
                    expect(anchorPage?.page.isMaterializationPlaceholder).toBeFalsy();
                    expect(current.progress.anchorReady).toBe(true);
                }
            }
            if (current.progress.complete) {
                break;
            }
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 128,
                materializedPageRange: visible,
                publicationLimits: LIMITS,
            });
        }

        expect(current.progress.complete).toBe(true);
        expect(anchorBatchCount).toBe(1);
        expect(delivered).toEqual(Array.from({ length: pageCount }, (_, index) => index));
    });

    it('reports didPublishAnchor only on the first anchor packet for Modern continuous edits', async () => {
        const { runtime } = await createWorkerSession({
            pageCount: 400,
            flavor: DocumentFlavor.MODERN,
            prefix: 'Modern paragraph ',
        });
        const started = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            reason: 'edit',
            anchor: 0,
            priorityAnchor: 1,
            budgetMs: 32,
            mutations: [],
        });
        if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept Modern continuous edit.');
        }

        const packets: IDocLayoutStepResult[] = [];
        let current = started.step;
        if (current.publication != null) {
            packets.push(current);
        }
        for (let iter = 0; iter < 200 && !current.progress.complete; iter++) {
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 128,
            });
            if (current.publication != null) {
                packets.push(current);
            } else {
                expect(current.progress.didPublish).toBe(false);
                expect(current.progress.didPublishAnchor).toBe(false);
            }
        }

        expect(current.progress.complete).toBe(true);
        expect(packets.length).toBeGreaterThan(1);
        expect(packets[0].progress.didPublishAnchor).toBe(true);
        expect(packets.slice(1).every((packet) => !packet.progress.didPublishAnchor)).toBe(true);
    });

    it('keeps previously delivered placeholder and anchor pages queryable via getLayoutPage during prefix reconciliation', async () => {
        const pageCount = 96;
        const { runtime, content } = await createWorkerSession({ pageCount });
        const anchorPageIndex = 80;
        const placeholderPageIndex = 70;
        const unshippedPageIndex = 81;
        const priorityAnchor = content.indexOf(`Page ${anchorPageIndex}`);
        const visible = { startPageIndex: 76, endPageIndex: 80 };
        const started = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            supportsAppliedLayoutVersion: true,
            reason: 'edit',
            anchor: 0,
            priorityAnchor,
            budgetMs: 0,
            materializedPageRange: visible,
            mutations: [],
        });
        if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept 96-page edit.');
        }

        let current = started.step;
        for (let iter = 0; iter < 200 && !current.progress.didPublishAnchor; iter++) {
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 32,
                materializedPageRange: visible,
            });
        }
        expect(current.progress.didPublishAnchor).toBe(true);
        expect(current.progress.complete).toBe(false);

        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: placeholderPageIndex })).page?.pageIndex).toBe(placeholderPageIndex);
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: anchorPageIndex })).page?.pageIndex).toBe(anchorPageIndex);
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: unshippedPageIndex })).page).toBeNull();

        let observedReplayBeforePlaceholder = false;
        for (let iter = 0; iter < 100 && !current.progress.complete; iter++) {
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 128,
                materializedPageRange: visible,
                publicationLimits: LIMITS,
            });
            if (current.publication?.kind === 'page' && !current.progress.complete) {
                const batchPages = current.publication.pages;
                const lastIndex = batchPages[batchPages.length - 1]?.pageIndex ?? -1;
                if (lastIndex < placeholderPageIndex) {
                    observedReplayBeforePlaceholder = true;
                }
                expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: placeholderPageIndex })).page?.pageIndex).toBe(placeholderPageIndex);
                expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: anchorPageIndex })).page?.pageIndex).toBe(anchorPageIndex);
                if (lastIndex < unshippedPageIndex) {
                    expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: unshippedPageIndex })).page).toBeNull();
                }
            }
        }
        expect(current.progress.complete).toBe(true);
        expect(observedReplayBeforePlaceholder).toBe(true);
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: unshippedPageIndex })).page?.pageIndex).toBe(unshippedPageIndex);
    });

    it('advances reference-backed layouts across multiple slices within startLayout budget', async () => {
        const pageCount = 60;
        const pageTexts = Array.from({ length: pageCount }, (_, index) => (index === 0 ? 'Page \u001F1\u001E' : `Page ${index}`));
        const content = pageTexts.join('\r');
        const model = createDocumentModelWithStyle(content, {});
        model.updateDocumentStyle({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 240, height: 100 },
            marginTop: 8,
            marginBottom: 8,
            autoHyphenation: BooleanNumber.FALSE,
        });
        const snapshot = structuredClone(model.getSnapshot());
        snapshot.id = MOUNT.unitId;
        snapshot.body!.sectionBreaks![0].sectionId = 'reference-start-section';
        let cursor = 0;
        snapshot.body!.paragraphs = pageTexts.map((label, index) => {
            const startIndex = cursor + label.length;
            cursor = startIndex + 1;
            return {
                startIndex,
                paragraphId: `ref-p-${index}`,
                ...(index > 0 ? { paragraphStyle: { pageBreakBefore: BooleanNumber.TRUE } } : {}),
            };
        });
        snapshot.body!.customRanges = [{
            rangeType: CustomRangeType.FIELD,
            rangeId: 'page-field',
            startIndex: 5,
            endIndex: 7,
            properties: { fieldType: 'PAGE' },
        }];
        model.dispose();

        const injector = new Injector();
        const runtime = injector.createInstance(DocsLayoutWorkerRuntime, undefined, () => ({
            id: 'test-reference-layout',
            registerBody: (dataModel) => registerDocumentReferenceLayoutResolver(dataModel, {
                hasReferences: () => true,
                project: (document) => document.body!.dataStream.includes('\u001F1\u001E')
                    ? {
                        ...document,
                        body: {
                            ...document.body!,
                            dataStream: document.body!.dataStream.replace('\u001F1\u001E', '\u001F1\u001E'),
                        },
                    }
                    : undefined,
            }),
            registerHeaderFooter: () => ({ dispose() {} }),
        }));
        onTestFinished(() => {
            runtime.dispose();
            injector.dispose();
        });

        await runtime.initialize();
        await runtime.createSession({
            unitId: MOUNT.unitId,
            sessionEpoch: 1,
            snapshot,
            modelRevision: 0,
            locale: LocaleType.EN_US,
            localeData: {},
            direction: 'ltr',
        });

        const started = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            referenceStories: { body: true, headerFooter: false },
            reason: 'edit',
            anchor: 0,
            priorityAnchor: content.indexOf('Page 40'),
            budgetMs: 5_000,
            materializedPageRange: VIEWPORT,
            mutations: [],
        });
        if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept reference layout.');
        }

        // Must continue past a single 8-block interrupt slice within budgetMs (matching dev).
        expect(started.step.progress.processedBlockCount).toBeGreaterThan(8);
        expect(started.step.publication).not.toBeNull();

        let current = started.step;
        for (let iter = 0; iter < 100 && !current.progress.complete; iter++) {
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 128,
                materializedPageRange: VIEWPORT,
            });
        }
        expect(current.progress.complete).toBe(true);
        expect(current.progress.pageCount).toBe(pageCount);
        expect((await runtime.getLayoutPage({ ...MOUNT, pageIndex: pageCount - 1 })).page?.pageIndex).toBe(pageCount - 1);
    });

    it('delivers missing prefix pages to Main when a second Worker edit interrupts a bounded anchor batch', async () => {
        const pageCount = 96;
        const { runtime, content } = await createWorkerSession({ pageCount });
        const mainInjector = new Injector([[LocaleService]]);
        const localeService = mainInjector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');

        const baseModel = createDocumentModelWithStyle(content, {});
        baseModel.updateDocumentStyle({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            autoHyphenation: BooleanNumber.FALSE,
            pageSize: { width: 240, height: 180 },
            marginTop: 8,
            marginBottom: 8,
        });
        const baseSnap = structuredClone(baseModel.getSnapshot());
        baseSnap.id = MOUNT.unitId;
        baseSnap.body!.paragraphs = Array.from({ length: pageCount }, (_, i) => {
            const label = `Page ${i}`;
            return {
                startIndex: content.indexOf(label) + label.length,
                paragraphId: `p-${i}`,
                paragraphStyle: i > 0 ? { pageBreakBefore: BooleanNumber.TRUE } : {},
            };
        });
        baseModel.dispose();

        const mainModel = new DocumentDataModel(baseSnap);
        const mainSkeleton = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
        onTestFinished(() => {
            mainSkeleton.dispose();
            mainModel.dispose();
            mainInjector.dispose();
        });

        const buildInsertActions = (index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            return JSONX.getInstance().editOp(textX.serialize(), ['body']);
        };

        const viewport = { startPageIndex: 76, endPageIndex: 80 };
        const p80 = mainModel.getBody()!.dataStream.indexOf('Page 80');
        const edit1Actions = buildInsertActions(p80, 'A');
        mainModel.apply(edit1Actions);
        mainSkeleton.beginExternalLayout({ reason: 'edit' });

        const started1 = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 1,
            metricsRevision: 0,
            reason: 'edit',
            anchor: p80,
            priorityAnchor: p80,
            invalidation: { oldStart: p80, oldEnd: p80, newEnd: p80 + 1 },
            budgetMs: 0,
            materializedPageRange: viewport,
            mutations: [{ baseRevision: 0, modelRevision: 1, actions: edit1Actions }],
        });
        if (started1.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept first edit.');
        }

        let firstPacket = started1.step;
        for (let i = 0; i < 200 && firstPacket.publication == null; i++) {
            firstPacket = await runtime.stepLayout({
                ...MOUNT,
                generation: firstPacket.progress.generation,
                budgetMs: 128,
                materializedPageRange: viewport,
                publicationLimits: LIMITS,
            });
        }
        expect(firstPacket.publication?.kind).toBe('page');
        expect(firstPacket.progress).toMatchObject({
            publishedPageCount: 64,
            didPublishAnchor: false,
            complete: false,
        });
        mainSkeleton.applyLayoutPublication(structuredClone(firstPacket.publication!), firstPacket.progress, viewport);
        expect(mainSkeleton.getSkeletonData()!.pages).toHaveLength(64);

        // Start a second edit on page 70 via Worker mutations before Edit 1 drains.
        const p70 = mainModel.getBody()!.dataStream.indexOf('Page 70');
        const edit2Actions = buildInsertActions(p70, 'B');
        mainModel.apply(edit2Actions);
        mainSkeleton.getViewModel().reset(mainModel);
        mainSkeleton.beginExternalLayout({ reason: 'edit' });

        const started2 = await runtime.startLayout({
            ...MOUNT,
            baseRevision: 1,
            modelRevision: 2,
            metricsRevision: 0,
            reason: 'edit',
            anchor: p70,
            priorityAnchor: p70,
            invalidation: { oldStart: p70, oldEnd: p70, newEnd: p70 + 1 },
            budgetMs: 128,
            materializedPageRange: viewport,
            mutations: [{ baseRevision: 1, modelRevision: 2, actions: edit2Actions }],
        });
        if (started2.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Worker to accept second edit.');
        }

        let secondPacket = started2.step;
        for (let i = 0; i < 200 && secondPacket.publication == null; i++) {
            secondPacket = await runtime.stepLayout({
                ...MOUNT,
                generation: secondPacket.progress.generation,
                budgetMs: 128,
                materializedPageRange: viewport,
            });
        }
        expect(secondPacket.publication?.kind).toBe('page');
        if (secondPacket.publication?.kind === 'page') {
            expect(secondPacket.publication.pages.map(({ pageIndex }) => pageIndex)).toEqual([64, 65, 66, 67, 68, 69, 70]);
        }
        expect(() =>
            mainSkeleton.applyLayoutPublication(structuredClone(secondPacket.publication!), secondPacket.progress, viewport)
        ).not.toThrow();

        let current = secondPacket;
        for (let i = 0; i < 200 && !current.progress.complete; i++) {
            current = await runtime.stepLayout({
                ...MOUNT,
                generation: current.progress.generation,
                budgetMs: 128,
                materializedPageRange: viewport,
                publicationLimits: LIMITS,
            });
            if (current.publication != null) {
                mainSkeleton.applyLayoutPublication(structuredClone(current.publication), current.progress, viewport);
            }
        }
        expect(current.progress.complete).toBe(true);
        expect(mainSkeleton.getSkeletonData()!.pages).toHaveLength(pageCount);
        expect(mainSkeleton.getSkeletonData()!.pages.every((page) => page != null)).toBe(true);

        const expectedModel = new DocumentDataModel(structuredClone(mainModel.getSnapshot()));
        const expectedSkeleton = DocumentSkeleton.create(new DocumentViewModel(expectedModel), localeService);
        onTestFinished(() => {
            expectedSkeleton.dispose();
            expectedModel.dispose();
        });
        expectedSkeleton.calculate();
        expect(mainSkeleton.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))).toEqual(
            expectedSkeleton.getSkeletonData()!.pages.map(({ st, ed, pageNumber }) => ({ st, ed, pageNumber }))
        );
    });

    it('keeps delivery state untouched when cancelling a non-batched startLayout during yield', async () => {
        const pageCount = 96;
        const { runtime, content } = await createWorkerSession({ pageCount });
        const mainInjector = new Injector([[LocaleService]]);
        const localeService = mainInjector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: {} });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');

        const baseModel = createDocumentModelWithStyle(content, {});
        baseModel.updateDocumentStyle({
            documentFlavor: DocumentFlavor.TRADITIONAL,
            autoHyphenation: BooleanNumber.FALSE,
            pageSize: { width: 240, height: 180 },
            marginTop: 8,
            marginBottom: 8,
        });
        const baseSnap = structuredClone(baseModel.getSnapshot());
        baseSnap.id = MOUNT.unitId;
        baseSnap.body!.paragraphs = Array.from({ length: pageCount }, (_, i) => {
            const label = `Page ${i}`;
            return {
                startIndex: content.indexOf(label) + label.length,
                paragraphId: `p-${i}`,
                paragraphStyle: i > 0 ? { pageBreakBefore: BooleanNumber.TRUE } : {},
            };
        });
        baseModel.dispose();

        const mainModel = new DocumentDataModel(baseSnap);
        const mainSkeleton = DocumentSkeleton.create(new DocumentViewModel(mainModel), localeService);
        onTestFinished(() => {
            mainSkeleton.dispose();
            mainModel.dispose();
            mainInjector.dispose();
        });

        const buildInsertActions = (index: number, ch: string) => {
            const textX = new TextX();
            if (index > 0) {
                textX.push({ t: TextXActionType.RETAIN, len: index });
            }
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            return JSONX.getInstance().editOp(textX.serialize(), ['body']);
        };

        const viewport = { startPageIndex: 68, endPageIndex: 72 };
        const p80 = mainModel.getBody()!.dataStream.indexOf('Page 80');
        const edit1Actions = buildInsertActions(p80, 'A');
        mainModel.apply(edit1Actions);

        // Start a non-batched foreground edit with enough budget to compute past page 80, then cancel during yield.
        const pendingStart = runtime.startLayout({
            ...MOUNT,
            baseRevision: 0,
            modelRevision: 1,
            metricsRevision: 0,
            reason: 'edit',
            anchor: p80,
            priorityAnchor: p80,
            invalidation: { oldStart: p80, oldEnd: p80, newEnd: p80 + 1 },
            budgetMs: 5_000,
            materializedPageRange: viewport,
            mutations: [{ baseRevision: 0, modelRevision: 1, actions: edit1Actions }],
        });
        await runtime.cancelLayout(MOUNT);
        const cancelledStart = await pendingStart;
        expect(cancelledStart.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        if (cancelledStart.status === DocLayoutSessionStatus.ACCEPTED) {
            expect(cancelledStart.step.publication).toBeNull();
            expect(cancelledStart.step.progress.cancelled).toBe(true);
            expect(cancelledStart.step.progress.didPublish).toBe(false);
        }

        // Edit 2 on page 70 (even without appliedPageCount) must still start from page 0 without holes.
        const p70 = mainModel.getBody()!.dataStream.indexOf('Page 70');
        const edit2Actions = buildInsertActions(p70, 'B');
        mainModel.apply(edit2Actions);
        mainSkeleton.getViewModel().reset(mainModel);
        mainSkeleton.beginExternalLayout({ reason: 'edit' });

        const started2 = await runtime.startLayout({
            ...MOUNT,
            viewportEpoch: 2,
            baseRevision: 1,
            modelRevision: 2,
            metricsRevision: 1,
            reason: 'edit',
            anchor: p70,
            priorityAnchor: p70,
            invalidation: { oldStart: p70, oldEnd: p70, newEnd: p70 + 1 },
            budgetMs: 5_000,
            materializedPageRange: viewport,
            publicationLimits: LIMITS,
            mutations: [{ baseRevision: 1, modelRevision: 2, actions: edit2Actions }],
        });
        expect(started2.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        if (started2.status !== DocLayoutSessionStatus.ACCEPTED) {
            throw new Error('Expected Edit 2 to be accepted.');
        }

        let current = started2.step;
        expect(current.publication?.kind).toBe('page');
        if (current.publication?.kind === 'page') {
            expect(current.publication.pages[0]?.pageIndex).toBe(0);
        }
        for (let iter = 0; iter < 100; iter++) {
            if (current.publication != null) {
                expect(() =>
                    mainSkeleton.applyLayoutPublication(structuredClone(current.publication!), current.progress, viewport)
                ).not.toThrow();
            }
            if (current.progress.complete) {
                break;
            }
            current = await runtime.stepLayout({
                ...MOUNT,
                viewportEpoch: 2,
                generation: current.progress.generation,
                budgetMs: 128,
                materializedPageRange: viewport,
                publicationLimits: LIMITS,
            });
        }
        expect(current.progress.complete).toBe(true);
        expect(mainSkeleton.getAppliedPaginatedPageCount()).toBe(pageCount);
    });

    it('rejects superseded epochs and malformed mutation chains without mutating session state', async () => {
        const { runtime } = await createWorkerSession({ pageCount: 6 });
        const buildInsert = (ch: string) => {
            const textX = new TextX();
            textX.push({ t: TextXActionType.INSERT, len: ch.length, body: { dataStream: ch } });
            return JSONX.getInstance().editOp(textX.serialize(), ['body']);
        };

        const activeMount = { ...MOUNT, mountEpoch: 2, viewportEpoch: 2 };
        const initial = await runtime.startLayout({
            ...activeMount,
            baseRevision: 0,
            modelRevision: 0,
            metricsRevision: 0,
            reason: 'initial',
            budgetMs: 32,
            mutations: [],
        });
        expect(initial.status).toBe(DocLayoutSessionStatus.ACCEPTED);

        const edit1Actions = buildInsert('X');
        const staleViewport = await runtime.startLayout({
            ...MOUNT,
            mountEpoch: 2,
            viewportEpoch: 1,
            baseRevision: 0,
            modelRevision: 1,
            metricsRevision: 1,
            reason: 'edit',
            anchor: 0,
            budgetMs: 32,
            mutations: [{ baseRevision: 0, modelRevision: 1, actions: edit1Actions }],
        });
        expect(staleViewport).toEqual({ status: DocLayoutSessionStatus.SUPERSEDED });

        const staleMount = await runtime.startLayout({
            ...MOUNT,
            mountEpoch: 1,
            viewportEpoch: 99,
            baseRevision: 0,
            modelRevision: 1,
            metricsRevision: 1,
            reason: 'edit',
            anchor: 0,
            budgetMs: 32,
            mutations: [{ baseRevision: 0, modelRevision: 1, actions: edit1Actions }],
        });
        expect(staleMount).toEqual({ status: DocLayoutSessionStatus.SUPERSEDED });

        // Malformed revision chain must fail before applying its first valid entry.
        const malformed = await runtime.startLayout({
            ...activeMount,
            baseRevision: 0,
            modelRevision: 6,
            metricsRevision: 1,
            reason: 'edit',
            anchor: 0,
            budgetMs: 32,
            mutations: [
                { baseRevision: 0, modelRevision: 1, actions: edit1Actions },
                { baseRevision: 5, modelRevision: 6, actions: buildInsert('Y') },
            ],
        });
        expect(malformed).toEqual({
            status: DocLayoutSessionStatus.RESNAPSHOT_REQUIRED,
            modelRevision: 0,
        });

        // Session modelRevision is still 0, so the legitimate mutation 0 -> 1 succeeds without resnapshot.
        const valid = await runtime.startLayout({
            ...activeMount,
            baseRevision: 0,
            modelRevision: 1,
            metricsRevision: 2,
            reason: 'edit',
            anchor: 0,
            budgetMs: 32,
            mutations: [{ baseRevision: 0, modelRevision: 1, actions: edit1Actions }],
        });
        expect(valid.status).toBe(DocLayoutSessionStatus.ACCEPTED);
        if (valid.status === DocLayoutSessionStatus.ACCEPTED) {
            expect(valid.step.modelRevision).toBe(1);
        }
    });

    it('uses foreground startLayout budget past 8 blocks and bounds final and non-final anchors symmetrically', async () => {
        const viewport = { startPageIndex: 76, endPageIndex: 80 };
        const runForegroundEdit = async (pageCount: number) => {
            const { runtime, content } = await createWorkerSession({ pageCount });
            const priorityAnchor = content.indexOf('Page 80');
            const started = await runtime.startLayout({
                ...MOUNT,
                baseRevision: 0,
                modelRevision: 0,
                metricsRevision: 0,
                reason: 'edit',
                anchor: 0,
                priorityAnchor,
                budgetMs: 5_000,
                materializedPageRange: viewport,
                publicationLimits: LIMITS,
                mutations: [],
            });
            if (started.status !== DocLayoutSessionStatus.ACCEPTED) {
                throw new Error('Expected foreground edit to be accepted.');
            }
            // Must advance past a single 8-block interrupt slice within the foreground budget.
            expect(started.step.progress.processedBlockCount).toBeGreaterThan(8);
            expect(started.step.publication?.kind).toBe('page');

            const packetSizes: number[] = [];
            let current = started.step;
            for (let iter = 0; iter < 50; iter++) {
                if (current.publication?.kind === 'page') {
                    packetSizes.push(current.publication.pages.length);
                    expect(current.publication.pages.length).toBeLessThanOrEqual(LIMITS.maxPlaceholderPages);
                }
                if (current.progress.didPublishAnchor) {
                    break;
                }
                current = await runtime.stepLayout({
                    ...MOUNT,
                    generation: current.progress.generation,
                    budgetMs: 32,
                    materializedPageRange: viewport,
                    publicationLimits: LIMITS,
                });
            }
            expect(current.progress.didPublishAnchor).toBe(true);
            return packetSizes;
        };

        expect(await runForegroundEdit(81)).toEqual([64, 16, 1]);
        expect(await runForegroundEdit(96)).toEqual([64, 16, 1]);
    });
});
