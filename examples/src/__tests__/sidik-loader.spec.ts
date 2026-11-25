import { describe, expect, it } from 'vitest';
import type { IMockCall } from './sidik-mock';
import { ApiError } from '../sidik/api/galat';
import { BARIS_PER_PERMINTAAN, muatMaster } from '../sidik/master-loader';
import fixture from './fixtures/api-studio.json';
import { fixtureHandler, json, mockClient } from './sidik-mock';

// Paging is tested with a synthetic server that clips ranges the way the API does (limit 500 rows).

const BESAR = 1200;

function detailBesar() {
    const detail = structuredClone(fixture.detail);
    for (const meta of detail.data.lembar) {
        if (meta.id === 101) {
            meta.jumlah_baris = BESAR;
        }
        if (meta.id === 102) {
            meta.dikecualikan = true;
        }
    }
    return detail;
}

function sel(row: number) {
    return { a: `A${row}`, b: row, k: 1, t: 'n', n: row, s: String(row), r: null, f: null, g: null };
}

function serverBesar(call: IMockCall): Response {
    if (call.path === '/api/studio/workbook/9001') {
        return json(detailBesar());
    }
    if (call.path === '/api/studio/workbook/9001/lembar/101') {
        const query = new URLSearchParams(call.search);
        const dari = Number(query.get('baris_dari'));
        const sampai = Math.min(Number(query.get('baris_sampai')), dari + BARIS_PER_PERMINTAAN - 1);
        const rows = [];
        for (let r = dari; r <= Math.min(sampai, BESAR); r++) {
            rows.push(sel(r));
        }
        return json({ data: { sel: rows, baris_dari: dari, baris_sampai: sampai, jumlah_baris: BESAR } });
    }
    return fixtureHandler(call);
}

function lembarCalls(calls: IMockCall[], sheetId: number): IMockCall[] {
    return calls.filter((c) => c.path === `/api/studio/workbook/9001/lembar/${sheetId}`);
}

describe('muatMaster', () => {
    it('reads one page per sheet when a sheet is small', async () => {
        const { client, calls } = mockClient();
        const result = await muatMaster(client, 9001);
        expect(result.status).toBe('ok');
        expect(result.nama).toBe('Fixture_PoC_Viewer');
        expect(calls.filter((c) => c.path === '/api/studio/workbook/9001')).toHaveLength(1);
        for (const id of [101, 102, 103]) {
            expect(lembarCalls(calls, id)).toHaveLength(1);
        }
        expect(calls.every((c) => c.method === 'GET')).toBe(true);
    });

    it('reads every page of a long sheet, 500 rows at a time', async () => {
        const { client, calls } = mockClient(serverBesar);
        const result = await muatMaster(client, 9001);
        const pages = lembarCalls(calls, 101);
        expect(pages.map((c) => c.search)).toEqual([
            '?baris_dari=1&baris_sampai=500',
            '?baris_dari=501&baris_sampai=1000',
            '?baris_dari=1001&baris_sampai=1500',
        ]);
        const cells = result.data.sheets['sheet-101'].cellData;
        expect(Object.keys(cells ?? {})).toHaveLength(BESAR);
        expect(cells?.[0]?.[0]?.v).toBe(1);
        expect(cells?.[499]?.[0]?.v).toBe(500);
        expect(cells?.[500]?.[0]?.v).toBe(501);
        expect(cells?.[BESAR - 1]?.[0]?.v).toBe(BESAR);
    });

    it('does not request a sheet the server excluded', async () => {
        const { client, calls } = mockClient(serverBesar);
        const result = await muatMaster(client, 9001);
        expect(lembarCalls(calls, 102)).toHaveLength(0);
        expect(result.ringkasan.tidakTerbawa.some((i) => i.kode === 'dikecualikan')).toBe(true);
        expect(result.data.sheetOrder).toContain('sheet-102');
    });

    it('stops with a contract error when the server does not move forward', async () => {
        const { client, calls } = mockClient((call) => {
            if (call.path === '/api/studio/workbook/9001/lembar/101') {
                return json({ data: { sel: [], baris_dari: 1, baris_sampai: 0, jumlah_baris: BESAR } });
            }
            return serverBesar(call);
        });
        const error = await muatMaster(client, 9001).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ kind: 'kontrak' });
        expect((error as Error).message).toContain('tidak maju');
        expect(lembarCalls(calls, 101)).toHaveLength(1);
    });

    it('passes a server error on a page up to the caller and stops reading', async () => {
        const { client, calls } = mockClient((call) => {
            if (call.path === '/api/studio/workbook/9001/lembar/101') {
                return json({ message: 'Not found' }, 404);
            }
            return serverBesar(call);
        });
        await expect(muatMaster(client, 9001)).rejects.toMatchObject({ kind: 'http', status: 404 });
        expect(lembarCalls(calls, 103)).toHaveLength(0);
    });

    it('passes an expired session on the detail call up to the caller', async () => {
        const { client, calls } = mockClient(() => json({ message: 'Unauthenticated.' }, 401));
        await expect(muatMaster(client, 9001)).rejects.toMatchObject({ status: 401 });
        expect(calls).toHaveLength(1);
    });
});
