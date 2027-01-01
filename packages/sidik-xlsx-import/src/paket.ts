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

import { bacaDaftarZip, bacaEntriTeks } from './zip';

export interface NamaTerdefinisi {
    nama: string;
    rujukan: string;
  /** Nama sheet bila nama ini lokal untuk satu sheet; undefined = global. */
    sheetLokal?: string;
    tersembunyi: boolean;
}

/** Nilai satu sel di cache tautan luar, persis seperti tersimpan di berkas (tipe dari atribut t). */
export type NilaiCache =
    | { jenis: 'angka'; nilai: number }
    | { jenis: 'teks'; nilai: string }
    | { jenis: 'boolean'; nilai: boolean }
    | { jenis: 'galat'; nilai: string }
    | { jenis: 'tanggal'; nilai: string };

export interface SelCache {
    /** 0-based. */
    baris: number;
    kolom: number;
    nilai: NilaiCache;
}

export interface LembarCache {
    nama: string;
    sel: SelCache[];
}

export interface TautanLuar {
    /** Nomor 1-based = angka N di rujukan `[N]Lembar!A1` (urutan di <externalReferences> workbook.xml). */
    nomor: number;
    /** Hanya lembar luar yang punya sel ber-nilai di cache. */
    lembar: LembarCache[];
    /** Sel cache yang tidak bisa dibaca (tipe s/inlineStr, angka rusak, dst). */
    selDilewati: number;
}

export interface InfoPaket {
    entri: string[];
    temaXml: string | null;
    gayaXml: string | null;
    namaSheet: string[];
    nama: NamaTerdefinisi[];
    tautanLuar: TautanLuar[];
}

export const unescapeXml = (s: string) =>
    s
        .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');

export function atribut(teks: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const m of teks.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
    return out;
}

export function bacaNamaSheet(workbookXml: string): string[] {
    const blok = /<sheets>([\s\S]*?)<\/sheets>/.exec(workbookXml)?.[1] ?? '';
    return [...blok.matchAll(/<sheet\b([^>]*?)\/?>/g)].map((m) => atribut(m[1]).name ?? '');
}

export function bacaNamaTerdefinisi(workbookXml: string, namaSheet: string[]): NamaTerdefinisi[] {
    const out: NamaTerdefinisi[] = [];
    for (const m of workbookXml.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) {
        const a = atribut(m[1]);
        if (!a.name) continue;
        const idx = a.localSheetId === undefined ? undefined : Number(a.localSheetId);
        out.push({
            nama: a.name,
            rujukan: unescapeXml(m[2]).trim(),
            sheetLokal: idx === undefined ? undefined : namaSheet[idx],
            tersembunyi: a.hidden === '1' || a.hidden === 'true',
        });
    }
    return out;
}

/** Huruf kolom ("A", "AB") -> indeks 0-based (salinan kecil dari konversi.ts supaya tidak ada impor melingkar). */
function indeksKolom(huruf: string): number {
    let n = 0;
    for (const ch of huruf.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

/**
 * Lokasi berkas externalLink menurut urutan <externalReferences> di workbook.xml. Elemen ke-i (0-based) = rujukan `[i+1]`.
 * String kosong bila relationship-nya tidak ketemu (jangan menebak berkas dari nomornya).
 */
export function bacaUrutanTautanLuar(workbookXml: string, relsXml: string | null): string[] {
    const blok = /<externalReferences>([\s\S]*?)<\/externalReferences>/.exec(workbookXml)?.[1];
    if (!blok) return [];
    const target = new Map<string, string>();
    for (const m of (relsXml ?? '').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
        const a = atribut(m[1]);
        if (a.Id && a.Target) target.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : `xl/${a.Target}`);
    }
    return [...blok.matchAll(/<externalReference\b([^>]*?)\/?>/g)].map((m) => target.get(atribut(m[1])['r:id'] ?? '') ?? '');
}

/**
 * Cache nilai di satu berkas externalLink: <sheetNames> memberi nama, <sheetData sheetId=i> memberi sel lembar ke-i (0-based).
 * Nilai dibaca apa adanya menurut atribut t; sel tanpa <v> (kosong) tidak dicatat.
 */
export function bacaTautanLuarXml(xml: string, nomor: number): TautanLuar {
    const blokNama = /<sheetNames>([\s\S]*?)<\/sheetNames>/.exec(xml)?.[1] ?? '';
    const namaLembar = [...blokNama.matchAll(/<sheetName\b([^>]*?)\/?>/g)].map((m) => atribut(m[1]).val ?? '');
    const lembar: LembarCache[] = [];
    let selDilewati = 0;
    for (const d of xml.matchAll(/<sheetData\b([^>]*?)(?:\/>|>([\s\S]*?)<\/sheetData>)/g)) {
        const nama = namaLembar[Number(atribut(d[1]).sheetId)];
        if (nama === undefined || !d[2]) continue;
        const sel: SelCache[] = [];
        for (const c of d[2].matchAll(/<cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/cell>)/g)) {
            const a = atribut(c[1]);
            const alamat = /^([A-Za-z]+)(\d+)$/.exec(a.r ?? '');
            const v = c[2] === undefined ? null : /<v\b[^>]*?(?:\/>|>([\s\S]*?)<\/v>)/.exec(c[2]);
            if (!alamat || !v || v[1] === undefined || v[1] === '') continue; // sel kosong
            const tipe = a.t ?? 'n';
            let nilai: NilaiCache | null = null;
            if (tipe === 'str') nilai = { jenis: 'teks', nilai: unescapeXml(v[1]) };
            else if (tipe === 'e') nilai = { jenis: 'galat', nilai: unescapeXml(v[1]) };
            else if (tipe === 'b') nilai = { jenis: 'boolean', nilai: v[1].trim() === '1' || v[1].trim().toLowerCase() === 'true' };
            else if (tipe === 'd') nilai = { jenis: 'tanggal', nilai: unescapeXml(v[1]) };
            else if (tipe === 'n' && v[1].trim() !== '' && Number.isFinite(Number(v[1]))) nilai = { jenis: 'angka', nilai: Number(v[1]) };
            if (nilai) sel.push({ baris: Number(alamat[2]) - 1, kolom: indeksKolom(alamat[1]), nilai });
            else selDilewati++;
        }
        if (sel.length > 0) lembar.push({ nama, sel });
    }
    return { nomor, lembar, selDilewati };
}

/** Font bawaan buku kerja = <font> pertama di styles.xml (bukan tebakan: itu yang dipakai Excel untuk sel tanpa gaya). */
export function bacaFontBawaan(gayaXml: string | null): { nama: string; ukuran: number } | null {
    if (!gayaXml) return null;
    const blok = /<fonts\b[^>]*>\s*<font\b[^>]*>([\s\S]*?)<\/font>/.exec(gayaXml)?.[1];
    if (!blok) return null;
    const nama = /<name\s+val="([^"]*)"/.exec(blok)?.[1];
    const ukuran = /<sz\s+val="([\d.]+)"/.exec(blok)?.[1];
    if (!nama || !ukuran) return null;
    return { nama: unescapeXml(nama), ukuran: Number(ukuran) };
}

/** null bila bytes bukan ZIP yang bisa dibaca (mis. ZIP64). Pemanggil lalu jalan tanpa info paket. */
export async function bacaInfoPaket(bytes: Uint8Array): Promise<InfoPaket | null> {
    const daftar = bacaDaftarZip(bytes);
    if (!daftar) return null;
    const baca = async (nama: string) => {
        try {
            return await bacaEntriTeks(bytes, daftar, nama);
        } catch {
            return null;
        }
    };
    const [temaXml, gayaXml, workbookXml, relsXml] = await Promise.all([
        baca('xl/theme/theme1.xml'),
        baca('xl/styles.xml'),
        baca('xl/workbook.xml'),
        baca('xl/_rels/workbook.xml.rels'),
    ]);
    const namaSheet = workbookXml ? bacaNamaSheet(workbookXml) : [];
    const berkasTautan = workbookXml ? bacaUrutanTautanLuar(workbookXml, relsXml) : [];
    const tautanLuar = await Promise.all(
        berkasTautan.map(async (berkas, i): Promise<TautanLuar> => {
            const xml = berkas ? await baca(berkas) : null;
            return xml ? bacaTautanLuarXml(xml, i + 1) : { nomor: i + 1, lembar: [], selDilewati: 0 };
        })
    );
    return {
        entri: daftar.map((e) => e.nama),
        temaXml,
        gayaXml,
        namaSheet,
        nama: workbookXml ? bacaNamaTerdefinisi(workbookXml, namaSheet) : [],
        tautanLuar,
    };
}
