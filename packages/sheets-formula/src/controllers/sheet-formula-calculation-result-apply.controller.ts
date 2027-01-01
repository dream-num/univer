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

import type { Workbook, Worksheet } from '@univerjs/core';
import type {
    ISetFormulaCalculationNotificationMutation,
    ISetFormulaCalculationResultMutation,
} from '@univerjs/engine-formula';
import type { ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    Disposable,
    ICommandService,
    ILogService,
    Inject,
    IUniverInstanceService,
    trackRecovery,
    UniverInstanceType,
} from '@univerjs/core';
import {
    FormulaCalculationSessionService,
    FormulaExecutedStateType,
    FormulaResultApplicationType,
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationResultMutation,
} from '@univerjs/engine-formula';
import { SetRangeValuesMutation } from '@univerjs/sheets';

/** Worker range writes and result mutations can arrive in either order on the primary. */
export class SheetFormulaCalculationResultApplyController extends Disposable {
    private readonly _results: ISetFormulaCalculationResultMutation[] = [];
    private readonly _writes = new Map<Worksheet, number>();

    constructor(
        @ICommandService commandService: ICommandService,
        @ILogService private readonly _logService: ILogService,
        @IUniverInstanceService private readonly _instances: IUniverInstanceService,
        @Inject(FormulaCalculationSessionService) private readonly _sessionService: FormulaCalculationSessionService
    ) {
        super();

        this.disposeWithMe(commandService.onCommandExecuted((command, options) => {
            if (!options?.fromSync || options.fromChangesetCalculation) return;

            if (command.id === SetRangeValuesMutation.id && options.applyFormulaCalculationResult) {
                const { unitId, subUnitId } = command.params as ISetRangeValuesMutationParams;
                const sheet = this._getSheet(unitId, subUnitId);
                if (sheet) this._writes.set(sheet, (this._writes.get(sheet) ?? 0) + 1);
            } else if (command.id === SetFormulaCalculationResultMutation.id) {
                this._results.push(command.params as ISetFormulaCalculationResultMutation);
            } else if (command.id === SetFormulaCalculationNotificationMutation.id) {
                const { functionsExecutedState } = command.params as ISetFormulaCalculationNotificationMutation;
                if (functionsExecutedState != null && functionsExecutedState !== FormulaExecutedStateType.INITIAL) {
                    this._finishWrites();
                }
            }
        }));
    }

    override dispose(): void {
        this._results.length = 0;
        this._writes.clear();
        super.dispose();
    }

    private _getSheet(unitId: string, sheetId: string) {
        return this._instances.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)?.getSheetBySheetId(sheetId);
    }

    private _finishWrites(): void {
        // Each live sheet in a result produces one range mutation before the terminal notification.
        for (const result of this._results) {
            let missing = false;
            for (const [unitId, sheets] of Object.entries(result.unitData)) {
                for (const [sheetId, cells] of Object.entries(sheets ?? {})) {
                    const sheet = this._getSheet(unitId, sheetId);
                    if (!sheet || cells == null) continue;

                    const count = this._writes.get(sheet) ?? 0;
                    if (count === 0) missing = true;
                    else this._writes.set(sheet, count - 1);
                }
            }

            if (missing) {
                trackRecovery({ operation: 'Formula.applyResult', outcome: 'failed' }, this._logService.diagnostics);
                this._sessionService.markResultApplicationFailed(result, FormulaResultApplicationType.SHEET);
            } else {
                this._sessionService.markResultApplied(FormulaResultApplicationType.SHEET, result);
            }
        }
        this._results.length = 0;
        this._writes.clear();
    }
}
