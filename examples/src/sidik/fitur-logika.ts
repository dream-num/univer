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
 * The rules of the "Saklar fitur" screen, without DOM so the tests run in node. The server owns the list of
 * features and decides which codes are known and which are core (core features are never in the list and a
 * request that names one is refused with 422); this module only builds the body of the `PUT` from what the
 * Super Admin changed, and refuses what cannot be sent at all (a reason that is too short or too long).
 */

import type { IDaftarFitur, IFiturSaklar, IIsiFitur } from './api/tipe';

export const MIN_ALASAN_FITUR = 5;
export const MAKS_ALASAN_FITUR = 400;

export const TEKS_INTI_FITUR
    = 'Pengisian lembar, perhitungan, persetujuan, dan penerbitan sertifikat adalah inti lab: tidak ada saklarnya dan tidak bisa dimatikan.';
export const TEKS_DAMPAK_FITUR
    = 'Saklar berlaku untuk lab ini saja dan langsung untuk semua pengguna lab, di semua perangkat. Setiap perubahan tercatat di audit dengan alasannya.';

/**
 * The off codes after the user set one switch. The result follows the order of the feature list and holds each code
 * once; a code the list does not know is dropped, because the server refuses it.
 */
export function terapkanSaklar(fitur: readonly IFiturSaklar[], nonaktif: readonly string[], kode: string, nyala: boolean): string[] {
    const mati = new Set(nonaktif);
    if (nyala) {
        mati.delete(kode);
    } else {
        mati.add(kode);
    }
    return fitur.filter((f) => mati.has(f.kode)).map((f) => f.kode);
}

/** The off codes the server holds, in the order of the feature list. */
export function nonaktifServer(daftar: IDaftarFitur): string[] {
    return daftar.fitur.filter((f) => daftar.fitur_nonaktif.includes(f.kode)).map((f) => f.kode);
}

export interface ISelisihSaklar {
    /** Codes that were on and are now off. */
    dimatikan: string[];
    /** Codes that were off and are now on. */
    dinyalakan: string[];
}

export function selisihSaklar(awal: readonly string[], kini: readonly string[]): ISelisihSaklar {
    return {
        dimatikan: kini.filter((k) => !awal.includes(k)),
        dinyalakan: awal.filter((k) => !kini.includes(k)),
    };
}

export function adaPerubahan(s: ISelisihSaklar): boolean {
    return s.dimatikan.length > 0 || s.dinyalakan.length > 0;
}

/** Characters as a person counts them (an emoji is one), the same way the server counts the reason. */
function panjang(teks: string): number {
    return [...teks].length;
}

export interface IHasilAlasanFitur {
    /** The trimmed reason, when it can be sent. */
    alasan?: string;
    galat?: string;
}

export function periksaAlasanFitur(teks: string): IHasilAlasanFitur {
    const alasan = teks.trim();
    if (panjang(alasan) < MIN_ALASAN_FITUR) {
        return { galat: `Tulis alasan perubahan, minimal ${MIN_ALASAN_FITUR} huruf.` };
    }
    if (panjang(alasan) > MAKS_ALASAN_FITUR) {
        return { galat: `Alasan terlalu panjang: ${panjang(alasan)} huruf, paling banyak ${MAKS_ALASAN_FITUR}.` };
    }
    return { alasan };
}

/** "Pindai lembar kerja, Kirim sertifikat lewat surel", by label; a code with no label is shown as it is. */
function namaFitur(fitur: readonly IFiturSaklar[], kode: readonly string[]): string {
    return kode.map((k) => fitur.find((f) => f.kode === k)?.label ?? k).join(', ');
}

/** What the change does, in words, for the line under the table and for the question before turning something off. */
export function teksDampakPerubahan(fitur: readonly IFiturSaklar[], s: ISelisihSaklar): string {
    const bagian: string[] = [];
    if (s.dimatikan.length > 0) {
        bagian.push(`Dimatikan untuk semua pengguna lab ini: ${namaFitur(fitur, s.dimatikan)}.`);
    }
    if (s.dinyalakan.length > 0) {
        bagian.push(`Dinyalakan lagi untuk semua pengguna lab ini: ${namaFitur(fitur, s.dinyalakan)}.`);
    }
    return bagian.join(' ');
}

export type RencanaKirimFitur
    = | { jenis: 'tanpa_perubahan' }
        | { jenis: 'galat'; galatAlasan: string }
        | { jenis: 'kirim'; isi: IIsiFitur; selisih: ISelisihSaklar; perluKonfirmasi: boolean };

/**
 * What a press of Simpan does. No change: nothing is sent. A bad reason: nothing is sent. Otherwise the body holds the
 * whole new list of off codes (the server replaces its list with it). Turning something off needs a question first;
 * turning things back on does not.
 */
export function rencanaKirimFitur(opsi: {
    fitur: readonly IFiturSaklar[];
    nonaktifAwal: readonly string[];
    nonaktifKini: readonly string[];
    alasan: string;
}): RencanaKirimFitur {
    const selisih = selisihSaklar(opsi.nonaktifAwal, opsi.nonaktifKini);
    if (!adaPerubahan(selisih)) {
        return { jenis: 'tanpa_perubahan' };
    }
    const hasil = periksaAlasanFitur(opsi.alasan);
    if (hasil.alasan === undefined) {
        return { jenis: 'galat', galatAlasan: hasil.galat ?? '' };
    }
    return {
        jenis: 'kirim',
        isi: { fitur_nonaktif: [...opsi.nonaktifKini], alasan: hasil.alasan },
        selisih,
        perluKonfirmasi: selisih.dimatikan.length > 0,
    };
}

/** The sentence after a save: the server's own, then what changed, by label. */
export function teksHasilSimpanFitur(
    fitur: readonly IFiturSaklar[],
    hasil: { pesan: string; dimatikan: readonly string[]; dinyalakan: readonly string[] }
): string {
    const dasar = hasil.pesan === '' ? 'Pengaturan fitur disimpan.' : hasil.pesan;
    const rinci = teksDampakPerubahan(fitur, { dimatikan: [...hasil.dimatikan], dinyalakan: [...hasil.dinyalakan] });
    return rinci === '' ? dasar : `${dasar} ${rinci}`;
}
