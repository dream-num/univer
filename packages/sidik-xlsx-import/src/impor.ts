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

import type { IWorkbookData } from '@univerjs/core';
import type { JenisBerkas } from './deteksi';
import type { RingkasanImpor } from './ringkasan';
import { deteksiBerkas, PESAN_JENIS } from './deteksi';
import { bacaFiturKaya } from './kaya';
import { konversiWorkbook } from './konversi';
import { bacaInfoPaket } from './paket';
import { ringkasImpor } from './ringkasan';
import { bacaPaletTema } from './warna';
import { bacaZipPenuh, tulisZip } from './zip-tulis';

export interface BerkasMasuk {
    nama: string;
    bytes: Uint8Array;
}

export interface ImporBerhasil {
    status: 'ok';
    nama: string;
    ukuran: number;
    data: IWorkbookData;
    /** Byte berkas asli (hanya berkas yang dibuka lewat Impor), dipegang di memori sesi supaya unduhan menambal berkas asli. */
    bytes?: Uint8Array;
    ringkasan: RingkasanImpor;
    /**
     * 'NO_CALCULATION': every formula has its cached value, show exactly what Excel saved (edits still recalculate dependents).
     * 'WHEN_EMPTY': some formulas have no cached value, so the engine must compute those on load.
     */
    modeHitung: 'NO_CALCULATION' | 'WHEN_EMPTY';
}

export interface ImporDitolak {
    status: 'ditolak';
    nama: string;
    ukuran: number;
    jenis: Exclude<JenisBerkas, 'xlsx'>;
    pesan: string;
}

export interface ImporGalat {
    status: 'galat';
    nama: string;
    ukuran: number;
    pesan: string;
}

export type HasilImpor = ImporBerhasil | ImporDitolak | ImporGalat;

export interface ExcelJsModul {
    // eslint-disable-next-line ts/no-explicit-any
    Workbook: new () => any;
}

let modulExcelJs: Promise<ExcelJsModul> | undefined;

/** ExcelJS is ~900 KB minified: load it only when the first file is dropped. */
export function muatExcelJs(): Promise<ExcelJsModul> {
    modulExcelJs ??= import('exceljs').then((m) => {
        const mod = m as unknown as { default?: ExcelJsModul } & ExcelJsModul;
        return mod.default?.Workbook ? mod.default : mod;
    });
    return modulExcelJs;
}

let urutanId = 0;

function idBukuKerja(): string {
    urutanId += 1;
    return `sidik-impor-${urutanId}`;
}

/** Penanda gaya font yang dimatikan secara eksplisit: `<b val="0"/>`, `<i val="false"/>`, `<strike val="0"/>`. */
const FONT_MATI = /<(b|i|strike|outline|shadow|condense|extend)\s+val="(?:0|false)"\s*\/>/;
const FONT_MATI_SEMUA = new RegExp(FONT_MATI.source, 'g');

/**
 * ExcelJS membaca `<b val="0"/>` sebagai tebal (ia hanya melihat ada tidaknya tag, bukan nilai `val`), jadi
 * berkas yang ditulis alat lain (PhpSpreadsheet, LibreOffice, openpyxl) tampil tebal, miring, dan tercoret
 * di seluruh sel. Excel sendiri menghilangkan tag itu bila fontnya tidak tebal. Salinan yang dibaca ExcelJS
 * dibuang tag matinya; `bytes` asli (yang disimpan/ditambal) tidak pernah disentuh.
 */
export async function bersihkanFontMati(bytes: Uint8Array, gayaXml: string | null): Promise<Uint8Array> {
    if (gayaXml === null || !FONT_MATI.test(gayaXml)) {
        return bytes;
    }
    try {
        const zip = bacaZipPenuh(bytes);
        if (zip === null) return bytes;
        const bersih = gayaXml.replace(FONT_MATI_SEMUA, '');
        return await tulisZip(zip, { ganti: new Map([['xl/styles.xml', new TextEncoder().encode(bersih)]]), hapus: new Set() });
    } catch {
        return bytes;
    }
}

export async function imporBytes(berkas: BerkasMasuk): Promise<HasilImpor> {
    const { nama, bytes } = berkas;
    const ukuran = bytes.byteLength;
    const jenis = deteksiBerkas(bytes);
    if (jenis !== 'xlsx') {
        return { status: 'ditolak', nama, ukuran, jenis, pesan: PESAN_JENIS[jenis] };
    }

    try {
        const [ExcelJS, paket] = await Promise.all([muatExcelJs(), bacaInfoPaket(bytes)]);
        const wb = new ExcelJS.Workbook();
        // ExcelJS (JSZip) wants an ArrayBuffer that is exactly the file; slice in case `bytes` is a view into a larger buffer.
        const bacaan = await bersihkanFontMati(bytes, paket?.gayaXml ?? null);
        const salinan = bacaan.buffer.slice(bacaan.byteOffset, bacaan.byteOffset + bacaan.byteLength) as ArrayBuffer;
        await wb.xlsx.load(salinan);
        // Fitur tampilan (format bersyarat, validasi, tautan, catatan, gambar) dibaca dari XML; gagal baca = berkas tetap terbuka tanpa itu.
        const kaya = await bacaFiturKaya({ bytes, tema: bacaPaletTema(paket?.temaXml), gayaXml: paket?.gayaXml ?? null }).catch(() => null);
        const { data, hitungan } = konversiWorkbook(wb as unknown as Parameters<typeof konversiWorkbook>[0], {
            id: idBukuKerja(),
            nama: nama.replace(/\.(xlsx|xlsm)$/i, ''),
            paket,
            kaya,
        });
        // Lembar cache tautan luar selalu tersembunyi tetapi bukan lembar milik berkas: jangan dihitung sebagai lembar tersembunyi.
        const tersembunyi = Object.values(data.sheets).filter((s) => s.hidden !== undefined && s.hidden !== 0).length - hitungan.lembarCacheLuar;
        return {
            status: 'ok',
            nama,
            ukuran,
            data,
            bytes,
            ringkasan: ringkasImpor(hitungan, paket, tersembunyi),
            modeHitung: hitungan.rumusTanpaCache > 0 ? 'WHEN_EMPTY' : 'NO_CALCULATION',
        };
    } catch (error) {
        return { status: 'galat', nama, ukuran, pesan: error instanceof Error ? error.message : String(error) };
    }
}

/** Browser convenience: read a File fully, then run the same pipeline as `imporBytes`. */
export async function imporFile(file: File): Promise<HasilImpor> {
    return imporBytes({ nama: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
}
