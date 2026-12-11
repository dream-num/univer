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

import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { ImporBerhasil } from '../index';
import { hitungProteksi, imporBytes, NAMA_RESOURCE_PROTEKSI } from '../index';

async function imporOk(isi: (wb: ExcelJS.Workbook) => void): Promise<ImporBerhasil> {
    const wb = new ExcelJS.Workbook();
    isi(wb);
    const hasil = await imporBytes({ nama: 'uji.xlsx', bytes: new Uint8Array(await wb.xlsx.writeBuffer()) });
    if (hasil.status !== 'ok') throw new Error(`import gagal: ${hasil.status}`);
    return hasil;
}

const sumber = (h: ImporBerhasil, nama: string) => h.data.resources?.find((r) => r.name === nama);

describe('hitungProteksi (rentang sel terkunci)', () => {
    it('locks the whole sheet when no cell is unlocked', () => {
        expect(hitungProteksi([], 5, 3, 100, 26)).toEqual({ semua: true, rentang: [], takTerkunci: 0 });
    });

    it('leaves the unlocked cell out and locks the rest, inside and outside the used area', () => {
        const hasil = hitungProteksi([[1, 1]], 3, 3, 10, 6);
        expect(hasil.semua).toBe(false);
        expect(hasil.takTerkunci).toBe(1);
        const terkunci = (r: number, c: number) => hasil.rentang.some((x) => r >= x.startRow && r <= x.endRow && c >= x.startColumn && c <= x.endColumn);
        for (let r = 0; r < 10; r++) {
            for (let c = 0; c < 6; c++) {
                expect(terkunci(r, c), `sel ${r},${c}`).toBe(!(r === 1 && c === 1));
            }
        }
    });

    it('does not make overlapping ranges (Univer refuses overlapping rules)', () => {
        const hasil = hitungProteksi([[0, 0], [2, 2]], 4, 4, 20, 10);
        for (let i = 0; i < hasil.rentang.length; i++) {
            for (let j = i + 1; j < hasil.rentang.length; j++) {
                const a = hasil.rentang[i];
                const b = hasil.rentang[j];
                const beririsan = a.startRow <= b.endRow && b.startRow <= a.endRow && a.startColumn <= b.endColumn && b.startColumn <= a.endColumn;
                expect(beririsan, `${i} dan ${j}`).toBe(false);
            }
        }
    });

    it('merges rows with the same pattern into one range', () => {
        const hasil = hitungProteksi([[0, 2], [1, 2], [2, 2]], 3, 4, 3, 4);
        // Kolom A-B terkunci 3 baris dan kolom D terkunci 3 baris: dua rentang, bukan enam.
        expect(hasil.rentang).toEqual([
            { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 },
            { startRow: 0, endRow: 2, startColumn: 3, endColumn: 3 },
        ]);
    });
});

describe('import sheet protection and AutoFilter', () => {
    it('carries a protected sheet with its unlocked input cells', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Isian');
            ws.getCell('A1').value = 'Judul';
            ws.getCell('B2').value = 5;
            ws.getCell('B2').protection = { locked: false };
            void ws.protect('', { selectLockedCells: true });
        });
        const peta = JSON.parse(sumber(h, NAMA_RESOURCE_PROTEKSI)!.data) as Record<string, { semua: boolean; takTerkunci: number; rentang: unknown[] }>;
        const lembar = peta[h.data.sheetOrder[0]];
        expect(lembar.semua).toBe(false);
        expect(lembar.takTerkunci).toBe(1);
        expect(lembar.rentang.length).toBeGreaterThan(0);
        expect(h.ringkasan.tampil?.some((f) => f.kode === 'proteksi')).toBe(true);
        expect(h.ringkasan.tidakTerbawa.some((f) => f.kode === 'proteksi')).toBe(false);
    });

    it('does not invent protection for a sheet that has none', async () => {
        const h = await imporOk((wb) => {
            wb.addWorksheet('Biasa').getCell('A1').value = 1;
        });
        expect(sumber(h, NAMA_RESOURCE_PROTEKSI)).toBeUndefined();
    });

    it('carries an AutoFilter range as a Univer filter', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.addRow(['Nama', 'Nilai']);
            ws.addRow(['a', 1]);
            ws.addRow(['b', 2]);
            ws.autoFilter = 'A1:B3';
        });
        const filter = JSON.parse(sumber(h, 'SHEET_FILTER_PLUGIN')!.data) as Record<string, { ref: unknown; filterColumns: unknown[] }>;
        expect(filter[h.data.sheetOrder[0]]).toEqual({ ref: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 }, filterColumns: [] });
        expect(h.ringkasan.tampil?.some((f) => f.kode === 'filter')).toBe(true);
    });
});
