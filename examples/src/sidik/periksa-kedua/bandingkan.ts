/**
 * Pemeriksa kedua angka: adu nilai cache Excel (yang tersimpan di berkas) dengan hasil hitung ulang Univer per sel rumus.
 * Aturan: angka toleransi relatif 1e-9, teks persis, galat Excel (#N/A, #VALUE!, ...) harus sama jenisnya.
 */

import type { ICellData, IWorkbookData } from '@univerjs/core';
import { CellValueType, FormulaType } from '@univerjs/core';
import type { NilaiUniver } from './hitung';
import { barisSel, hitungUlangUniver, infoFungsi, urai } from './hitung';

export const TOLERANSI_RELATIF = 1e-9;

const POLA_GALAT = /^#(?:N\/A|VALUE!|REF!|DIV\/0!|NUM!|NAME\?|NULL!|SPILL!|CALC!|GETTING_DATA|UNKNOWN!|CONNECT!|BLOCKED!|FIELD!|BUSY!|EXTERNAL!)$/;

export type Normal =
    | { k: 'angka'; v: number }
    | { k: 'teks'; v: string }
    | { k: 'logika'; v: boolean }
    | { k: 'galat'; v: string }
    | { k: 'kosong' };

export function normalExcel(sel: Pick<ICellData, 'v' | 't'>): Normal | null {
    const { v, t } = sel;
    if (v === undefined || v === null) return null; // tidak ada cache
    if (t === CellValueType.BOOLEAN) return { k: 'logika', v: v === true || Number(v) !== 0 };
    if (typeof v === 'number') return Number.isNaN(v) ? null : { k: 'angka', v }; // NaN = cache tak terbaca importer: tak bisa diadu
    if (typeof v === 'boolean') return { k: 'logika', v };
    if (v === '') return { k: 'kosong' };
    if (POLA_GALAT.test(v)) return { k: 'galat', v };
    return { k: 'teks', v };
}

export function normalUniver(sel: NilaiUniver | undefined): Normal {
    if (!sel || sel.v === undefined || sel.v === null) return { k: 'kosong' };
    const { v, t } = sel;
    if (t === CellValueType.BOOLEAN) return { k: 'logika', v: v === true || Number(v) !== 0 };
    if (typeof v === 'boolean') return { k: 'logika', v };
    if (typeof v === 'number') return { k: 'angka', v };
    if (v === '') return { k: 'kosong' };
    if (POLA_GALAT.test(v)) return { k: 'galat', v };
    if (t === CellValueType.NUMBER && !Number.isNaN(Number(v))) return { k: 'angka', v: Number(v) };
    return { k: 'teks', v };
}

export function sama(a: Normal, b: Normal, toleransi = TOLERANSI_RELATIF): boolean {
    if (a.k !== b.k) return false;
    if (a.k === 'kosong') return true;
    const bv = (b as { v: unknown }).v;
    if (a.k === 'angka') {
        const x = a.v;
        const y = bv as number;
        if (x === y) return true;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        return Math.abs(x - y) <= toleransi * Math.max(Math.abs(x), Math.abs(y));
    }
    return a.v === bv;
}

export function tulisNormal(n: Normal | null): string {
    if (n === null) return '(tanpa cache)';
    if (n.k === 'kosong') return '(kosong)';
    if (n.k === 'teks') return JSON.stringify(n.v);
    return String(n.v);
}

export function alamat(baris: number, kolom: number): string {
    let k = kolom + 1;
    let huruf = '';
    while (k > 0) {
        const sisa = (k - 1) % 26;
        huruf = String.fromCharCode(65 + sisa) + huruf;
        k = Math.floor((k - 1) / 26);
    }
    return `${huruf}${baris + 1}`;
}

/** Nama fungsi yang dipanggil pada rumus (huruf besar), literal teks diabaikan. */
export function namaFungsiDalamRumus(rumus: string): string[] {
    const tanpaTeks = rumus.replace(/"(?:[^"]|"")*"/g, '""').replace(/'(?:[^']|'')+'!/g, '');
    const hasil = new Set<string>();
    for (const m of tanpaTeks.matchAll(/(?<![\w.$])([A-Z_][\w.]*)\s*\(/gi)) hasil.add(m[1].toUpperCase().replace(/^(?:_XLFN\.)(?:_XLWS\.)?/, ''));
    return [...hasil];
}

const POLA_AKAR_VOLATIL = /^=\s*(?:NOW|TODAY|RAND)\(\s*\)\s*$/i;

function adaVolatil(rumus: string): boolean {
    return namaFungsiDalamRumus(rumus).some((n) => n === 'NOW' || n === 'TODAY' || n === 'RAND' || n === 'RANDBETWEEN' || n === 'RANDARRAY');
}

/**
 * Akar volatil (`=NOW()`, `=TODAY()`, `=RAND()`) tidak punya jawaban "benar" untuk diadu. Nilai cache Excel-nya disuntikkan sebagai
 * konstanta sehingga sel turunannya (mis. `=AD19-$AD$17`) tetap bisa diadu secara adil.
 */
export function suntikAkarVolatil(data: IWorkbookData): IWorkbookData {
    const salinan = structuredClone(data) as IWorkbookData;
    for (const sheet of Object.values(salinan.sheets)) {
        for (const [, baris] of barisSel(sheet.cellData)) {
            for (const [k, sel] of Object.entries(baris)) {
                if (sel && typeof sel.f === 'string' && POLA_AKAR_VOLATIL.test(sel.f) && sel.v !== undefined && sel.v !== null) {
                    baris[k] = { v: sel.v, t: sel.t, s: sel.s };
                }
            }
        }
    }
    return salinan;
}

export interface SelisihSel {
    lembar: string;
    sel: string;
    rumus: string;
    excel: string;
    univer: string;
    /** selisih relatif untuk angka; null bila jenisnya beda */
    selisihRelatif: number | null;
}

export interface LaporanLembar {
    lembar: string;
    sel_rumus: number;
    SAMA: number;
    BEDA: number;
    TIDAK_DIDUKUNG: number;
    /** rumus yang hasilnya berubah tiap dihitung (NOW, TODAY, RAND, RANDBETWEEN): tidak bisa diadu; akar `=NOW()` disuntikkan sebagai konstanta dari cache Excel */
    VOLATIL: number;
    /** sel rumus yang di berkas tidak punya nilai cache: tidak bisa diadu */
    TANPA_CACHE: number;
    /** fungsi tidak didukung -> jumlah sel rumus yang memakainya */
    fungsi_tidak_didukung: Record<string, number>;
}

export interface LaporanBuku {
    berkas: string;
    status: 'ok' | 'dilewati' | 'galat';
    alasan?: string;
    durasi_ms?: number;
    lembar: LaporanLembar[];
    total: Omit<LaporanLembar, 'lembar'>;
    selisih: SelisihSel[];
    /** contoh sel rumus tanpa cache (maks 20), untuk diperiksa manual */
    contoh_tanpa_cache: Array<{ lembar: string; sel: string; rumus: string }>;
    /** jumlah selisih sebenarnya (daftar `selisih` dipotong pada `maksSelisih`) */
    selisih_total: number;
}

export interface OpsiPeriksa {
    berkas?: string;
    toleransi?: number;
    maksSelisih?: number;
}

function totalKosong(): LaporanBuku['total'] {
    return { sel_rumus: 0, SAMA: 0, BEDA: 0, TIDAK_DIDUKUNG: 0, VOLATIL: 0, TANPA_CACHE: 0, fungsi_tidak_didukung: {} };
}

interface SelPeriksa {
    idLembar: string;
    nama: string;
    baris: number;
    kolom: number;
    rumus: string;
    excel: Normal | null;
}

function kumpulkanSelRumus(data: IWorkbookData): SelPeriksa[] {
    const hasil: SelPeriksa[] = [];
    for (const idLembar of data.sheetOrder?.length ? data.sheetOrder : Object.keys(data.sheets)) {
        const sheet = data.sheets[idLembar];
        if (!sheet) continue;
        const cellData = sheet.cellData ?? {};
        const nama = sheet.name ?? idLembar;
        for (const [bk, barisData] of barisSel(cellData)) {
            for (const [kk, sel] of Object.entries(barisData)) {
                if (!sel || typeof sel.f !== 'string' || sel.f.length === 0) continue;
                const baris = Number(bk);
                const kolom = Number(kk);
                hasil.push({ idLembar, nama, baris, kolom, rumus: sel.f, excel: normalExcel(sel) });
                if (sel.ft === FormulaType.ARRAY && sel.ref) {
                    const r = urai(sel.ref);
                    if (!r) continue;
                    for (let b = r.b1; b <= r.b2; b++) {
                        for (let k = r.k1; k <= r.k2; k++) {
                            if (b === baris && k === kolom) continue;
                            const lain = cellData[b]?.[k];
                            if (lain?.f) continue;
                            hasil.push({ idLembar, nama, baris: b, kolom: k, rumus: `${sel.f} {tumpahan ${alamat(baris, kolom)}}`, excel: lain ? normalExcel(lain) : { k: 'kosong' } });
                        }
                    }
                }
            }
        }
    }
    return hasil;
}

/** Hitung ulang dengan Univer lalu adu dengan cache Excel. Tidak membulatkan apa pun. */
export async function periksaKedua(data: IWorkbookData, opsi: OpsiPeriksa = {}): Promise<LaporanBuku> {
    const mulai = Date.now();
    const toleransi = opsi.toleransi ?? TOLERANSI_RELATIF;
    const maksSelisih = opsi.maksSelisih ?? 500;
    const sel = kumpulkanSelRumus(data);
    const univer = await hitungUlangUniver(suntikAkarVolatil(data));
    const didukung = infoFungsi().didukung;

    const perLembar = new Map<string, LaporanLembar>();
    const total = totalKosong();
    const selisih: SelisihSel[] = [];
    const contohTanpaCache: LaporanBuku['contoh_tanpa_cache'] = [];
    let selisihTotal = 0;

    for (const s of sel) {
        let l = perLembar.get(s.idLembar);
        if (!l) {
            l = { lembar: s.nama, sel_rumus: 0, SAMA: 0, BEDA: 0, TIDAK_DIDUKUNG: 0, VOLATIL: 0, TANPA_CACHE: 0, fungsi_tidak_didukung: {} };
            perLembar.set(s.idLembar, l);
        }
        l.sel_rumus++;
        total.sel_rumus++;
        if (adaVolatil(s.rumus)) {
            l.VOLATIL++;
            total.VOLATIL++;
            continue;
        }
        const tidak = namaFungsiDalamRumus(s.rumus).filter((n) => !didukung.has(n));
        if (tidak.length > 0) {
            l.TIDAK_DIDUKUNG++;
            total.TIDAK_DIDUKUNG++;
            for (const n of tidak) {
                l.fungsi_tidak_didukung[n] = (l.fungsi_tidak_didukung[n] ?? 0) + 1;
                total.fungsi_tidak_didukung[n] = (total.fungsi_tidak_didukung[n] ?? 0) + 1;
            }
            continue;
        }
        const u = normalUniver(univer.ambil(s.idLembar, s.baris, s.kolom));
        // Excel menyimpan hasil teks kosong ("") tanpa nilai cache; Univer juga kosong = sama. Selain itu tanpa cache = tak bisa diadu.
        if (s.excel === null && u.k !== 'kosong') {
            l.TANPA_CACHE++;
            total.TANPA_CACHE++;
            if (contohTanpaCache.length < 20) contohTanpaCache.push({ lembar: s.nama, sel: alamat(s.baris, s.kolom), rumus: s.rumus });
            continue;
        }
        const excel: Normal = s.excel ?? { k: 'kosong' };
        if (sama(excel, u, toleransi)) {
            l.SAMA++;
            total.SAMA++;
            continue;
        }
        l.BEDA++;
        total.BEDA++;
        selisihTotal++;
        if (selisih.length < maksSelisih) {
            const rel = excel.k === 'angka' && u.k === 'angka' ? Math.abs(excel.v - u.v) / Math.max(Math.abs(excel.v), Math.abs(u.v)) : null;
            selisih.push({ lembar: s.nama, sel: alamat(s.baris, s.kolom), rumus: s.rumus, excel: tulisNormal(excel), univer: tulisNormal(u), selisihRelatif: rel });
        }
    }

    return {
        berkas: opsi.berkas ?? data.name ?? '',
        status: 'ok',
        durasi_ms: Date.now() - mulai,
        lembar: [...perLembar.values()],
        total,
        selisih,
        contoh_tanpa_cache: contohTanpaCache,
        selisih_total: selisihTotal,
    };
}
