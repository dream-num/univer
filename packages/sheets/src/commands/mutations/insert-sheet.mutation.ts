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

import type { IAccessor, IMutation, Workbook } from '@univerjs/core';
import { cloneWorksheetData, CommandType, IUniverInstanceService, Tools, UniverInstanceType } from '@univerjs/core';
import type {
    IInsertSheetMutationParams,
    IRemoveSheetMutationParams,
} from '../../basics/interfaces/mutation-interface';

/**
 * Generate undo mutation of a `InsertSheetMutation`
 *
 * @param {IAccessor} _accessor - injector accessor
 * @param {IInsertSheetMutationParams} params - do mutation params
 * @returns {IRemoveSheetMutationParams} undo mutation params
 */
export const InsertSheetUndoMutationFactory = (
    _accessor: IAccessor,
    params: IInsertSheetMutationParams
): IRemoveSheetMutationParams => ({
    subUnitId: params.sheet.id,
    unitId: params.unitId,
    subUnitName: params.sheet.name,
});

export const InsertSheetMutation: IMutation<IInsertSheetMutationParams, boolean> = {
    id: 'sheet.mutation.insert-sheet',
    type: CommandType.MUTATION,
    handler: (accessor, params) => {
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const { sheet, index, unitId, styles } = params;
        const workbook = univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return false;
        }

        if (styles && params.isCopy) {
            // A replica can already have an older definition for the same ID.
            // Re-registering equal definitions would change alias preference.
            const current = workbook.getStyles();
            const definitions = current.toJSON();
            for (const [id, style] of Object.entries(styles)) {
                const existing = Object.prototype.hasOwnProperty.call(definitions, id) ? definitions[id] : undefined;
                if (existing !== style && !Tools.diffValue(existing, style)) current.addCustomStyle(id, style);
            }
        } else if (styles) {
            workbook.addStyles(styles);
        }

        return workbook.addWorksheet(sheet.id, index, cloneWorksheetData(sheet));
    },
};
