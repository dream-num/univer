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
    'action-recorder': {
        panel: {
            recording: 'جارٍ التسجيل...',
            startRecording: 'بدء التسجيل',
            cancel: 'إلغاء',
            close: 'إغلاق',
            save: 'حفظ',
            start: 'بدء',
            startWithId: 'بدء (N)',
        },
        menu: {
            title: 'تسجيل الإجراءات',
            record: 'تسجيل الإجراءات...',
            'replay-local': 'إعادة تشغيل السجل المحلي...',
            'replay-local-name': 'إعادة تشغيل السجل المحلي حسب الوحدة الفرعية...',
            'replay-local-active': 'إعادة تشغيل السجل المحلي حسب الوحدة الفرعية الحالية...',
        },
    },
};

export default locale;
