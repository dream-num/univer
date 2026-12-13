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

import type { IDocumentLayoutProgress } from '@univerjs/engine-render';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createCommandTestBed } from '../../../commands/commands/__tests__/create-command-test-bed';
import { DocLayoutProgressService } from '../../../services/doc-layout-progress.service';
import {
    DOC_LAYOUT_PROGRESS_CANCEL_GRACE_MS,
    DOC_LAYOUT_PROGRESS_DELAY_MS,
    DocLayoutProgressRenderController,
    resolveDocLayoutProgressPercent,
} from '../doc-layout-progress.render-controller';
import { DocRenderController } from '../doc.render-controller';

function createProgress(overrides: Partial<IDocumentLayoutProgress> = {}): IDocumentLayoutProgress {
    return {
        anchorReady: true,
        cancelled: false,
        complete: false,
        didPublish: true,
        didPublishAnchor: true,
        elapsedTime: 10,
        estimatedHeight: 1_000,
        estimatedPageCount: 10,
        generation: 1,
        laidOutThrough: 20,
        maxBlockDuration: 1,
        mode: 'paginated',
        pageCount: 2,
        processedBlockCount: 20,
        publicationRevision: 1,
        publishedPageCount: 2,
        reason: 'initial',
        stableLaidOutThrough: 20,
        totalBlockCount: 100,
        ...overrides,
    };
}

function createController(initiallyComplete = false) {
    const skeletonProgress$ = new Subject<IDocumentLayoutProgress>();
    const editLayoutProgress$ = new Subject<{ progress: IDocumentLayoutProgress; requestId: number; interactionPreview: boolean }>();
    const skeleton = {
        hasCompleteLayout: () => initiallyComplete,
        layoutProgress$: skeletonProgress$,
    };
    const currentSkeleton$ = new BehaviorSubject(skeleton);
    const setProgress = vi.fn();
    const clearProgress = vi.fn();
    const { injector, univer, doc } = createCommandTestBed();
    onTestFinished(() => univer.dispose());
    const child = injector.createChild([
        [DocSkeletonManagerService, { useValue: { currentSkeleton$ } }],
        [DocLayoutProgressService, { useValue: { clearProgress, setProgress } }],
        [DocRenderController, { useValue: { editLayoutProgress$ } }],
    ]);
    const currentRequestId = vi.fn(() => 1);
    const layoutProgress$ = {
        next(progress: IDocumentLayoutProgress & { interactionPreview?: boolean }) {
            skeletonProgress$.next(progress);
            if (progress.reason === 'edit' && !progress.cancelled) {
                editLayoutProgress$.next({ progress, requestId: currentRequestId(), interactionPreview: progress.interactionPreview ?? false });
            }
        },
    };
    const controller = child.createInstance(DocLayoutProgressRenderController, { unitId: 'doc-1', unit: doc } as never);
    onTestFinished(() => controller.dispose());
    clearProgress.mockClear();

    return { clearProgress, controller, editLayoutProgress$, layoutProgress$, currentRequestId, setProgress };
}

describe('document layout progress', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('publishes footer progress only after a slow initial layout exceeds two seconds', () => {
        vi.useFakeTimers();
        const { clearProgress, controller, layoutProgress$, setProgress } = createController();

        layoutProgress$.next(createProgress());
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS - 1);
        expect(setProgress).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 20, 'initial');

        layoutProgress$.next(createProgress({ processedBlockCount: 10 }));
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 20, 'initial');

        layoutProgress$.next(createProgress({ complete: true, processedBlockCount: 100 }));
        expect(clearProgress).toHaveBeenCalledOnce();
        controller.dispose();
    });

    it('does not flash for fast initial layout or fast edits', () => {
        vi.useFakeTimers();
        const { controller, layoutProgress$, setProgress } = createController();

        layoutProgress$.next(createProgress());
        vi.advanceTimersByTime(500);
        layoutProgress$.next(createProgress({ complete: true, processedBlockCount: 100 }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        layoutProgress$.next(createProgress({ reason: 'edit' }));
        vi.advanceTimersByTime(500);
        layoutProgress$.next(createProgress({ reason: 'edit', complete: true }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);

        expect(setProgress).not.toHaveBeenCalled();
        controller.dispose();
    });

    it('shows progress for a slow edit after the initial layout has completed', () => {
        vi.useFakeTimers();
        const { controller, layoutProgress$, setProgress, clearProgress } = createController(true);

        layoutProgress$.next(createProgress({ reason: 'edit', processedBlockCount: 10, publishedPageCount: 1 }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS - 1);
        expect(setProgress).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 10, 'edit');

        layoutProgress$.next(createProgress({ reason: 'edit', processedBlockCount: 60 }));
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 60, 'edit');
        layoutProgress$.next(createProgress({ reason: 'edit', complete: true }));
        expect(clearProgress).toHaveBeenCalledOnce();
        controller.dispose();
    });

    it('keeps the original delay across a cancelled Main to Worker handoff', () => {
        vi.useFakeTimers();
        const { controller, layoutProgress$, setProgress } = createController();

        layoutProgress$.next(createProgress());
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS - 100);
        layoutProgress$.next(createProgress({ cancelled: true }));
        vi.advanceTimersByTime(100);
        expect(setProgress).not.toHaveBeenCalled();

        layoutProgress$.next(createProgress({ generation: 2, processedBlockCount: 30 }));
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 30, 'initial');
        controller.dispose();
    });

    it('replaces the open percentage with the latest edit after typing settles and the preview hands off', () => {
        vi.useFakeTimers();
        const { editLayoutProgress$, layoutProgress$, currentRequestId, setProgress } = createController();
        const publish = ({ interactionPreview = false, ...props }: Partial<IDocumentLayoutProgress> & { interactionPreview?: boolean }) => {
            layoutProgress$.next({ ...createProgress({ reason: 'edit', mode: 'continuous', ...props }), interactionPreview });
        };
        layoutProgress$.next(createProgress({ processedBlockCount: 61 }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        publish({ generation: 4, interactionPreview: true, processedBlockCount: 75 });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'edit');
        vi.advanceTimersByTime(600);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'edit');
        publish({ generation: 4, cancelled: true });
        publish({ generation: 5, processedBlockCount: 0, didPublish: false });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'edit');
        editLayoutProgress$.next({
            requestId: 1,
            interactionPreview: false,
            progress: createProgress({ reason: 'edit', mode: 'continuous', generation: 2, processedBlockCount: 12, didPublish: false }),
        });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 12, 'edit');

        currentRequestId.mockReturnValue(2);
        publish({ generation: 6, processedBlockCount: 7 });
        vi.advanceTimersByTime(250);
        currentRequestId.mockReturnValue(3);
        publish({ generation: 7, processedBlockCount: 4 });
        vi.advanceTimersByTime(250);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'edit');
        vi.advanceTimersByTime(250);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 4, 'edit');
    });

    it('keeps a paginated edit preview visible until the authoritative layout completes', () => {
        vi.useFakeTimers();
        const { clearProgress, layoutProgress$, setProgress } = createController();
        layoutProgress$.next(createProgress());
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        layoutProgress$.next({ ...createProgress({ reason: 'edit' }), interactionPreview: true });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'edit');
        expect(clearProgress).not.toHaveBeenCalled();
        layoutProgress$.next(createProgress({ reason: 'edit', complete: true }));
        expect(clearProgress).toHaveBeenCalledOnce();
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        expect(setProgress).not.toHaveBeenCalledWith('doc-1', 100, 'edit');
    });

    it('clears visible progress when a cancelled generation has no successor', () => {
        vi.useFakeTimers();
        const { clearProgress, controller, layoutProgress$, setProgress } = createController();

        layoutProgress$.next(createProgress());
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        expect(setProgress).toHaveBeenCalledOnce();

        layoutProgress$.next(createProgress({ cancelled: true }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_CANCEL_GRACE_MS - 1);
        expect(clearProgress).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(clearProgress).toHaveBeenCalledOnce();

        controller.dispose();
    });

    it('starts a fresh delay after an abandoned edit without a successor', () => {
        vi.useFakeTimers();
        const { controller, layoutProgress$, setProgress } = createController(true);
        layoutProgress$.next(createProgress({ reason: 'edit' }));
        vi.advanceTimersByTime(500);
        layoutProgress$.next(createProgress({ reason: 'edit', cancelled: true }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_CANCEL_GRACE_MS + DOC_LAYOUT_PROGRESS_DELAY_MS);

        layoutProgress$.next(createProgress({ reason: 'edit', generation: 2 }));
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS - 1);
        expect(setProgress).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(setProgress).toHaveBeenCalledOnce();
        controller.dispose();
    });

    it('discards provisional block progress and counts only final pages during publication', () => {
        vi.useFakeTimers();
        const { layoutProgress$, setProgress, clearProgress } = createController(true);
        const edit = (overrides: Partial<IDocumentLayoutProgress>) => layoutProgress$.next(createProgress({
            reason: 'edit',
            processedBlockCount: 100,
            estimatedPageCount: 12,
            pageCount: 8,
            ...overrides,
        }));
        edit({ processedBlockCount: 60 });
        vi.advanceTimersByTime(DOC_LAYOUT_PROGRESS_DELAY_MS);
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 60, 'edit');
        edit({ paginationPhase: 'resolving', publishedPageCount: 0, didPublish: false });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', null, 'resolving');
        edit({ paginationPhase: 'publishing', publishedPageCount: 2 });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 25, 'publishing');
        edit({ paginationPhase: 'publishing', publishedPageCount: 6 });
        expect(setProgress).toHaveBeenLastCalledWith('doc-1', 75, 'publishing');
        expect(clearProgress).not.toHaveBeenCalled();
        edit({ publishedPageCount: 8, complete: true });
        expect(clearProgress).toHaveBeenCalledOnce();
    });

    it('keeps initial layout and continuous edits on their existing block progress', () => {
        for (const paginationPhase of ['resolving', 'publishing'] as const) {
            expect(resolveDocLayoutProgressPercent(createProgress({
                paginationPhase,
                processedBlockCount: 30,
                publishedPageCount: 1,
            }))).toBe(30);
            expect(resolveDocLayoutProgressPercent(createProgress({
                paginationPhase,
                reason: 'edit',
                mode: 'continuous',
                processedBlockCount: 30,
                pageCount: 1,
                estimatedPageCount: 1,
                publishedPageCount: 1,
            }))).toBe(30);
        }
    });

    it('advances with reused page publications without treating a continuous page as completed work', () => {
        expect(resolveDocLayoutProgressPercent(createProgress({
            reason: 'edit',
            processedBlockCount: 1,
            publishedPageCount: 8,
        }))).toBe(80);
        expect(resolveDocLayoutProgressPercent(createProgress({
            mode: 'continuous',
            processedBlockCount: 1,
            publishedPageCount: 1,
            pageCount: 1,
            estimatedPageCount: 1,
        }))).toBe(1);
    });

    it('calculates bounded progress from blocks and falls back to pages', () => {
        expect(resolveDocLayoutProgressPercent(createProgress({ processedBlockCount: 25 }))).toBe(25);
        expect(resolveDocLayoutProgressPercent(createProgress({ processedBlockCount: 200 }))).toBe(99);
        expect(resolveDocLayoutProgressPercent(createProgress({
            estimatedPageCount: 8,
            pageCount: 4,
            processedBlockCount: 0,
            publishedPageCount: 2,
            totalBlockCount: 0,
        }))).toBe(25);
        expect(resolveDocLayoutProgressPercent(createProgress({ complete: true }))).toBe(100);
    });

    it('does not report the initial interaction window as a completed document', () => {
        const handoff = createProgress({
            processedBlockCount: 0,
            totalBlockCount: 6_264,
            pageCount: 2,
            publishedPageCount: 2,
            estimatedPageCount: 2,
        });
        expect(resolveDocLayoutProgressPercent(handoff)).toBe(0);
        expect(resolveDocLayoutProgressPercent({ ...handoff, processedBlockCount: 64, estimatedPageCount: 314 })).toBe(1);
        expect(resolveDocLayoutProgressPercent({ ...handoff, processedBlockCount: 3_132, publishedPageCount: 140, estimatedPageCount: 314 })).toBe(50);
    });
});
