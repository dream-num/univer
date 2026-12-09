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
import type { ILaporanSimulasiAcuan, IPaketAcuan, IParameterMetode, IVersiAlurAcuan } from '../api/tipe';
import type { IButirAcuan } from '../pengesahan-logika';
import type { IHalaman, StateMasuk } from './tipe';
import { pesanGalatAkun } from '../akun-logika';
import { bolehUbahData } from '../data-grid';
import { badge, button, el, formatTanggal, icon } from '../dom';
import {
    angkaRingkasan,
    antreanAcuan,
    antreanPenetapan,
    catatanSumber,
    jumlahAntrean,
    labelButirDiakui,
    labelStatusAcuan,
    labelStatusSimulasi,
    parameterMenunggu,
    petakanBerbatas,
    sesiTerdampak,
    STATUS_ACUAN_DIAJUKAN,
    teksDampakSimulasi,
} from '../pengesahan-logika';
import { IKON } from './ikon';
import { createPanelPenetapan } from './penetapan';

export interface IPengesahanOpsi {
    client: Pick<IStudioClient, 'parameterMetode' | 'setujuiPenetapan' | 'tarikPenetapan' | 'paketAcuan' | 'alurPaketAcuan' | 'simulasiVersiAcuan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IPengesahan extends IHalaman {
    /** The screen was opened: read both queues from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_PENGESAHAN = 'Pengesahan';
export const PENGANTAR_PENGESAHAN = 'Satu antrean untuk semua yang menunggu orang kedua: penetapan metode hitung (TM) dan versi Data Acuan. Server yang memutuskan; pesan penolakannya ditampilkan apa adanya.';
export const CATATAN_ACUAN = 'Pengesahan versi Data Acuan dilakukan di aplikasi lab oleh Super Admin (orang kedua, dengan konfirmasi sandi). Akun Studio tunggal tidak bisa mengajukan, menyimulasikan, atau mengesahkannya; bagian ini hanya menampilkan antrean dan dampak simulasi.';
const TEKS_MEMUAT = 'Memuat dari server...';
const MAKS_SESI_TAMPIL = 100;

/** The "Pengesahan" screen (stage S3): waiting parameter decisions (approve, withdraw) and Data Acuan versions waiting for activation. */
export function createPengesahan(opsi: IPengesahanOpsi): IPengesahan {
    const akar = el('div', 'sidik-kelola sidik-pengesahan');

    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_PENGESAHAN), status, muatUlang);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR_PENGESAHAN);
    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const bagianPenetapan = el('section', 'sidik-pengesahan-bagian');
    const judulPenetapan = el('h3', 'sidik-judul-kecil', 'Penetapan metode hitung menunggu keputusan TM');
    const kosongPenetapan = el('p', 'sidik-kecil sidik-teks2', 'Tidak ada penetapan yang menunggu.');
    const galatPenetapan = el('p', 'sidik-isian-galat sidik-kecil');
    galatPenetapan.setAttribute('role', 'alert');
    galatPenetapan.hidden = true;
    const panel = createPanelPenetapan({
        client: opsi.client,
        tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
        muatUlang: () => muat(),
        lapor: () => undefined,
    });
    bagianPenetapan.append(judulPenetapan, galatPenetapan, kosongPenetapan, panel.el);

    const bagianAcuan = el('section', 'sidik-pengesahan-bagian');
    const judulAcuan = el('h3', 'sidik-judul-kecil', 'Data Acuan menunggu pengesahan');
    const catatanAcuan = el('p', 'sidik-kecil sidik-teks2', CATATAN_ACUAN);
    const galatAcuan = el('p', 'sidik-isian-galat sidik-kecil');
    galatAcuan.setAttribute('role', 'alert');
    galatAcuan.hidden = true;
    const badanAcuan = el('div', 'sidik-pengesahan-acuan');
    bagianAcuan.append(judulAcuan, catatanAcuan, galatAcuan, badanAcuan);

    akar.append(kepala, pengantar, spanduk, bagianPenetapan, bagianAcuan);

    let state: StateMasuk | undefined;
    let parameter: IParameterMetode[] = [];
    let paket: IPaketAcuan[] = [];
    let alur: Record<string, IVersiAlurAcuan[]> = {};
    let sudahMuat = false;
    let sibuk = false;
    let urutan = 0;
    let disposed = false;
    // Open simulation reports by version id, kept across redraws.
    const laporan = new Map<number, ILaporanSimulasiAcuan | 'memuat' | string>();
    const terbuka = new Set<number>();

    function setSpanduk(teks: string | undefined): void {
        spanduk.hidden = teks === undefined || teks === '';
        teksSpanduk.textContent = teks ?? '';
    }

    function bisaUbah(): boolean {
        return bolehUbahData(state?.izin);
    }

    function gambarPenetapan(): void {
        const menunggu = parameterMenunggu(parameter);
        kosongPenetapan.hidden = !sudahMuat || menunggu.length > 0 || galatPenetapan.hidden === false;
        panel.el.hidden = menunggu.length === 0;
        panel.isi(menunggu, bisaUbah());
    }

    function gambarSesi(versiId: number): HTMLElement {
        const kotak = el('div', 'sidik-pengesahan-sesi');
        const isi = laporan.get(versiId);
        if (isi === 'memuat' || isi === undefined) {
            kotak.append(el('p', 'sidik-kecil sidik-teks2', TEKS_MEMUAT));
            return kotak;
        }
        if (typeof isi === 'string') {
            const galat = el('p', 'sidik-isian-galat sidik-kecil', isi);
            galat.setAttribute('role', 'alert');
            kotak.append(galat);
            return kotak;
        }
        const terdampak = sesiTerdampak(isi);
        if (terdampak.length === 0) {
            kotak.append(el('p', 'sidik-kecil sidik-teks2', isi.status === 'belum_ada' ? 'Belum ada laporan simulasi.' : 'Tidak ada sesi yang berubah dalam simulasi ini.'));
            return kotak;
        }
        const tabel = el('table', 'sidik-tabel');
        const kepalaTabel = el('thead');
        const baris = el('tr');
        for (const judul of ['Sesi', 'Tanggal kalibrasi', 'Sertifikat terbit', 'Yang berubah']) {
            baris.append(el('th', undefined, judul));
        }
        kepalaTabel.append(baris);
        const badan = el('tbody');
        for (const s of terdampak.slice(0, MAKS_SESI_TAMPIL)) {
            const tr = el('tr');
            tr.dataset.sesi = String(s.sesi_id);
            const berubah: string[] = [];
            if (s.berubah) {
                berubah.push(`${s.jumlah_selisih} titik beda`);
            }
            if (s.cetak_berubah) {
                berubah.push(`${s.jumlah_cetak} baris cetak beda`);
            }
            if (s.vonis_berubah) {
                berubah.push('vonis berubah');
            }
            if (s.galat !== null) {
                berubah.push('gagal dihitung');
            }
            const terbit = el('td');
            if (s.sudah_terbit) {
                terbit.append(badge('Terbit', 'awas'), el('span', 'sidik-kecil', ` ${s.nomor_sertifikat_terbit.join(', ')}`));
            } else {
                terbit.textContent = 'Belum';
            }
            tr.append(el('td', undefined, s.nomor_sesi ?? `#${s.sesi_id}`), el('td', undefined, s.tanggal_kalibrasi ?? ''), terbit, el('td', undefined, berubah.join(', ')));
            badan.append(tr);
        }
        tabel.append(kepalaTabel, badan);
        const bungkus = el('div', 'sidik-tabel-bungkus');
        bungkus.append(tabel);
        kotak.append(bungkus);
        if (terdampak.length > MAKS_SESI_TAMPIL) {
            kotak.append(el('p', 'sidik-kecil sidik-teks2', `Menampilkan ${MAKS_SESI_TAMPIL} dari ${terdampak.length} sesi terdampak.`));
        }
        return kotak;
    }

    async function bukaSesi(versiId: number): Promise<void> {
        if (terbuka.has(versiId)) {
            terbuka.delete(versiId);
            gambarAcuan();
            return;
        }
        terbuka.add(versiId);
        if (!laporan.has(versiId) || typeof laporan.get(versiId) === 'string') {
            laporan.set(versiId, 'memuat');
            gambarAcuan();
            try {
                const hasil = await opsi.client.simulasiVersiAcuan(versiId);
                laporan.set(versiId, hasil);
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                laporan.set(versiId, `Laporan simulasi gagal dimuat. ${pesanGalatAkun(error)}`);
            }
        }
        if (!disposed) {
            gambarAcuan();
        }
    }

    function kartuAcuan(butir: IButirAcuan): HTMLElement {
        const v = butir.versi;
        const kartu = el('article', 'sidik-kartu sidik-pengesahan-versi');
        kartu.dataset.versi = String(v.id);
        const kepalaKartu = el('div', 'sidik-pengesahan-versi-kepala');
        const nama = el('div');
        nama.append(el('strong', undefined, `${butir.namaPaket} v${v.nomor}`), el('div', 'sidik-kecil sidik-teks2', butir.paket));
        kepalaKartu.append(nama, badge(labelStatusAcuan(v.status), v.status === STATUS_ACUAN_DIAJUKAN ? 'awas' : 'redup'));
        const info: string[] = [];
        if (v.diajukan_oleh !== null) {
            const tgl = formatTanggal(v.diajukan_pada);
            info.push(`Diajukan oleh akun #${v.diajukan_oleh}${tgl === null ? '' : `, ${tgl}`}`);
        } else if (v.dibuat_oleh !== null) {
            info.push(`Dibuat oleh akun #${v.dibuat_oleh}`);
        }
        if (v.alasan !== null && v.alasan !== '') {
            info.push(`Alasan: ${v.alasan}`);
        }
        const dampak = el('p', 'sidik-pengesahan-dampak', teksDampakSimulasi(v.simulasi));
        const baris = el('div', 'sidik-pengesahan-versi-baris');
        baris.append(badge(labelStatusSimulasi(v.simulasi.status), v.simulasi.status === 'terbaru' ? 'lulus' : v.simulasi.status === 'belum_ada' ? 'redup' : 'awas'));
        for (const kode of v.simulasi.wajib_diakui) {
            baris.append(badge(labelButirDiakui(kode), 'awas'));
        }
        kartu.append(kepalaKartu, el('p', 'sidik-kecil sidik-teks2', info.join(' · ')), baris, dampak);
        const peringatanSumber = catatanSumber(v.simulasi.ringkasan);
        if (peringatanSumber !== null) {
            kartu.append(el('p', 'sidik-kecil sidik-teks2', `Catatan server: ${peringatanSumber}`));
        }
        if (v.simulasi.status !== 'belum_ada') {
            const total = angkaRingkasan(v.simulasi.ringkasan, 'sesi_total');
            const buka = terbuka.has(v.id);
            const tombol = button(buka ? 'Sembunyikan sesi terdampak' : `Lihat sesi terdampak (${total} sesi disimulasikan)`, 'sidik-tombol-garis sidik-kecil-tombol');
            tombol.setAttribute('aria-expanded', String(buka));
            tombol.addEventListener('click', () => void bukaSesi(v.id));
            kartu.append(tombol);
            if (buka) {
                kartu.append(gambarSesi(v.id));
            }
        }
        return kartu;
    }

    function gambarAcuan(): void {
        const butir = antreanAcuan(paket, alur);
        if (!sudahMuat) {
            badanAcuan.replaceChildren();
            return;
        }
        if (butir.length === 0) {
            badanAcuan.replaceChildren(el('p', 'sidik-kecil sidik-teks2', galatAcuan.hidden ? 'Tidak ada versi Data Acuan yang menunggu.' : ''));
            return;
        }
        badanAcuan.replaceChildren(...butir.map(kartuAcuan));
    }

    function gambar(): void {
        muatUlang.disabled = sibuk;
        status.textContent = sibuk ? TEKS_MEMUAT : '';
        gambarPenetapan();
        gambarAcuan();
        if (sudahMuat) {
            const j = jumlahAntrean(antreanPenetapan(parameter), antreanAcuan(paket, alur));
            judulPenetapan.textContent = `Penetapan metode hitung menunggu keputusan TM (${j.penetapan})`;
            judulAcuan.textContent = `Data Acuan menunggu pengesahan (${j.acuan})`;
        }
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        setSpanduk(undefined);
        galatPenetapan.hidden = true;
        galatAcuan.hidden = true;
        gambar();

        const bacaPenetapan = async (): Promise<void> => {
            try {
                parameter = await opsi.client.parameterMetode();
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                galatPenetapan.textContent = `Penetapan gagal dimuat. ${pesanGalatAkun(error)}`;
                galatPenetapan.hidden = false;
            }
        };
        const bacaAcuan = async (): Promise<void> => {
            try {
                const semua = await opsi.client.paketAcuan();
                const hasilAlur = await petakanBerbatas(semua, 4, (p) => opsi.client.alurPaketAcuan(p.kode));
                const hasil: Record<string, IVersiAlurAcuan[]> = {};
                let gagal = 0;
                for (const [i, h] of hasilAlur.entries()) {
                    if ('nilai' in h) {
                        hasil[semua[i].kode] = h.nilai;
                    } else if (opsi.tanganiKedaluwarsa(h.galat)) {
                        return;
                    } else {
                        gagal += 1;
                    }
                }
                paket = semua;
                alur = hasil;
                laporan.clear();
                if (gagal > 0) {
                    galatAcuan.textContent = `Alur ${gagal} paket Data Acuan gagal dimuat; antrean di bawah mungkin belum lengkap.`;
                    galatAcuan.hidden = false;
                }
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                galatAcuan.textContent = `Antrean Data Acuan gagal dimuat. ${pesanGalatAkun(error)}`;
                galatAcuan.hidden = false;
            }
        };
        await Promise.all([bacaPenetapan(), bacaAcuan()]);
        if (saya !== urutan || disposed) {
            return;
        }
        sudahMuat = true;
        sibuk = false;
        gambar();
    }

    muatUlang.addEventListener('click', () => void muat());
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            panel.dispose();
        },
    };
}
