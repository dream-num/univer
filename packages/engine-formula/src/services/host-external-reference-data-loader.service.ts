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

import type { ICellData, IRange } from '@univerjs/core';
import { Inject, ObjectMatrix } from '@univerjs/core';
import type { IUnitData } from '../basics/common';
import type {
    IFormulaExternalReferenceDataLoader,
    IFormulaExternalReferenceLoadInput,
} from './external-reference-data-loader.service';
import type { IFormulaReferenceDataRequest, IFormulaReferenceDataResponse } from './formula-reference-data.service';
import type { IFormulaUnitReferenceResolution } from './unit-reference-resolver.service';
import { ErrorType } from '../basics/error-type';
import { deserializeRangeWithSheetWithCache } from '../engine/utils/reference-cache';
import { createExternalSyntheticUnitId, ExternalReferenceModel } from '../models/external-reference.model';
import { IFormulaCurrentConfigService } from './current-data.service';
import { IFormulaReferenceDataService } from './formula-reference-data.service';
import { ISuperTableService } from './super-table.service';

export class HostExternalReferenceDataLoader implements IFormulaExternalReferenceDataLoader {
    private _requestCounter = 0;
    private _generation = -1;
    private readonly _inflight = new Map<string, Promise<ErrorType | void>>();
    private readonly _completed = new Set<string>();

    constructor(
        @IFormulaCurrentConfigService private readonly _currentConfigService: IFormulaCurrentConfigService,
        @IFormulaReferenceDataService private readonly _referenceDataService: IFormulaReferenceDataService,
        @Inject(ExternalReferenceModel) private readonly _excelExternalReferenceModel: ExternalReferenceModel,
        @ISuperTableService private readonly _superTableService: ISuperTableService
    ) {}

    async load(input: IFormulaExternalReferenceLoadInput): Promise<ErrorType | void> {
        const generation = this._currentConfigService.getCalculationGeneration();
        if (generation !== this._generation) {
            this._generation = generation;
            this._inflight.clear();
            this._completed.clear();
        }

        const request = this._createRequest(input, generation);
        if (!request) return ErrorType.REF;

        const key = [
            generation,
            request.hostUnitId,
            request.syntheticUnitId,
            input.referenceKind,
            input.token,
        ].join('\0');
        if (this._completed.has(key)) return;
        const existing = this._inflight.get(key);
        if (existing) return existing;

        const pending = this._loadRequest(request, input.resolution, generation)
            .then((result) => {
                if (result == null) this._completed.add(key);
                return result;
            })
            .finally(() => this._inflight.delete(key));
        this._inflight.set(key, pending);
        return pending;
    }

    async loadRuntimeRange(input: {
        hostUnitId: string;
        unitId: string;
        sheetId: string;
        sheetName?: string;
        range: IRange;
    }): Promise<ErrorType | boolean | void> {
        const generation = this._currentConfigService.getCalculationGeneration();
        if (generation !== this._generation) {
            this._generation = generation;
            this._inflight.clear();
            this._completed.clear();
        }
        const resolved = this._resolveRuntimeRange(input);
        if (!resolved) return;

        const { request, resolution } = resolved;
        const range = request.ranges[0]?.range;
        const key = [
            generation,
            request.hostUnitId,
            request.syntheticUnitId,
            'runtime',
            request.ranges[0]?.sheetName,
            range?.startRow,
            range?.endRow,
            range?.startColumn,
            range?.endColumn,
        ].join('\0');
        if (this._completed.has(key)) return false;
        const existing = this._inflight.get(key);
        if (existing) {
            const result = await existing;
            return result == null ? false : result;
        }

        const pending = this._loadRequest(request, resolution, generation)
            .then((result) => {
                if (result == null) this._completed.add(key);
                return result;
            })
            .finally(() => this._inflight.delete(key));
        this._inflight.set(key, pending);
        const result = await pending;
        return result == null ? true : result;
    }

    private _resolveRuntimeRange(input: {
        hostUnitId: string;
        unitId: string;
        sheetId: string;
        sheetName?: string;
        range: IRange;
    }): {
        request: IFormulaReferenceDataRequest;
        resolution: IFormulaUnitReferenceResolution;
    } | undefined {
        const hostResource = this._currentConfigService.getExternalReferences()[input.hostUnitId];
        const hostEntry = Object.entries(hostResource?.references ?? {})
            .find(([, binding]) => binding.sourceUnitId === input.unitId);
        if (hostEntry) {
            const [referenceId, binding] = hostEntry;
            const resolution: IFormulaUnitReferenceResolution = {
                unitId: binding.sourceUnitId,
                unitType: binding.sourceUnitType,
                externalReference: {
                    kind: 'host',
                    qualifier: binding.qualifier,
                    referenceId,
                },
            };
            return {
                resolution,
                request: {
                    requestId: `host-external-request-${++this._requestCounter}`,
                    calculationId: `formula-calculation-${this._generation}`,
                    hostUnitId: input.hostUnitId,
                    referenceId,
                    syntheticUnitId: binding.sourceUnitId,
                    target: {
                        name: binding.qualifier,
                        unitType: binding.sourceUnitType,
                        sourceUnitId: binding.sourceUnitId,
                    },
                    ranges: [{
                        sheetId: input.sheetId,
                        sheetName: this._runtimeRangeSheetName(input),
                        range: input.range,
                    }],
                    requireFresh: true,
                },
            };
        }

        const link = this._excelExternalReferenceModel.get(input.hostUnitId)?.links.find((item) => createExternalSyntheticUnitId(input.hostUnitId, item.slot) === input.unitId);
        if (!link) return;
        const resolution: IFormulaUnitReferenceResolution = {
            unitId: input.unitId,
            unitType: link.target.unitType,
            externalReference: {
                kind: 'ooxml',
                qualifier: String(link.slot),
                slot: link.slot,
            },
        };
        return {
            resolution,
            request: {
                requestId: `ooxml-external-request-${++this._requestCounter}`,
                calculationId: `formula-calculation-${this._generation}`,
                hostUnitId: input.hostUnitId,
                bindingSlot: link.slot,
                syntheticUnitId: input.unitId,
                target: link.target,
                ranges: [{
                    sheetId: input.sheetId,
                    sheetName: this._runtimeRangeSheetName(input)
                        || link.sheetNames.find((item) => item.sheetId === input.sheetId)?.name,
                    range: input.range,
                }],
                requireFresh: true,
            },
        };
    }

    private _runtimeRangeSheetName(input: {
        unitId: string;
        sheetId: string;
        sheetName?: string;
    }): string | undefined {
        if (input.sheetName) return input.sheetName;
        const names = this._currentConfigService.getSheetNameMap()[input.unitId] ?? {};
        return Object.entries(names).find(([, sheetId]) => sheetId === input.sheetId)?.[0];
    }

    private _createRequest(
        input: IFormulaExternalReferenceLoadInput,
        generation: number
    ): IFormulaReferenceDataRequest | undefined {
        const external = input.resolution.externalReference;
        if (!external) return;

        const rangeRequest = input.referenceKind === 'table'
            ? { tableName: input.tableName }
            : this._createA1RangeRequest(input.token);
        if (!rangeRequest) return;

        if (external.kind === 'host') {
            const resource = this._currentConfigService.getExternalReferences()[input.hostUnitId];
            const binding = external.referenceId
                ? resource?.references[external.referenceId]
                : undefined;
            if (!binding) return;
            return {
                requestId: `host-external-request-${++this._requestCounter}`,
                calculationId: `formula-calculation-${generation}`,
                hostUnitId: input.hostUnitId,
                referenceId: external.referenceId,
                syntheticUnitId: binding.sourceUnitId,
                target: {
                    name: binding.qualifier,
                    unitType: binding.sourceUnitType,
                    sourceUnitId: binding.sourceUnitId,
                },
                ranges: [rangeRequest],
                requireFresh: true,
            };
        }

        const slot = external.slot;
        if (slot == null) return;
        const binding = this._excelExternalReferenceModel.resolveBinding(input.hostUnitId, String(slot));
        if (binding.status !== 'resolved') return;
        return {
            requestId: `ooxml-external-request-${++this._requestCounter}`,
            calculationId: `formula-calculation-${generation}`,
            hostUnitId: input.hostUnitId,
            bindingSlot: slot,
            syntheticUnitId: input.resolution.unitId,
            target: binding.link.target,
            ranges: [rangeRequest],
            requireFresh: true,
        };
    }

    private _createA1RangeRequest(token: string): IFormulaReferenceDataRequest['ranges'][number] | undefined {
        try {
            const { sheetName, range } = deserializeRangeWithSheetWithCache(token);
            if (
                !sheetName ||
                !Number.isFinite(range.startRow) ||
                !Number.isFinite(range.endRow) ||
                !Number.isFinite(range.startColumn) ||
                !Number.isFinite(range.endColumn)
            ) {
                return;
            }
            return { sheetName, range };
        } catch {

        }
    }

    private async _loadRequest(
        request: IFormulaReferenceDataRequest,
        resolution: IFormulaUnitReferenceResolution,
        generation: number
    ): Promise<ErrorType | void> {
        const response = await this._referenceDataService.readData(request);
        if (
            generation !== this._currentConfigService.getCalculationGeneration()
            || response.calculationId !== request.calculationId
        ) {
            return ErrorType.NA;
        }
        if (response.error) {
            return response.error as ErrorType;
        }
        if (response.sheets.length === 0) {
            return ErrorType.NA;
        }

        this._materialize(response, resolution);
    }

    private _materialize(
        response: IFormulaReferenceDataResponse,
        resolution: IFormulaUnitReferenceResolution
    ): void {
        const unitData = this._currentConfigService.getUnitData();
        const sheetNameMap = this._currentConfigService.getSheetNameMap();
        const unitNameMap = this._currentConfigService.getUnitNameMap();
        const sheets: IUnitData[string] = Object.assign(Object.create(null), unitData[resolution.unitId]);
        const names: Record<string, string> = Object.assign(Object.create(null), sheetNameMap[resolution.unitId]);

        for (const responseSheet of response.sheets) {
            this._materializeSheet(sheets, responseSheet);
            names[responseSheet.name] = responseSheet.sheetId;
        }

        unitData[resolution.unitId] = sheets;
        sheetNameMap[resolution.unitId] = names;
        unitNameMap[resolution.unitId] = {
            name: unitNameMap[resolution.unitId]?.name ?? resolution.externalReference?.qualifier ?? resolution.unitId,
            unitType: resolution.unitType!,
        };
        this._currentConfigService.registerUnitData(unitData as IUnitData);
        this._currentConfigService.registerSheetNameMap(sheetNameMap);
        this._currentConfigService.registerUnitNameMap(unitNameMap);

        for (const table of response.tables ?? []) {
            this._superTableService.registerTable(resolution.unitId, table.name, {
                sheetId: table.sheetId,
                range: table.range,
                titleMap: new Map(table.columns.map((column, index) => [column, index])),
                showHeader: table.showHeader,
            });
        }
    }

    private _materializeSheet(
        sheets: IUnitData[string],
        responseSheet: IFormulaReferenceDataResponse['sheets'][number]
    ): void {
        const current = sheets[responseSheet.sheetId];
        const cellData = current?.cellData ?? new ObjectMatrix<ICellData>();
        for (const { row, column, cell } of responseSheet.cells) {
            cellData.setValue(row, column, {
                ...cellData.getValue(row, column),
                ...cell,
            });
        }
        sheets[responseSheet.sheetId] = {
            cellData,
            rowCount: Math.max(current?.rowCount ?? 0, responseSheet.rowCount),
            columnCount: Math.max(current?.columnCount ?? 0, responseSheet.columnCount),
            rowData: current?.rowData ?? {},
            columnData: current?.columnData ?? {},
        };
    }
}
