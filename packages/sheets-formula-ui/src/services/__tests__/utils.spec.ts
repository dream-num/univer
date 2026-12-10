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

import { FunctionType } from '@univerjs/engine-formula';
import { describe, expect, it } from 'vitest';
import { generateParam, getFunctionCategories } from '../utils';

describe('formula service utils', () => {
    it('includes user categories only for custom formulas and excludes non-function groups', () => {
        const builtIn = getFunctionCategories(false).map(({ id }) => id);
        expect(builtIn).toContain(FunctionType.Math);
        expect(builtIn).not.toContain(FunctionType.User);
        const withCustom = getFunctionCategories(true).map(({ id }) => id);
        expect(withCustom).toContain(FunctionType.User);
        expect(withCustom).not.toContain(FunctionType.DefinedName);
        expect(withCustom).not.toContain(FunctionType.Table);
    });

    it('formats required, optional, and repeated parameters for the function helper UI', () => {
        expect(generateParam({ name: 'number1', require: false, repeat: false } as never)).toBe('[number1]');
        expect(generateParam({ name: 'number1', require: true, repeat: false } as never)).toBe('number1');
        expect(generateParam({ name: 'criteria', require: false, repeat: true } as never)).toBe('[criteria,...]');
        expect(generateParam({ name: 'value', require: true, repeat: true } as never)).toBe('value,...');
    });
});
