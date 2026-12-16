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
            between: '次の値の間',
            greaterThan: '次の値より大きい',
            greaterThanOrEqual: '次の値以上',
            lessThan: '次の値より小さい',
            lessThanOrEqual: '次の値以下',
            equal: '次の値に等しい',
            notEqual: '次の値に等しくない',
            notBetween: '次の値の間以外',
        },
        ruleName: {
            between: '{2}は{0} と {1} の間',
            greaterThan: '{2}は{0} より大きい',
            greaterThanOrEqual: '{2}は{0} 以上',
            lessThan: '{2}は{0} より小さい',
            lessThanOrEqual: '{2}は{0} 以下',
            equal: '{2}は{0} に等しい',
            notEqual: '{2}は{0} に等しくない',
            notBetween: '{2}は{0} と {1} の間以外',
            legal: '有効な {0} 形式',
        },
        errorMsg: {
            between: '値は {0} と {1} の間である必要があります',
            greaterThan: '値は {0} より大きい必要があります',
            greaterThanOrEqual: '値は {0} 以上である必要があります',
            lessThan: '値は {0} より小さい必要があります',
            lessThanOrEqual: '値は {0} 以下である必要があります',
            equal: '値は {0} に等しい必要があります',
            notEqual: '値は {0} に等しくない必要があります',
            notBetween: '値は {0} と {1} の間以外である必要があります',
            legal: '値は有効な {0} 形式である必要があります',
        },
        date: {
            operators: {
                between: '次の値の間',
                greaterThan: '次の値より大きい',
                greaterThanOrEqual: '次の値以上',
                lessThan: '次の値より小さい',
                lessThanOrEqual: '次の値以下',
                equal: '次の値に等しい',
                notEqual: '次の値に等しくない',
                notBetween: '次の値の間以外',
            },
            ruleName: {
                between: '{2}は{0} と {1} の間',
                greaterThan: '{2}は{0} より後',
                greaterThanOrEqual: '{2}は{0} 以降',
                lessThan: '{2}は{0} より前',
                lessThanOrEqual: '{2}は{0} 以前',
                equal: '{2}は{0} に等しい',
                notEqual: '{2}は{0} に等しくない',
                notBetween: '{2}は{0} と {1} の間以外',
                legal: '有効な日付',
            },
            errorMsg: {
                between: '値は有効な日付で、{0} と {1} の間である必要があります',
                greaterThan: '値は有効な日付で、{0} より後である必要があります',
                greaterThanOrEqual: '値は有効な日付で、{0} 以降である必要があります',
                lessThan: '値は有効な日付で、{0} より前である必要があります',
                lessThanOrEqual: '値は有効な日付で、{0} 以前である必要があります',
                equal: '値は有効な日付で、{0} に等しい必要があります',
                notEqual: '値は有効な日付で、{0} に等しくない必要があります',
                notBetween: '値は有効な日付で、{0} と {1} の間以外である必要があります',
                legal: '値は有効な日付である必要があります',
            },
            title: '日付',
        },
        time: {
            title: '時刻',
        },
        textLength: {
            errorMsg: {
                between: '文字列の長さは {0} と {1} の間である必要があります',
                greaterThan: '文字列の長さは {0} より長い必要があります',
                greaterThanOrEqual: '文字列の長さは {0} 以上である必要があります',
                lessThan: '文字列の長さは {0} より短い必要があります',
                lessThanOrEqual: '文字列の長さは {0} 以下である必要があります',
                equal: '文字列の長さは {0} に等しい必要があります',
                notEqual: '文字列の長さは {0} に等しくない必要があります',
                notBetween: '文字列の長さは {0} と {1} の間以外である必要があります',
            },
            title: '文字列の長さ',
        },
        custom: {
            ruleName: 'ユーザー設定数式: {0}',
            title: 'ユーザー設定',
            error: 'このセルの内容は入力規則に違反しています',
        },
        validFail: {
            value: '値を入力してください',
            number: '数値または数式を入力してください',
            formula: '数式を入力してください',
            date: '日付または数式を入力してください',
            time: '時刻または数式を入力してください',
            list: 'リストのオプションを入力してください',
            listInvalid: 'リスト元の値は、区切りリスト、または単一の行または列の参照である必要があります',
            checkboxEqual: 'チェックされた値とチェックされていない値には異なる値を入力してください',
            listIntersects: '選択した範囲はルール範囲と重なることはできません',
            primitive: 'カスタムの選択/未選択値には数式を使用できません',
        },
        any: {
            title: 'すべての値',
            error: 'このセルの内容は入力規則に違反しています',
        },
        list: {
            title: 'リスト',
            name: 'リスト範囲内の値',
            error: '入力値は指定された範囲内にある必要があります',
        },
        listMultiple: {
            title: '複数選択リスト',
        },
        decimal: {
            title: '小数点数',
        },
        whole: {
            title: '整数',
        },
        checkbox: {
            title: 'チェックボックス',
            error: 'このセルの内容は入力規則に違反しています',
        },
        permission: {
            dialog: {
                setStyleErr: 'この範囲は保護されており、スタイルを変更する権限がありません。変更するには作成者に連絡してください。',
            },
        },
    },
};

export default locale;
