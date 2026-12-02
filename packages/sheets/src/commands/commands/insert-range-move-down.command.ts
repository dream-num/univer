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

import type { IAccessor, ICellData, ICommand, IMutationInfo, IObjectMatrixPrimitiveType, IRange } from '@univerjs/core';
import {
    BooleanNumber,
    CommandType,
    Dimension,
    Direction,
    ErrorService,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    Range,
    sequenceExecute,
} from '@univerjs/core';
import type {
    IInsertRangeMutationParams,
    IInsertRowMutationParams,
    IRemoveRowsMutationParams,
} from '../../basics/interfaces/mutation-interface';
import type { LocaleKey } from '../../locale/types';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertRowMutation, InsertRowMutationUndoFactory } from '../mutations/insert-row-col.mutation';
import { RemoveRowMutation } from '../mutations/remove-row-col.mutation';
import { getInsertRangeMutations } from '../utils/handle-range.mutation';
import { hasOverlappingRanges } from '../utils/selection-command-util';
import { InsertRowCommand } from './insert-row-col.command';
import { followSelectionOperation } from './utils/selection-utils';
import { getSheetCommandTarget } from './utils/target-util';

export interface IInsertRangeMoveDownCommandParams {
    range: IRange;
}

export const InsertRangeMoveDownCommandId = 'sheet.command.insert-range-move-down';
/**
 * The command to insert range.
 */
export const InsertRangeMoveDownCommand: ICommand = {
    type: CommandType.COMMAND,
    id: InsertRangeMoveDownCommandId,

    // eslint-disable-next-line max-lines-per-function
    handler: async (accessor: IAccessor, params?: IInsertRangeMoveDownCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const selectionManagerService = accessor.get(SheetsSelectionsService);
        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const errorService = accessor.get(ErrorService);
        const localeService = accessor.get(LocaleService);

        if (hasOverlappingRanges(selectionManagerService.getCurrentSelections().map(({ range }) => range))) {
            errorService.emit(localeService.t<LocaleKey>('sheets.info.overlappingSelections'));
            return false;
        }

        const target = getSheetCommandTarget(univerInstanceService);
        if (!target) return false;

        const { unitId, subUnitId, worksheet, workbook } = target;

        let range = params?.range;
        if (!range) {
            range = selectionManagerService.getCurrentLastSelection()?.range;
        }
        if (!range) return false;

        const redoMutations: IMutationInfo[] = [];
        const undoMutations: IMutationInfo[] = [];

        const cellMatrix = worksheet.getCellMatrix();
        const dataRange = cellMatrix.getDataRange();
        const moveSlice = cellMatrix.getSlice(dataRange.startRow, dataRange.endRow, range.startColumn, range.endColumn);
        const sliceMaxRow = moveSlice.getDataRange().endRow;
        const insertRowCount = Math.max(sliceMaxRow + (range.endRow - range.startRow + 1) - dataRange.endRow, 0);

        if (insertRowCount > 0) {
            const anchorRow = range.startRow - 1;
            const height = worksheet.getRowManager().getRowHeight(anchorRow);

            const insertRowParams: IInsertRowMutationParams = {
                unitId,
                subUnitId,
                range: {
                    startRow: dataRange.endRow + 1,
                    endRow: dataRange.endRow + insertRowCount,
                    startColumn: dataRange.startColumn,
                    endColumn: dataRange.endColumn,
                },
                rowInfo: new Array(insertRowCount).fill(undefined).map(() => ({
                    h: height,
                    hd: BooleanNumber.FALSE,
                })),
            };

            const intercepted = sheetInterceptorService.onCommandExecute({
                id: InsertRowCommand.id,
                params: { unitId, subUnitId, range: insertRowParams.range, direction: Direction.DOWN },
            });
            redoMutations.push(
                ...(intercepted.preRedos ?? []),
                { id: InsertRowMutation.id, params: insertRowParams },
                ...(intercepted.afterStructureRedos ?? []),
                ...intercepted.redos
            );

            const undoRowInsertionParams: IRemoveRowsMutationParams = InsertRowMutationUndoFactory(
                accessor,
                insertRowParams
            );

            // The enclosing command reverses the undo sequence before storing it.
            undoMutations.push(
                ...intercepted.undos.slice().reverse(),
                ...(intercepted.afterStructureUndos ?? []).slice().reverse(),
                { id: RemoveRowMutation.id, params: undoRowInsertionParams },
                ...(intercepted.preUndos ?? []).slice().reverse()
            );
        }

        // to keep style.
        const cellValue: IObjectMatrixPrimitiveType<ICellData> = {};
        Range.foreach(range, (row, col) => {
            const cell = worksheet.getCell(row, col);
            if (!cell) {
                return;
            }
            if (!cellValue[row]) {
                cellValue[row] = {};
            }
            cellValue[row][col] = { s: cell.s };
        });
        const insertRangeMutationParams: IInsertRangeMutationParams = {
            range,
            subUnitId,
            unitId,
            shiftDimension: Dimension.ROWS,
            cellValue,
        };

        const { redo: insertRangeRedo, undo: insertRangeUndo } = getInsertRangeMutations(
            accessor,
            insertRangeMutationParams
        );

        redoMutations.push(...insertRangeRedo);

        undoMutations.push(...insertRangeUndo);

        const sheetInterceptor = sheetInterceptorService.onCommandExecute({
            id: InsertRangeMoveDownCommand.id,
            params: { range } as IInsertRangeMoveDownCommandParams,
        });
        redoMutations.push(...sheetInterceptor.redos);
        redoMutations.push(followSelectionOperation(range, workbook, worksheet));
        undoMutations.push(...(sheetInterceptor.preUndos ?? []));

        redoMutations.unshift(...(sheetInterceptor.preRedos ?? []));
        undoMutations.unshift(...sheetInterceptor.undos);

        // execute do mutations and add undo mutations to undo stack if completed
        const result = sequenceExecute(redoMutations, commandService);
        if (result.result) {
            const afterInterceptors = sheetInterceptorService.afterCommandExecute({
                id: InsertRangeMoveDownCommand.id,
                params: { range } as IInsertRangeMoveDownCommandParams,
            });
            sequenceExecute(afterInterceptors.redos, commandService);
            undoMutations.push(...afterInterceptors.undos);
            redoMutations.push(...afterInterceptors.redos);

            undoRedoService.pushUndoRedo({
                unitID: unitId,
                undoMutations: undoMutations.reverse(),
                redoMutations,
            });

            return true;
        }

        return false;
    },
    // all subsequent mutations should succeed inorder to make the whole process succeed
    // Promise.all([]).then(() => true),
};
