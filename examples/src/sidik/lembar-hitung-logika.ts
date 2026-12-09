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
 * Logic of the "Lembar Hitung" screen: the calculation method of each instrument, read from the parameter registry the
 * server sends. No DOM here, and nothing is hardcoded about instruments or parameters: the list of instruments is the
 * `alat` of the registry, the options are the `pilihan` of each parameter. The server decides what counts.
 */

import type { IPilihanParameter, IParameterMetode, IPenetapanParameter, IWorkbookRingkas } from './api/tipe';
import type { HasilForm } from './penetapan-logika';
import { STATUS_DISETUJUI, STATUS_MENUNGGU } from './penetapan-logika';

export const MASTER_YA = 'ya';
export const MASTER_SEBAGIAN = 'sebagian';
export const MASTER_TIDAK = 'tidak';

export interface IRingkasAlat {
    alat: string;
    jumlahParameter: number;
    /** Parameters whose effective option is not the one the Excel master uses. */
    jumlahBedaMaster: number;
    jumlahMenunggu: number;
}

/** Option with `setara_master` "ya": the one the Excel master workbook uses. Falls back to the first "sebagian", else none. */
export function pilihanMaster(parameter: IParameterMetode): IPilihanParameter | null {
    return parameter.pilihan.find((p) => p.setara_master === MASTER_YA) ?? parameter.pilihan.find((p) => p.setara_master === MASTER_SEBAGIAN) ?? null;
}

export function pilihanBerlaku(parameter: IParameterMetode): IPilihanParameter | null {
    return parameter.pilihan.find((p) => p.kode === parameter.aktif_sekarang) ?? null;
}

/** True when the option in force is not equivalent to the master. Unknown option counts as different (fail visible). */
export function bedaDariMaster(parameter: IParameterMetode): boolean {
    const berlaku = pilihanBerlaku(parameter);
    return berlaku === null || berlaku.setara_master !== MASTER_YA;
}

/** One entry per `alat` of the registry, in the order the registry lists them first, then by name. */
export function daftarAlat(daftar: readonly IParameterMetode[]): IRingkasAlat[] {
    const peta = new Map<string, IRingkasAlat>();
    for (const p of daftar) {
        const satu = peta.get(p.alat) ?? { alat: p.alat, jumlahParameter: 0, jumlahBedaMaster: 0, jumlahMenunggu: 0 };
        satu.jumlahParameter += 1;
        satu.jumlahBedaMaster += bedaDariMaster(p) ? 1 : 0;
        satu.jumlahMenunggu += p.penetapan.filter((x) => x.status === STATUS_MENUNGGU).length;
        peta.set(p.alat, satu);
    }
    return [...peta.values()].sort((a, b) => a.alat.localeCompare(b.alat));
}

export function parameterAlat(daftar: readonly IParameterMetode[], alat: string): IParameterMetode[] {
    return daftar.filter((p) => p.alat === alat);
}

/** "pressure_gauge" -> "Pressure gauge": a readable name; the code stays visible next to it. */
export function namaAlat(kode: string): string {
    const teks = kode.replace(/_/g, ' ').trim();
    return teks === '' ? kode : teks.charAt(0).toUpperCase() + teks.slice(1);
}

/** Case-insensitive filter of the instrument list by code or readable name. */
export function saringAlat(daftar: readonly IRingkasAlat[], cari: string): IRingkasAlat[] {
    const kata = cari.trim().toLowerCase();
    return kata === '' ? [...daftar] : daftar.filter((a) => a.alat.toLowerCase().includes(kata) || namaAlat(a.alat).toLowerCase().includes(kata));
}

const LABEL_MASTER: Readonly<Record<string, string>> = {
    ya: 'Sama dengan master',
    sebagian: 'Sebagian sama dengan master',
    tidak: 'Beda dari master',
};

export function labelSetaraMaster(nilai: string): string {
    return LABEL_MASTER[nilai] ?? nilai;
}

/** The first workbook of the lab for an instrument profile that is the live one (not a history copy). */
export function workbookAlat(daftar: readonly IWorkbookRingkas[], alat: string): IWorkbookRingkas | null {
    const cocok = daftar.filter((w) => w.kode_profil === alat);
    return cocok.find((w) => w.status === 'aktif') ?? cocok[0] ?? null;
}

/** Decisions of one parameter, newest number first. */
export function riwayatPenetapan(parameter: IParameterMetode): IPenetapanParameter[] {
    return [...parameter.penetapan].sort((a, b) => b.nomor - a.nomor);
}

/** The approved decision in force today: the highest number approved that started on or before `hariIni`. Null when none (the code default applies). */
export function penetapanBerlaku(parameter: IParameterMetode, hariIni: string): IPenetapanParameter | null {
    return (
        riwayatPenetapan(parameter).find((p) => p.status === STATUS_DISETUJUI && p.berlaku_mulai <= hariIni) ?? null
    );
}

export interface IIsiAjuan {
    nilai: string;
    berlaku_mulai: string;
    catatan: string | null;
}

/** Same shape limits as the server (a listed option, `Y-m-d`, note up to 2000). The server answers last (no back-dating etc.). */
export function periksaFormAjuan(parameter: IParameterMetode, nilai: Readonly<Record<string, string>>): HasilForm<IIsiAjuan> {
    const galat: Record<string, string> = {};
    const kode = (nilai.nilai ?? '').trim();
    const tanggal = (nilai.berlaku_mulai ?? '').trim();
    const catatan = (nilai.catatan ?? '').trim();
    if (!parameter.pilihan.some((p) => p.kode === kode)) {
        galat.nilai = 'Pilih salah satu pilihan.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || Number.isNaN(Date.parse(`${tanggal}T00:00:00Z`))) {
        galat.berlaku_mulai = 'Tanggal mulai berlaku wajib diisi, bentuk TTTT-BB-HH.';
    }
    if (catatan.length > 2000) {
        galat.catatan = 'Catatan maksimal 2000 karakter.';
    }
    return Object.keys(galat).length > 0 ? { ok: false, galat } : { ok: true, isi: { nilai: kode, berlaku_mulai: tanggal, catatan: catatan === '' ? null : catatan } };
}

/** True when a proposal for this parameter is already waiting: a second one would only stack up. */
export function adaMenunggu(parameter: IParameterMetode): boolean {
    return parameter.penetapan.some((p) => p.status === STATUS_MENUNGGU);
}

/**
 * Default start date of a new proposal: tomorrow in UTC. The server refuses a date before ITS today (back-dating), and
 * UTC today can be a day behind the server between 00:00 and 07:00 WIB, so tomorrow is the first date that always passes.
 */
export function tanggalBesok(sekarang: Date = new Date()): string {
    return new Date(sekarang.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
