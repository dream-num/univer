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
    'sheets-table-ui': {
        defaultStyleNumber: 'Varsayılan stil {0}',
        customStyleNumber: 'Özel stil {0}',
        removeCustomStyle: 'Özel stili sil {0}',
        calculatedColumn: 'Hesaplanmış sütun',
        columnFormula: 'Formül',
        columnFormulaHint: 'Uygula seçeneği bu sütundaki {0} veri hücresinin tamamını hemen değiştirir. Üst bilgi ve alt bilgi hariç tutulur. Durdur seçeneği mevcut hücreleri korur. Değişiklikler geri alınabilir.',
        applyColumnFormula: 'Tüm sütuna uygula',
        stopColumnFormula: 'Otomatik doldurmayı durdur',
        columnFormulaApplied: 'Sütun ayarı uygulandı',
        settings: 'Tablo ayarları',
        showFilterButtons: 'Filtre düğmelerini göster',
        columnFilterButtons: 'Sütun filtre düğmeleri',
        filterButtonsHint: 'Düğmeleri gizlemek mevcut filtre ölçütlerini korur.',
        settingsError: 'Kaydedilemedi. Tablo değişmiş olabilir. Ayarları yeniden açıp tekrar deneyin.',
        title: 'Tablo',
        selectRange: 'Tablo aralığını seç',
        rename: 'Tabloyu yeniden adlandır',
        renamePlaceholder: 'Tablo adını girin',
        updateRange: 'Tablo Aralığını Güncelle',
        tableRangeWithMergeError: 'Tablo aralığı birleştirilmiş hücrelerle çakışamaz',
        tableRangeWithOtherTableError: 'Tablo aralığı başka tablolarla çakışamaz',
        tableRangeSingleRowError: 'Tablo aralığı tek bir satır olamaz',
        updateError: 'Tablo aralığı, orijinal aralıkla çakışmayan ve aynı satırda bulunmayan bir alana ayarlanamaz',
        tableStyle: 'Tablo stili',
        defaultStyle: 'Varsayılan Stil',
        customStyle: 'Özel Stil',
        customTooMore: 'Özel tema sayısı en fazla sınırı aşıyor, lütfen gereksiz temaları silip tekrar ekleyin',
        setTheme: 'Tablo Temasını Ayarla',
        removeTable: 'Tabloyu Kaldır',
        cancel: 'İptal',
        confirm: 'Onayla',
        header: 'Üst Bilgi',
        footer: 'Alt Bilgi',
        firstLine: 'Birinci satır',
        secondLine: 'İkinci satır',
        tableNameError: 'Tablo adı boşluk içeremez, rakamla başlayamaz ve mevcut bir tablo adıyla aynı olamaz',
        columnMenu: {
            'insert-left': 'Sola 1 tablo sütunu ekle',
            'insert-right': 'Sağa 1 tablo sütunu ekle',
            delete: 'Tablo sütununu sil',
        },

        sort: {
            'sort-asc': 'Artan',
            'sort-desc': 'Azalan',
        },

        insert: {
            main: 'Tablo ekle',
            row: 'Tablo satırı ekle',
            col: 'Tablo sütunu ekle',
        },

        remove: {
            main: 'Tabloyu kaldır',
            row: 'Tablo satırını kaldır',
            col: 'Tablo sütununu kaldır',
        },
        condition: {
            string: 'Metin',
            number: 'Sayı',
            date: 'Tarih',

            empty: '(Boş)',
        },
        string: {
            compare: {
                equal: 'Eşittir',
                notEqual: 'Eşit değildir',
                contains: 'İçerir',
                notContains: 'İçermez',
                startsWith: 'İle başlar',
                endsWith: 'İle biter',
            },
        },
        number: {
            compare: {
                equal: 'Eşittir',
                notEqual: 'Eşit değildir',
                greaterThan: 'Büyüktür',
                greaterThanOrEqual: 'Büyük veya eşittir',
                lessThan: 'Küçüktür',
                lessThanOrEqual: 'Küçük veya eşittir',
                between: 'Arasında',
                notBetween: 'Arasında değil',
                above: 'Üstünde',
                below: 'Altında',
                topN: 'En üst {0}',
            },
        },
        date: {
            compare: {
                equal: 'Eşittir',
                notEqual: 'Eşit değildir',
                after: 'Sonra',
                afterOrEqual: 'Sonra veya eşittir',
                before: 'Önce',
                beforeOrEqual: 'Önce veya eşittir',
                between: 'Arasında',
                notBetween: 'Arasında değil',
                today: 'Bugün',
                yesterday: 'Dün',
                tomorrow: 'Yarın',
                thisWeek: 'Bu hafta',
                lastWeek: 'Geçen hafta',
                nextWeek: 'Gelecek hafta',
                thisMonth: 'Bu ay',
                lastMonth: 'Geçen ay',
                nextMonth: 'Gelecek ay',
                thisQuarter: 'Bu çeyrek',
                lastQuarter: 'Geçen çeyrek',
                nextQuarter: 'Gelecek çeyrek',
                thisYear: 'Bu yıl',
                nextYear: 'Gelecek yıl',
                lastYear: 'Geçen yıl',
                quarter: 'Çeyreğe göre',
                month: 'Aya göre',
                q1: 'Birinci çeyrek',
                q2: 'İkinci çeyrek',
                q3: 'Üçüncü çeyrek',
                q4: 'Dördüncü çeyrek',
                m1: 'Ocak',
                m2: 'Şubat',
                m3: 'Mart',
                m4: 'Nisan',
                m5: 'Mayıs',
                m6: 'Haziran',
                m7: 'Temmuz',
                m8: 'Ağustos',
                m9: 'Eylül',
                m10: 'Ekim',
                m11: 'Kasım',
                m12: 'Aralık',
            },
        },
        filter: {
            title: 'Filtre',
            'by-values': 'Değerlere göre',
            'by-colors': 'Renklere göre',
            'by-conditions': 'Koşullara göre',
            back: 'Geri',
            resize: 'Yeniden boyutlandır',
            'filter-by-cell-fill-color': 'Hücre dolgu rengi',
            'filter-by-cell-text-color': 'Hücre metin rengi',
            'filter-by-color-none': 'Bu sütun yalnızca tek bir renk içeriyor',
            'clear-filter': 'Filtreyi Temizle',
            cancel: 'İptal',
            confirm: 'Onayla',
            'search-placeholder': 'Anahtar sözcükleri ayırmak için boşluk kullanın',
            'input-values-placeholder': 'Değer girin',
            'select-all': 'Tümünü Seç',
        },
    },
};

export default locale;
