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
    'sheets-filter-ui': {
        toolbar: {
            'smart-toggle-filter-tooltip': '篩選',
            'clear-filter-criteria': '清除篩選條件',
            're-calc-filter-conditions': '重新計算',
        },
        shortcut: {
            'smart-toggle-filter': '切換篩選',
        },
        permission: {
            filterErr: '該範圍已被保護，目前沒有篩選權限。如需篩選，請聯絡建立者。',
        },
        panel: {
            'clear-filter': '清除篩選',
            cancel: '取消',
            confirm: '確認',
            mobile: {
                resize: '調整篩選面板',
                back: '返回',
                column: '{0} 欄',
                'previous-column': '上一欄',
                'next-column': '下一欄',
            },
            'by-values': '按值',
            'by-colors': '按顏色',
            'filter-by-cell-fill-color': '按儲存格填充顏色篩選',
            'filter-by-cell-text-color': '按儲存格文字顏色篩選',
            'filter-by-color-none': '該欄僅包含一種顏色',
            'by-conditions': '按條件',
            'filter-only': '僅篩選',
            'search-placeholder': '使用空格分隔關鍵字',
            'select-all': '全選',
            'clear-selection': '清除選取',
            'selection-count': '已選取 {0}/{1}',
            'date-hour': '{0}時',
            'date-minute': '{0}分',
            'date-second': '{0}秒',
            'unsupported-calendar': '已保留此曆法條件，暫不支援編輯。清除篩選後可重新選取。',
            'search-replace-description': '取代會變更本欄的全部選取；附加會保留其他選取。',
            'replace-search-selection': '以選取結果取代',
            'append-search-selection': '附加選取結果',
            'input-values-placeholder': '請輸入',
            or: '或',
            and: '和',
            empty: '(空白)',
            '?': '可用 ? 代表單一字元',
            '*': '可用 * 代表任意多個字元',
        },
        conditions: {
            none: '無',
            empty: '為空',
            'not-empty': '不為空',
            'text-contains': '文字包含',
            'does-not-contain': '文字不包含',
            'starts-with': '文字開頭',
            'ends-with': '文字結尾',
            equals: '文字相符',
            'greater-than': '大於',
            'greater-than-or-equal': '大於等於',
            'less-than': '小於',
            'less-than-or-equal': '小於等於',
            equal: '等於',
            'not-equal': '不等於',
            between: '介於',
            'not-between': '不介於',
            custom: '自訂',
        },
        date: {
            1: '1月',
            2: '2月',
            3: '3月',
            4: '4月',
            5: '5月',
            6: '6月',
            7: '7月',
            8: '8月',
            9: '9月',
            10: '10月',
            11: '11月',
            12: '12月',
        },
        sync: {
            title: '篩選對所有人可見',
            statusTips: {
                on: '開啟後，所有協作者都將看到此次篩選結果',
                off: '關閉後，僅你可見此次篩選結果',
            },
            switchTips: {
                on: '已開啟“篩選對所有人可見”，所有協作者都將看到此次篩選結果',
                off: '已關閉“篩選對所有人可見”，僅你可見此次篩選結果',
            },
        },
    },
};

export default locale;
