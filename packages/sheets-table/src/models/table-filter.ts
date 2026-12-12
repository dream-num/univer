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

import type { ICellData, IDateGroupContext, IStyleData, Nullable, Worksheet } from '@univerjs/core';
import { ColorKit, DateSystem, DEFAULT_STYLES, getColorStyle, Tools } from '@univerjs/core';
import type { SheetsTableButtonStateEnum } from '../types/enum';
import type { ICalculatedOptions, ITableFilterItem, ITableFilterJSON, ITableRange } from '../types/type';
import { TABLE_FILTER_EMPTY_VALUE } from '../const';
import { SheetsTableSortStateEnum, TableColumnFilterTypeEnum, TableConditionTypeEnum } from '../types/enum';
import { getTableFilterState, isColorTableFilter, isConditionFilter } from '../util';
import { getCellValueWithConditionType, getConditionExecuteFunc, isNumberDynamicFilter } from './filter-util/condition';
import {
    cloneTableRecordFilter,
    compileTableRecordFilter,
    createTableDateGroupReader,
    getTableRecordValue,
    prepareTableDateGroups,
    validateTableDateGroups,
} from './filter-util/record-filter';

export function cloneTableFilter(filter: ITableFilterItem | undefined): ITableFilterItem | undefined {
    if (filter?.filterType === TableColumnFilterTypeEnum.record) {
        return cloneTableRecordFilter(filter);
    }
    if (filter?.filterType === TableColumnFilterTypeEnum.manual && filter.dateGroupItems !== undefined) {
        validateTableDateGroups(filter);
        return { ...filter, values: [...filter.values], dateGroupItems: filter.dateGroupItems.map((item) => ({ ...item })) };
    }
    return filter ? Tools.deepClone(filter) : undefined;
}

export class TableFilters {
    private _tableColumnFilterList: (ITableFilterItem | undefined)[];
    private _tableSortInfo?: { columnIndex: number; sortState: SheetsTableSortStateEnum };
    private _filterOutRows = new Set<number>();
    constructor() {
        this._tableColumnFilterList = [];
    }

    setColumnFilter(columnIndex: number, filter: ITableFilterItem | undefined) {
        this._tableColumnFilterList[columnIndex] = cloneTableFilter(filter);
    }

    get hasUnsupportedCriteria(): boolean {
        return this._tableColumnFilterList.some((filter) => (
            (filter?.filterType === TableColumnFilterTypeEnum.manual || filter?.filterType === TableColumnFilterTypeEnum.record) &&
            !!filter.dateGroupItems?.length && filter.calendarType !== undefined &&
            filter.calendarType !== 'none' && filter.calendarType !== 'gregorian'
        ));
    }

    canSetColumnFilter(
        columnIndex: number,
        filter: ITableFilterItem | undefined,
        context?: IDateGroupContext,
        allowUnsupported = false
    ): boolean {
        try {
            const filters = this._tableColumnFilterList.slice();
            filters[columnIndex] = cloneTableFilter(filter);
            for (const item of filters) {
                if (item?.filterType === TableColumnFilterTypeEnum.record || item?.filterType === TableColumnFilterTypeEnum.manual) {
                    if (allowUnsupported && item.dateGroupItems?.length && item.calendarType !== undefined &&
                        item.calendarType !== 'none' && item.calendarType !== 'gregorian') {
                        continue;
                    }
                    prepareTableDateGroups(item, context);
                }
            }
            return true;
        } catch (error) {
            if (error instanceof TypeError || error instanceof RangeError) {
                return false;
            }
            throw error;
        }
    }

    setSortState(columnIndex: number, sortState: SheetsTableSortStateEnum) {
        this._tableSortInfo = { columnIndex, sortState };
    }

    setSortInfo(sortInfo: ITableFilterJSON['tableSortInfo']) {
        this._tableSortInfo = sortInfo;
    }

    getColumnFilter(columnIndex: number): ITableFilterItem | undefined {
        const filter = this._tableColumnFilterList[columnIndex];
        return cloneTableFilter(filter);
    }

    getFilterState(columnIndex: number): SheetsTableButtonStateEnum {
        const sortState = this._tableSortInfo?.columnIndex === columnIndex ? this._tableSortInfo.sortState : SheetsTableSortStateEnum.None;
        return getTableFilterState(this._tableColumnFilterList[columnIndex], sortState);
    }

    getSortState() {
        return this._tableSortInfo ?? {};
    }

    getFilterStates(range: ITableRange): SheetsTableButtonStateEnum[] {
        const states = [];
        const { startColumn, endColumn } = range;
        for (let i = startColumn; i <= endColumn; i++) {
            states.push(this.getFilterState(i - startColumn));
        }
        return states;
    }

    getFilterOutRows() {
        return this._filterOutRows;
    }

    setFilterOutRows(rows: Iterable<number>) {
        this._filterOutRows = new Set(rows);
    }

    doFilter(sheet: Worksheet, range: ITableRange, dateSystem?: DateSystem) {
        const filterOutRows = new Set<number>();
        const tableColumnFilterList = this._tableColumnFilterList;
        for (let i = 0; i < tableColumnFilterList.length; i++) {
            const filter = tableColumnFilterList[i];
            if (filter) {
                this.doColumnFilter(sheet, range, i, filterOutRows, dateSystem);
            }
        }
        this._filterOutRows = filterOutRows;
        return filterOutRows;
    }

    doColumnFilter(sheet: Worksheet, range: ITableRange, columnIndex: number, filterOutRows: Set<number>, dateSystem?: DateSystem) {
        const filter = this._tableColumnFilterList[columnIndex];
        if (filter && sheet) {
            const { startRow, endRow, startColumn } = range;
            const column = startColumn + columnIndex;
            const context = dateSystem === undefined ? undefined : { dateSystem };
            if (filter.filterType === TableColumnFilterTypeEnum.record) {
                const executeRecordFilter = compileTableRecordFilter(filter, context);
                const readSerial = filter.dateGroupItems?.length ? createTableDateGroupReader(sheet) : undefined;
                for (let row = startRow; row <= endRow; row++) {
                    if (!executeRecordFilter(getTableRecordValue(sheet, row, column), readSerial?.(row, column))) {
                        filterOutRows.add(row);
                    }
                }
                return;
            }
            const executeFunc = this.getExecuteFunc(sheet, range, columnIndex, filter, context);
            const readSerial = filter.filterType === TableColumnFilterTypeEnum.manual && filter.dateGroupItems?.length
                ? createTableDateGroupReader(sheet)
                : undefined;
            for (let row = startRow; row <= endRow; row++) {
                if (isColorTableFilter(filter)) {
                    const cellData = sheet.getCell(row, column);
                    const cellStyle = sheet.getComposedCellStyleByCellData(row, column, cellData);
                    if (!executeFunc(cellStyle)) {
                        filterOutRows.add(row);
                    }
                    continue;
                }

                const conditionType = isConditionFilter(filter) ? filter.filterInfo.conditionType : TableConditionTypeEnum.String;
                const cellValue = getCellValueWithConditionType(sheet, row, column, conditionType, dateSystem ?? DateSystem.Date1900);
                if (!executeFunc(cellValue, readSerial?.(row, column))) {
                    filterOutRows.add(row);
                }
            }
        }
    }

    private _getNumberCalculatedOptions(sheet: Worksheet, range: ITableRange, columnIndex: number): ICalculatedOptions {
        const { startRow, endRow, startColumn } = range;
        const column = startColumn + columnIndex;
        const list = [];
        let count = 0;
        let sum = 0;
        for (let row = startRow; row <= endRow; row++) {
            const val = getCellValueWithConditionType(sheet, row, column, TableConditionTypeEnum.Number) as number;
            if (val !== null) {
                list.push(val);
                count++;
                sum += val;
            }
        }
        return {
            list,
            average: count > 0 ? sum / count : 0,
        };
    }

    getExecuteFunc(
        sheet: Worksheet,
        range: ITableRange,
        columnIndex: number,
        filter: ITableFilterItem,
        context?: IDateGroupContext
    ): (value: any, dateGroupSerial?: number | null) => boolean {
        if (filter.filterType === TableColumnFilterTypeEnum.manual) {
            const groups = prepareTableDateGroups(filter, context);
            const valuesSet = new Set(filter.values.map(String));
            return (value: string | number, dateGroupSerial) => {
                if (dateGroupSerial != null && groups?.matches(dateGroupSerial)) {
                    return true;
                }
                if (value == null) {
                    return valuesSet.has(TABLE_FILTER_EMPTY_VALUE);
                }
                return valuesSet.has(String(value));
            };
        } else if (filter.filterType === TableColumnFilterTypeEnum.record) {
            return compileTableRecordFilter(filter, context);
        } else if (filter.filterType === TableColumnFilterTypeEnum.condition) {
            const isDynamic = isNumberDynamicFilter(filter.filterInfo.compareType);
            const calculatedOptions = isDynamic ? this._getNumberCalculatedOptions(sheet, range, columnIndex) : undefined;
            return getConditionExecuteFunc(filter, calculatedOptions);
        } else if (filter.filterType === TableColumnFilterTypeEnum.color) {
            const normalizeColor = (color: Nullable<string>) => color ? new ColorKit(color).toRgbString() : null;
            if (filter.cellFillColors) {
                const colors = new Set(filter.cellFillColors.map(normalizeColor));
                return (style: Nullable<IStyleData>) => colors.has(normalizeColor(getColorStyle(style?.bg)));
            }
            if (filter.cellTextColors) {
                const colors = new Set(filter.cellTextColors.map(normalizeColor));
                return (style: Nullable<IStyleData>) => colors.has(normalizeColor(
                    getColorStyle(style?.cl) ?? getColorStyle(DEFAULT_STYLES.cl)
                ));
            }
        } else {
            return (_value: Nullable<ICellData>) => {
                return true;
            };
        }

        return () => true;
    }

    toJSON(): ITableFilterJSON {
        return {
            tableColumnFilterList: this._tableColumnFilterList.map(cloneTableFilter),
            tableSortInfo: this._tableSortInfo,
        };
    }

    fromJSON(json: ITableFilterJSON) {
        const filters = json.tableColumnFilterList ?? [];
        this._tableColumnFilterList = filters.map(cloneTableFilter);
        if (json.tableSortInfo) {
            this._tableSortInfo = json.tableSortInfo;
        }
    }

    dispose() {
        this._tableColumnFilterList = [];
        this._filterOutRows = new Set();
    }
}
