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

import type { IHalaman } from './tipe';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';
import { buatPemilihBerkas, pasangSeret } from './seret';

export interface IImporOpsi {
    /** Files dropped on the zone or chosen with the button. */
    onBerkas: (berkas: File[]) => void;
    /** One file chosen with "Jenis baru": it is sent to the server as a new kind of master. */
    onJenisBaru?: (berkas: File) => void;
}

export const JUDUL_IMPOR = 'Import Excel';
export const PENGANTAR_IMPOR = 'Seret file .xlsx ke sini.';
export const TEKS_JENIS_BARU = 'Jenis baru';
export const CATATAN_JENIS_BARU = 'Master .xlsx/.xlsm untuk alat yang belum ada.';
export const CATATAN_SANDI = 'Locked files ask for their password.';

/** The Impor section: a drop zone and a button to choose Excel files. The files open in Workbook Alat. */
export function createImpor(opsi: IImporOpsi): IHalaman {
    const akar = el('div', 'sidik-impor');
    const zona = el('section', 'sidik-zona');
    const pilih = buatPemilihBerkas(opsi.onBerkas);
    const tombol = button('Unggah Excel', 'sidik-tombol');
    tombol.addEventListener('click', pilih.buka);

    const jenisBaru = buatPemilihBerkas((berkas) => {
        const pertama = berkas[0];
        if (pertama !== undefined) {
            opsi.onJenisBaru?.(pertama);
        }
    });
    jenisBaru.input.multiple = false;
    const tombolBaru = button(TEKS_JENIS_BARU, 'sidik-tombol-garis');
    tombolBaru.addEventListener('click', jenisBaru.buka);
    tombolBaru.hidden = opsi.onJenisBaru === undefined;

    zona.append(
        icon(IKON.unggah, 40),
        el('h2', 'sidik-judul-besar', JUDUL_IMPOR),
        el('p', undefined, PENGANTAR_IMPOR),
        tombol,
        tombolBaru,
        pilih.input,
        jenisBaru.input
    );
    akar.append(zona);

    const lepasSeret = pasangSeret(zona, {
        onBerkas: opsi.onBerkas,
        onAktif: (aktif) => {
            zona.dataset.aktif = aktif ? 'ya' : 'tidak';
        },
    });

    return {
        el: akar,
        perbarui() {
            // The zone does not depend on the server state.
        },
        dispose: lepasSeret,
    };
}
