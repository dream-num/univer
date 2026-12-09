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
        defaultStyleNumber: 'النمط الافتراضي {0}',
        customStyleNumber: 'النمط المخصص {0}',
        removeCustomStyle: 'حذف النمط المخصص {0}',
        calculatedColumn: 'عمود محسوب',
        columnFormula: 'الصيغة',
        columnFormulaHint: 'يستبدل فورًا {0} خلية بيانات دون الرأس والإجمالي. إيقاف التعبئة يحافظ على الخلايا الحالية. يمكن التراجع.',
        applyColumnFormula: 'تطبيق على العمود بالكامل',
        stopColumnFormula: 'إيقاف التعبئة التلقائية',
        columnFormulaApplied: 'تم تطبيق إعداد العمود',
        settings: 'إعدادات الجدول',
        showFilterButtons: 'إظهار أزرار التصفية',
        columnFilterButtons: 'أزرار تصفية الأعمدة',
        filterButtonsHint: 'يؤدي إخفاء الأزرار إلى الاحتفاظ بمعايير التصفية الحالية.',
        settingsError: 'تعذر الحفظ. ربما تغير الجدول. أعد فتح الإعدادات وحاول مجددًا.',
        title: 'جدول',
        selectRange: 'حدد نطاق الجدول',
        rename: 'إعادة تسمية الجدول',
        renamePlaceholder: 'أدخل اسم الجدول',
        updateRange: 'تحديث نطاق الجدول',
        tableRangeWithMergeError: 'لا يمكن أن يتداخل نطاق الجدول مع الخلايا المدمجة',
        tableRangeWithOtherTableError: 'لا يمكن أن يتداخل نطاق الجدول مع جداول أخرى',
        tableRangeSingleRowError: 'لا يمكن أن يكون نطاق الجدول صفًا واحدًا',
        updateError: 'لا يمكن تعيين نطاق الجدول إلى منطقة لا تتداخل مع النطاق الأصلي ولا تقع في نفس الصف',
        tableStyle: 'نمط الجدول',
        defaultStyle: 'النمط الافتراضي',
        customStyle: 'نمط مخصص',
        customTooMore: 'عدد السمات المخصصة يتجاوز الحد الأقصى، يُرجى حذف بعض السمات غير الضرورية وإضافتها مرة أخرى',
        setTheme: 'تعيين سمة الجدول',
        removeTable: 'إزالة الجدول',
        cancel: 'إلغاء',
        confirm: 'تأكيد',
        header: 'رأس',
        footer: 'تذييل',
        firstLine: 'السطر الأول',
        secondLine: 'السطر الثاني',
        tableNameError: 'لا يمكن أن يحتوي اسم الجدول على مسافات، ولا يمكن أن يبدأ برقم، ولا يمكن أن يكون مطابقًا لاسم جدول موجود',
        columnMenu: {
            'insert-left': 'إدراج عمود جدول إلى اليسار',
            'insert-right': 'إدراج عمود جدول إلى اليمين',
            delete: 'حذف عمود الجدول',
        },

        sort: {
            'sort-asc': 'تصاعدي',
            'sort-desc': 'تنازلي',
        },

        insert: {
            main: 'إدراج جدول',
            row: 'إدراج صف جدول',
            col: 'إدراج عمود جدول',
        },

        remove: {
            main: 'إزالة الجدول',
            row: 'إزالة صف الجدول',
            col: 'إزالة عمود الجدول',
        },
        condition: {
            string: 'نص',
            number: 'رقم',
            date: 'تاريخ',

            empty: '(فارغ)',
        },
        string: {
            compare: {
                equal: 'يساوي',
                notEqual: 'لا يساوي',
                contains: 'يحتوي على',
                notContains: 'لا يحتوي على',
                startsWith: 'يبدأ بـ',
                endsWith: 'ينتهي بـ',
            },
        },
        number: {
            compare: {
                equal: 'يساوي',
                notEqual: 'لا يساوي',
                greaterThan: 'أكبر من',
                greaterThanOrEqual: 'أكبر من أو يساوي',
                lessThan: 'أقل من',
                lessThanOrEqual: 'أقل من أو يساوي',
                between: 'بين',
                notBetween: 'ليست بين',
                above: 'أعلى',
                below: 'أدنى',
                topN: 'أعلى {0}',
            },
        },
        date: {
            compare: {
                equal: 'يساوي',
                notEqual: 'لا يساوي',
                after: 'بعد',
                afterOrEqual: 'بعد أو يساوي',
                before: 'قبل',
                beforeOrEqual: 'قبل أو يساوي',
                between: 'بين',
                notBetween: 'ليست بين',
                today: 'اليوم',
                yesterday: 'أمس',
                tomorrow: 'غدًا',
                thisWeek: 'هذا الأسبوع',
                lastWeek: 'الأسبوع الماضي',
                nextWeek: 'الأسبوع القادم',
                thisMonth: 'هذا الشهر',
                lastMonth: 'الشهر الماضي',
                nextMonth: 'الشهر القادم',
                thisQuarter: 'هذا الربع',
                lastQuarter: 'الربع الماضي',
                nextQuarter: 'الربع القادم',
                thisYear: 'هذه السنة',
                nextYear: 'السنة القادمة',
                lastYear: 'السنة الماضية',
                quarter: 'حسب الربع',
                month: 'حسب الشهر',
                q1: 'الربع الأول',
                q2: 'الربع الثاني',
                q3: 'الربع الثالث',
                q4: 'الربع الرابع',
                m1: 'يناير',
                m2: 'فبراير',
                m3: 'مارس',
                m4: 'أبريل',
                m5: 'مايو',
                m6: 'يونيو',
                m7: 'يوليو',
                m8: 'أغسطس',
                m9: 'سبتمبر',
                m10: 'أكتوبر',
                m11: 'نوفمبر',
                m12: 'ديسمبر',
            },
        },
        filter: {
            'date-hour': 'الساعة {0}',
            'date-minute': 'الدقيقة {0}',
            'date-second': 'الثانية {0}',
            'unsupported-calendar': 'يُحتفظ بشرط هذا التقويم ولكن لا يمكن تعديله. امسح الفلتر للاختيار مجددًا.',
            'search-replace-description': 'يغيّر الاستبدال جميع اختيارات هذا العمود. تحافظ الإضافة على الاختيارات الأخرى.',
            'replace-search-selection': 'استبدال بالنتائج المحددة',
            'append-search-selection': 'إضافة النتائج المحددة',
            'clear-selection': 'إلغاء التحديد',
            'reselect-date-groups': 'إعادة التحديد حسب مجموعات التاريخ',
            'reselect-date-groups-description': 'يستبدل التأكيد قاعدة الاستبعاد بالكامل. يحتفظ الإلغاء بالقاعدة الأصلية.',
            title: 'تصفية',
            'by-values': 'حسب القيم',
            'by-colors': 'حسب الألوان',
            'by-conditions': 'حسب الشروط',
            back: 'رجوع',
            resize: 'تغيير الحجم',
            'filter-by-cell-fill-color': 'لون تعبئة الخلية',
            'filter-by-cell-text-color': 'لون نص الخلية',
            'filter-by-color-none': 'يحتوي هذا العمود على لون واحد فقط',
            'clear-filter': 'مسح التصفية',
            cancel: 'إلغاء',
            confirm: 'تأكيد',
            'search-values': 'البحث عن قيم التصفية',
            'search-placeholder': 'استخدم المسافة لفصل الكلمات المفتاحية',
            'input-values-placeholder': 'إدخال القيم',
            'select-all': 'تحديد الكل',
        },
    },
};

export default locale;
