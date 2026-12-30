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
import type { ITableAddedEvent, ITableRangeChangedEvent } from '../types/type';

function spansWidth(source: IRange, bounds: IRange) {
    return source.startColumn === bounds.startColumn && source.endColumn === bounds.endColumn;
}

function resolveReference(table: Table, source: IRange, restoreWidth = false, bound = false): (ITableRangeReference & { emptyBody?: boolean }) | undefined {
    const bounds = table.getRange();
    const body = table.getTableFilterRange();
    // Only a live binding can span an empty body. A new header-only selection stays ordinary.
    const emptyBody = body.startRow > body.endRow;
    if ((!bound && emptyBody) || !Rectangle.contains(bounds, source)
        || (source.startRow !== bounds.startRow && source.startRow !== body.startRow)
        || (source.endRow !== bounds.endRow && source.endRow !== body.endRow)) {
        return;
    }

    // A full-width source drops totals from the reference. A subset keeps an explicitly selected total.
    const full = restoreWidth || spansWidth(source, bounds);
    return {
        range: full ? { ...source, startColumn: bounds.startColumn, endColumn: bounds.endColumn, endRow: body.endRow } : { ...source },
        headerVisible: table.isShowHeader(),
        hasHeader: source.startRow < body.startRow,
        dataEndRow: body.endRow,
        ...(emptyBody && { emptyBody }),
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

    // Only a move translates the selected cells. Resizing from the left changes the Table boundary.
    const offset = event.oldSubUnitId === undefined ? 0 : range.startColumn - oldRange.startColumn;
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
    if (startColumn > endColumn || startColumn < range.startColumn || endColumn > range.endColumn) return { ...source };
    const endRow = source.endRow === oldRange.endRow ? range.endRow : body.endRow;
    return { ...source, startRow, endRow, startColumn, endColumn };
}

function findReference(tables: TableManager, unitId: string, sheetId: string, range: IRange) {
    const table = tables.getTablesBySubunitId(unitId, sheetId).find((item) => Rectangle.contains(item.getRange(), range));
    if (!table) return;
    const reference = resolveReference(table, range);
    return reference && { tableId: table.getId(), reference };
}

export function createTableRangeProvider(tables: TableManager): ITableRangeProvider {
    return {
        resolve: (unitId, sheetId, range) => findReference(tables, unitId, sheetId, range)?.reference,
        watch(unitId, subUnitId, source, callback, getCurrentRange) {
            const subscriptions = new DisposableCollection();
            const initial = findReference(tables, unitId, subUnitId, source);
            let sheetId = subUnitId;
            let range = initial?.reference.range ?? source;
            let tableId = initial?.tableId;
            let hasHeader = initial?.reference.hasHeader;
            let detachedFullWidthId: string | undefined;

            const bind = (table: Table, event?: ITableRangeChangedEvent) => {
                const before = range;
                const previousHasHeader = hasHeader;
                const restoring = !event && table.getId() === detachedFullWidthId;
                const next = event ? resizeReference(table, before, event) : before;
                const reference = resolveReference(table, next, restoring, tableId === table.getId());
                if (!event && !reference) return;
                tableId = reference ? table.getId() : undefined;
                hasHeader = reference?.hasHeader;
                sheetId = table.getSubunitId();
                range = reference?.range ?? next;
                callback({
                    before,
                    after: range,
                    subUnitId: sheetId,
                    previousHasHeader,
                    hasHeader,
                    isFullWidth: restoring || spansWidth(before, event?.oldRange ?? table.getRange()),
                    rowIndex: event?.rowIndex,
                    columnIndex: event?.columnIndex,
                    ...(event?.fromWorksheet && { fromWorksheet: true }),
                    ...(reference?.emptyBody && { emptyBody: true }),
                });
            };

            const match = (event: ITableAddedEvent | ITableRangeChangedEvent) => {
                if (tableId || event.unitId !== unitId || event.subUnitId !== sheetId) return;
                // Undo can recreate a Table after a worksheet edit but before the deferred rebind.
                range = getCurrentRange?.() ?? range;
                if (!Rectangle.contains(event.range, range)) return;
                const table = tables.getTable(unitId, event.tableId);
                if (table) bind(table);
            };

            subscriptions.add(tables.tableAdd$.subscribe(match));
            subscriptions.add(tables.tableDelete$.subscribe((event) => {
                if (event.unitId !== unitId || event.tableId !== tableId) return;
                // A worksheet insertion at either edge leaves an ordinary reference outside the new cells.
                // Keep full width only for a synchronous rebuild of this same Table.
                if (spansWidth(range, event.range)) {
                    detachedFullWidthId = tableId;
                    queueMicrotask(() => {
                        detachedFullWidthId = undefined;
                    });
                }
                tableId = undefined;
                hasHeader = undefined;
                // Conversion keeps the rectangle but can turn a previously excluded total into data.
                callback({ before: range, after: range, subUnitId: sheetId });
            }));
            subscriptions.add(tables.tableRangeChanged$.subscribe((event) => {
                if (event.unitId !== unitId || (event.oldSubUnitId ?? event.subUnitId) !== sheetId) return;
                // A retained reference can become eligible again when the Table grows back around it.
                if (!tableId && !event.fromWorksheet) return match(event);
                if (event.tableId !== tableId) return;
                const table = tables.getTable(unitId, event.tableId);
                if (table) bind(table, event);
            }));
            if (!Rectangle.equals(source, range)) callback({ before: source, after: range, subUnitId: sheetId, hasHeader });
            return {
                dispose: () => subscriptions.dispose(),
                getTableRange: () => tableId ? tables.getTable(unitId, tableId)?.getRange() : undefined,
            };
        },
    };
}
