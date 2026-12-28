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

import type { ICellData, IDisposable, IRange } from '@univerjs/core';
import { createIdentifier, Disposable } from '@univerjs/core';
import type { FormulaUnitType } from '../basics/common';

export type FormulaReferenceDataSource = 'worker-live' | 'main-live' | 'provider' | 'ooxml-cache' | 'unavailable';
export type FormulaReferenceDataFreshness = 'fresh' | 'stale' | 'unavailable';

export interface IFormulaReferenceDataRangeRequest {
    sheetName?: string;
    sheetId?: string;
    tableName?: string;
    range?: IRange;
}

export interface IFormulaReferenceDataRequest {
    requestId: string;
    calculationId: string;
    hostUnitId: string;
    bindingSlot?: number;
    referenceId?: string;
    syntheticUnitId: string;
    target: {
        name: string;
        unitType: FormulaUnitType;
        sourceUnitId?: string;
        uri?: string;
        liveUnitId?: string;
    };
    ranges: IFormulaReferenceDataRangeRequest[];
    /** Defaults to true. Set false only when the caller explicitly accepts cached stale values. */
    requireFresh?: boolean;
}

export interface IFormulaReferenceDataCell {
    row: number;
    column: number;
    cell: ICellData;
}

export interface IFormulaReferenceDataSheet {
    name: string;
    sheetId: string;
    rowCount: number;
    columnCount: number;
    coverage: IRange[];
    cells: IFormulaReferenceDataCell[];
}

export interface IFormulaReferenceDataTable {
    name: string;
    sheetId: string;
    range: IRange;
    columns: string[];
    showHeader?: boolean;
}

export interface IFormulaReferenceDataResponse {
    requestId: string;
    calculationId: string;
    source: FormulaReferenceDataSource;
    freshness: FormulaReferenceDataFreshness;
    revision?: string;
    sheets: IFormulaReferenceDataSheet[];
    tables?: IFormulaReferenceDataTable[];
    error?: '#N/A' | '#REF!' | '#CYCLE!';
}

export interface IFormulaReferenceDataService {
    readData(request: IFormulaReferenceDataRequest): Promise<IFormulaReferenceDataResponse>;
}

export const IFormulaReferenceDataService = createIdentifier<IFormulaReferenceDataService>('univer-pro.formula.reference-data-service');

export interface IFormulaReferenceDataProvider {
    readonly id: string;
    readonly priority?: number;
    canRead(request: IFormulaReferenceDataRequest): boolean;
    readData(request: IFormulaReferenceDataRequest): Promise<IFormulaReferenceDataResponse | undefined>;
}

export interface IFormulaReferenceDataProviderRegistry {
    register(provider: IFormulaReferenceDataProvider): IDisposable;
    getProviders(request: IFormulaReferenceDataRequest): IFormulaReferenceDataProvider[];
}

export const IFormulaReferenceDataProviderRegistry = createIdentifier<IFormulaReferenceDataProviderRegistry>('univer-pro.formula.reference-data-provider-registry');

export class FormulaReferenceDataProviderRegistry extends Disposable implements IFormulaReferenceDataProviderRegistry {
    private readonly _providers = new Map<string, IFormulaReferenceDataProvider>();

    register(provider: IFormulaReferenceDataProvider): IDisposable {
        this._providers.set(provider.id, provider);
        return {
            dispose: () => {
                if (this._providers.get(provider.id) === provider) {
                    this._providers.delete(provider.id);
                }
            },
        };
    }

    getProviders(request: IFormulaReferenceDataRequest): IFormulaReferenceDataProvider[] {
        return Array.from(this._providers.values())
            .filter((provider) => provider.canRead(request))
            .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    }

    override dispose(): void {
        super.dispose();
        this._providers.clear();
    }
}

export function createUnavailableReferenceDataResponse(
    request: IFormulaReferenceDataRequest,
    error: '#N/A' | '#REF!' | '#CYCLE!' = '#N/A'
): IFormulaReferenceDataResponse {
    return {
        requestId: request.requestId,
        calculationId: request.calculationId,
        source: 'unavailable',
        freshness: 'unavailable',
        sheets: [],
        error,
    };
}
