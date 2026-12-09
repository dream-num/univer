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

import type { Nullable, RecordValue, Workbook, Worksheet } from '@univerjs/core';
import type { ISetRangeValuesMutationParams } from '@univerjs/sheets';
import type { IDateGroupCandidateValue, IDateGroupSelectionDraft } from '@univerjs/sheets-filter-ui';
import type {
    ISetSheetTableParams,
    ITableFilterItem,
    ITableManualFilterItem,
    ITableRecordFilterItem,
} from '@univerjs/sheets-table';
import {
    cellToRange,
    ColorKit,
    DEFAULT_STYLES,
    Disposable,
    FilterSelectionMode,
    getColorStyle,
    getRecordValueKey,
    ICommandService,
    Inject,
    IUniverInstanceService,
    LocaleService,
    ObjectMatrix,
    RecordValueType,
    Rectangle,
    Tools,
} from '@univerjs/core';
import { SetRangeValuesMutation } from '@univerjs/sheets';
import {
    buildDateGroupCandidates,
    createDateGroupSelectionDraft,
    serializeDateGroupSelectionDraft,
} from '@univerjs/sheets-filter-ui';
import {
    compileTableRecordFilter,
    createTableDateGroupReader,
    getTableRecordValue,
    isColorTableFilter,
    isConditionFilter,
    isManualTableFilter,
    isRecordTableFilter,
    SetSheetTableFilterCommand,
    SetSheetTableFilterMutation,
    SheetTableService,
    TABLE_FILTER_EMPTY_VALUE,
    TableColumnFilterTypeEnum,
    TableManager,
} from '@univerjs/sheets-table';
import type { LocaleKey } from '../locale/types';
import type {
    IFilterByValueWithTreeItem,
    ITableFilterColorList,
    ITableFilterItemList,
} from '../types';
import { FilterByEnum } from '../types';

interface ISheetTableFilterPanelProps {
    unitId: string;
    subUnitId: string;
    tableFilter: ITableFilterItem | undefined;
    currentFilterBy: FilterByEnum;
    tableId: string;
    columnIndex: number;
}

export interface ITableDateGroupDraft {
    readonly original?: ITableFilterItem;
    readonly selection: IDateGroupSelectionDraft<string | RecordValue>;
    readonly record: boolean;
    readonly legacyExclude: boolean;
    readonly reselected?: boolean;
}

export class SheetsTableUiService extends Disposable {
    private _itemsCache: Map<string, ITableFilterItemList> = new Map();
    constructor(
        @Inject(TableManager) private _tableManager: TableManager,
        @Inject(SheetTableService) private _sheetTableService: SheetTableService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(LocaleService) private readonly _localeService: LocaleService
    ) {
        super();
        this._registerTableFilterChangeEvent();
    }

    private _registerTableFilterChangeEvent() {
        this.disposeWithMe(this._commandService.onCommandExecuted((command) => {
            if (command.id === SetRangeValuesMutation.id) {
                const { unitId, subUnitId, cellValue } = command.params as ISetRangeValuesMutationParams;
                const tables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
                if (!tables.length) {
                    return;
                }
                const matrix = new ObjectMatrix(cellValue);
                matrix.forValue((row, col, _value) => {
                    const cellRange = cellToRange(row, col);
                    const overlapTable = tables.find((table) => {
                        const tableRange = table.getTableFilterRange();
                        return Rectangle.intersects(tableRange, cellRange);
                    });
                    if (overlapTable) {
                        const colIndex = col - overlapTable.getRange().startColumn;
                        this._itemsCache.delete(this._getItemsCacheKey(unitId, overlapTable.getId(), colIndex));
                    }
                });
            } else if (command.id === SetSheetTableFilterMutation.id) {
                const { unitId, tableId } = command.params as ISetSheetTableParams;
                const table = this._tableManager.getTable(unitId, tableId);
                if (!table) {
                    return;
                }
                const subUnitId = table.getSubunitId();
                const allSubTables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
                allSubTables.forEach((table) => {
                    for (let columnIndex = 0; columnIndex < table.getColumnsCount(); columnIndex++) {
                        this._itemsCache.delete(this._getItemsCacheKey(unitId, table.getId(), columnIndex));
                    }
                });
            }
        }));
    }

    getTableFilterPanelInitProps(unitId: string, subUnitId: string, tableId: string, column: number): ISheetTableFilterPanelProps {
        const table = this._tableManager.getTable(unitId, tableId)!;

        const tableRange = table.getRange();
        const tableFilter = table.getTableFilterColumn(column - tableRange.startColumn);
        return {
            unitId,
            subUnitId,
            tableFilter,
            currentFilterBy: isConditionFilter(tableFilter)
                ? FilterByEnum.Condition
                : isColorTableFilter(tableFilter) ? FilterByEnum.Color : FilterByEnum.Items,
            tableId,
            columnIndex: column - tableRange.startColumn,
        };
    }

    getTableFilterCheckedItems(
        unitId: string,
        tableId: string,
        columnIndex: number
    ): string[] {
        const table = this._tableManager.getTable(unitId, tableId);
        const checkedItems: string[] = [];
        if (table) {
            const filter = table.getTableFilterColumn(columnIndex);
            if (isManualTableFilter(filter)) {
                checkedItems.push(...filter.values.map((value) => value === TABLE_FILTER_EMPTY_VALUE
                    ? this._localeService.t<LocaleKey>('sheets-table-ui.condition.empty')
                    : String(value)));
            } else if (isRecordTableFilter(filter)) {
                if (filter.dateGroupItems?.length && filter.calendarType && filter.calendarType !== 'none' && filter.calendarType !== 'gregorian') {
                    return checkedItems;
                }
                const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
                const accepts = compileTableRecordFilter(filter, workbook ? { dateSystem: workbook.getDateSystem() } : undefined);
                const items = this.getTableFilterItems(unitId, table.getSubunitId(), tableId, columnIndex);
                checkedItems.push(...items.data
                    .filter((item) => item.recordValue && accepts(item.recordValue, item.dateGroupSerial ?? null))
                    .map((item) => item.valueKey!));
            }
        }
        return checkedItems;
    }

    /** A panel-owned full index retains choices hidden by other columns without changing the rule. */
    createDateGroupDraft(unitId: string, subUnitId: string, tableId: string, columnIndex: number): ITableDateGroupDraft {
        const table = this._tableManager.getTable(unitId, tableId);
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
        const sheet = workbook?.getSheetBySheetId(subUnitId);
        if (!table || table.getSubunitId() !== subUnitId || !sheet || !workbook) {
            throw new Error('Table filter source is unavailable.');
        }
        const original = Tools.deepClone(table.getTableFilterColumn(columnIndex));
        const record = isRecordTableFilter(original);
        const legacyExclude = record && original.mode === FilterSelectionMode.Exclude;
        const range = table.getTableFilterRange();
        const otherRows = this._getFilteredRowsByOtherColumns(sheet, tableId, unitId, columnIndex);
        const readSerial = createTableDateGroupReader(sheet);
        const values: IDateGroupCandidateValue<string | RecordValue>[] = [];
        for (let row = range.startRow; row <= range.endRow; row++) {
            const column = range.startColumn + columnIndex;
            const value = this._sheetTableService.getCellValueWithConditionType(sheet, row, column);
            const literal = record ? getTableRecordValue(sheet, row, column) : value == null ? TABLE_FILTER_EMPTY_VALUE : String(value);
            values.push({ key: record ? getRecordValueKey(literal as RecordValue) : literal as string, literal, serial: readSerial(row, column), count: otherRows.has(row) ? 0 : 1 });
        }
        const source = isManualTableFilter(original) || record ? original : undefined;
        const selection = createDateGroupSelectionDraft<string | RecordValue>(
            source
                ? { values: source.values, dateGroupItems: source.dateGroupItems, calendarType: source.calendarType, ...(isManualTableFilter(source) && source.isAllSelected && !source.dateGroupItems?.length ? { all: true as const } : {}) }
                : { values: [], all: true },
            buildDateGroupCandidates(values, { dateSystem: workbook.getDateSystem() }, source?.dateGroupItems, otherRows.size === 0),
            (value) => typeof value === 'string' ? `manual:${value}` : getRecordValueKey(value)
        );
        return { original, selection, record, legacyExclude };
    }

    reselectDateGroups(draft: ITableDateGroupDraft): ITableDateGroupDraft {
        return { ...draft, legacyExclude: false, reselected: true, selection: createDateGroupSelectionDraft({ values: [] }, draft.selection.candidates, draft.selection.literalKey) };
    }

    serializeDateGroupDraft(draft: ITableDateGroupDraft): ITableFilterItem | undefined {
        if ((!draft.selection.dirty && !draft.reselected) || draft.legacyExclude) {
            return isManualTableFilter(draft.original) || isRecordTableFilter(draft.original) ? Tools.deepClone(draft.original) : undefined;
        }
        const { all, values, dateGroupItems, calendarType } = serializeDateGroupSelectionDraft(draft.selection);
        if (all) {
            return undefined;
        }
        const groups = dateGroupItems?.length ? { dateGroupItems: [...dateGroupItems] } : {};
        const calendar = calendarType === undefined ? {} : { calendarType };
        return draft.record
            ? { filterType: TableColumnFilterTypeEnum.record, mode: FilterSelectionMode.Include, values: values as RecordValue[], ...groups, ...calendar }
            : { filterType: TableColumnFilterTypeEnum.manual, values: values as string[], ...groups, ...calendar };
    }

    createItemFilter(
        unitId: string,
        tableId: string,
        columnIndex: number,
        items: ITableFilterItemList,
        checkedItemSet: Set<string>,
        selectAllRequested: boolean
    ): ITableManualFilterItem | ITableRecordFilterItem | undefined {
        const table = this._tableManager.getTable(unitId, tableId);
        const currentFilter = table?.getTableFilterColumn(columnIndex);
        if (selectAllRequested) {
            return undefined;
        }
        if (!isRecordTableFilter(currentFilter)) {
            const emptyLabel = this._localeService.t<LocaleKey>('sheets-table-ui.condition.empty');
            const values = items.data
                .filter((item) => checkedItemSet.has(item.valueKey ?? item.title))
                .map((item) => item.title === emptyLabel ? TABLE_FILTER_EMPTY_VALUE : item.title) as string[];
            return values.length === items.data.length
                ? undefined
                : { filterType: TableColumnFilterTypeEnum.manual, values };
        }
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
        const accepts = compileTableRecordFilter(currentFilter, workbook ? { dateSystem: workbook.getDateSystem() } : undefined);
        const recordItems = items.data.filter((item) => item.valueKey && item.recordValue);
        const unchanged = recordItems.every((item) => (
            checkedItemSet.has(item.valueKey!) === accepts(item.recordValue!, item.dateGroupSerial ?? null)
        ));
        if (unchanged) {
            return currentFilter;
        }

        const candidateKeys = new Set(recordItems.map((item) => item.valueKey!));
        const values = currentFilter.values
            .filter((value) => !candidateKeys.has(getRecordValueKey(value)))
            .map((value) => value.type === RecordValueType.Blank ? { type: RecordValueType.Blank } as const : { ...value });
        recordItems.forEach((item) => {
            const selected = checkedItemSet.has(item.valueKey!);
            if ((currentFilter.mode === FilterSelectionMode.Include) === selected) {
                values.push(item.recordValue!);
            }
        });
        if (currentFilter.mode === FilterSelectionMode.Exclude && values.length === 0) {
            return undefined;
        }
        return {
            filterType: TableColumnFilterTypeEnum.record,
            mode: currentFilter.mode,
            values,
        };
    }

    async setTableFilter(
        unitId: string,
        tableId: string,
        columnIndex: number,
        tableFilter: ITableFilterItem | undefined
    ): Promise<boolean> {
        const table = this._tableManager.getTable(unitId, tableId);
        if (!table) {
            return false;
        }
        const setTableFilterParams: ISetSheetTableParams = {
            unitId,
            tableId,
            column: columnIndex,
            tableFilter,
        };
        return this._commandService.executeCommand(SetSheetTableFilterCommand.id, setTableFilterParams);
    }

    getTableFilterColors(
        unitId: string,
        subUnitId: string,
        tableId: string,
        columnIndex: number
    ): ITableFilterColorList {
        const emptyResult = { cellFillColors: [], cellTextColors: [] };
        const table = this._tableManager.getTable(unitId, tableId);
        if (!table) {
            return emptyResult;
        }

        const worksheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return emptyResult;
        }

        const normalizeColor = (color: Nullable<string>) => color ? new ColorKit(color).toRgbString() : null;
        const currentFilter = table.getTableFilterColumn(columnIndex);
        const checkedFillColors = new Set(
            isColorTableFilter(currentFilter) ? currentFilter.cellFillColors?.map(normalizeColor) : []
        );
        const checkedTextColors = new Set(
            isColorTableFilter(currentFilter) ? currentFilter.cellTextColors?.map(normalizeColor) : []
        );
        const cellFillColors = new Map<string | null, boolean>();
        const cellTextColors = new Map<string | null, boolean>();
        const tableRange = table.getTableFilterRange();
        const column = tableRange.startColumn + columnIndex;
        const filteredRowsByOtherColumns = this._getFilteredRowsByOtherColumns(
            worksheet,
            tableId,
            unitId,
            columnIndex
        );

        for (let row = tableRange.startRow; row <= tableRange.endRow; row++) {
            if (filteredRowsByOtherColumns.has(row)) {
                continue;
            }

            const cellData = worksheet.getCell(row, column);
            const style = worksheet.getComposedCellStyleByCellData(row, column, cellData);
            const fillColor = normalizeColor(getColorStyle(style.bg));
            const textColor = normalizeColor(getColorStyle(style.cl) ?? getColorStyle(DEFAULT_STYLES.cl));
            cellFillColors.set(fillColor, checkedFillColors.has(fillColor));
            cellTextColors.set(textColor, checkedTextColors.has(textColor));
        }

        return {
            cellFillColors: Array.from(cellFillColors, ([color, checked]) => ({ color, checked })),
            cellTextColors: Array.from(cellTextColors, ([color, checked]) => ({ color, checked })),
        };
    }

    getTableFilterItems(unitId: string, subUnitId: string, tableId: string, columnIndex: number): ITableFilterItemList {
        const table = this._tableManager.getTable(unitId, tableId);
        if (!table) {
            return { data: [], itemsCountMap: new Map(), allItemsCount: 0 };
        }
        const cacheKey = this._getItemsCacheKey(unitId, tableId, columnIndex);
        if (this._itemsCache.has(cacheKey)) {
            return this._itemsCache.get(cacheKey) || { data: [], itemsCountMap: new Map(), allItemsCount: 0 };
        }
        const tableRange = table.getTableFilterRange();
        const { startRow, endRow, startColumn } = tableRange;
        const column = startColumn + columnIndex;
        const worksheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return { data: [], itemsCountMap: new Map(), allItemsCount: 0 };
        }

        const data: IFilterByValueWithTreeItem[] = [];

        const map = new Map<string, number>();
        const currentFilter = table.getTableFilterColumn(columnIndex);
        const useRecordValues = isRecordTableFilter(currentFilter);
        const filteredRowsByOtherColumns = this._getFilteredRowsByOtherColumns(
            worksheet,
            tableId,
            unitId,
            columnIndex
        );

        let allItemsCount = 0;
        const readSerial = createTableDateGroupReader(worksheet);
        for (let row = startRow; row <= endRow; row++) {
            if (filteredRowsByOtherColumns.has(row)) {
                continue;
            }
            const cellValue = this._sheetTableService.getCellValueWithConditionType(worksheet, row, column);
            const stringItem = cellValue == null
                ? this._localeService.t<LocaleKey>('sheets-table-ui.condition.empty')
                : String(cellValue);

            const recordValue = useRecordValues ? getTableRecordValue(worksheet, row, column) : undefined;
            const valueKey = recordValue ? getRecordValueKey(recordValue) : undefined;
            const itemKey = valueKey ?? stringItem;
            if (!map.has(itemKey)) {
                const dateGroupSerial = readSerial(row, column);
                data.push({
                    title: stringItem,
                    key: valueKey ?? `${column}_${row}`,
                    leaf: true,
                    valueKey,
                    recordValue,
                    ...(dateGroupSerial === null ? {} : { dateGroupSerial }),
                });
            }
            allItemsCount++;
            map.set(itemKey, (map.get(itemKey) || 0) + 1);
        }
        this._itemsCache.set(cacheKey, { data, itemsCountMap: map, allItemsCount });
        return { data, itemsCountMap: map, allItemsCount };
    }

    private _getItemsCacheKey(unitId: string, tableId: string, columnIndex: number): string {
        const columnId = this._tableManager.getTable(unitId, tableId)?.getTableColumnByIndex(columnIndex)?.id;
        return JSON.stringify([unitId, tableId, columnId ?? columnIndex]);
    }

    private _getFilteredRowsByOtherColumns(
        worksheet: Worksheet,
        tableId: string,
        unitId: string,
        columnIndex: number
    ): Set<number> {
        const filteredRows = new Set<number>();
        const table = this._tableManager.getTable(unitId, tableId);
        if (!table) {
            return filteredRows;
        }

        const tableRange = table.getTableFilterRange();
        const tableFilters = table.getTableFilters();
        // Unsupported imported calendars cannot be re-evaluated as Gregorian candidates.
        if (tableFilters.hasUnsupportedCriteria) {
            return new Set(tableFilters.getFilterOutRows());
        }
        for (let column = tableRange.startColumn; column <= tableRange.endColumn; column++) {
            const currentColumnIndex = column - tableRange.startColumn;
            if (currentColumnIndex !== columnIndex && table.getTableFilterColumn(currentColumnIndex)) {
                const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
                tableFilters.doColumnFilter(worksheet, tableRange, currentColumnIndex, filteredRows, workbook?.getDateSystem());
            }
        }
        return filteredRows;
    }
}
