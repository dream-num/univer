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
    'find-replace': {
        toolbar: '尋找與取代',
        mobile: {
            settings: '尋找與取代設定',
            'settings-title': '尋找與取代設定',
            'previous-match': '上一個相符項目',
            'next-match': '下一個相符項目',
            close: '關閉尋找與取代',
        },
        shortcut: {
            'open-find-dialog': '開啟尋找對話方塊',
            'open-replace-dialog': '開啟取代對話方塊',
            'go-to-next-match': '前往下一個相符項目',
            'go-to-previous-match': '前往上一個相符項目',
            'focus-selection': '聚焦選取範圍',
            panel: '尋找與取代',
        },
        dialog: {
            title: '尋找',
            find: '尋找',
            replace: '取代',
            'replace-all': '全部取代',
            'case-sensitive': '大小寫須相符',
            'find-placeholder': '尋找',
            'advanced-finding': '進階搜尋與取代',
            'replace-placeholder': '輸入取代字串',
            'match-the-whole-cell': '儲存格內容完全相符',
            'match-the-whole-word': '全字拼寫須相符',
            'find-direction': {
                title: '尋找方向',
                row: '依列搜尋',
                column: '依欄搜尋',
            },
            'find-scope': {
                title: '尋找範圍',
                'current-sheet': '目前工作表',
                selection: '目前選取範圍',
                workbook: '整個活頁簿',
            },
            'find-by': {
                title: '尋找方式',
                value: '依值尋找',
                formula: '尋找公式',
            },
            'no-match': '已完成尋找，但未找到任何相符項目。',
            'no-result': '無結果',
        },
        replace: {
            'all-success': '已取代全部 {0} 個相符項目',
            'partial-success': '已取代 {0} 個相符項目，{1} 個取代失敗',
            'all-failure': '取代失敗',
            confirm: {
                title: '確定要取代所有相符項目嗎？',
            },
        },
        button: {
            confirm: '確定',
            cancel: '取消',
        },
    },
};

export default locale;
