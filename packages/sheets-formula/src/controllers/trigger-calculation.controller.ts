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

import type { ICommandInfo, IUnitRange, Nullable, Workbook } from '@univerjs/core';
import type { IDirtyUnitDefinedNameMap, IDirtyUnitFeatureMap, IDirtyUnitOtherFormulaMap, IDirtyUnitSheetNameMap, IDirtyUnitSuperTableMap, IExecutionInProgressParams, IFormulaDirtyData, ISetFormulaCalculationNotificationMutation, ISetFormulaCalculationStartMutation } from '@univerjs/engine-formula';
import {
    Disposable,
    ICommandService,
    IConfigService,
    ILogService,
    Inject,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
} from '@univerjs/core';
import {
    ENGINE_FORMULA_RETURN_DEPENDENCY_TREE,
    FormulaDataModel,
    FormulaExecutedStateType,
    FormulaExecuteStageType,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaCalculationStopMutation,
    SetFormulaStringBatchCalculationMutation,
    SetTriggerFormulaCalculationStartMutation,
} from '@univerjs/engine-formula';
import { BehaviorSubject } from 'rxjs';
import type { IUniverSheetsFormulaBaseConfig } from '../config/config';
import type { LocaleKey } from '../locale/types';
import { CalculationMode, PLUGIN_CONFIG_KEY_BASE } from '../config/config';

/**
 * This interface is for the progress bar to display the calculation progress.
 */
export interface ICalculationProgress {
    /** Task that already completed. */
    done: number;
    /** The total number of formulas need to calculate. */
    count: number;
    /** The label of the calculation progress. */
    label?: string;
}

const NilProgress: ICalculationProgress = { done: 0, count: 0 };

const lo = { onlyLocal: true };

export class TriggerCalculationController extends Disposable {
    private _startExecutionTime: number = 0;

    private _totalCalculationTaskCount: number = 0;

    private _doneCalculationTaskCount: number = 0;

    private _executionInProgressParams: Nullable<IExecutionInProgressParams> = null;

    private readonly _progress$ = new BehaviorSubject<ICalculationProgress>(NilProgress);

    readonly progress$ = this._progress$.asObservable();

    private _emitProgress(labelKey?: LocaleKey): void {
        const progress: ICalculationProgress = {
            done: this._doneCalculationTaskCount,
            count: this._totalCalculationTaskCount,
        };
        if (labelKey && this._localeService.getLocales()) {
            progress.label = this._localeService.t<LocaleKey>(labelKey);
        }
        this._progress$.next(progress);
    }

    private _startProgress(): void {
        this._doneCalculationTaskCount = 0;
        this._totalCalculationTaskCount = 1;

        this._emitProgress('sheets-formula.progress.analyzing');
    }

    private _calculateProgress(labelKey: LocaleKey): void {
        if (this._executionInProgressParams) {
            const {
                totalFormulasToCalculate,
                completedFormulasCount,
                totalArrayFormulasToCalculate,
                completedArrayFormulasCount,
            } = this._executionInProgressParams;
            this._doneCalculationTaskCount = completedFormulasCount + completedArrayFormulasCount;
            this._totalCalculationTaskCount = totalFormulasToCalculate + totalArrayFormulasToCalculate;

            if (this._totalCalculationTaskCount === 0) {
                return;
            }

            this._emitProgress(labelKey);
        }
    }

    private _completeProgress(): void {
        this._doneCalculationTaskCount = this._totalCalculationTaskCount = 1;

        this._emitProgress('sheets-formula.progress.done');
    }

    clearProgress(): void {
        this._doneCalculationTaskCount = 0;
        this._totalCalculationTaskCount = 0;
        this._emitProgress();
    }

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @ILogService private readonly _logService: ILogService,
        @IConfigService private readonly _configService: IConfigService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @Inject(LocaleService) private readonly _localeService: LocaleService
    ) {
        super();

        this._commandExecutedListener();
        this._initialExecuteFormulaProcessListener();

        this._initialExecuteFormula();

        this.disposeWithMe(
            this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe(() => {
                this._initialExecuteFormula();
            })
        );
    }

    override dispose(): void {
        super.dispose();

        this._progress$.next(NilProgress);
        this._progress$.complete();
    }

    private _getCalculationMode(): CalculationMode {
        const config = this._configService.getConfig<IUniverSheetsFormulaBaseConfig>(PLUGIN_CONFIG_KEY_BASE);
        return config?.initialFormulaComputing ?? CalculationMode.WHEN_EMPTY;
    }

    private _commandExecutedListener() {
        // The filtering information is not synchronized to the worker and must be passed in from the main thread each time
        this.disposeWithMe(
            this._commandService.beforeCommandExecuted((command: ICommandInfo) => {
                if (command.id === SetFormulaCalculationStartMutation.id || command.id === SetFormulaStringBatchCalculationMutation.id) {
                    const params = command.params as ISetFormulaCalculationStartMutation;
                    if (command.id === SetFormulaCalculationStartMutation.id) {
                        const isCalculateTreeModel = this._configService.getConfig<boolean>(ENGINE_FORMULA_RETURN_DEPENDENCY_TREE) || false;
                        params.isCalculateTreeModel = isCalculateTreeModel;
                    }

                    params.calculationSettings = Object.fromEntries(
                        this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)
                            .map((workbook) => [workbook.getUnitId(), workbook.getCalculationSettings()])
                    );
                    params.rowData = this._formulaDataModel.getHiddenRowsFiltered();
                }
            })
        );
    }

    private _initialExecuteFormulaProcessListener() {
        let startDependencyTimer: NodeJS.Timeout | null = null;
        // Concurrent calculations share one progress bar until the last calculation finishes.
        let calculationProcessCount = 0;

        this.disposeWithMe(() => {
            if (startDependencyTimer !== null) {
                clearTimeout(startDependencyTimer);
                startDependencyTimer = null;
            }
        });

        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo) => {
                if (command.id === SetFormulaCalculationStopMutation.id) {
                    this.clearProgress();
                }

                if (command.id !== SetFormulaCalculationNotificationMutation.id) {
                    return;
                }

                const params = command.params as ISetFormulaCalculationNotificationMutation;
                if (params.circularReferences) {
                    this._formulaDataModel.setCircularReferences(params.circularReferences);
                }

                if (params.stageInfo != null) {
                    const { stage } = params.stageInfo;

                    if (stage === FormulaExecuteStageType.START) {
                        // When calculations are started multiple times in succession, only the first time is recognized
                        if (calculationProcessCount === 0) {
                            this._startExecutionTime = performance.now();
                        }

                        calculationProcessCount++;

                        if (startDependencyTimer !== null) {
                            clearTimeout(startDependencyTimer);
                            startDependencyTimer = null;
                        }

                        // If the total calculation time exceeds 1s, a progress bar is displayed.
                        startDependencyTimer = setTimeout(() => {
                            startDependencyTimer = null;
                            this._startProgress();
                        }, 1000);
                    } else {
                        this._updateCalculationProgress(params.stageInfo, startDependencyTimer === null);
                    }
                } else {
                    const state = params.functionsExecutedState;
                    calculationProcessCount = state === FormulaExecutedStateType.STOP_EXECUTION ? 0 : calculationProcessCount - 1;
                    const result = this._getCalculationResultMessage(state, calculationProcessCount);

                    // When the calculation is stopped and then a successful calculation is triggered, the value is -1
                    if (calculationProcessCount === 0 || calculationProcessCount === -1) {
                        if (startDependencyTimer) {
                            // The total calculation time does not exceed 1s, and the progress bar is not displayed.
                            clearTimeout(startDependencyTimer);
                            startDependencyTimer = null;
                            this.clearProgress();
                        } else {
                            // Manually hide the progress bar only if no other calculations are in process
                            this._completeProgress();
                        }

                        calculationProcessCount = 0;
                        this._doneCalculationTaskCount = 0;
                        this._totalCalculationTaskCount = 0;
                    }

                    this._executionInProgressParams = null;

                    this._logService.debug('[TriggerCalculationController]', result);
                }
            })
        );
    }

    private _updateCalculationProgress(stageInfo: IExecutionInProgressParams, showProgress: boolean): void {
        let labelKey: LocaleKey;
        switch (stageInfo.stage) {
            case FormulaExecuteStageType.CURRENTLY_CALCULATING:
                labelKey = 'sheets-formula.progress.calculating';
                break;
            case FormulaExecuteStageType.START_DEPENDENCY_ARRAY_FORMULA:
                labelKey = 'sheets-formula.progress.array-analysis';
                break;
            case FormulaExecuteStageType.CURRENTLY_CALCULATING_ARRAY_FORMULA:
                labelKey = 'sheets-formula.progress.array-calculation';
                break;
            default:
                return;
        }

        this._executionInProgressParams = stageInfo;
        if (showProgress) {
            this._calculateProgress(labelKey);
        }
    }

    private _getCalculationResultMessage(state: FormulaExecutedStateType | undefined, calculationProcessCount: number): string {
        switch (state) {
            case FormulaExecutedStateType.NOT_EXECUTED:
                return 'No tasks are being executed anymore';
            case FormulaExecutedStateType.STOP_EXECUTION:
                return 'The execution of the formula has been stopped';
            case FormulaExecutedStateType.SUCCESS:
                // A success notification after stopping a calculation can leave the count at -1.
                if (calculationProcessCount === 0 || calculationProcessCount === -1) {
                    return `Formula calculation succeeded. Total time consumed: ${performance.now() - this._startExecutionTime} ms`;
                }
                return 'Formula calculation succeeded';
            case FormulaExecutedStateType.INITIAL:
                return 'Waiting for calculation';
            default:
                return '';
        }
    }

    private _initialExecuteFormula() {
        const calculationMode = this._getCalculationMode();
        if (calculationMode !== CalculationMode.NO_CALCULATION) {
            const params = this._getDirtyDataByCalculationMode(calculationMode);
            if (params.forceCalculation || params.dirtyRanges.length > 0) {
                this._commandService.syncExecuteCommand(SetTriggerFormulaCalculationStartMutation.id, params, lo);
            }
        }
    }

    private _getDirtyDataByCalculationMode(calculationMode: CalculationMode): IFormulaDirtyData {
        const forceCalculation = calculationMode === CalculationMode.FORCED;

        // loop all sheets cell data, and get the dirty data
        const dirtyRanges: IUnitRange[] = calculationMode === CalculationMode.WHEN_EMPTY ? this._formulaDataModel.getFormulaDirtyRanges() : [];

        const dirtyNameMap: IDirtyUnitSheetNameMap = {};
        const dirtyDefinedNameMap: IDirtyUnitDefinedNameMap = {};
        const dirtySuperTableMap: IDirtyUnitSuperTableMap = {};
        const dirtyUnitFeatureMap: IDirtyUnitFeatureMap = {};
        const dirtyUnitOtherFormulaMap: IDirtyUnitOtherFormulaMap = {};
        const clearDependencyTreeCache: IDirtyUnitSheetNameMap = {};

        return {
            forceCalculation,
            dirtyRanges,
            dirtyNameMap,
            dirtyDefinedNameMap,
            dirtySuperTableMap,
            dirtyUnitFeatureMap,
            dirtyUnitOtherFormulaMap,
            clearDependencyTreeCache,
        };
    }
}
