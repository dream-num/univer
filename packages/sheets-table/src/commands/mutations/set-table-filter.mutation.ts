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

import type { IMutation } from '@univerjs/core';
import { CommandType } from '@univerjs/core';
import type { ITableFilterItem } from '../../types/type';
import { TableManager } from '../../models/table-manager';

export interface ISetSheetTableParams {
    unitId: string;
    tableId: string;
    column: number;
    tableFilter: ITableFilterItem | undefined;
    filterOutRows?: number[];
    subUnitId?: string;
    tableFilteredOutRows?: number[];
}

export const SetSheetTableFilterMutation: IMutation<ISetSheetTableParams & { tableId: string }> = {
    id: 'sheet.mutation.set-table-filter',
    type: CommandType.MUTATION,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }
        const { tableId, unitId, column, tableFilter, filterOutRows } = params;
        if (filterOutRows !== undefined) {
            if (!Array.isArray(filterOutRows)
                || filterOutRows.some((row) => typeof row !== 'number' || !Number.isSafeInteger(row) || row < 0)
                || new Set(filterOutRows).size !== filterOutRows.length) {
                return false;
            }
        }
        const tableManager = accessor.get(TableManager);
        const table = tableManager.getTable(unitId, tableId);
        tableManager.addFilter(unitId, tableId, column, tableFilter, filterOutRows);
        if (table) {
            const tableFilters = table.getTableFilters();
            if (filterOutRows === undefined) {
                params.filterOutRows = [...tableFilters.getFilterOutRows()].sort((a, b) => a - b);
            }
            params.subUnitId = table.getSubunitId();
            params.tableFilteredOutRows = tableManager.toJSON(unitId)[params.subUnitId]?.tableFilteredOutRows ?? [];
        }
        return true;
    },
};
