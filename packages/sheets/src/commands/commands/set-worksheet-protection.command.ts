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
import type { IWorksheetProtectionRule } from '../../services/permission/type';
import { SetProtectionCommand } from './set-protection.command';

export interface ISetWorksheetProtectionParams {
    permissionId: string;
    rule: IWorksheetProtectionRule;
    oldRule: IWorksheetProtectionRule;
}

export const SetWorksheetProtectionCommand: ICommand<ISetWorksheetProtectionParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-worksheet-protection',
    async handler(accessor, params) {
        if (!params?.oldRule) return false;
        const { rule, permissionId, oldRule } = params;
        return accessor.get(ICommandService).executeCommand(SetProtectionCommand.id, {
            rule: { ...rule, permissionId },
            oldRule,
        });
    },
};
