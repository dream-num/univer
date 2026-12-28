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

import type { FunctionDefinition } from '../base-function';
import { DaverageFunction } from './daverage';
import { DcountFunction } from './dcount';
import { DcountaFunction } from './dcounta';
import { DgetFunction } from './dget';
import { DmaxFunction } from './dmax';
import { DminFunction } from './dmin';
import { DproductFunction } from './dproduct';
import { DstdevFunction } from './dstdev';
import { DstdevpFunction } from './dstdevp';
import { DsumFunction } from './dsum';
import { DvarFunction } from './dvar';
import { DvarpFunction } from './dvarp';
import { FUNCTION_NAMES_DATABASE } from './function-names';

export const functionDatabase: FunctionDefinition[] = [
    [DaverageFunction, FUNCTION_NAMES_DATABASE.DAVERAGE],
    [DcountFunction, FUNCTION_NAMES_DATABASE.DCOUNT],
    [DcountaFunction, FUNCTION_NAMES_DATABASE.DCOUNTA],
    [DgetFunction, FUNCTION_NAMES_DATABASE.DGET],
    [DmaxFunction, FUNCTION_NAMES_DATABASE.DMAX],
    [DminFunction, FUNCTION_NAMES_DATABASE.DMIN],
    [DproductFunction, FUNCTION_NAMES_DATABASE.DPRODUCT],
    [DstdevFunction, FUNCTION_NAMES_DATABASE.DSTDEV],
    [DstdevpFunction, FUNCTION_NAMES_DATABASE.DSTDEVP],
    [DsumFunction, FUNCTION_NAMES_DATABASE.DSUM],
    [DvarFunction, FUNCTION_NAMES_DATABASE.DVAR],
    [DvarpFunction, FUNCTION_NAMES_DATABASE.DVARP],
];
