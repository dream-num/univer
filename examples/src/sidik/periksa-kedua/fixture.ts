/**
 * Fase 2: adu Univer dengan fixture paritas API (`tests/Fixtures/paritas/*.json`).
 *
 * Fixture memuat nilai cache workbook master per sel (`{ sel: "LEMBAR!A1", nilai }`). Tes paritas PHP sudah menjamin
 * PHP = fixture; di sini Univer menghitung ulang workbook dari sel masukannya lalu dibandingkan dengan nilai fixture yang sama,
 * sehingga Excel = Univer = PHP tertutup (segitiga).
 */

import type { IWorkbookData } from '@univerjs/core';
import type { Normal } from './bandingkan';
import type { NilaiUniver } from './hitung';
import { alamat, normalExcel, normalUniver, sama, suntikAkarVolatil, TOLERANSI_RELATIF, tulisNormal } from './bandingkan';
import { hitungUlangUniver } from './hitung';

export interface SelFixture {
    /** jalur di dalam JSON, untuk menelusuri asal angka */
    jalur: string;
    lembar: string;
    sel: string;
    baris: number;
    kolom: number;
    nilai: string | number | boolean | null;
    teks?: string;
    rumus?: boolean;
}

const POLA_SEL = /^(.+)!\$?([A-Z]{1,3})\$?(\d+)$/;

function kolomKeIndeks(h: string): number {
    return [...h].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

/** Semua daun `{ sel: "LEMBAR!A1", nilai, teks? }` pada fixture. Rentang ("LEMBAR!A1:B2") dilewati dan dihitung terpisah. */
export function kumpulkanSelFixture(json: unknown): { sel: SelFixture[]; rentangDilewati: number } {
    const sel: SelFixture[] = [];
    let rentangDilewati = 0;
    const jelajah = (o: unknown, jalur: string): void => {
        if (Array.isArray(o)) {
            o.forEach((x, i) => jelajah(x, `${jalur}[${i}]`));
            return;
        }
        if (o === null || typeof o !== 'object') return;
        const rec = o as Record<string, unknown>;
        if (typeof rec.sel === 'string') {
            const m = POLA_SEL.exec(rec.sel.replace(/^'(.*)'(?=!)/, '$1'));
            if (m && 'nilai' in rec) {
                sel.push({
                    jalur,
                    lembar: m[1].replace(/''/g, '\''),
                    sel: `${m[2]}${m[3]}`,
                    baris: Number(m[3]) - 1,
                    kolom: kolomKeIndeks(m[2]),
                    nilai: rec.nilai as SelFixture['nilai'],
                    teks: typeof rec.teks === 'string' ? rec.teks : undefined,
                    rumus: rec.rumus === true,
                });
            } else {
                rentangDilewati++;
            }
        }
        for (const [k, v] of Object.entries(rec)) jelajah(v, `${jalur}.${k}`);
    };
    jelajah(json, '');
    return { sel, rentangDilewati };
}

/** Semua sha256 sumber workbook yang tercatat di fixture. */
export function sha256Fixture(json: unknown): string[] {
    return [...new Set([...JSON.stringify(json).matchAll(/"sha256":\s*"([0-9a-f]{64})"/g)].map((m) => m[1]))];
}

export interface SelisihFixture {
    jalur: string;
    sel: string;
    fixture: string;
    univer: string;
}

export interface LaporanFixture {
    fixture: string;
    status: 'ok' | 'dilewati';
    alasan?: string;
    sel_fixture: number;
    SAMA: number;
    BEDA: number;
    /** sel fixture yang lembarnya tidak ada di workbook */
    TIDAK_ADA: number;
    rentang_dilewati: number;
    selisih: SelisihFixture[];
}

function nilaiFixture(s: SelFixture): Normal | null {
    if (s.nilai === null) return s.teks === undefined ? { k: 'kosong' } : normalExcel({ v: s.teks });
    if (typeof s.nilai === 'boolean') return { k: 'logika', v: s.nilai };
    return normalExcel({ v: s.nilai });
}

/** Adu satu fixture dengan hasil hitung ulang Univer atas `data` (sel masukan = nilai di workbook, sel rumus = hasil Univer). */
export async function aduFixture(nama: string, json: unknown, data: IWorkbookData, toleransi = TOLERANSI_RELATIF): Promise<LaporanFixture> {
    const { sel, rentangDilewati } = kumpulkanSelFixture(json);
    const dataHitung = suntikAkarVolatil(data);
    const univer = await hitungUlangUniver(dataHitung);
    const idDariNama = new Map(Object.values(dataHitung.sheets).map((s) => [s.name, s.id] as const));
    const lap: LaporanFixture = { fixture: nama, status: 'ok', sel_fixture: sel.length, SAMA: 0, BEDA: 0, TIDAK_ADA: 0, rentang_dilewati: rentangDilewati, selisih: [] };
    for (const s of sel) {
        const id = idDariNama.get(s.lembar);
        if (id === undefined) {
            lap.TIDAK_ADA++;
            continue;
        }
        const sumber = dataHitung.sheets[id].cellData?.[s.baris]?.[s.kolom];
        const nilaiU = sumber && typeof sumber.f === 'string' && sumber.f.length > 0 ? normalUniver(univer.ambil(id, s.baris, s.kolom)) : normalUniver(sumber ? { v: sumber.v as NilaiUniver['v'], t: sumber.t ?? undefined } : undefined);
        const nilaiF = nilaiFixture(s) ?? { k: 'kosong' as const };
        if (sama(nilaiF, nilaiU, toleransi)) {
            lap.SAMA++;
        } else {
            lap.BEDA++;
            lap.selisih.push({ jalur: s.jalur, sel: `${s.lembar}!${alamat(s.baris, s.kolom)}`, fixture: tulisNormal(nilaiF), univer: tulisNormal(nilaiU) });
        }
    }
    return lap;
}
