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

import type { IAccessor, ICommand, IMutationInfo, Nullable } from '@univerjs/core';
import type {
    FormatType,
    IRemoveNumfmtMutationParams,
    ISetCellsNumfmt,
    ISetNumfmtMutationParams,
    ISetRangeValuesMutationParams,
} from '@univerjs/sheets';
import {
    CellValueType,
    CommandType,
    ICommandService,
    ILogService,
    Injector,
    isTextFormat,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectMatrix,
    Quantity,
    sequenceExecute,
} from '@univerjs/core';
import {
    checkCellValueType,
    factoryRemoveNumfmtUndoMutation,
    factorySetNumfmtUndoMutation,
    getSheetCommandTarget,
    INTERCEPTOR_POINT,
    rangeMerge,
    RemoveNumfmtMutation,
    SetNumfmtMutation,
    SetRangeValuesMutation,
    SheetInterceptorService,
    transformCellsToRange,
} from '@univerjs/sheets';
import { isAllowedPatternForScientificNotationNumber, isScientificNotationNumericCell } from '../../utils/scientific-notation';

export interface ISetNumfmtCommandParams {
    unitId?: string;
    subUnitId?: string;
    values: Array<{ pattern?: string; row: number; col: number; type?: FormatType }>;
}

export const SetNumfmtCommand: ICommand<ISetNumfmtCommandParams> = {
    id: 'sheet.command.numfmt.set.numfmt',
    type: CommandType.COMMAND,
    // eslint-disable-next-line max-lines-per-function
    handler: (accessor: IAccessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const undoRedoService = accessor.get(IUndoRedoService);

        const target = getSheetCommandTarget(univerInstanceService, params);
        if (!target) return false;

        const { unitId, subUnitId, worksheet } = target;
        // Because of precision issues with scientific notation values, filter out some format settings for them here.
        const filtered = params.values.filter((value) => {
            const cell = worksheet.getCellRaw(value.row, value.col);
            return !isScientificNotationNumericCell(cell) || isAllowedPatternForScientificNotationNumber(value.pattern);
        });
        if (!filtered.length) return false;
        const interceptor = accessor.get(Injector).get(SheetInterceptorService, Quantity.OPTIONAL);
        const initial = { values: filtered, undos: [], redos: [], hasChanged: undefined };
        const edit = interceptor ? interceptor.fetchThroughInterceptors(INTERCEPTOR_POINT.NUMFMT)(initial, { worksheet }) : initial;
        if (!edit || edit.redos.length !== edit.undos.length) return false;
        const setCells = edit.values.filter((value) => !!value.pattern) as ISetCellsNumfmt;
        const removeCells = edit.values.filter((value) => !value.pattern);
        if (!edit.values.length && !edit.redos.length) return true;

        const setRedos = transformCellsToRange(unitId, subUnitId, setCells);
        const removeRedos: IRemoveNumfmtMutationParams = {
            unitId,
            subUnitId,
            ranges: removeCells.map((cell) => ({
                startColumn: cell.col,
                startRow: cell.row,
                endColumn: cell.col,
                endRow: cell.row,
            })),
        };
        const redos: Array<IMutationInfo<IRemoveNumfmtMutationParams | ISetNumfmtMutationParams | ISetRangeValuesMutationParams>> = [];
        const undos: Array<IMutationInfo<IRemoveNumfmtMutationParams | ISetNumfmtMutationParams | ISetRangeValuesMutationParams>> = [];
        const rollback: Array<typeof undos> = [];
        if (setCells.length) {
            const setCellTypeObj = setCells.reduce((pre, cur) => {
                if (isTextFormat(cur.pattern)) {
                    pre.setValue(cur.row, cur.col, { t: CellValueType.STRING });
                }
                const cell = worksheet.getCellRaw(cur.row, cur.col);
                if (cell) {
                    const type = checkCellValueType(cell.v);
                    if (type !== cell.t) {
                        pre.setValue(cur.row, cur.col, { t: type });
                    }
                }
                return pre;
            }, new ObjectMatrix<{ t: Nullable<CellValueType> }>()).getMatrix();

            const undoSetCellTypeObj = new ObjectMatrix<{ t: Nullable<CellValueType> }>();
            new ObjectMatrix<{ t: Nullable<CellValueType> }>(setCellTypeObj).forValue((row, col) => {
                const cell = worksheet.getCellRaw(row, col);
                if (cell) {
                    undoSetCellTypeObj.setValue(row, col, { t: cell.t });
                } else {
                    undoSetCellTypeObj.setValue(row, col, { t: undefined });
                }
            });
            Object.keys(setRedos.values).forEach((key) => {
                const v = setRedos.values[key];
                v.ranges = rangeMerge(v.ranges);
            });
            redos.push({
                id: SetNumfmtMutation.id,
                params: setRedos,
            });
            const undo = factorySetNumfmtUndoMutation(accessor, setRedos);
            rollback.push(undo);
            undos.push(...undo);
        }

        if (removeCells.length) {
            removeRedos.ranges = rangeMerge(removeRedos.ranges);

            const setCellTypeObj = removeCells.reduce((pre, cur) => {
                const cell = worksheet.getCellRaw(cur.row, cur.col);
                if (cell) {
                    const type = checkCellValueType(cell.v);
                    if (type !== cell.t) {
                        pre.setValue(cur.row, cur.col, { t: type });
                    }
                }
                return pre;
            }, new ObjectMatrix<{ t: Nullable<CellValueType> }>()).getMatrix();

            const undoSetCellTypeObj = new ObjectMatrix<{ t: Nullable<CellValueType> }>();
            new ObjectMatrix<{ t: Nullable<CellValueType> }>(setCellTypeObj).forValue((row, col) => {
                const cell = worksheet.getCellRaw(row, col);
                if (cell) {
                    undoSetCellTypeObj.setValue(row, col, { t: cell.t });
                } else {
                    undoSetCellTypeObj.setValue(row, col, { t: undefined });
                }
            });

            redos.push({
                id: RemoveNumfmtMutation.id,
                params: removeRedos,
            }, {
                id: SetRangeValuesMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    cellValue: setCellTypeObj,
                },
            });
            const undo = factoryRemoveNumfmtUndoMutation(accessor, removeRedos);

            const restoreTypes = {
                id: SetRangeValuesMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    cellValue: undoSetCellTypeObj.getMatrix(),
                },
            };
            rollback.push(undo, [restoreTypes]);
            undos.push(restoreTypes, ...undo);
        }

        // A virtual provider owns cells removed from edit.values. Let it reject the
        // edit before touching native formats, whose inverses may themselves be vetoed.
        const providerFirst = !!edit.hasChanged?.size;
        const redoMutations = providerFirst ? [...edit.redos, ...redos] : [...redos, ...edit.redos];
        const result = sequenceExecute(redoMutations, commandService);
        if (!result.result) {
            if (!edit.redos.length) return false;
            const inverses = edit.undos.map((undo) => [undo]).reverse();
            const groups = providerFirst ? [...inverses, ...rollback] : [...rollback, ...inverses];
            const applied = result.index + (edit.hasChanged?.get(redoMutations[result.index])?.() ? 1 : 0);
            const pendingUndos: IMutationInfo[] = [];
            const pendingRedos: IMutationInfo[] = [];
            for (let i = applied - 1; i >= 0; i--) {
                const redo = redoMutations[i];
                // A native set may split into restoring old formats and clearing new ones.
                for (const inverse of groups[i]) {
                    const restored = sequenceExecute([inverse], commandService);
                    if (restored.result || edit.hasChanged?.get(redo)?.() === false) continue;
                    accessor.get(ILogService).error('[Sheets] Failed to restore number format', inverse.id, restored.error);
                    pendingUndos.push(inverse);
                    if (groups[i].length === 1) {
                        pendingRedos.unshift(redo);
                    } else if (inverse.id === RemoveNumfmtMutation.id) {
                        pendingRedos.unshift(...factoryRemoveNumfmtUndoMutation(accessor, inverse.params as IRemoveNumfmtMutationParams));
                    } else {
                        pendingRedos.unshift(...factorySetNumfmtUndoMutation(accessor, inverse.params as ISetNumfmtMutationParams));
                    }
                }
            }
            if (pendingUndos.length) {
                undoRedoService.pushUndoRedo({ unitID: unitId, undoMutations: pendingUndos, redoMutations: pendingRedos });
            }
            return false;
        }
        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: providerFirst ? [...undos, ...edit.undos] : [...edit.undos, ...undos],
            redoMutations,
        });
        return true;
    },
};
