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

import { getBuiltinFunctionGroup } from '../function-group';
import { FUNCTION_NAMES_LOGICAL } from './function-names';

export const excelLogicalFunctions = getBuiltinFunctionGroup(
    FUNCTION_NAMES_LOGICAL.AND,
    FUNCTION_NAMES_LOGICAL.BYROW,
    FUNCTION_NAMES_LOGICAL.MAP,
    FUNCTION_NAMES_LOGICAL.REDUCE,
    FUNCTION_NAMES_LOGICAL.SCAN,
    FUNCTION_NAMES_LOGICAL.MAKEARRAY,
    FUNCTION_NAMES_LOGICAL.IF,
    FUNCTION_NAMES_LOGICAL.IFS,
    FUNCTION_NAMES_LOGICAL.NOT,
    FUNCTION_NAMES_LOGICAL.OR,
    FUNCTION_NAMES_LOGICAL.PERCENTOF,
    FUNCTION_NAMES_LOGICAL.SWITCH,
    FUNCTION_NAMES_LOGICAL.XOR
);
