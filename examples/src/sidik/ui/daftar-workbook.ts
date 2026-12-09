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

import type { IWorkbookRingkas } from '../api/tipe';
import type { IBarisWorkbook } from '../workbook-daftar';
import type { IHalaman, StateMasuk } from './tipe';
import { badge, button, el, formatTanggal, icon } from '../dom';
import {
    adalahRiwayat,
    kelompokkanWorkbook,
    labelImpor,
    labelStatus,
    labelSumber,
} from '../workbook-daftar';
import { IKON } from './ikon';

export interface IDaftarWorkbookOpsi {
    /** Called 300 ms after the user stops typing in the search field. */
    onCari: (cari: string) => void;
    /** Opens one master in the sheet. */
    onBuka: (id: number) => void;
    /** Opens the history of one master. */
    onRiwayat: (workbook: IWorkbookRingkas) => void;
    onCobaLagi: () => void;
}

export const JEDA_CARI_MS = 300;
export const PENGANTAR_DAFTAR = 'Master Excel persis seperti tersimpan. Ubah angka standar dan koreksi di Standar & acuan per alat, metode hitung di Lembar Hitung; ganti master lewat Impor.';
export const TEKS_BELUM_DIPETAKAN = 'Belum dipetakan';
export const CATATAN_BELUM_DIPETAKAN = 'Belum punya profil kalibrasi — menunggu keputusan peta workbook.';
export const TEKS_DAFTAR_KOSONG = 'Belum ada workbook yang diimpor.';
export const CATATAN_DAFTAR_KOSONG = 'Workbook diimpor di server lewat perintah studio:impor-workbook.';
export const CATATAN_SUMBER_LAIN = 'Ekspor dari workbook alat yang sama. Excel aslinya ditampilkan di atas.';
export const TEKS_DAFTAR_GAGAL = 'Workbook gagal dimuat.';

export function teksTidakCocok(cari: string): string {
    return `Tidak ada workbook yang cocok dengan “${cari}”.`;
}

function kerangkaBaris(): HTMLElement {
    const baris = el('div', 'sidik-baris');
    const teks = el('div', 'sidik-baris-teks');
    const nama = el('div', 'sidik-kerangka');
    nama.style.width = '42%';
    const sub = el('div', 'sidik-kerangka');
    sub.style.width = '24%';
    sub.style.marginTop = '8px';
    teks.append(nama, sub);
    baris.append(teks);
    return baris;
}

function kosongPesan(ikon: string, judul: string, catatan?: string, galat = false): HTMLElement {
    const kotak = el('div', galat ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
    kotak.append(icon(ikon, 36), el('p', 'sidik-judul-besar', judul));
    if (catatan !== undefined) {
        kotak.append(el('p', 'sidik-kecil', catatan));
    }
    return kotak;
}

/** The grouped list of masters, with a search field. Rows open a master; the buttons under a row open its history or other sources. */
export function createDaftarWorkbook(opsi: IDaftarWorkbookOpsi): IHalaman {
    const akar = el('div');

    const kepala = el('div', 'sidik-daftar-kepala');
    const cari = el('div', 'sidik-cari');
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'Cari nama workbook atau kode profil';
    input.setAttribute('aria-label', 'Cari nama workbook atau kode profil');
    input.autocomplete = 'off';
    input.spellcheck = false;
    cari.append(icon(IKON.cari, 18), input);
    kepala.append(el('p', 'sidik-pengantar', PENGANTAR_DAFTAR), cari);

    const spanduk = el('div', 'sidik-spanduk-galat');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const badan = el('div', 'sidik-kelompok');
    akar.append(kepala, spanduk, badan);

    const terbuka = new Set<number>();
    let state: StateMasuk | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    input.addEventListener('input', () => {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
        timer = setTimeout(() => {
            timer = undefined;
            opsi.onCari(input.value.trim());
        }, JEDA_CARI_MS);
    });

    function baris(workbook: IWorkbookRingkas, turunan: boolean): HTMLButtonElement {
        const node = el('button', turunan ? 'sidik-baris sidik-baris-turunan' : 'sidik-baris');
        node.type = 'button';
        const sedangMembuka = state?.membukaId !== undefined;
        node.disabled = sedangMembuka;
        node.addEventListener('click', () => opsi.onBuka(workbook.id));

        const teks = el('div', 'sidik-baris-teks');
        const sub = el('div', 'sidik-baris-sub');
        const kode = el(
            'span',
            'sidik-mono',
            workbook.kode_profil !== null && workbook.kode_profil !== '' ? workbook.kode_profil : TEKS_BELUM_DIPETAKAN
        );
        sub.append(kode);
        const impor = labelImpor(workbook);
        if (impor !== null) {
            sub.append(' · ', el('span', 'sidik-mono', impor));
        }
        teks.append(el('div', 'sidik-baris-nama', workbook.nama), sub);

        const tanggal = formatTanggal(workbook.diimpor_pada);
        node.append(
            icon(IKON.grid, 20),
            teks,
            badge(labelSumber(workbook), workbook.sumber === 'xlsm' ? 'aksen' : 'info'),
            badge(labelStatus(workbook), adalahRiwayat(workbook) ? 'awas' : 'lulus'),
            el('span', 'sidik-baris-lembar', `${workbook.jumlah_lembar} lembar`),
            el('span', 'sidik-baris-tanggal', tanggal === null ? '' : `Diimpor ${tanggal}`)
        );

        if (state?.membukaId === workbook.id) {
            const putar = el('span', 'sidik-putar');
            putar.setAttribute('role', 'status');
            putar.setAttribute('aria-label', 'Membuka');
            node.append(putar);
        } else {
            node.append(icon(IKON.panahKanan, 18));
        }
        return node;
    }

    function subAksi(item: IBarisWorkbook, gambarUlang: () => void): HTMLElement | null {
        const { utama, lain } = item;
        const adaRiwayat = !adalahRiwayat(utama) && utama.jumlah_riwayat > 0;
        if (!adaRiwayat && lain.length === 0) {
            return null;
        }
        const aksi = el('div', 'sidik-sub-aksi');
        if (adaRiwayat) {
            const riwayat = button(`Riwayat (${utama.jumlah_riwayat})`, 'sidik-tombol-teks sidik-kecil-tombol');
            riwayat.addEventListener('click', () => opsi.onRiwayat(utama));
            aksi.append(riwayat);
        }
        if (lain.length > 0) {
            const buka = terbuka.has(utama.id);
            const sumber = button(`Sumber lain (${lain.length})`, 'sidik-tombol-teks sidik-kecil-tombol');
            sumber.setAttribute('aria-expanded', String(buka));
            sumber.addEventListener('click', () => {
                if (terbuka.has(utama.id)) {
                    terbuka.delete(utama.id);
                } else {
                    terbuka.add(utama.id);
                }
                gambarUlang();
            });
            aksi.append(sumber);
        }
        return aksi;
    }

    function gambar(): void {
        if (state === undefined) {
            return;
        }
        const sekarang = state;
        const gagal = sekarang.galat !== undefined && !sekarang.memuat && sekarang.daftar.length === 0
            && sekarang.membukaId === undefined;

        // A failure to open one master is a banner over the list. A failure to load the list replaces it.
        spanduk.hidden = sekarang.galat === undefined || gagal;
        teksSpanduk.textContent = sekarang.galat ?? '';

        if (gagal) {
            const kotak = kosongPesan(IKON.awanMati, TEKS_DAFTAR_GAGAL, sekarang.galat, true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', opsi.onCobaLagi);
            kotak.append(ulang);
            badan.replaceChildren(kotak);
            return;
        }

        if (sekarang.memuat && sekarang.daftar.length === 0) {
            const kartu = el('section', 'sidik-kartu');
            kartu.append(kerangkaBaris(), kerangkaBaris(), kerangkaBaris());
            badan.replaceChildren(kartu);
            return;
        }

        if (sekarang.daftar.length === 0) {
            badan.replaceChildren(
                sekarang.cari === ''
                    ? kosongPesan(IKON.tabel, TEKS_DAFTAR_KOSONG, CATATAN_DAFTAR_KOSONG)
                    : kosongPesan(IKON.cari, teksTidakCocok(sekarang.cari))
            );
            return;
        }

        const kartuKartu: HTMLElement[] = [];
        for (const kelompok of kelompokkanWorkbook(sekarang.daftar)) {
            const kartu = el('section', 'sidik-kartu');
            const judul = el('div', 'sidik-judul-kecil', kelompok.judul ?? TEKS_BELUM_DIPETAKAN);
            if (kelompok.judul === null) {
                judul.append(el('span', 'sidik-catatan-kelompok', CATATAN_BELUM_DIPETAKAN));
            }
            const jumlah = kelompok.baris.reduce((n, b) => n + 1 + b.lain.length, 0);
            const kepalaKelompok = el('div', 'sidik-kartu-kepala-kelompok');
            kepalaKelompok.append(judul, el('span', 'sidik-mono sidik-redup sidik-kecil', String(jumlah)));

            const isi = el('div', 'sidik-kelompok-isi');
            for (const item of kelompok.baris) {
                isi.append(baris(item.utama, false));
                const aksi = subAksi(item, gambar);
                if (aksi !== null) {
                    isi.append(aksi);
                }
                if (item.lain.length > 0 && terbuka.has(item.utama.id)) {
                    for (const lain of item.lain) {
                        isi.append(baris(lain, true));
                    }
                    isi.append(el('div', 'sidik-catatan-turunan', CATATAN_SUMBER_LAIN));
                }
            }
            kartu.append(kepalaKelompok, isi);
            kartuKartu.push(kartu);
        }
        badan.replaceChildren(...kartuKartu);
    }

    return {
        el: akar,
        perbarui(berikut) {
            state = berikut;
            // Keep what the user is typing. Reset the field only when it is not focused (for example on re-entry).
            if (document.activeElement !== input) {
                input.value = berikut.cari;
            }
            gambar();
        },
        dispose() {
            if (timer !== undefined) {
                clearTimeout(timer);
                timer = undefined;
            }
        },
    };
}
