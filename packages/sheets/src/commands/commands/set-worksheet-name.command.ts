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

import type { IAccessor, ICommand, Workbook } from '@univerjs/core';
import {
    CommandType,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    sequenceExecute,
} from '@univerjs/core';
import { normalizeTextForComparison } from '@univerjs/engine-formula';
import type { LocaleKey } from '../../locale/types';
import type { ISetWorksheetNameMutationParams } from '../mutations/set-worksheet-name.mutation';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import {
    SetWorksheetNameMutation,
    SetWorksheetNameUndoMutationFactory,
} from '../mutations/set-worksheet-name.mutation';
import { getSheetCommandTarget } from './utils/target-util';

export interface ISetWorksheetNameCommandParams {
    name: string;
    subUnitId?: string;
    unitId?: string;
}

/** Comparison key for worksheet renames, including conflicts resolved during collaboration. */
export function getWorksheetNameKey(name: string): string {
    // Fold width variants without equating unrelated compatibility characters.
    const widthNormalized = name.replace(/[\uFF01-\uFFEF]+/g, (run) => run.normalize('NFKC'));
    return normalizeTextForComparison(widthNormalized).replace(/ς/g, 'σ');
}

export function getWorksheetRenameError(workbook: Workbook, subUnitId: string, name: string): LocaleKey | undefined {
    const nameKey = getWorksheetNameKey(name);
    const taken = workbook.getSheets().some((sheet) =>
        sheet.getSheetId() !== subUnitId && getWorksheetNameKey(sheet.getName()) === nameKey
    );
    if (taken) {
        return 'sheets.info.sheetNameAlreadyExists';
    }
}

/**
 * The command to set the sheet name.
 */
export const SetWorksheetNameCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-worksheet-name',

    handler: (accessor: IAccessor, params: ISetWorksheetNameCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const sheetInterceptorService = accessor.get(SheetInterceptorService);

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), params);
        if (!target) {
            return false;
        }

        const { workbook, unitId, subUnitId, worksheet } = target;
        if (getWorksheetRenameError(workbook, subUnitId, params.name)) {
            return false;
        }

        const redoMutationParams: ISetWorksheetNameMutationParams = {
            subUnitId,
            name: params.name,
            oldName: worksheet.getName(),
            unitId,
        };
        const undoMutationParams: ISetWorksheetNameMutationParams = SetWorksheetNameUndoMutationFactory(
            accessor,
            redoMutationParams
        );

        const interceptorCommands = sheetInterceptorService.onCommandExecute({
            id: SetWorksheetNameCommand.id,
            params,
        });

        const redos = [
            ...(interceptorCommands.preRedos ?? []),
            { id: SetWorksheetNameMutation.id, params: redoMutationParams },
            ...interceptorCommands.redos,
        ];
        const undos = [
            ...(interceptorCommands.preUndos ?? []),
            { id: SetWorksheetNameMutation.id, params: undoMutationParams },
            ...interceptorCommands.undos,
        ];

        const result = sequenceExecute(redos, commandService).result;
        if (result) {
            undoRedoService.pushUndoRedo({
                unitID: unitId,
                undoMutations: undos,
                redoMutations: redos,
            });
            return true;
        }
        return false;
    },
};
