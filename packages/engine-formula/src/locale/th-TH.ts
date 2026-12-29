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
import array from './function-list/array/th-TH';
import compatibility from './function-list/compatibility/th-TH';
import cube from './function-list/cube/th-TH';
import database from './function-list/database/th-TH';
import date from './function-list/date/th-TH';
import engineering from './function-list/engineering/th-TH';
import financial from './function-list/financial/th-TH';
import information from './function-list/information/th-TH';
import logical from './function-list/logical/th-TH';
import lookup from './function-list/lookup/th-TH';
import math from './function-list/math/th-TH';
import statistical from './function-list/statistical/th-TH';
import text from './function-list/text/th-TH';
import univer from './function-list/univer/th-TH';
import web from './function-list/web/th-TH';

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
