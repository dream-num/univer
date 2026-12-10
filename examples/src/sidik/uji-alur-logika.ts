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
 * The rules of the "Uji alur" screen, without DOM so the tests run in node: the status of a row, how an answer is
 * merged into the table, the pauses of the poll, the words for an error, and the loop that runs the profiles one call
 * at a time. The server decides every result; this module only shows it and never calculates anything.
 */

import type { IBarisUjiAlur, IHasilBersihUjiAlur, IHasilUjiAlur, IIsiUjiAlur, IRingkasanUjiAlur } from './api/tipe';
import type { NadaBadge } from './dom';
import { isApiError } from './api/galat';
import { pesanGalat } from './server-controller';

export const KODE_UJI_SEDANG_JALAN = 'uji_alur_sedang_jalan';
export const TEKS_UJI_TERTUTUP = 'Hanya Super Admin yang boleh menjalankan uji alur.';
export const TEKS_UJI_PENGANTAR = 'Mencoba alur penuh tiap profil alat: lembar, hitung, ajukan, setujui, nomor, PDF. Data uji ada di pelanggan "DATA UJI".';
export const TEKS_UJI_AKUN_KEDUA = 'Perlu satu admin aktif lain di lab ini untuk menyetujui. Tanpa itu, langkah setujui menunggu.';
export const TEKS_UJI_SEDANG_JALAN = 'Uji lain di lab ini masih berjalan. Menunggu...';

export type StatusUji = 'belum' | 'jalan' | 'lulus' | 'gagal' | 'menunggu';

/** Pauses between status reads while a run is going; the last one repeats. */
export const JEDA_POLL_UJI_MS = [3000, 5000, 8000, 13000, 20000];
/** How many times a 409 is waited out before the run stops. */
export const MAKS_ULANG_409 = 8;

export function jedaPollUji(percobaan: number): number {
    return JEDA_POLL_UJI_MS[Math.min(Math.max(percobaan, 0), JEDA_POLL_UJI_MS.length - 1)] ?? 20000;
}

export function bolehUjiAlur(peran: string | null | undefined): boolean {
    return peran === 'super_admin';
}

/** The status of a row. `jalan` is only what this screen is running right now; the server never says it. */
export function statusBaris(baris: IBarisUjiAlur, sedangJalan: boolean): StatusUji {
    if (sedangJalan) {
        return 'jalan';
    }
    switch (baris.hasil) {
        case 'ok':
            return 'lulus';
        case 'gagal':
            return 'gagal';
        case 'menunggu_akun_kedua':
            return 'menunggu';
        default:
            return 'belum';
    }
}

export function labelStatusUji(status: StatusUji): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'lulus':
            return { label: 'Lulus', nada: 'lulus' };
        case 'gagal':
            return { label: 'Gagal', nada: 'awas' };
        case 'jalan':
            return { label: 'Jalan', nada: 'info' };
        case 'menunggu':
            return { label: 'Menunggu akun kedua', nada: 'aksen' };
        default:
            return { label: 'Belum', nada: 'redup' };
    }
}

const LANGKAH: Record<string, string> = {
    isi: 'isi lembar',
    hitung: 'hitung',
    ajukan: 'ajukan',
    setujui: 'setujui',
    nomor: 'nomor sertifikat',
    pdf: 'PDF',
    ok: 'selesai',
};

export function labelLangkah(langkah: string): string {
    return LANGKAH[langkah] ?? langkah;
}

/** The note of a row: where it stopped and the reason of the server. Empty for a row that has not run. */
export function keteranganBaris(baris: IBarisUjiAlur, status: StatusUji): string {
    if (status === 'gagal') {
        const di = baris.langkah === '' ? '' : `Berhenti di ${labelLangkah(baris.langkah)}. `;
        return `${di}${baris.pesan ?? ''}`.trim();
    }
    if (status === 'menunggu') {
        return baris.pesan !== null && baris.pesan !== '' ? baris.pesan : 'Menunggu admin kedua menyetujui.';
    }
    if (status === 'lulus') {
        return baris.pesan ?? '';
    }
    return '';
}

/** Merges new rows into the table by profile code: the order of the table stays, an unknown profile is appended. */
export function gabungLaporan(lama: readonly IBarisUjiAlur[], baru: readonly IBarisUjiAlur[]): IBarisUjiAlur[] {
    const hasil = [...lama];
    for (const b of baru) {
        const i = hasil.findIndex((x) => x.profil === b.profil);
        if (i >= 0) {
            hasil[i] = b;
        } else {
            hasil.push(b);
        }
    }
    return hasil;
}

/** Counts from the rows themselves, for when the server sent no summary. */
export function hitungRingkasan(baris: readonly IBarisUjiAlur[]): IRingkasanUjiAlur {
    const ok = baris.filter((b) => b.hasil === 'ok').length;
    const gagal = baris.filter((b) => b.hasil === 'gagal' || b.hasil === 'menunggu_akun_kedua').length;
    return { total: baris.length, ok, gagal, belum: baris.length - ok - gagal };
}

export function teksRingkasan(r: IRingkasanUjiAlur): string {
    return `${r.total} profil: ${r.ok} lulus, ${r.gagal} gagal atau menunggu, ${r.belum} belum.`;
}

export function teksBersih(h: IHasilBersihUjiAlur): string {
    const label: Record<string, string> = { sertifikat: 'sertifikat', berkas_pdf: 'berkas PDF', sesi: 'sesi', alat: 'alat', pelanggan: 'pelanggan' };
    const bagian = Object.entries(h.dihapus).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${label[k] ?? k}`);
    const dihapus = bagian.length === 0 ? 'Tidak ada data uji yang perlu dihapus.' : `Dihapus: ${bagian.join(', ')}.`;
    return h.dilewati.length === 0 ? dihapus : `${dihapus} Dilewati ${h.dilewati.length}: ${h.dilewati.slice(0, 3).join('; ')}${h.dilewati.length > 3 ? '...' : ''}`;
}

export interface IPenjelasanUji {
    /** True for the 409 that says another run holds the lock. */
    sedangJalan: boolean;
    pesan: string;
}

/** The sentence for the user. 409 (running), 422 (refused), 429 (too many) and network errors each get their words. */
export function jelaskanGalatUji(error: unknown): IPenjelasanUji {
    if (isApiError(error) && error.kind === 'http' && !error.klienKedaluwarsa) {
        if (error.status === 409 && error.kode === KODE_UJI_SEDANG_JALAN) {
            return { sedangJalan: true, pesan: TEKS_UJI_SEDANG_JALAN };
        }
        if (error.status === 409) {
            return { sedangJalan: false, pesan: error.message };
        }
        if (error.status === 422) {
            const f = error.fieldMessages().map(([, m]) => m);
            return { sedangJalan: false, pesan: f.length > 0 ? f.join(' ') : error.message };
        }
        if (error.status === 403) {
            return { sedangJalan: false, pesan: TEKS_UJI_TERTUTUP };
        }
        if (error.status === 429) {
            const tunggu = error.retryAfterDetik === null ? 'sebentar' : `${error.retryAfterDetik} detik`;
            return { sedangJalan: false, pesan: `Terlalu banyak permintaan uji. Tunggu ${tunggu}, lalu coba lagi.` };
        }
    }
    return { sedangJalan: false, pesan: pesanGalat(error) };
}

export type AkhirUji = 'selesai' | 'dihentikan' | 'galat';

export interface IOpsiAntreanUji {
    /** One profile code, or undefined for all. */
    profil?: string;
    jalankan: (isi: IIsiUjiAlur) => Promise<IHasilUjiAlur>;
    /** Called after each answer. */
    padaHasil: (hasil: IHasilUjiAlur) => void;
    padaMenunggu409?: (percobaan: number) => void;
    tidur: (ms: number) => Promise<void>;
    /** True once the screen is gone or the user stopped the run. */
    dibatalkan: () => boolean;
    /** Safety limit of calls for a run over all profiles. */
    maksPanggilan?: number;
}

export interface IHasilAntreanUji {
    akhir: AkhirUji;
    pesan?: string;
    butuhAkunKedua: boolean;
    diproses: string[];
}

/**
 * Runs the profiles one call at a time (the server does one profile per call). With a profile code it makes one call;
 * without, it calls again until the server says `selesai`. A 409 is waited out with growing pauses. It stops on the
 * first other error, when a call handled nothing, or when a profile comes back twice in one run, so a failing profile
 * cannot loop for ever.
 */
export async function jalankanAntreanUji(opsi: IOpsiAntreanUji): Promise<IHasilAntreanUji> {
    const maks = opsi.maksPanggilan ?? 80;
    const diproses: string[] = [];
    let butuh = false;
    for (let panggilan = 0; panggilan < maks; panggilan += 1) {
        if (opsi.dibatalkan()) {
            return { akhir: 'dihentikan', butuhAkunKedua: butuh, diproses };
        }
        const isi: IIsiUjiAlur = opsi.profil === undefined
            ? { potongan: 1, ulangi_gagal: true }
            : { profil: opsi.profil, potongan: 1, ulangi_gagal: true };
        let hasil: IHasilUjiAlur | undefined;
        for (let u = 0; hasil === undefined; u += 1) {
            try {
                hasil = await opsi.jalankan(isi);
            } catch (error) {
                const j = jelaskanGalatUji(error);
                if (!j.sedangJalan) {
                    return { akhir: 'galat', pesan: j.pesan, butuhAkunKedua: butuh, diproses };
                }
                if (u >= MAKS_ULANG_409 || opsi.dibatalkan()) {
                    return { akhir: u >= MAKS_ULANG_409 ? 'galat' : 'dihentikan', pesan: j.pesan, butuhAkunKedua: butuh, diproses };
                }
                opsi.padaMenunggu409?.(u);
                await opsi.tidur(jedaPollUji(u));
            }
        }
        opsi.padaHasil(hasil);
        butuh = butuh || hasil.butuh_akun_kedua;
        const kode = hasil.laporan.map((b) => b.profil);
        const ulang = kode.some((k) => diproses.includes(k));
        diproses.push(...kode);
        if (opsi.profil !== undefined || hasil.selesai || hasil.diproses === 0 || ulang) {
            return { akhir: 'selesai', butuhAkunKedua: butuh, diproses };
        }
    }
    return { akhir: 'selesai', butuhAkunKedua: butuh, diproses };
}
