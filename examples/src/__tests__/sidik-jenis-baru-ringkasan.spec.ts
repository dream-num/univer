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
import { ApiError } from '../sidik/api/galat';
import { bacaBeranda } from '../sidik/beranda-logika';
import { adalahBerkasMaster, galatKunciJenis, hasilGalatImporBaru, normalkanKunciJenis, susunOpsiImporBaru, TEKS_JENIS_TIDAK_DIKENAL } from '../sidik/impor-jenis-logika';

const galat = (status: number, kode: string | null = null, message = 'x') => new ApiError({ status, kind: 'http', message, kode });
const halaman = (total: number) => ({ data: [], halaman: 1, terakhir: 1, total, perHalaman: 1, adaBerikut: false });

describe('Jenis baru: kunci', () => {
    it('follows the server rule', () => {
        expect(normalkanKunciJenis('  Timbangan Analitik:5kg ')).toBe('timbangan-analitik:5kg');
        expect(normalkanKunciJenis('a_b.c-d:1')).toBe('a_b.c-d:1');
        expect(normalkanKunciJenis('')).toBeNull();
        expect(normalkanKunciJenis('abc/def')).toBeNull();
        expect(normalkanKunciJenis('é')).toBeNull();
        expect(normalkanKunciJenis('a'.repeat(160))).not.toBeNull();
        expect(normalkanKunciJenis('a'.repeat(161))).toBeNull();
    });

    it('allows an empty key but not a bad one', () => {
        expect(galatKunciJenis('')).toBeUndefined();
        expect(galatKunciJenis('ok-1')).toBeUndefined();
        expect(galatKunciJenis('a/b')).toBeDefined();
    });

    it('accepts only xlsx and xlsm', () => {
        expect(adalahBerkasMaster('Master.XLSM')).toBe(true);
        expect(adalahBerkasMaster('a.csv')).toBe(false);
    });
});

describe('Jenis baru: request', () => {
    const bytes = new Uint8Array([1, 2, 3]);

    it('sends the key, no gantikan, and the sandi only when given', () => {
        const o = susunOpsiImporBaru({ namaBerkas: 'Alat Baru.xlsm', bytes, alasan: '  alat baru  ', kunciJenis: 'Alat Baru', sandi: 'rahasia' });
        expect(o.kunciJenis).toBe('alat-baru');
        expect(o.sandi).toBe('rahasia');
        expect(o.alasan).toBe('alat baru');
        expect(o.gantikan).toBeUndefined();
        expect(o.enkripsiUlang).toBeUndefined();
        expect(o.namaBerkas.endsWith('.xlsm')).toBe(true);
    });

    it('leaves the key and sandi out when empty', () => {
        const o = susunOpsiImporBaru({ namaBerkas: 'a.xlsx', bytes, alasan: 'alasan', kunciJenis: '  ', sandi: '' });
        expect('kunciJenis' in o).toBe(false);
        expect('sandi' in o).toBe(false);
    });
});

describe('Jenis baru: errors', () => {
    it('offers the new kind path on jenis_tidak_dikenal without a typed key', () => {
        expect(hasilGalatImporBaru(galat(422, 'jenis_tidak_dikenal', 'Alat tidak dikenali'), false)).toEqual({ galat: { kunci: TEKS_JENIS_TIDAK_DIKENAL } });
    });

    it('shows the server sentence for a refused typed key', () => {
        expect(hasilGalatImporBaru(galat(422, 'jenis_tidak_dikenal', 'kunci_jenis tidak sah'), true)).toEqual({ galat: { kunci: 'kunci_jenis tidak sah' } });
    });

    it('asks for the sandi and never prints it', () => {
        expect(hasilGalatImporBaru(galat(422, 'sandi_diperlukan'), false).galat?.sandi).toBeDefined();
        const h = hasilGalatImporBaru(galat(500, null, 'gagal dengan rahasia di dalam'), true, 'rahasia');
        expect(h.pesan).not.toContain('rahasia');
        expect(h.pesan).toContain('***');
    });

    it('words permission and network failures', () => {
        expect(hasilGalatImporBaru(galat(403), false).pesan).toContain('izin');
        expect(hasilGalatImporBaru(new ApiError({ status: 0, kind: 'jaringan', message: 'x' }), false).pesan).toContain('terjangkau');
    });
});

describe('Beranda: one call', () => {
    const ringkas = { akunMenunggu: 1, pengajuanAkun: 0, penetapanMenunggu: 2, pengguna: 5, pelanggan: 12, alat: 80, kemampuan: 40, sesiDisetujui: 33, sesiMenungguApproval: 4 };
    const klienLama = () => ({
        akunMenunggu: vi.fn(async () => halaman(1)),
        pengajuanAkun: vi.fn(async () => halaman(0)),
        parameterMetode: vi.fn(async () => []),
        pengguna: vi.fn(async () => halaman(5)),
        pelanggan: vi.fn(async () => halaman(12)),
        alat: vi.fn(async () => halaman(80)),
        kemampuan: vi.fn(async () => halaman(40)),
        sesi: vi.fn(async () => halaman(7)),
    });

    it('reads everything from /ringkasan and calls nothing else', async () => {
        const lama = klienLama();
        const k = { ...lama, ringkasan: vi.fn(async () => ringkas) } as unknown as Parameters<typeof bacaBeranda>[0];
        const h = await bacaBeranda(k);
        expect(h.ringkasan).toEqual({ akunMenunggu: 1, pengajuanAkun: 0, penetapanMenunggu: 2, pengguna: 5, pelanggan: 12, alat: 80, kemampuan: 40 });
        expect(h.sertifikat).toEqual({ selesai: 33, menunggu: 4 });
        expect(Object.values(lama).every((f) => f.mock.calls.length === 0)).toBe(true);
    });

    it('keeps a null count as null', async () => {
        const k = { ...klienLama(), ringkasan: vi.fn(async () => ({ ...ringkas, alat: null })) } as unknown as Parameters<typeof bacaBeranda>[0];
        expect((await bacaBeranda(k)).ringkasan.alat).toBeNull();
    });

    it('falls back to the old calls on 404', async () => {
        const lama = klienLama();
        const ringkasan404 = vi.fn(async () => {
            throw galat(404);
        });
        const k = { ...lama, ringkasan: ringkasan404 } as unknown as Parameters<typeof bacaBeranda>[0];
        const h = await bacaBeranda(k);
        expect(h.ringkasan.alat).toBe(80);
        expect(h.sertifikat).toEqual({ selesai: 7, menunggu: 7 });
        expect(lama.alat).toHaveBeenCalledTimes(1);
    });

    it('gives null counts and reports other errors without the old calls', async () => {
        const lama = klienLama();
        const tangani = vi.fn(() => false);
        const ringkasan500 = vi.fn(async () => {
            throw galat(500);
        });
        const k = { ...lama, ringkasan: ringkasan500 } as unknown as Parameters<typeof bacaBeranda>[0];
        const h = await bacaBeranda(k, tangani);
        expect(h.ringkasan.pengguna).toBeNull();
        expect(h.sertifikat.selesai).toBeNull();
        expect(tangani).toHaveBeenCalledTimes(1);
        expect(lama.alat).not.toHaveBeenCalled();
    });
});
