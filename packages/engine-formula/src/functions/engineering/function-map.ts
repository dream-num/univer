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
import { ExcelBesseli } from './besseli';
import { ExcelBesselj } from './besselj';
import { ExcelBesselk } from './besselk';
import { ExcelBessely } from './bessely';
import { Bin2decFunction } from './bin2dec';
import { Bin2hexFunction } from './bin2hex';
import { Bin2octFunction } from './bin2oct';
import { ExcelBitand } from './bitand';
import { ExcelBitlshift } from './bitlshift';
import { ExcelBitor } from './bitor';
import { ExcelBitrshift } from './bitrshift';
import { ExcelBitxor } from './bitxor';
import { ComplexFunction } from './complex';
import { Convert } from './convert';
import { Dec2binFunction } from './dec2bin';
import { Dec2hexFunction } from './dec2hex';
import { Dec2octFunction } from './dec2oct';
import { DeltaFunction } from './delta';
import { ExcelErf } from './erf';
import { ErfPreciseFunction } from './erf-precise';
import { ExcelErfc } from './erfc';
import { ErfcPrecise } from './erfc-precise';
import { FUNCTION_NAMES_ENGINEERING } from './function-names';
import { GestepFunction } from './gestep';
import { Hex2binFunction } from './hex2bin';
import { Hex2decFunction } from './hex2dec';
import { Hex2octFunction } from './hex2oct';
import { Imabs } from './imabs';
import { Imaginary } from './imaginary';
import { Imargument } from './imargument';
import { Imconjugate } from './imconjugate';
import { Imcos } from './imcos';
import { Imcosh } from './imcosh';
import { Imcot } from './imcot';
import { Imcoth } from './imcoth';
import { Imcsc } from './imcsc';
import { Imcsch } from './imcsch';
import { Imdiv } from './imdiv';
import { Imexp } from './imexp';
import { Imln } from './imln';
import { Imlog } from './imlog';
import { Imlog10 } from './imlog10';
import { Imlog2 } from './imlog2';
import { Impower } from './impower';
import { Improduct } from './improduct';
import { Imreal } from './imreal';
import { Imsec } from './imsec';
import { Imsech } from './imsech';
import { Imsin } from './imsin';
import { Imsinh } from './imsinh';
import { Imsqrt } from './imsqrt';
import { Imsub } from './imsub';
import { Imsum } from './imsum';
import { Imtan } from './imtan';
import { Imtanh } from './imtanh';
import { Oct2binFunction } from './oct2bin';
import { Oct2decFunction } from './oct2dec';
import { Oct2hexFunction } from './oct2hex';

export const functionEngineering: FunctionDefinition[] = [
    [ExcelBesseli, FUNCTION_NAMES_ENGINEERING.BESSELI],
    [ExcelBesselj, FUNCTION_NAMES_ENGINEERING.BESSELJ],
    [ExcelBesselk, FUNCTION_NAMES_ENGINEERING.BESSELK],
    [ExcelBessely, FUNCTION_NAMES_ENGINEERING.BESSELY],
    [Bin2decFunction, FUNCTION_NAMES_ENGINEERING.BIN2DEC],
    [Bin2hexFunction, FUNCTION_NAMES_ENGINEERING.BIN2HEX],
    [Bin2octFunction, FUNCTION_NAMES_ENGINEERING.BIN2OCT],
    [ExcelBitand, FUNCTION_NAMES_ENGINEERING.BITAND],
    [ExcelBitlshift, FUNCTION_NAMES_ENGINEERING.BITLSHIFT],
    [ExcelBitor, FUNCTION_NAMES_ENGINEERING.BITOR],
    [ExcelBitrshift, FUNCTION_NAMES_ENGINEERING.BITRSHIFT],
    [ExcelBitxor, FUNCTION_NAMES_ENGINEERING.BITXOR],
    [ComplexFunction, FUNCTION_NAMES_ENGINEERING.COMPLEX],
    [Convert, FUNCTION_NAMES_ENGINEERING.CONVERT],
    [Dec2binFunction, FUNCTION_NAMES_ENGINEERING.DEC2BIN],
    [Dec2hexFunction, FUNCTION_NAMES_ENGINEERING.DEC2HEX],
    [Dec2octFunction, FUNCTION_NAMES_ENGINEERING.DEC2OCT],
    [DeltaFunction, FUNCTION_NAMES_ENGINEERING.DELTA],
    [ExcelErf, FUNCTION_NAMES_ENGINEERING.ERF],
    [ErfPreciseFunction, FUNCTION_NAMES_ENGINEERING.ERF_PRECISE],
    [ExcelErfc, FUNCTION_NAMES_ENGINEERING.ERFC],
    [ErfcPrecise, FUNCTION_NAMES_ENGINEERING.ERFC_PRECISE],
    [GestepFunction, FUNCTION_NAMES_ENGINEERING.GESTEP],
    [Hex2binFunction, FUNCTION_NAMES_ENGINEERING.HEX2BIN],
    [Hex2decFunction, FUNCTION_NAMES_ENGINEERING.HEX2DEC],
    [Hex2octFunction, FUNCTION_NAMES_ENGINEERING.HEX2OCT],
    [Imabs, FUNCTION_NAMES_ENGINEERING.IMABS],
    [Imaginary, FUNCTION_NAMES_ENGINEERING.IMAGINARY],
    [Imargument, FUNCTION_NAMES_ENGINEERING.IMARGUMENT],
    [Imconjugate, FUNCTION_NAMES_ENGINEERING.IMCONJUGATE],
    [Imcos, FUNCTION_NAMES_ENGINEERING.IMCOS],
    [Imcosh, FUNCTION_NAMES_ENGINEERING.IMCOSH],
    [Imcot, FUNCTION_NAMES_ENGINEERING.IMCOT],
    [Imcoth, FUNCTION_NAMES_ENGINEERING.IMCOTH],
    [Imcsc, FUNCTION_NAMES_ENGINEERING.IMCSC],
    [Imcsch, FUNCTION_NAMES_ENGINEERING.IMCSCH],
    [Imdiv, FUNCTION_NAMES_ENGINEERING.IMDIV],
    [Imexp, FUNCTION_NAMES_ENGINEERING.IMEXP],
    [Imln, FUNCTION_NAMES_ENGINEERING.IMLN],
    [Imlog, FUNCTION_NAMES_ENGINEERING.IMLOG],
    [Imlog10, FUNCTION_NAMES_ENGINEERING.IMLOG10],
    [Imlog2, FUNCTION_NAMES_ENGINEERING.IMLOG2],
    [Impower, FUNCTION_NAMES_ENGINEERING.IMPOWER],
    [Improduct, FUNCTION_NAMES_ENGINEERING.IMPRODUCT],
    [Imreal, FUNCTION_NAMES_ENGINEERING.IMREAL],
    [Imsec, FUNCTION_NAMES_ENGINEERING.IMSEC],
    [Imsech, FUNCTION_NAMES_ENGINEERING.IMSECH],
    [Imsin, FUNCTION_NAMES_ENGINEERING.IMSIN],
    [Imsinh, FUNCTION_NAMES_ENGINEERING.IMSINH],
    [Imsqrt, FUNCTION_NAMES_ENGINEERING.IMSQRT],
    [Imsub, FUNCTION_NAMES_ENGINEERING.IMSUB],
    [Imsum, FUNCTION_NAMES_ENGINEERING.IMSUM],
    [Imtan, FUNCTION_NAMES_ENGINEERING.IMTAN],
    [Imtanh, FUNCTION_NAMES_ENGINEERING.IMTANH],
    [Oct2binFunction, FUNCTION_NAMES_ENGINEERING.OCT2BIN],
    [Oct2decFunction, FUNCTION_NAMES_ENGINEERING.OCT2DEC],
    [Oct2hexFunction, FUNCTION_NAMES_ENGINEERING.OCT2HEX],
];
