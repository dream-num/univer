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

import { DataValidationOperator, DataValidationType, LocaleService, LocaleType } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { expect, it } from 'vitest';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import jaJP from '../../locale/ja-JP';

it('uses the custom date rule template for the operand and the type name', () => {
    const testBed = createFacadeTestBed();
    try {
        const localeService = testBed.get(LocaleService);
        localeService.load({ [LocaleType.JA_JP]: jaJP });
        localeService.load({
            [LocaleType.JA_JP]: {
                'sheets-data-validation': { date: { ruleName: { lessThan: '{0} より前の{2}' } } },
            },
        });
        localeService.setLocale(LocaleType.JA_JP);
        localeService.setDirection('ltr');
        const validator = testBed.get(DataValidatorRegistryService).getValidatorItem(DataValidationType.DATE)!;

        expect(validator.generateRuleName({
            type: DataValidationType.DATE,
            operator: DataValidationOperator.LESS_THAN,
            formula1: '2026-01-01',
        })).toBe('2026-01-01 より前の日付');
    } finally {
        testBed.univer.dispose();
    }
});
