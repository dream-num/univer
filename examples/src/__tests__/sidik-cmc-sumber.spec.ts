import { describe, expect, it } from 'vitest';
import type { IStudioClient } from '../sidik/api/client';
import type { IKemampuan } from '../sidik/api/tipe';
import { parseKemampuan } from '../sidik/api/client';
import { barisKemampuan, catatanPeringatan, cmcTidakDibaca, perluCatatanAcuan, SPEK_KEMAMPUAN, teksSumberCmc } from '../sidik/kelola-spek';

function kemampuan(sebagian: Partial<IKemampuan> = {}): IKemampuan {
    return {
        id: 7,
        kategori_kode: 'panjang',
        kategori_nama: 'Panjang',
        nama_alat: 'Micrometer',
        parameter: null,
        range_min: '0',
        range_max: '25',
        range_note: null,
        satuan: 'mm',
        ketidakpastian_terbaik: '0.002',
        satuan_ketidakpastian: 'mm',
        faktor_cakupan: '2',
        metode: null,
        keterangan: null,
        sumber: 'admin',
        tanpa_cmc: false,
        dari_akreditasi: false,
        ...sebagian,
    };
}

describe('sidik CMC source', () => {
    it('reads the source and the Data Acuan package of the server, and leaves them out for an older server', () => {
        const baru = parseKemampuan({ id: 1, nama_alat: 'Micrometer', sumber_cmc: 'acuan', paket_acuan: 'micrometer' }, 'data');
        expect(baru.sumber_cmc).toBe('acuan');
        expect(baru.paket_acuan).toBe('micrometer');
        const lama = parseKemampuan({ id: 1, nama_alat: 'Micrometer' }, 'data');
        expect(lama.sumber_cmc).toBeUndefined();
        expect(parseKemampuan({ id: 1, nama_alat: 'X', sumber_cmc: 'lain' }, 'data').sumber_cmc).toBeUndefined();
    });

    it('says in plain words where each row reads its CMC', () => {
        expect(teksSumberCmc({ sumber_cmc: 'kemampuan' })).toBe('Tabel ini');
        expect(teksSumberCmc({ sumber_cmc: 'acuan', paket_acuan: 'timbangan' })).toBe('Data Acuan (timbangan)');
        expect(teksSumberCmc({ sumber_cmc: 'acuan', paket_acuan: null })).toBe('Data Acuan');
        expect(teksSumberCmc({ sumber_cmc: 'tidak_ada' })).toBe('Tanpa lantai CMC');
        expect(teksSumberCmc({})).toBe('');
        expect(cmcTidakDibaca({ sumber_cmc: 'acuan' })).toBe(true);
        expect(cmcTidakDibaca({ sumber_cmc: 'tidak_ada' })).toBe(true);
        expect(cmcTidakDibaca({ sumber_cmc: 'kemampuan' })).toBe(false);
    });

    it('keeps one cell per column and puts the source in its own column', () => {
        const baris = barisKemampuan(kemampuan({ sumber_cmc: 'acuan', paket_acuan: 'micrometer' }));
        expect(baris.sel).toHaveLength(SPEK_KEMAMPUAN.kolom.length);
        const i = SPEK_KEMAMPUAN.kolom.findIndex((k) => k.kunci === 'sumberCmc');
        expect(i).toBeGreaterThan(0);
        expect(SPEK_KEMAMPUAN.kolom[i].peran).toBe('server');
        expect(baris.sel[i]).toBe('Data Acuan (micrometer)');
    });

    it('shows the Data Acuan notice only when a row reads its floor there', () => {
        expect(perluCatatanAcuan([barisKemampuan(kemampuan({ sumber_cmc: 'kemampuan' }))])).toBe(false);
        expect(perluCatatanAcuan([barisKemampuan(kemampuan({ sumber_cmc: 'tidak_ada' }))])).toBe(false);
        expect(perluCatatanAcuan([barisKemampuan(kemampuan({ sumber_cmc: 'kemampuan' })), barisKemampuan(kemampuan({ id: 8, sumber_cmc: 'acuan' }))])).toBe(true);
        expect(perluCatatanAcuan([])).toBe(false);
    });

    it('trims the warning of the server for the status line', () => {
        expect(catatanPeringatan('CMC dari Data Acuan; ubah di sana.')).toBe('CMC dari Data Acuan; ubah di sana');
        expect(catatanPeringatan('   ')).toBeUndefined();
        expect(catatanPeringatan(null)).toBeUndefined();
    });

    it('carries the warning after a save into the note of the row, and says nothing for a row that counts', async () => {
        const klien = (peringatan: string | null) => ({
            ubahKemampuan: async () => ({
                pesan: 'ok',
                dampak: null,
                alat_ikut_diganti: 0,
                peringatan,
                kemampuan: kemampuan({ sumber_cmc: peringatan === null ? 'kemampuan' : 'acuan', paket_acuan: 'micrometer' }),
            }),
        }) as unknown as IStudioClient;

        const baris = barisKemampuan(kemampuan());
        const dgPeringatan = await SPEK_KEMAMPUAN.ubah!(klien('CMC alat ini dihitung dari Data Acuan; ubah di Data Acuan agar berlaku.'), baris, { ketidakpastian_terbaik: 0.003 });
        expect(dgPeringatan.catatanOk).toBe('CMC alat ini dihitung dari Data Acuan; ubah di Data Acuan agar berlaku');
        const tanpa = await SPEK_KEMAMPUAN.ubah!(klien(null), baris, { ketidakpastian_terbaik: 0.003 });
        expect(tanpa.catatanOk).toBeUndefined();
    });
});
