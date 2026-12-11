import { describe, expect, it, vi } from 'vitest';
import type { IStudioClient } from '../sidik/api/client';
import { parseBarisData } from '../sidik/api/client';
import { SPEK_RUANGAN, TAB_DATA_LAIN, tabUntukLingkup } from '../sidik/kelola-spek';

describe('Data lain (editor data generik)', () => {
    it('parseBarisData memisahkan id dari kolom dan membuang diubah_pada', () => {
        expect(parseBarisData({ id: 3, kode: 'R1', diubah_pada: 'x' }, 'data')).toEqual({ id: 3, nilai: { kode: 'R1' } });
        expect(() => parseBarisData({ kode: 'R1' }, 'data')).toThrow();
    });

    it('lingkup data menampilkan tiga tab hanya untuk super_admin', () => {
        expect(tabUntukLingkup('super_admin', 'data')).toEqual([...TAB_DATA_LAIN]);
        expect(tabUntukLingkup('studio', 'data')).toEqual([]);
    });

    it('tambah mengirim aktif sebagai boolean beserta alasan; kosong tidak dikirim', async () => {
        const tambahData = vi.fn(async (_t: string, _i: Record<string, unknown>, _a: string) => ({ id: 9, nilai: { kode: 'R', nama: 'n', aktif: true } }));
        const c = { tambahData } as unknown as IStudioClient;
        const baris = await SPEK_RUANGAN.tambah!(c, { kode: 'R', nama: 'n', aktif: 'false', lokasi: null });
        expect(tambahData.mock.calls[0][0]).toBe('rooms');
        expect(tambahData.mock.calls[0][1]).toMatchObject({ kode: 'R', aktif: false });
        expect(tambahData.mock.calls[0][2].length).toBeGreaterThan(3);
        expect(baris.id).toBe('9');
        await SPEK_RUANGAN.tambah!(c, { kode: 'R', aktif: null });
        expect('aktif' in tambahData.mock.calls[1][1]).toBe(false);
    });
});
