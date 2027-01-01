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
import { geserRumusBersama, imporBytes } from '../index';

async function imporOk(isi: (wb: ExcelJS.Workbook) => void): Promise<ImporBerhasil> {
    const wb = new ExcelJS.Workbook();
    isi(wb);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const hasil = await imporBytes({ nama: 'uji.xlsx', bytes });
    if (hasil.status !== 'ok') throw new Error(`import gagal: ${hasil.status}`);
    return hasil;
}

describe('geserRumusBersama', () => {
    it('keeps text in double quotes, including the "" escape', () => {
        expect(geserRumusBersama('IF($E$5="F1",A1,0)', 'B1', 'B2')).toBe('IF($E$5="F1",A2,0)');
        expect(geserRumusBersama('A1&"say ""B2"" and C3"&C3', 'D1', 'D2')).toBe('A2&"say ""B2"" and C3"&C4');
        expect(geserRumusBersama('"F1"', 'A1', 'C5')).toBe('"F1"');
    });

    it('shifts relative parts and keeps absolute parts', () => {
        expect(geserRumusBersama('A1+$A1+A$1+$A$1', 'B1', 'C3')).toBe('B3+$A3+B$1+$A$1');
        expect(geserRumusBersama('SUM(A1:B2)*2', 'C1', 'C4')).toBe('SUM(A4:B5)*2');
        expect(geserRumusBersama('Z9', 'A1', 'B1')).toBe('AA9');
    });

    it('shifts sheet-qualified references but not the sheet name', () => {
        expect(geserRumusBersama('\'INPUT DATA\'!F24*2', 'A1', 'A2')).toBe('\'INPUT DATA\'!F25*2');
        expect(geserRumusBersama('\'It\'\'s A1\'!B1+Data1!C1', 'A1', 'A3')).toBe('\'It\'\'s A1\'!B3+Data1!C3');
        expect(geserRumusBersama('SUM(Sht1:Sht3!A1)', 'A1', 'A2')).toBe('SUM(Sht1:Sht3!A2)');
    });

    it('shifts whole-column and whole-row ranges on their own axis only', () => {
        expect(geserRumusBersama('SUM(B:B)+SUM($C:D)', 'A1', 'B5')).toBe('SUM(C:C)+SUM($C:E)');
        expect(geserRumusBersama('SUM(3:3)+SUM($4:5)', 'A1', 'B5')).toBe('SUM(7:7)+SUM($4:9)');
    });

    it('leaves functions, names, errors, external links and structured references alone', () => {
        expect(geserRumusBersama('LOG10(A1)+ATAN2(1,2)', 'A1', 'A2')).toBe('LOG10(A2)+ATAN2(1,2)');
        expect(geserRumusBersama('_xlfn.STDEV.S(A1:A3)', 'B1', 'B2')).toBe('_xlfn.STDEV.S(A2:A4)');
        expect(geserRumusBersama('TARIF*A1+ABCD1', 'A1', 'A2')).toBe('TARIF*A2+ABCD1');
        expect(geserRumusBersama('IFERROR(A1,#N/A)+#REF!', 'A1', 'A2')).toBe('IFERROR(A2,#N/A)+#REF!');
        expect(geserRumusBersama('[1]Data!A1+\'[2]Lembar X\'!B1', 'A1', 'A2')).toBe('[1]Data!A2+\'[2]Lembar X\'!B2');
        expect(geserRumusBersama('T1[[#This Row],[A1]]+A1', 'A1', 'A2')).toBe('T1[[#This Row],[A1]]+A2');
        expect(geserRumusBersama('{1,2;3,4}+1.5E+3*A1', 'A1', 'A2')).toBe('{1,2;3,4}+1.5E+3*A2');
    });

    it('turns a reference shifted off the sheet into #REF!', () => {
        expect(geserRumusBersama('A1', 'B2', 'A1')).toBe('#REF!');
        expect(geserRumusBersama('A1', 'A1', 'A1')).toBe('A1');
    });
});

describe('shared formulas on import', () => {
    it('a child one row below keeps the quoted text of its master', async () => {
        const h = await imporOk((wb) => {
            const ws = wb.addWorksheet('Data');
            ws.getCell('E5').value = 'F1';
            ws.getCell('A1').value = 7;
            ws.getCell('A2').value = 8;
            ws.fillFormula('B1:B2', 'IF($E$5="F1",A1,"pilih tipe")', [7, 8]);
        });
        const sheet = h.data.sheets[h.data.sheetOrder[0]];
        expect(sheet.cellData?.[0]?.[1]).toMatchObject({ f: '=IF($E$5="F1",A1,"pilih tipe")', v: 7 });
        expect(sheet.cellData?.[1]?.[1]).toMatchObject({ f: '=IF($E$5="F1",A2,"pilih tipe")', v: 8 });
    });

    it('translates children across rows and columns, with sheet-qualified and absolute references', async () => {
        const h = await imporOk((wb) => {
            wb.addWorksheet('INPUT DATA');
            const ws = wb.addWorksheet('Hitung');
            ws.fillFormula('B2:C3', '\'INPUT DATA\'!A1*$A$1+A$1&"A1"', [1, 2, 3, 4]);
        });
        const cd = h.data.sheets[h.data.sheetOrder[1]].cellData;
        expect(cd?.[1]?.[1]?.f).toBe('=\'INPUT DATA\'!A1*$A$1+A$1&"A1"');
        expect(cd?.[1]?.[2]?.f).toBe('=\'INPUT DATA\'!B1*$A$1+B$1&"A1"');
        expect(cd?.[2]?.[1]?.f).toBe('=\'INPUT DATA\'!A2*$A$1+A$1&"A1"');
        expect(cd?.[2]?.[2]?.f).toBe('=\'INPUT DATA\'!B2*$A$1+B$1&"A1"');
    });
});
