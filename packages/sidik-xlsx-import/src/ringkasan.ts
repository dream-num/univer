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

import type { Hitungan } from './konversi';
import type { InfoPaket } from './paket';

export interface FiturImpor {
    kode: string;
    label: string;
    jumlah: number;
}

/** Hasil membawa cache tautan luar (xl/externalLinks) sebagai lembar tersembunyi. */
export interface RingkasanTautanLuar {
    /** Lembar tersembunyi `_LUAR{N}_{nama}` yang dibuat (tidak dihitung di jumlahLembar atau lembarTersembunyi). */
    lembarCache: number;
    /** Sel bernilai di semua lembar cache. */
    selCache: number;
    /** Awalan `[N]Lembar!` di rumus sel dan nama terdefinisi yang diarahkan ke lembar cache. */
    rujukanDitulis: number;
    /** Rumus sel yang masih menunjuk buku kerja lain tanpa cache (hasilnya tetap galat). */
    rumusTersisa: number;
}

export interface RingkasanImpor {
    jumlahLembar: number;
    lembarTersembunyi: number;
    selTerisi: number;
    rumus: number;
    rumusArray: number;
    /** Formulas without a cached result in the file; their values only exist after a recalculation. */
    rumusTanpaCache: number;
    merge: number;
    namaTerdefinisi: number;
    /** Optional so that summaries built by hand elsewhere keep compiling. */
    tautanLuar?: RingkasanTautanLuar;
    /** Features that are converted and drawn by Studio like Excel (conditional formatting, data validation, links, notes, images). */
    tampil?: FiturImpor[];
    /** Features present in the file that are NOT converted (the cell content stays, the feature is gone). */
    tidakTerbawa: FiturImpor[];
    /** Features that are converted in a simplified form. */
    disederhanakan: FiturImpor[];
}

function hitungEntri(entri: string[], pola: RegExp): number {
    return entri.reduce((n, e) => (pola.test(e) ? n + 1 : n), 0);
}

export function ringkasImpor(h: Hitungan, paket: InfoPaket | null, lembarTersembunyi = 0): RingkasanImpor {
    const entri = paket?.entri ?? [];
    const media = hitungEntri(entri, /^xl\/media\//);
    const objekGambar = hitungEntri(entri, /^xl\/drawings\/drawing\d+\.xml$/);
    const grafik = hitungEntri(entri, /^xl\/charts\/chart\d+\.xml$/);
    const tautanLuar = hitungEntri(entri, /^xl\/externalLinks\/externalLink\d+\.xml$/);
    const pivot = hitungEntri(entri, /^xl\/pivotTables\/pivotTable\d+\.xml$/);
    const kontrolForm = hitungEntri(entri, /^xl\/(ctrlProps|activeX)\//);
    const makro = entri.includes('xl/vbaProject.bin') ? 1 : 0;
    const areaCetak = (paket?.nama ?? []).filter((n) => /^_xlnm\.Print_(Area|Titles)$/.test(n.nama)).length;

    const baca = h.kayaDibaca;
    const kandidatTampil: FiturImpor[] = [
        { kode: 'kondisional', label: 'Format bersyarat (aturan)', jumlah: h.kondisionalDibawa },
        { kode: 'validasi', label: 'Validasi data (daftar pilihan, batas isian)', jumlah: h.validasiDibawa },
        { kode: 'tautan', label: 'Hyperlink (http, https, mailto, dan ke lembar lain)', jumlah: h.tautanDibawa },
        { kode: 'catatan', label: 'Catatan sel (baca saja)', jumlah: h.catatanDibawa },
        { kode: 'gambar', label: 'Gambar / logo (baca saja)', jumlah: h.gambarDibawa },
        { kode: 'proteksi', label: 'Proteksi lembar (sel terkunci baca saja; super admin: Buka proteksi)', jumlah: h.lembarDilindungiDibawa },
        { kode: 'filter', label: 'Filter otomatis (tombol filter dan urutkan di baris judul)', jumlah: h.filterOtomatisDibawa },
    ];

    const kandidatTidakTerbawa: FiturImpor[] = [
        { kode: 'kondisional', label: baca ? 'Aturan format bersyarat yang belum didukung (aturan lain tampil)' : 'Format bersyarat (conditional formatting)', jumlah: h.kondisional },
        { kode: 'validasi', label: baca ? 'Validasi data yang belum didukung (aturan lain tampil)' : 'Validasi data (daftar pilihan, batas isian)', jumlah: h.validasiData },
        { kode: 'tautan', label: 'Hyperlink yang tidak dibawa (bukan http/https/mailto, berkas lokal, tujuan tidak ada, atau sel bukan teks)', jumlah: baca ? h.tautan : 0 },
        { kode: 'gambar', label: baca ? 'Gambar yang tidak bisa ditampilkan (EMF/WMF, tertaut, atau terlalu besar)' : 'Gambar / logo', jumlah: baca ? h.gambar : media || h.gambar },
        { kode: 'objek', label: 'Objek gambar (bentuk, kotak teks)', jumlah: baca ? h.objekDilewati : objekGambar },
        { kode: 'batas', label: 'Fitur tampilan yang dipotong karena melewati batas pengaman ukuran atau jumlah (nilai dan rumus tetap diimpor)', jumlah: h.kayaBatas },
        { kode: 'grafik', label: 'Grafik', jumlah: grafik },
        { kode: 'proteksi', label: 'Proteksi lembar', jumlah: h.lembarDilindungi - h.lembarDilindungiDibawa },
        { kode: 'nama-dilewati', label: 'Nama terdefinisi (rujukan rusak, buku kerja lain, atau lembar tak dikenal)', jumlah: h.namaDilewati },
        { kode: 'tautan-luar', label: 'Tautan ke buku kerja lain (external links): koneksi tidak dibawa, hanya nilai cache-nya', jumlah: tautanLuar },
        { kode: 'tautan-luar-tersisa', label: 'Rumus yang masih menunjuk buku kerja lain tanpa cache (hasilnya galat)', jumlah: h.rumusLuarTersisa },
        { kode: 'makro', label: 'Makro VBA (tidak dijalankan di Studio; tetap ikut saat diunduh)', jumlah: makro },
        { kode: 'pivot', label: 'Tabel pivot', jumlah: pivot },
        { kode: 'kontrol', label: 'Kontrol formulir / ActiveX', jumlah: kontrolForm },
        { kode: 'catatan', label: baca ? 'Catatan sel yang tidak terbaca' : 'Catatan sel (komentar)', jumlah: h.catatanSel },
        { kode: 'tabel', label: 'Tabel Excel (gaya dan filter tabel)', jumlah: h.tabel },
        { kode: 'filter', label: 'Filter otomatis (AutoFilter)', jumlah: h.filterOtomatis - h.filterOtomatisDibawa },
        { kode: 'cetak', label: 'Area atau judul cetak', jumlah: areaCetak },
    ];

    const kandidatSederhana: FiturImpor[] = [
        { kode: 'irisan-implisit', label: 'Rumus berisi satu rentang di satu sel diberi operator @ (irisan implisit seperti Excel), supaya tidak #SPILL!', jumlah: h.irisanImplisit },
        { kode: 'tautan-luar-cache', label: 'Rujukan ke buku kerja lain diarahkan ke lembar tersembunyi berisi nilai cache (nilai terakhir di berkas)', jumlah: h.rujukanLuarDitulis },
        { kode: 'teks-kaya', label: 'Teks kaya (gaya per kata) jadi teks polos', jumlah: h.teksKaya },
        { kode: 'hyperlink', label: 'Hyperlink: teks dibawa, tautannya tidak', jumlah: baca ? 0 : h.tautan },
        { kode: 'isian-pola', label: 'Isian pola (arsir) tidak digambar', jumlah: h.isianPola },
        { kode: 'isian-gradien', label: 'Isian gradien jadi satu warna', jumlah: h.isianGradien },
        { kode: 'indentasi', label: 'Indentasi sel tidak dibawa', jumlah: h.indentasi },
        { kode: 'susut-muat', label: 'Susutkan agar muat (shrink to fit) tidak dibawa', jumlah: h.susutMuat },
    ];

    return {
        jumlahLembar: h.lembar,
        lembarTersembunyi,
        selTerisi: h.selTerisi,
        rumus: h.rumus,
        rumusArray: h.rumusArray,
        rumusTanpaCache: h.rumusTanpaCache,
        merge: h.merge,
        namaTerdefinisi: h.namaTerdefinisi,
        tautanLuar: { lembarCache: h.lembarCacheLuar, selCache: h.selCacheLuar, rujukanDitulis: h.rujukanLuarDitulis, rumusTersisa: h.rumusLuarTersisa },
        tampil: kandidatTampil.filter((f) => f.jumlah > 0),
        tidakTerbawa: kandidatTidakTerbawa.filter((f) => f.jumlah > 0),
        disederhanakan: kandidatSederhana.filter((f) => f.jumlah > 0),
    };
}
