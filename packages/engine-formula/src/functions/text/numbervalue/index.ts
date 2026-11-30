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

import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

interface INumbervalueText {
    text: string;
    negative: boolean;
    percentCount: number;
}

function splitNumbervalueText(compact: string): INumbervalueText | undefined {
    let text = compact.replace(/%+$/u, '');
    let percentCount = compact.length - text.length;
    if (text === '') return { text, negative: false, percentCount };

    const sign = /^[+-]/u.test(text) ? text[0] : '';
    text = text.slice(sign.length);
    const currency = /^[$€]/u.test(text);
    if (currency) text = text.slice(1);
    if (text.startsWith('(') && text.endsWith(')')) {
        const inner = text.slice(1, -1);
        text = inner.replace(/%+$/u, '');
        const innerPercent = inner.length - text.length;
        const innerCurrency = /^[$€]/u.test(text);
        if (innerCurrency) text = text.slice(1);
        if (sign !== '' || (currency && innerCurrency) || (innerPercent > 0 && (currency || innerCurrency)) ||
            /^[+-]/u.test(text) || text === '') {
            return;
        }
        percentCount += innerPercent;
        return { text, negative: true, percentCount };
    }
    if (text === '' || (sign !== '' && /^[+-]/u.test(text))) return;
    return { text, negative: sign === '-', percentCount };
}

function parseNumbervalueDate(text: string, original: BaseValueObject): number {
    if (!/^\d+(?:\/\d+){1,2}$|^\d+(?::\d+){1,2}$/u.test(text)) return Number.NaN;
    return Number(StringValueObject.create(text).withDateSystem(original.getDateSystem()).convertToNumberObjectValue().getValue());
}

export class ExcelNumbervalue extends BaseFunction {
    override minParams = 1;

    override maxParams = 3;

    override isArgumentsIgnoreNumberPattern(): boolean {
        return true;
    }

    override calculate(text: BaseValueObject, decimalSeparator?: BaseValueObject, groupSeparator?: BaseValueObject): BaseValueObject {
        const _decimalSeparator = decimalSeparator ?? StringValueObject.create('.');

        const maxRowLength = Math.max(
            text.isArray() ? (text as ArrayValueObject).getRowCount() : 1,
            _decimalSeparator.isArray() ? (_decimalSeparator as ArrayValueObject).getRowCount() : 1,
            groupSeparator?.isArray() ? (groupSeparator as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            text.isArray() ? (text as ArrayValueObject).getColumnCount() : 1,
            _decimalSeparator.isArray() ? (_decimalSeparator as ArrayValueObject).getColumnCount() : 1,
            groupSeparator?.isArray() ? (groupSeparator as ArrayValueObject).getColumnCount() : 1
        );

        const textArray = expandArrayValueObject(maxRowLength, maxColumnLength, text, ErrorValueObject.create(ErrorType.NA));
        const decimalSeparatorArray = expandArrayValueObject(maxRowLength, maxColumnLength, _decimalSeparator, ErrorValueObject.create(ErrorType.NA));
        const groupSeparatorArray = groupSeparator ? expandArrayValueObject(maxRowLength, maxColumnLength, groupSeparator, ErrorValueObject.create(ErrorType.NA)) : undefined;

        const resultArray = textArray.mapValue((textObject, rowIndex, columnIndex) => {
            const decimalSeparatorObject = decimalSeparatorArray.get(rowIndex, columnIndex) as BaseValueObject;
            const groupSeparatorObject = groupSeparator ? (groupSeparatorArray as ArrayValueObject).get(rowIndex, columnIndex) as BaseValueObject : undefined;

            if (textObject.isError()) {
                return textObject;
            }

            if (decimalSeparatorObject.isError()) {
                return decimalSeparatorObject;
            }

            if (groupSeparatorObject?.isError()) {
                return groupSeparatorObject;
            }

            if (decimalSeparatorObject.isNull() || groupSeparatorObject?.isNull()) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            if (textObject.isNull()) {
                return NumberValueObject.create(0);
            }

            return this._handleSingleObject(textObject, decimalSeparatorObject, groupSeparatorObject);
        });

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }

    protected _handleSingleObject(value: BaseValueObject, decimal: BaseValueObject, group: BaseValueObject | undefined): BaseValueObject {
        const decimalSeparator = String(decimal.getValue()).charAt(0);
        const groupSeparator = group ? String(group.getValue()).charAt(0) : decimalSeparator === ',' ? '.' : ',';
        if (decimalSeparator === '' || groupSeparator === '' || decimalSeparator === groupSeparator) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        const sum = splitNumbervalueText(String(value.getValue()).replace(/[\t\n\v\f\r ]+/gu, ''));
        if (!sum) return ErrorValueObject.create(ErrorType.VALUE);
        const { text, negative, percentCount } = sum;
        const [integer, fraction, ...other] = text.split(decimalSeparator);
        if (other.length > 0 || fraction?.includes(groupSeparator)) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        const normalized = integer.split(groupSeparator).join('') + (fraction === undefined ? '' : `.${fraction}`);
        const numericText = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/u;
        const number = normalized === '' ? 0 : numericText.test(normalized) ? Number(normalized) : parseNumbervalueDate(text, value);
        if (!Number.isFinite(number)) return ErrorValueObject.create(ErrorType.VALUE);
        return NumberValueObject.create((negative ? -number : number) / 100 ** percentCount + 0);
    }
}

export { ExcelNumbervalue as Numbervalue };
