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
            'smart-toggle-filter-tooltip': '筛选',
            'clear-filter-criteria': '清除筛选条件',
            're-calc-filter-conditions': '重新计算',
        },
        shortcut: {
            'smart-toggle-filter': '切换筛选',
        },
        permission: {
            filterErr: '该范围已被保护，目前无筛选权限。如需筛选，请联系创建者。',
        },
        panel: {
            'clear-filter': '清除筛选',
            cancel: '取消',
            confirm: '确认',
            mobile: {
                resize: '调整筛选面板',
                back: '返回',
                column: '{0} 列',
                'previous-column': '上一列',
                'next-column': '下一列',
            },
            'by-values': '按值',
            'by-colors': '按颜色',
            'filter-by-cell-fill-color': '按单元格填充颜色筛选',
            'filter-by-cell-text-color': '按单元格文本颜色筛选',
            'filter-by-color-none': '该列仅包含一种颜色',
            'by-conditions': '按条件',
            'filter-only': '仅筛选',
            'search-placeholder': '使用空格分隔关键字',
            'select-all': '全选',
            'clear-selection': '清除选择',
            'selection-count': '已选 {0}/{1}',
            'date-hour': '{0}时',
            'date-minute': '{0}分',
            'date-second': '{0}秒',
            'unsupported-calendar': '已保留此历法条件，暂不支持编辑。清除筛选后可重新选择。',
            'search-replace-description': '替换会更改本列的全部选择；追加会保留其他选择。',
            'replace-search-selection': '用选中结果替换',
            'append-search-selection': '追加选中结果',
            'input-values-placeholder': '请输入',
            or: '或',
            and: '和',
            empty: '(空白)',
            '?': '可用 ? 代表单个字符',
            '*': '可用 * 代表任意多个字符',
        },
        conditions: {
            none: '无',
            empty: '为空',
            'not-empty': '不为空',
            'text-contains': '文本包含',
            'does-not-contain': '文本不包含',
            'starts-with': '文本开头',
            'ends-with': '文本结尾',
            equals: '文本相符',
            'greater-than': '大于',
            'greater-than-or-equal': '大于等于',
            'less-than': '小于',
            'less-than-or-equal': '小于等于',
            equal: '等于',
            'not-equal': '不等于',
            between: '介于',
            'not-between': '不介于',
            custom: '自定义',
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
            title: '筛选对所有人可见',
            statusTips: {
                on: '开启后，所有协作者都将看到此次筛选结果',
                off: '关闭后，仅你可见此次筛选结果',
            },
            switchTips: {
                on: '已开启“筛选对所有人可见”，所有协作者都将看到此次筛选结果',
                off: '已关闭“筛选对所有人可见”，仅你可见此次筛选结果',
            },
        },
    },
};

export default locale;
