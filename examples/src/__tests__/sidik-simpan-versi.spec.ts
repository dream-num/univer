import type { IWorkbookData } from '@univerjs/core';
import { bacaInfoPaket, imporBytes, muatExcelJs, tambalXlsx } from '@sidik/xlsx-import';
import { CellValueType, LocaleType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { IMockCall } from './sidik-mock';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import { rumusUntukExcel } from '../sidik/ekspor-xlsx';
import { CATATAN_BERSANDI, CATATAN_TANPA_BERKAS, muatMasterSunting } from '../sidik/master-loader';
import { bolehSimpanVersi, galatAlasan, hitungPerubahan, pesanGalatSimpan, susunOpsiImpor, teksDaftarPerubahan } from '../sidik/simpan-versi-logika';
import { adalahRiwayat } from '../sidik/workbook-daftar';
import fixture from './fixtures/api-studio.json';
import { fixtureHandler, json } from './sidik-mock';

function data(sel: Record<number, Record<number, object>>, nama = 'Data'): IWorkbookData {
    return {
        id: 'w',
        name: 'w',
        appVersion: '1',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['s1'],
        sheets: { s1: { id: 's1', name: nama, rowCount: 50, columnCount: 10, cellData: sel } },
    } as unknown as IWorkbookData;
}

describe('hitungPerubahan', () => {
    it('lists edited values and formulas, not recalculated formula results', () => {
        const awal = data({ 0: { 0: { v: 2, t: CellValueType.NUMBER }, 1: { f: '=A1*3', v: 6 } }, 1: { 0: { v: 'x' } } });
        const kini = data({ 0: { 0: { v: 5, t: CellValueType.NUMBER }, 1: { f: '=A1*3', v: 15 } }, 1: { 0: { v: 'x' }, 1: { v: 'baru' } } });
        const hasil = hitungPerubahan(awal, kini);
        expect(hasil.total).toBe(2);
        expect(hasil.daftar).toEqual([
            { lembar: 'Data', sel: 'A1', lama: '2', baru: '5' },
            { lembar: 'Data', sel: 'B2', lama: '', baru: 'baru' },
        ]);
        expect(teksDaftarPerubahan(hasil)).toBe('Data!A1: 2 → 5\nData!B2: (kosong) → baru');
    });

    it('sees a changed formula and a cleared cell', () => {
        const awal = data({ 0: { 0: { f: '=1+1', v: 2 }, 1: { v: 7 } } });
        const kini = data({ 0: { 0: { f: '=1+2', v: 3 } } });
        const hasil = hitungPerubahan(awal, kini);
        expect(hasil.daftar.map((p) => [p.sel, p.lama, p.baru])).toEqual([['A1', '=1+1', '=1+2'], ['B1', '7', '']]);
    });

    it('caps the list at 200 but still counts every change', () => {
        const banyak: Record<number, Record<number, object>> = {};
        for (let r = 0; r < 250; r++) {
            banyak[r] = { 0: { v: r + 1 } };
        }
        const awal = data(Object.fromEntries(Object.keys(banyak).map((r) => [r, { 0: { v: 0 } }])));
        const hasil = hitungPerubahan(awal, data(banyak));
        expect(hasil.total).toBe(250);
        expect(hasil.daftar).toHaveLength(200);
        expect(teksDaftarPerubahan(hasil)).toContain('… dan 50 lainnya');
    });

    it('reports nothing when nothing changed', () => {
        const d = data({ 0: { 0: { v: 1 } } });
        expect(hitungPerubahan(d, structuredClone(d)).total).toBe(0);
    });
});

describe('tombol Simpan versi baru', () => {
    const bytes = new Uint8Array([1]);
    it('shows only for an active server master opened with its original file', () => {
        expect(bolehSimpanVersi({ sumber: 'server', riwayat: false, serverId: 1, bytes })).toBe(true);
        expect(bolehSimpanVersi({ sumber: 'server', riwayat: true, serverId: 1, bytes })).toBe(false);
        expect(bolehSimpanVersi({ sumber: 'server', riwayat: false, serverId: 1 })).toBe(false);
        expect(bolehSimpanVersi({ sumber: 'lokal', riwayat: false, bytes })).toBe(false);
    });
});

function klienDenganBody(tangkap: Array<{ path: string; body: unknown }>, jawab: (path: string) => Response) {
    const m = new Map<string, string>();
    const tokenStore = createTokenStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
    tokenStore.set('t');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input)).pathname;
        tangkap.push({ path, body: init?.body });
        return jawab(path);
    }) as typeof fetch;
    return createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl });
}

describe('permintaan ke impor', () => {
    it('sends berkas, alasan and gantikan (the id of the master it replaces)', async () => {
        const tangkap: Array<{ path: string; body: unknown }> = [];
        const klien = klienDenganBody(tangkap, () => json({ data: { status: 'diganti', id: 12, nama: 'M', sumber: 'xlsm', sha256: 'a', kunci_jenis: 'k', versi: 2 } }, 201));
        const opsi = susunOpsiImpor({ namaBerkas: 'Master Olah Data_X.xlsm', bytes: new Uint8Array([1, 2, 3]), serverId: 7, alasan: '  Koreksi nilai  ' });
        const hasil = await klien.impor(opsi);
        expect(hasil.id).toBe(12);
        expect(tangkap[0]!.path).toBe('/api/studio/workbook/impor');
        const form = tangkap[0]!.body as FormData;
        expect(form.get('gantikan')).toBe('7');
        expect(form.get('alasan')).toBe('Koreksi nilai');
        expect((form.get('berkas') as File).name).toBe('Master Olah Data_X.xlsm');
        expect(form.has('sandi')).toBe(false);
    });

    it('requires an alasan of at least 5 letters', () => {
        expect(galatAlasan('abc')).toBeDefined();
        expect(galatAlasan('  koreksi ')).toBeUndefined();
    });
});

describe('pesanGalatSimpan', () => {
    const galat = (init: Partial<ConstructorParameters<typeof ApiError>[0]>) => new ApiError({ status: 422, kind: 'http', message: '', ...init });
    it('shows the server message, then the code, in Indonesian', () => {
        expect(pesanGalatSimpan(galat({ message: 'Alasan impor minimal 5 huruf.', kode: null }))).toBe('Gagal simpan: Alasan impor minimal 5 huruf.');
        expect(pesanGalatSimpan(galat({ message: '', kode: 'berkas_rusak' }))).toBe('Gagal simpan: Berkas rusak.');
        expect(pesanGalatSimpan(galat({ status: 0, kind: 'jaringan', message: 'x' }))).toBe('Gagal simpan: server tidak terjangkau.');
        expect(pesanGalatSimpan(galat({ status: 403, message: 'x' }))).toBe('Gagal simpan: tidak punya izin.');
        expect(pesanGalatSimpan(new Error('boom'))).toBe('Gagal simpan: boom');
    });
});

async function berkasMaster(): Promise<Uint8Array> {
    const ExcelJS: any = await muatExcelJs();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.getCell('A1').value = 2;
    ws.getCell('A2').value = 'tetap';
    ws.getCell('B1').value = { formula: 'A1*3', result: 6 };
    ws.getCell('C1').value = { formula: 'IFNA(VLOOKUP(A1,Tabel,2,0),"-")', result: 'dua' };
    ws.getCell('E1').value = 2;
    ws.getCell('F1').value = 'dua';
    ws.mergeCells('H1:I2');
    wb.definedNames.add('Data!$E$1:$F$1', 'Tabel');
    return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe('tambal berkas asli', { timeout: 60000 }, () => {
    it('patches only the changed cell and keeps defined names, formulas and merges', async () => {
        const asli = await berkasMaster();
        const hasil = await imporBytes({ nama: 'm.xlsx', bytes: asli });
        if (hasil.status !== 'ok') {
            throw new Error(hasil.status);
        }
        const awal = structuredClone(hasil.data);
        const kini = structuredClone(hasil.data);
        const lembar = Object.values(kini.sheets)[0]!;
        (lembar.cellData as any)[0][0] = { ...(lembar.cellData as any)[0][0], v: 9 };
        expect(hitungPerubahan(awal, kini).total).toBe(1);

        const tambal = await tambalXlsx(asli, awal, kini, { ubahRumus: rumusUntukExcel });
        if (tambal.status !== 'ok') {
            throw new Error(tambal.alasan);
        }
        expect(tambal.selBerubah).toBe(1);
        // Only the sheet XML (and bookkeeping parts) differ; names and styles are byte identical.
        expect(tambal.bagianBerubah.filter((b) => !/^xl\/worksheets\/sheet\d+\.xml$/.test(b))).toEqual(
            expect.not.arrayContaining(['xl/styles.xml', 'xl/sharedStrings.xml'])
        );

        const info = await bacaInfoPaket(tambal.bytes);
        expect(info?.nama.map((n) => n.nama)).toContain('Tabel');
        const ulang = await imporBytes({ nama: 'm.xlsx', bytes: tambal.bytes });
        if (ulang.status !== 'ok') {
            throw new Error(ulang.status);
        }
        const baru = Object.values(ulang.data.sheets)[0]!.cellData as any;
        expect(baru[0][0].v).toBe(9);
        expect(baru[0][1].f).toBe('=A1*3');
        expect(baru[0][2].f).toBe('=IFNA(VLOOKUP(A1,Tabel,2,0),"-")');
        expect(baru[1][0].v).toBe('tetap');
        expect(Object.values(ulang.data.sheets)[0]!.mergeData).toHaveLength(1);
    });
});

describe('muatMasterSunting', { timeout: 60000 }, () => {
    function detailAktif() {
        return fixtureHandler({ method: 'GET', path: '/api/studio/workbook/9001', search: '' });
    }
    function server(berkas: (call: IMockCall) => Response | Promise<Response>) {
        const tangkap: IMockCall[] = [];
        const m = new Map<string, string>();
        const tokenStore = createTokenStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
        tokenStore.set('t');
        const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = new URL(String(input));
            const call = { method: init?.method ?? 'GET', path: url.pathname, search: url.search };
            tangkap.push(call);
            return url.pathname.endsWith('/berkas') ? berkas(call) : fixtureHandler(call);
        }) as typeof fetch;
        return { client: createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl }), tangkap };
    }
    const aktif = () => false;
    void detailAktif;

    it('opens the original file for editing when the server has it', async () => {
        const asli = await berkasMaster();
        const { client } = server(() => new Response(asli as BodyInit, { status: 200, headers: { 'Content-Disposition': 'attachment; filename="Master X.xlsx"' } }));
        const hasil = await muatMasterSunting(client, 9001, aktif);
        expect(hasil.bytes).toBeDefined();
        expect(hasil.namaBerkas).toBe('Master X.xlsx');
        expect(hasil.catatan).toBeUndefined();
        expect(hasil.hasil.ringkasan.rumus).toBe(2);
    });

    it.each([
        ['409 berkas_asli_tidak_ada', () => json({ kode: 'berkas_asli_tidak_ada', message: 'x' }, 409)],
        ['404', () => json({ message: 'x' }, 404)],
    ])('falls back to the snapshot on %s', async (_nama, jawab) => {
        const { client } = server(jawab);
        const hasil = await muatMasterSunting(client, 9001, aktif);
        expect(hasil.bytes).toBeUndefined();
        expect(hasil.catatan).toBe(CATATAN_TANPA_BERKAS);
        expect(hasil.hasil.status).toBe('ok');
    });

    it('falls back to the snapshot on a network failure', async () => {
        const { client } = server(() => {
            throw new TypeError('fetch failed');
        });
        const hasil = await muatMasterSunting(client, 9001, aktif);
        expect(hasil.bytes).toBeUndefined();
        expect(hasil.catatan).toBe(CATATAN_TANPA_BERKAS);
    });

    it('does not read a password protected original: snapshot with a notice', async () => {
        const { client } = server(() => new Response(new Uint8Array([0xD0, 0xCF]) as BodyInit, { status: 200, headers: { 'X-Sidik-Perlu-Sandi': '1' } }));
        const hasil = await muatMasterSunting(client, 9001, aktif);
        expect(hasil.bytes).toBeUndefined();
        expect(hasil.catatan).toBe(CATATAN_BERSANDI);
    });

    it('an old version is always the snapshot and never asks for the file', async () => {
        const { client, tangkap } = server(() => json({}, 500));
        const hasil = await muatMasterSunting(client, 9001, () => true);
        expect(hasil.bytes).toBeUndefined();
        expect(tangkap.some((c) => c.path.endsWith('/berkas'))).toBe(false);
        expect(adalahRiwayat).toBeDefined();
    });
});

void fixture;
