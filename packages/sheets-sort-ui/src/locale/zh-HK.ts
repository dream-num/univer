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
    'sheets-sort-ui': {
        general: {
            sort: '排序',
            'sort-asc': '遞增',
            'sort-desc': '遞減',
            'sort-custom': '自訂排序',
            'sort-asc-ext': '擴大範圍遞增',
            'sort-desc-ext': '擴大範圍遞減',
            'sort-asc-cur': '目前範圍遞增',
            'sort-desc-cur': '目前範圍遞減',
        },
        error: {
            'merge-size': '所選範圍的合併儲存格大小不一致，無法排序。',
            empty: '所選範圍無內容，無法排序。',
            single: '所選範圍只有一列，無法排序。',
            'formula-array': '所選範圍含陣列公式，無法排序。',
        },
        dialog: {
            'sort-reminder': '排序提醒',
            'sort-reminder-desc': '目前只會對選取範圍進行排序，是否擴大排序範圍？',
            'sort-reminder-ext': '擴大排序範圍',
            'sort-reminder-no': '保持所選排序範圍',
            'first-row-check': '標題不參與排序',
            'add-condition': '新增排序條件',
            'delete-condition': '刪除排序條件',
            cancel: '取消',
            confirm: '確認',
        },
        info: {
            tooltip: '提示',
        },
    },
};

export default locale;
