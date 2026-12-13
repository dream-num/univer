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
        mobile: { back: 'Kembali' },
        panel: {
            title: 'Manajemen Komentar',
            empty: 'Belum ada komentar',
            reset: 'Atur ulang filter',
            addComment: 'Tambah komentar',
            solved: 'Terselesaikan',
        },
        editor: {
            placeholder: 'Balas atau tambahkan orang lain dengan @',
            reply: 'Komentar',
            cancelReply: 'Batalkan balasan ke komentar ini',
            cancel: 'Batal',
            save: 'Simpan',
            saveUnconfirmed: 'Komentar belum dipastikan tersimpan. Draf tetap di sini. Tidak ada percobaan ulang otomatis. Periksa utas sebelum mencoba lagi.',
        },
        item: {
            reply: 'Balas',
            showOriginal: 'Lihat komentar asli',
            backToReply: 'Kembali ke balasan',
            deletedComment: 'Komentar dihapus',
            markResolved: 'Tandai sebagai terselesaikan',
            markUnresolved: 'Tandai sebagai belum terselesaikan',
            edit: 'Edit',
            delete: 'Hapus Komentar Ini',
            more: 'Lebih Banyak',
        },
        filter: {
            sheet: {
                all: 'Semua lembar',
                current: 'Lembar saat ini',
            },
            status: {
                all: 'Semua komentar',
                resolved: 'Terselesaikan',
                unsolved: 'Belum terselesaikan',
                concernMe: 'Yang menyangkut saya',
            },
        },
    },
};

export default locale;
