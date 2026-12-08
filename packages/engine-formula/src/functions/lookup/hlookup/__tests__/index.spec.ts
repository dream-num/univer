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
import type { BaseValueObject } from '../../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../../basics/error-type';
import { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_LOOKUP } from '../../function-names';
import { Hlookup } from '../index';

const arrayValueObject1 = ArrayValueObject.create(/*ts*/ `{
    1,2,3,4,5,6,7,8;
    "First","Second","Third","Fourth","Fifth","Sixth","Seventh","Eighth"
}`);

const arrayValueObject2 = ArrayValueObject.create(/*ts*/ `{
    4,5,6,7,8,1,2,3;
    "Fourth","Fifth","Sixth","Seventh","Eighth","First","Second","Third"
}`);

const matchArrayValueObject = ArrayValueObject.create(/*ts*/ `{
    1,2,8;
    3,6,7
}`);

describe('Test hlookup', () => {
    const testFunction = new Hlookup(FUNCTION_NAMES_LOOKUP.HLOOKUP);

    describe('Exact match', () => {
        it('Search two', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(2),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(0)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Second');
        });

        it('Search eight', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(8),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(0)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Eighth');
        });

        it('Exceeding columns', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(8),
                arrayValueObject1.clone(),
                NumberValueObject.create(3),
                NumberValueObject.create(0)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe(ErrorType.REF);
        });

        it('Not match', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(100),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(0)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe(ErrorType.NA);
        });

        it('Blank return cell should be returned as zero', async () => {
            const tableArray = ArrayValueObject.createByArray([
                [1],
                [null],
            ]);

            const resultObject = testFunction.calculate(
                NumberValueObject.create(1),
                tableArray,
                NumberValueObject.create(2),
                NumberValueObject.create(0)
            ) as BaseValueObject;

            expect(resultObject.getValue()).toBe(0);
        });

        it('array', async () => {
            const resultObject = testFunction.calculate(
                matchArrayValueObject.clone(),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(0)
            ) as BaseValueObject;
            expect((resultObject as ArrayValueObject).toValue()).toStrictEqual([
                ['First', 'Second', 'Eighth'],
                ['Third', 'Sixth', 'Seventh'],
            ]);
        });
    });

    describe('Approximate match', () => {
        it('Approximate search two', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(2),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Second');
        });

        it('Approximate search eight', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(8),
                arrayValueObject1.clone(),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Eighth');
        });

        it('Approximate exceeding columns', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(8),
                arrayValueObject1.clone(),
                NumberValueObject.create(3)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe(ErrorType.REF);
        });

        it('Approximate not match', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(100),
                arrayValueObject1.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Eighth');
        });

        it('Approximate not order data', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(2),
                arrayValueObject2.clone(),
                NumberValueObject.create(2),
                NumberValueObject.create(1)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe(ErrorType.NA);
        });

        it('Approximate not order data match', async () => {
            const resultObject = testFunction.calculate(
                NumberValueObject.create(8),
                arrayValueObject2.clone(),
                NumberValueObject.create(2)
            ) as BaseValueObject;
            expect(resultObject.getValue().toString()).toBe('Third');
        });
    });
    describe('Error', () => {
        it('TableArray is number', () => {
            const result = testFunction.calculate(
                NumberValueObject.create(1),
                NumberValueObject.create(1),
                NumberValueObject.create(1)
            );
            expect(result.getValue()).toBe(ErrorType.NA);
        });
    });
});

describe('Excel lookup error precedence', () => {
    it.each([
        [1, 0, '#N/A', '#N/A'],
        [1, 2, '#N/A', '#N/A'],
        [8, 0, '#VALUE!', '#VALUE!'],
        [8, -1, '#VALUE!', '#VALUE!'],
        [8, 2, '#REF!', '#REF!'],
        [8, 2.9, '#REF!', '#REF!'],
        [9, 2, '#N/A', '#REF!'],
        [20, 2, '#N/A', '#REF!'],
    ])('looks up %s before validating index %s', (key, index, exact, approximate) => {
        const fn = new Hlookup(FUNCTION_NAMES_LOOKUP.HLOOKUP);
        for (const [mode, expected] of [[0, exact], [1, approximate]] as const) {
            const result = fn.calculate(
                NumberValueObject.create(key as number),
                ArrayValueObject.create('{8,10,12}'),
                NumberValueObject.create(index as number),
                NumberValueObject.create(mode)
            );
            expect(result.getValue()).toBe(expected);
        }
    });

    it('exact match with an empty lookup value never matches blank cells', () => {
        const fn = new Hlookup(FUNCTION_NAMES_LOOKUP.HLOOKUP);
        const call = (lookup: BaseValueObject, table: ArrayValueObject) => fn.calculate(lookup, table, NumberValueObject.create(2), NumberValueObject.create(0)) as BaseValueObject;

        const noZero = ArrayValueObject.createByArray([[null, 1], ['Blank', 'One']]);
        expect(call(NullValueObject.create(), noZero).getValue()).toBe(ErrorType.NA);
        expect(call(StringValueObject.create(''), noZero).getValue()).toBe(ErrorType.NA);

        const withZero = ArrayValueObject.createByArray([[null, 0], ['Blank', 'Zero']]);
        expect(call(NullValueObject.create(), withZero).getValue()).toBe('Zero');

        const withEmptyString = ArrayValueObject.createByArray([[null, ''], ['Blank', 'Empty']]);
        expect(call(StringValueObject.create(''), withEmptyString).getValue()).toBe('Empty');
    });
});
