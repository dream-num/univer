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
    'sheets-sort-ui': {
        general: {
            sort: 'Sırala',
            'sort-asc': 'Artan',
            'sort-desc': 'Azalan',
            'sort-custom': 'Özel sıralama',
            'sort-asc-ext': 'Aralığı genişleterek artan sırala',
            'sort-desc-ext': 'Aralığı genişleterek azalan sırala',
            'sort-asc-cur': 'Artan',
            'sort-desc-cur': 'Azalan',
        },
        error: {
            'merge-size': 'Seçili aralık farklı boyutlarda birleştirilmiş hücreler içeriyor ve sıralanamıyor.',
            empty: 'Seçili aralıkta içerik yok ve sıralanamıyor.',
            single: 'Seçili aralık yalnızca bir satır içeriyor ve sıralanamıyor.',
            'formula-array': 'Seçili aralık dizi formülleri içeriyor ve sıralanamıyor.',
        },
        dialog: {
            'sort-reminder': 'Sıralama Hatırlatıcısı',
            'sort-reminder-desc': 'Aralık sıralaması genişletilsin mi yoksa mevcut aralıkta mı kalsın?',
            'sort-reminder-ext': 'Aralık sıralamasını genişlet',
            'sort-reminder-no': 'Mevcut aralık sıralamasını koru',
            'first-row-check': 'İlk satır sıralamaya dahil edilmez',
            'add-condition': 'Koşul ekle',
            'delete-condition': 'Koşulu sil',
            cancel: 'İptal',
            confirm: 'Onayla',
        },
        info: {
            tooltip: 'Araç ipucu',
        },
    },
};

export default locale;
