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

import type { IRange, Nullable } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { compareToken } from '../../../basics/token';
import { ArrayOrderSearchType, getMatchModeValue, getSearchModeValue } from '../../../engine/utils/compare';
import { handleRegExp } from '../../../engine/utils/regexp-check';
import { baseValueObjectToArrayValueObject } from '../../../engine/utils/value-object';
import { ErrorValueObject, formatValueForFormulaText } from '../../../engine/value-object/base-value-object';
import { NullValueObject, NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { asVector, exactPosition } from '../excel-match';

export class Xlookup extends BaseFunction {
    override minParams = 3;

    override maxParams = 6;

    override lazyIfReferenceArrayArgumentIndexes = [1, 2];

    override needsReferenceObject = true;

    override calculate(
        lookupValue: BaseValueObject,
        lookupArray: BaseValueObject,
        returnArray: BaseValueObject,
        ifNotFound?: BaseValueObject,
        matchMode?: BaseValueObject,
        searchMode?: BaseValueObject
    ): BaseValueObject;
    override calculate(
        lookupValue: FunctionVariantType,
        lookupArray: FunctionVariantType,
        returnArray: FunctionVariantType,
        ifNotFound?: FunctionVariantType,
        matchMode?: FunctionVariantType,
        searchMode?: FunctionVariantType
    ): FunctionVariantType;
    // eslint-disable-next-line
    override calculate(
        lookupValueArg: FunctionVariantType,
        lookupArrayArg: FunctionVariantType,
        returnArrayArg: FunctionVariantType,
        ifNotFoundArg?: FunctionVariantType,
        matchModeArg?: FunctionVariantType,
        searchModeArg?: FunctionVariantType
    ): FunctionVariantType {
        const lookupValue = this._toValue(lookupValueArg);
        const lookupArray = this._toValue(lookupArrayArg);
        const ifNotFound = ifNotFoundArg == null ? undefined : this._toValue(ifNotFoundArg);
        const matchMode = matchModeArg == null ? undefined : this._toValue(matchModeArg);
        const searchMode = searchModeArg == null ? undefined : this._toValue(searchModeArg);
        let returnArray: ArrayValueObject | BaseReferenceObject;
        let returnRange: IRange | undefined;
        if (returnArrayArg.isReferenceObject()) {
            const reference = returnArrayArg as BaseReferenceObject;
            if (!reference.isMultiArea() && (!reference.getForcedSheetName() || reference.getForcedSheetId())) {
                returnRange = reference.getRangePosition();
                returnArray = reference;
            } else {
                returnArray = reference.toArrayValueObject();
            }
        } else {
            returnArray = baseValueObjectToArrayValueObject(returnArrayArg as BaseValueObject);
        }
        let _ifNotFound = ifNotFound ?? ErrorValueObject.create(ErrorType.NA);
        if (ifNotFound?.isNull()) {
            _ifNotFound = ErrorValueObject.create(ErrorType.NA);
        }

        let _matchMode = matchMode ?? NumberValueObject.create(0);
        if (matchMode?.isNull()) {
            _matchMode = NumberValueObject.create(0);
        }

        let _searchMode = searchMode ?? NumberValueObject.create(1);
        if (searchMode?.isNull()) {
            _searchMode = NumberValueObject.create(1);
        }

        const _lookupValue = this.currentFormulaRowCount > 1 || this.currentFormulaColumnCount > 1
            ? lookupValue
            : this._legacyImplicitLookupValue(lookupValue);

        if (_lookupValue.isError()) {
            return _lookupValue;
        }

        const rowCountLookup = lookupArray.isArray() ? (lookupArray as ArrayValueObject).getRowCount() : 1;
        const columnCountLookup = lookupArray.isArray() ? (lookupArray as ArrayValueObject).getColumnCount() : 1;
        const rowCountReturn = returnRange == null ? returnArray.getRowCount() : returnRange.endRow - returnRange.startRow + 1;
        const columnCountReturn = returnRange == null ? returnArray.getColumnCount() : returnRange.endColumn - returnRange.startColumn + 1;

        if (
            (rowCountLookup !== 1 && columnCountLookup !== 1) ||
            (rowCountLookup === 1 && columnCountLookup > 1 && columnCountLookup !== columnCountReturn) ||
            (columnCountLookup === 1 && rowCountLookup > 1 && rowCountLookup !== rowCountReturn)
        ) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (_matchMode.isError()) {
            return _matchMode;
        }

        if (_searchMode.isError()) {
            return _searchMode;
        }

        const matchModeValue = this.getIndexNumValue(_matchMode);

        if (matchModeValue instanceof ErrorValueObject) {
            return matchModeValue;
        }

        const searchModeValue = this.getIndexNumValue(_searchMode);

        if (searchModeValue instanceof ErrorValueObject) {
            return searchModeValue;
        }

        return this._getResult(
            _lookupValue,
            baseValueObjectToArrayValueObject(lookupArray),
            returnArray,
            _ifNotFound,
            matchModeValue,
            searchModeValue,
            rowCountLookup,
            columnCountLookup,
            rowCountReturn,
            columnCountReturn,
            ifNotFoundArg?.isReferenceObject() ? ifNotFoundArg as BaseReferenceObject : undefined,
            returnRange
        );
    }

    private _toValue(value: FunctionVariantType): BaseValueObject {
        return value.isReferenceObject() ? (value as BaseReferenceObject).toArrayValueObject() : value as BaseValueObject;
    }

    private _getResult(
        lookupValue: BaseValueObject,
        lookupArray: ArrayValueObject,
        returnArray: ArrayValueObject | BaseReferenceObject,
        ifNotFound: BaseValueObject,
        matchModeValue: number,
        searchModeValue: number,
        rowCountLookup: number,
        columnCountLookup: number,
        rowCountReturn: number,
        columnCountReturn: number,
        fallbackReference?: BaseReferenceObject,
        returnRange?: IRange
    ) {
        const lookupValueRowCount = lookupValue.isArray() ? (lookupValue as ArrayValueObject).getRowCount() : 1;
        const lookupValueColumnCount = lookupValue.isArray() ? (lookupValue as ArrayValueObject).getColumnCount() : 1;

        if (lookupValueRowCount > 1 || lookupValueColumnCount > 1) {
            const array = baseValueObjectToArrayValueObject(this._toValue(returnArray));
            const resultArray = rowCountLookup === 1 ? array.slice([0, 1]) : array.slice(undefined, [0, 1]);

            if (resultArray == null) {
                return ErrorValueObject.create(ErrorType.NA);
            }

            return lookupValue.map((value) => {
                return this._getLookupResult(value, lookupArray, resultArray!, ifNotFound, matchModeValue, searchModeValue);
            });
        }

        const _lookupValue = lookupValue.isArray() ? (lookupValue as ArrayValueObject).get(0, 0) as BaseValueObject : lookupValue;

        const sameShape = columnCountLookup === columnCountReturn && rowCountLookup === rowCountReturn;
        const axis = sameShape ? undefined : Number(columnCountLookup === columnCountReturn);
        return this._getLookupResult(_lookupValue, lookupArray, returnArray, fallbackReference ?? ifNotFound, matchModeValue, searchModeValue, axis, returnRange);
    }

    private _legacyImplicitLookupValue(lookupValue: BaseValueObject): BaseValueObject {
        if (!lookupValue.isArray()) {
            return lookupValue;
        }

        const array = lookupValue as ArrayValueObject;

        if (
            array.getUnitId() === '' ||
            array.getSheetId() === '' ||
            array.getCurrentRow() < 0 ||
            array.getCurrentColumn() < 0
        ) {
            return lookupValue;
        }

        const startRow = array.getCurrentRow();
        const startColumn = array.getCurrentColumn();
        const rowCount = array.getRowCount();
        const columnCount = array.getColumnCount();

        let rowIndex = -1;
        let columnIndex = -1;
        if (rowCount === 1 && columnCount === 1) {
            rowIndex = 0;
            columnIndex = 0;
        } else if (rowCount === 1) {
            rowIndex = 0;
            columnIndex = this.column - startColumn;
        } else if (columnCount === 1) {
            rowIndex = this.row - startRow;
            columnIndex = 0;
        } else {
            rowIndex = this.row - startRow;
            columnIndex = this.column - startColumn;
        }

        if (rowIndex < 0 || rowIndex >= rowCount || columnIndex < 0 || columnIndex >= columnCount) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        return array.get(rowIndex, columnIndex) as BaseValueObject || ErrorValueObject.create(ErrorType.VALUE);
    }

    private _getLookupResult(
        value: BaseValueObject,
        searchArray: ArrayValueObject,
        resultArray: ArrayValueObject,
        ifNotFound: BaseValueObject,
        matchModeValue: number,
        searchModeValue: number,
        axis?: number
    ): BaseValueObject;
    private _getLookupResult(
        value: BaseValueObject,
        searchArray: ArrayValueObject,
        resultArray: ArrayValueObject | BaseReferenceObject,
        ifNotFound: FunctionVariantType,
        matchModeValue: number,
        searchModeValue: number,
        axis: number | undefined,
        returnRange: IRange | undefined
    ): FunctionVariantType;
    private _getLookupResult(
        value: BaseValueObject,
        searchArray: ArrayValueObject,
        resultArray: ArrayValueObject | BaseReferenceObject,
        ifNotFound: FunctionVariantType,
        matchModeValue: number,
        searchModeValue: number,
        axis?: number,
        returnRange?: IRange
    ): FunctionVariantType {
        if (value.isError()) {
            return value;
        }

        const checkErrorCombination = this._checkErrorCombination(matchModeValue, searchModeValue);
        if (checkErrorCombination) {
            return checkErrorCombination;
        }

        const position = this._findPosition(value, searchArray, matchModeValue, searchModeValue);
        if (position instanceof ErrorValueObject) return position;
        if (position == null) {
            return ifNotFound;
        }

        if (returnRange != null) {
            const { startRow, endRow, startColumn, endColumn } = returnRange;
            const row = startRow + position.row;
            const column = startColumn + position.column;
            return this.createReferenceObject(resultArray as BaseReferenceObject, {
                startRow: row,
                endRow: axis === 1 ? endRow : row,
                startColumn: column,
                endColumn: axis === 0 ? endColumn : column,
            });
        }

        const array = resultArray as ArrayValueObject;
        if (axis === 0) {
            return array.slice([position.row, position.row + 1]) ?? ErrorValueObject.create(ErrorType.NA);
        }
        if (axis === 1) {
            return array.slice(undefined, [position.column, position.column + 1]) ?? ErrorValueObject.create(ErrorType.NA);
        }

        const result = array.get(position.row, position.column) ?? NullValueObject.create();
        return this._blankResultAsZero(result);
    }

    private _findPosition(
        value: BaseValueObject,
        searchArray: ArrayValueObject,
        matchModeValue: number,
        searchModeValue: number
    ): Nullable<{ row: number; column: number }> | ErrorValueObject {
        if (matchModeValue === 3) {
            const pattern = value.isNull() ? '' : formatValueForFormulaText(value.getValue());
            const ignoreCase = pattern.startsWith('(?i)');
            const { regExp } = handleRegExp(ignoreCase ? pattern.slice(4) : pattern, false, ignoreCase);
            if (!regExp) return ErrorValueObject.create(ErrorType.VALUE);
            let position: Nullable<{ row: number; column: number }>;
            const find = (candidate: Nullable<BaseValueObject>, row: number, column: number) => {
                if (candidate != null && !candidate.isError() && regExp.test(candidate.isNull() ? '' : formatValueForFormulaText(candidate.getValue()))) {
                    position = { row, column };
                    return false;
                }
            };
            if (searchModeValue === -1) searchArray.iteratorReverse(find);
            else searchArray.iterator(find);
            return position;
        }
        if ((searchModeValue === 2 || searchModeValue === -2) && matchModeValue !== 2) {
            const searchType = getSearchModeValue(searchModeValue);
            const matchType = getMatchModeValue(matchModeValue);
            const rowOrColumn = searchArray.binarySearch(value, searchType, matchType);
            if (rowOrColumn == null) {
                return null;
            }

            return searchArray.getRowCount() === 1
                ? { row: 0, column: rowOrColumn }
                : { row: rowOrColumn, column: 0 };
        }

        if (matchModeValue === 2) {
            if (value.isString() && String(value.getValue()).includes('~')) {
                return this._findExactPosition(value, searchArray, searchModeValue !== -1, true);
            }
            const matches = searchArray.compare(value, compareToken.EQUALS) as ArrayValueObject;
            return searchModeValue === -1 ? matches.getLastTruePosition() : matches.getFirstTruePosition();
        }

        if (matchModeValue === -1 || matchModeValue === 1) {
            return searchArray.orderSearch(
                value,
                matchModeValue === 1 ? ArrayOrderSearchType.MAX : ArrayOrderSearchType.MIN,
                searchModeValue === -1,
                false,
                true,
                true
            );
        }

        return this._findExactPosition(value, searchArray, searchModeValue !== -1);
    }

    private _findExactPosition(
        value: BaseValueObject,
        searchArray: ArrayValueObject,
        isFirst: boolean,
        wildcard = false
    ): Nullable<{ row: number; column: number }> {
        if (value.isString()) {
            // The lookup shape is validated before dispatch. Match mode 0 treats wildcards literally.
            const index = exactPosition(asVector(searchArray, false)!, value, !isFirst, wildcard);
            if (index === undefined) {
                return null;
            }
            return searchArray.getRowCount() === 1 ? { row: 0, column: index } : { row: index, column: 0 };
        }

        let position: Nullable<{ row: number; column: number }>;
        const find = (candidate: Nullable<BaseValueObject>, row: number, column: number) => {
            if (candidate != null && this._isExactMatch(candidate, value)) {
                position = { row, column };
                return false;
            }
        };

        if (isFirst) {
            searchArray.iterator(find);
        } else {
            searchArray.iteratorReverse(find);
        }

        return position;
    }

    private _isExactMatch(candidate: BaseValueObject, value: BaseValueObject): boolean {
        if (candidate.isError() || value.isError()) {
            return candidate.isError() && value.isError() && candidate.getValue() === value.getValue();
        }
        if (
            candidate.isNull() !== value.isNull() ||
            candidate.isNumber() !== value.isNumber() ||
            candidate.isString() !== value.isString() ||
            candidate.isBoolean() !== value.isBoolean()
        ) {
            return false;
        }

        return candidate.isEqual(value).getValue() === true;
    }

    private _blankResultAsZero(value: BaseValueObject) {
        if (value.isNull()) {
            return NumberValueObject.create(0);
        }

        return value;
    }

    /**
     * Wildcard matching and binary search cannot appear at the same time
     * @param matchModeValue
     * @param searchModeValue
     * @returns
     */
    private _checkErrorCombination(matchModeValue: number, searchModeValue: number) {
        if (![-1, 0, 1, 2, 3].includes(matchModeValue) || ![-2, -1, 1, 2].includes(searchModeValue) ||
            ((matchModeValue === 2 || matchModeValue === 3) && (searchModeValue === -2 || searchModeValue === 2))) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        return null;
    }
}
