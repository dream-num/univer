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

import type { ICellData } from '@univerjs/core';
import { ObjectMatrix } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { MultiAreaReferenceObject } from '../../engine/reference-object/multi-area-reference-object';
import { RangeReferenceObject } from '../../engine/reference-object/range-reference-object';
import { getArrayValuesByAggregateIgnoreOptions } from '../statistical';

function createReference(cellData: ObjectMatrix<ICellData>, startRow: number, endRow: number, endColumn = 0) {
    const reference = new RangeReferenceObject({ startRow, endRow, startColumn: 0, endColumn });
    reference.setDefaultUnitId('book');
    reference.setDefaultSheetId('sheet');
    reference.setUnitData({
        book: {
            sheet: { cellData, rowCount: endRow + 1, columnCount: endColumn + 1, rowData: {}, columnData: {} },
        },
    });
    return reference;
}

describe('getArrayValuesByAggregateIgnoreOptions filtered rows', () => {
    it('bounds the number of filtered-row reads across a dense range', () => {
        const rowCount = 512;
        const cells = new ObjectMatrix<ICellData>();
        const filteredRows: number[] = [];
        for (let row = 0; row < rowCount; row++) {
            cells.setValue(row, 0, { v: row });
            if (row % 2 === 0) {
                filteredRows.push(row);
            }
        }

        let rowReads = 0;
        const reference = createReference(cells, 0, rowCount - 1);
        reference.setFilteredOutRows(new Proxy(filteredRows, {
            get(target, key, receiver) {
                if (typeof key === 'string' && /^\d+$/.test(key)) {
                    rowReads++;
                }
                return Reflect.get(target, key, receiver);
            },
        }));

        const values = getArrayValuesByAggregateIgnoreOptions(reference);
        expect(values).toEqual(Array.from({ length: rowCount / 2 }, (_, index) => index * 2 + 1));
        // Leave room for a sortedness pass and cursor advancement. Rescanning the
        // list for each cell would read tens of thousands of row indices.
        expect(rowReads).toBeLessThan(rowCount * 8);
    });

    it('excludes the requested rows across reversed areas and repeated columns', () => {
        const cells = new ObjectMatrix<ICellData>({
            0: { 0: { v: 1 }, 1: { v: 2 } },
            1: { 0: { v: 3 }, 1: { v: 4 } },
            2: { 0: { v: 5 }, 1: { v: 6 } },
            3: { 0: { v: 7 }, 1: { v: 8 } },
            4: { 0: { v: 9 }, 1: { v: 10 } },
        });
        const lower = createReference(cells, 3, 4, 1);
        const upper = createReference(cells, 0, 2, 1);
        const reference = new MultiAreaReferenceObject('', [[lower], [upper]]);
        const filteredRows = [4, 0, 2, 2];
        reference.setFilteredOutRows(filteredRows);

        expect(getArrayValuesByAggregateIgnoreOptions(reference)).toEqual([7, 8, 3, 4]);
        expect(filteredRows).toEqual([4, 0, 2, 2]);
    });
});
