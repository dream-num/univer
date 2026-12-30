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
            'smart-toggle-filter-tooltip': 'Filtreyi aç/kapat',
            'clear-filter-criteria': 'Filtre koşullarını temizle',
            're-calc-filter-conditions': 'Filtre koşullarını yeniden hesapla',
        },
        shortcut: {
            'smart-toggle-filter': 'Filtreyi Aç/Kapat',
        },
        permission: {
            filterErr: 'Aralık korumalı olduğundan filtreleme izniniz yok. Filtrelemek için lütfen oluşturan kişiyle iletişime geçin.',
        },
        panel: {
            'clear-filter': 'Filtreyi Temizle',
            cancel: 'İptal',
            confirm: 'Tamam',
            mobile: {
                resize: 'Filtre panelini yeniden boyutlandır',
                back: 'Geri',
                column: 'Sütun {0}',
                'previous-column': 'Önceki sütun',
                'next-column': 'Sonraki sütun',
            },
            'by-values': 'Değerlere göre',
            'by-colors': 'Renklere göre',
            'filter-by-cell-fill-color': 'Hücre dolgu rengine göre filtrele',
            'filter-by-cell-text-color': 'Hücre metin rengine göre filtrele',
            'filter-by-color-none': 'Sütun yalnızca tek bir renk içeriyor',
            'by-conditions': 'Koşullara göre',
            'filter-only': 'Yalnızca Filtrele',
            'search-placeholder': 'Anahtar kelimeleri ayırmak için boşluk kullanın',
            'select-all': 'Tümünü Seç',
            'clear-selection': 'Seçimi Temizle',
            'selection-count': '{0} / {1} seçili',
            'input-values-placeholder': 'Değer Girin',
            and: 'VE',
            or: 'VEYA',
            empty: '(boş)',
            '?': 'Tek bir karakteri temsil etmek için “?” kullanın.',
            '*': 'Birden çok karakteri temsil etmek için “*” kullanın.',
        },
        conditions: {
            none: 'Yok',
            empty: 'Boş',
            'not-empty': 'Boş değil',
            'text-contains': 'Metin içerir',
            'does-not-contain': 'Metin içermez',
            'starts-with': 'Metin şununla başlar',
            'ends-with': 'Metin şununla biter',
            equals: 'Metin şuna eşit',
            'greater-than': 'Büyüktür',
            'greater-than-or-equal': 'Büyük veya eşittir',
            'less-than': 'Küçüktür',
            'less-than-or-equal': 'Küçük veya eşittir',
            equal: 'Eşittir',
            'not-equal': 'Eşit değildir',
            between: 'Arasında',
            'not-between': 'Arasında değil',
            custom: 'Özel',
        },
        date: {
            1: 'Ocak',
            2: 'Şubat',
            3: 'Mart',
            4: 'Nisan',
            5: 'Mayıs',
            6: 'Haziran',
            7: 'Temmuz',
            8: 'Ağustos',
            9: 'Eylül',
            10: 'Ekim',
            11: 'Kasım',
            12: 'Aralık',
        },
        sync: {
            title: 'Filtre herkes tarafından görülebilir',
            statusTips: {
                on: 'Açıldığında, tüm ortak çalışanlar filtre sonuçlarını görür',
                off: 'Kapatıldığında, filtre sonuçlarını yalnızca siz görürsünüz',
            },
            switchTips: {
                on: '"Filtre herkes tarafından görülebilir" açıldı, tüm ortak çalışanlar filtre sonuçlarını görür',
                off: '"Filtre herkes tarafından görülebilir" kapatıldı, filtre sonuçlarını yalnızca siz görürsünüz',
            },
        },
    },
};

export default locale;
