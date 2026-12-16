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
            notifications: 'الإشعارات',
            clearInput: 'مسح الإدخال',
            closeBadge: 'إغلاق الشارة',
            close: 'إغلاق',
            menu: 'القائمة',
            previous: 'السابق',
            next: 'التالي',
            imageGallery: 'معرض الصور',
            image: 'الصورة {0} من {1}',
            zoomIn: 'تكبير',
            zoomOut: 'تصغير',
            resetZoom: 'إعادة ضبط التكبير',
            increment: 'زيادة',
            decrement: 'إنقاص',
        },
        Confirm: {
            cancel: 'إلغاء',
            confirm: 'موافق',
        },
        CascaderList: {
            empty: 'لا شيء',
        },
        Calendar: {
            year: 'سنة',
            weekDays: ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'],
            months: [
                'يناير',
                'فبراير',
                'مارس',
                'أبريل',
                'مايو',
                'يونيو',
                'يوليو',
                'أغسطس',
                'سبتمبر',
                'أكتوبر',
                'نوفمبر',
                'ديسمبر',
            ],
            ariaLabels: {
                previousMonth: 'الشهر السابق',
                nextMonth: 'الشهر التالي',
                selectYear: 'اختر السنة',
                selectMonth: 'اختر الشهر',
            },
        },
        ColorPicker: {
            hue: 'تدرّج اللون',
            opacity: 'العتامة',
            spectrum: 'طيف الألوان',
            more: 'المزيد من الألوان',
            cancel: 'إلغاء',
            confirm: 'موافق',
        },
        GradientColorPicker: {
            add: 'إضافة نقطة تدرج',
            linear: 'خطي',
            radial: 'شعاعي',
            angular: 'زاوي',
            diamond: 'ماسي',
            offset: 'إزاحة',
            angle: 'زاوية',
            delete: 'حذف',
            transparency: 'الشفافية',
        },
    },
};

export default locale;
