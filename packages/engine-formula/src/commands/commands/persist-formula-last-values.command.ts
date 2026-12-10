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

import type { ICommand } from '@univerjs/core';
import { CommandType, ICommandService } from '@univerjs/core';
import { FormulaLastValuePersistenceService } from '../../services/formula-last-value-persistence.service';

export interface IPersistFormulaLastValuesCommandParams {
    sessionId: number;
}

/** Internal derived-state command. It intentionally does not create an undo entry. */
export const PersistFormulaLastValuesCommand: ICommand<IPersistFormulaLastValuesCommandParams> = {
    id: 'formula.command.persist-last-values',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        const sessionId = params?.sessionId;
        if (!Number.isInteger(sessionId) || sessionId == null || sessionId < 1) {
            return false;
        }
        const commandService = accessor.get(ICommandService);
        const mutations = accessor
            .get(FormulaLastValuePersistenceService)
            .collectMutations(sessionId);
        let success = true;
        for (const mutation of mutations) {
            if (!commandService.syncExecuteCommand(mutation.id, mutation.params)) {
                success = false;
            }
        }
        return success;
    },
};
