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
    'sheets-drawing-ui': {
        title: 'Resim',
        backgroundImage: {
            title: 'Arka plan resmi',
            add: 'Arka plan resmi ekle',
            delete: 'Arka plan resmini sil',
        },
        uploadLoading: {
            loading: 'Yükleniyor..., kalan',
        },

        upload: {
            float: 'Yüzen resim',
            cell: 'Hücre resmi',
        },

        panel: {
            title: 'Resmi Düzenle',
        },

        save: {
            title: 'Hücre Resimlerini Kaydet',
            menuLabel: 'Hücre resimlerini kaydet',
            imageCount: 'Resim Sayısı',
            fileNameConfig: 'Dosya Adı',
            useRowCol: 'Hücre Adresi Kullan (A1, B2...)',
            useColumnValue: 'Sütun Değeri Kullan',
            selectColumn: 'Sütun Seç',
            cancel: 'İptal',
            confirm: 'Kaydet',
            saving: 'Kaydediliyor...',
            error: 'Hücre resimleri kaydedilemedi',
        },
        'image-popup': {
            delete: 'Sil',
            edit: 'Düzenle',
            crop: 'Kırp',
            reset: 'Boyutu sıfırla',
            flipH: 'Yatay çevir',
            flipV: 'Dikey çevir',
        },
        'update-status': {
            exceedMaxSize: 'Resim boyutu sınırı aşıyor, sınır {0}M',
            invalidImageType: 'Geçersiz resim türü',
            exceedMaxCount: 'Aynı anda en fazla {0} resim yüklenebilir',
            invalidImage: 'Geçersiz resim',
        },
        'image-transparency': {
            title: 'Saydamlık',
        },
        'drawing-anchor': {
            title: 'Bağlayıcı Özellikleri',
            both: 'Hücrelerle taşı ve boyutlandır',
            position: 'Hücrelerle taşı ancak boyutlandırma',
            none: 'Hücrelerle taşıma veya boyutlandırma',
        },
        'cell-image': {
            pasteTitle: 'Hücre resmi olarak yapıştır',
            pasteContent: 'Hücre resmi yapıştırmak hücrenin mevcut içeriğinin üzerine yazar, yapıştırmaya devam edilsin mi?',
        },
        permission: {
            dialog: {
                editErr: 'Bu çalışma sayfasındaki nesneleri düzenleme izniniz yok. Düzenlemeniz gerekiyorsa lütfen oluşturan kişiyle iletişime geçin.',
            },
        },
        shortcut: {
            'drawing-view': 'Çizim Görünümü',
            'drawing-move-down': 'Çizimi aşağı taşı',
            'drawing-move-up': 'Çizimi yukarı taşı',
            'drawing-move-left': 'Çizimi sola taşı',
            'drawing-move-right': 'Çizimi sağa taşı',
            'drawing-delete': 'Çizimi Sil',
        },
    },
};

export default locale;
