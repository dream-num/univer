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
    IInsertColMutationParams,
    IInsertRangeMutationParams,
} from '../../basics/interfaces/mutation-interface';
import type { LocaleKey } from '../../locale/types';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { INTERCEPTOR_POINT } from '../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { InsertColMutation, InsertColMutationUndoFactory } from '../mutations/insert-row-col.mutation';
import { RemoveColMutation } from '../mutations/remove-row-col.mutation';
import { buildInsertRangeMutations, getInsertRangeLastOccupiedIndex } from '../utils/handle-range.mutation';
import { hasOverlappingRanges } from '../utils/selection-command-util';
import { followSelectionOperation } from './utils/selection-utils';
import { getSheetCommandTarget } from './utils/target-util';

export interface IInsertRangeMoveRightCommandParams {
    range: IRange;
}
export const InsertRangeMoveRightCommandId = 'sheet.command.insert-range-move-right';
/**
 * The command to insert range.
 */
export const InsertRangeMoveRightCommand: ICommand = {
    type: CommandType.COMMAND,
    id: InsertRangeMoveRightCommandId,

    // eslint-disable-next-line max-lines-per-function
    handler: async (accessor: IAccessor, params?: IInsertRangeMoveRightCommandParams) => {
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

        const { workbook, worksheet, unitId, subUnitId } = target;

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
            if (!cell || !cell.s) {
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
            shiftDimension: Dimension.COLUMNS,
            cellValue,
        };

        const columnCount = worksheet.getColumnCount();
        const shift = range.endColumn - range.startColumn + 1;
        const shiftBand = { ...range, endColumn: columnCount - 1 };
        let lastOccupiedColumn = getInsertRangeLastOccupiedIndex(worksheet, range, Dimension.COLUMNS);
        // The outer merge interceptor moves only merges entirely inside the shift band.
        for (const merge of worksheet.getMergeData()) {
            if (Rectangle.contains(shiftBand, merge)) {
                lastOccupiedColumn = Math.max(lastOccupiedColumn, merge.endColumn);
            }
        }
        const getLastOccupiedColumn = sheetInterceptorService.fetchThroughInterceptors(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED);
        lastOccupiedColumn = Math.min(
            getLastOccupiedColumn(lastOccupiedColumn, { worksheet, range, shiftDimension: Dimension.COLUMNS }) ?? lastOccupiedColumn,
            columnCount - 1
        );
        const lastDestination = lastOccupiedColumn >= 0 ? lastOccupiedColumn + shift : -1;
        const insertCount = Math.max(lastDestination - columnCount + 1, 0);
        let removeEdgeColsMutation: IMutationInfo | null = null;
        if (insertCount > 0) {
            const width = worksheet.getColumnWidth(range.startColumn - 1);
            const insertParams: IInsertColMutationParams = {
                unitId,
                subUnitId,
                range: {
                    startRow: 0,
                    endRow: worksheet.getRowCount() - 1,
                    startColumn: columnCount,
                    endColumn: columnCount + insertCount - 1,
                },
                colInfo: Array.from({ length: insertCount }, () => ({ w: width, hd: BooleanNumber.FALSE })),
            };
            // Appending preserves existing coordinates. The outer command handles the cell shift interceptors.
            redoMutations.push({ id: InsertColMutation.id, params: insertParams });
            removeEdgeColsMutation = { id: RemoveColMutation.id, params: InsertColMutationUndoFactory(accessor, insertParams) };
        }

        const { redo: insertRangeRedo, undo: insertRangeUndo } = buildInsertRangeMutations(
            accessor,
            insertRangeMutationParams,
            { maxColumn: columnCount + insertCount - 1 }
        );

        redoMutations.push(...insertRangeRedo);
        undoMutations.push(...insertRangeUndo);

        const sheetInterceptor = sheetInterceptorService.onCommandExecute({
            id: InsertRangeMoveRightCommand.id,
            params: { range } as IInsertRangeMoveRightCommandParams,
        });
        redoMutations.push(...sheetInterceptor.redos);
        redoMutations.push(followSelectionOperation(range, workbook, worksheet));
        undoMutations.push(...(sheetInterceptor.preUndos ?? []));

        redoMutations.unshift(...(sheetInterceptor.preRedos ?? []));
        undoMutations.unshift(...sheetInterceptor.undos);
        if (removeEdgeColsMutation) {
            // Undo reverses this list, so unshifting last removes appended edge columns after shifted items return.
            undoMutations.unshift(removeEdgeColsMutation);
        }

        // execute do mutations and add undo mutations to undo stack if completed
        const result = sequenceExecute(redoMutations, commandService);
        if (result.result) {
            const afterInterceptors = sheetInterceptorService.afterCommandExecute({
                id: InsertRangeMoveRightCommand.id,
                params: { range } as IInsertRangeMoveRightCommandParams,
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
    // all subsequent mutations should succeed in order to make the whole process succeed
    // Promise.all([]).then(() => true),
};
