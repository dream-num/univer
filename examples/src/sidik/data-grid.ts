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

/**
 * The "Data" screen of Studio, without DOM and without Univer so the tests run in node: the mapping between the
 * method parameter registry of the server (`GET /studio/parameter-metode`) and the rows of a grid, the plan of what
 * to send, and the sending itself (`POST /studio/parameter-metode/{kunci}/penetapan`).
 *
 * One grid row is one parameter. The columns up to "Penetapan terakhir" come from the server and are read only.
 * The three input columns are staged by the user; nothing is sent until the user presses send. The server decides
 * every rule (allowed value, date, order). This module only refuses what cannot be sent at all (an incomplete row).
 * Studio calculates nothing here.
 */

import type { IStudioClient } from './api/client';
import type { ICatatPenetapan, IIzinStudio, IParameterMetode, IPenetapanParameter } from './api/tipe';
import { isApiError } from './api/galat';
import { pesanGalat } from './server-controller';

export const NAMA_LEMBAR_DATA = 'Parameter Metode';

/** Index of each grid column. */
export const KOLOM = {
    kunci: 0,
    nama: 1,
    aktif: 2,
    pilihan: 3,
    nilaiBaru: 4,
    mulaiBaru: 5,
    catatanBaru: 6,
    hasil: 7,
    terakhir: 8,
    cakupan: 9,
    alat: 10,
} as const;

/** The titles in column order. The columns to read and the columns to fill come first, so they show without scrolling. */
export const JUDUL_KOLOM: readonly string[] = [
    'Kunci',
    'Parameter',
    'Berlaku hari ini',
    'Pilihan tersedia',
    'Penetapan baru',
    'Berlaku mulai',
    'Catatan',
    'Hasil kirim',
    'Penetapan terakhir',
    'Cakupan',
    'Alat',
];

/** Columns the user may type in. They sit next to each other. Every other column is read only. */
export const KOLOM_MASUKAN: readonly number[] = [KOLOM.nilaiBaru, KOLOM.mulaiBaru, KOLOM.catatanBaru];

/** The sheet row of the first parameter. Row 0 holds the column titles. */
export const BARIS_DATA_PERTAMA = 1;

/** Whether the user may type in this cell of the sheet (zero based row and column). Fails closed. */
export function selBisaDiedit(baris: number, kolom: number, jumlahData: number, bisaUbah: boolean): boolean {
    return bisaUbah
        && baris >= BARIS_DATA_PERTAMA
        && baris < BARIS_DATA_PERTAMA + jumlahData
        && KOLOM_MASUKAN.includes(kolom);
}

export const TEKS_BELUM_ADA_PENETAPAN = 'Belum ada';
export const TEKS_MASUKAN_TIDAK_LENGKAP = 'Isi Penetapan baru dan Berlaku mulai, lalu kirim lagi.';
export const TEKS_TIDAK_DIKIRIM = 'Belum dikirim: pengiriman dihentikan.';
export const TEKS_TERCATAT_TANPA_PESAN = 'Tercatat, menunggu keputusan TM. Belum memengaruhi angka.';
export const TEKS_BELUM_PASTI = 'Belum pasti tersimpan. Muat ulang data sebelum mengirim lagi supaya tidak tercatat dua kali.';

/** The accounts of Studio that may change data. The server is the real gate (`STUDIO_AKUN`); this only hides the way in. */
const PERAN_UBAH_DATA: readonly string[] = ['super_admin', 'studio'];

/** Fail closed: an unknown role never gets the input columns. */
export function bolehUbahData(izin: IIzinStudio | null | undefined): boolean {
    return izin !== null && izin !== undefined && PERAN_UBAH_DATA.includes(izin.role);
}

const LABEL_STATUS: Readonly<Record<string, string>> = {
    menunggu_tm: 'Menunggu TM',
    disetujui: 'Disetujui',
    ditarik: 'Ditarik',
};

/** Studio's word for a decision status. An unknown status is shown as the server sent it. */
export function labelStatusPenetapan(status: string): string {
    return LABEL_STATUS[status] ?? status;
}

const LABEL_CAKUPAN: Readonly<Record<string, string>> = {
    hitung: 'Menggeser angka',
    cetak: 'Hanya tanggal di sertifikat',
};

export function labelCakupan(lingkup: string): string {
    return LABEL_CAKUPAN[lingkup] ?? lingkup;
}

/** The decision with the highest number, whatever its status. Null when the parameter has none. */
export function penetapanTerakhir(parameter: IParameterMetode): IPenetapanParameter | null {
    let terakhir: IPenetapanParameter | null = null;
    for (const penetapan of parameter.penetapan) {
        if (terakhir === null || penetapan.nomor > terakhir.nomor) {
            terakhir = penetapan;
        }
    }
    return terakhir;
}

/** "#2 tanpa_titik_pertama · Menunggu TM · mulai 2026-12-01". */
export function teksPenetapan(penetapan: IPenetapanParameter | null): string {
    if (penetapan === null) {
        return TEKS_BELUM_ADA_PENETAPAN;
    }
    return `#${penetapan.nomor} ${penetapan.nilai} · ${labelStatusPenetapan(penetapan.status)} · mulai ${penetapan.berlaku_mulai}`;
}

/** What the user staged in one row. All three are plain text. */
export interface IMasukan {
    nilai: string;
    berlakuMulai: string;
    catatan: string;
}

export interface ILapisanGrid {
    /** Input kept in a row, by `kunci`. A row that was sent is not here: its input is cleared. */
    masukan?: ReadonlyMap<string, IMasukan>;
    /** The "Hasil kirim" text of a row, by `kunci`. */
    hasil?: ReadonlyMap<string, string>;
}

export interface IGridData {
    judul: readonly string[];
    /** One row per parameter, in the order the server sent them. Every row has `JUDUL_KOLOM.length` cells. */
    baris: string[][];
    /** `kunci` of each row of `baris`: the identity of a row. A sort or a filter in the grid cannot change it here. */
    kunci: string[];
}

/** Rows of the grid from the registry. Pure: the same list gives the same grid. */
export function susunGrid(daftar: readonly IParameterMetode[], lapisan: ILapisanGrid = {}): IGridData {
    const baris: string[][] = [];
    const kunci: string[] = [];
    for (const parameter of daftar) {
        const masukan = lapisan.masukan?.get(parameter.kunci);
        const sel: string[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        sel[KOLOM.kunci] = parameter.kunci;
        sel[KOLOM.alat] = parameter.alat;
        sel[KOLOM.nama] = parameter.nama;
        sel[KOLOM.cakupan] = labelCakupan(parameter.lingkup);
        sel[KOLOM.pilihan] = parameter.pilihan.map((p) => p.kode).join(', ');
        sel[KOLOM.aktif] = parameter.aktif_sekarang;
        sel[KOLOM.terakhir] = teksPenetapan(penetapanTerakhir(parameter));
        sel[KOLOM.nilaiBaru] = masukan?.nilai ?? '';
        sel[KOLOM.mulaiBaru] = masukan?.berlakuMulai ?? '';
        sel[KOLOM.catatanBaru] = masukan?.catatan ?? '';
        sel[KOLOM.hasil] = lapisan.hasil?.get(parameter.kunci) ?? '';
        baris.push(sel);
        kunci.push(parameter.kunci);
    }
    return { judul: JUDUL_KOLOM, baris, kunci };
}

/**
 * A cell as text. Text is trimmed. A number is written out as it is: a date the grid turned into a serial number
 * then reaches the server as digits and the server answers with its own format message. Studio never guesses a date.
 */
export function teksSel(nilai: unknown): string {
    if (typeof nilai === 'string') {
        return nilai.trim();
    }
    if (typeof nilai === 'number' && Number.isFinite(nilai)) {
        return String(nilai);
    }
    return '';
}

/** The three input cells of one grid row (a row with `JUDUL_KOLOM.length` cells). */
export function bacaMasukan(sel: readonly unknown[]): IMasukan {
    return {
        nilai: teksSel(sel[KOLOM.nilaiBaru]),
        berlakuMulai: teksSel(sel[KOLOM.mulaiBaru]),
        catatan: teksSel(sel[KOLOM.catatanBaru]),
    };
}

export function kosong(masukan: IMasukan): boolean {
    return masukan.nilai === '' && masukan.berlakuMulai === '' && masukan.catatan === '';
}

/** The input of every row that has any, by `kunci`. Used to keep what the user typed when the list is loaded again. */
export function ambilMasukan(kunciBaris: readonly string[], selGrid: readonly (readonly unknown[])[]): Map<string, IMasukan> {
    const hasil = new Map<string, IMasukan>();
    const jumlah = Math.min(kunciBaris.length, selGrid.length);
    for (let i = 0; i < jumlah; i += 1) {
        const masukan = bacaMasukan(selGrid[i]);
        if (!kosong(masukan)) {
            hasil.set(kunciBaris[i], masukan);
        }
    }
    return hasil;
}

export const TEKS_SUSUNAN_BERUBAH
    = 'Isi tabel dari server atau susunan baris dan kolom berubah (tertimpa, bergeser, terhapus, atau tertukar). Tidak ada yang dikirim. Muat ulang data, lalu isi lagi.';

/** Columns that come from the server: everything but the three input columns and the result column. */
const KOLOM_SERVER: readonly number[] = [KOLOM.kunci, KOLOM.alat, KOLOM.nama, KOLOM.cakupan, KOLOM.pilihan, KOLOM.aktif, KOLOM.terakhir];

/**
 * Whether the sheet still holds what the server gave: the same titles in row 0 and, below them, the same server
 * columns in the same row order. A row is sent for the key of the row that was loaded, so a sheet whose rows moved
 * (insert, delete, sort) or whose server columns were overwritten (a paste, a fill, a delete) must send nothing.
 * `seluruh[0]` is the title row and `seluruh[i + 1]` the row of `grid.baris[i]`. This is the check that decides; the
 * block on typing in server columns is only a convenience.
 */
export function susunanUtuh(seluruh: readonly (readonly unknown[])[], grid: IGridData): boolean {
    if (seluruh.length !== grid.baris.length + 1) {
        return false;
    }
    if (!JUDUL_KOLOM.every((judul, k) => teksSel(seluruh[0][k]) === judul)) {
        return false;
    }
    return grid.baris.every((baris, i) => KOLOM_SERVER.every((k) => teksSel(seluruh[i + 1][k]) === teksSel(baris[k])));
}

export type Rencana = { kunci: string; masukan: IMasukan } & (
    | { jenis: 'kirim'; isi: ICatatPenetapan }
    | { jenis: 'tolak'; pesan: string }
);

/**
 * What to send, from the rows the grid holds now. A row without any input is skipped. A row with input but without
 * a value or a start date cannot be sent and is refused with a sentence. Nothing else is checked here.
 *
 * `kunciBaris[i]` is the parameter of `selGrid[i]`. A row is known by its key and never by its position in the
 * server list, so the plan follows the rows that are really in the grid.
 */
export function rencanaKirim(kunciBaris: readonly string[], selGrid: readonly (readonly unknown[])[]): Rencana[] {
    const rencana: Rencana[] = [];
    const jumlah = Math.min(kunciBaris.length, selGrid.length);
    for (let i = 0; i < jumlah; i += 1) {
        const masukan = bacaMasukan(selGrid[i]);
        if (kosong(masukan)) {
            continue;
        }
        if (masukan.nilai === '' || masukan.berlakuMulai === '') {
            rencana.push({ kunci: kunciBaris[i], masukan, jenis: 'tolak', pesan: TEKS_MASUKAN_TIDAK_LENGKAP });
            continue;
        }
        const isi: ICatatPenetapan = { nilai: masukan.nilai, berlaku_mulai: masukan.berlakuMulai };
        if (masukan.catatan !== '') {
            isi.catatan = masukan.catatan;
        }
        rencana.push({ kunci: kunciBaris[i], masukan, jenis: 'kirim', isi });
    }
    return rencana;
}

export type StatusBaris = 'terkirim' | 'ditolak' | 'galat' | 'tidak_dikirim';

export interface IHasilBaris {
    kunci: string;
    status: StatusBaris;
    /** The sentence for the "Hasil kirim" cell. */
    pesan: string;
    penetapan?: IPenetapanParameter;
}

export interface IHasilKirim {
    /** One entry per planned row, in the order of the plan. */
    baris: IHasilBaris[];
    /** True when the sending stopped early and the remaining rows were not sent. */
    dihentikan: boolean;
    /** The session is gone (401): the shell shows the sign in dialog. */
    sesiHabis: boolean;
    /** The error that stopped the sending, as it came (the shell reads a 426 from it). Null when nothing stopped it. */
    penghenti: unknown;
}

/** Errors after which sending the next row cannot work or must wait: the same answer would come back. */
export function hentikan(error: unknown): boolean {
    if (!isApiError(error)) {
        return true;
    }
    return error.kind !== 'http' || error.status === 401 || error.status === 403 || error.status === 426
        || error.status === 429 || error.status >= 500;
}

/**
 * A request that may have reached the server without its answer reaching us (no answer at all, or a success answer
 * of the wrong shape). The decision could be recorded, and a decision is never overwritten, so the user must look
 * at the list before sending again.
 */
export function mungkinTersimpan(error: unknown): boolean {
    return isApiError(error) && (error.kind === 'jaringan' || error.kind === 'kontrak' || error.status >= 500);
}

/** Sends the plan one row at a time. A refused row is not sent. Stops at an error that would repeat on every row. */
export async function kirimRencana(client: Pick<IStudioClient, 'catatPenetapan'>, rencana: readonly Rencana[]): Promise<IHasilKirim> {
    const baris: IHasilBaris[] = [];
    let dihentikan = false;
    let sesiHabis = false;
    let penghenti: unknown = null;
    for (const butir of rencana) {
        if (dihentikan) {
            baris.push({ kunci: butir.kunci, status: 'tidak_dikirim', pesan: TEKS_TIDAK_DIKIRIM });
            continue;
        }
        if (butir.jenis === 'tolak') {
            baris.push({ kunci: butir.kunci, status: 'ditolak', pesan: butir.pesan });
            continue;
        }
        try {
            const hasil = await client.catatPenetapan(butir.kunci, butir.isi);
            const pesan = hasil.pesan === '' ? TEKS_TERCATAT_TANPA_PESAN : hasil.pesan;
            baris.push({
                kunci: butir.kunci,
                status: 'terkirim',
                pesan: `Tercatat sebagai #${hasil.penetapan.nomor}. ${pesan}`,
                penetapan: hasil.penetapan,
            });
        } catch (error) {
            const tambahan = mungkinTersimpan(error) ? ` ${TEKS_BELUM_PASTI}` : '';
            baris.push({ kunci: butir.kunci, status: 'galat', pesan: `Ditolak: ${pesanGalat(error)}${tambahan}` });
            if (isApiError(error) && error.status === 401) {
                sesiHabis = true;
            }
            if (hentikan(error)) {
                dihentikan = true;
                penghenti = error;
            }
        }
    }
    return { baris, dihentikan, sesiHabis, penghenti };
}

/** What the grid keeps after a send: input stays in every row that was not recorded, so the user can fix it. */
export function lapisanSesudahKirim(rencana: readonly Rencana[], hasil: IHasilKirim): Required<ILapisanGrid> {
    const masukan = new Map<string, IMasukan>();
    const teks = new Map<string, string>();
    rencana.forEach((butir, i) => {
        const baris = hasil.baris[i];
        if (baris === undefined) {
            return;
        }
        teks.set(butir.kunci, baris.pesan);
        if (baris.status !== 'terkirim') {
            masukan.set(butir.kunci, butir.masukan);
        }
    });
    return { masukan, hasil: teks };
}

/** One line for the status bar: "1 tercatat, 1 ditolak, 0 belum dikirim". */
export function ringkasHasil(hasil: IHasilKirim): string {
    const hitung = (status: StatusBaris): number => hasil.baris.filter((b) => b.status === status).length;
    const ditolak = hitung('ditolak') + hitung('galat');
    return `${hitung('terkirim')} tercatat, ${ditolak} ditolak, ${hitung('tidak_dikirim')} belum dikirim.`;
}
