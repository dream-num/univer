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

import {
    Disposable,
    ICommandService,
    ILogService,
    Inject,
    IUndoRedoService,
    IUniverInstanceService,
} from '@univerjs/core';
import { SheetInterceptorService } from '@univerjs/sheets';
import { catchError, EMPTY, filter, from, merge, mergeMap, takeUntil, tap } from 'rxjs';
import { ExpandSheetTableCommand, getAdjacentTable } from '../commands/commands/expand-sheet-table.command';
import { TableManager } from '../models/table-manager';

export class SheetTableExpandController extends Disposable {
    constructor(
        @Inject(SheetInterceptorService) interceptors: SheetInterceptorService,
        @Inject(TableManager) tables: TableManager,
        @IUniverInstanceService instances: IUniverInstanceService,
        @IUndoRedoService history: IUndoRedoService,
        @ICommandService commands: ICommandService,
        @ILogService log: ILogService
    ) {
        super();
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
                        log.error(ExpandSheetTableCommand.id, error);
                        return EMPTY;
                    })
                );
            })
        ).subscribe());
    }
}
