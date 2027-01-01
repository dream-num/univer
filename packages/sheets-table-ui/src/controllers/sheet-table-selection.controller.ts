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

import type { IRange } from '@univerjs/core';
import { cellToRange, Direction, Disposable, Inject, IUniverInstanceService, Rectangle } from '@univerjs/core';
import { getPrimaryForRange, getSheetCommandTarget, SetSelectionsOperation, SheetInterceptorService } from '@univerjs/sheets';
import { SheetsTableController, SheetTableInsertRowAtCommand } from '@univerjs/sheets-table';
import { SelectAllCommand, TAB_NAVIGATION } from '@univerjs/sheets-ui';

function findVisible(start: number, end: number, step: number, visible: (index: number) => boolean) {
    for (let index = start; step > 0 ? index <= end : index >= end; index += step) {
        if (visible(index)) return index;
    }
}

export class SheetTableSelectionController extends Disposable {
    constructor(
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(SheetsTableController) private readonly _tables: SheetsTableController
    ) {
        super();
        this._initSelectionChange();
        this._initTabNavigation();
    }

    private _initTabNavigation() {
        this.disposeWithMe(this._sheetInterceptorService.intercept(TAB_NAVIGATION, {
            handler: (value, context, next) => {
                const { unitId, subUnitId, origin, direction, defaultTarget, visibility } = context;
                const findTable = (cell: IRange) => {
                    const table = this._tables.getContainerTableWithRange(unitId, subUnitId, cell);
                    const data = table?.getValidDataRange();
                    return table && data && cell.startRow <= data.endRow ? table : undefined;
                };
                const table = findTable(origin);
                if (!table) {
                    if (direction !== Direction.RIGHT || !defaultTarget || !findTable(defaultTarget)) return next(value);
                    return { target: defaultTarget, enterColumn: defaultTarget.startColumn };
                }

                if (direction == null) return { target: origin };
                const data = table.getValidDataRange();
                if (!data) return next(value);
                // The sheet already resolved the next visible column. Only wrap at the table edge.
                if (defaultTarget && !Rectangle.equals(defaultTarget, origin) && Rectangle.contains(table.getRange(), defaultTarget)) {
                    return { target: defaultTarget };
                }

                const sheet = getSheetCommandTarget(this._univerInstanceService, context)?.worksheet;
                if (!sheet) return next(value);
                const forward = direction === Direction.RIGHT;
                const step = forward ? 1 : -1;
                const first = forward ? data.startColumn : data.endColumn;
                const last = forward ? data.endColumn : data.startColumn;
                const col = findVisible(first, last, step, (c) => sheet.getColVisible(c));
                if (col == null) return { target: origin };

                const visible = (r: number) => (visibility ?? sheet).getRowVisible(r);
                const end = forward ? data.endRow : data.startRow;
                const row = findVisible(origin.startRow + step, end, step, visible);
                if (row != null) return { target: cellToRange(row, col) };

                // Append after the physical data body, even when its last rows are filtered out.
                const index = data.endRow + 1;
                if (forward && (index >= sheet.getRowCount() || visible(index))) {
                    const command = {
                        id: SheetTableInsertRowAtCommand.id,
                        params: { unitId, subUnitId, tableId: table.getId(), index, fromTab: true },
                    };
                    return { target: cellToRange(index, col), command };
                }
                const wrap = findVisible(forward ? data.startRow : data.endRow, end, step, visible);
                return { target: wrap == null ? origin : cellToRange(wrap, col) };
            },
        }));
    }

    private _initSelectionChange() {
        this.disposeWithMe(
            this._sheetInterceptorService.interceptCommand({
                getMutations: (command) => {
                    if (command.id === SelectAllCommand.id) {
                        const target = getSheetCommandTarget(this._univerInstanceService);
                        if (!target) {
                            return { redos: [], undos: [] };
                        }
                        const params = command.params as { range: IRange };
                        const { range } = params;
                        const { unitId, subUnitId, worksheet } = target;
                        const overlapTable = this._tables.getContainerTableWithRange(unitId, subUnitId, range);

                        if (overlapTable) {
                            const tableRange = overlapTable.getRange();
                            const tableRangeWithoutHeader = {
                                ...tableRange,
                                startRow: tableRange.startRow + 1,
                            };

                            if (Rectangle.equals(tableRange, range)) {
                                return { undos: [], redos: [] };
                            } else if (Rectangle.equals(tableRangeWithoutHeader, range)) {
                                return {
                                    undos: [],
                                    redos: [
                                        {
                                            id: SetSelectionsOperation.id,
                                            params: {
                                                unitId,
                                                subUnitId,
                                                selections: [
                                                    {
                                                        range: tableRange,
                                                        primary: getPrimaryForRange(tableRange, worksheet),
                                                    },
                                                ],
                                            },
                                        },
                                    ],
                                };
                            } else {
                                return {
                                    undos: [],
                                    redos: [
                                        {
                                            id: SetSelectionsOperation.id,
                                            params: {
                                                unitId,
                                                subUnitId,
                                                selections: [
                                                    {
                                                        range: tableRangeWithoutHeader,
                                                        primary: getPrimaryForRange(tableRangeWithoutHeader, worksheet),
                                                    },
                                                ],
                                            },
                                        },
                                    ],
                                };
                            }
                        }
                    }
                    return { redos: [], undos: [] };
                },
            })
        );
    }
}
