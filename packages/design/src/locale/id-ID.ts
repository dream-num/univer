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
    design: {
        Accessibility: {
            notifications: 'Notifikasi',
            clearInput: 'Hapus input',
            closeBadge: 'Tutup lencana',
            close: 'Tutup',
            menu: 'Menu',
            previous: 'Sebelumnya',
            next: 'Berikutnya',
            imageGallery: 'Galeri gambar',
            image: 'Gambar {0} dari {1}',
            zoomIn: 'Perbesar',
            zoomOut: 'Perkecil',
            resetZoom: 'Atur ulang zoom',
            increment: 'Tambah',
            decrement: 'Kurangi',
        },
        Confirm: {
            cancel: 'Batal',
            confirm: 'OK',
        },
        CascaderList: {
            empty: 'Tidak ada',
        },
        Calendar: {
            year: 'Tahun',
            weekDays: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
            months: [
                'Jan',
                'Feb',
                'Mar',
                'Apr',
                'Mei',
                'Jun',
                'Jul',
                'Agu',
                'Sep',
                'Okt',
                'Nov',
                'Des',
            ],
            ariaLabels: {
                previousMonth: 'Bulan sebelumnya',
                nextMonth: 'Bulan berikutnya',
                selectYear: 'Pilih tahun',
                selectMonth: 'Pilih bulan',
            },
        },
        ColorPicker: {
            hue: 'Rona',
            opacity: 'Opasitas',
            spectrum: 'Spektrum warna',
            more: 'Warna Lainnya',
            cancel: 'Batal',
            confirm: 'OK',
        },
        GradientColorPicker: {
            add: 'Tambahkan titik gradien',
            linear: 'Linear',
            radial: 'Radial',
            angular: 'Angular',
            diamond: 'Berlian',
            offset: 'Offset',
            angle: 'Sudut',
            delete: 'Hapus',
            transparency: 'Transparansi',
        },
    },
};

export default locale;
