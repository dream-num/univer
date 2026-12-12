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
    'thread-comment-ui': {
        mobile: { back: 'بازگشت' },
        panel: {
            title: 'مدیریت نظرات',
            empty: 'هنوز نظری وجود ندارد',
            reset: 'بازنشانی فیلتر',
            addComment: 'افزودن نظر',
            solved: 'حل شده',
        },
        editor: {
            placeholder: 'پاسخ یا اضافه کردن دیگران با @',
            reply: 'نظر',
            cancelReply: 'لغو پاسخ به این نظر',
            cancel: 'انصراف',
            save: 'ذخیره',
            saveUnconfirmed: 'ذخیره شدن نظر تأیید نشد. پیش‌نویس شما اینجا باقی می‌ماند. تلاش مجدد خودکار نیست. پیش از تلاش دوباره، نظرات را بررسی کنید.',
        },
        item: {
            reply: 'پاسخ',
            showOriginal: 'نمایش نظر اصلی',
            backToReply: 'بازگشت به پاسخ',
            deletedComment: 'نظر حذف\u200Cشده',
            markResolved: 'علامت‌گذاری به‌عنوان حل‌شده',
            markUnresolved: 'علامت‌گذاری به‌عنوان حل‌نشده',
            edit: 'ویرایش',
            delete: 'حذف این نظر',
            more: 'بیشتر',
        },
        filter: {
            sheet: {
                all: 'همه برگه‌ها',
                current: 'برگه فعلی',
            },
            status: {
                all: 'همه نظرات',
                resolved: 'حل شده',
                unsolved: 'حل نشده',
                concernMe: 'موضوع مربوط به من',
            },
        },
    },
};

export default locale;
