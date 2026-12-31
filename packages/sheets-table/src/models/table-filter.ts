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

import type { ICellData, IRange, IStyleData, Nullable, Worksheet } from '@univerjs/core';
import { ColorKit, DateSystem, DEFAULT_STYLES, getColorStyle, Tools } from '@univerjs/core';
import type { SheetsTableButtonStateEnum } from '../types/enum';
import type { ICalculatedOptions, ITableFilterItem, ITableFilterJSON, ITableRange, ITableRangeRowColOperation } from '../types/type';
import { TABLE_FILTER_EMPTY_VALUE } from '../const';
import { SheetsTableSortStateEnum, TableColumnFilterTypeEnum, TableConditionTypeEnum } from '../types/enum';
import { IRangeOperationTypeEnum } from '../types/type';
import { getTableFilterState, isColorTableFilter, isConditionFilter } from '../util';
import { getCellValueWithConditionType, getConditionExecuteFunc, isNumberDynamicFilter } from './filter-util/condition';
import { cloneTableRecordFilter, compileTableRecordFilter, getTableRecordValue } from './filter-util/record-filter';

export class TableFilters {
    private _tableColumnFilterList: (ITableFilterItem | undefined)[];
    private _tableSortInfo?: { columnIndex: number; sortState: SheetsTableSortStateEnum };
    private _filterOutRows = new Set<number>();
    constructor() {
        this._tableColumnFilterList = [];
    }

    setColumnFilter(columnIndex: number, filter: ITableFilterItem | undefined) {
        if (!filter) {
            this._tableColumnFilterList[columnIndex] = undefined;
        } else if (filter.filterType === TableColumnFilterTypeEnum.record) {
            this._tableColumnFilterList[columnIndex] = cloneTableRecordFilter(filter);
        } else {
            this._tableColumnFilterList[columnIndex] = filter;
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
        return filter?.filterType === TableColumnFilterTypeEnum.record ? cloneTableRecordFilter(filter) : filter;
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

    addFilterOutRows(rows: Iterable<number>) {
        for (const row of rows) {
            this._filterOutRows.add(row);
        }
    }

    applyRowOperation(operation: Pick<ITableRangeRowColOperation, 'operationType' | 'index' | 'count'>) {
        if (!this._filterOutRows.size || operation.count <= 0) {
            return;
        }
        const { operationType, index, count } = operation;
        const next = new Set<number>();
        if (operationType === IRangeOperationTypeEnum.Insert) {
            for (const row of this._filterOutRows) {
                next.add(row >= index ? row + count : row);
            }
        } else {
            const deleteEnd = index + count - 1;
            for (const row of this._filterOutRows) {
                if (row >= index && row <= deleteEnd) {
                    continue;
                }
                next.add(row > deleteEnd ? row - count : row);
            }
        }
        this._filterOutRows = next;
    }

    shiftFilterOutRows(rowDelta: number) {
        if (!this._filterOutRows.size || rowDelta === 0) {
            return;
        }
        const next = new Set<number>();
        for (const row of this._filterOutRows) {
            const shifted = row + rowDelta;
            if (shifted >= 0) {
                next.add(shifted);
            }
        }
        this._filterOutRows = next;
    }

    clampFilterOutRows(validDataRange: IRange | null) {
        if (!this._filterOutRows.size) {
            return;
        }
        if (!validDataRange) {
            this._filterOutRows = new Set();
            return;
        }
        const next = new Set<number>();
        for (const row of this._filterOutRows) {
            if (row >= validDataRange.startRow && row <= validDataRange.endRow) {
                next.add(row);
            }
        }
        this._filterOutRows = next;
    }

    applyColumnOperation(
        operation: Pick<ITableRangeRowColOperation, 'operationType' | 'index' | 'count'>,
        oldStartColumn: number
    ) {
        const { operationType, index, count } = operation;
        if (count <= 0) {
            return;
        }
        const relIndex = index - oldStartColumn;
        if (operationType === IRangeOperationTypeEnum.Insert) {
            if (relIndex <= this._tableColumnFilterList.length) {
                this._tableColumnFilterList.splice(relIndex, 0, ...Array.from<undefined>({ length: count }));
            }
            if (this._tableSortInfo && this._tableSortInfo.columnIndex >= relIndex) {
                this._tableSortInfo = {
                    ...this._tableSortInfo,
                    columnIndex: this._tableSortInfo.columnIndex + count,
                };
            }
            return;
        }

        if (relIndex < this._tableColumnFilterList.length) {
            this._tableColumnFilterList.splice(relIndex, count);
        }
        if (this._tableSortInfo) {
            const sortCol = this._tableSortInfo.columnIndex;
            if (sortCol >= relIndex && sortCol < relIndex + count) {
                this._tableSortInfo = undefined;
            } else if (sortCol >= relIndex + count) {
                this._tableSortInfo = {
                    ...this._tableSortInfo,
                    columnIndex: sortCol - count,
                };
            }
        }
    }

    applyColumnResize(oldRange: IRange, newRange: IRange) {
        const overlapStart = Math.max(oldRange.startColumn, newRange.startColumn);
        const overlapEnd = Math.min(oldRange.endColumn, newRange.endColumn);
        if (overlapStart > overlapEnd) {
            this._tableColumnFilterList = [];
            this._tableSortInfo = undefined;
            return;
        }

        const nextFilters: (ITableFilterItem | undefined)[] = [];
        for (let i = 0; i < this._tableColumnFilterList.length; i++) {
            const filter = this._tableColumnFilterList[i];
            if (!filter) {
                continue;
            }
            const absCol = oldRange.startColumn + i;
            if (absCol >= overlapStart && absCol <= overlapEnd) {
                nextFilters[absCol - newRange.startColumn] = filter;
            }
        }
        this._tableColumnFilterList = nextFilters;

        if (this._tableSortInfo) {
            const absSortCol = oldRange.startColumn + this._tableSortInfo.columnIndex;
            if (absSortCol >= overlapStart && absSortCol <= overlapEnd) {
                this._tableSortInfo = {
                    ...this._tableSortInfo,
                    columnIndex: absSortCol - newRange.startColumn,
                };
            } else {
                this._tableSortInfo = undefined;
            }
        }
    }

    doFilter(sheet: Worksheet, range: ITableRange, dateSystem = DateSystem.Date1900) {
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

    doColumnFilter(sheet: Worksheet, range: ITableRange, columnIndex: number, filterOutRows: Set<number>, dateSystem = DateSystem.Date1900) {
        const filter = this._tableColumnFilterList[columnIndex];
        if (filter && sheet) {
            const { startRow, endRow, startColumn } = range;
            const column = startColumn + columnIndex;
            if (filter.filterType === TableColumnFilterTypeEnum.record) {
                const executeRecordFilter = compileTableRecordFilter(filter);
                for (let row = startRow; row <= endRow; row++) {
                    if (!executeRecordFilter(getTableRecordValue(sheet, row, column))) {
                        filterOutRows.add(row);
                    }
                }
                return;
            }
            const executeFunc = this.getExecuteFunc(sheet, range, columnIndex, filter);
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
                const cellValue = getCellValueWithConditionType(sheet, row, column, conditionType, dateSystem);
                if (cellValue === null && !executeFunc(cellValue)) {
                    filterOutRows.add(row);
                } else if (!executeFunc(getCellValueWithConditionType(sheet, row, column, conditionType, dateSystem))) {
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

    getExecuteFunc(sheet: Worksheet, range: ITableRange, columnIndex: number, filter: ITableFilterItem): (value: any) => boolean {
        if (filter.filterType === TableColumnFilterTypeEnum.manual) {
            const valuesSet = new Set(filter.values.map(String));
            return (value: string | number) => {
                if (value == null) {
                    return valuesSet.has(TABLE_FILTER_EMPTY_VALUE);
                }
                return valuesSet.has(String(value));
            };
        } else if (filter.filterType === TableColumnFilterTypeEnum.record) {
            return compileTableRecordFilter(filter);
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
            tableColumnFilterList: this._tableColumnFilterList.map((filter) => (
                filter?.filterType === TableColumnFilterTypeEnum.record
                    ? cloneTableRecordFilter(filter)
                    : (filter ? Tools.deepClone(filter) : filter)
            )),
            tableSortInfo: this._tableSortInfo ? { ...this._tableSortInfo } : undefined,
            cachedFilteredOut: [...this._filterOutRows].sort((a, b) => a - b),
        };
    }

    fromJSON(json: ITableFilterJSON) {
        const filters = json.tableColumnFilterList ?? [];
        if (filters.some((filter) => filter?.filterType === TableColumnFilterTypeEnum.record)) {
            this._tableColumnFilterList = [];
            filters.forEach((filter, index) => this.setColumnFilter(index, filter));
        } else {
            this._tableColumnFilterList = filters.map((filter) => (filter ? Tools.deepClone(filter) : filter));
        }
        this._tableSortInfo = json.tableSortInfo ? { ...json.tableSortInfo } : undefined;
        if (Array.isArray(json.cachedFilteredOut)) {
            this._filterOutRows = new Set(
                json.cachedFilteredOut.filter((row) => typeof row === 'number' && Number.isSafeInteger(row) && row >= 0)
            );
        }
    }

    dispose() {
        this._tableColumnFilterList = [];
        this._filterOutRows = new Set();
    }
}
