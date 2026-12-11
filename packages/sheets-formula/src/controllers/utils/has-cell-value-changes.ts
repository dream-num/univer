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

import type { ICellData, IObjectMatrixPrimitiveType, Nullable } from '@univerjs/core';
import { ObjectMatrix } from '@univerjs/core';

export function hasCellValueChanges(cellValue?: IObjectMatrixPrimitiveType<Nullable<ICellData>>): boolean {
    if (!cellValue) return false;

    let changed = false;
    new ObjectMatrix(cellValue).forValue((_row, _column, cell) => {
        if (!cell || !('s' in cell) || Object.keys(cell).length !== 1) {
            changed = true;
            return false;
        }
    });
    return changed;
}
