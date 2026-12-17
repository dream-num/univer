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

import { Injector } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { BaseValueObject } from '../../value-object/base-value-object';
import type { FormulaDependencyGenerator } from '../formula-dependency';
import { BaseFunction } from '../../../functions/base-function';
import { Column } from '../../../functions/lookup/column';
import { Columns } from '../../../functions/lookup/columns';
import { Index } from '../../../functions/lookup/index/index';
import { Indirect } from '../../../functions/lookup/indirect';
import { Match } from '../../../functions/lookup/match';
import { Offset } from '../../../functions/lookup/offset';
import { Row } from '../../../functions/lookup/row';
import { Rows } from '../../../functions/lookup/rows';
import { Mod } from '../../../functions/math/mod';
import { Sum } from '../../../functions/math/sum';
import {
    createIndexedFormulaTestBed,
    getWorkbookData,
} from '../../../services/__tests__/create-indexed-formula-test-bed';
import { ICalculateFormulaService } from '../../../services/calculate-formula.service';
import { IFormulaCurrentConfigService } from '../../../services/current-data.service';
import { IDefinedNamesService } from '../../../services/defined-names.service';
import { IDependencyManagerService } from '../../../services/dependency-manager.service';
import { IFunctionService } from '../../../services/function.service';
import { IOtherFormulaManagerService } from '../../../services/other-formula-manager.service';
import { Lexer } from '../../analysis/lexer';
import { AstTreeBuilder } from '../../analysis/parser';
import { generateAstNode } from '../../utils/generate-ast-node';
import { IFormulaDependencyGenerator } from '../formula-dependency';
import { isAbsoluteIndirect } from '../reference-reuse';

function setup(sourceName?: string) {
    const book = getWorkbookData();
    if (sourceName) {
        book.sheets.source = { id: 'source', name: sourceName, rowCount: 20, columnCount: 10, cellData: {} };
        book.sheetOrder.push('source');
    }

    const bed = createIndexedFormulaTestBed(book);
    const { univer, get, unitId, sheetId, sheetData } = bed;
    const injector = univer.__getInjector();
    get(IFunctionService).registerExecutors(
        injector.createInstance(Indirect, 'INDIRECT'),
        injector.createInstance(Index, 'INDEX'),
        injector.createInstance(Match, 'MATCH'),
        injector.createInstance(Mod, 'MOD'),
        injector.createInstance(Column, 'COLUMN'),
        injector.createInstance(Row, 'ROW')
    );
    const cells = sheetData[sheetId].cellData;
    const rows: Record<number, Record<number, { f: string }>> = {};
    function formula(row: number, column: number, f: string, v: number) {
        rows[row] ??= {};
        rows[row][column] = { f };
        cells.setValue(row, column, { f, v });
    }

    const config = {
        formulaData: { [unitId]: { [sheetId]: rows } },
        arrayFormulaCellData: {},
        arrayFormulaRange: {},
        forceCalculate: false,
        dirtyNameMap: {},
        dirtyDefinedNameMap: {},
        dirtyUnitFeatureMap: {},
        dirtyUnitOtherFormulaMap: {},
        allUnitData: { [unitId]: sheetData },
        unitSheetNameMap: { [unitId]: { Sheet1: sheetId, ...(sourceName ? { [sourceName]: 'source' } : {}) } },
        unitStylesData: {},
        dirtyRanges: [],
    };
    const manager = get(IDependencyManagerService);
    const id = (row: number, column: number) => manager.getFormulaDependency(unitId, sheetId, row, column)!;
    function precedents(row: number, column: number) {
        const result: number[] = [];
        manager.forEachPrecedentNodeByIndex(id(row, column), (index) => result.push(index));
        return result.sort();
    }

    const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
    return { ...bed, cells, config, formula, id, precedents, generator };
}

describe('initial formula reference reuse', () => {
    it('does not fold different INDIRECT targets when a registration replaces MOD', async () => {
        class FirstArgument extends BaseFunction {
            override calculate(first: BaseValueObject) {
                return first;
            }
        }

        const { univer, get, config, formula, id, precedents, generator } = setup();
        try {
            get(IFunctionService).registerFunctionFactories({
                name: 'MOD',
                create: (accessor) => accessor.get(Injector).createInstance(FirstArgument, 'MOD'),
            });
            formula(0, 0, '=1', 1);
            formula(2, 0, '=3', 3);
            formula(0, 2, '=INDIRECT("A"&MOD(1,2))', 1);
            formula(1, 2, '=INDIRECT("A"&MOD(3,2))', 3);
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            expect(precedents(0, 2)).toEqual([id(0, 0)]);
            expect(precedents(1, 2)).toEqual([id(2, 0)]);
        } finally {
            univer.dispose();
        }
    });

    describe.each([true, false])('with forceCalculate=%s', (forceCalculate) => {
        it.each([
            { f: '=SUM(OFFSET(2025!B1:B2,0,0))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B1:C1,0,0,1))', row: 0, column: 2, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B1:C2,0,0))', row: 1, column: 2, before: 7, after: 17 },
            { f: '=SUM(OFFSET(2025!B1,0,0,ROW(1:1)+1,1))', row: 1, column: 1, before: 4, after: 11 },
            { f: '=SUM(OFFSET(2025!B2,MATCH(2,2025!A1:A2,0)-1,0))', row: 2, column: 1, before: 0, after: 10 },
            { f: '=SUM(OFFSET(2025!B1,2*MATCH(2,2025!A1:A2,0)-1,0))', row: 3, column: 1, before: 0, after: 10 },
            { f: '=Straße!$A$1+ROWS($C$2:C2)', row: 0, column: 0, before: 2, after: 11 },
            { f: '=ROWS($C$2:C2)+Straße!$A$1', row: 0, column: 0, before: 2, after: 11 },
            { f: "='Straße'!$A$1+COLUMNS(B2:C2)", row: 0, column: 0, before: 3, after: 12 },
            { f: '=Straße!$A$1+ROW(C2)', row: 0, column: 0, before: 3, after: 12 },
            { f: '=SUM(COLUMN(C2))+Straße!$A$1', row: 0, column: 0, before: 4, after: 13 },
        ])('updates $f and its dependent after a source edit', async ({ f, row, column, before, after }) => {
            const { univer, get, config, unitId, sheetId, sheetData, formula } = setup(f.includes('2025') ? '2025' : 'Straße');
            const injector = univer.__getInjector();
            get(IFunctionService).registerExecutors(
                injector.createInstance(Sum, 'SUM'),
                injector.createInstance(Offset, 'OFFSET'),
                injector.createInstance(Rows, 'ROWS'),
                injector.createInstance(Columns, 'COLUMNS')
            );
            const source = sheetData.source.cellData;
            source.setValue(0, 0, { v: 1 });
            source.setValue(1, 0, { v: 2 });
            source.setValue(0, 1, { v: 1 });
            source.setValue(1, 1, { v: 3 });
            source.setValue(0, 2, { v: 3 });
            formula(1, 2, f, before);
            formula(1, 3, '=C2*2', before * 2);
            const range = { startRow: row, endRow: row, startColumn: column, endColumn: column };
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'check',
                item: { f: '=1', ranges: [range] },
            });
            const service = get(ICalculateFormulaService);
            const results: unknown[] = [];
            const subscription = service.executionCompleteListener$.subscribe(({ unitData }) => {
                const data = unitData[unitId]?.[sheetId];
                results.push([data?.getValue(1, 2)?.v, data?.getValue(1, 3)?.v]);
            });
            try {
                await service.execute({ ...config, forceCalculate, dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { check: true } } } });
                source.setValue(row, column, { v: 10 });
                await service.execute({ ...config, dirtyRanges: [{ unitId, sheetId: 'source', range }] });
                if (forceCalculate) {
                    expect(results[0]).toEqual([before, before * 2]);
                }
                expect(results[1]).toEqual([after, after * 2]);
            } finally {
                subscription.unsubscribe();
                univer.dispose();
            }
        });
    });

    it('registers each absolute, relative and cell-derived INDIRECT target independently', async () => {
        const { univer, get, config, formula, precedents, id, generator } = setup();
        try {
            formula(0, 0, '=1', 1);
            formula(1, 0, '=3', 3);
            formula(0, 2, '=INDIRECT("R"&(MOD(2,2)+1)&"C1",0)', 1);
            formula(0, 3, '=INDIRECT("R"&(MOD(4,2)+1)&"C1",0)', 1);
            formula(0, 4, '=INDIRECT("R"&(MOD(3,2)+1)&"C1",0)', 3);
            for (const row of [0, 1]) {
                formula(row, 5, '=INDIRECT("RC1",0)', 1);
                formula(row, 6, '=INDIRECT("A"&ROW())', 1);
                formula(row, 7, '=A1+A2', 4);
                formula(row, 8, '=INDIRECT("RC[-8]",0)', 1);
            }
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            expect(precedents(0, 2)).toEqual([id(0, 0)]);
            expect(precedents(0, 3)).toEqual([id(0, 0)]);
            expect(precedents(0, 4)).toEqual([id(1, 0)]);
            for (const row of [0, 1]) {
                expect(precedents(row, 5)).toEqual([id(row, 0)]);
                expect(precedents(row, 6)).toEqual([id(row, 0)]);
                expect(precedents(row, 7)).toEqual([id(0, 0), id(1, 0)].sort());
                expect(precedents(row, 8)).toEqual([id(row, 0)]);
            }
        } finally {
            univer.dispose();
        }
    });

    it('keeps the selected INDEX row separate from each dynamic target', async () => {
        const { univer, get, config, formula, precedents, id, generator } = setup();
        try {
            formula(0, 0, '=1', 1);
            formula(1, 0, '=3', 3);
            formula(0, 1, '=2', 2);
            formula(1, 1, '=4', 4);
            const lookup = '@INDEX($A$1:$A$2,MATCH(INDEX($B$1:$B$2,MOD(ROW()*COLUMN(),2)+1),$B$1:$B$2,0))';
            for (const column of [2, 3, 4, 5, 6, 7]) {
                const target = column < 6 ? 'B1' : 'B2';
                formula(0, column, `=${lookup}+INDIRECT("${target}")`, 3);
            }
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            for (const column of [2, 3, 4, 5, 6, 7]) {
                expect(precedents(0, column)).toEqual([id((column + 1) % 2, 0), id(column < 6 ? 0 : 1, 1)].sort());
            }
        } finally {
            univer.dispose();
        }
    });

    it('keeps dependencies for lookups outside the supported cyclic selector and for named references', async () => {
        const { univer, get, unitId, config, formula, precedents, id, generator } = setup();
        try {
            get(IDefinedNamesService).registerDefinedName(unitId, {
                id: 'source',
                name: 'SourceValue',
                formulaOrRefString: 'Sheet1!$A$1',
            });
            formula(0, 0, '=1', 1);
            formula(1, 0, '=2', 2);
            formula(0, 1, '=3', 3);
            for (const row of [0, 1]) {
                formula(row, 2, '=@INDEX($A$1,1)+INDIRECT("B1")', 4);
                formula(row, 3, '=@INDEX($A$1:$A$2,MATCH(ROW(),$A$1:$A$2,1))+INDIRECT("B1")', 4 + row);
                formula(row, 4, '=@INDEX($A$1:$A$2,MOD(ROW()+COLUMN(),2)+1)+INDIRECT("B1")', 4 + row);
                formula(row, 5, '=SourceValue+INDIRECT("B1")', 4);
                formula(row, 6, '=A1%+INDIRECT("B1")', 3.01);
            }
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            for (const row of [0, 1]) {
                for (const column of [2, 5, 6]) {
                    expect(precedents(row, column)).toEqual([id(0, 0), id(0, 1)].sort());
                }
                for (const column of [3, 4]) {
                    expect(precedents(row, column)).toEqual([id(row, 0), id(0, 1)].sort());
                }
            }
        } finally {
            univer.dispose();
        }
    });

    it('resolves each lookup after the per-sheet position cache fills up', async () => {
        const { univer, get, config, formula, precedents, id, generator } = setup();
        try {
            formula(0, 0, '=1', 1);
            formula(1, 0, '=2', 2);
            formula(0, 1, '=3', 3);
            for (let row = 0; row < 10; row++) {
                const lookup = `@INDEX($A$1:$A$${row + 2},MOD(ROW()*COLUMN(),2)+1)`;
                formula(row, 2, `=${lookup}+INDIRECT("B1")`, 5 - row % 2);
            }
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            for (let row = 0; row < 10; row++) {
                expect(precedents(row, 2)).toEqual([id((row + 1) % 2, 0), id(0, 1)].sort());
            }
        } finally {
            univer.dispose();
        }
    });

    it('does not treat a numeric INDIRECT argument as an absolute cell address', () => {
        const { univer, get, config, unitId, sheetId } = setup();
        try {
            const current = get(IFormulaCurrentConfigService);
            current.load(config);
            const node = generateAstNode(unitId, '=INDIRECT(1)', get(Lexer), get(AstTreeBuilder), current, sheetId);
            const indirect = node.getChildren()[0];
            expect(indirect.getToken()).toBe('INDIRECT');
            expect(isAbsoluteIndirect(indirect)).toBe(false);
        } finally {
            univer.dispose();
        }
    });

    it('keeps identical formulas on separate sheets bound to their own sources', async () => {
        const book = getWorkbookData();
        book.sheets.second = { id: 'second', name: 'Second', rowCount: 20, columnCount: 10, cellData: {} };
        book.sheetOrder.push('second');
        const { univer, get, unitId, sheetId, sheetData } = createIndexedFormulaTestBed(book);
        try {
            get(IFunctionService).registerExecutors(univer.__getInjector().createInstance(Indirect, 'INDIRECT'));
            const row = { 0: { f: '=1' }, 1: { f: '=INDIRECT("A1")' }, 2: { f: '=A1+1' } };
            get(IFormulaCurrentConfigService).load({
                formulaData: { [unitId]: { [sheetId]: { 0: row }, second: { 0: row } } },
                allUnitData: { [unitId]: sheetData },
                unitSheetNameMap: { [unitId]: { Sheet1: sheetId, Second: 'second' } },
                unitStylesData: {},
                dirtyRanges: [],
                forceCalculate: false,
                arrayFormulaCellData: {},
                arrayFormulaRange: {},
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
            });
            const generator = get(IFormulaDependencyGenerator) as FormulaDependencyGenerator;
            await generator.generatePro();
            const manager = get(IDependencyManagerService);
            for (const sheet of [sheetId, 'second']) {
                const source = manager.getFormulaDependency(unitId, sheet, 0, 0)!;
                const dependents: number[] = [];
                manager.forEachDependentNodeByIndex(source, (index) => dependents.push(index));
                expect(dependents.sort()).toEqual([1, 2].map((column) => manager.getFormulaDependency(unitId, sheet, 0, column)).sort());
            }
        } finally {
            univer.dispose();
        }
    });

    it('uses the original row when implicit intersection selects from a whole column', async () => {
        const { univer, get, config, formula, precedents, id, generator } = setup();
        try {
            formula(0, 0, '=1', 1);
            formula(1, 0, '=3', 3);
            formula(0, 1, '=2', 2);
            for (const row of [0, 1]) {
                formula(row, 2, '=@INDEX($A$1:$A$2,0)+INDIRECT("B1")', 3);
            }
            get(IFormulaCurrentConfigService).load(config);
            await generator.generatePro();
            for (const row of [0, 1]) {
                expect(precedents(row, 2)).toEqual([id(row, 0), id(0, 1)].sort());
            }
        } finally {
            univer.dispose();
        }
    });

    it('recalculates cached cells with their own formulas and redirects value-driven addresses after edits', async () => {
        const { univer, get, unitId, sheetId, cells, config, formula } = setup();
        try {
            cells.setValue(2, 1, { v: 'A1' });
            formula(0, 2, '=INDIRECT("A1")+COLUMN()', 4);
            formula(0, 3, '=INDIRECT("A1")+COLUMN()', 5);
            formula(0, 4, '=INDIRECT(B3)', 1);
            const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
            get(IOtherFormulaManagerService).register({
                unitId,
                subUnitId: sheetId,
                formulaId: 'check',
                item: { f: '=C1+D1+E1', ranges: [range] },
            });
            const service = get(ICalculateFormulaService);
            const results: unknown[] = [];
            const subscription = service.executionCompleteListener$.subscribe(({ unitOtherData }) => {
                results.push(unitOtherData[unitId]?.[sheetId]?.check?.[0]?.[0]?.[0]?.[0]?.v);
            });
            try {
                await service.execute({ ...config, dirtyUnitOtherFormulaMap: { [unitId]: { [sheetId]: { check: true } } } });
                cells.setValue(0, 0, { v: 5 });
                await service.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range }] });
                cells.setValue(0, 2, { f: '=INDIRECT("A1")+COLUMN()', v: 8 });
                cells.setValue(0, 3, { f: '=INDIRECT("A1")+COLUMN()', v: 9 });
                cells.setValue(2, 1, { v: 'A2' });
                const address = { startRow: 2, endRow: 2, startColumn: 1, endColumn: 1 };
                await service.execute({ ...config, dirtyRanges: [{ unitId, sheetId, range: address }] });
                expect(results).toEqual([10, 22, 20]);
            } finally {
                subscription.unsubscribe();
            }
        } finally {
            univer.dispose();
        }
    });
});
