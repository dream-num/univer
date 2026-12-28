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
import { FUNCTION_NAMES_FINANCIAL } from './function-names';

export const excelAnnuityFunctions = getBuiltinFunctionGroup(
    FUNCTION_NAMES_FINANCIAL.PV,
    FUNCTION_NAMES_FINANCIAL.FV,
    FUNCTION_NAMES_FINANCIAL.PMT,
    FUNCTION_NAMES_FINANCIAL.NPER,
    FUNCTION_NAMES_FINANCIAL.RATE,
    FUNCTION_NAMES_FINANCIAL.IPMT,
    FUNCTION_NAMES_FINANCIAL.ISPMT,
    FUNCTION_NAMES_FINANCIAL.PPMT,
    FUNCTION_NAMES_FINANCIAL.CUMIPMT,
    FUNCTION_NAMES_FINANCIAL.CUMPRINC
);

export const excelBondFunctions = getBuiltinFunctionGroup(
    FUNCTION_NAMES_FINANCIAL.PRICE,
    FUNCTION_NAMES_FINANCIAL.YIELD,
    FUNCTION_NAMES_FINANCIAL.ODDFPRICE,
    FUNCTION_NAMES_FINANCIAL.ODDFYIELD,
    FUNCTION_NAMES_FINANCIAL.DURATION,
    FUNCTION_NAMES_FINANCIAL.MDURATION,
    FUNCTION_NAMES_FINANCIAL.COUPDAYBS,
    FUNCTION_NAMES_FINANCIAL.COUPDAYS,
    FUNCTION_NAMES_FINANCIAL.COUPDAYSNC,
    FUNCTION_NAMES_FINANCIAL.COUPNUM,
    FUNCTION_NAMES_FINANCIAL.COUPPCD,
    FUNCTION_NAMES_FINANCIAL.COUPNCD
);

export const excelCashFlowFunctions = getBuiltinFunctionGroup(
    FUNCTION_NAMES_FINANCIAL.FVSCHEDULE,
    FUNCTION_NAMES_FINANCIAL.IRR,
    FUNCTION_NAMES_FINANCIAL.NPV,
    FUNCTION_NAMES_FINANCIAL.MIRR,
    FUNCTION_NAMES_FINANCIAL.PDURATION
);

export const excelDepreciationFunctions = getBuiltinFunctionGroup(
    FUNCTION_NAMES_FINANCIAL.SLN,
    FUNCTION_NAMES_FINANCIAL.SYD,
    FUNCTION_NAMES_FINANCIAL.DB,
    FUNCTION_NAMES_FINANCIAL.DDB,
    FUNCTION_NAMES_FINANCIAL.AMORLINC,
    FUNCTION_NAMES_FINANCIAL.AMORDEGRC
);
