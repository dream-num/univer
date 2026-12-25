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
 * The "Kelola Data" workbook as the workbook data Univer opens: one sheet per tab, row 0 the titles (frozen), the
 * rows of the server below, and empty rows under them for new rows. No Univer instance is needed, so the tests run
 * in node. Every cell is text and carries the text format ("@"), so a date typed as 2026-12-01 or a serial number such
 * as 00123 stays the text the server asks for and never becomes a number. A column the server computes is grey.
 */

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { BooleanNumber, CellValueType, DataValidationErrorStyle, DataValidationType, HorizontalAlign, LocaleType, VerticalAlign } from '@univerjs/core';
import type { IBaris, IKolom, ISpekTab } from './kelola-inti';
import { BARIS_DATA_PERTAMA, daftarPilihan } from './kelola-inti';

export const ID_BUKU_KELOLA = 'sidik-kelola-data';

/** Style ids of the workbook. A mark (`ok`, `galat`, `tunda`) sets the colours only, so the alignment of the cell stays. */
export const GAYA = {
    judul: 'judul',
    server: 'server',
    serverKanan: 'serverKanan',
    masukan: 'masukan',
    masukanKanan: 'masukanKanan',
    ok: 'ok',
    galat: 'galat',
    tunda: 'tunda',
    /** Background only, for the rows past the styled block. No number format, so typed numbers keep their type. */
    kosong: 'kosong',
} as const;

const TEKS_GELAP = '#1F2937';

function dasar(bg: string, cl: string, ht: HorizontalAlign): IStyleData {
    return {
        bg: { rgb: bg },
        cl: { rgb: cl },
        ht,
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    };
}

export const STYLES: Record<string, IStyleData> = {
    [GAYA.judul]: { ...dasar('#DDE6F3', TEKS_GELAP, HorizontalAlign.LEFT), bl: BooleanNumber.TRUE },
    [GAYA.server]: dasar('#E9ECF1', '#374151', HorizontalAlign.LEFT),
    [GAYA.serverKanan]: dasar('#E9ECF1', '#374151', HorizontalAlign.RIGHT),
    [GAYA.masukan]: dasar('#FFFFFF', TEKS_GELAP, HorizontalAlign.LEFT),
    [GAYA.masukanKanan]: dasar('#FFFFFF', TEKS_GELAP, HorizontalAlign.RIGHT),
    // The marks leave the alignment alone.
    [GAYA.ok]: { bg: { rgb: '#C9F0D2' }, cl: { rgb: '#14532D' } },
    [GAYA.galat]: { bg: { rgb: '#FAD4D4' }, cl: { rgb: '#7F1D1D' } },
    [GAYA.tunda]: { bg: { rgb: '#FFF1C2' }, cl: { rgb: '#6B4E00' } },
    [GAYA.kosong]: { bg: { rgb: '#FFFFFF' } },
};

export const TINGGI_JUDUL = 30;
export const TINGGI_BARIS = 24;
/** Rows under the data that are already styled for a new row. A sheet has more empty rows below those. */
export const BARIS_KOSONG_BAWAH = 30;
const BARIS_CADANGAN = 40;
const LEBAR_MIN = 60;
const LEBAR_MAKS = 420;
const PIKSEL_PER_HURUF = 7.2;

function rataKanan(kolom: IKolom): boolean {
    return kolom.tipe === 'angka' || kolom.tipe === 'bulat';
}

/** The id of the style a cell of this column starts with. */
export function gayaKolom(kolom: IKolom): string {
    if (kolom.peran === 'masukan') {
        return rataKanan(kolom) ? GAYA.masukanKanan : GAYA.masukan;
    }
    return rataKanan(kolom) ? GAYA.serverKanan : GAYA.server;
}

/** A width that fits the longest text of the column (title included), within a floor and a ceiling. */
export function lebarPas(kolom: IKolom, baris: readonly IBaris[], indeks: number): number {
    let terpanjang = kolom.judul.length + 4;
    for (const b of baris) {
        const panjang = (b.sel[indeks] ?? '').length;
        if (panjang > terpanjang) {
            terpanjang = panjang;
        }
    }
    // A dropdown column keeps room for its arrow, or the text wraps and the row grows.
    const panah = kolom.pilihan !== undefined ? 32 : 0;
    return Math.max(LEBAR_MIN, Math.min(LEBAR_MAKS, Math.round(terpanjang * PIKSEL_PER_HURUF + 22 + panah)));
}

export function idLembar(spek: ISpekTab): string {
    return `kelola-${spek.kunci}`;
}

export interface IIsiTab {
    spek: ISpekTab;
    baris: IBaris[];
    /** The account may type in this tab. */
    bisaUbah: boolean;
    /** A sentence that goes in the first row of an empty list (the list could not be read). */
    pesanKosong?: string;
}

function sel(teks: string, gaya: string): ICellData {
    // An empty cell keeps only its style, so the colour and the text format are there before the user types.
    return teks === '' ? { s: gaya } : { v: teks, t: CellValueType.STRING, s: gaya };
}

/** Whether the tab shows empty rows for new rows. */
export function bisaBarisBaru(isi: Pick<IIsiTab, 'spek' | 'bisaUbah'>): boolean {
    return isi.bisaUbah && isi.spek.tambah !== undefined;
}

export function jumlahBarisSheet(isi: IIsiTab): number {
    return BARIS_DATA_PERTAMA + isi.baris.length + (bisaBarisBaru(isi) ? BARIS_KOSONG_BAWAH + BARIS_CADANGAN : BARIS_CADANGAN);
}

function bangunLembar(isi: IIsiTab): IWorksheetData {
    const { spek, baris } = isi;
    const cellData: Record<number, Record<number, ICellData>> = { 0: {} };
    spek.kolom.forEach((k, c) => {
        cellData[0][c] = sel(k.judul, GAYA.judul);
    });
    baris.forEach((b, i) => {
        const r: Record<number, ICellData> = {};
        spek.kolom.forEach((k, c) => {
            r[c] = sel(b.sel[c] ?? '', gayaKolom(k));
        });
        cellData[BARIS_DATA_PERTAMA + i] = r;
    });
    if (isi.pesanKosong !== undefined && baris.length === 0) {
        cellData[BARIS_DATA_PERTAMA] = { 0: sel(isi.pesanKosong, GAYA.galat) };
    }
    if (bisaBarisBaru(isi)) {
        for (let i = 0; i < BARIS_KOSONG_BAWAH; i += 1) {
            const r: Record<number, ICellData> = {};
            spek.kolom.forEach((k, c) => {
                r[c] = { s: gayaKolom(k) };
            });
            cellData[BARIS_DATA_PERTAMA + baris.length + i] = r;
        }
    }
    // Editable tabs: rows past the styled block had no style, so the engine drew its default background there (black on
    // the dark theme) while the styled rows went through the dark colour mapping. Read-only tabs keep no spare rows.
    if (bisaBarisBaru(isi)) {
        for (let r = BARIS_DATA_PERTAMA + baris.length + BARIS_KOSONG_BAWAH; r < jumlahBarisSheet(isi); r += 1) {
            const cadangan: Record<number, ICellData> = {};
            for (let c = 0; c <= spek.kolom.length; c += 1) {
                cadangan[c] = { s: GAYA.kosong };
            }
            cellData[r] = cadangan;
        }
    }

    const columnData: Record<number, { w: number }> = {};
    spek.kolom.forEach((k, c) => {
        columnData[c] = { w: lebarPas(k, baris, c) };
    });
    const rowData: Record<number, { h: number }> = { 0: { h: TINGGI_JUDUL } };

    return {
        id: idLembar(spek),
        name: spek.judul,
        rowCount: jumlahBarisSheet(isi),
        columnCount: spek.kolom.length + 1,
        defaultRowHeight: TINGGI_BARIS,
        showGridlines: BooleanNumber.TRUE,
        // Row 1 stays in view while the list scrolls, like Freeze Panes in Excel.
        freeze: { xSplit: 0, ySplit: BARIS_DATA_PERTAMA, startColumn: 0, startRow: BARIS_DATA_PERTAMA },
        cellData,
        rowData,
        columnData,
    } as unknown as IWorksheetData;
}

export const NAMA_SUMBER_VALIDASI = 'SHEET_DATA_VALIDATION_PLUGIN';
export const NAMA_SUMBER_FILTER = 'SHEET_FILTER_PLUGIN';

export interface IAturanValidasi {
    uid: string;
    type: DataValidationType;
    formula1: string;
    ranges: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }>;
    allowBlank: boolean;
    showDropDown: boolean;
    showErrorMessage: boolean;
    error: string;
    errorStyle: DataValidationErrorStyle;
}

/**
 * The dropdowns of a tab: one rule per column whose choices are the same for every row, one per cell where the choices
 * come from the row (the options of a method parameter). They go in the workbook data, so they are not in the undo list.
 */
export function aturanValidasi(isi: IIsiTab): IAturanValidasi[] {
    if (!isi.bisaUbah) {
        return [];
    }
    const aturan: IAturanValidasi[] = [];
    const barisAkhir = jumlahBarisSheet(isi) - 1;
    const buat = (uid: string, daftar: readonly string[], kolom: number, dari: number, sampai: number): IAturanValidasi => ({
        uid,
        type: DataValidationType.LIST,
        formula1: daftar.join(','),
        ranges: [{ startRow: dari, endRow: sampai, startColumn: kolom, endColumn: kolom }],
        allowBlank: true,
        showDropDown: true,
        showErrorMessage: true,
        error: `Pilih salah satu: ${daftar.join(', ')}.`,
        errorStyle: DataValidationErrorStyle.STOP,
    });
    isi.spek.kolom.forEach((k, c) => {
        if (k.peran !== 'masukan' || k.pilihan === undefined) {
            return;
        }
        if (typeof k.pilihan !== 'function') {
            aturan.push(buat(`kelola-${isi.spek.kunci}-${k.kunci}`, k.pilihan, c, BARIS_DATA_PERTAMA, barisAkhir));
            return;
        }
        isi.baris.forEach((b, i) => {
            const daftar = daftarPilihan(k, b.ref) ?? [];
            if (daftar.length > 0) {
                const r = BARIS_DATA_PERTAMA + i;
                aturan.push(buat(`kelola-${isi.spek.kunci}-${k.kunci}-${r}`, daftar, c, r, r));
            }
        });
    });
    return aturan;
}

/** The workbook of every tab. `isi` order is the order of the sheet bar. */
export function bangunBukuKelola(isi: readonly IIsiTab[]): IWorkbookData {
    const sheets: Record<string, IWorksheetData> = {};
    const urutan: string[] = [];
    const validasi: Record<string, IAturanValidasi[]> = {};
    const filter: Record<string, { ref: { startRow: number; endRow: number; startColumn: number; endColumn: number } }> = {};
    for (const tab of isi) {
        const lembar = bangunLembar(tab);
        sheets[lembar.id] = lembar;
        urutan.push(lembar.id);
        // The filter over the titles and the rows: the dropdown arrows are there at once, like AutoFilter in Excel.
        filter[lembar.id] = { ref: { startRow: 0, endRow: Math.max(1, tab.baris.length), startColumn: 0, endColumn: tab.spek.kolom.length - 1 } };
        const aturan = aturanValidasi(tab);
        if (aturan.length > 0) {
            validasi[lembar.id] = aturan;
        }
    }
    return {
        id: ID_BUKU_KELOLA,
        name: 'Kelola Data',
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles: STYLES,
        sheetOrder: urutan,
        sheets,
        resources: [
            { name: NAMA_SUMBER_FILTER, data: JSON.stringify(filter) },
            ...(Object.keys(validasi).length > 0 ? [{ name: NAMA_SUMBER_VALIDASI, data: JSON.stringify(validasi) }] : []),
        ],
    } as unknown as IWorkbookData;
}
