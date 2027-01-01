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
import { imporBytes, irisanImplisit } from '../index';

async function imporOk(isi: (wb: ExcelJS.Workbook) => void): Promise<ImporBerhasil> {
    const wb = new ExcelJS.Workbook();
    isi(wb);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const hasil = await imporBytes({ nama: 'uji.xlsx', bytes });
    if (hasil.status !== 'ok') throw new Error(`import gagal: ${hasil.status}`);
    return hasil;
}

describe('irisanImplisit', () => {
    it('prefixes a formula that is only one range', () => {
        expect(irisanImplisit('\'INPUT DATA\'!F24:H24')).toBe('@\'INPUT DATA\'!F24:H24');
        expect(irisanImplisit('A1:A5')).toBe('@A1:A5');
        expect(irisanImplisit('$A$1:$B$2')).toBe('@$A$1:$B$2');
        expect(irisanImplisit('B:B')).toBe('@B:B');
        expect(irisanImplisit('3:3')).toBe('@3:3');
        expect(irisanImplisit('Sheet1!A1:B2')).toBe('@Sheet1!A1:B2');
        expect(irisanImplisit('\'It\'\'s\'!A1:A3')).toBe('@\'It\'\'s\'!A1:A3');
        expect(irisanImplisit('  A1:A5 ')).toBe('@A1:A5');
    });

    it('prefixes ranges used as arithmetic operands outside function arguments', () => {
        expect(irisanImplisit('A1:A5*2')).toBe('@A1:A5*2');
        expect(irisanImplisit('A1:B2+C1')).toBe('@A1:B2+C1');
        expect(irisanImplisit("'PERHITUNGAN FC'!I67*0.5/'PERHITUNGAN FC'!I66:K66^2")).toBe("'PERHITUNGAN FC'!I67*0.5/@'PERHITUNGAN FC'!I66:K66^2");
        expect(irisanImplisit('(A1:A5)*2')).toBe('(@A1:A5)*2');
    });

    it('keeps ranges inside function arguments, text and sheet names', () => {
        expect(irisanImplisit('SUM(A1:A5)*2')).toBeNull();
        expect(irisanImplisit('IF(A1:A5>0,1,2)+B1')).toBeNull();
        expect(irisanImplisit('A1&"B1:B2"')).toBeNull();
        expect(irisanImplisit("'x A1:B2 y'!C3+1")).toBeNull();
        expect(irisanImplisit('SUM(A1:A5)+B1:B3')).toBe('SUM(A1:A5)+@B1:B3');
    });

    it('leaves everything else alone', () => {
        expect(irisanImplisit('A1')).toBeNull();
        expect(irisanImplisit('\'INPUT DATA\'!F24')).toBeNull();
        expect(irisanImplisit('SUM(A1:A5)')).toBeNull();
        expect(irisanImplisit('A1:B2,C1:D2')).toBeNull();
        expect(irisanImplisit('Sheet1:Sheet3!A1:A2')).toBeNull();
        expect(irisanImplisit('MYNAME')).toBeNull();
        expect(irisanImplisit('@A1:A5')).toBeNull();
        expect(irisanImplisit('')).toBeNull();
    });
});

describe('implicit intersection on import', () => {
    it('prefixes a plain formula that is one range, keeps its cached result and counts it', async () => {
        const h = await imporOk((wb) => {
            const data = wb.addWorksheet('INPUT DATA');
            data.getCell('A1').value = 10;
            data.getCell('B1').value = 20;
            data.getCell('C1').value = 30;
            const hitung = wb.addWorksheet('HITUNG');
            hitung.getCell('B1').value = { formula: '\'INPUT DATA\'!A1:C1', result: 20 };
            hitung.getCell('C1').value = { formula: 'SUM(\'INPUT DATA\'!A1:C1)', result: 60 };
            hitung.getCell('D1').value = { formula: '\'INPUT DATA\'!A1', result: 10 };
        });
        const sheet = h.data.sheets[h.data.sheetOrder[1]];
        expect(sheet.cellData?.[0]?.[1]).toMatchObject({ f: '=@\'INPUT DATA\'!A1:C1', v: 20 });
        expect(sheet.cellData?.[0]?.[2]?.f).toBe('=SUM(\'INPUT DATA\'!A1:C1)');
        expect(sheet.cellData?.[0]?.[3]?.f).toBe('=\'INPUT DATA\'!A1');
        const item = h.ringkasan.disederhanakan.find((f) => f.kode === 'irisan-implisit');
        expect(item?.jumlah).toBe(1);
    });

    it('does not wrap an array formula that returns a range', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1;
            ws.getCell('A2').value = 2;
            // ExcelJS accepts a share type at runtime, but its typings omit the fourth argument.
            (ws as unknown as { fillFormula: (rentang: string, rumus: string, hasil: number[], jenis: string) => void })
                .fillFormula('B1:B2', 'A1:A2', [1, 2], 'array');
        });
        const sheet = h.data.sheets[h.data.sheetOrder[0]];
        expect(sheet.cellData?.[0]?.[1]?.f).toBe('=A1:A2');
        expect(h.ringkasan.disederhanakan.some((f) => f.kode === 'irisan-implisit')).toBe(false);
    });

    it('reports nothing when no formula is a bare range', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('A1').value = 1;
            ws.getCell('B1').value = { formula: 'A1*2', result: 2 };
        });
        expect(h.ringkasan.disederhanakan.some((f) => f.kode === 'irisan-implisit')).toBe(false);
    });
});
