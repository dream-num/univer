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

import { button, el, icon } from '../dom';
import { IKON } from './ikon';

export interface IOpsiKonfirmasi {
    judul: string;
    teks: string;
    /** Lines shown under the text, one per item (for example the equipment about to be deleted). */
    daftar?: readonly string[];
    labelYa: string;
    labelBatal: string;
    /** Paints the confirm button as a destructive action and puts the focus on the cancel button. */
    bahaya?: boolean;
}

export interface IDialogKonfirmasi {
    readonly el: HTMLElement;
    /** Settles the question as "no". The screen calls it when it is torn down while the question is open. */
    batalkan: () => void;
}

let nomorDialog = 0;

/**
 * A modal question over `induk`. The answer is true for the confirm button and false for the cancel button, Esc,
 * or a click on the backdrop. The dialog removes itself when it is answered. The focus starts on the cancel button
 * for a destructive question, so an Enter key press never confirms by accident.
 */
export function tanyaKonfirmasi(induk: HTMLElement, opsi: IOpsiKonfirmasi): { dialog: IDialogKonfirmasi; jawaban: Promise<boolean> } {
    nomorDialog += 1;
    const idJudul = `sidik-konfirmasi-judul-${nomorDialog}`;

    const latar = el('div', 'sidik-dialog-latar');
    const dialog = el('form', 'sidik-dialog');
    dialog.noValidate = true;
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', idJudul);

    const kepala = el('div', 'sidik-dialog-kepala');
    const judul = el('h2', 'sidik-judul-besar', opsi.judul);
    judul.id = idJudul;
    kepala.append(icon(opsi.bahaya === true ? IKON.galat : IKON.info, 26), judul);

    dialog.append(kepala, el('p', undefined, opsi.teks));
    if (opsi.daftar !== undefined && opsi.daftar.length > 0) {
        const daftar = el('ul', 'sidik-dialog-daftar');
        for (const butir of opsi.daftar) {
            daftar.append(el('li', undefined, butir));
        }
        dialog.append(daftar);
    }

    const batal = button(opsi.labelBatal, 'sidik-tombol-teks');
    const ya = el('button', opsi.bahaya === true ? 'sidik-tombol sidik-tombol-bahaya' : 'sidik-tombol');
    ya.type = 'submit';
    ya.textContent = opsi.labelYa;
    const aksi = el('div', 'sidik-dialog-aksi');
    aksi.append(batal, ya);
    dialog.append(aksi);
    latar.append(dialog);

    let selesai = false;
    let putuskan: (nilai: boolean) => void = () => undefined;
    const jawaban = new Promise<boolean>((resolve) => {
        putuskan = resolve;
    });
    const tutup = (nilai: boolean): void => {
        if (selesai) {
            return;
        }
        selesai = true;
        latar.remove();
        putuskan(nilai);
    };

    dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        tutup(true);
    });
    batal.addEventListener('click', () => tutup(false));
    latar.addEventListener('mousedown', (event) => {
        if (event.target === latar) {
            tutup(false);
        }
    });
    latar.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            tutup(false);
        }
    });

    induk.append(latar);
    (opsi.bahaya === true ? batal : ya).focus();

    return { dialog: { el: latar, batalkan: () => tutup(false) }, jawaban };
}
