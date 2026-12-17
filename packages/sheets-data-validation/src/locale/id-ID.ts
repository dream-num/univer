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
    'sheets-data-validation': {
        operators: {
            between: 'Antara',
            greaterThan: 'Lebih besar dari',
            greaterThanOrEqual: 'Lebih besar dari atau sama dengan',
            lessThan: 'Kurang dari',
            lessThanOrEqual: 'Kurang dari atau sama dengan',
            equal: 'Sama dengan',
            notEqual: 'Tidak sama dengan',
            notBetween: 'Tidak antara',
        },
        ruleName: {
            between: '{2} di antara {0} dan {1}',
            greaterThan: '{2} lebih besar dari {0}',
            greaterThanOrEqual: '{2} lebih besar dari atau sama dengan {0}',
            lessThan: '{2} kurang dari {0}',
            lessThanOrEqual: '{2} kurang dari atau sama dengan {0}',
            equal: '{2} sama dengan {0}',
            notEqual: '{2} tidak sama dengan {0}',
            notBetween: '{2} tidak di antara {0} dan {1}',
            legal: 'Tipe {0} yang valid',
        },
        errorMsg: {
            between: 'Nilai harus di antara {0} dan {1}',
            greaterThan: 'Nilai harus lebih besar dari {0}',
            greaterThanOrEqual: 'Nilai harus lebih besar dari atau sama dengan {0}',
            lessThan: 'Nilai harus kurang dari {0}',
            lessThanOrEqual: 'Nilai harus kurang dari atau sama dengan {0}',
            equal: 'Nilai harus sama dengan {0}',
            notEqual: 'Nilai harus tidak sama dengan {0}',
            notBetween: 'Nilai harus tidak di antara {0} dan {1}',
            legal: 'Nilai harus tipe {0} yang valid',
        },
        date: {
            operators: {
                between: 'Antara',
                greaterThan: 'Setelah',
                greaterThanOrEqual: 'Pada atau setelah',
                lessThan: 'Sebelum',
                lessThanOrEqual: 'Pada atau sebelum',
                equal: 'Sama dengan',
                notEqual: 'Tidak sama dengan',
                notBetween: 'Tidak antara',
            },
            ruleName: {
                between: '{2} antara {0} dan {1}',
                greaterThan: '{2} setelah {0}',
                greaterThanOrEqual: '{2} pada atau setelah {0}',
                lessThan: '{2} sebelum {0}',
                lessThanOrEqual: '{2} pada atau sebelum {0}',
                equal: '{2} adalah {0}',
                notEqual: '{2} bukan {0}',
                notBetween: '{2} tidak antara {0} dan {1}',
                legal: 'tanggal yang valid',
            },
            errorMsg: {
                between: 'Nilai harus tanggal yang valid dan di antara {0} dan {1}',
                greaterThan: 'Nilai harus tanggal yang valid dan setelah {0}',
                greaterThanOrEqual: 'Nilai harus tanggal yang valid dan pada atau setelah {0}',
                lessThan: 'Nilai harus tanggal yang valid dan sebelum {0}',
                lessThanOrEqual: 'Nilai harus tanggal yang valid dan pada atau sebelum {0}',
                equal: 'Nilai harus tanggal yang valid dan {0}',
                notEqual: 'Nilai harus tanggal yang valid dan bukan {0}',
                notBetween: 'Nilai harus tanggal yang valid dan tidak antara {0} dan {1}',
                legal: 'Nilai harus tanggal yang valid',
            },
            title: 'Tanggal',
        },
        time: {
            title: 'Waktu',
        },
        textLength: {
            errorMsg: {
                between: 'Panjang teks harus di antara {0} dan {1}',
                greaterThan: 'Panjang teks harus lebih besar dari {0}',
                greaterThanOrEqual: 'Panjang teks harus lebih besar dari atau sama dengan {0}',
                lessThan: 'Panjang teks harus kurang dari {0}',
                lessThanOrEqual: 'Panjang teks harus kurang dari atau sama dengan {0}',
                equal: 'Panjang teks harus {0}',
                notEqual: 'Panjang teks harus tidak sama dengan {0}',
                notBetween: 'Panjang teks harus tidak di antara {0} dan {1}',
            },
            title: 'Panjang teks',
        },
        custom: {
            ruleName: 'Rumus kustom adalah {0}',
            title: 'Rumus kustom',
            error: 'Konten sel ini melanggar aturan validasinya',
        },
        validFail: {
            value: 'Harap masukkan nilai',
            number: 'Harap masukkan angka atau rumus',
            formula: 'Harap masukkan rumus',
            date: 'Harap masukkan tanggal atau rumus',
            time: 'Harap masukkan waktu atau rumus',
            list: 'Harap masukkan opsi',
            listInvalid: 'Sumber daftar harus berupa daftar yang dipisahkan atau referensi ke satu baris atau kolom',
            checkboxEqual: 'Masukkan nilai yang berbeda untuk konten sel yang dicentang dan tidak dicentang',
            listIntersects: 'Rentang yang dipilih tidak boleh berpotongan dengan cakupan aturan',
            primitive: 'Rumus tidak diizinkan untuk nilai kustom yang dicentang dan tidak dicentang',
        },
        any: {
            title: 'Nilai apa saja',
            error: 'Konten sel ini melanggar aturan validasi',
        },
        list: {
            title: 'Dropdown',
            name: 'Nilai mengandung satu dari rentang',
            error: 'Input harus berada dalam rentang yang ditentukan',
        },
        listMultiple: {
            title: 'Dropdown-Multiple',
        },
        decimal: {
            title: 'Angka',
        },
        whole: {
            title: 'Bilangan bulat',
        },
        checkbox: {
            title: 'Kotak centang',
            error: 'Konten sel ini melanggar aturan validasinya',
        },
        permission: {
            dialog: {
                setStyleErr: 'Rentang ini dilindungi, dan Anda tidak memiliki izin untuk mengatur gaya. Untuk mengatur gaya, silakan hubungi pembuatnya.',
            },
        },
    },
};

export default locale;
