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
    'sheets-data-validation-ui': {
        title: 'Veri Doğrulama',
        ribbon: {
            setCheckbox: 'Onay kutusu ayarla',
            clearCheckbox: 'Onay kutusunu temizle',
            dropdownPresetTitle: 'Ön ayar uygula:',
            editDropdown: 'Seçenekleri düzenle',
            clearDropdown: 'Açılan listeyi temizle',
            dateTime: 'Tarih ve saat',
            presets: {
                yes: 'Evet',
                no: 'Hayır',
                notStarted: 'Başlamadı',
                inProgress: 'Devam Ediyor',
                completed: 'Tamamlandı',
                option1: 'Seçenek 1',
                option2: 'Seçenek 2',
            },
        },
        operators: {
            legal: 'Bu tür için geçerli',
        },
        validFail: {
            formulaError: 'Başvuru aralığı görünmeyen veriler içeriyor, lütfen aralığı yeniden ayarlayın',
        },
        panel: {
            title: 'Veri doğrulama yönetimi',
            addTitle: 'Yeni veri doğrulama oluştur',
            removeAll: 'Tümünü Kaldır',
            add: 'Kural ekle',
            range: 'Aralıklar',
            type: 'Tür',
            options: 'Gelişmiş seçenekler',
            operator: 'İşleç',
            removeRule: 'Kaldır',
            done: 'Bitti',
            formulaPlaceholder: 'Lütfen değer veya formül girin',
            valuePlaceholder: 'Lütfen değer girin',
            formulaAnd: 've',
            invalid: 'Geçersiz',
            showWarning: 'Uyarı göster',
            rejectInput: 'Girdiyi reddet',
            messageInfo: 'Yardım iletisi',
            showInfo: 'Seçili hücre için yardım metnini göster',
            rangeError: 'Aralıklar geçersiz',
            allowBlank: 'Boş değerlere izin ver',
        },
        date: {
            title: 'Tarih',
        },
        list: {
            title: 'Açılan liste',
            add: 'Ekle',
            options: 'Seçenekler',
            customOptions: 'Özel',
            refOptions: 'Bir aralıktan',
            edit: 'Düzenle',
        },
        checkbox: {
            title: 'Onay kutusu',
            tips: 'Hücrelerde özel değerler kullan',
            checked: 'Seçili değer',
            unchecked: 'Seçili olmayan değer',
        },
        alert: {
            title: 'Hata',
            ok: 'Tamam',
        },
        error: {
            title: 'Geçersiz:',
        },
        renderMode: {
            arrow: 'Ok',
            chip: 'Çip',
            text: 'Düz metin',
            label: 'Görüntüleme stili',
        },
        showTime: {
            label: 'Saat Seçiciyi Göster',
        },
    },
};

export default locale;
