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
    'sheets-table-ui': {
        defaultStyleNumber: '標準スタイル {0}',
        customStyleNumber: 'カスタムスタイル {0}',
        removeCustomStyle: 'カスタムスタイル {0} を削除',
        calculatedColumn: '集計列',
        columnFormula: '数式',
        columnFormulaHint: '適用すると列のデータセル {0} 個を置換します。見出しと集計行は除きます。自動入力の停止は既存セルを保持します。元に戻せます。',
        applyColumnFormula: '列全体に適用',
        stopColumnFormula: '自動入力を停止',
        columnFormulaApplied: '列設定を適用しました',
        settings: 'テーブル設定',
        showFilterButtons: 'フィルターボタンを表示',
        columnFilterButtons: '列のフィルターボタン',
        filterButtonsHint: 'ボタンを非表示にしても既存のフィルター条件は保持されます。',
        settingsError: '保存できませんでした。テーブルが変更された可能性があります。設定を開き直してください。',
        title: '表',
        selectRange: '表の範囲を選択',
        rename: '表の名前を変更',
        renamePlaceholder: 'テーブル名を入力',
        updateRange: '表の範囲を更新',
        tableRangeWithMergeError: '表の範囲は結合セルと重複できません',
        tableRangeWithOtherTableError: '表の範囲は他の表と重複できません',
        tableRangeSingleRowError: '表の範囲は1行のみでは構成できません',
        updateError: '表の範囲は元の範囲と重複しない、または同じ行上にない場合に設定できます',
        tableStyle: '表のスタイル',
        defaultStyle: '既定のスタイル',
        customStyle: 'ユーザー設定のスタイル',
        customTooMore: 'ユーザー定義テーマの数が上限を超えています。いくつか削除してから再度追加してください',
        setTheme: '表のテーマを設定',
        removeTable: '表を削除',
        cancel: 'キャンセル',
        confirm: '確認',
        header: 'ヘッダー',
        footer: 'フッター',
        firstLine: '先頭行',
        secondLine: '2行目',
        tableNameError: '表の名前は空白を含めることはできず、数字で始めることはできず、既存の表名と重複できません',
        columnMenu: {
            'insert-left': '左に 1 列挿入',
            'insert-right': '右に 1 列挿入',
            delete: '列を削除',
        },

        sort: {
            'sort-asc': '昇順',
            'sort-desc': '降順',
        },

        insert: {
            main: '表を挿入',
            row: '表の行を挿入',
            col: '表の列を挿入',
        },

        remove: {
            main: '表を削除',
            row: '表の行を削除',
            col: '表の列を削除',
        },
        condition: {
            string: '文字列',
            number: '数値',
            date: '日付',

            empty: '(空白)',
        },
        string: {
            compare: {
                equal: '等しい',
                notEqual: '等しくない',
                contains: '含む',
                notContains: '含まない',
                startsWith: '前方一致',
                endsWith: '後方一致',
            },
        },
        number: {
            compare: {
                equal: '等しい',
                notEqual: '等しくない',
                greaterThan: 'より大きい',
                greaterThanOrEqual: '以上',
                lessThan: 'より小さい',
                lessThanOrEqual: '以下',
                between: '範囲内',
                notBetween: '範囲外',
                above: 'より大きい',
                below: 'より小さい',
                topN: '上位 {0} 件',
            },
        },
        date: {
            compare: {
                equal: '同じ日付',
                notEqual: '異なる日付',
                after: '以降',
                afterOrEqual: '以降または同じ',
                before: '以前',
                beforeOrEqual: '以前または同じ',
                between: '範囲内',
                notBetween: '範囲外',
                today: '今日',
                yesterday: '昨日',
                tomorrow: '明日',
                thisWeek: '今週',
                lastWeek: '先週',
                nextWeek: '来週',
                thisMonth: '今月',
                lastMonth: '先月',
                nextMonth: '来月',
                thisQuarter: '今四半期',
                lastQuarter: '前四半期',
                nextQuarter: '次の四半期',
                thisYear: '今年',
                nextYear: '来年',
                lastYear: '昨年',
                quarter: '四半期',
                month: '月別',
                q1: '第1四半期',
                q2: '第2四半期',
                q3: '第3四半期',
                q4: '第4四半期',
                m1: '1月',
                m2: '2月',
                m3: '3月',
                m4: '4月',
                m5: '5月',
                m6: '6月',
                m7: '7月',
                m8: '8月',
                m9: '9月',
                m10: '10月',
                m11: '11月',
                m12: '12月',
            },
        },
        filter: {
            'date-hour': '{0}時',
            'date-minute': '{0}分',
            'date-second': '{0}秒',
            'unsupported-calendar': 'この暦の条件は保持されますが編集できません。フィルターを解除して選択し直してください。',
            'search-replace-description': '置換はこの列の選択全体を変更します。追加は他の選択を保持します。',
            'replace-search-selection': '選択結果で置換',
            'append-search-selection': '選択結果を追加',
            'clear-selection': '選択を解除',
            'reselect-date-groups': '日付グループで選び直す',
            'reselect-date-groups-description': '確定すると除外条件全体が置き換わります。キャンセルすると元の条件が保持されます。',
            title: 'フィルタ',
            'by-values': '値でフィルタ',
            'by-colors': '色でフィルタ',
            'by-conditions': '条件でフィルタ',
            back: '戻る',
            resize: 'サイズ変更',
            'filter-by-cell-fill-color': 'セルの塗りつぶし色',
            'filter-by-cell-text-color': 'セルの文字色',
            'filter-by-color-none': 'この列には 1 色のみ含まれています',
            'clear-filter': 'フィルタをクリア',
            cancel: 'キャンセル',
            confirm: '確認',
            'search-values': 'フィルター値を検索',
            'search-placeholder': '検索語はスペースで区切る',
            'input-values-placeholder': '値を入力',
            'select-all': 'すべて選択',
        },
    },
};

export default locale;
