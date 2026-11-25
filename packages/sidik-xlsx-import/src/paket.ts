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

export interface InfoPaket {
    entri: string[];
    temaXml: string | null;
    gayaXml: string | null;
    namaSheet: string[];
    nama: NamaTerdefinisi[];
}

const unescapeXml = (s: string) =>
    s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function atribut(teks: string): Record<string, string> {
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
    const [temaXml, gayaXml, workbookXml] = await Promise.all([baca('xl/theme/theme1.xml'), baca('xl/styles.xml'), baca('xl/workbook.xml')]);
    const namaSheet = workbookXml ? bacaNamaSheet(workbookXml) : [];
    return {
        entri: daftar.map((e) => e.nama),
        temaXml,
        gayaXml,
        namaSheet,
        nama: workbookXml ? bacaNamaTerdefinisi(workbookXml, namaSheet) : [],
    };
}
