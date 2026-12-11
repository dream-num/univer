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
    ErrorService,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    Range,
    Rectangle,
    sequenceExecute,
} from '@univerjs/core';
import type {
    IInsertRangeMutationParams,
    IInsertRowMutationParams,
} from '../../basics/interfaces/mutation-interface';
import type { LocaleKey } from '../../locale/types';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { INTERCEPTOR_POINT } from '../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertRowMutation, InsertRowMutationUndoFactory } from '../mutations/insert-row-col.mutation';
import { RemoveRowMutation } from '../mutations/remove-row-col.mutation';
import { buildInsertRangeMutations, getInsertRangeLastOccupiedIndex } from '../utils/handle-range.mutation';
import { hasOverlappingRanges } from '../utils/selection-command-util';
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

        const rowCount = worksheet.getRowCount();
        const shift = range.endRow - range.startRow + 1;
        const shiftBand = { ...range, endRow: rowCount - 1 };
        let lastOccupiedRow = getInsertRangeLastOccupiedIndex(worksheet, range, Dimension.ROWS);
        // The outer merge interceptor moves only merges entirely inside the shift band.
        for (const merge of worksheet.getMergeData()) {
            if (Rectangle.contains(shiftBand, merge)) {
                lastOccupiedRow = Math.max(lastOccupiedRow, merge.endRow);
            }
        }
        const getLastOccupiedRow = sheetInterceptorService.fetchThroughInterceptors(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED);
        lastOccupiedRow = Math.min(
            getLastOccupiedRow(lastOccupiedRow, { worksheet, range, shiftDimension: Dimension.ROWS }) ?? lastOccupiedRow,
            rowCount - 1
        );
        const lastDestination = lastOccupiedRow >= 0 ? lastOccupiedRow + shift : -1;
        const insertCount = Math.max(lastDestination - rowCount + 1, 0);
        let removeEdgeRowsMutation: IMutationInfo | null = null;
        if (insertCount > 0) {
            const height = worksheet.getRowManager().getRowHeight(range.startRow - 1);
            const insertParams: IInsertRowMutationParams = {
                unitId,
                subUnitId,
                range: {
                    startRow: rowCount,
                    endRow: rowCount + insertCount - 1,
                    startColumn: 0,
                    endColumn: worksheet.getColumnCount() - 1,
                },
                rowInfo: Array.from({ length: insertCount }, () => ({ h: height, hd: BooleanNumber.FALSE })),
            };
            // Appending preserves existing coordinates. The outer command handles the cell shift interceptors.
            redoMutations.push({ id: InsertRowMutation.id, params: insertParams });
            removeEdgeRowsMutation = { id: RemoveRowMutation.id, params: InsertRowMutationUndoFactory(accessor, insertParams) };
        }

        const { redo: insertRangeRedo, undo: insertRangeUndo } = buildInsertRangeMutations(
            accessor,
            insertRangeMutationParams,
            { maxRow: rowCount + insertCount - 1 }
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
        if (removeEdgeRowsMutation) {
            // Undo reverses this list, so unshifting last removes appended edge rows after shifted items return.
            undoMutations.unshift(removeEdgeRowsMutation);
        }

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
