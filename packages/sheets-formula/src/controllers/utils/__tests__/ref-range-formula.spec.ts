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

import type { IFormulaDataItem } from '@univerjs/engine-formula';
import { SetRangeValuesMutation } from '@univerjs/sheets';
import { describe, expect, it } from 'vitest';
import {
    formulaDataItemToCellData,
    formulaDataToCellData,
    FormulaReferenceMoveType,
    getFormulaReferenceMoveUndoRedo,
    isFormulaDataItem,
} from '../ref-range-formula';

describe('Ref range formula test', () => {
    describe('Util function', () => {
        it('Function formulaDataItemToCellData', () => {
            let formulaDataItem: IFormulaDataItem = {
                f: '=SUM(1)',
            };

            let result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({
                f: '=SUM(1)',
                si: null,
            });

            formulaDataItem = {
                f: '',
                si: 'id1',
            };

            result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({
                si: 'id1',
                f: null,
            });

            formulaDataItem = {
                f: '=SUM(1)',
                si: 'id1',
            };

            result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({
                f: '=SUM(1)',
                si: 'id1',
            });

            formulaDataItem = {
                f: '=SUM(1)',
                si: 'id1',
                x: 0,
                y: 0,
            };

            result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({
                f: '=SUM(1)',
                si: 'id1',
            });

            formulaDataItem = {
                f: '=SUM(1)',
                si: 'id1',
                x: 0,
                y: 1,
            };

            result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({
                si: 'id1',
                f: null,
            });

            formulaDataItem = {
                f: '',
                si: '',
                x: 0,
                y: 1,
            };

            result = formulaDataItemToCellData(formulaDataItem);

            expect(result).toStrictEqual({ f: null, si: null });
        });

        it('Function formulaDataToCellData', () => {
            const formulaData = {
                0: {
                    0: {
                        f: '=SUM(1)',
                    },
                    1: {
                        f: '',
                        si: 'id1',
                    },
                    2: {
                        f: '=SUM(1)',
                        si: 'id2',
                        x: 0,
                        y: 1,
                    },
                    3: null,
                },
            };

            const cellData = {
                0: {
                    0: {
                        f: '=SUM(1)',
                        si: null,
                    },
                    1: {
                        f: null,
                        si: 'id1',
                    },
                    2: {
                        f: null,
                        si: 'id2',
                    },
                    3: {
                        f: null,
                        si: null,
                    },
                },
            };
            expect(formulaDataToCellData(formulaData)).toStrictEqual(cellData);
        });

        it('isFormulaDataItem', () => {
            expect(isFormulaDataItem({ f: '=SUM(1)' })).toBeTruthy();
            expect(isFormulaDataItem({ f: '' })).toBeFalsy();
            expect(isFormulaDataItem({ f: '', si: 'id1' })).toBeTruthy();
            expect(isFormulaDataItem({ f: '', si: undefined })).toBeFalsy();
        });
    });
});

describe('formula mutations for structural changes', () => {
    it('rewrites references in place, skips unchanged formulas, and preserves moved shared formula followers', () => {
        const oldFormulaData = {
            book: {
                sheet: {
                    0: { 0: { f: '=A3' }, 1: { f: '=1' } },
                    2: { 0: { f: '=A1', si: 'shared' } },
                    3: { 0: { f: '=A1', si: 'shared', y: 1 } },
                },
            },
        };
        const newFormulaData = { book: { sheet: { 0: { 0: { f: '=A4' } } } } };
        const { undos, redos } = getFormulaReferenceMoveUndoRedo(oldFormulaData, newFormulaData, {
            unitId: 'book',
            sheetId: 'sheet',
            type: FormulaReferenceMoveType.InsertRow,
            range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: 1 },
        });

        expect(redos).toStrictEqual([{
            id: SetRangeValuesMutation.id,
            params: {
                unitId: 'book',
                subUnitId: 'sheet',
                cellValue: {
                    0: { 0: { f: '=A4', si: null } },
                    2: { 0: { f: null, si: null } },
                    3: { 0: { f: '=A1', si: 'shared' } },
                    4: { 0: { f: null, si: 'shared' } },
                },
            },
        }]);
        expect(undos).toStrictEqual([{
            id: SetRangeValuesMutation.id,
            params: {
                unitId: 'book',
                subUnitId: 'sheet',
                cellValue: {
                    0: { 0: { f: '=A3', si: null } },
                    2: { 0: { f: '=A1', si: 'shared' } },
                    3: { 0: { f: null, si: 'shared' } },
                    4: { 0: { f: null, si: null } },
                },
            },
        }]);
    });

    it('clears a removed formula and restores it on undo', () => {
        const { undos, redos } = getFormulaReferenceMoveUndoRedo({ book: { sheet: { 1: { 0: { f: '=A1' } } } } }, {}, {
            unitId: 'book',
            sheetId: 'sheet',
            type: FormulaReferenceMoveType.RemoveRow,
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 0 },
        });

        expect(redos).toStrictEqual([{
            id: SetRangeValuesMutation.id,
            params: { unitId: 'book', subUnitId: 'sheet', cellValue: { 1: { 0: { f: null, si: null } } } },
        }]);
        expect(undos).toStrictEqual([{
            id: SetRangeValuesMutation.id,
            params: { unitId: 'book', subUnitId: 'sheet', cellValue: { 1: { 0: { f: '=A1', si: null } } } },
        }]);
    });
});
