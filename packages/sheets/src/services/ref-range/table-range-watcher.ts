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

import type { ICommandInfo, IDisposable, IRange, Nullable } from '@univerjs/core';
import { CommandType, Disposable, Rectangle } from '@univerjs/core';
import type { IMoveRangeMutationParams } from '../../commands/mutations/move-range.mutation';
import type { ISheetCommandSharedParams } from '../../commands/utils/interface';
import type { ITableRangeChange, ITableRangeProvider, RefRangeService } from './ref-range.service';
import { InsertColMutation, InsertRowMutation } from '../../commands/mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../commands/mutations/move-range.mutation';
import { MoveColsMutation, MoveRowsMutation } from '../../commands/mutations/move-rows-cols.mutation';
import { RemoveColMutation, RemoveRowMutation } from '../../commands/mutations/remove-row-col.mutation';
import { RemoveSheetMutation } from '../../commands/mutations/remove-sheet.mutation';

const structuralMutations = new Set([
    InsertRowMutation.id,
    InsertColMutation.id,
    RemoveRowMutation.id,
    RemoveColMutation.id,
    MoveRangeMutation.id,
    MoveRowsMutation.id,
    MoveColsMutation.id,
    RemoveSheetMutation.id,
]);

export function affectsTableReferences(command: ICommandInfo): boolean {
    return command.type === CommandType.COMMAND || structuralMutations.has(command.id);
}

enum TableSheetEffect {
    Ordinary,
    Translate,
    Resize,
}

function getTableSheetEffect(command: ICommandInfo, unitId: string, sheetId: string, bounds: IRange): TableSheetEffect {
    const { id, params } = command;
    if (id === MoveRangeMutation.id) {
        const move = params as IMoveRangeMutationParams;
        return move.unitId === unitId && move.from.subUnitId === sheetId && move.fromRange && Rectangle.contains(move.fromRange, bounds)
            ? TableSheetEffect.Resize
            : TableSheetEffect.Ordinary;
    }
    if (id === MoveRowsMutation.id || id === MoveColsMutation.id || id === RemoveSheetMutation.id) return TableSheetEffect.Ordinary;
    const edit = params as ISheetCommandSharedParams & { range: IRange };
    if (edit.unitId !== unitId || edit.subUnitId !== sheetId || !edit.range) return TableSheetEffect.Ordinary;
    const row = id === InsertRowMutation.id || id === RemoveRowMutation.id;
    const start = row ? 'startRow' : 'startColumn';
    const end = row ? 'endRow' : 'endColumn';
    const insert = id === InsertRowMutation.id || id === InsertColMutation.id;
    if (insert ? edit.range[start] <= bounds[start] : edit.range[end] < bounds[start]) return TableSheetEffect.Translate;
    return edit.range[start] <= bounds[end] ? TableSheetEffect.Resize : TableSheetEffect.Ordinary;
}

/** Coordinates one live Table reference with its ordinary worksheet fallback. */
export class TableRangeWatcher extends Disposable {
    private _sheetWatch: IDisposable;
    private _tableWatch?: ReturnType<ITableRangeProvider['watch']>;
    private _editWatch?: IDisposable;
    private _effect = TableSheetEffect.Ordinary;
    private _pending = false;
    private _syncSheet = false;
    private _rematch = false;
    private _candidate?: { before: IRange; after: Nullable<IRange> };

    constructor(
        private readonly _refs: RefRangeService,
        private readonly _unitId: string,
        private _sheetId: string,
        private _current: IRange,
        private readonly _callback: Parameters<RefRangeService['watchTableRange']>[3],
        private readonly _getProvider: () => ITableRangeProvider | undefined,
        private readonly _observe: (prepare: (command: ICommandInfo) => void) => IDisposable
    ) {
        super();
        this._sheetWatch = this._watchSheet();
        this.disposeWithMe(() => {
            this._editWatch?.dispose();
            this._tableWatch?.dispose();
            this._sheetWatch.dispose();
        });
    }

    bindTable = () => {
        this._tableWatch?.dispose();
        this._tableWatch = this._getProvider()?.watch(this._unitId, this._sheetId, this._current, this._onTableChange, () => this._current);
        this._observeBoundTable();
    };

    private _observeBoundTable() {
        if (this._tableWatch?.getTableRange?.()) {
            this._editWatch ??= this._observe(this._prepare);
        } else {
            this._editWatch?.dispose();
            this._editWatch = undefined;
            this._effect = TableSheetEffect.Ordinary;
        }
    }

    private _prepare = (command: ICommandInfo) => {
        // An indexed edit can move cells inside the Table after updating its bounds.
        // Ignore that move, but use the new bounds before the next independent edit.
        if (this._syncSheet && command.id !== MoveRangeMutation.id) this._bindSheet();
        if (command.type === CommandType.COMMAND) return;
        const bounds = this._tableWatch?.getTableRange?.();
        this._effect = bounds ? getTableSheetEffect(command, this._unitId, this._sheetId, bounds) : TableSheetEffect.Ordinary;
    };

    private _scheduleSync() {
        if (this._pending) return;
        this._pending = true;
        queueMicrotask(() => {
            this._pending = false;
            if (this._disposed) return;
            this._flushCandidate();
            if (this._disposed) return;
            if (this._syncSheet) this._bindSheet();
            if (this._rematch) {
                this._rematch = false;
                this.bindTable();
            }
        });
    }

    private _bindSheet() {
        this._syncSheet = false;
        const previous = this._sheetWatch;
        this._sheetWatch = this._watchSheet();
        previous.dispose();
    }

    private _watchSheet() {
        return this._refs.watchRange(this._unitId, this._sheetId, this._current, (before, after) => {
            if (this._disposed || this._syncSheet) return;
            this._flushCandidate();
            if (this._disposed || !Rectangle.equals(before, this._current)) return;
            // Keep a worksheet-only edit as fallback until the corresponding Table edit arrives.
            if (this._effect !== TableSheetEffect.Ordinary || this._isProviderResize(before, after)) {
                this._candidate = { before, after };
                this._scheduleSync();
                return;
            }
            this._applySheetChange(before, after);
        });
    }

    // Providers without a live bounds getter can still report an indexed resize.
    private _isProviderResize(before: IRange, after: Nullable<IRange>) {
        if (!after || !this._tableWatch || this._tableWatch.getTableRange) return false;
        const resized = after.endRow - after.startRow !== before.endRow - before.startRow
            || after.endColumn - after.startColumn !== before.endColumn - before.startColumn;
        return resized && !!this._refs.getTableRange(this._unitId, this._sheetId, before);
    }

    private _flushCandidate() {
        if (!this._candidate) return;
        const { before, after } = this._candidate;
        this._candidate = undefined;
        this._applySheetChange(before, after);
    }

    private _applySheetChange(before: IRange, after: Nullable<IRange>) {
        if (after) {
            this._current = after;
            if (this._tableWatch) {
                this._rematch = true;
                this._scheduleSync();
            }
        } else {
            this.dispose();
        }
        this._callback(before, after);
    }

    private _onTableChange = (change: ITableRangeChange) => {
        if (this._disposed) return;
        const before = this._current;
        const { after, subUnitId, rowIndex, columnIndex } = change;
        // A deletion crossing the left edge first moves the anchor, then removes the
        // overlapping fields. Only the final event carries the field position.
        if (change.fromWorksheet && this._effect === TableSheetEffect.Resize) return;
        this._candidate = undefined;
        this._rematch = false;
        const moved = this._sheetId !== subUnitId || !Rectangle.equals(before, after);
        this._current = after;
        this._sheetId = subUnitId;
        if (change.fromWorksheet) {
            if (moved) this._callback(before, after);
            return;
        }
        this._observeBoundTable();
        if (moved) {
            if (rowIndex !== undefined || columnIndex !== undefined) {
                this._syncSheet = true;
                this._scheduleSync();
            } else {
                this._bindSheet();
            }
        }
        this._callback(before, after, Rectangle.equals(before, change.before) ? change : { ...change, before });
    };
}
