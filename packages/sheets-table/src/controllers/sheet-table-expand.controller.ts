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

import type { IAutoFillLocation } from '@univerjs/sheets';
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
    trackRecovery,
} from '@univerjs/core';
import { AUTO_FILL_APPLY_TYPE, IAutoFillService, SheetInterceptorService } from '@univerjs/sheets';
import { catchError, EMPTY, filter, from, merge, mergeMap, takeUntil, tap } from 'rxjs';
import {
    ExpandSheetTableOnPasteCommand,
    prepareTableFill,
} from '../commands/commands/expand-sheet-table-on-paste.command';
import { ExpandSheetTableCommand, getAdjacentTable } from '../commands/commands/expand-sheet-table.command';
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
                    catchError(() => {
                        trackRecovery({ operation: 'SheetTable.expand', outcome: 'failed' }, this._logService.diagnostics);
                        return EMPTY;
                    })
                );
            })
        ).subscribe());
    }

    private _registerFill(injector: Injector, tables: TableManager) {
        // The default hook prepares the final values before append hooks contribute their mutations.
        const plans = new WeakMap<IAutoFillLocation, ReturnType<typeof prepareTableFill>>();
        this.disposeWithMe(injector.get(IAutoFillService).addHook({
            id: ExpandSheetTableCommand.id,
            getDoubleClickEndRow: (unitId, subUnitId, source) => {
                for (const table of tables.getTablesBySubunitId(unitId, subUnitId)) {
                    const data = table.getTableFilterRange();
                    if (Rectangle.contains(data, source)) return data.endRow;
                }
            },
            onBeforeSubmit: (location, direction, applyType, cells) => {
                if (applyType === AUTO_FILL_APPLY_TYPE.ONLY_FORMAT) return;
                try {
                    plans.set(location, prepareTableFill(injector, location, direction, cells));
                } catch (error) {
                    // The requested fill already passed validation. A rejected inherited formula cancels only expansion.
                    if (error instanceof CustomCommandExecutionError) return;
                    trackRecovery({ operation: 'SheetTable.expand', outcome: 'failed' }, this._logService.diagnostics);
                }
            },
            onFillData: (location) => plans.get(location) ?? { redos: [], undos: [] },
        }));
    }
}
