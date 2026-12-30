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
    sheets: {
        tabs: {
            sheetCopy: '(Kopya{0})',
            sheet: 'Sayfa',
        },
        info: {
            overlappingSelections: 'Bu komut çakışan seçimlerde kullanılamaz',
            acrossMergedCell: 'Birleştirilmiş hücre boyunca',
            partOfCell: 'Birleştirilmiş hücrenin yalnızca bir bölümü seçili',
            hideSheet: 'Bunu gizlerseniz görünür sayfa kalmayacak',
        },
        definedName: {
            nameEmpty: 'Ad boş olamaz',
            nameDuplicate: 'Bu ad zaten var',
            nameInvalid: 'Ad geçersiz',
            nameSheetConflict: 'Ad sayfa adıyla çakışıyor',
            formulaOrRefStringEmpty: 'Formül veya başvuru dizesi boş olamaz',
            nameConflict: 'Ad işlev adıyla çakışıyor',
            defaultName: 'TanımlıAd',
        },
        permission: {
            dialog: {
                autoFillErr: 'Bu aralık korumalıdır ve otomatik doldurma izniniz yok. Otomatik doldurmayı kullanmak için lütfen oluşturucu ile iletişime geçin.',
                editErr: 'Bu aralık korumalıdır ve düzenleme izniniz yok. Düzenlemek için lütfen oluşturucu ile iletişime geçin.',
                formulaErr: 'Bu aralık veya başvurulan aralık korumalıdır ve düzenleme izniniz yok. Düzenlemek için lütfen oluşturucu ile iletişime geçin.',
                insertOrDeleteMoveRangeErr: 'Eklenen veya silinen aralık korumalı aralıkla kesişiyor ve bu işlem şimdilik desteklenmiyor.',
                insertRowColErr: 'Bu aralık korumalıdır ve satır/sütun ekleme izniniz yok. Satır ve sütun eklemek için lütfen oluşturucu ile iletişime geçin.',
                manageProtectionErr: 'Çalışma sayfası veya aralık korumasını yönetme izniniz yok. Korumayı yönetmek için lütfen oluşturucu ile iletişime geçin.',
                moveRangeErr: 'Bu aralık korumalıdır ve seçimi taşıma izniniz yok. Seçimi taşımak için lütfen oluşturucu ile iletişime geçin.',
                moveRowColErr: 'Bu aralık korumalıdır ve satır/sütun taşıma izniniz yok. Satır ve sütun taşımak için lütfen oluşturucu ile iletişime geçin.',
                operatorSheetErr: 'Çalışma sayfasında işlem yapma izniniz yok. Çalışma sayfasında işlem yapmak için lütfen oluşturucu ile iletişime geçin.',
                removeRowColErr: 'Bu aralık korumalıdır ve satır/sütun silme izniniz yok. Satır ve sütun silmek için lütfen oluşturucu ile iletişime geçin.',
                setRowColStyleErr: 'Bu aralık korumalıdır ve satır/sütun stili ayarlama izniniz yok. Satır ve sütun stili ayarlamak için lütfen oluşturucu ile iletişime geçin.',
                setStyleErr: 'Bu aralık korumalıdır ve stil ayarlama izniniz yok. Stil ayarlamak için lütfen oluşturucu ile iletişime geçin.',
                workbookEditErr: 'Çalışma kitabını düzenleme izniniz yok. Çalışma kitabını düzenlemek için lütfen oluşturucu ile iletişime geçin.',
            },
        },
        autoFill: {
            copy: 'Hücreyi kopyala',
            series: 'Seriyi doldur',
            formatOnly: 'Yalnızca biçim',
            noFormat: 'Biçimsiz',
        },
        merge: {
            confirm: {
                title: 'Birleştirmeye devam ederseniz yalnızca sol üst hücredeki değer korunur, diğer değerler silinir. Devam etmek istediğinizden emin misiniz?',
                cancel: 'Birleştirmeyi iptal et',
                confirm: 'Birleştirmeye devam et',
                warning: 'Uyarı',
            },
        },
    },
};

export default locale;
