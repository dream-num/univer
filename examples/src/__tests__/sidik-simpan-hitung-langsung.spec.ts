import type { IWorkbookData, Workbook } from '@univerjs/core';
import { imporBytes, muatExcelJs } from '@sidik/xlsx-import';
import { ICommandService, LocaleType, mergeLocales, Univer, UniverInstanceType } from '@univerjs/core';
import { CalculationMode, SetFormulaCalculationResultMutation, SetRangeValuesCommand, UniverFormulaEnginePlugin, UniverSheetsFormulaPlugin, UniverSheetsPlugin } from '@univerjs/preset-sheets-core';
import { describe, expect, it } from 'vitest';

async function berkasContoh(): Promise<Uint8Array> {
    const ExcelJS: any = await muatExcelJs();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.getCell('A1').value = 2;
    ws.getCell('A2').value = 10;
    ws.getCell('B1').value = { formula: 'A1*3', result: 6 };
    ws.getCell('B2').value = { formula: 'ROUND(A2/3,2)', result: 3.33 };
    ws.getCell('C1').value = { formula: 'SUM(A1:B1)', result: 8 };
    ws.getCell('C2').value = { formula: 'IFNA(VLOOKUP(A1,Tabel,2,0),"-")', result: 'dua' };
    ws.getCell('E1').value = 2;
    ws.getCell('F1').value = 'dua';
    ws.getCell('E2').value = 5;
    ws.getCell('F2').value = 'lima';
    wb.definedNames.add('Data!$E$1:$F$2', 'Tabel');
    return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe('hitung ulang langsung master yang dibuka dari berkas asli', { timeout: 60000 }, () => {
    it('mengubah sel input memperbarui rumus yang bergantung sesuai hasil Excel', async () => {
        const hasil = await imporBytes({ nama: 'x.xlsx', bytes: await berkasContoh() });
        if (hasil.status !== 'ok') {
            throw new Error(hasil.status);
        }
        const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: mergeLocales({}) } });
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverFormulaEnginePlugin);
        // The mode Studio uses for an editable master: cached values stay, an edit recalculates what depends on it.
        univer.registerPlugin(UniverSheetsFormulaPlugin, { initialFormulaComputing: CalculationMode.NO_CALCULATION });
        const injector = univer.__getInjector();
        const unit = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, hasil.data);
        const komando = injector.get(ICommandService);
        const nilai = (a1: string): unknown => {
            const r = unit.getActiveSheet()!.getRange(a1);
            return r.getValue();
        };
        void nilai;
        const sel = (baris: number, kolom: number) => unit.getActiveSheet()!.getCellRaw(baris, kolom)?.v;
        // Opened as Excel saved it: cached values stay.
        expect(sel(0, 1)).toBe(6);

        const selesai = new Promise<void>((ok) => {
            const lepas = komando.onCommandExecuted((c) => {
                if (c.id === SetFormulaCalculationResultMutation.id) {
                    setTimeout(() => {
                        lepas.dispose();
                        ok();
                    }, 50);
                }
            });
        });
        const idLembar = unit.getActiveSheet()!.getSheetId();
        await komando.executeCommand(SetRangeValuesCommand.id, {
            unitId: unit.getUnitId(),
            subUnitId: idLembar,
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            value: { v: 5 },
        });
        await selesai;
        expect(sel(0, 1)).toBe(15); // B1 = A1*3
        expect(sel(0, 2)).toBe(20); // C1 = SUM(A1:B1)
        expect(sel(1, 2)).toBe('lima'); // C2: VLOOKUP through the defined name
        expect(sel(1, 1)).toBe(3.33); // B2 was not touched: it keeps the value Excel saved
        univer.dispose();
    });
});
