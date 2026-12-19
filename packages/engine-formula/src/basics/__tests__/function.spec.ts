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
import { normalizeFunctionToken } from '../function';

describe('normalizeFunctionToken', () => {
    it('keeps plain function names unchanged', () => {
        expect(normalizeFunctionToken('FILTER')).toBe('FILTER');
        expect(normalizeFunctionToken('XLOOKUP')).toBe('XLOOKUP');
    });

    it('removes a single Excel compatibility prefix', () => {
        expect(normalizeFunctionToken('_XLFN.XLOOKUP')).toBe('XLOOKUP');
        expect(normalizeFunctionToken('_XLWS.FILTER')).toBe('FILTER');
        expect(normalizeFunctionToken('_XLETA.PERCENTOF')).toBe('PERCENTOF');
    });

    it('removes stacked Excel compatibility prefixes', () => {
        expect(normalizeFunctionToken('_XLFN._XLWS.FILTER')).toBe('FILTER');
        expect(normalizeFunctionToken('_XLFN._XLWS.SORT')).toBe('SORT');
        expect(normalizeFunctionToken('_XLFN._XLWS.UNIQUE')).toBe('UNIQUE');
        expect(normalizeFunctionToken('_XLFN._XLWS.SEQUENCE')).toBe('SEQUENCE');
        expect(normalizeFunctionToken('_XLFN._XLWS.RANDARRAY')).toBe('RANDARRAY');
    });

    it('removes prefixes in any order and repeated occurrences', () => {
        expect(normalizeFunctionToken('_XLWS._XLFN.XLOOKUP')).toBe('XLOOKUP');
        expect(normalizeFunctionToken('_XLFN._XLETA.PERCENTOF')).toBe('PERCENTOF');
        expect(normalizeFunctionToken('_XLFN._XLFN.TEXTJOIN')).toBe('TEXTJOIN');
    });
});
