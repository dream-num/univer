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

import { CommandType, Disposable, generateRandomId, ICommandService, Inject } from '@univerjs/core';
import type { IFormulaCellResultMap, IFormulaExecuteResultMap, IFormulaQueryOptions, IFormulaStringMap } from '../basics/common';
import type { ISetFormulaStringBatchCalculationResultMutation } from '../commands/mutations/set-formula-calculation.mutation';
import { FORMULA_QUERY_TIMEOUT } from '../basics/common';
import {
    SetFormulaCalculationResultMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaStringBatchCalculationMutation,
    SetFormulaStringBatchCalculationResultMutation,
} from '../commands/mutations/set-formula-calculation.mutation';
import { FormulaCalculationSessionService } from './formula/formula-calculation-session.service';

/** Routes local and worker queries without subscribing each caller to every response. */
export class FormulaQueryService extends Disposable {
    private readonly _pending = new Map<string, (response: ISetFormulaStringBatchCalculationResultMutation) => void>();
    private readonly _previews = new Set<string>();

    constructor(
        @ICommandService private readonly _commands: ICommandService,
        @Inject(FormulaCalculationSessionService) private readonly _session: FormulaCalculationSessionService
    ) {
        super();
        this.disposeWithMe(this._commands.onCommandExecuted((command) => {
            if (command.id !== SetFormulaStringBatchCalculationResultMutation.id) {
                if (this._previews.size && (
                    command.id === SetFormulaCalculationStartMutation.id ||
                    command.id === SetFormulaCalculationResultMutation.id ||
                    (command.type === CommandType.MUTATION && command.params && 'unitId' in command.params)
                )) {
                    // A worker can finish a previous snapshot after an edit on the main thread.
                    this._previews.forEach((id) => this._pending.get(id)?.({ error: 'Workbook changed during formula query' }));
                }
                return;
            }
            const response = command.params as ISetFormulaStringBatchCalculationResultMutation;
            if (response.requestId) {
                this._pending.get(response.requestId)?.(response);
            }
        }));
    }

    executeFormulas(formulas: IFormulaStringMap, options: number | IFormulaQueryOptions = {}, region?: string): Promise<IFormulaExecuteResultMap> {
        return this._execute(formulas, options, region, 'result');
    }

    /** Internal consumers such as validators need the original types and per-element formats. */
    executeFormulaCells(formulas: IFormulaStringMap, options: IFormulaQueryOptions = {}, region?: string): Promise<IFormulaCellResultMap> {
        return this._execute(formulas, options, region, 'cellResults');
    }

    private _execute<K extends 'result' | 'cellResults'>(
        formulas: IFormulaStringMap,
        options: number | IFormulaQueryOptions,
        region: string | undefined,
        field: K
    ): Promise<NonNullable<ISetFormulaStringBatchCalculationResultMutation[K]>> {
        const { timeout = 30_000, overrides } = typeof options === 'number' ? { timeout: options } : options;
        const requestId = generateRandomId(16);
        const deadline = Date.now() + timeout;
        return new Promise((resolve, reject) => {
            let timer: ReturnType<typeof setTimeout>;
            const finish = (response: ISetFormulaStringBatchCalculationResultMutation) => {
                if (!this._pending.delete(requestId)) {
                    return;
                }
                const result = response[field];
                clearTimeout(timer);
                this._previews.delete(requestId);
                // Synchronous evaluation can finish before a delayed timer gets
                // a turn even though the caller's deadline has already passed.
                if (Date.now() >= deadline) {
                    reject(new Error(FORMULA_QUERY_TIMEOUT));
                } else if (result != null) {
                    resolve(result);
                } else {
                    reject(new Error(response.error ?? 'Formula batch calculation returned no result'));
                }
            };
            timer = setTimeout(() => finish({ error: FORMULA_QUERY_TIMEOUT }), timeout);
            this._pending.set(requestId, finish);
            const submit = async () => {
                if (overrides && !this._session.isIdle) {
                    await this._session.waitForLatestApplied(timeout);
                }
                if (!this._pending.has(requestId)) return;
                if (overrides) this._previews.add(requestId);
                const accepted = await this._commands.executeCommand(
                    SetFormulaStringBatchCalculationMutation.id,
                    { requestId, formulas, overrides, region, deadline, ...(field === 'cellResults' && { returnCells: true }) },
                    { onlyLocal: true }
                );
                if (accepted === false) finish({});
            };
            submit().catch((error) => finish({ error: String(error) }));
        });
    }

    override dispose(): void {
        this._pending.forEach((finish) => finish({ error: 'Formula query service disposed' }));
        super.dispose();
    }
}
