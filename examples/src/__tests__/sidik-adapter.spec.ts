import { BooleanNumber, BorderStyleTypes, CellValueType, HorizontalAlign, WorksheetHiddenState, WrapStrategy } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { SelPerLembar } from '../sidik/adapter';
import type { ISelKanonik, IWorkbookDetail } from '../sidik/api/tipe';
import { masterKeHasil, parseA1, parseRange, ringkasMaster, toCell, toStyle, toWorkbookData } from '../sidik/adapter';
import fixture from './fixtures/api-studio.json';
import { mockClient } from './sidik-mock';

// The master comes from the typed client over a mock fetch, so the adapter is tested with parsed data.

async function loadFixture(): Promise<{ detail: IWorkbookDetail; sel: SelPerLembar }> {
    const { client } = mockClient();
    const detail = await client.detailWorkbook(9001);
    const sel: Record<number, ISelKanonik[]> = {};
    for (const meta of detail.lembar) {
        sel[meta.id] = (await client.halamanSel(9001, meta.id)).sel;
    }
    return { detail, sel };
}

function cellOf(sel: SelPerLembar, sheetId: number, a1: string): ISelKanonik {
    const found = (sel[sheetId] ?? []).find((c) => c.a === a1);
    if (!found) {
        throw new Error(`cell ${a1} not in fixture`);
    }
    return found;
}

describe('A1 parsing', () => {
    it('reads row and column as 0-based indexes', () => {
        expect(parseA1('A1')).toEqual({ row: 0, col: 0 });
        expect(parseA1('B2')).toEqual({ row: 1, col: 1 });
        expect(parseA1('AA10')).toEqual({ row: 9, col: 26 });
        expect(parseA1('$C$3')).toEqual({ row: 2, col: 2 });
    });

    it('rejects an address that is not A1', () => {
        expect(() => parseA1('1A')).toThrow('Alamat A1 tidak valid');
    });

    it('reads ranges, and a single cell as a one-cell range', () => {
        expect(parseRange('A1:C1')).toEqual({ startRow: 0, startColumn: 0, endRow: 0, endColumn: 2 });
        expect(parseRange('B2')).toEqual({ startRow: 1, startColumn: 1, endRow: 1, endColumn: 1 });
    });
});

describe('cell style', () => {
    it('is undefined for a plain cell and null-safe', () => {
        expect(toStyle(null, null)).toBeUndefined();
        expect(toStyle(undefined, undefined)).toBeUndefined();
        expect(toStyle({}, '')).toBeUndefined();
    });

    it('maps font, fill, alignment, wrap and number format', () => {
        const style = toStyle(
            { tebal: true, miring: true, isi: '#FFFF00', teks: '#112233', rata: 'center', bungkus: true, ukuran: 12, font: 'Arial' },
            '0.00%'
        );
        expect(style).toMatchObject({
            bl: BooleanNumber.TRUE,
            it: BooleanNumber.TRUE,
            bg: { rgb: '#FFFF00' },
            cl: { rgb: '#112233' },
            ht: HorizontalAlign.CENTER,
            tb: WrapStrategy.WRAP,
            fs: 12,
            ff: 'Arial',
            n: { pattern: '0.00%' },
        });
    });

    it('maps only the border sides that are set, in black', () => {
        const style = toStyle({ border: { atas: 'thin', kiri: 'double' } }, null);
        expect(style?.bd?.t).toEqual({ s: BorderStyleTypes.THIN, cl: { rgb: '#000000' } });
        expect(style?.bd?.l).toEqual({ s: BorderStyleTypes.DOUBLE, cl: { rgb: '#000000' } });
        expect(style?.bd?.r).toBeUndefined();
        expect(style?.bd?.b).toBeUndefined();
    });
});

describe('cell values', () => {
    const base: ISelKanonik = { a: 'A1', b: 1, k: 1, t: 's', n: null, s: null, r: null, f: null, g: null };

    it('keeps text that looks like a number as text', () => {
        expect(toCell({ ...base, s: '012.0' }, undefined)).toEqual({ v: '012.0', t: CellValueType.STRING });
    });

    it('does not round a number', () => {
        const cell = toCell({ ...base, t: 'n', n: 0.30000000000000004, s: '0.3' }, undefined);
        expect(cell.v).toBe(0.30000000000000004);
        expect(cell.t).toBe(CellValueType.NUMBER);
    });

    it('puts the cached value in v and the formula in f', () => {
        const cell = toCell({ ...base, t: 'f', n: 999, s: '999.000', r: '=B3*2' }, undefined);
        expect(cell).toMatchObject({ v: 999, f: '=B3*2', t: CellValueType.NUMBER });
    });

    it('strips the array-formula braces and keeps the cached value', () => {
        const cell = toCell({ ...base, t: 'f', n: 6, s: '6', r: '{=SUM(A1:A3)}' }, undefined);
        expect(cell.f).toBe('=SUM(A1:A3)');
        expect(cell.v).toBe(6);
    });

    it('shows text of a formula without a number, an error, and a boolean from its shown text', () => {
        expect(toCell({ ...base, t: 'f', s: 'LULUS', r: '=IF(B2>1,"LULUS","GAGAL")' }, undefined)).toMatchObject({
            v: 'LULUS',
            t: CellValueType.STRING,
        });
        expect(toCell({ ...base, t: 'e', s: '#DIV/0!', r: '=B2/0' }, undefined)).toMatchObject({ v: '#DIV/0!', t: CellValueType.STRING });
        expect(toCell({ ...base, t: 'b', s: 'TRUE' }, undefined)).toMatchObject({ v: 1, t: CellValueType.BOOLEAN });
        expect(toCell({ ...base, t: 'b', s: 'FALSE' }, undefined)).toMatchObject({ v: 0, t: CellValueType.BOOLEAN });
    });

    it('shows every Excel error code as its own text, never blank or 0 (formula cell and plain error cell)', () => {
        for (const kode of ['#REF!', '#NAME?', '#N/A', '#DIV/0!', '#VALUE!']) {
            // A formula whose cached/computed value is an error: the API sends t 'f', n null, s = the code.
            expect(toCell({ ...base, t: 'f', n: null, s: kode, r: '=VLOOKUP(A1,X,2,0)' }, undefined)).toMatchObject({ v: kode, t: CellValueType.STRING, f: '=VLOOKUP(A1,X,2,0)' });
            expect(toCell({ ...base, t: 'e', n: null, s: kode }, undefined)).toEqual({ v: kode, t: CellValueType.STRING });
        }
    });

    it('shows the text of a type it does not know instead of hiding the cell', () => {
        expect(toCell({ ...base, t: 'zzz', s: 'x' }, undefined)).toEqual({ v: 'x', t: CellValueType.STRING });
    });

    it('writes nothing for an empty cell except its style', () => {
        expect(toCell({ ...base, t: 'kosong' }, 'st1')).toEqual({ s: 'st1' });
    });
});

describe('workbook from the fixture master', () => {
    it('orders sheets by the server order and keeps names and hidden state', async () => {
        const { detail, sel } = await loadFixture();
        const data = toWorkbookData(detail, sel);
        expect(data.sheetOrder).toEqual(['sheet-101', 'sheet-102', 'sheet-103']);
        expect(data.sheetOrder.map((id) => data.sheets[id].name)).toEqual(['INPUT DATA', 'TABEL', 'SERTIFIKAT']);
        expect(data.sheets['sheet-101'].hidden).toBe(WorksheetHiddenState.VISIBLE);
        expect(data.sheets['sheet-103'].hidden).toBe(WorksheetHiddenState.HIDDEN);
    });

    it('turns layout into Univer units: hidden row and column are 0-based, width and height in px', async () => {
        const { detail, sel } = await loadFixture();
        const sheet = toWorkbookData(detail, sel).sheets['sheet-101'];
        expect(sheet.rowData?.[3]?.hd).toBe(BooleanNumber.TRUE);
        expect(sheet.columnData?.[4]).toMatchObject({ hd: BooleanNumber.TRUE, w: 70 });
        expect(sheet.columnData?.[0]?.w).toBe(196);
        expect(sheet.rowData?.[0]?.h).toBe(40);
    });

    it('keeps the freeze pane and the merged range', async () => {
        const { detail, sel } = await loadFixture();
        const data = toWorkbookData(detail, sel);
        const sheet = data.sheets['sheet-101'];
        expect(sheet.freeze).toEqual({ xSplit: 1, ySplit: 1, startColumn: 1, startRow: 1 });
        expect(sheet.mergeData).toEqual([{ startRow: 0, startColumn: 0, endRow: 0, endColumn: 2 }]);
        expect(data.sheets['sheet-102'].freeze).toMatchObject({ xSplit: 0, ySplit: 0 });
    });

    it('moves the server cached value untouched, even when it differs from the formula', async () => {
        const { detail, sel } = await loadFixture();
        const cells = toWorkbookData(detail, sel).sheets['sheet-101'].cellData;
        // C3 is `=B3*2` with B3 = 2 but the server cache is 999: it must stay 999.
        expect(cells?.[2]?.[2]).toMatchObject({ v: 999, f: '=B3*2', t: CellValueType.NUMBER });
        expect(cells?.[7]?.[1]?.v).toBe(cellOf(sel, 101, 'B8').n);
        expect(cells?.[14]?.[1]).toMatchObject({ v: '012.0', t: CellValueType.STRING });
    });

    it('shares one style between cells with the same look and carries the number format', async () => {
        const { detail, sel } = await loadFixture();
        const data = toWorkbookData(detail, sel);
        const cells = data.sheets['sheet-101'].cellData;
        const b2 = cells?.[1]?.[1]?.s;
        expect(b2).toBeDefined();
        expect(cells?.[2]?.[1]?.s).toBe(b2);
        expect(data.styles?.[b2 as string]).toMatchObject({ n: { pattern: '0.000' } });
        const b6 = cells?.[5]?.[1]?.s;
        expect(data.styles?.[b6 as string]).toMatchObject({ n: { pattern: '#,##0.00' } });
        const a1 = cells?.[0]?.[0]?.s;
        expect(data.styles?.[a1 as string]).toMatchObject({ bl: BooleanNumber.TRUE, bg: { rgb: '#FFFF00' } });
    });

    it('is a plain workbook: no resources, so no defined names and no official formulas', async () => {
        const { detail, sel } = await loadFixture();
        const data = toWorkbookData(detail, sel);
        expect(data.id).toBe('studio-workbook-9001');
        expect(data.name).toBe('Fixture_PoC_Viewer');
        expect(data.resources).toEqual([]);
    });

    it('leaves room around the data', async () => {
        const { detail, sel } = await loadFixture();
        const sheet = toWorkbookData(detail, sel).sheets['sheet-101'];
        expect(sheet.rowCount).toBeGreaterThanOrEqual(100);
        expect(sheet.columnCount).toBeGreaterThanOrEqual(26);
    });
});

describe('summary of an opened master', () => {
    it('counts from what the server sent', async () => {
        const { detail, sel } = await loadFixture();
        const summary = ringkasMaster(detail, sel);
        expect(summary.jumlahLembar).toBe(3);
        expect(summary.lembarTersembunyi).toBe(1);
        expect(summary.selTerisi).toBe(fixture.detail.data.lembar.reduce((n, l) => n + l.jumlah_sel, 0));
        expect(summary.rumus).toBe(fixture.detail.data.lembar.reduce((n, l) => n + l.jumlah_rumus, 0));
        expect(summary.merge).toBe(1);
        expect(summary.rumusArray).toBe(0);
        // Only B13 is a formula with neither a number nor a shown text.
        expect(summary.rumusTanpaCache).toBe(1);
        expect(summary.namaTerdefinisi).toBe(0);
    });

    it('lists a sheet the server excluded as not carried', async () => {
        const { detail, sel } = await loadFixture();
        const excluded: IWorkbookDetail = {
            ...detail,
            lembar: detail.lembar.map((l) => (l.id === 102 ? { ...l, dikecualikan: true } : l)),
        };
        expect(ringkasMaster(excluded, sel).tidakTerbawa).toContainEqual(expect.objectContaining({ kode: 'dikecualikan', jumlah: 1 }));
        expect(ringkasMaster(detail, sel).tidakTerbawa.some((i) => i.kode === 'dikecualikan')).toBe(false);
    });
});

describe('master as an import result', () => {
    it('has the same shape as a local import and never asks Univer to calculate', async () => {
        const { detail, sel } = await loadFixture();
        const result = masterKeHasil(detail, sel);
        expect(result.status).toBe('ok');
        expect(result.nama).toBe('Fixture_PoC_Viewer');
        expect(result.ukuran).toBe(48210);
        expect(result.modeHitung).toBe('NO_CALCULATION');
        expect(result.data.sheetOrder).toHaveLength(3);
    });
});
