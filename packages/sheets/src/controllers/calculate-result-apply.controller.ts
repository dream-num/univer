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

import type { ICellData, ICommandInfo, IObjectMatrixPrimitiveType, Nullable, Workbook } from '@univerjs/core';
import type { IFormulaData, ISetFormulaCalculationResultMutation } from '@univerjs/engine-formula';
import {
    Disposable,
    ICommandService,
    ILogService,
    Inject,
    IUniverInstanceService,
    ObjectMatrix,
    Optional,
    sequenceExecute,
    trackRecovery,
    UniverInstanceType,
} from '@univerjs/core';
import {
    FormulaCalculationSessionService,
    FormulaResultApplicationType,
    handleNumfmtInCell,
    SetFormulaCalculationResultMutation,
} from '@univerjs/engine-formula';
import { SetRangeValuesMutation } from '../commands/mutations/set-range-values.mutation';

export class CalculateResultApplyController extends Disposable {
    constructor(
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService,
        @ICommandService private readonly _commandService: ICommandService,
        @ILogService private readonly _logService: ILogService,
        @Optional(FormulaCalculationSessionService) private readonly _session?: FormulaCalculationSessionService
    ) {
        super();

        this._initialize();
    }

    private _initialize(): void {
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo, options) => {
                if (command.id !== SetFormulaCalculationResultMutation.id) {
                    return;
                }

                const params = command.params as ISetFormulaCalculationResultMutation;

                const { unitData, sourceFormulaData } = params;

                const unitIds = Object.keys(unitData);

                // Update each calculated value, possibly involving all cells
                const redoMutationsInfo: ICommandInfo[] = [];

                for (let i = 0; i < unitIds.length; i++) {
                    const unitId = unitIds[i];
                    const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
                    if (!workbook) {
                        continue;
                    }
                    const sheetData = unitData[unitId];

                    if (sheetData == null) {
                        continue;
                    }

                    const sheetIds = Object.keys(sheetData);

                    for (let j = 0; j < sheetIds.length; j++) {
                        const sheetId = sheetIds[j];
                        const cellData = sheetData[sheetId];

                        if (cellData == null) {
                            continue;
                        }

                        if (!workbook.getSheetBySheetId(sheetId)) {
                            continue;
                        }

                        const cellValue = this._getMergedCellData(unitId, sheetId, cellData, sourceFormulaData);

                        const setRangeValuesMutation = {
                            subUnitId: sheetId,
                            unitId,
                            cellValue,
                            sourceFormulaData: sourceFormulaData?.[unitId]?.[sheetId],
                        };

                        redoMutationsInfo.push({
                            id: SetRangeValuesMutation.id,
                            params: setRangeValuesMutation,
                        });
                    }
                }

                const result = sequenceExecute(
                    redoMutationsInfo,
                    this._commandService,
                    {
                        onlyLocal: true,
                        fromFormula: true,
                        applyFormulaCalculationResult: true,
                    }
                );
                // Replayed results belong to the isolated runtime that reconstructed the snapshot.
                if (redoMutationsInfo.length && !options?.fromChangesetCalculation) {
                    if (result.result) {
                        this._session?.markResultApplied(FormulaResultApplicationType.SHEET, params);
                    } else {
                        trackRecovery({ operation: 'Formula.applyResult', outcome: 'failed' }, this._logService.diagnostics);
                        this._session?.markResultApplicationFailed(params, FormulaResultApplicationType.SHEET);
                    }
                }
            })
        );
    }

    /**
     * Priority that mainly deals with number format in unitData
     * @param unitId
     * @param sheetId
     * @param cellData
     * @param sourceFormulaData Formula identities captured before scalar evaluation.
     * @returns Calculated cell data merged with number formats.
     */
    private _getMergedCellData(
        unitId: string,
        sheetId: string,
        cellData: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
        sourceFormulaData?: IFormulaData
    ) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        const styles = workbook?.getStyles();

        const worksheet = workbook?.getSheetBySheetId(sheetId);
        const oldCellDataMatrix = worksheet?.getCellMatrix();
        const cellDataMatrix = new ObjectMatrix(cellData);

        cellDataMatrix.forValue((row, col, cell) => {
            const oldCell = oldCellDataMatrix?.getValue(row, col);
            const sourceFormula = sourceFormulaData?.[unitId]?.[sheetId]?.[row]?.[col];
            if (sourceFormula != null && (
                sourceFormula.f !== (oldCell?.f ?? '') || sourceFormula.si !== (oldCell?.si ?? undefined)
            )) {
                cellDataMatrix.realDeleteValue(row, col);
                return;
            }
            const newCell = handleNumfmtInCell(oldCell, cell, styles);
            cellDataMatrix.setValue(row, col, newCell);
        });

        return cellDataMatrix.getMatrix();
    }
}
