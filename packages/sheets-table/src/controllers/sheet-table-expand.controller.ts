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

import type { IMutationInfo } from '@univerjs/core';
import type { IAutoFillLocation, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    CustomCommandExecutionError,
    Disposable,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    Rectangle,
} from '@univerjs/core';
import {
    AUTO_FILL_APPLY_TYPE,
    getSheetCommandTarget,
    IAutoFillService,
    SetRangeValuesCommand,
    SetRangeValuesMutation,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { catchError, EMPTY, filter, from, merge, mergeMap, takeUntil, tap } from 'rxjs';
import {
    ExpandSheetTableOnPasteCommand,
    prepareTableFill,
} from '../commands/commands/expand-sheet-table-on-paste.command';
import { ExpandSheetTableCommand, getAdjacentTable, hasContent } from '../commands/commands/expand-sheet-table.command';
import { getPlaceholderRowCalculatedColumnFill, isEmptyPlaceholderRow } from '../commands/utils/calculated-column';
import { TableManager } from '../models/table-manager';

export class SheetTableExpandController extends Disposable {
    constructor(
        @Inject(SheetInterceptorService) interceptors: SheetInterceptorService,
        @Inject(TableManager) tables: TableManager,
        @IUniverInstanceService instances: IUniverInstanceService,
        @IUndoRedoService history: IUndoRedoService,
        @ICommandService commands: ICommandService,
        @Inject(Injector) injector: Injector,
        @Inject(ILogService) private readonly _logService: ILogService
    ) {
        super();
        this.disposeWithMe(commands.registerCommand(ExpandSheetTableOnPasteCommand));
        if (injector.has(IAutoFillService)) this._registerFill(injector, tables);
        this._registerPlaceholderCalculatedColumnFill(interceptors, tables, instances, commands, injector);
        this.disposeWithMe(interceptors.cellEditValidation$.pipe(
            mergeMap((edit) => {
                const table = getAdjacentTable(tables, edit);
                if (!table) {
                    return EMPTY;
                }
                const { unitId, subUnitId, workbook, worksheet, row, col, redoUndoId, validation } = edit;
                const item = history.pitchTopUndoElement();
                if (item?.id !== redoUndoId || item.unitID !== unitId) {
                    return EMPTY;
                }
                const tableId = table.getId();
                const range = table.getRange();
                const stale = merge(
                    history.undoRedoStatus$.pipe(filter(() => history.pitchTopUndoElement() !== item)),
                    instances.focused$.pipe(filter((id) => id !== unitId)),
                    instances.unitDisposed$.pipe(filter((unit) => unit === workbook)),
                    workbook.activeSheet$.pipe(filter((sheet) => sheet !== worksheet)),
                    tables.tableDelete$.pipe(filter((event) => event.unitId === unitId && event.tableId === tableId)),
                    tables.tableRangeChanged$.pipe(filter((event) => event.unitId === unitId && event.tableId === tableId))
                );
                return from(validation).pipe(
                    takeUntil(stale),
                    filter((accepted) => accepted && history.pitchTopUndoElement() === item
                        && instances.getFocusedUnit() === workbook && workbook.getActiveSheet() === worksheet
                        && tables.getTableById(unitId, tableId) === table),
                    tap(() => commands.syncExecuteCommand(ExpandSheetTableCommand.id, {
                        unitId,
                        subUnitId,
                        row,
                        col,
                        tableId,
                        range,
                        redoUndoId,
                    })),
                    // A failed expansion must neither reject the input nor terminate future edit handling.
                    catchError((error) => {
                        this._logService.error(ExpandSheetTableCommand.id, error);
                        return EMPTY;
                    })
                );
            })
        ).subscribe());
    }

    private _registerPlaceholderCalculatedColumnFill(
        interceptors: SheetInterceptorService,
        tables: TableManager,
        instances: IUniverInstanceService,
        commands: ICommandService,
        injector: Injector
    ) {
        // SetRangeValuesCommand applies SetRangeValuesMutation before invoking onCommandExecute with
        // the exact same params object reference, so key pre-edit empty placeholder state by params.
        const emptyBeforeWrite = new WeakMap<ISetRangeValuesMutationParams, Set<string>>();

        this.disposeWithMe(commands.beforeCommandExecuted((commandInfo, options) => {
            if (commandInfo.id !== SetRangeValuesMutation.id || options?.fromCollab || options?.fromChangeset || options?.onlyLocal) {
                return;
            }
            const params = commandInfo.params as ISetRangeValuesMutationParams | undefined;
            if (!params?.cellValue) return;
            const target = getSheetCommandTarget(instances, params);
            if (!target) return;
            const sheetTables = tables.getTablesBySubunitId(target.unitId, target.subUnitId);
            if (!sheetTables.length) return;

            let matched: Set<string> | undefined;
            for (const table of sheetTables) {
                const body = table.getValidDataRange();
                if (!body || body.startRow !== body.endRow) continue;
                const rowPatch = params.cellValue[body.startRow];
                if (!rowPatch) continue;
                const hasFormulaColumn = table.getTableInfo().columns.some((col) => Boolean(col.formula?.trim()));
                if (!hasFormulaColumn) continue;
                if (isEmptyPlaceholderRow(target.worksheet, body.startRow, body)) {
                    matched ??= new Set();
                    matched.add(table.getId());
                }
            }
            if (matched) {
                emptyBeforeWrite.set(params, matched);
            }
        }));

        this.disposeWithMe(interceptors.interceptCommand({
            getMutations: (commandInfo) => {
                const empty = { redos: [] as IMutationInfo[], undos: [] as IMutationInfo[] };
                if (commandInfo.id !== SetRangeValuesCommand.id) return empty;
                const params = commandInfo.params as ISetRangeValuesMutationParams | undefined;
                if (!params?.cellValue) return empty;
                const emptyTableIds = emptyBeforeWrite.get(params);
                if (!emptyTableIds) return empty;
                emptyBeforeWrite.delete(params);

                const redos: IMutationInfo[] = [];
                const undos: IMutationInfo[] = [];
                for (const tableId of emptyTableIds) {
                    const table = tables.getTableById(params.unitId, tableId);
                    const body = table?.getValidDataRange();
                    if (!table || !body || body.startRow !== body.endRow) continue;
                    const rowPatch = params.cellValue[body.startRow];
                    if (!rowPatch) continue;

                    const writtenColumns = new Set<number>();
                    let hasNonEmptyWrite = false;
                    for (const [colKey, cell] of Object.entries(rowPatch)) {
                        const col = Number(colKey);
                        if (col < body.startColumn || col > body.endColumn) continue;
                        if (hasContent(cell)) {
                            writtenColumns.add(col);
                            hasNonEmptyWrite = true;
                        }
                    }
                    const fill = getPlaceholderRowCalculatedColumnFill(
                        injector,
                        table,
                        params.unitId,
                        params.subUnitId,
                        writtenColumns,
                        hasNonEmptyWrite
                    );
                    if (fill) {
                        redos.push(...fill.redos);
                        undos.push(...fill.undos);
                    }
                }
                return { redos, undos };
            },
        }));
    }

    private _registerFill(injector: Injector, tables: TableManager) {
        // The default hook prepares the final values before append hooks contribute their mutations.
        const plans = new WeakMap<IAutoFillLocation, ReturnType<typeof prepareTableFill>>();
        this.disposeWithMe(injector.get(IAutoFillService).addHook({
            id: ExpandSheetTableCommand.id,
            getDoubleClickEndRow: (unitId, subUnitId, source) => {
                for (const table of tables.getTablesBySubunitId(unitId, subUnitId)) {
                    const data = table.getValidDataRange();
                    if (data && Rectangle.contains(data, source)) return data.endRow;
                }
            },
            onBeforeSubmit: (location, direction, applyType, cells) => {
                if (applyType === AUTO_FILL_APPLY_TYPE.ONLY_FORMAT) return;
                try {
                    plans.set(location, prepareTableFill(injector, location, direction, cells));
                } catch (error) {
                    // The requested fill already passed validation. A rejected inherited formula cancels only expansion.
                    if (error instanceof CustomCommandExecutionError) return;
                    this._logService.error(error);
                }
            },
            onFillData: (location) => plans.get(location) ?? { redos: [], undos: [] },
        }));
    }
}
