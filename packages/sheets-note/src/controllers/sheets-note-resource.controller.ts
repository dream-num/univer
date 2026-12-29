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

import type { IMutationInfo, IRange, Workbook } from '@univerjs/core';
import type {
    IAddWorksheetMergeMutationParams,
    ICopySheetCommandParams,
    IRemoveSheetCommandParams,
} from '@univerjs/sheets';
import {
    cellToRange,
    Disposable,
    generateRandomId,
    Inject,
    IResourceManagerService,
    IUniverInstanceService,
    Rectangle,
    UniverInstanceType,
} from '@univerjs/core';
import {
    AddWorksheetMergeCommand,
    CopySheetCommand,
    getSheetCommandTarget,
    INTERCEPTOR_POINT,
    RemoveSheetCommand,
    SheetInterceptorService,
} from '@univerjs/sheets';
import type { ISheetNote } from '../models/sheets-note.model';
import { RemoveNoteMutation, UpdateNoteMutation } from '../commands/mutations/note.mutation';
import { PLUGIN_NAME } from '../const';
import { SheetsNoteModel } from '../models/sheets-note.model';

interface INoteData {
    [sheetId: string]: {
        [row: number]: {
            [col: number]: ISheetNote;
        };
    };
}

function isCoveredByMerge(note: ISheetNote, range: IRange) {
    return (note.row !== range.startRow || note.col !== range.startColumn) &&
        Rectangle.contains(range, cellToRange(note.row, note.col));
}

function ensureNoteId(
    note: ISheetNote,
    sheetId: string,
    row: number,
    col: number,
    usedIds: Set<string>,
    existingNoteId?: string
): ISheetNote {
    if (note.id) {
        return note;
    }

    if (existingNoteId) {
        return { ...note, id: existingNoteId };
    }

    const baseId = `note_${sheetId}_${row}_${col}`;
    let id = baseId;
    let suffix = 1;
    while (usedIds.has(id)) {
        id = `${baseId}_${suffix++}`;
    }
    usedIds.add(id);
    return { ...note, id };
}

function collectExistingNoteIds(
    sheetNotes: INoteData[string],
    existingNotes?: Map<string, ISheetNote>
): Set<string> {
    const usedIds = new Set<string>();
    existingNotes?.forEach((note) => {
        if (note.id) {
            usedIds.add(note.id);
        }
    });
    Object.values(sheetNotes).forEach((colNotes) => {
        if (!colNotes || typeof colNotes !== 'object') {
            return;
        }
        Object.values(colNotes).forEach((note) => {
            if (note?.id) {
                usedIds.add(note.id);
            }
        });
    });
    return usedIds;
}

export class SheetsNoteResourceController extends Disposable {
    constructor(
        @IResourceManagerService private readonly _resourceManagerService: IResourceManagerService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(SheetsNoteModel) private readonly _sheetsNoteModel: SheetsNoteModel
    ) {
        super();
        this._initSnapshot();
        this._initSheetChange();
        this.disposeWithMe(this._sheetInterceptorService.intercept(INTERCEPTOR_POINT.MERGE_REQUIRES_CONFIRMATION, {
            handler: (value, { worksheet, range }, next) => {
                const notes = this._sheetsNoteModel.getSheetNotes(worksheet.getUnitId(), worksheet.getSheetId());
                if (!notes?.size) {
                    return next(value);
                }

                // Excel counts a cell with a note as occupied when checking for a merge conflict.
                let hasNote = false;
                for (const note of notes.values()) {
                    if (!Rectangle.contains(range, cellToRange(note.row, note.col))) {
                        continue;
                    }
                    if (hasNote) {
                        return true;
                    }
                    hasNote = true;
                    if (note.row !== range.startRow || note.col !== range.startColumn) {
                        const anchor = worksheet.getCellRaw(range.startRow, range.startColumn);
                        if (anchor && worksheet.cellHasValue(anchor)) {
                            return true;
                        }
                    }
                }
                return next(value);
            },
        }));
    }

    private _initSnapshot() {
        const toJson = (unitId: string) => {
            const unitMap = this._sheetsNoteModel.getUnitNotes(unitId);
            if (!unitMap) {
                return '';
            }

            const result: INoteData = {};

            unitMap.forEach((subUnitMap, subUnitId) => {
                const sheetNotes: INoteData[string] = {};

                subUnitMap.forEach((note) => {
                    const { row, col } = note;
                    if (!sheetNotes[row]) {
                        sheetNotes[row] = {};
                    }
                    sheetNotes[row][col] = note;
                });

                if (Object.keys(sheetNotes).length > 0) {
                    result[subUnitId] = sheetNotes;
                }
            });

            return JSON.stringify(result);
        };

        const parseJson = (json: string): INoteData => {
            if (!json) {
                return {};
            }
            try {
                return JSON.parse(json);
            } catch {
                return {};
            }
        };

        this.disposeWithMe(
            this._resourceManagerService.registerPluginResource<INoteData>({
                pluginName: PLUGIN_NAME,
                businesses: [UniverInstanceType.UNIVER_SHEET],
                toJson: (unitId) => toJson(unitId),
                parseJson: (json) => parseJson(json),
                onUnLoad: (unitId) => {
                    // Clear all notes for this unit
                    this._sheetsNoteModel.deleteUnitNotes(unitId);
                },
                onLoad: (unitId, value) => this._loadSnapshot(unitId, value),
            })
        );
    }

    private _loadSnapshot(unitId: string, value: INoteData) {
        if (!value || typeof value !== 'object') {
            return;
        }
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        Object.entries(value).forEach(([sheetId, sheetNotes]) => {
            if (!sheetNotes || typeof sheetNotes !== 'object') {
                return;
            }
            const worksheet = workbook?.getSheetBySheetId(sheetId);
            const occupiedMerges = new Set<IRange>();
            const usedIds = collectExistingNoteIds(
                sheetNotes,
                this._sheetsNoteModel.getSheetNotes(unitId, sheetId)
            );
            Object.entries(sheetNotes).forEach(([row, colNotes]) => {
                if (!colNotes || typeof colNotes !== 'object') {
                    return;
                }
                Object.entries(colNotes).forEach(([col, note]) => {
                    if (!note || typeof note !== 'object') {
                        return;
                    }
                    const rawRow = Number(row);
                    const rawCol = Number(col);
                    let noteRow = rawRow;
                    let noteCol = rawCol;
                    const merge = worksheet?.getMergedCell(noteRow, noteCol);
                    // Keep the first saved note visible and preserve every additional note for unmerge.
                    if (merge && !occupiedMerges.has(merge)) {
                        occupiedMerges.add(merge);
                        noteRow = merge.startRow;
                        noteCol = merge.startColumn;
                    }
                    let existingNoteId: string | undefined;
                    if (!note.id) {
                        existingNoteId = this._sheetsNoteModel.getNote(unitId, sheetId, { row: noteRow, col: noteCol })?.id;
                    }
                    const normalizedNote = ensureNoteId(note, sheetId, rawRow, rawCol, usedIds, existingNoteId);
                    this._sheetsNoteModel.updateNote(unitId, sheetId, noteRow, noteCol, normalizedNote);
                });
            });
        });
    }

    // eslint-disable-next-line max-lines-per-function
    private _initSheetChange() {
        this.disposeWithMe(
            this._sheetInterceptorService.interceptCommand({
                // eslint-disable-next-line max-lines-per-function
                getMutations: (commandInfo) => {
                    if (commandInfo.id === RemoveSheetCommand.id || commandInfo.id === AddWorksheetMergeCommand.id) {
                        const params = commandInfo.params as IRemoveSheetCommandParams;
                        const target = getSheetCommandTarget(this._univerInstanceService, params);
                        if (!target) {
                            return { redos: [], undos: [] };
                        }

                        const { unitId, subUnitId } = target;
                        const ranges = commandInfo.id === AddWorksheetMergeCommand.id
                            ? (commandInfo.params as IAddWorksheetMergeMutationParams).ranges
                            : undefined;
                        const sheetNotes = this._sheetsNoteModel.getSheetNotes(unitId, subUnitId);

                        if (!sheetNotes) {
                            return { redos: [], undos: [] };
                        }

                        const redos: IMutationInfo[] = [];
                        const undos: IMutationInfo[] = [];

                        sheetNotes.forEach((note) => {
                            if (ranges && !ranges.some((range) => isCoveredByMerge(note, range))) {
                                return;
                            }
                            redos.push({
                                id: RemoveNoteMutation.id,
                                params: {
                                    unitId,
                                    sheetId: subUnitId,
                                    noteId: note.id,
                                    row: note.row,
                                    col: note.col,
                                },
                            });
                            undos.push({
                                id: UpdateNoteMutation.id,
                                params: {
                                    unitId,
                                    sheetId: subUnitId,
                                    row: note.row,
                                    col: note.col,
                                    note,
                                },
                            });
                        });

                        return { redos, undos };
                    } else if (commandInfo.id === CopySheetCommand.id) {
                        const params = commandInfo.params as ICopySheetCommandParams & { targetSubUnitId: string };
                        const { unitId, subUnitId, targetSubUnitId } = params;

                        if (!unitId || !subUnitId || !targetSubUnitId) {
                            return { redos: [], undos: [] };
                        }

                        const sheetNotes = this._sheetsNoteModel.getSheetNotes(unitId, subUnitId);

                        if (!sheetNotes) {
                            return { redos: [], undos: [] };
                        }

                        const redos: IMutationInfo[] = [];
                        const undos: IMutationInfo[] = [];

                        sheetNotes.forEach((note) => {
                            const newNote = { ...note, id: generateRandomId(6) }; // Generate new ID for the copied note

                            redos.push({
                                id: UpdateNoteMutation.id,
                                params: {
                                    unitId,
                                    sheetId: targetSubUnitId,
                                    row: newNote.row,
                                    col: newNote.col,
                                    note: newNote,
                                },
                            });
                            undos.push({
                                id: RemoveNoteMutation.id,
                                params: {
                                    unitId,
                                    sheetId: targetSubUnitId,
                                    noteId: newNote.id,
                                    row: newNote.row,
                                    col: newNote.col,
                                },
                            });
                        });

                        return { redos, undos };
                    }
                    return { redos: [], undos: [] };
                },
            })
        );
    }
}
