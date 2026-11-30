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
import { Address } from './address';
import { Anchorarray } from './anchorarray';
import { Areas } from './areas';
import { Choose } from './choose';
import { Choosecols } from './choosecols';
import { Chooserows } from './chooserows';
import { Column } from './column';
import { Columns } from './columns';
import { Drop } from './drop';
import { Expand } from './expand';
import { Filter } from './filter';
import { Formulatext } from './formulatext';
import { FUNCTION_NAMES_LOOKUP } from './function-names';
import { Getpivotdata } from './getpivotdata';
import { ExcelHlookup } from './hlookup';
import { Hstack } from './hstack';
import { ExcelHyperlink } from './hyperlink';
import { ImageFunction } from './image';
import { Index } from './index';
import { Indirect } from './indirect';
import { ExcelLookup } from './lookup';
import { ExcelMatch } from './match';
import { Offset } from './offset';
import { Row } from './row';
import { Rows } from './rows';
import { Single } from './single';
import { Sort } from './sort';
import { Sortby } from './sortby';
import { Take } from './take';
import { ExcelTocol } from './tocol';
import { ExcelTorow } from './torow';
import { Transpose } from './transpose';
import { Trimrange } from './trimrange';
import { TrimAll } from './tro-all';
import { TrimLeading } from './tro-leading';
import { TrimTrailing } from './tro-trailing';
import { Unique } from './unique';
import { ExcelVlookup } from './vlookup';
import { Vstack } from './vstack';
import { Wrapcols } from './wrapcols';
import { Wraprows } from './wraprows';
import { Xlookup } from './xlookup';
import { ExcelXmatch } from './xmatch';

export const functionLookup: FunctionDefinition[] = [
    [Address, FUNCTION_NAMES_LOOKUP.ADDRESS],
    [Anchorarray, FUNCTION_NAMES_LOOKUP.ANCHORARRAY],
    [Areas, FUNCTION_NAMES_LOOKUP.AREAS],
    [Choose, FUNCTION_NAMES_LOOKUP.CHOOSE],
    [Choosecols, FUNCTION_NAMES_LOOKUP.CHOOSECOLS],
    [Chooserows, FUNCTION_NAMES_LOOKUP.CHOOSEROWS],
    [Column, FUNCTION_NAMES_LOOKUP.COLUMN],
    [Columns, FUNCTION_NAMES_LOOKUP.COLUMNS],
    [Drop, FUNCTION_NAMES_LOOKUP.DROP],
    [Expand, FUNCTION_NAMES_LOOKUP.EXPAND],
    [Filter, FUNCTION_NAMES_LOOKUP.FILTER],
    [Formulatext, FUNCTION_NAMES_LOOKUP.FORMULATEXT],
    [Getpivotdata, FUNCTION_NAMES_LOOKUP.GETPIVOTDATA],
    [ExcelHlookup, FUNCTION_NAMES_LOOKUP.HLOOKUP],
    [Hstack, FUNCTION_NAMES_LOOKUP.HSTACK],
    [ExcelHyperlink, FUNCTION_NAMES_LOOKUP.HYPERLINK],
    [ImageFunction, FUNCTION_NAMES_LOOKUP.IMAGE],
    [Index, FUNCTION_NAMES_LOOKUP.INDEX],
    [Indirect, FUNCTION_NAMES_LOOKUP.INDIRECT],
    [ExcelLookup, FUNCTION_NAMES_LOOKUP.LOOKUP],
    [ExcelMatch, FUNCTION_NAMES_LOOKUP.MATCH],
    [Offset, FUNCTION_NAMES_LOOKUP.OFFSET],
    [Row, FUNCTION_NAMES_LOOKUP.ROW],
    [Rows, FUNCTION_NAMES_LOOKUP.ROWS],
    [Single, FUNCTION_NAMES_LOOKUP.SINGLE],
    [Sort, FUNCTION_NAMES_LOOKUP.SORT],
    [Sortby, FUNCTION_NAMES_LOOKUP.SORTBY],
    [Take, FUNCTION_NAMES_LOOKUP.TAKE],
    [ExcelTocol, FUNCTION_NAMES_LOOKUP.TOCOL],
    [ExcelTorow, FUNCTION_NAMES_LOOKUP.TOROW],
    [Transpose, FUNCTION_NAMES_LOOKUP.TRANSPOSE],
    [Trimrange, FUNCTION_NAMES_LOOKUP.TRIMRANGE],
    [TrimLeading, FUNCTION_NAMES_LOOKUP._TRO_LEADING],
    [TrimTrailing, FUNCTION_NAMES_LOOKUP._TRO_TRAILING],
    [TrimAll, FUNCTION_NAMES_LOOKUP._TRO_ALL],
    [Unique, FUNCTION_NAMES_LOOKUP.UNIQUE],
    [ExcelVlookup, FUNCTION_NAMES_LOOKUP.VLOOKUP],
    [Vstack, FUNCTION_NAMES_LOOKUP.VSTACK],
    [Wrapcols, FUNCTION_NAMES_LOOKUP.WRAPCOLS],
    [Wraprows, FUNCTION_NAMES_LOOKUP.WRAPROWS],
    [Xlookup, FUNCTION_NAMES_LOOKUP.XLOOKUP],
    [ExcelXmatch, FUNCTION_NAMES_LOOKUP.XMATCH],
];
