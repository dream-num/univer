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

import { DateSystem } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Today } from '../index';
import { getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { FUNCTION_NAMES_DATE } from '../../function-names';

describe('Test today function', () => {
    let testFunction: Today;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(Date.UTC(2020, 0, 1));
        testFunction = getRegisteredFunction(FUNCTION_NAMES_DATE.TODAY);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('Today', () => {
        it('Normal', () => {
            const result = testFunction.calculate();
            expect(result.getValue()).toBe(43831);
        });

        it('uses the configured date system', () => {
            testFunction.setDateSystem(DateSystem.Date1900);
            expect(testFunction.calculate().getValue()).toBe(43831);

            testFunction.setDateSystem(DateSystem.Date1904);
            expect(testFunction.calculate().getValue()).toBe(42369);

            testFunction.setDateSystem(DateSystem.Date1900);
        });

        it('uses the local calendar day instead of the UTC calendar day', () => {
            vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2020);
            vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(0);
            vi.spyOn(Date.prototype, 'getDate').mockReturnValue(2);

            const result = testFunction.calculate();

            expect(result.getValue()).toBe(43832);
        });
    });
});
