import { describe, expect, it } from 'vitest';
import type { IWorkbookRingkas } from '../sidik/api/tipe';
import {
    adalahRiwayat,
    digantikanOleh,
    dipetakan,
    hitungWorkbook,
    kelompokkanWorkbook,
    labelImpor,
    labelStatus,
    labelSumber,
    normalkanNamaWorkbook,
    pasangkanSumber,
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
        status: 'aktif',
        versi: 1,
        digantikan_oleh_id: null,
        jumlah_riwayat: 0,
        diimpor_pada: null,
        ...sisa,
    };
}

describe('master name normal form', () => {
    it('makes the CSV export and the xlsm file name equal', () => {
        expect(normalkanNamaWorkbook('Master_Olah_Data_Micrometer_0-25mm')).toBe('master olah data micrometer 0 25mm');
        expect(normalkanNamaWorkbook('Master Olah Data Micrometer 0-25mm.xlsm')).toBe('master olah data micrometer 0 25mm');
        expect(normalkanNamaWorkbook('  Alat  Ukur.XLSX ')).toBe('alat ukur');
    });
});

describe('mapped or not', () => {
    it('depends on the profile code, not on the family', () => {
        expect(dipetakan(master({ id: 1, nama: 'a', kode_profil: 'NERACA' }))).toBe(true);
        expect(dipetakan(master({ id: 2, nama: 'b', keluarga: 'massa' }))).toBe(false);
        expect(dipetakan(master({ id: 3, nama: 'c', kode_profil: '' }))).toBe(false);
    });
});

describe('grouping', () => {
    it('groups by family, sorts groups and masters, and puts unmapped masters last', () => {
        const daftar = [
            master({ id: 1, nama: 'Zeta', kode_profil: 'P1', keluarga: 'suhu' }),
            master({ id: 2, nama: 'alfa', kode_profil: 'P2', keluarga: 'massa' }),
            master({ id: 3, nama: 'Beta', kode_profil: 'P3', keluarga: 'suhu' }),
            master({ id: 4, nama: 'Tanpa profil', keluarga: 'massa' }),
            master({ id: 5, nama: 'Tanpa keluarga', kode_profil: 'KODE9' }),
        ];
        const kelompok = kelompokkanWorkbook(daftar);
        expect(kelompok.map((k) => k.judul)).toEqual(['KODE9', 'massa', 'suhu', null]);
        expect(kelompok[2].baris.map((b) => b.utama.nama)).toEqual(['Beta', 'Zeta']);
        expect(kelompok[3].baris.map((b) => b.utama.id)).toEqual([4]);
        expect(hitungWorkbook(kelompok)).toBe(5);
    });

    it('has no groups for an empty list', () => {
        expect(kelompokkanWorkbook([])).toEqual([]);
    });

    it('groups the fixture list: two mapped tools and one unmapped master', () => {
        const kelompok = kelompokkanWorkbook(fixture.daftar.data as IWorkbookRingkas[]);
        expect(kelompok.map((k) => k.judul)).toEqual(['massa', 'suhu', null]);
        expect(kelompok[2].baris[0].utama.nama).toBe('Fixture_PoC_Viewer');
    });
});

describe('pairing sources of one tool', () => {
    it('shows the xlsm and moves the CSV export under it', () => {
        const csv = master({ id: 10, nama: 'Master_Olah_Data_X', sumber: 'csv' });
        const xlsm = master({ id: 11, nama: 'Master Olah Data X.xlsm', sumber: 'xlsm' });
        const baris = pasangkanSumber([csv, xlsm]);
        expect(baris).toHaveLength(1);
        expect(baris[0].utama.id).toBe(11);
        expect(baris[0].lain.map((m) => m.id)).toEqual([10]);
    });

    it('keeps every master as its own row when the tool has no xlsm', () => {
        const a = master({ id: 20, nama: 'Alat_Y', sumber: 'csv' });
        const b = master({ id: 21, nama: 'Alat Z', sumber: 'csv' });
        const baris = pasangkanSumber([a, b]);
        expect(baris.map((r) => r.utama.id)).toEqual([20, 21]);
        expect(baris.every((r) => r.lain.length === 0)).toBe(true);
    });

    it('keeps the order of the input and shows a tool once', () => {
        const baris = pasangkanSumber([
            master({ id: 1, nama: 'B', sumber: 'xlsm' }),
            master({ id: 2, nama: 'A', sumber: 'csv' }),
            master({ id: 3, nama: 'a.xlsm', sumber: 'xlsm' }),
        ]);
        expect(baris.map((r) => r.utama.id)).toEqual([1, 3]);
        expect(baris[1].lain.map((m) => m.id)).toEqual([2]);
    });
});

describe('Beranda numbers', () => {
    it('counts masters, unmapped masters and sources', () => {
        const ringkasan = ringkasanBeranda(fixture.daftar.data as IWorkbookRingkas[]);
        expect(ringkasan.jumlah).toBe(3);
        expect(ringkasan.belumDipetakan).toBe(1);
        expect(ringkasan.perSumber).toEqual([
            { sumber: 'xlsm', jumlah: 2 },
            { sumber: 'csv', jumlah: 1 },
        ]);
    });

    it('is all zero for an empty list', () => {
        expect(ringkasanBeranda([])).toEqual({ jumlah: 0, belumDipetakan: 0, perSumber: [] });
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
        expect(labelStatus(master({ id: 1, nama: 'a' }))).toBe('Master aktif');
        expect(labelStatus(master({ id: 2, nama: 'b', status: 'riwayat' }))).toBe('Riwayat');
        expect(labelSumber(master({ id: 3, nama: 'c', sumber: 'xlsm' }))).toBe('Excel asli');
        expect(labelSumber(master({ id: 4, nama: 'd', sumber: 'csv' }))).toBe('CSV');
        expect(labelSumber(master({ id: 5, nama: 'e', sumber: 'ods' }))).toBe('ODS');
        expect(labelImpor(master({ id: 6, nama: 'f', versi: 3 }))).toBe('Impor #3');
        expect(labelImpor(master({ id: 7, nama: 'g', versi: null }))).toBeNull();
    });

    it('reads the history of the fixture master in server order', () => {
        const versi = fixture.riwayat.data as IWorkbookRingkas[];
        expect(versi.map((v) => v.id)).toEqual([9001]);
        expect(versi.map((v) => adalahRiwayat(v))).toEqual([false]);
    });
});
