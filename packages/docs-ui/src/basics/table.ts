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

import type { Nullable } from '@univerjs/core';
import type {
    IDocumentSkeletonCached,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonRow,
    IDocumentSkeletonTable,
} from '@univerjs/engine-render';
import { getLastColumn } from '@univerjs/engine-render';

export function findTableAfterLine(line: IDocumentSkeletonLine, page: IDocumentSkeletonPage) {
    const { ed } = line;
    const { skeTables } = page;

    let table = null;

    for (const t of skeTables.values()) {
        if (t.st === ed + 1) {
            table = t;
            break;
        }
    }

    return table;
}

function isEmptyCellPage(cell: IDocumentSkeletonPage) {
    return cell.sections[0].columns[0].lines.length === 0;
}

export function findBellowCell(cell: IDocumentSkeletonPage): Nullable<IDocumentSkeletonPage> {
    const row = cell.parent as IDocumentSkeletonRow;
    const table = row?.parent as IDocumentSkeletonTable;

    const tableId = table?.tableId;

    if (row == null || table == null) {
        return;
    }

    const col = row.cells.indexOf(cell);

    let bellowRow = table.rows[table.rows.indexOf(row) + 1];

    if (bellowRow == null) {
        if (tableId.indexOf('#-#')) {
            const [id, index] = tableId.split('#-#');
            const pages = (table.parent?.parent as IDocumentSkeletonCached)?.pages;
            const nextTableId = `${id}#-#${Number.parseInt(index) + 1}`;

            if (pages) {
                for (const page of pages) {
                    const { skeTables } = page;
                    if (skeTables.has(nextTableId)) {
                        const nextTable = skeTables.get(nextTableId);
                        if (nextTable?.rows.length) {
                            bellowRow = nextTable.rows.find((r) => !r.isRepeatRow)!;
                            break;
                        }
                    }
                }
            }
        }
    }

    if (bellowRow != null) {
        const cell = bellowRow.cells[col];

        return isEmptyCellPage(cell) ? findBellowCell(cell) : cell;
    }
}

export function findAboveCell(cell: IDocumentSkeletonPage): Nullable<IDocumentSkeletonPage> {
    const row = cell.parent as IDocumentSkeletonRow;
    const table = row?.parent as IDocumentSkeletonTable;

    if (row == null || table == null) {
        return;
    }

    let aboveRow = table.rows[table.rows.indexOf(row) - 1];

    const col = row.cells.indexOf(cell);

    if (aboveRow == null || aboveRow.isRepeatRow) {
        if (table.tableId.indexOf('#-#')) {
            const [id, index] = table.tableId.split('#-#');
            const pages = (table.parent?.parent as IDocumentSkeletonCached)?.pages;
            const nextTableId = `${id}#-#${Number.parseInt(index) - 1}`;
            if (pages) {
                for (const page of pages) {
                    const { skeTables } = page;
                    if (skeTables.has(nextTableId)) {
                        const nextTable = skeTables.get(nextTableId);
                        if (nextTable?.rows.length) {
                            aboveRow = nextTable.rows[nextTable.rows.length - 1];
                            break;
                        }
                    }
                }
            }
        }
    }

    if (aboveRow != null) {
        const cell = aboveRow.cells[col];

        return isEmptyCellPage(cell) ? findAboveCell(cell) : cell;
    }
}

export function findTableBeforeLine(line: IDocumentSkeletonLine, page: IDocumentSkeletonPage) {
    const { st } = line;
    const { skeTables } = page;

    let table = null;

    for (const t of skeTables.values()) {
        if (t.ed === st - 1) {
            table = t;
            break;
        }
    }

    return table;
}

export function firstLineInCell(cell: IDocumentSkeletonPage) {
    const firstLine = cell.sections[0].columns[0].lines[0];

    return firstLine;
}

export function lastLineInCell(cell: IDocumentSkeletonPage) {
    const lastColumn = getLastColumn(cell);
    const lastLine = lastColumn.lines[lastColumn.lines.length - 1];

    return lastLine;
}
