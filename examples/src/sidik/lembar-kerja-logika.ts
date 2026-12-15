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
 * Logic of the "Lembar kerja alat" screen: the worksheet shape of an instrument as the lab app shows it, edited in place.
 * Pure data and rules, no DOM, so the tests run in node.
 *
 * The screen draws from the ORIGINAL shape (`asli`) plus the draft changes (`draf`); the shape the server sends
 * (`bentuk`) is what the lab app reads and is used again after every save. Field and section ids never change, only
 * texts, the list of points and the repeat count. Numbers are never rounded: a point stays the text the user typed.
 */

import type { IBisaDiubahLembar, ILembarKerjaRingkas, IPerubahanLembar } from './api/tipe';

type Rec = Record<string, unknown>;

export const TEKS_KOSONG_LEMBAR = 'Tulisan tidak boleh kosong.';
export const TEKS_BUKAN_ANGKA = 'Isi dengan angka, misalnya 4,00.';
export const TEKS_TITIK_KEMBAR = 'Titik ini sudah ada.';
export const TEKS_TITIK_TERAKHIR = 'Minimal satu titik.';
export const TEKS_PINDAH_ALAT = 'Ada perubahan yang belum disimpan. Kalau pindah, perubahan itu dibuang.';
export const PETUNJUK_LEMBAR = 'Kotak abu-abu = diisi teknisi di HP. Judul, nama bagian, label, titik dan jumlah ulangan bisa diubah di sini. Bagian yang dipakai rumus tidak bisa dihapus.';

function isRec(v: unknown): v is Rec {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function teks(v: unknown): string | null {
    return typeof v === 'string' && v.trim() !== '' ? v : null;
}

// ---------- Render model ----------

export interface IFieldLembar {
    id: string;
    label: string;
    satuan: string | null;
    /** The grey box text: "diketik teknisi", "terisi otomatis", "pilih dari daftar", "tanggal". */
    keterangan: string;
    terkunci: boolean;
}

export interface ITabelLembar {
    /** Key of the points of this table in the changes (the stage of the table, or the code of its section). */
    kunci: string;
    judul: string | null;
    /** Header of the first column: "Titik (pH)". */
    kepalaTitik: string;
    /** Headers of the columns after the repeats ("Suhu (°C)"). */
    kolomTambahan: string[];
    titik: string[];
    pengulangan: number;
}

export interface IBagianLembar {
    kode: string;
    judul: string;
    halaman: number;
    field: IFieldLembar[];
    /** Printed rows of a section whose rows are fixed (for example the standards). */
    baris: string[];
    tabel: ITabelLembar[];
}

export interface ILembar {
    kodeDokumen: string | null;
    judul: string;
    jumlahHalaman: number;
    bagian: IBagianLembar[];
}

/** The grey box text of a field by its type and source. */
export function keteranganField(tipe: string | null, sumber: string | null): string {
    if (sumber === 'otomatis') {
        return 'terisi otomatis';
    }
    if (tipe === 'pilihan' || (sumber !== null && sumber.startsWith('master_'))) {
        return 'pilih dari daftar';
    }
    if (tipe === 'tanggal') {
        return 'tanggal';
    }
    if (tipe === 'centang') {
        return 'centang';
    }
    return 'diketik teknisi';
}

const POLA_ANGKA = /^-?\d+(?:\.\d+)?$/;

/** A point as text: the printed label when it is a plain number ("4.00"), else the number itself. */
function teksTitik(baris: unknown): string | null {
    if (typeof baris === 'number' && Number.isFinite(baris)) {
        return String(baris);
    }
    if (typeof baris === 'string') {
        return baris.trim() === '' ? null : baris;
    }
    if (!isRec(baris)) {
        return null;
    }
    if (typeof baris.label === 'string' && POLA_ANGKA.test(baris.label.trim())) {
        return baris.label.trim();
    }
    if (typeof baris.titik_ukur === 'number' && Number.isFinite(baris.titik_ukur)) {
        return String(baris.titik_ukur);
    }
    return teks(baris.label);
}

function teksBaris(baris: unknown): string {
    if (typeof baris === 'string') {
        return baris;
    }
    if (isRec(baris)) {
        return teks(baris.label) ?? teks(baris.nama) ?? teks(baris.judul) ?? '';
    }
    return String(baris ?? '');
}

function daftar(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}

/** Key of the points of a table: its stage, else the code of its section. */
export function kunciTabel(tabel: Rec, kodeBagian: string): string {
    return teks(tabel.tahap) ?? kodeBagian;
}

function titikAsliTabel(tabel: Rec): string[] {
    return daftar(tabel.baris).map(teksTitik).filter((t): t is string => t !== null);
}

function pengulanganAsli(asli: Rec, tabel: Rec): number {
    if (typeof asli.jumlah_pengulangan === 'number' && Number.isFinite(asli.jumlah_pengulangan)) {
        return asli.jumlah_pengulangan;
    }
    return daftar(tabel.pengulangan).length;
}

/** Points of the table as the original shape has them, by table key. */
export function titikAsli(asli: Rec): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const b of daftar(asli.bagian)) {
        if (!isRec(b)) {
            continue;
        }
        const kode = teks(b.kode) ?? '';
        for (const t of daftar(b.tabel)) {
            if (isRec(t)) {
                out[kunciTabel(t, kode)] = titikAsliTabel(t);
            }
        }
    }
    return out;
}

function labelKolom(k: unknown): string {
    if (!isRec(k)) {
        return '';
    }
    const label = teks(k.label) ?? '';
    const satuan = teks(k.satuan);
    if (teks(k.kode) === 'suhu' && satuan !== null) {
        return `Suhu (${satuan})`;
    }
    return label;
}

/** The worksheet to draw: the original shape with the draft changes applied. Ids are kept; only texts, points and repeats move. */
export function terapkan(asli: Rec, draf: IPerubahanLembar, bisa: IBisaDiubahLembar): ILembar {
    const terkunci = new Set(bisa.field_terkunci);
    const bagian: IBagianLembar[] = [];
    let halamanMaks = 1;
    for (const b of daftar(asli.bagian)) {
        if (!isRec(b)) {
            continue;
        }
        const kode = teks(b.kode) ?? '';
        const halaman = typeof b.halaman === 'number' && b.halaman >= 1 ? Math.floor(b.halaman) : 1;
        halamanMaks = Math.max(halamanMaks, halaman);
        const field: IFieldLembar[] = [];
        for (const f of daftar(b.field)) {
            if (!isRec(f) || f.hanya_admin === true) {
                continue;
            }
            const id = teks(f.kode) ?? '';
            const ubah = draf.field?.[id];
            field.push({
                id,
                label: ubah?.label ?? teks(f.label) ?? '',
                satuan: ubah?.satuan === undefined ? teks(f.satuan) : teks(ubah.satuan),
                keterangan: keteranganField(teks(f.tipe), teks(f.sumber)),
                terkunci: terkunci.has(id),
            });
        }
        const tabel: ITabelLembar[] = [];
        for (const t of daftar(b.tabel)) {
            if (!isRec(t)) {
                continue;
            }
            const kunci = kunciTabel(t, kode);
            const kolom = daftar(t.kolom);
            const pertama = isRec(kolom[0]) ? kolom[0] : {};
            const satuan = teks(pertama.satuan);
            tabel.push({
                kunci,
                judul: teks(t.judul),
                kepalaTitik: satuan === null ? 'Titik' : `Titik (${satuan})`,
                kolomTambahan: kolom.slice(1).map(labelKolom).filter((x) => x !== ''),
                titik: draf.titik?.[kunci] ?? titikAsliTabel(t),
                pengulangan: draf.jumlah_pengulangan ?? pengulanganAsli(asli, t),
            });
        }
        bagian.push({
            kode,
            judul: draf.bagian?.[kode]?.judul ?? teks(b.judul) ?? '',
            halaman,
            field,
            baris: daftar(b.baris).map(teksBaris).filter((x) => x !== ''),
            tabel,
        });
    }
    return {
        kodeDokumen: teks(asli.kode_dokumen),
        judul: draf.judul ?? teks(asli.judul) ?? '',
        jumlahHalaman: halamanMaks,
        bagian,
    };
}

// ---------- Count of changes ----------

function ratakan(p: IPerubahanLembar): Map<string, string> {
    const m = new Map<string, string>();
    if (p.judul !== undefined) {
        m.set('judul', p.judul);
    }
    for (const [kode, v] of Object.entries(p.bagian ?? {})) {
        if (v.judul !== undefined) {
            m.set(`bagian:${kode}`, v.judul);
        }
    }
    for (const [id, v] of Object.entries(p.field ?? {})) {
        if (v.label !== undefined) {
            m.set(`field:${id}:label`, v.label);
        }
        if (v.satuan !== undefined) {
            m.set(`field:${id}:satuan`, v.satuan);
        }
    }
    for (const [kunci, v] of Object.entries(p.titik ?? {})) {
        m.set(`titik:${kunci}`, JSON.stringify(v));
    }
    if (p.jumlah_pengulangan !== undefined) {
        m.set('pengulangan', String(p.jumlah_pengulangan));
    }
    return m;
}

/** How many things differ between the saved changes and the draft (a list of points counts once per table). */
export function hitungPerubahan(tersimpan: IPerubahanLembar, draf: IPerubahanLembar): number {
    const a = ratakan(tersimpan);
    const b = ratakan(draf);
    let n = 0;
    for (const kunci of new Set([...a.keys(), ...b.keys()])) {
        if (a.get(kunci) !== b.get(kunci)) {
            n += 1;
        }
    }
    return n;
}

export function teksJumlahPerubahan(n: number): string {
    return n === 0 ? 'Belum ada perubahan' : `${n} perubahan belum disimpan`;
}

// ---------- Editing ----------

export type TargetTeks =
    | { jenis: 'judul' }
    | { jenis: 'bagian'; kode: string }
    | { jenis: 'field'; id: string; sifat: 'label' | 'satuan' };

export type HasilSunting = { draf: IPerubahanLembar; galat?: undefined } | { draf?: undefined; galat: string };

export function kunciTarget(t: TargetTeks): string {
    if (t.jenis === 'judul') {
        return 'judul';
    }
    return t.jenis === 'bagian' ? `bagian:${t.kode}` : `field:${t.id}:${t.sifat}`;
}

function salin(p: IPerubahanLembar): IPerubahanLembar {
    return JSON.parse(JSON.stringify(p)) as IPerubahanLembar;
}

/** Drops the empty groups so a draft with no change equals `{}`. */
function bersihkan(p: IPerubahanLembar): IPerubahanLembar {
    if (p.bagian !== undefined) {
        for (const [k, v] of Object.entries(p.bagian)) {
            if (v.judul === undefined) {
                delete p.bagian[k];
            }
        }
        if (Object.keys(p.bagian).length === 0) {
            delete p.bagian;
        }
    }
    if (p.field !== undefined) {
        for (const [k, v] of Object.entries(p.field)) {
            if (v.label === undefined && v.satuan === undefined) {
                delete p.field[k];
            }
        }
        if (Object.keys(p.field).length === 0) {
            delete p.field;
        }
    }
    if (p.titik !== undefined && Object.keys(p.titik).length === 0) {
        delete p.titik;
    }
    return p;
}

function nilaiAsliTeks(asli: Rec, t: TargetTeks): string | null {
    if (t.jenis === 'judul') {
        return teks(asli.judul);
    }
    for (const b of daftar(asli.bagian)) {
        if (!isRec(b)) {
            continue;
        }
        if (t.jenis === 'bagian') {
            if (b.kode === t.kode) {
                return teks(b.judul);
            }
            continue;
        }
        for (const f of daftar(b.field)) {
            if (isRec(f) && f.kode === t.id) {
                return teks(t.sifat === 'label' ? f.label : f.satuan);
            }
        }
    }
    return null;
}

/** Sets a text (title, section title, field label or unit). The same text as the original removes the change. */
export function suntingTeks(draf: IPerubahanLembar, asli: Rec, target: TargetTeks, nilai: string): HasilSunting {
    const baru = nilai.trim();
    if (baru === '') {
        return { galat: TEKS_KOSONG_LEMBAR };
    }
    const kembali = nilaiAsliTeks(asli, target) === baru;
    const p = salin(draf);
    if (target.jenis === 'judul') {
        if (kembali) {
            delete p.judul;
        } else {
            p.judul = baru;
        }
    } else if (target.jenis === 'bagian') {
        p.bagian = { ...p.bagian };
        if (kembali) {
            delete p.bagian[target.kode];
        } else {
            p.bagian[target.kode] = { judul: baru };
        }
    } else {
        p.field = { ...p.field };
        const kini = { ...p.field[target.id] };
        if (kembali) {
            delete kini[target.sifat];
        } else {
            kini[target.sifat] = baru;
        }
        p.field[target.id] = kini;
    }
    return { draf: bersihkan(p) };
}

/** The text a user typed as a point: "4,00" becomes "4.00". Only the separator changes; no digit is touched. */
export function normalisasiTitik(nilai: string): string | null {
    const t = nilai.trim().replace(',', '.');
    return POLA_ANGKA.test(t) ? t : null;
}

/** Current points of a table: the draft list, else the original. */
export function titikKini(draf: IPerubahanLembar, asli: Rec, kunci: string): string[] {
    return draf.titik?.[kunci] ?? titikAsli(asli)[kunci] ?? [];
}

function setTitik(draf: IPerubahanLembar, asli: Rec, kunci: string, daftarBaru: string[]): IPerubahanLembar {
    const p = salin(draf);
    const dasar = titikAsli(asli)[kunci] ?? [];
    p.titik = { ...p.titik };
    if (JSON.stringify(dasar) === JSON.stringify(daftarBaru)) {
        delete p.titik[kunci];
    } else {
        p.titik[kunci] = daftarBaru;
    }
    return bersihkan(p);
}

/** Changes the point at `indeks`; `indeks` equal to the length adds one at the end. */
export function suntingTitik(draf: IPerubahanLembar, asli: Rec, kunci: string, indeks: number, nilai: string): HasilSunting {
    const angka = normalisasiTitik(nilai);
    if (angka === null) {
        return { galat: TEKS_BUKAN_ANGKA };
    }
    const kini = titikKini(draf, asli, kunci);
    if (indeks < 0 || indeks > kini.length) {
        return { galat: TEKS_BUKAN_ANGKA };
    }
    const lain = kini.filter((_, i) => i !== indeks);
    if (lain.some((t) => Number(t) === Number(angka))) {
        return { galat: TEKS_TITIK_KEMBAR };
    }
    const baru = [...kini];
    baru[indeks] = angka;
    return { draf: setTitik(draf, asli, kunci, baru) };
}

export function hapusTitik(draf: IPerubahanLembar, asli: Rec, kunci: string, indeks: number): HasilSunting {
    const kini = titikKini(draf, asli, kunci);
    if (kini.length <= 1) {
        return { galat: TEKS_TITIK_TERAKHIR };
    }
    return { draf: setTitik(draf, asli, kunci, kini.filter((_, i) => i !== indeks)) };
}

/** The repeat count the sheet shows now: the draft, else the original. */
export function pengulanganKini(draf: IPerubahanLembar, asli: Rec): number {
    if (draf.jumlah_pengulangan !== undefined) {
        return draf.jumlah_pengulangan;
    }
    for (const b of daftar(asli.bagian)) {
        if (isRec(b)) {
            for (const t of daftar(b.tabel)) {
                if (isRec(t)) {
                    return pengulanganAsli(asli, t);
                }
            }
        }
    }
    return 0;
}

export function teksBatasUlangan(bisa: IBisaDiubahLembar): string {
    return `Jumlah ulangan harus ${bisa.pengulangan_min ?? 1} sampai ${bisa.pengulangan_maks ?? '...'}.`;
}

/** Sets the repeat count. Outside the limits of the server it is refused here too. */
export function aturPengulangan(draf: IPerubahanLembar, asli: Rec, bisa: IBisaDiubahLembar, jumlah: number): HasilSunting {
    const min = bisa.pengulangan_min ?? 1;
    if (!Number.isInteger(jumlah) || jumlah < min || (bisa.pengulangan_maks !== null && jumlah > bisa.pengulangan_maks)) {
        return { galat: teksBatasUlangan(bisa) };
    }
    const p = salin(draf);
    let dasar = 0;
    for (const b of daftar(asli.bagian)) {
        if (isRec(b)) {
            for (const t of daftar(b.tabel)) {
                if (isRec(t) && dasar === 0) {
                    dasar = pengulanganAsli(asli, t);
                }
            }
        }
    }
    if (jumlah === dasar) {
        delete p.jumlah_pengulangan;
    } else {
        p.jumlah_pengulangan = jumlah;
    }
    return { draf: bersihkan(p) };
}

/** Body of `PUT`: only what the server allows to change, and no empty group. */
export function susunBodyPut(draf: IPerubahanLembar, bisa: IBisaDiubahLembar): { perubahan: IPerubahanLembar } {
    const p = salin(draf);
    if (!bisa.titik) {
        delete p.titik;
    }
    if (!bisa.pengulangan) {
        delete p.jumlah_pengulangan;
    }
    return { perubahan: bersihkan(p) };
}

/** Whether the buttons "+ Titik" and "+ Ulangan" show. */
export function tombolTambah(bisa: IBisaDiubahLembar): { titik: boolean; ulangan: boolean } {
    return { titik: bisa.titik, ulangan: bisa.pengulangan };
}

// ---------- Errors of a 422 ----------

export interface IGalatPetaLembar {
    /** Sentence per target key (`kunciTarget`, or `titik:<kunci>` and `pengulangan`). */
    perTarget: Record<string, string>;
    /** Sentences that belong to no text on the sheet. */
    umum: string[];
}

/** Puts the field errors of a 422 (`perubahan.field.<id>.label` and the like) next to the text they belong to. */
export function petakanGalat(errors: Record<string, string[]>, pesan: string): IGalatPetaLembar {
    const perTarget: Record<string, string> = {};
    const umum: string[] = [];
    const tambah = (kunci: string, kalimat: string[]): void => {
        perTarget[kunci] = [perTarget[kunci], ...kalimat].filter((x) => x !== undefined && x !== '').join(' ');
    };
    for (const [kunciMentah, kalimat] of Object.entries(errors)) {
        const k = kunciMentah.replace(/^perubahan\.?/, '');
        let m: RegExpMatchArray | null;
        if (k === 'judul') {
            tambah('judul', kalimat);
        } else if (k === 'jumlah_pengulangan') {
            tambah('pengulangan', kalimat);
        } else if ((m = k.match(/^bagian\.(.+?)(?:\.judul)?$/)) !== null) {
            tambah(`bagian:${m[1]}`, kalimat);
        } else if (/^field\..+\.(hapus|sembunyi|tampil|tipe|wajib|kode)$/.test(k)) {
            // Locked or unknown keys of a field: the screen has no control for them, so the sentence is general.
            umum.push(...kalimat);
        } else if ((m = k.match(/^field\.(.+)\.(label|satuan)$/)) !== null) {
            tambah(`field:${m[1]}:${m[2]}`, kalimat);
        } else if ((m = k.match(/^field\.(.+)$/)) !== null) {
            tambah(`field:${m[1]}:label`, kalimat);
        } else if ((m = k.match(/^titik\.(.+?)(?:\.\d+)?$/)) !== null) {
            tambah(`titik:${m[1]}`, kalimat);
        } else {
            umum.push(...kalimat);
        }
    }
    if (Object.keys(perTarget).length === 0 && umum.length === 0 && pesan !== '') {
        umum.push(pesan);
    }
    return { perTarget, umum };
}

// ---------- List of instruments ----------

export function saringAlat(daftarAlat: readonly ILembarKerjaRingkas[], q: string): ILembarKerjaRingkas[] {
    const kata = q.trim().toLowerCase();
    if (kata === '') {
        return [...daftarAlat];
    }
    return daftarAlat.filter((a) => a.nama.toLowerCase().includes(kata) || (a.kode_dokumen ?? '').toLowerCase().includes(kata));
}

/** "FM-0509" out of "SIDIK-FM-CAL-0509_Rev.4"; the whole code when it has another shape. */
export function kodePendek(kodeDokumen: string | null): string {
    if (kodeDokumen === null) {
        return '';
    }
    const m = kodeDokumen.match(/(\d{4})/);
    return m === null ? kodeDokumen : `FM-${m[1]}`;
}
