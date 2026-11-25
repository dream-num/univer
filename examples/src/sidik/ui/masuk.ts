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

import { el, icon } from '../dom';
import { IKON } from './ikon';
import { buatMerek } from './merek';

export const PESAN_ID_WAJIB = 'ID pegawai atau email wajib diisi.';
export const PESAN_SANDI_WAJIB = 'Kata sandi wajib diisi.';

export interface IMasukOpsi {
    /** Host of the server, without scheme and path. Never a full URL. */
    host: string;
    versi: string;
    onMasuk: (identifier: string, password: string) => void;
}

export interface IMasukState {
    sibuk: boolean;
    galat?: string;
}

export interface IMasuk {
    readonly el: HTMLElement;
    perbarui: (state: IMasukState) => void;
    /** Empties both fields. The password never stays in the page after a sign in. */
    kosongkan: () => void;
}

export interface IMedan {
    wadah: HTMLElement;
    input: HTMLInputElement;
    pesan: HTMLElement;
    setGalat: (teks: string | null) => void;
}

/** A field with a floating label and an icon, as the Flutter form shows it. */
export function buatMedan(opsi: { label: string; ikon: string; type: string; autocomplete: AutoFill; name: string }): IMedan {
    const wadah = el('div', 'sidik-medan');
    const kotak = el('div', 'sidik-medan-kotak');
    const ikon = icon(opsi.ikon);
    ikon.classList.add('sidik-medan-ikon');
    const input = el('input');
    input.type = opsi.type;
    input.name = opsi.name;
    input.id = `sidik-${opsi.name}`;
    input.autocomplete = opsi.autocomplete;
    input.placeholder = ' ';
    input.spellcheck = false;
    input.autocapitalize = 'off';
    const label = el('label', undefined, opsi.label);
    label.htmlFor = input.id;
    kotak.append(ikon, input, label);

    const pesan = el('p', 'sidik-pesan-medan');
    pesan.hidden = true;
    pesan.id = `${input.id}-pesan`;
    wadah.append(kotak, pesan);

    return {
        wadah,
        input,
        pesan,
        setGalat(teks) {
            pesan.hidden = teks === null;
            pesan.textContent = teks ?? '';
            wadah.classList.toggle('sidik-medan-galat', teks !== null);
            input.setAttribute('aria-invalid', String(teks !== null));
            if (teks === null) {
                input.removeAttribute('aria-describedby');
            } else {
                input.setAttribute('aria-describedby', pesan.id);
            }
        },
    };
}

/** Adds the eye button to a password field. It shows or hides the typed text. */
export function pasangTombolMata(sandi: IMedan): void {
    sandi.wadah.classList.add('sidik-medan-sandi');
    const mata = el('button', 'sidik-tombol-ikon sidik-mata');
    mata.type = 'button';
    mata.append(icon(IKON.mata));
    mata.title = 'Tampilkan kata sandi';
    mata.setAttribute('aria-label', 'Tampilkan kata sandi');
    mata.addEventListener('click', () => {
        const tampil = sandi.input.type === 'password';
        sandi.input.type = tampil ? 'text' : 'password';
        const label = tampil ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi';
        mata.title = label;
        mata.setAttribute('aria-label', label);
        mata.replaceChildren(icon(tampil ? IKON.mataCoret : IKON.mata));
    });
    sandi.wadah.querySelector('.sidik-medan-kotak')?.append(mata);
}

/** The sign in screen, as the old Flutter Studio shows it: brand panel on the left, the form in the middle. */
export function createMasuk(opsi: IMasukOpsi): IMasuk {
    const akar = el('div', 'sidik-masuk');

    const panel = el('aside', 'sidik-masuk-panel');
    panel.append(buatMerek(56));
    const bar = el('div', 'sidik-masuk-bar');
    bar.append(buatMerek(36));

    const isi = el('div', 'sidik-masuk-isi');
    const form = el('form', 'sidik-masuk-form');
    form.noValidate = true;

    const spanduk = el('div', 'sidik-spanduk-galat');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksGalat = el('span');
    spanduk.append(icon(IKON.galat), teksGalat);

    const identitas = buatMedan({
        label: 'ID pegawai atau email',
        ikon: IKON.lencanaId,
        type: 'text',
        autocomplete: 'username',
        name: 'identitas',
    });
    const sandi = buatMedan({
        label: 'Kata sandi',
        ikon: IKON.kunci,
        type: 'password',
        autocomplete: 'current-password',
        name: 'sandi',
    });
    pasangTombolMata(sandi);

    const masuk = el('button', 'sidik-tombol');
    masuk.type = 'submit';
    masuk.textContent = 'Masuk';

    const server = el('p', 'sidik-masuk-server', `Server ${opsi.host} · Studio ${opsi.versi}`);

    form.append(
        el('h1', undefined, 'Masuk ke Studio'),
        el('p', 'sidik-subjudul', 'Pakai akun lab PT Sidik.'),
        spanduk,
        identitas.wadah,
        sandi.wadah,
        masuk,
        server
    );
    isi.append(form);
    akar.append(panel, bar, isi);

    let sibuk = false;

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (sibuk) {
            return;
        }
        const id = identitas.input.value.trim();
        const kataSandi = sandi.input.value;
        identitas.setGalat(id === '' ? PESAN_ID_WAJIB : null);
        sandi.setGalat(kataSandi === '' ? PESAN_SANDI_WAJIB : null);
        if (id === '' || kataSandi === '') {
            (id === '' ? identitas.input : sandi.input).focus();
            return;
        }
        opsi.onMasuk(id, kataSandi);
    });
    identitas.input.addEventListener('input', () => identitas.setGalat(null));
    sandi.input.addEventListener('input', () => sandi.setGalat(null));

    return {
        el: akar,
        perbarui(state) {
            const baruSelesai = sibuk && !state.sibuk;
            sibuk = state.sibuk;
            identitas.input.disabled = state.sibuk;
            sandi.input.disabled = state.sibuk;
            masuk.disabled = state.sibuk;
            if (baruSelesai) {
                // The attempt ended and the screen is still here, so it failed. The password does not stay.
                sandi.input.value = '';
                sandi.input.focus();
            }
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
        },
        kosongkan() {
            identitas.input.value = '';
            sandi.input.value = '';
            identitas.setGalat(null);
            sandi.setGalat(null);
        },
    };
}
