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

import { DateSystem, Univer, UniverInstanceType } from '@univerjs/core';
import { expect, onTestFinished } from 'vitest';
import type { ErrorType } from '../../basics/error-type';
import type { IFunctionNames } from '../../basics/function';
import type { BaseFunction } from '../base-function';
import { ArrayValueObject } from '../../engine/value-object/array-value-object';
import { BaseValueObject, ErrorValueObject } from '../../engine/value-object/base-value-object';
import {
    BooleanValueObject,
    NullValueObject,
    NumberValueObject,
    StringValueObject,
} from '../../engine/value-object/primitive-object';
import { UniverFormulaEnginePlugin } from '../../plugin';
import { IFunctionService } from '../../services/function.service';

type Value = string | number | boolean | null | { error: ErrorType } | { number: number; format?: string; dateSystem?: DateSystem } | Value[][];

export interface IRegisteredFunctionCase {
    label: string;
    args: Value[];
    expected: Value;
    dateSystem?: DateSystem;
}

function input(value: Value): BaseValueObject {
    if (value === null) {
        return NullValueObject.create();
    }
    if (typeof value === 'number') {
        return NumberValueObject.create(value);
    }
    if (typeof value === 'boolean') {
        return BooleanValueObject.create(value);
    }
    if (typeof value === 'string') {
        return StringValueObject.create(value);
    }
    if (Array.isArray(value)) {
        return ArrayValueObject.create({
            calculateValueList: value.map((row) => row.map(input)),
            rowCount: value.length,
            columnCount: value[0]?.length ?? 0,
            unitId: '',
            sheetId: '',
            row: -1,
            column: -1,
        });
    }
    if ('error' in value) {
        return ErrorValueObject.create(value.error);
    }
    const number = new NumberValueObject(value.number, value.dateSystem);
    if (value.format) {
        number.setPattern(value.format);
    }
    return number;
}

function output(value: BaseValueObject): Value {
    if (value instanceof ArrayValueObject) {
        return value.getArrayValue().map((row) => row.map((cell) => cell ? output(cell) : null));
    }
    if (value.isError()) {
        return { error: value.getValue() as ErrorType };
    }
    if (value instanceof NumberValueObject && value.getPattern()) {
        return { number: Number(value.getValue()), format: value.getPattern() };
    }
    return value.isNull() ? null : value.getValue();
}

function expectedOutput(value: Value): unknown {
    if (typeof value === 'number') {
        return expect.closeTo(value, numericPrecision(value));
    }
    if (Array.isArray(value)) {
        return value.map((row) => row.map(expectedOutput));
    }
    if (typeof value === 'object' && value != null && 'number' in value) {
        return { ...value, number: expect.closeTo(value.number, numericPrecision(value.number)) };
    }
    return value;
}

function numericPrecision(value: number): number {
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(value)) * 16;
    return Math.max(0, Math.floor(-Math.log10(tolerance)));
}

export function getRegisteredFunction<T extends BaseFunction>(name: IFunctionNames): T {
    const univer = new Univer();
    onTestFinished(() => univer.dispose());
    univer.registerPlugin(UniverFormulaEnginePlugin);
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, {});
    const executor = univer.__getInjector().get(IFunctionService).getExecutor(name);
    if (!executor) {
        throw new Error(`Missing registered function ${name}`);
    }
    return executor as T;
}

export function expectRegisteredFunctionResult(name: IFunctionNames, testCase: IRegisteredFunctionCase): void {
    const executor = getRegisteredFunction(name);
    executor.setDateSystem(testCase.dateSystem ?? DateSystem.Date1900);
    const result = executor.calculate(...testCase.args.map(input));
    if (!(result instanceof BaseValueObject)) {
        throw new TypeError(`Expected a value from ${name}`);
    }
    expect(output(result)).toEqual(expectedOutput(testCase.expected));
}
