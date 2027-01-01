import { describe, expect, it } from 'vitest';
import type { IWorkbookRingkas } from '../sidik/api/tipe';
import { parseRingkas } from '../sidik/api/client';
import {
    adalahRiwayat,
    barisPerJenis,
    digantikanOleh,
    labelImpor,
    labelJenis,
    labelStatus,
    labelSumber,
    ringkasanBeranda,
} from '../sidik/workbook-daftar';
import fixture from './fixtures/api-studio.json';

function master(sisa: Partial<IWorkbookRingkas> & Pick<IWorkbookRingkas, 'id' | 'nama'>): IWorkbookRingkas {
    return {
        kode_profil: null,
        keluarga: null,
        sumber: 'xlsm',
        sha256: '0'.repeat(64),
        ukuran: 1,
        jumlah_lembar: 1,
        berkas_asli_tersimpan: true,
        berkas_asli_terenkripsi: false,
        ada_versi_xlsm: false,
        versi_xlsm_id: null,
        kunci_jenis: null,
        aktif: true,
        utama: false,
        grup: 'alat',
        status: 'aktif',
        versi: 1,
        digantikan_oleh_id: null,
        jumlah_riwayat: 0,
        diimpor_pada: null,
        ...sisa,
    };
}

describe('one row per tool kind', () => {
    it('shows the workbook the server marked as main and moves the others under it, newest first', () => {
        const daftar = [
            master({ id: 1, nama: 'Mikro 0-25', grup: 'micrometer', diimpor_pada: '2026-12-11T08:00:00+00:00' }),
            master({ id: 2, nama: 'Mikro 25-50', grup: 'micrometer', utama: true, diimpor_pada: '2026-12-11T09:00:00+00:00' }),
            master({ id: 3, nama: 'Mikro 50-75', grup: 'micrometer', diimpor_pada: '2026-12-11T10:00:00+00:00' }),
            master({ id: 4, nama: 'Visko', grup: 'viscometer', utama: true }),
        ];
        const baris = barisPerJenis(daftar);
        expect(baris.map((b) => b.jenis)).toEqual(['micrometer', 'viscometer']);
        expect(baris[0].utama.id).toBe(2);
        expect(baris[0].lain.map((m) => m.id)).toEqual([3, 1]);
        expect(baris[1].lain).toEqual([]);
    });

    it('lets the newest stand in when the server marks none, so a kind never has two rows', () => {
        const baris = barisPerJenis([
            master({ id: 5, nama: 'A', grup: 'timbangan', diimpor_pada: '2026-12-10T08:00:00+00:00' }),
            master({ id: 6, nama: 'B', grup: 'timbangan', diimpor_pada: '2026-12-11T08:00:00+00:00' }),
            master({ id: 7, nama: 'C', grup: 'timbangan', diimpor_pada: null }),
        ]);
        expect(baris).toHaveLength(1);
        expect(baris[0].utama.id).toBe(6);
        expect(baris[0].lain.map((m) => m.id)).toEqual([5, 7]);
    });

    it('has no rows for an empty list', () => {
        expect(barisPerJenis([])).toEqual([]);
    });

    it('groups the fixture list: one row per kind', () => {
        const daftar = (fixture.daftar.data as unknown[]).map((w, i) => parseRingkas(w, `data[${i}]`));
        const baris = barisPerJenis(daftar);
        expect(new Set(baris.map((b) => b.jenis)).size).toBe(baris.length);
        expect(baris.reduce((n, b) => n + 1 + b.lain.length, 0)).toBe(daftar.length);
    });

    it('writes the kind as a plain label', () => {
        expect(labelJenis('anak_timbangan')).toBe('Anak timbangan');
        expect(labelJenis('micrometer')).toBe('Micrometer');
        expect(labelJenis('flowmeter_flowrate')).toBe('Flowmeter flowrate');
    });
});

describe('Beranda numbers', () => {
    it('counts masters, unmapped masters and sources', () => {
        const ringkasan = ringkasanBeranda((fixture.daftar.data as unknown[]).map((w, i) => parseRingkas(w, `data[${i}]`)));
        expect(ringkasan.jumlah).toBe(3);
        expect(ringkasan.jenis + ringkasan.versiLain).toBe(3);
        expect(ringkasan.perSumber).toEqual([
            { sumber: 'xlsm', jumlah: 2 },
            { sumber: 'csv', jumlah: 1 },
        ]);
    });

    it('is all zero for an empty list', () => {
        expect(ringkasanBeranda([])).toEqual({ jumlah: 0, jenis: 0, versiLain: 0, perSumber: [] });
    });
});

describe('version status', () => {
    it('reads active or history from status', () => {
        expect(adalahRiwayat(master({ id: 1, nama: 'a', status: 'aktif' }))).toBe(false);
        expect(adalahRiwayat(master({ id: 2, nama: 'b', status: 'riwayat', aktif: false, digantikan_oleh_id: 9 }))).toBe(true);
    });

    it('never reads it from the import number', () => {
        // A newer import number says nothing: only status and the replacing id count.
        expect(adalahRiwayat(master({ id: 1, nama: 'a', status: 'aktif', versi: 1 }))).toBe(false);
        expect(adalahRiwayat(master({ id: 2, nama: 'b', status: 'riwayat', versi: 99 }))).toBe(true);
    });

    it('falls back to the replacing id and the active flag when the status is unknown', () => {
        expect(adalahRiwayat(master({ id: 1, nama: 'a', status: '???', digantikan_oleh_id: 5 }))).toBe(true);
        expect(adalahRiwayat(master({ id: 2, nama: 'b', status: '???', aktif: false }))).toBe(true);
        expect(adalahRiwayat(master({ id: 3, nama: 'c', status: '???' }))).toBe(false);
    });

    it('names the replacing version only for a history row', () => {
        expect(digantikanOleh(master({ id: 1, nama: 'a', status: 'riwayat', digantikan_oleh_id: 7 }))).toBe(7);
        expect(digantikanOleh(master({ id: 2, nama: 'b', status: 'aktif', digantikan_oleh_id: 7 }))).toBeNull();
    });

    it('has plain labels for status, source and import number', () => {
        expect(labelStatus(master({ id: 1, nama: 'a' }))).toBe('Aktif');
        expect(labelStatus(master({ id: 2, nama: 'b', status: 'riwayat' }))).toBe('Lama');
        expect(labelSumber(master({ id: 3, nama: 'c', sumber: 'xlsm' }))).toBe('Excel asli');
        expect(labelSumber(master({ id: 4, nama: 'd', sumber: 'csv' }))).toBe('CSV');
        expect(labelSumber(master({ id: 5, nama: 'e', sumber: 'ods' }))).toBe('ODS');
        expect(labelImpor(master({ id: 6, nama: 'f', versi: 3 }))).toBe('Impor ke-3');
        expect(labelImpor(master({ id: 7, nama: 'g', versi: null }))).toBeNull();
    });

    it('reads the history of the fixture master in server order', () => {
        const versi = fixture.riwayat.data as IWorkbookRingkas[];
        expect(versi.map((v) => v.id)).toEqual([9001]);
        expect(versi.map((v) => adalahRiwayat(v))).toEqual([false]);
    });
});
