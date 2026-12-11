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

import type { ICellData, IStyleData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import type { Cell, Workbook, Worksheet } from 'exceljs';
import {
    BooleanNumber,
    BorderStyleTypes,
    CellValueType,
    FormulaType,
    HorizontalAlign,
    LocaleType,
    VerticalAlign,
    WorksheetHiddenState,
    WrapStrategy,
} from '@univerjs/core';
import type { DataKaya, GambarKaya, TitikKaya } from './kaya';
import type { InfoPaket } from './paket';
import type { ProteksiLembar } from './proteksi';
import type { PaletTema, WarnaMentah } from './warna';
import { bangunTautanLuar, tulisUlangRujukanLuar } from './luar';
import { bacaFontBawaan } from './paket';
import { hitungProteksi, NAMA_RESOURCE_PROTEKSI } from './proteksi';
import { bacaPaletTema, selesaikanWarna } from './warna';

/** Huruf kolom ("A", "AB") -> indeks 0-based. */
export function colToIndex(huruf: string): number {
    let n = 0;
    for (const ch of huruf.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

/** lebar kolom (karakter) -> px; sama dengan adapter API (Calibri 11: 9.140625 = 64 px). */
const PX_PER_CHAR = 7;
const PX_PER_POINT = 96 / 72;
export const NAMA_RESOURCE_NAMA_TERDEFINISI = 'SHEET_DEFINED_NAME_PLUGIN';
const CAKUPAN_GLOBAL = 'AllDefaultWorkbook';

// ExcelJS.ValueType; konstanta lokal supaya tidak bergantung pada enum runtime (yang dimuat malas).
const VT = { Null: 0, Merge: 1, Number: 2, String: 3, Date: 4, Hyperlink: 5, Formula: 6, SharedString: 7, RichText: 8, Boolean: 9, Error: 10 } as const;

export interface Hitungan {
    lembar: number;
  /** sel dengan nilai atau rumus (sel anak merge dan sel kosong ber-gaya tidak dihitung). */
    selTerisi: number;
    rumus: number;
    rumusBersama: number;
    rumusArray: number;
  /** rumus tanpa hasil cache di berkas; nilainya baru ada setelah dihitung ulang. */
    rumusTanpaCache: number;
    merge: number;
    namaTerdefinisi: number;
    namaDilewati: number;
  // --- tautan ke buku kerja lain: nilai cache dibawa sebagai lembar tersembunyi ---
  /** lembar tersembunyi `_LUAR{N}_{nama}` yang dibuat dari cache externalLink. */
    lembarCacheLuar: number;
  /** sel bernilai di semua lembar cache itu. */
    selCacheLuar: number;
  /** awalan `[N]Lembar!` (di rumus sel dan nama terdefinisi) yang diarahkan ke lembar cache. */
    rujukanLuarDitulis: number;
  /** rumus sel yang masih punya `[N]` tanpa cache (hasilnya tetap galat). */
    rumusLuarTersisa: number;
  /** rumus biasa (bukan array) yang isinya hanya satu rentang; diberi `@` supaya jadi irisan implisit seperti di Excel. */
    irisanImplisit: number;
  // --- yang tidak dibawa / disederhanakan ---
    teksKaya: number;
    tautan: number;
    catatanSel: number;
    kondisional: number;
    validasiData: number;
    tabel: number;
    gambar: number;
    lembarDilindungi: number;
    filterOtomatis: number;
    /** Lembar dilindungi yang dipasang di Studio (sel terkunci baca saja). */
    lembarDilindungiDibawa: number;
    /** AutoFilter yang dipasang di Studio (tombol filter di baris judul; kriteria aktif tidak dibawa). */
    filterOtomatisDibawa: number;
    isianGradien: number;
    isianPola: number;
    indentasi: number;
    susutMuat: number;
    gayaBaris: number;
    // --- tampil seperti Excel: yang dibawa ke plugin Univer (hanya terisi bila fitur dibaca dari XML) ---
    kondisionalDibawa: number;
    validasiDibawa: number;
    tautanDibawa: number;
    catatanDibawa: number;
    gambarDibawa: number;
    /** Bentuk dan kotak teks di lembar gambar: tidak digambar. */
    objekDilewati: number;
    /** Fitur tampilan yang dipotong karena melewati batas ukuran/jumlah pengaman. */
    kayaBatas: number;
    /** true bila fitur tampilan dibaca dari XML; angka kondisional/validasi/tautan/gambar/catatan di atas lalu berarti yang TIDAK dibawa. */
    kayaDibaca: boolean;
}

export interface HasilKonversi {
    data: IWorkbookData;
    hitungan: Hitungan;
}

export interface OpsiKonversi {
    id: string;
    nama: string;
    paket?: InfoPaket | null;
    /** Fitur tampilan dari XML (format bersyarat, validasi, tautan, catatan, gambar). Tanpa ini fitur itu hanya dihitung. */
    kaya?: DataKaya | null;
}

const hitunganKosong = (): Hitungan => ({
    lembar: 0,
    selTerisi: 0,
    rumus: 0,
    rumusBersama: 0,
    rumusArray: 0,
    rumusTanpaCache: 0,
    merge: 0,
    namaTerdefinisi: 0,
    namaDilewati: 0,
    lembarCacheLuar: 0,
    selCacheLuar: 0,
    rujukanLuarDitulis: 0,
    rumusLuarTersisa: 0,
    irisanImplisit: 0,
    teksKaya: 0,
    tautan: 0,
    catatanSel: 0,
    kondisional: 0,
    validasiData: 0,
    tabel: 0,
    gambar: 0,
    lembarDilindungi: 0,
    filterOtomatis: 0,
    lembarDilindungiDibawa: 0,
    filterOtomatisDibawa: 0,
    isianGradien: 0,
    isianPola: 0,
    indentasi: 0,
    susutMuat: 0,
    gayaBaris: 0,
    kondisionalDibawa: 0,
    validasiDibawa: 0,
    tautanDibawa: 0,
    catatanDibawa: 0,
    gambarDibawa: 0,
    objekDilewati: 0,
    kayaBatas: 0,
    kayaDibaca: false,
});

// ---------------------------------------------------------------------------------------------
// Nilai & rumus
// ---------------------------------------------------------------------------------------------

/** Tanggal JS -> nomor seri Excel (sistem 1900 atau 1904). Kebalikan dari excelToDate milik ExcelJS. */
export function serialDariTanggal(d: Date, date1904: boolean): number {
    const serial = d.getTime() / 86400000 + 25569;
    return date1904 ? serial - 1462 : serial;
}

/** Buang awalan fungsi baru OOXML (`_xlfn.`, `_xlws.`); Univer memakai nama fungsi polos. */
export function normalisasiRumus(f: string): string {
    return f.replace(/_xlfn\.(_xlws\.)?/g, '').replace(/_xlws\./g, '');
}

/**
 * Seluruh rumus hanyalah satu rentang (`'Lembar'!F24:H24`, `A1:A5`, `B:B`, `3:3`). Excel lama menyimpannya sebagai rumus
 * biasa dan menampilkan irisan implisit (nilai pada kolom/baris sel itu); Univer menganggapnya hasil array yang tumpah,
 * sehingga sel menjadi #SPILL! bila sel tetangganya terisi. Operator `@` meminta irisan implisit di Univer juga.
 */
const POLA_RENTANG_POLOS = /^(?:(?:'(?:[^']|'')+'|[A-Z_][\w.]*)!)?(?:\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?\d+:\$?\d+)$/i;

/** `teks` = rumus tanpa `=`. Kembalikan `@teks` bila isinya hanya satu rentang, selain itu null. */
export function irisanImplisit(teks: string): string | null {
    const t = teks.trim();
    if (POLA_RENTANG_POLOS.test(t)) return `@${t}`;
    return irisanImplisitOperan(t);
}

const POLA_RENTANG_DALAM_RUMUS = /(?:(?:'(?:[^']|'')+'|[A-Z_][\w.]*)!)?(?:\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?\d+:\$?\d+)/iy;

/**
 * Rentang yang menjadi operan hitungan (`A/B1:D1^2`, `(A1:A3)*2`) di luar argumen fungsi: Excel lama mengambil irisan
 * implisitnya, Univer menumpahkannya (#SPILL!). Rentang di dalam argumen fungsi dibiarkan (SUM, SUMPRODUCT, INDEX, ... butuh rentangnya).
 * Null bila tidak ada yang diubah.
 */
function irisanImplisitOperan(t: string): string | null {
    let hasil = '';
    let berubah = false;
    const tumpukan: boolean[] = []; // true = kurung milik pemanggilan fungsi
    let i = 0;
    while (i < t.length) {
        const c = t[i];
        if (c === '"') {
            const akhir = akhirKutip(t, i, '"');
            hasil += t.slice(i, akhir);
            i = akhir;
            continue;
        }
        if (c === ',' && tumpukan.length === 0) return null; // gabungan (union) rentang: bukan operan skalar
        if (c === '(') {
            tumpukan.push(i > 0 && /[\w.]/.test(t[i - 1]));
        } else if (c === ')') {
            tumpukan.pop();
        }
        const sebelum = i > 0 ? t[i - 1] : '';
        if (!tumpukan.includes(true) && !/[\w.$@:!'#\]\\]/.test(sebelum) && /[A-Z0-9_$']/i.test(c)) {
            POLA_RENTANG_DALAM_RUMUS.lastIndex = i;
            const m = POLA_RENTANG_DALAM_RUMUS.exec(t);
            if (m) {
                const akhir = i + m[0].length;
                const sesudah = t[akhir] ?? '';
                if (!/[\w.$:(!\[]/.test(sesudah)) {
                    hasil += `@${m[0]}`;
                    berubah = true;
                    i = akhir;
                    continue;
                }
            }
        }
        if (c === '\'') {
            const akhir = akhirKutip(t, i, '\'');
            hasil += t.slice(i, akhir);
            i = akhir;
            continue;
        }
        hasil += c;
        i++;
    }
    return berubah ? hasil : null;
}

const KOLOM_MAKS = 16384; // XFD
const BARIS_MAKS = 1048576;
const POLA_ALAMAT_SEL = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/i;
const POLA_KOLOM_SAJA = /^(\$?)([A-Z]{1,3})$/i;
const POLA_BARIS_SAJA = /^(\$?)(\d+)$/;
/** Karakter "kata" rumus: alamat sel, nama fungsi, nama terdefinisi, nama lembar polos, angka. */
const KARAKTER_KATA = /[\w.$\\?]/;

function hurufKolom(nomor: number): string {
    let s = '';
    for (let n = nomor; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
}

/** Nomor kolom 1-based dari huruf; null bila melewati XFD (berarti nama, bukan kolom). */
function nomorKolom(huruf: string): number | null {
    const n = colToIndex(huruf) + 1;
    return n >= 1 && n <= KOLOM_MAKS ? n : null;
}

/** Akhir token yang diapit `buka`/`tutup`; `tutup` ganda di dalamnya adalah karakter itu sendiri (`""`, `''`). */
function akhirKutip(teks: string, mulai: number, kutip: string): number {
    let j = mulai + 1;
    while (j < teks.length) {
        if (teks[j] === kutip) {
            if (teks[j + 1] === kutip) {
                j += 2;
                continue;
            }
            return j + 1;
        }
        j++;
    }
    return teks.length;
}

/** Akhir `[...]` (buku kerja luar `[1]` atau rujukan terstruktur `Tabel[[#This Row],[Kolom]]`), boleh bersarang. */
function akhirKurung(teks: string, mulai: number): number {
    let dalam = 0;
    for (let j = mulai; j < teks.length; j++) {
        if (teks[j] === '[') dalam++;
        else if (teks[j] === ']' && --dalam === 0) return j + 1;
    }
    return teks.length;
}

/**
 * Terjemahkan rumus master rumus bersama ke sel anaknya: hanya token rujukan sel/rentang yang digeser sejauh jarak
 * `dari` -> `ke`; bagian `$` tetap. Teks dalam tanda kutip ganda, nama lembar, nama fungsi, nama terdefinisi,
 * `[N]` dan rujukan terstruktur tidak disentuh. ExcelJS (slideFormula) juga menggeser teks dalam kutip, sehingga
 * `$E$5="F1"` di anak satu baris di bawah menjadi `$E$5="F2"`; fungsi ini menggantikannya.
 * `dari`/`ke` alamat polos (mis. `AA33`). Rujukan yang tergeser keluar lembar menjadi `#REF!`, seperti di Excel.
 */
export function geserRumusBersama(rumus: string, dari: string, ke: string): string {
    const a = POLA_ALAMAT_SEL.exec(dari);
    const b = POLA_ALAMAT_SEL.exec(ke);
    if (!a || !b) throw new Error(`alamat tidak valid: ${dari} -> ${ke}`);
    const dKolom = colToIndex(b[2]) - colToIndex(a[2]);
    const dBaris = Number(b[4]) - Number(a[4]);
    if (dKolom === 0 && dBaris === 0) return rumus;

    const geserKolom = (dolar: string, huruf: string): string | null => {
        const n = (nomorKolom(huruf) ?? 0) + (dolar ? 0 : dKolom);
        return n >= 1 && n <= KOLOM_MAKS ? dolar + hurufKolom(n) : null;
    };
    const geserBaris = (dolar: string, angka: string): string | null => {
        const n = Number(angka) + (dolar ? 0 : dBaris);
        return n >= 1 && n <= BARIS_MAKS ? dolar + String(n) : null;
    };
    const akhirKata = (mulai: number): number => {
        let j = mulai;
        while (j < rumus.length && KARAKTER_KATA.test(rumus[j])) j++;
        return j;
    };

    let hasil = '';
    let i = 0;
    while (i < rumus.length) {
        const c = rumus[i];
        if (c === '"' || c === '\'') {
            const j = akhirKutip(rumus, i, c);
            hasil += rumus.slice(i, j);
            i = j;
            continue;
        }
        if (c === '[') {
            const j = akhirKurung(rumus, i);
            hasil += rumus.slice(i, j);
            i = j;
            continue;
        }
        if (!KARAKTER_KATA.test(c)) {
            hasil += c;
            i++;
            continue;
        }

        const j = akhirKata(i);
        const kata = rumus.slice(i, j);
        const berikut = rumus[j];
        // nama lembar (`Lembar!`), fungsi (`LOG10(`), tabel (`T1[`): bukan rujukan sel
        if (berikut === '!' || berikut === '(' || berikut === '[') {
            hasil += kata;
            i = j;
            continue;
        }
        if (berikut === ':') {
            const k = akhirKata(j + 1);
            const kata2 = rumus.slice(j + 1, k);
            if (rumus[k] === '!') {
                // rujukan 3D `Lembar1:Lembar3!A1`: dua-duanya nama lembar
                hasil += `${kata}:${kata2}`;
                i = k;
                continue;
            }
            const k1 = POLA_KOLOM_SAJA.exec(kata);
            const k2 = POLA_KOLOM_SAJA.exec(kata2);
            if (k1 && k2 && nomorKolom(k1[2]) && nomorKolom(k2[2])) {
                const x = geserKolom(k1[1], k1[2]);
                const y = geserKolom(k2[1], k2[2]);
                hasil += x && y ? `${x}:${y}` : '#REF!';
                i = k;
                continue;
            }
            const b1 = POLA_BARIS_SAJA.exec(kata);
            const b2 = POLA_BARIS_SAJA.exec(kata2);
            if (b1 && b2) {
                const x = geserBaris(b1[1], b1[2]);
                const y = geserBaris(b2[1], b2[2]);
                hasil += x && y ? `${x}:${y}` : '#REF!';
                i = k;
                continue;
            }
        }
        const sel = POLA_ALAMAT_SEL.exec(kata);
        if (sel && nomorKolom(sel[2]) && Number(sel[4]) >= 1 && Number(sel[4]) <= BARIS_MAKS) {
            const x = geserKolom(sel[1], sel[2]);
            const y = geserBaris(sel[3], sel[4]);
            hasil += x && y ? x + y : '#REF!';
        } else {
            hasil += kata;
        }
        i = j;
    }
    return hasil;
}

interface NilaiSederhana { v?: string | number; t?: CellValueType }

function nilaiDariJs(x: unknown, date1904: boolean): NilaiSederhana | null {
    if (x === null || x === undefined) return null;
    if (typeof x === 'number') return { v: x, t: CellValueType.NUMBER };
    if (typeof x === 'string') return { v: x, t: CellValueType.STRING };
    if (typeof x === 'boolean') return { v: x ? 1 : 0, t: CellValueType.BOOLEAN };
    if (x instanceof Date) return { v: serialDariTanggal(x, date1904), t: CellValueType.NUMBER };
    if (typeof x === 'object' && 'error' in x) return { v: String((x as { error: unknown }).error), t: CellValueType.STRING };
    return null;
}

// ---------------------------------------------------------------------------------------------
// Gaya
// ---------------------------------------------------------------------------------------------

const HORIZONTAL: Record<string, HorizontalAlign> = {
    left: HorizontalAlign.LEFT,
    fill: HorizontalAlign.LEFT,
    center: HorizontalAlign.CENTER,
    centerContinuous: HorizontalAlign.CENTER,
    right: HorizontalAlign.RIGHT,
    justify: HorizontalAlign.JUSTIFIED,
    distributed: HorizontalAlign.DISTRIBUTED,
};
const VERTICAL: Record<string, VerticalAlign> = {
    top: VerticalAlign.TOP,
    middle: VerticalAlign.MIDDLE,
    center: VerticalAlign.MIDDLE,
    distributed: VerticalAlign.MIDDLE,
    justify: VerticalAlign.MIDDLE,
    bottom: VerticalAlign.BOTTOM,
};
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

interface KonteksGaya {
    tema: PaletTema;
    hitungan: Hitungan;
  /** (nomor tautan, lembar luar) -> nama lembar cache; kosong/tidak ada = rujukan luar dibiarkan. */
    petaLuar?: Map<string, string>;
    /** id lembar -> proteksi (hanya lembar ber-sheetProtection). */
    proteksi?: Record<string, ProteksiLembar>;
    /** id lembar -> rentang AutoFilter. */
    filter?: Record<string, { startRow: number; endRow: number; startColumn: number; endColumn: number }>;
}

interface GayaMentah {
    numFmt?: string;
    font?: {
        name?: string;
        size?: number;
        bold?: boolean;
        italic?: boolean;
        underline?: boolean | string;
        strike?: boolean;
        color?: WarnaMentah;
    };
    alignment?: {
        horizontal?: string;
        vertical?: string;
        wrapText?: boolean;
        textRotation?: number | 'vertical';
        indent?: number;
        shrinkToFit?: boolean;
    };
    border?: Record<string, { style?: string; color?: WarnaMentah } | undefined>;
    fill?: {
        type?: string;
        pattern?: string;
        fgColor?: WarnaMentah;
        bgColor?: WarnaMentah;
        stops?: Array<{ color?: WarnaMentah }>;
    };
}

/** Gaya sel ExcelJS -> IStyleData. `hitung` false untuk gaya kolom (supaya hitungan fitur tidak ganda). */
export function petakanGaya(gaya: unknown, k: KonteksGaya, hitung = true): IStyleData {
    const g = (gaya ?? {}) as GayaMentah;
    const s: IStyleData = {};
    const f = g.font;
    if (f) {
        if (f.name) s.ff = f.name;
        if (typeof f.size === 'number') s.fs = f.size;
        if (f.bold) s.bl = BooleanNumber.TRUE;
        if (f.italic) s.it = BooleanNumber.TRUE;
        if (f.underline && f.underline !== 'none') s.ul = { s: BooleanNumber.TRUE };
        if (f.strike) s.st = { s: BooleanNumber.TRUE };
        const warna = selesaikanWarna(f.color, k.tema);
        if (warna && warna !== '#000000') s.cl = { rgb: warna };
    }

    const fill = g.fill;
    if (fill) {
        if (fill.type === 'pattern') {
            if (fill.pattern === 'solid') {
                const warna = selesaikanWarna(fill.fgColor, k.tema);
                if (warna) s.bg = { rgb: warna };
            } else if (fill.pattern && fill.pattern !== 'none' && hitung) {
                k.hitungan.isianPola++;
            }
        } else if (fill.type === 'gradient') {
            const warna = selesaikanWarna(fill.stops?.[0]?.color, k.tema);
            if (warna) s.bg = { rgb: warna };
            if (hitung) k.hitungan.isianGradien++;
        }
    }

    if (g.border) {
        const sisi = (nama: string) => {
            const b = g.border?.[nama];
            if (!b?.style) return undefined;
            return { s: BORDER[b.style] ?? BorderStyleTypes.THIN, cl: { rgb: selesaikanWarna(b.color, k.tema) ?? '#000000' } };
        };
        const bd = { t: sisi('top'), r: sisi('right'), b: sisi('bottom'), l: sisi('left') };
        if (bd.t || bd.r || bd.b || bd.l) s.bd = bd;
    }

    const a = g.alignment;
    if (a) {
        if (a.horizontal && HORIZONTAL[a.horizontal] !== undefined) s.ht = HORIZONTAL[a.horizontal];
        if (a.vertical && VERTICAL[a.vertical] !== undefined) s.vt = VERTICAL[a.vertical];
        if (a.wrapText) s.tb = WrapStrategy.WRAP;
        if (a.textRotation === 'vertical' || a.textRotation === 255) {
            s.tr = { a: 0, v: BooleanNumber.TRUE };
        } else if (typeof a.textRotation === 'number' && a.textRotation !== 0) {
      // OOXML: 1-90 = berlawanan jarum jam, 91-180 = searah jarum jam (nilai - 90 derajat). Tanda di Univer BELUM diverifikasi visual.
            s.tr = { a: a.textRotation <= 90 ? a.textRotation : 90 - a.textRotation };
        }
        if (hitung) {
            if (a.indent) k.hitungan.indentasi++;
            if (a.shrinkToFit) k.hitungan.susutMuat++;
        }
    }

    if (g.numFmt && g.numFmt !== 'General') s.n = { pattern: g.numFmt };
    return s;
}

const punyaIsianAtauBingkai = (s: IStyleData) => s.bg !== undefined || s.bd !== undefined;

// ---------------------------------------------------------------------------------------------
// Konversi
// ---------------------------------------------------------------------------------------------

export function konversiWorkbook(wb: Workbook, opsi: OpsiKonversi): HasilKonversi {
    const hitungan = hitunganKosong();
    const paket = opsi.paket ?? null;
    const tema = bacaPaletTema(paket?.temaXml);
    const date1904 = Boolean((wb.properties as { date1904?: boolean } | undefined)?.date1904);
    const luar = bangunTautanLuar(paket?.tautanLuar ?? [], { idBuku: opsi.id, namaAda: wb.worksheets.map((w) => w.name), date1904 });
    const k: KonteksGaya = { tema, hitungan, petaLuar: luar.peta, proteksi: {}, filter: {} };

    const styles: Record<string, IStyleData> = {};
    const idGaya = new Map<string, string>();
    const gayaId = (s: IStyleData): string | undefined => {
        if (Object.keys(s).length === 0) return undefined;
        const kunci = JSON.stringify(s);
        let id = idGaya.get(kunci);
        if (!id) {
            id = `st${idGaya.size + 1}`;
            idGaya.set(kunci, id);
            styles[id] = s;
        }
        return id;
    };

    const sheets: Record<string, Partial<IWorksheetData>> = {};
    const sheetOrder: string[] = [];
    const idLembarDariNama = new Map<string, string>();

    wb.worksheets.forEach((ws, urutan) => {
        const sid = `${opsi.id}-sheet-${urutan + 1}`;
        sheetOrder.push(sid);
        idLembarDariNama.set(ws.name, sid);
        hitungan.lembar++;
        sheets[sid] = konversiLembar(ws, sid, k, gayaId, date1904);
    });

    // Lembar cache tautan luar: tersembunyi, di akhir urutan, tanpa rumus. Bukan lembar milik berkas, jadi tidak masuk hitungan.lembar.
    for (const l of luar.lembar) {
        sheetOrder.push(l.id);
        sheets[l.id] = l.data;
    }
    hitungan.lembarCacheLuar = luar.lembar.length;
    hitungan.selCacheLuar = luar.selCache;

    const resources: Array<{ name: string; data: string }> = bangunSumberDaya(paket, idLembarDariNama, hitungan, luar.peta);
    const fontBawaan = bacaFontBawaan(paket?.gayaXml ?? null);
    resources.push(...sumberDayaProteksiFilter(k));
    if (opsi.kaya) {
        resources.push(...terapkanKaya(opsi.kaya, { idBuku: opsi.id, idLembarDariNama, sheets, styles, fontBawaan, hitungan }));
    }

    const data = {
        id: opsi.id,
        name: opsi.nama,
        appVersion: '1.6.1',
        locale: LocaleType.EN_US,
        styles,
        sheetOrder,
        sheets,
        ...(fontBawaan ? { defaultStyle: { ff: fontBawaan.nama, fs: fontBawaan.ukuran } } : {}),
        resources: resources.length > 0 ? resources : undefined,
    } as IWorkbookData;
    return { data, hitungan };
}

const NAMA_RESOURCE_FILTER = 'SHEET_FILTER_PLUGIN';
const NAMA_RESOURCE_KONDISIONAL = 'SHEET_CONDITIONAL_FORMATTING_PLUGIN';
const NAMA_RESOURCE_VALIDASI = 'SHEET_DATA_VALIDATION_PLUGIN';
const NAMA_RESOURCE_CATATAN = 'SHEET_NOTE_PLUGIN';
const NAMA_RESOURCE_GAMBAR = 'SHEET_DRAWING_PLUGIN';
/** SheetDrawingAnchorType: Position = '0' (pindah bersama sel, ukuran tetap), Both = '1' (ikut sel di dua sudut). */
const JANGKAR_POSISI = '0';
const JANGKAR_DUA_SEL = '1';

interface KonteksKaya {
    idBuku: string;
    idLembarDariNama: Map<string, string>;
    sheets: Record<string, Partial<IWorksheetData>>;
    styles: Record<string, IStyleData>;
    fontBawaan: { nama: string; ukuran: number } | null;
    hitungan: Hitungan;
}

type LembarLoncos = Partial<IWorksheetData> & {
    cellData?: Record<number, Record<number, ICellData>>;
    columnData?: Record<number, { w?: number; hd?: number }>;
    rowData?: Record<number, { h?: number; hd?: number }>;
};

/** Gaya teks untuk dokumen sel (rich text tidak mewarisi gaya sel sendiri): font, ukuran, tebal, miring, garis, warna. */
function gayaTeksSel(sel: ICellData, k: KonteksKaya): IStyleData {
    const gaya = typeof sel.s === 'string' ? (k.styles[sel.s] ?? {}) : {};
    const out: IStyleData = {};
    const ff = gaya.ff ?? k.fontBawaan?.nama;
    const fs = gaya.fs ?? k.fontBawaan?.ukuran;
    if (ff) out.ff = ff;
    if (fs) out.fs = fs;
    if (gaya.bl) out.bl = gaya.bl;
    if (gaya.it) out.it = gaya.it;
    if (gaya.ul) out.ul = gaya.ul;
    if (gaya.st) out.st = gaya.st;
    if (gaya.cl) out.cl = gaya.cl;
    return out;
}

/** Sel teks biasa dijadikan sel dokumen dengan satu rentang hyperlink. false bila selnya bukan teks polos (angka, rumus, kosong). */
function pasangTautan(sel: ICellData | undefined, payload: string, tooltip: string | undefined, id: string, k: KonteksKaya): boolean {
    if (!sel || sel.f || typeof sel.v !== 'string' || sel.v === '') return false;
    const teks = sel.v.replace(/\r\n?|\n/g, '\r');
    const paragraf: Array<{ startIndex: number }> = [];
    for (let i = 0; i < teks.length; i++) {
        if (teks[i] === '\r') paragraf.push({ startIndex: i });
    }
    paragraf.push({ startIndex: teks.length });
    sel.p = {
        id: 'd',
        documentStyle: { textStyle: gayaTeksSel(sel, k) },
        body: {
            dataStream: `${teks}\r\n`,
            paragraphs: paragraf,
            customRanges: [{
                startIndex: 0,
                endIndex: teks.length - 1,
                rangeId: id,
                // CustomRangeType.HYPERLINK
                rangeType: 0,
                properties: { url: payload, ...(tooltip ? { tooltip } : {}) },
            }],
        },
    } as unknown as ICellData['p'];
    return true;
}

function ukuranKolom(ws: LembarLoncos, kolom: number): number {
    const c = ws.columnData?.[kolom];
    if (c?.hd) return 0;
    return c?.w ?? ws.defaultColumnWidth ?? 64;
}

function ukuranBaris(ws: LembarLoncos, baris: number): number {
    const r = ws.rowData?.[baris];
    if (r?.hd) return 0;
    return r?.h ?? ws.defaultRowHeight ?? 20;
}

/** Sudut kanan-bawah gambar satu-sel: dari sudut kiri-atas ditambah ukuran tetap, menelusuri lebar kolom dan tinggi baris. */
function sudutAkhir(ws: LembarLoncos, dari: TitikKaya, lebar: number, tinggi: number): TitikKaya {
    let kolom = dari.kolom;
    let sisaX = dari.kolomOffset + lebar;
    while (kolom < 16383 && sisaX > ukuranKolom(ws, kolom)) {
        sisaX -= ukuranKolom(ws, kolom);
        kolom++;
    }
    let baris = dari.barisSel;
    let sisaY = dari.barisOffset + tinggi;
    while (baris < 1048575 && sisaY > ukuranBaris(ws, baris)) {
        sisaY -= ukuranBaris(ws, baris);
        baris++;
    }
    return { kolom, barisSel: baris, kolomOffset: Math.round(sisaX), barisOffset: Math.round(sisaY) };
}

function posisiGambar(t: TitikKaya) {
    return { column: t.kolom, columnOffset: t.kolomOffset, row: t.barisSel, rowOffset: t.barisOffset };
}

function entriGambar(g: GambarKaya, ws: LembarLoncos, unitId: string, subUnitId: string, id: string) {
    const ke = g.ke ?? sudutAkhir(ws, g.dari, g.ukuran?.lebar ?? 1, g.ukuran?.tinggi ?? 1);
    return {
        drawingId: id,
        unitId,
        subUnitId,
        // DrawingTypeEnum.DRAWING_IMAGE
        drawingType: 0,
        // ImageSourceType.BASE64
        imageSourceType: 'BASE64',
        source: g.sumber,
        ...(g.nama ? { name: g.nama } : {}),
        sheetTransform: { from: posisiGambar(g.dari), to: posisiGambar(ke) },
        anchorType: g.ke ? JANGKAR_DUA_SEL : JANGKAR_POSISI,
        // Jangkar satu-sel: piksel nol berarti "ukuran diturunkan dari kedua penanda", cara Univer sendiri membaca XLSX.
        ...(g.ke ? {} : { transform: { left: 0, top: 0, width: 0, height: 0 } }),
        // Baca saja di Studio: tidak digeser, diubah ukurannya, atau diputar tanpa sengaja.
        locks: { noMove: true, noResize: true, noRotate: true },
    };
}

function ukuranCatatan(teks: string): { width: number; height: number } {
    const baris = teks.split('\n');
    const terpanjang = Math.max(...baris.map((b) => b.length));
    const lebar = Math.min(360, Math.max(160, terpanjang * 7 + 24));
    const kolomTeks = Math.max(1, Math.floor((lebar - 24) / 7));
    const jumlahBaris = baris.reduce((n, b) => n + Math.max(1, Math.ceil(b.length / kolomTeks)), 0);
    return { width: lebar, height: Math.min(320, Math.max(72, jumlahBaris * 18 + 20)) };
}

/**
 * Menaruh fitur tampilan ke snapshot: hyperlink jadi sel dokumen (rich text) di lembarnya, sisanya jadi resource
 * plugin Univer. Memperbarui hitungan supaya ringkasan hanya menyebut yang TIDAK terbawa.
 */
function terapkanKaya(kaya: DataKaya, k: KonteksKaya): Array<{ name: string; data: string }> {
    const h = k.hitungan;
    const kond: Record<string, unknown[]> = {};
    const valid: Record<string, unknown[]> = {};
    const catatan: Record<string, Record<number, Record<number, unknown>>> = {};
    const gambar: Record<string, { data: Record<string, unknown>; order: string[] }> = {};
    let tautanOk = 0;
    let tautanGagal = 0;
    let catatanOk = 0;
    let gambarOk = 0;
    let nomorGambar = 0;
    let nomorTautan = 0;

    for (const [nama, lembar] of Object.entries(kaya.lembar)) {
        const sid = k.idLembarDariNama.get(nama);
        const ws = sid ? (k.sheets[sid] as LembarLoncos | undefined) : undefined;
        if (!sid || !ws) continue;
        if (lembar.kondisional.length > 0) kond[sid] = lembar.kondisional;
        if (lembar.validasi.length > 0) valid[sid] = lembar.validasi;

        for (const t of lembar.tautan) {
            let payload = t.url;
            if (!payload && t.internal) {
                const tujuan = k.idLembarDariNama.get(t.internal.lembar);
                if (tujuan) payload = `#gid=${tujuan}&range=${t.internal.alamat}`;
            }
            nomorTautan++;
            if (payload && pasangTautan(ws.cellData?.[t.baris]?.[t.kolom], payload, t.tooltip, `sidik-tautan-${nomorTautan}`, k)) tautanOk++;
            else tautanGagal++;
        }

        for (const c of lembar.catatan) {
            const isi = c.penulis !== '' && !c.teks.startsWith(c.penulis) ? `${c.penulis}:\n${c.teks}` : c.teks;
            ((catatan[sid] ??= {})[c.baris] ??= {})[c.kolom] = {
                id: `sidik-catatan-${c.baris}-${c.kolom}`,
                row: c.baris,
                col: c.kolom,
                ...ukuranCatatan(isi),
                note: isi,
                show: false,
            };
            catatanOk++;
        }

        for (const g of lembar.gambar) {
            nomorGambar++;
            const id = `sidik-gambar-${nomorGambar}`;
            const peta = (gambar[sid] ??= { data: {}, order: [] });
            peta.data[id] = entriGambar(g, ws, k.idBuku, sid, id);
            peta.order.push(id);
            gambarOk++;
        }
    }

    const hk = kaya.hitungan;
    h.kayaDibaca = true;
    h.kondisionalDibawa = hk.kondisionalDibawa;
    h.kondisional = hk.kondisionalDilewati;
    h.validasiDibawa = hk.validasiDibawa;
    h.validasiData = hk.validasiDilewati;
    h.tautanDibawa = tautanOk;
    h.tautan = hk.tautanDilewati + tautanGagal;
    h.catatanDibawa = catatanOk;
    h.catatanSel = Math.max(0, h.catatanSel - catatanOk);
    h.gambarDibawa = gambarOk;
    h.gambar = hk.gambarDilewati;
    h.objekDilewati = hk.objekDilewati;
    h.kayaBatas = hk.batasDilewati;

    const out: Array<{ name: string; data: string }> = [];
    if (Object.keys(kond).length > 0) out.push({ name: NAMA_RESOURCE_KONDISIONAL, data: JSON.stringify(kond) });
    if (Object.keys(valid).length > 0) out.push({ name: NAMA_RESOURCE_VALIDASI, data: JSON.stringify(valid) });
    if (Object.keys(catatan).length > 0) out.push({ name: NAMA_RESOURCE_CATATAN, data: JSON.stringify(catatan) });
    if (Object.keys(gambar).length > 0) out.push({ name: NAMA_RESOURCE_GAMBAR, data: JSON.stringify(gambar) });
    return out;
}

/** `ws.autoFilter` di ExcelJS: teks "A1:D10" atau `{ from, to }` (alamat teks atau `{ row, column }`, berbasis satu). */
function bacaRentangFilter(f: unknown): { startRow: number; endRow: number; startColumn: number; endColumn: number } | null {
    const titik = (x: unknown): { r: number; c: number } | null => {
        if (typeof x === 'string') {
            const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(x.trim());
            return m ? { r: Number(m[2]) - 1, c: colToIndex(m[1]) } : null;
        }
        const o = x as { row?: number; column?: number } | null;
        return o && typeof o.row === 'number' && typeof o.column === 'number' ? { r: o.row - 1, c: o.column - 1 } : null;
    };
    let a: { r: number; c: number } | null;
    let b: { r: number; c: number } | null;
    if (typeof f === 'string') {
        const [dari, ke = dari] = f.split(':');
        a = titik(dari);
        b = titik(ke);
    } else {
        const o = f as { from?: unknown; to?: unknown } | null;
        a = titik(o?.from);
        b = titik(o?.to);
    }
    if (!a || !b || a.r < 0 || a.c < 0 || b.r < a.r || b.c < a.c) return null;
    return { startRow: a.r, endRow: b.r, startColumn: a.c, endColumn: b.c };
}

function sumberDayaProteksiFilter(k: KonteksGaya): Array<{ name: string; data: string }> {
    const out: Array<{ name: string; data: string }> = [];
    if (k.filter && Object.keys(k.filter).length > 0) {
        const peta: Record<string, unknown> = {};
        for (const [sid, ref] of Object.entries(k.filter)) peta[sid] = { ref, filterColumns: [] };
        out.push({ name: NAMA_RESOURCE_FILTER, data: JSON.stringify(peta) });
    }
    if (k.proteksi && Object.keys(k.proteksi).length > 0) out.push({ name: NAMA_RESOURCE_PROTEKSI, data: JSON.stringify(k.proteksi) });
    return out;
}

function bangunSumberDaya(paket: InfoPaket | null, idLembarDariNama: Map<string, string>, hitungan: Hitungan, petaLuar: Map<string, string>) {
    const peta: Record<string, unknown> = {};
    let n = 0;
    for (const d of paket?.nama ?? []) {
        if (d.nama.startsWith('_xlnm.')) continue; // Print_Area, Print_Titles, _FilterDatabase: pengaturan cetak/filter, bukan nama pengguna
        let rujukan = d.rujukan;
        if (/\[\d+\]/.test(rujukan)) {
            // Menunjuk buku kerja lain: arahkan ke lembar cache bila ada; kalau masih tersisa `[N]`, tetap dilewati.
            const t = tulisUlangRujukanLuar(rujukan, petaLuar);
            if (t.sisa || t.jumlah === 0) {
                hitungan.namaDilewati++;
                continue;
            }
            hitungan.rujukanLuarDitulis += t.jumlah;
            rujukan = t.teks;
        }
        if (/#REF!/.test(rujukan)) {
            hitungan.namaDilewati++; // rujukan rusak
            continue;
        }
        let cakupan = CAKUPAN_GLOBAL;
        if (d.sheetLokal !== undefined) {
            const sid = idLembarDariNama.get(d.sheetLokal);
            if (!sid) {
                hitungan.namaDilewati++;
                continue;
            }
            cakupan = sid;
        }
        n++;
        const id = `dn${n}`;
        peta[id] = { id, name: d.nama, formulaOrRefString: rujukan, localSheetId: cakupan, ...(d.tersembunyi ? { hidden: true } : {}) };
    }
    hitungan.namaTerdefinisi = n;
    return n > 0 ? [{ name: NAMA_RESOURCE_NAMA_TERDEFINISI, data: JSON.stringify(peta) }] : [];
}

function konversiLembar(
    ws: Worksheet,
    sid: string,
    k: KonteksGaya,
    gayaId: (s: IStyleData) => string | undefined,
    date1904: boolean
): Partial<IWorksheetData> {
    const { hitungan } = k;
    const cellData: Record<number, Record<number, ICellData>> = {};
    const rowData: Record<number, { h?: number; hd?: BooleanNumber }> = {};
    const columnData: Record<number, { w?: number; hd?: BooleanNumber; s?: string }> = {};

    ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
        const r = rowNumber - 1;
        const tinggi = row.height;
        if (typeof tinggi === 'number' && tinggi > 0) (rowData[r] ??= {}).h = Math.round(tinggi * PX_PER_POINT);
        if (row.hidden) (rowData[r] ??= {}).hd = BooleanNumber.TRUE;
        const gayaBaris = row as unknown as { style?: object; _hasStyle?: boolean };
        if (gayaBaris.style && Object.keys(gayaBaris.style).length > 0 && gayaBaris._hasStyle) hitungan.gayaBaris++;

        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            const isi = petakanSel(cell, k, gayaId, date1904);
            if (isi) (cellData[r] ??= {})[colNumber - 1] = isi;
        });
    });

  // Kolom: lebar, sembunyi, gaya kolom (mis. seluruh kolom berlatar).
    const kolom = (ws.columns ?? []) as Array<{ number: number; width?: number; hidden?: boolean; style?: unknown } | undefined>;
    for (const c of kolom) {
        if (!c || c.number > 16384) continue;
        const idx = c.number - 1;
        if (typeof c.width === 'number' && c.width > 0) (columnData[idx] ??= {}).w = Math.round(c.width * PX_PER_CHAR);
        if (c.hidden) (columnData[idx] ??= {}).hd = BooleanNumber.TRUE;
        if (c.style && Object.keys(c.style as object).length > 0) {
            const gaya = petakanGaya(c.style, k, false);
            if (punyaIsianAtauBingkai(gaya)) {
                const id = gayaId(gaya);
                if (id) (columnData[idx] ??= {}).s = id;
            }
        }
    }

    const merges = (ws.model.merges ?? []) as string[];
    const mergeData = merges
        .map((m) => {
            const [dari, ke = dari] = m.split(':');
            const a = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(dari);
            const b = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ke);
            if (!a || !b) return null;
            return { startRow: Number(a[2]) - 1, startColumn: colToIndex(a[1]), endRow: Number(b[2]) - 1, endColumn: colToIndex(b[1]) };
        })
        .filter((m): m is NonNullable<typeof m> => m !== null && (m.startRow !== m.endRow || m.startColumn !== m.endColumn));
    hitungan.merge += mergeData.length;

  // Fitur yang tidak dibawa; dihitung supaya ringkasan jujur.
    const dalam = ws as unknown as {
        conditionalFormattings?: { rules?: unknown[] }[];
        dataValidations?: { model?: object };
    };
    hitungan.kondisional += (dalam.conditionalFormattings ?? []).reduce((n, c) => n + (c.rules?.length ?? 0), 0);
    hitungan.validasiData += Object.keys(dalam.dataValidations?.model ?? {}).length;
    hitungan.tabel += ws.getTables?.().length ?? 0;
    hitungan.gambar += ws.getImages?.().length ?? 0;
    if ((ws.model as { sheetProtection?: unknown }).sheetProtection) {
        hitungan.lembarDilindungi++;
        const takTerkunci: Array<[number, number]> = [];
        ws.eachRow({ includeEmpty: true }, (row, nomorBaris) => {
            row.eachCell({ includeEmpty: true }, (cell, nomorKolom) => {
                if ((cell.style as { protection?: { locked?: boolean } } | undefined)?.protection?.locked === false) takTerkunci.push([nomorBaris - 1, nomorKolom - 1]);
            });
        });
        const barisMaks = Math.max(ws.rowCount + 200, 1000);
        const kolomMaks = Math.max(ws.columnCount + 20, 26);
        (k.proteksi ??= {})[sid] = hitungProteksi(takTerkunci, ws.rowCount, ws.columnCount, barisMaks, kolomMaks);
        hitungan.lembarDilindungiDibawa++;
    }
    if (ws.autoFilter) {
        hitungan.filterOtomatis++;
        const ref = bacaRentangFilter(ws.autoFilter);
        if (ref) {
            (k.filter ??= {})[sid] = ref;
            hitungan.filterOtomatisDibawa++;
        }
    }

    const tampilan = (ws.views?.[0] ?? {}) as {
        state?: string;
        xSplit?: number;
        ySplit?: number;
        showGridLines?: boolean;
        zoomScale?: number;
    };
    const beku = tampilan.state === 'frozen' ? { x: tampilan.xSplit ?? 0, y: tampilan.ySplit ?? 0 } : null;
    const props = ws.properties as { tabColor?: WarnaMentah; defaultColWidth?: number; defaultRowHeight?: number };
    const warnaTab = selesaikanWarna(props.tabColor, k.tema);

    const hidden =
        ws.state === 'veryHidden' ? WorksheetHiddenState.VERY_HIDDEN : ws.state === 'hidden' ? WorksheetHiddenState.HIDDEN : WorksheetHiddenState.VISIBLE;

    return {
        id: sid,
        name: ws.name,
        hidden,
        rowCount: Math.max(ws.rowCount + 200, 1000),
        columnCount: Math.max(ws.columnCount + 20, 26),
        defaultColumnWidth: Math.round((props.defaultColWidth ?? 9.140625) * PX_PER_CHAR),
        defaultRowHeight: Math.round((props.defaultRowHeight ?? 15) * PX_PER_POINT),
        showGridlines: tampilan.showGridLines === false ? BooleanNumber.FALSE : BooleanNumber.TRUE,
        zoomRatio: tampilan.zoomScale ? tampilan.zoomScale / 100 : 1,
        ...(warnaTab ? { tabColor: warnaTab } : {}),
        freeze: beku
            ? { xSplit: beku.x, ySplit: beku.y, startColumn: beku.x, startRow: beku.y }
            : { xSplit: 0, ySplit: 0, startColumn: -1, startRow: -1 },
        mergeData,
        cellData,
        rowData,
        columnData,
    };
}

/**
 * Rumus anak rumus bersama (`<f t="shared" si="N"/>` tanpa teks). ExcelJS menyimpan alamat master di `sharedFormula`;
 * teks yang ia hasilkan sendiri (`cell.formula`) tidak dipakai karena ikut menggeser isi tanda kutip.
 */
function rumusAnakBersama(cell: Cell, alamatMaster: string): string | undefined {
    const ws = cell.worksheet as unknown as { findCell: (alamat: string) => Cell | undefined };
    const master = ws.findCell(alamatMaster);
    const teks = master?.formula;
    if (!master || typeof teks !== 'string' || teks.length === 0) return undefined;
    return geserRumusBersama(teks, master.address, cell.address);
}

function petakanSel(
    cell: Cell,
    k: KonteksGaya,
    gayaId: (s: IStyleData) => string | undefined,
    date1904: boolean
): ICellData | null {
    const { hitungan } = k;
    const tipe = cell.type as number;
    const gaya = petakanGaya(cell.style, k);
    const out: ICellData = {};
    let terisi = false;

    switch (tipe) {
        case VT.Null:
        case VT.Merge:
            break;
        case VT.Number:
        case VT.String:
        case VT.SharedString:
        case VT.Boolean:
        case VT.Date:
        case VT.Error: {
            const n = nilaiDariJs(cell.value, date1904);
            if (n) {
                Object.assign(out, n);
                terisi = true;
            }
            break;
        }
        case VT.Hyperlink: {
            const nilai = cell.value as { text?: unknown };
            const n = nilaiDariJs(typeof nilai.text === 'string' ? nilai.text : String(cell.text ?? ''), date1904);
            if (n) Object.assign(out, n);
            terisi = true;
            hitungan.tautan++;
            break;
        }
        case VT.RichText: {
            const n = nilaiDariJs(cell.text, date1904);
            if (n) Object.assign(out, n);
            terisi = true;
            hitungan.teksKaya++;
            break;
        }
        case VT.Formula: {
            const nilai = cell.value as { formula?: string; shareType?: string; sharedFormula?: string; ref?: string };
            const rumus = nilai.sharedFormula !== undefined && !nilai.formula ? rumusAnakBersama(cell, nilai.sharedFormula) : cell.formula;
            terisi = true;
            hitungan.rumus++;
            if (typeof rumus === 'string' && rumus.length > 0) {
                let teks = normalisasiRumus(rumus);
                if (/\[\d+\]/.test(teks)) {
                    const t = tulisUlangRujukanLuar(teks, k.petaLuar ?? new Map());
                    teks = t.teks;
                    hitungan.rujukanLuarDitulis += t.jumlah;
                    if (t.sisa) hitungan.rumusLuarTersisa++;
                }
                const irisan = nilai.shareType === 'array' && nilai.ref ? null : irisanImplisit(teks);
                if (irisan !== null) {
                    teks = irisan;
                    hitungan.irisanImplisit++;
                }
                out.f = `=${teks}`;
            }
            if (nilai.shareType === 'array' && nilai.ref) {
                out.ft = FormulaType.ARRAY;
                out.ref = nilai.ref;
                hitungan.rumusArray++;
            } else if (nilai.sharedFormula !== undefined || nilai.shareType === 'shared') {
                hitungan.rumusBersama++; // diperluas: tiap sel membawa rumusnya sendiri
            }
            const hasil = nilaiDariJs(cell.result, date1904);
            if (hasil) Object.assign(out, hasil);
            else hitungan.rumusTanpaCache++;
            break;
        }
        default:
            break;
    }

    if (terisi) hitungan.selTerisi++;
    if (cell.note) hitungan.catatanSel++;

    const id = gayaId(gaya);
  // Sel kosong/anak merge hanya dicatat bila gayanya terlihat (isian atau bingkai).
    if (!terisi && !(id && punyaIsianAtauBingkai(gaya))) return null;
    if (id) out.s = id;
    return out;
}
