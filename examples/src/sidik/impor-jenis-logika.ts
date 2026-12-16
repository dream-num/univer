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

import type { IOpsiImpor } from './api/tipe';
import { isApiError } from './api/galat';
import { namaBerkasAman, TIPE_XLSM, TIPE_XLSX } from './ekspor-xlsx';
import { bersihkanSandi } from './simpan-versi-logika';

/**
 * Pure logic of "Jenis baru": import an Excel master of a kind the server has no profile for. The admin types the
 * kind key; the server (`POST /studio/workbook/impor`, `kunci_jenis`) owns the final check. No DOM.
 */

/** Same limit as the server (`KunciJenisWorkbook::PANJANG_MAKS`). */
export const PANJANG_MAKS_KUNCI = 160;
export const TEKS_IMPOR_BARU_BERHASIL = 'Jenis baru tersimpan.';
export const TEKS_JENIS_TIDAK_DIKENAL = 'Nama berkas tidak dikenal. Isi nama jenis baru.';

/** Same rule as the server (`KunciJenisWorkbook::normalkan`): lower case, spaces become "-", only a-z 0-9 : _ . -. */
export function normalkanKunciJenis(teks: string): string | null {
    const kunci = teks.trim().toLowerCase().replace(/\s+/g, '-');
    if (kunci === '' || kunci.length > PANJANG_MAKS_KUNCI || !/^[\da-z:_.-]+$/.test(kunci)) {
        return null;
    }
    return kunci;
}

/** A sentence under the field. Empty is allowed (the server then reads the kind from the file name). */
export function galatKunciJenis(teks: string): string | undefined {
    if (teks.trim() === '') {
        return undefined;
    }
    return normalkanKunciJenis(teks) === null ? 'Hanya huruf kecil, angka, ":", "_", ".", "-" (maks 160).' : undefined;
}

export function adalahBerkasMaster(nama: string): boolean {
    return /\.(?:xlsx|xlsm)$/i.test(nama);
}

/** The request for a master that is new to the server: no `gantikan`, the kind key only when it was typed. */
export function susunOpsiImporBaru(bahan: { namaBerkas: string; bytes: Uint8Array; alasan: string; kunciJenis?: string; sandi?: string }): IOpsiImpor {
    const xlsm = /\.xlsm$/i.test(bahan.namaBerkas);
    const kunci = bahan.kunciJenis === undefined ? null : normalkanKunciJenis(bahan.kunciJenis);
    return {
        berkas: new Blob([bahan.bytes as BlobPart], { type: xlsm ? TIPE_XLSM : TIPE_XLSX }),
        namaBerkas: namaBerkasAman(bahan.namaBerkas, 'workbook', xlsm ? 'xlsm' : 'xlsx'),
        alasan: bahan.alasan.trim(),
        // An encrypted original is uploaded as it is; the server reads it with the sandi. It is never stored here.
        ...(bahan.sandi !== undefined && bahan.sandi !== '' ? { sandi: bahan.sandi } : {}),
        ...(kunci !== null ? { kunciJenis: kunci } : {}),
    };
}

/** What the dialog shows after a failed import. The sandi, if given, never appears in it. */
export function hasilGalatImporBaru(error: unknown, kunciDiketik: boolean, sandi?: string): { galat?: Record<string, string>; pesan?: string } {
    if (isApiError(error) && error.status === 422 && error.kode === 'jenis_tidak_dikenal') {
        const isi = bersihkanSandi(error.message.trim(), sandi);
        // No key typed: offer the "jenis baru" path. A key that the server refused: show its sentence.
        return { galat: { kunci: kunciDiketik && isi !== '' ? isi : TEKS_JENIS_TIDAK_DIKENAL } };
    }
    if (isApiError(error)) {
        if (error.kind === 'jaringan') {
            return { pesan: 'Gagal impor: server tidak terjangkau.' };
        }
        if (error.status === 401 || error.status === 403) {
            return { pesan: 'Gagal impor: tidak punya izin.' };
        }
        if (error.status === 413) {
            return { pesan: 'Gagal impor: berkas terlalu besar.' };
        }
        if (error.kode === 'sandi_berkas_wajib' || error.kode === 'sandi_berkas_salah') {
            return { pesan: 'This file needs its password.' };
        }
        if (error.kode === 'sandi_diperlukan' || error.kode === 'sandi_workbook_salah') {
            return { galat: { sandi: error.kode === 'sandi_diperlukan' ? 'Berkas bersandi. Isi password.' : 'Wrong password.' } };
        }
        const alasan = error.errors.alasan?.[0];
        const isi = alasan ?? (error.message.trim() !== '' ? error.message.trim() : 'coba lagi.');
        return { pesan: bersihkanSandi(`Gagal impor: ${isi}`, sandi) };
    }
    return { pesan: bersihkanSandi(`Gagal impor: ${error instanceof Error && error.message !== '' ? error.message : 'coba lagi.'}`, sandi) };
}
