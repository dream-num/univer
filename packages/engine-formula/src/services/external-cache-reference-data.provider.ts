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

import { CellValueType, Inject } from '@univerjs/core';
import type {
    IFormulaReferenceDataProvider,
    IFormulaReferenceDataRequest,
    IFormulaReferenceDataResponse,
    IFormulaReferenceDataSheet,
} from './formula-reference-data.service';
import { ExternalReferenceModel } from '../models/external-reference.model';

export class ExternalCacheReferenceDataProvider implements IFormulaReferenceDataProvider {
    readonly id = 'ooxml-external-cache';
    readonly priority = -100;

    constructor(@Inject(ExternalReferenceModel) private readonly _externalReferenceModel: ExternalReferenceModel) {}

    canRead(request: IFormulaReferenceDataRequest): boolean {
        const binding = this._externalReferenceModel.resolveBinding(request.hostUnitId, String(request.bindingSlot));
        return binding.status === 'resolved'
            && binding.link.cache?.complete === true
            && (request.requireFresh === false || binding.link.cache.freshness === 'fresh');
    }

    async readData(request: IFormulaReferenceDataRequest): Promise<IFormulaReferenceDataResponse | undefined> {
        const binding = this._externalReferenceModel.resolveBinding(request.hostUnitId, String(request.bindingSlot));
        if (
            binding.status !== 'resolved'
            || binding.link.cache?.complete !== true
            || (request.requireFresh !== false && binding.link.cache.freshness !== 'fresh')
        ) {
            return undefined;
        }
        const cache = binding.link.cache;
        const sheets: IFormulaReferenceDataSheet[] = [];
        for (const requested of request.ranges) {
            const cachedSheet = cache.sheets.find((sheet) =>
                (requested.sheetId && sheet.sheetId === requested.sheetId)
                || (requested.sheetName && sheet.name.toLowerCase() === requested.sheetName.toLowerCase())
            );
            if (!cachedSheet) {
                continue;
            }
            if (requested.range && !rangeIsCovered(requested.range, cachedSheet.coverage)) {
                continue;
            }
            const coverage = requested.range ? [requested.range] : cachedSheet.coverage;
            sheets.push({
                name: cachedSheet.name,
                sheetId: cachedSheet.sheetId ?? cachedSheet.name,
                rowCount: cachedSheet.rowCount ?? maxEnd(coverage, 'endRow') + 1,
                columnCount: cachedSheet.columnCount ?? maxEnd(coverage, 'endColumn') + 1,
                coverage,
                cells: cachedSheet.cells.map((cell) => ({
                    row: cell.row,
                    column: cell.column,
                    cell: {
                        v: cell.value as IFormulaReferenceDataSheet['cells'][number]['cell']['v'],
                        t: cell.valueType ?? inferCellValueType(cell.value),
                    },
                })),
            });
        }
        if (sheets.length === 0) {
            return undefined;
        }
        return {
            requestId: request.requestId,
            calculationId: request.calculationId,
            source: 'ooxml-cache',
            freshness: cache.freshness,
            revision: cache.revision,
            sheets,
        };
    }
}

function rangeIsCovered(
    requested: { startRow: number; endRow: number; startColumn: number; endColumn: number },
    coverage: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }>
): boolean {
    for (let row = requested.startRow; row <= requested.endRow; row++) {
        for (let column = requested.startColumn; column <= requested.endColumn; column++) {
            if (!coverage.some((range) =>
                row >= range.startRow && row <= range.endRow &&
                column >= range.startColumn && column <= range.endColumn
            )) {
                return false;
            }
        }
    }
    return true;
}

function maxEnd(ranges: Array<{ endRow: number; endColumn: number }>, key: 'endRow' | 'endColumn'): number {
    return ranges.reduce((max, range) => Math.max(max, range[key]), 0);
}

function inferCellValueType(value: unknown): CellValueType {
    if (typeof value === 'number') return CellValueType.NUMBER;
    if (typeof value === 'boolean') return CellValueType.BOOLEAN;
    return CellValueType.STRING;
}
