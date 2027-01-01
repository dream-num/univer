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
 * Fidelity check against real workbooks.
 *
 * The samples are NOT part of the repository. Point the environment variable
 * STUDIO_UJI_XLSX at one or more files (separated by ";") to run this suite.
 * Without the variable every test here is skipped. Samples are only referred to
 * as sample A, B, C in output so no workbook name ends up in logs or reports.
 *
 * The expected numbers come from the raw OOXML (ZIP + regular expressions) and
 * not from ExcelJS or from the converter, so the two sides are independent.
 */

import type { ICellData, IWorkbookData } from '@univerjs/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deteksiBerkas, imporBytes } from '../index';
import { bacaDaftarZip, bacaEntriTeks } from '../zip';

const DAFTAR = (process.env.STUDIO_UJI_XLSX ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

const LABEL = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const TOLERANSI = 1e-7;
const PX_PER_CHAR = 7;
const PX_PER_POINT = 96 / 72;

function dekodeXml(teks: string): string {
    // XML parsers turn literal CRLF and CR into LF before entities are resolved.
    return teks
        .replace(/\r\n?/g, '\n')
        .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, '\'')
        .replace(/&amp;/g, '&');
}

function atribut(tag: string, nama: string): string | undefined {
    const m = new RegExp(`(?:^|\\s)${nama}="([^"]*)"`).exec(tag);
    return m ? dekodeXml(m[1]) : undefined;
}

function kolomKeIndeks(huruf: string): number {
    let n = 0;
    for (const ch of huruf) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}

function bacaAlamat(alamat: string): { baris: number; kolom: number } {
    const m = /^([A-Z]+)(\d+)$/.exec(alamat);
    if (!m) throw new Error(`bad cell address ${alamat}`);
    return { baris: Number(m[2]) - 1, kolom: kolomKeIndeks(m[1]) };
}

/** Plain text of one shared-string item: every <t> except the phonetic <rPh> runs. */
function teksSi(si: string): string {
    const tanpaFonetik = si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    let out = '';
    for (const m of tanpaFonetik.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) out += dekodeXml(m[1] ?? '');
    return out;
}

function bacaStringBersama(xml: string | null): string[] {
    if (!xml) return [];
    return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map((m) => teksSi(m[1] ?? ''));
}

interface SelMentah {
    alamat: string;
    tipe: string | undefined;
    rumus: boolean;
    nilai: string | undefined;
    teksInline: string | undefined;
}

interface LembarMentah {
    nama: string;
    sel: SelMentah[];
    merge: number;
    lebarKolom: Map<number, number>;
    tinggiBaris: Map<number, number>;
}

function bacaLembar(xml: string, nama: string): LembarMentah {
    const sel: SelMentah[] = [];
    for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = m[1];
        const isi = m[2] ?? '';
        const alamat = atribut(tag, 'r');
        if (!alamat) continue;
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(isi);
        const inline = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(isi);
        sel.push({
            alamat,
            tipe: atribut(tag, 't'),
            rumus: /<f\b/.test(isi),
            nilai: v ? dekodeXml(v[1]) : undefined,
            teksInline: inline ? teksSi(inline[1]) : undefined,
        });
    }

    const lebarKolom = new Map<number, number>();
    for (const m of xml.matchAll(/<col\b([^>]*?)\/?>/g)) {
        const min = Number(atribut(m[1], 'min'));
        const max = Math.min(Number(atribut(m[1], 'max')), 16384);
        const lebar = Number(atribut(m[1], 'width'));
        if (!Number.isFinite(lebar) || lebar <= 0) continue;
        for (let k = min; k <= max; k++) lebarKolom.set(k - 1, Math.round(lebar * PX_PER_CHAR));
    }

    const tinggiBaris = new Map<number, number>();
    for (const m of xml.matchAll(/<row\b([^>]*?)>/g)) {
        const r = Number(atribut(m[1], 'r'));
        const ht = Number(atribut(m[1], 'ht'));
        if (Number.isFinite(r) && Number.isFinite(ht) && ht > 0) tinggiBaris.set(r - 1, Math.round(ht * PX_PER_POINT));
    }

    return { nama, sel, merge: (xml.match(/<mergeCell\b/g) ?? []).length, lebarKolom, tinggiBaris };
}

async function bacaMentah(bytes: Uint8Array): Promise<LembarMentah[] & { stringBersama: string[] }> {
    const daftar = bacaDaftarZip(bytes);
    if (!daftar) throw new Error('zip directory unreadable');
    const wb = await bacaEntriTeks(bytes, daftar, 'xl/workbook.xml');
    const rels = await bacaEntriTeks(bytes, daftar, 'xl/_rels/workbook.xml.rels');
    if (!wb || !rels) throw new Error('workbook parts missing');

    const target = new Map<string, string>();
    for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
        const id = atribut(m[1], 'Id');
        const tujuan = atribut(m[1], 'Target');
        if (id && tujuan) target.set(id, tujuan.startsWith('/') ? tujuan.slice(1) : `xl/${tujuan}`);
    }

    const stringBersama = bacaStringBersama(await bacaEntriTeks(bytes, daftar, 'xl/sharedStrings.xml'));
    const hasil: LembarMentah[] = [];
    for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
        const nama = atribut(m[1], 'name') ?? '';
        const rid = /\br:id="([^"]*)"/.exec(m[1])?.[1];
        const lokasi = rid ? target.get(rid) : undefined;
        if (!lokasi) throw new Error(`sheet ${nama}: relationship not found`);
        const xml = await bacaEntriTeks(bytes, daftar, lokasi);
        if (xml === null) throw new Error(`sheet ${nama}: part ${lokasi} missing`);
        hasil.push(bacaLembar(xml, nama));
    }
    return Object.assign(hasil, { stringBersama });
}

interface Selisih {
    nama: number;
    merge: number;
    jumlahSel: number;
    jumlahRumus: number;
    angka: number;
    teks: number;
    lebar: number;
    tinggi: number;
}

interface Laporan {
    lembar: number;
    selTerisiMentah: number;
    selTerisiHasil: number;
    rumusMentah: number;
    rumusHasil: number;
    mergeMentah: number;
    mergeHasil: number;
    angkaDiperiksa: number;
    teksDiperiksa: number;
    lebarDiperiksa: number;
    tinggiDiperiksa: number;
    selisih: Selisih;
    contoh: string[];
}

function bandingkan(mentah: LembarMentah[] & { stringBersama: string[] }, data: IWorkbookData): Laporan {
    const lap: Laporan = {
        lembar: mentah.length,
        selTerisiMentah: 0,
        selTerisiHasil: 0,
        rumusMentah: 0,
        rumusHasil: 0,
        mergeMentah: 0,
        mergeHasil: 0,
        angkaDiperiksa: 0,
        teksDiperiksa: 0,
        lebarDiperiksa: 0,
        tinggiDiperiksa: 0,
        selisih: { nama: 0, merge: 0, jumlahSel: 0, jumlahRumus: 0, angka: 0, teks: 0, lebar: 0, tinggi: 0 },
        contoh: [],
    };
    const catat = (jenis: keyof Selisih, pesan: string) => {
        lap.selisih[jenis]++;
        if (lap.contoh.length < 12) lap.contoh.push(`${jenis}: ${pesan}`);
    };

    const urutan = data.sheetOrder;
    if (urutan.length !== mentah.length) catat('nama', `sheet count ${urutan.length} vs ${mentah.length}`);

    mentah.forEach((raw, i) => {
        const sheet = data.sheets[urutan[i]];
        if (!sheet) {
            catat('nama', `sheet #${i} missing`);
            return;
        }
        if (sheet.name !== raw.nama) catat('nama', `sheet #${i} name differs`);

        const cellData = sheet.cellData ?? {};
        const ambil = (alamat: string) => {
            const { baris, kolom } = bacaAlamat(alamat);
            return cellData[baris]?.[kolom];
        };

        // Cells that carry content in the XML: a value, an inline string or a formula.
        const berisi = raw.sel.filter((s) => s.rumus || (s.nilai !== undefined && s.nilai !== '') || (s.teksInline ?? '') !== '');
        lap.selTerisiMentah += berisi.length;
        lap.rumusMentah += raw.sel.filter((s) => s.rumus).length;

        let selHasil = 0;
        let rumusHasil = 0;
        for (const baris of Object.values(cellData) as Array<Record<number, ICellData>>) {
            for (const sel of Object.values(baris)) {
                if (sel.f || (sel.v !== undefined && sel.v !== null && sel.v !== '')) selHasil++;
                if (sel.f) rumusHasil++;
            }
        }
        lap.selTerisiHasil += selHasil;
        lap.rumusHasil += rumusHasil;

        for (const s of berisi) {
            const hasil = ambil(s.alamat);
            if (!hasil) {
                catat('jumlahSel', `${raw.nama}!${s.alamat} missing in result`);
                continue;
            }
            if (s.rumus && !hasil.f) catat('jumlahRumus', `${raw.nama}!${s.alamat} lost its formula`);
            if (!s.rumus && hasil.f) catat('jumlahRumus', `${raw.nama}!${s.alamat} gained a formula`);
            if (s.nilai === undefined && s.teksInline === undefined) continue;

            const tipe = s.tipe ?? 'n';
            if (tipe === 'n') {
                const diharap = Number(s.nilai);
                lap.angkaDiperiksa++;
                const sama = typeof hasil.v === 'number'
                    && Math.abs(hasil.v - diharap) <= TOLERANSI * Math.max(1, Math.abs(diharap));
                if (!sama) catat('angka', `${raw.nama}!${s.alamat} expected ${diharap}, got ${String(hasil.v)}`);
            } else if (tipe === 'b') {
                lap.angkaDiperiksa++;
                if (Number(hasil.v) !== Number(s.nilai)) catat('angka', `${raw.nama}!${s.alamat} boolean differs`);
            } else {
                const diharap = tipe === 's'
                    ? mentah.stringBersama[Number(s.nilai)]
                    : tipe === 'inlineStr' ? s.teksInline : s.nilai;
                if (diharap === undefined || diharap === '') continue;
                lap.teksDiperiksa++;
                if (String(hasil.v) !== diharap) catat('teks', `${raw.nama}!${s.alamat} text differs (len ${diharap.length} vs ${String(hasil.v).length})`);
            }
        }

        lap.mergeMentah += raw.merge;
        lap.mergeHasil += sheet.mergeData?.length ?? 0;
        if ((sheet.mergeData?.length ?? 0) !== raw.merge) catat('merge', `${raw.nama}: ${sheet.mergeData?.length ?? 0} vs ${raw.merge}`);

        for (const [kolom, px] of raw.lebarKolom) {
            lap.lebarDiperiksa++;
            if (sheet.columnData?.[kolom]?.w !== px) catat('lebar', `${raw.nama} col ${kolom}: expected ${px}, got ${String(sheet.columnData?.[kolom]?.w)}`);
        }
        for (const [baris, px] of raw.tinggiBaris) {
            lap.tinggiDiperiksa++;
            if (sheet.rowData?.[baris]?.h !== px) catat('tinggi', `${raw.nama} row ${baris}: expected ${px}, got ${String(sheet.rowData?.[baris]?.h)}`);
        }
    });

    if (lap.selTerisiMentah !== lap.selTerisiHasil) catat('jumlahSel', `non-empty cells ${lap.selTerisiHasil} vs ${lap.selTerisiMentah}`);
    if (lap.rumusMentah !== lap.rumusHasil) catat('jumlahRumus', `formula cells ${lap.rumusHasil} vs ${lap.rumusMentah}`);
    return lap;
}

describe.skipIf(DAFTAR.length === 0)('fidelity against real workbooks (STUDIO_UJI_XLSX)', () => {
    DAFTAR.forEach((jalur, i) => {
        const label = `sample ${LABEL[i] ?? i + 1}`;

        it(`${label}: structure, values, formulas and sizes match the raw XML`, { timeout: 180_000 }, async () => {
            const bytes = new Uint8Array(readFileSync(jalur));
            const jenis = deteksiBerkas(bytes);

            if (jenis !== 'xlsx') {
                // Encrypted or legacy file: it must be refused, never converted.
                const hasil = await imporBytes({ nama: `${label}.xlsx`, bytes });
                expect(hasil.status).toBe('ditolak');
                console.warn(`[fidelity] ${label}: not opened (kind ${jenis})`);
                return;
            }

            const hasil = await imporBytes({ nama: `${label}.xlsx`, bytes });
            expect(hasil.status).toBe('ok');
            if (hasil.status !== 'ok') return;

            const lap = bandingkan(await bacaMentah(bytes), hasil.data);
            console.warn(`[fidelity] ${label}: ${JSON.stringify({
                lembar: lap.lembar,
                selTerisi: [lap.selTerisiMentah, lap.selTerisiHasil],
                rumus: [lap.rumusMentah, lap.rumusHasil],
                merge: [lap.mergeMentah, lap.mergeHasil],
                diperiksa: { angka: lap.angkaDiperiksa, teks: lap.teksDiperiksa, lebar: lap.lebarDiperiksa, tinggi: lap.tinggiDiperiksa },
                selisih: lap.selisih,
                mode: hasil.modeHitung,
                tidakTerbawa: hasil.ringkasan.tidakTerbawa.map((f) => `${f.kode}:${f.jumlah}`),
            })}`);
            if (lap.contoh.length > 0) console.warn(`[fidelity] ${label} examples:\n${lap.contoh.join('\n')}`);

            expect(lap.selisih).toEqual({ nama: 0, merge: 0, jumlahSel: 0, jumlahRumus: 0, angka: 0, teks: 0, lebar: 0, tinggi: 0 });
        });
    });
});
