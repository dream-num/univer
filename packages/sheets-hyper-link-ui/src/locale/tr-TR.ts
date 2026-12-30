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
    'sheets-hyper-link-ui': {
        form: {
            tooltip: 'Ekran ipucu',
            addTitle: 'Bağlantı ekle',
            label: 'Etiket',
            type: 'Tür',
            link: 'Bağlantı',
            linkPlaceholder: 'Bağlantı girin',
            range: 'Aralık',
            worksheet: 'Çalışma sayfası',
            definedName: 'Tanımlı Ad',
            ok: 'Tamam',
            cancel: 'İptal',
            labelPlaceholder: 'Etiket girin',
            inputError: 'Lütfen girin',
            selectError: 'Lütfen seçin',
            linkError: 'Lütfen geçerli bir bağlantı girin',
        },
        menu: {
            add: 'Bağlantı ekle',
        },
        permission: {
            editErr: 'Aralık korumalı olduğundan düzenleme izniniz yok. Düzenlemek için lütfen oluşturan kişiyle iletişime geçin.',
        },
        message: {
            noSheet: 'Hedef sayfa silindi',
            refError: 'Geçersiz Aralık',
            hiddenSheet: 'Bağlanan sayfa gizli olduğu için bağlantı açılamıyor',
            coped: 'Bağlantı panoya kopyalandı',
        },
        popup: {
            title: 'Köprü',
            open: 'Bağlantıyı Aç',
            copy: 'Bağlantıyı Kopyala',
            edit: 'Bağlantıyı Düzenle',
            cancel: 'Bağlantıyı Kaldır',
        },
    },
};

export default locale;
