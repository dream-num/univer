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
    'docs-drawing-ui': {
        title: 'Gambar',
        upload: {
            float: 'Sisipkan gambar',
        },
        shape: {
            insert: {
                title: 'Sisipkan bentuk',
                rectangle: 'Sisipkan persegi panjang',
                ellipse: 'Sisipkan elips',
            },
        },
        panel: {
            title: 'Edit gambar',
        },
        'image-popup': {
            delete: 'Hapus',
            edit: 'Edit',
            crop: 'Pangkas',
            reset: 'Atur ulang ukuran',
        },
        'image-text-wrap': {
            title: 'Pembungkus teks',
            wrappingStyle: 'Gaya pembungkus',
            square: 'Kotak',
            topAndBottom: 'Atas dan bawah',
            inline: 'Sejajar dengan teks',
            behindText: 'Di belakang teks',
            inFrontText: 'Di depan teks',
            tight: 'Rapat',
            through: 'Menembus',
            polygon: 'Poligon',
            wrapText: 'Bungkus teks',
            bothSide: 'Kedua sisi',
            leftOnly: 'Kiri saja',
            rightOnly: 'Kanan saja',
            distanceFromText: 'Jarak dari teks',
            top: 'Atas(px)',
            left: 'Kiri(px)',
            bottom: 'Bawah(px)',
            right: 'Kanan(px)',
        },
        'image-position': {
            title: 'Posisi',
            horizontal: 'Horizontal',
            vertical: 'Vertikal',
            absolutePosition: 'Posisi absolut(px)',
            toTheRightOf: 'di sebelah kanan',
            bellow: 'di bawah',
            options: 'Opsi',
            moveObjectWithText: 'Pindahkan objek dengan teks',
            column: 'Kolom',
            margin: 'Margin',
            page: 'Halaman',
            line: 'Baris',
            paragraph: 'Paragraf',
        },
        'update-status': {
            exceedMaxSize: 'Ukuran gambar melebihi batas, batasnya adalah {0}M',
            invalidImageType: 'Jenis gambar tidak valid',
            exceedMaxCount: 'Hanya {0} gambar yang dapat diunggah dalam satu waktu',
            invalidImage: 'Gambar tidak valid',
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
