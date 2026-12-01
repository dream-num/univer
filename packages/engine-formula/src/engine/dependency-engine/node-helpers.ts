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

import type { CellId, ExternalNodeId, ICalcNodeRef } from './types';
import { CalcNodeType } from './types';

/**
 * Public helpers for creating calculation node references.
 */

export function cellFormulaNode(cell: CellId): ICalcNodeRef {
    return {
        type: CalcNodeType.CellFormula,
        id: cell,
    };
}

export function otherFormulaNode(id: ExternalNodeId): ICalcNodeRef {
    return {
        type: CalcNodeType.OtherFormula,
        id,
    };
}

export function featureCalculationNode(id: ExternalNodeId): ICalcNodeRef {
    return {
        type: CalcNodeType.FeatureCalculation,
        id,
    };
}
