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
 * The grid of the "Alat" screen as the workbook data Univer opens. No Univer instance is needed, so the tests run
 * in node. Every cell is text. The input columns carry the text format ("@") so that a date typed as 2026-12-01
 * or a serial number such as 00123 stays the text the server asks for and never becomes a number.
 */

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { BooleanNumber, CellValueType, HorizontalAlign, LocaleType, VerticalAlign } from '@univerjs/core';
import type { IGridAlat } from './alat-grid';
import {
    BARIS_DATA_PERTAMA_ALAT,
    JUDUL_ALAT,
    KOLOM_ALAT,
    LEBAR_ALAT,
    NAMA_LEMBAR_ALAT,
    selBisaDieditAlat,
} from './alat-grid';

export const ID_BUKU_ALAT = 'sidik-data-alat';
export const ID_LEMBAR_ALAT = 'alat';

/** Style ids of the workbook. */
export const GAYA_ALAT = {
    judul: 'judul',
    server: 'server',
    masukan: 'masukan',
    hasil: 'hasil',
    galat: 'galat',
} as const;

const TEKS_GELAP = '#1F2937';

const STYLES: Record<string, IStyleData> = {
    [GAYA_ALAT.judul]: {
        bl: BooleanNumber.TRUE,
        bg: { rgb: '#DDE6F3' },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        ht: HorizontalAlign.LEFT,
        fs: 11,
    },
    [GAYA_ALAT.server]: {
        bg: { rgb: '#F1F3F6' },
        cl: { rgb: '#374151' },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
    [GAYA_ALAT.masukan]: {
        bg: { rgb: '#FFF7D6' },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
    [GAYA_ALAT.hasil]: {
        bg: { rgb: '#FFFFFF' },
        cl: { rgb: '#7A2E0E' },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
    // A cell the server named in a 422. Red enough to see at once, light enough to read the text.
    [GAYA_ALAT.galat]: {
        bg: { rgb: '#FAD4D4' },
        cl: { rgb: '#7F1D1D' },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
};

const TINGGI_JUDUL = 32;
const TINGGI_BARIS = 26;
const BARIS_KOSONG_BAWAH = 14;

function sel(teks: string, gaya: string): ICellData {
    // An empty cell keeps only its style, so the colour and the text format are there before the user types.
    return teks === '' ? { s: gaya } : { v: teks, t: CellValueType.STRING, s: gaya };
}

function gayaSel(grid: IGridAlat, baris: number, kolom: number, bisaUbah: boolean): string {
    if (grid.galat.get(baris)?.has(kolom) === true) {
        return GAYA_ALAT.galat;
    }
    if (kolom === KOLOM_ALAT.hasil) {
        return GAYA_ALAT.hasil;
    }
    return selBisaDieditAlat(BARIS_DATA_PERTAMA_ALAT + baris, kolom, grid.baris.length, grid.jumlahBaru, bisaUbah)
        ? GAYA_ALAT.masukan
        : GAYA_ALAT.server;
}

/**
 * The workbook of the grid. `bisaUbah` false draws the input columns as read only columns (grey, no yellow): the
 * screen opens the workbook in viewer mode then.
 */
export function bangunBukuAlat(grid: IGridAlat, bisaUbah: boolean): IWorkbookData {
    const cellData: Record<number, Record<number, ICellData>> = {};
    cellData[0] = {};
    JUDUL_ALAT.forEach((judul, kolom) => {
        cellData[0][kolom] = sel(judul, GAYA_ALAT.judul);
    });
    grid.baris.forEach((isi, i) => {
        const baris: Record<number, ICellData> = {};
        isi.forEach((teks, kolom) => {
            baris[kolom] = sel(teks, gayaSel(grid, i, kolom, bisaUbah));
        });
        cellData[BARIS_DATA_PERTAMA_ALAT + i] = baris;
    });

    const columnData: Record<number, { w: number }> = {};
    LEBAR_ALAT.forEach((w, kolom) => {
        columnData[kolom] = { w };
    });
    const rowData: Record<number, { h: number }> = { 0: { h: TINGGI_JUDUL } };
    for (let i = 0; i < grid.baris.length; i += 1) {
        rowData[BARIS_DATA_PERTAMA_ALAT + i] = { h: TINGGI_BARIS };
    }

    const lembar = {
        id: ID_LEMBAR_ALAT,
        name: NAMA_LEMBAR_ALAT,
        rowCount: BARIS_DATA_PERTAMA_ALAT + grid.baris.length + BARIS_KOSONG_BAWAH,
        columnCount: JUDUL_ALAT.length + 2,
        defaultRowHeight: TINGGI_BARIS,
        showGridlines: BooleanNumber.TRUE,
        // The titles and the ID column stay in view while the list scrolls.
        freeze: { xSplit: 1, ySplit: BARIS_DATA_PERTAMA_ALAT, startColumn: 1, startRow: BARIS_DATA_PERTAMA_ALAT },
        cellData,
        rowData,
        columnData,
    } as unknown as IWorksheetData;

    return {
        id: ID_BUKU_ALAT,
        name: NAMA_LEMBAR_ALAT,
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles: STYLES,
        sheetOrder: [ID_LEMBAR_ALAT],
        sheets: { [ID_LEMBAR_ALAT]: lembar },
    } as unknown as IWorkbookData;
}
