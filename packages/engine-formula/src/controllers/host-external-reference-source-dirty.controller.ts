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

import type { ICommandInfo, IExecutionOptions } from '@univerjs/core';
import { Disposable, ICommandService, Inject } from '@univerjs/core';
import { OtherFormulaMarkDirty } from '../commands/mutations/formula.mutation';
import { HostExternalReferenceModel } from '../models/host-external-reference.model';
import { FormulaCalculationSessionService } from '../services/formula/formula-calculation-session.service';
import { RegisterOtherFormulaService } from '../services/register-other-formula.service';

const SET_RANGE_VALUES_MUTATION_ID = 'sheet.mutation.set-range-values';

/** Recalculates Host formulas when their in-memory Source workbook changes. */
export class HostExternalReferenceSourceDirtyController extends Disposable {
    constructor(
        @ICommandService commandService: ICommandService,
        @Inject(HostExternalReferenceModel) model: HostExternalReferenceModel,
        @Inject(RegisterOtherFormulaService) otherFormulaService: RegisterOtherFormulaService,
        @Inject(FormulaCalculationSessionService) session: FormulaCalculationSessionService
    ) {
        super();
        this.disposeWithMe(commandService.onCommandExecuted((command: ICommandInfo, options?: IExecutionOptions) => {
            if (command.id !== SET_RANGE_VALUES_MUTATION_ID || isFormulaResultWrite(options)) return;
            const sourceUnitId = (command.params as { unitId?: string } | undefined)?.unitId;
            if (!sourceUnitId) return;

            const dirty = getDependentHostFormulaDirtyMap(model, otherFormulaService, sourceUnitId);
            if (Object.keys(dirty).length > 0) {
                session.scheduleFormulaRegistration(() => {
                    if (!this._disposed) {
                        return commandService.executeCommand(OtherFormulaMarkDirty.id, dirty, { onlyLocal: true });
                    }
                });
            }
        }));
    }
}

function isFormulaResultWrite(options?: IExecutionOptions): boolean {
    return options?.onlyLocal === true && options.fromFormula === true;
}

function getDependentHostFormulaDirtyMap(
    model: HostExternalReferenceModel,
    otherFormulaService: RegisterOtherFormulaService,
    sourceUnitId: string
): Record<string, Record<string, Record<string, boolean>>> {
    const dirty: Record<string, Record<string, Record<string, boolean>>> = Object.create(null);
    for (const [hostUnitId, resource] of Object.entries(model.getAll())) {
        if (!Object.values(resource.references).some((reference) => reference.sourceUnitId === sourceUnitId)) continue;
        const formulas = otherFormulaService.getFormulaDirtyMap(hostUnitId);
        if (Object.keys(formulas).length > 0) dirty[hostUnitId] = formulas;
    }
    return dirty;
}
