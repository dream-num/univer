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
 * The pure core of the "Kelola Data" workbook: one sheet per entity, a change in a cell is sent to the server at once.
 * No DOM and no Univer here, so the tests run in node. Four things live here:
 *
 * 1. The shape of a tab (`ISpekTab`): its columns, how to read the list, and how to create, change and delete.
 * 2. The plan of a change (`rencanaBaris`): the text of a row in the sheet against the text the server last gave.
 *    A row is known by the ID in its first cell, never by its position, so a sort or a filter cannot send the wrong row.
 * 3. The sending of a plan (`jalankanRencana`) and what the answer means for the cells (`HasilBaris`).
 * 4. The queue (`AntreanBaris`): one send at a time per row, a small debounce, and never the same change twice.
 *
 * The server decides every rule (unique names, ranges, dates, who may do what). Studio only refuses what cannot be sent
 * at all (a number that is not a number, a date that is not a date, a required column left empty). Nothing is rounded.
 */

import type { IStudioClient } from './api/client';
import { angkaDariTeks, angkaMuatTepat, GALAT_PRESISI_STANDAR, samaAngka } from './akun-logika';
import { isApiError } from './api/galat';
import { hentikan, mungkinTersimpan, TEKS_BELUM_PASTI } from './data-grid';
import { pesanGalat } from './server-controller';

/** `data` is the menu scope that shows the three generic tabs (`kategori`, `ruangan`, `metode`) together. */
export type KunciTab = 'parameter' | 'standar' | 'alat' | 'pelanggan' | 'kemampuan' | 'kategori' | 'ruangan' | 'metode' | 'data';

/** id: the key of the row (locked). server: computed by the server (locked, grey). masukan: the user types. */
export type PeranKolom = 'id' | 'server' | 'masukan';

/** json: a JSON list kept as text in the cell. */
export type TipeKolom = 'teks' | 'angka' | 'bulat' | 'tanggal' | 'json';

export interface IKolom {
    kunci: string;
    judul: string;
    /** Width in pixels. */
    lebar: number;
    peran: PeranKolom;
    tipe?: TipeKolom;
    /** The name of the field in the body of the API. */
    field?: string;
    /** Needed to create a row, and never emptied on a row that exists. */
    wajib?: boolean;
    /** Never emptied on a row that exists, but not needed to create one (the server has a default). */
    tidakKosong?: boolean;
    /** The one-line note when the user types in a locked column of this kind (instead of the default). */
    catatanKunci?: string;
    /** A list to choose from (a dropdown). A function gives the list of one row. */
    pilihan?: readonly string[] | ((ref: unknown) => readonly string[]);
}

/** One row of the server as the sheet shows it. `sel` is the text of every column, in the order of the columns. */
export interface IBaris {
    id: string;
    sel: string[];
    /** The object of the server this row was made from (for the list of choices of the row, and for a rebuild). */
    ref?: unknown;
    /** A short note to show once this row was saved (for example "3 alat ikut diganti"). */
    catatanOk?: string;
}

/** What the API of an entity does. A tab without an operation cannot do it: a new row, a change or a delete is refused. */
export interface ISpekTab {
    kunci: KunciTab;
    /** The name of the sheet (the tab at the bottom). */
    judul: string;
    kolom: readonly IKolom[];
    /** Role that may change this tab. The server is the real gate; this decides what the sheet allows. */
    perluSuperAdmin: boolean;
    /** Why the tab takes no new or deleted rows, when it does not (shown to the user). */
    alasanTanpaBaris?: string;
    muat: (client: IStudioClient) => Promise<IBaris[]>;
    tambah?: (client: IStudioClient, isi: Record<string, unknown>) => Promise<IBaris>;
    ubah?: (client: IStudioClient, baris: IBaris, isi: Record<string, unknown>) => Promise<IBaris>;
    hapus?: (client: IStudioClient, baris: IBaris) => Promise<string>;
    /** Replaces the default plan of a change (a tab where one decision needs several cells). */
    rencanaKhusus?: (sel: readonly string[], baris: IBaris, berubah: readonly number[]) => Rencana;
    /** A question to answer before a change is sent (for example a capability that copies the accreditation attachment). */
    perluKonfirmasi?: (baris: IBaris, isi: Record<string, unknown>) => string | undefined;
    /** A sentence for a 422 with a machine code, and the fields (cells) it may be about. The first edited cell of those fields gets it. */
    galatKode?: Readonly<Record<string, { fields: readonly string[]; pesan: string }>>;
}

// ---------- text of a cell ----------

export const KOLOM_ID = 0;
export const BARIS_JUDUL = 0;
export const BARIS_DATA_PERTAMA = 1;
export const TEKS_KOLOM_TERKUNCI = 'Otomatis dari sistem, tidak bisa diubah.';
export const TEKS_STRUKTUR_DITOLAK = 'Tidak bisa menyisipkan atau memindah di sini. Baris baru: ketik di baris kosong di bawah.';
export const TEKS_WAJIB_KOSONG = 'Kolom ini wajib diisi dan tidak boleh dikosongkan.';
export const TEKS_DIBATALKAN = 'Dibatalkan: perubahan tidak dikirim, nilai lama dipulihkan.';

/** A date the sheet holds as a day number (what a paste from Excel brings) as `TTTT-BB-HH`; null when it is not a whole day. */
/**
 * The sheet to show after the workbook is drawn again. A menu item asks for its own sheet and wins; a plain
 * reload ("Muat ulang") has no request and keeps the sheet the user was on. Ids that are not in the workbook are skipped.
 */
export function pilihLembarSasaran(tabDiminta: KunciTab | undefined, aktifId: string | undefined, ada: (id: string) => boolean): string | undefined {
    const kandidat = [tabDiminta === undefined ? undefined : `kelola-${tabDiminta}`, aktifId];
    return kandidat.find((id): id is string => id !== undefined && ada(id));
}

export function tanggalDariSerial(n: number): string | null {
    if (!Number.isInteger(n) || n < 1 || n > 2958465) {
        return null;
    }
    return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
}

/** The text of a cell the way the tab keeps it. A number is written out as it is. A day number in a date column is a date. */
export function teksSelKelola(nilai: unknown, kolom: IKolom): string {
    if (nilai === null || nilai === undefined) {
        return '';
    }
    if (typeof nilai === 'string') {
        return nilai.trim();
    }
    if (typeof nilai === 'boolean') {
        return nilai ? 'true' : 'false';
    }
    if (typeof nilai === 'number' && Number.isFinite(nilai)) {
        if (kolom.tipe === 'tanggal') {
            return tanggalDariSerial(nilai) ?? String(nilai);
        }
        return String(nilai);
    }
    return '';
}

/** A date from the server (`2026-12-01` or `2026-12-01T00:00:00Z`) as the day only. Anything else is kept. */
export function tanggalHari(teks: string | null | undefined): string {
    if (teks === null || teks === undefined) {
        return '';
    }
    return /^\d{4}-\d{2}-\d{2}/.test(teks) ? teks.slice(0, 10) : teks;
}

/** A value of the server as the text of a cell: null is empty and a number keeps its digits. */
export function teksServer(nilai: unknown): string {
    if (nilai === null || nilai === undefined) {
        return '';
    }
    if (typeof nilai === 'string') {
        return nilai;
    }
    if (typeof nilai === 'number' || typeof nilai === 'boolean') {
        return String(nilai);
    }
    return JSON.stringify(nilai);
}

/** Whether two texts of one column say the same: "0,5" and "0.5" are one number, not a change. */
export function samaTeks(kolom: IKolom, a: string, b: string): boolean {
    if (kolom.tipe === 'angka' || kolom.tipe === 'bulat') {
        return samaAngka(a, b) || a === b;
    }
    return a === b;
}

export type HasilNilai = { ok: true; nilai: unknown } | { ok: false; pesan: string };

const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** The list of choices of a column for one row. */
export function daftarPilihan(kolom: IKolom, ref: unknown): readonly string[] | undefined {
    if (kolom.pilihan === undefined) {
        return undefined;
    }
    return typeof kolom.pilihan === 'function' ? kolom.pilihan(ref) : kolom.pilihan;
}

/** The value to send for the text of a cell, or the reason it cannot be sent. An empty text is null (a column that may be empty). */
export function nilaiKirim(kolom: IKolom, teks: string, ref: unknown): HasilNilai {
    if (teks === '') {
        return kolom.wajib === true || kolom.tidakKosong === true
            ? { ok: false, pesan: TEKS_WAJIB_KOSONG }
            : { ok: true, nilai: kolom.tipe === 'json' ? [] : null };
    }
    const pilihan = daftarPilihan(kolom, ref);
    if (pilihan !== undefined && !pilihan.includes(teks)) {
        return { ok: false, pesan: `Pilih salah satu: ${pilihan.join(', ')}.` };
    }
    switch (kolom.tipe) {
        case 'angka': {
            const n = angkaDariTeks(teks);
            if (n === null) {
                return { ok: false, pesan: 'Isi dengan angka, mis. 0,0004.' };
            }
            if (!angkaMuatTepat(teks)) {
                return { ok: false, pesan: GALAT_PRESISI_STANDAR };
            }
            return { ok: true, nilai: n };
        }
        case 'bulat':
            return /^\d{1,15}$/.test(teks) ? { ok: true, nilai: Number(teks) } : { ok: false, pesan: 'Isi dengan bilangan bulat.' };
        case 'tanggal':
            return TANGGAL.test(teks) ? { ok: true, nilai: teks } : { ok: false, pesan: 'Tulis tanggal sebagai TTTT-BB-HH, mis. 2026-12-01.' };
        case 'json': {
            try {
                const hasil: unknown = JSON.parse(teks);
                return Array.isArray(hasil) ? { ok: true, nilai: hasil } : { ok: false, pesan: 'Isi dengan daftar JSON, mis. [{"maks":10,"resolusi":0.1}].' };
            } catch {
                return { ok: false, pesan: 'Isi dengan daftar JSON yang sah.' };
            }
        }
        default:
            return { ok: true, nilai: teks };
    }
}

// ---------- the plan of a change ----------

export interface ITolakSel {
    kolom: number;
    pesan: string;
}

export type Rencana =
    | { jenis: 'diam' }
    /** Not sent yet and not wrong: the row waits for more cells. The cells named get a mark; nothing is put back. */
    | { jenis: 'tunda'; kolom: number[]; pesan: string }
    /** Cannot be sent. The cells named are red with the sentence. */
    | { jenis: 'tolak'; kolom: number[]; pesan: string }
    /** `tolak`: other changed cells of the row that cannot be sent; they stay red while the valid ones are saved. */
    | { jenis: 'ubah'; kolom: number[]; isi: Record<string, unknown>; tolak?: ITolakSel[] }
    | { jenis: 'tambah'; kolom: number[]; isi: Record<string, unknown> };

/** The columns the user may type in. */
export function kolomMasukan(spek: ISpekTab): number[] {
    return spek.kolom.flatMap((k, i) => (k.peran === 'masukan' ? [i] : []));
}

/** The text of every column of a row of the sheet. `nilai` is the raw row (numbers, strings, empty cells). */
export function barisTeks(spek: ISpekTab, nilai: readonly unknown[]): string[] {
    return spek.kolom.map((k, i) => teksSelKelola(nilai[i], k));
}

/**
 * What to do with a row of the sheet. `baris` is the row as the server last gave it, or undefined for a row that is not
 * saved yet. A row that exists sends only the columns that differ. A new row waits until every required column has a value.
 */
export function rencanaBaris(spek: ISpekTab, sel: readonly string[], baris: IBaris | undefined): Rencana {
    const masukan = kolomMasukan(spek);
    if (baris === undefined) {
        const terisi = masukan.filter((c) => sel[c] !== '');
        if (terisi.length === 0) {
            return { jenis: 'diam' };
        }
        if (spek.tambah === undefined) {
            return { jenis: 'tolak', kolom: terisi, pesan: `${spek.judul} tidak bisa diisi dengan baris baru di sini.` };
        }
        const kurang = masukan.filter((c) => spek.kolom[c].wajib === true && sel[c] === '');
        if (kurang.length > 0) {
            return {
                jenis: 'tunda',
                kolom: kurang,
                pesan: `Lengkapi dulu: ${kurang.map((c) => spek.kolom[c].judul).join(', ')}. Baris dikirim begitu kolom wajib terisi.`,
            };
        }
        const isi: Record<string, unknown> = {};
        const galat: Array<[number, string]> = [];
        for (const c of terisi) {
            const kolom = spek.kolom[c];
            if (kolom.field === undefined) {
                continue;
            }
            const hasil = nilaiKirim(kolom, sel[c], undefined);
            if (hasil.ok) {
                isi[kolom.field] = hasil.nilai;
            } else {
                galat.push([c, hasil.pesan]);
            }
        }
        if (galat.length > 0) {
            return { jenis: 'tolak', kolom: galat.map(([c]) => c), pesan: galat.map(([c, p]) => `${spek.kolom[c].judul}: ${p}`).join(' ') };
        }
        return { jenis: 'tambah', kolom: terisi, isi };
    }

    const berubah = masukan.filter((c) => !samaTeks(spek.kolom[c], sel[c] ?? '', baris.sel[c] ?? ''));
    if (berubah.length === 0) {
        return { jenis: 'diam' };
    }
    if (spek.rencanaKhusus !== undefined) {
        return spek.rencanaKhusus(sel, baris, berubah);
    }
    if (spek.ubah === undefined) {
        return { jenis: 'tolak', kolom: berubah, pesan: spek.alasanTanpaBaris ?? `${spek.judul} tidak menerima baris baru atau hapus baris di sini.` };
    }
    const isi: Record<string, unknown> = {};
    const galat: Array<[number, string]> = [];
    for (const c of berubah) {
        const kolom = spek.kolom[c];
        if (kolom.field === undefined) {
            continue;
        }
        const hasil = nilaiKirim(kolom, sel[c], baris.ref);
        if (hasil.ok) {
            isi[kolom.field] = hasil.nilai;
        } else {
            galat.push([c, hasil.pesan]);
        }
    }
    if (galat.length > 0) {
        const kolomGalat = galat.map(([c]) => c);
        const pesan = galat.map(([c, p]) => `${spek.kolom[c].judul}: ${p}`).join(' ');
        const valid = berubah.filter((c) => !kolomGalat.includes(c) && spek.kolom[c].field !== undefined);
        // One wrong cell must not hold back the right ones in the same row: they are saved, the wrong ones stay red.
        if (valid.length === 0) {
            return { jenis: 'tolak', kolom: kolomGalat, pesan };
        }
        return { jenis: 'ubah', kolom: valid, isi, tolak: galat.map(([c, p]) => ({ kolom: c, pesan: `${spek.kolom[c].judul}: ${p}` })) };
    }
    return { jenis: 'ubah', kolom: berubah, isi };
}

/**
 * The required columns that the user emptied on a row that exists (Delete, or Undo of the first typing of a new row).
 * The server keeps its value, so the sheet must show it again instead of an empty cell the server does not have.
 */
export function kolomWajibKosong(spek: ISpekTab, sel: readonly string[], baris: IBaris): number[] {
    return kolomMasukan(spek).filter((c) => {
        const k = spek.kolom[c];
        return (k.wajib === true || k.tidakKosong === true) && (sel[c] ?? '') === '' && (baris.sel[c] ?? '') !== '';
    });
}

// ---------- sending ----------

export type StatusHasil = 'ok' | 'dibatalkan' | 'ditolak' | 'konflik' | 'hilang' | 'galat' | 'tunggu' | 'tunda' | 'diam';

export interface IHasilBaris {
    status: StatusHasil;
    /** The row the server answered (create and change). */
    baris?: IBaris;
    /** The cells the result is about. */
    kolom: number[];
    pesan: string;
    /** A sentence per cell, when the server named the field. A cell not in here takes `pesan`. */
    pesanKolom: Map<number, string>;
    /** Cells of the same row that were not sent because their text is wrong (the valid cells were sent). */
    tolak?: ITolakSel[];
    /** A short note to show after a save (from the row the server answered). */
    catatanOk?: string;
    /** The row (or the tab) must be read again: someone else changed it, it is gone, or the answer never came. */
    muatUlang: boolean;
    /** The session is gone (401). */
    sesiHabis: boolean;
    /** The error that stops every other row too (426, 403, 429, 5xx, no network). */
    penghenti: unknown;
    /** Seconds to wait before a 429 may be tried again. */
    tungguDetik: number | null;
}

function hasilKosong(status: StatusHasil, kolom: number[], pesan: string): IHasilBaris {
    return { status, kolom, pesan, pesanKolom: new Map(), muatUlang: false, sesiHabis: false, penghenti: null, tungguDetik: null };
}

/** The meaning of a failed request for the cells: which cell is wrong, what to say, and whether to read the row again. */
export function hasilDariGalat(spek: ISpekTab, rencana: Extract<Rencana, { jenis: 'ubah' | 'tambah' }>, error: unknown): IHasilBaris {
    const pesan = pesanGalat(error);
    if (!isApiError(error)) {
        return { ...hasilKosong('galat', rencana.kolom, pesan), penghenti: error };
    }
    const hasil = hasilKosong('ditolak', rencana.kolom, pesan);
    const tersimpan = mungkinTersimpan(error);
    if (tersimpan) {
        hasil.status = 'galat';
        hasil.pesan = `${pesan} ${TEKS_BELUM_PASTI}`;
        hasil.muatUlang = true;
    }
    if (error.status === 409) {
        hasil.status = 'konflik';
        hasil.muatUlang = true;
        hasil.pesan = `${pesan} Data diubah orang lain; baris dimuat ulang.`;
    } else if (error.status === 404) {
        hasil.status = 'hilang';
        hasil.muatUlang = true;
        hasil.pesan = `${pesan} Baris ini sudah tidak ada di server; daftar dimuat ulang.`;
    } else if (error.status === 429) {
        hasil.status = 'tunggu';
        hasil.tungguDetik = error.retryAfterDetik ?? 10;
        hasil.pesan = `Server membatasi laju tulis. Dicoba lagi otomatis dalam ${hasil.tungguDetik} detik.`;
    } else if (error.status === 401) {
        hasil.sesiHabis = true;
    }
    if (error.status === 422) {
        const kodeGalat = error.kode === null ? undefined : spek.galatKode?.[error.kode];
        if (kodeGalat !== undefined) {
            const dipilih = rencana.kolom.find((c) => kodeGalat.fields.includes(spek.kolom[c].field ?? ''))
                ?? spek.kolom.findIndex((k) => kodeGalat.fields.includes(k.field ?? ''));
            if (dipilih !== undefined && dipilih >= 0) {
                hasil.pesanKolom.set(dipilih, kodeGalat.pesan);
            }
            hasil.pesan = kodeGalat.pesan;
        }
        for (const [field, teks] of error.fieldMessages()) {
            const c = spek.kolom.findIndex((k) => k.field === field || (k.field !== undefined && field.startsWith(`${k.field}.`)));
            if (c >= 0 && !hasil.pesanKolom.has(c)) {
                hasil.pesanKolom.set(c, teks);
            }
        }
    }
    if (hentikan(error) && error.status !== 409 && error.status !== 404) {
        hasil.penghenti = error;
    }
    return hasil;
}

/** Sends a plan. The answer is never thrown: a failed request is a result the cells can show. */
export async function jalankanRencana(
    spek: ISpekTab,
    client: IStudioClient,
    rencana: Rencana,
    baris: IBaris | undefined,
    tanya: (teks: string) => Promise<boolean> = async () => true
): Promise<IHasilBaris> {
    switch (rencana.jenis) {
        case 'diam':
            return hasilKosong('diam', [], '');
        case 'tunda':
            return hasilKosong('tunda', rencana.kolom, rencana.pesan);
        case 'tolak':
            return hasilKosong('ditolak', rencana.kolom, rencana.pesan);
        default:
            break;
    }
    try {
        if (rencana.jenis === 'tambah') {
            if (spek.tambah === undefined) {
                return hasilKosong('ditolak', rencana.kolom, `${spek.judul} tidak bisa diisi dengan baris baru di sini.`);
            }
            const baru = await spek.tambah(client, rencana.isi);
            return { ...hasilKosong('ok', rencana.kolom, 'Tersimpan.'), baris: baru };
        }
        if (baris === undefined || spek.ubah === undefined) {
            return hasilKosong('ditolak', rencana.kolom, spek.alasanTanpaBaris ?? `${spek.judul} tidak menerima baris baru atau hapus baris di sini.`);
        }
        const pertanyaan = spek.perluKonfirmasi?.(baris, rencana.isi);
        if (pertanyaan !== undefined && !(await tanya(pertanyaan))) {
            return hasilKosong('dibatalkan', rencana.kolom, TEKS_DIBATALKAN);
        }
        const baru = await spek.ubah(client, baris, rencana.isi);
        return { ...hasilKosong('ok', rencana.kolom, 'Tersimpan.'), baris: baru, ...(baru.catatanOk !== undefined ? { catatanOk: baru.catatanOk } : {}), ...(rencana.tolak !== undefined && rencana.tolak.length > 0 ? { tolak: rencana.tolak } : {}) };
    } catch (error) {
        return hasilDariGalat(spek, rencana, error);
    }
}

// ---------- marks on cells ----------

export type GayaTanda = 'ok' | 'galat' | 'tunda';

export interface ITandaSel {
    kolom: number;
    gaya: GayaTanda;
    /** The note of the cell. Empty for a green flash. */
    catatan: string;
}

/** What each cell of the result looks like: green for saved, red with the sentence for refused, amber for waiting. */
export function tandaDariHasil(hasil: IHasilBaris): ITandaSel[] {
    switch (hasil.status) {
        case 'ok':
            return hasil.kolom.map((kolom) => ({ kolom, gaya: 'ok', catatan: '' }));
        case 'tunda':
        case 'tunggu':
            return hasil.kolom.map((kolom) => ({ kolom, gaya: 'tunda', catatan: hasil.pesanKolom.get(kolom) ?? hasil.pesan }));
        case 'diam':
        case 'dibatalkan':
            return [];
        default:
            return hasil.kolom.map((kolom) => ({ kolom, gaya: 'galat', catatan: hasil.pesanKolom.get(kolom) ?? hasil.pesan }));
    }
}

export interface IRingkasan {
    ok: number;
    ditolak: number;
    konflik: number;
    tunda: number;
}

export function ringkasan(daftar: readonly IHasilBaris[]): IRingkasan {
    const r: IRingkasan = { ok: 0, ditolak: 0, konflik: 0, tunda: 0 };
    for (const h of daftar) {
        if (h.status === 'ok') {
            r.ok += 1;
        } else if (h.status === 'konflik' || h.status === 'hilang') {
            r.konflik += 1;
        } else if (h.status === 'tunda' || h.status === 'tunggu') {
            r.tunda += 1;
        } else if (h.status !== 'diam') {
            r.ditolak += 1;
        }
    }
    return r;
}

/** "3 tersimpan, 1 ditolak, 1 konflik, 2 menunggu." The parts that are zero are left out; undefined when nothing happened. */
export function teksRingkasan(r: IRingkasan): string | undefined {
    const bagian: string[] = [];
    if (r.ok > 0) {
        bagian.push(`${r.ok} baris tersimpan`);
    }
    if (r.ditolak > 0) {
        bagian.push(`${r.ditolak} ditolak`);
    }
    if (r.konflik > 0) {
        bagian.push(`${r.konflik} konflik (dimuat ulang)`);
    }
    if (r.tunda > 0) {
        bagian.push(`${r.tunda} menunggu`);
    }
    return bagian.length === 0 ? undefined : `${bagian.join(', ')}.`;
}

// ---------- the queue ----------

export interface ITimer {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
}

const TIMER_BIASA: ITimer = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * A queue with a key per row. `minta(kunci)` waits a short while (a debounce, so a row typed cell by cell is sent once),
 * then runs `jalankan(kunci)`. A row never runs twice at the same time: a request made while it runs makes it run once
 * more when it ends, and that second run reads the sheet again, so a change that already went out is not sent again.
 * At most `serentak` rows run at the same time, so a pasted block does not open a hundred requests.
 */
export class AntreanBaris {
    private readonly menunggu = new Map<string, unknown>();
    private readonly berjalan = new Set<string>();
    private readonly ulang = new Set<string>();
    private readonly antri: string[] = [];
    private aktif = 0;
    private penunggu: Array<() => void> = [];
    private dihentikan = false;

    constructor(
        private readonly jedaMs: number,
        private readonly jalankan: (kunci: string) => Promise<void>,
        private readonly serentak = 2,
        private readonly timer: ITimer = TIMER_BIASA
    ) {}

    /** Rows that wait, run or are queued. */
    get sibuk(): number {
        return this.menunggu.size + this.berjalan.size + this.antri.length;
    }

    minta(kunci: string, jedaMs = this.jedaMs): void {
        if (this.dihentikan) {
            return;
        }
        const lama = this.menunggu.get(kunci);
        if (lama !== undefined) {
            this.timer.clear(lama);
        }
        this.menunggu.set(kunci, this.timer.set(() => {
            this.menunggu.delete(kunci);
            this.masuk(kunci);
        }, jedaMs));
    }

    private masuk(kunci: string): void {
        if (this.berjalan.has(kunci)) {
            this.ulang.add(kunci);
            return;
        }
        if (!this.antri.includes(kunci)) {
            this.antri.push(kunci);
        }
        this.jalani();
    }

    private jalani(): void {
        while (this.aktif < this.serentak && this.antri.length > 0) {
            const kunci = this.antri.shift() as string;
            this.berjalan.add(kunci);
            this.aktif += 1;
            void this.jalankan(kunci)
                .catch(() => undefined)
                .finally(() => {
                    this.berjalan.delete(kunci);
                    this.aktif -= 1;
                    if (this.ulang.delete(kunci) && !this.dihentikan) {
                        this.antri.push(kunci);
                    }
                    this.jalani();
                    this.bangunkan();
                });
        }
    }

    private bangunkan(): void {
        if (this.sibuk === 0) {
            const daftar = this.penunggu;
            this.penunggu = [];
            for (const selesai of daftar) {
                selesai();
            }
        }
    }

    /** Resolves when nothing waits, runs or is queued. */
    tunggu(): Promise<void> {
        if (this.sibuk === 0) {
            return Promise.resolve();
        }
        return new Promise((selesai) => {
            this.penunggu.push(selesai);
        });
    }

    /** Stops the queue: what waits is dropped. What runs finishes. */
    hentikan(): void {
        this.dihentikan = true;
        for (const handle of this.menunggu.values()) {
            this.timer.clear(handle);
        }
        this.menunggu.clear();
        this.antri.length = 0;
        this.ulang.clear();
        this.bangunkan();
    }
}

// ---------- reading a list from the server ----------

export const BATAS_HALAMAN = 60;

/** Reads every page of a list. Stops at `BATAS_HALAMAN` pages and says so (`terpotong`) instead of looping on. */
export async function bacaSemuaHalaman<T>(
    ambil: (halaman: number) => Promise<{ data: T[]; adaBerikut: boolean }>
): Promise<{ data: T[]; terpotong: boolean }> {
    const data: T[] = [];
    for (let halaman = 1; halaman <= BATAS_HALAMAN; halaman += 1) {
        const h = await ambil(halaman);
        data.push(...h.data);
        if (!h.adaBerikut) {
            return { data, terpotong: false };
        }
    }
    return { data, terpotong: true };
}

/** The sentence under the sheet of a tab whose list was cut at the limit. */
export const TEKS_TERPOTONG = 'Daftar ini lebih panjang dari batas yang dimuat; sebagian baris belum tampil.';

// ---------- reading what changed ----------

/**
 * The cells a `sheet.mutation.set-range-values` changed in value: row index to the set of column indexes. A cell that
 * only carries a style (a green flash, the grey of a column) is not a change of value. `null` is a cleared cell.
 */
export function sasaranDariMutasi(cellValue: unknown): Map<number, Set<number>> {
    const hasil = new Map<number, Set<number>>();
    if (typeof cellValue !== 'object' || cellValue === null) {
        return hasil;
    }
    for (const [r, baris] of Object.entries(cellValue as Record<string, unknown>)) {
        if (typeof baris !== 'object' || baris === null) {
            continue;
        }
        for (const [c, sel] of Object.entries(baris as Record<string, unknown>)) {
            const berubah = sel === null
                || (typeof sel === 'object' && ('v' in sel || 'p' in sel || 'f' in sel || 'si' in sel));
            if (!berubah) {
                continue;
            }
            const baru = hasil.get(Number(r)) ?? new Set<number>();
            baru.add(Number(c));
            hasil.set(Number(r), baru);
        }
    }
    return hasil;
}

/** The commands that change the structure of a sheet (insert, remove, move, hide, rename a row, a column or a tab). Sorting and filtering are not here. */
const PERINTAH_STRUKTUR = /^sheet\.command\.(?:insert-(?:row|col|multi|sheet|range-move|defined)|remove-col|remove-sheet|move-(?:rows|cols|range)|delete-range-move|copy-sheet|set-worksheet-(?:name|order|hide|row-count|col-count)|set-(?:rows?|cols?)-(?:hidden|visible)|set-row-hidden|set-col-hidden|add-worksheet|set-rows|set-cols|set-frozen|cancel-frozen)/;
const PERINTAH_HAPUS_BARIS = /^sheet\.command\.remove-row/;

export function perintahStruktur(id: string): boolean {
    return PERINTAH_STRUKTUR.test(id);
}

/** The command of the right-click menu "Hapus baris" (and its variants). The workbook answers it with a question and a DELETE. */
export function perintahHapusBaris(id: string): boolean {
    return PERINTAH_HAPUS_BARIS.test(id);
}
