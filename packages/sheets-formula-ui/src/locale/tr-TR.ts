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
    'sheets-formula-ui': {
        calculation: {
            circularTitle: 'Döngüsel Başvuru',
            title: 'Hesaplama seçenekleri',
            enable: 'Yinelemeli hesaplamayı etkinleştir',
            iterations: 'En fazla yineleme (1–{0})',
            change: 'En büyük değişiklik',
            workbook: 'Bu ayarlar geçerli çalışma kitabı için geçerlidir.',
            invalidIterations: 'En fazla yineleme sayısı 1 ile {0} arasında bir tam sayı olmalıdır.',
            invalidChange: 'En büyük değişiklik sonlu bir pozitif sayı olmalıdır.',
            cancel: 'İptal',
            confirm: 'Tamam',
            circular: 'Bu formül döngüsel bir başvuru içeriyor. Yinelemeli hesaplamayı etkinleştirmek için Hesaplama Seçenekleri\'ni açın.',
            action: 'Yinelemeli Hesaplama',
        },

        shortcut: {
            'quick-sum': 'Hızlı Toplam',
        },

        insert: {
            tooltip: 'İşlevler',
            common: 'Sık kullanılan işlevler',
        },
        prompt: {
            helpExample: 'ÖRNEK',
            helpAbstract: 'HAKKINDA',
            required: 'Gerekli.',
            optional: 'İsteğe bağlı.',
        },
        error: {
            title: 'Hata',
            divByZero: 'Sıfıra bölünme hatası',
            name: 'Geçersiz ad hatası',
            value: 'Değer hatası',
            num: 'Sayı hatası',
            na: 'Değer kullanılamıyor hatası',
            cycle: 'Döngüsel başvuru hatası',
            ref: 'Geçersiz hücre başvurusu hatası',
            spill: 'Taşma aralığı boş değil',
            calc: 'Hesaplama hatası',
            error: 'Hata',
            connect: 'Veriler alınıyor',
            null: 'Boş (Null) hatası',
        },

        functionType: {
            financial: 'Finansal',
            date: 'Tarih ve saat',
            math: 'Matematik ve trigonometri',
            statistical: 'İstatistiksel',
            lookup: 'Arama ve başvuru',
            database: 'Veritabanı',
            text: 'Metin',
            logical: 'Mantıksal',
            information: 'Bilgi',
            engineering: 'Mühendislik',
            cube: 'Küp',
            compatibility: 'Uyumluluk',
            web: 'Web',
            array: 'Dizi',
            univer: 'Univer',
            user: 'Kullanıcı tanımlı',
            definedname: 'Tanımlı ad',
        },
        moreFunctions: {
            confirm: 'Tamam',
            prev: 'Önceki',
            next: 'Sonraki',
            searchFunctionPlaceholder: 'İşlev ara',
            allFunctions: 'Tüm işlevler',
            syntax: 'SÖZ DİZİMİ',
        },
        mobileFunction: {
            title: 'İşlev ekle',
            recommended: 'Önerilen',
            recent: 'Son kullanılan',
            details: 'Ayrıntılar',
            insert: 'İşlev ekle',
            empty: 'İşlev yok',
            close: 'Kapat',
        },
        operation: {
            copyFormulaOnly: 'Yalnızca formülü kopyala',
            pasteFormula: 'Formülü yapıştır',
        },

        rangeSelector: {
            title: 'Bir veri aralığı seçin',
            removeRange: '{0} aralığını kaldır',
            addAnotherRange: 'Aralık ekle',
            buttonTooltip: 'Veri aralığı seç',
            placeHolder: 'Aralık seçin veya girin.',
            confirm: 'Tamam',
            cancel: 'İptal',
        },
    },
};

export default locale;
