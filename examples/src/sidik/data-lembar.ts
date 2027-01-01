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
 * The grid of the "Data" screen as the workbook data Univer opens. No Univer instance is needed, so the tests run
 * in node. Every cell is text. The input columns carry the text format ("@") so that a date typed as 2026-12-01
 * stays the text the server asks for and never becomes a serial number.
 */

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { BooleanNumber, CellValueType, HorizontalAlign, LocaleType, VerticalAlign } from '@univerjs/core';
import type { IGridData } from './data-grid';
import { BARIS_DATA_PERTAMA, JUDUL_KOLOM, KOLOM, KOLOM_MASUKAN } from './data-grid';

export const ID_BUKU_DATA = 'sidik-data-parameter';
export const ID_LEMBAR_DATA = 'parameter';

/** Style ids of the workbook. */
export const GAYA = {
    judul: 'judul',
    server: 'server',
    masukan: 'masukan',
    hasil: 'hasil',
} as const;

const TEKS_GELAP = '#1F2937';

const STYLES: Record<string, IStyleData> = {
    [GAYA.judul]: {
        bl: BooleanNumber.TRUE,
        bg: { rgb: '#DDE6F3' },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        ht: HorizontalAlign.LEFT,
        fs: 11,
    },
    [GAYA.server]: {
        bg: { rgb: '#F1F3F6' },
        cl: { rgb: '#374151' },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
    [GAYA.masukan]: {
        bg: { rgb: '#FFF7D6' },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
    [GAYA.hasil]: {
        bg: { rgb: '#FFFFFF' },
        cl: { rgb: '#7A2E0E' },
        vt: VerticalAlign.MIDDLE,
        n: { pattern: '@' },
        fs: 11,
    },
};

/** Width of each column in pixels, in the order of `JUDUL_KOLOM`. */
export const LEBAR_KOLOM: readonly number[] = [170, 190, 150, 190, 160, 150, 150, 380, 340, 190, 80];

const TINGGI_JUDUL = 32;
const TINGGI_BARIS = 26;
const BARIS_KOSONG_BAWAH = 14;

function sel(teks: string, gaya: string): ICellData {
    // An empty cell keeps only its style, so the colour and the text format are there before the user types.
    return teks === '' ? { s: gaya } : { v: teks, t: CellValueType.STRING, s: gaya };
}

function gayaKolom(kolom: number, bisaUbah: boolean): string {
    if (kolom === KOLOM.hasil) {
        return GAYA.hasil;
    }
    return bisaUbah && KOLOM_MASUKAN.includes(kolom) ? GAYA.masukan : GAYA.server;
}

/**
 * The workbook of the grid. `bisaUbah` false draws the input columns as read only columns (grey, no yellow): the
 * screen opens the workbook in viewer mode then.
 */
export function bangunBuku(grid: IGridData, bisaUbah: boolean): IWorkbookData {
    const cellData: Record<number, Record<number, ICellData>> = {};
    cellData[0] = {};
    JUDUL_KOLOM.forEach((judul, kolom) => {
        cellData[0][kolom] = sel(judul, GAYA.judul);
    });
    grid.baris.forEach((isi, i) => {
        const baris: Record<number, ICellData> = {};
        isi.forEach((teks, kolom) => {
            baris[kolom] = sel(teks, gayaKolom(kolom, bisaUbah));
        });
        cellData[BARIS_DATA_PERTAMA + i] = baris;
    });

    const columnData: Record<number, { w: number }> = {};
    LEBAR_KOLOM.forEach((w, kolom) => {
        columnData[kolom] = { w };
    });
    const rowData: Record<number, { h: number }> = { 0: { h: TINGGI_JUDUL } };
    for (let i = 0; i < grid.baris.length; i += 1) {
        rowData[BARIS_DATA_PERTAMA + i] = { h: TINGGI_BARIS };
    }

    const lembar = {
        id: ID_LEMBAR_DATA,
        name: 'Parameter Metode',
        rowCount: BARIS_DATA_PERTAMA + grid.baris.length + BARIS_KOSONG_BAWAH,
        columnCount: JUDUL_KOLOM.length + 2,
        defaultRowHeight: TINGGI_BARIS,
        showGridlines: BooleanNumber.TRUE,
        // The row of titles stays in view while the list scrolls.
        freeze: { xSplit: 0, ySplit: BARIS_DATA_PERTAMA, startColumn: 0, startRow: BARIS_DATA_PERTAMA },
        cellData,
        rowData,
        columnData,
    } as unknown as IWorksheetData;

    return {
        id: ID_BUKU_DATA,
        name: 'Parameter Metode',
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles: STYLES,
        sheetOrder: [ID_LEMBAR_DATA],
        sheets: { [ID_LEMBAR_DATA]: lembar },
    } as unknown as IWorkbookData;
}
