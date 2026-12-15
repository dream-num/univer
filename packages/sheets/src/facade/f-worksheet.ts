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
    CellValue,
    CustomData,
    ICellData,
    IColumnData,
    IColumnRange,
    IFreeze,
    IObjectArrayPrimitiveType,
    IRange,
    IRowData,
    IRowRange,
    IStyleData,
    Nullable,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import type {
    ISetColDataCommandParams,
    ISetGridlinesColorCommandParams,
    ISetRowDataCommandParams,
    ISetTextWrapCommandParams,
    IToggleGridlinesCommandParams,
} from '@univerjs/sheets';
import type { LocaleKey } from '@univerjs/sheets/locale/types';
import {
    BooleanNumber,
    covertCellValue,
    createUniverError,
    Direction,
    generateIntervalsByPoints,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    LocaleService,
    ObjectMatrix,
    RANGE_TYPE,
    UniverError,
    UniverErrorCode,
    WorksheetHiddenState,
    WrapStrategy,
} from '@univerjs/core';
import { FBaseInitialable } from '@univerjs/core/facade';
import { deserializeRangeWithSheet } from '@univerjs/engine-formula';
import {
    AppendRowCommand,
    CancelFrozenCommand,
    ClearSelectionAllCommand,
    ClearSelectionContentCommand,
    ClearSelectionFormatCommand,
    copyRangeStyles,
    InsertColByRangeCommand,
    InsertRowByRangeCommand,
    MoveColsCommand,
    MoveRowsCommand,
    RemoveColByRangeCommand,
    RemoveRowByRangeCommand,
    SetColDataCommand,
    SetColHiddenCommand,
    SetColWidthCommand,
    SetFrozenCommand,
    SetGridlinesColorCommand,
    SetRowDataCommand,
    SetRowHeightCommand,
    SetRowHiddenCommand,
    SetSpecificColsVisibleCommand,
    SetSpecificRowsVisibleCommand,
    SetTabColorCommand,
    SetTextWrapCommand,
    SetWorksheetColumnCountCommand,
    SetWorksheetDefaultStyleCommand,
    SetWorksheetHideCommand,
    SetWorksheetNameCommand,
    SetWorksheetRowCountCommand,
    SetWorksheetRowIsAutoHeightCommand,
    SetWorksheetRowIsAutoHeightMutation,
    SetWorksheetShowCommand,
    SheetsSelectionsService,
    ToggleGridlinesCommand,
} from '@univerjs/sheets';
import type { FDefinedName } from './f-defined-name';
import type { FWorkbook } from './f-workbook';
import { SHEETS_CUSTOM_FIELD_WARNING_MESSAGE } from './const';
import { FDefinedNameBuilder } from './f-defined-name';
import { FRange } from './f-range';
import { FSelection } from './f-selection';
import { FWorksheetPermission } from './permission/f-worksheet-permission';
import { covertToColRange, covertToRowRange } from './utils';

function assertValidRowInsertion(methodName: string, rowIndex: number, rowCount: number, howMany: number): void {
    if (!Number.isInteger(howMany) || howMany <= 0) {
        throw createUniverError(
            RangeError,
            UniverErrorCode.INVALID_RANGE,
            `${methodName}(): row count ${howMany} must be a positive integer.`
        );
    }

    const lastRowIndex = rowCount - 1;
    if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > lastRowIndex) {
        throw createUniverError(
            RangeError,
            UniverErrorCode.INVALID_RANGE,
            `${methodName}(): row index ${rowIndex} is out of bounds. ` +
            `The worksheet has ${rowCount} rows; expected an integer from 0 to ${lastRowIndex}. ` +
            `To insert ${howMany} row(s) at the bottom, use insertRowsAfter(${lastRowIndex}, ${howMany}). ` +
            `To resize the worksheet directly, use setRowCount(${rowCount + howMany}).`
        );
    }
}

export interface IFacadeClearOptions {
    /** Clears only content when true and `formatOnly` is false. */
    contentsOnly?: boolean;
    /** Clears only formatting when true and `contentsOnly` is false. */
    formatOnly?: boolean;
}

/**
 * A Facade API object bounded to a worksheet. It provides a set of methods to interact with the worksheet.
 * @hideconstructor
 */
export class FWorksheet extends FBaseInitialable {
    /**
     * Creates a new worksheet facade instance
     * @param {FWorkbook} _fWorkbook - The facade workbook instance
     * @param {Workbook} _workbook - The workbook instance
     * @param {Worksheet} _worksheet - The worksheet instance
     * @param {Injector} _injector - The injector instance
     * @param {SheetsSelectionsService} _selectionManagerService - The selection manager service
     * @param {ILogService} _logService - The log service
     * @param {ICommandService} _commandService - The command service
     */
    constructor(
        protected readonly _fWorkbook: FWorkbook,
        protected readonly _workbook: Workbook,
        protected readonly _worksheet: Worksheet,
        @Inject(Injector) protected override readonly _injector: Injector,
        @Inject(SheetsSelectionsService) protected readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(ILogService) protected readonly _logService: ILogService,
        @ICommandService protected readonly _commandService: ICommandService
    ) {
        super(_injector);
    }

    /** Releases this facade's resources. Use `univerAPI.disposeUnit()` to unload the owning unit. */
    override dispose(): void {
        super.dispose();
        //@ts-ignore
        delete this._fWorkbook;
        //@ts-ignore
        delete this._workbook;
        //@ts-ignore
        delete this._worksheet;
    }

    /**
     * Get the worksheet instance.
     * @returns {Worksheet} The worksheet instance.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const sheet = fWorksheet.getSheet();
     * console.log(sheet);
     * ```
     */
    getSheet(): Worksheet {
        return this._worksheet;
    }

    /**
     * Get the injector instance.
     * @returns {Injector} The injector instance.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const injector = fWorksheet.getInject();
     * console.log(injector);
     * ```
     */
    getInject(): Injector {
        return this._injector;
    }

    /**
     * Get the workbook instance.
     * @returns {Workbook} The workbook instance.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const workbook = fWorksheet.getWorkbook();
     * console.log(workbook);
     * ```
     */
    getWorkbook(): Workbook {
        return this._workbook;
    }

    /**
     * Get the worksheet id.
     * @returns {string} The id of the worksheet.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const sheetId = fWorksheet.getSheetId();
     * console.log(sheetId);
     * ```
     */
    getSheetId(): string {
        return this._worksheet.getSheetId();
    }

    /**
     * Get the worksheet name.
     * @returns {string} The name of the worksheet.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const sheetName = fWorksheet.getSheetName();
     * console.log(sheetName);
     * ```
     */
    getSheetName(): string {
        return this._worksheet.getName();
    }

    /**
     * Get the current selection of the worksheet.
     * @returns {FSelection | null} The current selections, or `null` when no selection data is available.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const selection = fWorksheet.getSelection();
     * console.log(selection);
     * ```
     */
    getSelection(): FSelection | null {
        const selections = this._selectionManagerService.getCurrentSelections();
        if (!selections) {
            return null;
        }

        return this._injector.createInstance(FSelection, this._workbook, this._worksheet, selections);
    }

    // #region rows

    // #region default style

    /**
     * Get the default style of the worksheet.
     * @returns {Nullable<IStyleData> | string} The default style object or style ID, or a nullish value when no default style is set.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const defaultStyle = fWorksheet.getDefaultStyle();
     * console.log(defaultStyle);
     * ```
     */
    getDefaultStyle(): Nullable<IStyleData> | string {
        return this._worksheet.getDefaultCellStyle();
    }

    /**
     * Get the default style of the worksheet row
     * @param {number} index - The row index
     * @param {boolean} [keepRaw] - If true, return the raw style data maybe the style name or style data, otherwise return the data from row manager
     * @returns {(Nullable<IStyleData> | string)} The default style of the worksheet row name or style data
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get default style for row 0 (1)
     * const rowStyle = fWorksheet.getRowDefaultStyle(0);
     * console.log(rowStyle);
     * // Get raw style data for row 0
     * const rawRowStyle = fWorksheet.getRowDefaultStyle(0, true);
     * console.log(rawRowStyle);
     * ```
     */
    getRowDefaultStyle(index: number, keepRaw: boolean = false): Nullable<IStyleData> | string {
        // TODO@VicKun4937: should use function overload here
        return keepRaw ? this._worksheet.getRowStyle(index, keepRaw) : this._worksheet.getRowStyle(index);
    }

    /**
     * Get the default style of the worksheet column
     * @param {number} index - The column index
     * @param {boolean} [keepRaw] - If true, return the raw style data maybe the style name or style data, otherwise return the data from col manager
     * @returns {(Nullable<IStyleData> | string)} The default style of the worksheet column name or style data
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get default style for column 0 (A)
     * const colStyle = fWorksheet.getColumnDefaultStyle(0);
     * console.log(colStyle);
     * // Get raw style data for column 0
     * const rawColStyle = fWorksheet.getColumnDefaultStyle(0, true);
     * console.log(rawColStyle);
     * ```
     */
    getColumnDefaultStyle(index: number, keepRaw: boolean = false): Nullable<IStyleData> | string {
        // TODO@VicKun4937: should use function overload here
        return keepRaw ? this._worksheet.getColumnStyle(index, keepRaw) : this._worksheet.getColumnStyle(index);
    }

    /**
     * Set the default style of the worksheet
     * @param {string | Nullable<IStyleData>} style - A style ID or style object, or `null` to clear the default style.
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setDefaultStyle('default');
     * // or
     * // fWorksheet.setDefaultStyle({fs: 12, ff: 'Arial'});
     * ```
     */
    setDefaultStyle(style: string | Nullable<IStyleData>): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        this._commandService.syncExecuteCommand(SetWorksheetDefaultStyleCommand.id, {
            unitId,
            subUnitId,
            defaultStyle: style,
        });
        return this;
    }

    /**
     * Set the default style of the worksheet column
     * @param {number} index - The zero-based column index
     * @param {string | Nullable<IStyleData>} style - The style name or style data
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setColumnDefaultStyle(0, 'default');
     * // or
     * // fWorksheet.setColumnDefaultStyle(0, {fs: 12, ff: 'Arial'});
     * ```
     */
    setColumnDefaultStyle(index: number, style: string | Nullable<IStyleData>): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();

        const params: ISetColDataCommandParams = {
            unitId,
            subUnitId,
            columnData: {
                [index]: {
                    s: style,
                },
            },
        };

        this._commandService.syncExecuteCommand(SetColDataCommand.id, params);
        return this;
    }

    /**
     * Set the default style of the worksheet row
     * @param {number} index - The zero-based row index
     * @param {string | Nullable<IStyleData>} style - The style name or style data
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setRowDefaultStyle(0, 'default');
     * // or
     * // fWorksheet.setRowDefaultStyle(0, {fs: 12, ff: 'Arial'});
     * ```
     */
    setRowDefaultStyle(index: number, style: string | Nullable<IStyleData>): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();

        const params: ISetRowDataCommandParams = {
            unitId,
            subUnitId,
            rowData: {
                [index]: {
                    s: style,
                },
            },
        };

        this._commandService.syncExecuteCommand(SetRowDataCommand.id, params);
        return this;
    }

    // #endregion

    /**
     * Returns a Range object representing a single cell at the specified row and column.
     * @param {number} row - The row index of the cell.
     * @param {number} column - The column index of the cell.
     * @returns {FRange} A Range object representing the specified cell.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get range for cell at row 0, column 0 (A1)
     * const range = fWorksheet.getRange(0, 0);
     * console.log(range);
     * ```
     */
    getRange(row: number, column: number): FRange;
    /**
     * Returns a Range object representing a range starting at the specified row and column, with the specified number of rows.
     * @param {number} row - The starting row index of the range.
     * @param {number} column - The starting column index of the range.
     * @param {number} numRows - The number of rows in the range.
     * @returns {FRange} A Range object representing the specified range.
     */
    getRange(row: number, column: number, numRows: number): FRange;
    /**
     * Returns a Range object representing a range starting at the specified row and column, with the specified number of rows and columns.
     * @param {number} row - The starting row index of the range.
     * @param {number} column - The starting column index of the range.
     * @param {number} numRows - The number of rows in the range.
     * @param {number} numColumns - The number of columns in the range.
     * @returns {FRange} A Range object representing the specified range.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get range for cells A1:C3
     * const range = fWorksheet.getRange(0, 0, 3, 3);
     * console.log(range);
     * ```
     */
    getRange(row: number, column: number, numRows: number, numColumns: number): FRange;
    /**
     * Returns a Range object specified by A1 notation.
     * @param {string} a1Notation - A string representing a range in A1 notation.
     * @returns {FRange} A Range object representing the specified range.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get range for cells A1:C3
     * const range = fWorksheet.getRange("A1:C3");
     * console.log(range);
     * // Get range for a single cell
     * const cell = fWorksheet.getRange("B2");
     * console.log(cell);
     * // Get range with sheet name
     * const sheetName = fWorksheet.getSheetName();
     * const rangeWithSheet = fWorksheet.getRange(`${sheetName}!A1:C3`);
     * console.log(rangeWithSheet);
     * ```
     */
    getRange(a1Notation: string): FRange;
    /**
     * Returns a Range object for the specified range.
     * @param {IRange} range - The range specification.
     * @returns {FRange} A Range object representing the specified range.
     */
    getRange(range: IRange): FRange;
    getRange(rowOrA1Notation: IRange | number | string, column?: number, numRows?: number, numColumns?: number): FRange {
        let range: IRange;
        let sheet: Worksheet;

        if (typeof rowOrA1Notation === 'object') {
            range = rowOrA1Notation;
            sheet = this._worksheet;
        } else if (typeof rowOrA1Notation === 'string') {
            // A1 notation
            const { range: parsedRange, sheetName } = deserializeRangeWithSheet(rowOrA1Notation);

            const rangeSheet = sheetName ? this._workbook.getSheetBySheetName(sheetName) : this._worksheet;
            if (!rangeSheet) {
                throw new UniverError(UniverErrorCode.INVALID_RANGE, 'Range not found');
            }
            sheet = rangeSheet;

            range = {
                ...parsedRange,
                unitId: this._workbook.getUnitId(),
                sheetId: sheet.getSheetId(),
                // Use the current range instead of the future actual range to match Apps Script behavior.
                // Users can create the latest range in real time when needed. The range type is kept so
                // that a whole column/row range keeps behaving like one.
                startRow: parsedRange.rangeType === RANGE_TYPE.COLUMN ? 0 : parsedRange.startRow,
                endRow: parsedRange.rangeType === RANGE_TYPE.COLUMN ? sheet.getMaxRows() - 1 : parsedRange.endRow,
                startColumn: parsedRange.rangeType === RANGE_TYPE.ROW ? 0 : parsedRange.startColumn,
                endColumn: parsedRange.rangeType === RANGE_TYPE.ROW ? sheet.getMaxColumns() - 1 : parsedRange.endColumn,
            };
        } else if (typeof rowOrA1Notation === 'number' && column !== undefined) {
            sheet = this._worksheet;
            // Range
            range = {
                startRow: rowOrA1Notation,
                endRow: rowOrA1Notation + (numRows ?? 1) - 1,
                startColumn: column,
                endColumn: column + (numColumns ?? 1) - 1,
                unitId: this._workbook.getUnitId(),
                sheetId: this._worksheet.getSheetId(),
            };
        } else {
            throw new UniverError(UniverErrorCode.INVALID_RANGE, 'Invalid range specification');
        }

        return this._injector.createInstance(FRange, this._workbook, sheet, range);
    }

    /**
     * Returns the current number of columns in the sheet, regardless of content.
     * @returns {number} The maximum columns count of the sheet
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const totalColumns = fWorksheet.getMaxColumns();
     * console.log(`Sheet has ${totalColumns} columns`);
     * ```
     */
    getMaxColumns(): number {
        return this._worksheet.getMaxColumns();
    }

    /**
     * Returns the current number of rows in the sheet, regardless of content.
     * @returns {number}The maximum rows count of the sheet
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const totalRows = fWorksheet.getMaxRows();
     * console.log(`Sheet has ${totalRows} rows`);
     * ```
     */
    getMaxRows(): number {
        return this._worksheet.getMaxRows();
    }

    /**
     * Inserts a row after the given row position.
     *
     * To insert multiple rows, prefer {@link FWorksheet.insertRowsAfter} with the full count
     * instead of repeatedly calling this method.
     *
     * @param {number} afterPosition - The existing row after which the new row should be added. The index is zero-based and must be between 0 and `getMaxRows() - 1`.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert a row after the third row
     * fWorksheet.insertRowAfter(2);
     * // Insert a row after the first row
     * fWorksheet.insertRowAfter(0);
     * ```
     */
    insertRowAfter(afterPosition: number): FWorksheet {
        return this.insertRowsAfter(afterPosition, 1);
    }

    /**
     * Inserts a row before the given row position.
     *
     * To insert multiple rows, prefer {@link FWorksheet.insertRowsBefore} with the full count
     * instead of repeatedly calling this method.
     *
     * @param {number} beforePosition - The existing row before which the new row should be added. The index is zero-based and must be between 0 and `getMaxRows() - 1`.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert a row before the third row
     * fWorksheet.insertRowBefore(2);
     * // Insert a row before the first row
     * fWorksheet.insertRowBefore(0);
     * ```
     */
    insertRowBefore(beforePosition: number): FWorksheet {
        return this.insertRowsBefore(beforePosition, 1);
    }

    /**
     * Inserts one or more consecutive blank rows in a sheet starting at the specified location.
     *
     * For multiple consecutive rows, pass the full `numRows` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} rowIndex - The existing row before which rows are inserted. The index is zero-based and must be between 0 and `getMaxRows() - 1`.
     * @param {number} [numRows] - The positive number of rows to insert.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 rows before the third row
     * fWorksheet.insertRows(2, 3);
     * // Insert 1 row before the first row
     * fWorksheet.insertRows(0);
     * ```
     */
    insertRows(rowIndex: number, numRows: number = 1): FWorksheet {
        assertValidRowInsertion('insertRows', rowIndex, this.getMaxRows(), numRows);
        return this.insertRowsBefore(rowIndex, numRows);
    }

    /**
     * Inserts a number of rows after the given row position.
     * @param {number} afterPosition - The existing row after which the new rows should be added. The index is zero-based and must be between 0 and `getMaxRows() - 1`.
     * @param {number} howMany - The positive number of rows to insert.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 rows after the third row
     * fWorksheet.insertRowsAfter(2, 3);
     * // Insert 1 row after the first row
     * fWorksheet.insertRowsAfter(0, 1);
     * ```
     */
    insertRowsAfter(afterPosition: number, howMany: number): FWorksheet {
        assertValidRowInsertion('insertRowsAfter', afterPosition, this.getMaxRows(), howMany);

        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const direction = Direction.DOWN;

        const startRow = afterPosition + 1;
        const endRow = afterPosition + howMany;
        const startColumn = 0;
        const endColumn = this._worksheet.getColumnCount() - 1;

        // copy styles of the row below
        const cellValue = copyRangeStyles(this._worksheet, startRow, endRow, startColumn, endColumn, true, afterPosition);

        this._commandService.syncExecuteCommand(InsertRowByRangeCommand.id, {
            unitId,
            subUnitId,
            direction,
            range: {
                startRow,
                endRow,
                startColumn,
                endColumn,
            },
            cellValue,
        });

        return this;
    }

    /**
     * Inserts a number of rows before the given row position.
     * @param {number} beforePosition - The existing row before which the new rows should be added. The index is zero-based and must be between 0 and `getMaxRows() - 1`.
     * @param {number} howMany - The positive number of rows to insert.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 rows before the third row
     * fWorksheet.insertRowsBefore(2, 3);
     * // Insert 1 row before the first row
     * fWorksheet.insertRowsBefore(0, 1);
     * ```
     */
    insertRowsBefore(beforePosition: number, howMany: number): FWorksheet {
        assertValidRowInsertion('insertRowsBefore', beforePosition, this.getMaxRows(), howMany);

        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const direction = Direction.UP;

        const startRow = beforePosition;
        const endRow = beforePosition + howMany - 1;
        const startColumn = 0;
        const endColumn = this._worksheet.getColumnCount() - 1;

        // copy styles of the row above
        const cellValue = copyRangeStyles(this._worksheet, startRow, endRow, startColumn, endColumn, true, beforePosition - 1);

        this._commandService.syncExecuteCommand(InsertRowByRangeCommand.id, {
            unitId,
            subUnitId,
            direction,
            range: {
                startRow,
                endRow,
                startColumn,
                endColumn,
            },
            cellValue,
        });

        return this;
    }

    /**
     * Deletes the row at the given row position.
     *
     * For consecutive rows, prefer {@link FWorksheet.deleteRows} with the full count. For
     * non-contiguous rows, use {@link FWorksheet.deleteRowsByPoints} so shifting indices are handled
     * without a manual loop over this method.
     *
     * @param {number} rowPosition - The position of the row, starting at 0 for the first row.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete the third row
     * fWorksheet.deleteRow(2);
     * // Delete the first row
     * fWorksheet.deleteRow(0);
     * ```
     */
    deleteRow(rowPosition: number): FWorksheet {
        return this.deleteRows(rowPosition, 1);
    }

    /**
     * Deletes a number of rows starting at the given row position.
     * @param {number} rowPosition - The position of the first row to delete, starting at 0 for the first row.
     * @param {number} howMany - The number of rows to delete.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete 3 rows at row index 2 (rows 3-5)
     * fWorksheet.deleteRows(2, 3);
     * // Delete 1 row at row index 0 (first row)
     * fWorksheet.deleteRows(0, 1);
     * ```
     */
    deleteRows(rowPosition: number, howMany: number): FWorksheet {
        const range = {
            startRow: rowPosition,
            endRow: rowPosition + howMany - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
        };

        this._commandService.syncExecuteCommand(RemoveRowByRangeCommand.id, {
            range,
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
        });

        return this;
    }

    /**
     * Deletes the rows specified by the given row points. Each point can be a single row index or a tuple representing a range of rows.
     * @param {Array<number | [number, number]>} rowPoints - An array of row points to delete. Each point can be a single row index or a tuple representing a range of rows.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete rows at index 2, and range from index 4 to 6 (rows 3, 5-7)
     * fWorksheet.deleteRowsByPoints([2, [4, 6]]);
     * ```
     */
    deleteRowsByPoints(rowPoints: Array<number | [number, number]>): FWorksheet {
        const rowIntervals = generateIntervalsByPoints(rowPoints);
        rowIntervals.reverse().forEach((interval) => {
            this.deleteRows(interval[0], interval[1] - interval[0] + 1);
        });
        return this;
    }

    /**
     * Moves the rows selected by the given range to the position indicated by the destinationIndex. The rowSpec itself does not have to exactly represent an entire row or group of rows to move—it selects all rows that the range spans.
     * @param {FRange} rowSpec - A range spanning the rows that should be moved.
     * @param {number} destinationIndex - The index that the rows should be moved to. Note that this index is based on the coordinates before the rows are moved. Existing data is shifted down to make room for the moved rows while the source rows are removed from the grid. Therefore, the data may end up at a different index than originally specified. Use 0-index for this method.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Move 3 rows at row index 2 (rows 3-5) to row index 0
     * const rowSpec1 = fWorksheet.getRange('3:5');
     * fWorksheet.moveRows(rowSpec1, 0);
     * // Move 1 row at row index 0 (first row) to row index 2
     * const rowSpec2 = fWorksheet.getRange('1:1');
     * fWorksheet.moveRows(rowSpec2, 2);
     * ```
     */
    moveRows(rowSpec: FRange, destinationIndex: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToRowRange(rowSpec.getRange(), this._worksheet);
        const fromRange = range;
        const toRange = {
            startRow: destinationIndex,
            endRow: destinationIndex,
            startColumn: range.startColumn,
            endColumn: range.endColumn,
        };

        this._commandService.syncExecuteCommand(MoveRowsCommand.id, {
            unitId,
            subUnitId,
            range,
            fromRange,
            toRange,
        });

        return this;
    }

    /**
     * Hides the rows in the given range.
     *
     * For multiple rows, pass an FRange spanning all target rows in one call. If you already have
     * a starting index and count, use {@link FWorksheet.hideRows} instead of calling this method for each row.
     *
     * @param {FRange} row - The row range to hide.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Hide 3 rows starting from row index 1 (rows 2-4)
     * const row1 = fWorksheet.getRange('2:4');
     * fWorksheet.hideRow(row1);
     * // Hide single row at index 0 (first row)
     * const row2 = fWorksheet.getRange('1:1');
     * fWorksheet.hideRow(row2);
     * ```
     */
    hideRow(row: FRange): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToRowRange(row.getRange(), this._worksheet);

        this._commandService.syncExecuteCommand(SetRowHiddenCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Hides one or more consecutive rows starting at the given index. Use 0-index for this method
     *
     * For multiple consecutive rows, pass the full `numRow` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} rowIndex - The starting index of the rows to hide
     * @param {number} [numRow] - The number of rows to hide
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Hide 3 rows starting from row index 1 (rows 2-4)
     * fWorksheet.hideRows(1, 3);
     * // Hide single row at index 0 (first row)
     * fWorksheet.hideRows(0);
     * ```
     */
    hideRows(rowIndex: number, numRow: number = 1): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range: IRange = {
            startRow: rowIndex,
            endRow: rowIndex + numRow - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
            rangeType: RANGE_TYPE.ROW,
        };

        this._commandService.syncExecuteCommand(SetRowHiddenCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });
        return this;
    }

    /**
     * Make the row in the given range visible.
     *
     * For multiple rows, pass an FRange spanning all target rows in one call. If you already have
     * a starting index and count, use {@link FWorksheet.showRows} instead of calling this method for each row.
     *
     * @param {FRange} row - The range to unhide, if hidden.
     * @returns {FWorksheet} This sheet, for chaining.
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Unhide 3 rows starting from row index 1 (rows 2-4)
     * const row1 = fWorksheet.getRange('2:4');
     * fWorksheet.unhideRow(row1);
     * // Unhide single row at index 0 (first row)
     * const row2 = fWorksheet.getRange('1:1');
     * fWorksheet.unhideRow(row2);
     * ```
     */
    unhideRow(row: FRange): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToRowRange(row.getRange(), this._worksheet);

        this._commandService.syncExecuteCommand(SetSpecificRowsVisibleCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Unhides one or more consecutive rows starting at the given zero-based index.
     *
     * For multiple consecutive rows, pass the full `numRows` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} rowIndex - The starting index of the rows
     * @param {number} [numRows] - The number of rows
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Show 3 rows starting from row index 1 (rows 2-4)
     * fWorksheet.showRows(1, 3);
     * // Show single row at index 0 (first row)
     * fWorksheet.showRows(0);
     * ```
     */
    showRows(rowIndex: number, numRows: number = 1): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range: IRange = {
            startRow: rowIndex,
            endRow: rowIndex + numRows - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
            rangeType: RANGE_TYPE.ROW,
        };

        this._commandService.syncExecuteCommand(SetSpecificRowsVisibleCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Sets the row height of the given row in pixels. By default, rows grow to fit cell contents. If you want to force rows to a specified height, use setRowHeightsForced(startRow, numRows, height).
     *
     * For the same height across consecutive rows, prefer {@link FWorksheet.setRowHeights} with the full
     * row count instead of calling this method for each row.
     *
     * @param {number} rowPosition - The row position to change.
     * @param {number} height - The height in pixels to set it to.
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Set the height of the second row to 30 pixels
     * fWorksheet.setRowHeight(1, 30);
     * // Set the height of the first row to 20 pixels
     * fWorksheet.setRowHeight(0, 20);
     * ```
     */
    setRowHeight(rowPosition: number, height: number): FWorksheet {
        return this.setRowHeights(rowPosition, 1, height);
    }

    /**
     * Make certain row wrap and auto height.
     * @param {number} rowPosition - The row position to change.
     * @param {BooleanNumber} [auto] - Whether to auto fit the row height.
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.autoFitRow(24);
     * ```
     */
    autoFitRow(rowPosition: number, auto: BooleanNumber = BooleanNumber.TRUE): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const ranges = [{
            startRow: rowPosition,
            endRow: rowPosition,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
        }];
        this._commandService.syncExecuteCommand(SetTextWrapCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            range: ranges[0],
            value: WrapStrategy.WRAP,
        } as ISetTextWrapCommandParams);
        this._commandService.syncExecuteCommand(SetWorksheetRowIsAutoHeightMutation.id, {
            unitId,
            subUnitId,
            ranges,
            autoHeightInfo: auto,
        });
        return this;
    }

    /**
     * Sets the height of the given rows in pixels.
     * By default, rows grow to fit cell contents. If you want to force rows to a specified height, use setRowHeightsForced(startRow, numRows, height).
     * @param {number} startRow - The starting row position to change
     * @param {number} numRows - The number of rows to change
     * @param {number} height - The height in pixels to set it to
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setRowHeights(1, 10, 30);
     * ```
     */
    setRowHeights(startRow: number, numRows: number, height: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const rowManager = this._worksheet.getRowManager();

        const autoHeightRanges: IRange[] = [];
        const rowHeightRanges: IRange[] = [];

        for (let i = startRow; i < startRow + numRows; i++) {
            const autoRowHeight = rowManager.getRow(i)?.ah || this._worksheet.getConfig().defaultRowHeight;
            const range = {
                startRow: i,
                endRow: i,
                startColumn: 0,
                endColumn: this._worksheet.getColumnCount() - 1,
            };

            // if the new height is less than the current height, set auto height
            if (height <= autoRowHeight) {
                autoHeightRanges.push(range);
            } else { // if the new height is greater than the current height, set the new height
                rowHeightRanges.push(range);
            }
        }

        if (rowHeightRanges.length > 0) {
            this._commandService.syncExecuteCommand(SetRowHeightCommand.id, {
                unitId,
                subUnitId,
                ranges: rowHeightRanges,
                value: height,
            });
        }

        if (autoHeightRanges.length > 0) {
            this._commandService.syncExecuteCommand(SetWorksheetRowIsAutoHeightCommand.id, {
                unitId,
                subUnitId,
                ranges: autoHeightRanges,
            });
        }

        return this;
    }

    /**
     * Gets the height in pixels of the given row.
     * @param {number} rowPosition - The position of the row to examine. index starts at 0.
     * @returns {number} The height in pixels of the given row.
     * @example
     * ```typescript
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     *
     * // Set the value of the cell A1 to 'Hello, Univer!', set the font size to 30 and font weight to bold
     * const fRange = fWorksheet.getRange('A1');
     * fRange.setValue('Hello, Univer!').setFontSize(30).setFontWeight('bold');
     *
     * // Get the height of the first row
     * console.log(fWorksheet.getRowHeight(0));
     * ```
     */
    getRowHeight(rowPosition: number): number {
        return this._worksheet.getRowHeight(rowPosition);
    }

    /**
     * Sets the height of the given rows to auto.
     * @param {number} startRow - The starting row position to change
     * @param {number} numRows - The number of rows to change
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setRowAutoHeight(1, 10);
     * ```
     */
    setRowAutoHeight(startRow: number, numRows: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const ranges = [
            {
                startRow,
                endRow: startRow + numRows - 1,
                startColumn: 0,
                endColumn: this._worksheet.getColumnCount() - 1,
            },
        ];

        this._commandService.syncExecuteCommand(SetWorksheetRowIsAutoHeightCommand.id, {
            unitId,
            subUnitId,
            ranges,
        });

        return this;
    }

    /**
     * Sets the height of the given ranges to auto.
     * @param {IRange[]} ranges - The ranges to change
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const ranges = [
     * { startRow: 1, endRow: 10, startColumn: 0, endColumn: 10 },
     * { startRow: 11, endRow: 20, startColumn: 0, endColumn: 10 },
     * ]
     * fWorksheet.setRangesAutoHeight(ranges);
     * ```
     */
    setRangesAutoHeight(ranges: IRange[]): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        this._commandService.syncExecuteCommand(SetWorksheetRowIsAutoHeightCommand.id, {
            unitId,
            subUnitId,
            ranges,
        });

        return this;
    }

    /**
     * Sets the height of the given rows in pixels. By default, rows grow to fit cell contents. When you use setRowHeightsForced, rows are forced to the specified height even if the cell contents are taller than the row height.
     * @param {number} startRow - The starting row position to change
     * @param {number} numRows - The number of rows to change
     * @param {number} height - The height in pixels to set it to
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.setRowHeightsForced(1, 10, 30);
     * ```
     */
    setRowHeightsForced(startRow: number, numRows: number, height: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const ranges = [
            {
                startRow,
                endRow: startRow + numRows - 1,
                startColumn: 0,
                endColumn: this._worksheet.getColumnCount() - 1,
            },
        ];

        this._commandService.syncExecuteCommand(SetRowHeightCommand.id, {
            unitId,
            subUnitId,
            ranges,
            value: height,
        });

        return this;
    }

    // #endregion

    /**
     * Set custom properties for given rows.
     * @param {IObjectArrayPrimitiveType<CustomData>} custom - The custom properties to set
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setRowCustom({ 0: { key: 'value' } });
     * ```
     */
    setRowCustom(custom: IObjectArrayPrimitiveType<CustomData>): FWorksheet {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();

        const rowData: IObjectArrayPrimitiveType<Nullable<IRowData>> = {};
        for (const [rowIndex, customData] of Object.entries(custom)) {
            rowData[Number(rowIndex)] = {
                custom: customData,
            };
        }

        const params: ISetRowDataCommandParams = {
            unitId,
            subUnitId,
            rowData,
        };

        this._commandService.syncExecuteCommand(SetRowDataCommand.id, params);

        return this;
    }

    // #region Column

    /**
     * Inserts a column after the given column position.
     *
     * To insert multiple columns, prefer {@link FWorksheet.insertColumnsAfter} with the full count
     * instead of repeatedly calling this method.
     *
     * @param {number} afterPosition - The column after which the new column should be added, starting at 0 for the first column
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert a column after column C
     * fWorksheet.insertColumnAfter(2);
     * // Insert a column after column A
     * fWorksheet.insertColumnAfter(0);
     * ```
     */
    insertColumnAfter(afterPosition: number): FWorksheet {
        return this.insertColumnsAfter(afterPosition, 1);
    }

    /**
     * Inserts a column before the given column position.
     *
     * To insert multiple columns, prefer {@link FWorksheet.insertColumnsBefore} with the full count
     * instead of repeatedly calling this method.
     *
     * @param {number} beforePosition - The column before which the new column should be added, starting at 0 for the first column
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert a column before column C
     * fWorksheet.insertColumnBefore(2);
     * // Insert a column before column A
     * fWorksheet.insertColumnBefore(0);
     * ```
     */
    insertColumnBefore(beforePosition: number): FWorksheet {
        return this.insertColumnsBefore(beforePosition, 1);
    }

    /**
     * Inserts one or more consecutive blank columns in a sheet starting at the specified location.
     *
     * For multiple consecutive columns, pass the full `numColumns` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} columnIndex - The index indicating where to insert a column, starting at 0 for the first column
     * @param {number} [numColumns] - The number of columns to insert
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 columns before column C
     * fWorksheet.insertColumns(2, 3);
     * // Insert 1 column before column A
     * fWorksheet.insertColumns(0);
     * ```
     */
    insertColumns(columnIndex: number, numColumns: number = 1): FWorksheet {
        return this.insertColumnsBefore(columnIndex, numColumns);
    }

    /**
     * Inserts a given number of columns after the given column position.
     * @param {number} afterPosition - The column after which the new columns should be added, starting at 0 for the first column
     * @param {number} howMany - The number of columns to insert
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 columns after column C
     * fWorksheet.insertColumnsAfter(2, 3);
     * // Insert 1 column after column A
     * fWorksheet.insertColumnsAfter(0, 1);
     * ```
     */
    insertColumnsAfter(afterPosition: number, howMany: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const direction = Direction.RIGHT;

        const startRow = 0;
        const endRow = this._worksheet.getRowCount() - 1;
        const startColumn = afterPosition + 1;
        const endColumn = afterPosition + howMany;

        // copy styles of the column to the right
        const cellValue = copyRangeStyles(this._worksheet, startRow, endRow, startColumn, endColumn, false, afterPosition);

        this._commandService.syncExecuteCommand(InsertColByRangeCommand.id, {
            unitId,
            subUnitId,
            direction,
            range: {
                startRow,
                endRow,
                startColumn,
                endColumn,
            },
            cellValue,
        });

        return this;
    }

    /**
     * Inserts a number of columns before the given column position.
     * @param {number} beforePosition - The column before which the new columns should be added, starting at 0 for the first column
     * @param {number} howMany - The number of columns to insert
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Insert 3 columns before column C
     * fWorksheet.insertColumnsBefore(2, 3);
     * // Insert 1 column before column A
     * fWorksheet.insertColumnsBefore(0, 1);
     * ```
     */
    insertColumnsBefore(beforePosition: number, howMany: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const direction = Direction.LEFT;

        const startRow = 0;
        const endRow = this._worksheet.getRowCount() - 1;
        const startColumn = beforePosition;
        const endColumn = beforePosition + howMany - 1;

        // copy styles of the column to the left
        const cellValue = copyRangeStyles(this._worksheet, startRow, endRow, startColumn, endColumn, false, beforePosition - 1);

        this._commandService.syncExecuteCommand(InsertColByRangeCommand.id, {
            unitId,
            subUnitId,
            direction,
            range: {
                startRow,
                endRow,
                startColumn,
                endColumn,
            },
            cellValue,
        });

        return this;
    }

    /**
     * Deletes the column at the given column position.
     *
     * For consecutive columns, prefer {@link FWorksheet.deleteColumns} with the full count. For
     * non-contiguous columns, use {@link FWorksheet.deleteColumnsByPoints} so shifting indices are handled
     * without a manual loop over this method.
     *
     * @param {number} columnPosition - The position of the column, starting at 0 for the first column
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete column C
     * fWorksheet.deleteColumn(2);
     * // Delete column A
     * fWorksheet.deleteColumn(0);
     * ```
     */
    deleteColumn(columnPosition: number): FWorksheet {
        return this.deleteColumns(columnPosition, 1);
    }

    /**
     * Deletes a number of columns starting at the given column position.
     * @param {number} columnPosition - The position of the first column to delete, starting at 0 for the first column
     * @param {number} howMany - The number of columns to delete
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete 3 columns at column index 2 (columns C, D, E)
     * fWorksheet.deleteColumns(2, 3);
     * // Delete 1 column at column index 0 (column A)
     * fWorksheet.deleteColumns(0, 1);
     * ```
     */
    deleteColumns(columnPosition: number, howMany: number): FWorksheet {
        const range = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: columnPosition,
            endColumn: columnPosition + howMany - 1,
        };

        this._commandService.syncExecuteCommand(RemoveColByRangeCommand.id, {
            range,
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
        });

        return this;
    }

    /**
     * Deletes the columns specified by the given column points. Each point can be a single column index or a tuple representing a range of columns.
     * @param {Array<number | [number, number]>} columnPoints - An array of column points to delete. Each point can be a single column index or a tuple representing a range of columns.
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Delete columns at index 2, and range from index 4 to 6 (columns C, E-G)
     * fWorksheet.deleteColumnsByPoints([2, [4, 6]]);
     * ```
     */
    deleteColumnsByPoints(columnPoints: Array<number | [number, number]>): FWorksheet {
        const columnIntervals = generateIntervalsByPoints(columnPoints);
        columnIntervals.reverse().forEach((interval) => {
            this.deleteColumns(interval[0], interval[1] - interval[0] + 1);
        });
        return this;
    }

    /**
     * Moves the columns selected by the given range to the position indicated by the destinationIndex. The columnSpec itself does not have to exactly represent an entire column or group of columns to move—it selects all columns that the range spans.
     * @param {FRange} columnSpec - A range spanning the columns that should be moved
     * @param {number} destinationIndex - The index that the columns should be moved to. Note that this index is based on the coordinates before the columns are moved. Existing data is shifted right to make room for the moved columns while the source columns are removed from the grid. Therefore, the data may end up at a different index than originally specified. Use 0-index for this method
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Move columns C, D, E to column index 2 (columns B, C, D)
     * const columnSpec1 = fWorksheet.getRange('C:E');
     * fWorksheet.moveColumns(columnSpec1, 1);
     * // Move column F to column index 0 (column A)
     * const columnSpec2 = fWorksheet.getRange('F:F');
     * fWorksheet.moveColumns(columnSpec2, 0);
     * ```
     */
    moveColumns(columnSpec: FRange, destinationIndex: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToColRange(columnSpec.getRange(), this._worksheet);
        const fromRange = range;
        const toRange = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: destinationIndex,
            endColumn: destinationIndex,
        };

        this._commandService.syncExecuteCommand(MoveColsCommand.id, {
            unitId,
            subUnitId,
            range,
            fromRange,
            toRange,
        });

        return this;
    }

    /**
     * Hides the column or columns in the given range.
     *
     * For multiple columns, pass an FRange spanning all target columns in one call. If you already have
     * a starting index and count, use {@link FWorksheet.hideColumns} instead of calling this method for each column.
     *
     * @param {FRange} column - The column range to hide
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Hide columns C, D, E
     * const column1 = fWorksheet.getRange('C:E');
     * fWorksheet.hideColumn(column1);
     * // Hide column A
     * const column2 = fWorksheet.getRange('A:A');
     * fWorksheet.hideColumn(column2);
     * ```
     */
    hideColumn(column: FRange): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToColRange(column.getRange(), this._worksheet);

        this._commandService.syncExecuteCommand(SetColHiddenCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Hides one or more consecutive columns starting at the given index. Use 0-index for this method
     *
     * For multiple consecutive columns, pass the full `numColumn` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} columnIndex - The starting index of the columns to hide
     * @param {number} [numColumn] - The number of columns to hide
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Hide columns C, D, E
     * fWorksheet.hideColumns(2, 3);
     * // Hide column A
     * fWorksheet.hideColumns(0, 1);
     * ```
     */
    hideColumns(columnIndex: number, numColumn: number = 1): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range: IRange = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: columnIndex,
            endColumn: columnIndex + numColumn - 1,
            rangeType: RANGE_TYPE.COLUMN,
        };

        this._commandService.syncExecuteCommand(SetColHiddenCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Show the column in the given range.
     *
     * For multiple columns, pass an FRange spanning all target columns in one call. If you already have
     * a starting index and count, use {@link FWorksheet.showColumns} instead of calling this method for each column.
     *
     * @param {FRange} column - The range to unhide, if hidden
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Unhide columns C, D, E
     * const column1 = fWorksheet.getRange('C:E');
     * fWorksheet.unhideColumn(column1);
     * // Unhide column A
     * const column2 = fWorksheet.getRange('A:A');
     * fWorksheet.unhideColumn(column2);
     * ```
     */
    unhideColumn(column: FRange): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range = covertToColRange(column.getRange(), this._worksheet);

        this._commandService.syncExecuteCommand(SetSpecificColsVisibleCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Show one or more consecutive columns starting at the given index. Use 0-index for this method
     *
     * For multiple consecutive columns, pass the full `numColumns` in one call instead of looping
     * with the default count of one.
     *
     * @param {number} columnIndex - The starting index of the columns to unhide
     * @param {number} [numColumns] - The number of columns to unhide
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Unhide columns C, D, E
     * fWorksheet.showColumns(2, 3);
     * // Unhide column A
     * fWorksheet.showColumns(0, 1);
     * ```
     */
    showColumns(columnIndex: number, numColumns: number = 1): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const range: IRange = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: columnIndex,
            endColumn: columnIndex + numColumns - 1,
            rangeType: RANGE_TYPE.COLUMN,
        };

        this._commandService.syncExecuteCommand(SetSpecificColsVisibleCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Sets the width of the given column in pixels.
     *
     * For the same width across consecutive columns, prefer {@link FWorksheet.setColumnWidths} with the
     * full column count instead of calling this method for each column.
     *
     * @param {number} columnPosition - The position of the given column to set
     * @param {number} width - The width in pixels to set it to
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Set width of column B to 100 pixels
     * fWorksheet.setColumnWidth(1, 100);
     * ```
     */
    setColumnWidth(columnPosition: number, width: number): FWorksheet {
        return this.setColumnWidths(columnPosition, 1, width);
    }

    /**
     * Sets the width of the given columns in pixels.
     * @param {number} startColumn - The starting column position to change
     * @param {number} numColumn - The number of columns to change
     * @param {number} width - The width in pixels to set it to
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Set width of columns B-D (index 1-3) to 100 pixels
     * fWorksheet.setColumnWidths(1, 3, 100);
     * ```
     */
    setColumnWidths(startColumn: number, numColumn: number, width: number): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const ranges = [
            {
                startColumn,
                endColumn: startColumn + numColumn - 1,
                startRow: 0,
                endRow: this._worksheet.getRowCount() - 1,
            },
        ];

        this._commandService.syncExecuteCommand(SetColWidthCommand.id, {
            unitId,
            subUnitId,
            ranges,
            value: width,
        });

        return this;
    }

    /**
     * Gets the width in pixels of the given column.
     * @param {number} columnPosition - The position of the column to examine. index starts at 0.
     * @returns {number} The width of the column in pixels
     * @example
     * ```typescript
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     *
     * // Set the long text value in cell A1
     * const fRange = fWorksheet.getRange('A1');
     * fRange.setValue('Whenever it is a damp, drizzly November in my soul...');
     *
     * // Set the column A to a width which fits the text
     * fWorksheet.autoResizeColumns(0);
     *
     * // Get the width of the column A
     * console.log(fWorksheet.getColumnWidth(0));
     * ```
     */
    getColumnWidth(columnPosition: number): number {
        return this._worksheet.getColumnWidth(columnPosition);
    }

    // #endregion

    /**
     * Set custom properties for given columns.
     * @param {IObjectArrayPrimitiveType<CustomData>} custom - The custom properties to set
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setColumnCustom({ 0: { key: 'value' } });
     * ```
     */
    setColumnCustom(custom: IObjectArrayPrimitiveType<CustomData>): FWorksheet {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();

        const columnData: IObjectArrayPrimitiveType<Nullable<IColumnData>> = {};
        for (const [columnIndex, customData] of Object.entries(custom)) {
            columnData[Number(columnIndex)] = {
                custom: customData,
            };
        }

        const params: ISetColDataCommandParams = {
            unitId,
            subUnitId,
            columnData,
        };

        this._commandService.syncExecuteCommand(SetColDataCommand.id, params);

        return this;
    }

    // #region merge cells

    /**
     * Get all merged cells in the current worksheet
     * @returns {FRange[]} All the merged cells in the worksheet
     * @example
     * ```ts
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get all merged ranges in the sheet
     * const mergedData = fWorksheet.getMergeData();
     * // Process each merged range
     * mergedData.forEach(range => {
     *   console.log(range.getA1Notation());
     * });
     * ```
     */
    getMergeData(): FRange[] {
        return this._worksheet.getMergeData().map((merge) => this._injector.createInstance(FRange, this._workbook, this._worksheet, merge));
    }

    /**
     * Get all merged cells in the current sheet
     * @returns {FRange[]} all merged cells
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get all merged ranges in the sheet
     * const mergedRanges = fWorksheet.getMergedRanges();
     * // Process each merged range
     * mergedRanges.forEach(range => {
     *   console.log(range.getA1Notation());
     * });
     * ```
     */
    getMergedRanges(): FRange[] {
        const snapshot = this._worksheet.getSnapshot();
        return snapshot.mergeData.map((merge) => this._injector.createInstance(FRange, this._workbook, this._worksheet, merge));
    }

    /**
     * Get the merged cell data of the specified row and column.
     * @param {number} row - The row index
     * @param {number} column - The column index
     * @returns {FRange|undefined} The merged cell data, or undefined if the cell is not merged
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * const merge = fWorkSheet.getCellMergeData(0, 0);
     * if (merge) {
     *   console.log('Merged range:', merge.getA1Notation());
     * }
     * ```
     */
    getCellMergeData(row: number, column: number): FRange | undefined {
        const worksheet = this._worksheet;
        const mergeData = worksheet.getMergedCell(row, column);
        if (mergeData) {
            return this._injector.createInstance(FRange, this._workbook, this._worksheet, mergeData);
        }
    }

    // #endregion

    /**
     * Returns the selected range in the active sheet, or null if there is no active range.
     * @returns {FRange | null} the active range
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get the currently active range
     * const activeRange = fWorksheet.getActiveRange();
     * if (activeRange) {
     *   console.log('Active range:', activeRange.getA1Notation());
     * }
     * ```
     */
    getActiveRange(): FRange | null {
        return this._fWorkbook.getActiveRange();
    }

    /**
     * Sets the active selection region for this sheet.
     * @param {FRange} range - The range to set as the active selection
     * @returns {FWorksheet} This sheet, for chaining
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setActiveRange(fWorkSheet.getRange('A10:B10'));
     * ```
     */
    setActiveRange(range: FRange): FWorksheet {
        const { unitId, sheetId } = range.getRange();

        if (unitId !== this._workbook.getUnitId() || sheetId !== this._worksheet.getSheetId()) {
            throw new UniverError(UniverErrorCode.INVALID_RANGE, 'Specified range must be part of the sheet.');
        }

        this._fWorkbook.setActiveRange(range);
        return this;
    }

    /**
     * Returns the active cell in this sheet.
     * @returns {FRange | null} The active cell
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * console.log(fWorkSheet.getActiveCell().getA1Notation());
     * ```
     */
    getActiveCell(): FRange | null {
        return this._fWorkbook.getActiveCell();
    }

    /**
     * Sets the active selection region for this sheet.
     * @param range - The range to set as the active selection
     * @returns This sheet, for chaining
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setActiveSelection(fWorkSheet.getRange('A10:B10'));
     * ```
     */
    setActiveSelection = this.setActiveRange;

    /**
     * Sets the frozen state of the current sheet.
     * @param {IFreeze} freeze - the scrolling viewport start range and count of freezed rows and columns.
     * that means if you want to freeze the first 3 rows and 2 columns, you should set freeze as { startRow: 3, startColumn: 2, xSplit: 2, ySplit: 3 }
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Freeze first 3 rows and 2 columns
     * fWorksheet.setFreeze({
     *   startRow: 3,
     *   startColumn: 2,
     *   xSplit: 2,
     *   ySplit: 3
     * });
     * ```
     */
    setFreeze(freeze: IFreeze): FWorksheet {
        this._commandService.syncExecuteCommand(SetFrozenCommand.id, {
            ...freeze,
            unitId: this._workbook.getUnitId(),
            subUnitId: this.getSheetId(),
        });
        return this;
    }

    /**
     * Cancels the frozen state of the current sheet.
     * @returns {FWorksheet} This worksheet instance for chaining
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Cancel freeze
     * fWorksheet.cancelFreeze();
     * ```
     */
    cancelFreeze(): FWorksheet {
        this._commandService.syncExecuteCommand(CancelFrozenCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this.getSheetId(),
        });

        return this;
    }

    /**
     * Get the freeze state of the current sheet.
     * @returns {IFreeze} The freeze state of the current sheet
     * @example
     * ```typescript
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get the freeze state of the current sheet
     * const freeze = fWorksheet.getFreeze();
     * console.log(freeze);
     * ```
     */
    getFreeze(): IFreeze {
        return this._worksheet.getFreeze();
    }

    /**
     * Set the number of frozen columns.
     * @param columns - The number of columns to freeze.
     * To unfreeze all columns, set this value to 0.
     * @returns {FWorksheet} This FWorksheet instance.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // freeze the first 3 columns.
     * fWorkSheet.setFrozenColumns(3);
     * ```
     */
    setFrozenColumns(columns: number): FWorksheet;

    /**
     * Set freeze column, then the range from startColumn to endColumn will be fixed.
     * e.g. setFrozenColumns(0, 2) will fix the column range from 0 to 2.
     * e.g. setFrozenColumns(2, 3) will fix the column range from 2 to 3, And column from 0 to 1 will be invisible.
     * @param startColumn - The start column of the range to freeze
     * @param endColumn - The end column of the range to freeze
     * @returns {FWorksheet} This FWorksheet instance.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // freeze the column B and C, and column A will be invisible.
     * fWorkSheet.setFrozenColumns(1, 2);
     * ```
     */
    setFrozenColumns(startColumn: number, endColumn: number): FWorksheet;
    setFrozenColumns(...args: [number] | [number, number]): FWorksheet {
        const freezeCfg = this.getFreeze();
        if (arguments.length === 1) {
            const columns = args[0];
            this.setFreeze({
                ...freezeCfg,
                startColumn: columns > 0 ? columns : -1,
                xSplit: columns,
            });
        } else if (arguments.length === 2) {
            let [startColumn = 0, endColumn = 0] = args;
            if (startColumn > endColumn) {
                [startColumn, endColumn] = [endColumn, startColumn];
            }
            this._commandService.syncExecuteCommand(SetFrozenCommand.id, {
                startColumn: endColumn + 1,
                xSplit: endColumn - startColumn + 1,
                startRow: freezeCfg.startRow,
                ySplit: freezeCfg.ySplit,
                unitId: this._workbook.getUnitId(),
                subUnitId: this.getSheetId(),
            });
        }
        return this;
    }

    /**
     * Set the number of frozen rows.
     * @param rows - The number of rows to freeze.
     * To unfreeze all rows, set this value to 0.
     * @returns {FWorksheet} This FWorksheet instance.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // freeze the first 3 rows.
     * fWorkSheet.setFrozenRows(3);
     * ```
     */
    setFrozenRows(rows: number): FWorksheet;

    /**
     * Set freeze row, then the range from startRow to endRow will be fixed.
     * e.g. setFrozenRows(0, 2) will fix the row range from 0 to 2.
     * e.g. setFrozenRows(2, 3) will fix the row range from 2 to 3, And row from 0 to 1 will be invisible.
     * @param startRow - The start row of the range to freeze
     * @param endRow - The end row of the range to freeze
     * @returns {FWorksheet} This FWorksheet instance.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // freeze the second and third rows, and the first row will be invisible.
     * fWorkSheet.setFrozenRows(1, 2);
     * ```
     */
    setFrozenRows(startRow: number, endRow: number): FWorksheet;
    setFrozenRows(...args: [number] | [number, number]): FWorksheet {
        const freezeCfg = this.getFreeze();
        if (arguments.length === 1) {
            const rows = args[0];
            this.setFreeze({
                ...freezeCfg,
                startRow: rows > 0 ? rows : -1,
                ySplit: rows,
            });
        } else if (arguments.length === 2) {
            let [startRow = 0, endRow = 0] = args;
            if (startRow > endRow) {
                [startRow, endRow] = [endRow, startRow];
            }
            this._commandService.syncExecuteCommand(SetFrozenCommand.id, {
                startRow: endRow + 1,
                ySplit: endRow - startRow + 1,
                startColumn: freezeCfg.startColumn,
                xSplit: freezeCfg.xSplit,
                unitId: this._workbook.getUnitId(),
                subUnitId: this.getSheetId(),
            });
        }
        return this;
    }

    /**
     * Get the number of frozen columns.
     * @returns {number} The number of frozen columns, returns 0 if no columns are frozen.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Get the number of frozen columns
     * const frozenColumns = fWorkSheet.getFrozenColumns();
     * console.log(frozenColumns);
     * ```
     */
    getFrozenColumns(): number {
        const freeze = this.getFreeze();
        if (freeze.startColumn === -1) {
            return 0;
        }
        return freeze.startColumn;
    }

    /**
     * Get the number of frozen rows.
     * @returns {number} The number of frozen rows. returns 0 if no rows are frozen.
     * @example
     * ```typescript
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Get the number of frozen rows
     * const frozenRows = fWorkSheet.getFrozenRows();
     * console.log(frozenRows);
     * ```
     */
    getFrozenRows(): number {
        const freeze = this.getFreeze();
        if (freeze.startRow === -1) {
            return 0;
        }
        return freeze.startRow;
    }

    /**
     * Get freezed rows.
     * @returns {IRowRange} The range of the frozen rows.
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Get the range of the frozen rows
     * const frozenRows = fWorkSheet.getFrozenRowRange();
     * console.log(frozenRows);
     * ```
     */
    getFrozenRowRange(): IRowRange {
        const cfg = this._worksheet.getFreeze();
        return {
            startRow: cfg.startRow - cfg.ySplit,
            endRow: cfg.startRow - 1,
        };
    }

    /**
     * Get freezed columns
     * @returns {IColumnRange} The range of the frozen columns.
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Get the range of the frozen columns
     * const frozenColumns = fWorkSheet.getFrozenColumnRange();
     * console.log(frozenColumns);
     * ```
     */
    getFrozenColumnRange(): IColumnRange {
        const cfg = this._worksheet.getFreeze();
        return {
            startColumn: cfg.startColumn - cfg.xSplit,
            endColumn: cfg.startColumn - 1,
        };
    }

    /**
     * Returns true if the sheet's gridlines are hidden; otherwise returns false. Gridlines are visible by default.
     * @returns {boolean} True if the sheet's gridlines are hidden; otherwise false.
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // check if the gridlines are hidden
     * if (fWorkSheet.hasHiddenGridLines()) {
     *    console.log('Gridlines are hidden');
     * }
     * ```
     */
    hasHiddenGridLines(): boolean {
        return this._worksheet.getConfig().showGridlines === BooleanNumber.FALSE;
    }

    /**
     * Hides or reveals the sheet gridlines.
     * @param {boolean} hidden - If `true`, hide gridlines in this sheet; otherwise show the gridlines.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ``` ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // hide the gridlines
     * fWorkSheet.setHiddenGridlines(true);
     * ```
     */
    setHiddenGridlines(hidden: boolean): FWorksheet {
        this._commandService.syncExecuteCommand(ToggleGridlinesCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            showGridlines: hidden ? BooleanNumber.FALSE : BooleanNumber.TRUE,
        } as IToggleGridlinesCommandParams);
        return this;
    }

    /**
     * Set the color of the gridlines in the sheet.
     * @param {string|undefined} color - The color to set for the gridlines.Undefined or null to reset to the default color.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```ts
     * const fWorkSheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // set the gridlines color to red
     * fWorkSheet.setGridLinesColor('#ff0000');
     * ```
     */
    setGridLinesColor(color: string | undefined): FWorksheet {
        this._commandService.syncExecuteCommand(SetGridlinesColorCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            color,
        } as ISetGridlinesColorCommandParams);
        return this;
    }

    /**
     * Get the color of the gridlines in the sheet.
     * @returns {string | undefined} The color of the gridlines in the sheet or undefined. The default color is 'rgb(214, 216, 219)'.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // get the gridlines color of the sheet
     * console.log(fWorkSheet.getGridLinesColor());
     * ```
     */
    getGridLinesColor(): string | undefined {
        return this._worksheet.getGridlinesColor() as string | undefined;
    }

    /**
     * Sets the sheet tab color.
     * @param {string} color - A color in CSS notation, such as '#ffffff' or 'white'.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // set the tab color to red
     * fWorkSheet.setTabColor('#ff0000');
     * ```
     */
    setTabColor(color: string): FWorksheet {
        this._commandService.syncExecuteCommand(SetTabColorCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            value: color,
        });
        return this;
    }

    /**
     * Get the tab color of the sheet.
     * @returns {string | undefined} The tab color, or `undefined` when no color is set.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // get the tab color of the sheet
     * console.log(fWorkSheet.getTabColor());
     * ```
     */
    getTabColor(): string | undefined {
        return this._worksheet.getTabColor() as string | undefined;
    }

    /**
     * Hides this sheet. Has no effect if the sheet is already hidden. If this method is called on the only visible sheet, it throws an exception.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // hide the active sheet
     * fWorkSheet.hideSheet();
     * ```
     */
    hideSheet(): FWorksheet {
        // Preserve a very-hidden state when hideSheet() is called without an explicit state.
        return this.isSheetHidden() ? this : this.setHiddenState(WorksheetHiddenState.HIDDEN);
    }

    /**
     * Shows this sheet. Has no effect if the sheet is already visible.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheets = fWorkbook.getSheets();
     * // show the last sheet
     * fWorkSheets[fWorkSheets.length - 1].showSheet();
     * ```
     */
    showSheet(): FWorksheet {
        const commandService = this._injector.get(ICommandService);
        commandService.syncExecuteCommand(SetWorksheetShowCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
        });
        return this;
    }

    /**
     * Returns true for both HIDDEN and VERY_HIDDEN sheets.
     * @returns {boolean} True if the sheet is hidden; otherwise, false.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheets = fWorkbook.getSheets();
     * // check if the last sheet is hidden
     * console.log(fWorkSheets[fWorkSheets.length - 1].isSheetHidden());
     * ```
     */
    isSheetHidden(): boolean {
        return Boolean(this._worksheet.isSheetHidden() === BooleanNumber.TRUE);
    }

    /**
     * Returns 0 (visible), 1 (hidden), or 2 (very hidden).
     * @example fWorksheet.getHiddenState() === univerAPI.Enum.WorksheetHiddenState.VERY_HIDDEN
     */
    getHiddenState(): WorksheetHiddenState {
        return this._worksheet.getHiddenState();
    }

    /**
     * Changes the persisted hiding state through an undoable command.
     * VERY_HIDDEN removes the sheet from Unhide UI; showSheet() can reveal it through the API.
     * The last visible sheet cannot be hidden. Existing isSheetHidden() stays a boolean predicate.
     * @example fWorksheet.setHiddenState(univerAPI.Enum.WorksheetHiddenState.VERY_HIDDEN)
     */
    setHiddenState(hidden: WorksheetHiddenState): FWorksheet {
        if (hidden === WorksheetHiddenState.VISIBLE) {
            return this.showSheet();
        }
        if (hidden !== WorksheetHiddenState.HIDDEN && hidden !== WorksheetHiddenState.VERY_HIDDEN) {
            throw createUniverError(
                RangeError,
                UniverErrorCode.SHEET_VISIBILITY,
                `Unsupported worksheet hidden state: ${String(hidden)}`
            );
        }
        if (this._worksheet.getHiddenState() === hidden) {
            return this;
        }
        if (this._worksheet.getHiddenState() === WorksheetHiddenState.VISIBLE) {
            const visibleSheets = this._workbook.getSheets().filter((sheet) => !sheet.isSheetHidden());
            if (visibleSheets.length <= 1) {
                throw new UniverError(UniverErrorCode.SHEET_VISIBILITY, 'Cannot hide the only visible sheet');
            }
        }

        this._injector.get(ICommandService).syncExecuteCommand(SetWorksheetHideCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            hidden,
        });
        return this;
    }

    /**
     * Sets the sheet name.
     * @param {string} name - The new name for the sheet.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @throws {Error} If another sheet in the workbook already has this name, ignoring case.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // set the sheet name to 'Sheet1'
     * fWorkSheet.setName('NewSheet1');
     * ```
     */
    setName(name: string): FWorksheet {
        const renamed = this._commandService.syncExecuteCommand(SetWorksheetNameCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            name,
        });
        if (!renamed && this.getSheetName().toLowerCase() !== name.toLowerCase() && this._workbook.checkSheetName(name)) {
            throw new UniverError(
                UniverErrorCode.DEFINED_NAME_INVALID,
                this._injector.get(LocaleService).t<LocaleKey>('sheets.definedName.nameSheetConflict')
            );
        }

        return this;
    }

    /**
     * Activates this sheet. Does not alter the sheet itself, only the parent's notion of the active sheet.
     * @returns {FWorksheet} Current sheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheets = fWorkbook.getSheets();
     * // activate the last sheet
     * fWorkSheets[fWorkSheets.length - 1].activate();
     * ```
     */
    activate(): FWorksheet {
        this._fWorkbook.setActiveSheet(this);
        return this;
    }

    /**
     * Gets the position of the sheet in its parent spreadsheet. Starts at 0.
     * @returns {number} The position of the sheet in its parent spreadsheet.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // get the position of the active sheet
     * const position = fWorkSheet.getIndex();
     * console.log(position);
     * ```
     */
    getIndex(): number {
        return this._workbook.getSheetIndex(this._worksheet);
    }

    /**
     * Clears the sheet content and formatting, or only one of them as specified by the options.
     * Both content and formatting are cleared when both flags are true or both are false.
     * @param {IFacadeClearOptions} [options] - Options for clearing the sheet. If not provided, the contents and formatting are cleared both.
     * @param {boolean} [options.contentsOnly] - If true, the contents of the sheet are cleared. Effective only when `formatOnly` is false. Defaults to false.
     * @param {boolean} [options.formatOnly] - Clears only formatting when true and `contentsOnly` is false. Defaults to false.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // clear the sheet of content and formatting information
     * fWorkSheet.clear();
     * // clear the sheet of content only
     * fWorkSheet.clear({ contentsOnly: true });
     * ```
     */
    clear(options?: IFacadeClearOptions): FWorksheet {
        if (options && options.contentsOnly && !options.formatOnly) {
            return this.clearContents();
        }

        if (options && options.formatOnly && !options.contentsOnly) {
            return this.clearFormats();
        }

        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const commandService = this._injector.get(ICommandService);

        const range = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
        };

        commandService.syncExecuteCommand(ClearSelectionAllCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
            options,
        });
        return this;
    }

    /**
     * Clears the sheet of contents, while preserving formatting information.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```typescript
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // clear the sheet of content only
     * fWorkSheet.clearContents();
     * ```
     */
    clearContents(): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const commandService = this._injector.get(ICommandService);

        const range = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
        };

        commandService.syncExecuteCommand(ClearSelectionContentCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });
        return this;
    }

    /**
     * Clears the sheet of formatting, while preserving contents.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining
     * @example
     * ```typescript
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // clear the sheet of formatting only
     * fWorkSheet.clearFormats();
     * ```
     */
    clearFormats(): FWorksheet {
        const unitId = this._workbook.getUnitId();
        const subUnitId = this._worksheet.getSheetId();
        const commandService = this._injector.get(ICommandService);

        const range = {
            startRow: 0,
            endRow: this._worksheet.getRowCount() - 1,
            startColumn: 0,
            endColumn: this._worksheet.getColumnCount() - 1,
        };

        commandService.syncExecuteCommand(ClearSelectionFormatCommand.id, {
            unitId,
            subUnitId,
            ranges: [range],
        });

        return this;
    }

    /**
     * Returns a Range corresponding to the dimensions in which data is present.
     * Empty cells with style or formatting will also be included in the data range. If there is no data on the sheet, returns a Range corresponding to the top-left cell of the sheet (A1).
     * @returns {FRange} The range of the data in the sheet.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Assume the sheet is a empty sheet
     * const cellRange = fWorkSheet.getRange('J50');
     * cellRange.setValue('Hello World');
     * console.log(fWorkSheet.getDataRange().getA1Notation()); // A1:J50
     * ```
     */
    getDataRange(): FRange {
        const { startRow, endRow, startColumn, endColumn } = this._worksheet.getDataRealRange();
        return this.getRange(startRow, startColumn, endRow - startRow + 1, endColumn - startColumn + 1);
    }

    /**
     * Returns the zero-based index of the last column with stored cell data, including formatting-only cells.
     * @returns {number} The last stored column index, or 0 for an empty sheet.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Assume the sheet is a empty sheet
     * const cellRange = fWorkSheet.getRange('J50');
     * cellRange.setValue('Hello World');
     * console.log(fWorkSheet.getLastColumn()); // 9
     * ```
     */
    getLastColumn(): number {
        return this._worksheet.getLastColumnWithContent();
    }

    /**
     * Returns the zero-based index of the last row with stored cell data, including formatting-only cells.
     * @returns {number} The last stored row index, or 0 for an empty sheet.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * // Assume the sheet is a empty sheet
     * const cellRange = fWorkSheet.getRange('J50');
     * cellRange.setValue('Hello World');
     * console.log(fWorkSheet.getLastRow()); // 49
     * ```
     */
    getLastRow(): number {
        return this._worksheet.getLastRowWithContent();
    }

    /**
     * Judge whether provided FWorksheet is equal to current.
     * @param {FWorksheet} other - the FWorksheet to compare with.
     * @returns {boolean} true if the FWorksheet is equal to the current FWorksheet, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const sheets = fWorkbook.getSheets();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * console.log(fWorkSheet.equalTo(sheets[0])); // true, if the active sheet is the first sheet.
     * ```
     */
    equalTo(other: FWorksheet): boolean {
        if (other instanceof FWorksheet) {
            return this._worksheet.getSheetId() === other.getSheetId() && this._workbook.getUnitId() === other.getWorkbook().getUnitId();
        }
        return false;
    }

    /**
     * Insert a defined name for worksheet.
     * @param {string} name - The name of the defined name to insert
     * @param {string} formulaOrRefString - The formula(=sum(A2:b10)) or reference(A1) string of the defined name to insert
     * @example
     * ```ts
     * // The code below inserts a defined name
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * fWorksheet.insertDefinedName('MyDefinedName', 'Sheet1!$A$1');
     * ```
     */
    insertDefinedName(name: string, formulaOrRefString: string): void {
        const definedNameBuilder = this._injector.createInstance(FDefinedNameBuilder, this._fWorkbook.getId());
        const definedNameParam = definedNameBuilder
            .setName(name)
            .setRef(formulaOrRefString)
            .setScopeToWorksheet(this)
            .build();
        this._fWorkbook.insertDefinedNameBuilder(definedNameParam);
    }

    /**
     * Get all the defined names in the worksheet.
     * @returns {FDefinedName[]} All the defined names in the worksheet
     * @example
     * ```ts
     * // The code below gets all the defined names in the worksheet
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const definedNames = fWorksheet.getDefinedNames();
     * console.log(definedNames, definedNames[0]?.getFormulaOrRefString());
     * ```
     */
    getDefinedNames(): FDefinedName[] {
        const names = this._fWorkbook.getDefinedNames();
        return names.filter((name) => name.getLocalSheetId() === this.getSheetId());
    }

    /**
     * Set custom metadata of worksheet
     * @param {CustomData | undefined} custom - custom metadata
     * @returns {FWorksheet} Current worksheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setCustomMetadata({ key: 'value' });
     * ```
     */
    setCustomMetadata(custom: CustomData | undefined): FWorksheet {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        this._worksheet.setCustomMetadata(custom);
        return this;
    }

    /**
     * Get custom metadata of worksheet
     * @returns {CustomData | undefined} custom metadata
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * const custom = fWorkSheet.getCustomMetadata();
     * console.log(custom);
     * ```
     */
    getCustomMetadata(): CustomData | undefined {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        return this._worksheet.getCustomMetadata();
    }

    /**
     * Set custom metadata of row
     * @param {number} index - row index
     * @param {CustomData | undefined} custom - custom metadata
     * @returns {FWorksheet} Current worksheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setRowCustomMetadata(0, { key: 'value' });
     * ```
     */
    setRowCustomMetadata(index: number, custom: CustomData | undefined): FWorksheet {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        this._worksheet.getRowManager().setCustomMetadata(index, custom);
        return this;
    }

    /**
     * Set custom metadata of column
     * @param {number} index - column index
     * @param {CustomData | undefined} custom - custom metadata
     * @returns {FWorksheet} Current worksheet, for chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.setColumnCustomMetadata(0, { key: 'value' });
     * ```
     */
    setColumnCustomMetadata(index: number, custom: CustomData | undefined): FWorksheet {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        this._worksheet.getColumnManager().setCustomMetadata(index, custom);
        return this;
    }

    /**
     * Get custom metadata of row
     * @param {number} index - row index
     * @returns {CustomData | undefined} custom metadata
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * const custom = fWorkSheet.getRowCustomMetadata(0);
     * console.log(custom);
     * ```
     */
    getRowCustomMetadata(index: number): CustomData | undefined {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        return this._worksheet.getRowManager().getCustomMetadata(index);
    }

    /**
     * Get custom metadata of column
     * @param {number} index - column index
     * @returns {CustomData | undefined} custom metadata
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * const custom = fWorkSheet.getColumnCustomMetadata(0);
     * console.log(custom);
     * ```
     */
    getColumnCustomMetadata(index: number): CustomData | undefined {
        this._logService.warn(SHEETS_CUSTOM_FIELD_WARNING_MESSAGE);

        return this._worksheet.getColumnManager().getCustomMetadata(index);
    }

    /**
     * Appends a row to the bottom of the current data region in the sheet. If the destination row is already within the worksheet capacity,
     * this method writes into that row without increasing `getMaxRows()`. If a cell's content begins with =, it's interpreted as a formula.
     * @param {CellValue[]} rowContents - An array of values for the new row.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining.
     * @example
     * ```ts
     * // Appends a new row with 4 columns to the bottom of the current
     * // data region in the sheet containing the values in the array.
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     * fWorkSheet.appendRow([1, 'Hello Univer', true, '=A1']);
     * ```
     */
    appendRow(rowContents: CellValue[]): FWorksheet {
        const hasValue = this._worksheet.getCellMatrix().hasValue();
        const lastRow = this._worksheet.getLastRowWithContent();
        const maxRows = this._worksheet.getRowCount();
        const maxColumns = this._worksheet.getColumnCount();

        const row = hasValue ? lastRow + 1 : lastRow;
        const cellMatrix = new ObjectMatrix<ICellData>();

        for (let c = 0; c < rowContents.length; c++) {
            cellMatrix.setValue(row, c, covertCellValue(rowContents[c]));
        }

        this._commandService.syncExecuteCommand(AppendRowCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            cellValue: cellMatrix.getMatrix(),
            insertRowNums: row > maxRows - 1 ? 1 : 0,
            insertColumnNums: rowContents.length > maxColumns ? rowContents.length - maxColumns : 0,
            maxRows,
            maxColumns,
        });
        return this;
    }

    /**
     * Sets the number of rows in the worksheet.
     * @param {number} rowCount - The number of rows to set.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     *
     * // Set the number of rows in the worksheet to 40
     * fWorkSheet.setRowCount(40);
     * ```
     */
    setRowCount(rowCount: number): FWorksheet {
        this._commandService.syncExecuteCommand(SetWorksheetRowCountCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            rowCount,
        });
        return this;
    }

    /**
     * Sets the number of columns in the worksheet.
     * @param {number} columnCount - The number of columns to set.
     * @returns {FWorksheet} Returns the current worksheet instance for method chaining.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorkSheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorkSheet) return;
     *
     * // Set the number of columns in the worksheet to 10
     * fWorkSheet.setColumnCount(10);
     * ```
     */
    setColumnCount(columnCount: number): FWorksheet {
        this._commandService.syncExecuteCommand(SetWorksheetColumnCountCommand.id, {
            unitId: this._workbook.getUnitId(),
            subUnitId: this._worksheet.getSheetId(),
            columnCount,
        });
        return this;
    }

    /**
     * Get the WorksheetPermission instance for managing worksheet-level permissions.
     * This is the new permission API that provides worksheet-specific permission control.
     * @returns {FWorksheetPermission} - The WorksheetPermission instance.
     * @example
     * ```ts
     * const fWorksheet = univerAPI.getActiveWorkbook().getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const permission = fWorksheet.getWorksheetPermission();
     *
     * // Set worksheet to read-only mode
     * await permission.setMode('readOnly');
     *
     * // Check if a specific cell can be edited
     * const canEdit = permission.canEditCell(0, 0);
     *
     * // Protect multiple ranges at once
     * const range1 = fWorksheet.getRange('A1:B10');
     * const range2 = fWorksheet.getRange('D1:E10');
     * await permission.protectRanges([
     *   { ranges: [range1], options: { name: 'Range 1', allowEdit: false } },
     *   { ranges: [range2], options: { name: 'Range 2', allowEdit: false } }
     * ]);
     *
     * // Subscribe to permission changes
     * permission.permission$.subscribe(snapshot => {
     *   console.log('Worksheet permissions changed:', snapshot);
     * });
     * ```
     */
    getWorksheetPermission(): FWorksheetPermission {
        return this._injector.createInstance(
            FWorksheetPermission,
            this
        );
    }
}
