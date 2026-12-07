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

import type { ILembarTerbaca } from '../acuan-grid';
import type { NilaiSel } from '../api/angka-teks';
import type { IStudioClient } from '../api/client';
import type { IKolomAcuan, ILembarAcuan, IPaketAcuan, IRiwayatSelAcuan, IVersiAcuan } from '../api/tipe';
import type { JenisSpanduk } from './daftar-kelola';
import type { IHalaman, StateMasuk } from './tipe';
import {
    bacaVersi,
    berubahDariLama,
    bisaDiedit,
    bisaDisunting,
    kirimRencana,
    kunciSel,
    labelBool,
    labelSel,
    labelStatusVersi,
    periksaAlasanAcuan,
    petaSel,
    pilihVersiAwal,
    ringkasHasilKirim,
    selBerbeda,
    susunRencana,
    TEKS_PENGESAHAN_ACUAN,
    teksSel,
    teksSunting,
    teksUbahDraf,
    teksVersi,
    urutkanBarisTampil,
    versiData,
} from '../acuan-grid';
import { bolehKelolaAkun, pesanGalatAkun, TEKS_AKUN_TERTUTUP } from '../akun-logika';
import { badge, button, el, formatTanggal, icon } from '../dom';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface IAcuanOpsi {
    client: Pick<
        IStudioClient,
        'paketAcuan' | 'detailPaketAcuan' | 'versiPaketAcuan' | 'isiVersiAcuan' | 'riwayatSelAcuan' | 'hashDrafAcuan' | 'buatDrafAcuan' | 'suntingSelAcuan' | 'buangDrafAcuan'
    >;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IAcuan extends IHalaman {
    /** The screen was opened: read the package list from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_ACUAN = 'Data Acuan';
export const PENGANTAR_LAYAR_ACUAN
    = 'Data acuan lab (konstanta, tabel koreksi, pita CMC) per paket dan versi. Studio hanya membuat draf dan mengubah satu sel draf; angka tidak dibulatkan dan setiap perubahan butuh alasan serta tercatat.';

interface IJejakSesi {
    waktu: string;
    label: string;
    teks: string;
    alasan: string;
}

const MAKS_JEJAK = 50;

/** The "Data Acuan" screen: pick a package, read its versions, make a draft and edit its cells one by one. */
export function createAcuan(opsi: IAcuanOpsi): IAcuan {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-acuan');

    // ----- header -----
    const kepala = el('div', 'sidik-kelola-kepala');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_LAYAR_ACUAN);
    const pilihPaketEl = el('select');
    pilihPaketEl.setAttribute('aria-label', 'Paket data acuan');
    const pilihVersiEl = el('select');
    pilihVersiEl.setAttribute('aria-label', 'Versi paket');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const tombolDraf = button('Buat draf', 'sidik-tombol sidik-kecil-tombol');
    const tombolBuang = button('Buang draf', 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya');
    kepala.append(judul, pilihPaketEl, pilihVersiEl, status, muatUlang, tombolDraf, tombolBuang);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR_LAYAR_ACUAN);
    const catatanPengesahan = el('p', 'sidik-acuan-catatan sidik-kecil', TEKS_PENGESAHAN_ACUAN);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    const tombolSpanduk = button('', 'sidik-tombol-garis sidik-kecil-tombol');
    tombolSpanduk.hidden = true;
    spanduk.append(ikonSpanduk, teksSpanduk, tombolSpanduk);

    const infoVersi = el('div', 'sidik-acuan-info sidik-kecil sidik-teks2');
    const tabLembar = el('div', 'sidik-acuan-tab-baris');
    const badan = el('div', 'sidik-kelola-badan');

    // ----- save bar -----
    const barSimpan = el('div', 'sidik-acuan-simpan');
    const teksUbah = el('span', 'sidik-kecil sidik-teks2');
    teksUbah.setAttribute('aria-live', 'polite');
    const inputAlasan = el('input');
    inputAlasan.type = 'text';
    inputAlasan.placeholder = 'Alasan perubahan (minimal 3 huruf, masuk catatan audit)';
    inputAlasan.setAttribute('aria-label', 'Alasan perubahan');
    inputAlasan.maxLength = 500;
    inputAlasan.autocomplete = 'off';
    const galatAlasan = el('span', 'sidik-kecil sidik-acuan-galat');
    const tombolSimpan = button('Simpan perubahan', 'sidik-tombol sidik-kecil-tombol');
    const tombolBatalUbah = button('Buang perubahan', 'sidik-tombol-garis sidik-kecil-tombol');
    barSimpan.append(teksUbah, inputAlasan, galatAlasan, tombolSimpan, tombolBatalUbah);

    const panelRiwayat = el('section', 'sidik-kartu sidik-acuan-panel');
    panelRiwayat.hidden = true;
    const panelJejak = el('section', 'sidik-kartu sidik-acuan-panel');
    panelJejak.hidden = true;

    akar.append(kepala, pengantar, catatanPengesahan, spanduk, infoVersi, tabLembar, badan, barSimpan, panelRiwayat, panelJejak);

    // ----- state -----
    let state: StateMasuk | undefined;
    let disposed = false;
    let urutan = 0;
    let sibuk = false;
    let sudahDimuat = false;
    let daftarPaket: IPaketAcuan[] = [];
    let paket: IPaketAcuan | undefined;
    let daftarVersi: IVersiAcuan[] = [];
    let versi: IVersiAcuan | undefined;
    let terbaca: ILembarTerbaca[] = [];
    let dasar: Map<string, NilaiSel> | undefined;
    let nomorDasar: number | undefined;
    let hash: string | undefined;
    let lembarAktif: string | undefined;
    /** The package the last open asked for, so "Coba lagi" repeats that and not the list. */
    let kodeDiminta: string | undefined;
    let tahap: 'awal' | 'memuat' | 'gagal' | 'siap' | 'tertutup' = 'awal';
    let teksGagal = '';
    let aksiSpanduk: (() => void) | undefined;
    let panelSel: { lembar: ILembarAcuan; kunciBaris: string; kolom: IKolomAcuan } | undefined;
    const edits = new Map<string, string>();
    let galatSel = new Map<string, string>();
    const jejak: IJejakSesi[] = [];

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function bisaUbah(): boolean {
        return versi !== undefined && bisaDisunting(versi);
    }

    function setSpanduk(teks: string | undefined, jenis: JenisSpanduk = 'galat', aksi?: { label: string; jalankan: () => void }): void {
        aksiSpanduk = aksi?.jalankan;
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

    function lembarSkema(): ILembarTerbaca | undefined {
        return terbaca.find((t) => t.lembar.kode === lembarAktif) ?? terbaca[0];
    }

    // ----- drawing -----

    function gambarKepala(): void {
        const izin = boleh();
        for (const n of [pengantar, catatanPengesahan, pilihPaketEl, pilihVersiEl, muatUlang, tombolDraf, tombolBuang]) {
            n.hidden = !izin;
        }
        // The note about the second person stays on the screen as long as the screen shows anything.
        catatanPengesahan.hidden = !izin;
        pilihPaketEl.disabled = sibuk;
        pilihVersiEl.disabled = sibuk || paket === undefined;
        muatUlang.disabled = sibuk;
        tombolDraf.hidden = !izin || paket === undefined || paket.jumlah_draf > 0 || paket.versi_aktif === null;
        tombolDraf.disabled = sibuk;
        tombolBuang.hidden = !izin || !bisaUbah();
        tombolBuang.disabled = sibuk;
        status.textContent = sibuk ? 'Memuat dari server...' : '';

        pilihPaketEl.replaceChildren(
            Object.assign(el('option', undefined, daftarPaket.length === 0 ? 'Pilih paket' : 'Pilih paket...'), { value: '' }),
            ...daftarPaket.map((p) => Object.assign(el('option', undefined, `${p.nama} (${p.kode})${p.diimpor ? '' : ' - belum diimpor'}`), { value: p.kode }))
        );
        pilihPaketEl.value = paket?.kode ?? '';
        pilihVersiEl.replaceChildren(...versiData(daftarVersi).map((v) => Object.assign(el('option', undefined, teksVersi(v)), { value: String(v.id) })));
        pilihVersiEl.value = versi === undefined ? '' : String(versi.id);
    }

    function gambarInfo(): void {
        infoVersi.replaceChildren();
        if (versi === undefined) {
            return;
        }
        const st = labelStatusVersi(versi.status);
        infoVersi.append(badge(st.label, st.nada), document.createTextNode(` v${versi.nomor}`));
        if (versi.berlaku_mulai !== null) {
            infoVersi.append(document.createTextNode(` · berlaku ${formatTanggal(versi.berlaku_mulai) ?? versi.berlaku_mulai}${versi.berlaku_sampai === null ? '' : ` sampai ${formatTanggal(versi.berlaku_sampai) ?? versi.berlaku_sampai}`}`));
        }
        if (versi.alasan !== null && versi.alasan !== '') {
            infoVersi.append(document.createTextNode(` · alasan: ${versi.alasan}`));
        }
        if (nomorDasar !== undefined) {
            infoVersi.append(document.createTextNode(` · dasar: v${nomorDasar}`));
        }
        infoVersi.append(document.createTextNode(bisaUbah()
            ? ' · sel bisa diubah, satu per satu'
            : ' · baca saja: hanya draf yang bisa diubah'));
    }

    function gambarTab(): void {
        tabLembar.replaceChildren();
        tabLembar.hidden = terbaca.length <= 1;
        const aktif = lembarSkema()?.lembar.kode;
        for (const { lembar } of terbaca) {
            const tab = button(lembar.label, lembar.kode === aktif ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol');
            tab.addEventListener('click', () => {
                lembarAktif = lembar.kode;
                gambarTab();
                gambarTabel();
            });
            tabLembar.append(tab);
        }
    }

    function gambarSel(lembar: ILembarAcuan, kunciBaris: string, kolom: IKolomAcuan, nilai: NilaiSel | undefined): HTMLTableCellElement {
        const td = el('td', 'sidik-acuan-sel');
        const kunci = kunciSel(lembar.kode, kunciBaris, kolom.kode);
        const kemungkinan = bisaDiedit(lembar, kolom, nilai);
        const isi = el('div', 'sidik-acuan-isi');

        if (nilai === undefined) {
            isi.append(el('span', 'sidik-teks-redup', '-'));
        } else if (!bisaUbah() || !kemungkinan.bisa) {
            const teks = nilai.jenis === 'bool' ? labelBool(teksSel(nilai)) : teksSel(nilai);
            const span = el('span', 'sidik-acuan-nilai', teks === '' ? '-' : teks);
            if (!kemungkinan.bisa && kemungkinan.sebab !== undefined && bisaUbah()) {
                span.title = kemungkinan.sebab;
            }
            isi.append(span);
        } else {
            const awal = edits.get(kunci) ?? teksSel(nilai);
            let kontrol: HTMLInputElement | HTMLSelectElement;
            if (kolom.tipe === 'boolean') {
                const pilih = el('select', 'sidik-acuan-input');
                pilih.append(Object.assign(el('option', undefined, 'Ya'), { value: 'true' }), Object.assign(el('option', undefined, 'Tidak'), { value: 'false' }));
                pilih.value = awal;
                kontrol = pilih;
            } else {
                const input = el('input', 'sidik-acuan-input');
                input.type = 'text';
                input.value = awal;
                input.autocomplete = 'off';
                input.spellcheck = false;
                input.inputMode = kolom.tipe.startsWith('desimal') || kolom.tipe === 'bulat' ? 'decimal' : 'text';
                kontrol = input;
            }
            kontrol.setAttribute('aria-label', labelSel(lembar, kunciBaris, kolom));
            kontrol.disabled = sibuk;
            kontrol.addEventListener('input', () => {
                if (kontrol.value === teksSel(nilai)) {
                    edits.delete(kunci);
                } else {
                    edits.set(kunci, kontrol.value);
                }
                galatSel.delete(kunci);
                tandaiSel(td, kunci, nilai);
                gambarBar();
            });
            isi.append(kontrol);
        }

        td.append(isi);
        const catatan = el('div', 'sidik-acuan-lama sidik-kecil');
        td.append(catatan);
        if (nilai !== undefined) {
            const riwayat = button('', 'sidik-tombol-ikon sidik-acuan-riwayat');
            riwayat.append(icon(IKON.riwayat, 14));
            riwayat.title = 'Riwayat sel';
            riwayat.setAttribute('aria-label', `Riwayat ${labelSel(lembar, kunciBaris, kolom)}`);
            riwayat.dataset.riwayat = kunci;
            td.append(riwayat);
        }
        tandaiSel(td, kunci, nilai);
        return td;
    }

    /** Marks a cell: typed but unsaved, changed from the base version, or refused; and writes the old value beside it. */
    function tandaiSel(td: HTMLElement, kunci: string, nilai: NilaiSel | undefined): void {
        const catatan = td.querySelector('.sidik-acuan-lama');
        const teks = edits.get(kunci);
        const belumDisimpan = teks !== undefined && berubahDariLama(teks, nilai);
        const dasarNilai = dasar?.get(kunci);
        const beda = dasar !== undefined && selBerbeda(nilai, dasarNilai);
        const galat = galatSel.get(kunci);
        td.classList.toggle('sidik-acuan-belum', belumDisimpan);
        td.classList.toggle('sidik-acuan-berubah', !belumDisimpan && beda);
        td.classList.toggle('sidik-acuan-salah', galat !== undefined);
        if (catatan === null) {
            return;
        }
        const baris: string[] = [];
        if (galat !== undefined) {
            baris.push(galat);
        }
        if (belumDisimpan) {
            baris.push(`Di draf: ${teksSel(nilai) === '' ? '(kosong)' : teksSel(nilai)} (belum diganti)`);
        }
        if (beda) {
            baris.push(`Dasar v${nomorDasar ?? '?'}: ${dasarNilai === undefined ? '(tidak ada)' : teksSel(dasarNilai) === '' ? '(kosong)' : teksSel(dasarNilai)}`);
        }
        catatan.textContent = baris.join(' · ');
        catatan.classList.toggle('sidik-acuan-galat', galat !== undefined);
    }

    function gambarTabel(): void {
        const lembarTerbaca = lembarSkema();
        if (lembarTerbaca === undefined) {
            badan.replaceChildren(kotakKosong(IKON.tabel, 'Paket ini tidak punya lembar di skema.', false));
            return;
        }
        const { lembar, baris } = lembarTerbaca;
        if (baris.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.tabel, 'Lembar ini kosong di versi ini.', false));
            return;
        }
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel sidik-acuan-tabel');
        const thead = el('thead');
        const tr = el('tr');
        const thKunci = el('th', undefined, 'Baris');
        thKunci.scope = 'col';
        tr.append(thKunci);
        for (const k of lembar.kolom) {
            const th = el('th', undefined, `${k.label}${k.satuan !== null && k.satuan !== '' ? ` (${k.satuan})` : ''}${k.perlu_konfirmasi ? ' *' : ''}`);
            th.scope = 'col';
            if (k.perlu_konfirmasi) {
                th.title = 'Kolom ini perlu konfirmasi sebelum diubah.';
            }
            tr.append(th);
        }
        thead.append(tr);
        const tbody = el('tbody');
        for (const b of urutkanBarisTampil(lembar, baris)) {
            const row = el('tr');
            row.append(el('th', 'sidik-acuan-kunci', b.kunci));
            for (const k of lembar.kolom) {
                row.append(gambarSel(lembar, b.kunci, k, b.sel.get(k.kode)));
            }
            tbody.append(row);
        }
        tabel.append(thead, tbody);
        bungkus.append(tabel);
        badan.replaceChildren(bungkus);
    }

    function gambarBar(): void {
        const tampil = boleh() && tahap === 'siap' && bisaUbah();
        barSimpan.hidden = !tampil;
        teksUbah.textContent = teksUbahDraf(edits.size);
        tombolSimpan.disabled = sibuk || edits.size === 0;
        tombolSimpan.textContent = edits.size === 0 ? 'Simpan perubahan' : `Simpan ${edits.size} perubahan`;
        tombolBatalUbah.disabled = sibuk || edits.size === 0;
        inputAlasan.disabled = sibuk;
    }

    function gambarJejak(): void {
        panelJejak.hidden = jejak.length === 0;
        panelJejak.replaceChildren();
        if (jejak.length === 0) {
            return;
        }
        panelJejak.append(el('div', 'sidik-judul-kecil', 'Disimpan di sesi ini'));
        const daftar = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const j of jejak) {
            daftar.append(el('li', undefined, `${j.waktu} · ${j.label}: ${j.teks} · alasan: ${j.alasan}`));
        }
        panelJejak.append(daftar);
    }

    function gambarRiwayat(isi: IRiwayatSelAcuan | 'memuat' | string | undefined): void {
        panelRiwayat.hidden = isi === undefined;
        panelRiwayat.replaceChildren();
        if (isi === undefined || panelSel === undefined) {
            return;
        }
        const kepalaPanel = el('div', 'sidik-kelola-kepala');
        kepalaPanel.append(el('div', 'sidik-judul-kecil', `Riwayat: ${labelSel(panelSel.lembar, panelSel.kunciBaris, panelSel.kolom)}`));
        const tutup = button('Tutup', 'sidik-tombol-garis sidik-kecil-tombol');
        tutup.addEventListener('click', () => {
            panelSel = undefined;
            gambarRiwayat(undefined);
        });
        kepalaPanel.append(tutup);
        panelRiwayat.append(kepalaPanel);
        if (isi === 'memuat') {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-teks2', 'Memuat riwayat...'));
            return;
        }
        if (typeof isi === 'string') {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-acuan-galat', isi));
            return;
        }
        const nilaiPerVersi = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const r of isi.riwayat) {
            const label = r.versi === null ? 'versi ?' : teksVersi({ ...r.versi, berlaku_mulai: r.versi.berlaku_mulai, berlaku_sampai: r.versi.berlaku_sampai });
            nilaiPerVersi.append(el('li', undefined, `${label}: ${r.ada ? (teksSel(r.nilai) === '' ? '(kosong)' : teksSel(r.nilai)) : '(tidak ada)'}`));
        }
        panelRiwayat.append(nilaiPerVersi);
        panelRiwayat.append(el('div', 'sidik-judul-kecil', 'Suntingan'));
        if (isi.suntingan.length === 0) {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-teks2', 'Belum ada suntingan untuk sel ini.'));
            return;
        }
        const daftar = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const s of isi.suntingan) {
            const waktu = formatTanggal(s.created_at) ?? s.created_at ?? '';
            daftar.append(el('li', undefined, `${waktu} · v${s.nomor_versi ?? '?'} · ${s.pengguna ?? 'tanpa nama'} · ${teksSunting(s)}${s.alasan === null ? '' : ` · alasan: ${s.alasan}`}`));
        }
        panelRiwayat.append(daftar);
    }

    function gambar(): void {
        gambarKepala();
        gambarInfo();
        gambarBar();
        gambarJejak();
        if (!boleh() || tahap === 'tertutup') {
            tabLembar.hidden = true;
            barSimpan.hidden = true;
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_AKUN_TERTUTUP, false));
            return;
        }
        if (tahap === 'gagal') {
            tabLembar.hidden = true;
            const kotak = kotakKosong(IKON.awanMati, teksGagal, true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void (kodeDiminta === undefined ? muatDaftar() : muatPaket(kodeDiminta)));
            kotak.append(ulang);
            badan.replaceChildren(kotak);
            return;
        }
        if (tahap === 'awal' || paket === undefined || versi === undefined) {
            tabLembar.hidden = true;
            badan.replaceChildren(kotakKosong(IKON.dataset, tahap === 'memuat' ? 'Memuat dari server...' : 'Pilih paket data acuan di atas.', false));
            return;
        }
        gambarTab();
        gambarTabel();
    }

    // ----- loading -----

    async function tanyaBuangUbah(): Promise<boolean> {
        if (edits.size === 0) {
            return true;
        }
        return dialog.tanya(akar, {
            judul: 'Buang perubahan?',
            teks: `${edits.size} perubahan belum disimpan dan akan hilang.`,
            daftar: [],
            labelYa: 'Buang perubahan',
            labelBatal: 'Kembali',
            bahaya: true,
        });
    }

    function gagal(error: unknown, teks: string): void {
        if (opsi.tanganiKedaluwarsa(error)) {
            return;
        }
        teksGagal = `${teks} ${pesanGalatAkun(error)}`;
        setSpanduk(teksGagal);
    }

    async function muatDaftar(): Promise<void> {
        if (disposed || !boleh()) {
            tahap = 'tertutup';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        tahap = daftarPaket.length === 0 ? 'memuat' : tahap;
        gambar();
        try {
            const hasil = await opsi.client.paketAcuan();
            if (saya !== urutan || disposed) {
                return;
            }
            daftarPaket = hasil;
            sudahDimuat = true;
            tahap = paket === undefined ? 'awal' : tahap;
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            tahap = 'gagal';
            kodeDiminta = undefined;
            gagal(error, 'Daftar paket gagal dimuat.');
        }
        sibuk = false;
        gambar();
    }

    /** The hash is read BEFORE the content: a draft that changes between the two calls then fails the next save (409) and is never saved over. */
    async function bacaVersiLengkap(id: number, saya: number): Promise<boolean> {
        const sasaran = daftarVersi.find((v) => v.id === id);
        const hashBaru = sasaran !== undefined && bisaDisunting(sasaran) ? await opsi.client.hashDrafAcuan(id) : undefined;
        const baru = await opsi.client.isiVersiAcuan(id);
        let petaDasar: Map<string, NilaiSel> | undefined;
        let nomorDasarBaru: number | undefined;
        const skema = paket?.skema;
        if (skema === null || skema === undefined || baru.isi === null) {
            throw new Error('Skema atau isi versi tidak ada.');
        }
        if (bisaDisunting(baru) && baru.dasar_versi_id !== null) {
            try {
                const asal = await opsi.client.isiVersiAcuan(baru.dasar_versi_id);
                if (asal.isi !== null) {
                    petaDasar = petaSel(bacaVersi(skema.lembar, asal.isi));
                    nomorDasarBaru = asal.nomor;
                }
            } catch (error) {
                // The comparison is a convenience: the draft itself still loads. The reason is shown, not hidden.
                if (opsi.tanganiKedaluwarsa(error)) {
                    return false;
                }
                setSpanduk(`Versi dasar tidak bisa dibaca, jadi sel yang berubah tidak ditandai. ${pesanGalatAkun(error)}`);
            }
        }
        if (saya !== urutan || disposed) {
            return false;
        }
        versi = baru;
        terbaca = bacaVersi(skema.lembar, baru.isi);
        dasar = petaDasar;
        nomorDasar = nomorDasarBaru;
        hash = hashBaru;
        if (lembarAktif === undefined || !terbaca.some((t) => t.lembar.kode === lembarAktif)) {
            lembarAktif = terbaca[0]?.lembar.kode;
        }
        return true;
    }

    /** Opens a package: schema, versions, and the draft (or the version in force). */
    async function muatPaket(kode: string, versiId?: number): Promise<void> {
        urutan += 1;
        const saya = urutan;
        kodeDiminta = kode;
        sibuk = true;
        tahap = 'memuat';
        panelSel = undefined;
        gambarRiwayat(undefined);
        gambar();
        try {
            const [detail, daftar] = await Promise.all([opsi.client.detailPaketAcuan(kode), opsi.client.versiPaketAcuan(kode)]);
            if (saya !== urutan || disposed) {
                return;
            }
            paket = detail;
            daftarVersi = daftar;
            const id = versiId ?? pilihVersiAwal(detail, daftar);
            if (id === null) {
                versi = undefined;
                terbaca = [];
                tahap = 'awal';
                setSpanduk('Paket ini belum punya versi data.');
            } else if (await bacaVersiLengkap(id, saya)) {
                tahap = 'siap';
            } else {
                return;
            }
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            tahap = paket === undefined ? 'gagal' : 'siap';
            gagal(error, 'Paket gagal dimuat.');
        }
        sibuk = false;
        gambar();
    }

    /** Reads the open version again (hash first), keeping what was typed. */
    async function segarkan(): Promise<void> {
        if (paket === undefined || versi === undefined) {
            return;
        }
        await muatPaket(paket.kode, versi.id);
    }

    // ----- actions -----

    async function pilihPaketBaru(kode: string): Promise<void> {
        if (kode === '' || kode === paket?.kode) {
            gambarKepala();
            return;
        }
        if (!(await tanyaBuangUbah())) {
            gambarKepala();
            return;
        }
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        paket = undefined;
        versi = undefined;
        terbaca = [];
        lembarAktif = undefined;
        await muatPaket(kode);
    }

    async function pilihVersiBaru(id: number): Promise<void> {
        if (paket === undefined || id === versi?.id) {
            return;
        }
        if (!(await tanyaBuangUbah())) {
            gambarKepala();
            return;
        }
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        await muatPaket(paket.kode, id);
    }

    async function buatDraf(): Promise<void> {
        if (paket === undefined) {
            return;
        }
        const kode = paket.kode;
        let baruId: number | undefined;
        const ok = await dialog.isian(akar, {
            judul: `Buat draf ${paket.nama}`,
            pengantar: 'Draf disalin dari versi yang berlaku hari ini. Isi versi aktif tidak berubah. Satu paket hanya boleh punya satu draf.',
            labelKirim: 'Buat draf',
            fields: [{ nama: 'alasan', label: 'Alasan membuat draf', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 3 sampai 500 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAcuan(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(
                    async () => {
                        baruId = (await opsi.client.buatDrafAcuan(kode, alasan)).versi_id;
                    },
                    opsi.tanganiKedaluwarsa,
                    ['alasan']
                );
            },
        });
        if (ok && !disposed) {
            edits.clear();
            setSpanduk('Draf dibuat. Ubah sel satu per satu; pengesahan dilakukan orang lain di aplikasi lab.', 'ok');
            await muatPaket(kode, baruId);
        }
    }

    async function buangDraf(): Promise<void> {
        if (paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        const kode = paket.kode;
        const id = versi.id;
        const ya = await dialog.tanya(akar, {
            judul: 'Buang draf?',
            teks: `Draf v${versi.nomor} dibuang dan tidak bisa dibuka lagi di sini. Baris dan suntingannya tetap ada di catatan audit. Versi yang berlaku tidak berubah.`,
            daftar: [teksVersi(versi)],
            labelYa: 'Lanjut',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya) {
            return;
        }
        const ok = await dialog.isian(akar, {
            judul: `Alasan membuang draf v${versi.nomor}`,
            labelKirim: 'Buang draf',
            bahaya: true,
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 3 sampai 500 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAcuan(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(() => opsi.client.buangDrafAcuan(id, alasan), opsi.tanganiKedaluwarsa, ['alasan']);
            },
        });
        if (ok && !disposed) {
            edits.clear();
            galatSel = new Map();
            setSpanduk('Draf dibuang.', 'ok');
            await muatPaket(kode);
        }
    }

    async function simpan(): Promise<void> {
        if (sibuk || paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        const alasanSalah = periksaAlasanAcuan(inputAlasan.value);
        galatAlasan.textContent = alasanSalah ?? '';
        if (alasanSalah !== null) {
            inputAlasan.focus();
            return;
        }
        const rencana = susunRencana(terbaca, edits);
        galatSel = rencana.galat;
        for (const kunci of rencana.tanpaPerubahan) {
            edits.delete(kunci);
        }
        if (rencana.galat.size > 0) {
            setSpanduk(`${rencana.galat.size} sel perlu diperbaiki (bertanda merah). Tidak ada yang dikirim.`);
            gambarTabel();
            gambarBar();
            return;
        }
        if (rencana.langkah.length === 0) {
            setSpanduk('Tidak ada perubahan untuk dikirim.');
            gambarTabel();
            gambarBar();
            return;
        }
        if (hash === undefined) {
            setSpanduk('Hash draf belum terbaca. Muat ulang, lalu coba lagi.', 'galat', { label: 'Muat ulang', jalankan: () => void segarkan() });
            return;
        }
        const perluKonfirmasi = rencana.langkah.filter((l) => l.konfirmasiKolom);
        if (perluKonfirmasi.length > 0) {
            const lanjut = await dialog.tanya(akar, {
                judul: 'Kolom yang perlu konfirmasi',
                teks: 'Kolom di bawah ini ditandai perlu konfirmasi. Lanjutkan hanya bila kamu yakin nilainya benar.',
                daftar: perluKonfirmasi.map((l) => l.label),
                labelYa: 'Saya yakin, simpan',
                labelBatal: 'Batal',
                bahaya: true,
            });
            if (!lanjut || disposed || sibuk || versi === undefined || !bisaDisunting(versi)) {
                return;
            }
        }

        const id = versi.id;
        const alasan = inputAlasan.value.trim();
        const dikirim = new Map(edits);
        const hapusBilaSama = (kunci: string): void => {
            // A cell typed over while the request was in flight keeps the newer text.
            if (edits.get(kunci) === dikirim.get(kunci)) {
                edits.delete(kunci);
            }
        };
        sibuk = true;
        setSpanduk(undefined);
        gambar();
        const hasil = await kirimRencana(rencana.langkah, alasan, hash, (isi) => opsi.client.suntingSelAcuan(id, isi));
        if (disposed) {
            return;
        }
        const waktu = new Date().toLocaleTimeString('id-ID');
        for (const l of hasil.disimpan) {
            jejak.unshift({ waktu, label: l.label, teks: l.nilai === null ? '(kosong)' : String(l.nilai), alasan });
            hapusBilaSama(l.kunci);
        }
        jejak.splice(MAKS_JEJAK);
        for (const l of hasil.sudahSama) {
            hapusBilaSama(l.kunci);
        }
        for (const t of hasil.ditolak) {
            galatSel.set(t.langkah.kunci, t.pesan);
        }
        sibuk = false;
        if (hasil.berhenti !== undefined && opsi.tanganiKedaluwarsa(hasil.berhenti.error)) {
            return;
        }
        const ringkas = ringkasHasilKirim(hasil);
        const salah = hasil.berhenti !== undefined || hasil.ditolak.length > 0;
        if (hasil.berhenti?.penjelasan.muatUlang === true) {
            // The draft is not what the screen shows. Reload only when the user asks, so typed values are not replaced unseen.
            setSpanduk(ringkas, 'galat', { label: 'Muat ulang', jalankan: () => void segarkan() });
            gambar();
            return;
        }
        if (hasil.disimpan.length > 0 || hasil.berhenti !== undefined) {
            await segarkan();
            if (!disposed) {
                gambarTabel();
            }
        }
        if (!disposed) {
            setSpanduk(ringkas, salah ? 'galat' : 'ok');
            gambar();
        }
    }

    async function bukaRiwayat(kunci: string): Promise<void> {
        const lembarTerbaca = lembarSkema();
        if (versi === undefined || lembarTerbaca === undefined) {
            return;
        }
        let ketemu: { lembar: ILembarAcuan; kunciBaris: string; kolom: IKolomAcuan } | undefined;
        for (const b of lembarTerbaca.baris) {
            for (const k of lembarTerbaca.lembar.kolom) {
                if (kunciSel(lembarTerbaca.lembar.kode, b.kunci, k.kode) === kunci) {
                    ketemu = { lembar: lembarTerbaca.lembar, kunciBaris: b.kunci, kolom: k };
                }
            }
        }
        if (ketemu === undefined) {
            return;
        }
        panelSel = ketemu;
        gambarRiwayat('memuat');
        const sasaran = panelSel;
        try {
            const hasil = await opsi.client.riwayatSelAcuan(versi.id, sasaran.lembar.kode, sasaran.kunciBaris, sasaran.kolom.kode);
            if (panelSel === sasaran && !disposed) {
                gambarRiwayat(hasil);
            }
        } catch (error) {
            if (opsi.tanganiKedaluwarsa(error) || disposed) {
                return;
            }
            if (panelSel === sasaran) {
                gambarRiwayat(`Riwayat gagal dimuat. ${pesanGalatAkun(error)}`);
            }
        }
    }

    // ----- events -----

    pilihPaketEl.addEventListener('change', () => void pilihPaketBaru(pilihPaketEl.value));
    pilihVersiEl.addEventListener('change', () => void pilihVersiBaru(Number(pilihVersiEl.value)));
    muatUlang.addEventListener('click', () => {
        void (async () => {
            if (!(await tanyaBuangUbah())) {
                return;
            }
            edits.clear();
            galatSel = new Map();
            setSpanduk(undefined);
            await (paket === undefined ? muatDaftar() : Promise.all([muatDaftar(), segarkan()]));
        })();
    });
    tombolDraf.addEventListener('click', () => void buatDraf());
    tombolBuang.addEventListener('click', () => void buangDraf());
    tombolSimpan.addEventListener('click', () => void simpan());
    tombolBatalUbah.addEventListener('click', () => {
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        gambarTabel();
        gambarBar();
    });
    tombolSpanduk.addEventListener('click', () => aksiSpanduk?.());
    badan.addEventListener('click', (e) => {
        const sasaran = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-riwayat]') : null;
        if (sasaran?.dataset.riwayat !== undefined) {
            void bukaRiwayat(sasaran.dataset.riwayat);
        }
    });
    inputAlasan.addEventListener('input', () => {
        galatAlasan.textContent = '';
    });

    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                paket = undefined;
                versi = undefined;
                terbaca = [];
                edits.clear();
            }
            gambar();
        },
        aktif() {
            if (!sudahDimuat || tahap === 'gagal' || tahap === 'tertutup') {
                void muatDaftar();
            }
        },
        dispose() {
            disposed = true;
            urutan += 1;
            dialog.batalkanSemua();
        },
    };
}
