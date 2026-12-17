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
    'sheets-data-validation': {
        operators: {
            between: '介於',
            greaterThan: '大於',
            greaterThanOrEqual: '大於或等於',
            lessThan: '小於',
            lessThanOrEqual: '小於或等於',
            equal: '等於',
            notEqual: '不等於',
            notBetween: '未介於',
        },
        ruleName: {
            between: '{2}介於 {0} 和 {1} 之間',
            greaterThan: '{2}大於 {0}',
            greaterThanOrEqual: '{2}大於或等於 {0}',
            lessThan: '{2}小於 {0}',
            lessThanOrEqual: '{2}小於或等於 {0}',
            equal: '{2}等於 {0}',
            notEqual: '{2}不等於 {0}',
            notBetween: '{2}在 {0} 和 {1} 範圍之外',
            legal: '是一個合法的 {0}',
        },
        errorMsg: {
            between: '值必須介於 {0} 和 {1} 之間',
            greaterThan: '值必須大於 {0}',
            greaterThanOrEqual: '值必須大於或等於 {0}',
            lessThan: '值必須小於 {0}',
            lessThanOrEqual: '值必須小於或等於 {0}',
            equal: '值必須等於 {0}',
            notEqual: '值必須不等於 {0}',
            notBetween: '值必須在 {0} 和 {1} 範圍之外',
            legal: '值必須是一個合法的 {0}',
        },
        date: {
            operators: {
                between: '介於',
                greaterThan: '晚於',
                greaterThanOrEqual: '晚於或等於',
                lessThan: '早於',
                lessThanOrEqual: '早於或等於',
                equal: '等於',
                notEqual: '不等於',
                notBetween: '未介於',
            },
            ruleName: {
                between: '{2}介於 {0} 和 {1} 之間',
                greaterThan: '{2}晚於 {0}',
                greaterThanOrEqual: '{2}晚於或等於 {0}',
                lessThan: '{2}早於 {0}',
                lessThanOrEqual: '{2}早於或等於 {0}',
                equal: '{2}等於 {0}',
                notEqual: '{2}不等於 {0}',
                notBetween: '{2}在 {0} 和 {1} 範圍之外',
                legal: '是一個合法的日期',
            },
            errorMsg: {
                between: '日期必須介於 {0} 和 {1} 之間',
                greaterThan: '日期必須晚於 {0}',
                greaterThanOrEqual: '日期必須晚於或等於 {0}',
                lessThan: '日期必須早於 {0}',
                lessThanOrEqual: '日期必須早於或等於 {0}',
                equal: '日期必須等於 {0}',
                notEqual: '日期必須不等於 {0}',
                notBetween: '日期必須在 {0} 和 {1} 範圍之外',
                legal: '值必須是一個合法的日期',
            },
            title: '日期',
        },
        time: {
            title: '時間',
        },
        textLength: {
            errorMsg: {
                between: '文字長度必須介於 {0} 和 {1} 之間',
                greaterThan: '文字長度必須大於 {0}',
                greaterThanOrEqual: '文字長度必須大於或等於 {0}',
                lessThan: '文字長度必須小於 {0}',
                lessThanOrEqual: '文字長度必須小於或等於 {0}',
                equal: '文字長度必須等於 {0}',
                notEqual: '文字長度必須不等於 {0}',
                notBetween: '文字長度必須在 {0} 和 {1} 範圍之外',
            },
            title: '文字長度',
        },
        custom: {
            ruleName: '自訂公式 {0}',
            title: '自訂公式',
            error: '此儲存格的內容違反了驗證規則',
        },
        validFail: {
            value: '請輸入一個合法值',
            number: '請輸入合法的數字或公式',
            formula: '請輸入合法的公式',
            date: '請輸入合法的日期或公式',
            time: '請輸入有效的時間或公式',
            list: '請輸入至少一個合法選項',
            listInvalid: '清單來源必須是分隔清單，或是單一列或欄的參照。',
            checkboxEqual: '為勾選和未勾選的儲存格內容輸入不同的值。',
            listIntersects: '所選範圍不能和規則範圍相交',
            primitive: '自訂勾選和未勾選值不允許使用公式。',
        },
        any: {
            title: '任意值',
            error: '此儲存格的內容違反了驗證規則',
        },
        list: {
            title: '下拉式選單',
            name: '值必須是清單中的值',
            error: '輸入必須在指定的範圍內',
        },
        listMultiple: {
            title: '下拉式選單-多選',
        },
        decimal: {
            title: '數字',
        },
        whole: {
            title: '整數',
        },
        checkbox: {
            title: '核取方塊',
            error: '此儲存格的內容違反了驗證規則',
        },
        permission: {
            dialog: {
                setStyleErr: '該範圍已被保護，目前無設定樣式權限。如需設定樣式，請聯絡建立者。',
            },
        },
    },
};

export default locale;
