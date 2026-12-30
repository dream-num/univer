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
import emojiLocale from './emoji-locale/tr-TR.generated';

const locale: typeof enUS = {
    ui: {
        clearFormatting: 'Biçimlendirmeyi temizle',
        formatPainter: 'Biçim boyacısı',
        accessibility: {
            menu: 'Menü',
            zoom: 'Yakınlaştır',
            zoomIn: 'Yakınlaştır',
            zoomOut: 'Uzaklaştır',
            resetZoom: 'Yakınlaştırmayı sıfırla',
        },
        objectPermission: {
            operationDenied: 'Bu içerik korumalıdır. Bu işleme izin verilmiyor.',
            remove: 'Korumayı kaldır',
            roleOwner: 'Dosya sahibi',
            roleEditor: 'Dosya düzenleyicisi',
            selectedCount: 'Seçili: {0}',
            searchPeople: 'Kişi ara',
            noMatchingPeople: 'Eşleşen kişi yok',
            loadMore: 'Daha fazla yükle',
            fileHint: 'Dosya paylaşımı üyeliği denetler. Bu ayarlar o üyelik kapsamındaki işlemleri sınırlar.',
            documentParent: 'Belge düzenleme kısıtlamaları bu bölüm için de geçerlidir.',
            paragraphParent: 'Belge ve kapsayan bölüm düzenleme kısıtlamaları bu paragraf için de geçerlidir.',
            documentObjectParent: 'Belge ile bu nesneyi içeren veya bağlayan bölümler ve paragraflar da düzenlemeyi kısıtlayabilir.',
            slideParent: 'Sunu düzenleme kısıtlamaları da geçerlidir.',
            slideObjectParent: 'Sunu ile kapsayan sayfa veya asıl düzen düzenleme kısıtlamaları da geçerlidir.',
            baseParent: 'Base düzenleme kısıtlamaları da geçerlidir.',
            baseObjectParent: 'Base ve kapsayan tablo düzenleme kısıtlamaları da geçerlidir.',
            recordParent: 'Base ve tablo kısıtlamaları geçerli olmaya devam eder. Bir değeri düzenlemek için alan izni de gerekir.',
            boardParent: 'Board düzenleme kısıtlamaları bu nesne için de geçerlidir.',
            ownerInherit: 'Dosya sahibi, devralınan erişim',
            peopleError: 'Kişiler yüklenemedi. Lütfen tekrar deneyin.',
            document: 'Belge',
            section: 'Bölüm',
            paragraph: 'Paragraf',
            entity: 'Nesne',
            presentation: 'Sunu',
            page: 'Slayt',
            master: 'Asıl görünüm',
            base: 'Base',
            table: 'Tablo',
            field: 'Alan',
            record: 'Kayıt',
            view: 'Görünüm',
            board: 'Board',
            objectName: '{0}: {1}',

            search: 'Nesne ara',
            empty: 'Eşleşen nesne yok',
            more: 'İlk 100 nesne gösteriliyor. Listeyi daraltmak için arama yapın.',
            title: 'İzinler',
            cancel: 'İptal',
            save: 'Kaydet',
            saving: 'Kaydediliyor…',
            loading: 'Yükleniyor…',
            conflict: 'İzinler değiştirildi. Kaydetmeden önce yeniden yükleyin.',
            error: 'İzinler yüklenemedi veya kaydedilemedi. Değişiklikleriniz korundu.',
            reload: 'Yeniden yükle',
            denied: 'Bu nesnenin izinlerini yönetemezsiniz.',
            edit: 'Kimler düzenleyebilir',
            all: 'Tüm dosya düzenleyicileri',
            owner: 'Yalnızca nesne sahibi',
            members: 'Seçili üyeler',
            copy: 'Düzenleyicilerin kopyalamasına izin ver',
            print: 'Düzenleyicilerin yazdırmasına izin ver',
            export: 'Düzenleyicilerin dışa aktarmasına izin ver',
            comment: 'Düzenleyicilerin yorum yapmasına izin ver',
            parentHint: 'Dosya ve üst nesne kısıtlamaları geçerli olmaya devam eder.',
        },
        featureSearch: {
            title: 'Özellik ara',
            placeholder: 'Bir özellik veya menü adı yazın...',
            empty: 'Kullanılabilir özellik bulunamadı',
            ribbon: 'Şerit',
            contextMenu: 'Bağlam menüsü',
        },
        emojiPicker: {
            search: 'Ara',
            random: 'Rastgele emoji',
            recents: 'Son Kullanılanlar',
            emojis: 'Emojiler',
            animals: 'Hayvanlar',
            food: 'Yiyecek',
            activities: 'Etkinlikler',
            places: 'Yerler',
            objects: 'Nesneler',
            symbols: 'Semboller',
            searchResults: 'Arama sonuçları',
            noResults: 'Emoji bulunamadı',
            ...emojiLocale,
        },
        symbolPicker: {
            mathematics: 'Matematik',
            greek: 'Yunanca',
            common: 'Ortak',
        },
        toolbar: {
            heading: {
                normal: 'Normal',
                title: 'Konu Başlığı',
                subTitle: 'Alt Başlık',
                1: 'Başlık 1',
                2: 'Başlık 2',
                3: 'Başlık 3',
                4: 'Başlık 4',
                5: 'Başlık 5',
            },
        },
        ribbon: {
            start: 'Başlangıç',
            startDesc: 'Çalışma sayfasını başlatın ve temel parametreleri ayarlayın.',
            insert: 'Ekle',
            insertDesc: 'Satır, sütun, grafik ve diğer çeşitli öğeleri ekleyin.',
            formulas: 'Formüller',
            formulasDesc: 'Veri hesaplamaları için işlev ve formülleri kullanın.',
            data: 'Veri',
            dataDesc: 'İçe aktarma, sıralama ve filtreleme dahil verileri yönetin.',
            view: 'Görünüm',
            viewDesc: 'Görünüm modlarını değiştirin ve görüntüleme efektlerini ayarlayın.',
            others: 'Diğer',
            othersDesc: 'Diğer işlevler ve ayarlar.',
            more: 'Daha fazla',
            groups: {
                clipboard: 'Pano',
                font: 'Yazı tipi',
                layout: 'Hizalama ve düzen',
                number: 'Sayı biçimi',
                tools: 'Araçlar',
                editing: 'Düzenleme',
                media: 'Medya',
                cells: 'Hücreler',
                formulas: 'Formüller',
                rules: 'Kurallar',
                organization: 'Veri düzenleme',
                analysis: 'Veri analizi',
                display: 'Görüntüleme',
                visibility: 'Görünürlük',
            },
        },
        fontFamily: {
            'not-supported': 'Sistemde böyle bir yazı tipi bulunamadı, varsayılan yazı tipi kullanılıyor.',
        },
        'shortcut-panel': {
            title: 'Kısayollar',
        },
        shortcut: {
            undo: 'Geri Al',
            redo: 'Yinele',
            cut: 'Kes',
            copy: 'Kopyala',
            paste: 'Yapıştır',
            'shortcut-panel': 'Kısayol Panelini Aç/Kapat',
        },
        'common-edit': 'Yaygın Düzenleme Kısayolları',
        'toggle-shortcut-panel': 'Kısayol panelini aç/kapat',
        navigation: {
            back: 'Geri',
            previous: 'Önceki',
            next: 'Sonraki',
        },
        sidebar: {
            panel: 'Kenar çubuğu paneli',
            resize: 'Kenar çubuğunu yeniden boyutlandır',
            close: 'Kenar çubuğunu kapat',
        },
        beforeClose: {
            title: 'Bazı değişiklikler kaydedilmedi',
        },
        clipboard: {
            authentication: {
                title: 'İzin Reddedildi',
                content: 'Lütfen Univer\'ın panonuza erişmesine izin verin.',
            },
        },
        rangeSelector: {
            cancel: 'İptal',
        },
        'global-shortcut': 'Genel Kısayol',
        row: 'Satır',
        column: 'Sütun',
    },
};

export default locale;
