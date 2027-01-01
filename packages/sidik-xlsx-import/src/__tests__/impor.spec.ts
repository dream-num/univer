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

import { BooleanNumber, CellValueType, FormulaType, WorksheetHiddenState } from '@univerjs/core';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { ImporBerhasil } from '../index';
import { imporBytes, normalisasiRumus, serialDariTanggal } from '../index';
import { bacaInfoPaket } from '../paket';
import { bacaZipPenuh, isiEntri, tulisZip } from '../zip-tulis';

async function buatXlsx(isi: (wb: ExcelJS.Workbook) => void): Promise<Uint8Array> {
    const wb = new ExcelJS.Workbook();
    isi(wb);
    return new Uint8Array(await wb.xlsx.writeBuffer());
}

async function imporOk(isi: (wb: ExcelJS.Workbook) => void, nama = 'uji.xlsx'): Promise<ImporBerhasil> {
    const hasil = await imporBytes({ nama, bytes: await buatXlsx(isi) });
    if (hasil.status !== 'ok') throw new Error(`import gagal: ${hasil.status}`);
    return hasil;
}

const pertama = (h: ImporBerhasil) => h.data.sheets[h.data.sheetOrder[0]];

describe('import values and formulas', () => {
    it('carries numbers, strings, booleans and dates as plain values', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1.5;
            ws.getCell('A2').value = 'teks';
            ws.getCell('A3').value = true;
            ws.getCell('A4').value = new Date(Date.UTC(2026, 10, 25));
            ws.getCell('A4').numFmt = 'yyyy-mm-dd';
        });
        const sheet = pertama(h);
        expect(sheet.name).toBe('Data');
        expect(sheet.cellData?.[0]?.[0]).toMatchObject({ v: 1.5, t: CellValueType.NUMBER });
        expect(sheet.cellData?.[1]?.[0]).toMatchObject({ v: 'teks', t: CellValueType.STRING });
        expect(sheet.cellData?.[2]?.[0]).toMatchObject({ v: 1, t: CellValueType.BOOLEAN });
        // 2026-11-25 is serial 46351 in the 1900 date system.
        expect(sheet.cellData?.[3]?.[0]?.v).toBe(46351);
        expect(h.data.styles[sheet.cellData?.[3]?.[0]?.s as string]?.n?.pattern).toBe('yyyy-mm-dd');
        expect(h.ringkasan.selTerisi).toBe(4);
    });

    it('keeps the formula text and the cached result; no recalculation needed when every cache exists', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 2;
            ws.getCell('A2').value = { formula: 'SUM(A1:A1)*3', result: 6 };
            ws.getCell('A3').value = { formula: '_xlfn.CONCAT("a","b")', result: 'ab' };
        });
        const sheet = pertama(h);
        expect(sheet.cellData?.[1]?.[0]).toMatchObject({ f: '=SUM(A1:A1)*3', v: 6, t: CellValueType.NUMBER });
        expect(sheet.cellData?.[2]?.[0]).toMatchObject({ f: '=CONCAT("a","b")', v: 'ab' });
        expect(h.ringkasan.rumus).toBe(2);
        expect(h.ringkasan.rumusTanpaCache).toBe(0);
        expect(h.modeHitung).toBe('NO_CALCULATION');
    });

    it('asks the engine to compute only when a formula has no cached result', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 2;
            ws.getCell('A2').value = { formula: 'A1*2' } as ExcelJS.CellFormulaValue;
        });
        expect(pertama(h).cellData?.[1]?.[0]).toMatchObject({ f: '=A1*2' });
        expect(h.ringkasan.rumusTanpaCache).toBe(1);
        expect(h.modeHitung).toBe('WHEN_EMPTY');
    });

    it('expands shared formulas so each cell carries its own formula', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1;
            ws.getCell('A2').value = 2;
            ws.getCell('B1').value = { formula: 'A1*10', result: 10 };
            ws.getCell('B2').value = { sharedFormula: 'B1', result: 20 } as unknown as ExcelJS.CellValue;
        });
        const sheet = pertama(h);
        expect(sheet.cellData?.[0]?.[1]?.f).toBe('=A1*10');
        expect(sheet.cellData?.[1]?.[1]?.f).toBe('=A2*10');
    });

    it('maps an array formula to FormulaType.ARRAY with its range', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1;
            ws.getCell('A2').value = 2;
            // ExcelJS accepts a share type at runtime, but its typings omit the fourth argument.
            (ws as unknown as { fillFormula: (rentang: string, rumus: string, hasil: number[], jenis: string) => void })
                .fillFormula('B1:B2', 'A1:A2*2', [2, 4], 'array');
        });
        const sel = pertama(h).cellData?.[0]?.[1];
        expect(sel).toMatchObject({ ft: FormulaType.ARRAY, ref: 'B1:B2', v: 2 });
        expect(sel?.f).toContain('A1:A2*2');
        expect(h.ringkasan.rumusArray).toBeGreaterThanOrEqual(1);
    });

    it('serialDariTanggal honours the 1904 date system', () => {
        const d = new Date(Date.UTC(2026, 10, 25));
        expect(serialDariTanggal(d, false)).toBe(46351);
        expect(serialDariTanggal(d, true)).toBe(46351 - 1462);
    });

    it('normalisasiRumus strips future-function prefixes only', () => {
        expect(normalisasiRumus('_xlfn.XLOOKUP(A1,B:B,C:C)')).toBe('XLOOKUP(A1,B:B,C:C)');
        expect(normalisasiRumus('_xlfn._xlws.SORT(A1:A9)')).toBe('SORT(A1:A9)');
        expect(normalisasiRumus('SUM(A1:A3)')).toBe('SUM(A1:A3)');
    });
});

describe('import layout and style', () => {
    it('carries sheet names and order, hidden state, merges, sizes, freeze panes and gridlines', async () => {
        const h = await imporOk((wb) => {
            const a = wb.addWorksheet('Lembar Satu');
            a.getCell('A1').value = 'judul';
            a.mergeCells('B1:C2');
            a.getColumn(1).width = 20;
            a.getRow(1).height = 30;
            a.views = [{ state: 'frozen', xSplit: 1, ySplit: 2, showGridLines: false }];
            const b = wb.addWorksheet('Tersembunyi');
            b.getCell('A1').value = 1;
            b.state = 'hidden';
        });
        expect(h.data.sheetOrder.map((id) => h.data.sheets[id].name)).toEqual(['Lembar Satu', 'Tersembunyi']);
        const a = h.data.sheets[h.data.sheetOrder[0]];
        const b = h.data.sheets[h.data.sheetOrder[1]];
        expect(b.hidden).toBe(WorksheetHiddenState.HIDDEN);
        expect(a.mergeData).toEqual([{ startRow: 0, startColumn: 1, endRow: 1, endColumn: 2 }]);
        expect(a.columnData?.[0]?.w).toBe(140); // 20 characters * 7 px
        expect(a.rowData?.[0]?.h).toBe(40); // 30 pt * 96/72
        expect(a.freeze).toMatchObject({ xSplit: 1, ySplit: 2 });
        expect(a.showGridlines).toBe(BooleanNumber.FALSE);
        expect(h.ringkasan.jumlahLembar).toBe(2);
        expect(h.ringkasan.lembarTersembunyi).toBe(1);
        expect(h.ringkasan.merge).toBe(1);
    });

    it('carries bold, font colour, solid fill, borders, alignment and wrap', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Gaya');
            const sel = ws.getCell('A1');
            sel.value = 'x';
            sel.font = { bold: true, italic: true, size: 14, name: 'Arial', color: { argb: 'FF0000FF' } };
            sel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
            sel.border = { top: { style: 'thin', color: { argb: 'FF000000' } }, bottom: { style: 'medium' } };
            sel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        });
        const sheet = pertama(h);
        const gaya = h.data.styles?.[sheet.cellData?.[0]?.[0]?.s as string];
        if (!gaya) {
            throw new Error('style entry missing');
        }
        expect(gaya).toMatchObject({ bl: BooleanNumber.TRUE, it: BooleanNumber.TRUE, fs: 14, ff: 'Arial' });
        expect(gaya.cl?.rgb).toBe('#0000FF');
        expect(gaya.bg?.rgb).toBe('#FFFF00');
        expect(gaya.bd?.t).toBeDefined();
        expect(gaya.bd?.b).toBeDefined();
        expect(gaya.bd?.l).toBeUndefined();
        expect(gaya.tb).toBeDefined();
        expect(gaya.ht).toBeDefined();
        expect(gaya.vt).toBeDefined();
    });

    it('reuses one style entry for identical cell styles', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Gaya');
            for (const alamat of ['A1', 'A2', 'A3']) {
                ws.getCell(alamat).value = alamat;
                ws.getCell(alamat).font = { bold: true };
            }
        });
        const id = pertama(h).cellData?.[0]?.[0]?.s;
        expect(id).toBeTruthy();
        expect(pertama(h).cellData?.[1]?.[0]?.s).toBe(id);
        expect(pertama(h).cellData?.[2]?.[0]?.s).toBe(id);
    });

    it('stores global and sheet-local defined names as a resource', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1;
            wb.definedNames.add('Data!$A$1:$A$3', 'Rentang');
        });
        const sumber = h.data.resources?.find((r) => r.name === 'SHEET_DEFINED_NAME_PLUGIN');
        expect(sumber).toBeDefined();
        const peta = JSON.parse(sumber!.data as string) as Record<string, { name: string; formulaOrRefString: string }>;
        const nama = Object.values(peta).find((n) => n.name === 'Rentang');
        expect(nama?.formulaOrRefString).toBe('Data!$A$1:$A$3');
        expect(h.ringkasan.namaTerdefinisi).toBe(1);
    });
});

describe('honest summary of what is not carried over', () => {
    it('lists validation, conditional formatting and cell notes as drawn, not as dropped', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Fitur');
            ws.getCell('A1').value = 5;
            ws.getCell('A1').dataValidation = { type: 'list', allowBlank: true, formulae: ['"a,b"'] };
            ws.addConditionalFormatting({
                ref: 'A1:A5',
                rules: [{ type: 'cellIs', operator: 'greaterThan', formulae: [1], style: { font: { bold: true } }, priority: 1 }],
            });
            ws.getCell('A2').value = 'berkomentar';
            ws.getCell('A2').note = 'catatan sel';
        });
        // Studio draws these now (plugins read the resources below), so they are no longer listed as dropped.
        expect(h.ringkasan.tidakTerbawa.map((f) => f.kode)).toEqual([]);
        const tampil = Object.fromEntries((h.ringkasan.tampil ?? []).map((f) => [f.kode, f.jumlah]));
        expect(tampil).toEqual({ kondisional: 1, validasi: 1, catatan: 1 });
        const nama = (h.data.resources ?? []).map((r) => r.name);
        expect(nama).toEqual(expect.arrayContaining(['SHEET_CONDITIONAL_FORMATTING_PLUGIN', 'SHEET_DATA_VALIDATION_PLUGIN', 'SHEET_NOTE_PLUGIN']));
    });

    it('reports plain workbooks as having nothing dropped', async () => {
        const h = await imporOk((wb) => {
            wb.addWorksheet('Polos').getCell('A1').value = 'saja';
        });
        expect(h.ringkasan.tidakTerbawa).toEqual([]);
        expect(h.ringkasan.disederhanakan).toEqual([]);
    });

    it('reports rich text as simplified and carries the hyperlink', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Sederhana');
            ws.getCell('A1').value = { text: 'situs', hyperlink: 'https://example.com' };
            ws.getCell('A2').value = { richText: [{ text: 'tebal ', font: { bold: true } }, { text: 'biasa' }] };
        });
        const kode = h.ringkasan.disederhanakan.map((f) => f.kode);
        expect(kode).not.toContain('hyperlink');
        expect(kode).toContain('teks-kaya');
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'tautan')?.jumlah).toBe(1);
        const sheet = pertama(h);
        expect(sheet.cellData?.[0]?.[0]?.v).toBe('situs');
        expect(sheet.cellData?.[1]?.[0]?.v).toBe('tebal biasa');
    });
});

describe('rejected and broken input', () => {
    it('returns an error result (not a throw) for a ZIP signature followed by garbage', async () => {
        const sampah = new Uint8Array(200);
        sampah.set([0x50, 0x4B, 0x03, 0x04]);
        for (let i = 4; i < sampah.length; i++) sampah[i] = (i * 31) % 251;
        const hasil = await imporBytes({ nama: 'rusak.xlsx', bytes: sampah });
        expect(hasil.status).toBe('galat');
    });
});

describe('font switches written as val="0"', () => {
    /** Writes `<b val="0"/>` etc. into every font, the way PhpSpreadsheet and LibreOffice do. ExcelJS alone reads these as bold/italic/strike. */
    async function tulisFontMati(bytes: Uint8Array): Promise<Uint8Array> {
        const zip = bacaZipPenuh(bytes);
        if (zip === null) throw new Error('bukan zip');
        const entri = zip.entri.find((e) => e.nama === 'xl/styles.xml');
        if (entri === undefined) throw new Error('tanpa styles.xml');
        const xml = new TextDecoder().decode((await isiEntri(zip, entri)) as Uint8Array);
        const baru = xml.replace(/<font>/g, '<font><b val="0"/><i val="0"/><strike val="0"/>');
        return tulisZip(zip, { ganti: new Map([['xl/styles.xml', new TextEncoder().encode(baru)]]), hapus: new Set() });
    }

    it('keeps a plain styled cell plain, and a really bold cell bold', async () => {
        const asli = await buatXlsx((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 'biasa';
            ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE699' } };
            ws.getCell('A2').value = 'tebal';
            ws.getCell('A2').font = { bold: true };
        });
        const ditulis = await tulisFontMati(asli);
        // The premise: the patched file really carries the switches.
        expect((await bacaInfoPaket(ditulis))?.gayaXml).toContain('<b val="0"/>');

        const h = await imporBytes({ nama: 'mati.xlsx', bytes: ditulis });
        if (h.status !== 'ok') throw new Error(`import gagal: ${h.status}`);
        const sheet = pertama(h);
        const gaya = (baris: number) => h.data.styles?.[sheet.cellData?.[baris]?.[0]?.s as string] ?? {};
        expect(gaya(0).bg).toEqual({ rgb: '#FFE699' });
        expect(gaya(0).bl).toBeUndefined();
        expect(gaya(0).it).toBeUndefined();
        expect(gaya(0).st).toBeUndefined();
        expect(gaya(1).bl).toBe(BooleanNumber.TRUE);
        // The bytes the caller keeps (saved and patched later) are the original ones.
        expect(h.bytes).toBe(ditulis);
    });
});
