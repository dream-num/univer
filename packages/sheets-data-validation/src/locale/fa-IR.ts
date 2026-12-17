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
            between: 'بین',
            greaterThan: 'بزرگتر از',
            greaterThanOrEqual: 'بزرگتر از یا برابر با',
            lessThan: 'کوچکتر از',
            lessThanOrEqual: 'کوچکتر از یا برابر با',
            equal: 'برابر با',
            notEqual: 'نابرابر با',
            notBetween: 'بین نیست',
        },
        ruleName: {
            between: '{2} بین {0} و {1} است',
            greaterThan: '{2} بزرگتر از {0} است',
            greaterThanOrEqual: '{2} بزرگتر از یا برابر با {0} است',
            lessThan: '{2} کوچکتر از {0} است',
            lessThanOrEqual: '{2} کوچکتر از یا برابر با {0} است',
            equal: '{2} برابر است با {0}',
            notEqual: '{2} برابر نیست با {0}',
            notBetween: '{2} بین {0} و {1} نیست',
            legal: 'یک {0} معتبر است',
        },
        errorMsg: {
            between: 'مقدار باید بین {0} و {1} باشد',
            greaterThan: 'مقدار باید بزرگتر از {0} باشد',
            greaterThanOrEqual: 'مقدار باید بزرگتر از یا برابر با {0} باشد',
            lessThan: 'مقدار باید کوچکتر از {0} باشد',
            lessThanOrEqual: 'مقدار باید کوچکتر از یا برابر با {0} باشد',
            equal: 'مقدار باید برابر با {0} باشد',
            notEqual: 'مقدار باید برابر نیست با {0}',
            notBetween: 'مقدار باید بین {0} و {1} نباشد',
            legal: 'مقدار باید یک {0} معتبر باشد',
        },
        date: {
            operators: {
                between: 'بین',
                greaterThan: 'بعد از',
                greaterThanOrEqual: 'روی یا بعد از',
                lessThan: 'قبل از',
                lessThanOrEqual: 'روی یا قبل از',
                equal: 'برابر است با',
                notEqual: 'برابر نیست با',
                notBetween: 'بین ... و ... نیست',
            },
            ruleName: {
                between: '{2} بین {0} و {1} است',
                greaterThan: '{2} بعد از {0} است',
                greaterThanOrEqual: '{2} روی یا بعد از {0} است',
                lessThan: '{2} قبل از {0} است',
                lessThanOrEqual: '{2} روی یا قبل از {0} است',
                equal: '{2} برابر است با {0}',
                notEqual: '{2} برابر نیست با {0}',
                notBetween: '{2} بین {0} و {1} نیست',
                legal: 'یک تاریخ معتبر است',
            },
            errorMsg: {
                between: 'مقدار باید یک تاریخ معتبر و بین {0} و {1} باشد',
                greaterThan: 'مقدار باید یک تاریخ معتبر و بعد از {0} باشد',
                greaterThanOrEqual: 'مقدار باید یک تاریخ معتبر و روی یا بعد از {0} باشد',
                lessThan: 'مقدار باید یک تاریخ معتبر و قبل از {0} باشد',
                lessThanOrEqual: 'مقدار باید یک تاریخ معتبر و روی یا قبل از {0} باشد',
                equal: 'مقدار باید یک تاریخ معتبر و {0} باشد',
                notEqual: 'مقدار باید یک تاریخ معتبر و نه {0} باشد',
                notBetween: 'مقدار باید یک تاریخ معتبر و بین {0} و {1} نباشد',
                legal: 'مقدار باید یک تاریخ معتبر باشد',
            },
            title: 'تاریخ',
        },
        time: {
            title: 'زمان',
        },
        textLength: {
            errorMsg: {
                between: 'طول متن باید بین {0} و {1} باشد',
                greaterThan: 'طول متن باید بزرگتر از {0} باشد',
                greaterThanOrEqual: 'طول متن باید بزرگتر از یا برابر با {0} باشد',
                lessThan: 'طول متن باید کوچکتر از {0} باشد',
                lessThanOrEqual: 'طول متن باید کوچکتر از یا برابر با {0} باشد',
                equal: 'طول متن باید {0} باشد',
                notEqual: 'طول متن باید {0} نباشد',
                notBetween: 'طول متن باید بین {0} و {1} نباشد',
            },
            title: 'طول متن',
        },
        custom: {
            ruleName: 'فرمول سفارشی {0}',
            title: 'فرمول سفارشی',
            error: 'محتوای این سلول با قانون اعتبارسنجی آن نقض می‌شود',
        },
        validFail: {
            value: 'لطفا یک مقدار وارد کنید',
            number: 'لطفا عدد یا فرمول را وارد کنید',
            formula: 'لطفا فرمول را وارد کنید',
            date: 'لطفا تاریخ یا فرمول را وارد کنید',
            time: 'لطفا زمان یا فرمول را وارد کنید',
            list: 'لطفا گزینه‌ها را وارد کنید',
            listInvalid: 'منبع لیست باید یک لیست جدا شده یا یک مرجع به یک سطر یا ستون منفرد باشد',
            checkboxEqual: 'برای محتوای سلول‌های علامت‌دار و علامت‌گذاری نشده، مقادیر متفاوتی وارد کنید.',
            listIntersects: 'محدوده انتخاب شده نمی‌تواند با دامنه قوانین تداخل داشته باشد',
            primitive: 'فرمول‌ها برای مقادیر سفارشی علامت‌دار و علامت‌گذاری نشده مجاز نیستند.',
        },
        any: {
            title: 'هر مقدار',
            error: 'محتوای این سلول نقض قانون اعتبارسنجی است',
        },
        list: {
            title: 'لیست کشویی',
            name: 'مقدار شامل یکی از محدوده است',
            error: 'ورود باید در محدوده مشخص شده قرار گیرد',
        },
        listMultiple: {
            title: 'لیست کشویی چندگانه',
        },
        decimal: {
            title: 'عدد',
        },
        whole: {
            title: 'عدد صحیح',
        },
        checkbox: {
            title: 'کادر انتخاب',
            error: 'محتوای این سلول با قانون اعتبارسنجی آن نقض می‌شود',
        },
        permission: {
            dialog: {
                setStyleErr: 'محدوده محافظت شده است و شما مجوز تنظیم سبک‌ها را ندارید. برای تنظیم سبک‌ها، لطفا با سازنده تماس بگیرید.',
            },
        },
    },
};

export default locale;
