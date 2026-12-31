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

const locale: typeof enUS = {
    'sheets-table': {
        columnPrefix: '欄',
        tablePrefix: '表格',
        moveTableOverlapError: '目標範圍與其他表格重疊。',
        removeAllDataRowsError: '無法刪除表格中的所有資料列。',
        tableNameError: '表格名稱不能包含空格，不能以數字開頭，且不能與現有表格名稱重複',
    },
};

export default locale;
