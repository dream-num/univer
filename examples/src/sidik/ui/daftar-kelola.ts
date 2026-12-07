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

import type { IHalamanServer } from '../api/tipe';
import type { IHalaman, StateMasuk } from './tipe';
import { bolehKelolaAkun, pesanGalatAkun, ringkasHalamanAkun, TEKS_AKUN_TERTUTUP, teksCariKosong } from '../akun-logika';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';

export interface IKolomKelola<T> {
    judul: string;
    /** The cell: text, or a node such as a badge. Text from the server is set as text, never as HTML. */
    sel: (butir: T) => Node | string;
}

export interface IAksiBaris<T> {
    label: string;
    bahaya?: boolean;
    /** Whether the row offers this action. Absent: always. */
    tampil?: (butir: T) => boolean;
    /** The work of the action, including its own question and its own error text. The row buttons rest while it runs. */
    jalankan: (butir: T) => Promise<void> | void;
}

export interface IPenyaring {
    label: string;
    semua: string;
    pilihan: ReadonlyArray<{ nilai: string; label: string }>;
}

export interface IKueriKelola {
    cari: string;
    saring: string;
    halaman: number;
}

export interface ISpandukAksi {
    label: string;
    jalankan: () => void;
}

export type JenisSpanduk = 'galat' | 'ok';

export interface IOpsiDaftarKelola<T> {
    judul: string;
    pengantar: string;
    /** "pengguna", "akun", "pelanggan": the word after a count. */
    satuan: string;
    kolom: ReadonlyArray<IKolomKelola<T>>;
    aksi: ReadonlyArray<IAksiBaris<T>>;
    /** Name of a row, for the accessible name of its buttons. */
    nama: (butir: T) => string;
    kunci: (butir: T) => number;
    ambil: (kueri: IKueriKelola) => Promise<IHalamanServer<T>>;
    /** The placeholder of the search field. Absent: no search field. */
    labelCari?: string;
    penyaring?: IPenyaring;
    tombolUtama?: { label: string; jalankan: () => void };
    teksKosong: string;
    teksGagal: string;
    /** 401 and 426 move the whole Studio to the sign in or the update screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** The user pressed "Muat ulang" (a screen may read a count that sits outside the list). */
    onMuatUlang?: () => void;
}

export interface IDaftarKelola<T> extends IHalaman {
    /** The screen was opened: read the list from the server. */
    aktif: () => void;
    /** Reads the current page again. */
    muat: () => Promise<void>;
    /** The element that holds the dialogs of this screen. */
    readonly induk: HTMLElement;
    /** One banner above the table. `undefined` clears it. */
    setSpanduk: (teks: string | undefined, jenis?: JenisSpanduk, aksi?: ISpandukAksi) => void;
}

export const JEDA_CARI_KELOLA_MS = 300;
const TEKS_MEMUAT = 'Memuat dari server...';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada' | 'tertutup';

/**
 * The shared body of the three account screens: a header with search, filter and one main button, a banner, a table
 * with row actions, a page switch, and the states (loading, empty, failed, closed). It holds no rule of any screen;
 * each screen says what to read and what its buttons do. Only a Super Admin opens it, and the server checks the
 * role again on every call.
 */
export function createDaftarKelola<T>(opsi: IOpsiDaftarKelola<T>): IDaftarKelola<T> {
    const akar = el('div', 'sidik-kelola');

    const kepala = el('div', 'sidik-kelola-kepala');
    const judul = el('div', 'sidik-judul-kecil', opsi.judul);
    const wadahPenyaring = el('span');
    let pilihSaring: HTMLSelectElement | undefined;
    if (opsi.penyaring !== undefined) {
        const label = el('label', 'sidik-kelola-saring sidik-kecil sidik-teks2', `${opsi.penyaring.label} `);
        pilihSaring = el('select');
        const semua = el('option', undefined, opsi.penyaring.semua);
        semua.value = '';
        pilihSaring.append(semua, ...opsi.penyaring.pilihan.map((p) => {
            const o = el('option', undefined, p.label);
            o.value = p.nilai;
            return o;
        }));
        label.append(pilihSaring);
        wadahPenyaring.append(label);
    }
    let inputCari: HTMLInputElement | undefined;
    const wadahCari = el('div', 'sidik-cari');
    if (opsi.labelCari !== undefined) {
        inputCari = el('input');
        inputCari.type = 'search';
        inputCari.placeholder = opsi.labelCari;
        inputCari.setAttribute('aria-label', opsi.labelCari);
        inputCari.autocomplete = 'off';
        wadahCari.append(icon(IKON.cari, 18), inputCari);
    } else {
        wadahCari.hidden = true;
    }
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const utama = opsi.tombolUtama === undefined ? undefined : button(opsi.tombolUtama.label, 'sidik-tombol sidik-kecil-tombol');
    kepala.append(judul, wadahPenyaring, wadahCari, status, muatUlang);
    if (utama !== undefined) {
        kepala.append(utama);
    }

    const pengantar = el('p', 'sidik-pengantar', opsi.pengantar);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    const tombolSpanduk = button('', 'sidik-tombol-garis sidik-kecil-tombol');
    tombolSpanduk.hidden = true;
    spanduk.append(ikonSpanduk, teksSpanduk, tombolSpanduk);

    const badan = el('div', 'sidik-kelola-badan');
    const halamanBar = el('div', 'sidik-alat-halaman');
    const sebelum = button('Sebelumnya', 'sidik-tombol-garis sidik-kecil-tombol');
    const ringkasan = el('span', 'sidik-kecil sidik-teks2');
    ringkasan.setAttribute('aria-live', 'polite');
    const berikut = button('Berikutnya', 'sidik-tombol-garis sidik-kecil-tombol');
    halamanBar.append(sebelum, ringkasan, berikut);

    akar.append(kepala, pengantar, spanduk, badan, halamanBar);

    let state: StateMasuk | undefined;
    let tahap: Tahap = 'kosong';
    let halaman = 1;
    let cari = '';
    let saring = '';
    let data: IHalamanServer<T> | undefined;
    let sibuk = false;
    let aksiBerjalan = false;
    let urutan = 0;
    let disposed = false;
    let teksStatus = '';
    let timerCari: ReturnType<typeof setTimeout> | undefined;
    let aksiSpanduk: ISpandukAksi | undefined;

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function setSpanduk(teks: string | undefined, jenis: JenisSpanduk = 'galat', aksi?: ISpandukAksi): void {
        aksiSpanduk = aksi;
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
        tombolSpanduk.hidden = aksi === undefined;
        tombolSpanduk.textContent = aksi?.label ?? '';
    }

    function kotakKosong(ikonSvg: string, teks: string, gagal: boolean): HTMLElement {
        const kotak = el('div', gagal ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
        kotak.append(icon(ikonSvg, 36), el('p', 'sidik-judul-besar', teks));
        return kotak;
    }

    function gambarTabel(halamanData: IHalamanServer<T>): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const kepalaTabel = el('thead');
        const barisKepala = el('tr');
        for (const k of opsi.kolom) {
            const th = el('th', undefined, k.judul);
            th.scope = 'col';
            barisKepala.append(th);
        }
        if (opsi.aksi.length > 0) {
            const th = el('th', 'sidik-tabel-aksi', 'Aksi');
            th.scope = 'col';
            barisKepala.append(th);
        }
        kepalaTabel.append(barisKepala);
        const isi = el('tbody');
        for (const butir of halamanData.data) {
            const baris = el('tr');
            for (const k of opsi.kolom) {
                const td = el('td');
                const nilai = k.sel(butir);
                td.append(typeof nilai === 'string' ? document.createTextNode(nilai) : nilai);
                baris.append(td);
            }
            if (opsi.aksi.length > 0) {
                const td = el('td', 'sidik-tabel-aksi');
                const tombolTombol = el('div', 'sidik-tabel-aksi-isi');
                for (const a of opsi.aksi) {
                    if (a.tampil !== undefined && !a.tampil(butir)) {
                        continue;
                    }
                    const tombol = button(a.label, a.bahaya === true ? 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya' : 'sidik-tombol-garis sidik-kecil-tombol');
                    tombol.setAttribute('aria-label', `${a.label} ${opsi.nama(butir)}`);
                    tombol.disabled = aksiBerjalan || sibuk;
                    tombol.addEventListener('click', () => void jalankanAksi(a, butir));
                    tombolTombol.append(tombol);
                }
                td.append(tombolTombol);
                baris.append(td);
            }
            isi.append(baris);
        }
        tabel.append(kepalaTabel, isi);
        bungkus.append(tabel);
        return bungkus;
    }

    function gambar(): void {
        const izin = boleh();
        pengantar.hidden = !izin;
        wadahPenyaring.hidden = !izin;
        wadahCari.hidden = !izin || opsi.labelCari === undefined;
        muatUlang.hidden = !izin;
        if (utama !== undefined) {
            utama.hidden = !izin;
            utama.disabled = !izin || sibuk || aksiBerjalan;
        }
        muatUlang.disabled = !izin || sibuk;
        halamanBar.hidden = !izin || tahap !== 'ada' || data === undefined || data.data.length === 0;
        sebelum.disabled = sibuk || aksiBerjalan || halaman <= 1;
        berikut.disabled = sibuk || aksiBerjalan || data?.adaBerikut !== true;
        ringkasan.textContent = data === undefined ? '' : ringkasHalamanAkun(data, opsi.satuan);
        status.textContent = teksStatus;
        status.title = teksStatus;

        if (tahap === 'tertutup' || !izin) {
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_AKUN_TERTUTUP, false));
        } else if (tahap === 'gagal') {
            const kotak = kotakKosong(IKON.awanMati, opsi.teksGagal, true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void muat());
            kotak.append(ulang);
            badan.replaceChildren(kotak);
        } else if (tahap === 'memuat' && data === undefined) {
            const kartu = el('section', 'sidik-kartu');
            for (let i = 0; i < 4; i += 1) {
                const satu = el('div', 'sidik-baris');
                const garis = el('div', 'sidik-kerangka');
                garis.style.width = '45%';
                satu.append(garis);
                kartu.append(satu);
            }
            badan.replaceChildren(kartu);
        } else if (data !== undefined && data.data.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.tabel, cari === '' ? opsi.teksKosong : teksCariKosong(cari), false));
        } else if (data !== undefined) {
            badan.replaceChildren(gambarTabel(data));
        }
    }

    async function jalankanAksi(a: IAksiBaris<T>, butir: T): Promise<void> {
        if (aksiBerjalan || sibuk || disposed) {
            return;
        }
        aksiBerjalan = true;
        gambar();
        try {
            await a.jalankan(butir);
        } catch (error) {
            if (!disposed && !opsi.tanganiKedaluwarsa(error)) {
                setSpanduk(pesanGalatAkun(error));
            }
        }
        aksiBerjalan = false;
        if (!disposed) {
            gambar();
        }
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        if (!boleh()) {
            tahap = 'tertutup';
            teksStatus = '';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        if (data === undefined) {
            tahap = 'memuat';
        }
        teksStatus = TEKS_MEMUAT;
        gambar();
        try {
            let baru = await opsi.ambil({ cari, saring, halaman });
            if (saya !== urutan || disposed) {
                return;
            }
            if (baru.data.length === 0 && baru.halaman > 1) {
                // The last row of the last page is gone: step back to the last page that has rows.
                halaman = Math.max(1, baru.terakhir ?? baru.halaman - 1);
                baru = await opsi.ambil({ cari, saring, halaman });
                if (saya !== urutan || disposed) {
                    return;
                }
            }
            halaman = baru.halaman;
            data = baru;
            tahap = 'ada';
            teksStatus = '';
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            if (opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`${opsi.teksGagal} ${pesanGalatAkun(error)}`);
            teksStatus = '';
            tahap = data === undefined ? 'gagal' : 'ada';
        }
        sibuk = false;
        gambar();
    }

    function ubahKueri(): void {
        halaman = 1;
        void muat();
    }

    inputCari?.addEventListener('input', () => {
        if (timerCari !== undefined) {
            clearTimeout(timerCari);
        }
        timerCari = setTimeout(() => {
            timerCari = undefined;
            const baru = inputCari?.value.trim() ?? '';
            if (baru !== cari) {
                cari = baru;
                ubahKueri();
            }
        }, JEDA_CARI_KELOLA_MS);
    });
    pilihSaring?.addEventListener('change', () => {
        saring = pilihSaring?.value ?? '';
        ubahKueri();
    });
    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        void muat();
        opsi.onMuatUlang?.();
    });
    utama?.addEventListener('click', () => opsi.tombolUtama?.jalankan());
    sebelum.addEventListener('click', () => {
        halaman = Math.max(1, halaman - 1);
        void muat();
    });
    berikut.addEventListener('click', () => {
        halaman += 1;
        void muat();
    });
    tombolSpanduk.addEventListener('click', () => aksiSpanduk?.jalankan());
    gambar();

    return {
        el: akar,
        induk: akar,
        setSpanduk,
        muat,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                data = undefined;
            }
            gambar();
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            urutan += 1;
            if (timerCari !== undefined) {
                clearTimeout(timerCari);
                timerCari = undefined;
            }
        },
    };
}
