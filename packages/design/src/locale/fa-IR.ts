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
    design: {
        Accessibility: {
            notifications: 'اعلان‌ها',
            clearInput: 'پاک کردن ورودی',
            closeBadge: 'بستن نشان',
            close: 'بستن',
            menu: 'منو',
            previous: 'قبلی',
            next: 'بعدی',
            imageGallery: 'گالری تصاویر',
            image: 'تصویر {0} از {1}',
            zoomIn: 'بزرگ‌نمایی',
            zoomOut: 'کوچک‌نمایی',
            resetZoom: 'بازنشانی بزرگ‌نمایی',
            increment: 'افزایش',
            decrement: 'کاهش',
        },
        Confirm: {
            cancel: 'لغو',
            confirm: 'باشه',
        },
        CascaderList: {
            empty: 'هیچ کدام',
        },
        Calendar: {
            year: 'سال',
            weekDays: ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'],
            months: [
                'فروردین',
                'اردیبهشت',
                'خرداد',
                'تیر',
                'مرداد',
                'شهریور',
                'مهر',
                'آبان',
                'آذر',
                'دی',
                'بهمن',
                'اسفند',
            ],
            ariaLabels: {
                previousMonth: 'ماه قبل',
                nextMonth: 'ماه بعد',
                selectYear: 'انتخاب سال',
                selectMonth: 'انتخاب ماه',
            },
        },
        ColorPicker: {
            hue: 'فام',
            opacity: 'کدری',
            spectrum: 'طیف رنگ',
            more: 'رنگ‌های بیشتر',
            cancel: 'لغو',
            confirm: 'باشه',
        },
        GradientColorPicker: {
            add: 'افزودن نقطه گرادیان',
            linear: 'خطی',
            radial: 'شعاعی',
            angular: 'زاویه‌ای',
            diamond: 'الماسی',
            offset: 'افست',
            angle: 'زاویه',
            delete: 'حذف',
            transparency: 'شفافیت',
        },
    },
};

export default locale;
