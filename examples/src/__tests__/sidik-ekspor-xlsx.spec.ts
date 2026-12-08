import type { ICellData, IWorkbookData, IWorksheetData } from '@univerjs/core';
import { imporBytes } from '@sidik/xlsx-import';
import { BooleanNumber, CellValueType, FormulaType, HorizontalAlign, LocaleType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { bangunXlsx, namaBerkasAman, namaLembarAman, rumusUntukExcel } from '../sidik/ekspor-xlsx';

const PRESISI = 0.1 + 0.2; // 0.30000000000000004: must not be rounded

function contoh(): IWorkbookData {
    return {
        id: 'x',
        name: 'Contoh',
        appVersion: '1',
        locale: LocaleType.EN_US,
        sheetOrder: ['s2', 's1'],
        styles: { tebal: { bl: BooleanNumber.TRUE, bg: { rgb: '#FFF7D6' }, ht: HorizontalAlign.CENTER, n: { pattern: '0.000' } } },
        sheets: {
            s1: {
                id: 's1',
                name: 'Data',
                rowCount: 20,
                columnCount: 10,
                cellData: {
                    0: {
                        0: { v: 'Judul', t: CellValueType.STRING, s: 'tebal' },
                        1: { v: 12345.678901234567, t: CellValueType.NUMBER },
                        2: { v: PRESISI, t: CellValueType.NUMBER },
                    },
                    1: {
                        0: { v: '=HYPERLINK("http://x")', t: CellValueType.STRING },
                        1: { v: '+1+1', t: CellValueType.STRING },
                        2: { v: '-2', t: CellValueType.STRING },
                        3: { v: '@SUM(A1)', t: CellValueType.STRING },
                    },
                    2: {
                        0: { f: '=B1*2', v: 24691.357802469134, t: CellValueType.NUMBER },
                        1: { f: '=SUM(B1:C1)', v: 12345.97890123457, t: CellValueType.NUMBER },
                        2: { f: '=IFS(B1>1,"besar","kecil")', v: 'besar', t: CellValueType.STRING },
                        4: { v: '', t: CellValueType.STRING },
                    },
                },
                mergeData: [{ startRow: 4, endRow: 5, startColumn: 0, endColumn: 2 }],
                columnData: { 0: { w: 140 } },
            },
            s2: {
                id: 's2',
                name: 'Kedua',
                rowCount: 5,
                columnCount: 5,
                cellData: { 0: { 0: { v: 'ok', t: CellValueType.STRING }, 1: { v: 1, t: CellValueType.BOOLEAN } } },
            },
        },
    } as unknown as IWorkbookData;
}

function sel(lembar: Partial<IWorksheetData>, r: number, c: number): ICellData {
    return lembar.cellData![r]![c]!;
}

async function balik(data: IWorkbookData): Promise<IWorkbookData> {
    const bytes = await bangunXlsx(data);
    const hasil = await imporBytes({ nama: 'x.xlsx', bytes });
    if (hasil.status !== 'ok') {
        throw new Error(`impor ${hasil.status}`);
    }
    return hasil.data;
}

describe('bangunXlsx round trip', { timeout: 60000 }, () => {
    it('keeps sheet names, order, values, formulas, merges and full precision', async () => {
        const hasil = await balik(contoh());
        expect(hasil.sheetOrder.map((id) => hasil.sheets[id]!.name)).toEqual(['Kedua', 'Data']);
        const data = Object.values(hasil.sheets).find((s) => s.name === 'Data')!;
        expect(sel(data, 0, 0).v).toBe('Judul');
        expect(sel(data, 0, 1).v).toBe(12345.678901234567);
        expect(sel(data, 0, 2).v).toBe(PRESISI);
        expect(sel(data, 2, 0).f).toBe('=B1*2');
        expect(sel(data, 2, 1).f).toBe('=SUM(B1:C1)');
        expect(sel(data, 2, 0).v).toBe(24691.357802469134);
        expect(sel(data, 2, 2).f).toBe('=IFS(B1>1,"besar","kecil")');
        expect(data.mergeData).toEqual([{ startRow: 4, endRow: 5, startColumn: 0, endColumn: 2 }]);
        const kedua = Object.values(hasil.sheets).find((s) => s.name === 'Kedua')!;
        expect(sel(kedua, 0, 0).v).toBe('ok');
        expect(sel(kedua, 0, 1).v).toBe(1);
        expect(sel(kedua, 0, 1).t).toBe(CellValueType.BOOLEAN);
    });

    it('leaves empty cells empty', async () => {
        const data = Object.values((await balik(contoh())).sheets).find((s) => s.name === 'Data')!;
        expect(data.cellData![2]?.[4]).toBeUndefined();
        expect(data.cellData![3]).toBeUndefined();
    });

    it('stores text that starts with = + - @ as text, not as a formula', async () => {
        const data = Object.values((await balik(contoh())).sheets).find((s) => s.name === 'Data')!;
        const baris = data.cellData![1]!;
        expect(baris[0]!.f).toBeUndefined();
        expect(baris[0]!.v).toBe('=HYPERLINK("http://x")');
        expect(baris[1]).toMatchObject({ v: '+1+1' });
        expect(baris[1]!.f).toBeUndefined();
        expect(baris[2]).toMatchObject({ v: '-2', t: CellValueType.STRING });
        expect(baris[3]).toMatchObject({ v: '@SUM(A1)' });
        expect(baris[3]!.f).toBeUndefined();
    });

    it('carries style, number format and column width', async () => {
        const hasil = await balik(contoh());
        const data = Object.values(hasil.sheets).find((s) => s.name === 'Data')!;
        const gaya = hasil.styles[sel(data, 0, 0).s as string];
        expect(gaya!.bl).toBe(BooleanNumber.TRUE);
        expect(gaya!.n?.pattern).toBe('0.000');
        expect(gaya!.bg?.rgb?.toUpperCase()).toBe('#FFF7D6');
        expect(data.columnData![0]!.w).toBe(140);
    });

    it('writes an array formula with its range', async () => {
        const d = contoh();
        d.sheets.s1!.cellData![7] = { 0: { f: '=B1:C1*2', ft: FormulaType.ARRAY, ref: 'A8:B8', v: 1, t: CellValueType.NUMBER } };
        const data = Object.values((await balik(d)).sheets).find((s) => s.name === 'Data')!;
        expect(sel(data, 7, 0)).toMatchObject({ f: '=B1:C1*2', ft: FormulaType.ARRAY, ref: 'A8:B8' });
    });

    it('survives a workbook with no sheets and a hostile sheet name', async () => {
        const d = contoh();
        d.sheets.s1!.name = '[Data]:*?/\\ yang sangat panjang sekali sampai lebih dari tiga puluh satu';
        d.sheets.s2!.name = d.sheets.s1!.name.toLowerCase();
        const hasil = await balik(d);
        const nama = hasil.sheetOrder.map((id) => hasil.sheets[id]!.name!);
        expect(new Set(nama.map((n) => n.toLowerCase())).size).toBe(2);
        for (const n of nama) {
            expect(n.length).toBeLessThanOrEqual(31);
            expect(n).not.toMatch(/[[\]:*?/\\]/);
        }
        const kosong = await bangunXlsx({ ...contoh(), sheetOrder: [], sheets: {} } as unknown as IWorkbookData);
        expect((await imporBytes({ nama: 'k.xlsx', bytes: kosong })).status).toBe('ok');
    });
});

describe('helpers', () => {
    it('cleans file names', () => {
        expect(namaBerkasAman('Lap: 1/2*?.xlsx')).toBe('Lap_ 1_2__.xlsx');
        expect(namaBerkasAman('..\\..\\evil')).toBe('_.._evil.xlsx');
        expect(namaBerkasAman('CON')).toBe('_CON.xlsx');
        expect(namaBerkasAman('   ')).toBe('workbook.xlsx');
        expect(namaBerkasAman(undefined)).toBe('workbook.xlsx');
    });

    it('makes sheet names unique and legal', () => {
        expect(namaLembarAman("'a/b'", new Set())).toBe('a b');
        expect(namaLembarAman('Data', new Set(['data']))).toBe('Data (2)');
        expect(namaLembarAman('', new Set())).toBe('Lembar');
    });

    it('prefixes new functions outside strings and drops the implicit slice', () => {
        expect(rumusUntukExcel('=IFS(A1>1,"IFS(x)",2)')).toBe('_xlfn.IFS(A1>1,"IFS(x)",2)');
        expect(rumusUntukExcel('=SUM(A1:A2)')).toBe('SUM(A1:A2)');
        expect(rumusUntukExcel('=@F24:H24')).toBe('F24:H24');
        expect(rumusUntukExcel('=MYIFS(1)')).toBe('MYIFS(1)');
    });
});
