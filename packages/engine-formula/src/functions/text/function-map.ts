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
import { ExcelArraytotext } from './arraytotext';
import { ExcelAsc } from './asc';
import { ExcelBahttext } from './bahttext';
import { ExcelChar } from './char';
import { ExcelClean } from './clean';
import { Code } from './code';
import { ExcelConcat } from './concat';
import { ExcelConcatenate } from './concatenate';
import { ExcelDbcs } from './dbcs';
import { ExcelDollar } from './dollar';
import { Euroconvert } from './euroconvert';
import { ExcelExact } from './exact';
import { ExcelFind } from './find';
import { ExcelFindb } from './findb';
import { ExcelFixed } from './fixed';
import { FUNCTION_NAMES_TEXT } from './function-names';
import { ExcelLeft } from './left';
import { ExcelLeftb } from './leftb';
import { ExcelTextLength } from './len';
import { ExcelLenb } from './lenb';
import { ExcelLower } from './lower';
import { ExcelMid } from './mid';
import { ExcelMidb } from './midb';
import { Numberstring } from './numberstring';
import { ExcelNumbervalue } from './numbervalue';
import { ExcelProper } from './proper';
import { ExcelRegexextract } from './regexextract';
import { Regexmatch } from './regexmatch';
import { ExcelRegexreplace } from './regexreplace';
import { ExcelRegextest } from './regextest';
import { ExcelReplace } from './replace';
import { ExcelReplaceb } from './replaceb';
import { ExcelRept } from './rept';
import { ExcelRight } from './right';
import { ExcelRightb } from './rightb';
import { ExcelSearch } from './search';
import { ExcelSearchb } from './searchb';
import { ExcelSubstitute } from './substitute';
import { ExcelT } from './t';
import { ExcelText } from './text';
import { ExcelTextafter } from './textafter';
import { ExcelTextbefore } from './textbefore';
import { ExcelTextjoin } from './textjoin';
import { ExcelTextsplit } from './textsplit';
import { ExcelTrim } from './trim';
import { Unichar } from './unichar';
import { ExcelUnicode } from './unicode';
import { ExcelUpper } from './upper';
import { ExcelValue } from './value';
import { ExcelValuetotext } from './valuetotext';

export const functionText: FunctionDefinition[] = [
    [ExcelAsc, FUNCTION_NAMES_TEXT.ASC],
    [ExcelArraytotext, FUNCTION_NAMES_TEXT.ARRAYTOTEXT],
    [ExcelBahttext, FUNCTION_NAMES_TEXT.BAHTTEXT],
    [ExcelChar, FUNCTION_NAMES_TEXT.CHAR],
    [ExcelClean, FUNCTION_NAMES_TEXT.CLEAN],
    [Code, FUNCTION_NAMES_TEXT.CODE],
    [ExcelConcat, FUNCTION_NAMES_TEXT.CONCAT],
    [ExcelConcatenate, FUNCTION_NAMES_TEXT.CONCATENATE],
    [ExcelDbcs, FUNCTION_NAMES_TEXT.DBCS],
    [ExcelDollar, FUNCTION_NAMES_TEXT.DOLLAR],
    [ExcelExact, FUNCTION_NAMES_TEXT.EXACT],
    [Euroconvert, FUNCTION_NAMES_TEXT.EUROCONVERT],
    [ExcelFind, FUNCTION_NAMES_TEXT.FIND],
    [ExcelFindb, FUNCTION_NAMES_TEXT.FINDB],
    [ExcelFixed, FUNCTION_NAMES_TEXT.FIXED],
    [ExcelLeft, FUNCTION_NAMES_TEXT.LEFT],
    [ExcelLeftb, FUNCTION_NAMES_TEXT.LEFTB],
    [ExcelTextLength, FUNCTION_NAMES_TEXT.LEN],
    [ExcelLenb, FUNCTION_NAMES_TEXT.LENB],
    [ExcelLower, FUNCTION_NAMES_TEXT.LOWER],
    [ExcelMid, FUNCTION_NAMES_TEXT.MID],
    [ExcelMidb, FUNCTION_NAMES_TEXT.MIDB],
    [Numberstring, FUNCTION_NAMES_TEXT.NUMBERSTRING],
    [ExcelNumbervalue, FUNCTION_NAMES_TEXT.NUMBERVALUE],
    [ExcelRegexextract, FUNCTION_NAMES_TEXT.REGEXEXTRACT],
    [Regexmatch, FUNCTION_NAMES_TEXT.REGEXMATCH],
    [ExcelRegextest, FUNCTION_NAMES_TEXT.REGEXTEST],
    [ExcelRegexreplace, FUNCTION_NAMES_TEXT.REGEXREPLACE],
    [ExcelProper, FUNCTION_NAMES_TEXT.PROPER],
    [ExcelReplace, FUNCTION_NAMES_TEXT.REPLACE],
    [ExcelReplaceb, FUNCTION_NAMES_TEXT.REPLACEB],
    [ExcelRept, FUNCTION_NAMES_TEXT.REPT],
    [ExcelRight, FUNCTION_NAMES_TEXT.RIGHT],
    [ExcelRightb, FUNCTION_NAMES_TEXT.RIGHTB],
    [ExcelSearch, FUNCTION_NAMES_TEXT.SEARCH],
    [ExcelSearchb, FUNCTION_NAMES_TEXT.SEARCHB],
    [ExcelSubstitute, FUNCTION_NAMES_TEXT.SUBSTITUTE],
    [ExcelT, FUNCTION_NAMES_TEXT.T],
    [ExcelText, FUNCTION_NAMES_TEXT.TEXT],
    [ExcelTextafter, FUNCTION_NAMES_TEXT.TEXTAFTER],
    [ExcelTextbefore, FUNCTION_NAMES_TEXT.TEXTBEFORE],
    [ExcelTextjoin, FUNCTION_NAMES_TEXT.TEXTJOIN],
    [ExcelTextsplit, FUNCTION_NAMES_TEXT.TEXTSPLIT],
    [ExcelTrim, FUNCTION_NAMES_TEXT.TRIM],
    [Unichar, FUNCTION_NAMES_TEXT.UNICHAR],
    [ExcelUnicode, FUNCTION_NAMES_TEXT.UNICODE],
    [ExcelUpper, FUNCTION_NAMES_TEXT.UPPER],
    [ExcelValue, FUNCTION_NAMES_TEXT.VALUE],
    [ExcelValuetotext, FUNCTION_NAMES_TEXT.VALUETOTEXT],
];
