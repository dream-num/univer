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
import type { IDetailFormulir, IFormulirRingkas, IHasilSimulasiFormulir, IRiwayatFormulir, IVersiFormulir } from '../api/tipe';
import type { IHalaman, StateMasuk } from './tipe';
import { badge, button, el, icon } from '../dom';
import {
    aksiTersedia,
    alasanSah,
    bacaJalur,
    bacaNilai,
    barisRingkasanSimulasi,
    barisTabel,
    bisaDisunting,
    bolehFormulir,
    cariTabel,
    hariIni,
    jalurDaftar,
    jalurSel,
    labelButir,
    labelStatusVersi,
    labelSumber,
    labelVersi,
    PROPERTI_FORMULIR,
    saringDaftar,
    TABEL_FORMULIR,
    TEKS_ALASAN_WAJIB,
    TEKS_FORMULIR_PENGANTAR,
    TEKS_FORMULIR_TERTUTUP,
    teksGalatValidasi,
    teksSel,
    teksStatusSimulasi,
    versiAwal,
} from '../formulir-logika';
import { pesanGalat } from '../server-controller';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface IFormulirOpsi {
    client: Pick<
        IStudioClient,
        | 'daftarFormulir'
        | 'detailFormulir'
        | 'versiFormulir'
        | 'buatDrafFormulir'
        | 'revisiBaruFormulir'
        | 'suntingJalurFormulir'
        | 'validasiFormulir'
        | 'ajukanFormulir'
        | 'simulasiFormulir'
        | 'aktifkanFormulir'
        | 'tolakFormulir'
        | 'tarikFormulir'
        | 'riwayatFormulir'
    >;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IFormulir extends IHalaman {
    /** The screen was opened: read the list from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_FORMULIR = 'Formulir lembar kerja';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada' | 'tertutup';

interface IKolomSel {
    kunci: string;
    label: string;
    tipe: string;
    pilihan?: readonly string[];
}

/**
 * The "Formulir" screen: a list of the worksheet forms, and a per-form editor with the points of the map as tables
 * (one row per cell, field or tick, edited like a sheet). Draft, submit, simulate, activate and withdraw are buttons.
 * The server validates every change and answers in Indonesian; nothing is calculated here.
 */
export function createFormulir(opsi: IFormulirOpsi): IFormulir {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-formulir');

    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_FORMULIR), status, muatUlang);

    const pengantar = el('p', 'sidik-pengantar', TEKS_FORMULIR_PENGANTAR);
    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(ikonSpanduk, teksSpanduk);
    const badan = el('div', 'sidik-kelola-badan');
    akar.append(kepala, pengantar, spanduk, badan);

    let state: StateMasuk | undefined;
    let tahap: Tahap = 'kosong';
    let daftar: IFormulirRingkas[] = [];
    let cari = '';
    let sibuk = false;
    let urutan = 0;
    let disposed = false;
    // The editor
    let dasarBuka: string | undefined;
    let detail: IDetailFormulir | undefined;
    let versi: IVersiFormulir | undefined;
    let tab = 'sel';
    let alasanEdit = '';
    let simulasi: IHasilSimulasiFormulir | undefined;
    let riwayat: IRiwayatFormulir | undefined;

    function boleh(): boolean {
        return bolehFormulir(state?.izin?.role);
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

    /** Runs a call; an expired session is handled by the shell, any other error becomes the banner. */
    async function jalankan<T>(kerja: () => Promise<T>, awalan: string): Promise<T | undefined> {
        sibuk = true;
        gambar();
        try {
            return await kerja();
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                setSpanduk(`${awalan} ${pesanGalat(error)}`);
            }
            return undefined;
        } finally {
            sibuk = false;
            if (!disposed) {
                gambar();
            }
        }
    }

    // ---------------------------------------------------------------- list

    function gambarDaftar(): HTMLElement {
        const kolom = el('div');
        const cariKotak = el('input', 'sidik-input sidik-kecil');
        cariKotak.type = 'search';
        cariKotak.placeholder = 'Cari formulir, alat, atau kode dokumen';
        cariKotak.value = cari;
        cariKotak.setAttribute('aria-label', 'Cari formulir');
        cariKotak.addEventListener('input', () => {
            cari = cariKotak.value;
            const posisi = cariKotak.selectionStart;
            gambar();
            const baru = akar.querySelector<HTMLInputElement>('input[type=search]');
            baru?.focus();
            if (posisi !== null) {
                baru?.setSelectionRange(posisi, posisi);
            }
        });
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const kepalaTabel = el('thead');
        const barisKepala = el('tr');
        for (const j of ['Formulir', 'Kode dokumen', 'Dibaca dari', 'Versi berlaku', 'Antrean', '']) {
            const th = el('th', undefined, j);
            th.scope = 'col';
            barisKepala.append(th);
        }
        kepalaTabel.append(barisKepala);
        const isi = el('tbody');
        for (const f of saringDaftar(daftar, cari)) {
            const tr = el('tr');
            tr.dataset.dasar = f.dasar;
            const nama = el('td');
            nama.append(el('strong', undefined, f.dasar), el('div', 'sidik-kecil sidik-teks2', f.template_id ?? ''));
            const kode = el('td', 'sidik-kecil', `${f.kode_dokumen ?? '-'}${f.revisi === null ? '' : ` (rev ${f.revisi})`}`);
            const sumber = labelSumber(f);
            const dari = el('td');
            dari.append(badge(sumber.label, sumber.nada));
            const berlaku = el('td', 'sidik-kecil', f.versi_berlaku === null ? '-' : `v${f.versi_berlaku.nomor}`);
            const antre = el('td', 'sidik-kecil', f.jumlah_draf + f.jumlah_diajukan === 0 ? '' : `${f.jumlah_draf} draf, ${f.jumlah_diajukan} diajukan`);
            const aksi = el('td', 'sidik-tabel-aksi');
            const buka = button('Buka', 'sidik-tombol-garis sidik-kecil-tombol');
            buka.setAttribute('aria-label', `Buka ${f.dasar}`);
            buka.disabled = sibuk;
            buka.addEventListener('click', () => void bukaFormulir(f.dasar));
            aksi.append(buka);
            tr.append(nama, kode, dari, berlaku, antre, aksi);
            isi.append(tr);
        }
        tabel.append(kepalaTabel, isi);
        bungkus.append(tabel);
        kolom.append(cariKotak, bungkus);
        return kolom;
    }

    // -------------------------------------------------------------- editor

    function inputSel(kunciTabel: string, indeks: number, kol: IKolomSel, nilai: unknown, boleSunting: boolean): HTMLElement {
        const td = el('td');
        if (kol.tipe === 'baca' || !boleSunting) {
            td.className = 'sidik-kecil';
            td.textContent = teksSel(nilai);
            return td;
        }
        const tabel = cariTabel(kunciTabel)!;
        const jalur = jalurSel(tabel, indeks, kol.kunci);
        if (kol.tipe === 'pilih') {
            const pilih = el('select', 'sidik-input sidik-kecil');
            pilih.setAttribute('aria-label', `${kol.label} baris ${indeks + 1}`);
            for (const p of kol.pilihan ?? []) {
                const o = el('option', undefined, p === '' ? '(bawaan)' : p);
                o.value = p;
                pilih.append(o);
            }
            pilih.value = teksSel(nilai);
            pilih.addEventListener('change', () => void simpanSel(jalur, kol.tipe, pilih.value, false));
            td.append(pilih);
            return td;
        }
        const kolom = el('input', 'sidik-input sidik-kecil');
        kolom.value = teksSel(nilai);
        kolom.setAttribute('aria-label', `${kol.label} baris ${indeks + 1}`);
        if (kol.tipe === 'koordinat' || kol.tipe === 'ukuran' || kol.tipe === 'bulat') {
            kolom.inputMode = 'decimal';
            kolom.size = 8;
        }
        const wajib = !['sumber_kotak', 'tahap', 'baris_ke', 'cara', 'pilihan', 'label'].includes(kol.kunci);
        kolom.addEventListener('change', () => void simpanSel(jalur, kol.tipe, kolom.value, wajib, kolom));
        td.append(kolom);
        return td;
    }

    async function simpanSel(jalur: string, tipe: string, teks: string, wajib: boolean, kolom?: HTMLInputElement): Promise<void> {
        if (versi === undefined || sibuk) {
            return;
        }
        if (!alasanSah(alasanEdit)) {
            setSpanduk(TEKS_ALASAN_WAJIB);
            gambar();
            return;
        }
        const hasil = bacaNilai(tipe as Parameters<typeof bacaNilai>[0], teks, wajib);
        if (!hasil.ok) {
            setSpanduk(hasil.pesan ?? 'Nilai tidak sah.');
            kolom?.setAttribute('aria-invalid', 'true');
            return;
        }
        setSpanduk(undefined);
        const ada = bacaJalur(versi.isi, jalur) !== undefined;
        if (hasil.nilai === undefined && !ada) {
            return;
        }
        const sekarang = versi;
        const baru = await jalankan(
            () =>
                opsi.client.suntingJalurFormulir(sekarang.id, {
                    jalur,
                    aksi: hasil.nilai === undefined ? 'hapus' : 'ubah',
                    nilai: hasil.nilai ?? null,
                    alasan: alasanEdit.trim(),
                    base_isi_sha256: sekarang.isi_sha256_sekarang,
                }),
            'Perubahan ditolak.'
        );
        if (baru !== undefined && !disposed) {
            versi = baru;
            simulasi = undefined;
            gambar();
        }
    }

    async function ubahDaftar(kunciTabel: string, aksi: 'tambah' | 'hapus', indeks: number, awalan: string): Promise<void> {
        const tabel = cariTabel(kunciTabel);
        if (tabel === undefined || versi === undefined) {
            return;
        }
        if (!alasanSah(alasanEdit)) {
            setSpanduk(TEKS_ALASAN_WAJIB);
            return;
        }
        if (aksi === 'hapus') {
            const ya = await dialog.tanya(akar, { judul: 'Hapus baris?', teks: `Baris ${indeks + 1} dihapus dari draf ini. Versi yang sudah aktif tidak berubah.`, labelYa: 'Hapus', labelBatal: 'Batal', bahaya: true });
            if (!ya || disposed) {
                return;
            }
        }
        setSpanduk(undefined);
        const sekarang = versi;
        const baru = await jalankan(
            () =>
                opsi.client.suntingJalurFormulir(sekarang.id, {
                    jalur: aksi === 'tambah' ? jalurDaftar(tabel) : `${jalurDaftar(tabel)}/${indeks}`,
                    aksi,
                    nilai: aksi === 'tambah' ? { ...tabel.baru } : null,
                    alasan: alasanEdit.trim(),
                    base_isi_sha256: sekarang.isi_sha256_sekarang,
                }),
            awalan
        );
        if (baru !== undefined && !disposed) {
            versi = baru;
            simulasi = undefined;
            gambar();
        }
    }

    function gambarTabelEdit(kunciTabel: string): HTMLElement {
        const tabel = cariTabel(kunciTabel)!;
        const sunting = bisaDisunting(versi);
        const kolom = el('div');
        const baris = barisTabel(versi?.isi ?? null, tabel);
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const t = el('table', 'sidik-tabel sidik-tabel-formulir');
        t.dataset.tabel = kunciTabel;
        const kepalaTabel = el('thead');
        const barisKepala = el('tr');
        const noKepala = el('th', undefined, '#');
        noKepala.scope = 'col';
        barisKepala.append(noKepala);
        for (const k of tabel.kolom) {
            const th = el('th', undefined, k.label);
            th.scope = 'col';
            barisKepala.append(th);
        }
        if (sunting && tabel.bisaTambah) {
            barisKepala.append(el('th'));
        }
        kepalaTabel.append(barisKepala);
        const isi = el('tbody');
        baris.forEach((b, i) => {
            const tr = el('tr');
            tr.append(el('td', 'sidik-kecil sidik-teks2', String(i + 1)));
            for (const k of tabel.kolom) {
                tr.append(inputSel(kunciTabel, i, k, b[k.kunci], sunting));
            }
            if (sunting && tabel.bisaTambah) {
                const aksi = el('td', 'sidik-tabel-aksi');
                const hapus = button('Hapus', 'sidik-tombol-garis sidik-kecil-tombol');
                hapus.setAttribute('aria-label', `Hapus baris ${i + 1}`);
                hapus.addEventListener('click', () => void ubahDaftar(kunciTabel, 'hapus', i, 'Baris tidak bisa dihapus.'));
                aksi.append(hapus);
                tr.append(aksi);
            }
            isi.append(tr);
        });
        t.append(kepalaTabel, isi);
        bungkus.append(t);
        kolom.append(el('p', 'sidik-kecil sidik-teks2', `${baris.length} baris.`));
        if (sunting && tabel.bisaTambah) {
            const tambah = button('Tambah baris', 'sidik-tombol-garis sidik-kecil-tombol');
            tambah.addEventListener('click', () => void ubahDaftar(kunciTabel, 'tambah', -1, 'Baris tidak bisa ditambah.'));
            kolom.append(tambah);
        }
        kolom.append(bungkus);
        return kolom;
    }

    function gambarInfo(): HTMLElement {
        const sunting = bisaDisunting(versi);
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const t = el('table', 'sidik-tabel');
        const isi = el('tbody');
        for (const p of PROPERTI_FORMULIR) {
            const nilai = bacaJalur(versi?.isi ?? null, p.jalur);
            const tr = el('tr');
            tr.append(el('td', undefined, p.label));
            const td = el('td');
            if (!sunting || p.tipe === 'baca') {
                td.className = 'sidik-kecil';
                td.textContent = teksSel(nilai);
            } else if (p.tipe === 'bool') {
                const pilih = el('select', 'sidik-input sidik-kecil');
                pilih.setAttribute('aria-label', p.label);
                for (const o of ['false', 'true']) {
                    const opt = el('option', undefined, o === 'true' ? 'Ya' : 'Tidak');
                    opt.value = o;
                    pilih.append(opt);
                }
                pilih.value = nilai === true ? 'true' : 'false';
                pilih.addEventListener('change', () => void simpanSel(p.jalur, 'bool', pilih.value, true));
                td.append(pilih);
            } else {
                const kolom = el('input', 'sidik-input sidik-kecil');
                kolom.value = teksSel(nilai);
                kolom.setAttribute('aria-label', p.label);
                kolom.addEventListener('change', () => void simpanSel(p.jalur, p.tipe === 'ukuran' ? 'ukuran' : 'teks', kolom.value, p.jalur.endsWith('kode_dokumen'), kolom));
                td.append(kolom);
            }
            tr.append(td);
            isi.append(tr);
        }
        t.append(isi);
        bungkus.append(t);
        return bungkus;
    }

    function gambarSimulasi(): HTMLElement | undefined {
        if (versi === undefined) {
            return undefined;
        }
        const kotak = el('div', 'sidik-kecil');
        kotak.append(el('strong', undefined, teksStatusSimulasi(versi.simulasi.status)));
        const baris = barisRingkasanSimulasi(simulasi?.ringkasan ?? versi.simulasi.ringkasan);
        if (versi.simulasi.status !== 'belum_ada' && baris.length > 0) {
            const ul = el('ul');
            for (const b of baris) {
                ul.append(el('li', undefined, b));
            }
            kotak.append(ul);
        }
        return kotak;
    }

    function gambarEditor(): HTMLElement {
        const kolom = el('div');
        const v = versi;
        const kepalaEditor = el('div', 'sidik-kelola-kepala');
        const kembali = button('Kembali', 'sidik-tombol-garis sidik-kecil-tombol');
        kembali.addEventListener('click', () => void tutupEditor());
        const pilih = el('select', 'sidik-input sidik-kecil');
        pilih.setAttribute('aria-label', 'Versi formulir');
        for (const x of detail?.versi ?? []) {
            const o = el('option', undefined, labelVersi(x));
            o.value = String(x.id);
            pilih.append(o);
        }
        if (v !== undefined) {
            pilih.value = String(v.id);
        }
        pilih.addEventListener('change', () => void bukaVersi(Number(pilih.value)));
        kepalaEditor.append(kembali, el('div', 'sidik-judul-kecil', dasarBuka ?? ''), pilih);
        if (v !== undefined) {
            const st = labelStatusVersi(v.status);
            kepalaEditor.append(badge(st.label, st.nada));
        }
        kolom.append(kepalaEditor);

        if (detail !== undefined && !detail.sudah_disemai) {
            kolom.append(el('p', 'sidik-kecil sidik-teks2', 'Formulir ini masih dibaca dari berkas repo. "Buat draf" menyalinnya ke Studio.'));
        }

        const adaDraf = detail?.versi.some((x) => x.status === 'draf' || x.status === 'diajukan') ?? false;
        const aksi = aksiTersedia(v?.status ?? 'aktif', adaDraf);
        const barisAksi = el('div', 'sidik-kelola-kepala');
        const tombol = (label: string, kunci: string, fn: () => void, gaya = 'sidik-tombol-garis sidik-kecil-tombol'): void => {
            const b = button(label, gaya);
            b.dataset.aksi = kunci;
            b.disabled = sibuk;
            b.addEventListener('click', fn);
            barisAksi.append(b);
        };
        if (aksi.includes('buatDraf') || v === undefined) {
            tombol('Buat draf', 'buatDraf', () => void buatDraf());
        }
        if (v !== undefined && aksi.includes('ajukan')) {
            tombol('Ajukan', 'ajukan', () => void aksiAlasan('Ajukan versi ini?', 'Ajukan', (a) => opsi.client.ajukanFormulir(v.id, a)));
        }
        if (aksi.includes('simulasi')) {
            tombol('Simulasi dampak', 'simulasi', () => void jalankanSimulasi());
        }
        if (aksi.includes('aktifkan')) {
            tombol('Aktifkan', 'aktifkan', () => void aktifkan(), 'sidik-tombol sidik-kecil-tombol');
        }
        if (v !== undefined && aksi.includes('tolak')) {
            const draf = v.status === 'draf';
            tombol(draf ? 'Buang draf' : 'Tolak', 'tolak', () => void aksiAlasan(draf ? 'Buang draf ini?' : 'Tolak versi ini?', 'Lanjut', (a) => opsi.client.tolakFormulir(v.id, a), true));
        }
        if (v !== undefined && aksi.includes('tarik')) {
            tombol('Tarik', 'tarik', () => void aksiAlasan('Tarik versi ini?', 'Tarik', (a) => opsi.client.tarikFormulir(v.id, a), true, 'Formulir berhenti dilayani dari Studio (berkas repo jadi cadangan bila ada). Pindai yang sudah berstempel tetap terbaca.'));
        }
        tombol('Revisi kertas baru', 'revisiBaru', () => void revisiBaru());
        if (v !== undefined) {
            tombol('Riwayat', 'riwayat', () => void muatRiwayat());
            tombol('Periksa', 'periksa', () => void periksa());
        }
        kolom.append(barisAksi);

        if (v === undefined) {
            return kolom;
        }
        if (v.galat_validasi.length > 0) {
            const g = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
            g.setAttribute('role', 'alert');
            g.append(icon(IKON.galat), el('span', 'sidik-kelola-spanduk-teks', teksGalatValidasi(v.galat_validasi)));
            kolom.append(g);
        }
        if (bisaDisunting(v)) {
            const alasan = el('input', 'sidik-input');
            alasan.value = alasanEdit;
            alasan.placeholder = 'Alasan perubahan (wajib, dicatat di riwayat)';
            alasan.setAttribute('aria-label', 'Alasan perubahan');
            alasan.addEventListener('input', () => {
                alasanEdit = alasan.value;
            });
            kolom.append(alasan);
        } else {
            kolom.append(el('p', 'sidik-kecil sidik-teks2', 'Versi ini dikunci. Hanya draf yang bisa diubah; "Buat draf" untuk revisi baru.'));
        }
        const sim = gambarSimulasi();
        if (sim !== undefined) {
            kolom.append(sim);
        }

        const tabs = el('div', 'sidik-tab-daftar');
        tabs.setAttribute('role', 'tablist');
        const semuaTab = [...TABEL_FORMULIR.map((t) => ({ kunci: t.kunci, label: t.label })), { kunci: 'info', label: 'Info' }];
        for (const t of semuaTab) {
            const b = button(t.label, 'sidik-tab');
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', String(tab === t.kunci));
            b.addEventListener('click', () => {
                tab = t.kunci;
                gambar();
            });
            tabs.append(b);
        }
        kolom.append(tabs);
        kolom.append(tab === 'info' ? gambarInfo() : gambarTabelEdit(tab));

        if (riwayat !== undefined) {
            const r = el('section', 'sidik-kartu');
            r.append(el('strong', undefined, 'Riwayat'));
            const ul = el('ul', 'sidik-kecil');
            for (const l of riwayat.log) {
                const arah = l.dari !== null || l.ke !== null ? ` (${l.dari ?? '-'} → ${l.ke ?? '-'})` : '';
                ul.append(el('li', undefined, `${l.waktu ?? ''} ${l.aksi}${arah}${l.alasan === null ? '' : `: ${l.alasan}`}`));
            }
            for (const s of riwayat.suntingan) {
                ul.append(el('li', undefined, `${s.waktu ?? ''} ubah ${s.jalur}: ${s.lama ?? '-'} → ${s.baru ?? '-'}${s.alasan === null ? '' : ` (${s.alasan})`}`));
            }
            r.append(ul);
            kolom.append(r);
        }
        return kolom;
    }

    // -------------------------------------------------------------- render

    function gambar(): void {
        const izin = boleh();
        pengantar.hidden = !izin || dasarBuka !== undefined;
        muatUlang.hidden = !izin;
        muatUlang.disabled = sibuk;
        status.textContent = sibuk ? 'Memproses...' : '';

        if (tahap === 'tertutup' || !izin) {
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_FORMULIR_TERTUTUP, false));
        } else if (tahap === 'gagal') {
            const kotak = kotakKosong(IKON.awanMati, 'Daftar formulir gagal dimuat.', true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void muat());
            kotak.append(ulang);
            badan.replaceChildren(kotak);
        } else if (tahap === 'memuat' && daftar.length === 0) {
            badan.replaceChildren(el('div', 'sidik-kerangka'));
        } else if (dasarBuka !== undefined) {
            badan.replaceChildren(gambarEditor());
        } else if (daftar.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.dataset, 'Server belum punya formulir lembar kerja.', false));
        } else {
            badan.replaceChildren(gambarDaftar());
        }
    }

    // ------------------------------------------------------------- actions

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
        if (daftar.length === 0) {
            tahap = 'memuat';
        }
        sibuk = true;
        gambar();
        try {
            const baru = await opsi.client.daftarFormulir();
            if (saya !== urutan || disposed) {
                return;
            }
            daftar = baru;
            tahap = 'ada';
        } catch (error) {
            if (saya !== urutan || disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`Daftar formulir gagal dimuat. ${pesanGalat(error)}`);
            tahap = daftar.length === 0 ? 'gagal' : 'ada';
        }
        sibuk = false;
        gambar();
    }

    async function muatDetail(dasar: string, pilihId?: number): Promise<void> {
        const d = await jalankan(() => opsi.client.detailFormulir(dasar), 'Formulir gagal dimuat.');
        if (d === undefined || disposed) {
            return;
        }
        detail = d;
        dasarBuka = dasar;
        const awal = pilihId === undefined ? versiAwal(d.versi, d.versi_berlaku_id) : (d.versi.find((x) => x.id === pilihId) ?? versiAwal(d.versi, d.versi_berlaku_id));
        versi = undefined;
        simulasi = undefined;
        riwayat = undefined;
        if (awal !== undefined) {
            await bukaVersi(awal.id);
        } else {
            gambar();
        }
    }

    async function bukaFormulir(dasar: string): Promise<void> {
        setSpanduk(undefined);
        tab = 'sel';
        await muatDetail(dasar);
    }

    async function bukaVersi(id: number): Promise<void> {
        const v = await jalankan(() => opsi.client.versiFormulir(id), 'Versi gagal dimuat.');
        if (v !== undefined && !disposed) {
            versi = v;
            simulasi = undefined;
            riwayat = undefined;
            gambar();
        }
    }

    async function tutupEditor(): Promise<void> {
        dasarBuka = undefined;
        detail = undefined;
        versi = undefined;
        simulasi = undefined;
        riwayat = undefined;
        setSpanduk(undefined);
        gambar();
        await muat();
    }

    /** A dialog with one reason field; the call decides what happens. */
    async function aksiAlasan(judulDialog: string, labelKirim: string, panggil: (alasan: string) => Promise<IVersiFormulir>, bahaya = false, pengantarDialog?: string): Promise<void> {
        let hasil: IVersiFormulir | undefined;
        const ok = await dialog.isian(akar, {
            judul: judulDialog,
            pengantar: pengantarDialog,
            labelKirim,
            bahaya,
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                if (!alasanSah(alasan)) {
                    return { galat: { alasan: 'Alasan minimal 3 karakter.' } };
                }
                return cobaKirim(
                    async () => {
                        hasil = await panggil(alasan);
                    },
                    opsi.tanganiKedaluwarsa,
                    ['alasan']
                );
            },
        });
        if (ok && !disposed) {
            setSpanduk('Tersimpan.', 'ok');
            await muatDetail(dasarBuka ?? '', hasil?.id);
        }
    }

    async function buatDraf(): Promise<void> {
        if (dasarBuka === undefined) {
            return;
        }
        const dasar = dasarBuka;
        let hasil: IVersiFormulir | undefined;
        const ok = await dialog.isian(akar, {
            judul: 'Buat draf',
            pengantar: 'Draf disalin dari versi yang dibaca sekarang. Ubah titiknya di tabel, lalu simulasi dan aktifkan.',
            labelKirim: 'Buat draf',
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Mis. "Revisi kertas, kolom X3 bergeser".' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                if (!alasanSah(alasan)) {
                    return { galat: { alasan: 'Alasan minimal 3 karakter.' } };
                }
                return cobaKirim(
                    async () => {
                        hasil = await opsi.client.buatDrafFormulir(dasar, alasan);
                    },
                    opsi.tanganiKedaluwarsa,
                    ['alasan']
                );
            },
        });
        if (ok && !disposed) {
            setSpanduk('Draf dibuat.', 'ok');
            await muatDetail(dasar, hasil?.id);
        }
    }

    async function revisiBaru(): Promise<void> {
        if (dasarBuka === undefined) {
            return;
        }
        const dari = dasarBuka;
        let hasil: IVersiFormulir | undefined;
        const ok = await dialog.isian(akar, {
            judul: 'Revisi kertas baru',
            pengantar: 'Membuat formulir baru dengan kode dokumen baru, disalin dari formulir ini. Formulir lama tetap terbaca; kamera cocok ke keduanya lewat kode di kaki kertas.',
            labelKirim: 'Buat revisi',
            fields: [
                { nama: 'kode_dokumen', label: 'Kode dokumen baru', jenis: 'teks', wajib: true, bantuan: 'Mis. SIDIK-FM-CAL-0509_Rev.5' },
                { nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true },
            ],
            kirim: async (nilai) => {
                const kode = (nilai.kode_dokumen ?? '').trim();
                const alasan = (nilai.alasan ?? '').trim();
                if (kode === '') {
                    return { galat: { kode_dokumen: 'Kode dokumen wajib diisi.' } };
                }
                if (!alasanSah(alasan)) {
                    return { galat: { alasan: 'Alasan minimal 3 karakter.' } };
                }
                return cobaKirim(
                    async () => {
                        hasil = await opsi.client.revisiBaruFormulir({ dari, kode_dokumen: kode, alasan });
                    },
                    opsi.tanganiKedaluwarsa,
                    ['kode_dokumen', 'alasan', 'dari']
                );
            },
        });
        if (ok && !disposed && hasil?.dasar) {
            setSpanduk('Revisi baru dibuat sebagai draf. Atur titiknya, lalu simulasi dan aktifkan.', 'ok');
            await muatDetail(hasil.dasar, hasil.id);
        }
    }

    async function jalankanSimulasi(): Promise<void> {
        if (versi === undefined) {
            return;
        }
        const id = versi.id;
        const h = await jalankan(() => opsi.client.simulasiFormulir(id), 'Simulasi gagal.');
        if (h !== undefined && !disposed) {
            simulasi = h;
            const baru = await jalankan(() => opsi.client.versiFormulir(id), 'Versi gagal dimuat.');
            if (baru !== undefined && !disposed) {
                versi = baru;
                gambar();
            }
        }
    }

    async function aktifkan(): Promise<void> {
        if (versi === undefined) {
            return;
        }
        const v = versi;
        if (v.simulasi.status !== 'terbaru' || v.simulasi.id === null) {
            setSpanduk('Jalankan "Simulasi dampak" dulu dan tinjau hasilnya; versi tidak boleh aktif sebelum itu.');
            return;
        }
        const simId = v.simulasi.id;
        const wajib = v.simulasi.wajib_diakui;
        const ok = await dialog.isian(akar, {
            judul: 'Aktifkan versi ini',
            pengantar: 'Berlaku untuk pembacaan baru. Pindai dan sesi yang sudah berstempel tetap membaca versinya. Tanggal di depan = terjadwal.',
            daftar: barisRingkasanSimulasi(v.simulasi.ringkasan),
            labelKirim: 'Aktifkan',
            fields: [
                { nama: 'berlaku_mulai', label: 'Berlaku mulai (YYYY-MM-DD)', jenis: 'teks', nilai: hariIni(), wajib: true },
                { nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true },
                ...wajib.map((butir) => ({ nama: `akui_${butir}`, label: labelButir(butir), jenis: 'teks' as const, wajib: true })),
            ],
            kirim: async (nilai) => {
                const mulai = (nilai.berlaku_mulai ?? '').trim();
                const alasan = (nilai.alasan ?? '').trim();
                if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai)) {
                    return { galat: { berlaku_mulai: 'Tulis tanggal YYYY-MM-DD.' } };
                }
                if (!alasanSah(alasan)) {
                    return { galat: { alasan: 'Alasan minimal 3 karakter.' } };
                }
                const pengakuan: Record<string, string> = {};
                for (const butir of wajib) {
                    const teks = (nilai[`akui_${butir}`] ?? '').trim();
                    if (teks.length < 10) {
                        return { galat: { [`akui_${butir}`]: 'Tulis alasannya, minimal 10 karakter.' } };
                    }
                    pengakuan[butir] = teks;
                }
                return cobaKirim(
                    async () => {
                        await opsi.client.aktifkanFormulir(v.id, { berlaku_mulai: mulai, simulasi_id: simId, alasan, pengakuan });
                    },
                    opsi.tanganiKedaluwarsa,
                    ['berlaku_mulai', 'alasan', 'simulasi_id']
                );
            },
        });
        if (ok && !disposed) {
            setSpanduk('Versi diaktifkan.', 'ok');
            await muatDetail(dasarBuka ?? '', v.id);
        }
    }

    async function periksa(): Promise<void> {
        if (versi === undefined) {
            return;
        }
        const id = versi.id;
        const h = await jalankan(() => opsi.client.validasiFormulir(id), 'Pemeriksaan gagal.');
        if (h !== undefined && !disposed) {
            setSpanduk(h.sah ? 'Isi sah.' : teksGalatValidasi(h.galat), h.sah ? 'ok' : 'galat');
        }
    }

    async function muatRiwayat(): Promise<void> {
        if (versi === undefined) {
            return;
        }
        const id = versi.id;
        const r = await jalankan(() => opsi.client.riwayatFormulir(id), 'Riwayat gagal dimuat.');
        if (r !== undefined && !disposed) {
            riwayat = r;
            gambar();
        }
    }

    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        if (dasarBuka === undefined) {
            void muat();
        } else {
            void muatDetail(dasarBuka, versi?.id);
        }
    });
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                daftar = [];
                dasarBuka = undefined;
            }
            gambar();
        },
        aktif() {
            dasarBuka = undefined;
            void muat();
        },
        dispose() {
            disposed = true;
            urutan += 1;
            dialog.batalkanSemua();
        },
    };
}
