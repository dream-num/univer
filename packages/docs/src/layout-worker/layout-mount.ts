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

import type { DocumentDataModel, LocaleService } from '@univerjs/core';
import type { IDocsCustomBlockRenderViewport } from '@univerjs/engine-render';
import { Disposable } from '@univerjs/core';
import { DocumentLayoutSession, setDocsCustomBlockRenderViewportProvider } from '@univerjs/engine-render/worker';
import type { IDocLayoutMountIdentity, IDocLayoutStartRequest } from '../common/doc-layout-executor';

export class WorkerLayoutMount extends Disposable {
    readonly mountId: string;
    readonly mountEpoch: number;
    readonly layoutSession: DocumentLayoutSession;
    metricsRevision: number;
    viewportEpoch: number;

    private _activeGeneration: number | null = null;
    private _cancelledGeneration: number | null = null;
    private _customBlockViewports: Record<string, IDocsCustomBlockRenderViewport> = {};

    constructor(
        private readonly _dataModel: DocumentDataModel,
        localeService: LocaleService,
        request: IDocLayoutStartRequest
    ) {
        super();
        this.mountId = request.mountId;
        this.mountEpoch = request.mountEpoch;
        this._applyViewports(request);
        this.layoutSession = new DocumentLayoutSession(this._dataModel, localeService);
        this.metricsRevision = request.metricsRevision;
        this.viewportEpoch = request.viewportEpoch;
    }

    matchesEpochs(request: IDocLayoutMountIdentity): boolean {
        return this.mountEpoch === request.mountEpoch && this.viewportEpoch === request.viewportEpoch;
    }

    updateViewport(request: IDocLayoutStartRequest): void {
        this._applyViewports(request);
        this.metricsRevision = request.metricsRevision;
        this.viewportEpoch = request.viewportEpoch;
    }

    private _applyViewports(request: IDocLayoutStartRequest): void {
        if (request.customBlockViewports != null) {
            this._customBlockViewports = { ...request.customBlockViewports };
        }
        const patch = request.customBlockViewportPatch;
        if (patch != null) {
            for (const key of patch.removals) {
                delete this._customBlockViewports[key];
            }
            Object.assign(this._customBlockViewports, patch.upserts);
        }
    }

    start(request: IDocLayoutStartRequest, sessionEpoch: number): number {
        const generation = this.layoutSession.start({
            decorationPresentations: request.decorationPresentations,
            review: request.review,
            waitForHyphenationPatterns: true,
            reason: request.reason,
            anchor: request.anchor,
            priorityAnchor: request.priorityAnchor,
            protectedPageRange: request.protectedPageRange,
            invalidation: request.invalidation,
            modernPageWidth: request.modernPageWidth,
            modernHorizontalMargin: request.modernHorizontalMargin,
            acknowledgedLayoutVersion: request.acknowledgedLayoutVersion,
            appliedLayoutVersion: request.appliedLayoutVersion,
            appliedPageCount: request.appliedPageCount,
            layoutVersion: request.supportsAppliedLayoutVersion
                ? JSON.stringify([sessionEpoch, request.mountId, request.mountEpoch, request.viewportEpoch, request.metricsRevision])
                : undefined,
        });
        this._activeGeneration = generation;
        this._cancelledGeneration = null;
        return generation;
    }

    isGenerationActive(generation: number): boolean {
        return this._activeGeneration === generation && this._cancelledGeneration !== generation;
    }

    cancel(generation?: number): void {
        if (generation == null || generation === this._activeGeneration) {
            this._cancelledGeneration = generation ?? this._activeGeneration;
        }
        this.layoutSession.cancel(generation);
    }

    resetDataModel(): void {
        this._activeGeneration = null;
        this._cancelledGeneration = null;
        this.layoutSession.resetDataModel(this._dataModel);
    }

    // Keep the shared provider scoped to one synchronous layout operation, never across a yield.
    runWithCustomBlockViewports<T>(run: () => T): T {
        const unregister = setDocsCustomBlockRenderViewportProvider((unitId, blockId) =>
            unitId === this._dataModel.getUnitId() ? this._customBlockViewports[blockId] : null
        );
        try {
            return run();
        } finally {
            unregister();
        }
    }

    override dispose(): void {
        if (this._disposed) {
            return;
        }
        super.dispose();
        this._activeGeneration = null;
        this.layoutSession.dispose();
    }
}
