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

import type { ICommandInfo } from '@univerjs/core';
import type { ISetArrayFormulaDataMutationParams, ISetFormulaCalculationResultMutation } from '@univerjs/engine-formula';
import { CellValueType, Disposable, ICommandService, Inject, InterceptorEffectEnum, isRealNum } from '@univerjs/core';
import { FormulaDataModel, omitMismatchedArrayFormulaResultsBySource, SetArrayFormulaDataMutation, SetFormulaCalculationResultMutation, stripErrorMargin } from '@univerjs/engine-formula';
import { INTERCEPTOR_POINT, SheetInterceptorService } from '@univerjs/sheets';

export class ArrayFormulaCellInterceptorController extends Disposable {
    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel
    ) {
        super();

        this._initialize();
    }

    private _initialize(): void {
        this._commandExecutedListener();

        this._initInterceptorCellContent();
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
}
