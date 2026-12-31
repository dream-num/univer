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

import type { DocumentDataModel, Nullable } from '@univerjs/core';
import type { IDocumentLayoutProgress, IRenderContext, IRenderModule } from '@univerjs/engine-render';
import { Inject, RxDisposable } from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { EMPTY, switchMap, takeUntil } from 'rxjs';
import { DocLayoutProgressService } from '../../services/doc-layout-progress.service';
import { DocRenderController } from './doc.render-controller';

export const DOC_LAYOUT_PROGRESS_DELAY_MS = 2_000;
export const DOC_LAYOUT_PROGRESS_CANCEL_GRACE_MS = 1_000;
const EDIT_SETTLE_DELAY_MS = 400;

function getProgressPhase(progress: IDocumentLayoutProgress) {
    return progress.mode === 'paginated' && progress.reason === 'edit'
        ? progress.paginationPhase ?? progress.reason
        : progress.reason;
}

export function resolveDocLayoutProgressPercent(progress: IDocumentLayoutProgress): number | null {
    if (progress.complete) {
        return 100;
    }

    const phase = getProgressPhase(progress);
    if (phase === 'resolving') return null;
    const blockProgress = progress.totalBlockCount > 0
        ? progress.processedBlockCount / progress.totalBlockCount
        : 0;
    const pageCount = phase === 'publishing' ? progress.pageCount : Math.max(progress.estimatedPageCount, progress.pageCount);
    // A reused paginated tail still publishes page by page after block layout
    // stops advancing. Continuous mode has one physical page, so only its block
    // progress represents remaining work.
    const pageProgress = progress.mode === 'paginated' && pageCount > 0
        ? progress.publishedPageCount / pageCount
        : 0;
    // Before the first Worker slice, the page estimate only contains the Main
    // interaction window. Publishing that window does not complete initial layout.
    let completedFraction = Math.max(blockProgress, pageProgress);
    if (phase === 'publishing') {
        completedFraction = pageProgress;
    } else if (progress.reason === 'initial' && progress.totalBlockCount > 0) {
        completedFraction = blockProgress;
    }
    return Math.min(99, Math.max(0, Math.floor(completedFraction * 100)));
}

export class DocLayoutProgressRenderController extends RxDisposable implements IRenderModule {
    private _visible = false;
    private _delayTimer: Nullable<ReturnType<typeof setTimeout>> = null;
    private _cancelTimer: Nullable<ReturnType<typeof setTimeout>> = null;
    private _latestProgress: Nullable<IDocumentLayoutProgress> = null;
    private _layoutStartedAt: Nullable<number> = null;
    private _maxProgress: number | null = null;
    private _editRequestId: number | null = null;
    private _editSettleTimer: Nullable<ReturnType<typeof setTimeout>> = null;

    constructor(
        private readonly _context: IRenderContext<DocumentDataModel>,
        @Inject(DocSkeletonManagerService) private readonly _docSkeletonManagerService: DocSkeletonManagerService,
        @Inject(DocLayoutProgressService) private readonly _docLayoutProgressService: DocLayoutProgressService,
        @Inject(DocRenderController) docRenderController: DocRenderController
    ) {
        super();

        this._docSkeletonManagerService.currentSkeleton$.pipe(
            switchMap((skeleton) => {
                this._reset();
                return skeleton?.layoutProgress$ ?? EMPTY;
            }),
            takeUntil(this.dispose$)
        ).subscribe((progress) => {
            if (progress.reason === 'initial' || progress.cancelled) {
                this._handleProgress(progress);
            } else {
                this._clearCancelTimer();
            }
        });
        // The executor can report work before it has any geometry to publish.
        docRenderController.editLayoutProgress$.pipe(takeUntil(this.dispose$)).subscribe(({ progress, requestId, interactionPreview }) => {
            this._handleProgress(progress, requestId, interactionPreview);
        });
    }

    override dispose(): void {
        this._reset();
        super.dispose();
    }

    private _handleProgress(progress: IDocumentLayoutProgress, editRequestId: number | null = null, interactionPreview = false): void {
        if (progress.cancelled) {
            this._latestProgress = null;
            this._scheduleCancelledClear();
            return;
        }

        this._clearCancelTimer();

        if (progress.complete) {
            this._reset();
            return;
        }

        this._latestProgress = progress;
        this._layoutStartedAt ??= Date.now();
        if (editRequestId !== this._editRequestId) {
            this._editRequestId = editRequestId;
            this._maxProgress = null;
            this._clearEditSettleTimer();
            if (editRequestId != null) {
                this._editSettleTimer = setTimeout(() => {
                    this._editSettleTimer = null;
                    this._publish();
                }, EDIT_SETTLE_DELAY_MS);
            }
        }
        // Main previews and Worker counters can use different generations for the same revision.
        if (!interactionPreview) {
            const percent = resolveDocLayoutProgressPercent(progress);
            if (percent == null) {
                // A provisional pass cannot set a lower bound for the final page set.
                this._maxProgress = null;
            } else if (percent > 0 || progress.reason === 'initial') {
                this._maxProgress = Math.max(this._maxProgress ?? 0, percent);
            }
        }
        this._publish();
        this._scheduleShow();
    }

    private _scheduleShow(): void {
        if (this._visible || this._delayTimer != null || this._layoutStartedAt == null) {
            return;
        }

        const remainingDelay = Math.max(0, DOC_LAYOUT_PROGRESS_DELAY_MS - (Date.now() - this._layoutStartedAt));
        if (remainingDelay === 0) {
            this._show();
            return;
        }

        this._delayTimer = setTimeout(() => {
            this._delayTimer = null;
            this._show();
        }, remainingDelay);
    }

    private _show(): void {
        if (
            this._visible ||
            this._latestProgress == null ||
            this._latestProgress.complete
        ) {
            return;
        }

        this._visible = true;
        this._publish();
    }

    private _publish(): void {
        if (this._visible && this._latestProgress != null) {
            const settled = this._editSettleTimer == null;
            const phase = settled ? getProgressPhase(this._latestProgress) : this._latestProgress.reason;
            this._docLayoutProgressService.setProgress(this._context.unitId, settled ? this._maxProgress : null, phase);
        }
    }

    private _clearEditSettleTimer(): void {
        if (this._editSettleTimer != null) {
            clearTimeout(this._editSettleTimer);
            this._editSettleTimer = null;
        }
    }

    private _scheduleCancelledClear(): void {
        if (this._cancelTimer != null) {
            return;
        }

        this._cancelTimer = setTimeout(() => {
            this._cancelTimer = null;
            if (this._latestProgress != null) {
                return;
            }
            this._reset();
        }, DOC_LAYOUT_PROGRESS_CANCEL_GRACE_MS);
    }

    private _clearCancelTimer(): void {
        if (this._cancelTimer != null) {
            clearTimeout(this._cancelTimer);
            this._cancelTimer = null;
        }
    }

    private _reset(): void {
        if (this._delayTimer != null) {
            clearTimeout(this._delayTimer);
            this._delayTimer = null;
        }
        this._clearCancelTimer();
        this._docLayoutProgressService.clearProgress(this._context.unitId);
        this._visible = false;
        this._latestProgress = null;
        this._layoutStartedAt = null;
        this._clearEditSettleTimer();
        this._editRequestId = null;
        this._maxProgress = null;
    }
}
