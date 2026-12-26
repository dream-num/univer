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

import type {
    DateSystem,
    ICellInterceptor,
    IDateGroupContext,
    IDateGroupItem,
    IRange,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import {
    CellValueType,
    createIdentifier,
    Disposable,
    extractPureTextFromCell,
    ILogService,
    IUniverInstanceService,
    prepareDateGroupFilterFormat,
    validateDateGroupSelection,
} from '@univerjs/core';
import type { IDateGroupCandidate, IDateGroupCandidateValue } from '../services/date-group-selection';
import { buildDateGroupCandidates } from '../services/date-group-selection';

export interface IGenerateFilterValuesParams {
    unitId: string;
    subUnitId: string;
    filteredOutRowsByOtherColumns: number[];
    iterateRange: IRange;
    dateSystem: DateSystem;
    dateGroupItems?: IDateGroupItem[];
    sourceVersion: number;
}

export interface IGeneratedFilterValues {
    dateGroupCandidates: IDateGroupCandidate<string>[];
    sourceVersion: number;
}

export interface ISheetsGenerateFilterValuesService {
    getFilterValues(params: IGenerateFilterValuesParams): Promise<IGeneratedFilterValues>;
}
export const SHEETS_GENERATE_FILTER_VALUES_SERVICE_NAME = 'sheets-filter.generate-filter-values.service';
export const ISheetsGenerateFilterValuesService = createIdentifier<ISheetsGenerateFilterValuesService>(SHEETS_GENERATE_FILTER_VALUES_SERVICE_NAME);

export class SheetsGenerateFilterValuesService extends Disposable implements ISheetsGenerateFilterValuesService {
    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @ILogService private readonly _logService: ILogService
    ) {
        super();
    }

    async getFilterValues(params: IGenerateFilterValuesParams): Promise<IGeneratedFilterValues> {
        const workbook = this._univerInstanceService.getUnit<Workbook>(params.unitId);
        const worksheet = workbook?.getSheetBySheetId(params.subUnitId);
        if (!workbook || !worksheet || params.dateSystem !== workbook.getDateSystem()) {
            return { dateGroupCandidates: [], sourceVersion: params.sourceVersion };
        }
        this._logService.debug('[SheetsGenerateFilterValuesService]', 'getFilterValues for', { unitId: params.unitId, subUnitId: params.subUnitId });
        return { dateGroupCandidates: generateDateGroupFilterCandidates(
            worksheet,
            params.iterateRange,
            new Set(params.filteredOutRowsByOtherColumns),
            { dateSystem: workbook.getDateSystem() },
            params.dateGroupItems
        ), sourceVersion: params.sourceVersion };
    }
}

export function generateDateGroupFilterCandidates(
    worksheet: Worksheet,
    iterateRange: IRange,
    filteredOutRowsByOtherColumns: ReadonlySet<number>,
    context: IDateGroupContext,
    selectedGroups: readonly IDateGroupItem[] = []
): IDateGroupCandidate<string>[] {
    const validation = validateDateGroupSelection({ dateGroupItems: selectedGroups });
    if (validation.status === 'invalid') {
        throw new TypeError(validation.reason);
    }
    const values = new Map<string, IDateGroupCandidateValue<string>>();
    const readSerial = createDateGroupSerialReader(worksheet);
    for (const cell of worksheet.iterateByColumn(iterateRange, false, false)) {
        const literal = cell.value ? extractPureTextFromCell(cell.value) : '';
        const serial = readSerial(cell.row, cell.col);
        const key = JSON.stringify([serial, literal]);
        let count = values.get(key)?.count ?? 0;
        for (let offset = 0; offset < (cell.rowSpan ?? 1); offset++) {
            if (!filteredOutRowsByOtherColumns.has(cell.row + offset)) {
                count++;
            }
        }
        values.set(key, { key: literal ? JSON.stringify(literal) : 'empty', literal, serial, count });
    }
    return buildDateGroupCandidates([...values.values()], context, selectedGroups, filteredOutRowsByOtherColumns.size === 0);
}

const DATE_GROUP_VALUE_KEY = 'sheets-filter-ui.date-group-value';
const includeValueInterceptor = (interceptor: ICellInterceptor<unknown, unknown>) => !interceptor.displayOnly;

function createDateGroupSerialReader(worksheet: Worksheet): (row: number, col: number) => number | null {
    const formats = new Map<string, (serial: number) => boolean>();
    return (row, col) => {
        const cell = worksheet.getCellWithFilteredInterceptors(row, col, DATE_GROUP_VALUE_KEY, includeValueInterceptor);
        if (!cell || cell.p || cell.v == null || cell.v === '' || cell.t === CellValueType.STRING ||
            cell.t === CellValueType.FORCE_STRING || cell.t === CellValueType.BOOLEAN) {
            return null;
        }
        const serial = typeof cell.v === 'number' || (cell.t === CellValueType.NUMBER && typeof cell.v === 'string' && cell.v.trim())
            ? Number(cell.v)
            : Number.NaN;
        if (!Number.isFinite(serial)) {
            return null;
        }
        const pattern = worksheet.getComposedCellStyleByCellData(row, col, cell).n?.pattern;
        if (!pattern) {
            return null;
        }
        let accepts = formats.get(pattern);
        if (!accepts) {
            accepts = prepareDateGroupFilterFormat(pattern);
            formats.set(pattern, accepts);
        }
        return accepts(serial) ? serial : null;
    };
}
