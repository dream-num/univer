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

import type { FUniver } from '@univerjs/core/facade';
import type { IStudioClient } from '../api/client';
import type { IParameterMetode } from '../api/tipe';
import type { IGridData, IMasukan } from '../data-grid';
import type { IHalaman, StateMasuk } from './tipe';
import {
    ambilMasukan,
    bolehUbahData,
    JUDUL_KOLOM,
    kirimRencana,
    lapisanSesudahKirim,
    rencanaKirim,
    ringkasHasil,
    selBisaDiedit,
    susunanUtuh,
    susunGrid,
    TEKS_SUSUNAN_BERUBAH,
} from '../data-grid';
import { bangunBuku } from '../data-lembar';
import { badge, button, el, icon } from '../dom';
import { pesanGalat } from '../server-controller';
import { IKON } from './ikon';
import { createPanelPenetapan } from './penetapan';
import { pasangTelusurSel } from './telusur-sel';
import { buatTombolUnduh } from './unduh-xlsx';

/** One Univer instance for the grid, made by the shell so the locale, theme and chrome stay the same as the stage. */
export interface IUniverData {
    api: FUniver;
    lepas: () => void;
}

export interface IDataOpsi {
    client: Pick<IStudioClient, 'parameterMetode' | 'catatPenetapan' | 'setujuiPenetapan' | 'tarikPenetapan'>;
    /** Makes a Univer instance inside this element. The element is on screen and has its size. */
    buatUniver: (host: HTMLElement) => IUniverData;
    /** A 426 moves the whole Studio to the "update" screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IData extends IHalaman {
    /** The screen was opened: read the registry from the server. */
    aktif: () => void;
    /** Light or dark, the same as the rest of Studio. */
    setTema: (gelap: boolean) => void;
}

export const JUDUL_DATA = 'Parameter Metode';
export const PENGANTAR_DATA
    = 'Daftar parameter metode dari server. Kolom abu-abu hanya dibaca. Isi tiga kolom kuning (kode dari Pilihan tersedia, tanggal TTTT-BB-HH, catatan), lalu tekan Kirim. Setiap kiriman dicatat sebagai penetapan yang menunggu keputusan TM dan belum menggeser angka apa pun.';
export const PETUNJUK_BACA_SAJA = 'Akun ini hanya bisa membaca daftar. Mencatat penetapan hanya untuk Super Admin.';
export const TEKS_DATA_GAGAL = 'Data gagal dimuat.';
export const TEKS_DATA_KOSONG = 'Server belum punya parameter metode.';
export const TEKS_TANPA_ISIAN = 'Tidak ada isian untuk dikirim.';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada';

/**
 * The "Data" screen: the method parameter registry as an Excel style grid (Univer). The server columns are read only.
 * The input columns are staged and sent only when the user presses send, one decision per row. The server decides
 * every rule; this screen only shows what it answers. Studio calculates nothing here.
 */
export function createData(opsi: IDataOpsi): IData {
    const akar = el('div', 'sidik-data');

    const bar = el('div', 'sidik-data-bar');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_DATA);
    const wadahLencana = el('span');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const kirim = button('Kirim perubahan', 'sidik-tombol sidik-kecil-tombol');
    const unduh = buatTombolUnduh({
        ambil: () => (bukuAda ? univer?.api.getActiveWorkbook()?.save() : undefined),
        nama: () => 'parameter-metode',
        lapor: (teks) => {
            teksStatus = teks;
            gambar();
        },
    });
    bar.append(judul, wadahLencana, status, unduh, muatUlang, kirim);

    const pengantar = el('p', 'sidik-pengantar sidik-data-pengantar', PENGANTAR_DATA);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-data-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const panelPenetapan = createPanelPenetapan({
        client: opsi.client,
        tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
        muatUlang: () => muat(),
        lapor: (teks) => {
            teksStatus = teks;
            gambar();
        },
    });

    const badan = el('div', 'sidik-data-badan');
    const lembarHost = el('div', 'sidik-data-lembar');
    const lapis = el('div', 'sidik-data-lapis');
    badan.append(lembarHost, lapis);
    akar.append(bar, pengantar, spanduk, panelPenetapan.el, badan);

    let state: StateMasuk | undefined;
    let univer: IUniverData | undefined;
    let telusur: { dispose: () => void } | undefined;
    let daftar: IParameterMetode[] = [];
    let grid: IGridData = susunGrid([]);
    // The grid was drawn for this role. The edit block and the send read this, never `state` at the moment of the click.
    let bisaUbah = false;
    let bukuAda = false;
    let tahap: Tahap = 'kosong';
    let hasilTeks: ReadonlyMap<string, string> = new Map();
    let teksStatus = '';
    let galatSpanduk: string | undefined;
    let sibuk = false;
    let mengirim = false;
    let urutan = 0;
    let disposed = false;

    function pastikanUniver(): IUniverData {
        if (univer !== undefined) {
            return univer;
        }
        const baru = opsi.buatUniver(lembarHost);
        // Typing in a server column, a title or a row below the list does not start. A paste, a fill or a delete can still
        // reach those cells; the send refuses then (`susunanUtuh`), so that is the check that decides.
        baru.api.addEvent(baru.api.Event.BeforeSheetEditStart, (params) => {
            if (sibuk || !selBisaDiedit(params.row, params.column, grid.baris.length, bisaUbah)) {
                params.cancel = true;
            }
        });
        telusur = pasangTelusurSel({ univerAPI: baru.api, wadah: badan, wadahTombol: bar, tombolSebelum: muatUlang });
        univer = baru;
        return baru;
    }

    /** The whole grid as the sheet holds it now (titles and rows). Undefined when no workbook is open. */
    function bacaSheet(): unknown[][] | undefined {
        const lembar = univer?.api.getActiveWorkbook()?.getActiveSheet();
        if (lembar === undefined || !bukuAda) {
            return undefined;
        }
        return lembar.getRange(0, 0, grid.baris.length + 1, JUDUL_KOLOM.length).getValues();
    }

    /** Replaces the workbook of the sheet with the grid of this list. Fails closed: a read only account never gets an open sheet. */
    async function pasang(isi: IParameterMetode[], lapisan: { masukan: ReadonlyMap<string, IMasukan>; hasil: ReadonlyMap<string, string> }): Promise<void> {
        const { api } = pastikanUniver();
        const lama = api.getActiveWorkbook();
        if (lama) {
            api.disposeUnit(lama.getId());
        }
        bukuAda = false;
        grid = susunGrid(isi, lapisan);
        bisaUbah = bolehUbahData(state?.izin);
        const buku = api.createWorkbook(bangunBuku(grid, bisaUbah));
        if (!bisaUbah) {
            try {
                await buku.getWorkbookPermission().setMode('viewer');
            } catch (error) {
                api.disposeUnit(buku.getId());
                throw error;
            }
        }
        bukuAda = true;
    }

    function gambarLapis(): void {
        if (tahap === 'ada' && grid.baris.length > 0) {
            lapis.hidden = true;
            return;
        }
        lapis.hidden = false;
        if (tahap === 'ada') {
            const kotak = el('div', 'sidik-kosong');
            kotak.append(icon(IKON.tabel, 36), el('p', 'sidik-judul-besar', TEKS_DATA_KOSONG));
            lapis.replaceChildren(kotak);
            return;
        }
        if (tahap === 'gagal') {
            const kotak = el('div', 'sidik-kosong sidik-kosong-galat');
            kotak.append(icon(IKON.awanMati, 36), el('p', 'sidik-judul-besar', TEKS_DATA_GAGAL));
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
        const izin = bolehUbahData(state?.izin);
        wadahLencana.replaceChildren(izin ? badge('Bisa diisi', 'lulus') : badge('Hanya baca', 'awas'));
        pengantar.textContent = izin ? PENGANTAR_DATA : PETUNJUK_BACA_SAJA;
        kirim.hidden = !izin;
        kirim.disabled = sibuk || tahap !== 'ada' || grid.baris.length === 0;
        muatUlang.disabled = sibuk;
        unduh.disabled = tahap !== 'ada';
        status.textContent = teksStatus;
        status.title = teksStatus;
        spanduk.hidden = galatSpanduk === undefined;
        teksSpanduk.textContent = galatSpanduk ?? '';
        gambarLapis();
    }

    /**
     * Reads the registry and draws it. The input the user staged stays (by key). After a send the caller passes the
     * input of the rows that were not recorded; if the list cannot be read then, the results are still drawn on the old list.
     */
    async function muat(masukanPaksa?: ReadonlyMap<string, IMasukan>): Promise<void> {
        if (mengirim || disposed) {
            return;
        }
        urutan += 1;
        const saya = urutan;
        // What the user typed stays, by key. A sheet that no longer matches what was loaded cannot say which row is which.
        let masukan: ReadonlyMap<string, IMasukan> = masukanPaksa ?? new Map();
        let dibuang = false;
        if (masukanPaksa === undefined) {
            const seluruh = bacaSheet();
            if (seluruh !== undefined) {
                if (susunanUtuh(seluruh, grid)) {
                    masukan = ambilMasukan(grid.kunci, seluruh.slice(1));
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
            const baru = await opsi.client.parameterMetode();
            if (saya !== urutan || disposed) {
                return;
            }
            daftar = baru;
            if (masukanPaksa === undefined) {
                // A plain reload: the results of an earlier send would be stale next to a fresh list.
                hasilTeks = new Map();
            }
            await pasang(daftar, { masukan, hasil: hasilTeks });
            tahap = 'ada';
            panelPenetapan.isi(daftar, bisaUbah);
            if (masukanPaksa === undefined) {
                teksStatus = `${daftar.length} parameter dimuat.`;
            }
            if (dibuang) {
                galatSpanduk = 'Susunan tabel sebelumnya berubah, jadi isian di dalamnya tidak dipakai lagi.';
            }
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            if (opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            galatSpanduk = `Daftar gagal dimuat: ${pesanGalat(error)}`;
            teksStatus = '';
            if (masukanPaksa !== undefined) {
                // Show what the send did on the list that is already here.
                try {
                    await pasang(daftar, { masukan: masukanPaksa, hasil: hasilTeks });
                } catch {
                    // The banner already tells the user to load again.
                }
            }
            tahap = bukuAda ? 'ada' : 'gagal';
        }
        sibuk = false;
        gambar();
    }

    async function kirimPerubahan(): Promise<void> {
        if (sibuk || disposed || !bisaUbah || tahap !== 'ada') {
            return;
        }
        const seluruh = bacaSheet();
        if (seluruh === undefined || !susunanUtuh(seluruh, grid)) {
            galatSpanduk = TEKS_SUSUNAN_BERUBAH;
            gambar();
            return;
        }
        const rencana = rencanaKirim(grid.kunci, seluruh.slice(1));
        if (rencana.length === 0) {
            galatSpanduk = undefined;
            teksStatus = TEKS_TANPA_ISIAN;
            gambar();
            return;
        }
        galatSpanduk = undefined;
        sibuk = true;
        mengirim = true;
        teksStatus = `Mengirim ${rencana.length} baris...`;
        gambar();

        const hasil = await kirimRencana(opsi.client, rencana);
        mengirim = false;
        if (disposed) {
            return;
        }
        if (hasil.penghenti !== null && opsi.tanganiKedaluwarsa(hasil.penghenti)) {
            return;
        }
        const lapisan = lapisanSesudahKirim(rencana, hasil);
        hasilTeks = new Map([...hasilTeks, ...lapisan.hasil]);
        sibuk = false;
        await muat(lapisan.masukan);
        // The load wrote its own status line. The result of the send is what the user wants to read.
        if (!disposed) {
            teksStatus = ringkasHasil(hasil);
            gambar();
        }
    }

    muatUlang.addEventListener('click', () => void muat());
    kirim.addEventListener('click', () => void kirimPerubahan());
    gambar();

    return {
        el: akar,
        perbarui(berikut) {
            state = berikut;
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
            panelPenetapan.dispose();
            telusur?.dispose();
            telusur = undefined;
            univer?.lepas();
            univer = undefined;
            bukuAda = false;
        },
    };
}
