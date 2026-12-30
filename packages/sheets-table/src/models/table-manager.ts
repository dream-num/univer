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
    ITableChange,
    ITableColumnJson,
    ITableDeletedEvent,
    ITableFilterChangedEvent,
    ITableFilterItem,
    ITableInfoWithUnitId,
    ITableJson,
    ITableLayout,
    ITableNameChangedEvent,
    ITableOptions,
    ITableRange,
    ITableRangeChangedEvent,
    ITableRangeRowColOperation,
    ITableRangeUpdate,
    ITableRangeWithState,
    ITableResource,
    ITableRowEdit,
    ITableSetConfig,
    ITableThemeChangedEvent,
    TableEdit,
    TableMetaType,
} from '../types/type';
import {
    IRangeOperationTypeEnum,
    IRowColTypeEnum,
} from '../types/type';
import { convertCellDataToString, getColumnName } from '../util';
import { Table } from './table';
import { TableColumn } from './table-column';
import { hasTableDxfStyles } from './table-dxf';

export function captureTableLayout(table: Table): ITableLayout {
    return {
        subUnitId: table.getSubunitId(),
        range: table.getRange(),
        bodyRange: table.getTableFilterRange(),
        showHeader: table.isShowHeader(),
        showFooter: table.isShowFooter(),
    };
}

function getValidRowEdit(oldRange: ITableRange, newRange: ITableRange, rowEdit?: ITableRowEdit): ITableRowEdit | undefined {
    if (!rowEdit) return undefined;
    const { operationType, index, count } = rowEdit;
    if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(index)) return undefined;
    if (newRange.startColumn !== oldRange.startColumn || newRange.endColumn !== oldRange.endColumn) return undefined;
    const heightDelta = (newRange.endRow - newRange.startRow) - (oldRange.endRow - oldRange.startRow);
    if (operationType === IRangeOperationTypeEnum.Insert) {
        if (heightDelta !== count) return undefined;
        const appendsDown = newRange.startRow === oldRange.startRow
            && index >= oldRange.startRow
            && index <= oldRange.endRow + 1;
        const prependsTop = newRange.endRow === oldRange.endRow
            && newRange.startRow === oldRange.startRow - count
            && index === newRange.startRow;
        return appendsDown || prependsTop ? rowEdit : undefined;
    }
    if (operationType === IRangeOperationTypeEnum.Delete) {
        if (heightDelta !== -count) return undefined;
        const anchoredEdge = newRange.startRow === oldRange.startRow || newRange.endRow === oldRange.endRow;
        return anchoredEdge && index >= oldRange.startRow && index + count - 1 <= oldRange.endRow ? rowEdit : undefined;
    }
    return undefined;
}

function classifyTableRangeEdit(
    fromWorksheet: boolean | undefined,
    validRowEdit: ITableRowEdit | undefined,
    visibilityOnly: boolean | undefined
): TableEdit {
    if (fromWorksheet) return { type: 'move', fromWorksheet: true };
    if (validRowEdit) {
        return {
            type: validRowEdit.operationType === IRangeOperationTypeEnum.Insert ? 'insert' : 'remove',
            axis: 'row',
            index: validRowEdit.index,
            count: validRowEdit.count,
            ...(validRowEdit.shiftsCells !== undefined ? { shiftsCells: validRowEdit.shiftsCells } : {}),
        };
    }
    return visibilityOnly ? { type: 'visibility' } : { type: 'resize' };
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

    private _tableChange$ = new Subject<ITableChange>();
    public tableChange$ = this._tableChange$.asObservable();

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
        if (this._tableChange$.observed) {
            this._tableChange$.next({
                unitId,
                tableId: id,
                after: captureTableLayout(table),
                edit: { type: 'add' },
            });
        }

        if (options?.filters) {
            const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
            const worksheet = workbook?.getSheetBySheetId(subUnitId);
            table.getTableFilters().doFilter(worksheet!, range, workbook?.getDateSystem());
            this._tableFilterChanged$.next({
                unitId,
                subUnitId,
                tableId: id,
            });
        }

        return id;
    }

    addFilter(unitId: string, tableId: string, column: number, filter: ITableFilterItem | undefined) {
        const table = this.getTable(unitId, tableId);
        if (table) {
            const tableFilter = table.getTableFilters();
            tableFilter.setColumnFilter(column, filter);
            const subUnitId = table.getSubunitId();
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
    getUniqueTableName(unitId: string, baseName: string) {
        const unitMap = this._tableMap.get(unitId);
        if (!unitMap) {
            return baseName;
        }
        const tableNamesSet = new Set(Array.from(unitMap.values()).map((table) => table.getDisplayName()));
        let newName = baseName;
        let count = 1;
        while (tableNamesSet.has(newName)) {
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
            const before = this._tableChange$.observed ? captureTableLayout(table) : undefined;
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
            if (before) {
                this._tableChange$.next({
                    unitId,
                    tableId,
                    before,
                    edit: { type: 'delete' },
                });
            }
        }
    }

    createInsertedColumns(table: Table, count: number, columns?: ITableColumnJson[]): ITableColumnJson[] {
        const prefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
        return Array.from({ length: count }, (_, index) => columns?.[index] ??
            new TableColumn(generateRandomId(), getColumnName(table.getColumnsCount() + index + 1, prefix)).toJSON());
    }

    operationTableRowCol(unitId: string, tableId: string, config: ITableRangeRowColOperation, beforeLayout?: ITableLayout) {
        const table = this.getTableById(unitId, tableId);
        if (!table) return;
        const before = beforeLayout ?? (this._tableChange$.observed ? captureTableLayout(table) : undefined);
        const { operationType, rowColType, index, count, columnsJson } = config;
        const oldRange = table.getRange();
        const newRange = { ...oldRange };
        if (operationType === IRangeOperationTypeEnum.Insert) {
            if (rowColType === IRowColTypeEnum.Row) {
                newRange.endRow += count;
            } else if (rowColType === IRowColTypeEnum.Col) {
                newRange.endColumn += count;

                for (let i = 0; i < count; i++) {
                    // There is no need to enforce column name uniqueness.
                    const definition = columnsJson?.[i];
                    const column = new TableColumn(
                        definition?.id ?? generateRandomId(),
                        definition?.displayName ?? getColumnName(
                            table.getColumnsCount() + 1 + i,
                            this._localeService.t<LocaleKey>('sheets-table.columnPrefix')
                        )
                    );
                    if (definition) {
                        column.fromJSON(definition);
                    }
                    const columnIndex = index + i - oldRange.startColumn;
                    table.insertColumn(columnIndex, column);
                }
            }
        } else {
            if (rowColType === IRowColTypeEnum.Row) {
                newRange.endRow -= count;
            } else if (rowColType === IRowColTypeEnum.Col) {
                newRange.endColumn -= count;
                // Remove columns from the end to avoid index shifting
                for (let i = count - 1; i >= 0; i--) {
                    const columnIndex = index + i - oldRange.startColumn;
                    table.removeColumn(columnIndex);
                }
            }
        }

        table.setRange(newRange);
        this._tableRangeChanged$.next({
            unitId,
            subUnitId: table.getSubunitId(),
            tableId,
            range: newRange,
            oldRange,
            ...(rowColType === IRowColTypeEnum.Row ? { rowIndex: index } : { columnIndex: index }),
        });
        if (before) {
            this._tableChange$.next({
                unitId,
                tableId,
                before,
                after: captureTableLayout(table),
                edit: {
                    type: operationType === IRangeOperationTypeEnum.Insert ? 'insert' : 'remove',
                    axis: rowColType === IRowColTypeEnum.Row ? 'row' : 'column',
                    index,
                    count,
                    ...(config.shiftsCells !== undefined ? { shiftsCells: config.shiftsCells } : {}),
                },
            });
        }
    }

    updateTableRange(
        unitId: string,
        tableId: string,
        config: ITableRangeUpdate,
        options?: Pick<ITableRangeChangedEvent, 'fromWorksheet'>,
        beforeLayout?: ITableLayout,
        visibilityOnly?: boolean
    ) {
        const table = this.getTableById(unitId, tableId);
        if (!table) return;
        const before = beforeLayout ?? (this._tableChange$.observed ? captureTableLayout(table) : undefined);
        const oldRange = table.getRange();
        const newRange = config.newRange;
        if (newRange.startColumn < oldRange.startColumn) {
            const diff = oldRange.startColumn - newRange.startColumn;
            const columnPrefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
            for (let i = 0; i < diff; i++) {
                table.insertColumn(oldRange.startColumn, new TableColumn(generateRandomId(), getColumnName(table.getColumnsCount() + 1, columnPrefix)));
            }
        } else if (newRange.startColumn > oldRange.startColumn) {
            const diff = newRange.startColumn - oldRange.startColumn;
            for (let i = diff - 1; i >= 0; i--) {
                const columnIndex = newRange.startColumn + i - oldRange.startColumn;
                table.removeColumn(columnIndex);
            }
        }

        if (newRange.endColumn < oldRange.endColumn) {
            const diff = oldRange.endColumn - newRange.endColumn;
            for (let i = diff - 1; i >= 0; i--) {
                const columnIndex = newRange.endColumn + i - oldRange.startColumn;
                table.removeColumn(columnIndex);
            }
        } else if (newRange.endColumn > oldRange.endColumn) {
            const diff = newRange.endColumn - oldRange.endColumn;
            const columnPrefix = this._localeService.t<LocaleKey>('sheets-table.columnPrefix');
            for (let i = 0; i < diff; i++) {
                table.insertColumn(oldRange.endColumn, new TableColumn(generateRandomId(), getColumnName(table.getColumnsCount() + 1, columnPrefix)));
            }
        }

        table.setRange(newRange);
        const validRowEdit = options?.fromWorksheet ? undefined : getValidRowEdit(oldRange, newRange, config.rowEdit);
        this._tableRangeChanged$.next({
            unitId,
            subUnitId: table.getSubunitId(),
            tableId,
            range: newRange,
            oldRange,
            ...(validRowEdit ? { rowIndex: validRowEdit.index } : {}),
            ...(options?.fromWorksheet && { fromWorksheet: true }),
        });
        if (before) {
            this._tableChange$.next({
                unitId,
                tableId,
                before,
                after: captureTableLayout(table),
                edit: classifyTableRangeEdit(options?.fromWorksheet, validRowEdit, visibilityOnly),
            });
        }
    }

    moveTable(unitId: string, tableId: string, subUnitId: string, range: ITableRange, options?: Pick<ITableRangeChangedEvent, 'fromWorksheet'>) {
        const table = this.getTableById(unitId, tableId);
        if (!table) {
            return;
        }
        const before = this._tableChange$.observed ? captureTableLayout(table) : undefined;
        const oldRange = table.getRange();
        const oldSubUnitId = table.getSubunitId();
        table.setSubunitId(subUnitId);
        table.setRange({ ...range });
        this._tableRangeChanged$.next({
            unitId,
            subUnitId,
            oldSubUnitId,
            tableId,
            range: { ...range },
            oldRange,
            ...(options?.fromWorksheet && { fromWorksheet: true }),
        });
        if (before) {
            this._tableChange$.next({
                unitId,
                tableId,
                before,
                after: captureTableLayout(table),
                edit: {
                    type: 'move',
                    ...(options?.fromWorksheet && { fromWorksheet: true }),
                },
            });
        }
        this._tableFilterChanged$.next({ unitId, subUnitId, oldSubUnitId, tableId });
    }

    setTableByConfig(unitId: string, tableId: string, config: ITableSetConfig) {
        const unitMap = this._tableMap.get(unitId);
        const table = unitMap?.get(tableId);
        if (!table) {
            return;
        }
        const subUnitId = table.getSubunitId();
        const beforeLayout = this._tableChange$.observed ? captureTableLayout(table) : undefined;
        const { name, updateRange, rowColOperation, theme, sortInfo, options, filterButtons } = config;
        const rowVisibilityChanged = options && table.setRowVisibility(options);
        if (config.calculatedColumn) {
            const column = table.getColumn(config.calculatedColumn.columnId);
            if (column) {
                column.formula = config.calculatedColumn.formula;
                column.formulaIsArray = config.calculatedColumn.formulaIsArray;
            }
        }
        if (filterButtons) {
            if (filterButtons.showAutoFilter !== undefined) {
                table.setShowAutoFilter(filterButtons.showAutoFilter);
            }
            for (const [columnId, visible] of Object.entries(filterButtons.columns ?? {})) {
                const column = table.getColumn(columnId);
                if (column) {
                    column.showFilterButton = visible;
                }
            }
        }
        if (name) {
            const oldTableName = table.getDisplayName();
            table.setDisplayName(name);
            this._tableNameChanged$.next({
                unitId,
                subUnitId,
                tableId,
                tableName: name,
                oldTableName,
            });
        }
        let pendingBefore = beforeLayout;
        if (rowColOperation) {
            this.operationTableRowCol(unitId, tableId, rowColOperation, pendingBefore);
            pendingBefore = undefined;
        }
        if (updateRange) {
            this.updateTableRange(unitId, tableId, updateRange, undefined, pendingBefore);
            pendingBefore = undefined;
        } else if (!rowColOperation && rowVisibilityChanged) {
            // Structured references use the data rows even when the outer bounds stay the same.
            this.updateTableRange(unitId, tableId, { newRange: table.getRange() }, undefined, pendingBefore, true);
        }
        if (theme) {
            const oldTheme = table.getTableStyleId() ?? 'default';
            table.setTableStyleId(theme);
            this._tableThemeChanged$.next({
                unitId,
                subUnitId,
                tableId,
                theme,
                oldTheme,
            });
        }

        if ('sortInfo' in config) {
            table.getTableFilters().setSortInfo(sortInfo);
        }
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
                        tableFilteredOutRows: Array.from(tableFilteredOutRows),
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
                    if (Array.isArray(cachedFilteredOutRows)) {
                        const { startRow, endRow } = tableInstance.getTableFilterRange();
                        tableFilter.setFilterOutRows(
                            cachedFilteredOutRows.filter((row) => row >= startRow && row <= endRow)
                        );
                    } else {
                        tableFilter.doFilter(sheet, tableInstance.getTableFilterRange(), target.workbook.getDateSystem());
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
                if (this._tableChange$.observed) {
                    this._tableChange$.next({
                        unitId,
                        tableId: table.id,
                        after: captureTableLayout(tableInstance),
                        edit: { type: 'add' },
                    });
                }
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
        this._tableChange$.complete();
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
