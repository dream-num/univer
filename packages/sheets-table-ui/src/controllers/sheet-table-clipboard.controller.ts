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
import type { ISheetDiscreteRangeLocation } from '@univerjs/sheets-ui';
import { Disposable, ICommandService, Inject, Injector, isNullCell, IUniverInstanceService } from '@univerjs/core';
import { getSheetCommandTarget } from '@univerjs/sheets';
import {
    ExpandSheetTableOnPasteCommand,
    getPlaceholderRowCalculatedColumnFill,
    TableManager,
} from '@univerjs/sheets-table';
import { COPY_TYPE, ISheetClipboardService, PREDEFINED_HOOK_NAME_PASTE } from '@univerjs/sheets-ui';

function isNonValuePasteType(pasteType?: string): boolean {
    return pasteType === PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_FORMAT
        || pasteType === PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_COL_WIDTH;
}

export class SheetTableClipboardController extends Disposable {
    constructor(
        @ISheetClipboardService clipboard: ISheetClipboardService,
        @ICommandService commands: ICommandService,
        @Inject(TableManager) tableManager: TableManager,
        @IUniverInstanceService instances: IUniverInstanceService,
        @Inject(Injector) injector: Injector
    ) {
        super();
        const collectPlaceholderFills = (
            pasteTo: ISheetDiscreteRangeLocation,
            resolveRowWrites: (
                row: number,
                startColumn: number,
                endColumn: number
            ) => { writtenColumns: Set<number>; hasNonEmptyWrite: boolean } | undefined
        ): { redos: IMutationInfo[]; undos: IMutationInfo[] } => {
            const empty = { redos: [] as IMutationInfo[], undos: [] as IMutationInfo[] };
            const target = getSheetCommandTarget(instances, { unitId: pasteTo.unitId, subUnitId: pasteTo.subUnitId });
            if (!target) return empty;
            const tables = tableManager.getTablesBySubunitId(pasteTo.unitId, pasteTo.subUnitId);
            if (!tables.length) return empty;

            const redos: IMutationInfo[] = [];
            const undos: IMutationInfo[] = [];
            for (const table of tables) {
                const body = table.getValidDataRange();
                if (!body || body.startRow !== body.endRow) continue;
                const writes = resolveRowWrites(body.startRow, body.startColumn, body.endColumn);
                if (!writes) continue;
                const fill = getPlaceholderRowCalculatedColumnFill(
                    injector,
                    table,
                    pasteTo.unitId,
                    pasteTo.subUnitId,
                    writes.writtenColumns,
                    writes.hasNonEmptyWrite,
                    target.worksheet
                );
                if (fill) {
                    redos.push(...fill.redos);
                    undos.push(...fill.undos);
                }
            }
            return { redos, undos };
        };

        this.disposeWithMe(clipboard.addClipboardHook({
            id: ExpandSheetTableOnPasteCommand.id,
            onPastePlainText: (pasteTo, text, payload) => {
                if (isNonValuePasteType(payload.pasteType) || !text) {
                    return { redos: [], undos: [] };
                }
                // SheetClipboardController._onPastePlainText writes exclusively to the top-left anchor cell.
                const anchorRow = pasteTo.range.rows[0];
                const anchorCol = pasteTo.range.cols[0];
                if (anchorRow === undefined || anchorCol === undefined) {
                    return { redos: [], undos: [] };
                }
                return collectPlaceholderFills(pasteTo, (row, startColumn, endColumn) => {
                    if (anchorRow !== row || anchorCol < startColumn || anchorCol > endColumn) {
                        return undefined;
                    }
                    return { writtenColumns: new Set([anchorCol]), hasNonEmptyWrite: true };
                });
            },
            onPasteCells: (_pasteFrom, pasteTo, data, payload) => {
                if (isNonValuePasteType(payload.pasteType)) {
                    return { redos: [], undos: [] };
                }
                const dataRange = data.getDataRange();
                const srcRowCount = dataRange.endRow - dataRange.startRow + 1;
                const srcColCount = dataRange.endColumn - dataRange.startColumn + 1;
                if (srcRowCount <= 0 || srcColCount <= 0) {
                    return { redos: [], undos: [] };
                }
                const isCut = payload.copyType === COPY_TYPE.CUT;
                return collectPlaceholderFills(pasteTo, (row, startColumn, endColumn) => {
                    const rowIndex = pasteTo.range.rows.indexOf(row);
                    if (rowIndex === -1 || (isCut && rowIndex >= srcRowCount)) return undefined;
                    const srcRow = dataRange.startRow + (rowIndex % srcRowCount);
                    const writtenColumns = new Set<number>();
                    let hasNonEmptyWrite = false;
                    pasteTo.range.cols.forEach((absCol, colIndex) => {
                        if (absCol < startColumn || absCol > endColumn) return;
                        if (isCut && colIndex >= srcColCount) return;
                        const cell = data.getValue(srcRow, dataRange.startColumn + (colIndex % srcColCount));
                        if (!isNullCell(cell)) {
                            writtenColumns.add(absCol);
                            hasNonEmptyWrite = true;
                        }
                    });
                    return { writtenColumns, hasNonEmptyWrite };
                });
            },
            onAfterPaste: (success, paste) => {
                if (success && paste) {
                    commands.syncExecuteCommand(ExpandSheetTableOnPasteCommand.id, paste);
                }
            },
        }));
    }
}
