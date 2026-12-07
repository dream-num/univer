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
 * The rules of the Data Acuan screen, without DOM so the tests run in node: reading the cells of a version out of its
 * `isi` (the same walk as the server's `SelAcuan::baris`), what a typed text may become, which cells changed, the
 * order of the one-cell-at-a-time save, and the words of every error. The server decides every rule; this module only
 * refuses what cannot be sent exactly: a number never goes through rounding, and a cell that is not a plain value is
 * never edited here.
 */

import type { NilaiSel, NodeJson } from './api/angka-teks';
import type {
    IHasilSuntingSel,
    IIsiSuntingSel,
    IKolomAcuan,
    ILembarAcuan,
    IPaketAcuan,
    ISuntinganSel,
    IVersiAcuan,
    NilaiKirimSel,
} from './api/tipe';
import { angkaDariTeks, jelaskanGalatAkun, samaAngka } from './akun-logika';
import { AngkaTeks, keNilaiSel } from './api/angka-teks';
import { isApiError } from './api/galat';

export const TEKS_PENGESAHAN_ACUAN = 'Pengesahan dilakukan orang lain di aplikasi lab (aturan dua orang). Sertifikat yang sudah terbit tidak berubah.';

export const MIN_ALASAN_ACUAN = 3;
export const MAKS_ALASAN_ACUAN = 500;

// ---------- reading the cells ----------

export interface IBarisAcuan {
    /** The row key the routes use: `0` for an `objek` sheet, a map key, a list key or position; `awalan:` for a parent. */
    kunci: string;
    sel: Map<string, NilaiSel>;
}

export interface ILembarTerbaca {
    lembar: ILembarAcuan;
    baris: IBarisAcuan[];
}

function anak(node: NodeJson | undefined, segmen: string): NodeJson | undefined {
    if (node instanceof Map) {
        return node.get(segmen);
    }
    if (Array.isArray(node) && /^\d+$/.test(segmen)) {
        return node[Number(segmen)];
    }
    return undefined;
}

function adaAnak(node: NodeJson | undefined, segmen: string): boolean {
    if (node instanceof Map) {
        return node.has(segmen);
    }
    return Array.isArray(node) && /^\d+$/.test(segmen) && Number(segmen) < node.length;
}

function entri(node: NodeJson): Array<[string, NodeJson]> {
    if (node instanceof Map) {
        return [...node];
    }
    return Array.isArray(node) ? node.map((v, i): [string, NodeJson] => [String(i), v]) : [];
}

function wadah(node: NodeJson | undefined): node is Map<string, NodeJson> | NodeJson[] {
    return node instanceof Map || Array.isArray(node);
}

function gabungKunci(awalan: string, kunci: string): string {
    return awalan === '' ? kunci : `${awalan}:${kunci}`;
}

/**
 * A row key taken from a number in the file. PHP writes a float without a trailing zero (`1.0` is `1`), so the key does
 * the same; the server compares keys as text and answers 422 `sel_tidak_ada` when a key does not match.
 */
function kunciDariAngka(teks: string): string {
    if (!/^-?\d+\.\d+$/.test(teks)) {
        return teks;
    }
    return teks.replace(/0+$/, '').replace(/\.$/, '');
}

function kunciDariNilai(node: NodeJson | undefined): string | null {
    if (node instanceof AngkaTeks) {
        return kunciDariAngka(node.teks);
    }
    if (typeof node === 'string') {
        return node;
    }
    if (typeof node === 'boolean') {
        return node ? '1' : '';
    }
    return null;
}

/** The nodes at `jalur`, keyed by the parent prefix (`''` when the path has no `*`). */
function simpul(isi: NodeJson, jalur: string): Map<string, NodeJson> {
    let sekarang = new Map<string, NodeJson>([['', isi]]);
    if (jalur === '') {
        return sekarang;
    }
    for (const segmen of jalur.split('/')) {
        const lanjut = new Map<string, NodeJson>();
        for (const [awalan, node] of sekarang) {
            if (!wadah(node)) {
                continue;
            }
            if (segmen === '*') {
                for (const [k, a] of entri(node)) {
                    lanjut.set(gabungKunci(awalan, k), a);
                }
            } else if (adaAnak(node, segmen)) {
                lanjut.set(awalan, anak(node, segmen) as NodeJson);
            }
        }
        sekarang = lanjut;
    }
    return sekarang;
}

function ambilKolom(obj: NodeJson, kolom: readonly string[], ke: Map<string, NilaiSel>): void {
    for (const k of kolom) {
        if (adaAnak(obj, k)) {
            ke.set(k, keNilaiSel(anak(obj, k)));
        }
    }
}

/**
 * The rows of one sheet. Mirrors `SelAcuan::baris` of the API: the kinds `objek`, `baris` and `daftar`, the `*` of a
 * path as a parent prefix, and a column absent from the file is absent from the row (not an empty cell).
 */
export function bacaLembar(lembar: ILembarAcuan, isi: NodeJson): IBarisAcuan[] {
    const kolom = lembar.kolom.map((k) => k.kode);
    const kunciKolom = lembar.kunci;
    const hasil: IBarisAcuan[] = [];

    for (const [awalan, node] of simpul(isi, lembar.jalur)) {
        if (!wadah(node)) {
            continue;
        }
        if (lembar.jenis === 'objek') {
            const sel = new Map<string, NilaiSel>();
            ambilKolom(node, kolom, sel);
            hasil.push({ kunci: gabungKunci(awalan, '0'), sel });
        } else if (lembar.jenis === 'baris') {
            const kolomNilai = kolom.filter((k) => k !== kunciKolom);
            for (const [k, nilai] of entri(node)) {
                const sel = new Map<string, NilaiSel>();
                if (kunciKolom !== null) {
                    sel.set(kunciKolom, { jenis: 'teks', teks: k });
                }
                if (nilai instanceof Map) {
                    ambilKolom(nilai, kolomNilai, sel);
                } else if (kolomNilai.length === 1) {
                    sel.set(kolomNilai[0], keNilaiSel(nilai));
                }
                hasil.push({ kunci: gabungKunci(awalan, k), sel });
            }
        } else if (lembar.jenis === 'daftar') {
            if (!Array.isArray(node)) {
                continue;
            }
            node.forEach((obj, posisi) => {
                if (!wadah(obj)) {
                    return;
                }
                const kunciNilai = kunciKolom !== null && adaAnak(obj, kunciKolom) ? kunciDariNilai(anak(obj, kunciKolom)) : null;
                const sel = new Map<string, NilaiSel>();
                ambilKolom(obj, kolom, sel);
                hasil.push({ kunci: gabungKunci(awalan, kunciNilai ?? String(posisi)), sel });
            });
        }
    }
    return hasil;
}

const KOLASI_ALAMI = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });

/** The part of a row key after the parent prefix (`awalan:kunci`), which is the key of the row itself. */
function kunciSendiri(kunci: string): string {
    return kunci.slice(kunci.lastIndexOf(':') + 1);
}

/** The parent prefix of a row key, `''` when it has none. */
function awalanKunci(kunci: string): string {
    const i = kunci.lastIndexOf(':');
    return i < 0 ? '' : kunci.slice(0, i);
}

function keAngkaUrut(teks: string): number {
    const t = teks.trim();
    return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/**
 * The rows in the order the screen shows them. Only the DISPLAY is ordered: a `baris` sheet is a map whose keys the
 * server writes as text (`1.9, 100.0, 11.0 ...`), so it is shown in natural-numeric order (by value when every key is a
 * number, otherwise by text with digit runs compared as numbers). A `daftar` or `objek` sheet keeps the order of the
 * file, which means something (a list position). Keys, values and the order the edits are sent in are not touched: the
 * input is not changed and `susunRencana` still walks `bacaLembar`.
 */
export function urutkanBarisTampil(lembar: Pick<ILembarAcuan, 'jenis'>, baris: readonly IBarisAcuan[]): IBarisAcuan[] {
    const salinan = [...baris];
    if (lembar.jenis !== 'baris') {
        return salinan;
    }
    const semuaAngka = salinan.every((b) => !Number.isNaN(keAngkaUrut(kunciSendiri(b.kunci))));
    return salinan.sort((a, b) => {
        const induk = KOLASI_ALAMI.compare(awalanKunci(a.kunci), awalanKunci(b.kunci));
        if (induk !== 0) {
            return induk;
        }
        if (semuaAngka) {
            const selisih = keAngkaUrut(kunciSendiri(a.kunci)) - keAngkaUrut(kunciSendiri(b.kunci));
            if (selisih !== 0) {
                return selisih;
            }
        }
        return KOLASI_ALAMI.compare(a.kunci, b.kunci);
    });
}

/** Every sheet of the package schema read out of one version. */
export function bacaVersi(lembar: readonly ILembarAcuan[], isi: NodeJson): ILembarTerbaca[] {
    return lembar.map((l) => ({ lembar: l, baris: bacaLembar(l, isi) }));
}

/** The identity of a cell in the edit map. */
export function kunciSel(lembar: string, kunciBaris: string, kolom: string): string {
    return JSON.stringify([lembar, kunciBaris, kolom]);
}

/** Cells of a read version by `kunciSel`, for the comparison with the base version. */
export function petaSel(terbaca: readonly ILembarTerbaca[]): Map<string, NilaiSel> {
    const peta = new Map<string, NilaiSel>();
    for (const { lembar, baris } of terbaca) {
        for (const b of baris) {
            for (const [kolom, nilai] of b.sel) {
                peta.set(kunciSel(lembar.kode, b.kunci, kolom), nilai);
            }
        }
    }
    return peta;
}

/** The text of a cell as the form keeps it: the number exactly as the file wrote it. */
export function teksSel(nilai: NilaiSel | undefined): string {
    if (nilai === undefined || nilai.jenis === 'kosong') {
        return '';
    }
    if (nilai.jenis === 'bool') {
        return nilai.nilai ? 'true' : 'false';
    }
    return nilai.teks;
}

export function labelBool(teks: string): string {
    return teks === 'true' ? 'Ya' : teks === 'false' ? 'Tidak' : teks;
}

/** Strict, as the server compares: `200` and `200.0` differ, and a cell absent on one side differs from a null. */
export function selBerbeda(sekarang: NilaiSel | undefined, dasar: NilaiSel | undefined): boolean {
    if (sekarang === undefined || dasar === undefined) {
        return sekarang !== dasar;
    }
    if (sekarang.jenis !== dasar.jenis) {
        return true;
    }
    return teksSel(sekarang) !== teksSel(dasar);
}

// ---------- what may be edited ----------

const TIPE_BISA_DIEDIT: readonly string[] = [
    'desimal',
    'desimal_opsional',
    'desimal_kosong',
    'bulat',
    'teks',
    'teks_kosong',
    'tanggal',
    'boolean',
    'angka_atau_teks',
];

export interface IKemungkinanEdit {
    bisa: boolean;
    sebab?: string;
}

/** Whether a cell can be edited here. The list columns, the row key column and anything that is not a plain value cannot. */
export function bisaDiedit(lembar: ILembarAcuan, kolom: IKolomAcuan, nilai: NilaiSel | undefined): IKemungkinanEdit {
    if (lembar.kunci !== null && lembar.kunci === kolom.kode) {
        return { bisa: false, sebab: 'Kolom kunci baris tidak bisa diubah.' };
    }
    if (kolom.tipe === 'daftar_angka' || kolom.tipe === 'daftar_teks') {
        return { bisa: false, sebab: 'Kolom daftar belum bisa diubah di Studio.' };
    }
    if (!TIPE_BISA_DIEDIT.includes(kolom.tipe)) {
        return { bisa: false, sebab: 'Tipe kolom ini belum bisa diubah di Studio.' };
    }
    if (nilai === undefined) {
        return { bisa: false, sebab: 'Sel ini tidak ada di isi; Studio tidak menambah baris atau kolom.' };
    }
    if (nilai.jenis === 'struktur') {
        return { bisa: false, sebab: 'Sel ini berisi daftar atau objek; tidak bisa diubah di sini.' };
    }
    return { bisa: true };
}

// ---------- typed text to a value ----------

/** Plain decimal text without sign, leading zeros of the whole part, or trailing zeros of the fraction. */
function kanonikDesimal(teks: string): string | null {
    const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(teks);
    if (m === null) {
        return null;
    }
    const [, tanda, bulat, pecahan = '', eksponen = '0'] = m;
    let digit = bulat + pecahan;
    let titik = bulat.length + Number(eksponen);
    if (titik < 0) {
        digit = '0'.repeat(-titik) + digit;
        titik = 0;
    } else if (titik > digit.length) {
        digit += '0'.repeat(titik - digit.length);
    }
    const kiri = digit.slice(0, titik).replace(/^0+/, '');
    const kanan = digit.slice(titik).replace(/0+$/, '');
    if (kiri === '' && kanan === '') {
        return '0';
    }
    return `${tanda}${kiri === '' ? '0' : kiri}${kanan === '' ? '' : `.${kanan}`}`;
}

export type HasilAngka = { nilai: number } | { galat: string };

export const GALAT_ANGKA = 'Isi dengan angka, mis. 0,0004.';
export const GALAT_PRESISI = 'Angka ini punya lebih banyak digit daripada yang bisa disimpan tepat. Studio tidak membulatkan; persingkat angkanya.';

/**
 * A typed number for the JSON body. Refused when the number that would travel is not the number that was typed (a
 * literal with more digits than a double holds): the screen never rounds a digit away quietly.
 */
export function angkaTepat(teks: string): HasilAngka {
    const t = teks.trim();
    const n = angkaDariTeks(t);
    if (n === null) {
        return { galat: GALAT_ANGKA };
    }
    if (kanonikDesimal(t.replace(',', '.')) !== kanonikDesimal(JSON.stringify(n))) {
        return { galat: GALAT_PRESISI };
    }
    return { nilai: n };
}

export type HasilNilai = { nilai: NilaiKirimSel } | { galat: string };

const KONTROL = /[\u0000-\u001F\u007F]/;

function periksaTeks(teks: string): HasilNilai {
    const panjang = [...teks].length;
    if (panjang < 1 || panjang > 255) {
        return { galat: 'Teks harus 1 sampai 255 karakter.' };
    }
    if (KONTROL.test(teks)) {
        return { galat: 'Teks tidak boleh memuat karakter kontrol.' };
    }
    return { nilai: teks };
}

function tanggalSah(teks: string): boolean {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks);
    if (m === null) {
        return false;
    }
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** What a typed text becomes for a column, or why it cannot be sent. `lama` is the value now in the cell. */
export function periksaNilaiSel(kolom: IKolomAcuan, teks: string, lama: NilaiSel | undefined): HasilNilai {
    switch (kolom.tipe) {
        case 'desimal':
        case 'desimal_opsional': {
            if (teks.trim() === '') {
                return { galat: 'Wajib diisi.' };
            }
            return angkaTepat(teks);
        }
        case 'desimal_kosong':
            return teks.trim() === '' ? { nilai: null } : angkaTepat(teks);
        case 'bulat': {
            const t = teks.trim();
            if (!/^-?\d+$/.test(t)) {
                return { galat: 'Isi dengan bilangan bulat.' };
            }
            const n = Number(t);
            return Number.isSafeInteger(n) ? { nilai: n } : { galat: GALAT_PRESISI };
        }
        case 'teks':
            return periksaTeks(teks);
        case 'teks_kosong':
            return teks === '' ? { nilai: null } : periksaTeks(teks);
        case 'tanggal':
            return tanggalSah(teks.trim()) ? { nilai: teks.trim() } : { galat: 'Tulis tanggal sah: tahun-bulan-hari, mis. 2027-03-31.' };
        case 'boolean':
            return teks === 'true' || teks === 'false' ? { nilai: teks === 'true' } : { galat: 'Pilih Ya atau Tidak.' };
        case 'angka_atau_teks': {
            if (lama?.jenis !== 'teks' && angkaDariTeks(teks.trim()) !== null) {
                return angkaTepat(teks);
            }
            return periksaTeks(teks);
        }
        default:
            return { galat: 'Tipe kolom ini belum bisa diubah di Studio.' };
    }
}

/** Whether the typed text is a change from the cell. A comma and a point are one number; `200` for `200.0` is no change. */
export function berubahDariLama(teks: string, lama: NilaiSel | undefined): boolean {
    if (lama === undefined) {
        return false;
    }
    switch (lama.jenis) {
        case 'kosong':
            return teks.trim() !== '';
        case 'angka':
            return !samaAngka(teks.trim(), lama.teks);
        case 'teks':
            return teks !== lama.teks;
        case 'bool':
            return teks !== String(lama.nilai);
        default:
            return false;
    }
}

// ---------- the plan of a save ----------

export interface ILangkahKirim {
    kunci: string;
    lembar: string;
    kunciBaris: string;
    kolom: string;
    /** "Konstanta · baris 0 · Wringing (um)", for the lists and the messages. */
    label: string;
    nilai: NilaiKirimSel;
    konfirmasiKolom: boolean;
}

export interface IRencanaAcuan {
    /** In the order of the sheets, rows and columns, so a retry sends the same sequence. */
    langkah: ILangkahKirim[];
    /** Problem per cell key: shown at the cell, and nothing is sent while there is one. */
    galat: Map<string, string>;
    /** Edits that turned out to equal the cell. They are not sent. */
    tanpaPerubahan: string[];
}

export function labelSel(lembar: ILembarAcuan, kunciBaris: string, kolom: IKolomAcuan): string {
    return `${lembar.label} · baris ${kunciBaris} · ${kolom.label}`;
}

/** Turns what was typed (by `kunciSel`) into the cells to send. Every typed cell is checked before one is sent. */
export function susunRencana(terbaca: readonly ILembarTerbaca[], edits: ReadonlyMap<string, string>): IRencanaAcuan {
    const langkah: ILangkahKirim[] = [];
    const galat = new Map<string, string>();
    const tanpaPerubahan: string[] = [];
    const terlihat = new Set<string>();

    for (const { lembar, baris } of terbaca) {
        for (const b of baris) {
            for (const kolom of lembar.kolom) {
                const kunci = kunciSel(lembar.kode, b.kunci, kolom.kode);
                const teks = edits.get(kunci);
                if (teks === undefined) {
                    continue;
                }
                terlihat.add(kunci);
                const lama = b.sel.get(kolom.kode);
                const boleh = bisaDiedit(lembar, kolom, lama);
                if (!boleh.bisa) {
                    galat.set(kunci, boleh.sebab ?? 'Sel ini tidak bisa diubah.');
                    continue;
                }
                if (!berubahDariLama(teks, lama)) {
                    tanpaPerubahan.push(kunci);
                    continue;
                }
                const hasil = periksaNilaiSel(kolom, teks, lama);
                if ('galat' in hasil) {
                    galat.set(kunci, hasil.galat);
                    continue;
                }
                langkah.push({
                    kunci,
                    lembar: lembar.kode,
                    kunciBaris: b.kunci,
                    kolom: kolom.kode,
                    label: labelSel(lembar, b.kunci, kolom),
                    nilai: hasil.nilai,
                    konfirmasiKolom: kolom.perlu_konfirmasi,
                });
            }
        }
    }
    for (const kunci of edits.keys()) {
        if (!terlihat.has(kunci)) {
            galat.set(kunci, 'Sel ini sudah tidak ada di draf. Muat ulang.');
        }
    }
    return { langkah, galat, tanpaPerubahan };
}

export function periksaAlasanAcuan(alasan: string): string | null {
    const t = alasan.trim();
    if ([...t].length < MIN_ALASAN_ACUAN) {
        return `Tulis alasan, minimal ${MIN_ALASAN_ACUAN} huruf.`;
    }
    if ([...t].length > MAKS_ALASAN_ACUAN) {
        return `Alasan terlalu panjang, maksimal ${MAKS_ALASAN_ACUAN} huruf.`;
    }
    return null;
}

/** The body of one `PUT .../sel`. The number stays a number; the hash is the one of the answer before. */
export function isiSunting(langkah: ILangkahKirim, alasan: string, hash: string): IIsiSuntingSel {
    return {
        lembar: langkah.lembar,
        kunci_baris: langkah.kunciBaris,
        kolom: langkah.kolom,
        nilai: langkah.nilai,
        alasan: alasan.trim(),
        base_isi_sha256: hash,
        konfirmasi_kolom: langkah.konfirmasiKolom,
    };
}

// ---------- errors ----------

export type JenisGalatAcuan = 'draf_berubah' | 'bukan_draf' | 'draf_sudah_ada' | 'nilai_sama' | 'sel' | 'lain';

export interface IPenjelasanAcuan {
    jenis: JenisGalatAcuan;
    pesan: string;
    /** The screen must read the draft and its hash again before it sends anything else. */
    muatUlang: boolean;
    /** True for a refusal that belongs to ONE cell and leaves the draft as it was: the save may go on with the next cell. */
    hanyaSatuSel: boolean;
    /** The answer was never seen, so the edit may have been stored. */
    mungkinTersimpan: boolean;
}

const PESAN_KODE: Readonly<Record<string, string>> = {
    sel_di_luar_skema: 'Sel ini tidak ada di skema paket.',
    sel_tidak_ada: 'Sel ini tidak ada di isi draf. Studio tidak menambah baris atau kolom.',
    kolom_kunci_tidak_boleh: 'Kolom kunci baris tidak bisa diubah.',
    kunci_ambigu: 'Kunci baris ini menunjuk lebih dari satu baris, jadi tidak bisa diubah di sini.',
    sel_bukan_skalar: 'Sel ini berisi daftar atau objek; tidak bisa diubah di sini.',
    tipe_kolom_belum_didukung: 'Tipe kolom ini belum bisa diubah di Studio.',
    konfirmasi_kolom_wajib: 'Kolom ini perlu konfirmasi sebelum diubah.',
    nilai_tidak_valid: 'Nilai tidak cocok dengan tipe kolom.',
    nilai_tidak_terbaca: 'Nilai tidak terbaca oleh server.',
    presisi_hilang: GALAT_PRESISI,
    jenis_tidak_didukung: 'Hanya versi data yang bisa diubah di sini.',
    skema_tidak_ada: 'Paket ini tidak punya skema data acuan di server.',
    skema_versi_beda: 'Skema draf berbeda dari skema server sekarang. Draf ini tidak bisa diubah; buang dan buat draf baru.',
    tidak_ada_versi_berlaku: 'Paket ini belum punya versi yang berlaku hari ini, jadi draf tidak bisa dibuat.',
    isi_tidak_kanonik: 'Isi draf tersimpan tidak stabil. Hubungi pengembang dan jangan lanjutkan menyunting.',
    nomor_versi_bentrok: 'Dua permintaan bertabrakan. Coba sekali lagi.',
};

/** The sentence for an error of the Data Acuan calls, by the `kode` of the server, never by its words. */
export function jelaskanGalatAcuan(error: unknown): IPenjelasanAcuan {
    const dasar = { muatUlang: false, hanyaSatuSel: false, mungkinTersimpan: false };
    if (isApiError(error) && error.kind === 'http' && !error.klienKedaluwarsa) {
        const kode = error.kode;
        if (error.status === 409 && kode === 'draf_berubah') {
            return { ...dasar, jenis: 'draf_berubah', pesan: 'Draf berubah sejak dimuat (mungkin oleh orang lain). Muat ulang, periksa nilainya, lalu simpan lagi.', muatUlang: true };
        }
        if (error.status === 409 && kode === 'bukan_draf') {
            return { ...dasar, jenis: 'bukan_draf', pesan: 'Versi ini bukan draf lagi (sudah diajukan, disahkan, atau dibuang). Muat ulang.', muatUlang: true };
        }
        if (error.status === 409 && kode === 'draf_sudah_ada') {
            return { ...dasar, jenis: 'draf_sudah_ada', pesan: `${error.message} Muat ulang untuk membukanya.`, muatUlang: true };
        }
        if (error.status === 422 && kode === 'nilai_sama') {
            return { ...dasar, jenis: 'nilai_sama', pesan: 'Nilai ini sudah sama dengan isi draf.', hanyaSatuSel: true };
        }
        if (error.status === 422 && kode === 'pengesah_ikut_menyunting') {
            return { ...dasar, jenis: 'lain', pesan: 'Penyunting tidak boleh ikut mengesahkan versi ini. Pengesahan dilakukan orang lain.' };
        }
        if (kode !== null && kode in PESAN_KODE && error.status !== 0) {
            const satuSel = error.status === 422 && !['skema_tidak_ada', 'skema_versi_beda', 'jenis_tidak_didukung', 'tidak_ada_versi_berlaku'].includes(kode);
            return { ...dasar, jenis: 'sel', pesan: PESAN_KODE[kode], hanyaSatuSel: satuSel, mungkinTersimpan: false };
        }
        const umum = jelaskanGalatAkun(error).pesan;
        return { ...dasar, jenis: 'lain', pesan: umum, mungkinTersimpan: error.status >= 500 };
    }
    const umum = jelaskanGalatAkun(error).pesan;
    // No answer was seen (network, a broken answer): the server may or may not have stored the edit.
    return { ...dasar, jenis: 'lain', pesan: umum, mungkinTersimpan: isApiError(error) ? error.kind === 'jaringan' : false };
}

// ---------- the save, one cell at a time ----------

export interface IHasilKirimAcuan {
    disimpan: ILangkahKirim[];
    /** The server said the value was already there. */
    sudahSama: ILangkahKirim[];
    /** Refused cells; the draft was not touched by them. */
    ditolak: Array<{ langkah: ILangkahKirim; pesan: string }>;
    /** The sequence stopped here; everything after is in `belumDikirim`. */
    berhenti?: { langkah: ILangkahKirim; penjelasan: IPenjelasanAcuan; error: unknown };
    belumDikirim: ILangkahKirim[];
    /** The hash the next edit must carry: the answer of the last accepted edit. */
    hash: string;
}

/**
 * Sends the plan one cell at a time, each with the hash of the answer before. A refusal that belongs to one cell
 * (422) does not stop the rest; anything else does (409, 401, 403, 404, 429, 5xx, no network), because the draft or the
 * session is not what the screen thinks it is. The caller reads the draft again afterwards.
 */
export async function kirimRencana(
    langkah: readonly ILangkahKirim[],
    alasan: string,
    hashAwal: string,
    kirimSatu: (isi: IIsiSuntingSel) => Promise<IHasilSuntingSel>
): Promise<IHasilKirimAcuan> {
    const hasil: IHasilKirimAcuan = { disimpan: [], sudahSama: [], ditolak: [], belumDikirim: [], hash: hashAwal };
    for (let i = 0; i < langkah.length; i += 1) {
        const l = langkah[i];
        try {
            const jawab = await kirimSatu(isiSunting(l, alasan, hasil.hash));
            hasil.hash = jawab.isi_sha256;
            hasil.disimpan.push(l);
        } catch (error) {
            const penjelasan = jelaskanGalatAcuan(error);
            if (penjelasan.jenis === 'nilai_sama') {
                hasil.sudahSama.push(l);
            } else if (penjelasan.hanyaSatuSel) {
                hasil.ditolak.push({ langkah: l, pesan: penjelasan.pesan });
            } else {
                hasil.berhenti = { langkah: l, penjelasan, error };
                // The cell that stopped the sequence is unsent unless its answer was never seen (then it may be stored).
                hasil.belumDikirim = langkah.slice(penjelasan.mungkinTersimpan ? i + 1 : i);
                return hasil;
            }
        }
    }
    return hasil;
}

/** One sentence for the banner after a save. */
export function ringkasHasilKirim(h: IHasilKirimAcuan): string {
    const bagian: string[] = [];
    if (h.disimpan.length > 0) {
        bagian.push(`${h.disimpan.length} sel disimpan`);
    }
    if (h.sudahSama.length > 0) {
        bagian.push(`${h.sudahSama.length} sel sudah sama`);
    }
    if (h.ditolak.length > 0) {
        bagian.push(`${h.ditolak.length} sel ditolak server`);
    }
    if (h.berhenti !== undefined) {
        const sisa = h.belumDikirim.length;
        bagian.push(`berhenti di "${h.berhenti.langkah.label}": ${h.berhenti.penjelasan.pesan}${h.berhenti.penjelasan.mungkinTersimpan ? ' Sel ini mungkin sudah tersimpan; periksa setelah memuat ulang.' : ''}${sisa > 0 ? ` ${sisa} sel belum dikirim.` : ''}`);
    }
    if (bagian.length === 0) {
        return 'Tidak ada yang dikirim.';
    }
    const teks = bagian.join(', ');
    return teks.endsWith('.') ? teks : `${teks}.`;
}

// ---------- versions and words ----------

export function labelStatusVersi(status: string): { label: string; nada: 'netral' | 'aksen' | 'redup' | 'info' | 'lulus' | 'awas' } {
    switch (status) {
        case 'draf':
            return { label: 'Draf', nada: 'awas' };
        case 'diajukan':
            return { label: 'Diajukan', nada: 'info' };
        case 'terjadwal':
            return { label: 'Terjadwal', nada: 'info' };
        case 'aktif':
            return { label: 'Aktif', nada: 'lulus' };
        case 'pensiun':
            return { label: 'Pensiun', nada: 'redup' };
        case 'dibuang':
            return { label: 'Dibuang', nada: 'redup' };
        case 'ditolak':
            return { label: 'Ditolak', nada: 'redup' };
        default:
            return { label: status, nada: 'netral' };
    }
}

/** Only a draft of the data kind is edited; every other version is read only. */
export function bisaDisunting(versi: Pick<IVersiAcuan, 'status' | 'jenis'>): boolean {
    return versi.status === 'draf' && versi.jenis === 'data';
}

/** The versions of the data kind, newest first. Versions of the shape kind are not part of this screen. */
export function versiData(daftar: readonly IVersiAcuan[]): IVersiAcuan[] {
    return daftar.filter((v) => v.jenis === 'data').sort((a, b) => b.nomor - a.nomor);
}

/** The version to open first: the draft when there is one, else the one in force, else the newest. */
export function pilihVersiAwal(paket: Pick<IPaketAcuan, 'versi_aktif'>, daftar: readonly IVersiAcuan[]): number | null {
    const data = versiData(daftar);
    const draf = data.find((v) => v.status === 'draf');
    if (draf !== undefined) {
        return draf.id;
    }
    if (paket.versi_aktif !== null) {
        return paket.versi_aktif.id;
    }
    return data[0]?.id ?? null;
}

export function teksVersi(v: Pick<IVersiAcuan, 'nomor' | 'status' | 'berlaku_mulai' | 'berlaku_sampai'>): string {
    const mulai = v.berlaku_mulai === null ? '' : ` · mulai ${v.berlaku_mulai}`;
    const sampai = v.berlaku_sampai === null ? '' : ` sampai ${v.berlaku_sampai}`;
    return `v${v.nomor} · ${labelStatusVersi(v.status).label}${mulai}${sampai}`;
}

export function teksSunting(s: ISuntinganSel): string {
    const lama = s.nilai_lama ?? '(kosong)';
    const baru = s.nilai_baru ?? '(kosong)';
    return `${lama} → ${baru}`;
}

export function teksUbahDraf(jumlah: number): string {
    return jumlah === 0 ? 'Tidak ada perubahan yang belum disimpan.' : `${jumlah} perubahan belum disimpan.`;
}
