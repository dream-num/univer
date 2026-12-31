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

import type { IRange, Nullable } from '@univerjs/core';
import { Inject } from '@univerjs/core';
import { TableManager } from '../models/table-manager';
import { bindTableReference, captureTableLayout, projectTableReferenceEdits } from './table-range-state';

export const TABLE_RANGE_EDIT_INTERCEPT_ID = 'sheet.interceptor.table-range-edit';

export interface ITableRangeReference {
    tableId: string;
    subUnitId: string;
    range: IRange;
    headerVisible: boolean;
    hasHeader: boolean;
    dataEndRow: number;
    isFullWidth: boolean;
}

export interface ITableRangeChange {
    before: Nullable<IRange>;
    after: Nullable<IRange>;
    subUnitId: string;
    hasHeader?: boolean;
    previousHasHeader?: boolean;
    isFullWidth?: boolean;
    rowIndex?: number;
    columnIndex?: number;
}

export type ITableRangeEditStep =
    | { kind: 'insert' | 'remove'; axis: 'row' | 'column'; index: number; count: number }
    | { kind: 'resize'; newRange: IRange }
    | { kind: 'visibility'; showHeader?: boolean; showFooter?: boolean }
    | { kind: 'move'; toSubUnitId: string; toRange: IRange };

export interface ITableRangeCellMove {
    unitId: string;
    subUnitId: string;
    fromRange: IRange;
    toRange: IRange;
}

export interface ITableRangeEditEvent {
    unitId: string;
    subUnitId: string;
    tableId: string;
    edits: readonly ITableRangeEditStep[];
    /** Present only when the same Table command emits an effective MoveRangeMutation. */
    cellMove?: ITableRangeCellMove;
}

export interface ITableRangeProjection {
    before: IRange;
    after: Nullable<IRange>;
    subUnitId: string;
    change: ITableRangeChange;
}

export class TableRangeService {
    private readonly _excludedMoveTableCounts = new Map<string, number>();

    constructor(
        @Inject(TableManager) private readonly _tableManager: TableManager
    ) {}

    getTableRange(unitId: string, subUnitId: string, range: IRange): ITableRangeReference | undefined {
        const tables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        for (const table of tables) {
            if (!table.hasDataRows()) continue;
            const matched = bindTableReference(captureTableLayout(table), table.getId(), range);
            if (matched) {
                return matched.reference;
            }
        }
        return undefined;
    }

    projectTableEdits(
        unitId: string,
        subUnitId: string,
        range: IRange,
        event: ITableRangeEditEvent
    ): ITableRangeProjection | undefined {
        if (event.unitId !== unitId || event.subUnitId !== subUnitId) return undefined;
        const table = this._tableManager.getTableById(unitId, event.tableId);
        if (!table || table.getSubunitId() !== subUnitId || !table.hasDataRows()) {
            return undefined;
        }
        return projectTableReferenceEdits(captureTableLayout(table), event.tableId, range, event.edits);
    }

    withExcludedMoveTable<T>(tableId: string, fn: () => T): T {
        const previous = this._excludedMoveTableCounts.get(tableId) ?? 0;
        this._excludedMoveTableCounts.set(tableId, previous + 1);
        try {
            return fn();
        } finally {
            if (previous === 0) {
                this._excludedMoveTableCounts.delete(tableId);
            } else {
                this._excludedMoveTableCounts.set(tableId, previous);
            }
        }
    }

    isExcludedFromMove(tableId: string): boolean {
        return (this._excludedMoveTableCounts.get(tableId) ?? 0) > 0;
    }
}
