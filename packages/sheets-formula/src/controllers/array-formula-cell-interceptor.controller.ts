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

import type { ICellData, ICommandInfo, IObjectMatrixPrimitiveType, IRange, IWorkbookData, Nullable } from '@univerjs/core';
import type { ISetArrayFormulaDataMutationParams, ISetFormulaCalculationResultMutation } from '@univerjs/engine-formula';
import {
    CellValueType,
    Disposable,
    ICommandService,
    Inject,
    InterceptorEffectEnum,
    IResourceLoaderService,
    isFormulaId,
    isFormulaString,
    isRealNum,
    Optional,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import {
    deserializeRangeWithSheet,
    ErrorType,
    FormulaDataModel,
    omitMismatchedArrayFormulaResultsBySource,
    serializeRange,
    SetArrayFormulaDataMutation,
    SetFormulaCalculationResultMutation,
    stripErrorMargin,
} from '@univerjs/engine-formula';
import { INTERCEPTOR_POINT, SheetInterceptorService } from '@univerjs/sheets';

function normalizeArrayFormulaCellValue(cellData: ICellData): { v: ICellData['v']; t: ICellData['t'] } {
    if (cellData.v == null && cellData.t == null) {
        return {
            v: 0,
            t: CellValueType.NUMBER,
        };
    }

    if (cellData.t === CellValueType.NUMBER && cellData.v !== undefined && cellData.v !== null && isRealNum(cellData.v)) {
        return {
            v: stripErrorMargin(Number(cellData.v)),
            t: cellData.t,
        };
    }

    return {
        v: cellData.v,
        t: cellData.t,
    };
}

function formatArrayFormulaRef(range: IRange): string {
    return serializeRange(range);
}

function isValidRange(range: IRange): boolean {
    return (
        Number.isFinite(range.startRow) &&
        Number.isFinite(range.startColumn) &&
        Number.isFinite(range.endRow) &&
        Number.isFinite(range.endColumn) &&
        range.startRow >= 0 &&
        range.startColumn >= 0 &&
        range.endRow >= range.startRow &&
        range.endColumn >= range.startColumn
    );
}

function isInRange(row: number, col: number, range: IRange): boolean {
    return row >= range.startRow && row <= range.endRow && col >= range.startColumn && col <= range.endColumn;
}

function isStaleFollowerCell(follower: Nullable<ICellData>, oldAnchorRef: string): follower is ICellData {
    return (
        follower != null &&
        follower.ref === oldAnchorRef &&
        !isFormulaString(follower.f) &&
        !isFormulaId(follower.si) &&
        follower.p == null
    );
}

function clearStaleFollowersInOldRef(
    cellData: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
    oldAnchorRef: string,
    anchorRow: number,
    anchorCol: number,
    keepRange: IRange | null
): void {
    const { range: oldRange } = deserializeRangeWithSheet(oldAnchorRef);
    if (!isValidRange(oldRange)) {
        return;
    }

    const rowKeys = Object.keys(cellData);
    for (let ri = 0; ri < rowKeys.length; ri++) {
        const r = Number(rowKeys[ri]);
        if (r < oldRange.startRow || r > oldRange.endRow) {
            continue;
        }
        const rowObj = cellData[r];
        if (!rowObj) {
            continue;
        }
        const colKeys = Object.keys(rowObj);
        for (let ci = 0; ci < colKeys.length; ci++) {
            const c = Number(colKeys[ci]);
            if (c < oldRange.startColumn || c > oldRange.endColumn || (r === anchorRow && c === anchorCol)) {
                continue;
            }
            if (keepRange && isInRange(r, c, keepRange)) {
                continue;
            }
            const follower = rowObj[c];
            if (!isStaleFollowerCell(follower, oldAnchorRef)) {
                continue;
            }

            delete follower.v;
            delete follower.t;
            delete follower.ref;
            if (Tools.isEmptyObject(follower)) {
                delete rowObj[c];
            }
        }
        if (Tools.isEmptyObject(rowObj)) {
            delete cellData[r];
        }
    }
}

function canOverwriteSnapshotFollower(existing: Nullable<ICellData>, oldAnchorRef: string | undefined): boolean {
    if (!existing) {
        return true;
    }
    if (isFormulaString(existing.f) || isFormulaId(existing.si) || existing.p != null) {
        return false;
    }
    return existing.v == null || existing.ref === oldAnchorRef;
}

function projectAnchorToSnapshot(
    cellData: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
    sheetArrayCellMap: IObjectMatrixPrimitiveType<Nullable<ICellData>> | undefined,
    anchorRow: number,
    anchorCol: number,
    range: IRange
): void {
    if (!isValidRange(range)) {
        return;
    }

    const anchor = cellData[anchorRow]?.[anchorCol];
    if (!anchor || (!isFormulaString(anchor.f) && !isFormulaId(anchor.si))) {
        return;
    }

    const oldAnchorRef = typeof anchor.ref === 'string' && anchor.ref.length > 0 ? anchor.ref : undefined;
    const arrayAnchorCell = sheetArrayCellMap?.[anchorRow]?.[anchorCol];
    if (anchor.v === ErrorType.SPILL || arrayAnchorCell?.v === ErrorType.SPILL) {
        delete anchor.ref;
        if (oldAnchorRef) {
            clearStaleFollowersInOldRef(cellData, oldAnchorRef, anchorRow, anchorCol, null);
        }
        return;
    }

    const newAnchorRef = formatArrayFormulaRef(range);
    anchor.ref = newAnchorRef;
    if (oldAnchorRef && oldAnchorRef !== newAnchorRef) {
        clearStaleFollowersInOldRef(cellData, oldAnchorRef, anchorRow, anchorCol, range);
    }
    if (!sheetArrayCellMap) {
        return;
    }

    for (let r = range.startRow; r <= range.endRow; r++) {
        const spillRow = sheetArrayCellMap[r];
        if (!spillRow) {
            continue;
        }
        for (let c = range.startColumn; c <= range.endColumn; c++) {
            if (r === anchorRow && c === anchorCol) {
                continue;
            }
            const spillCell = spillRow[c];
            if (spillCell == null) {
                continue;
            }
            const existing = cellData[r]?.[c];
            if (!canOverwriteSnapshotFollower(existing, oldAnchorRef)) {
                continue;
            }
            const normalized = normalizeArrayFormulaCellValue(spillCell);
            if (!cellData[r]) {
                cellData[r] = {};
            }
            if (existing) {
                existing.v = normalized.v;
                existing.t = normalized.t;
                existing.ref = newAnchorRef;
            } else {
                cellData[r][c] = { v: normalized.v, t: normalized.t, ref: newAnchorRef };
            }
        }
    }
}

export class ArrayFormulaCellInterceptorController extends Disposable {
    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @Optional(IResourceLoaderService) private readonly _resourceLoaderService?: IResourceLoaderService
    ) {
        super();

        this._initialize();
    }

    private _initialize(): void {
        this._commandExecutedListener();

        this._initInterceptorCellContent();

        this._initSaveSnapshotHook();
    }

    private _commandExecutedListener() {
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo) => {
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
                    const normalized = normalizeArrayFormulaCellValue(cellData);
                    cell.v = normalized.v;
                    cell.t = normalized.t;
                    cell.isInArrayFormulaRange = true;

                    return next(cell);
                },
            })
        );
    }

    private _initSaveSnapshotHook() {
        if (!this._resourceLoaderService) {
            return;
        }
        this.disposeWithMe(
            this._resourceLoaderService.registerSaveSnapshotHook<IWorkbookData>(
                UniverInstanceType.UNIVER_SHEET,
                (unitId, snapshot) => {
                    this._projectArrayFormulaToSnapshot(unitId, snapshot);
                }
            )
        );
    }

    private _projectArrayFormulaToSnapshot(unitId: string, snapshot: IWorkbookData): void {
        const arrayFormulaRangeUnit = this._formulaDataModel.getArrayFormulaRange()[unitId];
        if (!arrayFormulaRangeUnit) {
            return;
        }

        const sheetIds = Object.keys(arrayFormulaRangeUnit);
        if (sheetIds.length === 0) {
            return;
        }

        const arrayFormulaCellUnit = this._formulaDataModel.getArrayFormulaCellData()[unitId];

        for (let si = 0; si < sheetIds.length; si++) {
            const sheetId = sheetIds[si];
            const sheetRangeMap = arrayFormulaRangeUnit[sheetId];
            const sheetSnapshot = snapshot.sheets?.[sheetId];
            if (!sheetRangeMap || !sheetSnapshot) {
                continue;
            }

            const rowKeys = Object.keys(sheetRangeMap);
            if (rowKeys.length === 0) {
                continue;
            }

            if (!sheetSnapshot.cellData) {
                sheetSnapshot.cellData = {};
            }
            const cellData = sheetSnapshot.cellData;
            const sheetArrayCellMap = arrayFormulaCellUnit?.[sheetId];

            for (let ri = 0; ri < rowKeys.length; ri++) {
                const anchorRow = Number(rowKeys[ri]);
                const rangeRow = sheetRangeMap[anchorRow];
                if (!rangeRow) {
                    continue;
                }
                const colKeys = Object.keys(rangeRow);
                for (let ci = 0; ci < colKeys.length; ci++) {
                    const anchorCol = Number(colKeys[ci]);
                    const range = rangeRow[anchorCol];
                    if (range) {
                        projectAnchorToSnapshot(cellData, sheetArrayCellMap, anchorRow, anchorCol, range);
                    }
                }
            }
        }
    }
}
