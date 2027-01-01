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
        columnPrefix: '列',
        tablePrefix: '表格',
        moveTableOverlapError: '目标区域与其他表格重叠。',
        removeAllDataRowsError: '无法删除表格中的所有数据行。',
        tableNameError: '表格名称不能包含空格， 不能以数字开头，不能和已有表格名称重复',
    },
};

export default locale;
