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

import type { IDocumentLayoutPageRange, IDocumentLayoutPublicationLimits } from '@univerjs/engine-render';
import { requestImmediateMacroTask, Tools } from '@univerjs/core';
import { DocumentLayoutSession } from '@univerjs/engine-render/worker';
import type { IDocLayoutMountIdentity, IDocLayoutStepRequest, IDocLayoutStepResult } from '../common/doc-layout-executor';
import { DOCS_LAYOUT_WORKER_SLICE_MS } from './protocol';

const WORKER_LAYOUT_INTERRUPT_INTERVAL = 8;

function yieldForWorkerMessage(): Promise<void> {
    return new Promise((resolve) => {
        requestImmediateMacroTask(() => resolve());
    });
}

interface IWorkerLayoutStepContext {
    layout: DocumentLayoutSession;
    identity: IDocLayoutMountIdentity & Pick<IDocLayoutStepResult, 'modelRevision' | 'metricsRevision'>;
    allowBatching: boolean;
    hasReferences: boolean;
    isCurrent: () => boolean;
    runWithViewport: <T>(run: () => T) => T;
}

export async function runWorkerLayoutStep(
    request: IDocLayoutStepRequest,
    context: IWorkerLayoutStepContext
): Promise<IDocLayoutStepResult> {
    const { layout, identity, allowBatching, hasReferences, isCurrent, runWithViewport } = context;
    const { generation, budgetMs, materializedPageRange, publicationLimits } = request;
    DocumentLayoutSession.validatePublicationLimits(publicationLimits);
    const progress = layout.getProgress();
    const backgroundMode = progress?.anchorReady ? progress.mode : undefined;
    if (
        allowBatching && isCurrent() && materializedPageRange != null && publicationLimits != null &&
        backgroundMode === 'paginated' && !hasReferences
    ) {
        return {
            ...identity,
            ...await runPaginatedBatch(request, context, materializedPageRange, publicationLimits),
        };
    }

    const initialPagination = backgroundMode === 'paginated' && progress?.reason === 'initial';
    const continuousBackground = backgroundMode === 'continuous';
    const deadline = Tools.now() + budgetMs;
    let remaining = budgetMs;
    while (true) {
        const result = runWithViewport(() => initialPagination
            ? layout.step(
                generation,
                Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS),
                Number.POSITIVE_INFINITY,
                materializedPageRange,
                publicationLimits
            )
            : layout.step(
                generation,
                continuousBackground ? Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS) : remaining,
                WORKER_LAYOUT_INTERRUPT_INTERVAL,
                materializedPageRange,
                publicationLimits
            ));
        await yieldForWorkerMessage();
        if (!isCurrent()) {
            return {
                ...identity,
                publication: null,
                progress: {
                    ...result.progress,
                    complete: false,
                    didPublish: false,
                    didPublishAnchor: false,
                    cancelled: true,
                },
            };
        }
        remaining = deadline - Tools.now();
        if (!allowBatching || (!continuousBackground && !hasReferences) || result.publication ||
            result.progress.complete || result.progress.cancelled || remaining <= 0) {
            return { ...identity, ...result };
        }
    }
}

async function runPaginatedBatch(
    request: IDocLayoutStepRequest,
    context: IWorkerLayoutStepContext,
    range: IDocumentLayoutPageRange,
    limits: IDocumentLayoutPublicationLimits
) {
    const { generation, budgetMs } = request;
    const { layout, isCurrent, runWithViewport } = context;
    const deadline = Tools.now() + budgetMs;
    const paginationRevision = layout.getProgress()?.paginationRevision;
    let remaining = budgetMs;
    while (true) {
        const progress = runWithViewport(() =>
            layout.advance(generation, Math.min(remaining, DOCS_LAYOUT_WORKER_SLICE_MS)));
        const restartedPagination = progress.paginationRevision !== paginationRevision;
        const shouldPublish = progress.complete || progress.cancelled || progress.didPublishAnchor ||
            restartedPagination || layout.shouldPublishPaginatedBatch(generation, range, limits);
        await yieldForWorkerMessage();
        if (!isCurrent()) {
            return {
                publication: null,
                progress: {
                    ...progress,
                    complete: false,
                    didPublish: false,
                    didPublishAnchor: false,
                    cancelled: true,
                },
            };
        }
        remaining = deadline - Tools.now();
        if (shouldPublish || remaining <= 0) {
            return runWithViewport(() =>
                layout.collectPublication(generation, range, limits));
        }
    }
}
