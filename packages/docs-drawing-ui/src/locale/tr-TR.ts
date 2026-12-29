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
    'docs-drawing-ui': {
        title: 'Resim',
        upload: {
            float: 'Resim ekle',
        },
        shape: {
            insert: {
                title: 'Şekil ekle',
                rectangle: 'Dikdörtgen ekle',
                ellipse: 'Elips ekle',
            },
        },
        panel: {
            title: 'Resmi Düzenle',
        },
        'image-popup': {
            delete: 'Sil',
            edit: 'Düzenle',
            crop: 'Kırp',
            reset: 'Boyutu sıfırla',
        },
        'image-text-wrap': {
            title: 'Metni kaydırma',
            wrappingStyle: 'Kaydırma Stili',
            square: 'Kare',
            topAndBottom: 'Üst ve alt',
            inline: 'Metinle aynı hizada',
            behindText: 'Metnin arkasında',
            inFrontText: 'Metnin önünde',
            tight: 'Sıkı',
            through: 'Metin boyunca',
            wrapText: 'Metni kaydır',
            bothSide: 'Her iki taraf',
            leftOnly: 'Yalnızca sol',
            rightOnly: 'Yalnızca sağ',
            distanceFromText: 'Metinden uzaklık',
            top: 'Üst (px)',
            left: 'Sol (px)',
            bottom: 'Alt (px)',
            right: 'Sağ (px)',
        },
        'image-position': {
            title: 'Konum',
            horizontal: 'Yatay',
            vertical: 'Dikey',
            absolutePosition: 'Mutlak Konum (px)',
            toTheRightOf: 'sağında',
            below: 'altında',
            options: 'Seçenekler',
            moveObjectWithText: 'Nesneyi metinle taşı',
            column: 'Sütun',
            margin: 'Kenar boşluğu',
            page: 'Sayfa',
            line: 'Satır',
            paragraph: 'Paragraf',
        },
        'update-status': {
            exceedMaxSize: 'Resim boyutu sınırı aşıyor, sınır {0} MB',
            invalidImageType: 'Geçersiz resim türü',
            exceedMaxCount: 'Aynı anda yalnızca {0} resim yüklenebilir',
            invalidImage: 'Geçersiz resim',
        },
        shortcut: {
            'drawing-view': 'Çizim Görünümü',
            'drawing-move-down': 'Çizimi aşağı taşı',
            'drawing-move-up': 'Çizimi yukarı taşı',
            'drawing-move-left': 'Çizimi sola taşı',
            'drawing-move-right': 'Çizimi sağa taşı',
            'drawing-delete': 'Çizimi sil',
        },
    },
};

export default locale;
