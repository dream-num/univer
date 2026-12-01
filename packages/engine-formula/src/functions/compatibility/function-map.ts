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
import { Betadist } from './betadist';
import { Betainv } from './betainv';
import { Binomdist } from './binomdist';
import { Chidist } from './chidist';
import { Chiinv } from './chiinv';
import { Chitest } from './chitest';
import { Confidence } from './confidence';
import { Covar } from './covar';
import { Critbinom } from './critbinom';
import { Expondist } from './expondist';
import { Fdist } from './fdist';
import { Finv } from './finv';
import { Ftest } from './ftest';
import { FUNCTION_NAMES_COMPATIBILITY } from './function-names';
import { Gammadist } from './gammadist';
import { Gammainv } from './gammainv';
import { Hypgeomdist } from './hypgeomdist';
import { Loginv } from './loginv';
import { Lognormdist } from './lognormdist';
import { Mode } from './mode';
import { Negbinomdist } from './negbinomdist';
import { Normdist } from './normdist';
import { Norminv } from './norminv';
import { Normsdist } from './normsdist';
import { Normsinv } from './normsinv';
import { Percentile } from './percentile';
import { Percentrank } from './percentrank';
import { Poisson } from './poisson';
import { Quartile } from './quartile';
import { Rank } from './rank';
import { Stdev } from './stdev';
import { Stdevp } from './stdevp';
import { Tdist } from './tdist';
import { Tinv } from './tinv';
import { Ttest } from './ttest';
import { Var } from './var';
import { Varp } from './varp';
import { Weibull } from './weibull';
import { Ztest } from './ztest';

export const functionCompatibility: FunctionDefinition[] = [
    [Betadist, FUNCTION_NAMES_COMPATIBILITY.BETADIST],
    [Betainv, FUNCTION_NAMES_COMPATIBILITY.BETAINV],
    [Binomdist, FUNCTION_NAMES_COMPATIBILITY.BINOMDIST],
    [Chidist, FUNCTION_NAMES_COMPATIBILITY.CHIDIST],
    [Chiinv, FUNCTION_NAMES_COMPATIBILITY.CHIINV],
    [Chitest, FUNCTION_NAMES_COMPATIBILITY.CHITEST],
    [Confidence, FUNCTION_NAMES_COMPATIBILITY.CONFIDENCE],
    [Covar, FUNCTION_NAMES_COMPATIBILITY.COVAR],
    [Critbinom, FUNCTION_NAMES_COMPATIBILITY.CRITBINOM],
    [Expondist, FUNCTION_NAMES_COMPATIBILITY.EXPONDIST],
    [Fdist, FUNCTION_NAMES_COMPATIBILITY.FDIST],
    [Finv, FUNCTION_NAMES_COMPATIBILITY.FINV],
    [Ftest, FUNCTION_NAMES_COMPATIBILITY.FTEST],
    [Gammadist, FUNCTION_NAMES_COMPATIBILITY.GAMMADIST],
    [Gammainv, FUNCTION_NAMES_COMPATIBILITY.GAMMAINV],
    [Hypgeomdist, FUNCTION_NAMES_COMPATIBILITY.HYPGEOMDIST],
    [Lognormdist, FUNCTION_NAMES_COMPATIBILITY.LOGNORMDIST],
    [Loginv, FUNCTION_NAMES_COMPATIBILITY.LOGINV],
    [Mode, FUNCTION_NAMES_COMPATIBILITY.MODE],
    [Negbinomdist, FUNCTION_NAMES_COMPATIBILITY.NEGBINOMDIST],
    [Normdist, FUNCTION_NAMES_COMPATIBILITY.NORMDIST],
    [Norminv, FUNCTION_NAMES_COMPATIBILITY.NORMINV],
    [Normsdist, FUNCTION_NAMES_COMPATIBILITY.NORMSDIST],
    [Normsinv, FUNCTION_NAMES_COMPATIBILITY.NORMSINV],
    [Percentile, FUNCTION_NAMES_COMPATIBILITY.PERCENTILE],
    [Percentrank, FUNCTION_NAMES_COMPATIBILITY.PERCENTRANK],
    [Poisson, FUNCTION_NAMES_COMPATIBILITY.POISSON],
    [Quartile, FUNCTION_NAMES_COMPATIBILITY.QUARTILE],
    [Rank, FUNCTION_NAMES_COMPATIBILITY.RANK],
    [Stdev, FUNCTION_NAMES_COMPATIBILITY.STDEV],
    [Stdevp, FUNCTION_NAMES_COMPATIBILITY.STDEVP],
    [Tdist, FUNCTION_NAMES_COMPATIBILITY.TDIST],
    [Tinv, FUNCTION_NAMES_COMPATIBILITY.TINV],
    [Ttest, FUNCTION_NAMES_COMPATIBILITY.TTEST],
    [Var, FUNCTION_NAMES_COMPATIBILITY.VAR],
    [Varp, FUNCTION_NAMES_COMPATIBILITY.VARP],
    [Weibull, FUNCTION_NAMES_COMPATIBILITY.WEIBULL],
    [Ztest, FUNCTION_NAMES_COMPATIBILITY.ZTEST],
];
