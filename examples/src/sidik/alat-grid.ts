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
 * The "Alat" screen of Studio, without DOM and without Univer so the tests run in node: the mapping between the
 * equipment of the server (`/studio/equipments`) and the rows of a grid, the plan of what to send (only the rows
 * the user changed), and the sending itself (POST, PATCH, DELETE).
 *
 * One grid row is one equipment. A few empty rows sit under the titles for new equipment. The server decides every
 * rule (unique serial, category code, ranges, dates). This module only refuses what cannot be sent at all (a new
 * row without its required columns, a text that is not a list where a list is needed). Studio calculates nothing here.
 */

import type { IStudioClient } from './api/client';
import type { IAlat, IHalamanAlat, IIsiAlat, IIzinStudio } from './api/tipe';
import type { StatusBaris } from './data-grid';
import { isApiError } from './api/galat';
import { hentikan, mungkinTersimpan, TEKS_TIDAK_DIKIRIM, teksSel } from './data-grid';
import { pesanGalat } from './server-controller';

export const NAMA_LEMBAR_ALAT = 'Alat';

type KunciKolom
    = | 'id' | 'hasil' | 'hapus' | 'nama' | 'serial' | 'kategori' | 'pelangganId' | 'pelanggan' | 'merk' | 'model'
        | 'noIdentifikasi' | 'satuan' | 'lokasi' | 'rangeMin' | 'rangeMax' | 'rentangUkur' | 'resolusi'
        | 'resolusiRentang' | 'toleransi' | 'kalibrasi' | 'jatuhTempo' | 'status' | 'namaKemampuan' | 'catatan';

/** server: from the server, read only. masukan: the user types. hasil: the answer of the last send. hapus: the delete mark. */
type JenisKolom = 'server' | 'masukan' | 'hasil' | 'hapus';

/** teks: sent as text. angka and bulat: sent as a number when the text is one. tanggal: text as typed. daftarJson: a JSON list. */
type TipeIsi = 'teks' | 'angka' | 'bulat' | 'tanggal' | 'daftarJson';

interface ISpekKolom {
    kunci: KunciKolom;
    judul: string;
    jenis: JenisKolom;
    /** Width in pixels. */
    lebar: number;
    /** The name of the column in the API body. */
    field?: keyof IIsiAlat;
    tipe?: TipeIsi;
    /** Required to create a row, and never emptied on a row that exists. */
    wajib?: boolean;
}

/** The columns in grid order. This is the one place that lists them. */
const SPEK: readonly ISpekKolom[] = [
    { kunci: 'id', judul: 'ID', jenis: 'server', lebar: 70 },
    { kunci: 'hasil', judul: 'Hasil kirim', jenis: 'hasil', lebar: 380 },
    { kunci: 'hapus', judul: 'Hapus', jenis: 'hapus', lebar: 90 },
    { kunci: 'nama', judul: 'Nama alat', jenis: 'masukan', lebar: 210, field: 'nama_alat', tipe: 'teks', wajib: true },
    { kunci: 'serial', judul: 'Nomor seri', jenis: 'masukan', lebar: 150, field: 'serial_number', tipe: 'teks', wajib: true },
    { kunci: 'kategori', judul: 'Kategori (kode)', jenis: 'masukan', lebar: 130, field: 'kategori', tipe: 'teks', wajib: true },
    { kunci: 'pelangganId', judul: 'ID pelanggan', jenis: 'masukan', lebar: 100, field: 'pelanggan_id', tipe: 'bulat', wajib: true },
    { kunci: 'pelanggan', judul: 'Pelanggan', jenis: 'server', lebar: 200 },
    { kunci: 'merk', judul: 'Merk', jenis: 'masukan', lebar: 130, field: 'merk', tipe: 'teks' },
    { kunci: 'model', judul: 'Model', jenis: 'masukan', lebar: 130, field: 'model', tipe: 'teks' },
    { kunci: 'noIdentifikasi', judul: 'No. identifikasi', jenis: 'masukan', lebar: 140, field: 'no_identifikasi', tipe: 'teks' },
    { kunci: 'satuan', judul: 'Satuan', jenis: 'masukan', lebar: 80, field: 'satuan', tipe: 'teks' },
    { kunci: 'lokasi', judul: 'Lokasi', jenis: 'masukan', lebar: 140, field: 'lokasi', tipe: 'teks' },
    { kunci: 'rangeMin', judul: 'Range min', jenis: 'masukan', lebar: 100, field: 'range_min', tipe: 'angka' },
    { kunci: 'rangeMax', judul: 'Range maks', jenis: 'masukan', lebar: 100, field: 'range_max', tipe: 'angka' },
    { kunci: 'rentangUkur', judul: 'Rentang ukur', jenis: 'server', lebar: 160 },
    { kunci: 'resolusi', judul: 'Resolusi', jenis: 'masukan', lebar: 90, field: 'resolusi', tipe: 'angka' },
    { kunci: 'resolusiRentang', judul: 'Resolusi rentang (JSON)', jenis: 'masukan', lebar: 230, field: 'resolusi_rentang', tipe: 'daftarJson' },
    { kunci: 'toleransi', judul: 'Toleransi', jenis: 'masukan', lebar: 90, field: 'toleransi', tipe: 'angka' },
    { kunci: 'kalibrasi', judul: 'Kalibrasi terakhir', jenis: 'masukan', lebar: 130, field: 'tanggal_kalibrasi_terakhir', tipe: 'tanggal' },
    { kunci: 'jatuhTempo', judul: 'Jatuh tempo', jenis: 'masukan', lebar: 120, field: 'tanggal_jatuh_tempo', tipe: 'tanggal' },
    { kunci: 'status', judul: 'Status', jenis: 'masukan', lebar: 90, field: 'status', tipe: 'teks' },
    { kunci: 'namaKemampuan', judul: 'Nama alat kemampuan', jenis: 'masukan', lebar: 190, field: 'nama_alat_kemampuan', tipe: 'teks' },
    { kunci: 'catatan', judul: 'Catatan (tulis saja)', jenis: 'masukan', lebar: 210, field: 'catatan', tipe: 'teks' },
];

/** Index of each grid column. */
export const KOLOM_ALAT = Object.fromEntries(SPEK.map((spek, i) => [spek.kunci, i])) as Record<KunciKolom, number>;

export const JUDUL_ALAT: readonly string[] = SPEK.map((spek) => spek.judul);
export const LEBAR_ALAT: readonly number[] = SPEK.map((spek) => spek.lebar);
export const JENIS_ALAT: readonly JenisKolom[] = SPEK.map((spek) => spek.jenis);

/** The columns that carry a value of the equipment and that the user may type in. */
const KOLOM_ISI: readonly number[] = SPEK.flatMap((spek, i) => (spek.jenis === 'masukan' ? [i] : []));
/** The columns the user may type in, with the delete mark. */
export const KOLOM_MASUKAN_ALAT: readonly number[] = SPEK.flatMap((spek, i) => (spek.jenis === 'masukan' || spek.jenis === 'hapus' ? [i] : []));
/** The columns that come from the server and must not change in the sheet. */
const KOLOM_SERVER: readonly number[] = SPEK.flatMap((spek, i) => (spek.jenis === 'server' ? [i] : []));
const KOLOM_WAJIB: readonly number[] = SPEK.flatMap((spek, i) => (spek.wajib === true ? [i] : []));

/** The API name of a field to the grid column that shows it. */
const FIELD_KE_KOLOM: ReadonlyMap<string, number> = new Map(
    SPEK.flatMap((spek, i) => (spek.field === undefined ? [] : [[spek.field as string, i] as [string, number]]))
);

/** The sheet row of the first equipment row. Row 0 holds the column titles. */
export const BARIS_DATA_PERTAMA_ALAT = 1;
/** Empty rows under the titles for new equipment. */
export const JUMLAH_BARIS_BARU = 5;
/** What the ID column says in a row for new equipment. */
export const TEKS_ID_BARU = 'baru';
/** Equipment per page. The server allows up to 100. */
export const PER_HALAMAN_ALAT = 50;
export const KATA_HAPUS = 'hapus';

const PERAN_KELOLA_ALAT = 'super_admin';

/** Only Super Admin manages equipment. The server is the real gate (403 for another role); this only hides the way in. Fails closed. */
export function bolehKelolaAlat(izin: IIzinStudio | null | undefined): boolean {
    return izin !== null && izin !== undefined && izin.role === PERAN_KELOLA_ALAT;
}

/**
 * Whether the user may type in this cell of the sheet (zero based row and column). Fails closed. A new row has no
 * delete mark: there is nothing on the server to delete.
 */
export function selBisaDieditAlat(baris: number, kolom: number, jumlahBaris: number, jumlahBaru: number, bisaUbah: boolean): boolean {
    if (!bisaUbah || baris < BARIS_DATA_PERTAMA_ALAT || baris >= BARIS_DATA_PERTAMA_ALAT + jumlahBaris) {
        return false;
    }
    if (!KOLOM_MASUKAN_ALAT.includes(kolom)) {
        return false;
    }
    return kolom !== KOLOM_ALAT.hapus || baris - BARIS_DATA_PERTAMA_ALAT >= jumlahBaru;
}

export const TEKS_SUSUNAN_ALAT_BERUBAH = 'Susunan tabel berubah (judul, baris, atau kolom abu-abu). Muat ulang data, lalu isi lagi.';
export const TEKS_TIDAK_ADA_ISIAN = 'Tidak ada perubahan untuk dikirim.';
export const TEKS_BELUM_PASTI_ALAT = 'Belum pasti tersimpan. Muat ulang daftar dan periksa baris ini sebelum mengirim lagi.';
export const TEKS_HAPUS_BARU = 'Baris baru belum ada di server, jadi tidak bisa dihapus. Kosongkan kolom Hapus.';
export const TEKS_HAPUS_KATA = `Kolom Hapus hanya boleh berisi kata "${KATA_HAPUS}". Kosongkan kolom itu atau ketik ${KATA_HAPUS}.`;
export const TEKS_HAPUS_ATAU_UBAH = 'Pilih satu: hapus alat ini atau ubah kolomnya, jangan keduanya.';
export const TEKS_JSON_RUSAK = 'Resolusi rentang bukan JSON yang sah.';
export const TEKS_JSON_BUKAN_DAFTAR = 'Resolusi rentang harus berupa daftar JSON, misalnya [{"maks": 100, "resolusi": 0.1, "satuan": "C"}].';

const POLA_ANGKA = /^[+-]?\d+(?:[.,]\d+)?$/;
const POLA_BULAT = /^\d+$/;
const POLA_TANGGAL_ISO = /^(\d{4}-\d{2}-\d{2})T/;

// ---------- the grid ----------

/** A number from the server as the text of a cell. */
function teksAngka(nilai: number | string | null): string {
    return nilai === null ? '' : String(nilai).trim();
}

/** A date as the cell shows it: `TTTT-BB-HH`. A timestamp from the server is cut to its date. */
function teksTanggal(nilai: string | null): string {
    if (nilai === null) {
        return '';
    }
    const kecil = nilai.trim();
    const cocok = POLA_TANGGAL_ISO.exec(kecil);
    return cocok === null ? kecil : cocok[1];
}

function teksDaftar(daftar: unknown[] | null): string {
    return daftar === null || daftar.length === 0 ? '' : JSON.stringify(daftar);
}

function teks(nilai: string | null): string {
    return nilai === null ? '' : nilai.trim();
}

/** The cells of one equipment as the server holds it. The result column, the delete mark and the notes are empty. */
export function barisDariAlat(alat: IAlat): string[] {
    const isi: Record<KunciKolom, string> = {
        id: String(alat.id),
        hasil: '',
        hapus: '',
        nama: teks(alat.nama_alat),
        serial: teks(alat.serial_number),
        kategori: teks(alat.kategori),
        pelangganId: alat.pelanggan?.id === null || alat.pelanggan === null ? '' : String(alat.pelanggan.id),
        pelanggan: alat.pelanggan === null ? '' : teks(alat.pelanggan.nama),
        merk: teks(alat.merk),
        model: teks(alat.model),
        noIdentifikasi: teks(alat.no_identifikasi),
        satuan: teks(alat.satuan),
        lokasi: teks(alat.lokasi),
        rangeMin: teksAngka(alat.range_min),
        rangeMax: teksAngka(alat.range_max),
        rentangUkur: teks(alat.rentang_ukur),
        resolusi: teksAngka(alat.resolusi),
        resolusiRentang: teksDaftar(alat.resolusi_rentang),
        toleransi: teksAngka(alat.toleransi),
        kalibrasi: teksTanggal(alat.tanggal_kalibrasi_terakhir),
        jatuhTempo: teksTanggal(alat.tanggal_jatuh_tempo),
        status: teks(alat.status),
        namaKemampuan: teks(alat.nama_alat_kemampuan),
        // The server never sends the notes back. The column is for writing only.
        catatan: '',
    };
    return SPEK.map((spek) => isi[spek.kunci]);
}

function barisKosong(): string[] {
    const baris = SPEK.map(() => '');
    baris[KOLOM_ALAT.id] = TEKS_ID_BARU;
    return baris;
}

/** What the screen keeps over the fresh list after a send, by row key. */
export interface ILapisanAlat {
    /** The full text the user left in a row that was not recorded. Only the columns the user types in are used. */
    masukan?: ReadonlyMap<string, readonly string[]>;
    /** The sentence of the "Hasil kirim" column. */
    hasil?: ReadonlyMap<string, string>;
    /** The columns to paint as wrong, from the 422 of the server. */
    kolomGalat?: ReadonlyMap<string, readonly number[]>;
}

export interface IGridAlat {
    /** Data rows as the sheet shows them: the new rows first, then the equipment of this page. */
    baris: string[][];
    /** The same rows as the server holds them (empty for a new row). The change of a row is the difference to this. */
    asli: string[][];
    /** The id of each row, null for a new row. */
    id: Array<number | null>;
    /** The key of each row: the id as text, or `baru-N`. It ties an answer to a row after the list is loaded again. */
    kunci: string[];
    jumlahBaru: number;
    /** Per data row: the columns painted as wrong. */
    galat: ReadonlyMap<number, ReadonlySet<number>>;
}

/** The grid of one page: `jumlahBaru` empty rows, then the equipment. `lapisan` puts back what the user typed. */
export function susunGridAlat(daftar: readonly IAlat[], lapisan: ILapisanAlat = {}, jumlahBaru: number = JUMLAH_BARIS_BARU): IGridAlat {
    const asli: string[][] = [];
    const id: Array<number | null> = [];
    const kunci: string[] = [];
    for (let i = 0; i < jumlahBaru; i += 1) {
        asli.push(barisKosong());
        id.push(null);
        kunci.push(`baru-${i}`);
    }
    for (const alat of daftar) {
        asli.push(barisDariAlat(alat));
        id.push(alat.id);
        kunci.push(String(alat.id));
    }
    const baris = asli.map((satu) => [...satu]);
    const galat = new Map<number, ReadonlySet<number>>();
    kunci.forEach((k, i) => {
        const simpan = lapisan.masukan?.get(k);
        if (simpan !== undefined) {
            for (const kolom of KOLOM_MASUKAN_ALAT) {
                baris[i][kolom] = simpan[kolom] ?? '';
            }
        }
        const hasil = lapisan.hasil?.get(k);
        if (hasil !== undefined) {
            baris[i][KOLOM_ALAT.hasil] = hasil;
        }
        const salah = lapisan.kolomGalat?.get(k);
        if (salah !== undefined && salah.length > 0) {
            galat.set(i, new Set(salah));
        }
    });
    return { baris, asli, id, kunci, jumlahBaru, galat };
}

/**
 * Whether the sheet still has the shape this grid made: the titles, one row per row of the grid, the ID of each row,
 * and the grey columns as the server sent them. A paste or a fill may have broken it, and then a cell no longer
 * says which equipment it belongs to. `seluruh` holds the titles first.
 */
export function susunanUtuhAlat(seluruh: readonly (readonly unknown[])[], grid: IGridAlat): boolean {
    if (seluruh.length !== grid.baris.length + BARIS_DATA_PERTAMA_ALAT) {
        return false;
    }
    const judul = seluruh[0];
    if (JUDUL_ALAT.some((nama, kolom) => teksSel(judul[kolom]) !== nama)) {
        return false;
    }
    return grid.asli.every((asli, i) => {
        const baris = seluruh[BARIS_DATA_PERTAMA_ALAT + i];
        return KOLOM_SERVER.every((kolom) => teksSel(baris[kolom]) === asli[kolom]);
    });
}

/**
 * What the user typed and did not send yet, by row key: the rows whose input columns differ from what the server
 * holds (or, for a new row, from empty). The full text of the row is kept. `seluruh` holds the data rows only.
 */
export function ambilMasukanAlat(grid: IGridAlat, seluruh: readonly (readonly unknown[])[]): Map<string, string[]> {
    const hasil = new Map<string, string[]>();
    const jumlah = Math.min(grid.baris.length, seluruh.length);
    for (let i = 0; i < jumlah; i += 1) {
        const tampil = teksBaris(seluruh[i]);
        if (KOLOM_MASUKAN_ALAT.some((kolom) => tampil[kolom] !== grid.asli[i][kolom])) {
            hasil.set(grid.kunci[i], tampil);
        }
    }
    return hasil;
}

// ---------- the plan ----------

/** A row the user changed and what to do with it. Every kind keeps the full text of the row, so a refused row can be drawn again. */
export type RencanaAlat
    = | { jenis: 'tambah'; kunci: string; masukan: string[]; isi: IIsiAlat }
        | { jenis: 'ubah'; kunci: string; masukan: string[]; id: number; isi: IIsiAlat }
        | { jenis: 'hapus'; kunci: string; masukan: string[]; id: number; label: string }
        | { jenis: 'tolak'; kunci: string; masukan: string[]; pesan: string; kolom: number[] };

function teksBaris(baris: readonly unknown[]): string[] {
    return JUDUL_ALAT.map((_, kolom) => teksSel(baris[kolom]));
}

function daftarJudul(kolom: readonly number[]): string {
    return kolom.map((k) => JUDUL_ALAT[k]).join(', ');
}

type HasilNilai = { nilai: unknown } | { gagal: string };

function nilaiKolom(tipe: TipeIsi, teksIsi: string): HasilNilai {
    switch (tipe) {
        case 'angka':
            // A text that is not a number goes to the server as it is, and the server answers with its own words.
            return { nilai: POLA_ANGKA.test(teksIsi) ? Number(teksIsi.replace(',', '.')) : teksIsi };
        case 'bulat':
            return { nilai: POLA_BULAT.test(teksIsi) ? Number(teksIsi) : teksIsi };
        case 'daftarJson': {
            let isi: unknown;
            try {
                isi = JSON.parse(teksIsi);
            } catch {
                return { gagal: TEKS_JSON_RUSAK };
            }
            return Array.isArray(isi) ? { nilai: isi } : { gagal: TEKS_JSON_BUKAN_DAFTAR };
        }
        default:
            return { nilai: teksIsi };
    }
}

type HasilIsi = { isi: IIsiAlat } | { pesan: string; kolom: number[] };

/**
 * The body for the columns in `kolom`. A new row sends only the columns that have text. A row that exists sends
 * only the changed columns, and an emptied column sends null (an empty list for the list column).
 */
function isiDariKolom(kolom: readonly number[], tampil: readonly string[], baru: boolean): HasilIsi {
    const isi: Record<string, unknown> = {};
    for (const k of kolom) {
        const spek = SPEK[k];
        if (spek.field === undefined || spek.tipe === undefined) {
            continue;
        }
        const teksIsi = tampil[k];
        if (teksIsi === '') {
            if (baru) {
                continue;
            }
            if (spek.wajib === true) {
                return { pesan: `${spek.judul} tidak boleh dikosongkan.`, kolom: [k] };
            }
            isi[spek.field] = spek.tipe === 'daftarJson' ? [] : null;
            continue;
        }
        const hasil = nilaiKolom(spek.tipe, teksIsi);
        if ('gagal' in hasil) {
            return { pesan: hasil.gagal, kolom: [k] };
        }
        isi[spek.field] = hasil.nilai;
    }
    return { isi: isi as IIsiAlat };
}

function rencanaBaru(kunci: string, tampil: string[]): RencanaAlat | undefined {
    const terisi = KOLOM_ISI.filter((k) => tampil[k] !== '');
    const adaHapus = tampil[KOLOM_ALAT.hapus] !== '';
    if (terisi.length === 0 && !adaHapus) {
        return undefined;
    }
    if (adaHapus) {
        return { jenis: 'tolak', kunci, masukan: tampil, pesan: TEKS_HAPUS_BARU, kolom: [KOLOM_ALAT.hapus] };
    }
    const kurang = KOLOM_WAJIB.filter((k) => tampil[k] === '');
    if (kurang.length > 0) {
        return { jenis: 'tolak', kunci, masukan: tampil, pesan: `Isi dulu kolom wajib: ${daftarJudul(kurang)}.`, kolom: kurang };
    }
    const hasil = isiDariKolom(terisi, tampil, true);
    if ('pesan' in hasil) {
        return { jenis: 'tolak', kunci, masukan: tampil, pesan: hasil.pesan, kolom: hasil.kolom };
    }
    return { jenis: 'tambah', kunci, masukan: tampil, isi: hasil.isi };
}

function rencanaAda(kunci: string, id: number, asli: readonly string[], tampil: string[]): RencanaAlat | undefined {
    const beda = KOLOM_ISI.filter((k) => tampil[k] !== asli[k]);
    const tandaHapus = tampil[KOLOM_ALAT.hapus];
    if (tandaHapus === '' && beda.length === 0) {
        return undefined;
    }
    if (tandaHapus !== '') {
        if (tandaHapus.toLowerCase() !== KATA_HAPUS) {
            return { jenis: 'tolak', kunci, masukan: tampil, pesan: TEKS_HAPUS_KATA, kolom: [KOLOM_ALAT.hapus] };
        }
        if (beda.length > 0) {
            return { jenis: 'tolak', kunci, masukan: tampil, pesan: TEKS_HAPUS_ATAU_UBAH, kolom: [KOLOM_ALAT.hapus, ...beda] };
        }
        return { jenis: 'hapus', kunci, masukan: tampil, id, label: labelAlat(asli) };
    }
    const hasil = isiDariKolom(beda, tampil, false);
    if ('pesan' in hasil) {
        return { jenis: 'tolak', kunci, masukan: tampil, pesan: hasil.pesan, kolom: hasil.kolom };
    }
    return { jenis: 'ubah', kunci, masukan: tampil, id, isi: hasil.isi };
}

/** "Nama alat (nomor seri)": how a row is named in a question to the user. */
export function labelAlat(baris: readonly string[]): string {
    const nama = baris[KOLOM_ALAT.nama];
    const serial = baris[KOLOM_ALAT.serial];
    if (nama === '') {
        return serial;
    }
    return serial === '' ? nama : `${nama} (${serial})`;
}

/**
 * What to send: one entry per row the user changed, in the order of the grid. A row that did not change is not in
 * the plan, so it is never sent. `seluruh` holds the data rows only (no titles).
 */
export function rencanaAlat(grid: IGridAlat, seluruh: readonly (readonly unknown[])[]): RencanaAlat[] {
    const rencana: RencanaAlat[] = [];
    const jumlah = Math.min(grid.baris.length, seluruh.length);
    for (let i = 0; i < jumlah; i += 1) {
        const tampil = teksBaris(seluruh[i]);
        const id = grid.id[i];
        const butir = id === null
            ? rencanaBaru(grid.kunci[i], tampil)
            : rencanaAda(grid.kunci[i], id, grid.asli[i], tampil);
        if (butir !== undefined) {
            rencana.push(butir);
        }
    }
    return rencana;
}

// ---------- errors ----------

/** The grid column of a field name of the server (`resolusi_rentang.0.resolusi` is the column of `resolusi_rentang`). */
function kolomDariField(field: string): number | undefined {
    return FIELD_KE_KOLOM.get(field.split(/[.[]/)[0]);
}

export interface IPenjelasanGalat {
    /** The sentence for the "Hasil kirim" cell. */
    pesan: string;
    /** The grid columns to paint as wrong. */
    kolom: number[];
}

/** The 422 of the server as one sentence per column, in the words of the server, plus the columns it names. */
function penjelasanValidasi(errors: Record<string, string[]>): IPenjelasanGalat {
    const perKolom = new Map<number, string[]>();
    const umum: string[] = [];
    for (const [field, daftar] of Object.entries(errors)) {
        const kolom = kolomDariField(field);
        for (const pesan of daftar) {
            if (kolom === undefined) {
                umum.push(pesan);
            } else {
                perKolom.set(kolom, [...(perKolom.get(kolom) ?? []), pesan]);
            }
        }
    }
    const bagian = [...perKolom].map(([kolom, daftar]) => `${JUDUL_ALAT[kolom]}: ${daftar.join(' ')}`);
    return { pesan: [...bagian, ...umum].join('; '), kolom: [...perKolom.keys()] };
}

/** A sentence for the user about an error of the equipment calls, and the columns it points to. */
export function jelaskanGalat(error: unknown): IPenjelasanGalat {
    if (!isApiError(error) || error.kind !== 'http' || error.klienKedaluwarsa) {
        return { pesan: pesanGalat(error), kolom: [] };
    }
    switch (error.status) {
        case 401:
            return { pesan: 'Sesi berakhir. Masuk lagi untuk melanjutkan.', kolom: [] };
        case 403:
            if (error.kode === 'bukan_token_studio') {
                return { pesan: 'Token ini bukan token Studio. Masuk lagi lewat Studio.', kolom: [] };
            }
            if (error.kode === 'bukan_akun_studio' || error.kode === 'studio_tertutup') {
                return { pesan: 'Akun ini tidak boleh memakai Studio, atau Studio sedang ditutup.', kolom: [] };
            }
            return { pesan: 'Hanya Super Admin yang boleh mengelola alat.', kolom: [] };
        case 404:
            return { pesan: 'Alat tidak ditemukan atau sudah dihapus. Muat ulang daftar.', kolom: [] };
        case 429: {
            const tunggu = error.retryAfterDetik === null ? 'sebentar' : `${error.retryAfterDetik} detik`;
            return { pesan: `Terlalu banyak permintaan. Tunggu ${tunggu}, lalu kirim lagi.`, kolom: [] };
        }
        case 422: {
            const jelas = penjelasanValidasi(error.errors);
            return jelas.pesan === '' ? { pesan: error.message, kolom: [] } : jelas;
        }
        default:
            return { pesan: pesanGalat(error), kolom: [] };
    }
}

export function pesanGalatAlat(error: unknown): string {
    return jelaskanGalat(error).pesan;
}

// ---------- sending ----------

export interface IHasilBarisAlat {
    kunci: string;
    status: StatusBaris;
    /** The sentence for the "Hasil kirim" cell. */
    pesan: string;
    /** The columns to paint as wrong. */
    kolom: number[];
}

export interface IHasilKirimAlat {
    /** One entry per planned row, in the order of the plan. */
    baris: IHasilBarisAlat[];
    /** True when the sending stopped early and the remaining rows were not sent. */
    dihentikan: boolean;
    /** The session is gone (401): the shell shows the sign in dialog. */
    sesiHabis: boolean;
    /** The error that stopped the sending, as it came (the shell reads a 426 from it). Null when nothing stopped it. */
    penghenti: unknown;
}

export type KlienKirimAlat = Pick<IStudioClient, 'tambahAlat' | 'ubahAlat' | 'hapusAlat'>;

const TEKS_HAPUS_SUKSES = 'Riwayat kalibrasi dan sertifikat lama tetap ada. Belum ada cara memulihkan alat.';

/**
 * Sends the plan one row at a time. A refused row is not sent. Stops at an error that would repeat on every row
 * (no access, no session, too many calls, a server error).
 */
export async function kirimRencanaAlat(client: KlienKirimAlat, rencana: readonly RencanaAlat[]): Promise<IHasilKirimAlat> {
    const baris: IHasilBarisAlat[] = [];
    let dihentikan = false;
    let sesiHabis = false;
    let penghenti: unknown = null;
    for (const butir of rencana) {
        if (dihentikan) {
            baris.push({ kunci: butir.kunci, status: 'tidak_dikirim', pesan: TEKS_TIDAK_DIKIRIM, kolom: [] });
            continue;
        }
        if (butir.jenis === 'tolak') {
            baris.push({ kunci: butir.kunci, status: 'ditolak', pesan: butir.pesan, kolom: butir.kolom });
            continue;
        }
        try {
            let pesan: string;
            if (butir.jenis === 'tambah') {
                const alat = await client.tambahAlat(butir.isi);
                pesan = `Alat ditambahkan dengan ID ${alat.id}.`;
            } else if (butir.jenis === 'ubah') {
                await client.ubahAlat(butir.id, butir.isi);
                pesan = 'Perubahan tersimpan.';
            } else {
                const dari = await client.hapusAlat(butir.id);
                pesan = `${dari === '' ? 'Alat dihapus.' : dari} ${TEKS_HAPUS_SUKSES}`;
            }
            baris.push({ kunci: butir.kunci, status: 'terkirim', pesan, kolom: [] });
        } catch (error) {
            const jelas = jelaskanGalat(error);
            const tambahan = mungkinTersimpan(error) ? ` ${TEKS_BELUM_PASTI_ALAT}` : '';
            baris.push({ kunci: butir.kunci, status: 'galat', pesan: `Ditolak: ${jelas.pesan}${tambahan}`, kolom: jelas.kolom });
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

/** What the grid keeps after a send: the input stays in every row that was not recorded, so the user can fix it. */
export function lapisanSesudahKirimAlat(rencana: readonly RencanaAlat[], hasil: IHasilKirimAlat): Required<ILapisanAlat> {
    const masukan = new Map<string, readonly string[]>();
    const teksHasil = new Map<string, string>();
    const kolomGalat = new Map<string, readonly number[]>();
    rencana.forEach((butir, i) => {
        const baris = hasil.baris[i];
        if (baris === undefined) {
            return;
        }
        teksHasil.set(butir.kunci, baris.pesan);
        if (baris.kolom.length > 0) {
            kolomGalat.set(butir.kunci, baris.kolom);
        }
        if (baris.status !== 'terkirim') {
            masukan.set(butir.kunci, butir.masukan);
        }
    });
    return { masukan, hasil: teksHasil, kolomGalat };
}

/** One line for the status bar: "2 berhasil, 1 ditolak, 0 belum dikirim.". */
export function ringkasHasilAlat(hasil: IHasilKirimAlat): string {
    const hitung = (status: StatusBaris): number => hasil.baris.filter((b) => b.status === status).length;
    const ditolak = hitung('ditolak') + hitung('galat');
    return `${hitung('terkirim')} berhasil, ${ditolak} ditolak, ${hitung('tidak_dikirim')} belum dikirim.`;
}

// ---------- text for the screen ----------

/** "Halaman 2 dari 5, 230 alat". The server may leave out the numbers; then only what is known is said. */
export function ringkasHalaman(halaman: IHalamanAlat): string {
    const dari = halaman.terakhir === null ? '' : ` dari ${halaman.terakhir}`;
    const jumlah = halaman.total === null ? `${halaman.data.length} alat di halaman ini` : `${halaman.total} alat`;
    return `Halaman ${halaman.halaman}${dari}, ${jumlah}`;
}

/** The question before a delete: names every row, says the delete is soft, offers no restore. */
export function teksKonfirmasiHapus(label: readonly string[]): string {
    const awal = label.length === 1 ? 'Hapus alat ini?' : `Hapus ${label.length} alat ini?`;
    return `${awal} Alat hilang dari daftar. Riwayat kalibrasi dan sertifikat lama tetap ada, tetapi belum ada cara memulihkan alat dari Studio.`;
}
