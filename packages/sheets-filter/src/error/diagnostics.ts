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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

const groups = {
    SheetsFilter: {
        ColumnOutOfBounds: {
            code: 'U12201',
            action: 'fail',
            summary: 'Filter column is outside the range.',
            format: (column: number) =>
                `[FilterModel] could not set criteria on column ${column} which is out of range!`,
        },
        RangeNotSet: {
            code: 'U12202',
            action: 'fail',
            summary: 'Filter range is missing.',
            format: (operation: 'get range' | 'set criteria') =>
                `[FilterModel] could not ${operation} before a range is set!`,
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
