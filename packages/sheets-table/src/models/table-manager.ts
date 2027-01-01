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

import type { IRange, Workbook } from '@univerjs/core';
import { Disposable, generateRandomId, Inject, IUniverInstanceService, LocaleService } from '@univerjs/core';
import { getSheetCommandTarget } from '@univerjs/sheets';
import { BehaviorSubject, Subject } from 'rxjs';
import type { LocaleKey } from '../locale/types';
import type {
    ITableAddedEvent,
    ITableColumnJson,
    ITableDeletedEvent,
    ITableFilterChangedEvent,
    ITableFilterItem,
    ITableInfoWithUnitId,
    ITableJson,
    ITableNameChangedEvent,
    ITableOptions,
    ITableRange,
    ITableRangeChangedEvent,
    ITableRangeRowColOperation,
    ITableRangeUpdate,
    ITableRangeWithState,
    ITableResource,
    ITableSetConfig,
    ITableThemeChangedEvent,
    TableMetaType,
} from '../types/type';
import {
    IRangeOperationTypeEnum,
    IRowColTypeEnum,
} from '../types/type';
import { convertCellDataToString, getColumnName } from '../util';
import { getTableBodyRange, hasTableDataRows } from '../util/table-geometry';
import { Table } from './table';
import { TableColumn } from './table-column';
import { hasTableDxfStyles } from './table-dxf';

function isValidUniqueRowIndexArray(rows: unknown): rows is number[] {
    if (!Array.isArray(rows)) {
        return false;
    }
    const seen = new Set<number>();
    for (const row of rows) {
        if (typeof row !== 'number' || !Number.isSafeInteger(row) || row < 0 || seen.has(row)) {
            return false;
        }
        seen.add(row);
    }
    return true;
}

function validateInsertedColumns(
    columns: unknown,
    expectedCount: number,
    survivingIds: ReadonlySet<string>
): columns is ITableColumnJson[] {
    if (!Array.isArray(columns) || columns.length !== expectedCount) {
        return false;
    }
    const seen = new Set<string>();
    for (const column of columns) {
        if (!column || typeof column !== 'object' || typeof column.id !== 'string' || !column.id) {
            return false;
        }
        if (seen.has(column.id) || survivingIds.has(column.id)) {
            return false;
        }
        seen.add(column.id);
    }
    return true;
}

function resolveRangeUpdateColumnExpectation(table: Table, oldRange: IRange, newRange: IRange) {
    const overlapStart = Math.max(oldRange.startColumn, newRange.startColumn);
    const overlapEnd = Math.min(oldRange.endColumn, newRange.endColumn);
    if (overlapStart > overlapEnd) {
        return {
            expectedCount: Math.max(0, newRange.endColumn - newRange.startColumn + 1),
            survivingIds: new Set<string>(),
        };
    }
    const survivingIds = new Set<string>();
    const columns = table.getTableInfo().columns;
    for (let col = overlapStart; col <= overlapEnd; col++) {
        const column = columns[col - oldRange.startColumn];
        if (column) {
            survivingIds.add(column.id);
        }
    }
    const addLeft = Math.max(0, oldRange.startColumn - newRange.startColumn);
    const addRight = Math.max(0, newRange.endColumn - oldRange.endColumn);
    return {
        expectedCount: addLeft + addRight,
        survivingIds,
    };
}

function resolveRangeAfterRowColOperation(oldRange: IRange, config: ITableRangeRowColOperation): IRange {
    const delta = config.operationType === IRangeOperationTypeEnum.Insert ? config.count : -config.count;
    return config.rowColType === IRowColTypeEnum.Row
        ? { ...oldRange, endRow: oldRange.endRow + delta }
        : { ...oldRange, endColumn: oldRange.endColumn + delta };
}

export class TableManager extends Disposable {
    private _tableMap: Map<string, Map<string, Table>>;

    private _tableAdd$ = new Subject<ITableAddedEvent>();
    public tableAdd$ = this._tableAdd$.asObservable();

    private _tableDelete$ = new Subject<ITableDeletedEvent>();
    public tableDelete$ = this._tableDelete$.asObservable();

    private _tableNameChanged$ = new Subject<ITableNameChangedEvent>();
    public tableNameChanged$ = this._tableNameChanged$.asObservable();

    private _tableRangeChanged$ = new Subject<ITableRangeChangedEvent>();
    public tableRangeChanged$ = this._tableRangeChanged$.asObservable();

    private _tableThemeChanged$ = new Subject<ITableThemeChangedEvent>();
    public tableThemeChanged$ = this._tableThemeChanged$.asObservable();

    private _tableFilterChanged$ = new Subject<ITableFilterChangedEvent>();
    public tableFilterChanged$ = this._tableFilterChanged$.asObservable();

    private _tableInitStatus = new BehaviorSubject<boolean>(false);
    public tableInitStatus$ = this._tableInitStatus.asObservable();

    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(LocaleService) private readonly _localeService: LocaleService
    ) {
        super();
        this._tableMap = new Map();
    }

    private _ensureUnit(unitId: string) {
        if (!this._tableMap.has(unitId)) {
            this._tableMap.set(unitId, new Map());
        }
        return this._tableMap.get(unitId)!;
    }

    getColumnHeader(unitId: string, subUnitId: string, range: ITableRange, prefixText?: string) {
        const worksheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);

        const { startRow, startColumn, endColumn } = range;
        const header = [];
        const columnText = prefixText ?? 'Column';
        for (let i = startColumn; i <= endColumn; i++) {
            header.push(convertCellDataToString(worksheet?.getCell(startRow, i)) || getColumnName(i - startColumn + 1, columnText));
        }
        return header;
    }

    /**
     * Add a table to univer.
     * @param {string} unitId The unit id of the table.
     * @param {string} subUnitId The subunit id of the table.
     * @param {string} name The table name, it should be unique in the unit or it will be appended with a number.
     * @param {ITableRange} range The range of the table, it contains the unit id and subunit id.
     * @param {string[]} [header] The header of the table, if not provided, it will be generated based on the range.
     * @param {string} [initId] The initial id of the table, if not provided, a random id will be generated.
     * @param {ITableOptions} [options] Other options of the table.
     * @returns {string} The table id.
     */
    addTable(unitId: string, subUnitId: string, name: string, range: ITableRange, header?: string[], initId?: string, options?: ITableOptions, meta?: TableMetaType): string {
        const id = initId ?? generateRandomId();
        const tableHeader = header || this.getColumnHeader(unitId, subUnitId, range);
        const table = new Table(id, name, range, tableHeader, options);
        if (meta !== undefined) {
            table.setTableMeta(meta);
        }
        if (options?.columns && hasTableDxfStyles({ meta, columns: options.columns })) {
            options.columns.forEach((column, index) => table.getTableColumnByIndex(index)?.setMeta(column.meta));
        }
        // set subunit id to table
        table.setSubunitId(subUnitId);
        const unitMap = this._ensureUnit(unitId);
        unitMap.set(id, table);
        this._tableAdd$.next({
            unitId,
            subUnitId,
            range,
            tableName: name,
            tableId: id,
            tableStyleId: options?.tableStyleId,
        });

        if (options?.filters) {
            const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
            const worksheet = workbook?.getSheetBySheetId(subUnitId);
            const validDataRange = table.getValidDataRange();
            if (worksheet && validDataRange) {
                table.getTableFilters().doFilter(worksheet, validDataRange, workbook?.getDateSystem());
            } else {
                table.getTableFilters().setFilterOutRows([]);
            }
            this._tableFilterChanged$.next({
                unitId,
                subUnitId,
                tableId: id,
            });
        }

        return id;
    }

    addFilter(
        unitId: string,
        tableId: string,
        column: number,
        filter: ITableFilterItem | undefined,
        filterOutRows?: number[]
    ) {
        const table = this.getTable(unitId, tableId);
        if (table) {
            const tableFilter = table.getTableFilters();
            tableFilter.setColumnFilter(column, filter);
            const subUnitId = table.getSubunitId();
            const validDataRange = table.getValidDataRange();
            if (filterOutRows !== undefined) {
                tableFilter.setFilterOutRows(
                    validDataRange
                        ? filterOutRows.filter((row) => row >= validDataRange.startRow && row <= validDataRange.endRow)
                        : []
                );
            } else {
                const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
                const worksheet = workbook?.getSheetBySheetId(subUnitId);
                if (worksheet && validDataRange) {
                    tableFilter.doFilter(worksheet, validDataRange, workbook?.getDateSystem());
                } else {
                    tableFilter.setFilterOutRows([]);
                }
            }
            this._tableFilterChanged$.next({
                unitId,
                subUnitId,
                tableId,
            });
        }
    }

    getFilterRanges(unitId: string, subUnitId: string): IRange[] {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return [];
        }
        const filterRanges: IRange[] = [];
        unitMap.forEach((table) => {
            if (table.getSubunitId() === subUnitId && table.isShowHeader()) {
                filterRanges.push(table.getRange());
            }
        });
        return filterRanges;
    }

    getSheetFilterRangeWithState(unitId: string, subUnitId: string): ITableRangeWithState[] {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return [];
        }
        const filterRanges: ITableRangeWithState[] = [];
        unitMap.forEach((table) => {
            if (table.getSubunitId() === subUnitId && table.isShowHeader() && table.isShowAutoFilter()) {
                filterRanges.push({
                    tableId: table.getId(),
                    range: table.getRange(),
                    states: table.getFilterStates(table.getRange()),
                });
            }
        });
        return filterRanges;
    }

    getTable(unitId: string, tableId: string) {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return undefined;
        }
        return unitMap.get(tableId);
    }

    /**
     * Get the unique table name, in excel, the table name should be unique because it is used as a reference.
     * @param {string} unitId The unit id of the table.
     * @param {string} baseName The base name of the table.
     * @returns {string} The unique table name
     */
    getUniqueTableName(unitId: string, baseName: string, extraReservedNames?: ReadonlySet<string>) {
        const unitMap = this._tableMap.get(unitId);
        const tableNamesSet = new Set<string>();
        if (unitMap) {
            for (const table of unitMap.values()) {
                tableNamesSet.add(table.getDisplayName().toLowerCase());
            }
        }
        if (extraReservedNames) {
            for (const name of extraReservedNames) {
                tableNamesSet.add(name.toLowerCase());
            }
        }
        let newName = baseName;
        let count = 1;
        while (tableNamesSet.has(newName.toLowerCase())) {
            newName = `${baseName}-${count}`;
            count++;
        }
        return newName;
    }

    /**
     * Get table by unit id and table id.
     * @param {string} unitId  The unit id of the table.
     * @param {string} tableId The table id.
     * @returns {Table} The table.
     */
    getTableById(unitId: string, tableId: string) {
        return this.getTable(unitId, tableId);
    }

    getTableList(unitId: string): ITableInfoWithUnitId[] {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return [] as ITableInfoWithUnitId[];
        }
        return Array.from(unitMap.values()).map((table) => {
            return { ...table.getTableInfo(), unitId };
        });
    }

    /**
     * Get the table list by unit id and subunit id.
     * @param {string} unitId The unit id of the table.
     * @param {string} subUnitId The subunit id of the table.
     * @returns {Table[]} The table list.
     */
    getTablesBySubunitId(unitId: string, subUnitId: string) {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return [];
        }
        return Array.from(unitMap.values()).filter((table) => table.getSubunitId() === subUnitId);
    }

    getTablesInfoBySubunitId(unitId: string, subUnitId: string) {
        return this.getTablesBySubunitId(unitId, subUnitId).map((table) => {
            return {
                id: table.getId(),
                name: table.getDisplayName(),
                range: table.getRange(),
            };
        });
    }

    deleteTable(unitId: string, tableId: string) {
        const unitMap = this._tableMap.get(unitId);
        const table = unitMap?.get(tableId);
        if (table) {
            const tableInfo = table.getTableInfo();
            const tableStyleId = table.getTableStyleId();
            unitMap?.delete(tableId);
            const { subUnitId, range, name } = tableInfo;
            this._tableDelete$.next({
                unitId,
                subUnitId,
                tableId,
                range,
                tableName: name,
                tableStyleId,
            });
        }
    }

    createInsertedColumns(table: Table, count: number, columns?: ITableColumnJson[]): ITableColumnJson[] {
        const prefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
        return Array.from({ length: count }, (_, index) => columns?.[index] ??
            new TableColumn(generateRandomId(), getColumnName(table.getColumnsCount() + index + 1, prefix)).toJSON());
    }

    private _createColumn(definition: ITableColumnJson | undefined, fallbackIndex: number, prefix: string): TableColumn {
        const column = new TableColumn(
            definition?.id ?? generateRandomId(),
            definition?.displayName ?? getColumnName(fallbackIndex, prefix)
        );
        if (definition) {
            column.fromJSON(definition);
        }
        return column;
    }

    private _validateRowColOperation(table: Table, config: ITableRangeRowColOperation): boolean {
        if (config.startColumn !== undefined) {
            if (config.rowColType !== IRowColTypeEnum.Col
                || typeof config.startColumn !== 'number'
                || !Number.isSafeInteger(config.startColumn)
                || config.startColumn < 0
                || config.startColumn !== table.getRange().startColumn) {
                return false;
            }
        }
        if (config.operationType === IRangeOperationTypeEnum.Insert
            && config.rowColType === IRowColTypeEnum.Col
            && config.columnsJson !== undefined) {
            const existingIds = new Set(table.getTableInfo().columns.map((column) => column.id));
            return validateInsertedColumns(config.columnsJson, config.count, existingIds);
        }
        return true;
    }

    private _validateRangeUpdate(table: Table, oldRange: IRange, config: ITableRangeUpdate): boolean {
        if (config.insertedColumns === undefined) {
            return true;
        }
        const { expectedCount, survivingIds } = resolveRangeUpdateColumnExpectation(table, oldRange, config.newRange);
        return validateInsertedColumns(config.insertedColumns, expectedCount, survivingIds);
    }

    operationTableRowCol(unitId: string, tableId: string, config: ITableRangeRowColOperation, emitEvent = true): boolean {
        const table = this.getTableById(unitId, tableId);
        if (!table || !this._validateRowColOperation(table, config)) return false;
        const { operationType, rowColType, index, count, columnsJson } = config;
        const oldRange = table.getRange();
        const newRange = resolveRangeAfterRowColOperation(oldRange, config);
        if (operationType === IRangeOperationTypeEnum.Insert) {
            if (rowColType === IRowColTypeEnum.Col) {
                const prefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
                for (let i = 0; i < count; i++) {
                    // There is no need to enforce column name uniqueness.
                    const column = this._createColumn(columnsJson?.[i], table.getColumnsCount() + 1 + i, prefix);
                    const columnIndex = index + i - oldRange.startColumn;
                    table.insertColumn(columnIndex, column);
                }
            }
        } else if (rowColType === IRowColTypeEnum.Col) {
            // Remove columns from the end to avoid index shifting
            for (let i = count - 1; i >= 0; i--) {
                const columnIndex = index + i - oldRange.startColumn;
                table.removeColumn(columnIndex);
            }
        }

        table.setRange(newRange);
        const filters = table.getTableFilters();
        if (rowColType === IRowColTypeEnum.Row) {
            filters.applyRowOperation(config);
            filters.clampFilterOutRows(table.getValidDataRange());
        } else if (rowColType === IRowColTypeEnum.Col) {
            filters.applyColumnOperation(config, oldRange.startColumn);
        }

        if (emitEvent) {
            this._tableRangeChanged$.next({
                unitId,
                subUnitId: table.getSubunitId(),
                tableId,
                range: newRange,
                oldRange,
            });
        }
        return true;
    }

    updateTableRange(unitId: string, tableId: string, config: ITableRangeUpdate, emitEvent = true): boolean {
        const table = this.getTableById(unitId, tableId);
        if (!table) return false;
        const oldRange = table.getRange();
        if (!this._validateRangeUpdate(table, oldRange, config)) {
            return false;
        }
        const newRange = config.newRange;
        const insertedColumns = config.insertedColumns;
        const columnsChanged = newRange.startColumn !== oldRange.startColumn || newRange.endColumn !== oldRange.endColumn;
        if (columnsChanged) {
            const columnPrefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
            const overlapStart = Math.max(oldRange.startColumn, newRange.startColumn);
            const overlapEnd = Math.min(oldRange.endColumn, newRange.endColumn);

            if (overlapStart > overlapEnd) {
                const newColCount = Math.max(0, newRange.endColumn - newRange.startColumn + 1);
                while (table.getColumnsCount() > 0) {
                    table.removeColumn(table.getColumnsCount() - 1);
                }
                for (let i = 0; i < newColCount; i++) {
                    table.insertColumn(i, this._createColumn(insertedColumns?.[i], i + 1, columnPrefix));
                }
            } else {
                const removeLeft = overlapStart - oldRange.startColumn;
                for (let i = 0; i < removeLeft; i++) {
                    table.removeColumn(0);
                }
                const removeRight = oldRange.endColumn - overlapEnd;
                for (let i = 0; i < removeRight; i++) {
                    table.removeColumn(table.getColumnsCount() - 1);
                }
                const addLeft = Math.max(0, oldRange.startColumn - newRange.startColumn);
                for (let i = 0; i < addLeft; i++) {
                    table.insertColumn(i, this._createColumn(insertedColumns?.[i], table.getColumnsCount() + 1, columnPrefix));
                }
                const addRight = Math.max(0, newRange.endColumn - oldRange.endColumn);
                for (let i = 0; i < addRight; i++) {
                    table.insertColumn(
                        table.getColumnsCount(),
                        this._createColumn(insertedColumns?.[addLeft + i], table.getColumnsCount() + 1, columnPrefix)
                    );
                }
            }
        }

        table.setRange(newRange);
        const filters = table.getTableFilters();
        if (columnsChanged) {
            filters.applyColumnResize(oldRange, newRange);
        }
        filters.clampFilterOutRows(table.getValidDataRange());

        if (emitEvent) {
            this._tableRangeChanged$.next({
                unitId,
                subUnitId: table.getSubunitId(),
                tableId,
                range: newRange,
                oldRange,
            });
        }
        return true;
    }

    moveTable(unitId: string, tableId: string, subUnitId: string, range: ITableRange) {
        const table = this.getTableById(unitId, tableId);
        if (!table) {
            return;
        }
        const oldRange = table.getRange();
        const oldSubUnitId = table.getSubunitId();
        const rowDelta = range.startRow - oldRange.startRow;
        table.setSubunitId(subUnitId);
        table.setRange({ ...range });
        const filters = table.getTableFilters();
        filters.shiftFilterOutRows(rowDelta);
        filters.clampFilterOutRows(table.getValidDataRange());
        this._tableRangeChanged$.next({
            unitId,
            subUnitId,
            oldSubUnitId,
            tableId,
            range: { ...range },
            oldRange,
        });
    }

    private _validateSetTableConfig(table: Table, oldRange: IRange, config: ITableSetConfig): boolean {
        const { updateRange, rowColOperation, options, restoredFilterOutRows } = config;
        if (rowColOperation && !this._validateRowColOperation(table, rowColOperation)) {
            return false;
        }
        const rangeAfterRowCol = rowColOperation ? resolveRangeAfterRowColOperation(oldRange, rowColOperation) : oldRange;
        if (updateRange && !this._validateRangeUpdate(table, rangeAfterRowCol, updateRange)) {
            return false;
        }
        if (restoredFilterOutRows === undefined) {
            return true;
        }
        if (!isValidUniqueRowIndexArray(restoredFilterOutRows)) {
            return false;
        }
        if (!restoredFilterOutRows.length) {
            return true;
        }
        const finalRange = updateRange ? updateRange.newRange : rangeAfterRowCol;
        const finalShowHeader = options?.showHeader ?? table.isShowHeader();
        const finalShowFooter = options?.showFooter ?? table.isShowFooter();
        if (!hasTableDataRows(finalRange, finalShowHeader, finalShowFooter)) {
            return false;
        }
        const finalBody = getTableBodyRange(finalRange, finalShowHeader, finalShowFooter);
        return restoredFilterOutRows.every((row) => row >= finalBody.startRow && row <= finalBody.endRow);
    }

    private _applyTableColumnMetadata(table: Table, config: ITableSetConfig): void {
        if (config.calculatedColumn) {
            const column = table.getColumn(config.calculatedColumn.columnId);
            if (column) {
                column.formula = config.calculatedColumn.formula;
                column.formulaIsArray = config.calculatedColumn.formulaIsArray;
            }
        }
        if (config.filterButtons) {
            if (config.filterButtons.showAutoFilter !== undefined) {
                table.setShowAutoFilter(config.filterButtons.showAutoFilter);
            }
            for (const [columnId, visible] of Object.entries(config.filterButtons.columns ?? {})) {
                const column = table.getColumn(columnId);
                if (column) {
                    column.showFilterButton = visible;
                }
            }
        }
    }

    setTableByConfig(unitId: string, tableId: string, config: ITableSetConfig): boolean {
        const table = this._tableMap.get(unitId)?.get(tableId);
        if (!table) {
            return false;
        }
        const oldRange = table.getRange();
        // Validate column definitions and restored row indexes before changing any table state.
        if (!this._validateSetTableConfig(table, oldRange, config)) {
            return false;
        }

        const { name, updateRange, rowColOperation, theme, sortInfo, options, restoredFilterOutRows } = config;
        const subUnitId = table.getSubunitId();
        const rowVisibilityChanged = Boolean(options && table.setRowVisibility(options));
        this._applyTableColumnMetadata(table, config);
        if (name) {
            const oldTableName = table.getDisplayName();
            table.setDisplayName(name);
            this._tableNameChanged$.next({ unitId, subUnitId, tableId, tableName: name, oldTableName });
        }
        if (rowColOperation) {
            this.operationTableRowCol(unitId, tableId, rowColOperation, false);
        }
        if (updateRange) {
            this.updateTableRange(unitId, tableId, updateRange, false);
        } else if (!rowColOperation && rowVisibilityChanged) {
            table.getTableFilters().clampFilterOutRows(table.getValidDataRange());
        }
        if (restoredFilterOutRows?.length) {
            table.getTableFilters().addFilterOutRows(restoredFilterOutRows);
        }
        if (rowColOperation || updateRange || rowVisibilityChanged || restoredFilterOutRows?.length) {
            this._tableRangeChanged$.next({ unitId, subUnitId: table.getSubunitId(), tableId, range: table.getRange(), oldRange });
        }
        if (theme) {
            const oldTheme = table.getTableStyleId() ?? 'default';
            table.setTableStyleId(theme);
            this._tableThemeChanged$.next({ unitId, subUnitId, tableId, theme, oldTheme });
        }
        if ('sortInfo' in config) {
            table.getTableFilters().setSortInfo(sortInfo);
        }
        return true;
    }

    toJSON(unitId: string): ITableResource {
        const result: ITableResource = {};
        const unitMap = this._tableMap.get(unitId);
        if (unitMap) {
            unitMap.forEach((table) => {
                const subUnitId = table.getSubunitId();
                if (!result[subUnitId]) {
                    const tableFilteredOutRows = new Set<number>();
                    const tables = this.getTablesBySubunitId(unitId, subUnitId);
                    tables.forEach((table) => {
                        const tableFilteredRows = table.getTableFilters().getFilterOutRows();
                        if (!tableFilteredRows) {
                            return;
                        }
                        for (const row of tableFilteredRows) {
                            tableFilteredOutRows.add(row);
                        }
                    });
                    result[subUnitId] = {
                        tables: [] as ITableJson[],
                        tableFilteredOutRows: Array.from(tableFilteredOutRows).sort((a, b) => a - b),
                    };
                }
                result[subUnitId].tables.push(table.toJSON());
            });
        }
        return result;
    }

    fromJSON(unitId: string, data: ITableResource) {
        const unitMap = this._ensureUnit(unitId);
        const subUnitIds = Object.keys(data);
        subUnitIds.forEach((subUnitId) => {
            const target = getSheetCommandTarget(this._univerInstanceService, { unitId, subUnitId });
            if (!target) {
                return;
            }
            const sheet = target.worksheet;
            let tables;
            // adjust code for older data structures
            if (data[subUnitId].tables) {
                tables = data[subUnitId].tables;
            } else if (Array.isArray(data[subUnitId])) {
                // for older versions, where tables were not nested under subUnitId
                tables = data[subUnitId] as unknown as ITableJson[];
            }
            if (!tables) {
                return;
            }
            const cachedFilteredOutRows = data[subUnitId].tableFilteredOutRows;
            tables.forEach((table) => {
                const header = this.getColumnHeader(unitId, subUnitId, table.range);
                const tableInstance = new Table(table.id, table.name, table.range, header, table.options);
                tableInstance.setTableMeta(table.meta);
                if (table.columns.length) {
                    tableInstance.setColumns(table.columns);
                }
                if (table.filters) {
                    const tableFilter = tableInstance.getTableFilters();
                    tableFilter.fromJSON(table.filters);
                    const validDataRange = tableInstance.getValidDataRange();
                    const hasPerTableCache = Object.prototype.hasOwnProperty.call(table.filters, 'cachedFilteredOut')
                        && table.filters.cachedFilteredOut !== undefined;
                    if (hasPerTableCache) {
                        tableFilter.setFilterOutRows(
                            validDataRange && Array.isArray(table.filters.cachedFilteredOut)
                                ? table.filters.cachedFilteredOut.filter((row) => (
                                    typeof row === 'number'
                                    && Number.isSafeInteger(row)
                                    && row >= validDataRange.startRow
                                    && row <= validDataRange.endRow
                                ))
                                : []
                        );
                    } else if (Array.isArray(cachedFilteredOutRows)) {
                        tableFilter.setFilterOutRows(
                            validDataRange
                                ? cachedFilteredOutRows.filter((row) => row >= validDataRange.startRow && row <= validDataRange.endRow)
                                : []
                        );
                    } else if (validDataRange) {
                        tableFilter.doFilter(sheet, validDataRange, target.workbook.getDateSystem());
                    }
                }
                tableInstance.setSubunitId(subUnitId);
                unitMap.set(table.id, tableInstance);
                this._tableAdd$.next({
                    unitId,
                    subUnitId,
                    range: table.range,
                    tableName: table.name,
                    tableId: table.id,
                    tableStyleId: table.options?.tableStyleId,
                });
            });
        });
        this._tableInitStatus.next(true);
    }

    deleteUnitId(unitId: string) {
        const unitMap = this._tableMap.get(unitId);
        if (unitMap) {
            unitMap.forEach((table) => table.dispose());
        }
        this._tableMap.delete(unitId);
    }

    override dispose() {
        super.dispose();

        this._tableAdd$.complete();
        this._tableDelete$.complete();
        this._tableNameChanged$.complete();
        this._tableRangeChanged$.complete();
        this._tableThemeChanged$.complete();
        this._tableFilterChanged$.complete();
        this._tableInitStatus.complete();

        this._tableMap.forEach((unitMap) => {
            unitMap.forEach((table) => table.dispose());
            unitMap.clear();
        });
        this._tableMap.clear();
    }
}
