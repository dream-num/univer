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
    'drawing-ui': {
        ole: {
            progressReading: 'Membaca lampiran…',
            progressUploading: 'Mengunggah lampiran…',
            progressCreating: 'Membuat file online…',
            progressSaving: 'Menyimpan tautan…',
            externalAttachment: 'Lampiran tertaut',
            externalHint: 'File asli yang dirujuk oleh lampiran ini tidak disematkan dalam dokumen. Pratinjau dan unduhan tidak tersedia.',
            missingHint: 'Data lampiran ini tidak ada dalam dokumen. Pratinjau dan unduhan tidak tersedia.',
            unavailableSummary: 'Dokumen ini berisi {0} lampiran yang tidak tersedia. Penanda tempatnya dipertahankan. Arahkan kursor ke ikon peringatan untuk melihat alasannya.',
            rename: 'Ubah nama',
            saveName: 'Simpan nama',
            cancel: 'Batal',
            invalidName: 'Masukkan nama file yang valid dengan maksimal 255 karakter.',
            renameFailed: 'Tidak dapat mengubah nama lampiran ini. Coba lagi.',
            actions: 'Tindakan lampiran',
            linkSaveFailed: 'File online telah dibuat, tetapi tautannya tidak dapat disimpan. Coba simpan tautan lagi.',
            conversionFailed: 'Lampiran ini tidak dapat dikonversi. Silakan coba lagi.',
            converted: 'Konversi selesai',
            open: 'Buka',
            converting: 'Mengonversi…',
            openSlide: 'Buka presentasi online di tab baru',
            openDoc: 'Buka dokumen online di tab baru',
            openSheet: 'Buka spreadsheet online di tab baru',
            convertSlide: 'Konversi menjadi presentasi online',
            convertDoc: 'Konversi menjadi dokumen online',
            convertSheet: 'Konversi menjadi spreadsheet online',
            nativePreviewHint: 'Jika browser tidak dapat menampilkan file ini, unduh file aslinya.',
            attachment: 'Lampiran OLE',
            external: 'File eksternal tidak tersedia',
            missing: 'Data lampiran tidak tersedia',
            opaque: 'Biner OLE asli (dapat diunduh)',
            download: 'Unduh',
            preview: 'Pratinjau',
            remove: 'Hapus',
            failed: 'Tidak dapat membaca lampiran asli. Silakan coba lagi.',
            unsupported: 'Pratinjau tidak tersedia untuk file ini. Anda dapat mengunduh file aslinya.',
        },
        mobile: { close: 'Tutup', more: 'Lebih Banyak' },
        'image-cropper': {
            error: 'Tidak dapat memangkas objek non-gambar.',
        },
        objectListPanel: {
            title: 'Lapisan',
            empty: 'Tidak ada objek',
            showAll: 'Tampilkan semua',
            hideAll: 'Sembunyikan semua',
            lockAll: 'Kunci semua',
            unlockAll: 'Buka kunci semua',
            moveForward: 'Bawa ke depan',
            moveBackward: 'Kirim ke belakang',
            close: 'Tutup',
            show: 'Tampilkan',
            hide: 'Sembunyikan',
            lock: 'Kunci',
            unlock: 'Buka kunci',
            lockHint: 'Kunci untuk mencegah pemilihan tidak sengaja',
            unlockHint: 'Terkunci. Klik untuk membuka kunci',
            name: 'Nama',
            nameInput: 'Nama objek',
            description: 'Deskripsi',
            descriptionPlaceholder: 'Tambahkan deskripsi',
            details: 'Detail',
            locate: 'Temukan',
            expand: 'Bentangkan',
            collapse: 'Ciutkan',
            dragToReorder: 'Seret untuk mengurutkan',
            search: 'Cari objek',
            filterAll: 'Semua',
            filterHidden: 'Tersembunyi',
            filterLocked: 'Terkunci',
            sectionCanvas: 'Lapisan kanvas',
            sectionFloating: 'Lapisan mengambang',
            typeNames: {
                object: 'Objek',
                shape: 'Bentuk',
                connector: 'Konektor',
                image: 'Gambar',
                chart: 'Bagan',
                table: 'Tabel',
                smartArt: 'SmartArt',
                video: 'Video',
                group: 'Grup',
                unit: 'Unit',
                dom: 'DOM',
                text: 'Teks',
                placeholder: 'Placeholder',
                container: 'Kontainer',
            },
            noSelection: 'Pilih objek untuk mengedit detailnya',
        },
        'image-panel': {
            arrange: {
                title: 'Atur',
                forward: 'Bawa ke depan',
                backward: 'Kirim ke belakang',
                front: 'Bawa ke paling depan',
                back: 'Kirim ke paling belakang',
            },
            transform: {
                title: 'Transformasi',
                rotate: 'Putar (°)',
                x: 'X (px)',
                y: 'Y (px)',
                width: 'Lebar (px)',
                height: 'Tinggi (px)',
                lock: 'Kunci rasio (%)',
            },
            crop: {
                cancel: 'Batal',
                apply: 'Selesai',
                title: 'Pangkas',
                start: 'Mulai pangkas',
                mode: 'Bebas',
            },
            group: {
                title: 'Grup',
                group: 'Grupkan',
                unGroup: 'Pisahkan grup',
            },
            align: {
                title: 'Ratakan',
                default: 'Pilih jenis perataan',
                left: 'Rata kiri',
                center: 'Rata tengah',
                right: 'Rata kanan',
                top: 'Rata atas',
                middle: 'Rata tengah',
                bottom: 'Rata bawah',
                horizon: 'Distribusikan secara horizontal',
                vertical: 'Distribusikan secara vertikal',
            },
            null: 'Tidak Ada Objek yang Dipilih',
        },
        'image-text-wrap': {
            title: 'Pembungkus teks',
            square: 'Kotak',
            topAndBottom: 'Atas dan bawah',
            inline: 'Sejajar dengan teks',
            behindText: 'Di belakang teks',
            inFrontText: 'Di depan teks',
            tight: 'Rapat',
            through: 'Menembus',
            polygon: 'Poligon',
        },
    },
};

export default locale;
