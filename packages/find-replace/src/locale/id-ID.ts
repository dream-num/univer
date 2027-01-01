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
        toolbar: 'Cari & ganti',
        mobile: {
            settings: 'Pengaturan cari dan ganti',
            'settings-title': 'Pengaturan cari dan ganti',
            'previous-match': 'Kecocokan sebelumnya',
            'next-match': 'Kecocokan berikutnya',
            close: 'Tutup cari dan ganti',
        },
        shortcut: {
            'open-find-dialog': 'Buka dialog cari',
            'open-replace-dialog': 'Buka dialog ganti',
            'go-to-next-match': 'Ke hasil berikutnya',
            'go-to-previous-match': 'Ke hasil sebelumnya',
            'focus-selection': 'Fokus pilihan',
            panel: 'Cari & ganti',
        },
        dialog: {
            title: 'Cari',
            find: 'Cari',
            replace: 'Ganti',
            'replace-all': 'Ganti semua',
            'case-sensitive': 'Sensitif huruf',
            'find-placeholder': 'Cari',
            'advanced-finding': 'Pencarian & penggantian lanjutan',
            'replace-placeholder': 'Masukkan String Pengganti',
            'match-the-whole-cell': 'Cocokkan seluruh sel',
            'match-the-whole-word': 'Cocokkan seluruh kata',
            'find-direction': {
                title: 'Arah cari',
                row: 'Cari per baris',
                column: 'Cari per kolom',
            },
            'find-scope': {
                title: 'Rentang cari',
                'current-sheet': 'Lembar saat ini',
                selection: 'Pilihan saat ini',
                workbook: 'Buku kerja',
            },
            'find-by': {
                title: 'Cari berdasarkan',
                value: 'Cari berdasarkan nilai',
                formula: 'Cari rumus',
            },
            'no-match': 'Pencarian selesai tetapi tidak ditemukan kecocokan.',
            'no-result': 'Tidak Ada Hasil',
        },
        replace: {
            'all-success': 'Berhasil mengganti {0} kecocokan',
            'partial-success': 'Berhasil mengganti {0} kecocokan, gagal mengganti {1}',
            'all-failure': 'Penggantian gagal',
            confirm: {
                title: 'Apakah Anda yakin ingin mengganti semua kecocokan?',
            },
        },
        button: {
            confirm: 'OK',
            cancel: 'Batal',
        },
    },
};

export default locale;
