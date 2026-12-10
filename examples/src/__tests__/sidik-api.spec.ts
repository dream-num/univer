import { describe, expect, it, vi } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import { createStudioClient, HEADER_KLIEN, HEADER_VERSI_KLIEN, normalizeBaseUrl, PESAN_PERBARUI_STUDIO } from '../sidik/api/client';
import { isApiError } from '../sidik/api/galat';
import { ALAMAT_API_BAWAAN, alamatApi, VERSI_KLIEN } from '../sidik/api/konfigurasi';
import { createTokenStore } from '../sidik/api/sesi';
import fixture from './fixtures/api-studio.json';

// All requests go to a mock fetch built from the fixture. The real API is never called.

interface ICall {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: BodyInit | null | undefined;
}

type Handler = (call: ICall) => Response | Promise<Response>;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

function setup(handler: Handler, token: string | null = null) {
    const calls: ICall[] = [];
    const storage = memoryStorage();
    const tokenStore = createTokenStore(storage);
    if (token !== null) {
        tokenStore.set(token);
    }
    const onUnauthorized = vi.fn();
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const call: ICall = {
            url: String(input),
            method: init?.method ?? 'GET',
            headers: { ...(init?.headers as Record<string, string> | undefined) },
            body: init?.body,
        };
        calls.push(call);
        return handler(call);
    }) as typeof fetch;
    const client = createStudioClient({ baseUrl: 'http://localhost:8000/', tokenStore, fetchImpl, onUnauthorized });
    return { client, calls, storage, tokenStore, onUnauthorized };
}

describe('token store', () => {
    it('keeps the token in sessionStorage-like storage and memory, never localStorage', () => {
        const storage = memoryStorage();
        const store = createTokenStore(storage);
        store.set('abc');
        expect(store.get()).toBe('abc');
        expect(storage.data.get('studio.token')).toBe('abc');
        // A fresh store (same tab reload) reads it back.
        expect(createTokenStore(storage).get()).toBe('abc');
        store.clear();
        expect(store.get()).toBeNull();
        expect(storage.data.size).toBe(0);
    });

    it('falls back to memory when storage throws', () => {
        const broken: IMinimalStorage = {
            getItem: () => {
                throw new Error('blocked');
            },
            setItem: () => {
                throw new Error('blocked');
            },
            removeItem: () => {
                throw new Error('blocked');
            },
        };
        const store = createTokenStore(broken);
        store.set('x');
        expect(store.get()).toBe('x');
        store.clear();
        expect(store.get()).toBeNull();
    });
});

describe('configuration', () => {
    it('uses the production address when VITE_SIDIK_API is not set', () => {
        expect(alamatApi()).toBe(ALAMAT_API_BAWAAN);
        expect(ALAMAT_API_BAWAAN).toBe('https://sidik-calibration-api.onrender.com');
    });

    it('strips trailing slashes from the base URL', () => {
        expect(normalizeBaseUrl(' http://localhost:8000/// ')).toBe('http://localhost:8000');
    });
});

describe('login and session', () => {
    it('logs in with the Studio client headers, no token, and returns the token', async () => {
        const { client, calls } = setup(() => json(fixture.login));
        const hasil = await client.login('penguji@example.test', 'kata-sandi-uji');
        expect(hasil.token).toBe('token-uji-bukan-rahasia');
        expect(hasil.user.nama).toBe('Penguji Studio');
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe('http://localhost:8000/api/login');
        expect(calls[0].method).toBe('POST');
        expect(calls[0].headers[HEADER_KLIEN]).toBe('sidik-studio');
        expect(calls[0].headers[HEADER_VERSI_KLIEN]).toBe(VERSI_KLIEN);
        expect(calls[0].headers.Authorization).toBeUndefined();
        expect(JSON.parse(String(calls[0].body))).toEqual({ identifier: 'penguji@example.test', password: 'kata-sandi-uji' });
    });

    it('sends the bearer token and the client headers on every authed request', async () => {
        const { client, calls } = setup(() => json(fixture.me), 'tok');
        const sesi = await client.me();
        expect(sesi.izin.role).toBe('super_admin');
        expect(sesi.izin.boleh).toContain('workbook.lihat');
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/me');
        expect(calls[0].headers.Authorization).toBe('Bearer tok');
        expect(calls[0].headers[HEADER_KLIEN]).toBe('sidik-studio');
        expect(calls[0].headers[HEADER_VERSI_KLIEN]).toBe(VERSI_KLIEN);
    });

    it('gates on the account role (user.role), not on the token kind the server puts in izin.role', async () => {
        const { client } = setup(() => json(fixture.me), 'tok');
        expect(fixture.me.data.izin.role).toBe('studio');
        expect((await client.me()).izin.role).toBe('super_admin');
    });

    it('falls back to izin.role when the account answer carries no role', async () => {
        const sansRole = { data: { ...fixture.me.data, user: { ...fixture.me.data.user, role: undefined } } };
        const { client } = setup(() => json(sansRole), 'tok');
        expect((await client.me()).izin.role).toBe('studio');
    });

    it('rejects a login answer without a token as a contract error', async () => {
        const { client } = setup(() => json({ data: { user: fixture.login.data.user } }));
        const err = await client.login('a', 'b').catch((e: unknown) => e);
        expect(isApiError(err)).toBe(true);
        expect((err as { kind: string }).kind).toBe('kontrak');
    });

    it('keeps the server message on a wrong password (422 per field)', async () => {
        const { client } = setup(() => json({ message: 'Email atau kata sandi salah.', errors: { identifier: ['Email atau kata sandi salah.'] } }, 422));
        const err = await client.login('a', 'b').catch((e: unknown) => e);
        expect(isApiError(err)).toBe(true);
        if (isApiError(err)) {
            expect(err.status).toBe(422);
            expect(err.message).toBe('Email atau kata sandi salah.');
            expect(err.fieldMessages()).toEqual([['identifier', 'Email atau kata sandi salah.']]);
        }
    });

    it('logout calls the studio route', async () => {
        const { client, calls } = setup(() => json({ message: 'Berhasil keluar dari Sidik Studio.' }), 'tok');
        await client.logout();
        expect(calls[0].method).toBe('POST');
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/logout');
    });
});

describe('401 and 426', () => {
    it('clears the token and calls onUnauthorized on 401 of an authed request', async () => {
        const { client, tokenStore, storage, onUnauthorized } = setup(() => json({ message: 'Unauthenticated.' }, 401), 'tok');
        const err = await client.daftarWorkbook().catch((e: unknown) => e);
        expect(isApiError(err) && err.status).toBe(401);
        expect(tokenStore.get()).toBeNull();
        expect(storage.data.size).toBe(0);
        expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });

    it('does not treat 401 on login (no token sent) as an expired session', async () => {
        const { client, onUnauthorized } = setup(() => json({ message: 'Unauthenticated.' }, 401));
        await expect(client.login('a', 'b')).rejects.toMatchObject({ status: 401 });
        expect(onUnauthorized).not.toHaveBeenCalled();
    });

    it('reports 426 klien_kedaluwarsa as an outdated Studio and keeps the token', async () => {
        const { client, tokenStore, onUnauthorized } = setup(() => json(fixture.klien_kedaluwarsa, 426), 'tok');
        const err = await client.daftarWorkbook().catch((e: unknown) => e);
        expect(isApiError(err)).toBe(true);
        if (isApiError(err)) {
            expect(err.klienKedaluwarsa).toBe(true);
            expect(err.versiMinimum).toBe('9.9.9');
        }
        expect(PESAN_PERBARUI_STUDIO).toContain('Perbarui Studio');
        expect(tokenStore.get()).toBe('tok');
        expect(onUnauthorized).not.toHaveBeenCalled();
    });

    it('does not flag a plain 426 without the machine code', async () => {
        const { client } = setup(() => json({ message: 'x' }, 426));
        const err = await client.daftarWorkbook().catch((e: unknown) => e);
        expect(isApiError(err) && err.klienKedaluwarsa).toBe(false);
    });

    it('turns a failed fetch into a network error', async () => {
        const { client } = setup(() => {
            throw new TypeError('Failed to fetch');
        });
        const err = await client.daftarWorkbook().catch((e: unknown) => e);
        expect(isApiError(err) && err.kind).toBe('jaringan');
    });

    it('reports a non-JSON error body without crashing', async () => {
        const { client } = setup(() => new Response('<html>502</html>', { status: 502 }));
        const err = await client.daftarWorkbook().catch((e: unknown) => e);
        expect(isApiError(err) && err.status).toBe(502);
        expect(isApiError(err) && err.message).toContain('502');
    });
});

describe('master workbooks', () => {
    it('lists masters with the filter as query', async () => {
        const { client, calls } = setup(() => json(fixture.daftar), 'tok');
        const daftar = await client.daftarWorkbook({ cari: ' timbangan ', kodeProfil: 'NERACA' });
        expect(daftar).toHaveLength(3);
        expect(daftar[1]).toMatchObject({ id: 9002, nama: 'Timbangan_Analitik', sumber: 'xlsm', versi: 3, jumlah_lembar: 7 });
        expect(daftar[2]).toMatchObject({ sumber: 'csv', ada_versi_xlsm: true, versi_xlsm_id: 9004 });
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook?cari=timbangan&kode_profil=NERACA');
    });

    it('lists without a query string when there is no filter', async () => {
        const { client, calls } = setup(() => json(fixture.daftar), 'tok');
        await client.daftarWorkbook({ cari: '   ' });
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook');
    });

    it('rejects a list that is not an array', async () => {
        const { client } = setup(() => json({ data: { id: 1 } }), 'tok');
        await expect(client.daftarWorkbook()).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('reads detail with sheets and layout', async () => {
        const { client, calls } = setup(() => json(fixture.detail), 'tok');
        const detail = await client.detailWorkbook(9001);
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook/9001');
        expect(detail.lembar.map((l) => l.nama)).toEqual(fixture.detail.data.lembar.map((l) => l.nama));
        expect(detail.lembar[0].tata_letak.merge).toEqual(['A1:C1']);
        expect(detail.lembar[0].tata_letak.freeze).toBe('B2');
        expect(detail.lembar[0].tata_letak.gambar).toEqual([]);
        expect(detail.boleh_edit_sel_terkunci).toBe(false);
    });

    it('reads a picture anchor whose column is a letter, as the server sends it', async () => {
        const body = JSON.parse(JSON.stringify(fixture.detail));
        body.data.lembar[0].tata_letak.gambar = [{ id: 'g1', dari: { kolom: 'C', baris: 11, dx: 12, dy: 5 }, lebar: 224, tinggi: 56, jenis: 'png' }];
        const { client } = setup(() => json(body), 'tok');
        const detail = await client.detailWorkbook(9001);
        expect(detail.lembar[0].tata_letak.gambar[0].dari).toEqual({ kolom: 2, baris: 11, dx: 12, dy: 5 });
    });

    it('accepts an empty layout map sent as a PHP empty array', async () => {
        const body = JSON.parse(JSON.stringify(fixture.detail));
        body.data.lembar[0].tata_letak.lebar_kolom = [];
        body.data.lembar[0].tata_letak.tinggi_baris = [];
        const { client } = setup(() => json(body), 'tok');
        const detail = await client.detailWorkbook(9001);
        expect(detail.lembar[0].tata_letak.lebar_kolom).toEqual({});
        expect(detail.lembar[0].tata_letak.tinggi_baris).toEqual({});
    });

    it('rejects a detail without sheets', async () => {
        const body = JSON.parse(JSON.stringify(fixture.detail));
        delete body.data.lembar;
        const { client } = setup(() => json(body), 'tok');
        await expect(client.detailWorkbook(9001)).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('reads history with the type key', async () => {
        const { client, calls } = setup(() => json(fixture.riwayat), 'tok');
        const riwayat = await client.riwayat(9001);
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook/9001/riwayat');
        expect(riwayat.kunci_jenis).toBe('fixture:poc');
        expect(riwayat.versi).toHaveLength(1);
    });

    it('reads a page of cells and passes the row range', async () => {
        const first = Object.keys(fixture.lembar)[0] as keyof typeof fixture.lembar;
        const { client, calls } = setup(() => json(fixture.lembar[first]), 'tok');
        const halaman = await client.halamanSel(9001, 101, 1, 50);
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook/9001/lembar/101?baris_dari=1&baris_sampai=50');
        expect(halaman.sel.length).toBeGreaterThan(0);
        const c2 = halaman.sel.find((s) => s.a === 'C2');
        // The client moves the server numbers as they are: no rounding, no recalculation.
        expect(c2).toMatchObject({ t: 'f', n: 4, r: '=B2*2', s: '4.000', f: '0.000' });
    });

    it('does not round the cached number of a formula cell (cache differs from the formula on purpose)', async () => {
        const first = Object.keys(fixture.lembar)[0] as keyof typeof fixture.lembar;
        const { client } = setup(() => json(fixture.lembar[first]), 'tok');
        const halaman = await client.halamanSel(9001, 101);
        const c3 = halaman.sel.find((s) => s.a === 'C3');
        expect(c3?.r).toBe('=B3*2');
        expect(c3?.n).toBe(999);
    });

    it('fetches an image as bytes', async () => {
        const sha = 'a'.repeat(32);
        const { client, calls } = setup(() => new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'Content-Type': 'image/png' } }), 'tok');
        const blob = await client.gambar(9001, sha);
        expect(calls[0].url).toBe(`http://localhost:8000/api/studio/workbook/9001/gambar/${sha}`);
        expect(blob.size).toBe(4);
    });
});

describe('recalculation', () => {
    it('posts the edits as JSON and reads the diff', async () => {
        const { client, calls } = setup(() => json(fixture.hitung), 'tok');
        const hasil = await client.hitung(9001, [{ lembar_id: 101, a: 'B2', isi: '3' }]);
        expect(calls[0].method).toBe('POST');
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook/9001/hitung');
        expect(calls[0].headers['Content-Type']).toBe('application/json');
        expect(JSON.parse(String(calls[0].body))).toEqual({ edit: [{ lembar_id: 101, a: 'B2', isi: '3' }] });
        expect(hasil.jumlah_dihitung).toBe(1);
        expect(hasil.lembar[0].lembar_id).toBe(101);
        expect(hasil.galat).toEqual([]);
    });

    it('sends waktu_acuan only when given', async () => {
        const { client, calls } = setup(() => json(fixture.hitung), 'tok');
        await client.hitung(9001, [], '2026-11-25');
        expect(JSON.parse(String(calls[0].body))).toEqual({ edit: [], waktu_acuan: '2026-11-25' });
    });

    it('keeps the server reason on a 422', async () => {
        const { client } = setup(() => json({ message: 'Maksimal 300 edit per hitung.', errors: { edit: ['Maksimal 300 edit per hitung.'] } }, 422), 'tok');
        await expect(client.hitung(9001, [])).rejects.toMatchObject({ status: 422, message: 'Maksimal 300 edit per hitung.' });
    });
});

describe('import', () => {
    it('uploads multipart with the required reason and without a manual content type', async () => {
        const { client, calls } = setup(() => json(fixture.impor, 201), 'tok');
        const hasil = await client.impor({
            berkas: new Blob(['x']),
            namaBerkas: 'Impor_Uji.xlsx',
            alasan: 'Uji impor master',
            gantikan: 9001,
            kunciJenis: ' impor:uji ',
        });
        expect(hasil).toMatchObject({ status: 'baru', id: 9010, lembar: 2, sel: 14, rumus: 3 });
        expect(calls[0].url).toBe('http://localhost:8000/api/studio/workbook/impor');
        expect(calls[0].headers['Content-Type']).toBeUndefined();
        const form = calls[0].body as FormData;
        expect(form).toBeInstanceOf(FormData);
        expect((form.get('berkas') as File).name).toBe('Impor_Uji.xlsx');
        expect(form.get('alasan')).toBe('Uji impor master');
        expect(form.get('gantikan')).toBe('9001');
        expect(form.get('kunci_jenis')).toBe('impor:uji');
        expect(form.has('sandi')).toBe(false);
    });

    it('sends the workbook password only when provided', async () => {
        const { client, calls } = setup(() => json(fixture.impor, 201), 'tok');
        await client.impor({ berkas: new Blob(['x']), namaBerkas: 'a.xlsm', alasan: 'Uji impor master', sandi: 'sandi-uji-palsu' });
        expect((calls[0].body as FormData).get('sandi')).toBe('sandi-uji-palsu');
    });

    it('keeps the 422 reason when the reason is too short', async () => {
        const { client } = setup(() => json({ message: 'Alasan minimal 5 karakter.', errors: { alasan: ['Alasan minimal 5 karakter.'] } }, 422), 'tok');
        const err = await client.impor({ berkas: new Blob(['x']), namaBerkas: 'a.xlsx', alasan: 'x' }).catch((e: unknown) => e);
        expect(isApiError(err) && err.fieldMessages()).toEqual([['alasan', 'Alasan minimal 5 karakter.']]);
    });
});
