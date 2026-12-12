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

import type { IMutation, Workbook } from '@univerjs/core';
import { CommandType, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import type { ITableFilterItem } from '../../types/type';
import { cloneTableFilter } from '../../models/table-filter';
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
        const { tableId, unitId, column, tableFilter } = params;
        const tableManager = accessor.get(TableManager);
        const table = tableManager.getTable(unitId, tableId);
        if (!table || (params.subUnitId !== undefined && params.subUnitId !== table.getSubunitId()) ||
            !Number.isInteger(column) || column < 0 || column >= table.getColumnsCount()) {
            return false;
        }
        const workbook = accessor.get(IUniverInstanceService).getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook?.getSheetBySheetId(table.getSubunitId())) {
            return false;
        }
        // Undo may restore a retained unsupported calendar together with its previously cached rows.
        if (!table.getTableFilters().canSetColumnFilter(column, tableFilter, {
            dateSystem: workbook.getDateSystem(),
        }, params.filterOutRows !== undefined)) {
            return false;
        }
        params.tableFilter = cloneTableFilter(tableFilter);
        if (params.filterOutRows) {
            table.getTableFilters().setFilterOutRows(params.filterOutRows);
        }
        tableManager.addFilter(unitId, tableId, column, params.tableFilter);
        if (table) {
            const tableFilters = table.getTableFilters();
            if (!params.filterOutRows) {
                params.filterOutRows = [...tableFilters.getFilterOutRows()];
            }
            params.subUnitId = table.getSubunitId();
            params.tableFilteredOutRows = tableManager.toJSON(unitId)[params.subUnitId]?.tableFilteredOutRows ?? [];
        }
        return true;
    },
};
