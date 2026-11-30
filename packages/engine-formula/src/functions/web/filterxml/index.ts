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

import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { parseFilterXml, readFilterXmlNode, trimXmlSpace } from './parser';
import { selectFilterXml } from './xpath';

function readArgument(input: FunctionVariantType): BaseValueObject {
    if (!input.isReferenceObject()) return input as BaseValueObject;
    const value = (input as BaseReferenceObject).toArrayValueObject();
    return value.getRowCount() === 1 && value.getColumnCount() === 1 ? value.getFirstCell() : value;
}

function broadcastCell(value: BaseValueObject, row: number, column: number): BaseValueObject {
    if (!value.isArray()) return value;
    const array = value as ArrayValueObject;
    return array.get(array.getRowCount() === 1 ? 0 : row, array.getColumnCount() === 1 ? 0 : column)
        ?? ErrorValueObject.create(ErrorType.NA);
}

function invalidValue(): ErrorValueObject {
    return ErrorValueObject.create(ErrorType.VALUE);
}

export class ExcelFilterxml extends BaseFunction {
    override minParams = 2;
    override maxParams = 2;
    override needsReferenceObject = true;

    override calculate(xml: FunctionVariantType, path: FunctionVariantType): BaseValueObject {
        const values = [readArgument(xml), readArgument(path)];
        const arrays = values.filter((value): value is ArrayValueObject => value.isArray());
        if (arrays.length === 0) return this._select(values[0], values[1]);

        const rows = Math.max(...arrays.map((value) => value.getRowCount()));
        const columns = Math.max(...arrays.map((value) => value.getColumnCount()));
        const calculateValueList = Array.from({ length: rows }, (_, row) =>
            Array.from({ length: columns }, (_, column) => {
                const [xmlCell, pathCell] = values.map((value) => broadcastCell(value, row, column));
                const result = this._select(xmlCell, pathCell);
                return result.isArray() ? (result as ArrayValueObject).getFirstCell() : result;
            }));
        return ArrayValueObject.create({ calculateValueList, rowCount: rows, columnCount: columns, unitId: '', sheetId: '', row: 0, column: 0 });
    }

    private _select(xml: BaseValueObject, path: BaseValueObject): BaseValueObject {
        if (xml.isError()) return xml;
        if (path.isError()) return path;
        try {
            const document = parseFilterXml(xml.isNull() ? '' : String(xml.getValue()));
            const nodes = selectFilterXml(document, String(path.getValue()));
            if (nodes.length === 0) return invalidValue();
            const values = nodes.map((node) => this._convert(readFilterXmlNode(node)));
            if (values.length === 1) return values[0];
            return ArrayValueObject.create({
                calculateValueList: values.map((value) => [value]),
                rowCount: values.length,
                columnCount: 1,
                unitId: '',
                sheetId: '',
                row: 0,
                column: 0,
            });
        } catch {
            return invalidValue();
        }
    }

    private _convert(value: string): BaseValueObject {
        if (value === '') return invalidValue();
        const text = StringValueObject.create(value).withDateSystem(this.getDateSystem());
        if (trimXmlSpace(value) !== value.trim()) return text;
        if (/^(?:TRUE|FALSE)$/i.test(value)) return BooleanValueObject.create(value.toUpperCase() === 'TRUE');
        const number = text.convertToNumberObjectValue();
        return number.isNumber() ? number : text;
    }
}

export { ExcelFilterxml as Filterxml };
