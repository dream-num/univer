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
import process from 'node:process';
import { expect, it } from 'vitest';
import { compareToken } from '../../../basics/token';
import {
    createIndexedFormulaTestBed,
    getWorkbookData,
} from '../../../services/__tests__/create-indexed-formula-test-bed';
import { ICalculateFormulaService } from '../../../services/calculate-formula.service';
import { FormulaCacheService } from '../../../services/formula-cache.service';
import { ArrayValueObject, createOwnedArray } from '../array-value-object';
import { NumberValueObject } from '../primitive-object';

function measure(name: string, run: () => void, batch = 1, warmup = 10) {
    const samples: number[] = [];
    for (let i = 0; i < warmup + 41; i++) {
        const start = performance.now();
        for (let j = 0; j < batch; j++) run();
        if (i >= warmup) samples.push((performance.now() - start) / batch);
    }
    samples.sort((a, b) => a - b);
    process.stdout.write(`comparison ${name} ${samples[20].toFixed(4)} ${samples[38].toFixed(4)}\n`);
}

it.runIf(process.env.RUN_COMPARISON_BENCHMARK === '1')('measures cold and warm range comparison costs', () => {
    const injector = new Injector([[FormulaCacheService]]);
    const service = injector.get(FormulaCacheService);
    const rows = Array.from({ length: 50000 }, (_, i) => [NumberValueObject.create(i % 100)]);
    const dates = Array.from({ length: rows.length }, (_, i) => [NumberValueObject.create(45000 + i / 88888, 'yyyy-mm-dd')]);
    const cache = service.createCalculation()!;
    const source = (values: typeof rows, start = 0) => ArrayValueObject[createOwnedArray]({
        calculateValueList: values,
        rowCount: values.length,
        columnCount: 1,
        unitId: 'bench',
        sheetId: 'sheet',
        row: start,
        column: 0,
        useInvertedIndexCache: true,
    }).withCalculationCache(cache);
    try {
        const column = source(rows);
        const fifty = NumberValueObject.create(50);
        measure('cold', () => {
            cache.invertedIndex.clear();
            column.compare(fifty, compareToken.EQUALS);
        });
        measure('warm-order', () => column.compare(fifty, compareToken.GREATER_THAN));
        measure('warm-equality', () => column.compare(fifty, compareToken.EQUALS), 16);
        for (const length of [32, 512, 4096]) {
            const subrange = source(rows.slice(777, 777 + length), 777);
            measure(`window-${length}`, () => subrange.compare(fifty, compareToken.GREATER_THAN), 8);
        }
        measure('dense-add', () => column.plus(fifty));
        const serials = source(dates);
        measure('cold-dates', () => {
            cache.invertedIndex.clear();
            serials.compare(fifty, compareToken.GREATER_THAN);
            serials.compare(dates[12345][0], compareToken.EQUALS);
        });
        measure('hot-date', () => serials.compare(dates[12345][0], compareToken.EQUALS), 32);
        const mask = serials.compare(dates[12345][0], compareToken.EQUALS);
        expect(mask.get(12345, 0)?.getValue()).toBe(true);
        measure('export-mask', () => mask.toValue());

        // Date benchmarks above populated these coordinates with a different dataset.
        cache.invertedIndex.clear();
        column.compare(fifty, compareToken.EQUALS);
        expect(column.compare(fifty, compareToken.EQUALS).get(50, 0)?.getValue()).toBe(true);
        const others = source(Array.from({ length: 64 }, () => [NumberValueObject.create(0)]), rows.length);
        let otherRow = 0;
        measure('first-equality-after-new-writer', () => {
            others.get(otherRow++, 0)!.setValue(1);
            column.compare(fifty, compareToken.EQUALS);
        });
        const otherCell = others.get(0, 0)!;
        let next = 1;
        measure('first-equality-after-known-writer', () => {
            otherCell.setValue(next++);
            column.compare(fifty, compareToken.EQUALS);
        });
        measure('repeated-equality-after-unrelated-write', () => column.compare(fifty, compareToken.EQUALS), 16);
        expect(column.compare(fifty, compareToken.EQUALS).get(50, 0)?.getValue()).toBe(true);
    } finally {
        injector.dispose();
    }
}, 120000);

it.runIf(process.env.RUN_COMPARISON_BENCHMARK === '1')('measures a workbook batch with a sparse comparison', async () => {
    const data = getWorkbookData();
    const sheet = data.sheets.sheet1!;
    sheet.rowCount = 10000;
    sheet.cellData = {};
    for (let i = 0; i < sheet.rowCount; i++) {
        const weight = i === sheet.rowCount - 1 ? 1 - i / 16384 : 1 / 16384;
        sheet.cellData[i] = { 0: { v: i % 100 }, 1: { v: weight } };
    }
    const bed = createIndexedFormulaTestBed(data);
    try {
        const service = bed.get(ICalculateFormulaService);
        const formula = '=SUMPRODUCT(--(A1:A10000=50))';
        const batches: [string, string[], number[]][] = [['workbook', [formula, formula], [100, 100]]];
        for (const [reader, expected] of [
            ['=SUM(FREQUENCY(A1:A10000,{10;50}))', 10000],
            ['=PROB(A1:A10000,B1:B10000,50)', 100 / 16384],
            ['=ROWS(UNIQUE(A1:A10000))', 100],
            ['=ROWS(SORT(A1:A10000))', 10000],
            ['=ROWS(SORTBY(A1:A10000,B1:B10000))', 10000],
        ] as const) {
            batches.push([reader, [formula, formula, reader, ...new Array<string>(6).fill(formula)], [100, 100, expected, ...new Array<number>(6).fill(100)]]);
        }

        for (const [name, formulas, expected] of batches) {
            const request = { [bed.unitId]: { [bed.sheetId]: { 0: { 2: formulas } } } };
            const samples = [];
            for (let i = 0; i < 32; i++) {
                const start = performance.now();
                const result = await service.executeFormulas(request);
                if (i >= 7) samples.push(performance.now() - start);
                expect(result[bed.unitId]![bed.sheetId]![0][2].map((item) => item.value)).toEqual(expected);
            }
            samples.sort((a, b) => a - b);
            process.stdout.write(`comparison ${name} ${samples[12].toFixed(4)} ${samples[23].toFixed(4)}\n`);
        }
    } finally {
        bed.univer.dispose();
    }
}, 120000);
