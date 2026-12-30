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
    ARRAY_CONSTRAIN: {
        description: 'Bir dizi sonucunu belirtilen boyutla sınırlandırır.',
        abstract: 'Bir dizi sonucunu belirtilen boyutla sınırlandırır.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/3267036?hl=tr',
            },
        ],
        functionParameter: {
            inputRange: { name: 'giriş_aralığı', detail: 'Sınırlandırılacak aralık.' },
            numRows: { name: 'satır_sayısı', detail: 'Sonucun içermesi gereken satır sayısı.' },
            numCols: { name: 'sütun_sayısı', detail: 'Sonucun içermesi gereken sütun sayısı.' },
        },
    },
    FLATTEN: {
        description: 'Bir veya daha fazla aralıktaki tüm değerleri tek bir sütunda düzleştirir.',
        abstract: 'Bir veya daha fazla aralıktaki tüm değerleri tek bir sütunda düzleştirir.',
        links: [
            {
                title: 'Talimatlar',
                url: 'https://support.google.com/docs/answer/10307761?hl=tr',
            },
        ],
        functionParameter: {
            range1: { name: 'aralık1', detail: 'Düzleştirilecek ilk aralık.' },
            range2: { name: 'aralık2', detail: '[İsteğe bağlı] [Yinelenebilir] Düzleştirilecek ek aralıklar.' },
        },
    },
};

export default locale;
