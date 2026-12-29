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
    'drawing-ui': {
        ole: {
            progressReading: 'Ek okunuyor…',
            progressUploading: 'Ek yükleniyor…',
            progressCreating: 'Çevrimiçi dosya oluşturuluyor…',
            progressSaving: 'Bağlantı kaydediliyor…',
            externalAttachment: 'Bağlantılı ek',
            externalHint: 'Bu ekin başvurduğu özgün dosya bu belgeye gömülü değildir. Önizleme ve indirme kullanılamıyor.',
            missingHint: 'Bu belgede ek verileri eksik. Önizleme ve indirme kullanılamıyor.',
            unavailableSummary: 'Bu belgede kullanılamayan {0} ek bulunuyor. Yer tutucuları korundu. Ayrıntılar için uyarı simgesinin üzerine gelin.',
            rename: 'Yeniden adlandır',
            saveName: 'Adı kaydet',
            cancel: 'İptal',
            invalidName: 'En fazla 255 karakterlik geçerli bir dosya adı girin.',
            renameFailed: 'Bu ek yeniden adlandırılamadı. Lütfen tekrar deneyin.',
            actions: 'Ek işlemleri',
            linkSaveFailed: 'Çevrimiçi dosya oluşturuldu ancak bağlantısı kaydedilemedi. Bağlantıyı kaydetmek için tekrar deneyin.',
            conversionFailed: 'Bu ek dönüştürülemedi. Lütfen tekrar deneyin.',
            converted: 'Dönüştürme tamamlandı',
            open: 'Aç',
            converting: 'Dönüştürülüyor…',
            openSlide: 'Çevrimiçi sunuyu yeni sekmede aç',
            openDoc: 'Çevrimiçi belgeyi yeni sekmede aç',
            openSheet: 'Çevrimiçi e-tabloyu yeni sekmede aç',
            convertSlide: 'Çevrimiçi sunuya dönüştür',
            convertDoc: 'Çevrimiçi belgeye dönüştür',
            convertSheet: 'Çevrimiçi e-tabloya dönüştür',
            nativePreviewHint: 'Tarayıcı bu dosyayı görüntüleyemiyorsa özgün dosyayı indirin.',
            attachment: 'OLE eki',
            external: 'Harici dosya kullanılamıyor',
            missing: 'Ek verileri kullanılamıyor',
            opaque: 'Özgün OLE ikili dosyası (indirilebilir)',
            download: 'İndir',
            preview: 'Önizleme',
            remove: 'Sil',
            failed: 'Özgün ek okunamadı. Lütfen tekrar deneyin.',
            unsupported: 'Bu dosya için çevrimiçi önizleme kullanılamıyor. Özgün dosyayı indirebilirsiniz.',
        },
        mobile: { close: 'Kapat', more: 'Daha fazla' },
        'image-cropper': {
            error: 'Resim olmayan nesneler kırpılamaz.',
        },
        objectListPanel: {
            title: 'Katmanlar',
            empty: 'Nesne yok',
            showAll: 'Tümünü göster',
            hideAll: 'Tümünü gizle',
            lockAll: 'Tümünü kilitle',
            unlockAll: 'Tümünün kilidini aç',
            moveForward: 'Öne getir',
            moveBackward: 'Arkaya gönder',
            close: 'Kapat',
            show: 'Göster',
            hide: 'Gizle',
            lock: 'Kilitle',
            unlock: 'Kilidi aç',
            lockHint: 'Yanlışlıkla seçilmeyi önlemek için kilitle',
            unlockHint: 'Kilitli. Kilidi açmak için tıklayın',
            name: 'Ad',
            nameInput: 'Nesne adı',
            description: 'Açıklama',
            descriptionPlaceholder: 'Açıklama ekle',
            details: 'Ayrıntılar',
            locate: 'Konumlandır',
            expand: 'Genişlet',
            collapse: 'Daralt',
            dragToReorder: 'Yeniden sıralamak için sürükle',
            search: 'Nesne ara',
            filterAll: 'Tümü',
            filterHidden: 'Gizli',
            filterLocked: 'Kilitli',
            sectionCanvas: 'Tuval katmanı',
            sectionFloating: 'Kayan katman',
            typeNames: {
                object: 'Nesne',
                shape: 'Şekil',
                connector: 'Bağlayıcı',
                image: 'Resim',
                chart: 'Grafik',
                table: 'Tablo',
                smartArt: 'SmartArt',
                video: 'Video',
                group: 'Grup',
                unit: 'Birim',
                dom: 'DOM',
                text: 'Metin',
                placeholder: 'Yer tutucu',
                container: 'Kapsayıcı',
            },
            noSelection: 'Ayrıntılarını düzenlemek için bir nesne seçin',
        },
        'image-panel': {
            arrange: {
                title: 'Düzenle',
                forward: 'Öne getir',
                backward: 'Arkaya gönder',
                front: 'En öne getir',
                back: 'En arkaya gönder',
            },
            transform: {
                title: 'Dönüştür',
                rotate: 'Döndür (°)',
                x: 'X (px)',
                y: 'Y (px)',
                width: 'Genişlik (px)',
                height: 'Yükseklik (px)',
                lock: 'Oranı Kilitle (%)',
            },
            crop: {
                cancel: 'İptal',
                apply: 'Bitti',
                title: 'Kırp',
                start: 'Kırpmayı Başlat',
                mode: 'Serbest',
            },
            group: {
                title: 'Grupla',
                group: 'Grupla',
                unGroup: 'Grubu çöz',
            },
            align: {
                title: 'Hizala',
                default: 'Hizalama türünü seç',
                left: 'Sola hizala',
                center: 'Ortala',
                right: 'Sağa hizala',
                top: 'Üste hizala',
                middle: 'Dikey olarak ortala',
                bottom: 'Alta hizala',
                horizon: 'Yatay olarak dağıt',
                vertical: 'Dikey olarak dağıt',
            },
            null: 'Seçili Nesne Yok',
        },
        'image-text-wrap': {
            title: 'Metni kaydırma',
            square: 'Kare',
            topAndBottom: 'Üst ve alt',
            inline: 'Metinle aynı hizada',
            behindText: 'Metnin arkasında',
            inFrontText: 'Metnin önünde',
            tight: 'Sıkı',
            through: 'Metin boyunca',
        },
    },
};

export default locale;
