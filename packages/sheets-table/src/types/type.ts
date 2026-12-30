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

import type { FilterSelectionMode, IRange, IStyleData, Nullable, RecordValue } from '@univerjs/core';
import type {
    SheetsTableButtonStateEnum,
    SheetsTableSortStateEnum,
    TableColumnDataTypeEnum,
    TableColumnFilterTypeEnum,
    TableConditionTypeEnum,
    TableDateCompareTypeEnum,
    TableNumberCompareTypeEnum,
    TableStringCompareTypeEnum,
} from './enum';

export interface ITableRange {
    startRow: number;
    startColumn: number;
    endRow: number;
    endColumn: number;
}

export interface ITableOptions {
    /**
     * Whether to show the header row.
     * @todo not support yet
     */
    showHeader?: boolean;
    /**
     * Whether to show the footer row.
     * @todo not support yet
     */
    showFooter?: boolean;
    /**
     * Whether the table has an AutoFilter control.
     * @default true
     */
    showAutoFilter?: boolean;
    /**
     * The table style id. If the property is empty, the default style will be used.
     * @default: table-default-0 ~ table-default-5
     */
    tableStyleId?: string;
    /**
     * The total number of rows in the table.
     * @todo not support yet
     */
    hasTotalRow?: boolean;
    /**
     * The columns of the table. If not provided, default columns will be generated based on the range.
     */
    columns?: ITableColumnJson[];
    /**
     * The column filters of the table.
     */
    filters?: ITableFilterItem[];
}

export interface ITableFilterJSON {
    tableColumnFilterList?: (ITableFilterItem | undefined)[];
    tableSortInfo?: { columnIndex: number; sortState: SheetsTableSortStateEnum };
}

export type ITableFilterItem =
    | ITableManualFilterItem
    | ITableConditionFilterItem
    | ITableColorFilterItem
    | ITableRecordFilterItem;
export type TableMetaType = Record<string, any>;

/**
 * Represents the table filter item, filter data by provided values.
 */
export interface ITableManualFilterItem {
    filterType: TableColumnFilterTypeEnum.manual;
    values: string[];
    isAllSelected?: boolean;
}

/**
 * Represents the table filter item, filter data by provided condition rules.
 */
export interface ITableConditionFilterItem {
    filterType: TableColumnFilterTypeEnum.condition;
    filterInfo: ITableDateFilterInfo | ITableStringFilterInfo | ITableNumberFilterInfo | ITableLogicFilterInfo;
}

/**
 * Represents the table filter item, filter data by cell fill or text colors.
 */
export interface ITableColorFilterItem {
    filterType: TableColumnFilterTypeEnum.color;
    cellFillColors?: Array<string | null>;
    cellTextColors?: Array<string | null>;
}

/**
 * Represents a compact typed value filter. An absent filter represents all values.
 */
export interface ITableRecordFilterItem {
    filterType: TableColumnFilterTypeEnum.record;
    mode: FilterSelectionMode.Include | FilterSelectionMode.Exclude;
    values: RecordValue[];
}

export interface ITableDateFilterInfo {
    conditionType: TableConditionTypeEnum.Date;
    compareType: TableDateCompareTypeEnum;
    // Date-like strings
    expectedValue?: string | [string, string] | Date | [Date, Date];
    anchorTime?: number;
}

export interface ITableStringFilterInfo {
    conditionType: TableConditionTypeEnum.String;
    compareType: TableStringCompareTypeEnum;
    expectedValue: string;
}

export interface ITableNumberFilterInfo {
    conditionType: TableConditionTypeEnum.Number;
    compareType: TableNumberCompareTypeEnum;
    expectedValue: number | [number, number];
}

export interface ITableLogicFilterInfo {
    conditionType: TableConditionTypeEnum.Logic;
    compareType: TableNumberCompareTypeEnum;
    expectedValue: (ITableDateFilterInfo | ITableStringFilterInfo | ITableNumberFilterInfo)[];
}

export interface ITableAddedEvent {
    unitId: string;
    subUnitId: string;
    tableId: string;
    tableName: string;
    range: ITableRange;
    tableStyleId?: string;
}

export interface ITableRowEdit {
    operationType: IRangeOperationTypeEnum;
    /** Absolute worksheet row of the row insertion or deletion. */
    index: number;
    count: number;
    /** Whether the same edit also emits a strip MoveRangeMutation shifting trailing cells. */
    shiftsCells?: boolean;
}

export interface ITableRangeUpdate {
    newRange: IRange;
    /** Descriptive row edit hint for reference listeners; never mutates table geometry directly. */
    rowEdit?: ITableRowEdit;
}

export enum IRangeOperationTypeEnum {
    Insert = 'insert',
    Delete = 'delete',
};

export enum IRowColTypeEnum {
    Row = 'row',
    Col = 'column',
}

export interface ITableRangeRowColOperation {
    operationType: IRangeOperationTypeEnum;
    rowColType: IRowColTypeEnum;
    index: number;
    count: number;
    columnsJson?: ITableColumnJson[];
    /** Whether the same edit also emits a strip MoveRangeMutation shifting trailing cells. */
    shiftsCells?: boolean;
}

/** Changes button visibility without clearing existing filter criteria. */
export interface ITableFilterButtonConfig {
    showAutoFilter?: boolean;
    /** Partial update keyed by stable table column ID, not worksheet column index. */
    columns?: Record<string, boolean>;
}

/** Formula is anchored at the first data row; an empty formula stops automatic filling. */
export interface ITableCalculatedColumnConfig {
    columnId: string;
    formula: string;
    /** Preserve imported array semantics when omitted. */
    formulaIsArray?: boolean;
}

export interface ITableSetConfig {
    calculatedColumn?: ITableCalculatedColumnConfig;
    filterButtons?: ITableFilterButtonConfig;
    name?: string;
    updateRange?: ITableRangeUpdate;
    rowColOperation?: ITableRangeRowColOperation;
    theme?: string;
    sortInfo?: ITableFilterJSON['tableSortInfo'];
    options?: Pick<ITableOptions, 'showHeader' | 'showFooter'>;
}

interface ITableBaseEvent {
    unitId: string;
    subUnitId: string;
    tableId: string;
}
export interface ITableNameChangedEvent extends ITableBaseEvent {
    tableName: string;
    oldTableName: string;
}

export interface ITableRangeChangedEvent extends ITableBaseEvent {
    /** The worksheet mutation already moves cell references along with this Table. */
    fromWorksheet?: boolean;
    /** Absolute worksheet row of an insertion or deletion inside the range. */
    rowIndex?: number;
    /** Absolute worksheet column of an insertion or deletion inside the range. */
    columnIndex?: number;
    range: ITableRange;
    oldRange: ITableRange;
    oldSubUnitId?: string;
}

export interface ITableLayout {
    subUnitId: string;
    range: ITableRange;
    bodyRange: IRange;
    showHeader: boolean;
    showFooter: boolean;
}

export type TableEdit =
    | { type: 'add' }
    | { type: 'delete' }
    | { type: 'move'; fromWorksheet?: boolean }
    | { type: 'resize' }
    | { type: 'visibility' }
    | { type: 'insert' | 'remove'; axis: 'row' | 'column'; index: number; count: number; shiftsCells?: boolean };

export interface ITableChange {
    unitId: string;
    tableId: string;
    before?: ITableLayout;
    after?: ITableLayout;
    edit: TableEdit;
}

export interface ITableThemeChangedEvent extends ITableBaseEvent {
    theme: string;
    oldTheme: string;
}

export type ITableDeletedEvent = ITableAddedEvent & {
    tableStyleId?: string;
};

export interface ITableFilterChangedEvent {
    unitId: string;
    subUnitId: string;
    tableId: string;
    oldSubUnitId?: string;
}
export interface ITableColumnJson {
    dataType: TableColumnDataTypeEnum;
    id: string;
    displayName: string;
    formula: string;
    formulaIsArray?: boolean;
    totalsRowLabel?: string;
    totalsRowFunction?: string;
    totalsRowFormula?: string;
    /**
     * Whether to show the filter button for this table column.
     * @default true
     */
    showFilterButton?: boolean;
    meta: TableMetaType;
    style: IStyleData;
}

export interface ITableJson {
    id: string;
    name: string;
    range: ITableRange;
    options: ITableOptions;
    filters: ITableFilterJSON;
    columns: ITableColumnJson[];
    meta: TableMetaType;
}

export interface ITableInfo {
    id: string;
    name: string;
    subUnitId: string;
    range: ITableRange;
    meta: TableMetaType;
    columns: ITableColumnJson[];
    showHeader: boolean;
    showAutoFilter: boolean;
}

export interface ITableInfoWithUnitId extends ITableInfo {
    unitId: string;
}

export interface ITableResource {
    [subUnitId: string]: {
        tables: ITableJson[];
        /**
         * The rows that are filtered out by the table filter
         */
        tableFilteredOutRows: number[];
    };
}

export interface ITableRelationItem {
    tableId: string;
    relationColumnId: string;
}

/**
 * Table relation tuple type, first item is the main table, second item is the sub table
 */
export type TableRelationTupleType = [ITableRelationItem, ITableRelationItem];

export type SubTableColumnItem = ITableColumnJson & { tableId: string };

export interface IDateValue {
    /**
     * @description the date value,  it stores the number of seconds since January 1, 1970, 00:00:00 UTC, it is same to excel date value
     */
    v: number;
    /**
     * @description only date type has this property, we can use it to format the date
     */
    f: string;
}
type IBlankValue = null | undefined;

export type IDataFieldValue = string | number | boolean | IDateValue | IBlankValue;

/**
 * Represents the table header information, which save the original column id and display name of table.
 */
export interface IHeadersTableInfoList {
    tableId: string;
    columnId: string;
    displayName: string;
}
export interface ITableData {
    headers: string[];
    headersTableInfoList: IHeadersTableInfoList[];
    data: Nullable<IDataFieldValue>[][];
}

export interface ICalculatedOptions {
    average?: number;
    list?: number[];
}

export interface ITableRangeWithState {
    range: ITableRange;
    states: SheetsTableButtonStateEnum[];
    tableId: string;
}
