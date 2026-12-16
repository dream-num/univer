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

import { isApiError } from '../api/galat';
import { bersihkanSandi } from '../simpan-versi-logika';
import { bukaDialogIsian } from './dialog-isian';

export const JUDUL_SANDI_BERKAS = 'File password';
export const TEKS_SANDI_BERKAS_SALAH = 'Wrong password';
export const TEKS_SANDI_BERKAS_WAJIB = 'Enter the password.';

/** True when the server says the file is password protected and the password is missing or wrong (422). */
export function perluSandiBerkas(error: unknown): boolean {
    return isApiError(error) && error.status === 422 && (error.kode === 'sandi_berkas_wajib' || error.kode === 'sandi_berkas_salah');
}

/** The sentence under the password field for such an error. */
export function teksSandiBerkas(error: unknown): string {
    return isApiError(error) && error.kode === 'sandi_berkas_salah' ? TEKS_SANDI_BERKAS_SALAH : TEKS_SANDI_BERKAS_WAJIB;
}

/**
 * Asks for the password of an encrypted file and runs `coba` with it, as often as the user retries. A wrong password
 * stays in the dialog as "Wrong password". Resolves with the value of the first success, or undefined when the user
 * cancelled. The password lives only in the call: it is not stored and never shown in a message.
 */
export async function mintaSandiBerkas<T>(
    induk: HTMLElement,
    namaBerkas: string,
    coba: (sandi: string) => Promise<T>,
    tanganiLain?: (error: unknown) => void
): Promise<{ nilai: T } | undefined> {
    let hasil: { nilai: T } | undefined;
    const { selesai } = bukaDialogIsian(induk, {
        judul: JUDUL_SANDI_BERKAS,
        pengantar: namaBerkas,
        fields: [{ nama: 'sandi', label: 'Password', jenis: 'sandi', wajib: true }],
        labelKirim: 'Open',
        labelBatal: 'Cancel',
        kirim: async (nilai) => {
            const sandi = nilai.sandi ?? '';
            if (sandi === '') {
                return { galat: { sandi: TEKS_SANDI_BERKAS_WAJIB } };
            }
            try {
                hasil = { nilai: await coba(sandi) };
                return undefined;
            } catch (error) {
                if (perluSandiBerkas(error)) {
                    return { galat: { sandi: teksSandiBerkas(error) } };
                }
                tanganiLain?.(error);
                const isi = error instanceof Error && error.message !== '' ? error.message : 'try again.';
                return { pesan: bersihkanSandi(`Failed: ${isi}`, sandi) };
            }
        },
    });
    await selesai;
    return hasil;
}

/**
 * Runs `tugas` once without a password. When the server asks for one (`sandi_berkas_wajib` / `sandi_berkas_salah`) the
 * password dialog opens and `tugas` runs again with it. Cancelling throws the first error, so the caller shows it as before.
 */
export async function denganSandiBerkas<T>(
    induk: HTMLElement,
    namaBerkas: string,
    tugas: (sandiBerkas?: string) => Promise<T>,
    tanganiLain?: (error: unknown) => void
): Promise<T> {
    try {
        return await tugas();
    } catch (error) {
        if (!perluSandiBerkas(error)) {
            throw error;
        }
        const hasil = await mintaSandiBerkas(induk, namaBerkas, (sandi) => tugas(sandi), tanganiLain);
        if (hasil === undefined) {
            throw error;
        }
        return hasil.nilai;
    }
}
