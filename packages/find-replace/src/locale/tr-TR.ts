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
    'find-replace': {
        toolbar: 'Bul ve değiştir',
        mobile: {
            settings: 'Bul ve değiştir ayarları',
            'settings-title': 'Bul ve Değiştir Ayarları',
            'previous-match': 'Önceki eşleşme',
            'next-match': 'Sonraki eşleşme',
            close: 'Bul ve değiştiri kapat',
        },
        shortcut: {
            'open-find-dialog': 'Bul İletişim Kutusunu Aç',
            'open-replace-dialog': 'Değiştir İletişim Kutusunu Aç',
            'go-to-next-match': 'Sonraki Eşleşmeye Git',
            'go-to-previous-match': 'Önceki Eşleşmeye Git',
            'focus-selection': 'Seçime Odaklan',
            panel: 'Bul ve Değiştir',
        },
        dialog: {
            title: 'Bul',
            find: 'Bul',
            replace: 'Değiştir',
            'replace-all': 'Tümünü Değiştir',
            'case-sensitive': 'Büyük/küçük harfe duyarlı',
            'find-placeholder': 'Bul',
            'advanced-finding': 'Gelişmiş Arama ve Değiştirme',
            'replace-placeholder': 'Değiştirilecek Metni Girin',
            'match-the-whole-cell': 'Tüm Hücreyi Eşleştir',
            'match-the-whole-word': 'Tüm Sözcüğü Eşleştir',
            'find-direction': {
                title: 'Arama Yönü',
                row: 'Satıra göre ara',
                column: 'Sütuna göre ara',
            },
            'find-scope': {
                title: 'Arama Aralığı',
                'current-sheet': 'Geçerli sayfa',
                selection: 'Geçerli seçim',
                workbook: 'Çalışma kitabı',
            },
            'find-by': {
                title: 'Arama Ölçütü',
                value: 'Değere göre bul',
                formula: 'Formül bul',
            },
            'no-match': 'Arama tamamlandı ancak eşleşme bulunamadı.',
            'no-result': 'Sonuç Yok',
        },
        replace: {
            'all-success': '{0} eşleşmenin tümü değiştirildi',
            'partial-success': '{0} eşleşme değiştirildi, {1} eşleşme değiştirilemedi',
            'all-failure': 'Değiştirme başarısız oldu',
            confirm: {
                title: 'Tüm eşleşmeleri değiştirmek istediğinizden emin misiniz?',
            },
        },
        button: {
            confirm: 'Tamam',
            cancel: 'İptal',
        },
    },
};

export default locale;
