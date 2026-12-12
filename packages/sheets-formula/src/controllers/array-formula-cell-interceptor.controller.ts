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

import type { ICellData, ICommandInfo, IRange, Nullable, Worksheet } from '@univerjs/core';
import type { ISetArrayFormulaDataMutationParams, ISetFormulaCalculationResultMutation } from '@univerjs/engine-formula';
import type { IMoveRangeMutationParams, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    cellToRange,
    CellValueType,
    Dimension,
    Disposable,
    ICommandService,
    Inject,
    InterceptorEffectEnum,
    isFormulaId,
    isFormulaString,
    isRealNum,
    IUniverInstanceService,
    moveRangeByOffset,
    ObjectMatrix,
    Rectangle,
} from '@univerjs/core';
import {
    ErrorType,
    FormulaDataModel,
    formulaSourceMatchesCell,
    omitMismatchedArrayFormulaResultsBySource,
    SetArrayFormulaDataMutation,
    SetFormulaCalculationResultMutation,
    stripErrorMargin,
} from '@univerjs/engine-formula';
import {
    getSheetMutationTarget,
    InsertRangeMoveDownCommand,
    InsertRangeMoveRightCommand,
    INTERCEPTOR_POINT,
    MoveRangeMutation,
    SetRangeValuesMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';

interface IPendingSpill {
    range: IRange;
    f: string;
    si?: string;
}

export class ArrayFormulaCellInterceptorController extends Disposable {
    // Formula updates clear the old spill before the next calculation. Track the extent and formula identity without retaining values.
    private readonly _pendingSpills = new WeakMap<Worksheet, IPendingSpill[]>();

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IUniverInstanceService private readonly _instanceService: IUniverInstanceService,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel
    ) {
        super();

        this._initialize();
    }

    private _initialize(): void {
        this._commandExecutedListener();

        this._initInterceptorCellContent();
        this._initInsertRangeOccupiedInterceptor();
    }

    private _commandExecutedListener() {
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo) => {
                if (command.id === MoveRangeMutation.id) {
                    this._trackMovedSpills(command.params as IMoveRangeMutationParams);
                    return;
                }
                if (command.id === SetRangeValuesMutation.id) {
                    this._updatePendingSpills(command.params as ISetRangeValuesMutationParams);
                    return;
                }

                // Synchronous data from worker
                if (command.id === SetArrayFormulaDataMutation.id) {
                    const params = command.params as ISetArrayFormulaDataMutationParams;

                    if (params == null) {
                        return;
                    }

                    const { arrayFormulaRange, arrayFormulaCellData } = params;
                    this._formulaDataModel.setArrayFormulaRange(arrayFormulaRange);
                    this._formulaDataModel.setArrayFormulaCellData(arrayFormulaCellData);
                } else if (command.id === SetFormulaCalculationResultMutation.id) {
                    const params = command.params as ISetFormulaCalculationResultMutation | undefined;
                    if (params == null) {
                        return;
                    }

                    // Array spills are applied before this result. Drop anchors whose formula changed while calculating.
                    omitMismatchedArrayFormulaResultsBySource(
                        this._formulaDataModel.getArrayFormulaRange(),
                        this._formulaDataModel.getArrayFormulaCellData(),
                        undefined,
                        params.sourceFormulaData,
                        (unitId, sheetId, row, column, source) => this._formulaDataModel.matchesFormulaSource(unitId, sheetId, row, column, source)
                    );
                }
            })
        );
    }

    private _initInterceptorCellContent() {
        this.disposeWithMe(
            this._sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                priority: 100,
                effect: InterceptorEffectEnum.Value,
                handler: (cell_, location, next) => {
                    let cell = cell_;
                    const { unitId, subUnitId, row, col } = location;
                    const arrayFormulaCellData = this._formulaDataModel.getArrayFormulaCellData();
                    const cellData = arrayFormulaCellData?.[unitId]?.[subUnitId]?.[row]?.[col];
                    if (cellData == null) {
                        return next(cell);
                    }

                    if (!cell || cell === location.rawData) {
                        cell = { ...location.rawData };
                    }
                    cell.v = cellData.v;
                    cell.t = cellData.t;
                    cell.isInArrayFormulaRange = true;

                    // The cell in the upper left corner of the array formula also triggers the default value determination
                    if (cellData.v == null && cellData.t == null) {
                        cell.v = 0; // Default value for empty cell
                        cell.t = CellValueType.NUMBER;
                        return next(cell);
                    }

                    // Dealing with precision issues
                    // Need to be compatible with the case where v is a string but the cell type is a number
                    // e.g.
                    // "v": "123413.23000000001",
                    // "t": 2,
                    if (cell?.t === CellValueType.NUMBER && cell.v !== undefined && cell.v !== null && isRealNum(cell.v)) {
                        cell.v = stripErrorMargin(Number(cell.v));
                        return next(cell);
                    }

                    return next(cell);
                },
            })
        );
    }

    private _trackMovedSpills({ unitId, from, to, fromRange, toRange }: IMoveRangeMutationParams) {
        if (from.subUnitId !== to.subUnitId) {
            return;
        }
        const target = getSheetMutationTarget(this._instanceService, { unitId, subUnitId: from.subUnitId });
        if (!target) {
            return;
        }
        const { worksheet } = target;
        const pending = this._pendingSpills.get(worksheet) ?? [];
        const remaining = pending.filter(({ range: { startRow, startColumn } }) => {
            const anchor = cellToRange(startRow, startColumn);
            return !Rectangle.contains(fromRange, anchor) && !Rectangle.contains(toRange, anchor);
        });

        // The move has committed, but the calculation model still has the source coordinates.
        const rowOffset = toRange.startRow - fromRange.startRow;
        const colOffset = toRange.startColumn - fromRange.startColumn;
        this._forEachSpill(worksheet, fromRange, (row, col) => to.value[row + rowOffset]?.[col + colOffset], (spill) => {
            const range = moveRangeByOffset(spill, colOffset, rowOffset, true);
            const cell = to.value[range.startRow]?.[range.startColumn];
            if (cell) {
                remaining.push({ range, f: cell.f ?? '', si: cell.si ?? undefined });
            }
        });
        if (remaining.length) {
            this._pendingSpills.set(worksheet, remaining);
        } else {
            this._pendingSpills.delete(worksheet);
        }
    }

    private _updatePendingSpills(params: ISetRangeValuesMutationParams) {
        const { trigger, cellValue, sourceFormulaData } = params;
        if (!cellValue) {
            return;
        }
        const worksheet = getSheetMutationTarget(this._instanceService, params)?.worksheet;
        const pending = worksheet && this._pendingSpills.get(worksheet);
        if (!worksheet || !pending) {
            return;
        }
        const remaining = pending.filter((spill) => {
            const { startRow: row, startColumn: col } = spill.range;
            const change = cellValue[row]?.[col];
            if (change === undefined) {
                return true;
            }
            const cell = worksheet.getCellRaw(row, col);
            const source = sourceFormulaData?.[row]?.[col];
            if (source) {
                return !formulaSourceMatchesCell({ f: source.f ?? '', si: source.si ?? undefined }, cell);
            }
            if (!cell || (!isFormulaString(cell.f) && !isFormulaId(cell.si))) {
                return false;
            }
            // Insertion can rewrite references after the anchor moves. Replay may also reapply the same formula.
            if (trigger === InsertRangeMoveDownCommand.id || trigger === InsertRangeMoveRightCommand.id) {
                spill.f = cell.f ?? '';
                spill.si = cell.si ?? undefined;
            }
            return change?.v == null && formulaSourceMatchesCell(spill, cell);
        });
        if (remaining.length) {
            this._pendingSpills.set(worksheet, remaining);
        } else {
            this._pendingSpills.delete(worksheet);
        }
    }

    private _initInsertRangeOccupiedInterceptor() {
        this.disposeWithMe(
            this._sheetInterceptorService.intercept(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED, {
                handler: (lastOccupied, { worksheet, range, shiftDimension }, next) => {
                    const horizontal = shiftDimension === Dimension.COLUMNS;
                    const band = horizontal
                        ? { ...range, endColumn: worksheet.getColumnCount() - 1 }
                        : { ...range, endRow: worksheet.getRowCount() - 1 };
                    let maxOccupied = lastOccupied ?? -1;
                    this._forEachSpill(worksheet, band, (row, col) => worksheet.getCellRaw(row, col), (spill) => {
                        maxOccupied = Math.max(maxOccupied, horizontal ? spill.endColumn : spill.endRow);
                    });
                    return next(maxOccupied);
                },
            })
        );
    }

    private _forEachSpill(
        worksheet: Worksheet,
        band: IRange,
        getAnchor: (row: number, col: number) => Nullable<ICellData>,
        visit: (spill: IRange) => void
    ) {
        const unitId = worksheet.getUnitId();
        const sheetId = worksheet.getSheetId();
        const ranges = this._formulaDataModel.getArrayFormulaRange()[unitId]?.[sheetId];
        const cells = this._formulaDataModel.getArrayFormulaCellData()[unitId]?.[sheetId];
        const rowCount = worksheet.getRowCount();
        const columnCount = worksheet.getColumnCount();

        for (const spill of this._pendingSpills.get(worksheet) ?? []) {
            const { startRow: row, startColumn: col } = spill.range;
            if (
                !Rectangle.contains(band, cellToRange(row, col)) ||
                ranges?.[row]?.[col] ||
                spill.range.endRow >= rowCount ||
                spill.range.endColumn >= columnCount
            ) {
                continue;
            }
            if (formulaSourceMatchesCell(spill, getAnchor(row, col))) {
                visit(spill.range);
            }
        }

        if (!ranges || !cells) {
            return;
        }
        new ObjectMatrix(ranges).forValue((row, col, spill) => {
            if (!spill || !Number.isInteger(row) || !Number.isInteger(col) || !Rectangle.contains(band, cellToRange(row, col))) {
                return;
            }
            if (this._hasVisibleArrayResult(spill, row, col, rowCount, columnCount, getAnchor(row, col), cells[row]?.[col])) {
                visit(spill);
            }
        });
    }

    private _hasVisibleArrayResult(
        arrayRange: IRange,
        anchorRow: number,
        anchorCol: number,
        rowCount: number,
        columnCount: number,
        rawAnchor: Nullable<ICellData>,
        arrayAnchorCell: Nullable<ICellData>
    ): boolean {
        if (
            arrayRange.startRow < 0 ||
            arrayRange.startColumn < 0 ||
            arrayRange.endRow < anchorRow ||
            arrayRange.endColumn < anchorCol ||
            arrayRange.endRow >= rowCount ||
            arrayRange.endColumn >= columnCount
        ) {
            return false;
        }

        if (!rawAnchor || (!isFormulaString(rawAnchor.f) && !isFormulaId(rawAnchor.si))) {
            return false;
        }

        return arrayAnchorCell != null &&
            arrayAnchorCell.v !== ErrorType.SPILL &&
            rawAnchor.v !== ErrorType.SPILL;
    }
}
