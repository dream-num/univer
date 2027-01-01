import { describe, expect, it } from 'vitest';
import type { IKemampuan } from '../sidik/api/tipe';
import {
    nilaiAwalKemampuan,
    periksaFormKemampuan,
    teksDampakKemampuan,
    teksKonfirmasiHapusKemampuan,
    teksKonfirmasiLampiran,
} from '../sidik/akun-logika';
import { createStudioClient, parseKemampuan } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';

function kemampuan(sebagian: Partial<IKemampuan> = {}): IKemampuan {
    return {
        id: 7,
        kategori_kode: 'panjang',
        kategori_nama: 'Panjang',
        nama_alat: 'Jangka Sorong',
        parameter: 'Panjang',
        range_min: '0',
        range_max: '300',
        range_note: null,
        satuan: 'mm',
        ketidakpastian_terbaik: '0.0004',
        satuan_ketidakpastian: 'mm',
        faktor_cakupan: '2',
        metode: null,
        keterangan: null,
        sumber: null,
        tanpa_cmc: false,
        dari_akreditasi: false,
        ...sebagian,
    };
}

function formDariAsli(k: IKemampuan, ubah: Record<string, string> = {}): Record<string, string> {
    return { ...nilaiAwalKemampuan(k), alasan: 'Koreksi sesuai revisi lampiran', ...ubah };
}

describe('sidik CMC form', () => {
    it('sends only the changed column and the reason', () => {
        const k = kemampuan();
        const hasil = periksaFormKemampuan(formDariAsli(k, { ketidakpastian_terbaik: '0,0005' }), k);
        expect(hasil.galat).toEqual({});
        expect(hasil.isi).toEqual({ alasan: 'Koreksi sesuai revisi lampiran', ketidakpastian_terbaik: 0.0005 });
        expect(hasil.tanpaPerubahan).toBe(false);
    });

    it('treats a comma and a point as the same number, not as a change', () => {
        const k = kemampuan();
        const hasil = periksaFormKemampuan(formDariAsli(k, { ketidakpastian_terbaik: '0,0004', faktor_cakupan: '2.0' }), k);
        expect(hasil.tanpaPerubahan).toBe(true);
    });

    it('needs a reason of at least three letters', () => {
        const k = kemampuan();
        const hasil = periksaFormKemampuan(formDariAsli(k, { ketidakpastian_terbaik: '0.001', alasan: 'ok' }), k);
        expect(hasil.isi).toBeUndefined();
        expect(Object.keys(hasil.galat)).toEqual(['alasan']);
    });

    it('refuses a required column that is empty or not a number', () => {
        const k = kemampuan();
        const hasil = periksaFormKemampuan(formDariAsli(k, { ketidakpastian_terbaik: '', faktor_cakupan: 'dua', satuan_ketidakpastian: ' ' }), k);
        expect(Object.keys(hasil.galat).sort()).toEqual(['faktor_cakupan', 'ketidakpastian_terbaik', 'satuan_ketidakpastian']);
    });

    it('sends an emptied optional column as null and a typed range as a number', () => {
        const k = kemampuan({ range_note: 'sampai 300 mm' });
        const hasil = periksaFormKemampuan(formDariAsli(k, { range_note: '', range_max: '150,5' }), k);
        expect(hasil.isi).toMatchObject({ range_note: null, range_max: 150.5 });
        expect(hasil.isi).not.toHaveProperty('range_min');
    });

    it('rejects a range that is not a number', () => {
        const k = kemampuan();
        const hasil = periksaFormKemampuan(formDariAsli(k, { range_min: '1e3' }), k);
        expect(hasil.galat.range_min).toBeDefined();
    });
});

describe('sidik CMC texts', () => {
    it('says issued certificates do not change, with and without affected sessions', () => {
        expect(teksDampakKemampuan(null)).toContain('Sertifikat yang sudah terbit tidak berubah.');
        expect(teksDampakKemampuan({ sesi_belum_disetujui: 0, per_status: {} })).toContain('tidak berubah');
        const teks = teksDampakKemampuan({ sesi_belum_disetujui: 3, per_status: { draft: 3 } });
        expect(teks).toContain('3 lembar kerja belum disetujui');
        expect(teks).toContain('dihitung ulang');
    });

    it('names the capability in the delete and attachment questions', () => {
        expect(teksKonfirmasiHapusKemampuan('Jangka Sorong')).toContain('Jangka Sorong');
        expect(teksKonfirmasiLampiran('Jangka Sorong')).toContain('LK-285-IDN');
    });
});

describe('sidik CMC client', () => {
    it('keeps numbers as text, whether the server sends a number or a decimal string', () => {
        const k = parseKemampuan({ id: 1, nama_alat: 'X', ketidakpastian_terbaik: '0.0004', faktor_cakupan: 2, range_min: 0, range_max: null }, 'data');
        expect(k.ketidakpastian_terbaik).toBe('0.0004');
        expect(k.faktor_cakupan).toBe('2');
        expect(k.range_min).toBe('0');
        expect(k.range_max).toBeNull();
    });

    it('refuses a number column that is not numeric', () => {
        expect(() => parseKemampuan({ id: 1, nama_alat: 'X', faktor_cakupan: 'dua' }, 'data')).toThrow();
    });

    it('sends the reason on PUT and DELETE and reads the impact', async () => {
        const panggilan: Array<{ metode: string; url: string; isi: unknown }> = [];
        const simpan = new Map<string, string>();
        const tokenStore = createTokenStore({
            getItem: (k: string) => simpan.get(k) ?? null,
            setItem: (k: string, v: string) => void simpan.set(k, v),
            removeItem: (k: string) => void simpan.delete(k),
        } as Storage);
        tokenStore.set('token-uji');
        const client = createStudioClient({
            baseUrl: 'http://localhost:8000',
            tokenStore,
            fetchImpl: (async (url: string, init?: RequestInit) => {
                panggilan.push({ metode: init?.method ?? 'GET', url: String(url), isi: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
                const isi = init?.method === 'DELETE'
                    ? { message: 'Kemampuan dihapus.' }
                    : { message: 'Kemampuan diperbarui.', data: { id: 7, nama_alat: 'Jangka Sorong', faktor_cakupan: '2' }, dampak: { sesi_belum_disetujui: 2, per_status: { draft: 2 } } };
                return new Response(JSON.stringify(isi), { status: 200, headers: { 'content-type': 'application/json' } });
            }) as unknown as typeof fetch,
        });

        const hasil = await client.ubahKemampuan(7, { alasan: 'Koreksi', faktor_cakupan: 2 });
        expect(hasil.dampak).toEqual({ sesi_belum_disetujui: 2, per_status: { draft: 2 } });
        expect(hasil.kemampuan.nama_alat).toBe('Jangka Sorong');
        expect(await client.hapusKemampuan(7, 'Salah input', true)).toBe('Kemampuan dihapus.');

        expect(panggilan[0]).toMatchObject({ metode: 'PUT', isi: { alasan: 'Koreksi', faktor_cakupan: 2 } });
        expect(panggilan[0].url).toContain('/studio/kemampuan/7');
        expect(panggilan[1]).toMatchObject({ metode: 'DELETE', isi: { alasan: 'Salah input', konfirmasi_lampiran: true } });
    });
});
