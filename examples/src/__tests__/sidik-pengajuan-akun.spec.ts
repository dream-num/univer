import { describe, expect, it } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import {
    bacaTotalLencana,
    bisaPutuskanPengajuan,
    jelaskanGalatAkun,
    labelStatusPengajuan,
    periksaSetujuiPengajuan,
    periksaTolakPengajuan,
    teksKeputusanPengajuan,
    teksLencanaAngka,
    teksSaranPelanggan,
} from '../sidik/akun-logika';
import { createStudioClient, parsePengajuanAkun } from '../sidik/api/client';
import { isApiError } from '../sidik/api/galat';
import { JALUR_AKUN } from '../sidik/api/jalur';
import { createTokenStore } from '../sidik/api/sesi';
import { BAGIAN_STUDIO, bisaDibuka, cariBagian } from '../sidik/bagian';

// The request screen of the old customer-account flow ("Pengajuan akun") and the count badges of the sidebar.
// The JSON below has the shape of `PengajuanAkunResource` of the server (origin/main), not a shape made up for the test.

function pengajuanServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        status: 'menunggu',
        diajukan_pada: '2026-12-06T09:30:00+00:00',
        klaim: { nama_perusahaan: `PT Contoh ${id}`, alamat_perusahaan: 'Jalan Contoh No. 5', jabatan: 'Supervisor QA' },
        pemohon: { id: 40 + id, nama: `Pemohon ${id}`, email: `p${id}@uji.invalid`, telepon: null, status: 'pending' },
        keputusan: null,
        saran_pelanggan: [
            { id: 7, nama: 'PT Contoh Dua', alamat: null, sama_persis: false },
            { id: 8, nama: `PT Contoh ${id}`, alamat: 'Jalan Contoh No. 5', sama_persis: true },
        ],
        ...ubah,
    };
}

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

interface ICall { path: string; search: string; method: string; body: unknown }

function setup(handler: (call: ICall) => Response) {
    const calls: ICall[] = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const call: ICall = {
            path: url.pathname,
            search: url.search,
            method: init?.method ?? 'GET',
            body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        };
        calls.push(call);
        return handler(call);
    }) as typeof fetch;
    return { client: createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl }), calls };
}

async function galatDari(janji: Promise<unknown>) {
    try {
        await janji;
    } catch (error) {
        if (isApiError(error)) {
            return error;
        }
        throw error;
    }
    throw new Error('Harus galat.');
}

describe('Pengajuan akun: parser of the server shape', () => {
    it('reads a waiting request', () => {
        const p = parsePengajuanAkun(pengajuanServer(3), 'data[0]');
        expect(p).toMatchObject({
            id: 3,
            status: 'menunggu',
            nama_perusahaan: 'PT Contoh 3',
            alamat_perusahaan: 'Jalan Contoh No. 5',
            jabatan: 'Supervisor QA',
            pemohon: { id: 43, nama: 'Pemohon 3', email: 'p3@uji.invalid', telepon: null },
            keputusan: null,
        });
        expect(p.saran_pelanggan).toHaveLength(2);
        expect(p.saran_pelanggan[1]).toEqual({ id: 8, nama: 'PT Contoh 3', alamat: 'Jalan Contoh No. 5', sama_persis: true });
    });

    it('reads a rejected and an approved request with their decision', () => {
        const ditolak = parsePengajuanAkun(pengajuanServer(4, { status: 'ditolak', keputusan: { oleh: 'Super Admin', pada: '2026-12-07T01:00:00+00:00', alasan_tolak: 'Data tidak bisa diverifikasi.', customer_id: null } }), 'd');
        expect(ditolak.keputusan).toEqual({ oleh: 'Super Admin', pada: '2026-12-07T01:00:00+00:00', alasan_tolak: 'Data tidak bisa diverifikasi.', customer_id: null });
        const disetujui = parsePengajuanAkun(pengajuanServer(5, { status: 'disetujui', keputusan: { oleh: 'Super Admin', pada: null, alasan_tolak: null, customer_id: 12 } }), 'd');
        expect(disetujui.keputusan?.customer_id).toBe(12);
    });

    it('accepts a request without saran_pelanggan (the key is optional on the server)', () => {
        const mentah = pengajuanServer(6);
        delete mentah.saran_pelanggan;
        expect(parsePengajuanAkun(mentah, 'd').saran_pelanggan).toEqual([]);
    });

    it('refuses a shape that is not the contract', () => {
        expect(() => parsePengajuanAkun(null, 'd')).toThrow(/kontrak/);
        expect(() => parsePengajuanAkun({ ...pengajuanServer(1), id: 'satu' }, 'd')).toThrow(/kontrak/);
        expect(() => parsePengajuanAkun({ ...pengajuanServer(1), status: undefined }, 'd')).toThrow(/kontrak/);
        expect(() => parsePengajuanAkun({ ...pengajuanServer(1), saran_pelanggan: 'x' }, 'd')).toThrow(/kontrak/);
    });
});

describe('Pengajuan akun: client calls (method, path, body)', () => {
    it('lists with the status and reads meta.total', async () => {
        const { client, calls } = setup(() => json({ data: [pengajuanServer(1)], meta: { current_page: 1, last_page: 3, per_page: 20, total: 41 } }));
        const halaman = await client.pengajuanAkun({ status: 'ditolak', page: 2 });
        expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/studio/admin/pengajuan-akun', search: '?status=ditolak&page=2' });
        expect(halaman).toMatchObject({ total: 41, terakhir: 3, perHalaman: 20, halaman: 1, adaBerikut: true });
    });

    it('approves with an existing customer, POST, and nothing else in the body', async () => {
        const { client, calls } = setup(() => json({ message: 'Pengajuan disetujui. Pemohon sudah bisa membuka aplikasi.', data: pengajuanServer(9) }));
        expect(await client.setujuiPengajuanAkun(9, { customer_id: 12 })).toBe('Pengajuan disetujui. Pemohon sudah bisa membuka aplikasi.');
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/admin/pengajuan-akun/9/setujui' });
        expect(calls[0].body).toEqual({ customer_id: 12 });
    });

    it('approves with a new customer', async () => {
        const { client, calls } = setup(() => json({ message: 'ok' }));
        await client.setujuiPengajuanAkun(9, { pelanggan_baru: { nama: 'PT Baru', alamat: 'Jalan 1' } });
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/admin/pengajuan-akun/9/setujui' });
        expect(calls[0].body).toEqual({ pelanggan_baru: { nama: 'PT Baru', alamat: 'Jalan 1' } });
    });

    it('rejects with the trimmed reason, POST', async () => {
        const { client, calls } = setup(() => json({ message: 'Pengajuan ditolak. Pemohon dikabari beserta alasannya.' }));
        await client.tolakPengajuanAkun(9, '  Data perusahaan tidak bisa diverifikasi.  ');
        expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/studio/admin/pengajuan-akun/9/tolak' });
        expect(calls[0].body).toEqual({ alasan: 'Data perusahaan tidak bisa diverifikasi.' });
    });

    it('keeps the paths in one place', () => {
        expect(JALUR_AKUN.pengajuanAkun).toBe('/studio/admin/pengajuan-akun');
        expect(JALUR_AKUN.pengajuanAkunAksi(2, 'setujui')).toBe('/studio/admin/pengajuan-akun/2/setujui');
        expect(JALUR_AKUN.pengajuanAkunAksi(2, 'tolak')).toBe('/studio/admin/pengajuan-akun/2/tolak');
    });

    it('says 409 with the sentence of the server and 422 under its field', async () => {
        const dua = setup(() => json({ kode: 'sudah_diputus', message: 'Pengajuan ini sudah diputus Budi.' }, 409));
        const g409 = await galatDari(dua.client.tolakPengajuanAkun(1, 'Alasan yang cukup panjang.'));
        expect(g409.status).toBe(409);
        expect(jelaskanGalatAkun(g409).pesan).toBe('Pengajuan ini sudah diputus Budi.');
        const tiga = setup(() => json({ message: 'x', errors: { 'pelanggan_baru.nama': ['Nama sudah dipakai.'] } }, 422));
        const g422 = await galatDari(tiga.client.setujuiPengajuanAkun(1, { pelanggan_baru: { nama: 'PT A' } }));
        expect(jelaskanGalatAkun(g422).perField).toEqual({ 'pelanggan_baru.nama': ['Nama sudah dipakai.'] });
    });
});

describe('Pengajuan akun: approval form', () => {
    it('sends an existing customer', () => {
        expect(periksaSetujuiPengajuan({ customer_id: ' 12 ' })).toEqual({ galat: {}, isi: { customer_id: 12 } });
    });

    it('sends a new customer, leaving empty columns out and trimming', () => {
        const hasil = periksaSetujuiPengajuan({ customer_id: '', 'pelanggan_baru.nama': '  PT Baru ', 'pelanggan_baru.alamat': 'Jalan 1', 'pelanggan_baru.email': '  ', 'pelanggan_baru.telepon': '' });
        expect(hasil).toEqual({ galat: {}, isi: { pelanggan_baru: { nama: 'PT Baru', alamat: 'Jalan 1' } } });
    });

    it('refuses neither and both, like the server', () => {
        expect(periksaSetujuiPengajuan({}).isi).toBeUndefined();
        expect(periksaSetujuiPengajuan({}).galat.customer_id).toMatch(/Pilih pelanggan/);
        const dua = periksaSetujuiPengajuan({ customer_id: '12', 'pelanggan_baru.nama': 'PT Baru' });
        expect(dua.isi).toBeUndefined();
        expect(dua.galat.customer_id).toMatch(/jangan dua-duanya/);
        // A detail of a new customer without a name next to a chosen customer is also "both".
        expect(periksaSetujuiPengajuan({ customer_id: '12', 'pelanggan_baru.alamat': 'Jalan 1' }).isi).toBeUndefined();
    });

    it('needs the name of a new customer when only other details are filled', () => {
        const hasil = periksaSetujuiPengajuan({ 'pelanggan_baru.alamat': 'Jalan 1' });
        expect(hasil.isi).toBeUndefined();
        expect(hasil.galat['pelanggan_baru.nama']).toMatch(/wajib/);
    });

    it('checks the lengths of the server (255, phone 50)', () => {
        const panjang = periksaSetujuiPengajuan({ 'pelanggan_baru.nama': 'a'.repeat(256), 'pelanggan_baru.telepon': '1'.repeat(51) });
        expect(Object.keys(panjang.galat).sort()).toEqual(['pelanggan_baru.nama', 'pelanggan_baru.telepon']);
        expect(periksaSetujuiPengajuan({ 'pelanggan_baru.nama': 'a'.repeat(255), 'pelanggan_baru.telepon': '1'.repeat(50) }).isi).toBeDefined();
    });

    it('refuses a customer id that is not a number', () => {
        expect(periksaSetujuiPengajuan({ customer_id: 'abc' }).galat.customer_id).toBeDefined();
    });
});

describe('Pengajuan akun: rejection form', () => {
    it('needs a reason', () => {
        expect(periksaTolakPengajuan({}).isi).toBeUndefined();
        expect(periksaTolakPengajuan({ alasan: '   ' }).galat.alasan).toMatch(/wajib/);
    });

    it('needs at least 10 characters, and at most 500', () => {
        expect(periksaTolakPengajuan({ alasan: 'terlalu' }).galat.alasan).toMatch(/minimal 10/);
        expect(periksaTolakPengajuan({ alasan: 'a'.repeat(10) }).isi).toEqual({ alasan: 'a'.repeat(10) });
        expect(periksaTolakPengajuan({ alasan: 'a'.repeat(500) }).isi).toBeDefined();
        expect(periksaTolakPengajuan({ alasan: 'a'.repeat(501) }).galat.alasan).toMatch(/maksimal 500/);
    });

    it('counts characters, not UTF-16 units', () => {
        // 300 emoji are 600 UTF-16 units but 300 characters: the server (mb_strlen) accepts them.
        expect(periksaTolakPengajuan({ alasan: '😀'.repeat(300) }).isi).toBeDefined();
    });

    it('sends the trimmed reason', () => {
        expect(periksaTolakPengajuan({ alasan: '  Data perusahaan tidak cocok.  ' }).isi).toEqual({ alasan: 'Data perusahaan tidak cocok.' });
    });
});

describe('Pengajuan akun: words and rules of the row', () => {
    it('offers decisions only on a waiting request', () => {
        expect(bisaPutuskanPengajuan({ status: 'menunggu' })).toBe(true);
        expect(bisaPutuskanPengajuan({ status: 'disetujui' })).toBe(false);
        expect(bisaPutuskanPengajuan({ status: 'ditolak' })).toBe(false);
    });

    it('labels the status', () => {
        expect(labelStatusPengajuan('menunggu').label).toBe('Menunggu');
        expect(labelStatusPengajuan('disetujui').nada).toBe('lulus');
        expect(labelStatusPengajuan('aneh')).toEqual({ label: 'aneh', nada: 'netral' });
    });

    it('puts the exact match first in the suggestions', () => {
        const p = parsePengajuanAkun(pengajuanServer(3), 'd');
        expect(teksSaranPelanggan(p)).toBe('PT Contoh 3 (sama persis), PT Contoh Dua');
        expect(teksSaranPelanggan({ saran_pelanggan: [] })).toBe('-');
    });

    it('says who decided and why', () => {
        expect(teksKeputusanPengajuan({ status: 'menunggu', keputusan: null })).toBe('-');
        expect(teksKeputusanPengajuan({ status: 'ditolak', keputusan: { oleh: 'Budi', pada: null, alasan_tolak: 'Tidak cocok.', customer_id: null } })).toBe('oleh Budi · alasan: Tidak cocok.');
        expect(teksKeputusanPengajuan({ status: 'disetujui', keputusan: { oleh: 'Budi', pada: null, alasan_tolak: null, customer_id: 12 } })).toBe('oleh Budi · pelanggan #12');
    });

    it('is a Super Admin section right after Akun Menunggu', () => {
        const kunci = BAGIAN_STUDIO.map((b) => b.kunci);
        expect(kunci[kunci.indexOf('akunMenunggu') + 1]).toBe('pengajuanAkun');
        const bagian = cariBagian('pengajuanAkun');
        expect(bagian).toMatchObject({ label: 'Pengajuan akun', siap: true, peran: 'super_admin' });
        expect(bisaDibuka(bagian, [], 'super_admin')).toBe(true);
        expect(bisaDibuka(bagian, [], 'admin')).toBe(false);
    });
});

describe('Count badges', () => {
    it('hides zero, an unknown count and a broken number; shows 99+ above 99', () => {
        expect(teksLencanaAngka(0)).toBeNull();
        expect(teksLencanaAngka(null)).toBeNull();
        expect(teksLencanaAngka(undefined)).toBeNull();
        expect(teksLencanaAngka(Number.NaN)).toBeNull();
        expect(teksLencanaAngka(-1)).toBeNull();
        expect(teksLencanaAngka(2)).toBe('2');
        expect(teksLencanaAngka(99)).toBe('99');
        expect(teksLencanaAngka(100)).toBe('99+');
    });

    it('reads the total of a one-row page of the real routes (per_page=1)', async () => {
        const { client, calls } = setup((c) => c.path.endsWith('akun-menunggu')
            ? json({ data: [{ id: 1, name: 'A', email: null, jenis: 'lab', created_at: null }], meta: { total: 5, per_page: 1, current_page: 1, last_page: 5 } })
            : json({ data: [pengajuanServer(1)], meta: { current_page: 1, last_page: 2, per_page: 20, total: 2 } }));
        expect(await bacaTotalLencana(() => client.akunMenunggu({ per_page: 1 }))).toBe(5);
        expect(await bacaTotalLencana(() => client.pengajuanAkun({ status: 'menunggu', per_page: 1 }))).toBe(2);
        expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/studio/akun-menunggu', search: '?per_page=1' });
        expect(calls[1]).toMatchObject({ method: 'GET', path: '/api/studio/admin/pengajuan-akun', search: '?status=menunggu&per_page=1' });
    });

    it('gives null (hidden) when the call fails, whatever the failure, and never throws', async () => {
        const gagal = setup(() => json({ message: 'galat' }, 500));
        expect(await bacaTotalLencana(() => gagal.client.pengajuanAkun({ per_page: 1 }))).toBeNull();
        const ditolak = setup(() => json({ message: 'x' }, 403));
        expect(await bacaTotalLencana(() => ditolak.client.akunMenunggu({ per_page: 1 }))).toBeNull();
        const jelek = setup(() => json({ nope: true }));
        expect(await bacaTotalLencana(() => jelek.client.akunMenunggu({ per_page: 1 }))).toBeNull();
        expect(await bacaTotalLencana(() => Promise.reject(new Error('jaringan putus')))).toBeNull();
    });

    it('gives null when the server leaves meta.total out', async () => {
        const { client } = setup(() => json({ data: [] }));
        expect(await bacaTotalLencana(() => client.akunMenunggu({ per_page: 1 }))).toBeNull();
    });

    it('hands the failure to the shell once (a 401 or 426 moves the whole Studio)', async () => {
        const dilihat: unknown[] = [];
        await bacaTotalLencana(() => Promise.reject(new Error('x')), (e) => {
            dilihat.push(e);
            return false;
        });
        expect(dilihat).toHaveLength(1);
    });
});
