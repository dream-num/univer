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

import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import { ErrorType } from '../../../basics/error-type';
import { ArrayValueObject } from '../../../engine/value-object/array-value-object';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { BaseFunction } from '../../base-function';

export class ExcelInfo extends BaseFunction {
    override minParams = 1;
    override maxParams = 1;

    override calculate(value: BaseValueObject): BaseValueObject {
        const calculate = (item: BaseValueObject): BaseValueObject => {
            if (item.isError()) {
                return item;
            }
            if (!item.isString()) {
                return ErrorValueObject.create(ErrorType.VALUE);
            }
            switch (String(item.getValue()).toLowerCase()) {
                case 'memavail':
                case 'memused':
                case 'totmem':
                    return ErrorValueObject.create(ErrorType.NA);
                case 'directory':
                case 'numfile':
                case 'origin':
                case 'osversion':
                case 'recalc':
                case 'release':
                case 'system':
                    return ErrorValueObject.create(ErrorType.NAME);
                default:
                    return ErrorValueObject.create(ErrorType.VALUE);
            }
        };
        return value instanceof ArrayValueObject ? value.mapValue(calculate) : calculate(value);
    }
}

export { ExcelInfo as Info };
