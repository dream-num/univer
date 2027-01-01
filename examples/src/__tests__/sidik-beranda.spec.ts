/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { describe, expect, it, vi } from 'vitest';
import { bacaRingkasanBeranda, bacaSertifikatBeranda, bagiBatang, barisData, barisPerhatian, teksJumlah } from '../sidik/beranda-logika';

const halaman = (total: number | null) => ({ data: [], halaman: 1, terakhir: 1, total, perHalaman: 1, adaBerikut: false });

function klien(ganti: Record<string, unknown> = {}) {
    return {
        akunMenunggu: vi.fn(async () => halaman(2)),
        pengajuanAkun: vi.fn(async () => halaman(0)),
        parameterMetode: vi.fn(async () => []),
        pengguna: vi.fn(async () => halaman(8)),
        pelanggan: vi.fn(async () => halaman(30)),
        alat: vi.fn(async () => halaman(120)),
        kemampuan: vi.fn(async () => halaman(45)),
        ...ganti,
    } as unknown as Parameters<typeof bacaRingkasanBeranda>[0];
}

describe('Beranda counts', () => {
    it('reads each total with one row per call', async () => {
        const k = klien();
        const r = await bacaRingkasanBeranda(k);
        expect(r).toEqual({ akunMenunggu: 2, pengajuanAkun: 0, penetapanMenunggu: 0, pengguna: 8, pelanggan: 30, alat: 120, kemampuan: 45 });
        expect(k.akunMenunggu).toHaveBeenCalledWith({ per_page: 1 });
        expect(k.pengajuanAkun).toHaveBeenCalledWith({ status: 'menunggu', per_page: 1 });
        expect(k.alat).toHaveBeenCalledWith({ per_page: 1 });
    });

    it('gives null for a failed call, keeps the others, and reports the error', async () => {
        const galat = new Error('putus');
        const tangani = vi.fn(() => false);
        const gagal = vi.fn(async () => {
            throw galat;
        });
        const r = await bacaRingkasanBeranda(klien({ pelanggan: gagal, parameterMetode: gagal }), tangani);
        expect(r.pelanggan).toBeNull();
        expect(r.penetapanMenunggu).toBeNull();
        expect(r.alat).toBe(120);
        expect(tangani).toHaveBeenCalledWith(galat);
    });
});

describe('Beranda rows', () => {
    const r = { akunMenunggu: 2, pengajuanAkun: 0, penetapanMenunggu: null, pengguna: 8, pelanggan: 30, alat: 120, kemampuan: 45 };

    it('sends each pending queue to its own section', () => {
        const baris = barisPerhatian(r);
        expect(baris.map((b) => b.bagian)).toEqual(['akunMenunggu', 'pengajuanAkun', 'kelolaData']);
        expect(baris.map((b) => b.perlu)).toEqual([true, false, false]);
    });

    it('lists the data screens', () => {
        expect(barisData(r).map((b) => [b.label, b.jumlah, b.bagian])).toEqual([
            ['Pengguna', 8, 'kelolaPengguna'],
            ['Pelanggan', 30, 'kelolaPelanggan'],
            ['Alat', 120, 'kelolaAlat'],
            ['Kemampuan (CMC)', 45, 'kelolaKemampuan'],
        ]);
    });

    it('words zero and an unknown count differently', () => {
        expect(teksJumlah(0)).toBe('Tidak ada');
        expect(teksJumlah(null)).toBe('Gagal dimuat');
        expect(teksJumlah(7)).toBe('7');
    });
});

describe('Beranda certificate chart', () => {
    it('reads approved and waiting sessions and shares the bar', async () => {
        const sesi = vi.fn(async (q?: { status?: string }) => halaman(q?.status === 'disetujui' ? 30 : 10));
        const r = await bacaSertifikatBeranda({ sesi } as unknown as Parameters<typeof bacaSertifikatBeranda>[0]);
        expect(r).toEqual({ selesai: 30, menunggu: 10 });
        expect(bagiBatang(r)).toEqual({ selesai: 75, menunggu: 25 });
    });

    it('gives null for a failed call and no bar when there is nothing', async () => {
        const sesi = vi.fn(async () => {
            throw new Error('putus');
        });
        const r = await bacaSertifikatBeranda({ sesi } as unknown as Parameters<typeof bacaSertifikatBeranda>[0]);
        expect(r).toEqual({ selesai: null, menunggu: null });
        expect(bagiBatang(r)).toBeNull();
    });
});
