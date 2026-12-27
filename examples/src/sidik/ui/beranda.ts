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
import type { KunciBagian } from '../bagian';
import type { IBarisBeranda, IRingkasanBeranda, IRingkasanSertifikat, KlienRingkasan } from '../beranda-logika';
import type { IHalaman, StateMasuk } from './tipe';
import { bolehKelolaAkun } from '../akun-logika';
import { bolehBagian, cariBagian } from '../bagian';
import { bacaBeranda, bagiBatang, barisData, barisPerhatian, teksJumlah } from '../beranda-logika';
import { badge, button, el, icon } from '../dom';
import { ringkasanBeranda } from '../workbook-daftar';
import { IKON } from './ikon';

export interface IBerandaOpsi {
    /** Opens the Workbook Alat section. */
    onBuka: () => void;
    /** Loads the list again after a failure. */
    onCobaLagi: () => void;
    /** Reads the counts of the cards below. */
    client: KlienRingkasan & Pick<IStudioClient, 'parameterMetode' | 'sesi'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Opens another section from a card row. */
    onBukaBagian: (kunci: KunciBagian) => void;
}

export interface IBeranda extends IHalaman {
    /** Beranda was opened: read the counts again. */
    aktif: () => void;
}

export const TEKS_BERANDA_KOSONG = 'Belum ada ringkasan untuk akun ini.';
export const CATATAN_BERANDA_KOSONG = 'Kartu Beranda mengikuti izin akun dan modul yang sudah tersedia.';

/** "12 jenis alat · 3 versi lain" */
export function barisJumlah(jenis: number, versiLain: number): string {
    return `${jenis} jenis alat · ${versiLain} versi lain`;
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
export function createBeranda(opsi: IBerandaOpsi): IBeranda {
    const akar = el('div', 'sidik-beranda');
    const sapa = el('p', 'sidik-sapa');
    const kartuWorkbook = el('section', 'sidik-kartu');
    const kosong = el('div', 'sidik-kosong');
    kosong.append(
        icon(IKON.beranda, 36),
        el('p', 'sidik-judul-besar', TEKS_BERANDA_KOSONG),
        el('p', 'sidik-kecil', CATATAN_BERANDA_KOSONG)
    );
    const kartuPerhatian = el('section', 'sidik-kartu');
    const kartuData = el('section', 'sidik-kartu');
    const kartuSertifikat = el('section', 'sidik-kartu');
    const grid = el('div', 'sidik-beranda-grid');
    grid.append(kartuPerhatian, kartuData);
    kartuPerhatian.hidden = true;
    kartuData.hidden = true;
    kartuSertifikat.hidden = true;
    grid.hidden = true;
    akar.append(sapa, kartuSertifikat, grid, kartuWorkbook, kosong);

    let state: StateMasuk | undefined;
    let ringkasan: IRingkasanBeranda | undefined;
    let sertifikat: IRingkasanSertifikat | undefined;
    let memuatRingkasan = false;
    let perluMuat = false;
    let urutan = 0;
    let disposed = false;

    function barisTombol(b: IBarisBeranda): HTMLElement {
        const tombol = button('', 'sidik-baris');
        const teks = el('span', 'sidik-baris-teks');
        teks.append(el('span', 'sidik-baris-nama', b.label));
        tombol.append(teks, badge(teksJumlah(b.jumlah), b.jumlah === null ? 'awas' : b.perlu ? 'aksen' : 'redup'), icon(IKON.panahKanan, 16));
        tombol.setAttribute('aria-label', `${b.label}: ${teksJumlah(b.jumlah)}. Buka.`);
        tombol.addEventListener('click', () => opsi.onBukaBagian(b.bagian));
        return tombol;
    }

    /** Cards and one stacked bar: certificates done (green) against waiting. */
    function gambarKartuSertifikat(kepala: HTMLElement): void {
        const isi = el('div', 'sidik-kartu-isi');
        if (sertifikat === undefined) {
            isi.append(kerangka('52%'));
            kartuSertifikat.replaceChildren(kepala, isi);
            return;
        }
        const kotak = (judul: string, jumlah: number | null, id: string): HTMLElement => {
            const k = el('div', 'sidik-beranda-angka');
            k.dataset.id = id;
            k.append(el('div', 'sidik-judul-besar', jumlah === null ? '-' : String(jumlah)), el('div', 'sidik-kecil sidik-teks2', judul));
            return k;
        };
        const baris = el('div', 'sidik-beranda-angka-baris');
        baris.append(kotak('Sertifikat selesai', sertifikat.selesai, 'selesai'), kotak('Menunggu persetujuan', sertifikat.menunggu, 'menunggu'));
        isi.append(baris);
        const bagi = bagiBatang(sertifikat);
        if (bagi !== null) {
            const batang = el('div', 'sidik-beranda-batang');
            batang.setAttribute('role', 'img');
            batang.setAttribute('aria-label', `${bagi.selesai}% selesai, ${bagi.menunggu}% menunggu`);
            const hijau = el('span', 'sidik-beranda-batang-selesai');
            hijau.style.width = `${bagi.selesai}%`;
            const abu = el('span', 'sidik-beranda-batang-menunggu');
            abu.style.width = `${bagi.menunggu}%`;
            batang.append(hijau, abu);
            isi.append(batang);
        }
        kartuSertifikat.replaceChildren(kepala, isi);
    }

    function gambarKartuRingkasan(): void {
        const izin = state !== undefined && bolehKelolaAkun(state.izin);
        kartuPerhatian.hidden = !izin;
        kartuData.hidden = !izin;
        kartuSertifikat.hidden = !izin;
        grid.hidden = !izin;
        if (!izin) {
            return;
        }
        const kepalaKartu = (judul: string, ikonSvg: string): HTMLElement => {
            const k = el('div', 'sidik-kartu-kepala');
            k.append(icon(ikonSvg, 18), el('span', 'sidik-judul-kecil', judul));
            return k;
        };
        const kepalaPerhatian = kepalaKartu('Perlu keputusan', IKON.info);
        const muatUlang = button('Muat ulang', 'sidik-tombol-teks');
        muatUlang.disabled = memuatRingkasan;
        muatUlang.addEventListener('click', () => void muat());
        kepalaPerhatian.append(muatUlang);
        if (ringkasan === undefined) {
            const isi = el('div', 'sidik-kartu-isi');
            isi.append(kerangka('52%'), kerangka('36%'));
            kartuPerhatian.replaceChildren(kepalaPerhatian, isi);
            kartuData.replaceChildren(kepalaKartu('Data lab', IKON.dataset), (() => {
                const isi2 = el('div', 'sidik-kartu-isi');
                isi2.append(kerangka('44%'));
                return isi2;
            })());
            return;
        }
        gambarKartuSertifikat(kepalaKartu('Sertifikat', IKON.sah));
        kartuPerhatian.replaceChildren(kepalaPerhatian, ...barisPerhatian(ringkasan).map(barisTombol));
        kartuData.replaceChildren(kepalaKartu('Data lab', IKON.dataset), ...barisData(ringkasan).map(barisTombol));
    }

    async function muat(): Promise<void> {
        if (disposed || state === undefined || !bolehKelolaAkun(state.izin)) {
            return;
        }
        perluMuat = false;
        urutan += 1;
        const saya = urutan;
        memuatRingkasan = true;
        gambarKartuRingkasan();
        const { ringkasan: hasil, sertifikat: hasilSertifikat } = await bacaBeranda(opsi.client, opsi.tanganiKedaluwarsa);
        if (disposed || saya !== urutan) {
            return;
        }
        ringkasan = hasil;
        sertifikat = hasilSertifikat;
        memuatRingkasan = false;
        gambarKartuRingkasan();
    }

    const bagianWorkbook = cariBagian('workbookAlat');

    return {
        el: akar,
        aktif() {
            perluMuat = true;
            void muat();
        },
        dispose() {
            disposed = true;
        },
        perbarui(berikut: StateMasuk) {
            const baru = state === undefined;
            state = berikut;
            gambarKartuRingkasan();
            if (baru && perluMuat) {
                void muat();
            }
            sapa.textContent = `Halo, ${berikut.pengguna.nama}`;

            const tampil = bolehBagian(bagianWorkbook, berikut.izin.boleh);
            kartuWorkbook.hidden = !tampil;
            kosong.hidden = tampil || bolehKelolaAkun(berikut.izin);
            if (!tampil) {
                return;
            }

            const kepala = el('div', 'sidik-kartu-kepala');
            const buka = button('Buka', 'sidik-tombol-teks');
            buka.addEventListener('click', opsi.onBuka);
            kepala.append(icon(IKON.grid, 18), el('span', 'sidik-judul-kecil', 'Workbook alat'), buka);

            const isi = el('div', 'sidik-kartu-isi');
            const gagal = berikut.galat !== undefined && !berikut.memuat && berikut.daftar.length === 0;
            if (gagal) {
                isi.append(el('p', 'sidik-teks2', 'Ringkasan gagal dimuat.'));
                const ulang = button('Coba lagi', 'sidik-tombol-garis sidik-kecil-tombol');
                ulang.addEventListener('click', opsi.onCobaLagi);
                isi.append(ulang);
            } else if (berikut.memuat && berikut.daftar.length === 0) {
                isi.append(kerangka('52%'), kerangka('36%'));
            } else if (berikut.daftar.length === 0) {
                isi.append(el('p', 'sidik-teks2', 'Belum ada workbook alat.'));
                const ulang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
                ulang.addEventListener('click', opsi.onCobaLagi);
                isi.append(ulang);
            } else {
                const ringkas = ringkasanBeranda(berikut.daftar);
                isi.append(
                    el('div', undefined, barisJumlah(ringkas.jenis, ringkas.versiLain)),
                    el('div', 'sidik-teks2 sidik-kecil', barisSumber(ringkas.perSumber))
                );
            }
            kartuWorkbook.replaceChildren(kepala, isi);
        },
    };
}
