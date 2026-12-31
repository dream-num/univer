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

export { AddSheetTableCommand } from './commands/commands/add-sheet-table.command';
export type { IAddSheetTableCommandParams } from './commands/commands/add-sheet-table.command';
export type { IAddTableThemeCommandParams } from './commands/commands/add-table-theme.command';
export { AddTableThemeCommand } from './commands/commands/add-table-theme.command';
export { DeleteSheetTableCommand } from './commands/commands/delete-sheet-table.command';
export { ExpandSheetTableOnPasteCommand } from './commands/commands/expand-sheet-table-on-paste.command';
export type { ITableHeaderValueParams } from './commands/commands/expand-sheet-table.command';
export { RemoveTableThemeCommand } from './commands/commands/remove-table-theme.command';
export { SetSheetTableCommand } from './commands/commands/set-sheet-table.command';
export type { ISetSheetTableCommandParams } from './commands/commands/set-sheet-table.command';
export { SetSheetTableFilterCommand } from './commands/commands/set-table-filter.command';
export { SetSheetTableSortStateCommand } from './commands/commands/set-table-sort-state.command';
export {
    SheetTableInsertColCommand,
    SheetTableInsertColumnAtCommand,
    SheetTableInsertRowAtCommand,
    SheetTableInsertRowCommand,
    SheetTableRemoveColCommand,
    SheetTableRemoveColumnAtCommand,
    SheetTableRemoveRowCommand,
} from './commands/commands/sheet-table-row-col.command';
export { AddSheetTableMutation } from './commands/mutations/add-sheet-table.mutation';
export type { IAddSheetTableParams } from './commands/mutations/add-sheet-table.mutation';
export { DeleteSheetTableMutation } from './commands/mutations/delete-sheet-table.mutation';
export type { IDeleteSheetTableParams } from './commands/mutations/delete-sheet-table.mutation';
export { MoveSheetTableMutation } from './commands/mutations/move-sheet-table.mutation';
export type { IMoveSheetTableMutationParams } from './commands/mutations/move-sheet-table.mutation';
export { SetSheetTableMutation } from './commands/mutations/set-sheet-table.mutation';
export type { ISetSheetTableMutationParams } from './commands/mutations/set-sheet-table.mutation';
export { SetSheetTableFilterMutation } from './commands/mutations/set-table-filter.mutation';
export type { ISetSheetTableParams } from './commands/mutations/set-table-filter.mutation';
export { getPlaceholderRowCalculatedColumnFill } from './commands/utils/calculated-column';
export type { ITableRowInheritance } from './commands/utils/table-row-inheritance';
export type { IUniverSheetsTableConfig } from './config/config';
export { SHEET_TABLE_CUSTOM_THEME_PREFIX, TABLE_FILTER_EMPTY_VALUE } from './const';
export { SheetsTableThemeController } from './controllers/sheet-table-theme.controller';
export { SheetsTableController } from './controllers/sheets-table.controller';
export { customEmptyThemeWithBorderStyle, processStyleWithBorderStyle } from './controllers/table-theme.factory';
export { compileTableRecordFilter, getTableRecordValue } from './models/filter-util/record-filter';
export { TableManager } from './models/table-manager';
export { UniverSheetsTablePlugin } from './plugin';
export { TABLE_RANGE_EDIT_INTERCEPT_ID, TableRangeService } from './services/table-range.service';
export type {
    ITableRangeBatchStepProjection,
    ITableRangeCellMove,
    ITableRangeChange,
    ITableRangeEditBatch,
    ITableRangeEditEvent,
    ITableRangeEditMutationGroup,
    ITableRangeEditStep,
    ITableRangeMatch,
    ITableRangeProjection,
    ITableRangeReference,
    ITableRangeTarget,
} from './services/table-range.service';
export { SheetTableService } from './services/table.service';
export {
    SheetsTableButtonStateEnum,
    SheetsTableSortStateEnum,
    TableColumnDataTypeEnum,
    TableColumnFilterTypeEnum,
    TableConditionTypeEnum,
    TableDateCompareTypeEnum,
    TableNumberCompareTypeEnum,
    TableStringCompareTypeEnum,
} from './types/enum';
export type {
    ITableCalculatedColumnConfig,
    ITableColorFilterItem,
    ITableColumnJson,
    ITableConditionFilterItem,
    ITableData,
    ITableFilterButtonConfig,
    ITableFilterItem,
    ITableInfo,
    ITableInfoWithUnitId,
    ITableManualFilterItem,
    ITableOptions,
    ITableRange,
    ITableRangeWithState,
    ITableRecordFilterItem,
    TableMetaType,
    TableRelationTupleType,
} from './types/type';
export type { ITableJson, ITableSetConfig } from './types/type';
export { IRangeOperationTypeEnum, IRowColTypeEnum } from './types/type';
export {
    getExistingNamesSet,
    isColorTableFilter,
    isConditionFilter,
    isManualTableFilter,
    isRecordTableFilter,
} from './util';
export { hasTableDataRows } from './util/table-geometry';
export { validateSheetTableName } from './util/table-name';
export type { ISheetTableNameValidationResult, SheetTableNameValidationReason } from './util/table-name';
