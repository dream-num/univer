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
import type { BaseValueObject, ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { checkCriteria, checkDatabase, checkField, isCriteriaMatch } from '../../../basics/database';
import { NumberValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { databaseFunction } from '../database-criteria';

export class Dsum extends BaseFunction {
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

        let result = 0;

        for (let r = 1; r < databaseValues.length; r++) {
            const cell = (database as ArrayValueObject).get(r, fieldIndex);
            if (!cell || (!cell.isNumber() && !cell.isError())) {
                continue;
            }
            if (!isCriteriaMatch(criteriaValues, databaseValues, r, criteria.getDateSystem(), evaluateCriterion)) {
                continue;
            }
            if (cell.isError()) {
                return cell;
            }
            result += Number(cell.getValue());
        }

        return NumberValueObject.create(result);
    }
}

export const DsumFunction: ReturnType<typeof databaseFunction> = databaseFunction(Dsum);
