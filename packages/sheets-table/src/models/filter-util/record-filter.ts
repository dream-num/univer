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

import type { DateGroupPreparation, ICellInterceptor, IDateGroupContext, RecordValue, Worksheet } from '@univerjs/core';
import {
    CellValueType,
    FilterSelectionMode,
    getRecordValueKey,
    numfmt,
    prepareDateGroupFilter,
    prepareDateGroupFilterFormat,
    RecordValueType,
    validateDateGroupSelection,
} from '@univerjs/core';
import { extractFormulaError } from '@univerjs/engine-formula';
import type { ITableManualFilterItem, ITableRecordFilterItem } from '../../types/type';
import { TableColumnFilterTypeEnum } from '../../types/enum';
import { convertCellDataToString } from '../../util';

/**
 * Formula errors are recognized when the cell retains formula, shared-formula, or intercepted array-formula context.
 */
export function getTableRecordValue(sheet: Worksheet, row: number, column: number): RecordValue {
    const cell = sheet.getCell(row, column);
    const error = extractFormulaError(cell, cell?.isInArrayFormulaRange === true);
    if (error !== null) {
        return { type: RecordValueType.Error, value: error };
    }

    if (!cell) {
        return { type: RecordValueType.Blank };
    }
    if (cell.p) {
        return { type: RecordValueType.String, value: convertCellDataToString(cell) };
    }

    const value = cell.v;
    if (value === null || value === undefined) {
        return { type: RecordValueType.Blank };
    }

    if (cell.t === CellValueType.STRING || cell.t === CellValueType.FORCE_STRING) {
        return { type: RecordValueType.String, value: String(value) };
    }
    if (cell.t === CellValueType.BOOLEAN) {
        return { type: RecordValueType.Boolean, value: getBooleanValue(value) };
    }
    if (cell.t === CellValueType.NUMBER || typeof value === 'number') {
        const numberValue = getFiniteNumberValue(getNumberCellValue(
            sheet,
            row,
            column,
            value,
            cell.t === CellValueType.NUMBER,
            cell.isInArrayFormulaRange === true
        ));
        const pattern = sheet.getComposedCellStyleByCellData(row, column, cell).n?.pattern;
        return pattern && numfmt.getFormatInfo(pattern).isDate
            ? { type: RecordValueType.Date, value: numberValue }
            : { type: RecordValueType.Number, value: numberValue };
    }
    if (typeof value === 'boolean') {
        return { type: RecordValueType.Boolean, value };
    }
    if (typeof value === 'string') {
        return { type: RecordValueType.String, value };
    }

    throw new TypeError('Invalid table record cell value.');
}

export function compileTableRecordFilter(
    filter: ITableRecordFilterItem,
    context?: IDateGroupContext
): (value: RecordValue, dateGroupSerial?: number | null) => boolean {
    validateRecordFilter(filter);
    const groups = prepareTableDateGroups(filter, context);
    const keys = new Set(filter.values.map(getRecordValueKey));
    if (filter.mode === FilterSelectionMode.Include) {
        return (value, dateGroupSerial) => {
            if (keys.has(getRecordValueKey(value))) {
                return true;
            }
            const serial = dateGroupSerial === undefined && value.type === RecordValueType.Date ? value.value : dateGroupSerial;
            return serial != null && !!groups?.matches(serial);
        };
    }
    return (value) => !keys.has(getRecordValueKey(value));
}

function validateRecordFilter(_filter: ITableRecordFilterItem): void {
    const filter = _filter as unknown;
    if (!isRecord(filter) || filter.filterType !== TableColumnFilterTypeEnum.record) {
        throw new TypeError('Invalid table record filter.');
    }
    if ((filter.mode !== FilterSelectionMode.Include && filter.mode !== FilterSelectionMode.Exclude) || !Array.isArray(filter.values)) {
        throw new TypeError('Invalid table record filter.');
    }

    filter.values.forEach((value) => getRecordValueKey(value as RecordValue));
    validateTableDateGroups(_filter);
}

export function cloneTableRecordFilter(filter: ITableRecordFilterItem): ITableRecordFilterItem {
    validateRecordFilter(filter);
    return {
        ...filter,
        filterType: TableColumnFilterTypeEnum.record,
        mode: filter.mode,
        values: filter.values.map((value) => value.type === RecordValueType.Blank ? { type: RecordValueType.Blank } : { ...value }),
        ...(filter.dateGroupItems === undefined ? {} : { dateGroupItems: filter.dateGroupItems.map((item) => ({ ...item })) }),
    };
}

export function validateTableDateGroups(filter: ITableManualFilterItem | ITableRecordFilterItem): void {
    if (filter.dateGroupItems === undefined) {
        return;
    }
    const validation = validateDateGroupSelection(filter);
    if (validation.status === 'invalid') {
        throw new TypeError(validation.reason);
    }
    if (filter.dateGroupItems.length && filter.filterType === TableColumnFilterTypeEnum.record &&
        filter.mode === FilterSelectionMode.Exclude) {
        throw new TypeError('Excluded table values cannot contain date groups.');
    }
}

export function prepareTableDateGroups(
    filter: ITableManualFilterItem | ITableRecordFilterItem,
    context?: IDateGroupContext
): Extract<DateGroupPreparation, { status: 'ready' }> | undefined {
    validateTableDateGroups(filter);
    if (!filter.dateGroupItems?.length) {
        return undefined;
    }
    if (!context) {
        throw new TypeError('Date group filters require an explicit date system.');
    }
    const preparation = prepareDateGroupFilter({ ...filter, dateGroupItems: filter.dateGroupItems }, context);
    if (preparation.status !== 'ready') {
        throw new TypeError(preparation.status === 'invalid' ? preparation.reason : `Unsupported calendar: ${preparation.calendarType}`);
    }
    return preparation;
}

const DATE_GROUP_VALUE_KEY = 'sheets-table.date-group-value';
const includeValueInterceptor = (interceptor: ICellInterceptor<unknown, unknown>) => !interceptor.displayOnly;

/** Read current numeric results without display-only formatting; reuse preparation for one owner evaluation. */
export function createTableDateGroupReader(sheet: Worksheet): (row: number, column: number) => number | null {
    const patterns = new Map<string, (serial: number) => boolean>();
    return (row, column) => {
        const cell = sheet.getCellWithFilteredInterceptors(row, column, DATE_GROUP_VALUE_KEY, includeValueInterceptor);
        if (!cell || cell.p || cell.v == null || cell.v === '' || cell.t === CellValueType.STRING ||
            cell.t === CellValueType.FORCE_STRING || cell.t === CellValueType.BOOLEAN) {
            return null;
        }
        const serial = typeof cell.v === 'number' || (cell.t === CellValueType.NUMBER &&
            typeof cell.v === 'string' && cell.v.trim())
            ? Number(cell.v)
            : Number.NaN;
        if (!Number.isFinite(serial)) {
            return null;
        }
        const pattern = sheet.getComposedCellStyleByCellData(row, column, cell).n?.pattern;
        if (!pattern) {
            return null;
        }
        let accepts = patterns.get(pattern);
        if (!accepts) {
            accepts = prepareDateGroupFilterFormat(pattern);
            patterns.set(pattern, accepts);
        }
        return accepts(serial) ? serial : null;
    };
}

function getBooleanValue(value: unknown): boolean {
    if (value === true || value === 1 || (typeof value === 'string' && value.toUpperCase() === 'TRUE')) {
        return true;
    }
    if (value === false || value === 0 || (typeof value === 'string' && value.toUpperCase() === 'FALSE')) {
        return false;
    }
    throw new TypeError('Invalid table record boolean value.');
}

function getFiniteNumberValue(value: unknown): number {
    const numberValue = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numberValue)) {
        throw new RangeError('Table record numeric values must be finite.');
    }
    return numberValue;
}

function getNumberCellValue(
    sheet: Worksheet,
    row: number,
    column: number,
    value: unknown,
    isNumberCell: boolean,
    isArrayFormulaCell: boolean
): unknown {
    if (!isNumberCell || isArrayFormulaCell) {
        return value;
    }
    return sheet.getCellRaw(row, column)?.v ?? value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
