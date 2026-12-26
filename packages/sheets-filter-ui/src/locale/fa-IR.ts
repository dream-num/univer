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
            'smart-toggle-filter-tooltip': 'تغییر حالت فیلتر',
            'clear-filter-criteria': 'پاک کردن شرایط فیلتر',
            're-calc-filter-conditions': 'بازمحاسبه شرایط فیلتر',
        },
        shortcut: {
            'smart-toggle-filter': 'تغییر حالت فیلتر',
        },
        permission: {
            filterErr: 'محدوده محافظت شده است و شما اجازه فیلتر کردن را ندارید. برای فیلتر کردن، لطفاً با سازنده تماس بگیرید.',
        },
        panel: {
            'clear-filter': 'پاک کردن فیلتر',
            cancel: 'انصراف',
            confirm: 'تایید',
            mobile: {
                resize: 'تغییر اندازه پنل فیلتر',
                back: 'بازگشت',
                column: 'ستون {0}',
                'previous-column': 'ستون قبلی',
                'next-column': 'ستون بعدی',
            },
            'by-values': 'بر اساس مقادیر',
            'by-colors': 'بر اساس رنگ‌ها',
            'filter-by-cell-fill-color': 'فیلتر بر اساس رنگ پر کردن سلول',
            'filter-by-cell-text-color': 'فیلتر بر اساس رنگ متن سلول',
            'filter-by-color-none': 'این ستون فقط شامل یک رنگ است',
            'by-conditions': 'بر اساس شرایط',
            'filter-only': 'فقط فیلتر',
            'search-placeholder': 'برای جداسازی کلیدواژه‌ها از فاصله استفاده کنید',
            'select-all': 'انتخاب همه',
            'clear-selection': 'لغو انتخاب',
            'selection-count': '{0} از {1} انتخاب شده',
            'date-hour': 'ساعت {0}',
            'date-minute': 'دقیقه {0}',
            'date-second': 'ثانیه {0}',
            'unsupported-calendar': 'شرط این تقویم حفظ می‌شود اما قابل ویرایش نیست. برای انتخاب دوباره، فیلتر را پاک کنید.',
            'search-replace-description': 'جایگزینی همه انتخاب‌های این ستون را تغییر می‌دهد. افزودن انتخاب‌های دیگر را حفظ می‌کند.',
            'replace-search-selection': 'جایگزینی با نتایج انتخاب‌شده',
            'append-search-selection': 'افزودن نتایج انتخاب‌شده',
            'input-values-placeholder': 'ورود مقادیر',
            and: 'و',
            or: 'یا',
            empty: '(خالی)',
            '?': 'برای نمایش یک کاراکتر از “?” استفاده کنید.',
            '*': 'برای نمایش چندین کاراکتر از “*” استفاده کنید.',
        },
        conditions: {
            none: 'هیچ کدام',
            empty: 'خالی است',
            'not-empty': 'خالی نیست',
            'text-contains': 'شامل متن است',
            'does-not-contain': 'شامل متن نیست',
            'starts-with': 'با متن شروع می‌شود',
            'ends-with': 'با متن پایان می‌یابد',
            equals: 'برابر است با',
            'greater-than': 'بزرگتر از',
            'greater-than-or-equal': 'بزرگتر از یا برابر با',
            'less-than': 'کوچکتر از',
            'less-than-or-equal': 'کوچکتر از یا برابر با',
            equal: 'برابر است با',
            'not-equal': 'برابر نیست با',
            between: 'بین',
            'not-between': 'بین نیست',
            custom: 'سفارشی',
        },
        date: {
            1: 'ژانویه',
            2: 'فوریه',
            3: 'مارس',
            4: 'آوریل',
            5: 'مه',
            6: 'ژوئن',
            7: 'جولای',
            8: 'آگوست',
            9: 'سپتامبر',
            10: 'اکتبر',
            11: 'نوامبر',
            12: 'دسامبر',
        },
        sync: {
            title: 'فیلتر برای همه قابل مشاهده است',
            statusTips: {
                on: 'پس از روشن شدن، همه همکاران نتایج فیلتر را مشاهده خواهند کرد',
                off: 'پس از خاموش شدن، فقط شما نتایج فیلتر را مشاهده خواهید کرد',
            },
            switchTips: {
                on: 'گزینه "فیلتر برای همه قابل مشاهده است" روشن است، همه همکاران نتایج فیلتر را مشاهده خواهند کرد',
                off: 'گزینه "فیلتر برای همه قابل مشاهده است" خاموش است، فقط شما نتایج فیلتر را مشاهده خواهید کرد',
            },
        },
    },
};

export default locale;
