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

import { regexp } from '@univerjs/core';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import {
    BooleanValueObject,
    NullValueObject,
    NumberValueObject,
    StringValueObject,
} from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Textsplit extends BaseFunction {
    override minParams = 2;

    override maxParams = 6;

    override calculate(text: BaseValueObject, colDelimiter: BaseValueObject, rowDelimiter?: BaseValueObject, ignoreEmpty?: BaseValueObject, matchMode?: BaseValueObject, padWith?: BaseValueObject) {
        let _rowDelimiter = rowDelimiter ?? NullValueObject.create();
        const _ignoreEmpty = ignoreEmpty ?? NumberValueObject.create(0);
        const _matchMode = matchMode ?? NumberValueObject.create(0);
        const _padWith = padWith ?? this._createDefaultPadding();

        let rowDelimiterValue: string[] = [];
        if (!_rowDelimiter.isNull()) {
            const { _variant, values } = this._getStringValues(_rowDelimiter, false);
            _rowDelimiter = _variant;
            rowDelimiterValue = values;
        }

        const allowBlankColDelimiter =
            rowDelimiter != null && !rowDelimiter.isNull() && !_rowDelimiter.isError() && rowDelimiterValue.length > 0;
        let _colDelimiter: BaseValueObject;
        let colDelimiterValue: string[];

        if (allowBlankColDelimiter && this._isBlankScalarDelimiter(colDelimiter)) {
            _colDelimiter = colDelimiter;
            colDelimiterValue = [];
        } else {
            const { _variant: colDelimiterVariant, values } = this._getStringValues(colDelimiter);
            _colDelimiter = colDelimiterVariant;
            colDelimiterValue = values;
        }

        const maxRowLength = Math.max(
            text.isArray() ? (text as ArrayValueObject).getRowCount() : 1,
            _ignoreEmpty.isArray() ? (_ignoreEmpty as ArrayValueObject).getRowCount() : 1,
            _matchMode.isArray() ? (_matchMode as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            text.isArray() ? (text as ArrayValueObject).getColumnCount() : 1,
            _ignoreEmpty.isArray() ? (_ignoreEmpty as ArrayValueObject).getColumnCount() : 1,
            _matchMode.isArray() ? (_matchMode as ArrayValueObject).getColumnCount() : 1
        );

        const textArray = expandArrayValueObject(maxRowLength, maxColumnLength, text, ErrorValueObject.create(ErrorType.NA));
        const ignoreEmptyArray = expandArrayValueObject(maxRowLength, maxColumnLength, _ignoreEmpty, ErrorValueObject.create(ErrorType.NA));
        const matchModeArray = expandArrayValueObject(maxRowLength, maxColumnLength, _matchMode, ErrorValueObject.create(ErrorType.NA));

        const resultArray = this._getResultArray(
            textArray,
            _colDelimiter,
            _rowDelimiter,
            ignoreEmptyArray,
            matchModeArray,
            _padWith,
            colDelimiterValue,
            rowDelimiterValue
        );

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as ArrayValueObject;
        } else {
            return resultArray.map((item) => (item as ArrayValueObject).get(0, 0) as BaseValueObject);
        }
    }

    private _getStringValues(variant: BaseValueObject, isNotNull = true) {
        let _variant = variant;
        const values: string[] = [];

        if (_variant.isArray()) {
            (_variant as ArrayValueObject).iterator((variantObject) => {
                if (variantObject?.isError()) {
                    _variant = variantObject;
                    return false;
                }

                if (variantObject?.isNull() && isNotNull) {
                    _variant = ErrorValueObject.create(ErrorType.VALUE);
                    return false;
                }

                const value = this._getRegExpStringValue(variantObject as BaseValueObject);

                if (value === '') {
                    _variant = ErrorValueObject.create(ErrorType.VALUE);
                    return false;
                }

                values.push(value);
            });
        } else {
            if (_variant.isNull() && isNotNull) {
                _variant = ErrorValueObject.create(ErrorType.VALUE);
            }

            const value = this._getRegExpStringValue(_variant);

            if (value === '') {
                _variant = ErrorValueObject.create(ErrorType.VALUE);
            }

            values.push(value);
        }

        return {
            _variant,
            values,
        };
    }

    private _getResultArray(
        textArray: ArrayValueObject,
        colDelimiter: BaseValueObject,
        rowDelimiter: BaseValueObject,
        ignoreEmptyArray: ArrayValueObject,
        matchModeArray: ArrayValueObject,
        padWith: BaseValueObject,
        colDelimiterValue: string[],
        rowDelimiterValue: string[]
    ) {
        const resultArray = textArray.map((textObject, rowIndex, columnIndex) => {
            let ignoreEmptyObject = ignoreEmptyArray.get(rowIndex, columnIndex) as BaseValueObject;
            let matchModeObject = matchModeArray.get(rowIndex, columnIndex) as BaseValueObject;

            const _variantsError = this._checkVariantsError(textObject, colDelimiter, rowDelimiter, ignoreEmptyObject, matchModeObject);

            if (_variantsError.isError()) {
                return _variantsError;
            }

            if (this._isEmptyInput(textObject)) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            let _padWith = padWith;

            if (_padWith.isArray()) {
                const padWithRowCount = (_padWith as ArrayValueObject).getRowCount();
                const padWithColumnCount = (_padWith as ArrayValueObject).getColumnCount();

                if (padWithRowCount > 1 || padWithColumnCount > 1) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }

                _padWith = (_padWith as ArrayValueObject).get(0, 0) as BaseValueObject;
            }

            let textValue = `${textObject.getValue()}`;

            if (textObject.isBoolean()) {
                textValue = textValue.toLocaleUpperCase();
            }

            if (ignoreEmptyObject.isString()) {
                ignoreEmptyObject = ignoreEmptyObject.convertToNumberObjectValue();

                if (ignoreEmptyObject.isError()) {
                    return ignoreEmptyObject;
                }
            }

            const ignoreEmptyValue = Math.floor(+ignoreEmptyObject.getValue());

            if (matchModeObject.isString()) {
                matchModeObject = matchModeObject.convertToNumberObjectValue();

                if (matchModeObject.isError()) {
                    return matchModeObject;
                }
            }

            const matchModeValue = Math.floor(+matchModeObject.getValue());

            if (matchModeValue < 0 || matchModeValue > 1) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            let padWithValue = `${_padWith.getValue()}`;

            if (_padWith.isBoolean()) {
                padWithValue = padWithValue.toLocaleUpperCase();
            }

            return this._getResult(textValue, colDelimiterValue, rowDelimiterValue, ignoreEmptyValue, matchModeValue, padWithValue, _padWith);
        });

        return resultArray;
    }

    private _getResult(
        textValue: string,
        colDelimiterValue: string[],
        rowDelimiterValue: string[],
        ignoreEmptyValue: number,
        matchModeValue: number,
        padWithValue: string,
        padWith: BaseValueObject
    ) {
        const rowDelimiterRegExp = new RegExp(rowDelimiterValue.join('|'), `g${!matchModeValue ? '' : 'i'}`);
        const colDelimiterRegExp = new RegExp(colDelimiterValue.join('|'), `g${!matchModeValue ? '' : 'i'}`);

        const resultRows = rowDelimiterValue.length > 0 ? textValue.split(rowDelimiterRegExp) : [textValue];

        let resultColsMaxCount = 1;

        let result = resultRows.map((row) => {
            let cols = colDelimiterValue.length > 0 ? row.split(colDelimiterRegExp) : [row];

            if (ignoreEmptyValue) {
                cols = cols.filter((col) => col !== '');
            }

            resultColsMaxCount = Math.max(resultColsMaxCount, cols.length);

            return cols;
        });

        if (this._preserveTextTokens()) {
            const values = result.map((row) => Array.from({ length: resultColsMaxCount }, (_, column) =>
                column < row.length ? StringValueObject.create(row[column]) : padWith));
            return ArrayValueObject.create({
                calculateValueList: values,
                rowCount: values.length,
                columnCount: resultColsMaxCount,
                unitId: '',
                sheetId: '',
                row: -1,
                column: -1,
            });
        }

        result = result.map((row) => {
            let _row = row;

            if (_row.length < resultColsMaxCount) {
                _row = _row.concat(new Array(resultColsMaxCount - _row.length).fill(padWithValue));
            }

            return _row;
        });

        return ArrayValueObject.createByArray(result);
    }

    protected _createDefaultPadding(): BaseValueObject {
        return StringValueObject.create(ErrorType.NA);
    }

    protected _isEmptyInput(value: BaseValueObject): boolean {
        return value.isNull();
    }

    protected _preserveTextTokens(): boolean {
        return false;
    }

    private _checkVariantsError(...variantas: BaseValueObject[]) {
        for (let i = 0; i < variantas.length; i++) {
            const variant = variantas[i];

            if (variant.isError()) {
                return variant;
            }
        }

        return BooleanValueObject.create(true);
    }

    private _getRegExpStringValue(valueObject: BaseValueObject): string {
        let value = valueObject.getValue() as string;

        if (valueObject.isNull()) {
            value = '\\s';
        }

        if (valueObject.isBoolean()) {
            value = value ? 'TRUE' : 'FALSE';
        }

        value += '';

        return regexp.escapeRegExp(value);
    }

    private _isBlankScalarDelimiter(valueObject: BaseValueObject): boolean {
        return !valueObject.isArray() && (valueObject.isNull() || `${valueObject.getValue()}` === '');
    }
}

export class ExcelTextsplit extends Textsplit {
    protected override _createDefaultPadding(): BaseValueObject {
        return ErrorValueObject.create(ErrorType.NA);
    }

    protected override _isEmptyInput(value: BaseValueObject): boolean {
        return super._isEmptyInput(value) || value.getValue() === '';
    }

    protected override _preserveTextTokens(): boolean {
        return true;
    }
}
