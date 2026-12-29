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

import type { Nullable } from '@univerjs/core';
import { DateSystem, excelDateSerial, getNumfmtNumberGrouping, getNumfmtParseValueFilter, isRealNum, numfmt, Tools } from '@univerjs/core';
import { FormulaAstLRU } from '../../basics/cache-lru';
import { reverseCompareOperator } from '../../basics/calculate';
import { BooleanValue, ConcatenateType } from '../../basics/common';
import { ErrorType } from '../../basics/error-type';
import { compareToken } from '../../basics/token';
import { compareLiteralStrings, compareWithWildcard, isWildcard, normalizeTextForComparison } from '../utils/compare';
import {
    ceil,
    compareFiniteNumbers,
    divide,
    floor,
    minus,
    mod,
    multiply,
    plus,
    pow,
    round,
    sqrt,
} from '../utils/math-kit';
import { BaseValueObject, ErrorValueObject } from './base-value-object';

const EXCEL_TRIGONOMETRIC_LIMIT = 2 ** 27;
const EXCEL_MIN_NORMAL_NUMBER = 2.2250738585072014e-308;

export type PrimitiveValueType = string | boolean | number | null;

export type FormulaFunctionValueType = PrimitiveValueType | PrimitiveValueType[][] | BaseValueObject;
export type FormulaFunctionResultValueType = PrimitiveValueType | PrimitiveValueType[][];

function isValidGroupedMantissa(mantissa: string, readRegion?: () => string): boolean {
    const parts = mantissa.split('.');
    if (parts.length > 2 || (parts.length === 2 && !/^\d*$/.test(parts[1]))) return false;
    const groups = parts[0].split(',');
    if (!/[1-9]/.test(groups[0]) || groups[groups.length - 1].length < 3) return false;
    let shortest = 3;
    for (let index = 1; index < groups.length - 1; index++) {
        shortest = Math.min(shortest, groups[index].length);
    }
    // Wider groups are accepted. Only two-digit interior groups distinguish regions.
    return shortest >= 3 || (shortest === 2 && getNumfmtNumberGrouping(readRegion?.())[1] === 2);
}

export function parseFormulaNumericText(rawValue: string, readRegion?: () => string): { v: number; z?: string } | ErrorValueObject | null {
    const match = rawValue.match(/([0-9.,]+)(?:[eE]([+-]?[0-9]+))?/);
    if (!match) return null;
    const mantissa = match[1];
    const point = mantissa.indexOf('.');
    const integerEnd = point < 0 ? mantissa.length : point;
    let selectedDigit = -1;
    for (let index = 0; index < integerEnd; index++) {
        if (/[0-9]/.test(mantissa[index])) selectedDigit = index;
    }
    if (selectedDigit < 0) selectedDigit = mantissa.search(/[0-9]/);
    if (selectedDigit < 0) return null;
    // Validate the original decorations without overflowing or underflowing the mantissa.
    const probe = mantissa.replace(/[0-9]/g, (_digit, index: number) => index === selectedDigit ? '1' : '0');
    const start = match.index!;
    const validation = rawValue.slice(0, start) + probe + rawValue.slice(start + match[0].length);
    if (/[0-9][eE][+-]?[0-9]/.test(validation)) return null;
    const parsed = numfmt.parseNumber(validation) ?? (mantissa.includes(',') ? numfmt.parseNumber(rawValue.slice(0, start) + probe.replace(/,/g, '') + rawValue.slice(start + match[0].length)) : null);
    if (!parsed) return null;
    const percentCount = (rawValue.match(/%/g) ?? []).length;
    const validMantissa = mantissa.includes(',')
        ? isValidGroupedMantissa(mantissa, readRegion)
        : /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(mantissa);
    if (!validMantissa || percentCount > 1) return ErrorValueObject.create(ErrorType.VALUE);
    const [integer, fraction = ''] = mantissa.replace(/,/g, '').split('.');
    const significantInteger = integer.replace(/^0+/, '');
    const leadingFractionZeros = fraction.match(/^0*/)![0].length;
    const exponent = Number(match[2] ?? 0) - 2 * percentCount;
    const normalizedExponent = (significantInteger.length || -leadingFractionZeros) + exponent;
    // Excel FParseNumberCore checks this exponent before constructing the binary value.
    if (Math.abs(normalizedExponent) > 308) return ErrorValueObject.create(ErrorType.VALUE);
    const sign = Number(parsed.v) < 0 ? '-' : '';
    const digits = `${integer}${fraction}`.replace(/^0+/, '');
    const retained = digits.slice(0, 15) || '0';
    const dropped = Math.max(0, digits.length - 15);
    const number = Number(`${sign}${retained}e${exponent - fraction.length + dropped}`);
    if (!Number.isFinite(number)) return ErrorValueObject.create(ErrorType.VALUE);
    const pattern = match[2] == null ? parsed.z : numfmt.parseNumber(rawValue)?.z ?? parsed.z;
    return { v: number, z: pattern };
}

function parseCompactEnglishMonthYear(rawValue: string, dateSystem: DateSystem): number | null {
    const match = rawValue.trim().match(/^([A-Za-z]{3,9})(\d{4})$/);
    if (!match) {
        return null;
    }
    const months: Record<string, number> = {
        jan: 0,
        january: 0,
        feb: 1,
        february: 1,
        mar: 2,
        march: 2,
        apr: 3,
        april: 3,
        may: 4,
        jun: 5,
        june: 5,
        jul: 6,
        july: 6,
        aug: 7,
        august: 7,
        sep: 8,
        sept: 8,
        september: 8,
        oct: 9,
        october: 9,
        nov: 10,
        november: 10,
        dec: 11,
        december: 11,
    };
    const month = months[match[1].toLowerCase()];
    const year = Number(match[2]);
    if (month === undefined || year < 1900 || year > 9999) {
        return null;
    }
    return excelDateSerial(new Date(Date.UTC(year, month, 1)), dateSystem);
}

export class NullValueObject extends BaseValueObject {
    private static _instance: NullValueObject;

    private static _omittedInstance: NullValueObject;

    private _omitted = false;

    static create(omitted = false) {
        if (omitted) {
            this._omittedInstance ??= new NullValueObject();
            this._omittedInstance._omitted = true;
            return this._omittedInstance;
        }
        this._instance = this._instance || new NullValueObject();
        return this._instance;
    }

    isOmitted(): boolean {
        return this._omitted;
    }

    override isNull(): boolean {
        return true;
    }

    override plus(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).plus(valueObject);
    }

    override minus(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).minus(valueObject);
    }

    override multiply(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).multiply(valueObject);
    }

    override divided(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).divided(valueObject);
    }

    override mod(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).mod(valueObject);
    }

    override compare(valueObject: BaseValueObject, operator: compareToken, isCaseSensitive?: boolean): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.compare(this, reverseCompareOperator(operator), isCaseSensitive);
        }
        if (valueObject.isString()) {
            return StringValueObject.create('').compare(valueObject, operator, isCaseSensitive);
        }
        if (valueObject.isBoolean()) {
            return BooleanValueObject.create(false).compare(valueObject, operator);
        }
        return NumberValueObject.create(0).compare(valueObject, operator);
    }

    override concatenateFront(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateBack(StringValueObject.create(''));
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.FRONT));
    }

    override concatenateBack(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateFront(StringValueObject.create(''));
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.BACK));
    }

    override plusBy(value: string | number | boolean): BaseValueObject {
        return NumberValueObject.create(0).plusBy(value);
    }

    override minusBy(value: string | number | boolean): BaseValueObject {
        return NumberValueObject.create(0).minusBy(value);
    }

    override multiplyBy(value: string | number | boolean): BaseValueObject {
        return NumberValueObject.create(0).multiplyBy(value);
    }

    override dividedBy(value: string | number | boolean): BaseValueObject {
        return NumberValueObject.create(0).dividedBy(value);
    }

    override compareBy(value: string | number | boolean, operator: compareToken): BaseValueObject {
        if (typeof value === 'string') {
            return StringValueObject.create('').compareBy(value, operator);
        }
        if (typeof value === 'boolean') {
            return BooleanValueObject.create(false).compareBy(value, operator);
        }
        return NumberValueObject.create(0).compareBy(value, operator);
    }

    override pow(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).pow(valueObject);
    }

    override sqrt(): BaseValueObject {
        return NumberValueObject.create(0).sqrt();
    }

    override cbrt(): BaseValueObject {
        return NumberValueObject.create(0).cbrt();
    }

    override cos(): BaseValueObject {
        return NumberValueObject.create(0).cos();
    }

    override cosh(): BaseValueObject {
        return NumberValueObject.create(0).cosh();
    }

    override acos(): BaseValueObject {
        return NumberValueObject.create(0).acos();
    }

    override acosh(): BaseValueObject {
        return NumberValueObject.create(0).acosh();
    }

    override sin(): BaseValueObject {
        return NumberValueObject.create(0).sin();
    }

    override sinh(): BaseValueObject {
        return NumberValueObject.create(0).sinh();
    }

    override asin(): BaseValueObject {
        return NumberValueObject.create(0).asin();
    }

    override asinh(): BaseValueObject {
        return NumberValueObject.create(0).asinh();
    }

    override tan(): BaseValueObject {
        return NumberValueObject.create(0).tan();
    }

    override tanh(): BaseValueObject {
        return NumberValueObject.create(0).tanh();
    }

    override atan(): BaseValueObject {
        return NumberValueObject.create(0).atan();
    }

    override atan2(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).atan2(valueObject);
    }

    override atanh(): BaseValueObject {
        return NumberValueObject.create(0).atanh();
    }

    override log(): BaseValueObject {
        return ErrorValueObject.create(ErrorType.NUM);
    }

    override log10(): BaseValueObject {
        return ErrorValueObject.create(ErrorType.NUM);
    }

    override exp(): BaseValueObject {
        return NumberValueObject.create(0).exp();
    }

    override abs(): BaseValueObject {
        return NumberValueObject.create(0).abs();
    }

    override round(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).round(valueObject);
    }

    override floor(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).floor(valueObject);
    }

    override ceil(valueObject: BaseValueObject): BaseValueObject {
        return NumberValueObject.create(0).ceil(valueObject);
    }

    override convertToNumberObjectValue() {
        return NumberValueObject.create(0);
    }

    override convertToBooleanObjectValue() {
        return BooleanValueObject.create(false);
    }
}

export class BooleanValueObject extends BaseValueObject {
    private _value: boolean = false;

    private static _instanceTrue: BooleanValueObject;

    private static _instanceFalse: BooleanValueObject;

    static create(value: boolean) {
        if (value) {
            this._instanceTrue = this._instanceTrue || new BooleanValueObject(true);
            return this._instanceTrue;
        }
        this._instanceFalse = this._instanceFalse || new BooleanValueObject(false);
        return this._instanceFalse;
    }

    constructor(rawValue: boolean) {
        super();

        this._value = rawValue;
    }

    override getValue() {
        return this._value;
    }

    override isBoolean() {
        return true;
    }

    override getNegative(): BaseValueObject {
        const currentValue = this.getValue();
        let result = 0;
        if (currentValue) {
            result = 1;
        }
        return NumberValueObject.create(-result);
    }

    override getReciprocal(): BaseValueObject {
        const currentValue = this.getValue();
        if (currentValue) {
            return NumberValueObject.create(1);
        }
        return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
    }

    override plus(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().plus(valueObject);
    }

    override minus(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().minus(valueObject);
    }

    override multiply(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().multiply(valueObject);
    }

    override divided(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().divided(valueObject);
    }

    override mod(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().mod(valueObject);
    }

    override compare(valueObject: BaseValueObject, operator: compareToken): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.compare(this, reverseCompareOperator(operator));
        }

        if (valueObject.isNull()) {
            return this._convertToNumber().compare(valueObject, operator);
        }
        return this.compareBy(valueObject.getValue(), operator);
    }

    override compareBy(value: string | number | boolean, operator: compareToken): BaseValueObject {
        let result = false;
        // FALSE > 0 and FALSE > "Univer" get TRUE
        if (typeof value === 'string' || typeof value === 'number') {
            result = this._compareString(operator);
        } else if (typeof value === 'boolean') {
            const booleanNumber = NumberValueObject.create(value ? 1 : 0);
            return this._convertToNumber().compare(booleanNumber, operator);
        }

        return BooleanValueObject.create(result);
    }

    private _compareString(operator: compareToken): boolean {
        switch (operator) {
            case compareToken.GREATER_THAN:
            case compareToken.GREATER_THAN_OR_EQUAL:
                return true;
            case compareToken.EQUALS:
            case compareToken.LESS_THAN:
            case compareToken.LESS_THAN_OR_EQUAL:
                return false;
            case compareToken.NOT_EQUAL:
                return true;
        }
    }

    override concatenateFront(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().concatenateFront(valueObject);
    }

    override concatenateBack(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().concatenateBack(valueObject);
    }

    private _convertToNumber() {
        const currentValue = this.getValue();
        let result = 0;
        if (currentValue) {
            result = 1;
        }
        return NumberValueObject.create(result);
    }

    override pow(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().pow(valueObject);
    }

    override sqrt(): BaseValueObject {
        return this._convertToNumber().sqrt();
    }

    override cbrt(): BaseValueObject {
        return this._convertToNumber().cbrt();
    }

    override cos(): BaseValueObject {
        return this._convertToNumber().cos();
    }

    override cosh(): BaseValueObject {
        return this._convertToNumber().cosh();
    }

    override acos(): BaseValueObject {
        return this._convertToNumber().acos();
    }

    override acosh(): BaseValueObject {
        return this._convertToNumber().acosh();
    }

    override sin(): BaseValueObject {
        return this._convertToNumber().sin();
    }

    override sinh(): BaseValueObject {
        return this._convertToNumber().sinh();
    }

    override asin(): BaseValueObject {
        return this._convertToNumber().asin();
    }

    override asinh(): BaseValueObject {
        return this._convertToNumber().asinh();
    }

    override tan(): BaseValueObject {
        return this._convertToNumber().tan();
    }

    override tanh(): BaseValueObject {
        return this._convertToNumber().tanh();
    }

    override atan(): BaseValueObject {
        return this._convertToNumber().atan();
    }

    override atan2(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().atan2(valueObject);
    }

    override atanh(): BaseValueObject {
        return this._convertToNumber().atanh();
    }

    override log(): BaseValueObject {
        return this._convertToNumber().log();
    }

    override log10(): BaseValueObject {
        return this._convertToNumber().log10();
    }

    override exp(): BaseValueObject {
        return this._convertToNumber().exp();
    }

    override abs(): BaseValueObject {
        return this._convertToNumber().abs();
    }

    override round(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().round(valueObject);
    }

    override floor(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().floor(valueObject);
    }

    override ceil(valueObject: BaseValueObject): BaseValueObject {
        return this._convertToNumber().ceil(valueObject);
    }

    override convertToNumberObjectValue() {
        return createNumberValueObjectByRawValue(this.getValue());
    }

    override convertToBooleanObjectValue() {
        return this;
    }
}

interface INumberWrite {
    version: number;
    // First version in the current uninterrupted sequence of writes to this cell.
    since: number;
}

// Markers are allocated only for edited numbers and hold no references to their cells.
const numberWrites = new WeakMap<BaseValueObject, INumberWrite>();
let lastNumberWrite: INumberWrite = { version: 0, since: 0 };

export function getLastNumberWrite(): Readonly<INumberWrite> {
    return lastNumberWrite;
}

export function numberChangedSince(value: Nullable<BaseValueObject>, version: number) {
    return value != null && (numberWrites.get(value)?.version ?? 0) > version;
}

export class NumberValueObject extends BaseValueObject {
    private _value: number = 0;

    static create(value: number, pattern: string = '') {
        const instance = new NumberValueObject(value);
        if (pattern) {
            instance.setPattern(pattern);
        }

        return instance;
    }

    constructor(rawValue: number, dateSystem: DateSystem = DateSystem.Date1900) {
        super(dateSystem);

        const value = Number(rawValue);
        this._value = value !== 0 && Math.abs(value) < EXCEL_MIN_NORMAL_NUMBER ? 0 : value;
    }

    override getValue() {
        return this._value;
    }

    override setValue(value: number) {
        const next = value !== 0 && Math.abs(value) < EXCEL_MIN_NORMAL_NUMBER ? 0 : value;
        if (!Object.is(this._value, next)) {
            this._value = next;
            const version = lastNumberWrite.version + 1;
            let write = numberWrites.get(this);
            if (!write) {
                write = { version, since: version };
                numberWrites.set(this, write);
            } else if (write !== lastNumberWrite) {
                write.since = version;
            }
            write.version = version;
            lastNumberWrite = write;
        }
    }

    override isNumber() {
        return true;
    }

    override getNegative(): BaseValueObject {
        return NumberValueObject.create(0).minus(this);
    }

    override getReciprocal(): BaseValueObject {
        return NumberValueObject.create(1).divided(this);
    }

    override plus(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.plus(this);
        }

        let _valueObject = valueObject;
        if (!valueObject.isNumber()) {
            _valueObject = valueObject.convertToNumberObjectValue();
        }

        const object = this.plusBy(_valueObject.getValue());

        // = 1 + #NAME? gets #NAME?, = 1 + #VALUE! gets #VALUE!
        if (object.isError()) {
            return object;
        }

        // Set number format
        // const pattern = comparePatternPriority(this.getPattern(), _valueObject.getPattern(), operatorToken.PLUS);
        // object = NumberValueObject.create(Number(object.getValue()), pattern);

        return object;
    }

    equalZero() {
        return this._value === 0;
    }

    override minus(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            const o = valueObject.getNegative();
            if (o.isError()) {
                return o;
            }
            return (o as BaseValueObject).plus(this);
        }

        let _valueObject = valueObject;
        if (!valueObject.isNumber()) {
            _valueObject = valueObject.convertToNumberObjectValue();
        }

        const object = this.minusBy(_valueObject.getValue());

        // = 1 - #NAME? gets #NAME?, = 1 - #VALUE! gets #VALUE!
        if (object.isError()) {
            return object;
        }

        // Set number format
        // const pattern = comparePatternPriority(this.getPattern(), _valueObject.getPattern(), operatorToken.MINUS);
        // object = NumberValueObject.create(Number(object.getValue()), pattern);

        return object;
    }

    override multiply(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.multiply(this);
        }

        let _valueObject = valueObject;
        if (!valueObject.isNumber()) {
            _valueObject = valueObject.convertToNumberObjectValue();
        }

        const object = this.multiplyBy(_valueObject.getValue());

        // = 1 * #NAME? gets #NAME?, = 1 * #VALUE! gets #VALUE!
        if (object.isError()) {
            return object;
        }

        // Set number format
        // const pattern = comparePatternPriority(this.getPattern(), _valueObject.getPattern(), operatorToken.MULTIPLY);
        // object = NumberValueObject.create(Number(object.getValue()), pattern);

        return object;
    }

    override divided(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            const o = valueObject.getReciprocal();
            if (o.isError()) {
                return o;
            }
            return (o as BaseValueObject).multiply(this);
        }

        let _valueObject = valueObject;
        if (!valueObject.isNumber()) {
            _valueObject = valueObject.convertToNumberObjectValue();
        }

        const object = this.dividedBy(_valueObject.getValue());

        // = 1 / #NAME? gets #NAME?, = 1 / #VALUE! gets #VALUE!
        if (object.isError()) {
            return object;
        }

        // Set number format
        // const pattern = comparePatternPriority(this.getPattern(), _valueObject.getPattern(), operatorToken.DIVIDED);
        // object = NumberValueObject.create(Number(object.getValue()), pattern);

        return object;
    }

    override mod(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.modInverse(this);
        }

        const currentValue = this.getValue();

        if (valueObject.isNull()) {
            return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        }

        let _valueObject = valueObject;

        if (_valueObject.isString()) {
            _valueObject = _valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const value = _valueObject.getValue();

        if (typeof value === 'string') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        if (typeof value === 'number') {
            if (value === 0) {
                return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            }

            if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            // Parameters in MOD caused an out of range error. Namely, the error occurs when the following is true: (divisor * 1125900000000) is less than or equal to dividend.
            if (Math.abs(value) * 1125900000000 <= Math.abs(currentValue)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            const result = mod(currentValue, value);

            if (!Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(result);
        }
        if (typeof value === 'boolean') {
            const booleanValue = value ? 1 : 0;

            if (booleanValue === 0) {
                return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            }

            return NumberValueObject.create(mod(currentValue, booleanValue));
        }

        return this;
    }

    override concatenateFront(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateBack(this);
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.FRONT));
    }

    override concatenateBack(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateFront(this);
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.BACK));
    }

    override isDateFormat(): boolean {
        const pattern = this.getPattern();
        return !!pattern && numfmt.isDateFormat(pattern);
    }

    override compare(valueObject: BaseValueObject, operator: compareToken): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.compare(this, reverseCompareOperator(operator));
        }

        return this.compareBy(valueObject.getValue(), operator);
    }

    override plusBy(value: string | number | boolean): BaseValueObject {
        if (typeof value === 'string' && value.trim() === '') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const currentValue = +this.getValue();
        const _value = +value;

        if (Number.isNaN(currentValue) || Number.isNaN(_value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (!Number.isFinite(currentValue) || !Number.isFinite(_value)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = plus(currentValue, _value);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override minusBy(value: string | number | boolean): BaseValueObject {
        if (typeof value === 'string' && value.trim() === '') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const currentValue = +this.getValue();
        const _value = +value;

        if (Number.isNaN(currentValue) || Number.isNaN(_value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (!Number.isFinite(currentValue) || !Number.isFinite(_value)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = minus(currentValue, _value);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override multiplyBy(value: string | number | boolean): BaseValueObject {
        if (typeof value === 'string' && value.trim() === '') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const currentValue = +this.getValue();
        const _value = +value;

        if (Number.isNaN(currentValue) || Number.isNaN(_value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (!Number.isFinite(currentValue) || !Number.isFinite(_value)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = multiply(currentValue, _value);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override dividedBy(value: string | number | boolean): BaseValueObject {
        if (typeof value === 'string' && value.trim() === '') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const currentValue = +this.getValue();
        const _value = +value;

        if (Number.isNaN(currentValue) || Number.isNaN(_value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (!Number.isFinite(currentValue) || !Number.isFinite(_value)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        if (_value === 0) {
            return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        }

        const result = divide(currentValue, _value);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override compareBy(value: string | number | boolean, operator: compareToken, _isDateCompare = false): BaseValueObject {
        let result = false;
        if (typeof value === 'string') {
            result = this._compareString(operator);
        } else if (typeof value === 'number') {
            result = this._compareNumber(this.getValue(), value, operator);
        } else if (typeof value === 'boolean') {
            result = this._compareBoolean(operator);
        }

        return BooleanValueObject.create(result);
    }

    private _compareString(operator: compareToken): boolean {
        switch (operator) {
            case compareToken.EQUALS:
            case compareToken.GREATER_THAN:
            case compareToken.GREATER_THAN_OR_EQUAL:
                return false;
            case compareToken.LESS_THAN:
            case compareToken.LESS_THAN_OR_EQUAL:
            case compareToken.NOT_EQUAL:
                return true;
        }
    }

    private _compareNumber(currentValue: number, value: number, operator: compareToken): boolean {
        if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
            return this._compareInfinity(currentValue, value, operator);
        } else {
            return this._compareFiniteNumber(currentValue, value, operator);
        }
    }

    private _compareFiniteNumber(currentValue: number, value: number, operator: compareToken): boolean {
        const order = compareFiniteNumbers(currentValue, value);
        switch (operator) {
            case compareToken.EQUALS:
                return order === 0;
            case compareToken.GREATER_THAN:
                return order > 0;
            case compareToken.GREATER_THAN_OR_EQUAL:
                return order >= 0;
            case compareToken.LESS_THAN:
                return order < 0;
            case compareToken.LESS_THAN_OR_EQUAL:
                return order <= 0;
            case compareToken.NOT_EQUAL:
                return order !== 0;
        }
    }

    private _compareBoolean(operator: compareToken): boolean {
        switch (operator) {
            case compareToken.EQUALS:
            case compareToken.GREATER_THAN:
            case compareToken.GREATER_THAN_OR_EQUAL:
                return false;
            case compareToken.LESS_THAN:
            case compareToken.LESS_THAN_OR_EQUAL:
            case compareToken.NOT_EQUAL:
                return true;
        }
    }

    override pow(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.powInverse(this);
        }

        if (this.isError()) {
            return this;
        }

        const currentValue = this.getValue();

        let _valueObject = valueObject;

        if (valueObject.isString()) {
            _valueObject = valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const value = +_valueObject.getValue();

        if (Number.isNaN(value)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        if (currentValue === 0) {
            if (value < 0) {
                return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            }

            if (value === 0) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(0);
        }

        const result = pow(currentValue, value);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override sqrt(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = sqrt(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override cbrt(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.cbrt(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override cos(): BaseValueObject {
        const currentValue = this.getValue();

        if (!(Math.abs(currentValue) < EXCEL_TRIGONOMETRIC_LIMIT)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.cos(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override cosh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.cosh(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override acos(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.acos(currentValue);

        if (Number.isNaN(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override acosh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.acosh(currentValue);

        if (Number.isNaN(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override sin(): BaseValueObject {
        const currentValue = this.getValue();

        if (!(Math.abs(currentValue) < EXCEL_TRIGONOMETRIC_LIMIT)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.sin(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override sinh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.sinh(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override asin(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.asin(currentValue);

        if (Number.isNaN(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override asinh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.asinh(currentValue);

        if (Number.isNaN(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override tan(): BaseValueObject {
        const currentValue = this.getValue();

        if (!(Math.abs(currentValue) < EXCEL_TRIGONOMETRIC_LIMIT)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.tan(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override tanh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.tanh(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override atan(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.atan(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override atan2(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.atan2Inverse(this);
        }

        let _valueObject = valueObject;

        if (_valueObject.isString()) {
            _valueObject = _valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const currentValue = this.getValue();
        const value = _valueObject.getValue();

        if (typeof value === 'string') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            // ATAN2(y, x) calculates the angle of the point (x, y) relative to the positive x-axis. When x and y are both 0, the point is actually the origin itself, and there is no concept of the angle "starting from" the origin to the origin.
            if (currentValue === 0 && value === 0) {
                return ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
            }

            const result = Math.atan2(currentValue, value);

            if (!Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(result);
        }
        if (typeof value === 'boolean') {
            return NumberValueObject.create(Math.atan2(currentValue, value ? 1 : 0));
        }

        return this;
    }

    override atanh(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.atanh(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override log(): BaseValueObject {
        const currentValue = this.getValue();

        if (typeof currentValue === 'number' && currentValue <= 0) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.log(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override log10(): BaseValueObject {
        const currentValue = this.getValue();

        if (typeof currentValue === 'number' && currentValue <= 0) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.log10(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override exp(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.exp(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override abs(): BaseValueObject {
        const currentValue = this.getValue();

        if (!Number.isFinite(currentValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        const result = Math.abs(currentValue);

        if (!Number.isFinite(result)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return NumberValueObject.create(result);
    }

    override round(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.roundInverse(this);
        }

        let _valueObject = valueObject;

        if (_valueObject.isString()) {
            _valueObject = _valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const currentValue = this.getValue();
        const value = _valueObject.getValue();

        if (typeof value === 'string') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            // for excel negative special handle
            const result = currentValue < 0 ? -round(Math.abs(currentValue), value) : round(currentValue, value);

            if (!Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(result);
        }
        if (typeof value === 'boolean') {
            return NumberValueObject.create(round(currentValue, value ? 1 : 0));
        }

        return this;
    }

    override floor(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.floorInverse(this);
        }

        let _valueObject = valueObject;

        if (_valueObject.isString()) {
            _valueObject = _valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const currentValue = this.getValue();
        const value = _valueObject.getValue();

        if (typeof value === 'string') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            // for excel negative special handle
            const result = currentValue < 0 ? -floor(Math.abs(currentValue), value) : floor(currentValue, value);

            if (!Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(result);
        }
        if (typeof value === 'boolean') {
            return NumberValueObject.create(floor(currentValue, value ? 1 : 0));
        }

        return this;
    }

    override ceil(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.ceilInverse(this);
        }

        let _valueObject = valueObject;

        if (_valueObject.isString()) {
            _valueObject = _valueObject.convertToNumberObjectValue();
        }

        if (_valueObject.isError()) {
            return _valueObject;
        }

        const currentValue = this.getValue();
        const value = _valueObject.getValue();

        if (typeof value === 'string') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(currentValue) || !Number.isFinite(value)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            // for excel negative special handle
            const result = currentValue < 0 ? -ceil(Math.abs(currentValue), value) : ceil(currentValue, value);

            if (!Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            return NumberValueObject.create(result);
        }
        if (typeof value === 'boolean') {
            return NumberValueObject.create(ceil(currentValue, value ? 1 : 0));
        }

        return this;
    }

    override convertToNumberObjectValue() {
        return this;
    }

    override convertToBooleanObjectValue() {
        return createBooleanValueObjectByRawValue(true);
    }

    private _compareInfinity(currentValue: number, value: number, operator: compareToken) {
        let result = false;
        switch (operator) {
            case compareToken.EQUALS:
                result = currentValue === value;
                break;
            case compareToken.GREATER_THAN:
                result = currentValue > value;
                break;
            case compareToken.GREATER_THAN_OR_EQUAL:
                result = currentValue >= value;
                break;
            case compareToken.LESS_THAN:
                result = currentValue < value;
                break;
            case compareToken.LESS_THAN_OR_EQUAL:
                result = currentValue <= value;
                break;
            case compareToken.NOT_EQUAL:
                result = currentValue !== value;
                break;
        }

        return result;
    }
}

export interface IImageFormulaInfo {
    source: string;
    altText: string;
    sizing: number;
    height: number;
    width: number;
    isErrorImage?: boolean;
    imageNaturalHeight?: number;
    imageNaturalWidth?: number;
}

export interface IStringValueObjectOptions {
    /**
     * Whether it is a hyperlink value from HYPERLINK function
     */
    isHyperlink?: boolean;
    hyperlinkUrl?: string;
    /**
     * Whether it is an image value from IMAGE function
     */
    isImage?: boolean;
    imageInfo?: IImageFormulaInfo;
}

const STRING_CACHE_LRU_COUNT = 100000;

export const StringValueObjectCache = new FormulaAstLRU<StringValueObject>(STRING_CACHE_LRU_COUNT);
export class StringValueObject extends BaseValueObject {
    private _readRegion?: () => string;

    override withDateSystem(dateSystem: DateSystem, readRegion?: () => string): this {
        this._readRegion = this._value.includes(',') ? readRegion : undefined;
        return super.withDateSystem(dateSystem);
    }

    private _value: string;
    private _isHyperlink: boolean = false;
    private _hyperlinkUrl: string = '';
    private _isImage: boolean = false;
    private _imageInfo: IStringValueObjectOptions['imageInfo'];

    static create(value: string, options?: IStringValueObjectOptions) {
        // Grouped numeric text carries its evaluator's region reader. Keep it local to that evaluator.
        const cacheable = !value.includes(',');
        const cached = cacheable && StringValueObjectCache.get(value);
        if (cached && options && this.checkCacheByOptions(cached, options)) {
            return cached;
        }
        const instance = new StringValueObject(value);
        if (options?.isHyperlink) {
            instance._isHyperlink = options.isHyperlink;
            instance._hyperlinkUrl = options.hyperlinkUrl ?? '';
        }
        if (options?.isImage) {
            instance._isImage = options.isImage;
            instance._imageInfo = options.imageInfo;
        }
        if (cacheable) StringValueObjectCache.set(value, instance);
        return instance;
    }

    static checkCacheByOptions(cached: StringValueObject, options: IStringValueObjectOptions): boolean {
        if (cached.isHyperlink() !== options.isHyperlink) {
            return false;
        }

        if (cached.getHyperlinkUrl() !== options.hyperlinkUrl) {
            return false;
        }

        if (cached.isImage() !== options.isImage) {
            return false;
        }

        if (!Tools.diffValue(cached.getImageInfo(), options.imageInfo)) {
            return false;
        }

        return true;
    };

    constructor(rawValue: string, dateSystem: DateSystem = DateSystem.Date1900) {
        super(dateSystem);
        this._value = rawValue;
    }

    override getValue() {
        return this._value;
    }

    override isString() {
        return true;
    }

    override isHyperlink(): boolean {
        return this._isHyperlink;
    }

    getHyperlinkUrl(): string {
        return this._hyperlinkUrl;
    }

    override isImage(): boolean {
        return this._isImage;
    }

    getImageInfo(): IStringValueObjectOptions['imageInfo'] {
        return this._imageInfo;
    }

    override concatenateFront(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateBack(this);
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.FRONT));
    }

    override concatenateBack(valueObject: BaseValueObject): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.concatenateFront(this);
        }
        return StringValueObject.create(this.concatenate(valueObject.getValue(), ConcatenateType.BACK));
    }

    override plus(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().plus(valueObject);
    }

    override minus(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().minus(valueObject);
    }

    override multiply(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().multiply(valueObject);
    }

    override divided(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().divided(valueObject);
    }

    override mod(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().mod(valueObject);
    }

    override pow(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().pow(valueObject);
    }

    override sqrt(): BaseValueObject {
        return this.convertToNumberObjectValue().sqrt();
    }

    override cbrt(): BaseValueObject {
        return this.convertToNumberObjectValue().cbrt();
    }

    override cos(): BaseValueObject {
        return this.convertToNumberObjectValue().cos();
    }

    override cosh(): BaseValueObject {
        return this.convertToNumberObjectValue().cosh();
    }

    override acos(): BaseValueObject {
        return this.convertToNumberObjectValue().acos();
    }

    override acosh(): BaseValueObject {
        return this.convertToNumberObjectValue().acosh();
    }

    override sin(): BaseValueObject {
        return this.convertToNumberObjectValue().sin();
    }

    override sinh(): BaseValueObject {
        return this.convertToNumberObjectValue().sinh();
    }

    override asin(): BaseValueObject {
        return this.convertToNumberObjectValue().asin();
    }

    override asinh(): BaseValueObject {
        return this.convertToNumberObjectValue().asinh();
    }

    override tan(): BaseValueObject {
        return this.convertToNumberObjectValue().tan();
    }

    override tanh(): BaseValueObject {
        return this.convertToNumberObjectValue().tanh();
    }

    override atan(): BaseValueObject {
        return this.convertToNumberObjectValue().atan();
    }

    override atan2(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().atan2(valueObject);
    }

    override atanh(): BaseValueObject {
        return this.convertToNumberObjectValue().atanh();
    }

    override log(): BaseValueObject {
        return this.convertToNumberObjectValue().log();
    }

    override log10(): BaseValueObject {
        return this.convertToNumberObjectValue().log10();
    }

    override exp(): BaseValueObject {
        return this.convertToNumberObjectValue().exp();
    }

    override abs(): BaseValueObject {
        return this.convertToNumberObjectValue().abs();
    }

    override round(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().round(valueObject);
    }

    override floor(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().floor(valueObject);
    }

    override ceil(valueObject: BaseValueObject): BaseValueObject {
        return this.convertToNumberObjectValue().ceil(valueObject);
    }

    override compare(valueObject: BaseValueObject, operator: compareToken, isCaseSensitive?: boolean): BaseValueObject {
        if (valueObject.isArray()) {
            return valueObject.compare(this, reverseCompareOperator(operator), isCaseSensitive);
        }
        return this.compareBy(valueObject.isNull() ? '' : valueObject.getValue(), operator, isCaseSensitive);
    }

    override compareBy(value: string | number | boolean, operator: compareToken, isCaseSensitive: boolean = false): BaseValueObject {
        let currentValue = this.getValue();
        let result = false;

        if (typeof value === 'string') {
            if (isWildcard(value)) {
                return this._checkWildcard(value, operator, isCaseSensitive);
            }
            // Case sensitivity needs to be considered, most functions are case-insensitive, like VLOOKUP/HLOOKUP/XLOOKUP/MATCH/COUNTIF/COUNTIFS/SUMIF/SUMIFS/SEARCH/FIND(in SUBSTITUTE)
            // A few functions are case-sensitive, like EXACT/FIND/FINDB/REPLACE/REPLACEB/MIDB
            let _value = value;

            if (!isCaseSensitive) {
                currentValue = normalizeTextForComparison(currentValue);
                _value = normalizeTextForComparison(_value);
            }

            result = compareLiteralStrings(currentValue, _value, operator, isCaseSensitive);
        } else if (typeof value === 'number') {
            result = this._compareNumber(operator);
        } else if (typeof value === 'boolean') {
            result = this._compareBoolean(operator);
        }

        return BooleanValueObject.create(result);
    }

    private _compareNumber(operator: compareToken): boolean {
        switch (operator) {
            case compareToken.NOT_EQUAL:
            case compareToken.GREATER_THAN:
            case compareToken.GREATER_THAN_OR_EQUAL:
                return true;
            case compareToken.EQUALS:
            case compareToken.LESS_THAN:
            case compareToken.LESS_THAN_OR_EQUAL:
                return false;
        }
    }

    private _compareBoolean(operator: compareToken): boolean {
        switch (operator) {
            case compareToken.EQUALS:
            case compareToken.GREATER_THAN:
            case compareToken.GREATER_THAN_OR_EQUAL:
                return false;
            case compareToken.LESS_THAN:
            case compareToken.LESS_THAN_OR_EQUAL:
            case compareToken.NOT_EQUAL:
                return true;
        }
    }

    override convertToNumberObjectValue() {
        const rawValue = this.getValue();
        if (rawValue.trim() === '') {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const numeric = parseFormulaNumericText(rawValue, this._readRegion);
        if (numeric instanceof ErrorValueObject) return numeric;
        const parseData = numeric ?? getNumfmtParseValueFilter(rawValue, { dateSystem: this.getDateSystem() });

        // A parse result is authoritative even when the input carries no number
        // format, e.g. "(5)" or "( 12.34 )": the value is a number, the pattern
        // is optional information.
        if (parseData) {
            if (typeof parseData.v === 'number' && !Number.isFinite(parseData.v)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            return createNumberValueObjectByRawValue(parseData.v, parseData.z).withDateSystem(this.getDateSystem());
        }

        const compactMonthYear = parseCompactEnglishMonthYear(rawValue, this.getDateSystem());
        if (compactMonthYear !== null) {
            return createNumberValueObjectByRawValue(compactMonthYear).withDateSystem(this.getDateSystem());
        }

        const fraction = rawValue.trim().match(/^([+-]?)([0-9]+)\s+([0-9]+)\/([0-9]+)$/);
        if (fraction) {
            const whole = Number(fraction[2]);
            const numerator = Number(fraction[3]);
            const denominator = Number(fraction[4]);
            const value = (fraction[1] === '-' ? -1 : 1) * (whole + numerator / denominator);
            if ([whole, numerator, denominator, value].every(Number.isFinite) && denominator !== 0) {
                return NumberValueObject.create(value).withDateSystem(this.getDateSystem());
            }
        }
        return ErrorValueObject.create(ErrorType.VALUE);
    }

    override convertToBooleanObjectValue() {
        return BooleanValueObject.create(true);
    }

    private _checkWildcard(value: string, operator: compareToken, isCaseSensitive: boolean) {
        const result = compareWithWildcard(this.getValue(), value, operator, isCaseSensitive);

        return BooleanValueObject.create(result);
    }
}

export function createBooleanValueObjectByRawValue(rawValue: string | number | boolean) {
    if (typeof rawValue === 'boolean') {
        return BooleanValueObject.create(rawValue);
    }
    let value = false;
    if (typeof rawValue === 'string') {
        const rawValueUpper = rawValue.toLocaleUpperCase();
        if (rawValueUpper === BooleanValue.TRUE) {
            value = true;
        } else if (rawValueUpper === BooleanValue.FALSE) {
            value = false;
        }
    } else {
        if (rawValue === 1) {
            value = true;
        } else {
            value = false;
        }
    }
    return BooleanValueObject.create(value);
}

export function createStringValueObjectByRawValue(rawValue: string | number | boolean) {
    let value = rawValue.toString();

    if (value.charAt(0) === '"' && value.charAt(value.length - 1) === '"') {
        value = value.slice(1, -1);
        value = value.replace(/""/g, '"');
    }

    return StringValueObject.create(value);
}

export function createNumberValueObjectByRawValue(rawValue: string | number | boolean, pattern: string = '') {
    if (typeof rawValue === 'boolean') {
        let result = 0;
        if (rawValue) {
            result = 1;
        }
        return NumberValueObject.create(result, pattern);
    } else if (typeof rawValue === 'number') {
        if (!Number.isFinite(rawValue)) {
            return ErrorValueObject.create(ErrorType.NUM);
        }
        return NumberValueObject.create(rawValue, pattern);
    } else if (isRealNum(rawValue)) {
        return NumberValueObject.create(Number(rawValue), pattern);
    }
    return ErrorValueObject.create(ErrorType.VALUE);
}
