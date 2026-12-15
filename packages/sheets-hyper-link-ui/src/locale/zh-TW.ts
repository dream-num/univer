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
    'sheets-hyper-link-ui': {
        form: {
            tooltip: '提示文字',
            addTitle: '插入連結',
            label: '文字',
            labelPlaceholder: '輸入文字',
            type: '類型',
            link: '連結',
            linkPlaceholder: '輸入連結位址',
            range: '儲存格',
            worksheet: '工作表',
            definedName: '定義的名稱',
            ok: '確認',
            cancel: '取消',
            inputError: '請輸入',
            selectError: '請選擇',
            linkError: '請輸入有效的連結',
        },
        menu: {
            add: '新增連結',
        },
        permission: {
            editErr: '該範圍已被保護，目前無編輯權限。如需編輯，請聯絡建立者。',
        },
        message: {
            noSheet: '目標工作表已被刪除',
            refError: '無效的範圍',
            hiddenSheet: '無法開啟已隱藏的工作表',
            coped: '連結已複製到剪貼簿',
        },
        popup: {
            title: '超連結',
            open: '開啟連結',
            copy: '複製',
            edit: '編輯',
            cancel: '取消連結',
        },
    },
};

export default locale;
