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

import type { ICommand, IMutationInfo, IRange } from '@univerjs/core';
import {
    CommandType,
    customNameCharacterCheck,
    generateRandomId,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    sequenceExecute,
    Tools,
} from '@univerjs/core';
import { IDefinedNamesService } from '@univerjs/engine-formula';
import type { LocaleKey } from '../../locale/types';
import type { ITableOptions } from '../../types/type';
import { TableColumn } from '../../models/table-column';
import { TableManager } from '../../models/table-manager';
import { getExistingNamesSet } from '../../util';
import { hasTableDataRows } from '../../util/table-geometry';
import { AddSheetTableMutation } from '../mutations/add-sheet-table.mutation';
import { DeleteSheetTableMutation } from '../mutations/delete-sheet-table.mutation';

export interface IAddSheetTableCommandParams {
    unitId: string;
    subUnitId: string;
    range: IRange;
    id?: string;
    name?: string;
    options?: ITableOptions;
}

export const AddSheetTableCommand: ICommand<IAddSheetTableCommandParams> = {
    id: 'sheet.command.add-table',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const showHeader = params.options?.showHeader ?? true;
        const showFooter = params.options?.showFooter ?? false;
        if (!hasTableDataRows(params.range, showHeader, showFooter)) {
            return false;
        }

        const undoRedoService = accessor.get(IUndoRedoService);
        const commandService = accessor.get(ICommandService);
        const localeService = accessor.get(LocaleService);
        const tableManager = accessor.get(TableManager);
        const tableId = params.id ?? generateRandomId();
        const existingNamesSet = getExistingNamesSet(params.unitId, {
            univerInstanceService: accessor.get(IUniverInstanceService),
            tableManager,
            definedNamesService: accessor.get(IDefinedNamesService),
        });

        let tableName = params.name;
        if (!tableName || !customNameCharacterCheck(tableName.toLowerCase(), existingNamesSet)) {
            const prefix = localeService.t<LocaleKey>('sheets-table.tablePrefix');
            let index = tableManager.getTableList(params.unitId).length + 1;

            for (const name of existingNamesSet) {
                if (name.startsWith(prefix.toLowerCase())) {
                    const n = Number(name.slice(prefix.length));
                    if (Number.isInteger(n) && n >= index) {
                        index = n + 1;
                    }
                }
            }

            tableName = `${prefix}${index}`;
        }

        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];

        const { unitId, subUnitId, range } = params;
        const header = tableManager.getColumnHeader(unitId, subUnitId, range, localeService.t<LocaleKey>('sheets-table.columnPrefix'));
        const options = Tools.deepClone(params.options ?? {});
        options.columns = header.map((name, index) =>
            options.columns?.[index] ?? new TableColumn(generateRandomId(), name).toJSON());

        redos.push({ id: AddSheetTableMutation.id, params: { ...params, tableId, name: tableName, header, options } });
        undos.push({ id: DeleteSheetTableMutation.id, params: { tableId, unitId: params.unitId } });

        const res = sequenceExecute(redos, commandService);

        if (res.result) {
            undoRedoService.pushUndoRedo({
                unitID: params.unitId,
                undoMutations: undos,
                redoMutations: redos,
            });

            return true;
        }

        return false;
    },
};
