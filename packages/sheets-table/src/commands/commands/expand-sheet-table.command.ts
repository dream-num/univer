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

import type { IAccessor, ICellData, ICommand, IMutationInfo, IRange, Nullable, Worksheet } from '@univerjs/core';
import type { ISetRangeValuesMutationParams, ISheetLocationBase } from '@univerjs/sheets';
import {
    CellValueType,
    CommandType,
    ICommandService,
    ILogService,
    Injector,
    isFormulaId,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    ObjectMatrix,
    Rectangle,
    sequenceExecute,
    Tools,
} from '@univerjs/core';
import { FormulaDataModel, getTableColumnIndex } from '@univerjs/engine-formula';
import {
    checkRangesEditablePermission,
    getCellValue,
    getSheetCommandTarget,
    IExclusiveRangeService,
    SetRangeValuesMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';
import type { LocaleKey } from '../../locale/types';
import type { Table } from '../../models/table';
import type { ITableSetConfig } from '../../types/type';
import { TableManager } from '../../models/table-manager';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { convertCellDataToString, getStringFromDataStream } from '../../util';
import { SetSheetTableMutation } from '../mutations/set-sheet-table.mutation';
import { getRowInheritanceMutations } from '../utils/table-row-inheritance';

interface IExpandSheetTableParams extends ISheetLocationBase {
    tableId: string;
    range: IRange;
    redoUndoId: string;
}

/** Associates a single native cell write with the column that owns it during collaboration. */
export interface ITableHeaderValueParams extends ISetRangeValuesMutationParams {
    tableHeader: {
        tableId: string;
        columnId: string;
        editId: string;
        before: Pick<ICellData, 'v' | 't' | 'p'>;
    };
}

export function getAdjacentTable(manager: TableManager, location: ISheetLocationBase) {
    const { unitId, subUnitId, row, col } = location;
    let candidate: Table | undefined;
    for (const table of manager.getTablesBySubunitId(unitId, subUnitId)) {
        const { startRow, endRow, startColumn, endColumn } = table.getRange();
        const below = row === endRow + 1 && col >= startColumn && col <= endColumn && !table.isShowFooter();
        const right = col === endColumn + 1 && row >= startRow && row <= endRow;
        if (below || right) {
            if (candidate) {
                // Both possible additions would claim the edited cell.
                return;
            }
            candidate = table;
        }
    }
    return candidate;
}

function hasContent(cell: Nullable<ICellData>) {
    return !!cell && (!!cell.f || isFormulaId(cell.si) || (cell.v != null && cell.v !== '')
        || !!(cell.p && getStringFromDataStream(cell.p)));
}

function sameContent(a: ICellData, b: Nullable<ICellData>) {
    if (!b) {
        return false;
    }
    if (a.f || b.f || isFormulaId(a.si) || isFormulaId(b.si)) {
        // Recalculation can change the cached value without replacing the input.
        return (a.f ?? null) === (b.f ?? null) && (a.si ?? null) === (b.si ?? null);
    }
    return (a.v ?? null) === (b.v ?? null) && a.p?.body?.dataStream === b.p?.body?.dataStream;
}

function getCurrentEdit(accessor: IAccessor, params: IExpandSheetTableParams, cell: ICellData) {
    const { unitId, subUnitId, row, col, redoUndoId } = params;
    const history = accessor.get(IUndoRedoService).pitchTopUndoElement();
    if (!redoUndoId || history?.id !== redoUndoId || history.unitID !== unitId || !hasContent(cell)) {
        return;
    }
    const read = (mutation: IMutationInfo) => {
        const data = mutation?.params as ISetRangeValuesMutationParams;
        if (mutation?.id === SetRangeValuesMutation.id && data.unitId === unitId && data.subUnitId === subUnitId) {
            return data.cellValue?.[row]?.[col];
        }
    };
    const written = read(history.redoMutations[0]);
    if (!written || !hasContent(written) || sameContent(cell, read(history.undoMutations[0]))) {
        return;
    }
    // The editor supplies text or a boolean. The mutation stores the inferred numeric/boolean value.
    return sameContent(cell, { ...written, v: getCellValue(cell.t, written) }) ? written : undefined;
}

function canExtend(accessor: IAccessor, sheet: Worksheet, params: IExpandSheetTableParams, strip: IRange) {
    const { unitId, subUnitId, row, col } = params;
    const { startRow, endRow, startColumn, endColumn } = strip;
    if (startRow < 0 || startColumn < 0 || endRow >= sheet.getRowCount() || endColumn >= sheet.getColumnCount()
        || sheet.getMergedCellRange(startRow, startColumn, endRow, endColumn).length
        || !checkRangesEditablePermission(accessor, unitId, subUnitId, [params.range, strip])) {
        return false;
    }

    const selection = { range: { ...strip, unitId, sheetId: subUnitId }, primary: null };
    if (accessor.get(IExclusiveRangeService).getInterestGroupId([selection]).length) {
        return false;
    }

    for (let r = startRow; r <= endRow; r++) {
        for (let c = startColumn; c <= endColumn; c++) {
            const cell = sheet.getCellRaw(r, c);
            if (cell?.ref || ((r !== row || c !== col) && hasContent(cell))) {
                return false;
            }
        }
    }
    const injector = accessor.get(Injector);
    const spills = injector.has(FormulaDataModel) && injector.get(FormulaDataModel).getArrayFormulaRange()[unitId]?.[subUnitId];
    if (spills) {
        let overlap = false;
        new ObjectMatrix(spills).forValue((_row, _col, range) => {
            overlap = !!range && Rectangle.intersects(range, strip);
            return !overlap;
        });
        if (overlap) {
            return false;
        }
    }
    return true;
}

function getColumnTitle(table: Table, title: string, prefix: string) {
    const names = new Map<string, number>();
    for (let i = 0; i < table.getColumnsCount(); i++) {
        names.set(table.getColumnNameByIndex(i), i);
    }
    let suffix = 1;
    let name = title || `${prefix}${suffix}`;
    while (getTableColumnIndex(name, names) !== -1) {
        name = `${title || prefix}${++suffix}`;
    }
    return name;
}

function prepareHeader(sheet: Worksheet, params: IExpandSheetTableParams, columnId: string, title: string) {
    const { unitId, subUnitId, tableId, redoUndoId, range: { startRow }, col } = params;
    const cell = sheet.getCellRaw(startRow, col);
    // Only the content belongs to this edit. Keep cell formatting and other metadata independent.
    const before = { v: cell?.v ?? null, t: cell?.t ?? null, p: Tools.deepClone(cell?.p ?? null) };
    const after = { v: title, t: CellValueType.STRING, p: null };
    const write = (value: ICellData, previous: ICellData): IMutationInfo<ITableHeaderValueParams> => ({
        id: SetRangeValuesMutation.id,
        params: {
            unitId,
            subUnitId,
            cellValue: { [startRow]: { [col]: value } },
            tableHeader: { tableId, columnId, editId: redoUndoId, before: previous },
        },
    });
    return { redo: write(after, before), undo: write(before, after) };
}

function prepareExpansion(accessor: IAccessor, table: Table, params: IExpandSheetTableParams, cell: ICellData, sheet: Worksheet) {
    const { row, col, range } = params;
    const redo: ITableSetConfig = {};
    const undo: ITableSetConfig = {};
    let header: ReturnType<typeof prepareHeader> | undefined;
    let explicitHeader = false;
    if (row > range.endRow) {
        const tail = { rowColType: IRowColTypeEnum.Row, index: row, count: 1 };
        redo.rowColOperation = { ...tail, operationType: IRangeOperationTypeEnum.Insert };
        undo.rowColOperation = { ...tail, operationType: IRangeOperationTypeEnum.Delete };
    } else {
        explicitHeader = table.isShowHeader() && row === range.startRow;
        const title = explicitHeader ? convertCellDataToString(cell) : '';
        if (explicitHeader && (cell.f || isFormulaId(cell.si) || !title.trim())) {
            return;
        }
        const prefix = accessor.get(LocaleService).t<LocaleKey>('sheets-table.columnPrefix');
        const [column] = accessor.get(TableManager).createInsertedColumns(table, 1);
        column.displayName = getColumnTitle(table, title, prefix);
        if (table.isShowHeader() && title !== column.displayName) {
            header = prepareHeader(sheet, params, column.id, column.displayName);
        }
        const tail = { rowColType: IRowColTypeEnum.Col, index: col, count: 1 };
        redo.rowColOperation = { ...tail, operationType: IRangeOperationTypeEnum.Insert, columnsJson: [column] };
        undo.rowColOperation = { ...tail, operationType: IRangeOperationTypeEnum.Delete, columnsJson: [column] };
    }
    return { redo, undo, header, explicitHeader };
}

function getRowExtensions(accessor: IAccessor, commandId: string, params: IExpandSheetTableParams, sourceRange: IRange, targetRange: IRange) {
    const { unitId, subUnitId } = params;
    const { redos, undos, preRedos, preUndos } = accessor.get(SheetInterceptorService).onCommandExecute({
        id: commandId,
        params,
        rangeInheritance: { unitId, subUnitId, sourceRange, targetRange },
    });
    // Extensions run inside the expanded range, with one undo group for all their writes.
    if (preRedos?.length || preUndos?.length || (redos.length === 0) !== (undos.length === 0)) return;
    const commands = accessor.get(ICommandService);
    const missing = [...redos, ...undos].find(({ id }) => !commands.hasCommand(id));
    if (missing) {
        accessor.get(ILogService).error(commandId, missing.id);
        return;
    }
    return { redos, undos };
}

export const ExpandSheetTableCommand: ICommand<IExpandSheetTableParams> = {
    id: 'sheet.command.expand-table-on-edit',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }
        const { unitId, subUnitId, row, col, range, tableId } = params;
        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), params);
        const table = getAdjacentTable(accessor.get(TableManager), params);
        if (!target || !table || table.getId() !== tableId || !Rectangle.equals(range, table.getRange())) {
            return false;
        }
        const cell = target.worksheet.getCellRaw(row, col);
        const strip = row > range.endRow
            ? { ...range, startRow: row, endRow: row }
            : { ...range, startColumn: col, endColumn: col };
        const written = cell && getCurrentEdit(accessor, params, cell);
        if (!cell || !written || !canExtend(accessor, target.worksheet, params, strip)) {
            return false;
        }
        const plan = prepareExpansion(accessor, table, params, cell, target.worksheet);
        if (!plan) {
            return false;
        }
        const commands = accessor.get(ICommandService);
        const mutation = (config: ITableSetConfig) => ({
            id: SetSheetTableMutation.id,
            params: {
                unitId,
                subUnitId,
                tableId,
                config,
                expansion: { base: { ...range }, editId: params.redoUndoId, explicitHeader: plan.explicitHeader },
            },
        });
        const undo = mutation(plan.undo);
        const redos: IMutationInfo[] = [mutation(plan.redo)];
        const undos: IMutationInfo[] = [undo];
        if (row > range.endRow) {
            const extensions = getRowExtensions(accessor, ExpandSheetTableCommand.id, params, table.getTableFilterRange(), strip);
            if (!extensions) return false;
            const tableRow = { tableId, editId: params.redoUndoId };
            const inherited = getRowInheritanceMutations(accessor, table, target.worksheet, params, written, tableRow);
            redos.push(...inherited.redos, ...extensions.redos.map((step) => ({
                ...step,
                params: { ...step.params, tableRow },
            })));
            undos.unshift(...extensions.undos, ...inherited.undos);
        }
        const { result, index, error } = sequenceExecute(redos, commands);
        if (!result) {
            accessor.get(ILogService).error(ExpandSheetTableCommand.id, redos[index].id, error);
            return false;
        }
        const { header } = plan;
        if (header) {
            let applied = false;
            try {
                applied = commands.syncExecuteCommand(header.redo.id, header.redo.params);
            } finally {
                if (!applied && !commands.syncExecuteCommand(undo.id, undo.params)) {
                    accessor.get(ILogService).error(ExpandSheetTableCommand.id, undo.id);
                }
            }
            if (!applied) {
                return false;
            }
            // Header OT expects the column before its cell in both directions.
            redos.push(header.redo);
            undos.push(header.undo);
        }
        accessor.get(IUndoRedoService).pushUndoRedo({ unitID: unitId, redoMutations: redos, undoMutations: undos });
        return true;
    },
};
