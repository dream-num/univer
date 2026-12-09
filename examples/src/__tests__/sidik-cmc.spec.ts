import { describe, expect, it } from 'vitest';
import { jelaskanGalatAkun } from '../sidik/akun-logika';
import { periksaFormKemampuanBaru, SPEK_KEMAMPUAN } from '../sidik/kelola-spek';
import { json, mockClient } from './sidik-mock';

const ITEM = {
    id: 90,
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
};

describe('Tambah kemampuan (CMC)', () => {
    it('posts the body and reads the 201 item like a list item', async () => {
        const { client, calls } = mockClient(() => json({ message: 'Kemampuan ditambahkan.', data: ITEM }, 201));
        const hasil = await client.tambahKemampuan({ kategori_kode: 'panjang', nama_alat: 'Jangka Sorong', alasan: 'CMC baru', ketidakpastian_terbaik: 0.0004, faktor_cakupan: 2 });
        expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/studio/kemampuan']);
        expect(hasil.id).toBe(90);
        expect(hasil.ketidakpastian_terbaik).toBe('0.0004');
    });

    it('keeps the field errors of a 422 so the form shows them under the fields', async () => {
        const { client } = mockClient(() => json({ message: 'Data tidak valid.', errors: { faktor_cakupan: ['Faktor cakupan harus antara 1 dan 10.'], kategori_kode: ['Kategori tidak ada.'] } }, 422));
        const galat = await client.tambahKemampuan({ kategori_kode: 'x', nama_alat: 'A', alasan: 'abc', faktor_cakupan: 99 }).catch((e: unknown) => e);
        const jelas = jelaskanGalatAkun(galat);
        expect(jelas.perField.faktor_cakupan).toEqual(['Faktor cakupan harus antara 1 dan 10.']);
        expect(jelas.perField.kategori_kode).toEqual(['Kategori tidak ada.']);
    });

    it('requires category, name and a reason of 3 to 500 characters before any request', () => {
        expect(periksaFormKemampuanBaru({}).galat).toMatchObject({ kategori_kode: expect.any(String), nama_alat: expect.any(String), alasan: expect.any(String) });
        expect(periksaFormKemampuanBaru({ kategori_kode: 'p', nama_alat: 'A', alasan: 'ab' }).galat.alasan).toBeDefined();
        expect(periksaFormKemampuanBaru({ kategori_kode: 'p', nama_alat: 'A', alasan: 'x'.repeat(501) }).galat.alasan).toBeDefined();
    });

    it('sends numbers as numbers (comma allowed) and leaves empty optional fields out', () => {
        const hasil = periksaFormKemampuanBaru({ kategori_kode: ' panjang ', nama_alat: 'Jangka Sorong', alasan: ' CMC baru ', ketidakpastian_terbaik: '0,0004', faktor_cakupan: '2', range_min: '', satuan: 'mm' });
        expect(hasil.isi).toEqual({ kategori_kode: 'panjang', nama_alat: 'Jangka Sorong', alasan: 'CMC baru', ketidakpastian_terbaik: 0.0004, faktor_cakupan: 2, satuan: 'mm' });
        expect(periksaFormKemampuanBaru({ kategori_kode: 'p', nama_alat: 'A', alasan: 'abc', faktor_cakupan: 'dua' }).galat.faktor_cakupan).toBeDefined();
    });

    it('typing in an empty grid row stays refused and points to the form', () => {
        expect(SPEK_KEMAMPUAN.tambah).toBeUndefined();
        expect(SPEK_KEMAMPUAN.alasanTanpaBaris).toContain('Tambah kemampuan');
    });
});
