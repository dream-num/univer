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
 * Export of a Univer workbook (IWorkbookData) to .xlsx, in the client, with the ExcelJS that the import already loads.
 * Pure: no DOM, no network. Studio calculates nothing here; a formula cell keeps its text and the value Univer holds.
 *
 * Injection policy: a cell is a formula only when the snapshot says so (`f` starts with "="). A text value that starts
 * with = + - @ (or a tab / carriage return) and has no `f` is written as a string cell. In .xlsx a string cell is text
 * for Excel and never runs; unlike CSV it needs no quote prefix. Text that came from the server therefore stays text.
 */

import type { ICellData, IColumnData, IRowData, IStyleData, IWorkbookData, IWorksheetData, Nullable } from '@univerjs/core';
import { muatExcelJs, tambalXlsx } from '@sidik/xlsx-import';
import { BooleanNumber, BorderStyleTypes, CellValueType, FormulaType, HorizontalAlign, VerticalAlign, WorksheetHiddenState, WrapStrategy } from '@univerjs/core';

const PX_PER_CHAR = 7;
const PX_PER_POINT = 96 / 72;
const MAKS_BARIS = 1048576;
const MAKS_KOLOM = 16384;
const KARAKTER_NAMA_LEMBAR = /[\\/?*[\]:]/g;
const GALAT_EXCEL = new Set(['#NULL!', '#DIV/0!', '#VALUE!', '#REF!', '#NAME?', '#NUM!', '#N/A']);

/** Functions Excel only knows with the _xlfn. prefix in the file. The import strips the prefix, so the export puts it back. */
const FUNGSI_XLFN = new Set([
    'CONCAT',
    'TEXTJOIN',
    'IFS',
    'SWITCH',
    'MAXIFS',
    'MINIFS',
    'XLOOKUP',
    'XMATCH',
    'IFNA',
    'XOR',
    'DAYS',
    'ISOWEEKNUM',
    'STDEV.S',
    'STDEV.P',
    'VAR.S',
    'VAR.P',
    'MODE.SNGL',
    'PERCENTILE.INC',
    'PERCENTILE.EXC',
    'QUARTILE.INC',
    'QUARTILE.EXC',
    'RANK.EQ',
    'RANK.AVG',
    'T.TEST',
    'T.DIST',
    'T.INV',
    'T.INV.2T',
    'T.DIST.2T',
    'T.DIST.RT',
    'NORM.DIST',
    'NORM.INV',
    'NORM.S.DIST',
    'NORM.S.INV',
    'CHISQ.DIST',
    'CHISQ.INV',
    'F.DIST',
    'F.INV',
    'CONFIDENCE.NORM',
    'CONFIDENCE.T',
    'COVARIANCE.S',
    'COVARIANCE.P',
    'FORECAST.LINEAR',
    'CEILING.MATH',
    'FLOOR.MATH',
    'BINOM.DIST',
    'BINOM.INV',
    'EXPON.DIST',
    'GAMMA.DIST',
    'LOGNORM.DIST',
    'POISSON.DIST',
    'WEIBULL.DIST',
    'Z.TEST',
    'SEQUENCE',
    'LET',
]);
const FUNGSI_XLWS = new Set(['FILTER', 'SORT', 'SORTBY', 'UNIQUE']);

/** Splits a formula into quoted strings and the rest, so a function name inside "..." is never touched. */
function perbaikiDiLuarKutip(teks: string, ubah: (bagian: string) => string): string {
    return teks.split(/("(?:[^"]|"")*")/).map((bagian, i) => (i % 2 === 1 ? bagian : ubah(bagian))).join('');
}

/** Univer formula text ("=SUM(A1)") to what the file stores (no "=", prefixes for newer functions, no @ of an implicit slice). */
export function rumusUntukExcel(f: string): string {
    let teks = f.startsWith('=') ? f.slice(1) : f;
    // The import writes a bare range as `@range` to ask Univer for the implicit slice; Excel stores the plain range.
    if (/^@(?:(?:'(?:[^']|'')+'|[A-Z_][\w.]*)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?$/i.test(teks.trim())) {
        teks = teks.trim().slice(1);
    }
    return perbaikiDiLuarKutip(teks, (bagian) =>
        bagian.replace(/(^|[^\w.])([A-Z][A-Z0-9.]*)(?=\()/gi, (semua, awal: string, nama: string) => {
            const besar = nama.toUpperCase();
            if (FUNGSI_XLWS.has(besar)) {
                return `${awal}_xlfn._xlws.${besar}`;
            }
            return FUNGSI_XLFN.has(besar) ? `${awal}_xlfn.${besar}` : semua;
        }));
}

/** A name that Excel accepts: no \ / ? * [ ] :, 1 to 31 characters, no apostrophe at the ends, unique without regard to case. */
export function namaLembarAman(nama: string, terpakai: ReadonlySet<string>): string {
    let dasar = nama.replace(KARAKTER_NAMA_LEMBAR, ' ').replace(/[\u0000-\u001F]/g, ' ').trim().replace(/^'+|'+$/g, '');
    if (dasar === '' || dasar.toLowerCase() === 'history') {
        dasar = 'Lembar';
    }
    dasar = dasar.slice(0, 31);
    let calon = dasar;
    for (let n = 2; terpakai.has(calon.toLowerCase()); n += 1) {
        const akhiran = ` (${n})`;
        calon = `${dasar.slice(0, 31 - akhiran.length)}${akhiran}`;
    }
    return calon;
}

/** A file name the browser and Windows accept: no \ / : * ? " < > | or control characters, no dots or spaces at the end. */
export function namaBerkasAman(nama: string | undefined, bawaan = 'workbook', ekstensi: 'xlsx' | 'xlsm' = 'xlsx'): string {
    let dasar = (nama ?? '')
        .replace(/\.(xlsx|xlsm|xls)$/i, '')
        .replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\.+/, '')
        .replace(/[. ]+$/, '');
    if (/^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(dasar)) {
        dasar = `_${dasar}`;
    }
    dasar = dasar.slice(0, 100).replace(/[. ]+$/, '');
    return `${dasar === '' ? bawaan : dasar}.${ekstensi}`;
}

function warnaArgb(warna: unknown): string | undefined {
    if (typeof warna !== 'string') {
        return undefined;
    }
    const heks = /^#([0-9a-f]{6})$/i.exec(warna.trim());
    if (heks) {
        return `FF${heks[1].toUpperCase()}`;
    }
    const pendek = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(warna.trim());
    if (pendek) {
        return `FF${pendek[1]}${pendek[1]}${pendek[2]}${pendek[2]}${pendek[3]}${pendek[3]}`.toUpperCase();
    }
    const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(warna);
    if (rgb) {
        return `FF${[rgb[1], rgb[2], rgb[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    }
    return undefined;
}

const GARIS: Partial<Record<BorderStyleTypes, string>> = {
    [BorderStyleTypes.THIN]: 'thin',
    [BorderStyleTypes.HAIR]: 'hair',
    [BorderStyleTypes.DOTTED]: 'dotted',
    [BorderStyleTypes.DASHED]: 'dashed',
    [BorderStyleTypes.DASH_DOT]: 'dashDot',
    [BorderStyleTypes.DASH_DOT_DOT]: 'dashDotDot',
    [BorderStyleTypes.DOUBLE]: 'double',
    [BorderStyleTypes.MEDIUM]: 'medium',
    [BorderStyleTypes.MEDIUM_DASHED]: 'mediumDashed',
    [BorderStyleTypes.MEDIUM_DASH_DOT]: 'mediumDashDot',
    [BorderStyleTypes.MEDIUM_DASH_DOT_DOT]: 'mediumDashDotDot',
    [BorderStyleTypes.SLANT_DASH_DOT]: 'slantDashDot',
    [BorderStyleTypes.THICK]: 'thick',
};

const RATA: Partial<Record<HorizontalAlign, string>> = {
    [HorizontalAlign.LEFT]: 'left',
    [HorizontalAlign.CENTER]: 'center',
    [HorizontalAlign.RIGHT]: 'right',
    [HorizontalAlign.JUSTIFIED]: 'justify',
    [HorizontalAlign.BOTH]: 'justify',
    [HorizontalAlign.DISTRIBUTED]: 'distributed',
};

const RATA_TEGAK: Partial<Record<VerticalAlign, string>> = {
    [VerticalAlign.TOP]: 'top',
    [VerticalAlign.MIDDLE]: 'middle',
    [VerticalAlign.BOTTOM]: 'bottom',
};

/** The basic look of one cell: font, fill, border, alignment, number format. Anything else in the style is not carried. */
function gayaExcel(s: IStyleData): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const font: Record<string, unknown> = {};
    if (s.ff) {
        font.name = s.ff;
    }
    if (typeof s.fs === 'number') {
        font.size = s.fs;
    }
    if (s.bl === BooleanNumber.TRUE) {
        font.bold = true;
    }
    if (s.it === BooleanNumber.TRUE) {
        font.italic = true;
    }
    if (s.ul?.s === BooleanNumber.TRUE) {
        font.underline = true;
    }
    if (s.st?.s === BooleanNumber.TRUE) {
        font.strike = true;
    }
    const teks = warnaArgb(s.cl?.rgb);
    if (teks) {
        font.color = { argb: teks };
    }
    if (Object.keys(font).length > 0) {
        out.font = font;
    }
    const isi = warnaArgb(s.bg?.rgb);
    if (isi) {
        out.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isi } };
    }
    if (s.bd) {
        const bingkai: Record<string, unknown> = {};
        for (const [sisi, nama] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']] as const) {
            const garis = s.bd[sisi];
            const gaya = garis?.s === undefined ? undefined : GARIS[garis.s];
            if (garis && gaya) {
                bingkai[nama] = { style: gaya, color: { argb: warnaArgb(garis.cl?.rgb) ?? 'FF000000' } };
            }
        }
        if (Object.keys(bingkai).length > 0) {
            out.border = bingkai;
        }
    }
    const rata: Record<string, unknown> = {};
    const ht = s.ht == null ? undefined : RATA[s.ht];
    if (ht) {
        rata.horizontal = ht;
    }
    const vt = s.vt == null ? undefined : RATA_TEGAK[s.vt];
    if (vt) {
        rata.vertical = vt;
    }
    if (s.tb === WrapStrategy.WRAP) {
        rata.wrapText = true;
    }
    if (Object.keys(rata).length > 0) {
        out.alignment = rata;
    }
    const pola = s.n?.pattern;
    if (typeof pola === 'string' && pola !== '' && pola !== 'General') {
        out.numFmt = pola;
    }
    return out;
}

type Gayaan = IWorkbookData['styles'];

function cariGaya(sel: ICellData, gaya: Gayaan): IStyleData | undefined {
    const s = sel.s as Nullable<string | IStyleData>;
    if (s === undefined || s === null) {
        return undefined;
    }
    return typeof s === 'string' ? gaya?.[s] ?? undefined : s;
}

/** Plain text of a rich text cell (`p`), used only when the cell has no `v`. */
function teksKaya(sel: ICellData): string | undefined {
    const aliran = sel.p?.body?.dataStream;
    if (typeof aliran !== 'string') {
        return undefined;
    }
    const teks = aliran.replace(/\r\n$/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    return teks === '' ? undefined : teks;
}

function nilaiSel(sel: ICellData): string | number | boolean | undefined {
    let v: unknown = sel.v;
    if (v === undefined || v === null || v === '') {
        v = teksKaya(sel);
        if (v === undefined) {
            return undefined;
        }
        return String(v);
    }
    if (sel.t === CellValueType.BOOLEAN) {
        return v === true || v === 1 || String(v).toUpperCase() === 'TRUE' || v === '1';
    }
    if (sel.t === CellValueType.NUMBER || (sel.t === undefined && typeof v === 'number')) {
        const angka = typeof v === 'number' ? v : Number(String(v).trim());
        // Full precision: the double goes to the file as it is. A string that is not a number stays text.
        return Number.isFinite(angka) ? angka : String(v);
    }
    if (typeof v === 'boolean') {
        return v;
    }
    return String(v);
}

function asalHasil(nilai: string | number | boolean | undefined): unknown {
    if (typeof nilai === 'string' && GALAT_EXCEL.has(nilai)) {
        return { error: nilai };
    }
    return nilai;
}

function tulisSel(ws: any, r: number, c: number, sel: ICellData, gaya: Gayaan): void {
    const nilai = nilaiSel(sel);
    const f = typeof sel.f === 'string' && sel.f.trim().length > 1 ? sel.f : undefined;
    const gayaSel = cariGaya(sel, gaya);
    const adaGaya = gayaSel !== undefined && Object.keys(gayaSel).length > 0;
    if (nilai === undefined && f === undefined && !adaGaya) {
        return;
    }
    const cell = ws.getCell(r + 1, c + 1);
    if (f !== undefined) {
        const rumus: Record<string, unknown> = { formula: rumusUntukExcel(f), result: asalHasil(nilai) };
        if (sel.ft === FormulaType.ARRAY && typeof sel.ref === 'string') {
            rumus.shareType = 'array';
            rumus.ref = sel.ref;
        }
        cell.value = rumus;
    } else if (nilai !== undefined) {
        // A value without `f` is data, whatever it starts with. See the policy at the top of the file.
        cell.value = nilai;
    }
    if (adaGaya) {
        const g = gayaExcel(gayaSel);
        for (const kunci of Object.keys(g)) {
            cell[kunci] = g[kunci];
        }
    }
}

function tulisLembar(ws: any, lembar: Partial<IWorksheetData>, gaya: Gayaan): void {
    const kolom = (lembar.columnData ?? {}) as Record<string, IColumnData | undefined>;
    for (const [kunci, k] of Object.entries(kolom)) {
        const idx = Number(kunci);
        if (!k || !Number.isInteger(idx) || idx < 0 || idx >= MAKS_KOLOM) {
            continue;
        }
        const col = ws.getColumn(idx + 1);
        if (typeof k.w === 'number' && k.w > 0) {
            col.width = k.w / PX_PER_CHAR;
        }
        if (k.hd === BooleanNumber.TRUE) {
            col.hidden = true;
        }
    }
    const baris = (lembar.rowData ?? {}) as Record<string, IRowData | undefined>;
    for (const [kunci, b] of Object.entries(baris)) {
        const idx = Number(kunci);
        if (!b || !Number.isInteger(idx) || idx < 0 || idx >= MAKS_BARIS) {
            continue;
        }
        const row = ws.getRow(idx + 1);
        if (typeof b.h === 'number' && b.h > 0) {
            row.height = b.h / PX_PER_POINT;
        }
        if (b.hd === BooleanNumber.TRUE) {
            row.hidden = true;
        }
    }

    const sel = (lembar.cellData ?? {}) as Record<string, Record<string, ICellData | undefined> | undefined>;
    for (const [rk, isiBaris] of Object.entries(sel)) {
        const r = Number(rk);
        if (!isiBaris || !Number.isInteger(r) || r < 0 || r >= MAKS_BARIS) {
            continue;
        }
        for (const [ck, isi] of Object.entries(isiBaris)) {
            const c = Number(ck);
            if (!isi || !Number.isInteger(c) || c < 0 || c >= MAKS_KOLOM) {
                continue;
            }
            tulisSel(ws, r, c, isi, gaya);
        }
    }

    for (const m of lembar.mergeData ?? []) {
        if (m.endRow > m.startRow || m.endColumn > m.startColumn) {
            ws.mergeCells(m.startRow + 1, m.startColumn + 1, m.endRow + 1, m.endColumn + 1);
        }
    }

    const beku = lembar.freeze;
    if (beku && (beku.xSplit > 0 || beku.ySplit > 0)) {
        ws.views = [{ state: 'frozen', xSplit: beku.xSplit, ySplit: beku.ySplit }];
    }
    if (lembar.showGridlines === BooleanNumber.FALSE) {
        ws.views = [{ ...(ws.views?.[0] ?? {}), showGridLines: false }];
    }
    const tab = warnaArgb(lembar.tabColor);
    if (tab) {
        ws.properties.tabColor = { argb: tab };
    }
}

/**
 * IWorkbookData to the bytes of an .xlsx. Carries: values (full precision), formula text with the value Univer holds,
 * several sheets in order, merged cells, column widths and row heights, hidden sheets/rows/columns, frozen panes and the
 * basic look (font, fill, border, alignment, number format). Not carried: defined names, data validation, conditional
 * formats, images, comments, hyperlinks, rich text styling (kept as plain text), protection and Univer plugin data.
 */
export async function bangunXlsx(data: IWorkbookData): Promise<Uint8Array> {
    const ExcelJS = await muatExcelJs();
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Sidik Studio';
    wb.calcProperties = { fullCalcOnLoad: true };

    const urutan = (data.sheetOrder?.length ?? 0) > 0 ? data.sheetOrder : Object.keys(data.sheets ?? {});
    const terpakai = new Set<string>();
    for (const id of urutan) {
        const lembar = data.sheets?.[id];
        if (!lembar) {
            continue;
        }
        const nama = namaLembarAman(lembar.name ?? id, terpakai);
        terpakai.add(nama.toLowerCase());
        const ws = wb.addWorksheet(nama);
        if (lembar.hidden === WorksheetHiddenState.HIDDEN) {
            ws.state = 'hidden';
        } else if (lembar.hidden === WorksheetHiddenState.VERY_HIDDEN) {
            ws.state = 'veryHidden';
        }
        tulisLembar(ws, lembar, data.styles);
    }
    if (wb.worksheets.length === 0) {
        wb.addWorksheet('Lembar');
    }
    // A workbook with no visible sheet does not open in Excel.
    if (wb.worksheets.every((w: any) => w.state !== 'visible')) {
        wb.worksheets[0].state = 'visible';
    }
    const keluar = (await wb.xlsx.writeBuffer()) as ArrayBuffer | Uint8Array;
    return new Uint8Array(keluar);
}

export const TIPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const TIPE_XLSM = 'application/vnd.ms-excel.sheet.macroEnabled.12';

export interface IUnduhan {
    bytes: Uint8Array;
    /** Name for the download, with the extension of the original file when it was patched. */
    nama: string;
    tipe: string;
    /** 'tambal': the original file with only the changed cells written; 'bangun': a new file built from the sheet. */
    mode: 'tambal' | 'bangun';
    /** Things the user must know about this download. Never empty when something was left out. */
    peringatan: string[];
}

export interface IBahanUnduhan {
    nama: string;
    kini: IWorkbookData;
    /** The bytes of the file as it was opened, and the snapshot taken right after the import. Both or neither. */
    asli?: Uint8Array;
    awal?: IWorkbookData;
}

export const PERINGATAN_STRUKTUR = 'Struktur berubah; download dibangun ulang, makro/gambar tidak ikut';

/**
 * The download of one workbook. A file opened through Impor is patched: its own bytes come back with only the cells
 * that changed rewritten, so macros, images, styles, conditional formats and the rest stay byte for byte. When the
 * change cannot be patched safely (rows, columns or sheets added or removed, merges changed) the file is built again
 * from the sheet, and the warning says what is lost. Data from the server has no original and is always built.
 */
export async function siapkanUnduhan(bahan: IBahanUnduhan): Promise<IUnduhan> {
    let alasanBangun: string | undefined;
    if (bahan.asli !== undefined && bahan.awal !== undefined) {
        try {
            const hasil = await tambalXlsx(bahan.asli, bahan.awal, bahan.kini, { ubahRumus: rumusUntukExcel });
            if (hasil.status === 'ok') {
                const xlsm = /\.xlsm$/i.test(bahan.nama);
                return {
                    bytes: hasil.bytes,
                    nama: namaBerkasAman(bahan.nama, 'workbook', xlsm ? 'xlsm' : 'xlsx'),
                    tipe: xlsm ? TIPE_XLSM : TIPE_XLSX,
                    mode: 'tambal',
                    peringatan: hasil.peringatan,
                };
            }
            alasanBangun = hasil.alasan;
        } catch (error) {
            alasanBangun = error instanceof Error ? error.message : String(error);
        }
    }
    return {
        bytes: await bangunXlsx(bahan.kini),
        nama: namaBerkasAman(bahan.nama),
        tipe: TIPE_XLSX,
        mode: 'bangun',
        peringatan: alasanBangun === undefined ? [] : [`${PERINGATAN_STRUKTUR} (${alasanBangun}).`],
    };
}
