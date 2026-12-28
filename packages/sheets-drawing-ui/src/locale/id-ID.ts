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
    'sheets-drawing-ui': {
        title: 'Gambar',
        backgroundImage: {
            title: 'Gambar latar belakang',
            add: 'Tambahkan gambar latar belakang',
            delete: 'Hapus gambar latar belakang',
        },
        uploadLoading: {
            loading: 'Memuat..., tersisa',
        },

        upload: {
            float: 'Gambar mengambang',
            cell: 'Gambar sel',
        },

        panel: {
            title: 'Edit gambar',
        },

        save: {
            title: 'Simpan Gambar Sel',
            menuLabel: 'Simpan gambar sel',
            imageCount: 'Jumlah Gambar',
            fileNameConfig: 'Nama File',
            useRowCol: 'Gunakan Alamat Sel (A1, B2...)',
            useColumnValue: 'Gunakan Nilai Kolom',
            selectColumn: 'Pilih Kolom',
            cancel: 'Batal',
            confirm: 'Simpan',
            saving: 'Menyimpan...',
            error: 'Gagal menyimpan gambar sel',
        },
        'image-popup': {
            delete: 'Hapus',
            edit: 'Edit',
            crop: 'Pangkas',
            reset: 'Atur ulang ukuran',
            flipH: 'Balik horizontal',
            flipV: 'Balik vertikal',
        },
        'update-status': {
            exceedMaxSize: 'Ukuran gambar melebihi batas, batasnya adalah {0}M',
            invalidImageType: 'Tipe gambar tidak valid',
            exceedMaxCount: 'Hanya {0} gambar yang dapat diunggah dalam satu waktu',
            invalidImage: 'Gambar tidak valid',
        },
        'image-transparency': {
            title: 'Transparansi',
        },
        'drawing-anchor': {
            title: 'Properti Jangkar',
            both: 'Pindah dan ukur bersama sel',
            position: 'Pindah tapi tidak ukur bersama sel',
            none: 'Jangan pindah atau ukur bersama sel',
        },
        'cell-image': {
            pasteTitle: 'Tempel sebagai gambar sel',
            pasteContent: 'Menempel gambar sel akan menimpa konten yang ada di sel, lanjutkan menempel',
        },
        permission: {
            dialog: {
                editErr: 'Anda tidak memiliki izin untuk mengedit objek di lembar kerja ini. Jika perlu mengeditnya, hubungi pembuatnya.',
            },
        },
        shortcut: {
            'drawing-view': 'Tampilan gambar',
            'drawing-move-down': 'Pindahkan gambar ke bawah',
            'drawing-move-up': 'Pindahkan gambar ke atas',
            'drawing-move-left': 'Pindahkan gambar ke kiri',
            'drawing-move-right': 'Pindahkan gambar ke kanan',
            'drawing-delete': 'Hapus gambar',
        },
    },
};

export default locale;
