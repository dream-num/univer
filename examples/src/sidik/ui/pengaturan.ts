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

import type { IKesehatanLengkap } from '../api/kesehatan';
import type { IBarisPengaturan } from '../pengaturan-logika';
import type { ModeTema } from './tema';
import type { IHalaman, StateMasuk } from './tipe';
import { barisAkun, labelPeran } from '../bagian';
import { badge, button, el, icon } from '../dom';
import { barisLayanan, barisServer, CATATAN_BELUM_ADA_API, TEKS_SERVER_TAK_TERJANGKAU } from '../pengaturan-logika';
import { IKON } from './ikon';

export interface IPengaturanOpsi {
    /** Host of the server, never a URL. */
    host: string;
    /** Version of this Studio. */
    versiKlien: string;
    /** Reads the public health route. Rejects when the server cannot be reached. */
    muatKesehatan: () => Promise<IKesehatanLengkap>;
    bacaTema: () => ModeTema;
    onTema: (mode: ModeTema) => void;
    onKeluar: () => void;
}

export interface IPengaturan extends IHalaman {
    /** The screen was opened: read the server health. */
    aktif: () => void;
}

type StatusKesehatan = { tahap: 'memuat' } | { tahap: 'gagal' } | { tahap: 'ada'; data: IKesehatanLengkap };

export const JUDUL_PENGATURAN = 'Pengaturan';

function tabelBaris(baris: readonly IBarisPengaturan[]): HTMLElement {
    const bungkus = el('div', 'sidik-tabel-bungkus');
    const tabel = el('table', 'sidik-tabel');
    const isi = el('tbody');
    for (const b of baris) {
        const tr = el('tr');
        const kepala = el('th', undefined, b.label);
        kepala.scope = 'row';
        const nilai = el('td');
        nilai.append(badge(b.nilai, b.nada));
        tr.append(kepala, nilai);
        isi.append(tr);
    }
    tabel.append(isi);
    bungkus.append(tabel);
    return bungkus;
}

function teksBaris(pasangan: ReadonlyArray<readonly [string, string]>): HTMLElement {
    const bungkus = el('div', 'sidik-tabel-bungkus');
    const tabel = el('table', 'sidik-tabel');
    const isi = el('tbody');
    for (const [label, nilai] of pasangan) {
        const tr = el('tr');
        const kepala = el('th', undefined, label);
        kepala.scope = 'row';
        tr.append(kepala, el('td', undefined, nilai));
        isi.append(tr);
    }
    tabel.append(isi);
    bungkus.append(tabel);
    return bungkus;
}

function kartu(judul: string, ikonSvg: string, ...isi: HTMLElement[]): HTMLElement {
    const k = el('section', 'sidik-kartu');
    const kepala = el('div', 'sidik-kartu-kepala');
    kepala.append(icon(ikonSvg, 18), el('span', 'sidik-judul-kecil', judul));
    k.append(kepala, ...isi);
    return k;
}

/**
 * The Pengaturan section: the signed-in account, the look, and the connection to the API read from the public
 * health route. Read only: the API gives the Studio token no route to change a setting, so nothing here writes.
 */
export function createPengaturan(opsi: IPengaturanOpsi): IPengaturan {
    const akar = el('div', 'sidik-beranda sidik-pengaturan');
    const kartuAkun = el('div');
    const kartuTampilan = el('div');
    const kartuServer = el('div');
    const kartuBatas = el('div');
    akar.append(kartuAkun, kartuTampilan, kartuServer, kartuBatas);

    let state: StateMasuk | undefined;
    let urutan = 0;
    let disposed = false;
    let kesehatan: StatusKesehatan = { tahap: 'memuat' };

    function gambarAkun(): void {
        if (state === undefined) {
            return;
        }
        const keluar = button('Keluar', 'sidik-tombol-garis sidik-kecil-tombol');
        keluar.addEventListener('click', opsi.onKeluar);
        const badan = teksBaris([
            ['Nama', state.pengguna.nama],
            ['Email', state.pengguna.email ?? '-'],
            ['ID pegawai', state.pengguna.idPegawai ?? '-'],
            ['Peran', labelPeran(state.izin.role)],
            ['Izin', `${state.izin.boleh.length} izin dari server`],
        ]);
        const aksi = el('div', 'sidik-kartu-isi');
        aksi.append(keluar);
        const baru = kartu('Akun yang masuk', IKON.orang, badan, aksi);
        baru.querySelector('.sidik-kartu-kepala')?.append(el('span', 'sidik-kecil sidik-teks2', barisAkun({ peran: state.izin.role, idPegawai: state.pengguna.idPegawai })));
        kartuAkun.replaceChildren(baru);
    }

    function gambarTampilan(): void {
        const kini = opsi.bacaTema();
        const grup = el('div', 'sidik-kartu-isi');
        for (const [mode, label] of [['terang', 'Terang'], ['gelap', 'Gelap']] as const) {
            const tombol = button(label, kini === mode ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol');
            tombol.setAttribute('aria-pressed', String(kini === mode));
            tombol.addEventListener('click', () => {
                opsi.onTema(mode);
                gambarTampilan();
            });
            grup.append(tombol);
        }
        grup.style.display = 'flex';
        grup.style.gap = '8px';
        kartuTampilan.replaceChildren(kartu('Tampilan', IKON.pengaturan, grup));
    }

    function gambarServer(): void {
        const muatUlang = button('Periksa ulang', 'sidik-tombol-garis sidik-kecil-tombol');
        muatUlang.prepend(icon(IKON.muatUlang, 16));
        muatUlang.disabled = kesehatan.tahap === 'memuat';
        muatUlang.addEventListener('click', () => void muat());
        const sambungan = teksBaris([
            ['Server', opsi.host === '' ? '-' : opsi.host],
            ['Versi Studio', opsi.versiKlien],
        ]);
        const bagian: HTMLElement[] = [sambungan];
        if (kesehatan.tahap === 'memuat') {
            bagian.push(el('p', 'sidik-kecil sidik-teks2 sidik-kartu-isi', 'Memeriksa server...'));
        } else if (kesehatan.tahap === 'gagal') {
            const kotak = el('div', 'sidik-kartu-isi');
            kotak.append(el('p', 'sidik-teks2', TEKS_SERVER_TAK_TERJANGKAU));
            bagian.push(kotak);
        } else {
            const data = kesehatan.data;
            bagian.push(tabelBaris(barisServer(data)), tabelBaris(barisLayanan(data)));
            if (data.alasan.length > 0) {
                const alasan = el('div', 'sidik-kartu-isi');
                alasan.append(el('p', 'sidik-kecil', `Alasan server: ${data.alasan.join('; ')}`));
                bagian.push(alasan);
            }
        }
        const baru = kartu('Koneksi API', IKON.server, ...bagian);
        baru.querySelector('.sidik-kartu-kepala')?.append(muatUlang);
        kartuServer.replaceChildren(baru);
    }

    function gambarBatas(): void {
        const daftar = el('div', 'sidik-kartu-isi');
        daftar.style.flexDirection = 'column';
        for (const teks of CATATAN_BELUM_ADA_API) {
            daftar.append(el('p', 'sidik-kecil sidik-teks2', teks));
        }
        kartuBatas.replaceChildren(kartu('Belum tersedia dari API', IKON.info, daftar));
    }

    async function muat(): Promise<void> {
        urutan += 1;
        const saya = urutan;
        kesehatan = { tahap: 'memuat' };
        gambarServer();
        let berikut: StatusKesehatan;
        try {
            berikut = { tahap: 'ada', data: await opsi.muatKesehatan() };
        } catch {
            berikut = { tahap: 'gagal' };
        }
        if (disposed || saya !== urutan) {
            return;
        }
        kesehatan = berikut;
        gambarServer();
    }

    gambarTampilan();
    gambarServer();
    gambarBatas();

    return {
        el: akar,
        perbarui(next) {
            state = next;
            gambarAkun();
        },
        aktif() {
            gambarTampilan();
            void muat();
        },
        dispose() {
            disposed = true;
        },
    };
}
