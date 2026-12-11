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
import type { IBarisJenis } from '../workbook-daftar';
import type { IHalaman, StateMasuk } from './tipe';
import { badge, button, el, formatTanggal, icon } from '../dom';
import { barisPerJenis, labelJenis, labelSumber } from '../workbook-daftar';
import { IKON } from './ikon';

export interface IDaftarWorkbookOpsi {
    /** Called 300 ms after the user stops typing in the search field. */
    onCari: (cari: string) => void;
    /** Opens one master in the sheet. */
    onBuka: (id: number) => void;
    /** Opens the older versions of one workbook. */
    onRiwayat: (workbook: IWorkbookRingkas) => void;
    /** Asks for a reason and makes this workbook the main one of its tool kind. */
    onJadikanUtama: (workbook: IWorkbookRingkas) => void;
    onCobaLagi: () => void;
}

export const JEDA_CARI_MS = 300;
export const PENGANTAR_DAFTAR = 'Satu jenis alat, satu workbook. Yang utama dipakai dan diubah; versi lain tetap tersimpan.';
export const TEKS_UTAMA = 'Utama';
export const TEKS_BUKA = 'Buka';
export const TEKS_JADIKAN_UTAMA = 'Jadikan utama';
export const TEKS_DAFTAR_KOSONG = 'Belum ada workbook.';
export const CATATAN_DAFTAR_KOSONG = 'Daftar ini hanya berisi master yang sudah ada di server. Menu Impor membuka berkas dari komputer ini tanpa menambahkannya ke sini; Studio hanya bisa menyimpan versi baru (Simpan versi) dari master yang sudah ada.';
export const TEKS_DAFTAR_GAGAL = 'Workbook gagal dimuat.';

export function teksTidakCocok(cari: string): string {
    return `Tidak ada workbook untuk “${cari}”.`;
}

/** "3 versi lain". */
export function teksVersiLain(jumlah: number): string {
    return `${jumlah} versi lain`;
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
    input.placeholder = 'Cari jenis alat atau nama workbook';
    input.setAttribute('aria-label', 'Cari jenis alat atau nama workbook');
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

    function teksSub(workbook: IWorkbookRingkas): string {
        const tanggal = formatTanggal(workbook.diimpor_pada);
        return [`${workbook.jumlah_lembar} lembar`, tanggal === null ? null : `diimpor ${tanggal}`].filter((x) => x !== null).join(' · ');
    }

    /** The main workbook of a kind: the whole row opens it. */
    function barisUtama(item: IBarisJenis): HTMLButtonElement {
        const workbook = item.utama;
        const node = el('button', 'sidik-baris');
        node.type = 'button';
        node.disabled = state?.membukaId !== undefined;
        node.addEventListener('click', () => opsi.onBuka(workbook.id));

        const teks = el('div', 'sidik-baris-teks');
        const sub = el('div', 'sidik-baris-sub');
        sub.append(el('span', 'sidik-mono', workbook.nama), ` · ${teksSub(workbook)}`);
        teks.append(el('div', 'sidik-baris-nama', labelJenis(item.jenis)), sub);

        node.append(icon(IKON.grid, 20), teks, badge(TEKS_UTAMA, 'lulus'), badge(labelSumber(workbook), workbook.sumber === 'xlsm' ? 'aksen' : 'info'));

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

    /** Another workbook of the same kind: open it, or make it the main one. */
    function barisLain(workbook: IWorkbookRingkas): HTMLElement {
        const node = el('div', 'sidik-baris sidik-baris-turunan');
        const teks = el('div', 'sidik-baris-teks');
        teks.append(el('div', 'sidik-baris-nama', workbook.nama), el('div', 'sidik-baris-sub', teksSub(workbook)));
        const sibuk = state?.membukaId !== undefined;

        const buka = button(TEKS_BUKA, 'sidik-tombol-teks sidik-kecil-tombol');
        buka.disabled = sibuk;
        buka.addEventListener('click', () => opsi.onBuka(workbook.id));
        const jadikan = button(TEKS_JADIKAN_UTAMA, 'sidik-tombol-garis sidik-kecil-tombol');
        jadikan.disabled = sibuk;
        jadikan.addEventListener('click', () => opsi.onJadikanUtama(workbook));

        node.append(teks, badge(labelSumber(workbook), workbook.sumber === 'xlsm' ? 'aksen' : 'info'), buka, jadikan);
        return node;
    }

    function subAksi(item: IBarisJenis, gambarUlang: () => void): HTMLElement | null {
        const { utama, lain } = item;
        const adaRiwayat = utama.jumlah_riwayat > 0;
        if (!adaRiwayat && lain.length === 0) {
            return null;
        }
        const aksi = el('div', 'sidik-sub-aksi');
        if (lain.length > 0) {
            const buka = terbuka.has(utama.id);
            const versi = button(`${buka ? '▾' : '▸'} ${teksVersiLain(lain.length)}`, 'sidik-tombol-teks sidik-kecil-tombol');
            versi.setAttribute('aria-expanded', String(buka));
            versi.addEventListener('click', () => {
                if (terbuka.has(utama.id)) {
                    terbuka.delete(utama.id);
                } else {
                    terbuka.add(utama.id);
                }
                gambarUlang();
            });
            aksi.append(versi);
        }
        if (adaRiwayat) {
            const riwayat = button(`Riwayat (${utama.jumlah_riwayat})`, 'sidik-tombol-teks sidik-kecil-tombol');
            riwayat.addEventListener('click', () => opsi.onRiwayat(utama));
            aksi.append(riwayat);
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

        const kartu = el('section', 'sidik-kartu');
        const isi = el('div', 'sidik-kelompok-isi');
        for (const item of barisPerJenis(sekarang.daftar)) {
            isi.append(barisUtama(item));
            const aksi = subAksi(item, gambar);
            if (aksi !== null) {
                isi.append(aksi);
            }
            if (item.lain.length > 0 && terbuka.has(item.utama.id)) {
                for (const lain of item.lain) {
                    isi.append(barisLain(lain));
                }
            }
        }
        kartu.append(isi);
        badan.replaceChildren(kartu);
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
