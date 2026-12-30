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

import { expect, it } from 'vitest';
import type { RuleFormulaMap } from '../formula';
import { deleteRuleFormula, setRuleFormula } from '../formula';

it('releases empty formula maps without removing other rules or recreating a deleted sheet', () => {
    const map: RuleFormulaMap<string> = new Map();
    setRuleFormula(map, 'book', 'first', 'a', '=A1');
    setRuleFormula(map, 'book', 'first', 'b', '=B1');
    setRuleFormula(map, 'book', 'second', 'a', '=C1');
    expect(deleteRuleFormula(map, 'book', 'first', 'a')).toBe('=A1');
    expect(deleteRuleFormula(map, 'book', 'first', 'b')).toBe('=B1');
    expect(deleteRuleFormula(map, 'book', 'first', 'b')).toBeUndefined();
    expect(map.get('book')?.has('first')).toBe(false);
    expect(deleteRuleFormula(map, 'book', 'second', 'a')).toBe('=C1');
    expect(deleteRuleFormula(map, 'book', 'second', 'a')).toBeUndefined();
    expect(map.has('book')).toBe(false);
});
