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
 * Rules of the "Rumus" screen and of the Gemini, app version and notification text cards in "Pengaturan".
 * No DOM, so the tests run in node. The server checks everything again; this only stops a request that
 * cannot be sent (a bad date, a bad number, a short reason).
 */

import { periksaAlasanFitur } from './fitur-logika';

export { periksaAlasanFitur as periksaAlasan };

export const TEKS_RUMUS_TIDAK_MENGUBAH_HASIL
    = 'Rumus hitung resmi ada di sistem (persis master Excel); daftar versi di sini hanya catatan dan tidak mengubah hasil hitung. Untuk mengubah hasil hitung pakai: Saklar metode, Data Acuan, Kemampuan (CMC), atau Workbook alat. Hati-hati: mengubah "versi_rumus" pada parameter bisa membuat validasi sesi menolak.';

export const TEKS_RUMUS_PENGANTAR
    = 'Versi rumus kalibrasi. Versi baru yang disimpan langsung aktif; draf lama masih bisa disetujui. Versi yang aktif tidak pernah disunting. Rumus tetap dihitung program, versi hanya mencatat parameter.';

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
const POLA_VERSI = /^\d+(?:\.\d+){0,3}$/;

export const LABEL_STATUS_RUMUS: Readonly<Record<string, string>> = { draft: 'Draf', aktif: 'Aktif', arsip: 'Arsip' };

export function labelStatusRumus(status: string): string {
    return LABEL_STATUS_RUMUS[status] ?? status;
}

export function periksaTanggal(teks: string): { tanggal?: string; galat?: string } {
    const t = teks.trim();
    const d = new Date(`${t}T00:00:00Z`);
    if (!POLA_TANGGAL.test(t) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) {
        return { galat: 'Tulis tanggal berlaku dengan bentuk TTTT-BB-HH, mis. 2026-12-15.' };
    }
    return { tanggal: t };
}

/** Parameter of a version: empty = none; otherwise a JSON object. */
export function periksaParameter(teks: string): { parameter?: Record<string, unknown>; galat?: string } {
    const t = teks.trim();
    if (t === '') {
        return {};
    }
    try {
        const nilai: unknown = JSON.parse(t);
        if (typeof nilai !== 'object' || nilai === null || Array.isArray(nilai)) {
            return { galat: 'Parameter harus berupa objek JSON, mis. {"a": 1}.' };
        }
        return { parameter: nilai as Record<string, unknown> };
    } catch {
        return { galat: 'Parameter bukan JSON yang sah.' };
    }
}

/** Gemini quota: empty = no override (the env default applies); otherwise a whole number from 0 to the hard cap. */
export function periksaKuota(teks: string, maks: number): { nilai: number | null; galat?: string } {
    const t = teks.trim();
    if (t === '') {
        return { nilai: null };
    }
    if (!/^\d+$/.test(t) || Number(t) > maks) {
        return { nilai: null, galat: `Isi angka bulat 0 sampai ${maks}, atau kosongkan untuk memakai bawaan server.` };
    }
    return { nilai: Number(t) };
}

/** Minimum app version: empty = none; otherwise digits with dots, like 1.0.600. */
export function periksaVersiMinimum(teks: string): { versi: string | null; galat?: string } {
    const t = teks.trim();
    if (t === '') {
        return { versi: null };
    }
    if (!POLA_VERSI.test(t) || t.length > 20) {
        return { versi: null, galat: 'Tulis versi seperti 1.0.600 (angka dan titik).' };
    }
    return { versi: t };
}

/** The variable names the text may hold, as one line for the hint under the field. */
export function teksVariabel(variabel: readonly string[]): string {
    return variabel.map((v) => `{${v}}`).join(' ');
}
