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

import { LocaleService, LocaleType, Univer } from '@univerjs/core';
import { FunctionType } from '@univerjs/engine-formula';
import { afterEach, describe, expect, it } from 'vitest';
import { generateParam, getFunctionTypeValues } from '../utils';

describe('formula service utils', () => {
    let univer: Univer;

    afterEach(() => univer?.dispose());

    it('builds function type options and excludes unsupported groups for built-in formulas', () => {
        univer = new Univer({
            locale: LocaleType.EN_US,
            locales: { [LocaleType.EN_US]: { 'sheets-formula-ui': { functionType: { math: 'Math', logical: 'Logical' } } } },
        });
        const localeService = univer.__getInjector().get(LocaleService);
        const values = getFunctionTypeValues(localeService, false);
        const labels = new Set(values.map((item) => item.label));
        const builtInValues = new Set(values.map((item) => item.value));

        expect(labels.has('Math')).toBe(true);
        expect(labels.has('Logical')).toBe(true);
        expect(builtInValues.has(`${FunctionType.User}`)).toBe(false);
        expect(builtInValues.has(`${FunctionType.DefinedName}`)).toBe(false);
        expect(builtInValues.has(`${FunctionType.Table}`)).toBe(false);
        expect(getFunctionTypeValues(localeService, true).some((item) => item.value === `${FunctionType.User}`)).toBe(true);
    });

    it('formats required, optional, and repeated parameters for the function helper UI', () => {
        expect(generateParam({ name: 'number1', require: false, repeat: false } as never)).toBe('[number1]');
        expect(generateParam({ name: 'number1', require: true, repeat: false } as never)).toBe('number1');
        expect(generateParam({ name: 'criteria', require: false, repeat: true } as never)).toBe('[criteria,...]');
        expect(generateParam({ name: 'value', require: true, repeat: true } as never)).toBe('value,...');
    });
});
