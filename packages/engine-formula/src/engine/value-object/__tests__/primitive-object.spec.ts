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
import { describe, expect, it } from 'vitest';
import { ErrorType } from '../../../basics/error-type';
import { compareToken } from '../../../basics/token';
import { ArrayValueObject, transformToValue } from '../array-value-object';
import { ErrorValueObject } from '../base-value-object';
import { NullValueObject, NumberValueObject, StringValueObject } from '../primitive-object';

describe('NullValueObject', () => {
    it('keeps omitted arguments distinct from blank values', () => {
        const blank = NullValueObject.create();
        const omitted = NullValueObject.create(true);
        expect(blank.isNull()).toBe(true);
        expect(omitted.isNull()).toBe(true);
        expect(blank.isOmitted()).toBe(false);
        expect(omitted.isOmitted()).toBe(true);
        expect(NullValueObject.create()).toBe(blank);
        expect(NullValueObject.create(true)).toBe(omitted);
    });
});

describe('NumberValueObject', () => {
    it('flushes denormal formula numbers and preserves the normal boundary', () => {
        for (const value of [1e-308, -1e-308, Number.MIN_VALUE]) {
            expect(NumberValueObject.create(value).getValue()).toBe(0);
            const mutable = NumberValueObject.create(1);
            mutable.setValue(value);
            expect(mutable.getValue()).toBe(0);
        }
        expect(NumberValueObject.create(2.2250738585072014e-308).getValue()).toBe(2.2250738585072014e-308);
    });
});

describe('StringValueObject', () => {
    it.each([
        ['1E-307', 1e-307],
        ['1E-308', 0],
        ['1E-309', 0],
        ['0E308', 0],
        ['1000E-310', 1e-307],
        ['1E309%', 1e307],
        ['(1E2)', -100],
        ['$1E2', 100],
        ['1 1/2', 1.5],
        ['1.2345678901234567', 1.23456789012345],
        ['2.2250738585072014E-308', 0],
    ])('converts Excel numeric text %s without retaining subnormals', (text, expected) => {
        const value = StringValueObject.create(text as string).convertToNumberObjectValue();
        expect(value.isError()).toBe(false);
        expect(value.getValue()).toBe(expected);
    });

    it.each(['0E-309', '1E308', '1E-400', '0E400', '1E-308%', '1%%', '$1E309%', '0x10', 'Infinity'])('rejects invalid Excel numeric text %s', (text) => {
        const value = StringValueObject.create(text).convertToNumberObjectValue();
        expect(value.isError()).toBe(true);
        expect(value.getValue()).toBe('#VALUE!');
    });

    it.each([
        ['ß', 'SS', true],
        ['ẞ', 'ss', true],
        ['straße', 'STRASSE', true],
        ['æ', 'ae', true],
        ['œ', 'oe', true],
        ['ﬀ', 'ff', true],
        ['é', 'e\u0301', true],
        ['é', 'e', false],
        ['İ', 'i', false],
        ['ı', 'i', false],
        ['İ', '?', true],
        ['ß', '?', true],
        ['ß', 'ss*', false],
        ['ẞ', 'ß*', true],
        ['😀', '?', false],
        ['😀', '??', true],
        ['a\nb', '*', true],
    ])('matches Excel text comparison for %s and %s', (value, criterion, expected) => {
        expect(StringValueObject.create(value).compare(StringValueObject.create(criterion), compareToken.EQUALS).getValue()).toBe(expected);
    });

    it('keeps case-sensitive wildcard matching case-sensitive', () => {
        expect(StringValueObject.create('ABC').compare(StringValueObject.create('a*'), compareToken.EQUALS, true).getValue()).toBe(false);
    });

    it('binds the date system in place for scalar values', () => {
        const value = NumberValueObject.create(1);

        expect(value.withDateSystem(DateSystem.Date1904)).toBe(value);
        expect(value.getDateSystem()).toBe(DateSystem.Date1904);
    });

    it('uses the date system bound to the value for numeric conversion', () => {
        const date1900Value = StringValueObject.create('1904-1-1').withDateSystem(DateSystem.Date1900);
        const date1904Value = StringValueObject.create('1904-1-1').withDateSystem(DateSystem.Date1904);

        expect(date1900Value.convertToNumberObjectValue().getValue()).toBe(1462);
        expect(date1904Value.convertToNumberObjectValue().getValue()).toBe(0);
        expect(date1900Value.convertToNumberObjectValue().getValue()).toBe(1462);
        expect(
            StringValueObject.create('March 2025')
                .withDateSystem(DateSystem.Date1904)
                .convertToNumberObjectValue()
                .getValue()
        ).toBe(44255);
        expect(
            StringValueObject.create('April2024')
                .withDateSystem(DateSystem.Date1904)
                .convertToNumberObjectValue()
                .getValue()
        ).toBe(43921);
    });

    it('converts accounting negatives without inventing a number pattern', () => {
        const plain = StringValueObject.create('(5)').convertToNumberObjectValue();

        expect(plain.getValue()).toBe(-5);
        expect(plain.getPattern()).toBe('');

        const grouped = StringValueObject.create('(1,000)').convertToNumberObjectValue();

        expect(grouped.getValue()).toBe(-1000);
        expect(grouped.getPattern()).toBe('#,##0');

        expect(StringValueObject.create('($1,000)').convertToNumberObjectValue().getPattern()).toBe('$#,##0');
    });

    it('keeps malformed parenthesised input as an error', () => {
        expect(StringValueObject.create('(5').convertToNumberObjectValue().isError()).toBe(true);
        expect(StringValueObject.create('(+5)').convertToNumberObjectValue().isError()).toBe(true);
        expect(StringValueObject.create('(1,00)').convertToNumberObjectValue().isError()).toBe(true);
    });

    it('does not reuse a hyperlink object as a plain string', () => {
        const hyperlink = StringValueObject.create('https://example.com/context-cache', {
            isHyperlink: true,
            hyperlinkUrl: 'https://example.com/context-cache',
        });
        const plainText = StringValueObject.create('https://example.com/context-cache');

        expect(hyperlink.isHyperlink()).toBe(true);
        expect(plainText.isHyperlink()).toBe(false);
    });

    it('does not share mutable metadata between plain strings', () => {
        const first = StringValueObject.create('plain-string-cache-isolation').withCustomData({ source: 'first' });
        const second = StringValueObject.create('plain-string-cache-isolation');

        expect(second).not.toBe(first);
        expect(second.getCustomData()).toBeUndefined();
    });

    it('coerces numeric strings in all unary and binary math operations', () => {
        expect(StringValueObject.create('-5').abs().getValue()).toBe(5);
        expect(StringValueObject.create('1').acos().getValue()).toBe(0);
        expect(StringValueObject.create('1').acosh().getValue()).toBe(0);
        expect(StringValueObject.create('0').asin().getValue()).toBe(0);
        expect(StringValueObject.create('0').asinh().getValue()).toBe(0);
        expect(StringValueObject.create('0').atan().getValue()).toBe(0);
        expect(StringValueObject.create('1').atan2(NumberValueObject.create(1)).getValue()).toBeCloseTo(Math.PI / 4, 12);
        expect(StringValueObject.create('0').atanh().getValue()).toBe(0);
        expect(StringValueObject.create('27').cbrt().getValue()).toBe(3);
        expect(StringValueObject.create('1e2').ceil(NumberValueObject.create(0)).getValue()).toBe(100);
        expect(StringValueObject.create('42.1').ceil(NumberValueObject.create(0)).getValue()).toBe(43);
        expect(StringValueObject.create('0').cos().getValue()).toBe(1);
        expect(StringValueObject.create('0').cosh().getValue()).toBe(1);
        expect(StringValueObject.create('0').exp().getValue()).toBe(1);
        expect(StringValueObject.create('42.9').floor(NumberValueObject.create(0)).getValue()).toBe(42);
        expect(StringValueObject.create('1').log().getValue()).toBe(0);
        expect(StringValueObject.create('100').log10().getValue()).toBe(2);
        expect(StringValueObject.create('42').mod(NumberValueObject.create(5)).getValue()).toBe(2);
        expect(StringValueObject.create('2').pow(NumberValueObject.create(3)).getValue()).toBe(8);
        expect(StringValueObject.create('42.5').round(NumberValueObject.create(0)).getValue()).toBe(43);
        expect(StringValueObject.create('42.5').round(StringValueObject.create('1')).getValue()).toBe(42.5);
        expect(StringValueObject.create('0').sin().getValue()).toBe(0);
        expect(StringValueObject.create('0').sinh().getValue()).toBe(0);
        expect(StringValueObject.create('9').sqrt().getValue()).toBe(3);
        expect(StringValueObject.create('0').tan().getValue()).toBe(0);
        expect(StringValueObject.create('0').tanh().getValue()).toBe(0);
    });

    it('returns #VALUE! for non-numeric strings in math operations', () => {
        const text = StringValueObject.create('abc');
        const blankText = StringValueObject.create(' ');

        expect(text.abs().getValue()).toBe(ErrorType.VALUE);
        expect(text.sqrt().getValue()).toBe(ErrorType.VALUE);
        expect(text.round(NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
        expect(text.ceil(NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
        expect(text.floor(NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
        expect(text.mod(NumberValueObject.create(5)).getValue()).toBe(ErrorType.VALUE);
        expect(text.pow(NumberValueObject.create(2)).getValue()).toBe(ErrorType.VALUE);
        expect(text.atan2(NumberValueObject.create(1)).getValue()).toBe(ErrorType.VALUE);
        expect(blankText.round(NumberValueObject.create(0)).getValue()).toBe(ErrorType.VALUE);
    });

    it('coerces numeric string second operands and propagates errors in NumberValueObject binary math methods', () => {
        expect(NumberValueObject.create(3.14159).round(StringValueObject.create('2')).getValue()).toBe(3.14);
        expect(NumberValueObject.create(3.14159).ceil(StringValueObject.create('2')).getValue()).toBe(3.15);
        expect(NumberValueObject.create(3.14159).floor(StringValueObject.create('2')).getValue()).toBe(3.14);
        expect(NumberValueObject.create(42).mod(StringValueObject.create('5')).getValue()).toBe(2);
        expect(NumberValueObject.create(2).pow(StringValueObject.create('3')).getValue()).toBe(8);
        expect(NumberValueObject.create(1).atan2(StringValueObject.create('1')).getValue()).toBeCloseTo(Math.PI / 4, 12);

        expect(NumberValueObject.create(3.14159).round(StringValueObject.create('abc')).getValue()).toBe(ErrorType.VALUE);
        expect(NumberValueObject.create(42).mod(StringValueObject.create('0')).getValue()).toBe(ErrorType.DIV_BY_ZERO);

        const naError = ErrorValueObject.create(ErrorType.NA);
        expect(NumberValueObject.create(3.14159).round(naError).getValue()).toBe(ErrorType.NA);
        expect(NumberValueObject.create(3.14159).ceil(naError).getValue()).toBe(ErrorType.NA);
        expect(NumberValueObject.create(3.14159).floor(naError).getValue()).toBe(ErrorType.NA);
        expect(NumberValueObject.create(42).mod(naError).getValue()).toBe(ErrorType.NA);
        expect(NumberValueObject.create(1).atan2(naError).getValue()).toBe(ErrorType.NA);
    });

    it('preserves original error types on ErrorValueObject math methods', () => {
        const divError = ErrorValueObject.create(ErrorType.DIV_BY_ZERO);
        const naError = ErrorValueObject.create(ErrorType.NA);

        expect(divError.abs().getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(divError.sqrt().getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(divError.round(NumberValueObject.create(0)).getValue()).toBe(ErrorType.DIV_BY_ZERO);
        expect(naError.ceil(NumberValueObject.create(0)).getValue()).toBe(ErrorType.NA);
        expect(naError.floor(NumberValueObject.create(0)).getValue()).toBe(ErrorType.NA);
        expect(naError.mod(NumberValueObject.create(5)).getValue()).toBe(ErrorType.NA);
        expect(naError.pow(NumberValueObject.create(2)).getValue()).toBe(ErrorType.NA);
        expect(naError.atan2(NumberValueObject.create(1)).getValue()).toBe(ErrorType.NA);
    });

    it('evaluates math operations on ArrayValueObject containing StringValueObject elements', () => {
        const stringNumbers = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('42.4'), StringValueObject.create('100.6'), StringValueObject.create('abc')]],
            rowCount: 1,
            columnCount: 3,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        const stringDigits = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('0')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });

        expect(transformToValue(stringNumbers.round(stringDigits).getArrayValue())).toStrictEqual([[42, 101, ErrorType.VALUE]]);
        expect(transformToValue(stringNumbers.ceil(stringDigits).getArrayValue())).toStrictEqual([[43, 101, ErrorType.VALUE]]);
        expect(transformToValue(stringNumbers.floor(stringDigits).getArrayValue())).toStrictEqual([[42, 100, ErrorType.VALUE]]);

        const sqrtInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('9'), StringValueObject.create('16')]],
            rowCount: 1,
            columnCount: 2,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(sqrtInputs.sqrt().getArrayValue())).toStrictEqual([[3, 4]]);

        const absInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('-5')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(absInputs.abs().getArrayValue())).toStrictEqual([[5]]);

        const powInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('2')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(powInputs.pow(NumberValueObject.create(3)).getArrayValue())).toStrictEqual([[8]]);

        const modInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('42')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(modInputs.mod(NumberValueObject.create(5)).getArrayValue())).toStrictEqual([[2]]);

        const logInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('100'), StringValueObject.create('1000')]],
            rowCount: 1,
            columnCount: 2,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(logInputs.log10().getArrayValue())).toStrictEqual([[2, 3]]);

        const trigInputs = ArrayValueObject.create({
            calculateValueList: [[StringValueObject.create('0')]],
            rowCount: 1,
            columnCount: 1,
            unitId: '',
            sheetId: '',
            row: 0,
            column: 0,
        });
        expect(transformToValue(trigInputs.exp().getArrayValue())).toStrictEqual([[1]]);
        expect(transformToValue(trigInputs.sin().getArrayValue())).toStrictEqual([[0]]);
        expect(transformToValue(trigInputs.cos().getArrayValue())).toStrictEqual([[1]]);
    });
});
