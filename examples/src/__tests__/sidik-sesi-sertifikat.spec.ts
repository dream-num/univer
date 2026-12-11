import { describe, expect, it, vi } from 'vitest';
import type { IPembacaanMentah, ISesiDetail } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import {
    aksiSertifikatBoleh,
    bacaAngkaPembacaan,
    bisaKoreksiSesi,
    bisaSetujuiSesi,
    bisaSuntingPembacaan,
    labelStatusSesi,
    susunKoreksi,
    TEKS_PEMBACAAN_KHUSUS,
} from '../sidik/sesi-sertifikat-logika';

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function klien(fetchImpl: ReturnType<typeof vi.fn>) {
    const data = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    });
    tokenStore.set('t');
    return createStudioClient({ baseUrl: 'http://x', tokenStore, fetchImpl: fetchImpl as unknown as typeof fetch });
}

function baris(id: number, titikKe: number, ke: number, pembacaan: number | null, extra: Partial<IPembacaanMentah> = {}): IPembacaanMentah {
    return { id, titik_ke: titikKe, pembacaan_ke: ke, titik_ukur: titikKe * 10, pembacaan, satuan: 'mm', tahap: null, sensor_ke: null, peran_sensor: null, ...extra };
}

function sesi(pembacaan: IPembacaanMentah[], status = 'menunggu_approval'): ISesiDetail {
    return {
        id: 7,
        nomor_sesi: 'S-7',
        nomor_order: 'O-1',
        status,
        tanggal_kalibrasi: '2026-12-10',
        alat: 'Mikrometer',
        pelanggan: 'PT A',
        teknisi: 'Budi',
        certificate_id: null,
        equipment_id: 3,
        standard_id: 5,
        pembacaan,
    };
}

const SESI_JSON = {
    id: 7,
    nomor_sesi: 'S-7',
    nomor_order: null,
    status: 'menunggu_approval',
    tanggal_kalibrasi: '2026-12-10',
    certificate_id: null,
    equipment: { id: 3, nama_alat: 'Mikrometer' },
    pelanggan: { id: 1, nama: 'PT A' },
    teknisi: { id: 2, nama: 'Budi' },
    standar_acuan: { id: 5 },
    pembacaan_mentah: [{ id: 1, titik_ke: 1, pembacaan_ke: 1, titik_ukur: '10.00000000', pembacaan: '10.01000000', satuan: 'mm', tahap: null, sensor_ke: null, peran_sensor: null }],
};

describe('sidik sesi dan sertifikat, kata dan aturan', () => {
    it('words the status of a session', () => {
        expect(labelStatusSesi('menunggu_approval').label).toBe('Menunggu approval');
        expect(labelStatusSesi('aneh').label).toBe('aneh');
    });

    it('corrects only before approval and approves only while waiting', () => {
        expect(bisaKoreksiSesi('draft')).toBe(true);
        expect(bisaKoreksiSesi('menunggu_approval')).toBe(true);
        expect(bisaKoreksiSesi('disetujui')).toBe(false);
        expect(bisaSetujuiSesi('menunggu_approval')).toBe(true);
        expect(bisaSetujuiSesi('draft')).toBe(false);
    });

    it('offers certificate actions by status', () => {
        expect(aksiSertifikatBoleh('terbit')).toMatchObject({ tarik: true, batalkan: true, revisi: true, cetakUlang: true, ubahNomor: false, terbitUlang: false });
        expect(aksiSertifikatBoleh('gagal')).toMatchObject({ ubahNomor: true, terbitUlang: true, tarik: false, cetakUlang: false });
        expect(aksiSertifikatBoleh('dibatalkan')).toMatchObject({ tarik: false, batalkan: false, revisi: false });
    });

    it('reads a typed number: comma or dot, empty is null, text is refused', () => {
        expect(bacaAngkaPembacaan('50,03')).toBe(50.03);
        expect(bacaAngkaPembacaan(' -1.5e2 ')).toBe(-150);
        expect(bacaAngkaPembacaan('')).toBeNull();
        expect(bacaAngkaPembacaan('12a')).toBeUndefined();
        expect(bacaAngkaPembacaan('1,000,5')).toBeUndefined();
    });

    it('edits only plain worksheets', () => {
        expect(bisaSuntingPembacaan([baris(1, 1, 1, 1)])).toBe(true);
        expect(bisaSuntingPembacaan([baris(1, 1, 1, 1, { sensor_ke: 2 })])).toBe(false);
        expect(bisaSuntingPembacaan([baris(1, 1, 1, 1, { tahap: 'awal' })])).toBe(false);
        expect(bisaSuntingPembacaan([])).toBe(false);
    });
});

describe('sidik sesi dan sertifikat, susun koreksi', () => {
    const awal = sesi([baris(1, 1, 1, 10.01), baris(2, 1, 2, 10.02), baris(3, 2, 1, 20.01), baris(4, 2, 2, 20.02)]);

    it('keeps untouched numbers as stored and sends the changed one, grouped per point in order', () => {
        const r = susunKoreksi(awal, new Map([[2, '10,09']]), 'Salah baca layar, benar dari foto.');
        expect(r.galat).toBeUndefined();
        expect(r.berubah).toBe(1);
        expect(r.isi).toEqual({
            equipment_id: 3,
            standard_id: 5,
            tanggal_kalibrasi: '2026-12-10',
            measurements: [
                { titik_ukur: 10, satuan: 'mm', pembacaan: [10.01, 10.09] },
                { titik_ukur: 20, satuan: 'mm', pembacaan: [20.01, 20.02] },
            ],
            alasan_koreksi: 'Salah baca layar, benar dari foto.',
        });
    });

    it('does not round what was typed', () => {
        const r = susunKoreksi(awal, new Map([[1, '10.123456789']]), 'Alasan yang cukup panjang.');
        expect(r.isi?.measurements[0]?.pembacaan[0]).toBe(10.123456789);
    });

    it('refuses without a change, a short reason, or a non number', () => {
        expect(susunKoreksi(awal, new Map(), 'Alasan yang cukup panjang.').galat).toBe('Belum ada angka yang diubah.');
        expect(susunKoreksi(awal, new Map([[1, '10.5']]), 'pendek').galat).toContain('Alasan koreksi wajib');
        expect(susunKoreksi(awal, new Map([[1, 'abc']]), 'Alasan yang cukup panjang.').galat).toContain('bukan angka');
        expect(susunKoreksi(awal, new Map([[1, '10.01']]), 'Alasan yang cukup panjang.').galat).toBe('Belum ada angka yang diubah.');
    });

    it('refuses a worksheet with sensor or stage columns', () => {
        const khusus = sesi([baris(1, 1, 1, 10, { sensor_ke: 1 })]);
        expect(susunKoreksi(khusus, new Map([[1, '11']]), 'Alasan yang cukup panjang.').galat).toBe(TEKS_PEMBACAAN_KHUSUS);
    });
});

describe('sidik sesi dan sertifikat, client', () => {
    it('lists sessions with the filters and reads a page', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: [SESI_JSON], meta: { current_page: 1, last_page: 1, total: 1 } }));
        const h = await klien(f).sesi({ q: ' mikro ', status: 'menunggu_approval', equipment_id: 3, customer_id: 1 });
        const url = new URL(String(f.mock.calls[0]?.[0]));
        expect(url.pathname).toBe('/api/studio/sesi');
        expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'mikro', status: 'menunggu_approval', equipment_id: '3', customer_id: '1' });
        expect(h.data[0]).toMatchObject({ id: 7, alat: 'Mikrometer', pelanggan: 'PT A', teknisi: 'Budi', certificate_id: null });
    });

    it('reads the readings of a session, decimal strings become numbers', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: SESI_JSON }));
        const d = await klien(f).detailSesi(7);
        expect(d.equipment_id).toBe(3);
        expect(d.standard_id).toBe(5);
        expect(d.pembacaan[0]).toMatchObject({ titik_ukur: 10, pembacaan: 10.01 });
    });

    it('sends the correction with PUT and the reason, and the approval and the pulling back to their paths', async () => {
        const f = vi.fn().mockImplementation(async () => json({ data: SESI_JSON, message: 'ok' }));
        const c = klien(f);
        await c.koreksiSesi(7, { equipment_id: 3, tanggal_kalibrasi: '2026-12-10', measurements: [], alasan_koreksi: 'Alasan yang cukup panjang.' });
        await c.setujuiSesi(7, { nomor_sertifikat: 'A/1' });
        await c.tarikSertifikat(9, 'Alasan yang cukup panjang.', 'rahasia');
        await c.ubahNomorSertifikat(9, 'B/2', 'Salah ketik');
        const panggilan = f.mock.calls.map((x) => [(x[1] as RequestInit).method, new URL(String(x[0])).pathname]);
        expect(panggilan).toEqual([
            ['PUT', '/api/studio/sesi/7'],
            ['POST', '/api/studio/sesi/7/approve'],
            ['POST', '/api/studio/sertifikat/9/tarik'],
            ['POST', '/api/studio/sertifikat/9/nomor'],
        ]);
        expect(JSON.parse((f.mock.calls[0]?.[1] as RequestInit).body as string).alasan_koreksi).toBe('Alasan yang cukup panjang.');
        expect(JSON.parse((f.mock.calls[2]?.[1] as RequestInit).body as string)).toEqual({ alasan: 'Alasan yang cukup panjang.', password: 'rahasia' });
    });

    it('reads the edit form and saves a certificate typo fix with one POST without a reason', async () => {
        const f = vi.fn()
            .mockResolvedValueOnce(json({ data: { nomor: 'A/1', bisa_diedit: true, tercetak: { pemilik: 'PT Lama', merk: null }, catatan: null } }))
            .mockResolvedValueOnce(json({ message: 'Perubahan disimpan sebagai A/1-R1.' }, 202));
        const c = klien(f);
        const form = await c.formEditSertifikat(9);
        expect(form).toEqual({ nomor: 'A/1', bisa_diedit: true, tercetak: { pemilik: 'PT Lama', merk: null }, catatan: null });
        expect(await c.suntingSertifikat(9, { pemilik: 'PT Benar' })).toBe('Perubahan disimpan sebagai A/1-R1.');
        expect(f.mock.calls.map((x) => [(x[1] as RequestInit).method, new URL(String(x[0])).pathname])).toEqual([
            ['GET', '/api/studio/sertifikat/9/edit'],
            ['POST', '/api/studio/sertifikat/9/edit'],
        ]);
        expect(JSON.parse((f.mock.calls[1]?.[1] as RequestInit).body as string)).toEqual({ pemilik: 'PT Benar' });
    });
});
