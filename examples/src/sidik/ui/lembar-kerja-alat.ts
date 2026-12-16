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
import type { IDetailLembarKerja, ILembarKerjaRingkas, IPerubahanLembar, IVersiLembarKerja } from '../api/tipe';
import type { HasilSunting, IGalatPetaLembar, ITabelLembar, TargetTeks } from '../lembar-kerja-logika';
import type { IHalaman } from './tipe';
import { pesanGalatAkun } from '../akun-logika';
import { isApiError } from '../api/galat';
import { badge, button, el, formatTanggal, icon } from '../dom';
import { buatPengetukGanda } from '../ketuk-ganda-teks';
import {
    aturPengulangan,
    hapusTitik,
    hitungPerubahan,
    kodePendek,
    petakanGalat,
    PETUNJUK_LEMBAR,
    saringAlat,
    suntingTeks,
    suntingTitik,
    susunBodyPut,
    TEKS_PINDAH_ALAT,
    teksJumlahPerubahan,
    terapkan,
    tombolTambah,
} from '../lembar-kerja-logika';
import { createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface ILembarKerjaAlatOpsi {
    client: Pick<
        IStudioClient,
        'daftarLembarKerja' | 'detailLembarKerja' | 'simpanLembarKerja' | 'riwayatLembarKerja' | 'kembalikanLembarKerja'
    >;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface ILembarKerjaAlat extends IHalaman {
    /** The screen was opened: read the list of instruments. */
    aktif: () => void;
}

const TEKS_MEMUAT = 'Memuat dari server...';
const TEKS_KOSONG_DAFTAR = 'Belum ada alat dengan lembar kerja.';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada';

/** The "Lembar kerja alat" screen: the worksheet of each instrument as the lab app shows it, edited in place. */
export function createLembarKerjaAlat(opsi: ILembarKerjaAlatOpsi): ILembarKerjaAlat {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-lk');

    // ----- Column of instruments -----
    const kolomDaftar = el('aside', 'sidik-lk-daftar');
    const cari = el('input', 'sidik-lk-cari');
    cari.type = 'search';
    cari.placeholder = 'Cari alat...';
    cari.setAttribute('aria-label', 'Cari alat');
    cari.autocomplete = 'off';
    const daftarEl = el('div', 'sidik-lk-daftar-isi');
    kolomDaftar.append(cari, daftarEl);

    // ----- Main column -----
    const utama = el('div', 'sidik-lk-utama');
    const bar = el('header', 'sidik-lk-bar');
    const barJudul = el('div', 'sidik-lk-bar-judul');
    const namaAlat = el('h2', 'sidik-lk-nama');
    const subAlat = el('p', 'sidik-kecil sidik-teks2', 'Tampilan sama dengan lembar kerja di HP teknisi. Ketuk dua kali tulisan untuk mengubah.');
    barJudul.append(namaAlat, subAlat);
    const lencanaUbah = el('span', 'sidik-lk-lencana');
    lencanaUbah.setAttribute('aria-live', 'polite');
    const tombolRiwayat = button('Riwayat', 'sidik-tombol-garis');
    tombolRiwayat.prepend(icon(IKON.riwayat, 16));
    const tombolBatal = button('Batalkan', 'sidik-tombol-garis');
    const tombolSimpan = button('Simpan', 'sidik-tombol');
    bar.append(barJudul, lencanaUbah, tombolRiwayat, tombolBatal, tombolSimpan);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-lk-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(ikonSpanduk, teksSpanduk);

    const badan = el('div', 'sidik-lk-badan');
    utama.append(bar, spanduk, badan);
    akar.append(kolomDaftar, utama);

    // ----- State -----
    let tahapDaftar: Tahap = 'kosong';
    let daftarAlatData: ILembarKerjaRingkas[] = [];
    let terpilih: string | undefined;
    let detail: IDetailLembarKerja | undefined;
    let tahapDetail: Tahap = 'kosong';
    let draf: IPerubahanLembar = {};
    let galat: IGalatPetaLembar = { perTarget: {}, umum: [] };
    /** Table key that has an empty row waiting for its new point. */
    let titikBaru: string | undefined;
    let sibuk = false;
    let urutanDaftar = 0;
    let urutanDetail = 0;
    let disposed = false;

    function jumlahUbah(): number {
        return detail === undefined ? 0 : hitungPerubahan(detail.perubahan, draf);
    }

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat'): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
    }

    function setGalatLokal(kunci: string, kalimat: string | undefined): void {
        const perTarget = { ...galat.perTarget };
        if (kalimat === undefined) {
            delete perTarget[kunci];
        } else {
            perTarget[kunci] = kalimat;
        }
        galat = { ...galat, perTarget };
    }

    // ----- Inline editing -----

    /** Text that turns into an input on click. Enter or leaving the input accepts it, Esc cancels. */
    function teksSunting(nilai: string, kunci: string, kelas: string, label: string, terima: (nilaiBaru: string) => HasilSunting | undefined, boleh = true): HTMLElement {
        const bungkus = el('span', 'sidik-lk-sunting');
        const teksEl = el('span', `${kelas} sidik-lk-teks`, nilai);
        if (boleh) {
            teksEl.tabIndex = 0;
            teksEl.setAttribute('role', 'button');
            teksEl.setAttribute('aria-label', `Ubah ${label}`);
            teksEl.title = 'Ketuk dua kali untuk mengubah';
        }
        bungkus.append(teksEl);
        const kalimat = galat.perTarget[kunci];
        if (kalimat !== undefined) {
            teksEl.classList.add('sidik-lk-salah');
            const g = el('span', 'sidik-isian-galat sidik-kecil sidik-lk-galat', kalimat);
            g.setAttribute('role', 'alert');
            bungkus.append(g);
        }

        function mulai(): void {
            if (!boleh || sibuk) {
                return;
            }
            const input = el('input', `sidik-lk-input ${kelas}`);
            input.type = 'text';
            input.value = nilai;
            input.autocomplete = 'off';
            input.setAttribute('aria-label', label);
            input.style.width = `${Math.max(8, Math.min(60, nilai.length + 3))}ch`;
            let selesai = false;
            const tutup = (simpan: boolean): void => {
                if (selesai) {
                    return;
                }
                selesai = true;
                if (!simpan || input.value.trim() === nilai.trim()) {
                    gambar();
                    return;
                }
                const hasil = terima(input.value);
                if (hasil?.draf !== undefined) {
                    draf = hasil.draf;
                    setGalatLokal(kunci, undefined);
                    setSpanduk(undefined);
                } else if (hasil?.galat !== undefined) {
                    setGalatLokal(kunci, hasil.galat);
                }
                gambar();
            };
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    tutup(true);
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    tutup(false);
                }
            });
            input.addEventListener('blur', () => tutup(true));
            teksEl.replaceWith(input);
            input.focus();
            input.select();
        }
        // A tap only highlights; two taps on the same text edit it; a drag or scroll never does (see ketuk-ganda-teks.ts).
        if (boleh) {
            const ketuk = buatPengetukGanda();
            const titik = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
            teksEl.addEventListener('pointerdown', (e) => {
                if (e.isPrimary) {
                    ketuk.turun(titik(e));
                } else {
                    ketuk.batal();
                }
            });
            teksEl.addEventListener('pointermove', (e) => ketuk.geser(titik(e)));
            teksEl.addEventListener('pointercancel', () => ketuk.batal());
            teksEl.addEventListener('pointerup', (e) => {
                const hasil = ketuk.naik(titik(e));
                if (hasil === 'edit') {
                    mulai();
                } else if (hasil === 'sorot') {
                    for (const lama of document.querySelectorAll('.sidik-lk-sorot')) {
                        lama.classList.remove('sidik-lk-sorot');
                    }
                    teksEl.classList.add('sidik-lk-sorot');
                }
            });
        }
        teksEl.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                mulai();
            }
        });
        return bungkus;
    }

    function ubahTeks(target: TargetTeks): (nilaiBaru: string) => HasilSunting {
        return (nilaiBaru) => suntingTeks(draf, detail?.asli ?? {}, target, nilaiBaru);
    }

    // ----- Drawing of the worksheet -----

    function gambarTabel(t: ITabelLembar, bolehTitik: boolean, bolehUlangan: boolean, batas: { min: number; maks: number | null }): HTMLElement {
        const kotak = el('div', 'sidik-lk-tabel-kotak');
        const kepala = el('div', 'sidik-lk-tabel-kepala');
        kepala.append(el('h4', 'sidik-lk-tabel-judul', (t.judul ?? '').toUpperCase()));
        const aksi = el('div', 'sidik-lk-tabel-aksi');
        if (bolehTitik) {
            const tambah = button('+ Titik', 'sidik-tombol-garis sidik-kecil-tombol');
            tambah.addEventListener('click', () => {
                titikBaru = t.kunci;
                gambar();
            });
            aksi.append(tambah);
        }
        if (bolehUlangan) {
            const tambah = button('+ Ulangan', 'sidik-tombol-garis sidik-kecil-tombol');
            tambah.disabled = batas.maks !== null && t.pengulangan >= batas.maks;
            tambah.addEventListener('click', () => ubahUlangan(t.pengulangan + 1));
            const kurang = button('− Ulangan', 'sidik-tombol-garis sidik-kecil-tombol');
            kurang.disabled = t.pengulangan <= batas.min;
            kurang.addEventListener('click', () => ubahUlangan(t.pengulangan - 1));
            aksi.append(tambah, kurang);
        }
        kepala.append(aksi);
        kotak.append(kepala);

        const tabel = el('table', 'sidik-lk-tabel');
        const thead = el('thead');
        const trKepala = el('tr');
        trKepala.append(el('th', undefined, t.kepalaTitik));
        for (let i = 1; i <= t.pengulangan; i += 1) {
            trKepala.append(el('th', undefined, String(i)));
        }
        for (const k of t.kolomTambahan) {
            trKepala.append(el('th', undefined, k));
        }
        thead.append(trKepala);
        const tbody = el('tbody');
        const kolomIsi = t.pengulangan + t.kolomTambahan.length;
        t.titik.forEach((nilai, indeks) => {
            const tr = el('tr');
            const sel = el('th', 'sidik-lk-titik');
            sel.scope = 'row';
            sel.append(teksSunting(nilai, `titik:${t.kunci}:${indeks}`, 'sidik-lk-titik-teks', `titik ${nilai}`, (baru) => suntingTitik(draf, detail?.asli ?? {}, t.kunci, indeks, baru), bolehTitik));
            if (bolehTitik && t.titik.length > 1) {
                const hapus = button('', 'sidik-lk-hapus');
                hapus.append(icon(IKON.tutup, 12));
                hapus.title = `Hapus titik ${nilai}`;
                hapus.setAttribute('aria-label', `Hapus titik ${nilai}`);
                hapus.addEventListener('click', () => {
                    const hasil = hapusTitik(draf, detail?.asli ?? {}, t.kunci, indeks);
                    if (hasil.draf !== undefined) {
                        draf = hasil.draf;
                        setGalatLokal(`titik:${t.kunci}`, undefined);
                    } else {
                        setGalatLokal(`titik:${t.kunci}`, hasil.galat);
                    }
                    gambar();
                });
                sel.append(hapus);
            }
            tr.append(sel);
            for (let i = 0; i < kolomIsi; i += 1) {
                tr.append(el('td', 'sidik-lk-sel'));
            }
            tbody.append(tr);
        });
        if (titikBaru === t.kunci) {
            const tr = el('tr');
            const sel = el('th', 'sidik-lk-titik');
            const input = el('input', 'sidik-lk-input sidik-lk-titik-teks');
            input.type = 'text';
            input.inputMode = 'decimal';
            input.placeholder = 'angka';
            input.autocomplete = 'off';
            input.setAttribute('aria-label', 'Titik baru');
            input.style.width = '10ch';
            let selesai = false;
            const tutup = (simpan: boolean): void => {
                if (selesai) {
                    return;
                }
                selesai = true;
                titikBaru = undefined;
                if (simpan && input.value.trim() !== '') {
                    const hasil = suntingTitik(draf, detail?.asli ?? {}, t.kunci, t.titik.length, input.value);
                    if (hasil.draf !== undefined) {
                        draf = hasil.draf;
                        setGalatLokal(`titik:${t.kunci}`, undefined);
                    } else {
                        setGalatLokal(`titik:${t.kunci}`, hasil.galat);
                    }
                }
                gambar();
            };
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    tutup(true);
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    tutup(false);
                }
            });
            input.addEventListener('blur', () => tutup(true));
            sel.append(input);
            tr.append(sel);
            for (let i = 0; i < kolomIsi; i += 1) {
                tr.append(el('td', 'sidik-lk-sel'));
            }
            tbody.append(tr);
            queueMicrotask(() => input.focus());
        }
        tabel.append(thead, tbody);
        const gulung = el('div', 'sidik-lk-tabel-gulung');
        gulung.append(tabel);
        kotak.append(gulung);
        for (const kunci of [`titik:${t.kunci}`, 'pengulangan']) {
            const kalimat = galat.perTarget[kunci];
            if (kalimat !== undefined) {
                const g = el('p', 'sidik-isian-galat sidik-kecil sidik-lk-galat', kalimat);
                g.setAttribute('role', 'alert');
                kotak.append(g);
            }
        }
        return kotak;
    }

    function ubahUlangan(jumlah: number): void {
        if (detail === undefined) {
            return;
        }
        const hasil = aturPengulangan(draf, detail.asli, detail.bisa_diubah, jumlah);
        if (hasil.draf !== undefined) {
            draf = hasil.draf;
            setGalatLokal('pengulangan', undefined);
        } else {
            setGalatLokal('pengulangan', hasil.galat);
        }
        gambar();
    }

    function gambarLembar(d: IDetailLembarKerja): HTMLElement {
        const lembar = terapkan(d.asli, draf, d.bisa_diubah);
        const tambah = tombolTambah(d.bisa_diubah);
        const batas = { min: d.bisa_diubah.pengulangan_min ?? 1, maks: d.bisa_diubah.pengulangan_maks };
        const kertas = el('article', 'sidik-lk-kertas');

        const atas = el('div', 'sidik-lk-kertas-atas');
        atas.append(
            el('span', 'sidik-lk-kode', lembar.kodeDokumen ?? ''),
            el('span', 'sidik-lk-halaman', `Halaman 1 dari ${lembar.jumlahHalaman}`)
        );
        kertas.append(atas);
        kertas.append(teksSunting(lembar.judul, 'judul', 'sidik-lk-judul', 'judul lembar', ubahTeks({ jenis: 'judul' })));

        let halamanKini = 1;
        for (const b of lembar.bagian) {
            if (b.halaman !== halamanKini) {
                halamanKini = b.halaman;
                kertas.append(el('div', 'sidik-lk-pemisah-halaman', `Halaman ${b.halaman} dari ${lembar.jumlahHalaman}`));
            }
            const seksi = el('section', 'sidik-lk-bagian');
            const judulBagian = el('h3', 'sidik-lk-bagian-judul');
            judulBagian.append(teksSunting(b.judul, `bagian:${b.kode}`, 'sidik-lk-bagian-teks', `judul bagian ${b.judul}`, ubahTeks({ jenis: 'bagian', kode: b.kode })));
            seksi.append(judulBagian);

            for (const f of b.field) {
                const baris = el('div', 'sidik-lk-baris');
                const label = el('div', 'sidik-lk-label');
                label.append(teksSunting(f.label, `field:${f.id}:label`, 'sidik-lk-label-teks', `label ${f.label}`, ubahTeks({ jenis: 'field', id: f.id, sifat: 'label' })));
                const kotak = el('div', 'sidik-lk-kotak');
                kotak.append(el('span', 'sidik-lk-ket', f.keterangan));
                if (f.satuan !== null) {
                    kotak.append(teksSunting(f.satuan, `field:${f.id}:satuan`, 'sidik-lk-satuan', `satuan ${f.label}`, ubahTeks({ jenis: 'field', id: f.id, sifat: 'satuan' })));
                }
                baris.append(label, kotak);
                seksi.append(baris);
            }

            if (b.baris.length > 0) {
                const daftarBaris = el('div', 'sidik-lk-baris-tetap');
                for (const teksBaris of b.baris) {
                    daftarBaris.append(el('div', 'sidik-lk-baris-tetap-isi', teksBaris));
                }
                seksi.append(daftarBaris);
            }

            for (const t of b.tabel) {
                seksi.append(gambarTabel(t, tambah.titik, tambah.ulangan, batas));
            }
            kertas.append(seksi);
        }
        kertas.append(el('p', 'sidik-kecil sidik-teks2 sidik-lk-petunjuk', PETUNJUK_LEMBAR));
        return kertas;
    }

    function kotakInfo(ikonSvg: string, teksIsi: string, gagal = false): HTMLElement {
        const kotak = el('div', gagal ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
        kotak.append(icon(ikonSvg, 36), el('p', 'sidik-judul-besar', teksIsi));
        return kotak;
    }

    function gambarDaftar(): void {
        if (tahapDaftar === 'memuat' && daftarAlatData.length === 0) {
            daftarEl.replaceChildren(el('p', 'sidik-kecil sidik-teks2 sidik-lk-info', TEKS_MEMUAT));
            return;
        }
        if (tahapDaftar === 'gagal') {
            const ulang = button('Coba lagi', 'sidik-tombol-garis sidik-kecil-tombol');
            ulang.addEventListener('click', () => void muatDaftar());
            daftarEl.replaceChildren(el('p', 'sidik-kecil sidik-lk-info', 'Daftar alat gagal dimuat.'), ulang);
            return;
        }
        const tampil = saringAlat(daftarAlatData, cari.value);
        if (tampil.length === 0) {
            daftarEl.replaceChildren(el('p', 'sidik-kecil sidik-teks2 sidik-lk-info', daftarAlatData.length === 0 ? TEKS_KOSONG_DAFTAR : 'Tidak ada alat yang cocok.'));
            return;
        }
        const baris = tampil.map((a) => {
            const item = el('button', 'sidik-lk-alat');
            item.type = 'button';
            if (a.profil === terpilih) {
                item.setAttribute('aria-current', 'true');
            }
            const nama = el('span', 'sidik-lk-alat-nama', a.nama);
            item.append(nama);
            if (a.jumlah_perubahan > 0) {
                const b = badge('diubah', 'aksen');
                b.title = `${a.jumlah_perubahan} perubahan aktif`;
                item.append(b);
            }
            item.append(el('span', 'sidik-lk-alat-kode', kodePendek(a.kode_dokumen)));
            item.addEventListener('click', () => void pilih(a.profil));
            return item;
        });
        daftarEl.replaceChildren(...baris);
    }

    function gambar(): void {
        gambarDaftar();
        const ubah = jumlahUbah();
        const ada = tahapDetail === 'ada' && detail !== undefined;
        namaAlat.textContent = detail?.nama ?? daftarAlatData.find((a) => a.profil === terpilih)?.nama ?? 'Lembar kerja alat';
        lencanaUbah.textContent = ada ? teksJumlahPerubahan(ubah) : '';
        lencanaUbah.hidden = !ada || ubah === 0;
        tombolRiwayat.disabled = !ada || sibuk;
        tombolBatal.disabled = !ada || sibuk || ubah === 0;
        tombolSimpan.disabled = !ada || sibuk || ubah === 0;
        tombolSimpan.textContent = sibuk ? 'Menyimpan...' : 'Simpan';

        if (tahapDetail === 'memuat' && detail === undefined) {
            badan.replaceChildren(el('p', 'sidik-kecil sidik-teks2 sidik-lk-info', TEKS_MEMUAT));
        } else if (tahapDetail === 'gagal') {
            const kotak = kotakInfo(IKON.awanMati, 'Lembar kerja gagal dimuat.', true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => {
                if (terpilih !== undefined) {
                    void muatDetail(terpilih);
                }
            });
            kotak.append(ulang);
            badan.replaceChildren(kotak);
        } else if (ada && detail !== undefined) {
            const tinggi = badan.scrollTop;
            badan.replaceChildren(gambarLembar(detail));
            badan.scrollTop = tinggi;
            if (galat.umum.length > 0) {
                setSpanduk(galat.umum.join(' '));
            }
        } else {
            badan.replaceChildren(kotakInfo(IKON.lembar, 'Pilih alat di sebelah kiri.'));
        }
    }

    // ----- Loading and saving -----

    async function muatDaftar(): Promise<void> {
        if (disposed) {
            return;
        }
        urutanDaftar += 1;
        const saya = urutanDaftar;
        tahapDaftar = 'memuat';
        gambar();
        try {
            const baru = await opsi.client.daftarLembarKerja();
            if (saya !== urutanDaftar || disposed) {
                return;
            }
            daftarAlatData = baru;
            tahapDaftar = 'ada';
            if (terpilih === undefined && baru.length > 0) {
                terpilih = baru[0]?.profil;
                if (terpilih !== undefined) {
                    void muatDetail(terpilih);
                }
            }
        } catch (error) {
            if (saya !== urutanDaftar || disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            tahapDaftar = 'gagal';
            setSpanduk(`Daftar alat gagal dimuat. ${pesanGalatAkun(error)}`);
        }
        gambar();
    }

    async function muatDetail(profil: string): Promise<void> {
        if (disposed) {
            return;
        }
        urutanDetail += 1;
        const saya = urutanDetail;
        tahapDetail = 'memuat';
        detail = undefined;
        draf = {};
        galat = { perTarget: {}, umum: [] };
        titikBaru = undefined;
        gambar();
        try {
            const baru = await opsi.client.detailLembarKerja(profil);
            if (saya !== urutanDetail || disposed) {
                return;
            }
            pasang(baru);
        } catch (error) {
            if (saya !== urutanDetail || disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            tahapDetail = 'gagal';
            setSpanduk(`Lembar kerja gagal dimuat. ${pesanGalatAkun(error)}`);
            gambar();
        }
    }

    /** Takes the detail the server sent (after a load, a save or a restore) as the saved state and drops the draft. */
    function pasang(baru: IDetailLembarKerja): void {
        detail = baru;
        draf = JSON.parse(JSON.stringify(baru.perubahan)) as IPerubahanLembar;
        galat = { perTarget: {}, umum: [] };
        titikBaru = undefined;
        tahapDetail = 'ada';
        const baris = daftarAlatData.find((a) => a.profil === baru.profil);
        if (baris !== undefined) {
            baris.jumlah_perubahan = hitungPerubahan({}, baru.perubahan);
        }
        gambar();
    }

    async function pilih(profil: string): Promise<void> {
        if (profil === terpilih && tahapDetail !== 'gagal') {
            return;
        }
        if (jumlahUbah() > 0) {
            const ya = await dialog.tanya(akar, {
                judul: 'Pindah alat?',
                teks: TEKS_PINDAH_ALAT,
                labelYa: 'Buang & pindah',
                labelBatal: 'Tetap di sini',
                bahaya: true,
            });
            if (!ya || disposed) {
                return;
            }
        }
        setSpanduk(undefined);
        terpilih = profil;
        await muatDetail(profil);
    }

    async function simpan(): Promise<void> {
        if (sibuk || disposed || detail === undefined || terpilih === undefined) {
            return;
        }
        setSpanduk(undefined);
        galat = { perTarget: {}, umum: [] };
        sibuk = true;
        gambar();
        try {
            const body = susunBodyPut(draf, detail.bisa_diubah);
            const baru = await opsi.client.simpanLembarKerja(terpilih, body.perubahan);
            if (disposed) {
                return;
            }
            sibuk = false;
            pasang(baru);
            setSpanduk('Tersimpan. HP memakai lembar ini untuk sesi baru; sesi lama tidak berubah.', 'ok');
        } catch (error) {
            if (disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            sibuk = false;
            if (isApiError(error) && error.status === 422) {
                galat = petakanGalat(error.errors, error.message);
                if (galat.umum.length === 0) {
                    setSpanduk('Ada tulisan yang belum benar. Lihat yang bertanda merah.');
                }
            } else {
                setSpanduk(`Gagal menyimpan. ${pesanGalatAkun(error)}`);
            }
            gambar();
        }
    }

    function batalkan(): void {
        if (detail === undefined) {
            return;
        }
        draf = JSON.parse(JSON.stringify(detail.perubahan)) as IPerubahanLembar;
        galat = { perTarget: {}, umum: [] };
        titikBaru = undefined;
        setSpanduk(undefined);
        gambar();
    }

    // ----- History -----

    async function bukaRiwayat(): Promise<void> {
        if (terpilih === undefined || disposed) {
            return;
        }
        const profil = terpilih;
        const latar = el('div', 'sidik-dialog-latar');
        const kotak = el('div', 'sidik-dialog sidik-lk-riwayat');
        kotak.setAttribute('role', 'dialog');
        kotak.setAttribute('aria-modal', 'true');
        kotak.setAttribute('aria-label', 'Riwayat lembar kerja');
        const kepala = el('div', 'sidik-dialog-kepala');
        kepala.append(icon(IKON.riwayat, 26), el('h2', 'sidik-judul-besar', `Riwayat — ${detail?.nama ?? ''}`));
        const isi = el('div', 'sidik-lk-riwayat-isi', TEKS_MEMUAT);
        const aksi = el('div', 'sidik-dialog-aksi');
        const keAsli = button('Kembali ke asli', 'sidik-tombol-garis');
        const tutup = button('Tutup', 'sidik-tombol');
        aksi.append(keAsli, tutup);
        kotak.append(kepala, isi, aksi);
        latar.append(kotak);
        akar.append(latar);

        const tutupDialog = (): void => {
            document.removeEventListener('keydown', onTombol, true);
            latar.remove();
        };
        const onTombol = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                tutupDialog();
            }
        };
        document.addEventListener('keydown', onTombol, true);
        tutup.addEventListener('click', tutupDialog);
        latar.addEventListener('click', (event) => {
            if (event.target === latar) {
                tutupDialog();
            }
        });

        async function kembalikan(versi: number | null): Promise<void> {
            const ya = await dialog.tanya(latar, {
                judul: versi === null ? 'Kembali ke lembar asli?' : `Kembalikan ke versi ${versi}?`,
                teks: `Lembar kerja di HP ikut berubah untuk sesi baru. Versi sekarang tetap ada di riwayat.${jumlahUbah() > 0 ? ' Perubahan yang belum disimpan dibuang.' : ''}`,
                labelYa: 'Kembalikan',
                labelBatal: 'Batal',
            });
            if (!ya || disposed) {
                return;
            }
            try {
                const baru = await opsi.client.kembalikanLembarKerja(profil, versi);
                if (disposed) {
                    return;
                }
                tutupDialog();
                if (terpilih === profil) {
                    pasang(baru);
                    setSpanduk(versi === null ? 'Lembar kembali ke asli.' : `Lembar kembali ke versi ${versi}.`, 'ok');
                }
            } catch (error) {
                if (disposed || opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                isi.prepend(el('p', 'sidik-isian-galat', `Gagal mengembalikan. ${pesanGalatAkun(error)}`));
            }
        }
        keAsli.addEventListener('click', () => void kembalikan(null));

        let versi: IVersiLembarKerja[] = [];
        try {
            versi = await opsi.client.riwayatLembarKerja(profil);
        } catch (error) {
            if (disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            isi.textContent = `Riwayat gagal dimuat. ${pesanGalatAkun(error)}`;
            return;
        }
        if (disposed) {
            return;
        }
        if (versi.length === 0) {
            isi.textContent = 'Belum ada perubahan. Lembar masih sama dengan aslinya.';
            return;
        }
        const aktifSekarang = detail?.versi ?? null;
        isi.replaceChildren(
            ...versi.map((v) => {
                const baris = el('div', 'sidik-lk-riwayat-baris');
                const kiri = el('div', 'sidik-lk-riwayat-kiri');
                const tanggal = formatTanggal(v.diubah_pada) ?? '';
                kiri.append(el('strong', undefined, `Versi ${v.versi}${v.versi === aktifSekarang ? ' · berlaku' : ''}`));
                kiri.append(el('div', 'sidik-kecil sidik-teks2', [tanggal, v.diubah_oleh ?? ''].filter((x) => x !== '').join(' · ')));
                if (v.catatan !== null && v.catatan !== '') {
                    kiri.append(el('div', 'sidik-kecil', v.catatan));
                }
                for (const r of v.ringkas) {
                    kiri.append(el('div', 'sidik-kecil sidik-teks2', `• ${r}`));
                }
                baris.append(kiri);
                if (v.versi !== aktifSekarang) {
                    const pulih = button('Kembalikan', 'sidik-tombol-garis sidik-kecil-tombol');
                    pulih.addEventListener('click', () => void kembalikan(v.versi));
                    baris.append(pulih);
                }
                return baris;
            })
        );
    }

    cari.addEventListener('input', () => gambarDaftar());
    tombolRiwayat.addEventListener('click', () => void bukaRiwayat());
    tombolBatal.addEventListener('click', batalkan);
    tombolSimpan.addEventListener('click', () => void simpan());
    gambar();

    return {
        el: akar,
        perbarui() {},
        aktif() {
            void muatDaftar();
        },
        dispose() {
            disposed = true;
            urutanDaftar += 1;
            urutanDetail += 1;
            dialog.batalkanSemua();
        },
    };
}
