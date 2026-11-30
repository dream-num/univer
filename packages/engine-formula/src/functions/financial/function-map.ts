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
import { Accrint } from './accrint';
import { Accrintm } from './accrintm';
import { ExcelAmordegrc } from './amordegrc';
import { ExcelAmorlinc } from './amorlinc';
import { ExcelCoupdaybs } from './coupdaybs';
import { ExcelCoupdays } from './coupdays';
import { ExcelCoupdaysnc } from './coupdaysnc';
import { ExcelCoupncd } from './coupncd';
import { ExcelCoupnum } from './coupnum';
import { ExcelCouppcd } from './couppcd';
import { ExcelCumipmt } from './cumipmt';
import { ExcelCumprinc } from './cumprinc';
import { ExcelDb } from './db';
import { ExcelDdb } from './ddb';
import { Disc } from './disc';
import { ExcelDollarde } from './dollarde';
import { DollarfrFunction } from './dollarfr';
import { ExcelDuration } from './duration';
import { EffectFunction } from './effect';
import { FUNCTION_NAMES_FINANCIAL } from './function-names';
import { ExcelFv } from './fv';
import { ExcelFvschedule } from './fvschedule';
import { Intrate } from './intrate';
import { ExcelIpmt } from './ipmt';
import { ExcelIrr } from './irr';
import { ExcelIspmt } from './ispmt';
import { ExcelMduration } from './mduration';
import { ExcelMirr } from './mirr';
import { NominalFunction } from './nominal';
import { ExcelNper } from './nper';
import { ExcelNpv } from './npv';
import { ExcelOddfprice } from './oddfprice';
import { ExcelOddfyield } from './oddfyield';
import { ExcelOddlprice } from './oddlprice';
import { ExcelOddlyield } from './oddlyield';
import { ExcelPduration } from './pduration';
import { ExcelPmt } from './pmt';
import { ExcelPpmt } from './ppmt';
import { ExcelPrice } from './price';
import { Pricedisc } from './pricedisc';
import { Pricemat } from './pricemat';
import { ExcelPv } from './pv';
import { ExcelRate } from './rate';
import { Received } from './received';
import { Rri } from './rri';
import { ExcelSln } from './sln';
import { ExcelSyd } from './syd';
import { ExcelTbilleq } from './tbilleq';
import { ExcelTbillprice } from './tbillprice';
import { ExcelTbillyield } from './tbillyield';
import { Vdb } from './vdb';
import { Xirr } from './xirr';
import { Xnpv } from './xnpv';
import { ExcelYield } from './yield';
import { Yielddisc } from './yielddisc';
import { Yieldmat } from './yieldmat';

export const functionFinancial: FunctionDefinition[] = [
    [Accrint, FUNCTION_NAMES_FINANCIAL.ACCRINT],
    [Accrintm, FUNCTION_NAMES_FINANCIAL.ACCRINTM],
    [ExcelAmordegrc, FUNCTION_NAMES_FINANCIAL.AMORDEGRC],
    [ExcelAmorlinc, FUNCTION_NAMES_FINANCIAL.AMORLINC],
    [ExcelCoupdaybs, FUNCTION_NAMES_FINANCIAL.COUPDAYBS],
    [ExcelCoupdays, FUNCTION_NAMES_FINANCIAL.COUPDAYS],
    [ExcelCoupdaysnc, FUNCTION_NAMES_FINANCIAL.COUPDAYSNC],
    [ExcelCoupncd, FUNCTION_NAMES_FINANCIAL.COUPNCD],
    [ExcelCoupnum, FUNCTION_NAMES_FINANCIAL.COUPNUM],
    [ExcelCouppcd, FUNCTION_NAMES_FINANCIAL.COUPPCD],
    [ExcelCumipmt, FUNCTION_NAMES_FINANCIAL.CUMIPMT],
    [ExcelCumprinc, FUNCTION_NAMES_FINANCIAL.CUMPRINC],
    [ExcelDb, FUNCTION_NAMES_FINANCIAL.DB],
    [ExcelDdb, FUNCTION_NAMES_FINANCIAL.DDB],
    [Disc, FUNCTION_NAMES_FINANCIAL.DISC],
    [ExcelDollarde, FUNCTION_NAMES_FINANCIAL.DOLLARDE],
    [DollarfrFunction, FUNCTION_NAMES_FINANCIAL.DOLLARFR],
    [ExcelDuration, FUNCTION_NAMES_FINANCIAL.DURATION],
    [EffectFunction, FUNCTION_NAMES_FINANCIAL.EFFECT],
    [ExcelFv, FUNCTION_NAMES_FINANCIAL.FV],
    [ExcelFvschedule, FUNCTION_NAMES_FINANCIAL.FVSCHEDULE],
    [Intrate, FUNCTION_NAMES_FINANCIAL.INTRATE],
    [ExcelIpmt, FUNCTION_NAMES_FINANCIAL.IPMT],
    [ExcelIrr, FUNCTION_NAMES_FINANCIAL.IRR],
    [ExcelIspmt, FUNCTION_NAMES_FINANCIAL.ISPMT],
    [ExcelMduration, FUNCTION_NAMES_FINANCIAL.MDURATION],
    [ExcelMirr, FUNCTION_NAMES_FINANCIAL.MIRR],
    [NominalFunction, FUNCTION_NAMES_FINANCIAL.NOMINAL],
    [ExcelNper, FUNCTION_NAMES_FINANCIAL.NPER],
    [ExcelNpv, FUNCTION_NAMES_FINANCIAL.NPV],
    [ExcelOddfprice, FUNCTION_NAMES_FINANCIAL.ODDFPRICE],
    [ExcelOddfyield, FUNCTION_NAMES_FINANCIAL.ODDFYIELD],
    [ExcelOddlprice, FUNCTION_NAMES_FINANCIAL.ODDLPRICE],
    [ExcelOddlyield, FUNCTION_NAMES_FINANCIAL.ODDLYIELD],
    [ExcelPduration, FUNCTION_NAMES_FINANCIAL.PDURATION],
    [ExcelPmt, FUNCTION_NAMES_FINANCIAL.PMT],
    [ExcelPpmt, FUNCTION_NAMES_FINANCIAL.PPMT],
    [ExcelPrice, FUNCTION_NAMES_FINANCIAL.PRICE],
    [Pricedisc, FUNCTION_NAMES_FINANCIAL.PRICEDISC],
    [Pricemat, FUNCTION_NAMES_FINANCIAL.PRICEMAT],
    [ExcelPv, FUNCTION_NAMES_FINANCIAL.PV],
    [ExcelRate, FUNCTION_NAMES_FINANCIAL.RATE],
    [Received, FUNCTION_NAMES_FINANCIAL.RECEIVED],
    [Rri, FUNCTION_NAMES_FINANCIAL.RRI],
    [ExcelSln, FUNCTION_NAMES_FINANCIAL.SLN],
    [ExcelSyd, FUNCTION_NAMES_FINANCIAL.SYD],
    [ExcelTbilleq, FUNCTION_NAMES_FINANCIAL.TBILLEQ],
    [ExcelTbillprice, FUNCTION_NAMES_FINANCIAL.TBILLPRICE],
    [ExcelTbillyield, FUNCTION_NAMES_FINANCIAL.TBILLYIELD],
    [Vdb, FUNCTION_NAMES_FINANCIAL.VDB],
    [Xirr, FUNCTION_NAMES_FINANCIAL.XIRR],
    [Xnpv, FUNCTION_NAMES_FINANCIAL.XNPV],
    [ExcelYield, FUNCTION_NAMES_FINANCIAL.YIELD],
    [Yielddisc, FUNCTION_NAMES_FINANCIAL.YIELDDISC],
    [Yieldmat, FUNCTION_NAMES_FINANCIAL.YIELDMAT],
];
