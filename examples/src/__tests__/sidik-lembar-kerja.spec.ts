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

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { IBisaDiubahLembar, IPerubahanLembar } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import { cariBagian } from '../sidik/bagian';
import { buatPengetukGanda, JARAK_GESER_TEKS_PX } from '../sidik/ketuk-ganda-teks';
import {
    aturPengulangan,
    hapusTitik,
    hitungPerubahan,
    keteranganField,
    normalisasiTitik,
    petakanGalat,
    saringAlat,
    suntingTeks,
    suntingTitik,
    susunBodyPut,
    teksJumlahPerubahan,
    terapkan,
    tombolTambah,
} from '../sidik/lembar-kerja-logika';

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

// The shape of the pH worksheet as the API builds it (`LembarKerjaTemplate::bentukLengkap`), cut to what the screen reads.
const ASLI: Record<string, unknown> = {
    kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4',
    judul: 'Calibration Worksheet - pH Meter',
    jumlah_pengulangan: 5,
    bagian: [
        {
            kode: 'identitas_alat',
            halaman: 1,
            judul: 'EQUIPMENT IDENTITY AND CUSTOMER DATA',
            field: [
                { kode: 'tanggal_terima', label: 'Received Date', tipe: 'tanggal', sumber: null, satuan: null, hanya_admin: false },
                { kode: 'equipment.range_resolusi', label: '2. Range/Resolution', tipe: 'teks', sumber: 'otomatis', satuan: 'pH', hanya_admin: false },
                { kode: 'alat_model', label: '3. Type/Model', tipe: 'teks', sumber: null, satuan: null, hanya_admin: false },
                { kode: 'thermohygro_standard_id', label: '6. Thermohygro used', tipe: 'pilihan', sumber: 'master_thermohygro', satuan: null, hanya_admin: false },
                { kode: 'rahasia', label: 'Hanya admin', tipe: 'teks', sumber: null, satuan: null, hanya_admin: true },
            ],
        },
        {
            kode: 'hasil',
            halaman: 2,
            judul: 'CALIBRATION RESULT',
            field: [],
            tabel: [
                {
                    tahap: 'sebelum_adjustment',
                    judul: 'Before adjustment Reading',
                    baris: [{ titik_ukur: 4, label: '4.00' }, { titik_ukur: 7, label: '7.00' }, { titik_ukur: 10.01, label: '10.01' }],
                    kolom: [{ kode: 'pembacaan', label: 'pH', tipe: 'angka', satuan: 'pH' }, { kode: 'suhu', label: '°C', tipe: 'angka', satuan: '°C' }],
                    pengulangan: [1, 2, 3, 4, 5],
                },
            ],
        },
    ],
};

const BISA: IBisaDiubahLembar = { field_terkunci: ['alat_model'], titik: true, pengulangan: true, pengulangan_min: 1, pengulangan_maks: 10 };
const BISA_TERKUNCI: IBisaDiubahLembar = { field_terkunci: [], titik: false, pengulangan: false, pengulangan_min: null, pengulangan_maks: null };

describe('Studio lembar kerja alat: client', () => {
    it('reads the list, the detail, and treats an empty PHP array of changes as no changes', async () => {
        const f = vi.fn()
            .mockResolvedValueOnce(json({ data: [{ profil: 'ph_meter', nama: 'pH Meter', kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4', jumlah_perubahan: 0, diubah_pada: null, diubah_oleh: null }] }))
            .mockResolvedValueOnce(json({ data: { profil: 'ph_meter', nama: 'pH Meter', bentuk: ASLI, asli: ASLI, perubahan: [], bisa_diubah: BISA, versi: null } }));
        const c = klien(f);
        const daftar = await c.daftarLembarKerja();
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/lembar-kerja');
        expect(daftar[0]).toMatchObject({ profil: 'ph_meter', jumlah_perubahan: 0, diubah_oleh: null });
        const d = await c.detailLembarKerja('ph_meter');
        expect(String(f.mock.calls[1]?.[0])).toBe('http://x/api/studio/lembar-kerja/ph_meter');
        expect(d.perubahan).toEqual({});
        expect(d.bisa_diubah).toEqual(BISA);
        expect(d.versi).toBeNull();
    });

    it('sends the whole changes object with PUT and the note only when there is one', async () => {
        const f = vi.fn().mockImplementation(async () => json({ data: { profil: 'ph_meter', nama: 'pH Meter', bentuk: ASLI, asli: ASLI, perubahan: { judul: 'Baru' }, bisa_diubah: BISA, versi: 3 } }));
        const c = klien(f);
        const r = await c.simpanLembarKerja('ph_meter', { judul: 'Baru', titik: { sebelum_adjustment: ['4.00', '7.00'] } });
        const init = f.mock.calls[0]?.[1] as RequestInit;
        expect(init.method).toBe('PUT');
        expect(JSON.parse(String(init.body))).toEqual({ perubahan: { judul: 'Baru', titik: { sebelum_adjustment: ['4.00', '7.00'] } } });
        expect(r.versi).toBe(3);
        await c.simpanLembarKerja('ph_meter', {}, ' alasan ');
        expect(JSON.parse(String((f.mock.calls[1]?.[1] as RequestInit).body))).toEqual({ perubahan: {}, catatan: 'alasan' });
    });

    it('restores a version or the original (null) and reads the history', async () => {
        const f = vi.fn()
            .mockResolvedValueOnce(json({ data: { profil: 'ph_meter', nama: 'pH Meter', bentuk: ASLI, asli: ASLI, perubahan: {}, bisa_diubah: BISA, versi: null } }))
            .mockResolvedValueOnce(json({ data: [{ versi: 2, diubah_pada: '2026-12-16T01:00:00Z', diubah_oleh: 'Admin', catatan: null, ringkas: ['Judul diubah'] }] }));
        const c = klien(f);
        await c.kembalikanLembarKerja('ph_meter', null);
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/lembar-kerja/ph_meter/kembalikan');
        expect(JSON.parse(String((f.mock.calls[0]?.[1] as RequestInit).body))).toEqual({ versi: null });
        const r = await c.riwayatLembarKerja('ph_meter');
        expect(String(f.mock.calls[1]?.[0])).toBe('http://x/api/studio/lembar-kerja/ph_meter/riwayat');
        expect(r[0]).toMatchObject({ versi: 2, ringkas: ['Judul diubah'] });
    });

    it('keeps the 422 field errors of a save', async () => {
        const f = vi.fn().mockImplementation(async () => json({ message: 'Tidak sah.', errors: { 'perubahan.field.alat_model.label': ['Label tidak boleh kosong.'] } }, 422));
        const salah = await klien(f).simpanLembarKerja('ph_meter', {}).catch((e: unknown) => e);
        expect(salah).toBeInstanceOf(ApiError);
        expect((salah as ApiError).status).toBe(422);
        expect((salah as ApiError).errors['perubahan.field.alat_model.label']).toEqual(['Label tidak boleh kosong.']);
    });

    it('rejects a detail without a shape as a broken contract', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: { profil: 'x', nama: 'X', asli: {}, perubahan: {}, bisa_diubah: BISA, versi: null } }));
        await expect(klien(f).detailLembarKerja('x')).rejects.toMatchObject({ kind: 'kontrak' });
    });
});

describe('Studio lembar kerja alat: render of the shape', () => {
    it('turns the shape into sections, fields with grey box text, and a points x repeats table', () => {
        const l = terapkan(ASLI, {}, BISA);
        expect(l.kodeDokumen).toBe('SIDIK-FM-CAL-0509_Rev.4');
        expect(l.judul).toBe('Calibration Worksheet - pH Meter');
        expect(l.jumlahHalaman).toBe(2);
        expect(l.bagian.map((b) => b.judul)).toEqual(['EQUIPMENT IDENTITY AND CUSTOMER DATA', 'CALIBRATION RESULT']);
        const f = l.bagian[0]?.field ?? [];
        // A field for admins only is not on the lab worksheet, so it is not drawn here either.
        expect(f.map((x) => x.id)).toEqual(['tanggal_terima', 'equipment.range_resolusi', 'alat_model', 'thermohygro_standard_id']);
        expect(f.map((x) => x.keterangan)).toEqual(['tanggal', 'terisi otomatis', 'diketik teknisi', 'pilih dari daftar']);
        expect(f[1]?.satuan).toBe('pH');
        expect(f[2]?.terkunci).toBe(true);
        const t = l.bagian[1]?.tabel[0];
        expect(t).toMatchObject({ kunci: 'sebelum_adjustment', judul: 'Before adjustment Reading', kepalaTitik: 'Titik (pH)', kolomTambahan: ['Suhu (°C)'], pengulangan: 5 });
        // Points keep the printed text, so no number is rounded or reformatted.
        expect(t?.titik).toEqual(['4.00', '7.00', '10.01']);
    });

    it('does not put coordinates or technical ids in the grey boxes and labels', () => {
        const l = terapkan(ASLI, {}, BISA);
        const teksSemua = JSON.stringify(l.bagian.map((b) => [b.judul, b.field.map((x) => [x.label, x.keterangan])]));
        expect(teksSemua).not.toMatch(/alat_model|thermohygro_standard_id|master_/);
    });

    it('shows the draft texts, points and repeat count over the original', () => {
        const draf: IPerubahanLembar = { judul: 'Baru', bagian: { hasil: { judul: 'HASIL' } }, field: { alat_model: { label: 'Tipe' } }, titik: { sebelum_adjustment: ['4.00', '9.18'] }, jumlah_pengulangan: 3 };
        const l = terapkan(ASLI, draf, BISA);
        expect(l.judul).toBe('Baru');
        expect(l.bagian[1]?.judul).toBe('HASIL');
        expect(l.bagian[0]?.field[2]?.label).toBe('Tipe');
        expect(l.bagian[1]?.tabel[0]?.titik).toEqual(['4.00', '9.18']);
        expect(l.bagian[1]?.tabel[0]?.pengulangan).toBe(3);
    });

    it('survives a shape with no sections or tables', () => {
        expect(terapkan({}, {}, BISA)).toEqual({ kodeDokumen: null, judul: '', jumlahHalaman: 1, bagian: [] });
        expect(terapkan({ bagian: [{ kode: 'x', judul: 'X', tabel: [{}] }] }, {}, BISA).bagian[0]?.tabel[0]).toMatchObject({ titik: [], pengulangan: 0 });
    });

    it('words the grey box by type and source', () => {
        expect(keteranganField('teks', 'otomatis')).toBe('terisi otomatis');
        expect(keteranganField('angka', null)).toBe('diketik teknisi');
        expect(keteranganField('centang', null)).toBe('centang');
        expect(keteranganField('teks', 'master_ruangan')).toBe('pilih dari daftar');
    });
});

describe('Studio lembar kerja alat: edit, cancel and count', () => {
    it('counts the changes against what is saved and goes back to zero when the draft is the saved state', () => {
        expect(hitungPerubahan({}, {})).toBe(0);
        const a = suntingTeks({}, ASLI, { jenis: 'judul' }, 'Baru').draf as IPerubahanLembar;
        const b = suntingTeks(a, ASLI, { jenis: 'field', id: 'alat_model', sifat: 'label' }, 'Tipe').draf as IPerubahanLembar;
        expect(hitungPerubahan({}, a)).toBe(1);
        expect(hitungPerubahan({}, b)).toBe(2);
        expect(teksJumlahPerubahan(2)).toBe('2 perubahan belum disimpan');
        // Cancel = the draft goes back to the saved changes.
        expect(hitungPerubahan(a, a)).toBe(0);
        // A list of points counts once per table, not once per point.
        const c = suntingTitik({}, ASLI, 'sebelum_adjustment', 3, '12,5').draf as IPerubahanLembar;
        const d = suntingTitik(c, ASLI, 'sebelum_adjustment', 4, '14').draf as IPerubahanLembar;
        expect(hitungPerubahan({}, d)).toBe(1);
    });

    it('typing the original text back removes the change; an empty text is refused', () => {
        const a = suntingTeks({}, ASLI, { jenis: 'judul' }, '  Baru ').draf as IPerubahanLembar;
        expect(a).toEqual({ judul: 'Baru' });
        expect(suntingTeks(a, ASLI, { jenis: 'judul' }, 'Calibration Worksheet - pH Meter').draf).toEqual({});
        expect(suntingTeks(a, ASLI, { jenis: 'judul' }, '   ').galat).toBe('Tulisan tidak boleh kosong.');
        const f = suntingTeks({}, ASLI, { jenis: 'field', id: 'equipment.range_resolusi', sifat: 'satuan' }, 'mV').draf;
        expect(f).toEqual({ field: { 'equipment.range_resolusi': { satuan: 'mV' } } });
        expect(suntingTeks(f as IPerubahanLembar, ASLI, { jenis: 'field', id: 'equipment.range_resolusi', sifat: 'satuan' }, 'pH').draf).toEqual({});
        expect(suntingTeks({}, ASLI, { jenis: 'bagian', kode: 'hasil' }, 'HASIL').draf).toEqual({ bagian: { hasil: { judul: 'HASIL' } } });
    });

    it('does not change the draft it was given', () => {
        const awal: IPerubahanLembar = { judul: 'A' };
        suntingTeks(awal, ASLI, { jenis: 'judul' }, 'B');
        expect(awal).toEqual({ judul: 'A' });
    });

    it('accepts a point with a comma as typed, with no rounding, and refuses text and doubles', () => {
        expect(normalisasiTitik('4,00')).toBe('4.00');
        expect(normalisasiTitik('9.1800')).toBe('9.1800');
        expect(normalisasiTitik('abc')).toBeNull();
        expect(normalisasiTitik('1e3')).toBeNull();
        const baru = suntingTitik({}, ASLI, 'sebelum_adjustment', 3, '9,18');
        expect(baru.draf).toEqual({ titik: { sebelum_adjustment: ['4.00', '7.00', '10.01', '9.18'] } });
        expect(suntingTitik({}, ASLI, 'sebelum_adjustment', 3, 'abc').galat).toBe('Isi dengan angka, misalnya 4,00.');
        expect(suntingTitik({}, ASLI, 'sebelum_adjustment', 3, '7').galat).toBe('Titik ini sudah ada.');
        // Changing a point to its own value is not a double of itself.
        expect(suntingTitik({}, ASLI, 'sebelum_adjustment', 1, '7.0').draf).toEqual({ titik: { sebelum_adjustment: ['4.00', '7.0', '10.01'] } });
    });

    it('removes a point but keeps at least one', () => {
        const a = hapusTitik({}, ASLI, 'sebelum_adjustment', 1).draf as IPerubahanLembar;
        expect(a.titik?.sebelum_adjustment).toEqual(['4.00', '10.01']);
        const satu: IPerubahanLembar = { titik: { sebelum_adjustment: ['4.00'] } };
        expect(hapusTitik(satu, ASLI, 'sebelum_adjustment', 0).galat).toBe('Minimal satu titik.');
        // The original list again = no change.
        const ubah: IPerubahanLembar = { titik: { sebelum_adjustment: ['4.00', '7.0', '10.01'] } };
        expect(suntingTitik(ubah, ASLI, 'sebelum_adjustment', 1, '7.00').draf).toEqual({});
    });

    it('keeps the repeat count inside the limits of the server', () => {
        expect(aturPengulangan({}, ASLI, BISA, 7).draf).toEqual({ jumlah_pengulangan: 7 });
        expect(aturPengulangan({}, ASLI, BISA, 11).galat).toBe('Jumlah ulangan harus 1 sampai 10.');
        expect(aturPengulangan({}, ASLI, BISA, 0).galat).toBeDefined();
        expect(aturPengulangan({ jumlah_pengulangan: 7 }, ASLI, BISA, 5).draf).toEqual({});
    });
});

describe('Studio lembar kerja alat: body of PUT and the add buttons', () => {
    it('sends only the changes, without empty groups', () => {
        expect(susunBodyPut({}, BISA)).toEqual({ perubahan: {} });
        const draf: IPerubahanLembar = { judul: 'Baru', field: { alat_model: { label: 'Tipe' } }, titik: { sebelum_adjustment: ['4.00'] }, jumlah_pengulangan: 3 };
        expect(susunBodyPut(draf, BISA)).toEqual({ perubahan: draf });
    });

    it('leaves out points and repeats when the profile does not allow them', () => {
        const draf: IPerubahanLembar = { judul: 'Baru', titik: { sebelum_adjustment: ['4.00'] }, jumlah_pengulangan: 3 };
        expect(susunBodyPut(draf, BISA_TERKUNCI)).toEqual({ perubahan: { judul: 'Baru' } });
    });

    it('hides "+ Titik" and "+ Ulangan" when the profile does not allow them', () => {
        expect(tombolTambah(BISA)).toEqual({ titik: true, ulangan: true });
        expect(tombolTambah(BISA_TERKUNCI)).toEqual({ titik: false, ulangan: false });
        expect(tombolTambah({ ...BISA, pengulangan: false })).toEqual({ titik: true, ulangan: false });
    });
});

describe('Studio lembar kerja alat: 422 next to the text', () => {
    it('puts each field error at the text it belongs to, also when the id has dots', () => {
        const peta = petakanGalat({
            'perubahan.judul': ['Judul kosong.'],
            'perubahan.field.equipment.range_resolusi.label': ['Label kosong.'],
            'perubahan.field.alat_model.satuan': ['Satuan salah.'],
            'perubahan.bagian.hasil.judul': ['Bagian kosong.'],
            'perubahan.titik.sebelum_adjustment.2': ['Bukan angka.'],
            'perubahan.jumlah_pengulangan': ['Di luar batas.'],
        }, 'Tidak sah.');
        expect(peta.perTarget).toEqual({
            judul: 'Judul kosong.',
            'field:equipment.range_resolusi:label': 'Label kosong.',
            'field:alat_model:satuan': 'Satuan salah.',
            'bagian:hasil': 'Bagian kosong.',
            'titik:sebelum_adjustment': 'Bukan angka.',
            pengulangan: 'Di luar batas.',
        });
        expect(peta.umum).toEqual([]);
    });

    it('keeps an error that belongs to no text as a general sentence, or the server message when there are none', () => {
        expect(petakanGalat({ perubahan: ['Tidak boleh mengubah ini.'] }, 'x').umum).toEqual(['Tidak boleh mengubah ini.']);
        expect(petakanGalat({}, 'Tidak sah.').umum).toEqual(['Tidak sah.']);
    });
});

describe('Studio lembar kerja alat: list and menu', () => {
    const DAFTAR = [
        { profil: 'ph_meter', nama: 'pH Meter', kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4', jumlah_perubahan: 0, diubah_pada: null, diubah_oleh: null },
        { profil: 'timbangan', nama: 'Timbangan', kode_dokumen: null, jumlah_perubahan: 2, diubah_pada: null, diubah_oleh: null },
    ];

    it('searches by name or document code', () => {
        expect(saringAlat(DAFTAR, '')).toHaveLength(2);
        expect(saringAlat(DAFTAR, 'timb').map((a) => a.profil)).toEqual(['timbangan']);
        expect(saringAlat(DAFTAR, '0509').map((a) => a.profil)).toEqual(['ph_meter']);
        expect(saringAlat(DAFTAR, 'zzz')).toEqual([]);
    });

    it('adds the section for the Super Admin only, in the group LEMBAR KERJA', () => {
        const b = cariBagian('lembarKerjaAlat');
        expect(b).toMatchObject({ label: 'Lembar kerja alat', kelompok: 'LEMBAR KERJA', siap: true, peran: 'super_admin' });
        expect(cariBagian('lembarHitung').label).toBe('Rumus & hitung');
        expect(cariBagian('formulir').label).toBe('Peta foto kamera');
        expect(cariBagian('workbookAlat').label).toBe('Master Excel');
    });
});

// Real answers of the API (`StudioLembarKerjaTest` setup, pH Meter), captured from the server code of 16 Dec 2026.
const FX = JSON.parse(readFileSync(new URL('./fixtures/lembar-kerja-ph-meter.json', import.meta.url), 'utf8')) as {
    detail: Record<string, unknown>;
    daftar: unknown[];
    riwayat: unknown[];
    galat_titik: { message: string; errors: Record<string, string[]> };
};

describe('Studio lembar kerja alat: real pH Meter answer of the API', () => {
    async function detailNyata() {
        const f = vi.fn().mockImplementation(async () => json({ data: FX.detail }));
        return klien(f).detailLembarKerja('ph_meter');
    }

    it('parses the list, the detail and the history as the server sends them', async () => {
        const f = vi.fn()
            .mockImplementationOnce(async () => json({ data: FX.daftar }))
            .mockImplementationOnce(async () => json({ data: FX.riwayat }));
        const c = klien(f);
        const daftar = await c.daftarLembarKerja();
        expect(daftar.length).toBeGreaterThan(10);
        expect(daftar.find((a) => a.profil === 'ph_meter')).toMatchObject({ kode_dokumen: expect.stringContaining('0509') });
        const r = await c.riwayatLembarKerja('ph_meter');
        expect(r[0]).toMatchObject({ versi: 1, catatan: 'x' });
        expect(r[0]?.ringkas[1]).toBe('Jumlah ulangan: 5 menjadi 3');
        const d = await detailNyata();
        expect(d.versi).toBeNull();
        expect(d.perubahan).toEqual({});
        // Points never change on any profile; repeats only inside the range of the server.
        expect(d.bisa_diubah).toMatchObject({ titik: false, pengulangan: true, pengulangan_min: 2, pengulangan_maks: 10 });
    });

    it('draws two pages, the two result tables with 5 repeats, and hides every way to change points', async () => {
        const d = await detailNyata();
        const l = terapkan(d.asli, d.perubahan, d.bisa_diubah);
        expect(l.jumlahHalaman).toBe(2);
        expect(l.bagian.map((b) => b.halaman)).toEqual([1, 1, 1, 1, 2, 2]);
        const tabel = l.bagian.flatMap((b) => b.tabel);
        expect(tabel.map((t) => [t.kunci, t.pengulangan, t.titik])).toEqual([
            ['sebelum_adjustment', 5, ['4.00', '7.00', '10.01']],
            ['sesudah_adjustment', 5, ['4.00', '7.00', '10.01']],
        ]);
        expect(tombolTambah(d.bisa_diubah)).toEqual({ titik: false, ulangan: true });
        // The printed standards of the section "Standar Used" are rows, not points.
        expect(l.bagian[2]?.baris).toHaveLength(5);
    });

    it('keeps the repeat count inside 2 to 10 as the server does', async () => {
        const d = await detailNyata();
        expect(aturPengulangan({}, d.asli, d.bisa_diubah, 1).galat).toBe('Jumlah ulangan harus 2 sampai 10.');
        expect(aturPengulangan({}, d.asli, d.bisa_diubah, 11).galat).toBeDefined();
        expect(aturPengulangan({}, d.asli, d.bisa_diubah, 2).draf).toEqual({ jumlah_pengulangan: 2 });
        expect(aturPengulangan({ jumlah_pengulangan: 2 }, d.asli, d.bisa_diubah, 5).draf).toEqual({});
    });

    it('edits a field whose id has dots and stars, and sends the full set in the keys the server reads', async () => {
        const d = await detailNyata();
        const idPunyaTitik = d.bisa_diubah.field_terkunci.find((id) => id.includes('.')) as string;
        expect(idPunyaTitik).toBeDefined();
        const draf = suntingTeks({}, d.asli, { jenis: 'field', id: idPunyaTitik, sifat: 'label' }, 'Label baru').draf as IPerubahanLembar;
        const draf2 = suntingTeks(draf, d.asli, { jenis: 'judul' }, 'Judul baru').draf as IPerubahanLembar;
        const body = susunBodyPut({ ...draf2, jumlah_pengulangan: 3 }, d.bisa_diubah);
        expect(body).toEqual({ perubahan: { judul: 'Judul baru', field: { [idPunyaTitik]: { label: 'Label baru' } }, jumlah_pengulangan: 3 } });
    });

    it('maps the real 422 sentences next to their text', async () => {
        const peta = petakanGalat(FX.galat_titik.errors, FX.galat_titik.message);
        expect(peta.perTarget).toEqual({});
        expect(peta.umum).toEqual(['Lembar ini tidak mengizinkan perubahan titik ukur.']);
        const terkunci = petakanGalat({ 'perubahan.field.alat_model.hapus': ['Isian ini dipakai hitung dan terkunci.'], 'perubahan.field.equipment.nama_alat.label': ['Label tidak boleh kosong (maksimal 200 huruf).'] }, 'x');
        expect(terkunci.perTarget).toEqual({ 'field:equipment.nama_alat:label': 'Label tidak boleh kosong (maksimal 200 huruf).' });
        expect(terkunci.umum).toEqual(['Isian ini dipakai hitung dan terkunci.']);
    });

    it('reads a unit the server set to null as "no unit"', async () => {
        const f = vi.fn().mockImplementation(async () => json({ data: { ...FX.detail, perubahan: { field: { 'equipment.range_resolusi': { satuan: null } } }, versi: 2 } }));
        const d = await klien(f).detailLembarKerja('ph_meter');
        expect(d.perubahan).toEqual({ field: { 'equipment.range_resolusi': { satuan: '' } } });
        const l = terapkan(d.asli, d.perubahan, d.bisa_diubah);
        expect(l.bagian[0]?.field.find((x) => x.id === 'equipment.range_resolusi')?.satuan).toBeNull();
    });
});

describe('Studio lembar kerja alat: double tap to edit, a drag never edits', () => {
    const p = (x: number, y: number, t: number) => ({ x, y, t });

    it('a single tap only highlights', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        expect(k.naik(p(5, 5, 40))).toBe('sorot');
    });

    it('two taps on the same text within 300 ms open the edit, a third starts over', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        expect(k.naik(p(5, 5, 40))).toBe('sorot');
        k.turun(p(6, 5, 150));
        expect(k.naik(p(6, 5, 190))).toBe('edit');
        k.turun(p(6, 5, 250));
        expect(k.naik(p(6, 5, 290))).toBe('sorot');
    });

    it('two slow taps (over 300 ms apart) do not edit', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        k.naik(p(5, 5, 40));
        k.turun(p(5, 5, 500));
        expect(k.naik(p(5, 5, 540))).toBe('sorot');
    });

    it('a drag or scroll never edits, and it cancels a first tap', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        k.geser(p(5, 5 + JARAK_GESER_TEKS_PX + 1, 30));
        expect(k.naik(p(5, 40, 60))).toBe('geser');
        // The tap before the drag does not pair with the tap after it.
        const j = buatPengetukGanda();
        j.turun(p(5, 5, 0));
        j.naik(p(5, 5, 30));
        j.turun(p(5, 5, 100));
        j.geser(p(5, 60, 120));
        expect(j.naik(p(5, 60, 140))).toBe('geser');
        j.turun(p(5, 5, 200));
        expect(j.naik(p(5, 5, 230))).toBe('sorot');
    });

    it('a gesture the browser took (scroll, second finger) is forgotten', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        k.naik(p(5, 5, 30));
        k.turun(p(5, 5, 100));
        k.batal();
        expect(k.naik(p(5, 5, 130))).toBe('geser');
        k.turun(p(5, 5, 150));
        expect(k.naik(p(5, 5, 180))).toBe('sorot');
    });

    it('two taps that land far apart are not a double tap', () => {
        const k = buatPengetukGanda();
        k.turun(p(5, 5, 0));
        k.naik(p(5, 5, 30));
        k.turun(p(80, 5, 100));
        expect(k.naik(p(80, 5, 130))).toBe('sorot');
    });
});
