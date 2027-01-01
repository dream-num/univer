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

import type { ImporBerhasil } from '@sidik/xlsx-import';
import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import {
    BooleanNumber,
    BorderStyleTypes,
    CellValueType,
    HorizontalAlign,
    LocaleType,
    VerticalAlign,
    WorksheetHiddenState,
    WrapStrategy,
} from '@univerjs/core';
import type { ISelKanonik, IWorkbookDetail } from './api/tipe';

/**
 * Adapter from the Sidik Studio API (canonical workbook, API code on origin/main) to the Univer
 * `IWorkbookData`. Ported from the retired studio-web adapter and adapted to the typed client.
 *
 * The adapter only MOVES data. It never calculates, rounds or "fixes" a value: the cached value from the
 * server (`n` for numbers, `s` for text) goes to `v`, and the formula goes to `f` for display only.
 * The server owns every official calculation.
 */

/** Excel column-width unit to px. Basis: "Calibri 11: 9.140625 = 64 px", about 7 px per character. */
const PX_PER_CHAR = 7;
/** Points to px at 96 dpi. */
const PX_PER_POINT = 96 / 72;

/** Cells of every sheet, keyed by the server sheet id. */
export type SelPerLembar = Record<number, readonly ISelKanonik[]>;

export function colToIndex(letters: string): number {
    return [...letters.toUpperCase()].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1;
}

export function parseA1(a1: string): { row: number; col: number } {
    const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(a1);
    if (!match) {
        throw new Error(`Alamat A1 tidak valid: ${a1}`);
    }
    return { col: colToIndex(match[1]), row: Number(match[2]) - 1 };
}

export function parseRange(ref: string): { startRow: number; startColumn: number; endRow: number; endColumn: number } {
    const [from, to = from] = ref.split(':');
    const a = parseA1(from);
    const b = parseA1(to);
    return { startRow: a.row, startColumn: a.col, endRow: b.row, endColumn: b.col };
}

const HORIZONTAL: Record<string, HorizontalAlign> = {
    left: HorizontalAlign.LEFT,
    center: HorizontalAlign.CENTER,
    centerContinuous: HorizontalAlign.CENTER,
    right: HorizontalAlign.RIGHT,
    justify: HorizontalAlign.JUSTIFIED,
    distributed: HorizontalAlign.DISTRIBUTED,
};

const VERTICAL: Record<string, VerticalAlign> = {
    top: VerticalAlign.TOP,
    center: VerticalAlign.MIDDLE,
    justify: VerticalAlign.MIDDLE,
    distributed: VerticalAlign.MIDDLE,
    bottom: VerticalAlign.BOTTOM,
};

/** Border style names are the PhpSpreadsheet ones the API sends. */
const BORDER: Record<string, BorderStyleTypes> = {
    thin: BorderStyleTypes.THIN,
    hair: BorderStyleTypes.HAIR,
    dotted: BorderStyleTypes.DOTTED,
    dashed: BorderStyleTypes.DASHED,
    dashDot: BorderStyleTypes.DASH_DOT,
    dashDotDot: BorderStyleTypes.DASH_DOT_DOT,
    double: BorderStyleTypes.DOUBLE,
    medium: BorderStyleTypes.MEDIUM,
    mediumDashed: BorderStyleTypes.MEDIUM_DASHED,
    mediumDashDot: BorderStyleTypes.MEDIUM_DASH_DOT,
    mediumDashDotDot: BorderStyleTypes.MEDIUM_DASH_DOT_DOT,
    slantDashDot: BorderStyleTypes.SLANT_DASH_DOT,
    thick: BorderStyleTypes.THICK,
};

function teks(value: unknown): string | undefined {
    return typeof value === 'string' && value !== '' ? value : undefined;
}

function angka(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toBorder(border: Record<string, unknown>): IStyleData['bd'] {
    // The API sends no border colour, so every line is black.
    const side = (value: unknown) => {
        const name = teks(value);
        return name ? { s: BORDER[name] ?? BorderStyleTypes.THIN, cl: { rgb: '#000000' } } : undefined;
    };
    return { t: side(border.atas), r: side(border.kanan), b: side(border.bawah), l: side(border.kiri) };
}

/** Cell style (`g`) and number format (`f`) of the API cell to a Univer style. Undefined for a plain cell. */
export function toStyle(g: Record<string, unknown> | null | undefined, numberFormat: string | null | undefined): IStyleData | undefined {
    const style: IStyleData = {};
    if (g?.tebal === true) {
        style.bl = BooleanNumber.TRUE;
    }
    if (g?.miring === true) {
        style.it = BooleanNumber.TRUE;
    }
    const fill = teks(g?.isi);
    if (fill) {
        style.bg = { rgb: fill };
    }
    const color = teks(g?.teks);
    if (color) {
        style.cl = { rgb: color };
    }
    const horizontal = teks(g?.rata);
    if (horizontal && HORIZONTAL[horizontal] !== undefined) {
        style.ht = HORIZONTAL[horizontal];
    }
    const vertical = teks(g?.vertikal);
    if (vertical && VERTICAL[vertical] !== undefined) {
        style.vt = VERTICAL[vertical];
    }
    if (g?.bungkus === true) {
        style.tb = WrapStrategy.WRAP;
    }
    const size = angka(g?.ukuran);
    if (size !== undefined) {
        style.fs = size;
    }
    const font = teks(g?.font);
    if (font) {
        style.ff = font;
    }
    if (isRecord(g?.border)) {
        style.bd = toBorder(g.border);
    }
    if (numberFormat) {
        style.n = { pattern: numberFormat };
    }
    return Object.keys(style).length > 0 ? style : undefined;
}

/** The API wraps an array formula as `{=...}`. Univer is given the plain `=...` text; the cached value stays. */
function isRumusArray(r: string): boolean {
    return r.startsWith('{') && r.endsWith('}');
}

function teksRumus(r: string): string {
    return isRumusArray(r) ? r.slice(1, -1) : r;
}

/**
 * One API cell to `ICellData`. `v` is always the cached value from the server. The type `t` is written
 * explicitly so that text that looks like a number ("012.0") is never guessed again by Univer.
 */
export function toCell(c: ISelKanonik, styleId: string | undefined): ICellData {
    const out: ICellData = {};
    if (styleId) {
        out.s = styleId;
    }
    const shown = c.s ?? '';
    switch (c.t) {
        case 'n':
            out.v = c.n ?? shown;
            out.t = c.n === null ? CellValueType.STRING : CellValueType.NUMBER;
            break;
        case 's':
        case 'e':
            out.v = shown;
            out.t = CellValueType.STRING;
            break;
        case 'b':
            // The API sends a boolean only as shown text ("TRUE" / "FALSE"), so it is mapped from that text.
            out.v = shown.toUpperCase() === 'TRUE' ? 1 : 0;
            out.t = CellValueType.BOOLEAN;
            break;
        case 'f':
            out.v = c.n ?? shown;
            out.t = c.n === null ? CellValueType.STRING : CellValueType.NUMBER;
            break;
        case 'kosong':
            break;
        default:
            // A type this client does not know: show the text the server sent rather than hide the cell.
            out.v = shown;
            out.t = CellValueType.STRING;
    }
    if (c.r) {
        out.f = teksRumus(c.r);
    }
    return out;
}

function sheetHidden(value: string): WorksheetHiddenState {
    if (value === 'hidden') {
        return WorksheetHiddenState.HIDDEN;
    }
    return value === 'veryHidden' ? WorksheetHiddenState.VERY_HIDDEN : WorksheetHiddenState.VISIBLE;
}

export function toWorkbookData(detail: IWorkbookDetail, sel: SelPerLembar): IWorkbookData {
    const styles: Record<string, IStyleData> = {};
    const styleIds = new Map<string, string>();
    const styleIdFor = (style: IStyleData | undefined): string | undefined => {
        if (!style) {
            return undefined;
        }
        const key = JSON.stringify(style);
        let id = styleIds.get(key);
        if (!id) {
            id = `st${styleIds.size + 1}`;
            styleIds.set(key, id);
            styles[id] = style;
        }
        return id;
    };

    const sheets: Record<string, Partial<IWorksheetData>> = {};
    const sheetOrder: string[] = [];
    for (const meta of [...detail.lembar].sort((a, b) => a.urutan - b.urutan)) {
        const sheetId = `sheet-${meta.id}`;
        sheetOrder.push(sheetId);
        const layout = meta.tata_letak;

        const cellData: Record<number, Record<number, ICellData>> = {};
        for (const cell of sel[meta.id] ?? []) {
            const styleId = styleIdFor(toStyle(cell.g, cell.f));
            (cellData[cell.b - 1] ??= {})[cell.k - 1] = toCell(cell, styleId);
        }

        const columnData: Record<number, { w?: number; hd?: BooleanNumber }> = {};
        for (const [letters, width] of Object.entries(layout.lebar_kolom)) {
            columnData[colToIndex(letters)] = { w: Math.round(width * PX_PER_CHAR) };
        }
        for (const letters of layout.kolom_tersembunyi) {
            (columnData[colToIndex(letters)] ??= {}).hd = BooleanNumber.TRUE;
        }

        const rowData: Record<number, { h?: number; hd?: BooleanNumber }> = {};
        for (const [row, points] of Object.entries(layout.tinggi_baris)) {
            rowData[Number(row) - 1] = { h: Math.round(points * PX_PER_POINT) };
        }
        for (const row of layout.baris_tersembunyi) {
            (rowData[row - 1] ??= {}).hd = BooleanNumber.TRUE;
        }

        const freeze = layout.freeze ? parseA1(layout.freeze) : null;

        sheets[sheetId] = {
            id: sheetId,
            name: meta.nama,
            hidden: sheetHidden(meta.tersembunyi),
            rowCount: Math.max(meta.jumlah_baris + 50, 100),
            columnCount: Math.max(meta.jumlah_kolom + 10, 26),
            defaultColumnWidth: Math.round((layout.lebar_kolom_bawaan ?? 9.140625) * PX_PER_CHAR),
            defaultRowHeight: Math.round((layout.tinggi_baris_bawaan ?? 15) * PX_PER_POINT),
            showGridlines: layout.garis_kisi ? BooleanNumber.TRUE : BooleanNumber.FALSE,
            zoomRatio: layout.zoom ? layout.zoom / 100 : 1,
            freeze: freeze
                ? { xSplit: freeze.col, ySplit: freeze.row, startColumn: freeze.col, startRow: freeze.row }
                : { xSplit: 0, ySplit: 0, startColumn: -1, startRow: -1 },
            mergeData: layout.merge.map(parseRange),
            cellData,
            columnData,
            rowData,
        };
    }

    return {
        id: `studio-workbook-${detail.id}`,
        name: detail.nama,
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles,
        sheetOrder,
        sheets,
        resources: [],
    } as IWorkbookData;
}

function jumlah<T>(items: readonly T[], pick: (item: T) => number): number {
    return items.reduce((total, item) => total + pick(item), 0);
}

/** Counts shown in the Studio summary for an opened master. Everything is counted from what the server sent. */
export function ringkasMaster(detail: IWorkbookDetail, sel: SelPerLembar): ImporBerhasil['ringkasan'] {
    const cells = detail.lembar.flatMap((meta) => sel[meta.id] ?? []);
    const rumusArray = cells.filter((c) => c.r !== null && isRumusArray(c.r)).length;
    const rumusTanpaCache = cells.filter((c) => c.t === 'f' && c.n === null && (c.s ?? '') === '').length;
    const gambar = jumlah(detail.lembar, (l) => l.tata_letak.gambar.length);
    const komentar = jumlah(detail.lembar, (l) => l.tata_letak.jumlah_komentar);
    const dilindungi = detail.lembar.filter((l) => l.tata_letak.dilindungi).length;
    const dikecualikan = detail.lembar.filter((l) => l.dikecualikan).length;

    const tidakTerbawa = [
        { kode: 'gambar', label: 'Gambar / logo (belum ditampilkan Studio)', jumlah: gambar },
        { kode: 'catatan', label: 'Catatan sel (komentar)', jumlah: komentar },
        { kode: 'proteksi', label: 'Proteksi lembar', jumlah: dilindungi },
        { kode: 'dikecualikan', label: 'Lembar lama yang dikecualikan server (tanpa sel)', jumlah: dikecualikan },
    ].filter((item) => item.jumlah > 0);
    const disederhanakan = [
        { kode: 'rumus-array', label: 'Rumus array tampil sebagai rumus biasa', jumlah: rumusArray },
    ].filter((item) => item.jumlah > 0);

    return {
        jumlahLembar: detail.lembar.length,
        lembarTersembunyi: detail.lembar.filter((l) => l.tersembunyi !== 'tidak').length,
        selTerisi: jumlah(detail.lembar, (l) => l.jumlah_sel),
        rumus: jumlah(detail.lembar, (l) => l.jumlah_rumus),
        rumusArray,
        rumusTanpaCache,
        merge: jumlah(detail.lembar, (l) => l.tata_letak.merge.length),
        // The API does not send defined names, so Studio cannot count them.
        namaTerdefinisi: 0,
        tidakTerbawa,
        disederhanakan,
    };
}

/**
 * A master from the server in the same shape as a local import, so it opens through the same tab flow.
 * The calculation mode is always NO_CALCULATION: Studio shows the cached values from the server.
 */
export function masterKeHasil(detail: IWorkbookDetail, sel: SelPerLembar): ImporBerhasil {
    return {
        status: 'ok',
        nama: detail.nama,
        ukuran: detail.ukuran,
        data: toWorkbookData(detail, sel),
        ringkasan: ringkasMaster(detail, sel),
        modeHitung: 'NO_CALCULATION',
    };
}
