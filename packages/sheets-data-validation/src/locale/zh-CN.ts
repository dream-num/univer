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
            between: '介于',
            greaterThan: '大于',
            greaterThanOrEqual: '大于或等于',
            lessThan: '小于',
            lessThanOrEqual: '小于或等于',
            equal: '等于',
            notEqual: '不等于',
            notBetween: '未介于',
        },
        ruleName: {
            between: '{2}介于 {0} 和 {1} 之间',
            greaterThan: '{2}大于 {0}',
            greaterThanOrEqual: '{2}大于或等于 {0}',
            lessThan: '{2}小于 {0}',
            lessThanOrEqual: '{2}小于或等于 {0}',
            equal: '{2}等于 {0}',
            notEqual: '{2}不等于 {0}',
            notBetween: '{2}在 {0} 和 {1} 范围之外',
            legal: '是一个合法的 {0}',
        },
        errorMsg: {
            between: '值必须介于 {0} 和 {1} 之间',
            greaterThan: '值必须大于 {0}',
            greaterThanOrEqual: '值必须大于或等于 {0}',
            lessThan: '值必须小于 {0}',
            lessThanOrEqual: '值必须小于或等于 {0}',
            equal: '值必须等于 {0}',
            notEqual: '值必须不等于 {0}',
            notBetween: '值必须在 {0} 和 {1} 范围之外',
            legal: '值必须是一个合法的 {0}',
        },
        date: {
            operators: {
                between: '介于',
                greaterThan: '晚于',
                greaterThanOrEqual: '晚于或等于',
                lessThan: '早于',
                lessThanOrEqual: '早于或等于',
                equal: '等于',
                notEqual: '不等于',
                notBetween: '未介于',
            },
            ruleName: {
                between: '{2}介于 {0} 和 {1} 之间',
                greaterThan: '{2}晚于 {0}',
                greaterThanOrEqual: '{2}晚于或等于 {0}',
                lessThan: '{2}早于 {0}',
                lessThanOrEqual: '{2}早于或等于 {0}',
                equal: '{2}等于 {0}',
                notEqual: '{2}不等于 {0}',
                notBetween: '{2}在 {0} 和 {1} 范围之外',
                legal: '是一个合法的日期',
            },
            errorMsg: {
                between: '必须为有效日期且介于 {0} 和 {1} 之间',
                greaterThan: '必须为有效日期且晚于 {0}',
                greaterThanOrEqual: '必须为有效日期且晚于或等于 {0}',
                lessThan: '必须为有效日期且早于 {0}',
                lessThanOrEqual: '必须为有效日期且早于或等于 {0}',
                equal: '必须为有效日期且等于 {0}',
                notEqual: '必须为有效日期且不等于 {0}',
                notBetween: '必须为有效日期且在 {0} 和 {1} 范围之外',
                legal: '值必须是一个合法的日期',
            },
            title: '日期',
        },
        time: {
            title: '时间',
        },
        textLength: {
            errorMsg: {
                between: '文本长度必须介于 {0} 和 {1} 之间',
                greaterThan: '文本长度必须大于 {0}',
                greaterThanOrEqual: '文本长度必须大于或等于 {0}',
                lessThan: '文本长度必须小于 {0}',
                lessThanOrEqual: '文本长度必须小于或等于 {0}',
                equal: '文本长度必须等于 {0}',
                notEqual: '文本长度必须不等于 {0}',
                notBetween: '文本长度必须在 {0} 和 {1} 范围之外',
            },
            title: '文本长度',
        },
        custom: {
            ruleName: '自定义公式 {0}',
            title: '自定义公式',
            error: '此单元格的内容违反了验证规则',
        },
        validFail: {
            value: '请输入一个合法值',
            number: '请输入合法的数字或公式',
            formula: '请输入合法的公式',
            date: '请输入合法的日期或公式',
            time: '请输入有效的时间或公式',
            list: '请输入至少一个合法选项',
            listInvalid: '列表源必须是分隔列表或对单行或列的引用。',
            checkboxEqual: '为勾选和未勾选的单元格内容输入不同的值。',
            listIntersects: '所选范围不能和规则范围相交',
            primitive: '自定义勾选和未勾选值不允许使用公式。',
        },
        any: {
            title: '任意值',
            error: '此单元格的内容违反了验证规则',
        },
        list: {
            title: '下拉菜单',
            name: '值必须是列表中的值',
            error: '输入必须在指定的范围内',
        },
        listMultiple: {
            title: '下拉菜单-多选',
        },
        decimal: {
            title: '数字',
        },
        whole: {
            title: '整数',
        },
        checkbox: {
            title: '复选框',
            error: '此单元格的内容违反了验证规则',
        },
        permission: {
            dialog: {
                setStyleErr: '该范围已被保护，目前无设置样式权限。如需设置样式，请联系创建者。',
            },
        },
    },
};

export default locale;
