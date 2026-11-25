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

import type { IHalaman, StateMasuk } from './tipe';
import { bolehBagian, cariBagian, labelPeran } from '../bagian';
import { button, el, icon } from '../dom';
import { ringkasanBeranda } from '../workbook-daftar';
import { IKON } from './ikon';

export interface IBerandaOpsi {
    /** Opens the Workbook Alat section. */
    onBuka: () => void;
    /** Loads the list again after a failure. */
    onCobaLagi: () => void;
}

export const TEKS_BERANDA_KOSONG = 'Belum ada ringkasan untuk akun ini.';
export const CATATAN_BERANDA_KOSONG = 'Kartu Beranda mengikuti izin akun dan modul yang sudah tersedia.';

/** "12 workbook · 3 belum dipetakan" */
export function barisJumlah(jumlah: number, belumDipetakan: number): string {
    return `${jumlah} workbook · ${belumDipetakan} belum dipetakan`;
}

/** "9 dari CSV · 3 dari .xlsm" */
export function barisSumber(perSumber: Array<{ sumber: string; jumlah: number }>): string {
    const jumlahDari = (sumber: string): number => perSumber.find((s) => s.sumber === sumber)?.jumlah ?? 0;
    return `${jumlahDari('csv')} dari CSV · ${jumlahDari('xlsm')} dari .xlsm`;
}

function kerangka(lebar: string): HTMLElement {
    const node = el('div', 'sidik-kerangka');
    node.style.width = lebar;
    return node;
}

/** Beranda of the old Flutter Studio: a greeting and one card per module the account may see. */
export function createBeranda(opsi: IBerandaOpsi): IHalaman {
    const akar = el('div', 'sidik-beranda');
    const sapa = el('p', 'sidik-teks2');
    const kartuWorkbook = el('section', 'sidik-kartu');
    const kosong = el('div', 'sidik-kosong');
    kosong.append(
        icon(IKON.beranda, 36),
        el('p', 'sidik-judul-besar', TEKS_BERANDA_KOSONG),
        el('p', 'sidik-kecil', CATATAN_BERANDA_KOSONG)
    );
    akar.append(sapa, kartuWorkbook, kosong);

    const bagianWorkbook = cariBagian('workbookAlat');

    return {
        el: akar,
        perbarui(state: StateMasuk) {
            sapa.textContent = `Masuk sebagai ${state.pengguna.nama} · ${labelPeran(state.izin.role)}`;

            const tampil = bolehBagian(bagianWorkbook, state.izin.boleh);
            kartuWorkbook.hidden = !tampil;
            kosong.hidden = tampil;
            if (!tampil) {
                return;
            }

            const kepala = el('div', 'sidik-kartu-kepala');
            const buka = button('Buka', 'sidik-tombol-teks');
            buka.addEventListener('click', opsi.onBuka);
            kepala.append(icon(IKON.grid, 18), el('span', 'sidik-judul-kecil', 'Workbook Alat'), buka);

            const isi = el('div', 'sidik-kartu-isi');
            const gagal = state.galat !== undefined && !state.memuat && state.daftar.length === 0;
            if (gagal) {
                isi.append(el('p', 'sidik-teks2', 'Ringkasan gagal dimuat.'));
                const ulang = button('Coba lagi', 'sidik-tombol-garis sidik-kecil-tombol');
                ulang.addEventListener('click', opsi.onCobaLagi);
                isi.append(ulang);
            } else if (state.memuat && state.daftar.length === 0) {
                isi.append(kerangka('52%'), kerangka('36%'));
            } else {
                const ringkas = ringkasanBeranda(state.daftar);
                isi.append(
                    el('div', undefined, barisJumlah(ringkas.jumlah, ringkas.belumDipetakan)),
                    el('div', 'sidik-teks2 sidik-kecil', barisSumber(ringkas.perSumber))
                );
            }
            kartuWorkbook.replaceChildren(kepala, isi);
        },
    };
}
