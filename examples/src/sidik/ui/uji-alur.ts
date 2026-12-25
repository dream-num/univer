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
import type { IBarisUjiAlur, IRingkasanUjiAlur } from '../api/tipe';
import type { IHalaman, StateMasuk } from './tipe';
import { badge, button, el, icon } from '../dom';
import {
    bolehUjiAlur,
    gabungLaporan,
    hitungRingkasan,
    jalankanAntreanUji,
    jedaPollUji,
    jelaskanGalatUji,
    keteranganBaris,
    labelStatusUji,
    statusBaris,
    TEKS_UJI_AKUN_KEDUA,
    TEKS_UJI_PENGANTAR,
    TEKS_UJI_TERTUTUP,
    teksBersih,
    teksRingkasan,
} from '../uji-alur-logika';
import { createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface IUjiAlurOpsi {
    client: Pick<IStudioClient, 'laporanUjiAlur' | 'jalankanUjiAlur' | 'bersihkanUjiAlur' | 'unduhSertifikat'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IUjiAlur extends IHalaman {
    /** The screen was opened: read the last result from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_UJI = 'Uji alur';
const TEKS_MEMUAT = 'Memuat dari server...';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada' | 'tertutup';

/** The "Uji alur" screen: a table of profiles with a status each, "Jalankan semua", "Jalankan" per row and "Bersihkan data uji". */
export function createUjiAlur(opsi: IUjiAlurOpsi): IUjiAlur {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-uji-alur');

    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const bersih = button('Bersihkan data uji', 'sidik-tombol-garis sidik-kecil-tombol');
    const semua = button('Jalankan semua', 'sidik-tombol sidik-kecil-tombol');
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_UJI), status, muatUlang, bersih, semua);

    const pengantar = el('p', 'sidik-pengantar', TEKS_UJI_PENGANTAR);
    const ringkas = el('p', 'sidik-kecil sidik-teks2');
    ringkas.setAttribute('aria-live', 'polite');

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(ikonSpanduk, teksSpanduk);

    const badan = el('div', 'sidik-kelola-badan');
    akar.append(kepala, pengantar, ringkas, spanduk, badan);

    let state: StateMasuk | undefined;
    let tahap: Tahap = 'kosong';
    let baris: IBarisUjiAlur[] = [];
    let ringkasan: IRingkasanUjiAlur | undefined;
    /** Profile codes this screen is running or has queued. */
    const antri = new Set<string>();
    let berjalan = false;
    let sibuk = false;
    let urutan = 0;
    let disposed = false;
    let batal = false;
    let timerPoll: ReturnType<typeof setTimeout> | undefined;
    let percobaanPoll = 0;
    let akunKedua = false;

    function boleh(): boolean {
        return bolehUjiAlur(state?.izin?.role);
    }

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat'): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
    }

    function kotakKosong(ikonSvg: string, teks: string, gagal: boolean): HTMLElement {
        const kotak = el('div', gagal ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
        kotak.append(icon(ikonSvg, 36), el('p', 'sidik-judul-besar', teks));
        return kotak;
    }

    async function unduhPdf(b: IBarisUjiAlur, tombol: HTMLButtonElement): Promise<void> {
        if (b.sertifikat_id === null) {
            return;
        }
        tombol.disabled = true;
        try {
            const blob = await opsi.client.unduhSertifikat(b.sertifikat_id);
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `UJI-${b.profil}-001.pdf`.replace(/[^\w.-]+/g, '_');
            a.hidden = true;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10_000);
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                setSpanduk(`PDF ${b.nama} gagal di-download. ${jelaskanGalatUji(error).pesan}`);
            }
        } finally {
            tombol.disabled = false;
        }
    }

    function gambarTabel(): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const barisKepala = el('tr');
        for (const judul of ['Profil', 'Status', 'Keterangan', '']) {
            const th = el('th', undefined, judul);
            th.scope = 'col';
            barisKepala.append(th);
        }
        const kepalaTabel = el('thead');
        kepalaTabel.append(barisKepala);
        const isi = el('tbody');
        for (const b of baris) {
            const st = statusBaris(b, antri.has(b.profil));
            const lb = labelStatusUji(st);
            const tr = el('tr');
            tr.dataset.profil = b.profil;
            tr.dataset.status = st;
            const nama = el('td');
            nama.append(el('strong', undefined, b.nama), el('div', 'sidik-kecil sidik-teks2', b.profil));
            const sel = el('td');
            sel.append(badge(lb.label, lb.nada));
            const ket = el('td', 'sidik-kecil', keteranganBaris(b, st));
            const aksi = el('td', 'sidik-tabel-aksi');
            const isiAksi = el('div', 'sidik-tabel-aksi-isi');
            const jalan = button('Jalankan', 'sidik-tombol-garis sidik-kecil-tombol');
            jalan.disabled = berjalan || sibuk;
            jalan.setAttribute('aria-label', `Jalankan ${b.nama}`);
            jalan.addEventListener('click', () => void jalankan(b.profil));
            isiAksi.append(jalan);
            if (b.sertifikat_id !== null && b.hasil === 'ok') {
                const pdf = button('PDF', 'sidik-tombol-garis sidik-kecil-tombol');
                pdf.setAttribute('aria-label', `Download PDF ${b.nama}`);
                pdf.addEventListener('click', () => void unduhPdf(b, pdf));
                isiAksi.append(pdf);
            }
            aksi.append(isiAksi);
            tr.append(nama, sel, ket, aksi);
            isi.append(tr);
        }
        tabel.append(kepalaTabel, isi);
        bungkus.append(tabel);
        return bungkus;
    }

    function gambar(): void {
        const izin = boleh();
        const ada = tahap === 'ada' && baris.length > 0;
        pengantar.hidden = !izin;
        muatUlang.hidden = !izin;
        muatUlang.disabled = sibuk || berjalan;
        semua.hidden = !izin;
        semua.disabled = !ada || sibuk || berjalan;
        bersih.hidden = !izin;
        bersih.disabled = sibuk || berjalan;
        ringkas.hidden = !ada;
        ringkas.textContent = ada ? [teksRingkasan(ringkasan ?? hitungRingkasan(baris)), akunKedua ? TEKS_UJI_AKUN_KEDUA : ''].join(' ').trim() : '';
        status.textContent = berjalan ? 'Berjalan...' : sibuk ? TEKS_MEMUAT : '';

        if (tahap === 'tertutup' || !izin) {
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_UJI_TERTUTUP, false));
        } else if (tahap === 'gagal') {
            const kotak = kotakKosong(IKON.awanMati, 'Uji alur gagal dimuat.', true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void muat());
            kotak.append(ulang);
            badan.replaceChildren(kotak);
        } else if (tahap === 'memuat' && baris.length === 0) {
            const kartu = el('section', 'sidik-kartu');
            for (let i = 0; i < 3; i += 1) {
                const satu = el('div', 'sidik-baris');
                const garis = el('div', 'sidik-kerangka');
                garis.style.width = '45%';
                satu.append(garis);
                kartu.append(satu);
            }
            badan.replaceChildren(kartu);
        } else if (baris.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.sah, 'Server tidak punya profil alat untuk diuji.', false));
        } else {
            badan.replaceChildren(gambarTabel());
        }
    }

    // ---- poll: reads the status while a run goes, slower each time, paused while the tab is hidden ----

    function hentikanPoll(): void {
        if (timerPoll !== undefined) {
            clearTimeout(timerPoll);
            timerPoll = undefined;
        }
    }

    function jadwalPoll(): void {
        hentikanPoll();
        if (!berjalan || disposed) {
            return;
        }
        if (typeof document !== 'undefined' && document.hidden) {
            // Nothing is read while hidden; the visibility listener starts it again.
            return;
        }
        timerPoll = setTimeout(() => void bacaStatus(), jedaPollUji(percobaanPoll));
        percobaanPoll += 1;
    }

    async function bacaStatus(): Promise<void> {
        timerPoll = undefined;
        if (!berjalan || disposed) {
            return;
        }
        try {
            const laporan = await opsi.client.laporanUjiAlur();
            if (berjalan && !disposed) {
                // A row this screen runs now keeps its place; the rest follows the server.
                baris = gabungLaporan(baris, laporan.laporan);
                ringkasan = laporan.ringkasan;
                gambar();
            }
        } catch (error) {
            opsi.tanganiKedaluwarsa(error);
        }
        jadwalPoll();
    }

    function saatTampak(): void {
        if (berjalan && !disposed && timerPoll === undefined && !document.hidden) {
            percobaanPoll = 0;
            jadwalPoll();
        }
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        if (!boleh()) {
            tahap = 'tertutup';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        if (baris.length === 0) {
            tahap = 'memuat';
        }
        gambar();
        try {
            const baru = await opsi.client.laporanUjiAlur();
            if (saya !== urutan || disposed) {
                return;
            }
            baris = baru.laporan;
            ringkasan = baru.ringkasan;
            tahap = 'ada';
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            if (opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`Uji alur gagal dimuat. ${jelaskanGalatUji(error).pesan}`);
            tahap = baris.length === 0 ? 'gagal' : 'ada';
        }
        sibuk = false;
        gambar();
    }

    /** Runs one profile, or all of them when `profil` is absent. */
    async function jalankan(profil?: string): Promise<void> {
        if (berjalan || sibuk || disposed) {
            return;
        }
        setSpanduk(undefined);
        berjalan = true;
        batal = false;
        akunKedua = false;
        percobaanPoll = 0;
        antri.clear();
        for (const b of baris) {
            if (profil === undefined ? b.hasil !== 'ok' : b.profil === profil) {
                antri.add(b.profil);
            }
        }
        gambar();
        jadwalPoll();
        const hasil = await jalankanAntreanUji({
            profil,
            jalankan: (isi) => opsi.client.jalankanUjiAlur(isi),
            padaHasil: (h) => {
                if (disposed) {
                    return;
                }
                baris = gabungLaporan(baris, h.laporan);
                ringkasan = h.ringkasan ?? undefined;
                for (const b of h.laporan) {
                    antri.delete(b.profil);
                }
                gambar();
            },
            padaMenunggu409: () => {
                if (!disposed) {
                    setSpanduk('Uji lain di lab ini masih berjalan. Menunggu...', 'ok');
                }
            },
            tidur: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
            dibatalkan: () => batal || disposed,
        }).catch((error: unknown) => {
            if (opsi.tanganiKedaluwarsa(error)) {
                return undefined;
            }
            return { akhir: 'galat' as const, pesan: jelaskanGalatUji(error).pesan, butuhAkunKedua: false, diproses: [] };
        });
        berjalan = false;
        hentikanPoll();
        antri.clear();
        if (disposed) {
            return;
        }
        if (hasil !== undefined) {
            akunKedua = hasil.butuhAkunKedua;
            if (hasil.akhir === 'galat') {
                setSpanduk(hasil.pesan);
            } else {
                setSpanduk(undefined);
            }
        }
        gambar();
        // The answers hold only what was handled; one read gives the full table and summary.
        await muat();
    }

    async function bersihkan(): Promise<void> {
        if (berjalan || sibuk || disposed) {
            return;
        }
        const ya = await dialog.tanya(akar, {
            judul: 'Bersihkan data uji?',
            teks: 'Menghapus pelanggan "DATA UJI", alat uji, sesi, dan sertifikat bernomor UJI/... beserta PDF-nya. Data lab yang asli tidak disentuh.',
            labelYa: 'Bersihkan',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya || disposed) {
            return;
        }
        setSpanduk(undefined);
        sibuk = true;
        gambar();
        try {
            const h = await opsi.client.bersihkanUjiAlur();
            if (disposed) {
                return;
            }
            setSpanduk(teksBersih(h), 'ok');
        } catch (error) {
            if (opsi.tanganiKedaluwarsa(error) || disposed) {
                return;
            }
            setSpanduk(jelaskanGalatUji(error).pesan);
        }
        sibuk = false;
        akunKedua = false;
        await muat();
    }

    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        void muat();
    });
    semua.addEventListener('click', () => void jalankan());
    bersih.addEventListener('click', () => void bersihkan());
    document.addEventListener('visibilitychange', saatTampak);
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                baris = [];
                ringkasan = undefined;
            }
            gambar();
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            batal = true;
            urutan += 1;
            hentikanPoll();
            document.removeEventListener('visibilitychange', saatTampak);
            dialog.batalkanSemua();
        },
    };
}
