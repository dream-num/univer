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
import { checkVariantsErrorIsStringToNumber } from '../../../engine/utils/check-variant-error';
import { getCurrencyFormat } from '../../../engine/utils/numfmt-kit';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { LOG_MIN_NORMAL } from '../excel-annuity.internal';

export class ExcelIpmt extends BaseFunction {
    override minParams = 4;

    override maxParams = 6;

    override needsLocale = true;

    override calculate(rate: BaseValueObject, per: BaseValueObject, nper: BaseValueObject, pv: BaseValueObject, fv?: BaseValueObject, type?: BaseValueObject): BaseValueObject {
        const _fv = fv ?? NumberValueObject.create(0);
        const _type = type ?? NumberValueObject.create(0);

        const maxRowLength = Math.max(
            rate.isArray() ? (rate as ArrayValueObject).getRowCount() : 1,
            per.isArray() ? (per as ArrayValueObject).getRowCount() : 1,
            nper.isArray() ? (nper as ArrayValueObject).getRowCount() : 1,
            pv.isArray() ? (pv as ArrayValueObject).getRowCount() : 1,
            _fv.isArray() ? (_fv as ArrayValueObject).getRowCount() : 1,
            _type.isArray() ? (_type as ArrayValueObject).getRowCount() : 1
        );

        const maxColumnLength = Math.max(
            rate.isArray() ? (rate as ArrayValueObject).getColumnCount() : 1,
            per.isArray() ? (per as ArrayValueObject).getColumnCount() : 1,
            nper.isArray() ? (nper as ArrayValueObject).getColumnCount() : 1,
            pv.isArray() ? (pv as ArrayValueObject).getColumnCount() : 1,
            _fv.isArray() ? (_fv as ArrayValueObject).getColumnCount() : 1,
            _type.isArray() ? (_type as ArrayValueObject).getColumnCount() : 1
        );

        const rateArray = expandArrayValueObject(maxRowLength, maxColumnLength, rate, ErrorValueObject.create(ErrorType.NA));
        const perArray = expandArrayValueObject(maxRowLength, maxColumnLength, per, ErrorValueObject.create(ErrorType.NA));
        const nperArray = expandArrayValueObject(maxRowLength, maxColumnLength, nper, ErrorValueObject.create(ErrorType.NA));
        const pvArray = expandArrayValueObject(maxRowLength, maxColumnLength, pv, ErrorValueObject.create(ErrorType.NA));
        const fvArray = expandArrayValueObject(maxRowLength, maxColumnLength, _fv, ErrorValueObject.create(ErrorType.NA));
        const typeArray = expandArrayValueObject(maxRowLength, maxColumnLength, _type, ErrorValueObject.create(ErrorType.NA));

        const resultArray = rateArray.map((rateObject, rowIndex, columnIndex) => {
            const perObject = perArray.get(rowIndex, columnIndex) as BaseValueObject;
            const nperObject = nperArray.get(rowIndex, columnIndex) as BaseValueObject;
            const pvObject = pvArray.get(rowIndex, columnIndex) as BaseValueObject;
            const fvObject = fvArray.get(rowIndex, columnIndex) as BaseValueObject;
            const typeObject = typeArray.get(rowIndex, columnIndex) as BaseValueObject;

            const { isError, errorObject, variants } = checkVariantsErrorIsStringToNumber(rateObject, perObject, nperObject, pvObject, fvObject, typeObject);

            if (isError) {
                return errorObject as ErrorValueObject;
            }

            const [_rateObject, _perObject, _nperObject, _pvObject, _fvObject, _typeObject] = variants as BaseValueObject[];

            const rateValue = +_rateObject.getValue();
            const perValue = +_perObject.getValue();
            const nperValue = +_nperObject.getValue();
            const pvValue = +_pvObject.getValue();
            const fvValue = +_fvObject.getValue();
            const typeValue = +_typeObject.getValue();

            if (!this._isPaymentDomainValid(rateValue, perValue, nperValue, typeValue)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            const result = this._calculateValue(rateValue, perValue, nperValue, pvValue, fvValue, typeValue ? 1 : 0);

            if (Number.isNaN(result) || !Number.isFinite(result)) {
                return ErrorValueObject.create(ErrorType.NUM);
            }

            if (rowIndex === 0 && columnIndex === 0) {
                return NumberValueObject.create(result, getCurrencyFormat(this.getLocale()));
            } else {
                return NumberValueObject.create(result);
            }
        });

        if (maxRowLength === 1 && maxColumnLength === 1) {
            return (resultArray as ArrayValueObject).get(0, 0) as BaseValueObject;
        }

        return resultArray;
    }

    protected _calculateValue(rate: number, period: number, periods: number, pv: number, fv: number, type: number): number {
        if (rate === 0 || (period === 1 && type === 1)) return 0;
        const growth = Math.log1p(rate);
        const term = periods * growth;
        if (term < LOG_MIN_NORMAL) return NaN;
        if (period === 1) return -pv * rate;
        const elapsed = (period - 1) * growth;
        const remaining = (periods - (period - 1)) * growth;
        const balance = rate > 0
            ? (pv * -Math.expm1(-remaining) + fv * Math.exp(-remaining) * Math.expm1(-elapsed)) / -Math.expm1(-term)
            : (pv * Math.exp(elapsed) * Math.expm1(remaining) - fv * Math.expm1(elapsed)) / Math.expm1(term);
        return -balance * rate / (1 + rate * type);
    }

    protected _isPaymentDomainValid(rate: number, period: number, periods: number, type: number): boolean {
        return period >= 1 && period - periods < 1 && (rate > -1 || (period === 1 && type !== 0));
    }
}

export { ExcelIpmt as Ipmt };
