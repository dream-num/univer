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
            between: 'بين',
            greaterThan: 'أكبر من',
            greaterThanOrEqual: 'أكبر من أو يساوي',
            lessThan: 'أقل من',
            lessThanOrEqual: 'أقل من أو يساوي',
            equal: 'يساوي',
            notEqual: 'لا يساوي',
            notBetween: 'ليس بين',
        },
        ruleName: {
            between: '{2} بين {0} و{1}',
            greaterThan: '{2} أكبر من {0}',
            greaterThanOrEqual: '{2} أكبر من أو يساوي {0}',
            lessThan: '{2} أقل من {0}',
            lessThanOrEqual: '{2} أقل من أو يساوي {0}',
            equal: '{2} يساوي {0}',
            notEqual: '{2} لا يساوي {0}',
            notBetween: '{2} ليس بين {0} و{1}',
            legal: 'نوع قانوني {0}',
        },
        errorMsg: {
            between: 'يجب أن تكون القيمة بين {0} و{1}',
            greaterThan: 'يجب أن تكون القيمة أكبر من {0}',
            greaterThanOrEqual: 'يجب أن تكون القيمة أكبر من أو تساوي {0}',
            lessThan: 'يجب أن تكون القيمة أقل من {0}',
            lessThanOrEqual: 'يجب أن تكون القيمة أقل من أو تساوي {0}',
            equal: 'يجب أن تكون القيمة تساوي {0}',
            notEqual: 'يجب ألا تكون القيمة تساوي {0}',
            notBetween: 'يجب ألا تكون القيمة بين {0} و{1}',
            legal: 'يجب أن تكون القيمة من نوع قانوني {0}',
        },
        date: {
            operators: {
                between: 'بين',
                greaterThan: 'بعد',
                greaterThanOrEqual: 'في أو بعد',
                lessThan: 'قبل',
                lessThanOrEqual: 'في أو قبل',
                equal: 'يساوي',
                notEqual: 'لا يساوي',
                notBetween: 'ليس بين',
            },
            ruleName: {
                between: '{2} بين {0} و{1}',
                greaterThan: '{2} بعد {0}',
                greaterThanOrEqual: '{2} في أو بعد {0}',
                lessThan: '{2} قبل {0}',
                lessThanOrEqual: '{2} في أو قبل {0}',
                equal: '{2} في {0}',
                notEqual: '{2} ليس في {0}',
                notBetween: '{2} ليس بين {0} و{1}',
                legal: 'تاريخ قانوني',
            },
            errorMsg: {
                between: 'يجب أن تكون القيمة تاريخًا قانونيًا وبين {0} و{1}',
                greaterThan: 'يجب أن تكون القيمة تاريخًا قانونيًا وبعد {0}',
                greaterThanOrEqual: 'يجب أن تكون القيمة تاريخًا قانونيًا وفي أو بعد {0}',
                lessThan: 'يجب أن تكون القيمة تاريخًا قانونيًا وقبل {0}',
                lessThanOrEqual: 'يجب أن تكون القيمة تاريخًا قانونيًا وفي أو قبل {0}',
                equal: 'يجب أن تكون القيمة تاريخًا قانونيًا وفي {0}',
                notEqual: 'يجب أن تكون القيمة تاريخًا قانونيًا وليس في {0}',
                notBetween: 'يجب أن تكون القيمة تاريخًا قانونيًا وليس بين {0} و{1}',
                legal: 'يجب أن تكون القيمة تاريخًا قانونيًا',
            },
            title: 'تاريخ',
        },
        time: {
            title: 'وقت',
        },
        textLength: {
            errorMsg: {
                between: 'يجب أن يكون طول النص بين {0} و{1}',
                greaterThan: 'يجب أن يكون طول النص أكبر من {0}',
                greaterThanOrEqual: 'يجب أن يكون طول النص أكبر من أو يساوي {0}',
                lessThan: 'يجب أن يكون طول النص أقل من {0}',
                lessThanOrEqual: 'يجب أن يكون طول النص أقل من أو يساوي {0}',
                equal: 'يجب أن يكون طول النص يساوي {0}',
                notEqual: 'يجب ألا يكون طول النص يساوي {0}',
                notBetween: 'يجب ألا يكون طول النص بين {0} و{1}',
            },
            title: 'طول النص',
        },
        custom: {
            ruleName: 'الصيغة المخصصة هي {0}',
            title: 'صيغة مخصصة',
            error: 'محتويات هذه الخلية تنتهك قاعدة التحقق',
        },
        validFail: {
            value: 'يرجى إدخال قيمة',
            number: 'يرجى إدخال رقم أو صيغة',
            formula: 'يرجى إدخال صيغة',
            date: 'يرجى إدخال تاريخ أو صيغة',
            time: 'يرجى إدخال وقت أو صيغة',
            list: 'يرجى إدخال خيارات',
            listInvalid: 'يجب أن يكون مصدر القائمة قائمة محددة بفواصل أو مرجعًا لصف أو عمود واحد',
            checkboxEqual: 'أدخل قيمًا مختلفة لمحتويات الخلية المحددة وغير المحددة.',
            listIntersects: 'لا يمكن أن يتقاطع النطاق المحدد مع نطاق القواعد',
            primitive: 'غير مسموح بالصيغ لقيم المحدد وغير المحدد المخصصة.',
        },
        any: {
            title: 'أي قيمة',
            error: 'محتوى هذه الخلية ينتهك قاعدة التحقق',
        },
        list: {
            title: 'قائمة منسدلة',
            name: 'القيمة تحتوي على واحدة من النطاق',
            error: 'يجب أن يكون الإدخال ضمن النطاق المحدد',
        },
        listMultiple: {
            title: 'قائمة منسدلة - متعددة',
        },
        decimal: {
            title: 'رقم',
        },
        whole: {
            title: 'عدد صحيح',
        },
        checkbox: {
            title: 'خانة اختيار',
            error: 'محتويات هذه الخلية تنتهك قاعدة التحقق',
        },
        permission: {
            dialog: {
                setStyleErr: 'النطاق محمي، وليس لديك الإذن بتعيين الأنماط. لتعيين الأنماط، يُرجى التواصل مع المنشئ.',
            },
        },
    },
};

export default locale;
