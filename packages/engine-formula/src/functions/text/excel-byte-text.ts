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

import type { Ctor } from '@univerjs/core';
import type { BaseReferenceObject, FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject, formatValueForFormulaText } from '../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars } from '../financial/scalar-arguments';
import { formatExcelTextNumber } from './format-excel-text-number';

const MAX_INDEX = 0x7FFF_FFFF;

const MAX_CELL_TEXT_LENGTH = 32767;

export const valueError = () => ErrorValueObject.create(ErrorType.VALUE);

export function asText(value: BaseValueObject): string {
    if (value.isNull()) return '';
    if (value.isNumber()) return formatExcelTextNumber(Number(value.getValue()));
    return formatValueForFormulaText(value.getValue());
}

export function readCount(value: BaseValueObject | undefined, fallback: number): number {
    if (value == null) return fallback;
    if (value.isNull()) return 0;
    const number = Math.floor(Number(value.convertToNumberObjectValue().getValue()));
    return Number.isFinite(number) && number >= 0 ? number : NaN;
}

export function sliceEnd([value, countValue]: BaseValueObject[], fromRight: boolean): BaseValueObject {
    const count = readCount(countValue, 1);
    if (Number.isNaN(count)) return valueError();
    const text = asText(value);
    if (count >= text.length) return StringValueObject.create(text);
    if (count === 0) return StringValueObject.create('');
    const characters = Array.from(text);
    const result = fromRight ? characters.slice(-count) : characters.slice(0, count);
    return StringValueObject.create(result.join(''));
}

function dbcsCharByteLength(codePoint: number): number {
    if (codePoint <= 0x00FF || (codePoint >= 0xFF61 && codePoint <= 0xFF9F)) {
        return 1;
    }
    return 2;
}

export function midText([value, startValue, countValue]: BaseValueObject[]): BaseValueObject {
    const start = readCount(startValue, NaN);
    const count = readCount(countValue, NaN);
    if (!(start >= 1 && start <= MAX_INDEX && count >= 0 && count <= MAX_INDEX)) return valueError();
    return StringValueObject.create(asText(value).slice(start - 1, start - 1 + count));
}

export function midTextBytes([value, startValue, countValue]: BaseValueObject[]): BaseValueObject {
    const start = readCount(startValue, NaN);
    const count = readCount(countValue, NaN);
    if (!(start >= 1 && start <= MAX_INDEX && count >= 0 && count <= MAX_INDEX)) return valueError();
    if (count === 0) return StringValueObject.create('');

    const text = asText(value);
    const rangeStart = start - 1;
    const rangeEnd = rangeStart + count;
    let byteOffset = 0;
    let result = '';

    for (const char of text) {
        const charBytes = dbcsCharByteLength(char.codePointAt(0)!);
        const charStart = byteOffset;
        const charEnd = byteOffset + charBytes;
        byteOffset = charEnd;

        if (charEnd <= rangeStart) continue;
        if (charStart >= rangeEnd) break;

        // Excel replaces a split double-byte character at either boundary with a single ASCII space.
        result += charStart >= rangeStart && charEnd <= rangeEnd ? char : ' ';
    }

    return StringValueObject.create(result);
}

export function replaceText([value, startValue, countValue, replacement]: BaseValueObject[]): BaseValueObject {
    const start = readCount(startValue, NaN);
    const count = readCount(countValue, NaN);
    if (!(start >= 1 && start + count < MAX_INDEX)) return valueError();
    const text = asText(value);
    const result = text.slice(0, start - 1) + asText(replacement) + text.slice(start - 1 + count);
    return result.length > MAX_CELL_TEXT_LENGTH ? valueError() : StringValueObject.create(result);
}

function foldSearchText(text: string): string {
    if (!/[\u0080-\uFFFF]/.test(text)) return text.toUpperCase();
    return text.replace(/./gs, (unit) => {
        if (unit === 'ß') return 'ẞ';
        if (unit === 'ı') return unit;
        const upper = unit.toUpperCase();
        return upper.length === 1 ? upper : unit;
    });
}

function literalPattern(value: string): string {
    return value.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
}

function wildcardStart(text: string, pattern: string, start: number): number {
    // Match the fixed-length parts between stars in order. This avoids
    // backtracking through unbounded repetitions in the entire wildcard.
    const parts: string[] = [];
    let part = '';
    for (let index = 0; index < pattern.length; index++) {
        const unit = pattern[index];
        if (unit === '*') {
            parts.push(part);
            part = '';
        } else if (unit === '?') {
            part += '.';
        } else {
            part += literalPattern(unit === '~' ? pattern[++index] ?? '' : unit);
        }
    }
    parts.push(part);
    let first: number | undefined;
    let position = start;
    for (const expression of parts) {
        const segment = new RegExp(expression, 'gs');
        segment.lastIndex = position;
        const match = segment.exec(text);
        if (match == null) return -1;
        first ??= match.index;
        position = segment.lastIndex;
    }
    return first ?? start;
}

function findText([needleValue, textValue, startValue]: BaseValueObject[], search: boolean): BaseValueObject {
    const start = readCount(startValue, 1);
    let text = asText(textValue);
    let needle = asText(needleValue);
    if (!(start >= 1 && start <= text.length + (search ? 0 : 1))) return valueError();
    if (search) {
        text = foldSearchText(text);
        needle = foldSearchText(needle);
    }
    const index = search && /[*?~]/.test(needle)
        ? wildcardStart(text, needle, start - 1)
        : text.indexOf(needle, start - 1);
    return index < 0 ? valueError() : NumberValueObject.create(index + 1);
}

export function byteTextFunction(min: number, max: number, calculate: (args: BaseValueObject[]) => BaseValueObject): Ctor<BaseFunction> {
    return class ExcelByteText extends BaseFunction {
        override minParams = min;

        override maxParams = max;

        override calculate(...args: BaseValueObject[]): BaseValueObject {
            return mapFinancialScalars(args, (values) => values.find((value) => value.isError()) ?? calculate(values));
        }
    };
}

export function textSearchFunction(search: boolean): Ctor<BaseFunction> {
    return class ExcelTextSearch extends BaseFunction {
        override minParams = 2;

        override maxParams = 3;

        override needsReferenceObject = true;

        override calculate(...args: FunctionVariantType[]): BaseValueObject {
            const values = args.map((value) => {
                if (!value.isReferenceObject()) return value as BaseValueObject;
                const array = (value as BaseReferenceObject).toArrayValueObject();
                return array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell() : array;
            });
            return mapFinancialScalars(values, (cells) => cells.find((cell) => cell.isError()) ?? findText(cells, search), true);
        }
    };
}
