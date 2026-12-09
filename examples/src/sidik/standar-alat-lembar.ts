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
 * The sheet "Standar" of one instrument as the workbook data Univer opens. Row 0 holds the titles, one row per linked
 * standard follows in print order, the last column is the status (read only). Every editable cell is a text cell (`@`),
 * so a date such as `2027-03-31` and a serial number such as `007` stay as typed. No Univer instance is needed, so the
 * tests run in node.
 */

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { BooleanNumber, CellValueType, HorizontalAlign, LocaleType, VerticalAlign } from '@univerjs/core';
import type { IBarisStandar } from './standar-alat-logika';
import { KOLOM_STANDAR, KOLOM_STATUS, NAMA_LEMBAR_STANDAR } from './standar-alat-logika';

export const ID_BUKU_STANDAR = 'sidik-standar-alat';
export const ID_LEMBAR_STANDAR = 'standar-0';

const TEKS_GELAP = '#1F2937';
const GAYA_JUDUL = 'judul';
const GAYA_EDIT = 'edit';
const GAYA_KUNCI = 'kunci';

function gaya(warna: string, tebal = false): IStyleData {
    return {
        bg: { rgb: warna },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        ht: HorizontalAlign.LEFT,
        fs: 11,
        n: { pattern: '@' },
        ...(tebal ? { bl: BooleanNumber.TRUE } : {}),
    };
}

export interface IBukuStandar {
    data: IWorkbookData;
    jumlahBaris: number;
    jumlahKolom: number;
}

/** The workbook of the rows. `bisaUbah` false paints every cell as locked. */
export function bangunBukuStandar(baris: readonly IBarisStandar[], bisaUbah: boolean, matriks: ReadonlyArray<ReadonlyArray<string>>): IBukuStandar {
    const cellData: Record<number, Record<number, ICellData>> = {};
    matriks.forEach((isiBaris, r) => {
        const rowData: Record<number, ICellData> = {};
        isiBaris.forEach((teks, c) => {
            const kunci = r === 0 || c >= KOLOM_STATUS;
            const gayaId = r === 0 ? GAYA_JUDUL : kunci || !bisaUbah ? GAYA_KUNCI : GAYA_EDIT;
            rowData[c] = { v: teks, t: CellValueType.STRING, s: gayaId };
        });
        cellData[r] = rowData;
    });
    const jumlahBaris = baris.length + 1;
    const jumlahKolom = KOLOM_STANDAR.length + 1;
    const columnData: Record<number, { w: number }> = {};
    KOLOM_STANDAR.forEach((k, j) => {
        columnData[j] = { w: k.lebar };
    });
    columnData[KOLOM_STATUS] = { w: 110 };
    const rowData: Record<number, { h: number }> = {};
    for (let i = 0; i < jumlahBaris; i += 1) {
        rowData[i] = { h: i === 0 ? 32 : 28 };
    }
    const sheets: Record<string, IWorksheetData> = {
        [ID_LEMBAR_STANDAR]: {
            id: ID_LEMBAR_STANDAR,
            name: NAMA_LEMBAR_STANDAR,
            rowCount: jumlahBaris,
            columnCount: jumlahKolom,
            defaultRowHeight: 28,
            showGridlines: BooleanNumber.TRUE,
            freeze: { xSplit: 1, ySplit: 1, startColumn: 1, startRow: 1 },
            cellData,
            rowData,
            columnData,
        } as unknown as IWorksheetData,
    };
    const data = {
        id: ID_BUKU_STANDAR,
        name: 'Standar',
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles: {
            [GAYA_JUDUL]: { ...gaya('#DDE6F3', true) },
            [GAYA_EDIT]: gaya('#FFFFFF'),
            [GAYA_KUNCI]: gaya('#EEF0F3'),
        },
        sheetOrder: [ID_LEMBAR_STANDAR],
        sheets,
    } as unknown as IWorkbookData;
    return { data, jumlahBaris, jumlahKolom };
}

/** True when the cell can be typed in: a data row, one of the identity or label columns. */
export function selStandarBisaDiedit(baris: number, kolom: number, jumlahStandar: number): boolean {
    return baris >= 1 && baris <= jumlahStandar && kolom >= 0 && kolom < KOLOM_STATUS;
}
