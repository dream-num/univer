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
 * Logic of the decisions list (approve and withdraw a method parameter decision). No DOM here. The server decides every
 * rule (dates, status, who may); this file only chooses which buttons to show, words the state, and keeps the sentence
 * the server gave when it refuses.
 */

import type { IParameterMetode, IPenetapanParameter } from './api/tipe';
import { isApiError } from './api/galat';
import { pesanGalat } from './server-controller';

export interface IBarisPenetapan {
    kunci: string;
    namaParameter: string;
    penetapan: IPenetapanParameter;
}

export interface IAksiBaris {
    setujui: boolean;
    tarik: boolean;
}

export const STATUS_MENUNGGU = 'menunggu_tm';
export const STATUS_DISETUJUI = 'disetujui';
export const STATUS_DITARIK = 'ditarik';

/**
 * Which buttons a row gets. A row of the registry file (no id) and a withdrawn row get none. `menunggu_tm` gets both,
 * `disetujui` only withdraw. A role that cannot change data gets none (the server is the real gate).
 */
export function aksiBaris(p: IPenetapanParameter, bisaUbah: boolean): IAksiBaris {
    if (!bisaUbah || p.id === null || p.sumber === 'berkas') {
        return { setujui: false, tarik: false };
    }
    return {
        setujui: p.status === STATUS_MENUNGGU,
        tarik: p.status === STATUS_MENUNGGU || p.status === STATUS_DISETUJUI,
    };
}

const URUTAN_STATUS: Readonly<Record<string, number>> = { [STATUS_MENUNGGU]: 0, [STATUS_DISETUJUI]: 1, [STATUS_DITARIK]: 2 };

/** Every decision of every parameter in one list: waiting first, then approved, then withdrawn; newest number first inside a group. */
export function susunBaris(daftar: readonly IParameterMetode[]): IBarisPenetapan[] {
    const hasil: IBarisPenetapan[] = [];
    for (const parameter of daftar) {
        for (const penetapan of parameter.penetapan) {
            hasil.push({ kunci: parameter.kunci, namaParameter: parameter.nama, penetapan });
        }
    }
    return hasil.sort((a, b) => {
        const sa = URUTAN_STATUS[a.penetapan.status] ?? 3;
        const sb = URUTAN_STATUS[b.penetapan.status] ?? 3;
        if (sa !== sb) {
            return sa - sb;
        }
        if (a.kunci !== b.kunci) {
            return a.kunci < b.kunci ? -1 : 1;
        }
        return b.penetapan.nomor - a.penetapan.nomor;
    });
}

export function jumlahMenunggu(daftar: readonly IParameterMetode[]): number {
    return susunBaris(daftar).filter((b) => b.penetapan.status === STATUS_MENUNGGU).length;
}

/** The sentence of the "does it count yet" column. Dates are shown as the server sent them. */
export function teksBerlaku(p: IPenetapanParameter): string {
    switch (p.status) {
        case STATUS_DISETUJUI:
            return `Berlaku untuk sesi mulai ${p.berlaku_mulai}`;
        case STATUS_MENUNGGU:
            return `Belum berlaku: menunggu keputusan TM (rencana mulai ${p.berlaku_mulai})`;
        case STATUS_DITARIK:
            return 'Ditarik: tidak berlaku';
        default:
            return p.status;
    }
}

/** The sentence after a successful approve: the server sentence, or our own when it sent none. */
export function teksSetelahSetuju(p: IPenetapanParameter, pesanServer: string): string {
    const berlaku = `Berlaku untuk sesi mulai ${p.berlaku_mulai}.`;
    return pesanServer.trim() === '' ? berlaku : `${pesanServer.trim()} ${berlaku}`;
}

export interface IIsiSetuju {
    keputusan_oleh: string;
    tanggal_keputusan: string;
}

export type HasilForm<T> = { ok: true; isi: T } | { ok: false; galat: Record<string, string> };

/** Same limits as the server (3-150 characters, `Y-m-d`). A convenience only: the server answers last. */
export function periksaFormSetuju(nilai: Readonly<Record<string, string>>): HasilForm<IIsiSetuju> {
    const galat: Record<string, string> = {};
    const nama = (nilai.keputusan_oleh ?? '').trim();
    const tanggal = (nilai.tanggal_keputusan ?? '').trim();
    if (nama.length < 3) {
        galat.keputusan_oleh = 'Nama pemutus (TM) wajib diisi, minimal 3 karakter.';
    } else if (nama.length > 150) {
        galat.keputusan_oleh = 'Nama pemutus maksimal 150 karakter.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
        galat.tanggal_keputusan = 'Tanggal keputusan wajib diisi, bentuk TTTT-BB-HH.';
    }
    return Object.keys(galat).length > 0 ? { ok: false, galat } : { ok: true, isi: { keputusan_oleh: nama, tanggal_keputusan: tanggal } };
}

export function periksaFormTarik(nilai: Readonly<Record<string, string>>): HasilForm<{ alasan: string }> {
    const alasan = (nilai.alasan ?? '').trim();
    if (alasan.length < 10) {
        return { ok: false, galat: { alasan: 'Alasan menarik penetapan wajib diisi, minimal 10 karakter.' } };
    }
    if (alasan.length > 2000) {
        return { ok: false, galat: { alasan: 'Alasan maksimal 2000 karakter.' } };
    }
    return { ok: true, isi: { alasan } };
}

/**
 * Today's date in UTC as `Y-m-d`: only the first value of the form. UTC is never ahead of the
 * server's own date, so the default is not refused as "in the future" between 00:00 and 07:00 WIB.
 */
export function tanggalHariIni(sekarang: Date = new Date()): string {
    return sekarang.toISOString().slice(0, 10);
}

export const TEKS_PERLU_AKUN_KEDUA = 'Perlu akun kedua untuk menyetujui: akun yang mengajukan tidak boleh menyetujui sendiri.';

export interface IPenjelasanPenetapan {
    pesan: string;
    perField: Record<string, string>;
}

/** A refusal that says the proposer may not approve alone. The current server has no such rule; this only keeps a future one readable. */
function menyangkutPemisahan(kode: string | null, pesan: string): boolean {
    return (kode !== null && /pemisahan|wewenang|dua_orang|pengaju/i.test(kode))
        || /pemisahan wewenang|menyetujui sendiri|pengaju/i.test(pesan);
}

/**
 * What to show for an error of approve or withdraw. 403 and 422 keep the sentence of the server as it is (a field
 * sentence goes under its field too). 401, 404, 409 and 429 get a short fixed sentence that says what to do.
 */
export function jelaskanGalatPenetapan(error: unknown): IPenjelasanPenetapan {
    if (!isApiError(error) || error.kind !== 'http' || error.klienKedaluwarsa) {
        return { pesan: pesanGalat(error), perField: {} };
    }
    switch (error.status) {
        case 401:
            return { pesan: 'Sesi berakhir. Masuk lagi untuk melanjutkan.', perField: {} };
        case 403:
            return {
                pesan: menyangkutPemisahan(error.kode, error.message) ? `${error.message} ${TEKS_PERLU_AKUN_KEDUA}` : error.message,
                perField: {},
            };
        case 404:
            return { pesan: 'Penetapan tidak ditemukan. Muat ulang daftar.', perField: {} };
        case 409:
            return { pesan: `${error.message} Muat ulang daftar, lalu coba lagi.`, perField: {} };
        case 422: {
            const perField: Record<string, string> = {};
            for (const [field, daftar] of Object.entries(error.errors)) {
                if (daftar.length > 0) {
                    perField[field] = daftar.join(' ');
                }
            }
            return { pesan: error.message, perField };
        }
        default:
            return { pesan: pesanGalat(error), perField: {} };
    }
}
