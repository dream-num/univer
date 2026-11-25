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

import type { IPenggunaStudio } from '../api/tipe';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';
import { buatMedan, pasangTombolMata, PESAN_SANDI_WAJIB } from './masuk';

export interface IDialogSesiOpsi {
    /** Signs in again with this password. The screen under the dialog stays as it is. */
    onMasuk: (password: string) => void;
    /** Signs out and goes back to the sign in screen, so another account can sign in. */
    onKeluar: () => void;
}

export interface IDialogSesiState {
    sibuk: boolean;
    galat?: string;
}

export interface IDialogSesi {
    readonly el: HTMLElement;
    perbarui: (state: IDialogSesiState) => void;
    /** Puts the cursor in the password field. Call it after the dialog is in the page. */
    fokus: () => void;
}

export const JUDUL_SESI_BERAKHIR = 'Sesi berakhir, masuk lagi';

/** The identity shown in the text: the employee ID when the account has one, otherwise the email. */
export function identitasPengguna(pengguna: IPenggunaStudio): string {
    if (pengguna.idPegawai !== null && pengguna.idPegawai !== '') {
        return pengguna.idPegawai;
    }
    return pengguna.email ?? '';
}

export function teksSesiBerakhir(pengguna: IPenggunaStudio): string {
    const identitas = identitasPengguna(pengguna);
    const nama = identitas === '' ? pengguna.nama : `${pengguna.nama} (${identitas})`;
    return `Server tidak lagi menerima sesi ini. Masukkan kata sandi untuk melanjutkan sebagai ${nama}. Layar dan isian Anda tetap di tempatnya.`;
}

/** The dialog over the screen when the server no longer accepts the session. Esc does not close it. */
export function createDialogSesi(pengguna: IPenggunaStudio, opsi: IDialogSesiOpsi): IDialogSesi {
    const latar = el('div', 'sidik-dialog-latar');
    const dialog = el('form', 'sidik-dialog');
    dialog.noValidate = true;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'sidik-dialog-sesi-judul');

    const kepala = el('div', 'sidik-dialog-kepala');
    const judul = el('h2', 'sidik-judul-besar', JUDUL_SESI_BERAKHIR);
    judul.id = 'sidik-dialog-sesi-judul';
    kepala.append(icon(IKON.jam, 26), judul);

    const spanduk = el('div', 'sidik-spanduk-galat');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksGalat = el('span');
    spanduk.append(icon(IKON.galat), teksGalat);

    const sandi = buatMedan({
        label: 'Kata sandi',
        ikon: IKON.kunci,
        type: 'password',
        autocomplete: 'current-password',
        name: 'sandi-sesi',
    });
    pasangTombolMata(sandi);

    const keluar = button('Keluar & ganti akun', 'sidik-tombol-teks');
    const masuk = el('button', 'sidik-tombol');
    masuk.type = 'submit';
    masuk.textContent = 'Masuk';
    const aksi = el('div', 'sidik-dialog-aksi');
    aksi.append(keluar, masuk);

    dialog.append(kepala, el('p', undefined, teksSesiBerakhir(pengguna)), spanduk, sandi.wadah, aksi);
    latar.append(dialog);

    let sibuk = false;

    dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        if (sibuk) {
            return;
        }
        if (sandi.input.value === '') {
            sandi.setGalat(PESAN_SANDI_WAJIB);
            sandi.input.focus();
            return;
        }
        opsi.onMasuk(sandi.input.value);
    });
    sandi.input.addEventListener('input', () => sandi.setGalat(null));
    keluar.addEventListener('click', () => {
        if (!sibuk) {
            opsi.onKeluar();
        }
    });
    // The dialog is modal on purpose: the user must sign in again or sign out.
    latar.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
        }
    });

    return {
        el: latar,
        perbarui(state) {
            const baruSelesai = sibuk && !state.sibuk;
            sibuk = state.sibuk;
            sandi.input.disabled = state.sibuk;
            keluar.disabled = state.sibuk;
            masuk.disabled = state.sibuk;
            masuk.replaceChildren();
            if (state.sibuk) {
                const putar = el('span', 'sidik-putar');
                putar.setAttribute('role', 'status');
                putar.setAttribute('aria-label', 'Memeriksa akun');
                masuk.append(putar);
            } else {
                masuk.textContent = 'Masuk';
            }
            spanduk.hidden = state.galat === undefined;
            teksGalat.textContent = state.galat ?? '';
            if (baruSelesai) {
                // The password never stays in the page after an attempt.
                sandi.input.value = '';
                sandi.input.focus();
            }
        },
        fokus() {
            sandi.input.focus();
        },
    };
}
