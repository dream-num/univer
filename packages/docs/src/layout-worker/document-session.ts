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

import type { ICustomRangeForInterceptor, IDisposable } from '@univerjs/core';
import { Disposable, DocumentDataModel, LocaleService } from '@univerjs/core';
import { FontCache, getDocumentReferenceLayoutResolver } from '@univerjs/engine-render/worker';
import type {
    IDocLayoutCancelRequest,
    IDocLayoutCreateSessionRequest,
    IDocLayoutCustomRangePresentationEntry,
    IDocLayoutMountIdentity,
    IDocLayoutStartRequest,
} from '../common/doc-layout-executor';
import type { IDocsWorkerReferenceLayout } from '../worker';
import { WorkerLayoutMount } from './layout-mount';

function getCustomRangePresentationKey(
    entry: Pick<IDocLayoutCustomRangePresentationEntry, 'segmentId' | 'rangeId'>
): string {
    return JSON.stringify([entry.segmentId, entry.rangeId]);
}

export class WorkerDocumentSession extends Disposable {
    readonly sessionEpoch: number;
    modelRevision: number;

    private readonly _dataModel: DocumentDataModel;
    private readonly _localeService: LocaleService;
    private readonly _mounts = new Map<string, WorkerLayoutMount>();
    private readonly _customRangePresentations = new Map<string, IDocLayoutCustomRangePresentationEntry>();
    private _referenceBody?: IDisposable;
    private _referenceHeaderFooter?: IDisposable;

    constructor(request: IDocLayoutCreateSessionRequest) {
        super();
        FontCache.setNormalLineHeightCache(request.normalFontLineHeights ?? {});
        this._dataModel = new DocumentDataModel(request.snapshot);
        this._localeService = new LocaleService();
        if (request.localeData != null) {
            this._localeService.load({ [request.locale]: request.localeData });
        }
        this._localeService.setLocale(request.locale);
        this._localeService.setDirection(request.direction);
        this.sessionEpoch = request.sessionEpoch;
        this.modelRevision = request.modelRevision;
    }

    get hasReferences(): boolean {
        return !!(this._referenceBody || this._referenceHeaderFooter);
    }

    isMountSuperseded(request: IDocLayoutMountIdentity): boolean {
        const mount = this._mounts.get(request.mountId);
        return mount != null && (
            request.mountEpoch < mount.mountEpoch ||
            (request.mountEpoch === mount.mountEpoch && request.viewportEpoch < mount.viewportEpoch)
        );
    }

    applyMutations(request: IDocLayoutStartRequest): boolean {
        if (this.modelRevision !== request.baseRevision) {
            return false;
        }
        let expectedRevision = this.modelRevision;
        for (const mutation of request.mutations) {
            if (
                mutation.baseRevision !== expectedRevision ||
                mutation.modelRevision !== expectedRevision + 1
            ) {
                return false;
            }
            expectedRevision = mutation.modelRevision;
        }
        if (expectedRevision !== request.modelRevision) {
            return false;
        }
        for (const mutation of request.mutations) {
            const previousRevision = this._dataModel.getMutationRevision();
            this._dataModel.apply(mutation.actions);
            getDocumentReferenceLayoutResolver(this._dataModel)?.onModelMutation?.(mutation.actions, previousRevision);
            this.modelRevision = mutation.modelRevision;
        }
        if (request.mutations.length > 0) {
            for (const mount of this._mounts.values()) {
                mount.resetDataModel();
            }
        }
        return true;
    }

    prepareMount(request: IDocLayoutStartRequest, references: IDocsWorkerReferenceLayout | null): WorkerLayoutMount | null {
        if (this.isMountSuperseded(request)) {
            return null;
        }

        FontCache.setNormalLineHeightCache(request.normalFontLineHeights ?? {});

        this._updateCustomRangePresentations(request);
        this._applyCustomRangePresentations();

        let mount = this._mounts.get(request.mountId);
        if (mount != null && request.mountEpoch > mount.mountEpoch) {
            mount.dispose();
            this._mounts.delete(request.mountId);
            mount = undefined;
        }
        this._updateReferenceStories(references, request.referenceStories);
        if (mount == null) {
            mount = new WorkerLayoutMount(this._dataModel, this._localeService, request);
            this._mounts.set(request.mountId, mount);
        } else {
            mount.updateViewport(request);
        }
        return mount;
    }

    ownsMount(mount: WorkerLayoutMount): boolean {
        return this._mounts.get(mount.mountId) === mount;
    }

    getMount(request: IDocLayoutMountIdentity): WorkerLayoutMount {
        const mount = this._mounts.get(request.mountId);
        if (mount == null) {
            throw new Error(`Document layout Worker mount not found: "${request.mountId}".`);
        }
        if (!mount.matchesEpochs(request)) {
            throw new Error(`Document layout Worker rejected a stale mount publication: "${request.mountId}".`);
        }
        return mount;
    }

    cancelLayout(request: IDocLayoutCancelRequest): void {
        const mount = this._mounts.get(request.mountId);
        if (mount?.matchesEpochs(request)) {
            mount.cancel(request.generation);
        }
    }

    disposeMount(request: IDocLayoutMountIdentity): void {
        const mount = this._mounts.get(request.mountId);
        if (mount?.matchesEpochs(request)) {
            this._mounts.delete(request.mountId);
            mount.dispose();
        }
    }

    private _applyCustomRangePresentations(): void {
        const dataModel = this._dataModel;
        const rangeMaps = new Map<string, Map<string, ICustomRangeForInterceptor>>();
        const segmentModels = [
            ['', dataModel] as const,
            ...dataModel.headerModelMap,
            ...dataModel.footerModelMap,
            ...dataModel.noteModelMap,
        ];
        for (const [segmentId, segmentModel] of segmentModels) {
            const rangeMap = new Map<string, ICustomRangeForInterceptor>();
            for (const range of segmentModel.getBody()?.customRanges ?? []) {
                const workerRange = range as ICustomRangeForInterceptor;
                delete workerRange.active;
                delete workerRange.glyphAscentEm;
                delete workerRange.glyphDescentEm;
                delete workerRange.glyphWidthEm;
                delete workerRange.show;
                if (!rangeMap.has(range.rangeId)) {
                    rangeMap.set(range.rangeId, workerRange);
                }
            }
            rangeMaps.set(segmentId, rangeMap);
        }
        for (const { segmentId, rangeId, presentation } of this._customRangePresentations.values()) {
            const rangeMap = rangeMaps.get(segmentId);
            const range = rangeMap?.get(rangeId);
            if (range != null) {
                Object.assign(range, presentation);
                rangeMap?.delete(rangeId);
            }
        }
    }

    private _updateReferenceStories(
        provider: IDocsWorkerReferenceLayout | null,
        stories: IDocLayoutStartRequest['referenceStories']
    ): void {
        if (provider) {
            if (stories?.body) {
                this._referenceBody ??= provider.registerBody(this._dataModel, this._localeService);
            } else {
                this._referenceBody?.dispose();
                this._referenceBody = undefined;
            }
            if (stories?.headerFooter) {
                this._referenceHeaderFooter ??= provider.registerHeaderFooter(this._dataModel, this._localeService);
            } else {
                this._referenceHeaderFooter?.dispose();
                this._referenceHeaderFooter = undefined;
            }
        }
    }

    private _updateCustomRangePresentations(request: IDocLayoutStartRequest): void {
        if (request.customRangePresentations != null) {
            this._customRangePresentations.clear();
            for (const entry of request.customRangePresentations) {
                const key = getCustomRangePresentationKey(entry);
                if (!this._customRangePresentations.has(key)) {
                    this._customRangePresentations.set(key, entry);
                }
            }
        }
        for (const removal of request.customRangePresentationPatch?.removals ?? []) {
            this._customRangePresentations.delete(getCustomRangePresentationKey(removal));
        }
        for (const entry of request.customRangePresentationPatch?.upserts ?? []) {
            this._customRangePresentations.set(getCustomRangePresentationKey(entry), entry);
        }
    }

    override dispose(): void {
        if (this._disposed) {
            return;
        }
        super.dispose();
        // Mounts and reference registrations must release their resources before the shared model and locale.
        for (const mount of this._mounts.values()) {
            mount.dispose();
        }
        this._mounts.clear();
        this._referenceBody?.dispose();
        this._referenceHeaderFooter?.dispose();
        this._dataModel.dispose();
        this._localeService.dispose();
    }
}
