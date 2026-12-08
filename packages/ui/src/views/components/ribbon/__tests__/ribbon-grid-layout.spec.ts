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

import { describe, expect, it } from 'vitest';
import type { IMenuSchema } from '../../../../services/menu/menu-manager.service';
import { MenuItemType } from '../../../../services/menu/menu';
import { groupRibbonOverflowItems, placeRibbonGridItems } from '../ribbon-grid-layout';

function item(key: string, row: number, column: number, icon?: string): IMenuSchema {
    return { key, order: 0, item: { id: key, type: MenuItemType.BUTTON, icon }, gridLayout: { row, column } };
}

describe('ribbon grid layout', () => {
    it('keeps visual reading order and related icon controls together in More', () => {
        const items = [
            item('font', 1, 1),
            item('size', 1, 2),
            item('increase', 1, 3, 'Increase'),
            item('decrease', 1, 4, 'Decrease'),
            item('text-color', 2, 3, 'TextColor'),
            item('fill', 2, 2, 'Fill'),
            item('border', 2, 1, 'Border'),
        ];
        expect(groupRibbonOverflowItems(items).map((group) => group.map((child) => child.key))).toEqual([
            ['font', 'size'],
            ['increase', 'decrease'],
            ['border', 'fill', 'text-color'],
        ]);
    });

    it('fills a missing top row and combines sparse columns when plugins are hidden', () => {
        const filter = item('filter', 2, 1);
        const table = item('table', 1, 3);
        expect(placeRibbonGridItems([filter])).toMatchObject([{ item: filter, row: 1, column: 1 }]);
        expect(placeRibbonGridItems([filter, table])).toMatchObject([
            { item: filter, row: 1, column: 1 },
            { item: table, row: 2, column: 1 },
        ]);
    });

    it('keeps automatic commands after file actions when print shares an occupied slot', () => {
        const merge = { ...item('merge', 1, 2), gridLayout: { row: 1, column: 2, rowSpan: 2 } };
        const print = { ...item('print', 1, 2), gridLayout: merge.gridLayout };
        const file = { ...item('file', 1, 3), gridLayout: { row: 1, column: 3, rowSpan: 2 } };
        const shortcuts = { key: 'shortcuts', order: 1 };
        const search = { key: 'search', order: 2 };
        for (const actions of [[merge, file], [merge, print, file]]) {
            const positions = placeRibbonGridItems([...actions, shortcuts, search]);
            expect(positions.map(({ item }) => item.key)).toEqual([...actions, shortcuts, search].map((item) => item.key));
            expect(positions.slice(-2)).toMatchObject([
                { row: 1, column: actions.length + 1 },
                { row: 2, column: actions.length + 1 },
            ]);
        }
    });

    it('fills the gap under the date from the next column without resizing or reversing icons', () => {
        const entries = [
            item('checkbox', 1, 1),
            item('dropdown', 2, 1),
            item('date', 1, 2),
            item('data-bar', 1, 3),
            item('icon-set', 2, 3),
        ];
        const positions = placeRibbonGridItems(entries);
        expect(positions.map(({ item, row, column, rowSpan, columnSpan }) => [item.key, row, column, rowSpan, columnSpan])).toEqual([
            ['checkbox', 1, 1, 1, 1],
            ['date', 1, 2, 1, 1],
            ['data-bar', 1, 3, 1, 1],
            ['dropdown', 2, 1, 1, 1],
            ['icon-set', 2, 2, 1, 1],
        ]);
    });

    it('uses the remaining slots under a wide field before starting another column', () => {
        const field = { ...item('font', 1, 1), gridLayout: { row: 1, column: 1, columnSpan: 3 } };
        const bold = item('bold', 2, 1);
        const increase = item('increase', 1, 4);
        const decrease = item('decrease', 2, 4);
        const placements = placeRibbonGridItems([field, bold, increase, decrease]);
        expect(placements[0]).toMatchObject({ item: field, row: 1, column: 1, columnSpan: 3 });
        expect(placements.slice(1).map(({ row, column }) => [row, column])).toEqual([[2, 1], [2, 2], [2, 3]]);
    });

    it('backfills a hole before a two-row button with a later extension', () => {
        const large = { ...item('large', 1, 2), gridLayout: { row: 1, column: 2, rowSpan: 2, iconSize: 24 } };
        const extension = { key: 'extension', order: 2 };
        expect(placeRibbonGridItems([item('first', 1, 1), large, extension])).toMatchObject([
            { row: 1, column: 1 },
            { item: large, row: 1, column: 2, rowSpan: 2, iconSize: 24 },
            { item: extension, row: 2, column: 1, rowSpan: 1 },
        ]);
    });

    it('moves a spanning field with its formatting controls when leading columns disappear', () => {
        const font = { ...item('font', 1, 3), gridLayout: { row: 1, column: 3, columnSpan: 2, width: 120 } };
        const bold = item('bold', 2, 3);
        const italic = item('italic', 2, 4);
        expect(placeRibbonGridItems([bold, italic, font])).toMatchObject([
            { item: font, row: 1, column: 1, columnSpan: 2, width: 120 },
            { item: bold, row: 2, column: 1 },
            { item: italic, row: 2, column: 2 },
        ]);
    });

    it('preserves every item when an extension has no placement or overlaps another control', () => {
        const items = [item('first', 1, 1), item('overlap', 1, 1), { key: 'extension', order: 2 }];
        const placements = placeRibbonGridItems(items);
        expect(placements.map(({ item, row, column }) => [item.key, row, column])).toEqual([
            ['first', 1, 1],
            ['extension', 1, 2],
            ['overlap', 2, 1],
        ]);
    });
});
