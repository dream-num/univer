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
 * The "sheet mode" of the Data Acuan screen as the workbook data Univer opens, and the way back: which cell of the
 * sheet is which cell of the reference data, which cells are locked, and what a sheet cell turns into in the `edits`
 * map the table mode already uses. No Univer instance is needed, so the tests run in node.
 *
 * One workbook, one sheet per reference sheet. Row 0 holds the titles, column 0 the row key (read only). A cell is
 * read back by comparing it with the value it was built with: only a cell that differs is an edit, so a number the
 * file wrote as `0.50` is not an edit just because the sheet shows `0.5`.
 *
 * A formula typed in the sheet is only a calculator. What is sent is the number the sheet calculated, as plain decimal
 * text and never rounded; the formula text is not kept. A result that is not a finite number is an edit with an error
 * text, so the same validation as the table mode refuses it and the cell turns red.
 */

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { BooleanNumber, CellValueType, HorizontalAlign, LocaleType, VerticalAlign } from '@univerjs/core';
import type { IBarisAcuan, ILembarTerbaca } from './acuan-grid';
import type { NilaiSel } from './api/angka-teks';
import type { IKolomAcuan, ILembarAcuan } from './api/tipe';
import {
    angkaTepat,
    berubahDariLama,
    bisaDiedit,
    kunciSel,
    labelSel,
    selBerbeda,
    teksSel,
    urutkanBarisTampil,
} from './acuan-grid';

export const ID_BUKU_ACUAN = 'sidik-data-acuan';

export const TEKS_RUMUS_ACUAN = 'Rumus hanya alat bantu hitung; yang disimpan nilai hasilnya.';
export const TEKS_SEL_TERKUNCI = 'Sel ini terkunci (abu-abu) dan dikembalikan ke nilai semula.';
export const GALAT_ANGKA_DI_KOLOM_TEKS = 'Angka hasil tempel di kolom teks (nol di depan bisa hilang). Ketik ulang sel ini sebagai teks.';
export const GALAT_NOL_DI_DEPAN = 'Kolom ini menyimpan angka: nol di depan akan hilang (007 jadi 7). Tulis tanpa nol di depan.';
export const GALAT_HASIL_RUMUS = 'Hasil rumus bukan angka hingga. Sel ini tidak dikirim; perbaiki rumusnya.';
export const BARIS_JUDUL = 0;
export const KOLOM_KUNCI = 0;
/** Empty rows and columns after the data, so the sheet does not end exactly at the last cell. */
const BARIS_SISA = 8;
const KOLOM_SISA = 1;

/** What a sheet cell holds: a number, a text, or nothing. */
export type NilaiLembar = string | number | null;

export type StatusSel = 'normal' | 'terkunci' | 'belum' | 'dasar' | 'salah';

export const WARNA_STATUS: Readonly<Record<StatusSel, string>> = {
    normal: '#FFFFFF',
    terkunci: '#F1F3F6',
    belum: '#FFE08A',
    dasar: '#DCEBFA',
    salah: '#FAD4D4',
};

const GAYA_JUDUL = 'judul';
const GAYA_KUNCI = 'kunci';
const TEKS_GELAP = '#1F2937';

function gayaDasar(warna: string, teks: boolean, tebal = false): IStyleData {
    return {
        bg: { rgb: warna },
        cl: { rgb: TEKS_GELAP },
        vt: VerticalAlign.MIDDLE,
        fs: 11,
        ...(teks ? { n: { pattern: '@' } } : {}),
        ...(tebal ? { bl: BooleanNumber.TRUE } : {}),
    };
}

/** Style id of a cell: its status and whether the cell is a text cell (`@`, so a date or a serial number stays text). */
export function idGaya(status: StatusSel, teks: boolean): string {
    return `${status}-${teks ? 't' : 'u'}`;
}

function semuaGaya(): Record<string, IStyleData> {
    const gaya: Record<string, IStyleData> = {
        [GAYA_JUDUL]: {
            bl: BooleanNumber.TRUE,
            bg: { rgb: '#DDE6F3' },
            cl: { rgb: TEKS_GELAP },
            vt: VerticalAlign.MIDDLE,
            ht: HorizontalAlign.LEFT,
            fs: 11,
            n: { pattern: '@' },
        },
        [GAYA_KUNCI]: { ...gayaDasar(WARNA_STATUS.terkunci, true, true), ht: HorizontalAlign.LEFT },
    };
    for (const status of Object.keys(WARNA_STATUS) as StatusSel[]) {
        for (const teks of [true, false]) {
            gaya[idGaya(status, teks)] = gayaDasar(WARNA_STATUS[status], teks);
        }
    }
    return gaya;
}

// ---------- numbers and texts ----------

/**
 * A finite number as plain decimal text, never with an exponent (the screen's number reader does not take one) and never
 * rounded: the digits are those of the shortest text that gives the same double back.
 */
export function teksDesimal(n: number): string {
    if (!Number.isFinite(n)) {
        return String(n);
    }
    const mentah = String(n);
    const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(mentah);
    if (m === null) {
        return mentah === '-0' ? '0' : mentah;
    }
    const [, tanda, bulat, pecahan = '', eksponen] = m;
    const digit = bulat + pecahan;
    const titik = bulat.length + Number(eksponen);
    if (titik <= 0) {
        return `${tanda}0.${'0'.repeat(-titik)}${digit}`;
    }
    if (titik >= digit.length) {
        return `${tanda}${digit}${'0'.repeat(titik - digit.length)}`;
    }
    return `${tanda}${digit.slice(0, titik)}.${digit.slice(titik)}`;
}

/**
 * A formula of plain arithmetic written the way it is said in Indonesian (`=1,0001+0,0001`) in the form the sheet
 * calculates (`=1.0001+0.0001`). Only a formula with no function and no letter is touched: there a comma between two
 * digits cannot be an argument separator. Anything else is left to the sheet. Null when nothing needs to change.
 */
export function perbaikiRumusKoma(rumus: string): string | null {
    const t = rumus.trim();
    if (!/^=[\d\s.,+\-*/^()%]+$/.test(t) || !/\d,\d/.test(t)) {
        return null;
    }
    return t.replace(/(\d),(?=\d)/g, '$1.');
}

/** An Excel error shown as the value of a cell. */
export function adalahGalatRumus(nilai: unknown): boolean {
    return typeof nilai === 'string' && /^#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|ERROR!|SPILL!|CALC!|GETTING_DATA)/i.test(nilai.trim());
}

function kolomAngka(kolom: IKolomAcuan): boolean {
    return kolom.tipe === 'desimal' || kolom.tipe === 'desimal_opsional' || kolom.tipe === 'desimal_kosong' || kolom.tipe === 'bulat';
}

/** The sheet value of a cell of the file: an exact number as a number, everything else as the text of the file. */
export function nilaiAwalSel(nilai: NilaiSel | undefined): NilaiLembar {
    if (nilai === undefined || nilai.jenis === 'kosong') {
        return null;
    }
    if (nilai.jenis === 'bool') {
        return nilai.nilai ? 'Ya' : 'Tidak';
    }
    if (nilai.jenis === 'angka') {
        const n = Number(nilai.teks);
        // A literal longer than a double holds stays text, so it is shown and kept exactly as the file wrote it.
        if ('nilai' in angkaTepat(nilai.teks) && Number.isFinite(n)) {
            return n;
        }
        return nilai.teks;
    }
    return nilai.teks;
}

/** The sheet value of a text typed (or kept) in the edit map. */
function nilaiDariEdit(kolom: IKolomAcuan, teks: string): NilaiLembar {
    if (kolom.tipe === 'boolean') {
        return teks === 'true' ? 'Ya' : teks === 'false' ? 'Tidak' : teks;
    }
    if (kolomAngka(kolom) || kolom.tipe === 'angka_atau_teks') {
        const hasil = angkaTepat(teks);
        if ('nilai' in hasil) {
            return hasil.nilai;
        }
    }
    return teks === '' ? null : teks;
}

function nilaiSelLembar(v: NilaiLembar): ICellData | undefined {
    if (v === null) {
        return undefined;
    }
    return typeof v === 'number' ? { v, t: CellValueType.NUMBER } : { v, t: CellValueType.STRING };
}

// ---------- the workbook ----------

export interface IPosisiAcuan {
    idLembar: string;
    /** Sheet row, 0 is the title row. */
    baris: number;
    /** Sheet column, 0 is the row key. */
    kolom: number;
}

export interface IPetaLembarAcuan {
    idLembar: string;
    kode: string;
    lembar: ILembarAcuan;
    /** The rows in the order of the sheet (row `i + 1` of the sheet). */
    baris: IBarisAcuan[];
    /** `nilai[i][j]` is the cell of data row `i`, column `j` of the schema (sheet row `i + 1`, column `j + 1`). */
    nilai: Array<Array<NilaiSel | undefined>>;
    /** What each cell was built with from the file (not from an edit), to tell an edit from a cell nobody touched. */
    awal: NilaiLembar[][];
    /** Whether the cell may be edited at all (the draft is open, the column and the cell allow it). */
    bisa: boolean[][];
    /** Whether the cell is a text cell (`@`), which decides the style id it is painted with. */
    teks: boolean[][];
    /** Rows and columns the sheet holds, including the empty ones after the data. */
    jumlahBaris: number;
    jumlahKolom: number;
}

export interface IBukuAcuan {
    data: IWorkbookData;
    lembar: IPetaLembarAcuan[];
    /** Where each cell key of the edit map sits in the workbook. */
    posisi: Map<string, IPosisiAcuan>;
    bisaUbah: boolean;
}

export interface ILapisanAcuan {
    edits: ReadonlyMap<string, string>;
    galat: ReadonlyMap<string, string>;
    /** The cells of the base version, to colour the ones that differ from it. */
    dasar?: ReadonlyMap<string, NilaiSel>;
}

export function judulKolom(k: IKolomAcuan): string {
    return `${k.label}${k.satuan !== null && k.satuan !== '' ? ` (${k.satuan})` : ''}${k.perlu_konfirmasi ? ' *' : ''}`;
}

/** The name of a sheet of the workbook: no character Excel forbids, at most 31 long, and never the same as another. */
function namaLembar(label: string, dipakai: Set<string>): string {
    const bersih = (label.replace(/[[\]:*?/\\]/g, '-').trim() || 'Lembar').slice(0, 28);
    let nama = bersih;
    let n = 2;
    while (dipakai.has(nama.toLowerCase())) {
        nama = `${bersih} ${n}`;
        n += 1;
    }
    dipakai.add(nama.toLowerCase());
    return nama;
}

/** The status of one cell: what colour it gets. */
export function statusSel(
    kunci: string,
    nilai: NilaiSel | undefined,
    bisa: boolean,
    lapisan: ILapisanAcuan
): StatusSel {
    if (!bisa) {
        return 'terkunci';
    }
    if (lapisan.galat.has(kunci)) {
        return 'salah';
    }
    const teks = lapisan.edits.get(kunci);
    if (teks !== undefined && berubahDariLama(teks, nilai)) {
        return 'belum';
    }
    if (lapisan.dasar !== undefined && selBerbeda(nilai, lapisan.dasar.get(kunci))) {
        return 'dasar';
    }
    return 'normal';
}

function perluTeks(kolom: IKolomAcuan, awal: NilaiLembar): boolean {
    if (kolomAngka(kolom)) {
        return false;
    }
    // `angka_atau_teks` is a text cell as well: a number typed there keeps its digits (007 is not turned into 7 by the sheet).
    return awal !== undefined;
}

/**
 * The workbook of the loaded version. `bisaUbah` false (a version that is not a draft) draws every cell as read only;
 * the screen then opens the workbook in viewer mode. The edit map is drawn too: a typed value is shown, so a rebuild
 * (a tab change in the table mode, a reload that keeps what was typed) does not lose it.
 */
export function bangunBukuAcuan(terbaca: readonly ILembarTerbaca[], bisaUbah: boolean, lapisan: ILapisanAcuan): IBukuAcuan {
    const sheets: Record<string, IWorksheetData> = {};
    const urutan: string[] = [];
    const peta: IPetaLembarAcuan[] = [];
    const posisi = new Map<string, IPosisiAcuan>();
    const nama = new Set<string>();

    terbaca.forEach(({ lembar, baris: mentah }, indeks) => {
        const idLembar = `acuan-${indeks}`;
        const baris = urutkanBarisTampil(lembar, mentah);
        const nilai: Array<Array<NilaiSel | undefined>> = [];
        const awal: NilaiLembar[][] = [];
        const bisa: boolean[][] = [];
        const teksPeta: boolean[][] = [];
        const cellData: Record<number, Record<number, ICellData>> = { [BARIS_JUDUL]: {} };

        cellData[BARIS_JUDUL][KOLOM_KUNCI] = { v: 'Baris', t: CellValueType.STRING, s: GAYA_JUDUL };
        lembar.kolom.forEach((k, j) => {
            cellData[BARIS_JUDUL][j + 1] = { v: judulKolom(k), t: CellValueType.STRING, s: GAYA_JUDUL };
        });

        baris.forEach((b, i) => {
            const r = i + 1;
            const isi: Record<number, ICellData> = { [KOLOM_KUNCI]: { v: b.kunci, t: CellValueType.STRING, s: GAYA_KUNCI } };
            const nilaiBaris: Array<NilaiSel | undefined> = [];
            const awalBaris: NilaiLembar[] = [];
            const bisaBaris: boolean[] = [];
            const teksBaris: boolean[] = [];
            lembar.kolom.forEach((k, j) => {
                const sel = b.sel.get(k.kode);
                const kunci = kunciSel(lembar.kode, b.kunci, k.kode);
                const boleh = bisaUbah && bisaDiedit(lembar, k, sel).bisa;
                const dasarAwal = nilaiAwalSel(sel);
                const teks = perluTeks(k, dasarAwal);
                const diEdit = lapisan.edits.get(kunci);
                const tampil = boleh && diEdit !== undefined ? nilaiDariEdit(k, diEdit) : dasarAwal;
                const status = statusSel(kunci, sel, boleh, lapisan);
                const data: ICellData = { ...nilaiSelLembar(tampil), s: idGaya(status, teks) };
                isi[j + 1] = data;
                nilaiBaris.push(sel);
                awalBaris.push(dasarAwal);
                bisaBaris.push(boleh);
                teksBaris.push(teks);
                posisi.set(kunci, { idLembar, baris: r, kolom: j + 1 });
            });
            cellData[r] = isi;
            nilai.push(nilaiBaris);
            awal.push(awalBaris);
            bisa.push(bisaBaris);
            teksPeta.push(teksBaris);
        });

        const jumlahBaris = baris.length + 1 + BARIS_SISA;
        const jumlahKolom = lembar.kolom.length + 1 + KOLOM_SISA;
        const columnData: Record<number, { w: number }> = { [KOLOM_KUNCI]: { w: 140 } };
        lembar.kolom.forEach((k, j) => {
            columnData[j + 1] = { w: Math.min(260, Math.max(120, judulKolom(k).length * 8 + 24)) };
        });
        const rowData: Record<number, { h: number }> = { [BARIS_JUDUL]: { h: 32 } };
        for (let i = 0; i < baris.length; i += 1) {
            rowData[i + 1] = { h: 26 };
        }

        sheets[idLembar] = {
            id: idLembar,
            name: namaLembar(lembar.label, nama),
            rowCount: jumlahBaris,
            columnCount: jumlahKolom,
            defaultRowHeight: 26,
            showGridlines: BooleanNumber.TRUE,
            // The titles and the row key stay in view while the sheet scrolls.
            freeze: { xSplit: 1, ySplit: 1, startColumn: 1, startRow: 1 },
            cellData,
            rowData,
            columnData,
        } as unknown as IWorksheetData;
        urutan.push(idLembar);
        peta.push({ idLembar, kode: lembar.kode, lembar, baris, nilai, awal, bisa, teks: teksPeta, jumlahBaris, jumlahKolom });
    });

    const data = {
        id: ID_BUKU_ACUAN,
        name: 'Data Acuan',
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles: semuaGaya(),
        sheetOrder: urutan,
        sheets,
    } as unknown as IWorkbookData;
    return { data, lembar: peta, posisi, bisaUbah };
}

/** The style id a place of the sheet is painted with (title, row key, or a data cell by status). */
export function idGayaSel(l: IPetaLembarAcuan, baris: number, kolom: number, status: StatusSel): string {
    if (baris === BARIS_JUDUL) {
        return GAYA_JUDUL;
    }
    if (kolom === KOLOM_KUNCI) {
        return GAYA_KUNCI;
    }
    return idGaya(status, l.teks[baris - 1]?.[kolom - 1] ?? true);
}

/**
 * The whole cell data of a place as the file built it, with the style of a locked cell: the value, its type (so `1.0`
 * stays the text `1.0` and does not become the number 1) and the style. Written with a mutation to put a locked cell back.
 */
export function selPulih(buku: IBukuAcuan, idLembar: string, baris: number, kolom: number): ICellData {
    const l = petaLembarDariId(buku, idLembar);
    const v = nilaiAsliDiPosisi(buku, idLembar, baris, kolom);
    const s = l === undefined ? undefined : idGayaSel(l, baris, kolom, 'terkunci');
    return typeof v === 'number' ? { v, t: CellValueType.NUMBER, s } : { v: v ?? '', t: CellValueType.STRING, s };
}

export function petaLembarDariId(buku: IBukuAcuan, idLembar: string): IPetaLembarAcuan | undefined {
    return buku.lembar.find((l) => l.idLembar === idLembar);
}

/** Whether the cell at this place may be edited. The titles, the row key and every cell the table mode locks are not. */
export function selBisaDieditLembar(buku: IBukuAcuan, idLembar: string, baris: number, kolom: number): boolean {
    const l = petaLembarDariId(buku, idLembar);
    if (l === undefined || !buku.bisaUbah || baris < 1 || kolom < 1) {
        return false;
    }
    return l.bisa[baris - 1]?.[kolom - 1] === true;
}

/** The cell key at a place of the sheet, or undefined for a title, a row key or a place outside the data. */
export function kunciDiPosisi(buku: IBukuAcuan, idLembar: string, baris: number, kolom: number): string | undefined {
    const l = petaLembarDariId(buku, idLembar);
    const b = l?.baris[baris - 1];
    const k = l?.lembar.kolom[kolom - 1];
    if (l === undefined || b === undefined || k === undefined) {
        return undefined;
    }
    return kunciSel(l.lembar.kode, b.kunci, k.kode);
}

/** The value a place of the sheet was built with from the file, to put back a locked cell (titles and keys included). */
export function nilaiAsliDiPosisi(buku: IBukuAcuan, idLembar: string, baris: number, kolom: number): NilaiLembar {
    const l = petaLembarDariId(buku, idLembar);
    if (l === undefined) {
        return null;
    }
    if (baris === BARIS_JUDUL) {
        return kolom === KOLOM_KUNCI ? 'Baris' : l.lembar.kolom[kolom - 1] === undefined ? null : judulKolom(l.lembar.kolom[kolom - 1]);
    }
    if (kolom === KOLOM_KUNCI) {
        return l.baris[baris - 1]?.kunci ?? null;
    }
    return l.awal[baris - 1]?.[kolom - 1] ?? null;
}

// ---------- reading the sheet back ----------

export type MatriksLembar = ReadonlyArray<ReadonlyArray<unknown>>;

export interface IHasilBacaLembar {
    /** The cells that differ from the file, by `kunciSel`, as the text the table mode keeps. */
    edits: Map<string, string>;
    /** Why a cell cannot be sent, from the sheet itself (an error result). */
    galat: Map<string, string>;
    /** Cells of a locked place that were changed (a paste, a fill, a delete). */
    terkunci: IPosisiAcuan[];
    /** Cells whose edit came from a formula. */
    rumus: Set<string>;
    /** Date cells that arrived as a day number: written again as the date, so the sheet shows what will be sent. */
    tulisUlang: Array<{ pos: IPosisiAcuan; sel: ICellData }>;
    /** Formulas that have no result yet. */
    belumHitung: number;
    /** Cells with something in them outside the table (below the rows, right of the columns). They are ignored. */
    diLuar: number;
    /** The sheets that were read, by the `kode` of the reference sheet. */
    dibaca: Set<string>;
    /** Sheets whose titles, row keys or size are not the ones built: a row or column was inserted, removed or moved. They are NOT read. */
    strukturRusak: string[];
    /** Formula cells without a result yet: not an edit, and the edit they had stays. */
    tertunda: Set<string>;
}

/** Whether the titles (row 0) and the row keys (column 0) of a sheet are exactly the ones it was built with, and it still has its rows. */
export function strukturUtuh(buku: IBukuAcuan, idLembar: string, m: MatriksLembar): boolean {
    const l = petaLembarDariId(buku, idLembar);
    if (l === undefined || m.length < l.baris.length + 1) {
        return false;
    }
    for (let c = 0; c <= l.lembar.kolom.length; c += 1) {
        if (!samaNilai(m[BARIS_JUDUL]?.[c], nilaiAsliDiPosisi(buku, idLembar, BARIS_JUDUL, c))) {
            return false;
        }
    }
    for (let r = 1; r <= l.baris.length; r += 1) {
        if (!samaNilai(m[r]?.[KOLOM_KUNCI], l.baris[r - 1].kunci)) {
            return false;
        }
    }
    return true;
}

const PERINTAH_STRUKTUR = /^sheet\.command\.(?:insert-(?:row|col|multi|sheet|range-move|defined)|remove-(?:row|col|sheet)|move-(?:rows|cols|range)|delete-range-move|copy-sheet|set-worksheet-(?:name|order|hide|row-count|col-count)|set-(?:rows?|cols?)-(?:hidden|visible)|set-row-hidden|set-col-hidden|add-worksheet|set-rows|set-cols|set-frozen|cancel-frozen)/;
const PERINTAH_NILAI = /^sheet\.command\.(?:set-range-values|clear-selection|paste|auto-fill|refill|auto-clear|set-.*(?:style|format|border|background)|replace)/;

export const TEKS_STRUKTUR_DITOLAK = 'Menyisipkan, menghapus, memindah atau menyembunyikan baris, kolom dan tab tidak diizinkan di lembar ini.';
export const TEKS_LEMBAR_DIKUNCI = 'Lembar dikunci sementara (sedang menyimpan atau memuat); perubahan ditolak.';

/** The reason a command of the sheet is refused, or undefined to let it run. `dikunci`: a save or a load is under way, or the version is read only. */
export function perintahDitolak(id: string, dikunci: boolean): string | undefined {
    if (PERINTAH_STRUKTUR.test(id)) {
        return TEKS_STRUKTUR_DITOLAK;
    }
    return dikunci && PERINTAH_NILAI.test(id) ? TEKS_LEMBAR_DIKUNCI : undefined;
}

function kosong(nilai: unknown): boolean {
    return nilai === null || nilai === undefined || nilai === '';
}

function samaNilai(a: unknown, b: NilaiLembar): boolean {
    if (kosong(a) || kosong(b)) {
        return kosong(a) && kosong(b);
    }
    return typeof a === typeof b && a === b;
}

/** A date the sheet holds as a day number (what a paste from Excel brings) as `TTTT-BB-HH`; null when it is not a whole day. */
export function tanggalDariSerial(n: number): string | null {
    if (!Number.isInteger(n) || n < 1 || n > 2958465) {
        return null;
    }
    return new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10);
}

/** The text of a cell of the sheet the way the table mode keeps it, and the reason it cannot be sent when it cannot. */
function teksDariSel(kolom: IKolomAcuan, nilai: unknown, lama?: NilaiSel): { teks: string; galat?: string; tanggalDariAngka?: boolean } {
    if (kosong(nilai)) {
        return { teks: '' };
    }
    if (typeof nilai === 'number') {
        if (!Number.isFinite(nilai)) {
            return { teks: Number.isNaN(nilai) ? 'NaN' : String(nilai), galat: GALAT_HASIL_RUMUS };
        }
        if (kolom.tipe === 'boolean') {
            return { teks: nilai === 1 ? 'true' : nilai === 0 ? 'false' : teksDesimal(nilai) };
        }
        if (kolom.tipe === 'tanggal') {
            const iso = tanggalDariSerial(nilai);
            return iso === null ? { teks: teksDesimal(nilai) } : { teks: iso, tanggalDariAngka: true };
        }
        if (kolom.tipe === 'teks' || kolom.tipe === 'teks_kosong') {
            return { teks: teksDesimal(nilai), galat: GALAT_ANGKA_DI_KOLOM_TEKS };
        }
        return { teks: teksDesimal(nilai) };
    }
    if (typeof nilai === 'boolean') {
        return { teks: nilai ? 'true' : 'false' };
    }
    const teks = String(nilai);
    if (kolom.tipe === 'tanggal' && /^\d+$/.test(teks.trim())) {
        // A paste from Excel keeps a date as its day number, even in a text cell. A date is never only digits, so this is that.
        const iso = tanggalDariSerial(Number(teks.trim()));
        if (iso !== null) {
            return { teks: iso, tanggalDariAngka: true };
        }
    }
    if (adalahGalatRumus(teks)) {
        return { teks: teks.trim(), galat: GALAT_HASIL_RUMUS };
    }
    if (kolom.tipe === 'angka_atau_teks' && lama?.jenis !== 'teks' && /^[-+]?0\d/.test(teks.trim())) {
        // Saved as a number, 007 would become 7. A column that holds a number there cannot keep leading zeros.
        return { teks, galat: GALAT_NOL_DI_DEPAN };
    }
    if (kolom.tipe === 'boolean') {
        const t = teks.trim().toLowerCase();
        if (t === 'ya' || t === 'true') {
            return { teks: 'true' };
        }
        if (t === 'tidak' || t === 'false') {
            return { teks: 'false' };
        }
    }
    return { teks };
}

/**
 * Reads the values of the sheets back. `matriks` is by sheet id and holds the whole sheet from its first cell; `rumus`
 * holds the formula text of the same cells (an empty text where there is none), so a formula without a result is noticed.
 */
export function bacaPerubahan(buku: IBukuAcuan, matriks: ReadonlyMap<string, MatriksLembar>, rumus?: ReadonlyMap<string, MatriksLembar>): IHasilBacaLembar {
    const hasil: IHasilBacaLembar = { edits: new Map(), galat: new Map(), terkunci: [], rumus: new Set(), tulisUlang: [], belumHitung: 0, diLuar: 0, dibaca: new Set(), strukturRusak: [], tertunda: new Set() };

    for (const l of buku.lembar) {
        const m = matriks.get(l.idLembar);
        if (m === undefined) {
            continue;
        }
        if (!strukturUtuh(buku, l.idLembar, m)) {
            hasil.strukturRusak.push(l.kode);
            continue;
        }
        hasil.dibaca.add(l.kode);
        const f = rumus?.get(l.idLembar);
        const jumlahKolomData = l.lembar.kolom.length;

        m.forEach((barisSheet, r) => {
            barisSheet.forEach((nilai, c) => {
                const diDalam = r <= l.baris.length && c <= jumlahKolomData;
                if (!diDalam) {
                    if (!kosong(nilai)) {
                        hasil.diLuar += 1;
                    }
                    return;
                }
                const adaRumus = !kosong(f?.[r]?.[c]);
                if (r === BARIS_JUDUL || c === KOLOM_KUNCI) {
                    if (!samaNilai(nilai, nilaiAsliDiPosisi(buku, l.idLembar, r, c))) {
                        hasil.terkunci.push({ idLembar: l.idLembar, baris: r, kolom: c });
                    }
                    return;
                }
                const awal = l.awal[r - 1][c - 1];
                if (!l.bisa[r - 1][c - 1]) {
                    if (!samaNilai(nilai, awal)) {
                        hasil.terkunci.push({ idLembar: l.idLembar, baris: r, kolom: c });
                    }
                    return;
                }
                const kolom = l.lembar.kolom[c - 1];
                const kunci = kunciSel(l.lembar.kode, l.baris[r - 1].kunci, kolom.kode);
                if (adaRumus && kosong(nilai)) {
                    // Not calculated yet: neither "empty" nor an edit. The edit it had stays until the result is there.
                    hasil.belumHitung += 1;
                    hasil.tertunda.add(kunci);
                    return;
                }
                if (samaNilai(nilai, awal)) {
                    return;
                }
                const { teks, galat, tanggalDariAngka } = teksDariSel(kolom, nilai, l.nilai[r - 1][c - 1]);
                if (!berubahDariLama(teks, l.nilai[r - 1][c - 1])) {
                    return;
                }
                hasil.edits.set(kunci, teks);
                if (tanggalDariAngka === true) {
                    hasil.tulisUlang.push({ pos: { idLembar: l.idLembar, baris: r, kolom: c }, sel: { v: teks, t: CellValueType.STRING, s: idGaya('belum', true) } });
                }
                if (galat !== undefined) {
                    hasil.galat.set(kunci, galat);
                }
                if (adaRumus) {
                    hasil.rumus.add(kunci);
                }
            });
        });
    }
    return hasil;
}

/**
 * The edit map after a read: the sheets that were read replace their edits, a sheet that was not read (someone removed
 * its tab) keeps what it had. The result is the one source the save reads, the same as the table mode.
 */
export function gabungEdits(lama: ReadonlyMap<string, string>, hasil: IHasilBacaLembar): Map<string, string> {
    const baru = new Map<string, string>();
    for (const [kunci, teks] of lama) {
        const kode = kodeLembarDariKunci(kunci);
        if (kode === undefined || !hasil.dibaca.has(kode)) {
            baru.set(kunci, teks);
        }
    }
    for (const [kunci, teks] of hasil.edits) {
        baru.set(kunci, teks);
    }
    for (const kunci of hasil.tertunda) {
        const sebelum = lama.get(kunci);
        if (sebelum !== undefined) {
            baru.set(kunci, sebelum);
        }
    }
    return baru;
}

export function kodeLembarDariKunci(kunci: string): string | undefined {
    try {
        const urai: unknown = JSON.parse(kunci);
        return Array.isArray(urai) && typeof urai[0] === 'string' ? urai[0] : undefined;
    } catch {
        return undefined;
    }
}

// ---------- the list of changes beside the sheet ----------

export interface IBarisPerubahan {
    kunci: string;
    label: string;
    lama: string;
    baru: string;
    rumus: boolean;
    galat?: string;
}

/** The changed cells with the old value and the one that would be sent, in the order of the sheets. */
export function daftarPerubahan(buku: IBukuAcuan, edits: ReadonlyMap<string, string>, galat: ReadonlyMap<string, string>, rumus: ReadonlySet<string>): IBarisPerubahan[] {
    const hasil: IBarisPerubahan[] = [];
    for (const l of buku.lembar) {
        l.baris.forEach((b, i) => {
            l.lembar.kolom.forEach((k, j) => {
                const kunci = kunciSel(l.lembar.kode, b.kunci, k.kode);
                const baru = edits.get(kunci);
                if (baru === undefined) {
                    return;
                }
                const lama = teksSel(l.nilai[i][j]);
                hasil.push({
                    kunci,
                    label: labelSel(l.lembar, b.kunci, k),
                    lama: lama === '' ? '(kosong)' : lama,
                    baru: baru === '' ? '(kosong)' : baru,
                    rumus: rumus.has(kunci),
                    galat: galat.get(kunci),
                });
            });
        });
    }
    return hasil;
}

/** The colour every cell should have now, by place, so the screen paints only the cells whose colour changed. */
export function statusSemuaSel(buku: IBukuAcuan, lapisan: ILapisanAcuan): Map<string, StatusSel> {
    const hasil = new Map<string, StatusSel>();
    for (const l of buku.lembar) {
        l.baris.forEach((b, i) => {
            l.lembar.kolom.forEach((k, j) => {
                const kunci = kunciSel(l.lembar.kode, b.kunci, k.kode);
                hasil.set(kunci, statusSel(kunci, l.nilai[i][j], l.bisa[i][j], lapisan));
            });
        });
    }
    return hasil;
}
