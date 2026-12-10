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
import { Disposable, ICommandService, Inject } from '@univerjs/core';
import type { ISetFormulaCalculationStartMutation } from '../commands/mutations/set-formula-calculation.mutation';
import { SetFormulaCalculationStartMutation } from '../commands/mutations/set-formula-calculation.mutation';
import { HostExternalReferenceModel } from '../models/host-external-reference.model';

/**
 * External Reference resources travel with each calculation payload, just like dirty data.
 * They are not synchronized to the Worker through resource mutations.
 */
export class HostExternalReferenceCalculationController extends Disposable {
    constructor(
        @ICommandService commandService: ICommandService,
        @Inject(HostExternalReferenceModel) model: HostExternalReferenceModel
    ) {
        super();
        this.disposeWithMe(commandService.beforeCommandExecuted((command: ICommandInfo) => {
            if (command.id !== SetFormulaCalculationStartMutation.id) return;
            const params = command.params as ISetFormulaCalculationStartMutation;
            if (params.externalReferences == null) {
                params.externalReferences = model.getAll();
            }
        }));
    }
}
