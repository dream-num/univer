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
    design: {
        Accessibility: {
            notifications: 'Bildirimler',
            clearInput: 'Girişi temizle',
            closeBadge: 'Rozeti kapat',
            close: 'Kapat',
            menu: 'Menü',
            previous: 'Önceki',
            next: 'Sonraki',
            imageGallery: 'Resim galerisi',
            image: 'Resim {0} / {1}',
            zoomIn: 'Yakınlaştır',
            zoomOut: 'Uzaklaştır',
            resetZoom: 'Yakınlaştırmayı sıfırla',
            increment: 'artır',
            decrement: 'azalt',
        },
        Confirm: {
            cancel: 'iptal',
            confirm: 'tamam',
        },
        CascaderList: {
            empty: 'Yok',
        },
        Calendar: {
            year: '',
            weekDays: ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'],
            months: [
                'Oca',
                'Şub',
                'Mar',
                'Nis',
                'May',
                'Haz',
                'Tem',
                'Ağu',
                'Eyl',
                'Eki',
                'Kas',
                'Ara',
            ],
            ariaLabels: {
                previousMonth: 'Önceki ay',
                nextMonth: 'Sonraki ay',
                selectYear: 'Yıl seç',
                selectMonth: 'Ay seç',
            },
        },
        ColorPicker: {
            hue: 'Ton',
            opacity: 'Opaklık',
            spectrum: 'Renk spektrumu',
            more: 'Diğer Renkler',
            cancel: 'İptal',
            confirm: 'Tamam',
        },
        GradientColorPicker: {
            add: 'Gradyan durağı ekle',
            linear: 'Doğrusal',
            radial: 'Radyal',
            angular: 'Açısal',
            diamond: 'Elmas',
            offset: 'Kaydırma',
            angle: 'Açı',
            delete: 'Sil',
            transparency: 'Saydamlık',
        },
    },
};

export default locale;
