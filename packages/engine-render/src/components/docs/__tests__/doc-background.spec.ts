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

import { DocumentFlavor } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../basics/i-document-skeleton-cached';
import type { IViewportInfo } from '../../../basics/vector2';
import { PageLayoutType } from '../../../basics/i-document-skeleton-cached';
import { Path, Rect } from '../../../shape';
import { DocBackground } from '../doc-background';
import { createSectionLayoutTestBed } from '../layout/block/paragraph/__tests__/create-paragraph-layout-test-bed';
import { DocumentSkeleton } from '../layout/doc-skeleton';

function createCtx() {
    return {
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
    } as any;
}

function createPage(overrides: Partial<IDocumentSkeletonPage> = {}) {
    return {
        width: 200,
        height: 120,
        pageWidth: 200,
        pageHeight: 120,
        marginLeft: 20,
        marginRight: 20,
        marginTop: 16,
        marginBottom: 16,
        originMarginTop: 16,
        originMarginBottom: 16,
        sections: [],
        ...overrides,
    } as IDocumentSkeletonPage;
}

function createSkeleton(pages: IDocumentSkeletonPage[], documentFlavor = DocumentFlavor.TRADITIONAL, progress?: object) {
    return {
        getSkeletonData: () => ({ pages }),
        getLayoutProgress: () => progress,
        getViewModel: () => ({
            getDataModel: () => ({
                getSnapshot: () => ({
                    documentStyle: {
                        documentFlavor,
                    },
                }),
            }),
        }),
    } as any;
}

function createModernLayout() {
    const bed = createSectionLayoutTestBed(['First paragraph', '', 'Last paragraph'], {
        documentStyle: { documentFlavor: DocumentFlavor.MODERN, pageSize: { width: 400, height: 600 }, marginTop: 50 },
    });
    bed.injector.add([DocumentSkeleton, {
        useFactory: () => DocumentSkeleton.create(bed.viewModel, bed.ctx.docsConfig.localeService),
    }]);
    const skeleton = bed.injector.get(DocumentSkeleton);
    skeleton.calculate();
    const background = bed.injector.createInstance(DocBackground, 'modern-delayed-skeleton', skeleton);
    background.resize(400, 600);
    const ctx = Object.assign(createCtx(), {
        beginPath: vi.fn(),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        fill: vi.fn(),
        roundRect: vi.fn(),
        fillStyle: '',
    });
    vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
    return { skeleton, background, ctx, dispose: () => {
        background.dispose();
        skeleton.dispose();
    } };
}

describe('DocBackground', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it.each(['initial', 'edit'] as const)('delays modern skeleton lines for two seconds during %s layout', (reason) => {
        vi.useFakeTimers();
        const fixture = createModernLayout();
        const { skeleton, background, ctx } = fixture;
        try {
            skeleton.beginExternalLayout({ reason });
            background.draw(ctx);
            expect(ctx.roundRect).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1_999);
            background.draw(ctx);
            expect(ctx.roundRect).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            background.draw(ctx);
            expect(ctx.roundRect).toHaveBeenCalled();
        } finally {
            fixture.dispose();
        }
    });

    it('starts modern placeholders below the last published line and keeps them in the pending viewport', () => {
        vi.useFakeTimers();
        const fixture = createModernLayout();
        const { skeleton, background, ctx } = fixture;
        try {
            skeleton.beginExternalLayout({ reason: 'initial' });
            const page = skeleton.getSkeletonData()!.pages[0];
            const section = page.sections[0];
            section.top = 36;
            const line = section.columns[0].lines.at(-1)!;
            const bodyBottom = page.marginTop + section.top + line.top + line.lineHeight;

            background.draw(ctx);
            vi.advanceTimersByTime(2_000);
            background.draw(ctx, { viewBound: { left: 0, right: 400, top: 0, bottom: bodyBottom } } as IViewportInfo);
            expect(ctx.roundRect).not.toHaveBeenCalled();

            background.draw(ctx, { viewBound: { left: 0, right: 400, top: bodyBottom, bottom: bodyBottom + 200 } } as IViewportInfo);
            expect(ctx.roundRect.mock.calls[0][1]).toBe(bodyBottom + 20);
        } finally {
            fixture.dispose();
        }
    });

    it('never flashes modern skeleton lines for edits completed within two seconds', () => {
        vi.useFakeTimers();
        const fixture = createModernLayout();
        const { skeleton, background, ctx } = fixture;
        try {
            for (let edit = 0; edit < 3; edit++) {
                const generation = skeleton.startIncrementalLayout({ reason: 'edit', anchor: 0 });
                background.draw(ctx);
                vi.advanceTimersByTime(300);
                expect(skeleton.stepIncrementalLayout(generation, Number.POSITIVE_INFINITY).complete).toBe(true);
                background.draw(ctx);
                vi.advanceTimersByTime(2_000);
                background.draw(ctx);
            }
            expect(ctx.roundRect).not.toHaveBeenCalled();
        } finally {
            fixture.dispose();
        }
    });

    it('starts a fresh delay after cancellation and cancels the pending timer on disposal', () => {
        vi.useFakeTimers();
        const fixture = createModernLayout();
        const { skeleton, background, ctx } = fixture;
        try {
            skeleton.beginExternalLayout({ reason: 'edit' });
            background.draw(ctx);
            vi.advanceTimersByTime(1_500);
            skeleton.cancelExternalLayout();
            skeleton.beginExternalLayout({ reason: 'edit' });
            background.draw(ctx);
            vi.advanceTimersByTime(500);
            background.draw(ctx);
            expect(ctx.roundRect).not.toHaveBeenCalled();
            background.dispose();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            fixture.dispose();
        }
    });

    it('draws traditional workspaces with gray 100 and pages with the gray 0 theme token', () => {
        const background = DocBackground.create('traditional-background', createSkeleton([createPage()]));
        background.resize(320, 180);
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(createCtx());

        expect(rectDraw.mock.calls[0][1]).toMatchObject({ fill: 'gray.100' });
        expect(rectDraw.mock.calls[1][1]).toMatchObject({ fill: 'gray.0' });

        background.dispose();
    });

    it('draws modern workspaces with the gray 0 theme token', () => {
        const background = DocBackground.create(
            'modern-background',
            createSkeleton([createPage()], DocumentFlavor.MODERN)
        );
        background.resize(320, 180);
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});

        background.draw(createCtx());

        expect(rectDraw).toHaveBeenCalledTimes(1);
        expect(rectDraw.mock.calls[0][1]).toMatchObject({ fill: 'gray.0' });

        background.dispose();
    });

    it('keeps unspecified documents on the legacy gray workspace and page fills', () => {
        const background = DocBackground.create(
            'unspecified-background',
            createSkeleton([createPage()], DocumentFlavor.UNSPECIFIED)
        );
        background.resize(320, 180);
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(createCtx());

        expect(rectDraw.mock.calls[0][1]).toMatchObject({ fill: 'gray.100' });
        expect(rectDraw.mock.calls[1][1]).toMatchObject({ fill: 'gray.50' });

        background.dispose();
    });

    it('positions multiple traditional pages horizontally and draws their margin identifiers', () => {
        const background = DocBackground.create(
            'horizontal-background',
            createSkeleton([createPage(), createPage({ pageWidth: 180, pageHeight: 100 })]),
            {
                pageLayoutType: PageLayoutType.HORIZONTAL,
                pageMarginLeft: 24,
                pageMarginTop: 18,
                backgroundFillColor: '#eeeeee',
                pageFillColor: '#ffffff',
                pageStrokeColor: '#999999',
                marginStrokeColor: '#3366ff',
            }
        );
        background.resize(500, 240);
        const ctx = createCtx();
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        const pathDraw = vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(ctx);

        expect(rectDraw).toHaveBeenCalledTimes(3);
        expect(rectDraw.mock.calls[0][1]).toMatchObject({ width: 500, height: 240, fill: '#eeeeee' });
        expect(rectDraw.mock.calls[1][1]).toMatchObject({ width: 200, height: 120, fill: '#ffffff', stroke: '#999999' });
        expect(rectDraw.mock.calls[2][1]).toMatchObject({ width: 180, height: 100, fill: '#ffffff', stroke: '#999999' });
        expect(ctx.translate).toHaveBeenNthCalledWith(1, 0, 0);
        expect(ctx.translate).toHaveBeenNthCalledWith(2, -0.5, -0.5);
        expect(ctx.translate).toHaveBeenNthCalledWith(3, 223.5, -0.5);
        expect(pathDraw).toHaveBeenCalledTimes(2);
        const firstMarginPath = pathDraw.mock.calls[0]?.[1] as any;
        expect(firstMarginPath).toMatchObject({ stroke: '#3366ff', strokeWidth: 1.5 });
        expect(firstMarginPath.dataArray[0].points).toEqual([5, 16]);

        background.dispose();
    });

    it('centers portrait and landscape paper on the same vertical axis', () => {
        const background = DocBackground.create('mixed-pages', createSkeleton([
            createPage({ pageWidth: 200, pageHeight: 320 }),
            createPage({ pageWidth: 320, pageHeight: 200 }),
            createPage({ pageWidth: 200, pageHeight: 320 }),
        ], DocumentFlavor.TRADITIONAL));
        background.pageAlignmentWidth = 320;
        const ctx = createCtx();
        vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});
        background.draw(ctx);
        expect(ctx.translate.mock.calls.slice(-3).map((call: number[]) => call[0])).toEqual([59.5, -0.5, 59.5]);
        background.dispose();
    });

    it('updates fill colors for the next draw and skips unchanged empty viewport paints', () => {
        const background = new DocBackground(
            'modern-background',
            createSkeleton([createPage()], DocumentFlavor.MODERN),
            {
                pageLayoutType: PageLayoutType.VERTICAL,
                pageMarginLeft: 24,
                pageMarginTop: 18,
            }
        );
        background.resize(320, 180);
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.setFillColors('#111111', '#222222', '#333333', '#444444');
        background.draw(createCtx());
        expect(rectDraw).toHaveBeenCalledTimes(1);
        expect(rectDraw.mock.calls[0][1]).toMatchObject({ width: 320, height: 180, fill: '#111111' });

        rectDraw.mockClear();
        background.setFillColors('#111111', '#222222', '#333333', '#444444');
        background.draw(createCtx(), {
            viewBound: { left: 10, top: 20, right: 10, bottom: 120 },
        } as any);
        expect(rectDraw).not.toHaveBeenCalled();

        background.dispose();
    });

    it('draws viewport-visible placeholder pages beyond the completed tail', () => {
        const background = DocBackground.create(
            'incremental-background',
            createSkeleton([createPage()], DocumentFlavor.TRADITIONAL, {
                complete: false,
                pageCount: 1,
                estimatedPageCount: 3,
            }),
            {
                pageLayoutType: PageLayoutType.VERTICAL,
                pageMarginLeft: 24,
                pageMarginTop: 18,
            }
        );
        background.resize(240, 432);
        const gradient = { addColorStop: vi.fn() };
        const ctx = {
            ...createCtx(),
            beginPath: vi.fn(),
            createLinearGradient: vi.fn(() => gradient),
            fill: vi.fn(),
            roundRect: vi.fn(),
            set fillStyle(_value: unknown) {},
        } as any;
        const rectDraw = vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(ctx, {
            viewBound: { left: 0, top: 270, right: 240, bottom: 400 },
            cacheBound: { left: 0, top: 270, right: 240, bottom: 400 },
        } as any);

        expect(rectDraw).toHaveBeenCalledTimes(2);
        expect(rectDraw.mock.calls[1][1]).toMatchObject({ width: 200, height: 120 });
        expect(ctx.fill).toHaveBeenCalled();
        background.dispose();
    });

    it.each(['isLayoutPlaceholder', 'isMaterializationPlaceholder'] as const)(
        'draws visible skeleton lines below the first twelve rows for %s',
        (placeholderFlag) => {
            const background = DocBackground.create(
                'scrolled-placeholder-background',
                createSkeleton([createPage({ pageHeight: 1000, [placeholderFlag]: true })])
            );
            background.resize(240, 1000);
            const ctx = Object.assign(createCtx(), {
                beginPath: vi.fn(),
                createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
                fill: vi.fn(),
                roundRect: vi.fn(),
                fillStyle: '',
            });
            vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
            vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

            background.draw(ctx, {
                viewBound: { left: 0, top: 600, right: 240, bottom: 900 },
                cacheBound: { left: 0, top: 600, right: 240, bottom: 900 },
            } as any);

            expect(ctx.roundRect.mock.calls.length).toBeGreaterThan(0);
            // Work is bounded by visible rows, not the full page height.
            expect(ctx.roundRect.mock.calls.length).toBeLessThanOrEqual(13);
            for (const [, y, , height] of ctx.roundRect.mock.calls) {
                expect(y + height).toBeGreaterThanOrEqual(600);
                expect(y).toBeLessThanOrEqual(900);
            }
            background.dispose();
        }
    );

    it('keeps a visual layout preview free of skeleton lines', () => {
        const background = DocBackground.create(
            'visual-layout-preview-background',
            createSkeleton([createPage({ isLayoutPlaceholder: true, sections: [{} as never] })])
        );
        background.resize(240, 1000);
        const ctx = Object.assign(createCtx(), {
            beginPath: vi.fn(),
            createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
            fill: vi.fn(),
            roundRect: vi.fn(),
            fillStyle: '',
        });
        vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(ctx);

        expect(ctx.roundRect).not.toHaveBeenCalled();
        background.dispose();
    });

    it('does not draw layout skeleton lines inside the current published traditional page', () => {
        const background = DocBackground.create(
            'incremental-current-page-background',
            createSkeleton([createPage()], DocumentFlavor.TRADITIONAL, {
                complete: false,
                pageCount: 1,
                estimatedPageCount: 1,
                publishedPageCount: 1,
            }),
            {
                pageLayoutType: PageLayoutType.VERTICAL,
                pageMarginLeft: 24,
                pageMarginTop: 18,
            }
        );
        background.resize(240, 160);
        const gradient = { addColorStop: vi.fn() };
        const ctx = Object.assign(createCtx(), {
            beginPath: vi.fn(),
            createLinearGradient: vi.fn(() => gradient),
            fill: vi.fn(),
            roundRect: vi.fn(),
            fillStyle: '',
        });
        vi.spyOn(Rect, 'drawWith').mockImplementation(() => {});
        vi.spyOn(Path, 'drawWith').mockImplementation(() => {});

        background.draw(ctx);

        expect(ctx.createLinearGradient).not.toHaveBeenCalled();
        expect(ctx.fill).not.toHaveBeenCalled();
        background.dispose();
    });
});
