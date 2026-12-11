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
 * The rules of the "Formulir" screen (worksheet form revisions), without DOM so the tests run in node: which tables a
 * form shows, the path of a cell, how typed text becomes a value, which buttons a version offers, and the words for a
 * simulation. The server validates and decides everything; this module only prepares what is sent and shows the answer.
 */

import type { IFormulirRingkas, IHasilSimulasiFormulir, IIsiFormulir, IVersiFormulir, IVersiFormulirRingkas } from './api/tipe';
import type { NadaBadge } from './dom';

export const TEKS_FORMULIR_TERTUTUP = 'Hanya Super Admin yang boleh mengelola formulir lembar kerja.';
export const TEKS_FORMULIR_PENGANTAR = 'Formulir kertas lembar kerja yang dibaca kamera. Revisi baru: buat draf, ubah titiknya, simulasi, lalu aktifkan. HP ikut sendiri tanpa update aplikasi; versi lama tetap terbaca.';
export const TEKS_ALASAN_WAJIB = 'Isi alasan perubahan dulu (minimal 3 karakter).';

export type AkarIsi = 'peta' | 'draf';
export type TipeKolom = 'teks' | 'koordinat' | 'ukuran' | 'bulat' | 'pilih' | 'baca';

export interface IKolomTabel {
    kunci: string;
    label: string;
    tipe: TipeKolom;
    pilihan?: readonly string[];
}

export interface ITabelFormulir {
    kunci: string;
    label: string;
    akar: AkarIsi;
    daftar: string;
    kolom: readonly IKolomTabel[];
    /** A row can be added and removed. */
    bisaTambah: boolean;
    /** A new row starts with these values. */
    baru: Readonly<Record<string, unknown>>;
}

const XY: IKolomTabel[] = [
    { kunci: 'x', label: 'x', tipe: 'koordinat' },
    { kunci: 'y', label: 'y', tipe: 'koordinat' },
];
const KOTAK: IKolomTabel[] = [...XY, { kunci: 'w', label: 'lebar', tipe: 'ukuran' }, { kunci: 'h', label: 'tinggi', tipe: 'ukuran' }];
const SUMBER_KOTAK = ['', 'sel', 'isian'] as const;

/** The tables of a form: the points of the map first (what the operator edits most), then the printed boxes of the draft. */
export const TABEL_FORMULIR: readonly ITabelFormulir[] = [
    {
        kunci: 'sel',
        label: 'Titik sel',
        akar: 'peta',
        daftar: 'sel',
        kolom: [{ kunci: 'kunci', label: 'Kunci sel', tipe: 'teks' }, ...XY, { kunci: 'sumber_kotak', label: 'Sumber kotak', tipe: 'pilih', pilihan: SUMBER_KOTAK }],
        bisaTambah: true,
        baru: { kunci: '', x: 0.5, y: 0.5 },
    },
    {
        kunci: 'isian',
        label: 'Isian',
        akar: 'peta',
        daftar: 'isian',
        kolom: [
            { kunci: 'kode', label: 'Kode', tipe: 'teks' },
            { kunci: 'cara', label: 'Cara', tipe: 'teks' },
            ...XY,
            { kunci: 'tahap', label: 'Tahap', tipe: 'bulat' },
            { kunci: 'sumber_kotak', label: 'Sumber kotak', tipe: 'pilih', pilihan: SUMBER_KOTAK },
        ],
        bisaTambah: true,
        baru: { kode: '', cara: 'angka', x: 0.5, y: 0.5 },
    },
    {
        kunci: 'centang',
        label: 'Centang',
        akar: 'peta',
        daftar: 'centang',
        kolom: [
            { kunci: 'kode', label: 'Kode', tipe: 'teks' },
            { kunci: 'cara', label: 'Cara', tipe: 'teks' },
            { kunci: 'pilihan', label: 'Pilihan', tipe: 'teks' },
            { kunci: 'baris_ke', label: 'Baris ke', tipe: 'bulat' },
            { kunci: 'label', label: 'Label', tipe: 'teks' },
            ...XY,
        ],
        bisaTambah: true,
        baru: { kode: '', cara: 'centang', x: 0.5, y: 0.5 },
    },
    {
        kunci: 'kotakSel',
        label: 'Kotak sel (kertas)',
        akar: 'draf',
        daftar: 'sel',
        kolom: [{ kunci: 'id', label: 'Id', tipe: 'baca' }, { kunci: 'jenis', label: 'Jenis', tipe: 'baca' }, ...KOTAK],
        bisaTambah: false,
        baru: {},
    },
    {
        kunci: 'kotakIsian',
        label: 'Kotak isian (kertas)',
        akar: 'draf',
        daftar: 'isian_berlabel',
        kolom: [{ kunci: 'id', label: 'Id', tipe: 'baca' }, { kunci: 'label', label: 'Label', tipe: 'baca' }, ...KOTAK],
        bisaTambah: false,
        baru: {},
    },
    {
        kunci: 'kotakCentang',
        label: 'Kotak centang (kertas)',
        akar: 'draf',
        daftar: 'kotak_centang',
        kolom: [{ kunci: 'id', label: 'Id', tipe: 'baca' }, { kunci: 'label_dekat', label: 'Label dekat', tipe: 'baca' }, ...KOTAK],
        bisaTambah: false,
        baru: {},
    },
    {
        kunci: 'jangkar',
        label: 'Jangkar teks',
        akar: 'draf',
        daftar: 'jangkar_teks',
        kolom: [{ kunci: 'teks', label: 'Teks', tipe: 'baca' }, ...KOTAK],
        bisaTambah: false,
        baru: {},
    },
];

export function cariTabel(kunci: string): ITabelFormulir | undefined {
    return TABEL_FORMULIR.find((t) => t.kunci === kunci);
}

/** A property row of the "Info" tab: one value with a fixed path. */
export interface IPropertiFormulir {
    jalur: string;
    label: string;
    tipe: 'teks' | 'bool' | 'ukuran' | 'baca';
}

export const PROPERTI_FORMULIR: readonly IPropertiFormulir[] = [
    { jalur: 'peta/kode_dokumen', label: 'Kode dokumen (peta)', tipe: 'teks' },
    { jalur: 'peta/terverifikasi', label: 'Peta terverifikasi ke foto nyata', tipe: 'bool' },
    { jalur: 'peta/perlu_konfirmasi_lab', label: 'Perlu konfirmasi lab', tipe: 'bool' },
    { jalur: 'peta/sumber_sha256', label: 'sha256 PDF sumber (peta)', tipe: 'teks' },
    { jalur: 'draf/kode_dokumen', label: 'Kode tercetak di kertas', tipe: 'teks' },
    { jalur: 'draf/revisi_tercetak', label: 'Revisi tercetak', tipe: 'teks' },
    { jalur: 'draf/terverifikasi', label: 'Draf terverifikasi', tipe: 'bool' },
    { jalur: 'draf/sumber/ukuran_pt/w', label: 'Lebar halaman (pt)', tipe: 'ukuran' },
    { jalur: 'draf/sumber/ukuran_pt/h', label: 'Tinggi halaman (pt)', tipe: 'ukuran' },
    { jalur: 'draf/sumber/sha256', label: 'sha256 PDF sumber (draf)', tipe: 'teks' },
];

/** Reads a value by a path `a/b/0/c` from the content; undefined when a part is missing. */
export function bacaJalur(isi: IIsiFormulir | null, jalur: string): unknown {
    let kini: unknown = isi;
    for (const bagian of jalur.split('/')) {
        if (Array.isArray(kini)) {
            kini = kini[Number(bagian)];
        } else if (typeof kini === 'object' && kini !== null) {
            kini = (kini as Record<string, unknown>)[bagian];
        } else {
            return undefined;
        }
    }
    return kini;
}

export function jalurDaftar(tabel: ITabelFormulir): string {
    return `${tabel.akar}/${tabel.daftar}`;
}

export function jalurSel(tabel: ITabelFormulir, indeks: number, kolom: string): string {
    return `${jalurDaftar(tabel)}/${indeks}/${kolom}`;
}

export function barisTabel(isi: IIsiFormulir | null, tabel: ITabelFormulir): Array<Record<string, unknown>> {
    const daftar = bacaJalur(isi, jalurDaftar(tabel));
    return Array.isArray(daftar) ? daftar.map((b) => (typeof b === 'object' && b !== null ? (b as Record<string, unknown>) : {})) : [];
}

export interface IHasilBacaNilai {
    ok: boolean;
    /** The value to send; `undefined` means "the key is removed" (an optional field left empty). */
    nilai?: unknown;
    pesan?: string;
}

/**
 * Turns typed text into the value of a column. A coordinate must be a number from 0 to 1 (the server checks the same
 * and says the same); a box size must be above 0. Comma decimals ("0,25") are read as dots. Never rounds.
 */
export function bacaNilai(tipe: TipeKolom | 'bool', teks: string, wajib = true): IHasilBacaNilai {
    const polos = teks.trim();
    if (tipe === 'bool') {
        return { ok: true, nilai: polos === 'true' };
    }
    if (tipe === 'baca') {
        return { ok: false, pesan: 'Kolom ini tidak diubah di sini.' };
    }
    if (tipe === 'teks' || tipe === 'pilih') {
        if (polos === '') {
            return wajib ? { ok: false, pesan: 'Tidak boleh kosong.' } : { ok: true, nilai: undefined };
        }
        return { ok: true, nilai: polos };
    }
    if (polos === '') {
        return wajib ? { ok: false, pesan: 'Isi angka.' } : { ok: true, nilai: undefined };
    }
    const angka = Number(polos.replace(',', '.'));
    if (!Number.isFinite(angka) || !/^-?\d+([.,]\d+)?$/.test(polos)) {
        return { ok: false, pesan: 'Harus angka.' };
    }
    if (tipe === 'bulat') {
        return Number.isInteger(angka) && angka >= 1 ? { ok: true, nilai: angka } : { ok: false, pesan: 'Harus bilangan bulat 1 atau lebih.' };
    }
    if (tipe === 'koordinat') {
        return angka >= 0 && angka <= 1 ? { ok: true, nilai: angka } : { ok: false, pesan: 'Harus antara 0 dan 1.' };
    }
    return angka > 0 ? { ok: true, nilai: angka } : { ok: false, pesan: 'Harus lebih dari 0.' };
}

/** The text shown in a cell for a value. */
export function teksSel(nilai: unknown): string {
    if (nilai === undefined || nilai === null) {
        return '';
    }
    return typeof nilai === 'string' ? nilai : String(nilai);
}

export function bolehFormulir(peran: string | null | undefined): boolean {
    return peran === 'super_admin';
}

export type AksiVersi = 'sunting' | 'ajukan' | 'simulasi' | 'aktifkan' | 'tolak' | 'tarik' | 'buatDraf';

/** What can be done with a version, by its status. Only a draft is edited; the server enforces the same. */
export function aksiTersedia(status: string, adaDraf: boolean): AksiVersi[] {
    switch (status) {
        case 'draf':
            return ['sunting', 'ajukan', 'simulasi', 'aktifkan', 'tolak'];
        case 'diajukan':
            return ['simulasi', 'aktifkan', 'tolak'];
        case 'aktif':
        case 'terjadwal':
            return adaDraf ? ['tarik'] : ['buatDraf', 'tarik'];
        default:
            return adaDraf ? [] : ['buatDraf'];
    }
}

export function labelStatusVersi(status: string): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'aktif':
            return { label: 'Aktif', nada: 'lulus' };
        case 'terjadwal':
            return { label: 'Terjadwal', nada: 'info' };
        case 'draf':
            return { label: 'Draf', nada: 'aksen' };
        case 'diajukan':
            return { label: 'Diajukan', nada: 'aksen' };
        case 'pensiun':
            return { label: 'Pensiun', nada: 'redup' };
        case 'ditolak':
        case 'dibuang':
        case 'ditarik':
            return { label: status === 'ditolak' ? 'Ditolak' : status === 'dibuang' ? 'Dibuang' : 'Ditarik', nada: 'redup' };
        default:
            return { label: status, nada: 'netral' };
    }
}

export function labelVersi(v: IVersiFormulirRingkas): string {
    const mulai = v.berlaku_mulai === null ? '' : ` · mulai ${v.berlaku_mulai}`;
    return `v${v.nomor} · ${labelStatusVersi(v.status).label}${mulai}`;
}

/** The version to open first: a draft, else the one read now, else the newest. */
export function versiAwal(versi: readonly IVersiFormulirRingkas[], berlakuId: number | null): IVersiFormulirRingkas | undefined {
    return versi.find((v) => v.status === 'draf') ?? versi.find((v) => v.id === berlakuId) ?? versi[0];
}

/** Filters the list by a typed text over the code, the instrument and the document code. */
export function saringDaftar(daftar: readonly IFormulirRingkas[], teks: string): IFormulirRingkas[] {
    const kata = teks.trim().toLowerCase();
    if (kata === '') {
        return [...daftar];
    }
    return daftar.filter((f) => [f.dasar, f.template_id ?? '', f.kode_dokumen ?? ''].some((s) => s.toLowerCase().includes(kata)));
}

export function labelSumber(f: IFormulirRingkas): { label: string; nada: NadaBadge } {
    return f.sumber_dibaca === 'db' ? { label: 'Studio', nada: 'lulus' } : { label: 'Berkas repo', nada: 'redup' };
}

const NAMA_RINGKASAN: Record<string, string> = {
    sel_ditambah: 'sel ditambah',
    sel_dihapus: 'sel dihapus',
    titik_bergeser: 'titik bergeser',
    isian_berubah: 'isian berubah',
    centang_berubah: 'centang berubah',
    kotak_draf_berubah: 'kotak kertas berubah',
    pindai_terkait: 'pindai terkait',
    pindai_berstempel_dasar: 'pindai berstempel versi lama',
    pindai_tanpa_stempel: 'pindai tanpa stempel',
    sesi_terkait: 'sesi terkait',
};

/** One short line per fact of a simulation summary; zero counts are left out except "siap pindai". */
export function barisRingkasanSimulasi(ringkasan: Readonly<Record<string, number>> | null): string[] {
    if (ringkasan === null) {
        return [];
    }
    const baris: string[] = [];
    for (const [kunci, nama] of Object.entries(NAMA_RINGKASAN)) {
        const n = ringkasan[kunci] ?? 0;
        if (n > 0) {
            baris.push(`${n} ${nama}`);
        }
    }
    if (ringkasan.kode_dokumen_berubah === 1) {
        baris.push('kode dokumen berubah');
    }
    const siap = (n: number | undefined): string => (n === 1 ? 'siap dipindai' : 'belum siap dipindai');
    baris.push(`Versi berlaku sekarang: ${siap(ringkasan.siap_pindai_dasar)}; versi ini: ${siap(ringkasan.siap_pindai_baru)}.`);
    return baris;
}

export function teksSimulasi(h: Pick<IHasilSimulasiFormulir, 'ringkasan'> | null): string {
    const baris = barisRingkasanSimulasi(h?.ringkasan ?? null);
    return baris.length === 0 ? 'Belum disimulasikan.' : baris.join('. ');
}

const NAMA_BUTIR: Record<string, string> = {
    sel_dihapus: 'Ada titik sel yang dihapus. Kenapa aman?',
    jadi_tidak_siap_pindai: 'Formulir ini jadi tidak siap dipindai. Kenapa tetap diaktifkan?',
};

export function labelButir(butir: string): string {
    return NAMA_BUTIR[butir] ?? butir;
}

/** Status words for the simulation of a version shown to the operator. */
export function teksStatusSimulasi(status: string): string {
    switch (status) {
        case 'terbaru':
            return 'Simulasi terbaru';
        case 'kedaluwarsa':
            return 'Simulasi kedaluwarsa: isi berubah sesudahnya, jalankan lagi';
        default:
            return 'Belum disimulasikan';
    }
}

/** The text of the first problems of a version, for the banner above the editor. */
export function teksGalatValidasi(galat: readonly string[]): string {
    if (galat.length === 0) {
        return '';
    }
    const awal = galat.slice(0, 3).join(' ');
    return galat.length > 3 ? `${awal} (+${galat.length - 3} lagi)` : awal;
}

export function bisaDisunting(v: Pick<IVersiFormulir, 'status'> | undefined): boolean {
    return v?.status === 'draf';
}

/** Today as `YYYY-MM-DD` in the local time of the operator (the server reads the date as is). */
export function hariIni(sekarang: Date = new Date()): string {
    const dua = (n: number): string => String(n).padStart(2, '0');
    return `${sekarang.getFullYear()}-${dua(sekarang.getMonth() + 1)}-${dua(sekarang.getDate())}`;
}

export function alasanSah(alasan: string): boolean {
    return alasan.trim().length >= 3;
}
