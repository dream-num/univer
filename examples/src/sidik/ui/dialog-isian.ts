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

import type { NilaiForm } from '../akun-logika';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';

export type JenisField = 'teks' | 'email' | 'sandi' | 'pilih' | 'cariPilih';

export interface IPilihanField {
    nilai: string;
    label: string;
}

export interface IField {
    nama: string;
    label: string;
    jenis: JenisField;
    nilai?: string;
    pilihan?: readonly IPilihanField[];
    /** Marks the label with a star. The server and the form check the rule; this only shows it. */
    wajib?: boolean;
    bantuan?: string;
    /** `cariPilih`: looks up choices for a typed text (a customer search). */
    cari?: (teks: string) => Promise<readonly IPilihanField[]>;
}

export interface IHasilKirimDialog {
    /** Sentence per field name to show under the field. */
    galat?: Record<string, string>;
    /** A sentence for the whole dialog. */
    pesan?: string;
}

export interface IOpsiDialogIsian {
    judul: string;
    pengantar?: string;
    /** A short scrolling list under the intro (for example the changed cells). One line per item. */
    daftar?: readonly string[];
    fields: readonly IField[];
    labelKirim: string;
    labelBatal?: string;
    bahaya?: boolean;
    /**
     * Called with the typed values. Returns nothing when the work is done (the dialog closes), or what to show
     * (the dialog stays open and the user can fix it). A thrown error is shown as a sentence, never as a stack.
     */
    kirim: (nilai: NilaiForm) => Promise<IHasilKirimDialog | undefined>;
}

export interface IDialogIsian {
    readonly el: HTMLElement;
    /** Closes the dialog as "cancelled". The screen calls it when it is torn down while the dialog is open. */
    batalkan: () => void;
}

let nomorDialog = 0;

/**
 * A modal form over `induk`. `selesai` is true when the form was sent and accepted, false when the user cancelled
 * (button, Esc or a click on the backdrop). A password field is never filled again and the typed values are not kept
 * after the dialog closes. The focus starts on the first field.
 */
export function bukaDialogIsian(induk: HTMLElement, opsi: IOpsiDialogIsian): { dialog: IDialogIsian; selesai: Promise<boolean> } {
    nomorDialog += 1;
    const awalan = `sidik-isian-${nomorDialog}`;

    const latar = el('div', 'sidik-dialog-latar');
    const dialog = el('form', 'sidik-dialog sidik-dialog-isian');
    dialog.noValidate = true;
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', `${awalan}-judul`);
    dialog.autocomplete = 'off';

    const kepala = el('div', 'sidik-dialog-kepala');
    const judul = el('h2', 'sidik-judul-besar', opsi.judul);
    judul.id = `${awalan}-judul`;
    kepala.append(icon(opsi.bahaya === true ? IKON.galat : IKON.info, 26), judul);
    dialog.append(kepala);
    if (opsi.pengantar !== undefined) {
        dialog.append(el('p', undefined, opsi.pengantar));
    }
    if (opsi.daftar !== undefined && opsi.daftar.length > 0) {
        const daftar = el('ul', 'sidik-daftar-isian');
        daftar.tabIndex = 0;
        daftar.setAttribute('aria-label', 'Daftar');
        for (const baris of opsi.daftar) {
            daftar.append(el('li', undefined, baris));
        }
        dialog.append(daftar);
    }

    const spanduk = el('div', 'sidik-spanduk-galat');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const bacaNilai = new Map<string, () => string>();
    const tempatGalat = new Map<string, { kotak: HTMLElement; pesan: HTMLElement }>();
    const badan = el('div', 'sidik-form');
    let pertama: HTMLElement | undefined;

    for (const field of opsi.fields) {
        const id = `${awalan}-${field.nama}`;
        const kotak = el('div', 'sidik-isian');
        const label = el('label', undefined, field.wajib === true ? `${field.label} *` : field.label);
        label.htmlFor = id;
        const pesan = el('div', 'sidik-isian-galat sidik-kecil');
        pesan.id = `${id}-galat`;
        pesan.hidden = true;
        let kontrol: HTMLElement;

        if (field.jenis === 'pilih' || field.jenis === 'cariPilih') {
            const pilih = el('select');
            pilih.id = id;
            const isiPilihan = (daftar: readonly IPilihanField[], pilihan: string): void => {
                pilih.replaceChildren(...daftar.map((p) => {
                    const o = el('option', undefined, p.label);
                    o.value = p.nilai;
                    return o;
                }));
                pilih.value = daftar.some((p) => p.nilai === pilihan) ? pilihan : '';
            };
            if (field.jenis === 'pilih') {
                isiPilihan([{ nilai: '', label: 'Pilih...' }, ...(field.pilihan ?? [])], field.nilai ?? '');
            } else {
                isiPilihan([{ nilai: '', label: 'Ketik nama, lalu tekan Cari' }], '');
            }
            kontrol = pilih;
            bacaNilai.set(field.nama, () => pilih.value);
            if (field.jenis === 'cariPilih' && field.cari !== undefined) {
                const cari = field.cari;
                const baris = el('div', 'sidik-isian-cari');
                const teksCari = el('input');
                teksCari.type = 'text';
                teksCari.placeholder = 'Nama perusahaan';
                teksCari.setAttribute('aria-label', `Cari ${field.label}`);
                const tombolCari = button('Search', 'sidik-tombol-garis sidik-kecil-tombol');
                const jalankanCari = async (): Promise<void> => {
                    tombolCari.disabled = true;
                    try {
                        const hasil = await cari(teksCari.value.trim());
                        isiPilihan([
                            { nilai: '', label: hasil.length === 0 ? 'Tidak ada hasil' : 'Pilih perusahaan...' },
                            ...hasil,
                        ], '');
                    } catch (error) {
                        tampilkanGalatUmum(error instanceof Error ? error.message : String(error));
                    }
                    tombolCari.disabled = false;
                };
                tombolCari.addEventListener('click', () => void jalankanCari());
                teksCari.addEventListener('keydown', (event) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        void jalankanCari();
                    }
                });
                baris.append(teksCari, tombolCari);
                kotak.append(label, baris, pilih, pesan);
                pertama ??= teksCari;
            } else {
                kotak.append(label, pilih, pesan);
                pertama ??= pilih;
            }
        } else {
            const input = el('input');
            input.id = id;
            input.type = field.jenis === 'sandi' ? 'password' : (field.jenis === 'email' ? 'email' : 'text');
            // A password is never offered back to the browser and never put in a value attribute.
            input.autocomplete = field.jenis === 'sandi' ? 'new-password' : 'off';
            input.spellcheck = false;
            if (field.jenis !== 'sandi') {
                input.value = field.nilai ?? '';
            }
            kontrol = input;
            bacaNilai.set(field.nama, () => input.value);
            kotak.append(label, input);
            if (field.bantuan !== undefined) {
                kotak.append(el('div', 'sidik-isian-bantuan sidik-kecil sidik-teks2', field.bantuan));
            }
            kotak.append(pesan);
            pertama ??= input;
        }
        kontrol.setAttribute('aria-describedby', `${id}-galat`);
        tempatGalat.set(field.nama, { kotak, pesan });
        badan.append(kotak);
    }

    const batal = button(opsi.labelBatal ?? 'Cancel', 'sidik-tombol-teks');
    const kirim = el('button', opsi.bahaya === true ? 'sidik-tombol sidik-tombol-bahaya' : 'sidik-tombol');
    kirim.type = 'submit';
    kirim.textContent = opsi.labelKirim;
    const aksi = el('div', 'sidik-dialog-aksi');
    aksi.append(batal, kirim);
    dialog.append(spanduk, badan, aksi);
    latar.append(dialog);

    function tampilkanGalatUmum(teksGalat: string | undefined): void {
        spanduk.hidden = teksGalat === undefined || teksGalat === '';
        teksSpanduk.textContent = teksGalat ?? '';
    }

    function tampilkanGalatField(galat: Record<string, string> | undefined): void {
        for (const [nama, { kotak, pesan }] of tempatGalat) {
            const teksGalat = galat?.[nama];
            kotak.classList.toggle('sidik-isian-salah', teksGalat !== undefined);
            pesan.hidden = teksGalat === undefined;
            pesan.textContent = teksGalat ?? '';
        }
    }

    let tertutup = false;
    let sibuk = false;
    let putuskan: (nilai: boolean) => void = () => undefined;
    const selesai = new Promise<boolean>((resolve) => {
        putuskan = resolve;
    });
    const tutup = (nilai: boolean): void => {
        if (tertutup) {
            return;
        }
        tertutup = true;
        latar.remove();
        putuskan(nilai);
    };

    dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        if (sibuk || tertutup) {
            return;
        }
        const nilai: Record<string, string> = {};
        for (const [nama, baca] of bacaNilai) {
            nilai[nama] = baca();
        }
        sibuk = true;
        kirim.disabled = true;
        batal.disabled = true;
        tampilkanGalatUmum(undefined);
        tampilkanGalatField(undefined);
        opsi.kirim(nilai).then((hasil) => {
            if (tertutup) {
                return;
            }
            if (hasil === undefined) {
                tutup(true);
                return;
            }
            tampilkanGalatField(hasil.galat);
            tampilkanGalatUmum(hasil.pesan);
        }, (error: unknown) => {
            // The values are not part of the sentence: only what went wrong.
            tampilkanGalatUmum(error instanceof Error ? error.message : 'Pengiriman gagal.');
        }).finally(() => {
            sibuk = false;
            kirim.disabled = false;
            batal.disabled = false;
        });
    });
    batal.addEventListener('click', () => tutup(false));
    latar.addEventListener('mousedown', (event) => {
        if (event.target === latar && !sibuk) {
            tutup(false);
        }
    });
    latar.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !sibuk) {
            event.preventDefault();
            event.stopPropagation();
            tutup(false);
        }
    });

    induk.append(latar);
    pertama?.focus();

    return { dialog: { el: latar, batalkan: () => tutup(false) }, selesai };
}
