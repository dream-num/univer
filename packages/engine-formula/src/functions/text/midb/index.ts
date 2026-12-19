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
import { BaseFunction } from '../../base-function';
import { mapFinancialScalars } from '../../financial/scalar-arguments';
import { midText, midTextBytes } from '../excel-byte-text';
import { usesEastAsianCharacterWidth } from '../excel-text-width';

export class Midb extends BaseFunction {
    override minParams = 3;

    override maxParams = 3;

    private _getRegion?: () => string;

    override bindCalculationRegion(getRegion: () => string): void {
        this._getRegion = getRegion;
    }

    override calculate(...args: BaseValueObject[]): BaseValueObject {
        const useDbcs = usesEastAsianCharacterWidth(this._getRegion?.() ?? this.getLocale());
        const slice = useDbcs ? midTextBytes : midText;
        return mapFinancialScalars(args, (values) => values.find((value) => value.isError()) ?? slice(values));
    }
}
