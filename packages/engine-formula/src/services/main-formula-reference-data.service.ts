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

import type { IRange } from '@univerjs/core';
import { Inject } from '@univerjs/core';
import type { IUnitData, IUnitSheetNameMap } from '../basics/common';
import type {
    IFormulaReferenceDataRangeRequest,
    IFormulaReferenceDataRequest,
    IFormulaReferenceDataResponse,
    IFormulaReferenceDataService,
    IFormulaReferenceDataSheet,
    IFormulaReferenceDataTable,
} from './formula-reference-data.service';
import { FormulaDataModel } from '../models/formula-data.model';
import {
    createUnavailableReferenceDataResponse,
    IFormulaReferenceDataProviderRegistry,
} from './formula-reference-data.service';
import { ISuperTableService } from './super-table.service';
import { normalizeFormulaUnitName } from './unit-reference-resolver.service';

export class MainFormulaReferenceDataService implements IFormulaReferenceDataService {
    constructor(
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @ISuperTableService private readonly _superTableService: ISuperTableService,
        @IFormulaReferenceDataProviderRegistry
        private readonly _providerRegistry: IFormulaReferenceDataProviderRegistry
    ) {}

    async readData(request: IFormulaReferenceDataRequest): Promise<IFormulaReferenceDataResponse> {
        const providers = this._providerRegistry.getProviders(request);
        const preferProviders = !!request.target.sourceUnitId && providers.length > 0;
        if (preferProviders) {
            const response = await readFromProviders(request, providers);
            if (response) return response;
        }

        const calculationData = this._formulaDataModel.getCalculateData();
        const liveUnitId = resolveLiveUnitId(request, calculationData.unitNameMap, calculationData.allUnitData);
        if (liveUnitId) {
            const sheets = this._readLiveSheets(
                request,
                liveUnitId,
                calculationData.allUnitData,
                calculationData.unitSheetNameMap
            );
            const tables = this._readLiveTables(request, liveUnitId);
            if (sheets.length > 0) {
                return {
                    requestId: request.requestId,
                    calculationId: request.calculationId,
                    source: 'main-live',
                    freshness: 'fresh',
                    sheets,
                    tables,
                };
            }
        }

        if (!preferProviders) {
            const response = await readFromProviders(request, providers);
            if (response) return response;
        }
        return createUnavailableReferenceDataResponse(request);
    }

    private _readLiveTables(
        request: IFormulaReferenceDataRequest,
        liveUnitId: string
    ): IFormulaReferenceDataTable[] {
        const result: IFormulaReferenceDataTable[] = [];
        for (const requested of request.ranges) {
            if (!requested.tableName) continue;
            const table = Array.from(this._superTableService.getTableMap(liveUnitId)?.entries() ?? [])
                .find(([name]) => name.toLowerCase() === requested.tableName?.toLowerCase());
            if (!table) continue;
            const [name, data] = table;
            result.push({
                name,
                sheetId: data.sheetId,
                range: data.range,
                columns: Array.from(data.titleMap?.entries() ?? [])
                    .sort((left, right) => left[1] - right[1])
                    .map(([column]) => column),
                showHeader: data.showHeader,
            });
        }
        return result;
    }

    private _readLiveSheets(
        request: IFormulaReferenceDataRequest,
        liveUnitId: string,
        unitData: IUnitData,
        unitSheetNameMap: IUnitSheetNameMap
    ): IFormulaReferenceDataSheet[] {
        const sheets: IFormulaReferenceDataSheet[] = [];
        for (const requested of request.ranges) {
            const resolved = this._resolveLiveRange(liveUnitId, requested, unitData, unitSheetNameMap);
            if (!resolved) continue;
            const { sheetId, sheetName, range } = resolved;
            const sheet = unitData[liveUnitId]?.[sheetId];
            if (!sheet) continue;
            const cells: IFormulaReferenceDataSheet['cells'] = [];
            for (let row = range.startRow; row <= range.endRow; row++) {
                for (let column = range.startColumn; column <= range.endColumn; column++) {
                    const cell = sheet.cellData.getValue(row, column);
                    if (cell != null) cells.push({ row, column, cell });
                }
            }
            sheets.push({
                name: sheetName,
                sheetId,
                rowCount: sheet.rowCount,
                columnCount: sheet.columnCount,
                coverage: [range],
                cells,
            });
        }
        return sheets;
    }

    private _resolveLiveRange(
        liveUnitId: string,
        request: IFormulaReferenceDataRangeRequest,
        unitData: IUnitData,
        unitSheetNameMap: IUnitSheetNameMap
    ): { sheetId: string; sheetName: string; range: IRange } | undefined {
        if (request.tableName) {
            return resolveLiveTableRange(
                liveUnitId,
                request.tableName,
                unitSheetNameMap,
                this._superTableService
            );
        }
        return resolveLiveSheetRange(liveUnitId, request, unitData, unitSheetNameMap);
    }
}

async function readFromProviders(
    request: IFormulaReferenceDataRequest,
    providers: ReturnType<IFormulaReferenceDataProviderRegistry['getProviders']>
): Promise<IFormulaReferenceDataResponse | undefined> {
    for (const provider of providers) {
        const response = await provider.readData(request);
        if (!response) continue;
        if (response.freshness === 'stale' && request.requireFresh !== false) continue;
        return response.source === 'ooxml-cache' || response.source === 'unavailable'
            ? response
            : { ...response, source: 'provider' };
    }
}

function resolveLiveTableRange(
    liveUnitId: string,
    tableName: string,
    unitSheetNameMap: IUnitSheetNameMap,
    superTableService: ISuperTableService
): { sheetId: string; sheetName: string; range: IRange } | undefined {
    const tableMap = superTableService.getTableMap(liveUnitId);
    const table = Array.from(tableMap?.entries() ?? [])
        .find(([name]) => name.toLowerCase() === tableName.toLowerCase())?.[1];
    if (!table) return undefined;
    const sheetName = Object.entries(unitSheetNameMap[liveUnitId] ?? {})
        .find(([, sheetId]) => sheetId === table.sheetId)?.[0] ?? table.sheetId;
    return { sheetId: table.sheetId, sheetName, range: table.range };
}

function resolveLiveSheetRange(
    liveUnitId: string,
    request: IFormulaReferenceDataRangeRequest,
    unitData: IUnitData,
    unitSheetNameMap: IUnitSheetNameMap
): { sheetId: string; sheetName: string; range: IRange } | undefined {
    const sheetNames = unitSheetNameMap[liveUnitId] ?? {};
    const sheetId = request.sheetId ?? (request.sheetName
        ? Object.entries(sheetNames).find(([name]) => name.toLowerCase() === request.sheetName?.toLowerCase())?.[1]
        : undefined);
    if (!sheetId || !request.range || !unitData[liveUnitId]?.[sheetId]) return undefined;
    const sheetName = request.sheetName
        ?? Object.entries(sheetNames).find(([, id]) => id === sheetId)?.[0]
        ?? sheetId;
    return { sheetId, sheetName, range: request.range };
}

function resolveLiveUnitId(
    request: IFormulaReferenceDataRequest,
    unitNameMap: Record<string, { name: string; unitType: unknown }>,
    unitData: IUnitData
): string | undefined {
    if (request.target.sourceUnitId && unitData[request.target.sourceUnitId]) {
        return request.target.sourceUnitId;
    }
    if (request.target.liveUnitId && unitData[request.target.liveUnitId]) {
        return request.target.liveUnitId;
    }
    const candidates = Object.entries(unitNameMap).filter(
        ([unitId, item]) => !!unitData[unitId] && item.unitType === request.target.unitType
    );
    const normalized = request.target.name.toLowerCase();
    const exactMatches = candidates.filter(([, item]) => item.name.toLowerCase() === normalized);
    const matches =
        exactMatches.length > 0
            ? exactMatches
            : candidates.filter(
                ([, item]) => normalizeFormulaUnitName(item.name) === normalizeFormulaUnitName(request.target.name)
            );
    return matches.length === 1 ? matches[0][0] : undefined;
}
