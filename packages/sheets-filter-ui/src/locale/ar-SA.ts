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
            'smart-toggle-filter-tooltip': 'تبديل التصفية',
            'clear-filter-criteria': 'مسح شروط التصفية',
            're-calc-filter-conditions': 'إعادة حساب شروط التصفية',
        },
        shortcut: {
            'smart-toggle-filter': 'تبديل التصفية',
        },
        permission: {
            filterErr: 'النطاق محمي، وليس لديك إذن بالتصفية. للتصفية، يرجى التواصل مع المنشئ.',
        },
        panel: {
            'clear-filter': 'مسح التصفية',
            cancel: 'إلغاء',
            confirm: 'تأكيد',
            mobile: {
                resize: 'تغيير حجم لوحة التصفية',
                back: 'رجوع',
                column: 'العمود {0}',
                'previous-column': 'العمود السابق',
                'next-column': 'العمود التالي',
            },
            'by-values': 'حسب القيم',
            'by-colors': 'حسب الألوان',
            'filter-by-cell-fill-color': 'تصفية حسب لون تعبئة الخلية',
            'filter-by-cell-text-color': 'تصفية حسب لون نص الخلية',
            'filter-by-color-none': 'يحتوي العمود على لون واحد فقط',
            'by-conditions': 'حسب الشروط',
            'filter-only': 'تصفية فقط',
            'search-placeholder': 'استخدم المسافة لفصل الكلمات المفتاحية',
            'select-all': 'تحديد الكل',
            'clear-selection': 'إلغاء التحديد',
            'selection-count': 'تم تحديد {0} من {1}',
            'date-hour': 'الساعة {0}',
            'date-minute': 'الدقيقة {0}',
            'date-second': 'الثانية {0}',
            'unsupported-calendar': 'يُحتفظ بشرط هذا التقويم ولكن لا يمكن تعديله. امسح الفلتر للاختيار مجددًا.',
            'search-replace-description': 'يغيّر الاستبدال جميع اختيارات هذا العمود. تحافظ الإضافة على الاختيارات الأخرى.',
            'replace-search-selection': 'استبدال بالنتائج المحددة',
            'append-search-selection': 'إضافة النتائج المحددة',
            'input-values-placeholder': 'إدخال القيم',
            and: 'و',
            or: 'أو',
            empty: '(فارغ)',
            '?': 'استخدم "؟" لتمثيل حرف واحد.',
            '*': 'استخدم "*" لتمثيل عدة أحرف.',
        },
        conditions: {
            none: 'لا شيء',
            empty: 'فارغ',
            'not-empty': 'غير فارغ',
            'text-contains': 'النص يحتوي على',
            'does-not-contain': 'النص لا يحتوي على',
            'starts-with': 'النص يبدأ بـ',
            'ends-with': 'النص ينتهي بـ',
            equals: 'النص يساوي',
            'greater-than': 'أكبر من',
            'greater-than-or-equal': 'أكبر من أو يساوي',
            'less-than': 'أقل من',
            'less-than-or-equal': 'أقل من أو يساوي',
            equal: 'يساوي',
            'not-equal': 'لا يساوي',
            between: 'بين',
            'not-between': 'ليس بين',
            custom: 'مخصص',
        },
        date: {
            1: 'يناير',
            2: 'فبراير',
            3: 'مارس',
            4: 'أبريل',
            5: 'مايو',
            6: 'يونيو',
            7: 'يوليو',
            8: 'أغسطس',
            9: 'سبتمبر',
            10: 'أكتوبر',
            11: 'نوفمبر',
            12: 'ديسمبر',
        },
        sync: {
            title: 'التصفية مرئية للجميع',
            statusTips: {
                on: 'عند التفعيل، سيرى جميع المتعاونين نتائج التصفية',
                off: 'عند الإيقاف، سترى نتائج التصفية أنت فقط',
            },
            switchTips: {
                on: '"التصفية مرئية للجميع" مفعّلة، سيرى جميع المتعاونين نتائج التصفية',
                off: '"التصفية مرئية للجميع" غير مفعّلة، سترى نتائج التصفية أنت فقط',
            },
        },
    },
};

export default locale;
