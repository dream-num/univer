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
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BooleanValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { convertDirectArgument } from '../excel-logical.internal';

export class And extends BaseFunction {
    override minParams = 1;

    override maxParams = 255;
    override lazyIfReferenceArrayArgumentIndexes = Array.from({ length: this.maxParams }, (_, index) => index);

    override calculate(...logicalValues: BaseValueObject[]) {
        let result = true;
        let noBoolean = true;
        let errorValue = null;

        for (const logicalValue of logicalValues) {
            if (logicalValue.isError()) {
                return logicalValue;
            }

            if (logicalValue.isArray()) {
                (logicalValue as ArrayValueObject).iterator((value) => {
                    if (value?.isError()) {
                        errorValue = value;
                        return false;
                    } else if (value?.isBoolean() || value?.isNumber()) {
                        result = result && !!value.getValue();
                        noBoolean = false;
                    }
                });

                if (errorValue) {
                    return errorValue;
                }
            } else if (logicalValue.isBoolean() || logicalValue.isNumber()) {
                result = result && !!logicalValue.getValue();
                noBoolean = false;
            }
        }

        return noBoolean ? ErrorValueObject.create(ErrorType.VALUE) : BooleanValueObject.create(result);
    }
}

export class ExcelAnd extends And {
    override calculate(...args: BaseValueObject[]): BaseValueObject {
        return super.calculate(...args.map(convertDirectArgument));
    }
}
