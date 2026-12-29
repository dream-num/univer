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
import { evaluateRegisteredFormula } from './evaluate-registered-formula';

describe('Excel function compatibility prefixes', () => {
    it.each([
        // Future functions use a single `_xlfn.` prefix.
        ['=_xlfn.CONCAT("a","b")', 'ab'],
        ['=_xlfn.SORTBY({"a";"b";"c"},{2;3;1})', [['c'], ['a'], ['b']]],
        ['=_xlfn.UNIQUE({1;2;2;3})', [[1], [2], [3]]],
        ['=_xlfn.SEQUENCE(2,2)', [[1, 2], [3, 4]]],
        // Worksheet-only functions are stored as `_xlfn._xlws.` in xlsx files.
        ['=_xlfn._xlws.FILTER({1;2;3},{TRUE;FALSE;TRUE})', [[1], [3]]],
        ['=_xlfn._xlws.SORT({3;1;2})', [[1], [2], [3]]],
        ['=_xlfn._xlws.SORT(_xlfn._xlws.FILTER({3;1;2},{TRUE;FALSE;TRUE}))', [[2], [3]]],
        // A single `_xlws.` prefix is still accepted.
        ['=_xlws.FILTER({1;2;3},{TRUE;FALSE;TRUE})', [[1], [3]]],
    ] as const)('evaluates formulas with Excel compatibility prefixes: %s', async (formula, expected) => {
        expect(await evaluateRegisteredFormula(formula)).toStrictEqual(expected);
    });
});
