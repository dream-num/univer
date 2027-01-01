import { describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../sidik/api/galat';
import type { IMinimalStorage } from '../sidik/api/sesi';
import { createStudioClient, parseAlat, parseHalamanAlat } from '../sidik/api/client';
import { bacaRetryAfter, isApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';

// The equipment client against a mock fetch. The real API is never called.

function alatServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        nama_alat: `Alat uji ${id}`,
        serial_number: `SN-${id}`,
        kategori: 'SUHU',
        merk: 'Merek Uji',
        pelanggan: { id: 7, nama: 'PT Contoh Uji', alamat: 'Jalan Uji 1' },
        tanggal_kalibrasi_terakhir: '2026-10-01',
        tanggal_jatuh_tempo: '2027-10-01',
        status: 'aktif',
        model: 'M-1',
        no_identifikasi: 'ID-1',
        range_min: '0.00000000',
        range_max: 100,
        satuan: 'C',
        rentang_ukur: '0 - 100 C',
        resolusi: '0.10000000',
        resolusi_rentang: [{ maks: 100, resolusi: 0.1, satuan: 'C' }],
        toleransi: 0.5,
        lokasi: 'Ruang A',
        nama_alat_kemampuan: null,
        ...ubah,
    };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

interface ICall {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
}

function setup(handler: (call: ICall) => Response | Promise<Response>, onUnauthorized?: () => void) {
    const calls: ICall[] = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const call: ICall = {
            url: String(input),
            method: init?.method ?? 'GET',
            headers: (init?.headers ?? {}) as Record<string, string>,
            body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        };
        calls.push(call);
        return handler(call);
    }) as typeof fetch;
    const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl, onUnauthorized });
    return { client, calls, tokenStore };
}

async function galatDari(janji: Promise<unknown>): Promise<ApiError> {
    try {
        await janji;
    } catch (e) {
        if (isApiError(e)) {
            return e;
        }
        throw e;
    }
    throw new Error('seharusnya galat');
}

describe('parseAlat', () => {
    it('reads every column of the contract', () => {
        const alat = parseAlat(alatServer(5), 'data');
        expect(alat).toMatchObject({
            id: 5,
            nama_alat: 'Alat uji 5',
            serial_number: 'SN-5',
            kategori: 'SUHU',
            status: 'aktif',
            rentang_ukur: '0 - 100 C',
            nama_alat_kemampuan: null,
        });
        expect(alat.pelanggan).toEqual({ id: 7, nama: 'PT Contoh Uji', alamat: 'Jalan Uji 1' });
        expect(alat.resolusi_rentang).toEqual([{ maks: 100, resolusi: 0.1, satuan: 'C' }]);
    });

    it('keeps a number as the server sent it, string or number, and never calculates', () => {
        const alat = parseAlat(alatServer(5), 'data');
        expect(alat.range_min).toBe('0.00000000');
        expect(alat.range_max).toBe(100);
        expect(alat.resolusi).toBe('0.10000000');
        expect(alat.toleransi).toBe(0.5);
    });

    it('turns missing optional columns into null', () => {
        const alat = parseAlat({ id: 1, nama_alat: 'A', serial_number: 'S' }, 'data');
        expect(alat.merk).toBeNull();
        expect(alat.pelanggan).toBeNull();
        expect(alat.range_min).toBeNull();
        expect(alat.resolusi_rentang).toBeNull();
        expect(alat.rentang_ukur).toBeNull();
    });

    it('shows a range text that is not text as JSON, since the contract names no shape', () => {
        const alat = parseAlat(alatServer(5, { rentang_ukur: { min: 0, maks: 100 } }), 'data');
        expect(alat.rentang_ukur).toBe('{"min":0,"maks":100}');
    });

    it('refuses an answer without id, name or serial number', () => {
        expect(() => parseAlat({ nama_alat: 'A', serial_number: 'S' }, 'data')).toThrow(/data\.id/);
        expect(() => parseAlat({ id: 1, serial_number: 'S' }, 'data')).toThrow(/nama_alat/);
        expect(() => parseAlat({ id: 1, nama_alat: 'A' }, 'data')).toThrow(/serial_number/);
        expect(() => parseAlat('bukan objek', 'data')).toThrow(/bukan objek/);
    });

    it('refuses a number column that is neither a number nor a string', () => {
        expect(() => parseAlat(alatServer(5, { resolusi: { a: 1 } }), 'data')).toThrow(/resolusi bukan angka/);
    });
});

describe('parseHalamanAlat', () => {
    it('reads the page position from meta', () => {
        const halaman = parseHalamanAlat({
            data: [alatServer(1), alatServer(2)],
            links: { next: 'http://x/api/studio/equipments?page=3' },
            meta: { current_page: 2, last_page: 3, total: 33, per_page: 15 },
        }, 1);
        expect(halaman.data).toHaveLength(2);
        expect(halaman).toMatchObject({ halaman: 2, terakhir: 3, total: 33, perHalaman: 15, adaBerikut: true });
    });

    it('says there is no next page on the last page', () => {
        const halaman = parseHalamanAlat({ data: [alatServer(1)], meta: { current_page: 3, last_page: 3, total: 33, per_page: 15 } }, 3);
        expect(halaman.adaBerikut).toBe(false);
    });

    it('falls back to the next link, and to the asked page, when meta is missing', () => {
        const ada = parseHalamanAlat({ data: [alatServer(1)], links: { next: 'http://x?page=2' } }, 1);
        expect(ada).toMatchObject({ halaman: 1, terakhir: null, total: null, adaBerikut: true });
        const tidak = parseHalamanAlat({ data: [alatServer(1)], links: { next: null } }, 4);
        expect(tidak).toMatchObject({ halaman: 4, adaBerikut: false });
    });

    it('accepts an empty list', () => {
        const halaman = parseHalamanAlat({ data: [], links: {}, meta: { current_page: 1, last_page: 1, total: 0, per_page: 15 } }, 1);
        expect(halaman.data).toEqual([]);
        expect(halaman).toMatchObject({ total: 0, adaBerikut: false });
    });

    it('refuses an answer where data is not a list, or has no data', () => {
        expect(() => parseHalamanAlat({ data: { id: 1 } }, 1)).toThrow(/bukan daftar/);
        expect(() => parseHalamanAlat({ meta: {} }, 1)).toThrow(/pembungkus/);
    });

    it('names the row that has a wrong shape', () => {
        expect(() => parseHalamanAlat({ data: [alatServer(1), { id: 'dua' }] }, 1)).toThrow(/data\[1\]/);
    });
});

describe('client: alat', () => {
    it('lists one page with the Studio headers and the token', async () => {
        const { client, calls } = setup(() => json({ data: [alatServer(1)], links: {}, meta: { current_page: 2, last_page: 2, total: 16, per_page: 15 } }));
        const halaman = await client.alat({ page: 2, per_page: 15, search: 'suhu uji' });
        expect(halaman.data).toHaveLength(1);
        expect(calls).toHaveLength(1);
        expect(calls[0].method).toBe('GET');
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/equipments?search=suhu%20uji&page=2&per_page=15');
        expect(calls[0].headers['X-Klien']).toBe('sidik-studio');
        expect(calls[0].headers.Authorization).toBe('Bearer token-uji');
        expect(calls[0].headers.Accept).toBe('application/json');
        expect(calls[0].body).toBeUndefined();
    });

    it('leaves out the query that is empty', async () => {
        const { client, calls } = setup(() => json({ data: [] }));
        await client.alat({ search: '' });
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/equipments');
    });

    it('reads one equipment from its own route', async () => {
        const { client, calls } = setup(() => json({ data: alatServer(9) }));
        const alat = await client.detailAlat(9);
        expect(alat.id).toBe(9);
        expect(calls[0]).toMatchObject({ method: 'GET', url: 'http://localhost:8000/api/studio/equipments/9' });
    });

    it('posts a new equipment and returns what the server stored', async () => {
        const { client, calls } = setup((call) => json({ data: alatServer(10, { nama_alat: (call.body as { nama_alat: string }).nama_alat }) }, 201));
        const isi = { nama_alat: 'Termometer baru', serial_number: 'SN-NEW', kategori: 'SUHU', pelanggan_id: 7 };
        const alat = await client.tambahAlat(isi);
        expect(alat).toMatchObject({ id: 10, nama_alat: 'Termometer baru' });
        expect(calls[0]).toMatchObject({ method: 'POST', url: 'http://localhost:8000/api/studio/equipments', body: isi });
        expect(calls[0].headers['Content-Type']).toBe('application/json');
    });

    it('patches only the columns it is given, and sends null to clear a column', async () => {
        const { client, calls } = setup(() => json({ data: alatServer(10, { lokasi: null }) }));
        await client.ubahAlat(10, { lokasi: null });
        expect(calls[0]).toMatchObject({ method: 'PATCH', url: 'http://localhost:8000/api/studio/equipments/10', body: { lokasi: null } });
        expect(Object.keys(calls[0].body as object)).toEqual(['lokasi']);
    });

    it('deletes and returns the sentence of the server', async () => {
        const { client, calls } = setup(() => json({ message: 'Alat dihapus.' }));
        await expect(client.hapusAlat(10)).resolves.toBe('Alat dihapus.');
        expect(calls[0]).toMatchObject({ method: 'DELETE', url: 'http://localhost:8000/api/studio/equipments/10' });
        expect(calls[0].body).toBeUndefined();
    });

    it('accepts an empty answer to a delete', async () => {
        const { client } = setup(() => new Response('', { status: 200 }));
        await expect(client.hapusAlat(10)).resolves.toBe('');
    });

    it('refuses a success answer without the data wrapper', async () => {
        const { client } = setup(() => json(alatServer(1), 201));
        const galat = await galatDari(client.tambahAlat({ nama_alat: 'A' }));
        expect(galat.kind).toBe('kontrak');
    });
});

describe('client: galat alat', () => {
    it('reads a 422 with the sentence and the per-field messages as the server sent them', async () => {
        const { client } = setup(() => json({
            message: 'Nomor seri sudah dipakai.',
            errors: { serial_number: ['Nomor seri sudah dipakai.'], kategori: ['Kategori tidak dikenal.', 'Kategori tidak aktif.'] },
        }, 422));
        const galat = await galatDari(client.tambahAlat({ nama_alat: 'A' }));
        expect(galat).toMatchObject({ status: 422, kind: 'http', message: 'Nomor seri sudah dipakai.' });
        expect(galat.fieldMessages()).toEqual([
            ['serial_number', 'Nomor seri sudah dipakai.'],
            ['kategori', 'Kategori tidak dikenal.'],
            ['kategori', 'Kategori tidak aktif.'],
        ]);
    });

    it('clears the token and tells the shell on a 401', async () => {
        const onUnauthorized = vi.fn();
        const { client, tokenStore } = setup(() => json({ message: 'Unauthenticated.' }, 401), onUnauthorized);
        const galat = await galatDari(client.alat());
        expect(galat.status).toBe(401);
        expect(tokenStore.get()).toBeNull();
        expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });

    it('keeps the token on a 403 and carries the machine code', async () => {
        const onUnauthorized = vi.fn();
        const { client, tokenStore } = setup(() => json({ message: 'Token ini bukan token Studio.', kode: 'bukan_token_studio' }, 403), onUnauthorized);
        const galat = await galatDari(client.ubahAlat(1, { lokasi: 'X' }));
        expect(galat).toMatchObject({ status: 403, kode: 'bukan_token_studio' });
        expect(tokenStore.get()).toBe('token-uji');
        expect(onUnauthorized).not.toHaveBeenCalled();
    });

    it('reads a 403 that has no code (the account is not Super Admin)', async () => {
        const { client } = setup(() => json({ message: 'Kamu nggak punya akses ke sini.' }, 403));
        const galat = await galatDari(client.alat());
        expect(galat).toMatchObject({ status: 403, kode: null, message: 'Kamu nggak punya akses ke sini.' });
    });

    it('reads a 404 whose body is not JSON', async () => {
        const { client } = setup(() => new Response('<html>tidak ada</html>', { status: 404 }));
        const galat = await galatDari(client.hapusAlat(99));
        expect(galat).toMatchObject({ status: 404, kind: 'http' });
        expect(galat.message).toContain('404');
    });

    it('reads the seconds of Retry-After on a 429', async () => {
        const { client } = setup(() => json({ message: 'Too Many Attempts.' }, 429, { 'Retry-After': '42' }));
        const galat = await galatDari(client.tambahAlat({ nama_alat: 'A' }));
        expect(galat).toMatchObject({ status: 429, retryAfterDetik: 42 });
    });

    it('has no Retry-After seconds when the header is missing or a date', async () => {
        const { client } = setup(() => json({ message: 'Too Many Attempts.' }, 429));
        expect((await galatDari(client.alat())).retryAfterDetik).toBeNull();
        expect(bacaRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
        expect(bacaRetryAfter('')).toBeNull();
        expect(bacaRetryAfter(' 30 ')).toBe(30);
        expect(bacaRetryAfter(null)).toBeNull();
    });

    it('reports a network failure as kind jaringan', async () => {
        const { client } = setup(() => {
            throw new TypeError('Failed to fetch');
        });
        const galat = await galatDari(client.alat());
        expect(galat).toMatchObject({ status: 0, kind: 'jaringan' });
    });

    it('reports a server error', async () => {
        const { client } = setup(() => json({ message: 'Server Error' }, 500));
        expect((await galatDari(client.alat())).status).toBe(500);
    });
});
