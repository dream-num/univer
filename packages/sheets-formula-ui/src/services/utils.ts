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

import type { IFunctionParam } from '@univerjs/engine-formula';
import { FunctionType } from '@univerjs/engine-formula';
import type { LocaleKey } from '../locale/types';

const FUNCTION_CATEGORIES = [
    { id: FunctionType.Financial, labelKey: 'sheets-formula-ui.functionType.financial' },
    { id: FunctionType.Date, labelKey: 'sheets-formula-ui.functionType.date' },
    { id: FunctionType.Math, labelKey: 'sheets-formula-ui.functionType.math' },
    { id: FunctionType.Statistical, labelKey: 'sheets-formula-ui.functionType.statistical' },
    { id: FunctionType.Lookup, labelKey: 'sheets-formula-ui.functionType.lookup' },
    { id: FunctionType.Database, labelKey: 'sheets-formula-ui.functionType.database' },
    { id: FunctionType.Text, labelKey: 'sheets-formula-ui.functionType.text' },
    { id: FunctionType.Logical, labelKey: 'sheets-formula-ui.functionType.logical' },
    { id: FunctionType.Information, labelKey: 'sheets-formula-ui.functionType.information' },
    { id: FunctionType.Engineering, labelKey: 'sheets-formula-ui.functionType.engineering' },
    { id: FunctionType.Cube, labelKey: 'sheets-formula-ui.functionType.cube' },
    { id: FunctionType.Compatibility, labelKey: 'sheets-formula-ui.functionType.compatibility' },
    { id: FunctionType.Web, labelKey: 'sheets-formula-ui.functionType.web' },
    { id: FunctionType.Array, labelKey: 'sheets-formula-ui.functionType.array' },
    { id: FunctionType.Univer, labelKey: 'sheets-formula-ui.functionType.univer' },
    { id: FunctionType.User, labelKey: 'sheets-formula-ui.functionType.user' },
] satisfies Array<{ id: FunctionType; labelKey: LocaleKey }>;

export function getFunctionCategories(includeUser: boolean) {
    return includeUser ? FUNCTION_CATEGORIES : FUNCTION_CATEGORIES.filter((category) => category.id !== FunctionType.User);
}

export function generateParam(param: IFunctionParam) {
    if (!param.require && !param.repeat) {
        return `[${param.name}]`;
    } else if (param.require && !param.repeat) {
        return param.name;
    } else if (!param.require && param.repeat) {
        return `[${param.name},...]`;
    } else if (param.require && param.repeat) {
        return `${param.name},...`;
    }
}
