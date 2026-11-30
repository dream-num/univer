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
import { DateFunction } from './date';
import { Datedif } from './datedif';
import { ExcelDatevalue } from './datevalue';
import { ExcelDay } from './day';
import { ExcelDays } from './days';
import { ExcelDays360 } from './days360';
import { ExcelEdate } from './edate';
import { ExcelEomonth } from './eomonth';
import { Epochtodate } from './epochtodate';
import { FUNCTION_NAMES_DATE } from './function-names';
import { ExcelHour } from './hour';
import { Isoweeknum } from './isoweeknum';
import { ExcelMinute } from './minute';
import { ExcelMonth } from './month';
import { Networkdays } from './networkdays';
import { ExcelNetworkdaysIntl } from './networkdays-intl';
import { Now } from './now';
import { ExcelSecond } from './second';
import { ExcelTime } from './time';
import { ExcelTimevalue } from './timevalue';
import { ToDate } from './to-date';
import { Today } from './today';
import { Weekday } from './weekday';
import { ExcelWeeknum } from './weeknum';
import { Workday } from './workday';
import { WorkdayIntl } from './workday-intl';
import { ExcelYear } from './year';
import { Yearfrac } from './yearfrac';

export const functionDate: FunctionDefinition[] = [
    [DateFunction, FUNCTION_NAMES_DATE.DATE],
    [Datedif, FUNCTION_NAMES_DATE.DATEDIF],
    [ExcelDatevalue, FUNCTION_NAMES_DATE.DATEVALUE],
    [ExcelDay, FUNCTION_NAMES_DATE.DAY],
    [ExcelDays, FUNCTION_NAMES_DATE.DAYS],
    [ExcelDays360, FUNCTION_NAMES_DATE.DAYS360],
    [ExcelEdate, FUNCTION_NAMES_DATE.EDATE],
    [ExcelEomonth, FUNCTION_NAMES_DATE.EOMONTH],
    [Epochtodate, FUNCTION_NAMES_DATE.EPOCHTODATE],
    [ExcelHour, FUNCTION_NAMES_DATE.HOUR],
    [Isoweeknum, FUNCTION_NAMES_DATE.ISOWEEKNUM],
    [ExcelMinute, FUNCTION_NAMES_DATE.MINUTE],
    [ExcelMonth, FUNCTION_NAMES_DATE.MONTH],
    [Networkdays, FUNCTION_NAMES_DATE.NETWORKDAYS],
    [ExcelNetworkdaysIntl, FUNCTION_NAMES_DATE.NETWORKDAYS_INTL],
    [Now, FUNCTION_NAMES_DATE.NOW],
    [ExcelSecond, FUNCTION_NAMES_DATE.SECOND],
    [ExcelTime, FUNCTION_NAMES_DATE.TIME],
    [ExcelTimevalue, FUNCTION_NAMES_DATE.TIMEVALUE],
    [ToDate, FUNCTION_NAMES_DATE.TO_DATE],
    [Today, FUNCTION_NAMES_DATE.TODAY],
    [Weekday, FUNCTION_NAMES_DATE.WEEKDAY],
    [ExcelWeeknum, FUNCTION_NAMES_DATE.WEEKNUM],
    [Workday, FUNCTION_NAMES_DATE.WORKDAY],
    [WorkdayIntl, FUNCTION_NAMES_DATE.WORKDAY_INTL],
    [ExcelYear, FUNCTION_NAMES_DATE.YEAR],
    [Yearfrac, FUNCTION_NAMES_DATE.YEARFRAC],
];
