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
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { ErrorValueObject, formatValueForFormulaText } from '../../engine/value-object/base-value-object';
import { StringValueObject } from '../../engine/value-object/primitive-object';
import { BaseFunction } from '../base-function';
import { mapFinancialScalars } from '../financial/scalar-arguments';
import { usesEastAsianCharacterWidth } from './excel-text-width';
import { formatExcelTextNumber } from './format-excel-text-number';

export const MAX_CELL_TEXT_LENGTH = 32767;

export function limitedText(value: string): BaseValueObject {
    return value.length > MAX_CELL_TEXT_LENGTH ? ErrorValueObject.create(ErrorType.CALC) : StringValueObject.create(value);
}

export function formulaInputText(value: BaseValueObject): string {
    if (value.isNull()) return '';
    return value.isNumber() ? formatExcelTextNumber(Number(value.getValue())) : formatValueForFormulaText(value.getValue());
}

export function changeCase(value: BaseValueObject, uppercase: boolean): BaseValueObject {
    if (value.isError()) return value;
    const text = formulaInputText(value);
    if (!/[^ -~]/.test(text)) {
        return StringValueObject.create(uppercase ? text.toUpperCase() : text.toLowerCase());
    }
    const characters = Array.from(text);
    const result = characters.map((character, index) => {
        if (character.length > 1 || (character >= '\u1F00' && character <= '\u1FFF')) return character;
        if (!uppercase) {
            if (character === 'İ') return 'i';
            if (character === 'ẞ') return character;
            if (character === 'Σ') {
                const next = characters[index + 1];
                return next && (next.charCodeAt(0) >= 128 || /[A-Za-z0-9]/.test(next)) ? 'σ' : 'ς';
            }
            return character.toLowerCase();
        }
        if (character === 'ΐ') return 'Ϊ';
        if (character === 'ΰ') return 'Ϋ';
        const upper = character.toUpperCase();
        return upper.length === 1 ? upper : character;
    }).join('');
    return StringValueObject.create(result);
}

export function textCleanup(cleanup: (text: string) => string): Ctor<BaseFunction> {
    return class ExcelTextCleanup extends BaseFunction {
        override minParams = 1;
        override maxParams = 1;

        override calculate(input: BaseValueObject): BaseValueObject {
            return mapFinancialScalars([input], ([value]) => value.isError()
                ? value
                : StringValueObject.create(cleanup(formulaInputText(value))));
        }
    };
}

export abstract class ExcelCharacterWidth extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;

    private _getRegion?: () => string;

    protected abstract _convertWidth(text: string): string;

    override bindCalculationRegion(getRegion: () => string): void {
        this._getRegion = getRegion;
    }

    override calculate(input: BaseValueObject): BaseValueObject {
        const convertWidth = usesEastAsianCharacterWidth(this._getRegion?.());
        return mapFinancialScalars([input], ([value]) => {
            if (value.isError()) return value;
            const text = formulaInputText(value);
            return StringValueObject.create(convertWidth ? this._convertWidth(text) : text);
        });
    }
}
