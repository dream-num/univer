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
import { MAX_COLUMN_COUNT, MAX_ROW_COUNT } from '@univerjs/core';
import type { BaseAstNode } from '../../../engine/ast-node/base-ast-node';
import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { NodeType } from '../../../engine/ast-node/node-type';
import { deserializeRangeWithSheet } from '../../../engine/utils/reference';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

function fixedReferenceShape(node: BaseAstNode): [number, number] | undefined {
    const token = node.nodeType === NodeType.UNION && node.getToken() === ':'
        ? node.getChildren().filter((child) => child.nodeType === NodeType.REFERENCE).map((child) => child.getToken()).join(':')
        : node.nodeType === NodeType.REFERENCE ? node.getToken() : '';
    if (!/^\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?$/i.test(token)) return;
    const { range } = deserializeRangeWithSheet(token);
    if (range.startAbsoluteRefType !== range.endAbsoluteRefType) return;
    return [range.endRow - range.startRow + 1, range.endColumn - range.startColumn + 1];
}

function lookupArgumentValue(argument: FunctionVariantType): BaseValueObject {
    return argument.isReferenceObject() ? (argument as BaseReferenceObject).toArrayValueObject() : argument as BaseValueObject;
}

export class Lookup extends BaseFunction {
    override minParams = 2;

    override maxParams = 3;

    override lazyIfReferenceArrayArgumentIndexes = [1, 2];

    override needsExpandParams = true;

    override calculate(
        lookupValue: BaseValueObject,
        lookupVectorOrArray: ArrayValueObject,
        resultVector?: BaseValueObject
    ) {
        if (lookupValue.isError()) {
            return lookupValue;
        }

        if (lookupVectorOrArray.isError()) {
            return ErrorValueObject.create(ErrorType.REF);
        }

        if (!lookupVectorOrArray.isArray()) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (resultVector?.isError()) {
            return resultVector;
        }

        if (lookupVectorOrArray.getColumnCount() === 1 || lookupVectorOrArray.getRowCount() === 1) {
            if (resultVector != null && !resultVector.isArray()) {
                return ErrorValueObject.create(ErrorType.REF);
            }
            return this._handleVector(lookupValue, lookupVectorOrArray, resultVector as ArrayValueObject);
        }

        return this._handleArray(lookupValue, lookupVectorOrArray);
    }

    private _handleVector(
        lookupValue: BaseValueObject,
        lookupVector: ArrayValueObject,
        resultVector?: ArrayValueObject
    ) {
        let _resultVector = resultVector;

        if (_resultVector == null) {
            _resultVector = lookupVector;
        } else if (
            _resultVector.getRowCount() !== lookupVector.getRowCount() ||
            _resultVector.getColumnCount() !== lookupVector.getColumnCount()
        ) {
            return ErrorValueObject.create(ErrorType.REF);
        }

        if (lookupValue.isArray()) {
            return lookupValue.map((value) => {
                return this.binarySearch(value, lookupVector, _resultVector!);
            });
        }

        return this.binarySearch(lookupValue, lookupVector, _resultVector);
    }

    private _handleArray(lookupValue: BaseValueObject, lookupArray: ArrayValueObject) {
        const rowCount = lookupArray.getRowCount();

        const columnCount = lookupArray.getColumnCount();

        let searchArray: Nullable<ArrayValueObject>;

        let resultArray: Nullable<ArrayValueObject>;

        if (columnCount > rowCount) {
            searchArray = (lookupArray as ArrayValueObject).slice([0, 1]);

            resultArray = (lookupArray as ArrayValueObject).slice([rowCount - 1, rowCount]);
        } else {
            searchArray = (lookupArray as ArrayValueObject).slice(undefined, [0, 1]);

            resultArray = (lookupArray as ArrayValueObject).slice(undefined, [columnCount - 1, columnCount]);
        }

        if (searchArray == null || resultArray == null) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (lookupValue.isArray()) {
            return lookupValue.map((value) => {
                return this.binarySearch(value, searchArray!, resultArray!);
            });
        }

        return this.binarySearch(lookupValue, searchArray, resultArray);
    }
}

export class ExcelLookup extends Lookup {
    override needsExpandParams = false;
    override needsReferenceObject = true;
    private _projectedResult: BaseReferenceObject | undefined;

    override needsAddressDependencies = (args: readonly BaseAstNode[]): boolean => {
        if (args.length !== 3 || args[2].nodeType === NodeType.VALUE) return false;
        const search = fixedReferenceShape(args[1]);
        const result = fixedReferenceShape(args[2]);
        if (!search || !result) return true;
        if (Math.min(...search) > 1 || Math.min(...result) > 1) return false;
        return Math.max(...search) > Math.max(...result);
    };

    override takeAddressDependencyReferences(): readonly BaseReferenceObject[] | undefined {
        const projected = this._projectedResult;
        this._projectedResult = undefined;
        return projected ? [projected] : undefined;
    }

    override calculate(key: FunctionVariantType, source: FunctionVariantType, target?: FunctionVariantType): BaseValueObject {
        this._projectedResult = undefined;
        const value = lookupArgumentValue(key);
        const search = lookupArgumentValue(source) as ArrayValueObject;
        const result = target?.isReferenceObject() && search.isArray()
            ? this._projectResult(search, target as BaseReferenceObject)
            : target && lookupArgumentValue(target);
        if (value.isError()) return value;
        if (!result || !search.isArray() || (search.getRowCount() > 1 && search.getColumnCount() > 1)) {
            return super.calculate(value, search, result);
        }
        if (result.isError()) return result;

        const output = result.isArray() ? result as ArrayValueObject : undefined;
        const resultRows = output?.getRowCount() ?? 1;
        const resultColumns = output?.getColumnCount() ?? 1;
        const na = ErrorValueObject.create(ErrorType.NA);
        if (resultRows > 1 && resultColumns > 1) return na;

        const searchOne = (key: BaseValueObject) => output ? this.binarySearch(key, search, output) : this._scalarResult(key, search, result);
        return value.isArray() ? (value as ArrayValueObject).mapValue(searchOne) : searchOne(value);
    }

    private _projectResult(search: ArrayValueObject, target: BaseReferenceObject): BaseValueObject {
        const rows = target.getRowCount();
        const columns = target.getColumnCount();
        const searchRows = search.getRowCount();
        const searchColumns = search.getColumnCount();
        const length = Math.max(searchRows, searchColumns);
        if (target.isMultiArea() || (rows > 1 && columns > 1) || (searchRows > 1 && searchColumns > 1) || length <= Math.max(rows, columns)) {
            return lookupArgumentValue(target);
        }

        // A single cell extends across its row, independently of the search vector.
        const range = target.getRangePosition();
        const expanded = this.createReferenceObject(target, {
            ...range,
            endRow: rows === 1 ? range.endRow : Math.min(MAX_ROW_COUNT - 1, range.startRow + length - 1),
            endColumn: rows === 1 ? Math.min(MAX_COLUMN_COUNT - 1, range.startColumn + length - 1) : range.endColumn,
        });
        if (expanded instanceof ErrorValueObject) return expanded;
        this._projectedResult = expanded.withDateSystem(target.getDateSystem());
        return lookupArgumentValue(expanded);
    }

    override binarySearch(key: BaseValueObject, search: ArrayValueObject, result: ArrayValueObject): BaseValueObject {
        if (key.isError()) return key;
        const position = this._position(key, search);
        const rows = result.getRowCount();
        const columns = result.getColumnCount();
        if (position == null || position >= Math.max(rows, columns)) return ErrorValueObject.create(ErrorType.NA);
        const found = rows === 1 ? result.get(0, position) : result.get(position, 0);
        return found == null || found.isNull() ? NumberValueObject.create(0) : found;
    }

    private _position(key: BaseValueObject, search: ArrayValueObject): number | undefined {
        return search.binarySearch(key.isNull() ? NumberValueObject.create(0) : key, undefined, undefined, true);
    }

    private _scalarResult(key: BaseValueObject, search: ArrayValueObject, result: BaseValueObject): BaseValueObject {
        if (key.isError()) return key;
        return this._position(key, search) === 0 ? result : ErrorValueObject.create(ErrorType.NA);
    }
}
