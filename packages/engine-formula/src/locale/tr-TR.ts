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

import type enUS from './en-US';
import array from './function-list/array/tr-TR';
import compatibility from './function-list/compatibility/tr-TR';
import cube from './function-list/cube/tr-TR';
import database from './function-list/database/tr-TR';
import date from './function-list/date/tr-TR';
import engineering from './function-list/engineering/tr-TR';
import financial from './function-list/financial/tr-TR';
import information from './function-list/information/tr-TR';
import logical from './function-list/logical/tr-TR';
import lookup from './function-list/lookup/tr-TR';
import math from './function-list/math/tr-TR';
import statistical from './function-list/statistical/tr-TR';
import text from './function-list/text/tr-TR';
import univer from './function-list/univer/tr-TR';
import web from './function-list/web/tr-TR';

const locale: typeof enUS = {
    'engine-formula': {
        functionList: {
            ...array,
            ...compatibility,
            ...cube,
            ...database,
            ...date,
            ...engineering,
            ...financial,
            ...information,
            ...logical,
            ...lookup,
            ...math,
            ...statistical,
            ...text,
            ...univer,
            ...web,
        },
    },
};

export default locale;
