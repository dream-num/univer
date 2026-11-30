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

import type { BaseReferenceObject } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { formulaInputText } from '../excel-text-serialization.internal';
import { excelProperCase } from './excel-proper-case';

export class ExcelProper extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;
    override needsReferenceObject = true;

    override calculate(input: BaseValueObject | BaseReferenceObject): BaseValueObject {
        const reference = input.isReferenceObject();
        const value = reference ? (input as BaseReferenceObject).toArrayValueObject() : input as BaseValueObject;
        if (!value.isArray()) return this._convert(value);
        const array = value as ArrayValueObject;
        if (reference && array.getRowCount() === 1 && array.getColumnCount() === 1) {
            return this._convert(array.getFirstCell());
        }
        return array.mapValue((element) => this._convert(element));
    }

    private _convert(value: BaseValueObject): BaseValueObject {
        if (value.isError()) return value;
        return StringValueObject.create(excelProperCase(formulaInputText(value)));
    }
}

export { ExcelProper as Proper };
