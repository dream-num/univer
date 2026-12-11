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
import { tanggalHariIni } from '../penetapan-logika';
import {
    angkaRingkasan,
    antreanAcuan,
    antreanPenetapan,
    AWALAN_FIELD_AKUI,
    bolehAktifkan,
    catatanSumber,
    denganBatas,
    jumlahAntrean,
    muatAntreanAcuan,
    labelButirDiakui,
    labelStatusAcuan,
    labelStatusSimulasi,
    parameterMenunggu,
    periksaAlasanAlur,
    periksaFormAktifkan,
    satuPenerbangan,
    sesiTerdampak,
    STATUS_ACUAN_DIAJUKAN,
    teksDampakSimulasi,
} from '../pengesahan-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';
import { createPanelPenetapan } from './penetapan';

export interface IPengesahanOpsi {
    client: Pick<IStudioClient, 'parameterMetode' | 'setujuiPenetapan' | 'tarikPenetapan' | 'paketAcuan' | 'alurPaketAcuan' | 'simulasiVersiAcuan' | 'jalankanSimulasiAcuan' | 'tolakVersiAcuan' | 'aktifkanVersiAcuan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Opens the Data Acuan menu, where a draft is edited and submitted. */
    onBukaDataAcuan: () => void;
}

export interface IPengesahan extends IHalaman {
    /** The screen was opened: read both queues from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_PENGESAHAN = 'Pengesahan';
export const PENGANTAR_PENGESAHAN = 'Satu antrean untuk semua yang menunggu orang kedua: penetapan metode hitung (TM) dan versi Data Acuan. Server yang memutuskan; pesan penolakannya ditampilkan apa adanya.';
export const CATATAN_ACUAN = 'Versi yang diajukan disimulasikan dulu, lalu diaktifkan atau ditolak di sini. Draf diubah dan diajukan di menu Standar & acuan per alat (tab Koreksi). Akun yang membuat, menyunting, atau mengajukan sebuah versi tidak boleh mengaktifkannya: server menolak dan pesannya ditampilkan apa adanya.';
const TEKS_MEMUAT = 'Memuat dari server...';
const MAKS_SESI_TAMPIL = 100;
const BATAS_MUAT_MS = 30_000;

/** The "Pengesahan" screen (stage S3): waiting parameter decisions (approve, withdraw) and Data Acuan versions waiting for activation. */
export function createPengesahan(opsi: IPengesahanOpsi): IPengesahan {
    const dialog = createPenampungDialog();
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
        muatUlang: () => muat(true),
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
    let aksiJalan = false;
    let urutan = 0;
    let disposed = false;
    // Open simulation reports by version id, kept across redraws.
    const laporan = new Map<number, ILaporanSimulasiAcuan | 'memuat' | string>();
    const terbuka = new Set<number>();

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat'): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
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

    function selesaiAksi(teks: string): void {
        // `muat` clears the banner as it starts, so the sentence is set after it.
        void muat(true);
        setSpanduk(teks, 'ok');
    }

    async function simulasikan(v: IVersiAlurAcuan): Promise<void> {
        if (sibuk || aksiJalan) {
            return;
        }
        aksiJalan = true;
        gambar();
        try {
            const pesan = await opsi.client.jalankanSimulasiAcuan(v.id);
            selesaiAksi(pesan === '' ? 'Simulasi selesai.' : pesan);
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error)) {
                setSpanduk(`Simulasi gagal. ${pesanGalatAkun(error)}`);
            }
        } finally {
            aksiJalan = false;
            if (!disposed) {
                gambar();
            }
        }
    }

    async function tolak(butir: IButirAcuan): Promise<void> {
        const v = butir.versi;
        const ok = await dialog.isian(akar, {
            judul: `Tolak ${butir.namaPaket} v${v.nomor}`,
            pengantar: 'Versi ini tidak jadi berlaku dan keluar dari antrean. Alasan masuk ke catatan audit.',
            labelKirim: 'Tolak versi',
            bahaya: true,
            fields: [{ nama: 'alasan', label: 'Alasan menolak', jenis: 'teks', wajib: true, bantuan: '10 sampai 2000 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAlur(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(() => opsi.client.tolakVersiAcuan(v.id, alasan).then(() => undefined), opsi.tanganiKedaluwarsa, ['alasan']);
            },
        });
        if (ok && !disposed) {
            selesaiAksi(`${butir.namaPaket} v${v.nomor} ditolak.`);
        }
    }

    async function aktifkan(butir: IButirAcuan): Promise<void> {
        const v = butir.versi;
        const wajib = v.simulasi.wajib_diakui;
        const nama = (kode: string): string => `${AWALAN_FIELD_AKUI}${kode}`;
        const ok = await dialog.isian(akar, {
            judul: `Aktifkan ${butir.namaPaket} v${v.nomor}`,
            pengantar: 'Versi ini menjadi yang berlaku mulai tanggal di bawah. Sertifikat yang sudah terbit tidak berubah. Sandi akun ini diminta sebagai konfirmasi dan tidak disimpan.',
            labelKirim: 'Aktifkan versi',
            fields: [
                { nama: 'berlaku_mulai', label: 'Berlaku mulai', jenis: 'teks', wajib: true, nilai: tanggalHariIni(), bantuan: 'TTTT-BB-HH, tidak boleh sebelum hari ini.' },
                ...wajib.map((kode) => ({ nama: nama(kode), label: `Pengakuan: ${labelButirDiakui(kode)}`, jenis: 'teks' as const, wajib: true, bantuan: 'Alasan menerima dampak ini, minimal 10 huruf.' })),
                { nama: 'catatan', label: 'Catatan keputusan', jenis: 'teks' as const },
                { nama: 'password', label: 'Sandi akun ini', jenis: 'sandi' as const, wajib: true },
            ],
            kirim: async (nilai) => {
                const hasil = periksaFormAktifkan(nilai, wajib);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(
                    () => opsi.client.aktifkanVersiAcuan(v.id, isi).then(() => undefined),
                    opsi.tanganiKedaluwarsa,
                    ['berlaku_mulai', 'password', 'catatan', ...wajib.map(nama)]
                );
            },
        });
        if (ok && !disposed) {
            selesaiAksi(`${butir.namaPaket} v${v.nomor} diaktifkan.`);
        }
    }

    function barisAksi(butir: IButirAcuan): HTMLElement {
        const v = butir.versi;
        const baris = el('div', 'sidik-pengesahan-aksi');
        if (v.status !== STATUS_ACUAN_DIAJUKAN) {
            const buka = button('Buka di Data Acuan', 'sidik-tombol-garis sidik-kecil-tombol');
            buka.dataset.aksi = 'buka-acuan';
            buka.addEventListener('click', () => opsi.onBukaDataAcuan());
            baris.append(buka);
            return baris;
        }
        const izin = bisaUbah();
        const sim = button(v.simulasi.status === 'belum_ada' ? 'Jalankan simulasi' : 'Simulasi ulang', 'sidik-tombol-garis sidik-kecil-tombol');
        sim.dataset.aksi = 'simulasi';
        sim.disabled = !izin || sibuk || aksiJalan;
        sim.addEventListener('click', () => void simulasikan(v));
        const aktif = button('Aktifkan', 'sidik-tombol sidik-kecil-tombol');
        aktif.dataset.aksi = 'aktifkan';
        aktif.disabled = !izin || sibuk || aksiJalan || !bolehAktifkan(v);
        aktif.title = bolehAktifkan(v) ? '' : 'Jalankan simulasi dulu; versi hanya bisa diaktifkan dengan simulasi terbaru.';
        aktif.addEventListener('click', () => void aktifkan(butir));
        const tolakTombol = button('Tolak', 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya');
        tolakTombol.dataset.aksi = 'tolak';
        tolakTombol.disabled = !izin || sibuk || aksiJalan;
        tolakTombol.addEventListener('click', () => void tolak(butir));
        baris.append(sim, aktif, tolakTombol);
        return baris;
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
        kartu.append(barisAksi(butir));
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

    // One load at a time: open, focus, poll and the button join a running load instead of starting 27 more requests.
    const muatSatu = satuPenerbangan(() => muatSungguh());
    function muat(paksa = false): Promise<void> {
        return muatSatu(paksa);
    }

    async function muatSungguh(): Promise<void> {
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
                parameter = await denganBatas(opsi.client.parameterMetode(), BATAS_MUAT_MS, 'Server tidak menjawab.');
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                galatPenetapan.textContent = `Penetapan gagal dimuat. ${pesanGalatAkun(error)} Tekan Muat ulang untuk mencoba lagi.`;
                galatPenetapan.hidden = false;
            }
        };
        const bacaAcuan = async (): Promise<void> => {
            try {
                const hasil = await muatAntreanAcuan(opsi.client);
                if (hasil.galat.some((g) => opsi.tanganiKedaluwarsa(g))) {
                    return;
                }
                paket = hasil.paket;
                alur = hasil.alur;
                laporan.clear();
                if (hasil.gagal > 0) {
                    galatAcuan.textContent = `${hasil.habisWaktu ? 'Server lambat: ' : ''}Alur ${hasil.gagal} paket Data Acuan gagal dimuat; antrean di bawah mungkin belum lengkap. Tekan Muat ulang untuk mencoba lagi.`;
                    galatAcuan.hidden = false;
                }
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                galatAcuan.textContent = `Antrean Data Acuan gagal dimuat. ${pesanGalatAkun(error)} Tekan Muat ulang untuk mencoba lagi.`;
                galatAcuan.hidden = false;
            }
        };
        try {
            await Promise.all([bacaPenetapan(), bacaAcuan()]);
        } finally {
            // Whatever happened, the screen leaves "Memuat dari server..." with data or a visible message.
            if (saya === urutan && !disposed) {
                sudahMuat = true;
                sibuk = false;
                gambar();
            }
        }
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
            dialog.batalkanSemua();
            panel.dispose();
        },
    };
}
