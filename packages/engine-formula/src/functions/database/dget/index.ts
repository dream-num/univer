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

import type { DatabaseCriterionEvaluator } from '../../../basics/database';
import type { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { checkCriteria, checkDatabase, checkField, isCriteriaMatch } from '../../../basics/database';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';
import { databaseFunction } from '../database-criteria';

export class Dget extends BaseFunction {
    override minParams = 3;

    override maxParams = 3;

    override calculate(database: BaseValueObject, field: BaseValueObject, criteria: BaseValueObject) {
        return this.calculateWithCriterion(database, field, criteria);
    }

    calculateWithCriterion(database: BaseValueObject, field: BaseValueObject, criteria: BaseValueObject, evaluateCriterion?: DatabaseCriterionEvaluator) {
        const { isError: databaseIsError, errorObject: databaseErrorObject, databaseValues } = checkDatabase(database);

        if (databaseIsError) {
            return databaseErrorObject as ErrorValueObject;
        }

        const { isError: fieldIsError, errorObject: filedErrorObject, fieldIndex } = checkField(field, databaseValues);

        if (fieldIsError) {
            return filedErrorObject as ErrorValueObject;
        }

        const { isError: criteriaIsError, errorObject: criteriaErrorObject, criteriaValues } = checkCriteria(criteria);

        if (criteriaIsError) {
            return criteriaErrorObject as ErrorValueObject;
        }

        let count = 0;
        let resultRowIndex = 0;

        for (let r = 1; r < databaseValues.length; r++) {
            const value = databaseValues[r][fieldIndex];

            if (value === null || value === undefined) {
                continue;
            }

            if (isCriteriaMatch(criteriaValues, databaseValues, r, criteria.getDateSystem(), evaluateCriterion)) {
                count++;
                resultRowIndex = r;
            }
        }

        if (count === 0) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        if (count > 1) {
            return ErrorValueObject.create(ErrorType.NUM);
        }

        return (database as ArrayValueObject).get(resultRowIndex, fieldIndex) as BaseValueObject;
    }
}

export const DgetFunction: ReturnType<typeof databaseFunction> = databaseFunction(Dget);
