
import { describe, expect, it, vi } from 'vitest';
import type { IBarisUjiAlur, IHasilUjiAlur } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import {
    bolehUjiAlur,
    gabungLaporan,
    hitungRingkasan,
    jalankanAntreanUji,
    jedaPollUji,
    jelaskanGalatUji,
    keteranganBaris,
    labelStatusUji,
    statusBaris,
    teksBersih,
} from '../sidik/uji-alur-logika';

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function klien(fetchImpl: ReturnType<typeof vi.fn>, tunggu = true) {
    const data = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    });
    tokenStore.set('t');
    let t = 0;
    return createStudioClient({
        baseUrl: 'http://x',
        tokenStore,
        fetchImpl: fetchImpl as unknown as typeof fetch,
        tungguServer: tunggu ? { tidur: async (ms) => { t += ms; }, sekarang: () => t } : undefined,
    });
}

const RINGKASAN = { total: 2, ok: 1, gagal: 0, belum: 1 };
const A: IBarisUjiAlur = { profil: 'timbangan', nama: 'Timbangan', langkah: 'ok', hasil: 'ok', pesan: null, sesi_id: 4, sertifikat_id: 9 };
const B: IBarisUjiAlur = { profil: 'buret', nama: 'Buret', langkah: 'pdf', hasil: 'gagal', pesan: 'Render gagal', sesi_id: 5, sertifikat_id: null };

describe('sidik uji alur client', () => {
    it('reads the report and the summary', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: { ringkasan: RINGKASAN, laporan: [A, { profil: 'buret', nama: 'Buret', langkah: '', hasil: 'belum', pesan: null, sesi_id: null, sertifikat_id: null }] } }));
        const r = await klien(f).laporanUjiAlur();
        expect(r.ringkasan).toEqual(RINGKASAN);
        expect(r.laporan.map((b) => b.hasil)).toEqual(['ok', 'belum']);
        expect(r.laporan[0]?.sertifikat_id).toBe(9);
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/uji/alur');
    });

    it('posts the body as given and parses one handled profile', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: { selesai: false, diproses: 1, sisa: 1, butuh_akun_kedua: true, laporan: [A], ringkasan: RINGKASAN } }));
        const r = await klien(f).jalankanUjiAlur({ profil: 'timbangan', potongan: 1, ulangi_gagal: true });
        const init = f.mock.calls[0]?.[1] as RequestInit;
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body as string)).toEqual({ profil: 'timbangan', potongan: 1, ulangi_gagal: true });
        expect(r).toMatchObject({ selesai: false, diproses: 1, sisa: 1, butuh_akun_kedua: true });
        expect(r.laporan).toHaveLength(1);
    });

    it('waits out a cold start for the run (safe to repeat) but never repeats the clean up', async () => {
        const ok = { data: { selesai: true, diproses: 0, sisa: 0, butuh_akun_kedua: false, laporan: [] } };
        const f = vi.fn().mockResolvedValueOnce(json({ message: 'x' }, 503)).mockResolvedValueOnce(json(ok));
        await klien(f).jalankanUjiAlur({});
        expect(f).toHaveBeenCalledTimes(2);

        const g = vi.fn().mockResolvedValue(json({ message: 'x' }, 503));
        await expect(klien(g).bersihkanUjiAlur()).rejects.toBeInstanceOf(ApiError);
        expect(g).toHaveBeenCalledTimes(1);
    });

    it('keeps the 409 code and parses the clean up answer', async () => {
        const f = vi.fn().mockResolvedValue(json({ message: 'sedang jalan', kode: 'uji_alur_sedang_jalan' }, 409));
        const galat = await klien(f).jalankanUjiAlur({}).catch((e: unknown) => e);
        expect(jelaskanGalatUji(galat)).toMatchObject({ sedangJalan: true });

        const g = vi.fn().mockResolvedValue(json({ data: { dihapus: { sertifikat: 2, berkas_pdf: 2, sesi: 2, alat: 2, pelanggan: 1 }, dilewati: ['UJI-X: punya sertifikat lain'] } }));
        const h = await klien(g).bersihkanUjiAlur();
        expect(g.mock.calls[0]?.[1]).toMatchObject({ method: 'DELETE' });
        expect(teksBersih(h)).toContain('2 sertifikat');
        expect(teksBersih(h)).toContain('Dilewati 1');
    });

    it('refuses an answer that breaks the contract', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: { laporan: 'x' } }));
        await expect(klien(f).laporanUjiAlur()).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('downloads the certificate as bytes', async () => {
        const f = vi.fn().mockResolvedValue(new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 }));
        const blob = await klien(f).unduhSertifikat(9);
        expect(blob.size).toBe(4);
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/sertifikat/9/unduh');
    });
});

describe('sidik uji alur rules', () => {
    it('maps a row to one of five statuses', () => {
        expect(statusBaris(A, false)).toBe('lulus');
        expect(statusBaris(B, false)).toBe('gagal');
        expect(statusBaris({ ...B, hasil: 'menunggu_akun_kedua' }, false)).toBe('menunggu');
        expect(statusBaris({ ...B, hasil: 'belum' }, false)).toBe('belum');
        expect(statusBaris(A, true)).toBe('jalan');
        expect(labelStatusUji('menunggu').label).toBe('Menunggu akun kedua');
    });

    it('says where a failed row stopped and why', () => {
        expect(keteranganBaris(B, 'gagal')).toBe('Berhenti di PDF. Render gagal');
        expect(keteranganBaris({ ...B, pesan: null }, 'menunggu')).toContain('admin kedua');
        expect(keteranganBaris(B, 'belum')).toBe('');
    });

    it('merges by profile code and keeps the order', () => {
        const baru = { ...B, hasil: 'ok', pesan: null, langkah: 'ok' };
        const r = gabungLaporan([A, B], [baru, { ...A, profil: 'baru', nama: 'Baru' }]);
        expect(r.map((x) => x.profil)).toEqual(['timbangan', 'buret', 'baru']);
        expect(r[1]?.hasil).toBe('ok');
        expect(hitungRingkasan(r)).toEqual({ total: 3, ok: 3, gagal: 0, belum: 0 });
    });

    it('slows the poll down and holds at the last pause', () => {
        expect([0, 1, 2, 3, 4, 5, 99].map(jedaPollUji)).toEqual([3000, 5000, 8000, 13000, 20000, 20000, 20000]);
        expect(jedaPollUji(-1)).toBe(3000);
    });

    it('only a Super Admin may open it', () => {
        expect(bolehUjiAlur('super_admin')).toBe(true);
        expect(bolehUjiAlur('admin')).toBe(false);
        expect(bolehUjiAlur(undefined)).toBe(false);
    });

    it('words 409, 422, 429 and network errors', () => {
        const http = (status: number, extra: Record<string, unknown> = {}) => new ApiError({ status, kind: 'http', message: 'm', ...extra });
        expect(jelaskanGalatUji(http(409, { kode: 'uji_alur_sedang_jalan' })).sedangJalan).toBe(true);
        expect(jelaskanGalatUji(http(409)).sedangJalan).toBe(false);
        expect(jelaskanGalatUji(http(422, { errors: { profil: ['Profil tidak dikenal.'] } })).pesan).toContain('Profil tidak dikenal');
        expect(jelaskanGalatUji(http(429, { retryAfterDetik: 30 })).pesan).toContain('30 detik');
        expect(jelaskanGalatUji(new ApiError({ status: 0, kind: 'jaringan', message: 'putus' })).pesan).toContain('terhubung');
    });
});

function hasil(laporan: IBarisUjiAlur[], sisa: number, ekstra: Partial<IHasilUjiAlur> = {}): IHasilUjiAlur {
    return { selesai: sisa === 0, diproses: laporan.length, sisa, butuh_akun_kedua: false, laporan, ringkasan: null, ...ekstra };
}

describe('sidik uji alur queue', () => {
    const dasar = { padaHasil: vi.fn(), tidur: async () => undefined, dibatalkan: () => false };

    it('calls again until the server says it is done', async () => {
        const jalankan = vi.fn()
            .mockResolvedValueOnce(hasil([A], 2))
            .mockResolvedValueOnce(hasil([B], 1))
            .mockResolvedValueOnce(hasil([{ ...A, profil: 'c' }], 0));
        const r = await jalankanAntreanUji({ ...dasar, jalankan });
        expect(jalankan).toHaveBeenCalledTimes(3);
        expect(jalankan.mock.calls[0]?.[0]).toEqual({ potongan: 1, ulangi_gagal: true });
        expect(r).toMatchObject({ akhir: 'selesai', diproses: ['timbangan', 'buret', 'c'] });
    });

    it('makes one call for one profile', async () => {
        const jalankan = vi.fn().mockResolvedValue(hasil([A], 5));
        await jalankanAntreanUji({ ...dasar, jalankan, profil: 'timbangan' });
        expect(jalankan).toHaveBeenCalledTimes(1);
        expect(jalankan.mock.calls[0]?.[0]).toEqual({ profil: 'timbangan', potongan: 1, ulangi_gagal: true });
    });

    it('stops when a profile comes back twice or nothing is handled', async () => {
        const dua = vi.fn().mockResolvedValue(hasil([B], 3));
        expect((await jalankanAntreanUji({ ...dasar, jalankan: dua })).akhir).toBe('selesai');
        expect(dua).toHaveBeenCalledTimes(2);
        const nol = vi.fn().mockResolvedValue(hasil([], 3));
        await jalankanAntreanUji({ ...dasar, jalankan: nol });
        expect(nol).toHaveBeenCalledTimes(1);
    });

    it('waits out a 409 with growing pauses, then goes on', async () => {
        const dua = new ApiError({ status: 409, kind: 'http', message: 'x', kode: 'uji_alur_sedang_jalan' });
        const jalankan = vi.fn().mockRejectedValueOnce(dua).mockRejectedValueOnce(dua).mockResolvedValueOnce(hasil([A], 0));
        const tidur = vi.fn(async () => undefined);
        const r = await jalankanAntreanUji({ ...dasar, jalankan, tidur });
        expect(tidur.mock.calls.map((c) => (c as unknown[])[0])).toEqual([3000, 5000]);
        expect(r.akhir).toBe('selesai');
    });

    it('gives up on a 409 that does not end, and stops on a 422 or a network error', async () => {
        const dua = new ApiError({ status: 409, kind: 'http', message: 'x', kode: 'uji_alur_sedang_jalan' });
        const lama = vi.fn().mockRejectedValue(dua);
        expect((await jalankanAntreanUji({ ...dasar, jalankan: lama })).akhir).toBe('galat');
        expect(lama).toHaveBeenCalledTimes(9);
        const tak = vi.fn().mockRejectedValue(new ApiError({ status: 422, kind: 'http', message: 'profil salah' }));
        const r = await jalankanAntreanUji({ ...dasar, jalankan: tak });
        expect(r).toMatchObject({ akhir: 'galat', pesan: 'profil salah' });
        expect(tak).toHaveBeenCalledTimes(1);
    });

    it('stops at once when cancelled and reports the missing second account', async () => {
        const jalankan = vi.fn();
        const r = await jalankanAntreanUji({ ...dasar, jalankan, dibatalkan: () => true });
        expect(r.akhir).toBe('dihentikan');
        expect(jalankan).not.toHaveBeenCalled();
        const j2 = vi.fn().mockResolvedValue(hasil([{ ...B, hasil: 'menunggu_akun_kedua' }], 0, { butuh_akun_kedua: true }));
        expect((await jalankanAntreanUji({ ...dasar, jalankan: j2 })).butuhAkunKedua).toBe(true);
    });
});
