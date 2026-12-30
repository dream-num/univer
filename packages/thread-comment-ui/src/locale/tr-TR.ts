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
    'thread-comment-ui': {
        mobile: { back: 'Geri' },
        panel: {
            title: 'Yorum Yönetimi',
            empty: 'Henüz yorum yok',
            reset: 'Filtreyi Sıfırla',
            addComment: 'Yorum ekle',
            solved: 'Çözüldü',
        },
        editor: {
            placeholder: 'Yanıtla veya @ ile başkalarını ekle',
            reply: 'Yorum',
            cancelReply: 'Hedefli yanıtı iptal et',
            cancel: 'İptal',
            save: 'Kaydet',
            saveUnconfirmed: 'Kaydetme onaylanamadı. Taslağınız hâlâ burada. Otomatik olarak yeniden denenmeyecek. Tekrar denemeden önce yorum dizisini kontrol edin.',
        },
        item: {
            reply: 'Yanıtla',
            showOriginal: 'Özgün yorumu göster',
            backToReply: 'Yanıta dön',
            deletedComment: 'Silinen yorum',
            markResolved: 'Çözüldü olarak işaretle',
            markUnresolved: 'Çözülmedi olarak işaretle',
            edit: 'Düzenle',
            delete: 'Bu Yorumu Sil',
            more: 'Daha fazla',
        },
        filter: {
            sheet: {
                all: 'Tüm sayfalar',
                current: 'Geçerli sayfa',
            },
            status: {
                all: 'Tüm yorumlar',
                resolved: 'Çözüldü',
                unsolved: 'Çözülmedi',
                concernMe: 'Beni ilgilendiren',
            },
        },
    },
};

export default locale;
