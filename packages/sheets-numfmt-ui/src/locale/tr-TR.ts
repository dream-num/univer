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
    'sheets-numfmt-ui': {
        title: 'Sayı Biçimi',
        numfmtType: 'Biçim türleri',
        cancel: 'İptal',
        confirm: 'Onayla',
        general: 'Genel',
        accounting: 'Finansal',
        text: 'Metin',
        number: 'Sayı',
        percent: 'Yüzde',
        scientific: 'Bilimsel',
        currency: 'Para Birimi',
        date: 'Tarih',
        time: 'Saat',
        thousandthPercentile: 'Binlik ayırıcı',
        dateTime: 'Tarih ve saat',
        decimalLength: 'Ondalık basamak sayısı',
        currencyType: 'Para birimi simgesi',
        moreFmt: 'Biçimler',
        financialValue: 'Finansal değer',
        roundingCurrency: 'Para birimini yukarı yuvarla',
        timeDuration: 'Süre',
        currencyDes: 'Para birimi biçimi genel para birimi değerlerini göstermek için kullanılır. Finansal biçim bir sütundaki değerleri ondalık ayırıcılara göre hizalar.',
        accountingDes: 'Finansal sayı biçimi bir sütundaki değerleri para birimi simgelerine ve ondalık ayırıcılara göre hizalar.',
        dateType: 'Tarih Türü',
        dateDes: 'Tarih biçimi, tarih ve saat seri değerlerini tarih değeri olarak gösterir.',
        negType: 'Negatif sayı türü',
        generalDes: 'Genel biçim herhangi bir özel sayı biçimi içermez.',
        thousandthPercentileDes: 'Sayıları binlik ayırıcı ile gösterir.',
        addDecimal: 'Ondalık basamak sayısını artır',
        subtractDecimal: 'Ondalık basamak sayısını azalt',
        customFormat: 'Özel biçim',
        customFormatDes: 'Mevcut biçimlere göre özel sayı biçimleri oluşturun.',
        info: {
            error: 'Hata',
            forceStringInfo: 'Metin olarak saklanan sayı',
            convertToNumber: 'Sayıya Dönüştür',
        },
    },
};

export default locale;
