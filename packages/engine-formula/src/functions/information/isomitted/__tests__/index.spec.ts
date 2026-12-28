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
import { evaluateRegisteredFormula } from '../../../__tests__/evaluate-registered-formula';
import { ErrorType } from '../../../../basics/error-type';

const cases = [
    // Required LAMBDA parameters and argument counts.
    ['=LAMBDA(x,ISOMITTED(x))()', ErrorType.VALUE],
    ['=LAMBDA(x,ISOMITTED((x)))()', ErrorType.VALUE],
    ['=LAMBDA(x,LAMBDA(y,ISOMITTED(y))(x))()', ErrorType.VALUE],
    ['=LAMBDA(x,IF(ISOMITTED(x),1,0))()', ErrorType.VALUE],
    ['=LAMBDA(x,ISOMITTED(x))(1,2)', ErrorType.VALUE],
    ['=LAMBDA(x,y,ISOMITTED(x))()', ErrorType.VALUE],
    ['=LAMBDA(x,y,ISOMITTED(y))(1)', ErrorType.VALUE],

    // Optional declarations and explicit empty argument slots.
    ['=LAMBDA([x],ISOMITTED(x))()', true],
    ['=LAMBDA(x,[y],ISOMITTED(y))(1)', true],
    ['=LAMBDA(x,[y],ISOMITTED(y))(1,0)', false],
    ['=LAMBDA(x,y,z,HSTACK(ISOMITTED(x),ISOMITTED(y),ISOMITTED(z)))(1,,3)', [[false, true, false]]],
    ['=LAMBDA(x,y,HSTACK(ISOMITTED(x),ISOMITTED(y)))(,)', [[true, true]]],

    // Supplied values, references and omitted argument slots.
    ['=ISOMITTED(1)', false],
    ['=ISOMITTED("")', false],
    ['=ISOMITTED(A1)', false],
    ['=ISOMITTED(C1)', false],
    ['=LAMBDA(x,ISOMITTED(x))(1)', false],
    ['=LAMBDA(x,ISOMITTED(x))("")', false],
    ['=LAMBDA(x,ISOMITTED(x))(FALSE)', false],
    ['=LAMBDA(x,ISOMITTED(x))(A1)', false],
    ['=LAMBDA(x,ISOMITTED(x))(C1)', false],
    ['=LAMBDA(x,y,ISOMITTED(y))(1,2)', false],
    ['=LAMBDA(x,y,ISOMITTED(x))(1,)', false],
    ['=LAMBDA(x,y,ISOMITTED(x))(,2)', true],
    ['=LAMBDA(x,y,ISOMITTED(y))(1,)', true],
    ['=MAP(A1:C1,LAMBDA(x,ISOMITTED(x)))', [[false, false, false]]],
    ['=ISOMITTED(NA())', false],
    ['=LAMBDA(x,ISOMITTED(x))(1/0)', false],
    ['=ISOMITTED(A1:C1)', false],
    ['=ISOMITTED({1,2})', false],
    ['=ISOMITTED(LAMBDA(x,x))', false],

    // Parentheses and nested LAMBDA calls preserve the argument.
    ['=LAMBDA(x,y,ISOMITTED((x)))(,2)', true],
    ['=LAMBDA(x,y,ISOMITTED((x)))(1,2)', false],
    ['=LAMBDA(x,y,ISOMITTED((y)))(1,)', true],
    ['=LAMBDA(x,y,ISOMITTED((y)))(1,2)', false],
    ['=LAMBDA(x,y,LAMBDA(z,ISOMITTED(z))(x))(,2)', true],
    ['=LAMBDA(x,y,LAMBDA(z,ISOMITTED(z))((x)))(,2)', true],
    ['=LAMBDA(x,LAMBDA(y,ISOMITTED(y))(x))(1)', false],
    ['=LAMBDA(a,b,LAMBDA(c,ISOMITTED(c))(b))(1,)', true],
    ['=LAMBDA(a,b,LAMBDA(c,ISOMITTED(c))(a))(1,)', false],
    ['=LAMBDA(x,y,LAMBDA(y,ISOMITTED(y))(0))(1,)', false],
    ['=LET(make,LAMBDA(x,y,LAMBDA(z,ISOMITTED(y))),probe,make(1,),probe(0))', true],

    // Functions that forward or consume the argument.
    ['=LAMBDA(x,y,ISOMITTED(CHOOSE(1,y)))(1,)', true],
    ['=LAMBDA(x,y,LAMBDA(z,ISOMITTED(z))(CHOOSE(1,y)))(1,)', true],
    ['=LAMBDA(x,y,ISOMITTED(IF(TRUE,y)))(1,)', true],
    ['=LAMBDA(x,y,LET(z,y,ISOMITTED(z)))(1,)', true],
    ['=LAMBDA(x,y,IF(ISOMITTED(y),x+1,x+y))(1,)', 2],
    ['=LAMBDA(x,y,IF(ISOMITTED(y),"Missing second argument",x+y))(1,)', 'Missing second argument'],
    ['=LAMBDA(x,y,IF(ISOMITTED(y),"Missing second argument",x+y))(1,2)', 3],
    ['=IF(TRUE,C1)', 0],
    ['=LAMBDA(x,y,IF(TRUE,y))(1,)', 0],
    ['=LAMBDA(x,y,ISBLANK(y))(1,)', true],
    ['=LAMBDA(x,y,x+y)(1,)', 1],
    ['=LAMBDA(x,y,ISOMITTED(y+0))(1,)', false],
    ['=LAMBDA(x,y,ISOMITTED(y&""))(1,)', false],
    ['=LAMBDA(x,y,ISOMITTED(IFERROR(NA(),y)))(1,)', true],
    ['=LAMBDA(x,y,ISOMITTED(IFERROR(1,y)))(1,)', false],
    ['=LAMBDA(x,y,ISOMITTED(IFNA(y,0)))(1,)', true],
    ['=LAMBDA(x,y,ISOMITTED(IFNA(NA(),y)))(1,)', true],
    ['=ISOMITTED(IF(TRUE,,1))', true],
    ['=ISOMITTED(IFERROR(,7))', true],
] as const;

describe('ISOMITTED', () => {
    it.each(cases)('%s', async (formula, expected) => {
        const result = await evaluateRegisteredFormula(formula, { 0: { 0: { v: 1 }, 1: { v: 2 } } });
        expect(result).toEqual(expected);
    });

    it('distinguishes omitted and supplied values across calls to the same nested LAMBDA', async () => {
        const result = await evaluateRegisteredFormula(
            '=LET(probe,LAMBDA(x,y,LAMBDA(z,ISOMITTED(z))(x)),'
            + 'HSTACK(probe(,2),probe(IFERROR(C1,0),2),probe(1,2),probe(,2)))'
        );
        expect(result).toEqual([[true, false, false, true]]);
    });
});
