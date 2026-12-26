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

import { describe, expect, it } from 'vitest';
import { createIndexedFormulaTestBed } from '../../../services/__tests__/create-indexed-formula-test-bed';
import { FormulaCacheService } from '../../../services/formula-cache.service';
import { NumberValueObject } from '../../value-object/primitive-object';
import { expandArrayValueObject, withCycleArrayExpansion } from '../array-object';

describe('array expansion during cycle detection', () => {
    it('restores the outer calculation after a nested error and leaves shared scalars unbound', () => {
        const { get, univer } = createIndexedFormulaTestBed();
        try {
            const service = get(FormulaCacheService);
            const outer = service.createCalculation();
            const inner = service.createCalculation();
            if (!outer || !inner) {
                throw new Error('Expected two active calculations');
            }
            const scalar = NumberValueObject.create(1);
            const other = NumberValueObject.create(2);
            const expand = () => expandArrayValueObject(2, 1, scalar).getCalculationCache();

            withCycleArrayExpansion(outer, [scalar], () => {
                expect(expand()).toBe(outer);
                expect(expandArrayValueObject(2, 1, other).getCalculationCache()).toBeUndefined();
                expect(() => withCycleArrayExpansion(inner, [scalar], () => {
                    expect(expand()).toBe(inner);
                    throw new Error('calculation interrupted');
                })).toThrow('calculation interrupted');
                expect(expand()).toBe(outer);
            });
            expect(expand()).toBeUndefined();
        } finally {
            univer.dispose();
        }
    });
});
