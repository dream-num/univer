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
            between: 'Arasında',
            greaterThan: 'Büyüktür',
            greaterThanOrEqual: 'Büyük veya eşittir',
            lessThan: 'Küçüktür',
            lessThanOrEqual: 'Küçük veya eşittir',
            equal: 'Eşittir',
            notEqual: 'Eşit değildir',
            notBetween: 'Arasında değil',
        },
        ruleName: {
            between: '{2}, {0} ile {1} arasında',
            greaterThan: '{2}, {0} değerinden büyük',
            greaterThanOrEqual: '{2}, {0} değerinden büyük veya eşit',
            lessThan: '{2}, {0} değerinden küçük',
            lessThanOrEqual: '{2}, {0} değerinden küçük veya eşit',
            equal: '{2}, {0} değerine eşit',
            notEqual: '{2}, {0} değerine eşit değil',
            notBetween: '{2}, {0} ile {1} arasında değil',
            legal: 'Geçerli bir {0}',
        },
        errorMsg: {
            between: 'Değer {0} ile {1} arasında olmalıdır',
            greaterThan: 'Değer {0} değerinden büyük olmalıdır',
            greaterThanOrEqual: 'Değer {0} değerinden büyük veya eşit olmalıdır',
            lessThan: 'Değer {0} değerinden küçük olmalıdır',
            lessThanOrEqual: 'Değer {0} değerinden küçük veya eşit olmalıdır',
            equal: 'Değer {0} değerine eşit olmalıdır',
            notEqual: 'Değer {0} değerine eşit olmamalıdır',
            notBetween: 'Değer {0} ile {1} arasında olmamalıdır',
            legal: 'Değer geçerli bir {0} olmalıdır',
        },
        date: {
            operators: {
                between: 'Arasında',
                greaterThan: 'Sonra',
                greaterThanOrEqual: 'Bu tarihte veya sonra',
                lessThan: 'Önce',
                lessThanOrEqual: 'Bu tarihte veya önce',
                equal: 'Eşittir',
                notEqual: 'Eşit değildir',
                notBetween: 'Arasında değil',
            },
            ruleName: {
                between: '{2}, {0} ile {1} arasında',
                greaterThan: '{2}, {0} tarihinden sonra',
                greaterThanOrEqual: '{2}, {0} tarihinde veya sonrasında',
                lessThan: '{2}, {0} tarihinden önce',
                lessThanOrEqual: '{2}, {0} tarihinde veya öncesinde',
                equal: '{2}, {0} tarihine eşit',
                notEqual: '{2}, {0} tarihine eşit değil',
                notBetween: '{2}, {0} ile {1} arasında değil',
                legal: 'geçerli bir tarih',
            },
            errorMsg: {
                between: 'Değer geçerli bir tarih olmalı ve {0} ile {1} arasında olmalıdır',
                greaterThan: 'Değer geçerli bir tarih olmalı ve {0} tarihinden sonra olmalıdır',
                greaterThanOrEqual: 'Değer geçerli bir tarih olmalı ve {0} tarihinde veya sonrasında olmalıdır',
                lessThan: 'Değer geçerli bir tarih olmalı ve {0} tarihinden önce olmalıdır',
                lessThanOrEqual: 'Değer geçerli bir tarih olmalı ve {0} tarihinde veya öncesinde olmalıdır',
                equal: 'Değer geçerli bir tarih ve {0} olmalıdır',
                notEqual: 'Değer geçerli bir tarih olmalı ve {0} olmamalıdır',
                notBetween: 'Değer geçerli bir tarih olmalı ve {0} ile {1} arasında olmamalıdır',
                legal: 'Değer geçerli bir tarih olmalıdır',
            },
            title: 'Tarih',
        },
        time: {
            title: 'Saat',
        },
        textLength: {
            errorMsg: {
                between: 'Metin uzunluğu {0} ile {1} arasında olmalıdır',
                greaterThan: 'Metin uzunluğu {0} değerinden büyük olmalıdır',
                greaterThanOrEqual: 'Metin uzunluğu {0} değerinden büyük veya eşit olmalıdır',
                lessThan: 'Metin uzunluğu {0} değerinden küçük olmalıdır',
                lessThanOrEqual: 'Metin uzunluğu {0} değerinden küçük veya eşit olmalıdır',
                equal: 'Metin uzunluğu {0} olmalıdır',
                notEqual: 'Metin uzunluğu {0} olmamalıdır',
                notBetween: 'Metin uzunluğu {0} ile {1} arasında olmamalıdır',
            },
            title: 'Metin uzunluğu',
        },
        custom: {
            ruleName: 'Özel formül: {0}',
            title: 'Özel formül',
            error: 'Bu hücrenin içeriği doğrulama kuralını ihlal ediyor',
        },
        validFail: {
            value: 'Lütfen bir değer girin',
            number: 'Lütfen sayı veya formül girin',
            formula: 'Lütfen formül girin',
            date: 'Lütfen tarih veya formül girin',
            time: 'Lütfen saat veya formül girin',
            list: 'Lütfen seçenekleri girin',
            listInvalid: 'Liste kaynağı ayrılmış bir liste veya tek bir satır ya da sütuna başvuru olmalıdır',
            checkboxEqual: 'İşaretli ve işaretsiz hücre içerikleri için farklı değerler girin.',
            listIntersects: 'Seçili aralık kuralların kapsamıyla kesişemez',
            primitive: 'Özel işaretli ve işaretsiz değerler için formül kullanılamaz.',
        },
        any: {
            title: 'Herhangi bir değer',
            error: 'Bu hücrenin içeriği doğrulama kuralını ihlal ediyor',
        },
        list: {
            title: 'Açılan liste',
            name: 'Değer aralıktaki öğelerden birini içerir',
            error: 'Girdi belirtilen aralık içinde olmalıdır',
        },
        listMultiple: {
            title: 'Açılan liste - Çoklu',
        },
        decimal: {
            title: 'Sayı',
        },
        whole: {
            title: 'Tam sayı',
        },
        checkbox: {
            title: 'Onay kutusu',
            error: 'Bu hücrenin içeriği doğrulama kuralını ihlal ediyor',
        },
        permission: {
            dialog: {
                setStyleErr: 'Aralık korumalı olduğundan stil ayarlama izniniz yok. Stil ayarlamak için lütfen oluşturan kişiyle iletişime geçin.',
            },
        },
    },
};

export default locale;
