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

import type { IGridAlat } from '../alat-grid';
import type { IStudioClient } from '../api/client';
import type { IAlat, IHalamanAlat } from '../api/tipe';
import type { IUniverData } from './data';
import type { IDialogKonfirmasi } from './dialog-konfirmasi';
import type { IHalaman, StateMasuk } from './tipe';
import {
    ambilMasukanAlat,
    bolehKelolaAlat,
    JUDUL_ALAT,
    JUMLAH_BARIS_BARU,
    kirimRencanaAlat,
    lapisanSesudahKirimAlat,
    PER_HALAMAN_ALAT,
    pesanGalatAlat,
    rencanaAlat,
    ringkasHalaman,
    ringkasHasilAlat,
    selBisaDieditAlat,
    susunanUtuhAlat,
    susunGridAlat,
    TEKS_SUSUNAN_ALAT_BERUBAH,
    TEKS_TIDAK_ADA_ISIAN,
    teksKonfirmasiHapus,
} from '../alat-grid';
import { bangunBukuAlat } from '../alat-lembar';
import { badge, button, el, icon } from '../dom';
import { tanyaKonfirmasi } from './dialog-konfirmasi';
import { IKON } from './ikon';
import { pasangTelusurSel } from './telusur-sel';
import { buatTombolUnduh } from './unduh-xlsx';

export interface IAlatOpsi {
    client: Pick<IStudioClient, 'alat' | 'tambahAlat' | 'ubahAlat' | 'hapusAlat'>;
    /** Makes a Univer instance inside this element. The element is on screen and has its size. */
    buatUniver: (host: HTMLElement) => IUniverData;
    /** A 401 or a 426 moves the whole Studio to the sign in or the "update" screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IAlatLayar extends IHalaman {
    /** The screen was opened: read the list from the server. */
    aktif: () => void;
    /** Light or dark, the same as the rest of Studio. */
    setTema: (gelap: boolean) => void;
}

export const JUDUL_LAYAR_ALAT = 'Alat';
export const PENGANTAR_LAYAR_ALAT
    = 'Daftar alat dari server. Kolom abu-abu hanya dibaca. Isi baris kosong di atas untuk menambah alat, ubah kolom kuning untuk mengubah, atau ketik "hapus" di kolom Hapus untuk menghapus. Tekan Kirim perubahan. Server yang memutuskan dan menolak isian yang salah per kolom.';
export const TEKS_ALAT_TERTUTUP = 'Hanya Super Admin yang boleh mengelola alat.';
export const TEKS_ALAT_GAGAL = 'Daftar alat gagal dimuat.';
export const TEKS_ALAT_KOSONG = 'Belum ada alat di server. Isi baris kosong untuk menambah.';
export const TEKS_HAPUS_DIBATALKAN = 'Hapus dibatalkan. Tidak ada yang dikirim.';

/** The most empty rows a user can ask for on one page. A bigger batch belongs in an import, not in this grid. */
export const MAKS_BARIS_BARU = 50;

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada' | 'tertutup';

/** A key `baru-N`: a row that does not exist on the server yet. */
function kunciBaru(kunci: string): boolean {
    return kunci.startsWith('baru-');
}

/**
 * The "Alat" screen: the equipment list as an Excel style grid (Univer). The server columns are read only. The user adds
 * a row in an empty line, changes the yellow columns of an equipment, or types "hapus" in the Hapus column; all of it is sent
 * only when the user presses send, one request per row. The server decides every rule and the screen shows what it answers.
 * Studio calculates nothing here. Only a Super Admin opens it, and the server checks the role again on every call.
 */
export function createAlat(opsi: IAlatOpsi): IAlatLayar {
    const akar = el('div', 'sidik-data sidik-alat');

    const bar = el('div', 'sidik-data-bar');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_LAYAR_ALAT);
    const wadahLencana = el('span');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const tambahBaris = button('Tambah baris', 'sidik-tombol-garis sidik-kecil-tombol');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const kirim = button('Kirim perubahan', 'sidik-tombol sidik-kecil-tombol');
    const unduh = buatTombolUnduh({
        ambil: () => (bukuAda ? univer?.api.getActiveWorkbook()?.save() : undefined),
        nama: () => 'alat',
        lapor: (teks) => {
            teksStatus = teks;
            gambar();
        },
    });
    bar.append(judul, wadahLencana, status, unduh, tambahBaris, muatUlang, kirim);

    const pengantar = el('p', 'sidik-pengantar sidik-data-pengantar', PENGANTAR_LAYAR_ALAT);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-data-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const badan = el('div', 'sidik-data-badan');
    const lembarHost = el('div', 'sidik-data-lembar');
    const lapis = el('div', 'sidik-data-lapis');
    badan.append(lembarHost, lapis);

    const halamanBar = el('div', 'sidik-alat-halaman');
    const sebelum = button('Sebelumnya', 'sidik-tombol-garis sidik-kecil-tombol');
    const ringkasan = el('span', 'sidik-kecil sidik-teks2');
    ringkasan.setAttribute('aria-live', 'polite');
    const berikut = button('Berikutnya', 'sidik-tombol-garis sidik-kecil-tombol');
    halamanBar.append(sebelum, ringkasan, berikut);

    akar.append(bar, pengantar, spanduk, badan, halamanBar);

    let state: StateMasuk | undefined;
    let univer: IUniverData | undefined;
    let telusur: { dispose: () => void } | undefined;
    let daftar: IAlat[] = [];
    let halamanData: IHalamanAlat | undefined;
    let halaman = 1;
    let jumlahBaru = JUMLAH_BARIS_BARU;
    let grid: IGridAlat = susunGridAlat([], {}, JUMLAH_BARIS_BARU);
    let bukuAda = false;
    let tahap: Tahap = 'kosong';
    let hasilTeks: ReadonlyMap<string, string> = new Map();
    let kolomGalat: ReadonlyMap<string, readonly number[]> = new Map();
    let teksStatus = '';
    let galatSpanduk: string | undefined;
    let sibuk = false;
    let mengirim = false;
    let urutan = 0;
    let disposed = false;
    let dialogAktif: IDialogKonfirmasi | undefined;

    function boleh(): boolean {
        return bolehKelolaAlat(state?.izin);
    }

    function pastikanUniver(): IUniverData {
        if (univer !== undefined) {
            return univer;
        }
        const baru = opsi.buatUniver(lembarHost);
        // Typing in a server column, a title or a row below the list does not start. A paste, a fill or a delete can still
        // reach those cells; the send refuses then (`susunanUtuhAlat`), so that is the check that decides.
        baru.api.addEvent(baru.api.Event.BeforeSheetEditStart, (params) => {
            if (sibuk || !boleh() || !selBisaDieditAlat(params.row, params.column, grid.baris.length, grid.jumlahBaru, true)) {
                params.cancel = true;
            }
        });
        telusur = pasangTelusurSel({ univerAPI: baru.api, wadah: badan, wadahTombol: bar, tombolSebelum: tambahBaris });
        univer = baru;
        return baru;
    }

    /** The whole grid as the sheet holds it now (titles and rows). Undefined when no workbook is open. */
    function bacaSheet(): unknown[][] | undefined {
        const lembar = univer?.api.getActiveWorkbook()?.getActiveSheet();
        if (lembar === undefined || !bukuAda) {
            return undefined;
        }
        return lembar.getRange(0, 0, grid.baris.length + 1, JUDUL_ALAT.length).getValues();
    }

    function tutupBuku(): void {
        const api = univer?.api;
        const lama = api?.getActiveWorkbook();
        if (api !== undefined && lama) {
            api.disposeUnit(lama.getId());
        }
        bukuAda = false;
    }

    /** Replaces the workbook of the sheet with the grid of this page. The grid only opens for a Super Admin. */
    function pasang(isi: IAlat[], lapisan: { masukan: ReadonlyMap<string, readonly string[]> }): void {
        const { api } = pastikanUniver();
        tutupBuku();
        grid = susunGridAlat(isi, { masukan: lapisan.masukan, hasil: hasilTeks, kolomGalat }, jumlahBaru);
        api.createWorkbook(bangunBukuAlat(grid, true));
        bukuAda = true;
    }

    function gambarLapis(): void {
        if (tahap === 'ada') {
            lapis.hidden = true;
            return;
        }
        lapis.hidden = false;
        if (tahap === 'tertutup') {
            const kotak = el('div', 'sidik-kosong');
            kotak.append(icon(IKON.server, 36), el('p', 'sidik-judul-besar', TEKS_ALAT_TERTUTUP));
            lapis.replaceChildren(kotak);
            return;
        }
        if (tahap === 'gagal') {
            const kotak = el('div', 'sidik-kosong sidik-kosong-galat');
            kotak.append(icon(IKON.awanMati, 36), el('p', 'sidik-judul-besar', TEKS_ALAT_GAGAL));
            const aksi = button('Coba lagi', 'sidik-tombol-garis');
            aksi.addEventListener('click', () => void muat());
            kotak.append(aksi);
            lapis.replaceChildren(kotak);
            return;
        }
        const kartu = el('section', 'sidik-kartu');
        for (let i = 0; i < 4; i += 1) {
            const satu = el('div', 'sidik-baris');
            const garis = el('div', 'sidik-kerangka');
            garis.style.width = '45%';
            satu.append(garis);
            kartu.append(satu);
        }
        lapis.replaceChildren(kartu);
    }

    function gambar(): void {
        const izin = boleh();
        wadahLencana.replaceChildren(izin ? badge('Bisa diubah', 'lulus') : badge('Tertutup', 'awas'));
        pengantar.hidden = !izin;
        kirim.hidden = !izin;
        tambahBaris.hidden = !izin;
        muatUlang.hidden = !izin;
        unduh.hidden = !izin || tahap !== 'ada';
        const bisaAksi = izin && !sibuk && tahap === 'ada';
        kirim.disabled = !bisaAksi;
        tambahBaris.disabled = !bisaAksi || jumlahBaru >= MAKS_BARIS_BARU;
        muatUlang.disabled = !izin || sibuk;
        halamanBar.hidden = !izin || tahap !== 'ada' || halamanData === undefined;
        sebelum.disabled = sibuk || halaman <= 1;
        berikut.disabled = sibuk || halamanData?.adaBerikut !== true;
        ringkasan.textContent = halamanData === undefined ? '' : ringkasHalaman(halamanData);
        status.textContent = teksStatus;
        status.title = teksStatus;
        spanduk.hidden = galatSpanduk === undefined;
        teksSpanduk.textContent = galatSpanduk ?? '';
        gambarLapis();
    }

    /**
     * Reads the page and draws it. What the user typed stays (by key). After a send the caller passes the input of the rows
     * that were not recorded; if the list cannot be read then, the results are still drawn on the old page.
     */
    async function muat(masukanPaksa?: ReadonlyMap<string, readonly string[]>): Promise<void> {
        if (mengirim || disposed) {
            return;
        }
        if (!boleh()) {
            tutupBuku();
            tahap = 'tertutup';
            teksStatus = '';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        // What the user typed stays, by key. A sheet that no longer matches what was loaded cannot say which row is which.
        let masukan: ReadonlyMap<string, readonly string[]> = masukanPaksa ?? new Map();
        let dibuang = false;
        if (masukanPaksa === undefined) {
            const seluruh = bacaSheet();
            if (seluruh !== undefined) {
                if (susunanUtuhAlat(seluruh, grid)) {
                    masukan = ambilMasukanAlat(grid, seluruh.slice(1));
                } else {
                    dibuang = true;
                }
            }
        }
        sibuk = true;
        galatSpanduk = undefined;
        if (tahap !== 'ada') {
            tahap = 'memuat';
        }
        teksStatus = 'Memuat dari server...';
        gambar();
        try {
            let baru = await opsi.client.alat({ page: halaman, per_page: PER_HALAMAN_ALAT });
            if (saya !== urutan || disposed) {
                return;
            }
            if (baru.data.length === 0 && baru.halaman > 1) {
                // The last equipment of the last page was deleted: step back to the last page that has rows.
                halaman = Math.max(1, baru.terakhir ?? baru.halaman - 1);
                baru = await opsi.client.alat({ page: halaman, per_page: PER_HALAMAN_ALAT });
                if (saya !== urutan || disposed) {
                    return;
                }
            }
            halaman = baru.halaman;
            halamanData = baru;
            daftar = baru.data;
            if (masukanPaksa === undefined) {
                // A plain reload: the results of an earlier send would be stale next to a fresh list.
                hasilTeks = new Map();
                kolomGalat = new Map();
            }
            pasang(daftar, { masukan });
            tahap = 'ada';
            if (masukanPaksa === undefined) {
                teksStatus = daftar.length === 0 ? TEKS_ALAT_KOSONG : `${daftar.length} alat dimuat.`;
            }
            if (dibuang) {
                galatSpanduk = 'Susunan tabel sebelumnya berubah, jadi isian di dalamnya tidak dipakai lagi.';
            } else {
                const hilang = [...masukan.keys()].filter((kunci) => !grid.kunci.includes(kunci)).length;
                if (hilang > 0) {
                    galatSpanduk = `${hilang} baris yang belum terkirim tidak ada di halaman ini, jadi isiannya tidak ikut.`;
                }
            }
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            if (opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            galatSpanduk = `Daftar gagal dimuat: ${pesanGalatAlat(error)}`;
            teksStatus = '';
            if (masukanPaksa !== undefined && bukuAda) {
                // Show what the send did on the page that is already here.
                try {
                    pasang(daftar, { masukan: masukanPaksa });
                } catch {
                    // The banner already tells the user to load again.
                }
            }
            tahap = bukuAda ? 'ada' : 'gagal';
        }
        sibuk = false;
        gambar();
    }

    /** Draws the grid again with more empty rows, and keeps what was typed. No call to the server. */
    function tambahBarisKosong(): void {
        if (sibuk || disposed || tahap !== 'ada' || !boleh() || jumlahBaru >= MAKS_BARIS_BARU) {
            return;
        }
        const seluruh = bacaSheet();
        if (seluruh === undefined || !susunanUtuhAlat(seluruh, grid)) {
            galatSpanduk = TEKS_SUSUNAN_ALAT_BERUBAH;
            gambar();
            return;
        }
        const masukan = ambilMasukanAlat(grid, seluruh.slice(1));
        jumlahBaru = Math.min(MAKS_BARIS_BARU, jumlahBaru + JUMLAH_BARIS_BARU);
        galatSpanduk = undefined;
        pasang(daftar, { masukan });
        teksStatus = `${jumlahBaru} baris kosong untuk alat baru.`;
        gambar();
    }

    /** Asks before a delete. Returns true when the user said yes. The dialog covers the screen, so nothing else can change meanwhile. */
    async function tanyaHapus(label: readonly string[]): Promise<boolean> {
        const { dialog, jawaban } = tanyaKonfirmasi(akar, {
            judul: label.length === 1 ? 'Hapus alat?' : `Hapus ${label.length} alat?`,
            teks: teksKonfirmasiHapus(label),
            daftar: label,
            labelYa: label.length === 1 ? 'Hapus alat' : `Hapus ${label.length} alat`,
            labelBatal: 'Batal',
            bahaya: true,
        });
        dialogAktif = dialog;
        const ya = await jawaban;
        dialogAktif = undefined;
        return ya;
    }

    async function kirimPerubahan(): Promise<void> {
        if (sibuk || disposed || !boleh() || tahap !== 'ada') {
            return;
        }
        const seluruh = bacaSheet();
        if (seluruh === undefined || !susunanUtuhAlat(seluruh, grid)) {
            galatSpanduk = TEKS_SUSUNAN_ALAT_BERUBAH;
            gambar();
            return;
        }
        const rencana = rencanaAlat(grid, seluruh.slice(1));
        if (rencana.length === 0) {
            galatSpanduk = undefined;
            teksStatus = TEKS_TIDAK_ADA_ISIAN;
            gambar();
            return;
        }
        galatSpanduk = undefined;
        sibuk = true;
        gambar();

        const label = rencana.flatMap((butir) => (butir.jenis === 'hapus' ? [butir.label] : []));
        if (label.length > 0) {
            const ya = await tanyaHapus(label);
            if (disposed) {
                return;
            }
            if (!ya) {
                sibuk = false;
                teksStatus = TEKS_HAPUS_DIBATALKAN;
                gambar();
                return;
            }
        }

        mengirim = true;
        teksStatus = `Mengirim ${rencana.length} baris...`;
        gambar();

        const hasil = await kirimRencanaAlat(opsi.client, rencana);
        mengirim = false;
        if (disposed) {
            return;
        }
        if (hasil.penghenti !== null && opsi.tanganiKedaluwarsa(hasil.penghenti)) {
            return;
        }
        const lapisan = lapisanSesudahKirimAlat(rencana, hasil);
        // A new row that was recorded is now a row of the list. Its receipt must not stay on the empty row that took its place.
        const tanda = new Map([...hasilTeks, ...lapisan.hasil]);
        for (const kunci of [...tanda.keys()]) {
            if (kunciBaru(kunci) && !lapisan.masukan.has(kunci)) {
                tanda.delete(kunci);
            }
        }
        hasilTeks = tanda;
        kolomGalat = lapisan.kolomGalat;
        sibuk = false;
        await muat(lapisan.masukan);
        // The load wrote its own status line. The result of the send is what the user wants to read.
        if (!disposed) {
            teksStatus = ringkasHasilAlat(hasil);
            gambar();
        }
    }

    function pindahHalaman(selisih: number): void {
        if (sibuk || disposed || tahap !== 'ada') {
            return;
        }
        halaman = Math.max(1, halaman + selisih);
        void muat();
    }

    muatUlang.addEventListener('click', () => void muat());
    kirim.addEventListener('click', () => void kirimPerubahan());
    tambahBaris.addEventListener('click', () => tambahBarisKosong());
    sebelum.addEventListener('click', () => pindahHalaman(-1));
    berikut.addEventListener('click', () => pindahHalaman(1));
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh() && bukuAda) {
                // The role changed under an open grid. Close it; nothing stays that could send.
                tutupBuku();
                tahap = 'tertutup';
            }
            gambar();
        },
        aktif() {
            void muat();
        },
        setTema(gelap) {
            univer?.api.toggleDarkMode(gelap);
        },
        dispose() {
            disposed = true;
            urutan += 1;
            dialogAktif?.batalkan();
            dialogAktif = undefined;
            telusur?.dispose();
            telusur = undefined;
            univer?.lepas();
            univer = undefined;
            bukuAda = false;
        },
    };
}
