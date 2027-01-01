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
    'sheets-filter-ui': {
        toolbar: {
            'smart-toggle-filter-tooltip': 'Aktifkan/Nonaktifkan filter',
            'clear-filter-criteria': 'Hapus kondisi filter',
            're-calc-filter-conditions': 'Hitung ulang kondisi filter',
        },
        shortcut: {
            'smart-toggle-filter': 'Aktifkan/Nonaktifkan filter',
        },
        permission: {
            filterErr: 'Rentang dilindungi, dan Anda tidak memiliki izin untuk memfilter. Untuk memfilter, hubungi pembuat.',
        },
        panel: {
            'clear-filter': 'Hapus filter',
            cancel: 'Batal',
            confirm: 'Konfirmasi',
            mobile: {
                resize: 'Ubah ukuran panel filter',
                back: 'Kembali',
                column: 'Kolom {0}',
                'previous-column': 'Kolom sebelumnya',
                'next-column': 'Kolom berikutnya',
            },
            'by-values': 'Berdasarkan nilai',
            'by-colors': 'Berdasarkan warna',
            'filter-by-cell-fill-color': 'Filter berdasarkan warna isi sel',
            'filter-by-cell-text-color': 'Filter berdasarkan warna teks sel',
            'filter-by-color-none': 'Kolom hanya berisi satu warna',
            'by-conditions': 'Berdasarkan kondisi',
            'filter-only': 'Hanya Filter',
            'search-placeholder': 'Gunakan spasi untuk memisahkan kata kunci',
            'select-all': 'Pilih Semua',
            'clear-selection': 'Hapus pilihan',
            'selection-count': '{0} dari {1} dipilih',
            'date-hour': 'Jam {0}',
            'date-minute': 'Menit {0}',
            'date-second': 'Detik {0}',
            'unsupported-calendar': 'Kalender ini dipertahankan tetapi tidak dapat diedit. Hapus filter untuk memilih kembali.',
            'search-replace-description': 'Mengganti mengubah semua pilihan di kolom ini. Menambahkan mempertahankan pilihan lain.',
            'replace-search-selection': 'Ganti dengan hasil terpilih',
            'append-search-selection': 'Tambahkan hasil terpilih',
            'input-values-placeholder': 'Masukkan Nilai',
            and: 'DAN',
            or: 'ATAU',
            empty: '(kosong)',
            '?': 'Gunakan "?" untuk mewakili satu karakter.',
            '*': 'Gunakan "*" untuk mewakili banyak karakter.',
        },
        conditions: {
            none: 'Tidak ada',
            empty: 'Kosong',
            'not-empty': 'Tidak kosong',
            'text-contains': 'Teks mengandung',
            'does-not-contain': 'Teks tidak mengandung',
            'starts-with': 'Teks dimulai dengan',
            'ends-with': 'Teks diakhiri dengan',
            equals: 'Teks sama dengan',
            'greater-than': 'Lebih besar dari',
            'greater-than-or-equal': 'Lebih besar dari atau sama dengan',
            'less-than': 'Lebih kecil dari',
            'less-than-or-equal': 'Lebih kecil dari atau sama dengan',
            equal: 'Sama dengan',
            'not-equal': 'Tidak sama dengan',
            between: 'Di antara',
            'not-between': 'Tidak di antara',
            custom: 'Kustom',
        },
        date: {
            1: 'Januari',
            2: 'Februari',
            3: 'Maret',
            4: 'April',
            5: 'Mei',
            6: 'Juni',
            7: 'Juli',
            8: 'Agustus',
            9: 'September',
            10: 'Oktober',
            11: 'November',
            12: 'Desember',
        },
        sync: {
            title: 'Filter terlihat oleh semua orang',
            statusTips: {
                on: 'Jika diaktifkan, semua kolaborator akan melihat hasil filter',
                off: 'Jika dinonaktifkan, hanya Anda yang akan melihat hasil filter',
            },
            switchTips: {
                on: '"Filter terlihat oleh semua orang" diaktifkan, semua kolaborator akan melihat hasil filter',
                off: '"Filter terlihat oleh semua orang" dinonaktifkan, hanya Anda yang akan melihat hasil filter',
            },
        },
    },
};

export default locale;
