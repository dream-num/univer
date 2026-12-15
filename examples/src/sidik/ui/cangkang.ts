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

import type { KunciLencanaAngka } from '../akun-logika';
import type { IKesehatanServer } from '../api/kesehatan';
import type { IIzinStudio, IPenggunaStudio } from '../api/tipe';
import type { KunciBagian } from '../bagian';
import type { ModeTema } from './tema';
import { teksLencanaAngka } from '../akun-logika';
import { ringkasVersiApi } from '../api/kesehatan';
import {
    BAGIAN_STUDIO,
    barisAkun,
    bisaDibuka,
    bolehBagian,
    labelLencana,
    labelPeran,
    petunjukBelumSiap,
} from '../bagian';
import { el, icon } from '../dom';
import { IKON, IKON_BAGIAN } from './ikon';
import { buatMerek } from './merek';

export interface ICangkangOpsi {
    /** Host of the server for the status bar. Never a URL. */
    host: string;
    pengguna: IPenggunaStudio;
    izin: IIzinStudio;
    tema: ModeTema;
    /** Reads the public health route. Rejects when the server cannot be reached. */
    muatKesehatan: () => Promise<IKesehatanServer>;
    onPilih: (kunci: KunciBagian) => void;
    onKeluar: () => void;
    onTema: (mode: ModeTema) => void;
}

export interface ICangkang {
    readonly el: HTMLElement;
    /** The content area. The page and the sheet stage both live here. */
    readonly isi: HTMLElement;
    /** The scrolling page of the active section. */
    readonly halaman: HTMLElement;
    setAktif: (kunci: KunciBagian) => void;
    setJudul: (teks: string) => void;
    /** Count badge of a sidebar item. `null` (unknown, a failed read) or zero hides it. */
    setLencanaAngka: (kunci: KunciLencanaAngka, jumlah: number | null) => void;
    setTema: (mode: ModeTema) => void;
    /** Reads the server health again and redraws the status bar and the account menu. */
    periksaServer: () => Promise<void>;
    dispose: () => void;
}

type StatusServer = { tahap: 'memeriksa' } | { tahap: 'gagal' } | { tahap: 'ada'; kesehatan: IKesehatanServer };

function labelTema(mode: ModeTema): string {
    return mode === 'gelap' ? 'Tema terang' : 'Tema gelap';
}

function butir(ikon: string | null, teks: string, kelas?: string): HTMLElement {
    const node = el('span', kelas ? `sidik-status-butir ${kelas}` : 'sidik-status-butir');
    if (ikon !== null) {
        node.append(icon(ikon, 13));
    }
    node.append(el('span', undefined, teks));
    return node;
}

function pemisah(): HTMLElement {
    return el('span', 'sidik-status-pemisah');
}

/** The Studio shell of the old Flutter Studio: sidebar, 48px top bar, content and a 24px status bar. */
export function createCangkang(opsi: ICangkangOpsi): ICangkang {
    const akar = el('div', 'sidik-cangkang');
    const boleh = opsi.izin.boleh;
    let tema = opsi.tema;
    let aktif: KunciBagian = 'beranda';
    let status: StatusServer = { tahap: 'memeriksa' };
    let periksaKe = 0;
    let disposed = false;

    // ----- Sidebar -----
    const sisi = el('aside', 'sidik-sisi');
    const merek = el('div', 'sidik-sisi-merek');
    merek.append(buatMerek(32));

    const daftar = el('nav', 'sidik-sisi-daftar');
    daftar.setAttribute('aria-label', 'Bagian Studio');
    const itemPerKunci = new Map<KunciBagian, HTMLButtonElement>();
    const angkaPerKunci = new Map<KunciLencanaAngka, HTMLElement>();

    let kelompokTerakhir: string | undefined;
    for (const bagian of BAGIAN_STUDIO) {
        if (!bolehBagian(bagian, boleh, opsi.izin.role)) {
            continue;
        }
        if (bagian.kelompok !== undefined && bagian.kelompok !== kelompokTerakhir) {
            kelompokTerakhir = bagian.kelompok;
            daftar.append(el('div', 'sidik-sisi-kelompok', bagian.kelompok));
        }
        const item = el('button', 'sidik-item');
        item.type = 'button';
        item.append(icon(IKON_BAGIAN[bagian.kunci], 20), el('span', 'sidik-item-label', bagian.label));
        const lencana = labelLencana(bagian);
        if (bisaDibuka(bagian, boleh, opsi.izin.role)) {
            item.addEventListener('click', () => {
                tutupLaci();
                opsi.onPilih(bagian.kunci);
            });
        } else {
            item.setAttribute('aria-disabled', 'true');
            item.title = petunjukBelumSiap(bagian);
            if (lencana !== null) {
                item.append(el('span', 'sidik-lencana-tahap', lencana));
            }
        }
        if (bagian.kunci === 'akunMenunggu' || bagian.kunci === 'pengajuanAkun') {
            const angka = el('span', 'sidik-lencana-angka');
            angka.hidden = true;
            item.append(angka);
            angkaPerKunci.set(bagian.kunci, angka);
        }
        itemPerKunci.set(bagian.kunci, item);
        daftar.append(item);
    }

    const kaki = el('div', 'sidik-akun-kaki');
    const kakiNama = el('div', 'sidik-akun-nama', opsi.pengguna.nama);
    const kakiBaris = el('div', 'sidik-akun-baris');
    const kakiAksi = el('div', 'sidik-akun-aksi');
    const tombolTema = el('button', 'sidik-tombol-ikon');
    tombolTema.type = 'button';
    const tombolKeluar = el('button', 'sidik-tombol-ikon');
    tombolKeluar.type = 'button';
    tombolKeluar.title = 'Keluar';
    tombolKeluar.setAttribute('aria-label', 'Keluar');
    tombolKeluar.append(icon(IKON.keluar, 20));
    kakiAksi.append(tombolTema, tombolKeluar);
    kaki.append(kakiNama, kakiBaris, kakiAksi);

    sisi.append(merek, daftar, kaki);

    // ----- Main column -----
    const scrim = el('div', 'sidik-scrim');
    const utama = el('div', 'sidik-utama');

    const atas = el('header', 'sidik-atas');
    const tombolMenu = el('button', 'sidik-tombol-ikon sidik-tombol-menu');
    tombolMenu.type = 'button';
    tombolMenu.title = 'Menu';
    tombolMenu.setAttribute('aria-label', 'Menu');
    tombolMenu.append(icon(IKON.menu, 22));
    const judul = el('h2', 'sidik-atas-judul', BAGIAN_STUDIO[0].label);
    const tombolAkun = el('button', 'sidik-tombol-ikon sidik-akun-tombol');
    tombolAkun.type = 'button';
    tombolAkun.title = 'Akun';
    tombolAkun.setAttribute('aria-haspopup', 'true');
    tombolAkun.setAttribute('aria-expanded', 'false');
    tombolAkun.append(icon(IKON.orang, 18), el('span', 'sidik-akun-teks', opsi.pengguna.nama));
    atas.append(tombolMenu, judul, tombolAkun);

    const isi = el('div', 'sidik-isi');
    const halaman = el('div', 'sidik-halaman');
    isi.append(halaman);

    const bar = el('footer', 'sidik-bar-status');
    bar.setAttribute('role', 'status');

    const menu = el('div', 'sidik-menu-akun');
    menu.hidden = true;

    utama.append(atas, isi, bar, menu);
    akar.append(sisi, scrim, utama);

    // ----- Drawer and account menu -----
    function tutupLaci(): void {
        delete akar.dataset.laci;
    }

    function tutupMenu(): void {
        menu.hidden = true;
        tombolAkun.setAttribute('aria-expanded', 'false');
    }

    tombolMenu.addEventListener('click', () => {
        akar.dataset.laci = akar.dataset.laci === 'terbuka' ? '' : 'terbuka';
        if (akar.dataset.laci === '') {
            tutupLaci();
        }
    });
    scrim.addEventListener('click', tutupLaci);

    tombolAkun.addEventListener('click', (event) => {
        event.stopPropagation();
        const buka = menu.hidden;
        menu.hidden = !buka;
        tombolAkun.setAttribute('aria-expanded', String(buka));
    });
    const onKlikLuar = (event: MouseEvent) => {
        if (!menu.hidden && event.target instanceof Node && !menu.contains(event.target)) {
            tutupMenu();
        }
    };
    const onTombol = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') {
            return;
        }
        tutupMenu();
        tutupLaci();
    };
    document.addEventListener('click', onKlikLuar);
    document.addEventListener('keydown', onTombol);

    function ubahTema(): void {
        const berikut: ModeTema = tema === 'gelap' ? 'terang' : 'gelap';
        opsi.onTema(berikut);
    }
    function keluar(): void {
        tutupMenu();
        opsi.onKeluar();
    }
    tombolTema.addEventListener('click', ubahTema);
    tombolKeluar.addEventListener('click', keluar);

    // ----- Redraw of the parts that depend on the theme and on the server health -----
    function lingkungan(): string | null {
        return status.tahap === 'ada' ? status.kesehatan.lingkungan : null;
    }

    function teksKoneksi(): { teks: string; ok: 'ya' | 'tidak' | 'belum' } {
        if (status.tahap === 'memeriksa') {
            return { teks: 'Memeriksa server…', ok: 'belum' };
        }
        if (status.tahap === 'gagal') {
            return { teks: 'Tidak tersambung', ok: 'tidak' };
        }
        return status.kesehatan.status === 'ok'
            ? { teks: 'Tersambung', ok: 'ya' }
            : { teks: 'Server bermasalah', ok: 'tidak' };
    }

    function teksRealtime(): string | null {
        if (status.tahap !== 'ada') {
            return null;
        }
        const nyala = status.kesehatan.realtimeNyala;
        if (nyala === null) {
            return 'Realtime tidak diketahui';
        }
        return nyala ? 'Realtime nyala' : 'Realtime mati';
    }

    function teksApi(): string | null {
        if (status.tahap !== 'ada') {
            return null;
        }
        const versi = ringkasVersiApi(status.kesehatan.versi);
        return versi === null ? null : `API ${versi}`;
    }

    function titikKoneksi(): HTMLElement {
        const titik = el('span', 'sidik-titik');
        titik.dataset.ok = teksKoneksi().ok;
        return titik;
    }

    function gambarStatus(): void {
        const koneksi = teksKoneksi();
        const realtime = teksRealtime();
        const api = teksApi();

        bar.replaceChildren(butir(IKON.server, `Server ${opsi.host}`), pemisah());
        const sambung = el('span', 'sidik-status-butir');
        sambung.append(titikKoneksi(), el('span', undefined, koneksi.teks));
        bar.append(sambung);
        if (realtime !== null) {
            bar.append(pemisah(), butir(IKON.sinyal, realtime));
        }
        if (api !== null) {
            bar.append(pemisah(), el('span', 'sidik-status-mono', api));
        }
        bar.append(
            el('span', 'sidik-status-pengisi'),
            butir(IKON.orang, `${opsi.pengguna.nama} · ${labelPeran(opsi.izin.role)}`)
        );
    }

    function gambarMenu(): void {
        const koneksi = teksKoneksi();
        const realtime = teksRealtime();
        const api = teksApi();

        const rinci = el('div', 'sidik-menu-rinci');
        rinci.append(butir(IKON.server, `Server ${opsi.host}`));
        const sambung = el('span', 'sidik-status-butir');
        sambung.append(titikKoneksi(), el('span', undefined, koneksi.teks));
        rinci.append(sambung);
        if (realtime !== null) {
            rinci.append(butir(IKON.sinyal, realtime));
        }
        if (api !== null) {
            rinci.append(el('span', 'sidik-status-mono', api));
        }

        const aksi = el('div', 'sidik-menu-aksi');
        const temaMenu = el('button');
        temaMenu.type = 'button';
        temaMenu.append(icon(tema === 'gelap' ? IKON.matahari : IKON.bulan, 18), el('span', undefined, labelTema(tema)));
        temaMenu.addEventListener('click', () => {
            tutupMenu();
            ubahTema();
        });
        const keluarMenu = el('button');
        keluarMenu.type = 'button';
        keluarMenu.append(icon(IKON.keluar, 18), el('span', undefined, 'Keluar'));
        keluarMenu.addEventListener('click', keluar);
        aksi.append(temaMenu, keluarMenu);

        menu.replaceChildren(
            el('div', 'sidik-akun-nama', opsi.pengguna.nama),
            el(
                'div',
                'sidik-akun-baris',
                barisAkun({ peran: opsi.izin.role, idPegawai: opsi.pengguna.idPegawai, lingkungan: lingkungan() })
            ),
            rinci,
            aksi
        );
    }

    function gambarAkun(): void {
        kakiBaris.textContent = barisAkun({
            peran: opsi.izin.role,
            idPegawai: opsi.pengguna.idPegawai,
            lingkungan: lingkungan(),
        });
        tombolTema.title = labelTema(tema);
        tombolTema.setAttribute('aria-label', labelTema(tema));
        tombolTema.replaceChildren(icon(tema === 'gelap' ? IKON.matahari : IKON.bulan, 20));
    }

    function gambarSemua(): void {
        gambarAkun();
        gambarStatus();
        gambarMenu();
    }

    gambarSemua();
    setAktif(aktif);

    function setAktif(kunci: KunciBagian): void {
        aktif = kunci;
        for (const [k, item] of itemPerKunci) {
            if (k === kunci) {
                item.setAttribute('aria-current', 'page');
            } else {
                item.removeAttribute('aria-current');
            }
        }
    }

    return {
        el: akar,
        isi,
        halaman,
        setAktif,
        setJudul(teks) {
            judul.textContent = teks;
        },
        setLencanaAngka(kunci, jumlah) {
            const angka = angkaPerKunci.get(kunci);
            if (angka === undefined) {
                return;
            }
            const teks = teksLencanaAngka(jumlah);
            angka.hidden = teks === null;
            angka.textContent = teks ?? '';
            const item = itemPerKunci.get(kunci);
            const nama = BAGIAN_STUDIO.find((b) => b.kunci === kunci)?.label ?? '';
            if (teks === null) {
                item?.removeAttribute('aria-label');
            } else {
                item?.setAttribute('aria-label', `${nama}, ${teks} menunggu`);
            }
        },
        setTema(mode) {
            tema = mode;
            gambarAkun();
            gambarMenu();
        },
        async periksaServer() {
            const urutan = ++periksaKe;
            status = { tahap: 'memeriksa' };
            gambarSemua();
            let berikut: StatusServer;
            try {
                berikut = { tahap: 'ada', kesehatan: await opsi.muatKesehatan() };
            } catch {
                berikut = { tahap: 'gagal' };
            }
            if (disposed || urutan !== periksaKe) {
                return;
            }
            status = berikut;
            gambarSemua();
        },
        dispose() {
            disposed = true;
            document.removeEventListener('click', onKlikLuar);
            document.removeEventListener('keydown', onTombol);
        },
    };
}
