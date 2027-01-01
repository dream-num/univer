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

import type { PaletTema, WarnaMentah } from './warna';
import type { EntriZip } from './zip';
import { atribut, unescapeXml } from './paket';
import { selesaikanWarna } from './warna';
import { bacaDaftarZip, bacaEntriTeks, bacaEntriZip, MelewatiBatasZip } from './zip';

/**
 * Fitur tampilan Excel yang dibaca langsung dari XML berkas (bukan dari ExcelJS): format bersyarat, validasi data,
 * hyperlink, catatan sel dan gambar. Hasilnya berupa objek biasa yang bentuknya sama dengan resource plugin Univer
 * (conditional formatting, data validation, note, drawing); konversi.ts yang menaruhnya ke snapshot. Nilai enum
 * ditulis sebagai string yang sama dengan enum plugin supaya paket ini tidak perlu bergantung pada plugin itu.
 */

export interface RentangKaya {
    startRow: number;
    endRow: number;
    startColumn: number;
    endColumn: number;
}

export interface TautanKaya {
    baris: number;
    kolom: number;
    /** URL luar yang sudah lolos saringan (http, https, mailto). */
    url?: string;
    /** Tujuan di dalam buku kerja: nama lembar dan alamat sel/rentang. */
    internal?: { lembar: string; alamat: string };
    tooltip?: string;
}

export interface CatatanKaya {
    baris: number;
    kolom: number;
    teks: string;
    penulis: string;
}

export interface TitikKaya {
    kolom: number;
    barisSel: number;
    /** Selisih dari sudut kiri-atas sel, dalam piksel. */
    kolomOffset: number;
    barisOffset: number;
}

export interface GambarKaya {
    nama: string;
    mime: string;
    /** data:image/...;base64,... siap pakai sebagai sumber gambar. */
    sumber: string;
    dari: TitikKaya;
    ke?: TitikKaya;
    /** Ukuran tetap (piksel) untuk jangkar satu sel. */
    ukuran?: { lebar: number; tinggi: number };
}

export interface LembarKaya {
    nama: string;
    kondisional: Record<string, unknown>[];
    validasi: Record<string, unknown>[];
    tautan: TautanKaya[];
    catatan: CatatanKaya[];
    gambar: GambarKaya[];
}

export interface HitunganKaya {
    kondisionalDibawa: number;
    kondisionalDilewati: number;
    validasiDibawa: number;
    validasiDilewati: number;
    tautanDibawa: number;
    tautanDilewati: number;
    catatanDibawa: number;
    gambarDibawa: number;
    gambarDilewati: number;
    /** Bentuk, kotak teks, garis, grup: tidak digambar. */
    objekDilewati: number;
    /** Berapa kali sebuah fitur dipotong karena melewati batas ukuran atau jumlah (nilai dan rumus tetap diimpor). */
    batasDilewati: number;
}

export interface DataKaya {
    lembar: Record<string, LembarKaya>;
    hitungan: HitunganKaya;
}

const PX_PER_EMU = 1 / 9525;
const BARIS_MAKS = 1048576;
const KOLOM_MAKS = 16384;
/** Gambar yang lebih besar dari ini (byte) tidak dimuat, supaya satu berkas tidak menghabiskan memori halaman. */
export const BATAS_BYTE_GAMBAR = 8 * 1024 * 1024;

const hitunganKosong = (): HitunganKaya => ({
    kondisionalDibawa: 0,
    kondisionalDilewati: 0,
    validasiDibawa: 0,
    validasiDilewati: 0,
    tautanDibawa: 0,
    tautanDilewati: 0,
    catatanDibawa: 0,
    gambarDibawa: 0,
    gambarDilewati: 0,
    objekDilewati: 0,
    batasDilewati: 0,
});

/** Batas pengaman terhadap berkas yang disusun untuk melumpuhkan peramban. Melewati batas: fitur itu dilewati, impor nilai jalan terus. */
export const BATAS_BYTE_XML = 20 * 1024 * 1024;
export const BATAS_BYTE_TOTAL_XML = 200 * 1024 * 1024;
export const BATAS_BYTE_GAMBAR_TOTAL = 32 * 1024 * 1024;
export const BATAS_JUMLAH_GAMBAR = 200;
export const BATAS_JUMLAH_KONDISIONAL = 2000;
export const BATAS_JUMLAH_VALIDASI = 2000;
export const BATAS_JUMLAH_TAUTAN = 20000;
/** Rentang lebih luas dari ini (sel) dipotong ke area terpakai lembar. */
const AMBANG_AREA_RENTANG = 100_000;

// ---------------------------------------------------------------------------------------------
// Alamat
// ---------------------------------------------------------------------------------------------

function indeksKolom(huruf: string): number {
    let n = 0;
    for (const ch of huruf.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

function hurufKolom(indeks0: number): string {
    let s = '';
    for (let n = indeks0 + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
}

const POLA_SEL = /^\$?([A-Z]{1,3})\$?(\d+)$/i;
const POLA_KOLOM = /^\$?([A-Z]{1,3})$/i;
const POLA_BARIS = /^\$?(\d+)$/;

/** "A1", "A1:B3", "A:A", "2:4" -> rentang 0-based; null bila bukan alamat. */
export function bacaRentang(teks: string): RentangKaya | null {
    const [a, b = a] = teks.trim().split(':');
    const s1 = POLA_SEL.exec(a);
    const s2 = POLA_SEL.exec(b);
    if (s1 && s2) {
        const r1 = Number(s1[2]) - 1;
        const r2 = Number(s2[2]) - 1;
        const c1 = indeksKolom(s1[1]);
        const c2 = indeksKolom(s2[1]);
        if (r1 < 0 || r2 < 0 || r1 >= BARIS_MAKS || r2 >= BARIS_MAKS || c1 >= KOLOM_MAKS || c2 >= KOLOM_MAKS) return null;
        return { startRow: Math.min(r1, r2), endRow: Math.max(r1, r2), startColumn: Math.min(c1, c2), endColumn: Math.max(c1, c2) };
    }
    const k1 = POLA_KOLOM.exec(a);
    const k2 = POLA_KOLOM.exec(b);
    if (k1 && k2) {
        const c1 = indeksKolom(k1[1]);
        const c2 = indeksKolom(k2[1]);
        if (c1 >= KOLOM_MAKS || c2 >= KOLOM_MAKS) return null;
        return { startRow: 0, endRow: BARIS_MAKS - 1, startColumn: Math.min(c1, c2), endColumn: Math.max(c1, c2) };
    }
    const b1 = POLA_BARIS.exec(a);
    const b2 = POLA_BARIS.exec(b);
    if (b1 && b2) {
        const r1 = Number(b1[1]) - 1;
        const r2 = Number(b2[1]) - 1;
        if (r1 < 0 || r2 < 0 || r1 >= BARIS_MAKS || r2 >= BARIS_MAKS) return null;
        return { startRow: Math.min(r1, r2), endRow: Math.max(r1, r2), startColumn: 0, endColumn: KOLOM_MAKS - 1 };
    }
    return null;
}

/** Daftar rentang dipisah spasi (`sqref`). null bila satu pun tidak terbaca. */
function bacaDaftarRentang(sqref: string, ruang: RentangKaya | null): RentangKaya[] | null {
    const out: RentangKaya[] = [];
    for (const t of sqref.split(/\s+/).filter((x) => x !== '')) {
        const r = bacaRentang(t);
        if (!r) return null;
        const potong = potongKeRuang(r, ruang);
        if (potong) out.push(potong);
    }
    return out.length > 0 ? out : null;
}

/** Rentang luas (kolom/baris penuh, A1:XFD1048576) dipotong ke area terpakai lembar; sisanya kosong, jadi tidak ada yang perlu digambar. */
function potongKeRuang(r: RentangKaya, ruang: RentangKaya | null): RentangKaya | null {
    const area = (r.endRow - r.startRow + 1) * (r.endColumn - r.startColumn + 1);
    if (area <= AMBANG_AREA_RENTANG) return r;
    if (!ruang) return null;
    const out = {
        startRow: Math.max(r.startRow, ruang.startRow),
        endRow: Math.min(r.endRow, ruang.endRow),
        startColumn: Math.max(r.startColumn, ruang.startColumn),
        endColumn: Math.min(r.endColumn, ruang.endColumn),
    };
    return out.startRow > out.endRow || out.startColumn > out.endColumn ? null : out;
}

function sudutKiriAtas(rentang: RentangKaya[]): string {
    const baris = Math.min(...rentang.map((r) => r.startRow));
    const kolom = Math.min(...rentang.map((r) => r.startColumn));
    return `${hurufKolom(kolom)}${baris + 1}`;
}

// ---------------------------------------------------------------------------------------------
// Pembantu XML
// ---------------------------------------------------------------------------------------------

interface ElemenXml {
    atribut: Record<string, string>;
    isi: string;
    /** true bila ditulis `<nama .../>`. */
    mandiri?: boolean;
}

const adalahKata = (kode: number) => (kode >= 48 && kode <= 57) || (kode >= 65 && kode <= 90) || (kode >= 97 && kode <= 122) || kode === 95;
const adalahKataAwalan = (kode: number) => adalahKata(kode) || kode === 45;

/**
 * Pemindai linear: satu lintasan dengan indexOf, tanpa regex berulang yang bisa kuadratik pada berkas yang sengaja dirusak.
 * Elemen tanpa penutup dilewati; pencarian penutup yang gagal diingat supaya tidak diulang untuk elemen berikutnya.
 */
function pindaiElemen(xml: string, nama: string, bebas: boolean, maks = Number.POSITIVE_INFINITY): ElemenXml[] {
    const hasil: ElemenXml[] = [];
    const tanpaTutup = new Set<string>();
    let pos = 0;
    while (pos < xml.length && hasil.length < maks) {
        const buka = xml.indexOf('<', pos);
        if (buka < 0) break;
        let j = buka + 1;
        let awalan = '';
        if (bebas) {
            let k = j;
            while (k < xml.length && adalahKataAwalan(xml.charCodeAt(k))) k++;
            if (k > j && xml.charCodeAt(k) === 58) {
                awalan = xml.slice(j, k + 1);
                j = k + 1;
            }
        }
        const akhirNama = j + nama.length;
        if (!xml.startsWith(nama, j) || (akhirNama < xml.length && adalahKata(xml.charCodeAt(akhirNama)))) {
            pos = buka + 1;
            continue;
        }
        const lebih = xml.indexOf('>', akhirNama);
        if (lebih < 0) break;
        const teksAtribut = xml.slice(akhirNama, lebih);
        if (teksAtribut.endsWith('/')) {
            hasil.push({ atribut: atribut(teksAtribut.slice(0, -1)), isi: '', mandiri: true });
            pos = lebih + 1;
            continue;
        }
        const tutup = `</${awalan}${nama}>`;
        const t = tanpaTutup.has(tutup) ? -1 : xml.indexOf(tutup, lebih + 1);
        if (t < 0) {
            tanpaTutup.add(tutup);
            pos = lebih + 1;
            continue;
        }
        hasil.push({ atribut: atribut(teksAtribut), isi: xml.slice(lebih + 1, t) });
        pos = t + tutup.length;
    }
    return hasil;
}

/** Seluruh elemen `<nama ...>...</nama>` atau `<nama .../>` (tanpa awalan namespace pada nama). */
function elemen(xml: string, nama: string): ElemenXml[] {
    return pindaiElemen(xml, nama, false);
}

/** Seperti `elemen`, tetapi nama boleh berawalan namespace apa pun (`xdr:from`, `x14:dataValidation`). */
function elemenBebas(xml: string, nama: string): ElemenXml[] {
    return pindaiElemen(xml, nama, true);
}

function teksElemen(xml: string, nama: string): string | undefined {
    const e = pindaiElemen(xml, nama, true, 1)[0];
    return e && !e.mandiri ? unescapeXml(e.isi) : undefined;
}

interface Relasi {
    tipe: string;
    target: string;
    luar: boolean;
}

/** `dasar` = folder berkas yang punya relasi (mis. `xl/worksheets`). */
function selesaikanJalur(dasar: string, target: string): string {
    if (target.startsWith('/')) return target.slice(1);
    const bagian = dasar === '' ? [] : dasar.split('/');
    for (const p of target.split('/')) {
        if (p === '..') bagian.pop();
        else if (p !== '.' && p !== '') bagian.push(p);
    }
    return bagian.join('/');
}

function bacaRelasi(xml: string | null, dasar: string): Map<string, Relasi> {
    const out = new Map<string, Relasi>();
    for (const m of (xml ?? '').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
        const a = atribut(m[1]);
        if (!a.Id || !a.Target) continue;
        const luar = a.TargetMode === 'External';
        out.set(a.Id, { tipe: a.Type ?? '', target: luar ? a.Target : selesaikanJalur(dasar, a.Target), luar });
    }
    return out;
}

function folderDari(jalur: string): string {
    const i = jalur.lastIndexOf('/');
    return i < 0 ? '' : jalur.slice(0, i);
}

function berkasRelasi(jalur: string): string {
    const i = jalur.lastIndexOf('/');
    return `${jalur.slice(0, i + 1)}_rels/${jalur.slice(i + 1)}.rels`;
}

const POLA_ANGKA = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?$/i;
const POLA_TEKS_LITERAL = /^"((?:[^"]|"")*)"$/;

function normalisasi(f: string): string {
    return f.replace(/_xlfn\.(_xlws\.)?/g, '').replace(/_xlws\./g, '').trim();
}

// ---------------------------------------------------------------------------------------------
// Gaya dxf (format bersyarat)
// ---------------------------------------------------------------------------------------------

type GayaDxf = Record<string, unknown>;

function warnaDari(e: ElemenXml | undefined): WarnaMentah | undefined {
    if (!e) return undefined;
    const a = e.atribut;
    const w: WarnaMentah = {};
    if (a.rgb) w.argb = a.rgb;
    if (a.theme !== undefined) w.theme = Number(a.theme);
    if (a.tint !== undefined) w.tint = Number(a.tint);
    if (a.indexed !== undefined) w.indexed = Number(a.indexed);
    return w;
}

/** Semua `<dxf>` di styles.xml menurut urutan (dxfId = indeks). */
export function bacaDxf(gayaXml: string | null, tema: PaletTema): GayaDxf[] {
    const blok = gayaXml ? elemen(gayaXml, 'dxfs')[0]?.isi : undefined;
    if (!blok) return [];
    return elemen(blok, 'dxf').map(({ isi }) => {
        const gaya: GayaDxf = {};
        const font = elemen(isi, 'font')[0]?.isi;
        if (font) {
            const nyala = (nama: string) => {
                const e = elemen(font, nama)[0];
                return e !== undefined && e.atribut.val !== '0' && e.atribut.val !== 'false';
            };
            if (nyala('b')) gaya.bl = 1;
            if (nyala('i')) gaya.it = 1;
            if (nyala('strike')) gaya.st = { s: 1 };
            const u = elemen(font, 'u')[0];
            if (u && u.atribut.val !== 'none') gaya.ul = { s: 1 };
            const cl = selesaikanWarna(warnaDari(elemen(font, 'color')[0]), tema);
            if (cl) gaya.cl = { rgb: cl };
        }
        const isian = elemen(isi, 'fill')[0]?.isi;
        if (isian) {
            // Isian dxf memakai bgColor sebagai warna pengisi bila pola solid atau tanpa pola; fgColor untuk pola lain.
            const tipePola = elemen(isian, 'patternFill')[0]?.atribut.patternType;
            const bg = selesaikanWarna(warnaDari(elemen(isian, 'bgColor')[0]), tema);
            const fg = selesaikanWarna(warnaDari(elemen(isian, 'fgColor')[0]), tema);
            const warna = tipePola === undefined || tipePola === 'solid' ? (bg ?? fg) : (fg ?? bg);
            if (warna) gaya.bg = { rgb: warna };
        }
        return gaya;
    });
}

// ---------------------------------------------------------------------------------------------
// Format bersyarat
// ---------------------------------------------------------------------------------------------

const OPERATOR_ANGKA = new Set(['lessThan', 'lessThanOrEqual', 'equal', 'notEqual', 'greaterThanOrEqual', 'greaterThan', 'between', 'notBetween']);
const SIMBOL_OPERATOR: Record<string, string> = {
    lessThan: '<',
    lessThanOrEqual: '<=',
    equal: '=',
    notEqual: '<>',
    greaterThanOrEqual: '>=',
    greaterThan: '>',
};
const TIPE_TEKS = new Set(['containsText', 'notContainsText', 'beginsWith', 'endsWith', 'containsBlanks', 'notContainsBlanks', 'containsErrors', 'notContainsErrors']);
const TIPE_TEKS_BERNILAI = new Set(['containsText', 'notContainsText', 'beginsWith', 'endsWith']);
const PERIODE_WAKTU = new Set(['today', 'yesterday', 'tomorrow', 'last7Days', 'thisMonth', 'lastMonth', 'nextMonth', 'thisWeek', 'lastWeek', 'nextWeek']);
const SET_IKON = new Set([
    '3Arrows',
    '3ArrowsGray',
    '4Arrows',
    '4ArrowsGray',
    '5Arrows',
    '5ArrowsGray',
    '3Triangles',
    '3TrafficLights1',
    '3Signs',
    '3TrafficLights2',
    '4RedToBlack',
    '4TrafficLights',
    '3Symbols',
    '3Symbols2',
    '3Flags',
    '4Rating',
    '5Rating',
    '5Quarters',
    '5Boxes',
    '3Stars',
]);

interface AturanKondisional {
    prioritas: number;
    ranges: RentangKaya[];
    stopIfTrue: boolean;
    rule: Record<string, unknown>;
}

function nilaiCfvo(e: ElemenXml): { type: string; value?: number | string } | null {
    const tipe = e.atribut.type;
    const val = e.atribut.val;
    if (tipe === 'min' || tipe === 'max') return { type: tipe };
    if (tipe === 'formula') return val === undefined || val === '' ? null : { type: 'formula', value: `=${normalisasi(val)}` };
    if (tipe === 'num' || tipe === 'percent' || tipe === 'percentile') {
        if (val === undefined) return null;
        if (!POLA_ANGKA.test(val.trim())) return { type: 'formula', value: `=${normalisasi(val)}` };
        return { type: tipe, value: Number(val) };
    }
    return null;
}

function aturanSatu(a: Record<string, string>, isi: string, ranges: RentangKaya[], dxf: GayaDxf[], tema: PaletTema): Record<string, unknown> | null {
    const gaya = a.dxfId !== undefined ? (dxf[Number(a.dxfId)] ?? {}) : {};
    const rumus = elemen(isi, 'formula').map((f) => normalisasi(unescapeXml(f.isi)));
    const sudut = sudutKiriAtas(ranges);

    switch (a.type) {
        case 'cellIs': {
            const op = a.operator ?? '';
            if (!OPERATOR_ANGKA.has(op) || rumus.length === 0) return null;
            const dua = op === 'between' || op === 'notBetween';
            if (dua && rumus.length < 2) return null;
            const angka = rumus.slice(0, dua ? 2 : 1).map((f) => (POLA_ANGKA.test(f) ? Number(f) : null));
            if (angka.every((x) => x !== null)) {
                return { type: 'highlightCell', subType: 'number', operator: op, value: dua ? angka : angka[0], style: gaya };
            }
            const teks = POLA_TEKS_LITERAL.exec(rumus[0]);
            if (teks && (op === 'equal' || op === 'notEqual')) {
                return { type: 'highlightCell', subType: 'text', operator: op, value: teks[1].replace(/""/g, '"'), style: gaya };
            }
            let ekspresi: string;
            if (op === 'between') ekspresi = `AND(${sudut}>=${rumus[0]},${sudut}<=${rumus[1]})`;
            else if (op === 'notBetween') ekspresi = `OR(${sudut}<${rumus[0]},${sudut}>${rumus[1]})`;
            else ekspresi = `${sudut}${SIMBOL_OPERATOR[op]}${rumus[0]}`;
            return { type: 'highlightCell', subType: 'formula', value: `=${ekspresi}`, style: gaya };
        }
        case 'expression': {
            if (rumus.length === 0 || rumus[0] === '') return null;
            return { type: 'highlightCell', subType: 'formula', value: `=${rumus[0]}`, style: gaya };
        }
        case 'duplicateValues':
            return { type: 'highlightCell', subType: 'duplicateValues', style: gaya };
        case 'uniqueValues':
            return { type: 'highlightCell', subType: 'uniqueValues', style: gaya };
        case 'top10': {
            const rank = a.rank === undefined ? 10 : Number(a.rank);
            if (!Number.isFinite(rank) || rank < 1) return null;
            return { type: 'highlightCell', subType: 'rank', isBottom: a.bottom === '1', isPercent: a.percent === '1', value: rank, style: gaya };
        }
        case 'aboveAverage': {
            if (a.stdDev !== undefined && Number(a.stdDev) > 0) return null;
            const bawah = a.aboveAverage === '0';
            const sama = a.equalAverage === '1';
            const operator = bawah ? (sama ? 'lessThanOrEqual' : 'lessThan') : (sama ? 'greaterThanOrEqual' : 'greaterThan');
            return { type: 'highlightCell', subType: 'average', operator, style: gaya };
        }
        case 'timePeriod': {
            if (!a.timePeriod || !PERIODE_WAKTU.has(a.timePeriod)) return null;
            return { type: 'highlightCell', subType: 'timePeriod', operator: a.timePeriod, style: gaya };
        }
        case 'colorScale': {
            const blok = elemen(isi, 'colorScale')[0]?.isi ?? '';
            const nilai = elemen(blok, 'cfvo').map(nilaiCfvo);
            const warna = elemen(blok, 'color').map((c) => selesaikanWarna(warnaDari(c), tema));
            if ((nilai.length !== 2 && nilai.length !== 3) || warna.length !== nilai.length) return null;
            if (nilai.some((n) => n === null) || warna.some((w) => w === undefined)) return null;
            return { type: 'colorScale', config: nilai.map((n, index) => ({ index, color: warna[index], value: n })) };
        }
        case 'dataBar': {
            const blok = elemen(isi, 'dataBar')[0];
            const dalam = blok?.isi ?? '';
            const nilai = elemen(dalam, 'cfvo').map(nilaiCfvo);
            const warna = selesaikanWarna(warnaDari(elemen(dalam, 'color')[0]), tema);
            if (nilai.length !== 2 || nilai.some((n) => n === null) || !warna) return null;
            return {
                type: 'dataBar',
                isShowValue: blok?.atribut.showValue !== '0',
                config: { min: nilai[0], max: nilai[1], isGradient: true, positiveColor: warna, nativeColor: '#FF0000' },
            };
        }
        case 'iconSet': {
            const set = elemen(isi, 'iconSet')[0];
            if (!set) return null;
            const nama = set.atribut.iconSet ?? '3TrafficLights1';
            if (!SET_IKON.has(nama) || /<cfIcon\b/.test(set.isi)) return null;
            const nilai = elemen(set.isi, 'cfvo');
            const n = Number(nama[0]);
            if (nilai.length !== n) return null;
            const nilaiUniver = nilai.map(nilaiCfvo);
            if (nilaiUniver.some((x) => x === null)) return null;
            const balik = set.atribut.reverse === '1';
            const config = Array.from({ length: n }, (_, i) => {
                // Univer menyusun dari ikon terbaik: butir 0 = ambang tertinggi. cfvo Excel menaik: butir pertama = ambang terendah.
                const sumber = n - 1 - i;
                const lebihDari = nilai[sumber].atribut.gte === '0' ? 'greaterThan' : 'greaterThanOrEqual';
                return {
                    operator: i === n - 1 ? 'lessThanOrEqual' : lebihDari,
                    value: nilaiUniver[sumber],
                    iconType: nama,
                    iconId: String(balik ? n - 1 - i : i),
                };
            });
            return { type: 'iconSet', isShowValue: set.atribut.showValue !== '0', config };
        }
        default: {
            if (a.type && TIPE_TEKS.has(a.type)) {
                if (TIPE_TEKS_BERNILAI.has(a.type)) {
                    // Berkas dari sebagian penulis tidak membawa atribut text; rumus aturannya tetap benar dan dipakai apa adanya.
                    if (a.text === undefined) return rumus[0] ? { type: 'highlightCell', subType: 'formula', value: `=${rumus[0]}`, style: gaya } : null;
                    return { type: 'highlightCell', subType: 'text', operator: a.type, value: a.text, style: gaya };
                }
                return { type: 'highlightCell', subType: 'text', operator: a.type, style: gaya };
            }
            return null;
        }
    }
}

function bacaKondisional(xml: string, dxf: GayaDxf[], tema: PaletTema, h: HitunganKaya, idAwal: number, ruang: RentangKaya | null): Record<string, unknown>[] {
    const daftar: AturanKondisional[] = [];
    let terpotong = false;
    for (const blok of elemen(xml, 'conditionalFormatting')) {
        if (terpotong) break;
        const ranges = bacaDaftarRentang(blok.atribut.sqref ?? '', ruang);
        for (const m of elemen(blok.isi, 'cfRule')) {
            if (h.kondisionalDibawa + daftar.length >= BATAS_JUMLAH_KONDISIONAL) {
                terpotong = true;
                h.batasDilewati++;
                break;
            }
            const a = m.atribut;
            const rule = ranges && blok.atribut.pivot !== '1' ? aturanSatu(a, m.isi, ranges, dxf, tema) : null;
            if (!rule || !ranges) {
                h.kondisionalDilewati++;
                continue;
            }
            daftar.push({ prioritas: Number(a.priority ?? 0) || 0, ranges, stopIfTrue: a.stopIfTrue === '1', rule });
        }
    }
    // Excel: angka prioritas lebih kecil dievaluasi lebih dulu. Urutan sama dipertahankan.
    const urut = daftar.map((d, i) => ({ d, i })).sort((x, y) => x.d.prioritas - y.d.prioritas || x.i - y.i);
    // Aturan di blok x14 (extLst) tidak dibaca. Bar data dan ikon x14 hanya pelengkap aturan biasa yang sudah dibawa, jadi tidak dihitung.
    h.kondisionalDilewati += [...xml.matchAll(/<x14:cfRule\b([^>]*)>/g)].filter((m) => !/\btype="(?:dataBar|iconSet)"/.test(m[1])).length;
    h.kondisionalDibawa += urut.length;
    return urut.map(({ d }, i) => ({ cfId: `sidik-cf-${idAwal + i}`, ranges: d.ranges, stopIfTrue: d.stopIfTrue, rule: d.rule }));
}

// ---------------------------------------------------------------------------------------------
// Validasi data
// ---------------------------------------------------------------------------------------------

const TIPE_VALIDASI = new Set(['list', 'whole', 'decimal', 'date', 'textLength', 'custom']);
const OPERATOR_VALIDASI = new Set(['between', 'notBetween', 'equal', 'notEqual', 'greaterThan', 'greaterThanOrEqual', 'lessThan', 'lessThanOrEqual']);
/** DataValidationErrorStyle: INFO = 0, STOP = 1, WARNING = 2. */
const GAYA_GALAT: Record<string, number> = { information: 0, stop: 1, warning: 2 };

/** Rumus Excel di formula1/2 -> teks Univer: angka tetap angka, selain itu rumus berawalan "=". */
function rumusValidasi(f: string | undefined): string | undefined {
    if (f === undefined) return undefined;
    const t = normalisasi(unescapeXml(f));
    if (t === '') return undefined;
    return POLA_ANGKA.test(t) ? t : `=${t}`;
}

function aturanValidasi(a: Record<string, string>, f1: string | undefined, f2: string | undefined, ranges: RentangKaya[], urutan: number): Record<string, unknown> | null {
    const tipe = a.type ?? '';
    if (!TIPE_VALIDASI.has(tipe)) return null;
    const dasar: Record<string, unknown> = {
        uid: `sidik-dv-${urutan}`,
        type: tipe,
        ranges,
        allowBlank: a.allowBlank === '1',
        showErrorMessage: a.showErrorMessage === '1',
        showInputMessage: a.showInputMessage === '1',
        errorStyle: GAYA_GALAT[a.errorStyle ?? 'stop'] ?? 1,
        ...(a.error ? { error: a.error } : {}),
        ...(a.errorTitle ? { errorTitle: a.errorTitle } : {}),
        ...(a.prompt ? { prompt: a.prompt } : {}),
        ...(a.promptTitle ? { promptTitle: a.promptTitle } : {}),
    };
    if (tipe === 'list') {
        const mentah = f1 === undefined ? '' : unescapeXml(f1).trim();
        if (mentah === '') return null;
        const literal = POLA_TEKS_LITERAL.exec(mentah);
        // "a,b,c" -> daftar langsung; selain itu rujukan rentang atau nama (diawali "=").
        const formula1 = literal ? literal[1].replace(/""/g, '"') : `=${normalisasi(mentah)}`;
        return { ...dasar, formula1, showDropDown: a.showDropDown !== '1' };
    }
    if (tipe === 'custom') {
        const rumus = rumusValidasi(f1);
        if (!rumus) return null;
        return { ...dasar, formula1: rumus.startsWith('=') ? rumus : `=${rumus}` };
    }
    const operator = a.operator ?? 'between';
    if (!OPERATOR_VALIDASI.has(operator)) return null;
    const r1 = rumusValidasi(f1);
    const r2 = rumusValidasi(f2);
    if (r1 === undefined) return null;
    if ((operator === 'between' || operator === 'notBetween') && r2 === undefined) return null;
    return { ...dasar, operator, formula1: r1, ...(r2 !== undefined ? { formula2: r2 } : {}) };
}

function bacaValidasi(xml: string, h: HitunganKaya, idAwal: number, ruang: RentangKaya | null): Record<string, unknown>[] {
    const hasil: Record<string, unknown>[] = [];
    let terpotong = false;
    const tambah = (a: Record<string, string>, f1: string | undefined, f2: string | undefined, sqref: string | undefined) => {
        if (terpotong) return;
        if (h.validasiDibawa >= BATAS_JUMLAH_VALIDASI) {
            terpotong = true;
            h.batasDilewati++;
            return;
        }
        const ranges = bacaDaftarRentang(sqref ?? '', ruang);
        const aturan = ranges ? aturanValidasi(a, f1, f2, ranges, idAwal + hasil.length) : null;
        if (aturan) {
            hasil.push(aturan);
            h.validasiDibawa++;
        } else {
            h.validasiDilewati++;
        }
    };
    for (const blok of elemen(xml, 'dataValidations')) {
        for (const v of elemen(blok.isi, 'dataValidation')) {
            tambah(v.atribut, teksElemen(v.isi, 'formula1'), teksElemen(v.isi, 'formula2'), v.atribut.sqref);
        }
    }
    // Validasi di extLst (x14): dipakai Excel untuk daftar yang merujuk lembar lain.
    const rumusX14 = (isi: string, nama: string) => {
        const dalam = pindaiElemen(isi, nama, true, 1)[0];
        const f = dalam ? pindaiElemen(dalam.isi, 'f', true, 1)[0] : undefined;
        return f && !f.mandiri ? f.isi : undefined;
    };
    for (const v of elemenBebas(xml, 'dataValidation').filter((e) => /<(?:[\w-]+:)?sqref\b/.test(e.isi))) {
        const sqref = teksElemen(v.isi, 'sqref');
        tambah(v.atribut, rumusX14(v.isi, 'formula1'), rumusX14(v.isi, 'formula2'), sqref);
    }
    return hasil;
}

// ---------------------------------------------------------------------------------------------
// Hyperlink
// ---------------------------------------------------------------------------------------------

const BATAS_SEL_TAUTAN = 5000;
// eslint-disable-next-line no-control-regex
const POLA_URL_AMAN = /^(?:https?:\/\/|mailto:)[^\s\u0000-\u001F\u007F]+$/i;

/** http, https, mailto saja. javascript:, data:, file:, jalur UNC/relatif, dan apa pun tanpa skema ditolak. */
export function urlAman(url: string): boolean {
    return POLA_URL_AMAN.test(url.trim());
}

function bacaTautan(xml: string, relasi: Map<string, Relasi>, namaLembarAda: Set<string>, h: HitunganKaya): TautanKaya[] {
    const hasil: TautanKaya[] = [];
    const blok = elemen(xml, 'hyperlinks')[0]?.isi ?? '';
    for (const link of elemen(blok, 'hyperlink')) {
        const a = link.atribut;
        const rentang = bacaRentang(a.ref ?? '');
        if (!rentang) {
            h.tautanDilewati++;
            continue;
        }
        const jumlahSel = (rentang.endRow - rentang.startRow + 1) * (rentang.endColumn - rentang.startColumn + 1);
        let url: string | undefined;
        let internal: TautanKaya['internal'];
        const rel = a['r:id'] === undefined ? undefined : relasi.get(a['r:id']);
        // Sebagian penulis (mis. ExcelJS) menulis tujuan dalam lembar sebagai target luar "#Lembar!A1".
        const lokasi = a.location ?? (rel?.luar && rel.target.startsWith('#') ? rel.target : undefined);
        if (rel?.luar && !rel.target.startsWith('#')) {
            if (urlAman(rel.target)) url = rel.target.trim();
        } else if (lokasi) {
            const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(lokasi.trim().replace(/^#/, ''));
            const lembar = m ? (m[1] !== undefined ? m[1].replace(/''/g, '\'') : m[2]) : undefined;
            if (m && lembar !== undefined && namaLembarAda.has(lembar) && bacaRentang(m[3])) {
                internal = { lembar, alamat: m[3].replace(/\$/g, '') };
            }
        }
        if ((!url && !internal) || jumlahSel > BATAS_SEL_TAUTAN) {
            h.tautanDilewati++;
            continue;
        }
        if (h.tautanDibawa + hasil.length + jumlahSel > BATAS_JUMLAH_TAUTAN) {
            h.batasDilewati++;
            break;
        }
        for (let r = rentang.startRow; r <= rentang.endRow; r++) {
            for (let c = rentang.startColumn; c <= rentang.endColumn; c++) {
                hasil.push({ baris: r, kolom: c, ...(url ? { url } : {}), ...(internal ? { internal } : {}), ...(a.tooltip ? { tooltip: a.tooltip } : {}) });
            }
        }
    }
    return hasil;
}

// ---------------------------------------------------------------------------------------------
// Catatan sel
// ---------------------------------------------------------------------------------------------

function bacaCatatan(xml: string): CatatanKaya[] {
    const penulis = elemen(elemen(xml, 'authors')[0]?.isi ?? '', 'author').map((e) => unescapeXml(e.isi).trim());
    const hasil: CatatanKaya[] = [];
    for (const c of elemen(elemen(xml, 'commentList')[0]?.isi ?? '', 'comment')) {
        const sel = POLA_SEL.exec(c.atribut.ref ?? '');
        if (!sel) continue;
        // Teks rich text dipecah jadi beberapa <r><t>; <rPr> tidak punya <t>, jadi hanya isi teks yang terkumpul.
        const teks = elemen(elemen(c.isi, 'text')[0]?.isi ?? '', 't').map((t) => unescapeXml(t.isi)).join('');
        hasil.push({
            baris: Number(sel[2]) - 1,
            kolom: indeksKolom(sel[1]),
            teks: teks.replace(/\r\n?/g, '\n').trim(),
            penulis: penulis[Number(c.atribut.authorId ?? -1)] ?? '',
        });
    }
    return hasil.filter((c) => c.teks !== '');
}

// ---------------------------------------------------------------------------------------------
// Gambar
// ---------------------------------------------------------------------------------------------

const MIME_GAMBAR = new Map<string, string>([['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'], ['bmp', 'image/bmp'], ['webp', 'image/webp']]);

function keBase64(bytes: Uint8Array): string {
    let s = '';
    const potong = 0x8000;
    for (let i = 0; i < bytes.length; i += potong) s += String.fromCharCode(...bytes.subarray(i, i + potong));
    return btoa(s);
}

const jepit = (n: number, maks: number) => Math.min(Math.max(Math.trunc(n), 0), maks);

function titik(xml: string | undefined): TitikKaya | null {
    if (xml === undefined) return null;
    const angka = (nama: string) => Number(teksElemen(xml, nama) ?? Number.NaN);
    const kolom = angka('col');
    const baris = angka('row');
    if (!Number.isFinite(kolom) || !Number.isFinite(baris)) return null;
    const kolOff = angka('colOff');
    const barOff = angka('rowOff');
    // Selisih dalam EMU; 100.000 px sudah jauh melampaui lebar sel mana pun.
    const px = (emu: number) => (Number.isFinite(emu) ? jepit(Math.round(emu * PX_PER_EMU), 100000) : 0);
    return { kolom: jepit(kolom, KOLOM_MAKS - 1), barisSel: jepit(baris, BARIS_MAKS - 1), kolomOffset: px(kolOff), barisOffset: px(barOff) };
}

/** Keadaan bersama selama satu impor: anggaran byte dan cache gambar (satu media yang dirujuk banyak jangkar hanya di-base64 sekali). */
interface KonteksKaya {
    bytes: Uint8Array;
    daftar: EntriZip[];
    h: HitunganKaya;
    sisaByteXml: number;
    byteGambar: number;
    cacheGambar: Map<string, { sumber: string; ukuran: number } | null>;
}

/** Teks satu entri dengan batas per entri dan anggaran total. null bila tak ada, tak terbaca, atau melewati batas (dicatat). */
async function bacaTeksTerbatas(k: KonteksKaya, nama: string): Promise<string | null> {
    try {
        const teks = await bacaEntriTeks(k.bytes, k.daftar, nama, Math.min(BATAS_BYTE_XML, k.sisaByteXml));
        if (teks !== null) k.sisaByteXml -= teks.length;
        return teks;
    } catch (e) {
        if (e instanceof MelewatiBatasZip) k.h.batasDilewati++;
        return null;
    }
}

async function mediaBase64(k: KonteksKaya, entri: EntriZip, mime: string): Promise<{ sumber: string; ukuran: number } | null> {
    const ada = k.cacheGambar.get(entri.nama);
    if (ada !== undefined) return ada;
    let hasil: { sumber: string; ukuran: number } | null = null;
    if (entri.ukuran <= BATAS_BYTE_GAMBAR) {
        try {
            const isi = await bacaEntriZip(k.bytes, entri, BATAS_BYTE_GAMBAR);
            if (isi) hasil = { sumber: `data:${mime};base64,${keBase64(isi)}`, ukuran: isi.length };
        } catch {
            hasil = null;
        }
    }
    k.cacheGambar.set(entri.nama, hasil);
    return hasil;
}

async function bacaGambar(k: KonteksKaya, jalurGambar: string): Promise<GambarKaya[]> {
    const { h } = k;
    const xml = await bacaTeksTerbatas(k, jalurGambar);
    if (xml === null) return [];
    const relasi = bacaRelasi(await bacaTeksTerbatas(k, berkasRelasi(jalurGambar)), folderDari(jalurGambar));
    const hasil: GambarKaya[] = [];
    const jangkar = [
        ...elemenBebas(xml, 'twoCellAnchor').map((e) => ({ jenis: 'dua' as const, ...e })),
        ...elemenBebas(xml, 'oneCellAnchor').map((e) => ({ jenis: 'satu' as const, ...e })),
        ...elemenBebas(xml, 'absoluteAnchor').map((e) => ({ jenis: 'mutlak' as const, ...e })),
    ];
    for (const j of jangkar) {
        const pic = elemenBebas(j.isi, 'pic')[0];
        if (!pic) {
            // Bentuk, kotak teks, grup: tidak digambar. Grafik (graphicFrame) dihitung terpisah oleh ringkasan.
            if (!/<(?:[\w-]+:)?graphicFrame\b/.test(j.isi)) h.objekDilewati++;
            continue;
        }
        if (h.gambarDibawa >= BATAS_JUMLAH_GAMBAR) {
            h.batasDilewati++;
            break;
        }
        const embed = /<(?:[\w-]+:)?blip\b[^>]*?\br:embed="([^"]+)"/.exec(pic.isi)?.[1];
        const rel = embed === undefined ? undefined : relasi.get(embed);
        const mime = MIME_GAMBAR.get(rel?.target.split('.').pop()?.toLowerCase() ?? '');
        const dari = titik(elemenBebas(j.isi, 'from')[0]?.isi);
        if (!rel || rel.luar || !mime || !dari || j.jenis === 'mutlak') {
            h.gambarDilewati++;
            continue;
        }
        const entri = k.daftar.find((e) => e.nama === rel.target);
        const media = entri ? await mediaBase64(k, entri, mime) : null;
        if (!media) {
            h.gambarDilewati++;
            continue;
        }
        if (k.byteGambar + media.ukuran > BATAS_BYTE_GAMBAR_TOTAL) {
            h.batasDilewati++;
            break;
        }
        const gambar: GambarKaya = {
            nama: elemenBebas(pic.isi, 'cNvPr')[0]?.atribut.name ?? '',
            mime,
            sumber: media.sumber,
            dari,
        };
        if (j.jenis === 'dua') {
            const ke = titik(elemenBebas(j.isi, 'to')[0]?.isi);
            if (!ke) {
                h.gambarDilewati++;
                continue;
            }
            gambar.ke = ke;
        } else {
            const ext = /<(?:[\w-]+:)?ext\b[^>]*?\bcx="(\d+)"[^>]*?\bcy="(\d+)"/.exec(j.isi);
            if (!ext) {
                h.gambarDilewati++;
                continue;
            }
            gambar.ukuran = { lebar: Math.max(1, Math.round(Number(ext[1]) * PX_PER_EMU)), tinggi: Math.max(1, Math.round(Number(ext[2]) * PX_PER_EMU)) };
        }
        k.byteGambar += media.ukuran;
        hasil.push(gambar);
        h.gambarDibawa++;
    }
    return hasil;
}

// ---------------------------------------------------------------------------------------------
// Pintu masuk
// ---------------------------------------------------------------------------------------------

export interface MasukanKaya {
    bytes: Uint8Array;
    tema: PaletTema;
    gayaXml: string | null;
}

/** Membuang `<sheetData>` (jutaan sel) dengan indexOf, tanpa regex yang bisa kuadratik bila penutupnya sengaja dihilangkan. */
function buangSheetData(xml: string): string {
    const awal = xml.indexOf('<sheetData');
    if (awal < 0) return xml;
    const lebih = xml.indexOf('>', awal);
    if (lebih < 0) return xml;
    if (xml.charCodeAt(lebih - 1) === 47) return xml.slice(0, awal) + xml.slice(lebih + 1);
    const tutup = xml.indexOf('</sheetData>', lebih);
    return tutup < 0 ? xml.slice(0, awal) : xml.slice(0, awal) + xml.slice(tutup + '</sheetData>'.length);
}

/**
 * Membaca fitur tampilan semua lembar. Satu lembar yang rusak dilewati tanpa menggagalkan yang lain.
 * null bila berkas tidak bisa dibaca sebagai ZIP (pemanggil lalu jalan seperti biasa, tanpa fitur ini).
 */
export async function bacaFiturKaya(masukan: MasukanKaya): Promise<DataKaya | null> {
    const { bytes } = masukan;
    const daftar = bacaDaftarZip(bytes);
    if (!daftar) return null;
    const hitungan = hitunganKosong();
    const k: KonteksKaya = { bytes, daftar, h: hitungan, sisaByteXml: BATAS_BYTE_TOTAL_XML, byteGambar: 0, cacheGambar: new Map() };
    const baca = (nama: string) => bacaTeksTerbatas(k, nama);
    const workbookXml = await baca('xl/workbook.xml');
    const relsXml = await baca('xl/_rels/workbook.xml.rels');
    if (!workbookXml || !relsXml) return null;

    const relBuku = bacaRelasi(relsXml, 'xl');
    const lembarXml = elemen(elemen(workbookXml, 'sheets')[0]?.isi ?? '', 'sheet');
    const namaSemua = new Set(lembarXml.map((s) => s.atribut.name ?? ''));
    const dxf = bacaDxf(masukan.gayaXml, masukan.tema);
    // Tanpa prototipe: nama lembar seperti "__proto__" atau "constructor" hanyalah kunci biasa.
    const lembar: Record<string, LembarKaya> = Object.create(null);
    let idKondisional = 1;
    let idValidasi = 1;

    for (const s of lembarXml) {
        const nama = s.atribut.name ?? '';
        const rel = relBuku.get(s.atribut['r:id'] ?? '');
        if (!nama || !rel || rel.luar) continue;
        const isi: LembarKaya = { nama, kondisional: [], validasi: [], tautan: [], catatan: [], gambar: [] };
        try {
            const xml = await baca(rel.target);
            if (xml === null) continue;
            const relLembar = bacaRelasi(await baca(berkasRelasi(rel.target)), folderDari(rel.target));
            // Buang sheetData supaya pencarian elemen tidak menyusuri jutaan sel.
            const tanpaData = buangSheetData(xml);
            const dimensi = /<dimension\b[^>]*?\bref="([^"]+)"/.exec(tanpaData)?.[1];
            const ruang = dimensi ? bacaRentang(dimensi) : null;
            isi.kondisional = bacaKondisional(tanpaData, dxf, masukan.tema, hitungan, idKondisional, ruang);
            idKondisional += isi.kondisional.length;
            isi.validasi = bacaValidasi(tanpaData, hitungan, idValidasi, ruang);
            idValidasi += isi.validasi.length;
            isi.tautan = bacaTautan(tanpaData, relLembar, namaSemua, hitungan);
            hitungan.tautanDibawa += isi.tautan.length;
            for (const r of relLembar.values()) {
                if (r.luar) continue;
                if (r.tipe.endsWith('/comments')) {
                    const c = await baca(r.target);
                    if (c) isi.catatan.push(...bacaCatatan(c));
                } else if (r.tipe.endsWith('/drawing')) {
                    isi.gambar.push(...await bacaGambar(k, r.target));
                }
            }
            hitungan.catatanDibawa += isi.catatan.length;
        } catch {
            // Satu lembar yang rusak tidak boleh menggagalkan impor; isinya tampil tanpa fitur tambahan.
            continue;
        }
        lembar[nama] = isi;
    }
    return { lembar, hitungan };
}
