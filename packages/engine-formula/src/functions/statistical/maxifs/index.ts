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

import type { FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { expandArrayValueObject } from '../../../engine/utils/array-object';
import {
    getPairedRangeAndCriteriaResult,
    parsePairedRangeAndCriteria,
    TARGET_AND_CRITERIA_RANGE_ARGUMENT_INDEXES,
} from '../../../engine/utils/value-object';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { zeroIfNoNumericExtremum } from '../excel-observation-statistics.internal';

export class Maxifs extends BaseFunction {
    override minParams = 3;

    override maxParams = 255;

    override needsReferenceObject = true;

    override lazyIfReferenceArrayArgumentIndexes = TARGET_AND_CRITERIA_RANGE_ARGUMENT_INDEXES;

    override calculate(maxRange: FunctionVariantType, ...variants: FunctionVariantType[]): BaseValueObject {
        const {
            isError,
            errorObject,
            rangeIsDifferentSize,
            criteriaMaxRowLength,
            criteriaMaxColumnLength,
            targetRange: _maxRange,
            variants: _variants,
        } = parsePairedRangeAndCriteria(variants, maxRange);

        if (isError) {
            return errorObject as ErrorValueObject;
        }

        if (rangeIsDifferentSize) {
            if (criteriaMaxRowLength === 1 && criteriaMaxColumnLength === 1) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }

            return expandArrayValueObject(criteriaMaxRowLength, criteriaMaxColumnLength, ErrorValueObject.create(ErrorType.VALUE));
        }

        const results = getPairedRangeAndCriteriaResult(_variants, {
            formulaName: 'MAXIFS',
            maxRowLength: criteriaMaxRowLength,
            maxColumnLength: criteriaMaxColumnLength,
            isNumberSensitive: true,
            targetRange: _maxRange as ArrayValueObject,
        });

        if (results.length === 1 && results[0].length === 1) {
            return results[0][0];
        }

        return ArrayValueObject.create({
            calculateValueList: results,
            rowCount: results.length,
            columnCount: results[0].length,
            unitId: this.unitId || '',
            sheetId: this.subUnitId || '',
            row: this.row,
            column: this.column,
        });
    }
}

export class ExcelMaxifs extends Maxifs {
    override calculate(range: FunctionVariantType, ...criteria: FunctionVariantType[]): BaseValueObject {
        return zeroIfNoNumericExtremum(super.calculate(range, ...criteria));
    }
}
