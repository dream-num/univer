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

import type { Nullable } from '@univerjs/core';
import type { IDocumentLayoutProgress } from '@univerjs/engine-render';
import { requestImmediateMacroTask, Tools } from '@univerjs/core';
import { DocumentLayoutSession } from '@univerjs/engine-render/worker';
import type {
    IDocLayoutMountIdentity,
    IDocLayoutStepRequest,
    IDocLayoutStepResult,
} from '../common/doc-layout-executor';
import { DOCS_LAYOUT_WORKER_SLICE_MS } from './protocol';

const WORKER_LAYOUT_INTERRUPT_INTERVAL = 8;

function yieldForWorkerMessage(): Promise<void> {
    return new Promise((resolve) => {
        requestImmediateMacroTask(() => resolve());
    });
}

function createCancelledStepResult(
    generation: number,
    progress?: Nullable<IDocumentLayoutProgress>
): Pick<IDocLayoutStepResult, 'progress' | 'publication'> {
    if (progress != null) {
        return {
            publication: null,
            progress: {
                ...progress,
                generation,
                complete: false,
                didPublish: false,
                didPublishAnchor: false,
                cancelled: true,
            },
        };
    }
    return {
        publication: null,
        progress: {
            generation,
            publicationRevision: 0,
            didPublish: false,
            didPublishAnchor: false,
            publishedPageCount: 0,
            reason: 'edit',
            mode: 'paginated',
            complete: false,
            cancelled: true,
            anchorReady: false,
            laidOutThrough: -1,
            stableLaidOutThrough: -1,
            pageCount: 0,
            processedBlockCount: 0,
            totalBlockCount: 0,
            estimatedPageCount: 0,
            estimatedHeight: 0,
            elapsedTime: 0,
            maxBlockDuration: 0,
        },
    };
}

interface IWorkerLayoutStepContext {
    layout: DocumentLayoutSession;
    identity: IDocLayoutMountIdentity & Pick<IDocLayoutStepResult, 'modelRevision' | 'metricsRevision'>;
    allowBatching: boolean;
    hasReferences: boolean;
    isCurrent: () => boolean;
    runWithViewport: <T>(run: () => T) => T;
}

function shouldPublishSlice(
    layout: DocumentLayoutSession,
    request: IDocLayoutStepRequest,
    progress: IDocumentLayoutProgress,
    initialRevision: number | undefined,
    isPaginatedBatch: boolean
): boolean {
    if (progress.complete || progress.cancelled || progress.paginationRevision !== initialRevision) {
        return true;
    }
    const readiness = layout.getPublicationReadiness(request.generation);
    if (readiness === 'drain-required') {
        return true;
    }
    if (isPaginatedBatch && request.materializedPageRange != null && request.publicationLimits != null) {
        return layout.shouldPublishPaginatedBatch(
            request.generation,
            request.materializedPageRange,
            request.publicationLimits
        );
    }
    return readiness === 'ready';
}

export async function runWorkerLayoutStep(
    request: IDocLayoutStepRequest,
    context: IWorkerLayoutStepContext
): Promise<IDocLayoutStepResult> {
    const { layout, identity, allowBatching, hasReferences, isCurrent, runWithViewport } = context;
    const { generation, budgetMs, materializedPageRange, publicationLimits } = request;
    DocumentLayoutSession.validatePublicationLimits(publicationLimits);
    if (!isCurrent()) {
        return {
            ...identity,
            ...createCancelledStepResult(generation, layout.getProgress()),
        };
    }

    const initialProgress = layout.getProgress();
    if (layout.getPublicationReadiness(generation) === 'drain-required') {
        await yieldForWorkerMessage();
        if (!isCurrent()) {
            return {
                ...identity,
                ...createCancelledStepResult(generation, initialProgress),
            };
        }
        return {
            ...identity,
            ...runWithViewport(() => layout.collectPublication(generation, materializedPageRange, publicationLimits)),
        };
    }

    const backgroundMode = initialProgress?.anchorReady ? initialProgress.mode : undefined;
    const isPaginatedBatch = allowBatching && materializedPageRange != null && publicationLimits != null &&
        backgroundMode === 'paginated' && !hasReferences;
    const initialPagination = backgroundMode === 'paginated' && initialProgress?.reason === 'initial';
    const maxWorkUnits = isPaginatedBatch || initialPagination
        ? Number.POSITIVE_INFINITY
        : WORKER_LAYOUT_INTERRUPT_INTERVAL;
    const deadline = Tools.now() + budgetMs;
    const paginationRevision = initialProgress?.paginationRevision;
    let remaining = budgetMs;

    while (true) {
        const sliceBudget = Math.max(0, Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS));
        const progress = runWithViewport(() => layout.advance(generation, sliceBudget, maxWorkUnits));
        const shouldPublish = shouldPublishSlice(layout, request, progress, paginationRevision, isPaginatedBatch);
        await yieldForWorkerMessage();
        if (!isCurrent()) {
            return {
                ...identity,
                ...createCancelledStepResult(generation, progress),
            };
        }
        remaining = deadline - Tools.now();
        if (shouldPublish || remaining <= 0) {
            return {
                ...identity,
                ...runWithViewport(() => layout.collectPublication(generation, materializedPageRange, publicationLimits)),
            };
        }
    }
}
