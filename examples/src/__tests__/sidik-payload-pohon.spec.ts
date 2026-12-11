import { describe, expect, it, vi } from 'vitest';
import { AngkaTeks, keTeksJson, parseJsonAngkaTeks } from '../sidik/api/angka-teks';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import {
    bacaNilaiKotak,
    bagianPayload,
    kunciJalur,
    nilaiDi,
    susunSimpanPayload,
    terapkanKetikan,
} from '../sidik/payload-pohon-logika';

const TEKS = `{"equipment_id":7,"status":"menunggu_approval","catatan_teknisi":null,"alat_serial_number":"1200",
"measurements":[
 {"titik_ukur":10.0,"pembacaan":[10.10,10.20,null],"sensor_grid":[{"no":1,"pembacaan":[1.50,1.60]},{"no":2,"pembacaan":[2.50,2.60]}]},
 {"titik_ukur":20.0,"pembacaan":[20.10,20.20,20.30]}],
"spesifikasi_alat":{"micrometer":{"rentang":"0-25","ulang":[1.0,2.0]}}}`;

function pohon() {
    return parseJsonAngkaTeks(TEKS);
}

describe('bagianPayload (tree to grouped tables)', () => {
    const bagian = bagianPayload(pohon());

    it('plain values of the root become label + box items', () => {
        const umum = bagian.find((b) => b.judul === 'Umum');
        expect(umum?.skalar.map((s) => s.kunci)).toEqual(['equipment_id', 'status', 'catatan_teknisi', 'alat_serial_number']);
        expect(umum?.skalar.find((s) => s.kunci === 'catatan_teknisi')?.jenis).toBe('kosong');
    });

    it('an array of objects is a table; a list of numbers inside a row is spread over columns', () => {
        const tabel = bagian.find((b) => b.judul === 'measurements');
        expect(tabel?.kolom).toEqual(['titik_ukur', 'pembacaan 1', 'pembacaan 2', 'pembacaan 3']);
        expect(tabel?.baris).toHaveLength(2);
        expect(tabel?.baris[0].map((s) => s?.teks)).toEqual(['10.0', '10.10', '10.20', '']);
        expect(tabel?.baris[0][1]?.kunci).toBe('measurements.0.pembacaan.0');
    });

    it('a nested array of objects gets its own table under the row', () => {
        const grid = bagian.find((b) => b.judul === 'measurements › 1 › sensor_grid');
        expect(grid?.kolom).toEqual(['no', 'pembacaan 1', 'pembacaan 2']);
        expect(grid?.baris[1].map((s) => s?.teks)).toEqual(['2', '2.50', '2.60']);
    });

    it('a nested object becomes a section with its own plain values and list rows', () => {
        expect(bagian.find((b) => b.judul === 'spesifikasi_alat › micrometer')?.skalar.map((s) => s.kunci)).toEqual(['spesifikasi_alat.micrometer.rentang']);
        const ulang = bagian.find((b) => b.judul === 'spesifikasi_alat › micrometer › ulang');
        expect(ulang?.baris[0].map((s) => s?.teks)).toEqual(['1.0', '2.0']);
    });

    it('a row that lacks a column leaves an empty slot', () => {
        const campur = parseJsonAngkaTeks('{"a":[{"x":1,"y":2},{"x":3}]}');
        const tabel = bagianPayload(campur)[0];
        expect(tabel.kolom).toEqual(['x', 'y']);
        expect(tabel.baris[1][1]).toBeNull();
    });
});

describe('raw strings are kept', () => {
    it('the parsed tree writes back byte for byte (trailing zeros, long numbers)', () => {
        const teks = '{"a":[10.10,1.50,0.0000100,123456789012.345678]}';
        expect(keTeksJson(parseJsonAngkaTeks(teks))).toBe(teks);
    });

    it('an untouched tree after applying no typing is identical text', () => {
        const hasil = terapkanKetikan(pohon(), new Map());
        expect(hasil.berubah).toEqual([]);
        expect(keTeksJson(hasil.pohon!)).toBe(keTeksJson(pohon()));
    });

    it('typed numbers keep their exact text: 50.10 stays 50.10, a comma becomes a dot', () => {
        const ketikan = new Map([
            ['measurements.0.pembacaan.0', { jalur: ['measurements', 0, 'pembacaan', 0], teks: '10,300' }],
            ['measurements.1.titik_ukur', { jalur: ['measurements', 1, 'titik_ukur'], teks: '20.500' }],
        ]);
        const hasil = terapkanKetikan(pohon(), ketikan);
        expect(hasil.berubah).toEqual(['measurements.0.pembacaan.0', 'measurements.1.titik_ukur']);
        const teks = keTeksJson(hasil.pohon!);
        expect(teks).toContain('"pembacaan":[10.300,10.20,null]');
        expect(teks).toContain('"titik_ukur":20.500');
        // Other numbers were not reformatted.
        expect(teks).toContain('"titik_ukur":10.0,');
        expect(teks).toContain('"pembacaan":[20.10,20.20,20.30]');
    });

    it('does not change the original tree', () => {
        const asli = pohon();
        terapkanKetikan(asli, new Map([['equipment_id', { jalur: ['equipment_id'], teks: '9' }]]));
        expect((nilaiDi(asli, ['equipment_id']) as AngkaTeks).teks).toBe('7');
    });

    it('typing the stored text back is not a change', () => {
        const hasil = terapkanKetikan(pohon(), new Map([['measurements.0.pembacaan.0', { jalur: ['measurements', 0, 'pembacaan', 0], teks: '10.10' }]]));
        expect(hasil.berubah).toEqual([]);
    });
});

describe('bacaNilaiKotak', () => {
    it('a number box: empty is null, junk is an error, exponent is accepted', () => {
        const asli = new AngkaTeks('1.5');
        expect(bacaNilaiKotak(asli, '  ', undefined)).toEqual({ node: null });
        expect(bacaNilaiKotak(asli, '1.5.2', undefined).galat).toContain('bukan angka');
        expect((bacaNilaiKotak(asli, '1e-3', undefined).node as AngkaTeks).teks).toBe('1e-3');
    });

    it('an empty box that gets a number becomes a number, except members that are text by nature', () => {
        expect((bacaNilaiKotak(null, '25,5', 'pembacaan_x').node as AngkaTeks).teks).toBe('25.5');
        expect(bacaNilaiKotak(null, '123', 'alat_serial_number').node).toBe('123');
        expect(bacaNilaiKotak(null, 'catatan', 'catatan_teknisi').node).toBe('catatan');
    });

    it('a text value stays text, a bool follows the select', () => {
        expect(bacaNilaiKotak('lab', 'onsite', 'lokasi').node).toBe('onsite');
        expect(bacaNilaiKotak(true, 'false', 'x').node).toBe(false);
    });
});

describe('susunSimpanPayload', () => {
    const ubah = new Map([['measurements.0.pembacaan.1', { jalur: ['measurements', 0, 'pembacaan', 1], teks: '10.25' }]]);

    it('refuses with nothing changed, a number that is not a number, or a short reason', () => {
        expect(susunSimpanPayload(pohon(), new Map(), 'Alasan yang cukup panjang').galat).toContain('Belum ada isian');
        const rusak = new Map([['measurements.0.pembacaan.1', { jalur: ['measurements', 0, 'pembacaan', 1], teks: 'abc' }]]);
        expect(susunSimpanPayload(pohon(), rusak, 'Alasan yang cukup panjang').galat).toContain('bukan angka');
        expect(susunSimpanPayload(pohon(), ubah, 'pendek').galat).toContain('minimal 10');
    });

    it('returns the new tree and the trimmed reason when everything is fine', () => {
        const hasil = susunSimpanPayload(pohon(), ubah, '  Salah baca kertas, benar 10.25.  ');
        expect(hasil.galat).toBeUndefined();
        expect(hasil.alasan).toBe('Salah baca kertas, benar 10.25.');
        expect(hasil.berubah).toEqual(['measurements.0.pembacaan.1']);
        expect(kunciJalur(['a', 1, 'b'])).toBe('a.1.b');
    });
});

function json(body: string, status = 200): Response {
    return new Response(body, { status, headers: { 'Content-Type': 'application/json' } });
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

describe('client payloadSesi / simpanPayloadSesi', () => {
    it('reads the payload with numbers as text and sends the edited tree with the typed text', async () => {
        const fetchImpl = vi.fn()
            .mockResolvedValueOnce(json('{"data":{"jenis":"pembacaan","status":"menunggu_approval","payload":{"equipment_id":7,"measurements":[{"titik_ukur":10.0,"pembacaan":[10.10,10.20]}]}}}'))
            .mockResolvedValueOnce(json('{"data":{"id":7,"nomor_sesi":"S-7","status":"menunggu_approval","pembacaan_mentah":[]}}'));
        const c = klien(fetchImpl);
        const muatan = await c.payloadSesi(7);
        expect(fetchImpl.mock.calls[0][0]).toBe('http://x/api/studio/sesi/7/payload');
        expect(keTeksJson(muatan.payload)).toBe('{"equipment_id":7,"measurements":[{"titik_ukur":10.0,"pembacaan":[10.10,10.20]}]}');

        const hasil = susunSimpanPayload(muatan.payload, new Map([['measurements.0.pembacaan.1', { jalur: ['measurements', 0, 'pembacaan', 1], teks: '10.250' }]]), 'Salah baca kertas, benar 10.250');
        await c.simpanPayloadSesi(7, hasil.pohon!, hasil.alasan!).catch(() => undefined);
        const [url, init] = fetchImpl.mock.calls[1] as [string, RequestInit];
        expect(url).toBe('http://x/api/studio/sesi/7/payload');
        expect(init.method).toBe('PUT');
        expect(init.body).toBe('{"payload":{"equipment_id":7,"measurements":[{"titik_ukur":10.0,"pembacaan":[10.10,10.250]}]},"alasan":"Salah baca kertas, benar 10.250"}');
    });
});
