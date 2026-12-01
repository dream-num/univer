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

import { Disposable, ICommandService, Inject } from '@univerjs/core';
import { PersistFormulaLastValuesCommand } from '../commands/commands/persist-formula-last-values.command';
import { FormulaLastValuePersistenceService } from '../services/formula-last-value-persistence.service';
import { FormulaCalculationSessionService } from '../services/formula/formula-calculation-session.service';

export class FormulaLastValuePersistenceController extends Disposable {
    private _lastPersistedSessionId = 0;

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(FormulaCalculationSessionService)
        private readonly _sessionService: FormulaCalculationSessionService,
        @Inject(FormulaLastValuePersistenceService)
        _persistenceService: FormulaLastValuePersistenceService
    ) {
        super();
        this.disposeWithMe(this._commandService.registerCommand(PersistFormulaLastValuesCommand));
        this.disposeWithMe(this._sessionService.resultApplied$.subscribe(() => {
            const sessionId = this._sessionService.state.id;
            if (sessionId < 1 || sessionId === this._lastPersistedSessionId) {
                return;
            }
            this._lastPersistedSessionId = sessionId;
            this._commandService.syncExecuteCommand(PersistFormulaLastValuesCommand.id, {
                sessionId,
            });
        }));
    }
}
