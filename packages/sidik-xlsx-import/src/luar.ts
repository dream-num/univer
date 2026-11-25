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

import type { ICellData, IWorksheetData } from '@univerjs/core';
import { CellValueType, WorksheetHiddenState } from '@univerjs/core';
import type { NilaiCache, TautanLuar } from './paket';

/**
 * Tautan ke buku kerja lain (external links): Univer tidak mendukungnya, jadi `[1]DATABASE!$K$32` menjadi #NAME?.
 * Excel menyimpan nilai terakhir sel-sel yang dirujuk (cache) di xl/externalLinks/. Di sini nilai itu dibawa sebagai
 * lembar TERSEMBUNYI berisi nilai saja, lalu rujukan di nama terdefinisi dan rumus diarahkan ke lembar itu.
 * Sel yang tidak ada di cache dibiarkan kosong; tidak ada nilai yang dikarang.
 */

/** Batas nama sheet Excel/Univer. */
const BATAS_NAMA_SHEET = 31;
const NAMA_TERLARANG = /[\/?*[\]:']/g;

/** Kunci peta rujukan: nomor tautan + nama lembar luar (nama sheet tidak peka huruf besar/kecil). */
const kunciRujukan = (nomor: number, nama: string) => `${nomor}|${nama.toLowerCase()}`;

export interface LembarCacheDibuat {
    id: string;
    nama: string;
    data: Partial<IWorksheetData>;
}

export interface HasilTautanLuar {
    lembar: LembarCacheDibuat[];
    /** kunciRujukan(nomor, nama lembar luar) -> nama lembar cache di workbook. */
    peta: Map<string, string>;
    selCache: number;
    selDilewati: number;
}

export interface OpsiTautanLuar {
    idBuku: string;
    /** Nama semua lembar asli, supaya nama lembar cache tidak bentrok. */
    namaAda: string[];
    date1904: boolean;
}

function namaLembarCache(nomor: number, nama: string, dipakai: Set<string>): string {
    const dasar = `_LUAR${nomor}_${nama.replace(NAMA_TERLARANG, '_')}`;
    let calon = dasar.slice(0, BATAS_NAMA_SHEET).trimEnd();
    for (let n = 2; dipakai.has(calon.toLowerCase()); n++) {
        const akhiran = `~${n}`;
        calon = `${dasar.slice(0, BATAS_NAMA_SHEET - akhiran.length).trimEnd()}${akhiran}`;
    }
    dipakai.add(calon.toLowerCase());
    return calon;
}

function nilaiSel(n: NilaiCache, date1904: boolean): ICellData | null {
    switch (n.jenis) {
        case 'angka':
            return { v: n.nilai, t: CellValueType.NUMBER };
        case 'teks':
        case 'galat': // sama dengan sel biasa: galat disimpan sebagai teks "#VALUE!" (lihat nilaiDariJs di konversi.ts)
            return { v: n.nilai, t: CellValueType.STRING };
        case 'boolean':
            return { v: n.nilai ? 1 : 0, t: CellValueType.BOOLEAN };
        case 'tanggal': {
            // ISO 8601 tanpa zona = waktu dinding; baca sebagai UTC supaya nomor seri tidak bergeser.
            const ms = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/.test(n.nilai) ? n.nilai : `${n.nilai}Z`);
            if (!Number.isFinite(ms)) return null;
            const serial = ms / 86400000 + 25569;
            return { v: date1904 ? serial - 1462 : serial, t: CellValueType.NUMBER };
        }
        default:
            return null;
    }
}

export function bangunTautanLuar(tautan: TautanLuar[], opsi: OpsiTautanLuar): HasilTautanLuar {
    const dipakai = new Set(opsi.namaAda.map((n) => n.toLowerCase()));
    const hasil: HasilTautanLuar = { lembar: [], peta: new Map(), selCache: 0, selDilewati: 0 };
    for (const t of tautan) {
        hasil.selDilewati += t.selDilewati;
        for (const l of t.lembar) {
            const cellData: Record<number, Record<number, ICellData>> = {};
            let barisMaks = 0;
            let kolomMaks = 0;
            let jumlah = 0;
            for (const s of l.sel) {
                const isi = nilaiSel(s.nilai, opsi.date1904);
                if (!isi) {
                    hasil.selDilewati++;
                    continue;
                }
                (cellData[s.baris] ??= {})[s.kolom] = isi;
                barisMaks = Math.max(barisMaks, s.baris);
                kolomMaks = Math.max(kolomMaks, s.kolom);
                jumlah++;
            }
            if (jumlah === 0) continue;
            const nama = namaLembarCache(t.nomor, l.nama, dipakai);
            const id = `${opsi.idBuku}-luar-${hasil.lembar.length + 1}`;
            hasil.peta.set(kunciRujukan(t.nomor, l.nama), nama);
            hasil.selCache += jumlah;
            hasil.lembar.push({
                id,
                nama,
                data: {
                    id,
                    name: nama,
                    hidden: WorksheetHiddenState.HIDDEN,
                    rowCount: Math.max(barisMaks + 201, 1000),
                    columnCount: Math.max(kolomMaks + 21, 26),
                    cellData,
                },
            });
        }
    }
    return hasil;
}

/**
 * Salah satu dari: teks string ("...", dilewati), `'[N]Lembar'!` (dikutip, '' = apostrof), atau `[N]Lembar!` (tanpa kutip).
 * Hanya awalan lembar yang diganti; alamat sel/rentang sesudah `!` tidak disentuh.
 */
const POLA_RUJUKAN_LUAR = /"(?:[^"]|"")*"|'\[(\d+)\]((?:[^']|'')+)'!|\[(\d+)\]([^\s'"!\][(){}+\-*/^&=<>,;:%]+)!/g;
const POLA_TEKS = /"(?:[^"]|"")*"/g;

export interface HasilTulisUlang {
    teks: string;
    /** Jumlah awalan `[N]Lembar!` yang diarahkan ke lembar cache. */
    jumlah: number;
    /** Masih ada `[N]` di luar string literal (tautan tanpa cache, 3D, atau nama luar `[N]!Nama`). */
    sisa: boolean;
}

export function tulisUlangRujukanLuar(teks: string, peta: Map<string, string>): HasilTulisUlang {
    if (!/\[\d+\]/.test(teks)) return { teks, jumlah: 0, sisa: false };
    let jumlah = 0;
    const hasil = teks.replace(POLA_RUJUKAN_LUAR, (semua, nomorKutip?: string, namaKutip?: string, nomorPolos?: string, namaPolos?: string) => {
        if (semua.startsWith('"')) return semua;
        const nama = nomorKutip !== undefined ? (namaKutip ?? '').replace(/''/g, '\'') : (namaPolos ?? '');
        const cache = peta.get(kunciRujukan(Number(nomorKutip ?? nomorPolos), nama));
        if (!cache) return semua;
        jumlah++;
        return `'${cache}'!`;
    });
    return { teks: hasil, jumlah, sisa: /\[\d+\]/.test(hasil.replace(POLA_TEKS, '')) };
}
