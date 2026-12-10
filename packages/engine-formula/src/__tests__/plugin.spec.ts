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

import { Univer, UniverInstanceType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { UniverFormulaEnginePlugin } from '../plugin';
import { ICalculateFormulaService } from '../services/calculate-formula.service';

describe('UniverFormulaEnginePlugin', () => {
    it('registers financial and pivot functions in an OSS-only workbook', async () => {
        const univer = new Univer();
        try {
            univer.registerPlugin(UniverFormulaEnginePlugin);
            univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
                id: 'book',
                sheetOrder: ['sheet'],
                sheets: { sheet: { id: 'sheet', name: 'Sheet' } },
            });

            const calculator = univer.__getInjector().get(ICalculateFormulaService);
            const formulas = ['=SUM(2,3)', '=FV(0,2,-10)', '=FVSCHEDULE(100,{0.5,0.5})', '=GETPIVOTDATA("Total",A1)'];
            const result = await calculator.executeFormulas({ book: { sheet: { 0: { 0: formulas } } } });
            expect(result.book?.sheet[0][0].map((item) => item.value)).toEqual([5, 20, 225, '#REF!']);
        } finally {
            univer.dispose();
        }
    });
});
