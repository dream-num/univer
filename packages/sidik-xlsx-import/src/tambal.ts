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

import type { ICellData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { CellValueType, FormulaType } from '@univerjs/core';
import type { EntriPenuh } from './zip-tulis';
import { geserRumusBersama } from './konversi';
import { bacaZipPenuh, isiEntri, tulisZip } from './zip-tulis';

/**
 * Ekspor tambalan: berkas Excel asli dibuka sebagai ZIP dan hanya sel yang berbeda dari snapshot awal yang ditulis
 * ulang langsung di XML lembar. Bagian lain (makro, gambar, gaya, format bersyarat, validasi, nama, komentar,
 * proteksi) tidak disentuh sama sekali. Bila perubahan tidak bisa ditambal dengan aman, hasilnya 'struktur'
 * dan pemanggil jatuh ke pembangunan ulang dengan peringatan.
 */

export interface OpsiTambal {
    /** Teks rumus Univer ("=SUM(A1)") menjadi isi <f> di berkas (tanpa "="). Bawaan: buang "=" saja. */
    ubahRumus?: (f: string) => string;
    /**
     * Tulis juga nilai tersimpan sel berumus yang rumusnya sama tetapi hasilnya berubah (hasil hitung ulang sesudah sebuah
     * input disunting). Bawaan mati: nilai itu dibiarkan dan Excel menghitung ulang saat dibuka.
     */
    nilaiRumusBaru?: boolean;
}

export type HasilTambal =
    | {
        status: 'ok';
        bytes: Uint8Array;
        selBerubah: number;
        /** Bagian ZIP yang isinya berubah atau dihapus (semua bagian lain identik byte). */
        bagianBerubah: string[];
        peringatan: string[];
    }
    | { status: 'struktur'; alasan: string };

const struktur = (alasan: string): HasilTambal => ({ status: 'struktur', alasan });

const unescapeXml = (s: string) =>
    s
        .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, '\'')
        .replace(/&amp;/g, '&');

// eslint-disable-next-line no-control-regex
const KARAKTER_ILEGAL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const escTeks = (s: string) => s.replace(KARAKTER_ILEGAL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function atributDari(teks: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const m of teks.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
    return out;
}

function hurufKolom(indeks0: number): string {
    let s = '';
    for (let n = indeks0 + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
}

function kolomDariHuruf(huruf: string): number {
    let n = 0;
    for (const ch of huruf.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

// ---------------------------------------------------------------------------------------------
// Perbandingan snapshot
// ---------------------------------------------------------------------------------------------

function teksDariP(c: ICellData): string | undefined {
    const ds = (c.p as { body?: { dataStream?: string } } | null | undefined)?.body?.dataStream;
    return typeof ds === 'string' ? ds.replace(/\r\n$/, '').replace(/\r\n/g, '\n').replace(/\r$/, '') : undefined;
}

type NilaiSel = { j: 'kosong' } | { j: 'angka'; n: number } | { j: 'teks'; s: string } | { j: 'bool'; b: boolean };

function nilaiSel(c: ICellData | null | undefined): NilaiSel {
    if (!c) return { j: 'kosong' };
    let v = c.v as unknown;
    if ((v === undefined || v === null || v === '') && c.p) v = teksDariP(c);
    if (v === undefined || v === null || v === '') return { j: 'kosong' };
    if (c.t === CellValueType.BOOLEAN || typeof v === 'boolean') {
        return { j: 'bool', b: v === true || v === 1 || (typeof v === 'string' && v.toUpperCase() === 'TRUE') || v === '1' };
    }
    if (typeof v === 'number' && Number.isFinite(v)) return { j: 'angka', n: v };
    if (c.t === CellValueType.NUMBER && typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return { j: 'angka', n: Number(v) };
    return { j: 'teks', s: String(v) };
}

function kunciNilai(n: NilaiSel): string {
    switch (n.j) {
        case 'kosong': return '';
        case 'angka': return `N${n.n}`;
        case 'bool': return `B${n.b ? 1 : 0}`;
        default: return `S${n.s}`;
    }
}

const rumusSel = (c: ICellData | null | undefined): string => (typeof c?.f === 'string' && c.f !== '' ? c.f : '');

interface Perubahan {
    baris: number;
    kolom: number;
    f: string;
    nilai: NilaiSel;
    /** Sel punya rumus sebelum atau sesudah (calcChain jadi usang). */
    rumusBerubah: boolean;
}

function dalamRef(ref: string, r: number, c: number): boolean {
    const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i.exec(ref);
    if (!m) return false;
    const r1 = Number(m[2]) - 1;
    const c1 = kolomDariHuruf(m[1]);
    const r2 = m[4] ? Number(m[4]) - 1 : r1;
    const c2 = m[3] ? kolomDariHuruf(m[3]) : c1;
    return r >= Math.min(r1, r2) && r <= Math.max(r1, r2) && c >= Math.min(c1, c2) && c <= Math.max(c1, c2);
}

type Banding = { ok: true; perubahan: Perubahan[] } | { ok: false; alasan: string };

function bandingkanSel(nama: string, a: Partial<IWorksheetData>, b: Partial<IWorksheetData>, nilaiRumusBaru = false): Banding {
    const ca = a.cellData ?? {};
    const cb = b.cellData ?? {};
    const refArray: string[] = [];
    for (const baris of Object.values(ca)) {
        for (const sel of Object.values(baris ?? {}) as Array<ICellData | undefined>) {
            if (sel?.ft === FormulaType.ARRAY && typeof sel.ref === 'string') refArray.push(sel.ref);
        }
    }
    const barisSemua = new Set([...Object.keys(ca), ...Object.keys(cb)].map(Number));
    const out: Perubahan[] = [];
    for (const r of barisSemua) {
        const ra = ca[r] ?? {};
        const rb = cb[r] ?? {};
        const kolSemua = new Set([...Object.keys(ra), ...Object.keys(rb)].map(Number));
        for (const c of kolSemua) {
            const sa = ra[c];
            const sb = rb[c];
            const fa = rumusSel(sa);
            const fb = rumusSel(sb);
            const alamat = `${hurufKolom(c)}${r + 1}`;
            let berubah: boolean;
            if (fa !== '' || fb !== '') {
                berubah = fa !== fb || (nilaiRumusBaru && fa !== '' && kunciNilai(nilaiSel(sa)) !== kunciNilai(nilaiSel(sb)));
            } else {
                berubah = kunciNilai(nilaiSel(sa)) !== kunciNilai(nilaiSel(sb));
            }
            if (!berubah) continue;
            if (refArray.some((ref) => dalamRef(ref, r, c)) || sb?.ft === FormulaType.ARRAY) {
                if (fa === fb) continue; // hasil rumus array dihitung ulang: bukan suntingan pengguna
                return { ok: false, alasan: `sel ${alamat} di lembar "${nama}" bagian dari rumus array` };
            }
            if (fb !== '' && /_LUAR\d*_/.test(fb)) {
                return { ok: false, alasan: `sel ${alamat} di lembar "${nama}" merujuk cache tautan luar` };
            }
            if (fb === '' && sb?.si !== undefined && sb.si !== null && sb.si !== '' && fa === '') {
                return { ok: false, alasan: `sel ${alamat} di lembar "${nama}" memakai rumus bersama Univer` };
            }
            out.push({ baris: r, kolom: c, f: fb, nilai: nilaiSel(sb), rumusBerubah: fa !== '' || fb !== '' });
        }
    }
    return { ok: true, perubahan: out };
}

function kuncikanRentang(m: { startRow: number; endRow: number; startColumn: number; endColumn: number }): string {
    return `${m.startRow}:${m.endRow}:${m.startColumn}:${m.endColumn}`;
}

/** Alasan struktur berubah (baris/kolom/lembar ditambah atau dihapus, merge berubah), atau null bila tetap. */
function cekStruktur(awal: IWorkbookData, kini: IWorkbookData): string | null {
    const idA = Object.keys(awal.sheets);
    const idB = Object.keys(kini.sheets);
    if (idA.length !== idB.length || idA.some((id) => !(id in kini.sheets))) return 'jumlah atau identitas lembar berubah';
    const urutA = (awal.sheetOrder ?? idA).join('|');
    const urutB = (kini.sheetOrder ?? idB).join('|');
    if (urutA !== urutB) return 'urutan lembar berubah';
    for (const id of idA) {
        const a = awal.sheets[id];
        const b = kini.sheets[id];
        if (a.name !== b.name) return `lembar "${a.name}" diganti nama`;
        if (a.rowCount !== b.rowCount) return `jumlah baris lembar "${a.name}" berubah`;
        if (a.columnCount !== b.columnCount) return `jumlah kolom lembar "${a.name}" berubah`;
        const ma = new Set((a.mergeData ?? []).map(kuncikanRentang));
        const mb = new Set((b.mergeData ?? []).map(kuncikanRentang));
        if (ma.size !== mb.size || [...ma].some((k) => !mb.has(k))) return `sel gabungan lembar "${a.name}" berubah`;
    }
    return null;
}

function kunciStabil(x: unknown): string {
    if (x === null || typeof x !== 'object') return JSON.stringify(x) ?? '';
    if (Array.isArray(x)) return `[${x.map(kunciStabil).join(',')}]`;
    const o = x as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined && o[k] !== null).sort().map((k) => `${k}:${kunciStabil(o[k])}`).join(',')}}`;
}

function gayaSel(data: IWorkbookData, c: ICellData | null | undefined): string {
    const s = c?.s as unknown;
    if (s === undefined || s === null || s === '') return '';
    const gaya = typeof s === 'string' ? (data.styles as Record<string, unknown> | undefined)?.[s] : s;
    return kunciStabil(gaya);
}

/** Perubahan yang tidak ikut ditambalkan: format sel dan baris/kolom yang disembunyikan. */
function peringatanFormat(awal: IWorkbookData, kini: IWorkbookData, disunting: ReadonlySet<string>): string[] {
    let gaya = 0;
    let sembunyi = 0;
    for (const id of Object.keys(awal.sheets)) {
        const a = awal.sheets[id];
        const b = kini.sheets[id];
        const ca = a.cellData ?? {};
        const cb = b.cellData ?? {};
        for (const r of new Set([...Object.keys(ca), ...Object.keys(cb)])) {
            const ra = (ca as Record<string, Record<string, ICellData>>)[r] ?? {};
            const rb = (cb as Record<string, Record<string, ICellData>>)[r] ?? {};
            for (const c of new Set([...Object.keys(ra), ...Object.keys(rb)])) {
                // Sel yang isinya disunting: editor Univer ikut menambah gaya bawaan (mis. warna huruf), bukan pilihan pengguna.
                if (disunting.has(`${id}:${r}:${c}`)) continue;
                if (gayaSel(awal, ra[c]) !== gayaSel(kini, rb[c])) gaya++;
            }
        }
        for (const bagian of ['rowData', 'columnData'] as const) {
            const da = (a[bagian] ?? {}) as Record<string, { hd?: number }>;
            const db = (b[bagian] ?? {}) as Record<string, { hd?: number }>;
            for (const k of new Set([...Object.keys(da), ...Object.keys(db)])) {
                if (Boolean(da[k]?.hd) !== Boolean(db[k]?.hd)) sembunyi++;
            }
        }
    }
    const out: string[] = [];
    if (gaya > 0) out.push(`${gaya} sel berubah formatnya di Studio; format tidak ikut diunduh (tampilan asli di berkas dipertahankan)`);
    if (sembunyi > 0) out.push(`${sembunyi} baris/kolom diubah tampil-sembunyinya di Studio; tidak ikut diunduh`);
    return out;
}

// ---------------------------------------------------------------------------------------------
// XML lembar
// ---------------------------------------------------------------------------------------------

interface SelXml {
    raw: string;
    kolom: number;
    attrs: Record<string, string>;
    dalam: string;
}

interface BarisXml {
    r: number;
    attrsRaw: string;
    sel: SelXml[];
    raw: string;
    /** true bila elemen <row .../> tanpa isi. */
    kosong: boolean;
}

function parseBaris(body: string): BarisXml[] | null {
    const out: BarisXml[] = [];
    let akhir = 0;
    for (const m of body.matchAll(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g)) {
        if (m.index !== akhir) return null; // ada isi tak dikenal di antara baris
        akhir = m.index + m[0].length;
        const a = atributDari(m[1]);
        const r = Number(a.r);
        if (!Number.isFinite(r) || r < 1) return null;
        const sel: SelXml[] = [];
        let selAkhir = 0;
        const isi = m[3] ?? '';
        for (const c of isi.matchAll(/<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g)) {
            if (c.index !== selAkhir) return null;
            selAkhir = c.index + c[0].length;
            const ca = atributDari(c[1]);
            const al = /^([A-Z]+)(\d+)$/i.exec(ca.r ?? '');
            if (!al || Number(al[2]) !== r) return null;
            sel.push({ raw: c[0], kolom: kolomDariHuruf(al[1]), attrs: ca, dalam: c[3] ?? '' });
        }
        if (selAkhir !== isi.length) return null;
        out.push({ r, attrsRaw: m[1], sel, raw: m[0], kosong: m[3] === undefined });
    }
    if (akhir !== body.length) return null;
    return out;
}

interface Konteks {
    ubahRumus: (f: string) => string;
    peringatan: Set<string>;
    /** Gaya kolom (atribut style di <cols>), kunci = indeks kolom 0-based. */
    gayaKolom: Map<number, string>;
    rumusTanpaNilai: number;
}

const YATIM = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const GALAT_SEL = /^#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A)$/;

/** Teks aman untuk XML; karakter yang tidak sah dibuang dan dilaporkan, bukan hilang diam-diam. */
function teksXml(s: string, k: Konteks): string {
    if (KARAKTER_ILEGAL.test(s) || YATIM.test(s)) {
        k.peringatan.add('Ada karakter kontrol atau surrogate yatim di teks yang diubah; karakter itu dibuang dari unduhan');
    }
    KARAKTER_ILEGAL.lastIndex = 0;
    YATIM.lastIndex = 0;
    return escTeks(s.replace(YATIM, ''));
}

/** Teks sel: urutan _xHHHH_ diloloskan dan CR ditulis sebagai _x000D_ supaya tidak dinormalisasi parser XML. */
function teksSel(s: string, k: Konteks): string {
    return teksXml(s.replace(/_x([0-9A-F]{4})_/gi, (_m, h: string) => `_x005F_x${h}_`), k).replace(/\r/g, '_x000D_');
}

function bangunSel(alamat: string, gaya: string | undefined, p: Perubahan, k: Konteks): string {
    const s = gaya !== undefined ? ` s="${escTeks(gaya)}"` : '';
    const n = p.nilai;
    if (p.f !== '') {
        const f = `<f>${teksXml(k.ubahRumus(p.f), k)}</f>`;
        switch (n.j) {
            case 'kosong':
                k.rumusTanpaNilai++;
                return `<c r="${alamat}"${s}>${f}</c>`;
            case 'angka': return `<c r="${alamat}"${s}>${f}<v>${String(n.n)}</v></c>`;
            case 'bool': return `<c r="${alamat}"${s} t="b">${f}<v>${n.b ? 1 : 0}</v></c>`;
            default: return `<c r="${alamat}"${s} t="${GALAT_SEL.test(n.s) ? 'e' : 'str'}">${f}<v>${teksXml(n.s, k)}</v></c>`;
        }
    }
    switch (n.j) {
        case 'kosong': return `<c r="${alamat}"${s}/>`;
        case 'angka': return `<c r="${alamat}"${s}><v>${String(n.n)}</v></c>`;
        case 'bool': return `<c r="${alamat}"${s} t="b"><v>${n.b ? 1 : 0}</v></c>`;
        default: return `<c r="${alamat}"${s} t="inlineStr"><is><t xml:space="preserve">${teksSel(n.s, k)}</t></is></c>`;
    }
}

function bacaGayaKolom(kepala: string): Map<number, string> {
    const out = new Map<number, string>();
    const blok = /<cols>([\s\S]*?)<\/cols>/.exec(kepala)?.[1] ?? '';
    for (const m of blok.matchAll(/<col\b([^>]*?)\/?>/g)) {
        const a = atributDari(m[1]);
        const min = Number(a.min);
        const mak = Number(a.max);
        if (a.style === undefined || !Number.isFinite(min) || !Number.isFinite(mak) || mak - min > 16384) continue;
        for (let c = min; c <= mak; c++) out.set(c - 1, a.style);
    }
    return out;
}

/** Gaya untuk sel baru di baris yang sudah ada: gaya baris (customFormat) lebih dulu, lalu gaya kolom. */
function gayaBaruDiBaris(b: BarisXml, kolom: number, k: Konteks): string | undefined {
    const a = atributDari(b.attrsRaw);
    if ((a.customFormat === '1' || a.customFormat === 'true') && a.s !== undefined) return a.s;
    return k.gayaKolom.get(kolom);
}

/** null bila lembar ini tidak bisa ditambal dengan aman. */
function tambalXmlLembar(xml: string, perubahan: Perubahan[], k: Konteks): string | null {
    const buka = /<sheetData\b[^>]*?(\/>|>)/.exec(xml);
    if (!buka) return null;
    let kepala: string;
    let body: string;
    let ekor: string;
    if (buka[1] === '/>') {
        kepala = xml.slice(0, buka.index);
        body = '';
        ekor = xml.slice(buka.index + buka[0].length);
    } else {
        const tutup = xml.indexOf('</sheetData>', buka.index);
        if (tutup < 0) return null;
        kepala = xml.slice(0, buka.index);
        body = xml.slice(buka.index + buka[0].length, tutup);
        ekor = xml.slice(tutup + '</sheetData>'.length);
    }
    const baris = parseBaris(body);
    if (!baris) return null;
    k.gayaKolom = bacaGayaKolom(kepala);

    const peta = new Map<number, Map<number, Perubahan>>();
    for (const p of perubahan) {
        let m = peta.get(p.baris + 1);
        if (!m) peta.set(p.baris + 1, (m = new Map()));
        m.set(p.kolom, p);
    }

    // Rumus bersama: bila sel master diganti, semua anaknya diberi rumus eksplisit lebih dulu.
    const master = new Map<string, { teks: string; alamat: string }>();
    const diperluas = new Set<string>();
    for (const b of baris) {
        for (const s of b.sel) {
            const f = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(s.dalam);
            if (!f) continue;
            const fa = atributDari(f[1]);
            if (fa.t === 'array') {
                if (peta.get(b.r)?.has(s.kolom)) return null;
            }
            if (fa.t === 'shared' && fa.si !== undefined && fa.ref !== undefined && f[2] !== undefined) {
                master.set(fa.si, { teks: unescapeXml(f[2]), alamat: s.attrs.r });
                if (peta.get(b.r)?.has(s.kolom)) diperluas.add(fa.si);
            }
        }
    }

    const barisAda = new Set(baris.map((b) => b.r));
    const hasil: string[] = [];
    const sisaBaru = [...peta.keys()].filter((r) => !barisAda.has(r)).sort((x, y) => x - y);
    let idxBaru = 0;
    const tulisBarisBaru = (sampai: number) => {
        while (idxBaru < sisaBaru.length && sisaBaru[idxBaru] < sampai) {
            const r = sisaBaru[idxBaru++];
            const cells = [...peta.get(r)!.entries()].sort((x, y) => x[0] - y[0]);
            hasil.push(`<row r="${r}">${cells.map(([c, p]) => bangunSel(`${hurufKolom(c)}${r}`, k.gayaKolom.get(c), p, k)).join('')}</row>`);
        }
    };

    for (const b of baris) {
        tulisBarisBaru(b.r);
        const ubahBaris = peta.get(b.r);
        let perluDiperluas = false;
        if (diperluas.size > 0) {
            perluDiperluas = b.sel.some((s) => {
                const f = /<f\b([^>]*?)(?:\/>|>)/.exec(s.dalam);
                const fa = f ? atributDari(f[1]) : {};
                return fa.t === 'shared' && fa.si !== undefined && diperluas.has(fa.si);
            });
        }
        if (!ubahBaris && !perluDiperluas) {
            hasil.push(b.raw);
            continue;
        }
        const selBaru: string[] = [];
        const sudah = new Set<number>();
        const sisa = ubahBaris ? [...ubahBaris.keys()].sort((x, y) => x - y) : [];
        let ik = 0;
        const sisipSampai = (kolom: number) => {
            while (ik < sisa.length && sisa[ik] < kolom) {
                const c = sisa[ik++];
                if (!sudah.has(c)) selBaru.push(bangunSel(`${hurufKolom(c)}${b.r}`, gayaBaruDiBaris(b, c, k), ubahBaris!.get(c)!, k));
                sudah.add(c);
            }
        };
        for (const s of b.sel) {
            sisipSampai(s.kolom);
            const p = ubahBaris?.get(s.kolom);
            if (p && !sudah.has(s.kolom)) {
                sudah.add(s.kolom);
                selBaru.push(bangunSel(s.attrs.r, s.attrs.s, p, k));
                continue;
            }
            const f = /<f\b([^>]*?)(\/>|>([\s\S]*?)<\/f>)/.exec(s.dalam);
            const fa = f ? atributDari(f[1]) : {};
            if (f && fa.t === 'shared' && fa.si !== undefined && diperluas.has(fa.si) && f[3] === undefined) {
                const m = master.get(fa.si);
                if (!m) return null;
                const teks = geserRumusBersama(m.teks, m.alamat, s.attrs.r);
                selBaru.push(s.raw.replace(f[0], () => `<f>${teksXml(teks, k)}</f>`));
                continue;
            }
            selBaru.push(s.raw);
        }
        sisipSampai(Number.POSITIVE_INFINITY);
        const attrs = b.attrsRaw.replace(/\s+spans="[^"]*"/, '');
        hasil.push(`<row${attrs}>${selBaru.join('')}</row>`);
    }
    tulisBarisBaru(Number.POSITIVE_INFINITY);
    return `${kepala}<sheetData>${hasil.join('')}</sheetData>${ekor}`;
}

// ---------------------------------------------------------------------------------------------
// Buku kerja: hitung ulang saat dibuka, calcChain
// ---------------------------------------------------------------------------------------------

function setHitungUlang(workbookXml: string): string {
    const calc = /<calcPr\b([^>]*?)(\/?)>/.exec(workbookXml);
    if (calc) {
        const attrs = calc[1].replace(/\s+fullCalcOnLoad="[^"]*"/, '');
        return workbookXml.replace(calc[0], () => `<calcPr${attrs} fullCalcOnLoad="1"${calc[2]}>`);
    }
    const sebelum = /<(oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b/.exec(workbookXml);
    const sisip = '<calcPr fullCalcOnLoad="1"/>';
    if (sebelum) return workbookXml.slice(0, sebelum.index) + sisip + workbookXml.slice(sebelum.index);
    return workbookXml.replace(/<\/workbook>/, () => `${sisip}</workbook>`);
}

function petaLembarKePart(workbookXml: string, relsXml: string): Map<string, string> {
    const target = new Map<string, string>();
    for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
        const a = atributDari(m[1]);
        if (a.Id && a.Target) target.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : `xl/${a.Target}`);
    }
    const out = new Map<string, string>();
    const blok = /<sheets>([\s\S]*?)<\/sheets>/.exec(workbookXml)?.[1] ?? '';
    for (const m of blok.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
        const a = atributDari(m[1]);
        const part = target.get(a['r:id'] ?? '');
        if (a.name !== undefined && part) out.set(a.name, part);
    }
    return out;
}

function peringatanIsi(k: Konteks): string[] {
    const out = [...k.peringatan];
    if (k.rumusTanpaNilai > 0) out.push(`${k.rumusTanpaNilai} rumus diubah tanpa nilai terhitung; Excel akan menghitung ulang saat dibuka`);
    return out;
}

export async function tambalXlsx(
    asli: Uint8Array,
    awal: IWorkbookData,
    kini: IWorkbookData,
    opsi: OpsiTambal = {}
): Promise<HasilTambal> {
    const ubahRumus = opsi.ubahRumus ?? ((f: string) => (f.startsWith('=') ? f.slice(1) : f));
    const sebabStruktur = cekStruktur(awal, kini);
    if (sebabStruktur) return struktur(sebabStruktur);

    const zip = bacaZipPenuh(asli);
    if (!zip) return struktur('berkas asli bukan ZIP yang bisa ditulis ulang');
    const cari = (nama: string): EntriPenuh | undefined => zip.entri.find((e) => e.nama === nama);
    const teks = async (nama: string): Promise<string | null> => {
        const e = cari(nama);
        const isi = e ? await isiEntri(zip, e) : null;
        return isi ? new TextDecoder('utf-8').decode(isi) : null;
    };
    const workbookXml = await teks('xl/workbook.xml');
    const relsXml = await teks('xl/_rels/workbook.xml.rels');
    if (!workbookXml || !relsXml) return struktur('workbook.xml atau relasinya tidak terbaca');
    const partLembar = petaLembarKePart(workbookXml, relsXml);

    const konteks: Konteks = { ubahRumus, peringatan: new Set(), gayaKolom: new Map(), rumusTanpaNilai: 0 };
    const enc = new TextEncoder();
    const ganti = new Map<string, Uint8Array>();
    const hapus = new Set<string>();
    let selBerubah = 0;
    let rumusBerubah = false;
    const disunting = new Set<string>();

    for (const id of Object.keys(awal.sheets)) {
        const a = awal.sheets[id];
        const b = kini.sheets[id];
        const nama = a.name ?? id;
        const banding = bandingkanSel(nama, a, b, opsi.nilaiRumusBaru === true);
        if (!banding.ok) return struktur(banding.alasan);
        if (banding.perubahan.length === 0) continue;
        const part = partLembar.get(nama);
        if (!part || !cari(part)) return struktur(`lembar "${nama}" tidak ada di berkas asli`);
        const xml = await teks(part);
        if (xml === null) return struktur(`lembar "${nama}" tidak terbaca`);
        const baru = tambalXmlLembar(xml, banding.perubahan, konteks);
        if (baru === null) return struktur(`lembar "${nama}" berisi struktur XML yang tidak aman ditambal`);
        ganti.set(part, enc.encode(baru));
        selBerubah += banding.perubahan.length;
        for (const p of banding.perubahan) disunting.add(`${id}:${p.baris}:${p.kolom}`);
        if (banding.perubahan.some((p) => p.rumusBerubah)) rumusBerubah = true;
    }

    if (selBerubah === 0) {
        // Tidak ada perubahan sel: berkas asli apa adanya.
        return { status: 'ok', bytes: asli, selBerubah: 0, bagianBerubah: [], peringatan: peringatanFormat(awal, kini, disunting) };
    }

    ganti.set('xl/workbook.xml', enc.encode(setHitungUlang(workbookXml)));
    if (rumusBerubah && cari('xl/calcChain.xml')) {
        hapus.add('xl/calcChain.xml');
        const rels = relsXml.replace(/<Relationship\b[^>]*?calcChain[^>]*?\/>/g, '');
        ganti.set('xl/_rels/workbook.xml.rels', enc.encode(rels));
        const tipe = await teks('[Content_Types].xml');
        if (tipe !== null) {
            ganti.set('[Content_Types].xml', enc.encode(tipe.replace(/<Override\b[^>]*?PartName="\/xl\/calcChain\.xml"[^>]*?\/>/g, '')));
        }
    }

    const bytes = await tulisZip(zip, { ganti, hapus });
    return {
        status: 'ok',
        bytes,
        selBerubah,
        bagianBerubah: [...ganti.keys(), ...hapus],
        peringatan: [...peringatanFormat(awal, kini, disunting), ...peringatanIsi(konteks)],
    };
}
