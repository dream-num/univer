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

import type { IDisposable, IRange, Nullable } from '@univerjs/core';
import type { EffectRefRangeParams } from '@univerjs/sheets';
import { Dimension, Disposable, ICommandService, Inject, sequenceExecuteAsync } from '@univerjs/core';
import {
    handleCommonRangeChangeWithEffectRefCommandsSkipNoInterests,
    INTERCEPTOR_POINT,
    RefRangeService,
    SheetInterceptorService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import type { ISheetNote } from '../models/sheets-note.model';
import { RemoveNoteMutation, UpdateNoteMutation, UpdateNotePositionMutation } from '../commands/mutations/note.mutation';
import { SheetsNoteModel } from '../models/sheets-note.model';

export class SheetsNoteRefRangeController extends Disposable {
    private _disposableMap = new Map<string, IDisposable>();
    private _watcherMap = new Map<string, IDisposable>();

    constructor(
        @Inject(RefRangeService) private readonly _refRangeService: RefRangeService,
        @Inject(SheetsNoteModel) private readonly _sheetsNoteModel: SheetsNoteModel,
        @Inject(SheetsSelectionsService) private readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();
        this._initData();
        this._initRefRange();
        this._initInsertRangeOccupiedInterceptor();
    }

    private _initInsertRangeOccupiedInterceptor() {
        this.disposeWithMe(this._sheetInterceptorService.intercept(INTERCEPTOR_POINT.INSERT_RANGE_LAST_OCCUPIED, {
            handler: (lastOccupied, { worksheet, range, shiftDimension }, next) => {
                const notes = this._sheetsNoteModel.getSheetNotes(worksheet.getUnitId(), worksheet.getSheetId());
                if (!notes?.size) {
                    return next(lastOccupied);
                }

                let maxOccupied = lastOccupied ?? -1;
                if (shiftDimension === Dimension.COLUMNS) {
                    const columnCount = worksheet.getColumnCount();
                    for (const note of notes.values()) {
                        if (
                            note.row >= range.startRow &&
                            note.row <= range.endRow &&
                            note.col >= range.startColumn &&
                            note.col < columnCount
                        ) {
                            maxOccupied = Math.max(maxOccupied, note.col);
                        }
                    }
                } else {
                    const rowCount = worksheet.getRowCount();
                    for (const note of notes.values()) {
                        if (
                            note.col >= range.startColumn &&
                            note.col <= range.endColumn &&
                            note.row >= range.startRow &&
                            note.row < rowCount
                        ) {
                            maxOccupied = Math.max(maxOccupied, note.row);
                        }
                    }
                }

                return next(maxOccupied);
            },
        }));
    }

    private _getIdWithUnitId(unitId: string, subUnitId: string, row: number, col: number) {
        return `${unitId}-${subUnitId}-${row}-${col}`;
    }

    private _handleRangeChange = (unitId: string, subUnitId: string, note: ISheetNote, row: number, col: number, resultRange: Nullable<IRange>, silent?: boolean) => {
        if (!resultRange) {
            return {
                redos: [{
                    id: RemoveNoteMutation.id,
                    params: {
                        unitId,
                        sheetId: subUnitId,
                        noteId: note.id,
                    },
                }],
                undos: [{
                    id: UpdateNoteMutation.id,
                    params: {
                        unitId,
                        sheetId: subUnitId,
                        row,
                        col,
                        note,
                    },
                }],
            };
        }

        return {
            redos: [{
                id: UpdateNotePositionMutation.id,
                params: {
                    unitId,
                    sheetId: subUnitId,
                    noteId: note.id,
                    newPosition: {
                        row: resultRange.startRow,
                        col: resultRange.startColumn,
                    },
                    silent,
                },
            }],
            undos: [{
                id: UpdateNotePositionMutation.id,
                params: {
                    unitId,
                    sheetId: subUnitId,
                    noteId: note.id,
                    newPosition: {
                        row,
                        col,
                    },
                    note,
                    silent,
                },
            }],
        };
    };

    private _register(unitId: string, subUnitId: string, note: ISheetNote, row: number, col: number) {
        const oldRange: IRange = {
            startColumn: col,
            endColumn: col,
            startRow: row,
            endRow: row,
        };

        this._disposableMap.set(
            this._getIdWithUnitId(unitId, subUnitId, row, col),
            this._refRangeService.registerRefRange(oldRange, (commandInfo: EffectRefRangeParams) => {
                const resultRanges = handleCommonRangeChangeWithEffectRefCommandsSkipNoInterests(oldRange, commandInfo, { selectionManagerService: this._selectionManagerService });
                const resultRange = Array.isArray(resultRanges) ? resultRanges[0] : resultRanges;
                if (resultRange && resultRange.startColumn === oldRange.startColumn && resultRange.startRow === oldRange.startRow) {
                    return {
                        undos: [],
                        redos: [],
                    };
                }
                const res = this._handleRangeChange(unitId, subUnitId, note, row, col, resultRange, false);
                return res;
            }, unitId, subUnitId)
        );
    }

    private _watch(unitId: string, subUnitId: string, note: ISheetNote, row: number, col: number) {
        const oldRange: IRange = {
            startColumn: col,
            endColumn: col,
            startRow: row,
            endRow: row,
        };

        this._watcherMap.set(
            this._getIdWithUnitId(unitId, subUnitId, row, col),
            this._refRangeService.watchRange(unitId, subUnitId, oldRange, (before, after) => {
                const { redos } = this._handleRangeChange(unitId, subUnitId, note, before.startRow, before.startColumn, after, true);
                sequenceExecuteAsync(redos, this._commandService, { onlyLocal: true });
            }, true)
        );
    }

    private _unwatch(unitId: string, subUnitId: string, row: number, col: number) {
        const id = this._getIdWithUnitId(unitId, subUnitId, row, col);
        this._watcherMap.get(id)?.dispose();
        this._watcherMap.delete(id);
    }

    private _unregister(unitId: string, subUnitId: string, row: number, col: number) {
        const id = this._getIdWithUnitId(unitId, subUnitId, row, col);
        this._disposableMap.get(id)?.dispose();
        this._disposableMap.delete(id);
    }

    private _initData() {
        const unitNotes = this._sheetsNoteModel.getNotes();
        for (const [unitId, unitNote] of unitNotes) {
            for (const [subUnitId, notes] of unitNote) {
                notes.forEach((note) => {
                    this._register(unitId, subUnitId, note, note.row, note.col);
                    this._watch(unitId, subUnitId, note, note.row, note.col);
                });
            }
        }
    }

    private _initRefRange() {
        this.disposeWithMe(
            this._sheetsNoteModel.change$.subscribe((option) => {
                switch (option.type) {
                    case 'update': {
                        const { unitId, subUnitId, oldNote, newNote } = option;
                        const row = newNote ? newNote.row : oldNote!.row;
                        const col = newNote ? newNote.col : oldNote!.col;
                        const id = this._getIdWithUnitId(unitId, subUnitId, row, col);
                        if (newNote) {
                            if (!this._disposableMap.has(id)) {
                                this._register(unitId, subUnitId, newNote, row, col);
                                this._watch(unitId, subUnitId, newNote, row, col);
                            }
                        } else {
                            this._unregister(unitId, subUnitId, row, col);
                            this._unwatch(unitId, subUnitId, row, col);
                        }
                        break;
                    }
                    case 'ref': {
                        const { unitId, subUnitId, oldNote, newNote, silent } = option;
                        const { row: oldRow, col: oldCol } = oldNote!;
                        const { row: newRow, col: newCol } = newNote;

                        this._unregister(unitId, subUnitId, oldRow, oldCol);

                        if (!silent) {
                            this._unwatch(unitId, subUnitId, oldRow, oldCol);
                            this._watch(unitId, subUnitId, newNote, newRow, newCol);
                        }

                        this._register(unitId, subUnitId, newNote, newRow, newCol);
                        break;
                    }
                }
            })
        );
    }
}
