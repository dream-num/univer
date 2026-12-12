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

import type { IDisposable, IRange, Nullable, Workbook } from '@univerjs/core';
import type { EffectRefRangeParams } from '@univerjs/sheets';
import {
    Dimension,
    Disposable,
    ICommandService,
    Inject,
    IUniverInstanceService,
    sequenceExecuteAsync,
    UniverInstanceType,
} from '@univerjs/core';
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
    private readonly _registrations = new Map<string, Map<string, { ref: IDisposable; watcher: IDisposable }>>();

    constructor(
        @Inject(RefRangeService) private readonly _refRangeService: RefRangeService,
        @Inject(SheetsNoteModel) private readonly _sheetsNoteModel: SheetsNoteModel,
        @Inject(SheetsSelectionsService) private readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @ICommandService private readonly _commandService: ICommandService,
        @IUniverInstanceService univerInstanceService: IUniverInstanceService
    ) {
        super();
        this._initData();
        this._initRefRange();
        this._initInsertRangeOccupiedInterceptor();
        this.disposeWithMe(univerInstanceService.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .subscribe((unit) => this._disposeUnit(unit.getUnitId())));
        this.disposeWithMe(() => {
            for (const unitId of this._registrations.keys()) {
                this._disposeUnit(unitId);
            }
        });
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

    private _disposeUnit(unitId: string) {
        this._registrations.get(unitId)?.forEach(({ ref, watcher }) => {
            ref.dispose();
            watcher.dispose();
        });
        this._registrations.delete(unitId);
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

    private _updateRegistration(unitId: string, subUnitId: string, note: ISheetNote, remove = false, silent = false) {
        // Adjacent notes can temporarily share a cell while a shift is applied one note at a time.
        const key = JSON.stringify([subUnitId, note.id]);
        let registrations = this._registrations.get(unitId);
        const previous = registrations?.get(key);
        previous?.ref.dispose();
        if (remove || !silent) {
            previous?.watcher.dispose();
        }
        if (remove) {
            registrations?.delete(key);
            return;
        }
        if (!registrations) {
            registrations = new Map();
            this._registrations.set(unitId, registrations);
        }

        const { row, col } = note;
        const range = { startColumn: col, endColumn: col, startRow: row, endRow: row };
        const ref = this._refRangeService.registerRefRange(range, (commandInfo: EffectRefRangeParams) => {
            const resultRanges = handleCommonRangeChangeWithEffectRefCommandsSkipNoInterests(range, commandInfo, {
                selectionManagerService: this._selectionManagerService,
            });
            const resultRange = Array.isArray(resultRanges) ? resultRanges[0] : resultRanges;
            if (resultRange && resultRange.startColumn === col && resultRange.startRow === row) {
                return { undos: [], redos: [] };
            }
            return this._handleRangeChange(unitId, subUnitId, note, row, col, resultRange, false);
        }, unitId, subUnitId);

        // A silent move originates from the watcher, which has already advanced its own range.
        const watcher = silent && previous
            ? previous.watcher
            : this._refRangeService.watchRange(unitId, subUnitId, range, (before, after) => {
                const { redos } = this._handleRangeChange(unitId, subUnitId, note, before.startRow, before.startColumn, after, true);
                return sequenceExecuteAsync(redos, this._commandService, { onlyLocal: true });
            }, true);
        registrations.set(key, { ref, watcher });
    }

    private _initData() {
        for (const [unitId, unitNote] of this._sheetsNoteModel.getNotes()) {
            for (const [subUnitId, notes] of unitNote) {
                notes.forEach((note) => this._updateRegistration(unitId, subUnitId, note));
            }
        }
    }

    private _initRefRange() {
        this.disposeWithMe(this._sheetsNoteModel.change$.subscribe(({ unitId, subUnitId, type, oldNote, newNote, silent }) => {
            if (newNote) {
                this._updateRegistration(unitId, subUnitId, newNote, false, type === 'ref' && silent);
            } else if (oldNote) {
                this._updateRegistration(unitId, subUnitId, oldNote, true);
            }
        }));
    }
}
