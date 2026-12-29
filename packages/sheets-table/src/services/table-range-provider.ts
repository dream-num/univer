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
import type { ITableRangeProvider, ITableRangeReference } from '@univerjs/sheets';
import { DisposableCollection, Rectangle } from '@univerjs/core';
import type { Table } from '../models/table';
import type { TableManager } from '../models/table-manager';
import type { ITableRangeChangedEvent } from '../types/type';

function spansWidth(source: IRange, bounds: IRange) {
    return source.startColumn === bounds.startColumn && source.endColumn === bounds.endColumn;
}

function resolveReference(table: Table, source: IRange): ITableRangeReference | undefined {
    const bounds = table.getRange();
    const body = table.getTableFilterRange();
    if (body.startRow > body.endRow || !Rectangle.contains(bounds, source)
        || (source.startRow !== bounds.startRow && source.startRow !== body.startRow)
        || (source.endRow !== bounds.endRow && source.endRow !== body.endRow)) {
        return;
    }

    // A full-width source drops totals from the reference. A subset keeps an explicitly selected total.
    const endRow = spansWidth(source, bounds) ? body.endRow : source.endRow;
    return {
        range: { ...source, endRow },
        headerVisible: table.isShowHeader(),
        hasHeader: source.startRow < body.startRow,
        dataEndRow: body.endRow,
    };
}

function resizeReference(table: Table, source: IRange, event: ITableRangeChangedEvent): IRange {
    const { oldRange, range, columnIndex } = event;
    const body = table.getTableFilterRange();
    const full = spansWidth(source, oldRange);
    // Excel adopts visible column names when a full-width data-only source grows.
    const grows = range.endRow - range.startRow > oldRange.endRow - oldRange.startRow
        || range.endColumn - range.startColumn > oldRange.endColumn - oldRange.startColumn;
    const startRow = source.startRow === oldRange.startRow || (full && grows) ? range.startRow : body.startRow;
    if (full) return { ...source, ...range, startRow, endRow: body.endRow };

    const offset = range.startColumn - oldRange.startColumn;
    let startColumn = source.startColumn + offset;
    let endColumn = source.endColumn + offset;
    if (columnIndex !== undefined) {
        const delta = range.endColumn - oldRange.endColumn;
        if (delta > 0) {
            if (columnIndex <= startColumn) startColumn += delta;
            if (columnIndex <= endColumn) endColumn += delta;
        } else {
            startColumn -= Math.min(-delta, Math.max(0, startColumn - columnIndex));
            endColumn -= Math.min(-delta, Math.max(0, endColumn - columnIndex + 1));
        }
    }
    if (startColumn > endColumn) return { ...source };
    const endRow = source.endRow === oldRange.endRow ? range.endRow : body.endRow;
    return { ...source, startRow, endRow, startColumn, endColumn };
}

export function createTableRangeProvider(tables: TableManager): ITableRangeProvider {
    const findTable = (unitId: string, sheetId: string, range: IRange) =>
        tables.getTablesBySubunitId(unitId, sheetId).find((table) => Rectangle.contains(table.getRange(), range));

    return {
        resolve(unitId, sheetId, range) {
            const table = findTable(unitId, sheetId, range);
            return table && resolveReference(table, range);
        },
        watch(unitId, subUnitId, source, callback) {
            const subscriptions = new DisposableCollection();
            let sheetId = subUnitId;
            let range = source;
            let tableId: string | undefined;
            let hasHeader: boolean | undefined;

            const bind = (table: Table, event?: ITableRangeChangedEvent) => {
                const before = range;
                const previousHasHeader = hasHeader;
                const next = event ? resizeReference(table, before, event) : before;
                const reference = resolveReference(table, next);
                if (!event && !reference) return;
                tableId = reference ? table.getId() : undefined;
                hasHeader = reference?.hasHeader;
                sheetId = table.getSubunitId();
                range = reference?.range ?? next;
                // Keep the local anchor in sync without publishing a second worksheet adjustment.
                if (event?.fromWorksheet) return;
                callback({
                    before,
                    after: range,
                    subUnitId: sheetId,
                    previousHasHeader,
                    hasHeader,
                    isFullWidth: spansWidth(before, event?.oldRange ?? table.getRange()),
                    rowIndex: event?.rowIndex,
                    columnIndex: event?.columnIndex,
                });
            };

            subscriptions.add(tables.tableAdd$.subscribe((event) => {
                if (tableId || event.unitId !== unitId || event.subUnitId !== sheetId) return;
                const table = tables.getTable(unitId, event.tableId);
                if (table) bind(table);
            }));
            subscriptions.add(tables.tableDelete$.subscribe((event) => {
                if (event.unitId !== unitId || event.tableId !== tableId) return;
                tableId = undefined;
                hasHeader = undefined;
                // Conversion keeps the rectangle but can turn a previously excluded total into data.
                callback({ before: range, after: range, subUnitId: sheetId });
            }));
            subscriptions.add(tables.tableRangeChanged$.subscribe((event) => {
                if (event.unitId !== unitId || (event.oldSubUnitId ?? event.subUnitId) !== sheetId) return;
                // A retained reference can become eligible again when the Table grows back around it.
                if (!tableId) {
                    if (event.fromWorksheet || event.subUnitId !== sheetId || !Rectangle.contains(event.range, range)) return;
                    const table = tables.getTable(unitId, event.tableId);
                    if (table) bind(table);
                    return;
                }
                if (event.tableId !== tableId) return;
                const table = tables.getTable(unitId, event.tableId);
                if (table) bind(table, event);
            }));
            const initial = findTable(unitId, sheetId, range);
            const reference = initial && resolveReference(initial, range);
            if (reference) {
                tableId = initial?.getId();
                hasHeader = reference.hasHeader;
                range = reference.range;
                if (!Rectangle.equals(source, range)) callback({ before: source, after: range, subUnitId: sheetId, hasHeader: reference.hasHeader });
            }
            return subscriptions;
        },
    };
}
