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
import { BooleanValueObject } from '../../../engine/value-object/primitive-object';
import { BetaDist } from '../../statistical/beta-dist';

export class ExcelBetadist extends BetaDist {
    override minParams = 3;
    override maxParams = 5;

    override calculate(x: BaseValueObject, alpha: BaseValueObject, beta: BaseValueObject, a?: BaseValueObject, b?: BaseValueObject): BaseValueObject {
        return super.calculate(x, alpha, beta, BooleanValueObject.create(true), a, b);
    }
}

export { ExcelBetadist as Betadist };
