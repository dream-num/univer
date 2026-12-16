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

import type { IColumnData, IObjectArrayPrimitiveType } from '@univerjs/core';
import { HorizontalAlign, numfmt, Tools } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { addQuotesBothSides } from '../../../engine/utils/reference';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';

function decimalPlaces(pattern: string): number {
    return pattern.match(/\.([0#?]+)/u)?.[1]?.length ?? 0;
}

function getCellFormatCode(pattern?: string): string {
    if (!pattern || /^general$/iu.test(pattern.trim())) return 'G';

    const normalized = pattern
        .split(';')[0]
        .replace(/"[^"]*"/gu, '')
        .replace(/\\./gu, '')
        .replace(/_.|\*./gu, '')
        .toLocaleLowerCase();
    const hasDate = /[yd]/u.test(normalized);
    const hasTime = /h|s/u.test(normalized);

    if (hasDate) return 'D4';
    if (hasTime) return /s/u.test(normalized) ? 'D8' : 'D9';
    if (/%/u.test(normalized)) return `P${decimalPlaces(normalized)}`;
    if (/[eE][+-]?0+/u.test(normalized)) return `S${decimalPlaces(normalized)}`;
    if (/[$£¥€]/u.test(normalized)) return `C${decimalPlaces(normalized)}`;
    if (/,/u.test(normalized)) return `,${decimalPlaces(normalized)}`;
    if (/[0#?]/u.test(normalized)) return `F${decimalPlaces(normalized)}`;
    return 'G';
}

export class Cell extends BaseFunction {
    override needsReferenceObject = true;

    override lazyIfReferenceArrayArgumentIndexes = [1];

    override minParams = 2;

    override maxParams = 2;

    override calculate(infoType: FunctionVariantType, reference: FunctionVariantType) {
        let _infoType = infoType;

        if (_infoType.isError()) {
            return _infoType;
        }

        if (_infoType.isReferenceObject()) {
            _infoType = (_infoType as BaseReferenceObject).toArrayValueObject();
        }

        if (_infoType.isArray()) {
            const rowCount = (_infoType as ArrayValueObject).getRowCount();
            const columnCount = (_infoType as ArrayValueObject).getColumnCount();

            if (rowCount === 1 && columnCount === 1) {
                const infoTypeObject = (_infoType as ArrayValueObject).get(0, 0) as BaseValueObject;

                return this._handleSingleObject(infoTypeObject, reference);
            }

            return (_infoType as ArrayValueObject).map((infoTypeObject) => {
                if (infoTypeObject.isError()) {
                    return infoTypeObject;
                }

                return this._handleSingleObject(infoTypeObject, reference, true);
            });
        }

        return this._handleSingleObject(_infoType as BaseValueObject, reference);
    }

    protected _handleSingleObject(infoType: BaseValueObject, reference: FunctionVariantType, infoTypeIsArray: boolean = false) {
        let _reference = reference;

        if (_reference.isError()) {
            return _reference as ErrorValueObject;
        }

        if (!_reference.isReferenceObject()) {
            return ErrorValueObject.create(ErrorType.NA);
        }

        const currentActiveSheetData = (_reference as BaseReferenceObject).getCurrentActiveSheetData();
        const { columnData, defaultColumnWidth } = currentActiveSheetData;
        const forcedSheetName = (_reference as BaseReferenceObject).getForcedSheetName();

        const referenceObject = _reference as BaseReferenceObject;
        const cellData = referenceObject.getCellData(
            referenceObject.getRangePosition().startRow,
            referenceObject.getRangePosition().startColumn
        );
        const numberFormat = referenceObject.getCurrentStylesData()?.getStyleByCell(cellData)?.n?.pattern;

        _reference = referenceObject.toArrayValueObject();

        const _currentRow = (_reference as ArrayValueObject).getCurrentRow();
        const _currentColumn = (_reference as ArrayValueObject).getCurrentColumn();

        _reference = (_reference as ArrayValueObject).getFirstCell();

        const infoTypeValue = `${infoType.getValue()}`;

        let result;

        switch (infoTypeValue.toLocaleLowerCase()) {
            case 'address':
                return StringValueObject.create(
                    `${forcedSheetName ? `${addQuotesBothSides(forcedSheetName)}!` : ''}$${Tools.chatAtABC(_currentColumn)}$${_currentRow + 1}`
                );
            case 'col':
                return NumberValueObject.create(_currentColumn + 1);
            case 'color':
                // This value is not supported in Excel for the web. return 0.
                return NumberValueObject.create(0);
            case 'contents':
                return _reference;
            case 'filename':
                // This value is not supported in Excel for the web. google sheet return #VALUE!.
                return ErrorValueObject.create(ErrorType.VALUE);
            case 'format':
                return StringValueObject.create(getCellFormatCode(numberFormat));
            case 'parentheses':
                // This value is not supported in Excel for the web. return 0.
                return NumberValueObject.create(0);
            case 'prefix':
                // This value is not supported in Excel for the web. return ''.
                return StringValueObject.create('');
            case 'protect':
                // This value is not supported in Excel for the web. return 1.
                return NumberValueObject.create(1);
            case 'row':
                return NumberValueObject.create(_currentRow + 1);
            case 'type':
                result = 'v';

                if (_reference.isNull()) {
                    result = 'b';
                }

                if (_reference.isString()) {
                    result = 'l';
                }

                return StringValueObject.create(result);
            case 'width':
                return this._getWidthResult(columnData, defaultColumnWidth as number, _currentColumn, infoTypeIsArray);
            default:
                return ErrorValueObject.create(ErrorType.VALUE);
        }
    }

    private _getWidthResult(columnData: IObjectArrayPrimitiveType<Partial<IColumnData>>, defaultColumnWidth: number, _currentColumn: number, infoTypeIsArray: boolean): BaseValueObject {
        let result = columnData[_currentColumn]?.w;

        if (!result && result !== 0) {
            result = defaultColumnWidth as number;
        }

        if (infoTypeIsArray) {
            return NumberValueObject.create(result);
        }

        const resultArray = [[result, result === defaultColumnWidth]];

        return ArrayValueObject.createByArray(resultArray);
    }
}

function excelCellFormat(type: string, pattern: string): BaseValueObject {
    const { BREAK, COLOR, CONDITION, ESCAPED, FILL, SKIP, STRING, LOCALE, DURATION } = numfmt.tokenTypes;
    const tokens = numfmt.tokenize(pattern);
    const firstBreak = tokens.findIndex(({ type }) => type === BREAK);
    const positive = firstBreak === -1 ? tokens : tokens.slice(0, firstBreak);
    const afterPositive = firstBreak === -1 ? [] : tokens.slice(firstBreak + 1);
    const lastNumericToken = afterPositive.findIndex(({ type }) => type === BREAK);
    const negative = lastNumericToken === -1 ? afterPositive : afterPositive.slice(0, lastNumericToken);
    const hasColor = negative.length > 0 && [...positive, ...negative].some(({ type }) => type === COLOR);
    const leading = positive.find(({ type }) => type !== COLOR && type !== CONDITION);
    const parentheses = leading?.raw === '(';
    if (type === 'color') return NumberValueObject.create(Number(hasColor));
    if (type === 'parentheses') return NumberValueObject.create(Number(parentheses));

    const format = numfmt.getFormatInfo(pattern);
    const raw = positive
        .filter(({ type }) => ![COLOR, CONDITION, ESCAPED, FILL, SKIP, STRING, LOCALE].some((ignored) => type === ignored))
        .map(({ raw }) => raw)
        .join('')
        .toLowerCase();
    const fractionDigits = raw.match(/\.([0#?]+)/u)?.[1]?.length ?? 0;
    const grouping = raw.includes('#,##') ? ',' : 'F';
    let code = format.code.replace(/(?:-|\(\))+$/u, '');
    if (/^\[\$-f800\]/iu.test(pattern.trimStart()) || positive.some(({ type }) => type === DURATION)) {
        code = 'G';
    } else if (positive.some(({ type }) => type === LOCALE) && /^m{1,2}\/d{1,2}\/y{2,4}$/u.test(raw)) {
        code = 'D2';
    } else if (/^h{1,2}:m{1,2}:s{1,2}\.0+$/u.test(raw)) {
        code = 'D8';
    } else if (raw.includes('$')) {
        code = `C${fractionDigits}`;
    } else if (format.type === 'currency') {
        code = `${grouping}${fractionDigits}`;
    } else if (/e[+-]0/u.test(raw)) {
        code = `S${fractionDigits}`;
    }
    return StringValueObject.create(`${code}${hasColor ? '-' : ''}${parentheses ? '()' : ''}`);
}

export class ExcelCell extends Cell {
    override implicitIntersectionReferenceArguments = [1];

    protected override _handleSingleObject(infoType: BaseValueObject, reference: FunctionVariantType, infoTypeIsArray = false): BaseValueObject {
        if (infoType.isError()) return infoType;
        if (!reference.isReferenceObject()) return super._handleSingleObject(infoType, reference, infoTypeIsArray);

        const target = reference as BaseReferenceObject;
        const { startRow, startColumn } = target.getRangePosition();
        const type = String(infoType.getValue()).toLowerCase();
        switch (type) {
            case 'contents':
                return target.getCellByPosition(startRow, startColumn);
            case 'prefix': {
                const raw = target.getCurrentActiveSheetData()?.cellData.getValue(startRow, startColumn);
                if (raw?.v == null || raw.f || raw.si || !target.getCellByPosition(startRow, startColumn).isString()) {
                    return StringValueObject.create('');
                }
                const alignment = target.getCurrentStylesData()?.getStyleByCell(raw)?.ht;
                return StringValueObject.create(alignment === HorizontalAlign.CENTER ? '^' : alignment === HorizontalAlign.RIGHT ? '"' : "'");
            }
            case 'format':
            case 'color':
            case 'parentheses': {
                const raw = target.getCurrentActiveSheetData()?.cellData.getValue(startRow, startColumn);
                const style = target.getCurrentStylesData()?.getStyleByCell(raw);
                return excelCellFormat(type, style?.n?.pattern ?? 'General');
            }
            default:
                return super._handleSingleObject(infoType, reference, infoTypeIsArray);
        }
    }
}
