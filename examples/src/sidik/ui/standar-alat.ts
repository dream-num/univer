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

/**
 * "Standar & acuan per alat": a list of instruments on the left; opening one shows two tabs. "Standar" is one
 * Excel-like sheet of the standards linked to the instrument (identity editable in place, link add, remove, reorder).
 * "Koreksi" is the Data Acuan package of the instrument (the Data Acuan screen, embedded). Simpan shows what would
 * change, asks for a short reason and takes effect at once. Standards belong to PT Sidik.
 */

import { CommandType } from '@univerjs/core';
import type { IStudioClient } from '../api/client';
import type { IAlatStandarDetail, IAlatStandarRingkas, IStandar } from '../api/tipe';
import type { IBarisStandar } from '../standar-alat-logika';
import type { IAcuan, IAcuanOpsi } from './acuan';
import type { IHalaman, StateMasuk } from './tipe';
import type { IUniverData } from './univer-host';
import { perintahDitolak } from '../acuan-lembar';
import { bolehKelolaAkun, pesanGalatAkun, TEKS_AKUN_TERTUTUP } from '../akun-logika';
import { button, el, icon } from '../dom';
import { tanggalSah } from '../pengesahan-logika';
import { bangunBukuStandar, ID_LEMBAR_STANDAR, selStandarBisaDiedit } from '../standar-alat-lembar';
import {
    barisDariMatriks,
    barisDariStandar,
    barisDariTertaut,
    bodyTautan,
    CATATAN_IDENTITAS_BERSAMA,
    CATATAN_STANDAR,
    geserBaris,
    KOLOM_STATUS,
    labelPilihanStandar,
    matriksStandar,
    periksaAlasanStandar,
    pesanTautan,
    standarBisaDitautkan,
    susunRencanaStandar,
    teksBarisTakTerdaftar,
    teksSumberStandar,
} from '../standar-alat-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export const JUDUL_STANDAR_ALAT = 'Standar & acuan per alat';

export interface IStandarAlatOpsi {
    client: Pick<IStudioClient, 'daftarAlatStandar' | 'detailAlatStandar' | 'aturStandarAlat' | 'standar' | 'ubahStandar' | 'gantiStandar'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Makes a Univer instance inside this element (the one the Data Acuan screen uses). */
    buatUniver: (host: HTMLElement) => IUniverData;
    /** The Data Acuan screen of the Koreksi tab, made in embedded mode. */
    buatAcuan: (tambahan: Pick<IAcuanOpsi, 'tertanam' | 'onBerlaku'>) => IAcuan;
}

export interface IStandarAlat extends IHalaman {
    /** The screen was opened: read the instrument list. */
    aktif: () => void;
    setTema: (gelap: boolean) => void;
}

type Tab = 'standar' | 'koreksi';

export function createStandarAlat(opsi: IStandarAlatOpsi): IStandarAlat {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-standar-alat');

    // ----- header -----
    const kepala = el('div', 'sidik-kelola-kepala');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_STANDAR_ALAT);
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Refresh', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(judul, status, muatUlang);
    const catatan = el('p', 'sidik-acuan-catatan sidik-kecil', CATATAN_STANDAR);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(ikonSpanduk, teksSpanduk);

    // ----- list of instruments -----
    const kolomDaftar = el('nav', 'sidik-standar-daftar');
    kolomDaftar.setAttribute('aria-label', 'Alat');
    const inputCari = el('input');
    inputCari.type = 'search';
    inputCari.placeholder = 'Cari alat';
    inputCari.setAttribute('aria-label', 'Cari alat');
    const isiDaftar = el('div', 'sidik-standar-daftar-isi');
    kolomDaftar.append(inputCari, isiDaftar);

    // ----- the instrument -----
    const panel = el('section', 'sidik-standar-panel');
    const judulAlat = el('div', 'sidik-judul-kecil');
    const barTab = el('div', 'sidik-acuan-tab-baris');
    barTab.setAttribute('role', 'group');
    barTab.setAttribute('aria-label', 'Bagian alat');
    const tombolTabStandar = button('Standar', 'sidik-tombol sidik-kecil-tombol');
    const tombolTabKoreksi = button('Koreksi', 'sidik-tombol-garis sidik-kecil-tombol');
    barTab.append(tombolTabStandar, tombolTabKoreksi);

    const isiStandar = el('div', 'sidik-standar-isi');
    const alat = el('div', 'sidik-standar-alat-baris');
    const tombolTautkan = button('Tambah standar', 'sidik-tombol-garis sidik-kecil-tombol');
    const tombolNaik = button('Naik', 'sidik-tombol-garis sidik-kecil-tombol');
    const tombolTurun = button('Turun', 'sidik-tombol-garis sidik-kecil-tombol');
    const tombolLepas = button('Hapus dari alat', 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya');
    const tombolGanti = button('Ganti standar', 'sidik-tombol-garis sidik-kecil-tombol');
    const teksBaris = el('span', 'sidik-kecil sidik-teks2', 'Pilih satu baris di lembar, lalu geser atau hapus.');
    alat.append(tombolTautkan, tombolNaik, tombolTurun, tombolLepas, tombolGanti, teksBaris);
    const infoLembar = el('div', 'sidik-acuan-lembar-info sidik-kecil');
    infoLembar.setAttribute('aria-live', 'polite');
    const lembarHost = el('div', 'sidik-standar-lembar-host');
    const infoTakTerdaftar = el('p', 'sidik-kecil sidik-teks2');
    const kosongStandar = el('div', 'sidik-kosong');
    const barSimpan = el('div', 'sidik-acuan-simpan');
    const teksUbah = el('span', 'sidik-kecil sidik-teks2');
    teksUbah.setAttribute('aria-live', 'polite');
    const inputAlasan = el('input');
    inputAlasan.type = 'text';
    inputAlasan.placeholder = 'Alasan (minimal 10 huruf, masuk catatan audit)';
    inputAlasan.setAttribute('aria-label', 'Alasan perubahan');
    inputAlasan.maxLength = 500;
    inputAlasan.autocomplete = 'off';
    const galatAlasan = el('span', 'sidik-kecil sidik-acuan-galat');
    const tombolSimpan = button('Save', 'sidik-tombol sidik-kecil-tombol');
    const tombolBuang = button('Buang perubahan', 'sidik-tombol-garis sidik-kecil-tombol');
    barSimpan.append(teksUbah, inputAlasan, galatAlasan, tombolSimpan, tombolBuang);
    isiStandar.append(alat, infoLembar, lembarHost, kosongStandar, infoTakTerdaftar, barSimpan);

    const isiKoreksi = el('div', 'sidik-standar-isi');
    isiKoreksi.hidden = true;
    const acuan = opsi.buatAcuan({ tertanam: true, onBerlaku: () => void muatDaftar(true) });
    const kosongKoreksi = el('div', 'sidik-kosong');
    kosongKoreksi.append(icon(IKON.dataset, 36), el('p', 'sidik-judul-besar', 'Alat ini belum punya paket koreksi.'));
    kosongKoreksi.hidden = true;
    isiKoreksi.append(acuan.el, kosongKoreksi);

    const kosongPanel = el('div', 'sidik-kosong');
    kosongPanel.append(icon(IKON.dataset, 36), el('p', 'sidik-judul-besar', 'Pilih alat di sebelah kiri.'));
    panel.append(kosongPanel);

    const badan = el('div', 'sidik-standar-badan');
    badan.append(kolomDaftar, panel);
    akar.append(kepala, catatan, spanduk, badan);

    // ----- state -----
    let state: StateMasuk | undefined;
    let disposed = false;
    let sudahDimuat = false;
    let sibuk = false;
    let urutan = 0;
    let daftar: IAlatStandarRingkas[] = [];
    let kodeAktif: string | undefined;
    let detail: IAlatStandarDetail | undefined;
    /** The working copy of the rows: what the sheet shows. */
    let kini: IBarisStandar[] = [];
    let tab: Tab = 'standar';
    let semuaStandar: IStandar[] | undefined;
    let temaGelap = false;
    let univer: IUniverData | undefined;
    let bukuAda = false;
    let sedangMenulis = false;
    let waktuSinkron: ReturnType<typeof setTimeout>[] = [];
    let urutanLembar = 0;
    let infoSampai = 0;

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat'): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
    }

    function gagal(error: unknown, awalan: string): void {
        if (opsi.tanganiKedaluwarsa(error)) {
            return;
        }
        setSpanduk(`${awalan} ${pesanTautan(error) ?? pesanGalatAkun(error)}`);
    }

    function catatInfo(teks: string): void {
        infoLembar.textContent = teks;
        infoSampai = Date.now() + 6000;
    }

    // ----- sheet -----

    function tulis(kerja: () => void): void {
        sedangMenulis = true;
        try {
            kerja();
        } finally {
            sedangMenulis = false;
        }
    }

    function hentikanSinkron(): void {
        for (const t of waktuSinkron) {
            clearTimeout(t);
        }
        waktuSinkron = [];
    }

    function jadwalSinkron(): void {
        hentikanSinkron();
        waktuSinkron = [setTimeout(() => sinkron(), 120), setTimeout(() => sinkron(), 700)];
    }

    function pastikanUniver(): IUniverData {
        if (univer !== undefined) {
            return univer;
        }
        const baru = opsi.buatUniver(lembarHost);
        baru.api.addEvent(baru.api.Event.BeforeSheetEditStart, (params) => {
            if (sibuk || !boleh() || !selStandarBisaDiedit(params.row, params.column, kini.length)) {
                params.cancel = true;
                catatInfo('Sel ini tidak bisa diubah di sini (judul dan status terkunci).');
            }
        });
        // Rows, columns and tabs are not changed in the sheet: the buttons above it link, remove and move rows.
        baru.api.addEvent(baru.api.Event.BeforeCommandExecute, (params) => {
            if (params.type !== CommandType.COMMAND || sedangMenulis) {
                return;
            }
            const alasan = perintahDitolak(params.id, sibuk || !bukuAda);
            if (alasan !== undefined) {
                params.cancel = true;
                catatInfo(alasan);
            }
        });
        baru.api.addEvent(baru.api.Event.SheetValueChanged, () => {
            if (!sedangMenulis) {
                jadwalSinkron();
            }
        });
        if (temaGelap) {
            baru.api.toggleDarkMode(true);
        }
        univer = baru;
        return baru;
    }

    function lembarStandar() {
        return univer?.api.getActiveWorkbook()?.getSheetBySheetId(ID_LEMBAR_STANDAR) ?? undefined;
    }

    /** Reads the sheet into the working rows; the title row and the status column that a paste changed are put back. */
    function sinkron(): void {
        const sheet = lembarStandar();
        if (sheet === undefined || !bukuAda || detail === undefined || sibuk) {
            return;
        }
        const matriks = sheet.getRange(0, 0, kini.length + 1, KOLOM_STATUS + 1).getValues() as unknown[][];
        kini = barisDariMatriks(matriks, kini);
        const asli = matriksStandar(kini);
        const rusak: Array<[number, number]> = [];
        asli.forEach((baris, r) => {
            baris.forEach((teks, c) => {
                if ((r === 0 || c >= KOLOM_STATUS) && String(matriks[r]?.[c] ?? '') !== teks) {
                    rusak.push([r, c]);
                }
            });
        });
        if (rusak.length > 0) {
            tulis(() => {
                for (const [r, c] of rusak) {
                    sheet.getRange(r, c).setValue(asli[r][c]);
                }
            });
            catatInfo('Judul dan status terkunci, dikembalikan ke semula.');
        } else if (Date.now() > infoSampai) {
            infoLembar.textContent = '';
        }
        gambarBar();
    }

    function tutupBuku(): void {
        hentikanSinkron();
        const wb = univer?.api.getActiveWorkbook();
        if (univer !== undefined && wb !== null && wb !== undefined) {
            univer.api.disposeUnit(wb.getId());
        }
        bukuAda = false;
    }

    function lepasUniver(): void {
        tutupBuku();
        univer?.lepas();
        univer = undefined;
    }

    /** The sheet is made again from the working rows (after a link, a move, a save or a load). */
    async function pasangLembar(): Promise<void> {
        if (disposed || detail === undefined || tab !== 'standar') {
            return;
        }
        if (kini.length === 0) {
            tutupBuku();
            lembarHost.hidden = true;
            return;
        }
        lembarHost.hidden = false;
        if (akar.getClientRects().length === 0) {
            // The screen is not on show: `aktif` tries again when it is opened.
            return;
        }
        urutanLembar += 1;
        const saya = urutanLembar;
        const ubah = boleh();
        const buku = bangunBukuStandar(kini, ubah, matriksStandar(kini));
        try {
            const { api } = pastikanUniver();
            tutupBuku();
            const fb = api.createWorkbook(buku.data);
            if (!ubah) {
                try {
                    await fb.getWorkbookPermission().setMode('viewer');
                } catch (error) {
                    api.disposeUnit(fb.getId());
                    throw error;
                }
            }
            if (saya !== urutanLembar || disposed) {
                return;
            }
            bukuAda = true;
            infoLembar.textContent = '';
        } catch (error) {
            if (saya === urutanLembar && !disposed) {
                lepasUniver();
                setSpanduk(`Lembar Standar tidak bisa dibuka. ${error instanceof Error ? error.message : ''}`.trim());
            }
        }
    }

    function barisDipilih(): number | undefined {
        const rentang = lembarStandar()?.getSelection()?.getActiveRange();
        if (rentang === undefined || rentang === null) {
            return undefined;
        }
        const r = rentang.getRow() - 1;
        return r >= 0 && r < kini.length ? r : undefined;
    }

    // ----- drawing -----

    function adaUbah(): boolean {
        if (detail === undefined) {
            return false;
        }
        const r = susunRencanaStandar(detail.standar, kini);
        return r.identitas.length > 0 || r.tautanBerubah;
    }

    function gambarBar(): void {
        const izin = boleh() && detail !== undefined;
        barSimpan.hidden = !izin;
        alat.hidden = !izin;
        const r = detail === undefined ? undefined : susunRencanaStandar(detail.standar, kini);
        const ada = r !== undefined && (r.identitas.length > 0 || r.tautanBerubah);
        teksUbah.textContent = r === undefined || !ada ? 'Belum ada perubahan.' : r.ringkasan.length === 1 ? r.ringkasan[0] : `${r.ringkasan.length} perubahan belum disimpan.`;
        tombolSimpan.disabled = sibuk || !ada;
        tombolBuang.disabled = sibuk || !ada;
        inputAlasan.disabled = sibuk;
        for (const t of [tombolTautkan, tombolNaik, tombolTurun, tombolLepas, tombolGanti]) {
            t.disabled = sibuk;
        }
    }

    function gambarDaftar(): void {
        const cari = inputCari.value.trim().toLowerCase();
        const tampil = daftar.filter((a) => cari === '' || a.nama.toLowerCase().includes(cari) || a.kode.toLowerCase().includes(cari));
        if (tampil.length === 0) {
            if (daftar.length === 0 && sudahDimuat) {
                // Dead end before: an empty list with no next step. Say where instruments come from and offer a reload.
                const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
                muatUlang.disabled = sibuk;
                muatUlang.addEventListener('click', () => void muatDaftar());
                isiDaftar.replaceChildren(
                    el('p', 'sidik-judul-besar', 'Belum ada alat standar.'),
                    el('p', 'sidik-kecil sidik-teks2', 'Alat muncul di sini setelah data alat dimasukkan lewat Import Excel master di Studio.'),
                    muatUlang
                );
                return;
            }
            isiDaftar.replaceChildren(el('p', 'sidik-kecil sidik-teks2', daftar.length === 0 ? 'Memuat...' : 'Tidak ada alat yang cocok.'));
            return;
        }
        isiDaftar.replaceChildren(...tampil.map((a) => {
            const b = button('', a.kode === kodeAktif ? 'sidik-standar-butir sidik-standar-butir-aktif' : 'sidik-standar-butir');
            b.dataset.kode = a.kode;
            b.setAttribute('aria-pressed', String(a.kode === kodeAktif));
            b.append(el('span', 'sidik-standar-butir-nama', a.nama), el('span', 'sidik-kecil sidik-teks2', teksSumberStandar(a)));
            return b;
        }));
    }

    function gambarTab(): void {
        const punyaPaket = detail?.kode_paket_acuan !== null && detail?.kode_paket_acuan !== undefined;
        tombolTabKoreksi.hidden = !punyaPaket;
        tombolTabStandar.className = tab === 'standar' ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol';
        tombolTabKoreksi.className = tab === 'koreksi' ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol';
        tombolTabStandar.setAttribute('aria-pressed', String(tab === 'standar'));
        tombolTabKoreksi.setAttribute('aria-pressed', String(tab === 'koreksi'));
        isiStandar.hidden = tab !== 'standar';
        isiKoreksi.hidden = tab !== 'koreksi';
        kosongKoreksi.hidden = punyaPaket;
        acuan.el.hidden = !punyaPaket;
    }

    function gambarPanel(): void {
        status.textContent = sibuk ? 'Memuat dari server...' : '';
        if (!boleh()) {
            const kotak = el('div', 'sidik-kosong');
            kotak.append(icon(IKON.kunci, 36), el('p', 'sidik-judul-besar', TEKS_AKUN_TERTUTUP));
            panel.replaceChildren(kotak);
            return;
        }
        if (detail === undefined) {
            panel.replaceChildren(kosongPanel);
            return;
        }
        const paketInfo = detail.paket_acuan === null ? 'tanpa paket koreksi' : `paket ${detail.kode_paket_acuan ?? ''}${detail.paket_acuan.nomor_versi_aktif === null ? '' : ` · versi aktif: v${detail.paket_acuan.nomor_versi_aktif}`}`;
        judulAlat.textContent = `${detail.nama} (${detail.kode}) · ${paketInfo}`;
        panel.replaceChildren(judulAlat, barTab, isiStandar, isiKoreksi);
        gambarTab();
        kosongStandar.replaceChildren();
        if (kini.length === 0) {
            kosongStandar.hidden = false;
            kosongStandar.append(icon(IKON.dataset, 36), el('p', 'sidik-judul-besar', 'Belum ada standar tertaut. Tekan Tambah standar.'));
        } else {
            kosongStandar.hidden = true;
        }
        infoTakTerdaftar.textContent = teksBarisTakTerdaftar(detail) ?? '';
        infoTakTerdaftar.hidden = infoTakTerdaftar.textContent === '';
        gambarBar();
    }

    // ----- loading -----

    async function muatDaftar(diam = false): Promise<void> {
        if (disposed || !boleh()) {
            gambarPanel();
            return;
        }
        urutan += 1;
        const saya = urutan;
        if (!diam) {
            sibuk = true;
            gambarPanel();
        }
        try {
            const hasil = await opsi.client.daftarAlatStandar();
            if (saya !== urutan || disposed) {
                return;
            }
            daftar = hasil;
            sudahDimuat = true;
        } catch (error) {
            if (saya === urutan && !disposed) {
                gagal(error, 'Daftar alat gagal dimuat.');
            }
        }
        if (saya === urutan && !disposed) {
            sibuk = false;
            gambarDaftar();
            gambarPanel();
        }
    }

    function terapkanDetail(hasil: IAlatStandarDetail): void {
        detail = hasil;
        kini = hasil.standar.map(barisDariTertaut);
    }

    async function muatDetail(kode: string): Promise<void> {
        sibuk = true;
        gambarPanel();
        try {
            const hasil = await opsi.client.detailAlatStandar(kode);
            if (disposed || kode !== kodeAktif) {
                return;
            }
            terapkanDetail(hasil);
            sibuk = false;
            gambarPanel();
            await pasangLembar();
        } catch (error) {
            sibuk = false;
            gagal(error, 'Alat gagal dimuat.');
            gambarPanel();
        }
    }

    async function tanyaBuangUbah(): Promise<boolean> {
        sinkron();
        if (!adaUbah() || detail === undefined) {
            return true;
        }
        return dialog.tanya(akar, {
            judul: 'Buang perubahan?',
            teks: 'Ada perubahan standar yang belum disimpan dan akan hilang.',
            daftar: susunRencanaStandar(detail.standar, kini).ringkasan,
            labelYa: 'Buang perubahan',
            labelBatal: 'Back',
            bahaya: true,
        });
    }

    async function pilihAlat(kode: string): Promise<void> {
        if (kode === kodeAktif || sibuk) {
            return;
        }
        const baru = daftar.find((a) => a.kode === kode);
        if (baru === undefined || !(await tanyaBuangUbah())) {
            return;
        }
        // The Koreksi tab asks for its own unsaved cells; staying there cancels the switch.
        if (!(await acuan.bukaPaket(baru.kode_paket_acuan))) {
            return;
        }
        setSpanduk(undefined);
        kodeAktif = kode;
        detail = undefined;
        kini = [];
        tutupBuku();
        inputAlasan.value = '';
        gambarDaftar();
        await muatDetail(kode);
    }

    // ----- actions -----

    async function tautkan(): Promise<void> {
        if (detail === undefined) {
            return;
        }
        sinkron();
        if (semuaStandar === undefined) {
            try {
                semuaStandar = (await opsi.client.standar()).data;
            } catch (error) {
                gagal(error, 'Daftar standar gagal dimuat.');
                return;
            }
        }
        const bisa = standarBisaDitautkan(semuaStandar, kini);
        if (bisa.length === 0) {
            setSpanduk('Semua standar lab sudah tertaut ke alat ini.', 'ok');
            return;
        }
        const ok = await dialog.isian(akar, {
            judul: 'Tambah standar',
            pengantar: 'Pilih dari daftar standar PT Sidik. Standar baru dibuat di Kelola Data. Tautan baru berlaku setelah Simpan.',
            labelKirim: 'Tambah',
            fields: [{ nama: 'standar', label: 'Standar', jenis: 'pilih', wajib: true, pilihan: bisa.map((s) => ({ nilai: String(s.id), label: labelPilihanStandar(s) })) }],
            kirim: async (nilai) => {
                const dipilih = bisa.find((s) => String(s.id) === nilai.standar);
                if (dipilih === undefined) {
                    return { galat: { standar: 'Pilih satu standar.' } };
                }
                kini = [...kini, barisDariStandar(dipilih)];
                return undefined;
            },
        });
        if (ok && !disposed) {
            gambarPanel();
            await pasangLembar();
        }
    }

    async function geser(selisih: -1 | 1): Promise<void> {
        sinkron();
        const r = barisDipilih();
        if (r === undefined) {
            catatInfo('Pilih satu baris standar di lembar dulu.');
            return;
        }
        kini = geserBaris(kini, r, selisih);
        await pasangLembar();
        const ke = r + selisih;
        if (ke >= 0 && ke < kini.length) {
            lembarStandar()?.getRange(ke + 1, 0).activate();
        }
        gambarBar();
    }

    async function lepas(): Promise<void> {
        sinkron();
        const r = barisDipilih();
        if (r === undefined) {
            catatInfo('Pilih satu baris standar di lembar dulu.');
            return;
        }
        const nama = kini[r].nama;
        const ya = await dialog.tanya(akar, {
            judul: 'Hapus standar dari alat ini?',
            teks: `${nama} tidak lagi muncul di lembar kerja alat ini setelah Simpan. Standarnya sendiri tidak dihapus.`,
            labelYa: 'Hapus',
            labelBatal: 'Cancel',
            bahaya: true,
        });
        if (!ya || disposed) {
            return;
        }
        kini = kini.filter((_, i) => i !== r);
        gambarPanel();
        await pasangLembar();
    }

    /**
     * Replaces the selected standard everywhere at once: the server makes a new standard from the typed fields, moves
     * every instrument that linked the old one, and retires the old one. Old sessions and certificates keep the old.
     */
    async function ganti(): Promise<void> {
        if (detail === undefined || kodeAktif === undefined) {
            return;
        }
        sinkron();
        const r = barisDipilih();
        if (r === undefined) {
            catatInfo('Pilih satu baris standar di lembar dulu.');
            return;
        }
        if (adaUbah()) {
            setSpanduk('Simpan atau buang perubahan yang belum tersimpan dulu, baru ganti standar.');
            return;
        }
        const lama = kini[r];
        const kode = kodeAktif;
        const ok = await dialog.isian(akar, {
            judul: `Ganti standar ${lama.nama}`,
            pengantar: 'Standar baru menggantikan yang lama di semua alat. Sesi dan sertifikat lama tidak berubah.',
            labelKirim: 'Ganti sekarang',
            fields: [
                { nama: 'nama', label: 'Nama', jenis: 'teks', nilai: lama.nama, wajib: true },
                { nama: 'no_sertifikat', label: 'No. sertifikat', jenis: 'teks', nilai: lama.no_sertifikat },
                { nama: 'berlaku_sampai', label: 'Berlaku sampai', jenis: 'teks', nilai: lama.berlaku_sampai, bantuan: 'Format 2027-12-31. Kosong = tanpa tanggal.' },
                { nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Minimal 10 huruf, masuk catatan audit.' },
            ],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanStandar(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                const nama = (nilai.nama ?? '').trim();
                if (nama === '') {
                    return { galat: { nama: 'Nama wajib diisi.' } };
                }
                const tanggal = (nilai.berlaku_sampai ?? '').trim();
                if (tanggal !== '' && !tanggalSah(tanggal)) {
                    return { galat: { berlaku_sampai: 'Tanggal harus berbentuk 2027-12-31.' } };
                }
                const sertifikat = (nilai.no_sertifikat ?? '').trim();
                return cobaKirim(
                    async () => {
                        await opsi.client.gantiStandar(lama.standard_id, { nama, no_sertifikat: sertifikat === '' ? null : sertifikat, berlaku_sampai: tanggal === '' ? null : tanggal }, alasan);
                    },
                    opsi.tanganiKedaluwarsa,
                    ['nama', 'no_sertifikat', 'berlaku_sampai', 'alasan']
                );
            },
        });
        if (!ok || disposed || kode !== kodeAktif) {
            return;
        }
        semuaStandar = undefined;
        setSpanduk('Standar diganti dan berlaku sekarang di semua perangkat.', 'ok');
        await muatDetail(kode);
        void muatDaftar(true);
    }

    async function buangUbah(): Promise<void> {
        if (detail === undefined) {
            return;
        }
        terapkanDetail(detail);
        setSpanduk(undefined);
        gambarPanel();
        await pasangLembar();
    }

    async function simpan(): Promise<void> {
        if (sibuk || detail === undefined || kodeAktif === undefined) {
            return;
        }
        const kode = kodeAktif;
        sinkron();
        const r = susunRencanaStandar(detail.standar, kini);
        if (r.galat.size > 0) {
            const [baris, pesan] = [...r.galat][0];
            setSpanduk(`Baris ${baris + 2} (${kini[baris]?.nama ?? ''}): ${pesan}${r.galat.size > 1 ? ` Dan ${r.galat.size - 1} baris lain.` : ''}`);
            return;
        }
        if (r.identitas.length === 0 && !r.tautanBerubah) {
            setSpanduk('Tidak ada perubahan untuk disimpan.');
            return;
        }
        const alasan = inputAlasan.value.trim();
        const salah = periksaAlasanStandar(alasan);
        galatAlasan.textContent = salah ?? '';
        if (salah !== null) {
            inputAlasan.focus();
            return;
        }
        const ya = await dialog.tanya(akar, {
            judul: `Simpan perubahan standar ${detail.nama}?`,
            teks: `Yang berikut berlaku sekarang juga. ${r.identitas.length > 0 ? `${CATATAN_IDENTITAS_BERSAMA} ` : ''}Alasan: ${alasan}`,
            daftar: r.ringkasan,
            labelYa: 'Simpan dan berlaku',
            labelBatal: 'Belum',
        });
        if (!ya || disposed || detail === undefined || kode !== kodeAktif) {
            return;
        }
        sibuk = true;
        setSpanduk(undefined);
        gambarBar();
        const selesai: string[] = [];
        try {
            for (const p of r.identitas) {
                await opsi.client.ubahStandar(p.standard_id, p.isi);
                selesai.push(p.nama);
            }
            const hasil = r.tautanBerubah ? await opsi.client.aturStandarAlat(kode, bodyTautan(kini, alasan)) : await opsi.client.detailAlatStandar(kode);
            if (disposed || kode !== kodeAktif) {
                return;
            }
            terapkanDetail(hasil);
            semuaStandar = undefined;
            inputAlasan.value = '';
            sibuk = false;
            setSpanduk('Tersimpan dan berlaku sekarang.', 'ok');
            gambarPanel();
            await pasangLembar();
            void muatDaftar(true);
        } catch (error) {
            sibuk = false;
            if (disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            const sebagian = selesai.length > 0 ? ` Sudah tersimpan: ${selesai.join(', ')}.` : '';
            setSpanduk(`Simpan gagal. ${pesanTautan(error) ?? pesanGalatAkun(error)}${sebagian}`);
            // The server's state is what counts: the screen shows it again, so nothing looks saved that is not.
            try {
                terapkanDetail(await opsi.client.detailAlatStandar(kode));
                semuaStandar = undefined;
                gambarPanel();
                await pasangLembar();
            } catch {
                gambarPanel();
            }
        }
    }

    function ubahTab(baru: Tab): void {
        if (baru === tab) {
            return;
        }
        if (baru === 'standar') {
            sinkron();
        }
        tab = baru;
        gambarTab();
        if (baru === 'koreksi') {
            acuan.aktif();
        } else {
            void pasangLembar();
        }
    }

    // ----- events -----

    isiDaftar.addEventListener('click', (e) => {
        const sasaran = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-kode]') : null;
        if (sasaran?.dataset.kode !== undefined) {
            void pilihAlat(sasaran.dataset.kode);
        }
    });
    inputCari.addEventListener('input', gambarDaftar);
    muatUlang.addEventListener('click', () => {
        void (async () => {
            if (!(await tanyaBuangUbah())) {
                return;
            }
            const kode = kodeAktif;
            await muatDaftar();
            if (kode !== undefined && !disposed) {
                await muatDetail(kode);
            }
        })();
    });
    tombolTabStandar.addEventListener('click', () => ubahTab('standar'));
    tombolTabKoreksi.addEventListener('click', () => ubahTab('koreksi'));
    tombolTautkan.addEventListener('click', () => void tautkan());
    tombolNaik.addEventListener('click', () => void geser(-1));
    tombolTurun.addEventListener('click', () => void geser(1));
    tombolLepas.addEventListener('click', () => void lepas());
    tombolGanti.addEventListener('click', () => void ganti());
    tombolSimpan.addEventListener('click', () => void simpan());
    tombolBuang.addEventListener('click', () => void buangUbah());
    inputAlasan.addEventListener('input', () => {
        galatAlasan.textContent = '';
    });

    gambarDaftar();
    gambarPanel();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            acuan.perbarui(baru);
            if (!boleh()) {
                kodeAktif = undefined;
                detail = undefined;
                kini = [];
                lepasUniver();
            }
            gambarPanel();
        },
        aktif() {
            if (!sudahDimuat) {
                void muatDaftar();
            } else if (tab === 'standar') {
                void pasangLembar();
            } else {
                acuan.aktif();
            }
        },
        setTema(gelap) {
            temaGelap = gelap;
            univer?.api.toggleDarkMode(gelap);
            acuan.setTema(gelap);
        },
        dispose() {
            disposed = true;
            urutan += 1;
            urutanLembar += 1;
            dialog.batalkanSemua();
            hentikanSinkron();
            lepasUniver();
            acuan.dispose?.();
        },
    };
}
