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

import type { IUnitRange } from '@univerjs/core';
import { Disposable, Inject, UniverError, UniverErrorCode } from '@univerjs/core';
import type { IFormulaDatasetConfig } from '../basics/common';
import type { IFormulaReferenceDataRequest, IFormulaReferenceDataResponse } from './formula-reference-data.service';
import { ExternalReferenceOverlayModel } from '../models/external-reference-overlay.model';
import { FormulaDataModel } from '../models/formula-data.model';
import { createUnavailableReferenceDataResponse, IFormulaReferenceDataService } from './formula-reference-data.service';
import { normalizeFormulaUnitName } from './unit-reference-resolver.service';

export interface IExternalReferencePrefetchLimits {
    maxCells: number;
    maxBytes: number;
    concurrency: number;
    timeoutMs: number;
}

export interface IExternalReferencePrefetchResult {
    responses: IFormulaReferenceDataResponse[];
    dirtyRanges: Array<{ unitId: string; sheetId: string; range: NonNullable<IFormulaReferenceDataRequest['ranges'][number]['range']> }>;
    discarded: number;
}

const DEFAULT_LIMITS: IExternalReferencePrefetchLimits = {
    maxCells: 100_000,
    maxBytes: 5_000_000,
    concurrency: 4,
    timeoutMs: 15_000,
};

export class ExternalReferencePrefetchService extends Disposable {
    private readonly _inflight = new Map<string, Promise<IFormulaReferenceDataResponse>>();
    private readonly _latestCalculation = new Map<string, string>();

    constructor(
        @IFormulaReferenceDataService private readonly _referenceDataService: IFormulaReferenceDataService,
        @Inject(ExternalReferenceOverlayModel) private readonly _overlayModel: ExternalReferenceOverlayModel,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel
    ) {
        super();
    }

    async prefetch(
        requests: IFormulaReferenceDataRequest[],
        config: IFormulaDatasetConfig,
        limits: Partial<IExternalReferencePrefetchLimits> = {}
    ): Promise<IExternalReferencePrefetchResult> {
        this._hydrateLiveUnits(config);
        const effectiveLimits = { ...DEFAULT_LIMITS, ...limits };
        const merged = mergeRequests(requests).map((request) => ({
            ...request,
            ranges: request.ranges.filter((item) =>
                !item.range || !this._overlayModel.isRangeCovered(
                    request.syntheticUnitId,
                    item.sheetId ?? item.sheetName,
                    item.range
                )
            ),
        })).filter((request) => request.ranges.length > 0);
        validateLimits(merged, effectiveLimits);
        for (const request of merged) this._latestCalculation.set(request.hostUnitId, request.calculationId);

        const responses: IFormulaReferenceDataResponse[] = [];
        const dirtyRanges: IExternalReferencePrefetchResult['dirtyRanges'] = [];
        let discarded = 0;
        let cursor = 0;
        const workers = Array.from({ length: Math.min(effectiveLimits.concurrency, merged.length) }, async () => {
            while (cursor < merged.length) {
                const request = merged[cursor++];
                const response = this._hasWorkerLiveUnit(request, config)
                    ? createWorkerLiveResponse(request)
                    : await this._readWithInflight(request, effectiveLimits.timeoutMs);
                if (this._latestCalculation.get(request.hostUnitId) !== request.calculationId
                    || response.calculationId !== request.calculationId) {
                    discarded++;
                    continue;
                }
                responses.push(response);
                if (response.source !== 'worker-live') {
                    const ranges = this._overlayModel.apply(request, response);
                    this._overlayModel.enforceLimits(effectiveLimits.maxCells, effectiveLimits.maxBytes);
                    for (const item of ranges) dirtyRanges.push({ unitId: request.syntheticUnitId, ...item });
                }
            }
        });
        await Promise.all(workers);
        this._overlayModel.materialize(config);
        return { responses, dirtyRanges, discarded };
    }

    cancelHost(hostUnitId: string, nextCalculationId: string): void {
        this._latestCalculation.set(hostUnitId, nextCalculationId);
    }

    getInflightCount(): number {
        return this._inflight.size;
    }

    drainDirtyRanges(): IUnitRange[] {
        return this._overlayModel.drainDirtyRanges();
    }

    override dispose(): void {
        super.dispose();
        this._inflight.clear();
        this._latestCalculation.clear();
    }

    private _hydrateLiveUnits(config: IFormulaDatasetConfig): void {
        const liveData = this._formulaDataModel.getCalculateData();
        config.allUnitData = { ...config.allUnitData, ...liveData.allUnitData };
        config.unitSheetNameMap = { ...config.unitSheetNameMap, ...liveData.unitSheetNameMap };
        config.unitStylesData = { ...config.unitStylesData, ...liveData.unitStylesData };
        config.unitNameMap = { ...config.unitNameMap, ...liveData.unitNameMap };
    }

    private _hasWorkerLiveUnit(request: IFormulaReferenceDataRequest, config: IFormulaDatasetConfig): boolean {
        const allUnitData = config.allUnitData ?? {};
        if (
            request.target.liveUnitId
            && request.target.liveUnitId !== request.syntheticUnitId
            && allUnitData[request.target.liveUnitId]
        ) {
            return true;
        }
        const candidates = Object.entries(config.unitNameMap ?? {}).filter(([unitId, item]) =>
            unitId !== request.syntheticUnitId
            && !unitId.startsWith('external:')
            && !!allUnitData[unitId]
            && item.unitType === request.target.unitType
        );
        const exactName = request.target.name.toLowerCase();
        const exactMatches = candidates.filter(([, item]) => item.name.toLowerCase() === exactName);
        if (exactMatches.length > 0) return exactMatches.length === 1;
        const normalizedName = normalizeFormulaUnitName(request.target.name);
        return candidates.filter(([, item]) => normalizeFormulaUnitName(item.name) === normalizedName).length === 1;
    }

    private _readWithInflight(request: IFormulaReferenceDataRequest, timeoutMs: number): Promise<IFormulaReferenceDataResponse> {
        const key = requestKey(request);
        const existing = this._inflight.get(key);
        if (existing) {
            return existing.then((response) => ({ ...response, requestId: request.requestId, calculationId: request.calculationId }));
        }
        const read = Promise.race([
            this._referenceDataService.readData(request),
            new Promise<IFormulaReferenceDataResponse>((resolve) => {
                setTimeout(() => resolve(createUnavailableReferenceDataResponse(request)), timeoutMs);
            }),
        ]).finally(() => this._inflight.delete(key));
        this._inflight.set(key, read);
        return read;
    }
}

function mergeRequests(requests: IFormulaReferenceDataRequest[]): IFormulaReferenceDataRequest[] {
    const merged = new Map<string, IFormulaReferenceDataRequest>();
    for (const request of requests) {
        const key = `${request.hostUnitId}\0${request.bindingSlot}\0${request.calculationId}`;
        const current = merged.get(key);
        if (!current) {
            merged.set(key, { ...request, ranges: [...request.ranges] });
            continue;
        }
        for (const range of request.ranges) {
            if (!current.ranges.some((item) => JSON.stringify(item) === JSON.stringify(range))) current.ranges.push(range);
        }
    }
    return Array.from(merged.values());
}

function validateLimits(requests: IFormulaReferenceDataRequest[], limits: IExternalReferencePrefetchLimits): void {
    let cells = 0;
    for (const request of requests) {
        for (const item of request.ranges) {
            if (item.range) cells += (item.range.endRow - item.range.startRow + 1) * (item.range.endColumn - item.range.startColumn + 1);
        }
    }
    if (cells > limits.maxCells) {
        throw new UniverError(
            UniverErrorCode.FORMULA_REFERENCE,
            'External formula prefetch cell limit exceeded'
        );
    }
    if (JSON.stringify(requests).length > limits.maxBytes) {
        throw new UniverError(
            UniverErrorCode.FORMULA_REFERENCE,
            'External formula prefetch byte limit exceeded'
        );
    }
}

function requestKey(request: IFormulaReferenceDataRequest): string {
    return `${request.hostUnitId}\0${request.bindingSlot}\0${JSON.stringify(request.ranges)}`;
}

function createWorkerLiveResponse(request: IFormulaReferenceDataRequest): IFormulaReferenceDataResponse {
    return {
        requestId: request.requestId,
        calculationId: request.calculationId,
        source: 'worker-live',
        freshness: 'fresh',
        sheets: [],
    };
}
