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
import { CellValueType, ObjectMatrix } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { MultiAreaReferenceObject } from '../../engine/reference-object/multi-area-reference-object';
import { RangeReferenceObject } from '../../engine/reference-object/range-reference-object';
import { createFunctionTestBed } from '../../functions/__tests__/create-function-test-bed';
import { IFormulaCurrentConfigService } from '../../services/current-data.service';
import { ISheetRowFilteredService } from '../../services/sheet-row-filtered.service';
import { ErrorType } from '../error-type';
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

function collectFilteredRows(endRow: number, isFiltered: (row: number) => boolean): number[] {
    const { get, sheetId, unitId, univer } = createFunctionTestBed();
    const filter = get(ISheetRowFilteredService).register((_unitId, _sheetId, row) => isFiltered(row));
    try {
        return get(IFormulaCurrentConfigService).getFilteredOutRows(unitId, sheetId, 0, endRow);
    } finally {
        filter.dispose();
        univer.dispose();
    }
}

function countFilteredRowReads(rows: number[]): () => number {
    let reads = 0;
    rows.forEach((row, index) => {
        Object.defineProperty(rows, index, {
            get() {
                reads++;
                return row;
            },
        });
    });
    return () => reads;
}

describe('getArrayValuesByAggregateIgnoreOptions filtered rows', () => {
    it('bounds the number of filtered-row reads across a dense range', () => {
        const rowCount = 512;
        const cells = new ObjectMatrix<ICellData>();
        for (let row = 0; row < rowCount; row++) {
            cells.setValue(row, 0, { v: row });
        }

        const filteredRows = collectFilteredRows(rowCount - 1, (row) => row % 2 === 0);
        const getReadCount = countFilteredRowReads(filteredRows);
        const reference = createReference(cells, 0, rowCount - 1);
        reference.setFilteredOutRows(filteredRows);

        const values = getArrayValuesByAggregateIgnoreOptions(reference);
        expect(values).toEqual(Array.from({ length: rowCount / 2 }, (_, index) => index * 2 + 1));
        expect(getReadCount()).toBeLessThanOrEqual(rowCount * Math.ceil(Math.log2(filteredRows.length + 1)));
    });

    it('only reads the rows needed for the first lookup when a visible error stops traversal', () => {
        const endRow = 512;
        const cells = new ObjectMatrix<ICellData>({
            0: { 0: { v: ErrorType.NA, t: CellValueType.STRING } },
        });
        const filteredRows = collectFilteredRows(endRow, (row) => row > 0);
        const getReadCount = countFilteredRowReads(filteredRows);
        const reference = createReference(cells, 0, endRow);
        reference.setFilteredOutRows(filteredRows);

        const result = getArrayValuesByAggregateIgnoreOptions(reference);
        expect(Array.isArray(result) ? result : result.getValue()).toBe(ErrorType.NA);
        expect(getReadCount()).toBeLessThanOrEqual(Math.ceil(Math.log2(filteredRows.length + 1)));
    });

    it.each([
        ['engine-generated ascending rows', () => collectFilteredRows(4, (row) => row % 2 === 0)],
        ['caller-supplied unsorted rows', () => [4, 0, 2, 2]],
    ] as const)('excludes %s across reversed areas and repeated columns', (_name, getFilteredRows) => {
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
        const filteredRows = getFilteredRows();
        const originalRows = [...filteredRows];
        reference.setFilteredOutRows(filteredRows);

        expect(getArrayValuesByAggregateIgnoreOptions(reference)).toEqual([7, 8, 3, 4]);
        expect(filteredRows).toEqual(originalRows);
    });
});
