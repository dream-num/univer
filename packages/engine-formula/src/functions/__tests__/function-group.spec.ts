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
import { FUNCTION_NAMES_COMPATIBILITY } from '../compatibility/function-names';
import { excelNormalDistributionFunctions } from '../statistical/excel-normal-distribution';
import { FUNCTION_NAMES_STATISTICAL } from '../statistical/function-names';

describe('legacy function groups', () => {
    it('preserves the original normal distribution group', () => {
        expect(excelNormalDistributionFunctions.map(([, name]) => name)).toEqual([
            FUNCTION_NAMES_STATISTICAL.NORM_DIST,
            FUNCTION_NAMES_COMPATIBILITY.NORMDIST,
            FUNCTION_NAMES_STATISTICAL.NORM_S_DIST,
            FUNCTION_NAMES_COMPATIBILITY.NORMSDIST,
            FUNCTION_NAMES_STATISTICAL.NORM_INV,
            FUNCTION_NAMES_COMPATIBILITY.NORMINV,
            FUNCTION_NAMES_STATISTICAL.NORM_S_INV,
            FUNCTION_NAMES_COMPATIBILITY.NORMSINV,
            FUNCTION_NAMES_STATISTICAL.LOGNORM_DIST,
            FUNCTION_NAMES_COMPATIBILITY.LOGNORMDIST,
            FUNCTION_NAMES_STATISTICAL.LOGNORM_INV,
            FUNCTION_NAMES_COMPATIBILITY.LOGINV,
            FUNCTION_NAMES_STATISTICAL.Z_TEST,
            FUNCTION_NAMES_COMPATIBILITY.ZTEST,
        ]);
    });
});
