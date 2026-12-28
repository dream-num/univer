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

import type { IRange, IWorkbookData } from '@univerjs/core';
import type { EffectRefRangeParams } from '@univerjs/sheets';
import { Direction, ICommandService, LocaleType, RANGE_TYPE, Rectangle } from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    EffectRefRangId,
    InsertColCommand,
    MoveRangeCommand,
    RemoveColCommand,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ITestBed } from './util';
import { FormulaRefRangeService } from '../formula-ref-range.service';
import { createCommandTestBed } from './util';

const MoveRangeCommandId = 'sheet.command.move-range';

function createMultiSheetWorkbookData(): IWorkbookData {
    return {
        id: 'test',
        appVersion: '3.0.0-alpha',
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                cellData: {
                    0: {
                        0: {
                            v: 1,
                        },
                    },
                },
            },
            sheet2: {
                id: 'sheet2',
                name: 'Sheet2',
                cellData: {
                    0: {
                        0: {
                            v: 2,
                        },
                    },
                },
            },
        },
        locale: LocaleType.ZH_CN,
        name: '',
        sheetOrder: ['sheet1', 'sheet2'],
        styles: {},
    };
}

describe('FormulaRefRangeService', () => {
    let testBed: ITestBed;

    beforeEach(() => {
        testBed = createCommandTestBed();
    });

    afterEach(() => {
        testBed.univer.dispose();
    });

    it('transform formula string with move range', () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);
        const resFormula = formulaRefRangeService.transformFormulaByEffectCommand(
            'test',
            'sheet1',
            '=SUM(A1)',
            {
                id: MoveRangeCommandId,
                params: {
                    fromRange: {
                        startRow: 0,
                        endRow: 1,
                        startColumn: 0,
                        endColumn: 1,
                    },
                    toRange: {
                        startRow: 2,
                        endRow: 2,
                        startColumn: 1,
                        endColumn: 1,
                    },
                },
            }
        );

        expect(resFormula).toBe('=SUM(B3)');
    });

    it('not transform formula string with move range', () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);
        const resFormula = formulaRefRangeService.transformFormulaByEffectCommand(
            'test',
            'sheet1',
            '=SUM(A1:A10)',
            {
                id: MoveRangeCommandId,
                params: {
                    fromRange: {
                        startRow: 0,
                        endRow: 1,
                        startColumn: 0,
                        endColumn: 1,
                    },
                    toRange: {
                        startRow: 2,
                        endRow: 2,
                        startColumn: 1,
                        endColumn: 1,
                    },
                },
            }
        );

        expect(resFormula).toBe('=SUM(A1:A10)');
    });

    it('only transforms references on the current sheet', () => {
        testBed.univer.dispose();
        testBed = createCommandTestBed(createMultiSheetWorkbookData());

        const formulaRefRangeService = testBed.get(FormulaRefRangeService);
        const resFormula = formulaRefRangeService.transformFormulaByEffectCommand(
            'test',
            'sheet1',
            '=SUM(Sheet2!A1)+SUM(A1)',
            {
                id: MoveRangeCommandId,
                params: {
                    fromRange: {
                        startRow: 0,
                        endRow: 1,
                        startColumn: 0,
                        endColumn: 1,
                    },
                    toRange: {
                        startRow: 2,
                        endRow: 2,
                        startColumn: 1,
                        endColumn: 1,
                    },
                },
            }
        );

        expect(resFormula).toBe('=SUM(Sheet2!A1)+SUM(B3)');
    });

    it('keeps unresolved references and still moves valid references in the same formula', () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        const result = formulaRefRangeService.transformFormulaByEffectCommand(
            'test',
            'sheet1',
            '=SUM(Missing!A1)+SUM(A1)',
            {
                id: MoveRangeCommandId,
                params: {
                    fromRange: {
                        startRow: 0,
                        endRow: 1,
                        startColumn: 0,
                        endColumn: 1,
                    },
                    toRange: {
                        startRow: 2,
                        endRow: 2,
                        startColumn: 1,
                        endColumn: 1,
                    },
                },
            }
        );

        expect(result).toBe('=SUM(Missing!A1)+SUM(B3)');
    });

    it('rewrites only matching sheet references in the same workbook and escapes the new name', () => {
        const service = testBed.get(FormulaRefRangeService);
        const formula = '=SUM([test]Sheet1!$A1:B$3)+[external]Sheet1!A1+Sheet1!A1+A1';
        const renamed = service.transformFormulaBySheetChange('test', formula, 'Sheet1', "O'Brien");
        expect(renamed).toBe("=SUM('[test]O''Brien'!$A1:B$3)+[external]Sheet1!A1+'O''Brien'!A1+A1");
        expect(service.transformFormulaBySheetChange('test', renamed, "O'Brien", null))
            .toBe('=SUM(#REF!)+[external]Sheet1!A1+#REF!+A1');
    });

    it('transform range formula string with move range', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 5,
                endRow: 10,
                startColumn: 5,
                endColumn: 5,
            }],
            ['=SUM(A1)'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            MoveRangeCommand.id,
            {
                fromRange: {
                    startRow: 0,
                    endRow: 1,
                    startColumn: 0,
                    endColumn: 1,
                },
                toRange: {
                    startRow: 2,
                    endRow: 2,
                    startColumn: 1,
                    endColumn: 1,
                },
            }
        );

        expect(newFormulas).toEqual(
            [
                { formulas: ['=SUM(A3)'], ranges: [{ startColumn: 5, endColumn: 5, startRow: 7, endRow: 10 }] },
                { formulas: ['=SUM(B3)'], ranges: [{ startColumn: 5, endColumn: 5, startRow: 5, endRow: 6 }] },
            ]
        );
    });

    it('not transform range formula string with move range', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 5,
                endRow: 10,
                startColumn: 5,
                endColumn: 5,
            }],
            ['=SUM(A1:A10)'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            MoveRangeCommand.id,
            {
                fromRange: {
                    startRow: 0,
                    endRow: 1,
                    startColumn: 0,
                    endColumn: 1,
                },
                toRange: {
                    startRow: 2,
                    endRow: 2,
                    startColumn: 1,
                    endColumn: 1,
                },
            }
        );

        expect(newFormulas).toEqual(
            [
                {
                    formulas: ['=SUM(A1:A10)'],
                    ranges: [{
                        startRow: 5,
                        endRow: 10,
                        startColumn: 5,
                        endColumn: 5,
                    }],
                },
            ]
        );
    });

    it('transform range formula string with delete col', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 5,
                endRow: 10,
                startColumn: 5,
                endColumn: 10,
            }],
            ['=A1'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            RemoveColCommand.id,
            {
                range: {
                    startColumn: 0,
                    endColumn: 1,
                    startRow: 0,
                    endRow: 9999,
                },
            }
        );

        expect(newFormulas).toEqual(
            [
                { formulas: ['=A1'], ranges: [{ startColumn: 5, endColumn: 8, startRow: 5, endRow: 10 }] },
                { formulas: ['=#REF!'], ranges: [{ startColumn: 3, endColumn: 4, startRow: 5, endRow: 10 }] },
            ]
        );
    });

    it('transform range formula string with insert col', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 5,
                endRow: 10,
                startColumn: 5,
                endColumn: 10,
            }],
            ['=A1'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            InsertColCommand.id,
            {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: {
                    startColumn: 0,
                    endColumn: 1,
                    startRow: 0,
                    endRow: 9999,
                },
                direction: Direction.LEFT,
            }
        );

        expect(newFormulas).toEqual(
            [
                {
                    formulas: ['=C1'],
                    ranges: [{ startColumn: 7, endColumn: 12, startRow: 5, endRow: 10 }],
                },
            ]
        );
    });

    it('keeps the inserted column covered when it is inserted inside the range', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 5,
                endRow: 10,
                startColumn: 5,
                endColumn: 10,
            }],
            ['=A1'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            InsertColCommand.id,
            {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: {
                    startColumn: 7,
                    endColumn: 7,
                    startRow: 0,
                    endRow: 9999,
                },
                direction: Direction.LEFT,
            }
        );

        expect(newFormulas).toEqual(
            [
                {
                    formulas: ['=C1'],
                    ranges: [{ startRow: 5, endRow: 10, startColumn: 8, endColumn: 11 }],
                },
                {
                    formulas: ['=A1'],
                    ranges: [{ startRow: 5, endRow: 10, startColumn: 5, endColumn: 7 }],
                },
            ]
        );
    });

    it('keeps a whole row range whole and unsplit when a column is inserted', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);

        let newFormulas: {
            formulas: string[];
            ranges: IRange[];
        }[] = [];

        formulaRefRangeService.registerRangeFormula(
            'test',
            'sheet1',
            [{
                startRow: 2,
                endRow: 2,
                startColumn: 0,
                endColumn: 9,
                rangeType: RANGE_TYPE.ROW,
            }],
            ['=A1'],
            (res) => {
                newFormulas = res;
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            InsertColCommand.id,
            {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: {
                    startColumn: 3,
                    endColumn: 3,
                    startRow: 0,
                    endRow: 9999,
                },
                direction: Direction.LEFT,
            }
        );

        expect(newFormulas).toEqual(
            [
                {
                    formulas: ['=A1'],
                    ranges: [{ startRow: 2, endRow: 2, startColumn: 0, endColumn: 10, rangeType: RANGE_TYPE.ROW }],
                },
            ]
        );
    });

    it('stops listening for range changes after registerFormula is disposed', async () => {
        const formulaRefRangeService = testBed.get(FormulaRefRangeService);
        const updatedFormulas: string[] = [];

        const disposable = formulaRefRangeService.registerFormula(
            'test',
            'sheet1',
            '=SUM(A1)',
            (formula) => {
                updatedFormulas.push(formula);
                return {
                    redos: [],
                    undos: [],
                };
            }
        );

        await testBed.get(ICommandService).executeCommand(
            MoveRangeCommand.id,
            {
                fromRange: {
                    startRow: 0,
                    endRow: 1,
                    startColumn: 0,
                    endColumn: 1,
                },
                toRange: {
                    startRow: 2,
                    endRow: 2,
                    startColumn: 1,
                    endColumn: 1,
                },
            }
        );

        disposable.dispose();

        await testBed.get(ICommandService).executeCommand(
            MoveRangeCommand.id,
            {
                fromRange: {
                    startRow: 0,
                    endRow: 1,
                    startColumn: 0,
                    endColumn: 1,
                },
                toRange: {
                    startRow: 2,
                    endRow: 2,
                    startColumn: 1,
                    endColumn: 1,
                },
            }
        );

        expect(updatedFormulas).toEqual(['=SUM(B3)']);
    });
});

interface IRuleGroup {
    formulas: string[];
    ranges: IRange[];
}

function column(startRow: number, endRow: number, index: number): IRange {
    return { startRow, endRow, startColumn: index, endColumn: index };
}

describe('rule formulas after structural edits', () => {
    let bed: ITestBed;

    beforeEach(() => {
        bed = createCommandTestBed({
            id: 'test',
            sheetOrder: ['summary', 'items'],
            sheets: {
                summary: { id: 'summary', name: 'Summary', cellData: {} },
                items: { id: 'items', name: 'Items', cellData: {} },
            },
            locale: LocaleType.EN_US,
            name: 'Rules',
            styles: {},
            appVersion: '1.0',
        });
    });
    afterEach(() => bed.univer.dispose());

    function edit(owner: string, ranges: IRange[], formulas: string[], command: EffectRefRangeParams) {
        let groups: IRuleGroup[] = [{ ranges, formulas }];
        bed.get(FormulaRefRangeService).registerRangeFormula('test', owner, ranges, formulas, (result) => {
            groups = result;
            return { redos: [], undos: [] };
        });
        bed.get(SheetInterceptorService).onCommandExecute(command);
        return groups;
    }

    function read(groups: IRuleGroup[], row: number, col: number) {
        const matches = groups.filter((group) => group.ranges.some((r) => Rectangle.contains(r, column(row, row, col))));
        expect(matches.length).toBeLessThanOrEqual(1);
        return matches.flatMap(({ formulas, ranges }) => formulas.map((f) => bed.get(LexerTreeBuilder)
            .moveFormulaRefOffset(f, col - ranges[0].startColumn, row - ranges[0].startRow)));
    }

    function rowEdit(row: number, insert = false): EffectRefRangeParams {
        const params = { unitId: 'test', subUnitId: 'items', range: { ...column(row, row, 0), endColumn: 25 } };
        return insert
            ? { id: EffectRefRangId.InsertRowCommandId, params: { ...params, direction: Direction.UP } }
            : { id: EffectRefRangId.RemoveRowCommandId, params };
    }

    it.each([
        [5, ['=#REF!>1', '=Items!D6>1', '=Items!D7>1', '=Items!D8>1']],
        [6, ['=Items!D6>1', '=#REF!>1', '=Items!D7>1', '=Items!D8>1']],
    ] as const)('updates only the hosts whose expanded reference intersects deleted row %i', (row, expected) => {
        const groups = edit('summary', [column(1, 4, 2)], ['=Items!D6>1'], rowEdit(row));
        expect([1, 2, 3, 4].map((r) => read(groups, r, 2)[0])).toEqual(expected);
    });

    it('keeps the host on the active sheet while updating references on the edited sheet', () => {
        const groups = edit('summary', [column(1, 4, 2)], ['=Items!D6', '=Items!$D$6'], rowEdit(0, true));
        expect(read(groups, 1, 2)).toEqual(['=Items!D7', '=Items!$D$7']);
        expect(read(groups, 4, 2)).toEqual(['=Items!D10', '=Items!$D$7']);
        expect(read(groups, 5, 2)).toEqual([]);
    });

    it('shrinks the far end of relative and mixed ranges on another sheet', () => {
        const groups = edit('summary', [column(1, 1, 10)], ['=COUNT(Items!H2:H10)', '=SUM(Items!$H2:H$10)'], rowEdit(6));
        expect(read(groups, 1, 10)).toEqual(['=COUNT(Items!H2:H9)', '=SUM(Items!$H2:H$9)']);
    });

    it.each([
        [false, ['=SUM(H2:H3)', '=SUM(H3:H5)']],
        [true, ['=SUM(H2:H5)', '=SUM(H3:H6)', '=SUM(H4:H6)', '=SUM(H5:H7)']],
    ] as const)('preserves each local validation interval when inserting a row is %s', (insert, expected) => {
        const groups = edit('items', [column(1, 3, 2)], ['=SUM(H2:H4)'], rowEdit(2, insert));
        expect(expected.map((_, i) => read(groups, i + 1, 2)[0])).toEqual(expected);
    });

    it('keeps references outside the sorted data pointing at their original addresses', () => {
        const groups = edit('summary', [column(1, 4, 2)], ['=Items!D6', '=Items!$D$6'], {
            id: EffectRefRangId.ReorderRangeCommandId,
            params: { unitId: 'test', subUnitId: 'items', range: column(1, 7, 3), order: { 1: 7, 2: 6, 3: 5, 4: 4, 5: 3, 6: 2, 7: 1 } },
        });
        expect(read(groups, 1, 2)).toEqual(['=Items!D6', '=Items!$D$6']);
    });

    it('retargets a cross-sheet cut only for references inside the source rectangle', () => {
        const groups = edit('summary', [column(1, 4, 2)], ['=Items!D6', '=Items!$D$6'], {
            id: EffectRefRangId.MoveRangeCommandId,
            params: {
                fromUnitId: 'test',
                fromSubUnitId: 'items',
                fromRange: column(5, 5, 3),
                toUnitId: 'test',
                toSubUnitId: 'summary',
                toRange: column(9, 9, 13),
            },
        });
        expect(read(groups, 1, 2)).toEqual(['=N10', '=$N$10']);
        expect(read(groups, 2, 2)).toEqual(['=Items!D7', '=$N$10']);
    });

    it.each([true, false])('tracks a whole-column reference only if the cut spans all source rows (full: %s)', (full) => {
        const last = bed.sheet.getSheetBySheetId('items')!.getRowCount() - (full ? 1 : 2);
        const command = {
            id: EffectRefRangId.MoveRangeCommandId,
            params: {
                fromUnitId: 'test',
                fromSubUnitId: 'items',
                fromRange: column(0, last, 1),
                toSubUnitId: 'summary',
                toRange: column(0, last, 3),
            },
        } as const;
        const formula = '=SUM(Items!$B:$B,Items!$B:$C)';
        const groups = edit('summary', [column(0, 0, 0)], [formula], command);
        expect(read(groups, 0, 0)).toEqual([full ? '=SUM($D:$D,Items!$B:$C)' : formula]);
    });

    it('preserves validation and conditional rule coverage when their own column is sorted', () => {
        const host = column(1, 3, 2);
        const groups = edit('items', [host], ['=SUM(H2:H4)>0'], {
            id: EffectRefRangId.ReorderRangeCommandId,
            params: { unitId: 'test', subUnitId: 'items', range: column(1, 4, 2), order: { 1: 4, 2: 3, 3: 2, 4: 1 } },
        });
        expect(groups).toEqual([{ ranges: [host], formulas: ['=SUM(H2:H4)>0'] }]);
    });

    it('keeps both disjoint whole columns and their types', () => {
        const ranges = [30, 32].map((c) => ({ ...column(0, 19, c), rangeType: RANGE_TYPE.COLUMN }));
        const groups = edit('items', ranges, [], rowEdit(0, true));
        expect(groups.flatMap((group) => group.ranges)).toEqual(ranges.map((r) => ({ ...r, endRow: 20 })));
    });

    it('keeps the three Excel formula bands of a full column after deleting row 3', () => {
        const host = { ...column(0, 1048575, 2), rangeType: RANGE_TYPE.COLUMN };
        const groups = edit('items', [host], ['=SUM(H1:H3)>0'], rowEdit(2));
        expect(groups).toHaveLength(3);
        expect(read(groups, 0, 2)).toEqual(['=SUM(H1:H2)>0']);
        expect(read(groups, 2, 2)).toEqual(['=SUM(H3:H5)>0']);
        expect(read(groups, 1048573, 2)).toEqual(['=SUM(H1:H1048574)>0']);
        expect(read(groups, 1048575, 2)).toEqual(['=SUM(H3:H1048576)>0']);
    });

    it('tracks the wrapped part of a full-column reference on a different sheet', () => {
        const host = { ...column(0, 1048575, 2), rangeType: RANGE_TYPE.COLUMN };
        const groups = edit('summary', [host], ['=Items!D6>1'], rowEdit(0));
        expect(groups).toHaveLength(2);
        expect(read(groups, 0, 2)).toEqual(['=Items!D5>1']);
        expect(read(groups, 1048570, 2)).toEqual(['=Items!D1048575>1']);
        expect(read(groups, 1048571, 2)).toEqual(['=#REF!>1']);
        expect(read(groups, 1048575, 2)).toEqual(['=#REF!>1']);
    });

    it('preserves the whole-column type when a fixed reference on another sheet shifts', () => {
        const host = { ...column(0, 1048575, 2), rangeType: RANGE_TYPE.COLUMN };
        const groups = edit('summary', [host], ['=Items!$D$6'], rowEdit(0, true));
        expect(groups).toEqual([{ ranges: [host], formulas: ['=Items!$D$7'] }]);
    });

    describe.each(['row', 'column'] as const)('moving a %s block across a formula interval', (axis) => {
        it.each([
            ['start down', 3, 3, 3, 11, 3, 4],
            ['middle down', 3, 4, 4, 11, 3, 4],
            ['end down', 3, 5, 5, 11, 3, 10],
            ['first two down', 3, 3, 4, 11, 3, 3],
            ['last two down', 3, 4, 5, 11, 3, 10],
            ['whole interval down', 3, 3, 5, 11, 8, 10],
            ['start up', 5, 5, 5, 2, 2, 7],
            ['middle up', 5, 6, 6, 2, 6, 7],
            ['end up', 5, 7, 7, 2, 6, 7],
            ['first two up', 5, 5, 6, 2, 2, 7],
            ['last two up', 5, 6, 7, 2, 7, 7],
            ['whole interval up', 5, 5, 7, 2, 2, 4],
        ] as const)('%s', (_label, first, cutStart, cutEnd, insertBefore, newStart, newEnd) => {
            const rows = axis === 'row';
            const band = (start: number, end: number) => rows
                ? { startRow: start - 1, endRow: end - 1, startColumn: 0, endColumn: 25, rangeType: RANGE_TYPE.ROW }
                : { startRow: 0, endRow: 25, startColumn: start - 1, endColumn: end - 1, rangeType: RANGE_TYPE.COLUMN };
            const formula = (start: number, end: number) => rows
                ? `=SUM($A${start}:B$${end})`
                : `=SUM($${String.fromCharCode(64 + start)}1:${String.fromCharCode(64 + end)}$2)`;
            const params = { unitId: 'test', subUnitId: 'items', fromRange: band(cutStart, cutEnd), toRange: band(insertBefore, insertBefore) };
            const command = rows ? { id: EffectRefRangId.MoveRowsCommandId, params } as const : { id: EffectRefRangId.MoveColsCommandId, params } as const;
            const result = bed.get(FormulaRefRangeService).transformFormulaByEffectCommand('test', 'items', formula(first, first + 2), command);
            expect(result).toBe(formula(newStart, newEnd));
        });
    });

    it('follows the last endpoint when its entire row is cut out of a formula interval', () => {
        const groups = edit('items', [column(1, 3, 2)], ['=SUM(H2:H4)'], {
            id: EffectRefRangId.MoveRowsCommandId,
            params: {
                unitId: 'test',
                subUnitId: 'items',
                fromRange: { ...column(5, 5, 0), endColumn: 25, rangeType: RANGE_TYPE.ROW },
                toRange: { ...column(10, 10, 0), endColumn: 25, rangeType: RANGE_TYPE.ROW },
            },
        });
        expect(read(groups, 3, 2)).toEqual(['=SUM(H4:H10)']);
    });

    it('moves both locked endpoints of a list source while its host sheet stays active', () => {
        let source = '=Items!$H$2:$H$4';
        bed.get(FormulaRefRangeService).registerFormula('test', 'summary', source, (formula) => {
            source = formula;
            return { redos: [], undos: [] };
        });
        bed.get(SheetInterceptorService).onCommandExecute(rowEdit(0, true));
        expect(source).toBe('=Items!$H$3:$H$5');
    });
});
