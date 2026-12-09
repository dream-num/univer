import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import { createStudioClient, parseAkunMenunggu, parseHalamanServer, parsePelanggan, parsePenggunaLab } from '../sidik/api/client';
import { isApiError } from '../sidik/api/galat';
import { JALUR_AKUN } from '../sidik/api/jalur';
import { VERSI_KLIEN } from '../sidik/api/konfigurasi';
import { createTokenStore } from '../sidik/api/sesi';

// The client of the account screens (Pengguna, Akun Menunggu, Pelanggan) against a mock. The real API is never called.

const SANDI_RAHASIA = 'Sandi-Rahasia-Uji-9137';

function penggunaServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        nama: `Pengguna ${id}`,
        email: `p${id}@lab.invalid`,
        employee_id: `E-${id}`,
        kode_teknisi: 'JO',
        role: 'teknisi',
        status: 'aktif',
        department: 'Suhu',
        organization_id: 1,
        ...ubah,
    };
}

function akunServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        name: `Pendaftar ${id}`,
        email: `d${id}@lab.invalid`,
        jenis: 'lab',
        employee_id: `E-${id}`,
        departemen: 'Mekanik',
        created_at: '2026-12-05T08:00:00+00:00',
        role: 'teknisi',
        status: 'pending',
        lewat_google: false,
        ...ubah,
    };
}

function pelangganServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        nama: `PT Uji ${id}`,
        alamat: 'Jalan Uji 1',
        contact_person: 'Budi',
        telepon: '021-123',
        email: `pt${id}@uji.invalid`,
        jumlah_alat: 3,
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
    path: string;
    search: string;
    method: string;
    headers: Record<string, string>;
    body: unknown;
}

function setup(handler: (call: ICall) => Response | Promise<Response>, onUnauthorized?: () => void) {
    const calls: ICall[] = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const call: ICall = {
            url: String(input),
            path: url.pathname,
            search: url.search,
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

async function galatDari(janji: Promise<unknown>) {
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

afterEach(() => {
    vi.restoreAllMocks();
});

describe('the paths live in one file', () => {
    it('mirrors the lab routes under /studio', () => {
        expect(JALUR_AKUN.pengguna).toBe('/studio/users');
        expect(JALUR_AKUN.penggunaSatu(4)).toBe('/studio/users/4');
        expect(JALUR_AKUN.penggunaAksi(4, 'nonaktifkan')).toBe('/studio/users/4/nonaktifkan');
        expect(JALUR_AKUN.penggunaAksi(4, 'aktifkan')).toBe('/studio/users/4/aktifkan');
        expect(JALUR_AKUN.penggunaAksi(4, 'setujui')).toBe('/studio/users/4/approve');
        expect(JALUR_AKUN.penggunaAksi(4, 'tolak')).toBe('/studio/users/4/reject');
        expect(JALUR_AKUN.penggunaAksi(4, 'resetSandi')).toBe('/studio/users/4/reset-password');
        expect(JALUR_AKUN.akunMenunggu).toBe('/studio/akun-menunggu');
        expect(JALUR_AKUN.akunMenungguAksi(9, 'setujui')).toBe('/studio/akun-menunggu/9/setujui');
        expect(JALUR_AKUN.akunMenungguAksi(9, 'tolak')).toBe('/studio/akun-menunggu/9/tolak');
        expect(JALUR_AKUN.pelanggan).toBe('/studio/customers');
        expect(JALUR_AKUN.pelangganSatu(2)).toBe('/studio/customers/2');
        expect(JALUR_AKUN.pelangganPulihkan(2)).toBe('/studio/customers/2/pulihkan');
    });
});

describe('parsers', () => {
    it('reads a lab account and keeps an unknown role or status as text', () => {
        const p = parsePenggunaLab(penggunaServer(3, { role: 'peran_baru', status: 'status_baru' }), 'data');
        expect(p).toMatchObject({ id: 3, nama: 'Pengguna 3', employee_id: 'E-3', role: 'peran_baru', status: 'status_baru', department: 'Suhu' });
    });

    it('turns missing optional account columns into null', () => {
        const p = parsePenggunaLab({ id: 1, nama: 'A', role: 'admin', status: 'aktif' }, 'data');
        expect(p.email).toBeNull();
        expect(p.employee_id).toBeNull();
        expect(p.department).toBeNull();
    });

    it('refuses an account without a name', () => {
        expect(() => parsePenggunaLab({ id: 1, role: 'admin', status: 'aktif' }, 'data')).toThrow(/tidak sesuai kontrak/);
    });

    it('reads a pending account with its kind, department and time', () => {
        const a = parseAkunMenunggu(akunServer(5, { jenis: 'pelanggan', role: 'pelanggan', lewat_google: true }), 'data');
        expect(a).toMatchObject({ id: 5, name: 'Pendaftar 5', jenis: 'pelanggan', departemen: 'Mekanik', lewat_google: true });
        expect(a.created_at).toBe('2026-12-05T08:00:00+00:00');
    });

    it('reads a customer and its equipment count', () => {
        expect(parsePelanggan(pelangganServer(2), 'data')).toMatchObject({ id: 2, nama: 'PT Uji 2', contact_person: 'Budi', jumlah_alat: 3 });
        expect(parsePelanggan({ id: 3, nama: 'PT X' }, 'data').jumlah_alat).toBeNull();
    });

    it('reads a page with and without meta', () => {
        const penuh = parseHalamanServer({ data: [pelangganServer(1)], meta: { current_page: 2, last_page: 3, total: 31, per_page: 15 } }, 1, parsePelanggan);
        expect(penuh).toMatchObject({ halaman: 2, terakhir: 3, total: 31, perHalaman: 15, adaBerikut: true });
        const polos = parseHalamanServer({ data: [] }, 4, parsePelanggan);
        expect(polos).toMatchObject({ halaman: 4, terakhir: null, total: null, adaBerikut: false });
        expect(() => parseHalamanServer({ nope: 1 }, 1, parsePelanggan)).toThrow(/pembungkus/);
        expect(() => parseHalamanServer({ data: {} }, 1, parsePelanggan)).toThrow(/bukan daftar/);
    });
});

describe('Pengguna calls', () => {
    it('sends a trimmed search text and leaves it out when empty', async () => {
        const { client, calls } = setup(() => json({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } }));
        await client.pengguna({ search: '  budi ' });
        await client.pengguna({ search: '   ' });
        expect(calls[0].search).toBe('?search=budi');
        expect(calls[1].search).toBe('');
    });

    it('lists a page with the status filter and the Studio headers', async () => {
        const { client, calls } = setup(() => json({ data: [penggunaServer(1), penggunaServer(2, { status: 'pending' })], meta: { current_page: 2, last_page: 4, total: 50 } }));
        const halaman = await client.pengguna({ status: 'pending', page: 2 });
        expect(halaman.data.map((p) => p.id)).toEqual([1, 2]);
        expect(halaman.adaBerikut).toBe(true);
        expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/studio/users', search: '?status=pending&page=2' });
        expect(calls[0].headers['X-Klien']).toBe('sidik-studio');
        expect(calls[0].headers['X-Versi-Klien']).toBe(VERSI_KLIEN);
        expect(calls[0].headers.Authorization).toBe('Bearer token-uji');
    });

    it('creates a user with the body as given', async () => {
        const { client, calls } = setup(() => json({ data: penggunaServer(9) }, 201));
        const dibuat = await client.tambahPengguna({ nama: 'Baru', email: 'b@lab.invalid', employee_id: 'E-9', role: 'teknisi', password: SANDI_RAHASIA });
        expect(dibuat.id).toBe(9);
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/users' });
        expect(calls[0].body).toEqual({ nama: 'Baru', email: 'b@lab.invalid', employee_id: 'E-9', role: 'teknisi', password: SANDI_RAHASIA });
    });

    it('updates with PUT and sends only what it is given', async () => {
        const { client, calls } = setup(() => json({ message: 'Data akun diperbarui.', data: penggunaServer(4, { role: 'admin' }) }));
        const baru = await client.ubahPengguna(4, { role: 'admin', department: null });
        expect(baru.role).toBe('admin');
        expect(calls[0]).toMatchObject({ method: 'PUT', path: '/api/studio/users/4' });
        expect(calls[0].body).toEqual({ role: 'admin', department: null });
    });

    it('switches an account off and on and returns the server sentence', async () => {
        const { client, calls } = setup((c) => json({ message: c.path.endsWith('nonaktifkan') ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.' }));
        expect(await client.nonaktifkanPengguna(4)).toBe('Akun dinonaktifkan.');
        expect(await client.aktifkanPengguna(4)).toBe('Akun diaktifkan.');
        expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/studio/users/4/nonaktifkan', 'POST /api/studio/users/4/aktifkan']);
        expect(calls[0].body).toBeUndefined();
    });

    it('approves with the chosen role and rejects without a body', async () => {
        const { client, calls } = setup(() => json({ message: 'ok', data: penggunaServer(4) }));
        await client.setujuiPengguna(4, 'admin');
        await client.tolakPengguna(4);
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/users/4/approve' });
        expect(calls[0].body).toEqual({ role: 'admin' });
        expect(calls[1]).toMatchObject({ method: 'POST', path: '/api/studio/users/4/reject' });
        expect(calls[1].body).toBeUndefined();
    });

    it('sends a new password once and returns only the sentence, whatever the server adds', async () => {
        const { client, calls } = setup(() => json({ message: 'Password akun berhasil disetel ulang.', password: SANDI_RAHASIA, data: { password: SANDI_RAHASIA } }));
        const hasil = await client.resetSandiPengguna(4, SANDI_RAHASIA);
        expect(hasil).toBe('Password akun berhasil disetel ulang.');
        expect(JSON.stringify(hasil)).not.toContain(SANDI_RAHASIA);
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/users/4/reset-password' });
        expect(calls[0].body).toEqual({ password: SANDI_RAHASIA });
        expect(calls[0].url).not.toContain(SANDI_RAHASIA);
    });

    it('never writes a password to the console, on success or on error', async () => {
        const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
        const ok = setup(() => json({ message: 'ok' }));
        await ok.client.resetSandiPengguna(4, SANDI_RAHASIA);
        const gagal = setup(() => json({ message: 'Password minimal 8 karakter.', errors: { password: ['Password minimal 8 karakter.'] } }, 422));
        const galat = await galatDari(gagal.client.resetSandiPengguna(4, SANDI_RAHASIA));
        expect(galat.status).toBe(422);
        expect(galat.message).not.toContain(SANDI_RAHASIA);
        expect(JSON.stringify(galat.errors)).not.toContain(SANDI_RAHASIA);
        for (const spy of spies) {
            expect(spy).not.toHaveBeenCalled();
        }
    });
});

describe('Akun Menunggu calls', () => {
    it('lists with search and kind and reads the page meta', async () => {
        const { client, calls } = setup(() => json({ data: [akunServer(1), akunServer(2, { jenis: 'pelanggan' })], meta: { total: 2, per_page: 20, current_page: 1, last_page: 1 } }));
        const halaman = await client.akunMenunggu({ q: '  budi ', jenis: 'pelanggan' });
        expect(halaman.data.map((a) => a.jenis)).toEqual(['lab', 'pelanggan']);
        expect(halaman).toMatchObject({ total: 2, perHalaman: 20, adaBerikut: false });
        expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/studio/akun-menunggu', search: '?q=budi&jenis=pelanggan' });
    });

    it('leaves an empty search out of the query', async () => {
        const { client, calls } = setup(() => json({ data: [] }));
        await client.akunMenunggu({ q: '   ' });
        expect(calls[0].search).toBe('');
    });

    it('approves a customer account with the company and a lab account with the role', async () => {
        const { client, calls } = setup(() => json({ message: 'Akun disetujui.' }));
        expect(await client.setujuiAkunMenunggu(7, { customer_id: 12 })).toBe('Akun disetujui.');
        await client.setujuiAkunMenunggu(8, { role: 'teknisi' });
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/akun-menunggu/7/setujui' });
        expect(calls[0].body).toEqual({ customer_id: 12 });
        expect(calls[1].body).toEqual({ role: 'teknisi' });
    });

    it('rejects with a trimmed reason, or with no body when there is none', async () => {
        const { client, calls } = setup(() => json({ message: 'Akun ditolak.' }));
        await client.tolakAkunMenunggu(7, '  data tidak lengkap ');
        await client.tolakAkunMenunggu(8, '   ');
        await client.tolakAkunMenunggu(9);
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/akun-menunggu/7/tolak' });
        expect(calls[0].body).toEqual({ alasan: 'data tidak lengkap' });
        expect(calls[1].body).toBeUndefined();
        expect(calls[2].body).toBeUndefined();
    });
});

describe('Pelanggan calls', () => {
    it('lists with search and page', async () => {
        const { client, calls } = setup(() => json({ data: [pelangganServer(1)], meta: { current_page: 1, last_page: 2, total: 20 } }));
        const halaman = await client.pelanggan({ search: ' uji ', page: 1 });
        expect(halaman.data[0].nama).toBe('PT Uji 1');
        expect(halaman.adaBerikut).toBe(true);
        expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/studio/customers', search: '?search=uji&page=1' });
    });

    it('creates, updates with PUT, deletes and restores', async () => {
        const { client, calls } = setup((c) => {
            if (c.method === 'DELETE') {
                return json({ message: 'Pelanggan dihapus.' });
            }
            if (c.path.endsWith('pulihkan')) {
                return json({ message: 'Pelanggan dipulihkan.' });
            }
            return json({ data: pelangganServer(5) }, c.method === 'POST' ? 201 : 200);
        });
        expect((await client.tambahPelanggan({ nama: 'PT Baru' })).id).toBe(5);
        await client.ubahPelanggan(5, { alamat: null });
        expect(await client.hapusPelanggan(5)).toBe('Pelanggan dihapus.');
        expect(await client.pulihkanPelanggan(5)).toBe('Pelanggan dipulihkan.');
        expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
            'POST /api/studio/customers',
            'PUT /api/studio/customers/5',
            'DELETE /api/studio/customers/5',
            'POST /api/studio/customers/5/pulihkan',
        ]);
        expect(calls[0].body).toEqual({ nama: 'PT Baru' });
        expect(calls[1].body).toEqual({ alamat: null });
    });

    it('passes the 422 of a delete (equipment still there) through in the words of the server', async () => {
        const kata = 'Pelanggan ini masih punya alat terdaftar. Pindahin atau hapus alatnya dulu.';
        const { client } = setup(() => json({ message: kata }, 422));
        const galat = await galatDari(client.hapusPelanggan(5));
        expect(galat.status).toBe(422);
        expect(galat.message).toBe(kata);
    });
});

describe('errors of the account calls', () => {
    it('reads the seconds of Retry-After on a 429', async () => {
        const { client } = setup(() => json({ message: 'Too Many Attempts.' }, 429, { 'Retry-After': '30' }));
        const galat = await galatDari(client.setujuiAkunMenunggu(1, { role: 'admin' }));
        expect(galat.status).toBe(429);
        expect(galat.retryAfterDetik).toBe(30);
    });

    it('marks a 426 as an outdated Studio and keeps the minimum version', async () => {
        const { client } = setup(() => json({ message: 'Perbarui.', kode: 'klien_kedaluwarsa', versi_minimum: '0.2.0' }, 426));
        const galat = await galatDari(client.pengguna());
        expect(galat.klienKedaluwarsa).toBe(true);
        expect(galat.versiMinimum).toBe('0.2.0');
    });

    it('clears the token and tells the shell on a 401', async () => {
        const onUnauthorized = vi.fn();
        const { client, tokenStore } = setup(() => json({ message: 'Unauthenticated.' }, 401), onUnauthorized);
        const galat = await galatDari(client.akunMenunggu());
        expect(galat.status).toBe(401);
        expect(tokenStore.get()).toBeNull();
        expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });

    it('keeps the per-field messages of a 422', async () => {
        const { client } = setup(() => json({ message: 'x', errors: { email: ['Email ini sudah terdaftar.'] } }, 422));
        const galat = await galatDari(client.ubahPengguna(1, { email: 'a@b.invalid' }));
        expect(galat.errors).toEqual({ email: ['Email ini sudah terdaftar.'] });
    });

    it('says a network failure is a network failure', async () => {
        const tokenStore = createTokenStore(memoryStorage());
        const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl: (async () => Promise.reject(new TypeError('gagal'))) as typeof fetch });
        expect((await galatDari(client.pelanggan())).kind).toBe('jaringan');
    });

    it('refuses an answer that does not match the contract', async () => {
        const { client } = setup(() => json({ data: [{ id: 'bukan angka', nama: 'A' }] }));
        const galat = await galatDari(client.pelanggan());
        expect(galat.kind).toBe('kontrak');
    });
});
