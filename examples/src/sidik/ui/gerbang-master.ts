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

import type { IStudioClient } from '../api/client';
import type { IHalaman } from './tipe';
import { ApiError } from '../api/galat';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';

/** Idle time after which the Master Excel menu asks for the password again. */
export const JEDA_DIAM_MASTER_MS = 15 * 60 * 1000;

export const JUDUL_GERBANG_MASTER = 'Enter password';
export const TEKS_SANDI_SALAH = 'Wrong password';
export const TEKS_TERLALU_BANYAK = 'Too many tries, wait a minute';
export const TEKS_GAGAL_GERBANG = 'Could not unlock. Try again.';

/** The sentence under the field for a failed unlock. */
export function pesanGalatGerbang(error: unknown): string {
    if (error instanceof ApiError) {
        if (error.status === 429) {
            return TEKS_TERLALU_BANYAK;
        }
        if (error.status === 422 && error.kode === 'sandi_salah') {
            return TEKS_SANDI_SALAH;
        }
    }
    return TEKS_GAGAL_GERBANG;
}

export interface IGerbangMasterOpsi {
    client: () => IStudioClient;
    /** Called after the server accepted the password. */
    onTerbuka: () => void;
    /** Called with an error that is not a wrong password, so an expired session can be handled. */
    onGalat?: (error: unknown) => void;
    sekarang?: () => number;
}

export interface IGerbangMaster extends IHalaman {
    /** True while the menu must ask for the password: never unlocked, or idle for 15 minutes. */
    perluSandi: () => boolean;
    /** Marks the user as active inside the menu. */
    catatAktivitas: () => void;
    /** Clears the field and the error, and focuses the field. */
    siapkan: () => void;
}

/**
 * The password gate of the Master Excel menu. The unlock lives only in this page's memory (a reload asks again) and the
 * password is never stored anywhere: not in the storage of the browser, not in a log, and the field is emptied at once.
 */
export function createGerbangMaster(opsi: IGerbangMasterOpsi): IGerbangMaster {
    const sekarang = opsi.sekarang ?? Date.now;
    let aktifTerakhir: number | null = null;

    const akar = el('div', 'sidik-gerbang');
    const kartu = el('form', 'sidik-gerbang-kartu');
    kartu.noValidate = true;
    const ikonKunci = el('span', 'sidik-gerbang-ikon');
    ikonKunci.append(icon(IKON.kunci, 22));
    const judul = el('h2', 'sidik-judul-besar', JUDUL_GERBANG_MASTER);
    const input = el('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.placeholder = 'Password';
    input.setAttribute('aria-label', 'Password');
    const galat = el('p', 'sidik-gerbang-galat');
    galat.setAttribute('role', 'alert');
    galat.hidden = true;
    const buka = button('Unlock', 'sidik-tombol');
    buka.type = 'submit';
    kartu.append(ikonKunci, judul, input, galat, buka);
    akar.append(kartu);

    let sibuk = false;

    function tampilGalat(teks: string): void {
        galat.textContent = teks;
        galat.hidden = teks === '';
    }

    kartu.addEventListener('submit', (e) => {
        e.preventDefault();
        if (sibuk) {
            return;
        }
        const sandi = input.value;
        if (sandi === '') {
            tampilGalat('Enter the password.');
            return;
        }
        sibuk = true;
        buka.disabled = true;
        tampilGalat('');
        void (async () => {
            try {
                await opsi.client().bukaKunciMasterExcel(sandi);
                aktifTerakhir = sekarang();
                input.value = '';
                opsi.onTerbuka();
            } catch (error) {
                input.value = '';
                tampilGalat(pesanGalatGerbang(error));
                if (!(error instanceof ApiError && (error.status === 422 || error.status === 429))) {
                    opsi.onGalat?.(error);
                }
                input.focus();
            } finally {
                sibuk = false;
                buka.disabled = false;
            }
        })();
    });

    return {
        el: akar,
        perbarui() {},
        perluSandi: () => aktifTerakhir === null || sekarang() - aktifTerakhir > JEDA_DIAM_MASTER_MS,
        catatAktivitas() {
            if (aktifTerakhir !== null && sekarang() - aktifTerakhir <= JEDA_DIAM_MASTER_MS) {
                aktifTerakhir = sekarang();
            }
        },
        siapkan() {
            aktifTerakhir = aktifTerakhir !== null && sekarang() - aktifTerakhir > JEDA_DIAM_MASTER_MS ? null : aktifTerakhir;
            input.value = '';
            tampilGalat('');
            setTimeout(() => input.focus(), 0);
        },
    };
}
