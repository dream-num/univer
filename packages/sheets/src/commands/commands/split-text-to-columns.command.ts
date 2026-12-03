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

import type { IAccessor, ICellData, IMutationInfo, IRange, Nullable } from '@univerjs/core';
import {
    CommandType,
    ICommandService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectMatrix,
    Range,
    sequenceExecute,
} from '@univerjs/core';
import type { IInsertColMutationParams } from '../../basics';
import type { SplitDelimiterEnum } from '../../basics/split-range-text';
import type { ISetRangeValuesMutationParams } from '../mutations/set-range-values.mutation';
import { splitRangeText } from '../../basics/split-range-text';
import { WorkbookEditablePermission } from '../../services/permission/permission-point/workbook/editable';
import { WorkbookInsertColumnPermission } from '../../services/permission/permission-point/workbook/insert-column';
import { WorksheetInsertColumnPermission } from '../../services/permission/permission-point/worksheet/insert-column';
import { InsertColMutation, InsertColMutationUndoFactory } from '../mutations/insert-row-col.mutation';
import { RemoveColMutation } from '../mutations/remove-row-col.mutation';
import { SetRangeValuesMutation, SetRangeValuesUndoMutationFactory } from '../mutations/set-range-values.mutation';
import { getSheetCommandTarget } from './utils/target-util';

export interface ISplitTextToColumnsCommandParams {
    unitId: string;
    subUnitId: string;
    range: IRange;
    delimiter?: SplitDelimiterEnum;
    customDelimiter?: string;
    treatMultipleDelimitersAsOne?: boolean;
}

export const SplitTextToColumnsCommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.split-text-to-columns',
    // eslint-disable-next-line max-lines-per-function
    handler: (accessor: IAccessor, params: ISplitTextToColumnsCommandParams) => {
        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), params);
        if (!target) return false;

        const { unitId, subUnitId, worksheet } = target;
        const { range, delimiter, customDelimiter, treatMultipleDelimitersAsOne } = params;
        const { startRow, startColumn, endColumn } = Range.transformRange(range, worksheet);
        if (startColumn !== endColumn) {
            return false;
        }

        const { lastRow, rs, maxLength } = splitRangeText(worksheet, range, delimiter, customDelimiter, treatMultipleDelimitersAsOne);
        if (maxLength === 0) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const redoMutations: IMutationInfo[] = [];
        const undoMutations: IMutationInfo[] = [];

        const columnCount = worksheet.getColumnCount();
        const insertColCount = startColumn + maxLength - columnCount;
        if (insertColCount > 0) {
            const permissionService = accessor.get(IPermissionService);
            const canInsertColumn = [
                new WorkbookEditablePermission(unitId),
                new WorkbookInsertColumnPermission(unitId),
                new WorksheetInsertColumnPermission(unitId, subUnitId),
            ].every((point) => permissionService.getPermissionPoint(point.id)?.value !== false);
            if (!canInsertColumn) {
                return false;
            }

            const insertColParams: IInsertColMutationParams = {
                unitId,
                subUnitId,
                range: {
                    startRow: 0,
                    endRow: worksheet.getRowCount() - 1,
                    startColumn: columnCount,
                    endColumn: columnCount + insertColCount - 1,
                },
            };

            redoMutations.push({ id: InsertColMutation.id, params: insertColParams });
            undoMutations.push({ id: RemoveColMutation.id, params: InsertColMutationUndoFactory(accessor, insertColParams) });
        }

        // lastRow is relative to the selection; maxLength counts fields, including the source column.
        const lastOutputRow = startRow + lastRow;
        const lastOutputColumn = startColumn + maxLength - 1;
        const cellValue = new ObjectMatrix<Nullable<ICellData>>();
        for (let row = startRow; row <= lastOutputRow; row++) {
            const values = rs[row - startRow];
            if (!values) {
                continue;
            }
            for (let column = startColumn; column <= lastOutputColumn; column++) {
                if (column === startColumn && values.length === 1) {
                    cellValue.setValue(row, column, worksheet.getCell(row, column));
                } else {
                    cellValue.setValue(row, column, {
                        v: values[column - startColumn] || null,
                        p: null,
                        f: null,
                        si: null,
                        custom: null,
                    });
                }
            }
        }

        const setValuesParams: ISetRangeValuesMutationParams = {
            unitId,
            subUnitId,
            cellValue: cellValue.clone(),
        };
        const undoSetValuesParams: ISetRangeValuesMutationParams = SetRangeValuesUndoMutationFactory(accessor, setValuesParams);

        redoMutations.push({
            id: SetRangeValuesMutation.id,
            params: setValuesParams,
        });
        undoMutations.unshift({
            id: SetRangeValuesMutation.id,
            params: undoSetValuesParams,
        });

        const result = sequenceExecute(redoMutations, commandService).result;
        if (result) {
            undoRedoService.pushUndoRedo({
                unitID: unitId,
                undoMutations,
                redoMutations,
            });
            return true;
        }

        return false;
    },
};
