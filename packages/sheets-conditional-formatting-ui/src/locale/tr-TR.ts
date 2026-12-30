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
    'sheets-conditional-formatting-ui': {
        title: 'Koşullu Biçimlendirme',
        menu: {
            manageConditionalFormatting: 'Koşullu biçimlendirmeyi yönet',
            createConditionalFormatting: 'Koşullu biçimlendirme oluştur',
            clearRangeRules: 'Seçili aralıktaki kuralları temizle',
            clearWorkSheetRules: 'Tüm sayfadaki kuralları temizle',
        },
        form: {
            lessThan: 'Değer {0} değerinden küçük olmalıdır',
            lessThanOrEqual: 'Değer {0} değerinden küçük veya eşit olmalıdır',
            greaterThan: 'Değer {0} değerinden büyük olmalıdır',
            greaterThanOrEqual: 'Değer {0} değerinden büyük veya eşit olmalıdır',
        },
        iconSet: {
            direction: 'Yön',
            shape: 'Şekil',
            rank: 'Derece',
            rule: 'Kural',
            icon: 'Simge',
            type: 'Tür',
            value: 'Değer',
            reverseIconOrder: 'Simge Sırasını Tersine Çevir',
            and: 'Ve',
            when: 'Olduğunda',
            onlyShowIcon: 'Yalnızca Simge Göster',
            noCellIcon: 'Hücre Simgesi Yok',
        },
        symbol: {
            greaterThan: '>',
            greaterThanOrEqual: '>=',
            lessThan: '<',
            lessThanOrEqual: '<=',
        },
        panel: {
            stopIfTrue: 'Doğruysa Durdur',
            createRule: 'Kural Oluştur',
            clear: 'Tüm Kuralları Temizle',
            range: 'Uygulanacak Aralık',
            styleType: 'Stil Türü',
            submit: 'Uygula',
            cancel: 'İptal',
            rankAndAverage: 'Üst/Alt/Ortalama',
            styleRule: 'Stil Kuralı',
            isNotBottom: 'Üst',
            isBottom: 'Alt',
            greaterThanAverage: 'Ortalamanın üstünde',
            lessThanAverage: 'Ortalamanın altında',
            medianValue: 'Ortanca Değer',
            fillType: 'Dolgu Türü',
            pureColor: 'Düz Renk',
            gradient: 'Gradyan',
            colorSet: 'Renk Kümesi',
            positive: 'Pozitif',
            native: 'Negatif',
            workSheet: 'Tüm sayfa',
            selectedRange: 'Seçili aralık',
            managerRuleSelect: '{0} Kurallarını Yönet',
            onlyShowDataBar: 'Yalnızca Veri Çubuklarını Göster',
        },
        preview: {
            describe: {
                beginsWith: '{0} ile başlar',
                endsWith: '{0} ile biter',
                containsText: 'Metin {0} içerir',
                notContainsText: 'Metin {0} içermez',
                equal: '{0} değerine eşit',
                notEqual: '{0} değerine eşit değil',
                containsBlanks: 'Boşluk içerir',
                notContainsBlanks: 'Boşluk içermez',
                containsErrors: 'Hata içerir',
                notContainsErrors: 'Hata içermez',
                greaterThan: '{0} değerinden büyük',
                greaterThanOrEqual: '{0} değerinden büyük veya eşit',
                lessThan: '{0} değerinden küçük',
                lessThanOrEqual: '{0} değerinden küçük veya eşit',
                notBetween: '{0} ile {1} arasında değil',
                between: '{0} ile {1} arasında',
                yesterday: 'Dün',
                tomorrow: 'Yarın',
                last7Days: 'Son 7 Gün',
                thisMonth: 'Bu Ay',
                lastMonth: 'Geçen Ay',
                nextMonth: 'Gelecek Ay',
                thisWeek: 'Bu Hafta',
                lastWeek: 'Geçen Hafta',
                nextWeek: 'Gelecek Hafta',
                today: 'Bugün',
                topN: 'En Üst {0}',
                bottomN: 'En Alt {0}',
                topNPercent: 'En Üst %{0}',
                bottomNPercent: 'En Alt %{0}',
            },
        },
        operator: {
            beginsWith: 'İle başlar',
            endsWith: 'İle biter',
            containsText: 'Metin içerir',
            notContainsText: 'Metin içermez',
            equal: 'Eşittir',
            notEqual: 'Eşit değildir',
            containsBlanks: 'Boşluk içerir',
            notContainsBlanks: 'Boşluk içermez',
            containsErrors: 'Hata içerir',
            notContainsErrors: 'Hata içermez',
            greaterThan: 'Büyüktür',
            greaterThanOrEqual: 'Büyük veya eşittir',
            lessThan: 'Küçüktür',
            lessThanOrEqual: 'Küçük veya eşittir',
            notBetween: 'Arasında değil',
            between: 'Arasında',
            yesterday: 'Dün',
            tomorrow: 'Yarın',
            last7Days: 'Son 7 Gün',
            thisMonth: 'Bu Ay',
            lastMonth: 'Geçen Ay',
            nextMonth: 'Gelecek Ay',
            thisWeek: 'Bu Hafta',
            lastWeek: 'Geçen Hafta',
            nextWeek: 'Gelecek Hafta',
            today: 'Bugün',
        },
        ruleType: {
            highlightCell: 'Hücreyi vurgula',
            dataBar: 'Veri çubuğu',
            colorScale: 'Renk ölçeği',
            formula: 'Özel formül',
            iconSet: 'Simge kümesi',
        },
        subRuleType: {
            uniqueValues: 'Benzersiz değerler',
            duplicateValues: 'Yinelenen değerler',
            text: 'Metin',
            timePeriod: 'Zaman aralığı',
            number: 'Sayı',
            average: 'Ortalama',
        },
        valueType: {
            num: 'Sayı',
            min: 'En küçük',
            max: 'En büyük',
            percent: 'Yüzde',
            percentile: 'Yüzdebirlik',
            formula: 'Formül',
            none: 'Yok',
        },
        errorMessage: {
            notBlank: 'Koşul boş olamaz',
            formulaError: 'Hatalı formül',
            rangeError: 'Geçersiz seçim',
        },
    },
};

export default locale;
