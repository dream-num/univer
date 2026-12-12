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
    'sheets-table-ui': {
        defaultStyleNumber: 'Gaya default {0}',
        customStyleNumber: 'Gaya kustom {0}',
        removeCustomStyle: 'Hapus gaya kustom {0}',
        calculatedColumn: 'Kolom terhitung',
        columnFormula: 'Rumus',
        columnFormulaHint: 'Langsung mengganti {0} sel data, kecuali header dan total. Berhenti mempertahankan sel yang ada. Perubahan dapat diurungkan.',
        applyColumnFormula: 'Terapkan ke seluruh kolom',
        stopColumnFormula: 'Hentikan isi otomatis',
        columnFormulaApplied: 'Pengaturan kolom diterapkan',
        settings: 'Pengaturan tabel',
        showFilterButtons: 'Tampilkan tombol filter',
        columnFilterButtons: 'Tombol filter kolom',
        filterButtonsHint: 'Menyembunyikan tombol mempertahankan kriteria filter yang ada.',
        settingsError: 'Tidak dapat menyimpan. Tabel mungkin telah berubah. Buka kembali pengaturan.',
        title: 'Tabel',
        selectRange: 'Pilih rentang tabel',
        rename: 'Ubah nama tabel',
        renamePlaceholder: 'Masukkan nama tabel',
        updateRange: 'Perbarui Rentang Tabel',
        tableRangeWithMergeError: 'Rentang tabel tidak boleh tumpang tindih dengan sel yang digabungkan',
        tableRangeWithOtherTableError: 'Rentang tabel tidak boleh tumpang tindih dengan tabel lain',
        tableRangeSingleRowError: 'Rentang tabel tidak boleh hanya satu baris',
        updateError: 'Tidak dapat mengatur rentang tabel ke area yang tidak tumpang tindih dengan aslinya dan tidak berada di baris yang sama',
        tableStyle: 'Gaya tabel',
        defaultStyle: 'Gaya Bawaan',
        customStyle: 'Gaya Kustom',
        customTooMore: 'Jumlah tema kustom melebihi batas maksimum, silakan hapus beberapa tema yang tidak diperlukan dan tambahkan lagi',
        setTheme: 'Atur Tema Tabel',
        removeTable: 'Hapus Tabel',
        cancel: 'Batal',
        confirm: 'Konfirmasi',
        header: 'Header',
        footer: 'Footer',
        firstLine: 'Baris pertama',
        secondLine: 'Baris kedua',
        tableNameError: 'Nama tabel tidak boleh mengandung spasi, tidak boleh diawali dengan angka, dan tidak boleh sama dengan nama tabel yang sudah ada',
        columnMenu: {
            'insert-left': 'Sisipkan 1 kolom tabel di kiri',
            'insert-right': 'Sisipkan 1 kolom tabel di kanan',
            delete: 'Hapus kolom tabel',
        },

        sort: {
            'sort-asc': 'Menaik',
            'sort-desc': 'Menurun',
        },

        insert: {
            main: 'Sisipkan tabel',
            row: 'Sisipkan baris tabel',
            col: 'Sisipkan kolom tabel',
        },

        remove: {
            main: 'Hapus tabel',
            row: 'Hapus baris tabel',
            col: 'Hapus kolom tabel',
        },
        condition: {
            string: 'Teks',
            number: 'Angka',
            date: 'Tanggal',

            empty: '(Kosong)',
        },
        string: {
            compare: {
                equal: 'Sama dengan',
                notEqual: 'Tidak sama dengan',
                contains: 'Mengandung',
                notContains: 'Tidak mengandung',
                startsWith: 'Dimulai dengan',
                endsWith: 'Diakhiri dengan',
            },
        },
        number: {
            compare: {
                equal: 'Sama dengan',
                notEqual: 'Tidak sama dengan',
                greaterThan: 'Lebih besar dari',
                greaterThanOrEqual: 'Lebih besar dari atau sama dengan',
                lessThan: 'Kurang dari',
                lessThanOrEqual: 'Kurang dari atau sama dengan',
                between: 'Di antara',
                notBetween: 'Tidak di antara',
                above: 'Di atas',
                below: 'Di bawah',
                topN: 'Teratas {0}',
            },
        },
        date: {
            compare: {
                equal: 'Sama dengan',
                notEqual: 'Tidak sama dengan',
                after: 'Setelah',
                afterOrEqual: 'Setelah atau sama dengan',
                before: 'Sebelum',
                beforeOrEqual: 'Sebelum atau sama dengan',
                between: 'Di antara',
                notBetween: 'Tidak di antara',
                today: 'Hari ini',
                yesterday: 'Kemarin',
                tomorrow: 'Besok',
                thisWeek: 'Minggu ini',
                lastWeek: 'Minggu lalu',
                nextWeek: 'Minggu depan',
                thisMonth: 'Bulan ini',
                lastMonth: 'Bulan lalu',
                nextMonth: 'Bulan depan',
                thisQuarter: 'Kuartal ini',
                lastQuarter: 'Kuartal lalu',
                nextQuarter: 'Kuartal depan',
                thisYear: 'Tahun ini',
                nextYear: 'Tahun depan',
                lastYear: 'Tahun lalu',
                quarter: 'Berdasarkan kuartal',
                month: 'Berdasarkan bulan',
                q1: 'Kuartal pertama',
                q2: 'Kuartal kedua',
                q3: 'Kuartal ketiga',
                q4: 'Kuartal keempat',
                m1: 'Januari',
                m2: 'Februari',
                m3: 'Maret',
                m4: 'April',
                m5: 'Mei',
                m6: 'Juni',
                m7: 'Juli',
                m8: 'Agustus',
                m9: 'September',
                m10: 'Oktober',
                m11: 'November',
                m12: 'Desember',
            },
        },
        filter: {
            'date-hour': 'Jam {0}',
            'date-minute': 'Menit {0}',
            'date-second': 'Detik {0}',
            'unsupported-calendar': 'Kalender ini dipertahankan tetapi tidak dapat diedit. Hapus filter untuk memilih kembali.',
            'search-replace-description': 'Mengganti mengubah semua pilihan di kolom ini. Menambahkan mempertahankan pilihan lain.',
            'replace-search-selection': 'Ganti dengan hasil terpilih',
            'append-search-selection': 'Tambahkan hasil terpilih',
            'clear-selection': 'Hapus pilihan',
            'reselect-date-groups': 'Pilih ulang menurut grup tanggal',
            'reselect-date-groups-description': 'Konfirmasi mengganti seluruh aturan pengecualian. Batal mempertahankan aturan asli.',
            title: 'Filter',
            'by-values': 'Berdasarkan nilai',
            'by-colors': 'Berdasarkan warna',
            'by-conditions': 'Berdasarkan kondisi',
            back: 'Kembali',
            resize: 'Ubah ukuran',
            'filter-by-cell-fill-color': 'Warna isian sel',
            'filter-by-cell-text-color': 'Warna teks sel',
            'filter-by-color-none': 'Kolom ini hanya berisi satu warna',
            'clear-filter': 'Hapus filter',
            cancel: 'Batal',
            confirm: 'Konfirmasi',
            'search-values': 'Cari nilai filter',
            'search-placeholder': 'Gunakan spasi untuk memisahkan kata kunci',
            'input-values-placeholder': 'Masukkan nilai',
            'select-all': 'Pilih Semua',
        },
    },
};

export default locale;
