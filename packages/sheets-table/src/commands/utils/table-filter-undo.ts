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

import type { IMutationInfo, IRange } from '@univerjs/core';
import type { Table } from '../../models/table';
import type { ITableFilterItem, ITableRangeRowColOperation } from '../../types/type';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';
import { getTableBodyRange, hasTableDataRows } from '../../util/table-geometry';
import { SetSheetTableFilterMutation } from '../mutations/set-table-filter.mutation';

export interface IRemovedColumnFilterMutations {
    preRedos: IMutationInfo[];
    postUndos: IMutationInfo[];
    hasRemovedFilters: boolean;
}

/**
 * When structural edits remove columns that carry active filters, clear those filters via
 * SetSheetTableFilterMutation before shrinking (so remaining filters recompute and no orphaned
 * hidden rows remain), and restore both criteria and pre-removal hidden rows after the column
 * is restored on undo.
 */
export function buildRemovedColumnFilterMutations(
    unitId: string,
    table: Table,
    removedRelIndexes: readonly number[]
): IRemovedColumnFilterMutations {
    if (!removedRelIndexes.length) {
        return { preRedos: [], postUndos: [], hasRemovedFilters: false };
    }
    const removedFilters: Array<{ column: number; filter: ITableFilterItem }> = [];
    for (const column of removedRelIndexes) {
        const filter = table.getTableFilterColumn(column);
        if (filter) {
            removedFilters.push({ column, filter });
        }
    }
    if (!removedFilters.length) {
        return { preRedos: [], postUndos: [], hasRemovedFilters: false };
    }

    const tableId = table.getId();
    const previousFilterOutRows = [...table.getTableFilters().getFilterOutRows()].sort((a, b) => a - b);
    const preRedos: IMutationInfo[] = removedFilters.map(({ column }) => ({
        id: SetSheetTableFilterMutation.id,
        params: {
            unitId,
            tableId,
            column,
            tableFilter: undefined,
        },
    }));
    const postUndos: IMutationInfo[] = removedFilters.slice().reverse().map(({ column, filter }) => ({
        id: SetSheetTableFilterMutation.id,
        params: {
            unitId,
            tableId,
            column,
            tableFilter: filter,
            filterOutRows: previousFilterOutRows,
        },
    }));
    return { preRedos, postUndos, hasRemovedFilters: true };
}

/**
 * Computes worksheet row indexes from the table's pre-edit hidden set that would be dropped
 * by deleting rows, shrinking bounds, or enabling header/footer rows. Returned in pre-edit
 * coordinates so undo can union them back after restoring the layout.
 */
export function computeLostFilterOutRows(
    table: Table,
    finalRange: IRange,
    finalShowHeader: boolean,
    finalShowFooter: boolean,
    rowColOperation?: ITableRangeRowColOperation
): number[] | undefined {
    const beforeHidden = [...table.getTableFilters().getFilterOutRows()].sort((a, b) => a - b);
    if (!beforeHidden.length) {
        return undefined;
    }

    const hasBody = hasTableDataRows(finalRange, finalShowHeader, finalShowFooter);
    const finalBody = hasBody ? getTableBodyRange(finalRange, finalShowHeader, finalShowFooter) : null;
    const isRowOp = rowColOperation?.rowColType === IRowColTypeEnum.Row;
    const isDeleteRow = isRowOp && rowColOperation.operationType === IRangeOperationTypeEnum.Delete;
    const isInsertRow = isRowOp && rowColOperation.operationType === IRangeOperationTypeEnum.Insert;
    const opIndex = rowColOperation?.index ?? 0;
    const opCount = rowColOperation?.count ?? 0;

    const lost: number[] = [];
    for (const row of beforeHidden) {
        if (isDeleteRow && row >= opIndex && row < opIndex + opCount) {
            lost.push(row);
            continue;
        }
        const shifted = isDeleteRow && row >= opIndex + opCount
            ? row - opCount
            : (isInsertRow && row >= opIndex ? row + opCount : row);
        if (!finalBody || shifted < finalBody.startRow || shifted > finalBody.endRow) {
            lost.push(row);
        }
    }
    return lost.length ? lost : undefined;
}
