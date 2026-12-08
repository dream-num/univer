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

import type { IMenuSchema } from '../../../services/menu/menu-manager.service';

const RIBBON_GRID_ROWS = 2;

export interface IRibbonGridPlacement {
    item: IMenuSchema;
    row: number;
    column: number;
    rowSpan: number;
    columnSpan: number;
    showLabel: boolean;
    width?: number;
    minWidth?: number;
    iconSize?: number;
}

export function placeRibbonGridItems(items: IMenuSchema[]): IRibbonGridPlacement[] {
    const preferred = new Map<number, [IRibbonGridPlacement[], IRibbonGridPlacement[]]>();
    const automatic: IRibbonGridPlacement[] = [];
    const placements: IRibbonGridPlacement[] = [];

    for (const item of items) {
        let layout = item.gridLayout;
        if (layout && !isValidGridGeometry(layout)) {
            globalThis.console.warn(`[RibbonGrid] Invalid gridLayout for "${item.key}"; using fallback placement.`);
            layout = undefined;
        }

        const { rowSpan, columnSpan, showLabel, ...geometry } = layout ?? { row: 1, column: 1 };
        const entry = {
            ...geometry,
            item,
            rowSpan: rowSpan ?? 1,
            columnSpan: columnSpan ?? 1,
            showLabel: showLabel ?? false,
        };
        if (layout) {
            const rows = preferred.get(layout.column) ?? [[], []];
            rows[layout.row - 1].push(entry);
            preferred.set(layout.column, rows);
        } else {
            automatic.push(entry);
        }
    }

    function firstFreeColumn(entry: IRibbonGridPlacement, row: number) {
        let column = 1;
        for (const other of placements) {
            if (other.column >= column + entry.columnSpan) break;
            if (other.row < row + entry.rowSpan && row < other.row + other.rowSpan) {
                column = Math.max(column, other.column + other.columnSpan);
            }
        }
        return column;
    }

    function place(entry: IRibbonGridPlacement) {
        const top = firstFreeColumn(entry, 1);
        const bottom = entry.rowSpan === 1 ? firstFreeColumn(entry, 2) : Infinity;
        const row = top <= bottom ? 1 : 2;
        const column = Math.min(top, bottom);

        // Keep the occupied rectangles in column order so later controls can find gaps before them.
        const next = placements.findIndex((other) => other.column > column);
        placements.splice(next < 0 ? placements.length : next, 0, { ...entry, row, column });
    }

    for (const [, [top, bottom]] of Array.from(preferred).sort(([a], [b]) => a - b)) {
        // When a pair follows a gap, take the icon belonging to the open row first.
        while (top.length && bottom.length) {
            const next = firstFreeColumn(top[0], 1) <= firstFreeColumn(bottom[0], 2) ? top : bottom;
            place(next.shift()!);
        }
        top.forEach(place);
        bottom.forEach(place);
    }
    automatic.forEach(place);

    return placements.sort((a, b) => a.row - b.row || a.column - b.column);
}

function isValidGridGeometry(layout: NonNullable<IMenuSchema['gridLayout']>) {
    const rowSpan = layout.rowSpan ?? 1;
    const columnSpan = layout.columnSpan ?? 1;
    return [layout.row, layout.column, rowSpan, columnSpan].every((value) => Number.isSafeInteger(value) && value > 0)
        && Number.isSafeInteger(layout.column + columnSpan)
        && layout.row + rowSpan - 1 <= RIBBON_GRID_ROWS
        && (layout.width === undefined || (Number.isFinite(layout.width) && layout.width > 0))
        && (layout.minWidth === undefined || (Number.isFinite(layout.minWidth) && layout.minWidth > 0 && layout.minWidth <= (layout.width ?? 0)))
        && (layout.iconSize === undefined || (Number.isFinite(layout.iconSize) && layout.iconSize > 0));
}

export function groupRibbonOverflowItems(items: IMenuSchema[]): IMenuSchema[][] {
    const placements = placeRibbonGridItems(items);
    const groups: IMenuSchema[][] = [];
    placements.forEach((placement, index) => {
        const previous = placements[index - 1];
        if (!previous || placement.row !== previous.row || Boolean(placement.item.item?.icon) !== Boolean(previous.item.item?.icon)) {
            groups.push([]);
        }
        groups[groups.length - 1].push(placement.item);
    });
    return groups;
}
