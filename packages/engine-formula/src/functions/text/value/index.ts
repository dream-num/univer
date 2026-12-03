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
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

export class Value extends BaseFunction {
    override minParams = 1;

    override maxParams = 1;

    override calculate(text: BaseValueObject): BaseValueObject {
        if (text.isArray()) {
            const resultArray = (text as ArrayValueObject).mapValue((textObject) => this._handleSingleObject(textObject));

            if ((resultArray as ArrayValueObject).getRowCount() === 1 && (resultArray as ArrayValueObject).getColumnCount() === 1) {
                return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
            }

            return resultArray;
        }

        return this._handleSingleObject(text);
    }

    protected _handleSingleObject(text: BaseValueObject): BaseValueObject {
        if (text.isError()) {
            return text;
        }

        if (text.isBoolean()) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        let _text = text;

        if (text.isString()) {
            _text = _text.convertToNumberObjectValue();

            if (_text.isError()) {
                return _text;
            }
        }

        const textValue = +_text.getValue();

        return NumberValueObject.create(textValue);
    }
}

function hasNumericGap(text: string): boolean {
    return text.split(/\s+/u).some((left, index, parts) => {
        const right = parts[index + 1];
        return right !== undefined && /[0-9]$/u.test(left) && /^[0-9]/u.test(right) &&
            !(right.includes(':') && /^\d{1,4}-\d{1,2}-\d{1,4}$/u.test(left));
    });
}

function invalidValueText(raw: string): boolean {
    const text = raw.trim();
    return /[₩¥£￥０-９]/u.test(text) ||
        /[$€]$/u.test(text) ||
        /%(?!\s*\)?$)/u.test(text) ||
        /[0-9][Ee][^,]*,/u.test(text) ||
        (!text.includes('/') && hasNumericGap(text));
}

export class ExcelValue extends Value {
    protected override _handleSingleObject(value: BaseValueObject): BaseValueObject {
        if (value.isString() && invalidValueText(String(value.getValue()))) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        return super._handleSingleObject(value);
    }
}
