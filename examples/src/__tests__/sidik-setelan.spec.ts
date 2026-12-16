import { describe, expect, it } from 'vitest';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import { bisaDibuka, bolehBagian, cariBagian } from '../sidik/bagian';
import { periksaKuota, periksaParameter, periksaTanggal, periksaVersiMinimum, teksVariabel } from '../sidik/setelan-logika';

describe('sidik setelan rules', () => {
    it('checks the date, parameter, quota and version before anything is sent', () => {
        expect(periksaTanggal('2026-12-15').tanggal).toBe('2026-12-15');
        expect(periksaTanggal('2026-02-31').galat).toBeDefined();
        expect(periksaTanggal('15/12/2026').galat).toBeDefined();
        expect(periksaParameter('').parameter).toBeUndefined();
        expect(periksaParameter('{"a":1}').parameter).toEqual({ a: 1 });
        expect(periksaParameter('[1]').galat).toBeDefined();
        expect(periksaParameter('{').galat).toBeDefined();
        expect(periksaKuota('', 270)).toEqual({ nilai: null });
        expect(periksaKuota('270', 270).nilai).toBe(270);
        expect(periksaKuota('271', 270).galat).toBeDefined();
        expect(periksaKuota('-1', 270).galat).toBeDefined();
        expect(periksaVersiMinimum('1.0.600').versi).toBe('1.0.600');
        expect(periksaVersiMinimum('').versi).toBeNull();
        expect(periksaVersiMinimum('v1').galat).toBeDefined();
        expect(teksVariabel(['a', 'b'])).toBe('{a} {b}');
    });

    it('opens Rumus only for the super admin', () => {
        const b = cariBagian('rumus');
        // Hidden from the menu on 16 Dec 2026 (the code stays): never openable, but the role rule still holds.
        expect(bolehBagian(b, [], 'super_admin')).toBe(true);
        expect(bisaDibuka(b, [], 'super_admin')).toBe(false);
        expect(bisaDibuka(b, [], 'admin')).toBe(false);
    });
});

function klien(jawab: (metode: string, path: string, isi: unknown) => unknown, panggilan: Array<{ metode: string; path: string; isi: unknown }>) {
    const simpan = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k: string) => simpan.get(k) ?? null,
        setItem: (k: string, v: string) => void simpan.set(k, v),
        removeItem: (k: string) => void simpan.delete(k),
    } as Storage);
    tokenStore.set('token-uji');
    return createStudioClient({
        baseUrl: 'http://localhost:8000',
        tokenStore,
        fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const metode = init?.method ?? 'GET';
            const isi = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
            const path = new URL(String(input)).pathname;
            panggilan.push({ metode, path, isi });
            return new Response(JSON.stringify(jawab(metode, path, isi)), { status: 200, headers: { 'content-type': 'application/json' } });
        }) as typeof fetch,
    });
}

const VERSI = { id: 5, formula_id: 2, nomor_versi: 3, sumber: 'kode', status: 'draft', berlaku_dari: '2026-12-15', berlaku_sampai: null, catatan: null, parameter: null, pembuat: { id: 1, nama: 'A' } };

describe('sidik rumus and setelan client', () => {
    it('lists formulas, creates a draft, simulates, approves and rolls back through the Studio routes', async () => {
        const p: Array<{ metode: string; path: string; isi: unknown }> = [];
        const c = klien((_m, path) => {
            if (path.endsWith('/simulasi')) {
                return { data: { dapat_disetujui: true, pesan: null, rentang_berlaku_ditutup_pada: '2026-12-14', hasil_hitung_memakai_versi_berlaku: 4, catatan: 'x' } };
            }
            if (path === '/api/studio/rumus') {
                return { data: [{ id: 2, kode: 'gum-ph', nama: 'GUM pH', besaran: 'ph', jumlah_versi: 1, versi_berlaku: null }] };
            }
            return { data: VERSI };
        }, p);

        const daftar = await c.daftarRumus();
        expect(daftar[0]?.kode).toBe('gum-ph');
        const baru = await c.buatVersiRumus(2, { berlaku_dari: '2026-12-15', alasan: 'uji alasan' });
        expect(baru.pembuat).toBe('A');
        expect(p[1]).toMatchObject({ metode: 'POST', path: '/api/studio/rumus/2/versi', isi: { sumber: 'kode', berlaku_dari: '2026-12-15' } });
        const langsung = await c.buatVersiRumus(2, { berlaku_dari: '2026-12-15', alasan: 'uji alasan', langsung_aktif: true });
        expect(langsung.pembuat).toBe('A');
        expect(p[2]).toMatchObject({ metode: 'POST', path: '/api/studio/rumus/2/versi', isi: { langsung_aktif: true } });
        p.splice(2, 1);
        const sim = await c.simulasiVersiRumus(5);
        expect(sim.ditutup_pada).toBe('2026-12-14');
        expect(sim.hasil_hitung_versi_berlaku).toBe(4);
        await c.setujuiVersiRumus(5, 'uji alasan');
        await c.pulihkanVersiRumus(1, '2027-01-01', 'uji alasan');
        await c.arsipkanVersiRumus(5, 'uji alasan');
        expect(p.slice(3).map((x) => `${x.metode} ${x.path}`)).toEqual([
            'POST /api/studio/rumus/versi/5/setujui',
            'POST /api/studio/rumus/versi/1/pulihkan',
            'PATCH /api/studio/rumus/versi/5',
        ]);
        expect(p[5]?.isi).toMatchObject({ status: 'arsip' });
    });

    it('reads the settings and sends each card to its own route', async () => {
        const p: Array<{ metode: string; path: string; isi: unknown }> = [];
        const setelan = {
            gemini: { batas_bulanan_maks: 270, setelan: { kuota_bulanan: { env: 'GEMINI_KUOTA_BULANAN', override: null, nilai: 0, sumber: 'env' }, baca_ganda: { env: 'GEMINI_BACA_GANDA', override: false, nilai: false, sumber: 'studio' } } },
            versi: { lab: { versi_minimum: null, wajib_update: false }, studio: { versi_minimum: '0.1.5', wajib_update: true } },
            notifikasi: [{ kategori: 'sesi_disetujui', variabel: ['nomorSesi'], judul: null, isi: 'x' }],
        };
        const c = klien((m) => (m === 'GET' ? { data: setelan } : { message: 'ok' }), p);

        const s = await c.setelanStudio();
        expect(s.gemini.batas_bulanan_maks).toBe(270);
        expect(s.gemini.setelan.baca_ganda?.override).toBe(false);
        expect(s.versi.studio.wajib_update).toBe(true);
        await c.simpanSetelanGemini({ kuota_bulanan: 100, alasan: 'uji alasan' });
        await c.simpanSetelanVersi('lab', '1.0.600', true, 'uji alasan');
        await c.simpanTeksNotifikasi('sesi_disetujui', null, 'isi baru', 'uji alasan');
        expect(p.slice(1).map((x) => `${x.metode} ${x.path}`)).toEqual([
            'PUT /api/studio/setelan/gemini',
            'PUT /api/studio/setelan/versi',
            'PUT /api/studio/setelan/notifikasi',
        ]);
        expect(p[2]?.isi).toEqual({ aplikasi: 'lab', versi_minimum: '1.0.600', wajib_update: true, alasan: 'uji alasan' });
    });

    it('rejects an answer that breaks the contract', async () => {
        const c = klien(() => ({ data: { gemini: {} } }), []);
        await expect(c.setelanStudio()).rejects.toThrow();
    });
});
