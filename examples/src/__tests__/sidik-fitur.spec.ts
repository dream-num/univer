import { describe, expect, it } from 'vitest';
import type { IDaftarFitur, IFiturSaklar } from '../sidik/api/tipe';
import { jelaskanGalatAkun } from '../sidik/akun-logika';
import { createStudioClient, parseDaftarFitur, parseHasilSimpanFitur } from '../sidik/api/client';
import { ApiError, apiErrorFromResponse } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import { bisaDibuka, cariBagian } from '../sidik/bagian';
import {
    adaPerubahan,
    nonaktifServer,
    periksaAlasanFitur,
    rencanaKirimFitur,
    selisihSaklar,
    teksDampakPerubahan,
    teksHasilSimpanFitur,
    terapkanSaklar,
} from '../sidik/fitur-logika';
import { cobaKirim } from '../sidik/ui/aksi-akun';

const FITUR: IFiturSaklar[] = [
    { kode: 'pindai_lembar', label: 'Pindai lembar kerja', deskripsi: 'Pindai di server.', aktif: true },
    { kode: 'kirim_email_sertifikat', label: 'Kirim sertifikat lewat surel', deskripsi: 'Surel.', aktif: true },
    { kode: 'ocr_cloud', label: 'OCR awan', deskripsi: 'Google Vision.', aktif: false },
];
const KODE = FITUR.map((f) => f.kode);

function daftar(nonaktif: string[]): IDaftarFitur {
    return { fitur: FITUR.map((f) => ({ ...f, aktif: !nonaktif.includes(f.kode) })), fitur_nonaktif: nonaktif };
}

describe('sidik feature switch rules', () => {
    it('sets one switch and keeps the order of the feature list, without duplicates', () => {
        expect(terapkanSaklar(FITUR, ['ocr_cloud'], 'pindai_lembar', false)).toEqual(['pindai_lembar', 'ocr_cloud']);
        expect(terapkanSaklar(FITUR, ['ocr_cloud', 'ocr_cloud'], 'ocr_cloud', false)).toEqual(['ocr_cloud']);
        expect(terapkanSaklar(FITUR, ['pindai_lembar', 'ocr_cloud'], 'ocr_cloud', true)).toEqual(['pindai_lembar']);
        expect(terapkanSaklar(FITUR, [], 'tidak_dikenal', false)).toEqual([]);
    });

    it('reads the off codes of the server in the order of the list', () => {
        expect(nonaktifServer({ fitur: FITUR, fitur_nonaktif: ['ocr_cloud', 'pindai_lembar'] })).toEqual(['pindai_lembar', 'ocr_cloud']);
    });

    it('diffs the switches', () => {
        const s = selisihSaklar(['ocr_cloud'], ['pindai_lembar']);
        expect(s).toEqual({ dimatikan: ['pindai_lembar'], dinyalakan: ['ocr_cloud'] });
        expect(adaPerubahan(s)).toBe(true);
        expect(adaPerubahan(selisihSaklar(['a'], ['a']))).toBe(false);
    });

    it('wants a reason of 5 to 400 characters after trimming', () => {
        expect(periksaAlasanFitur('   abcd  ').galat).toContain('minimal 5');
        expect(periksaAlasanFitur('  abcde ').alasan).toBe('abcde');
        expect(periksaAlasanFitur('x'.repeat(400)).alasan).toHaveLength(400);
        expect(periksaAlasanFitur('x'.repeat(401)).galat).toContain('paling banyak 400');
    });

    it('sends nothing without a change, even with a reason', () => {
        const r = rencanaKirimFitur({ fitur: FITUR, nonaktifAwal: ['ocr_cloud'], nonaktifKini: ['ocr_cloud'], alasan: 'alasan sah' });
        expect(r).toEqual({ jenis: 'tanpa_perubahan' });
    });

    it('refuses a change with a short reason', () => {
        const r = rencanaKirimFitur({ fitur: FITUR, nonaktifAwal: [], nonaktifKini: ['ocr_cloud'], alasan: 'oke' });
        expect(r.jenis).toBe('galat');
    });

    it('sends the whole new list and asks first only when something is turned off', () => {
        const mati = rencanaKirimFitur({ fitur: FITUR, nonaktifAwal: ['ocr_cloud'], nonaktifKini: ['pindai_lembar', 'ocr_cloud'], alasan: ' OCR salah baca ' });
        expect(mati).toMatchObject({
            jenis: 'kirim',
            isi: { fitur_nonaktif: ['pindai_lembar', 'ocr_cloud'], alasan: 'OCR salah baca' },
            perluKonfirmasi: true,
        });
        const nyala = rencanaKirimFitur({ fitur: FITUR, nonaktifAwal: ['ocr_cloud'], nonaktifKini: [], alasan: 'sudah dibetulkan' });
        expect(nyala).toMatchObject({ jenis: 'kirim', isi: { fitur_nonaktif: [], alasan: 'sudah dibetulkan' }, perluKonfirmasi: false });
    });

    it('says who is affected, by label', () => {
        const teks = teksDampakPerubahan(FITUR, { dimatikan: ['pindai_lembar'], dinyalakan: ['ocr_cloud'] });
        expect(teks).toContain('Dimatikan untuk semua pengguna lab ini: Pindai lembar kerja.');
        expect(teks).toContain('Dinyalakan lagi untuk semua pengguna lab ini: OCR awan.');
        expect(teksHasilSimpanFitur(FITUR, { pesan: 'Tidak ada perubahan.', dimatikan: [], dinyalakan: [] })).toBe('Tidak ada perubahan.');
    });

    it('opens the section for the Super Admin only', () => {
        const b = cariBagian('saklarFitur');
        expect(b.siap).toBe(true);
        expect(bisaDibuka(b, [], 'super_admin')).toBe(true);
        expect(bisaDibuka(b, [], 'admin')).toBe(false);
        expect(bisaDibuka(b, null, 'super_admin')).toBe(false);
    });
});

describe('sidik feature switch parser', () => {
    it('reads the list and demands that the rows agree with the off codes', () => {
        const d = parseDaftarFitur({ fitur: [{ kode: 'a', label: 'A', deskripsi: null, aktif: false }], fitur_nonaktif: ['a'] }, 'data');
        expect(d.fitur[0]).toEqual({ kode: 'a', label: 'A', deskripsi: '', aktif: false });
        expect(() => parseDaftarFitur({ fitur: [{ kode: 'a', label: 'A', aktif: true }], fitur_nonaktif: ['a'] }, 'data')).toThrow();
        expect(() => parseDaftarFitur({ fitur: [{ kode: 'a', label: 'A', aktif: 'ya' }], fitur_nonaktif: [] }, 'data')).toThrow();
        expect(() => parseDaftarFitur({ fitur: [] }, 'data')).toThrow();
        expect(() => parseDaftarFitur({ fitur: 'x', fitur_nonaktif: [] }, 'data')).toThrow();
    });

    it('reads the answer of a save', () => {
        const h = parseHasilSimpanFitur({
            message: 'Pengaturan fitur disimpan.',
            perubahan: { dimatikan: ['ocr_cloud'], dinyalakan: [] },
            data: daftar(['ocr_cloud']),
        });
        expect(h.pesan).toBe('Pengaturan fitur disimpan.');
        expect(h.dimatikan).toEqual(['ocr_cloud']);
        expect(h.daftar.fitur_nonaktif).toEqual(['ocr_cloud']);
        expect(() => parseHasilSimpanFitur({ message: 'x' })).toThrow();
    });
});

function klien(jawab: (metode: string, isi: unknown) => { status: number; body: unknown }, panggilan: Array<{ metode: string; path: string; isi: unknown }>) {
    const simpan = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k: string) => simpan.get(k) ?? null,
        setItem: (k: string, v: string) => void simpan.set(k, v),
        removeItem: (k: string) => void simpan.delete(k),
    } as Storage);
    tokenStore.set('token-uji');
    return createStudioClient({
        baseUrl: 'http://localhost:8000',
        tokenStore,
        fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const metode = init?.method ?? 'GET';
            const isi = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
            panggilan.push({ metode, path: new URL(String(input)).pathname, isi });
            const j = jawab(metode, isi);
            return new Response(JSON.stringify(j.body), { status: j.status, headers: { 'content-type': 'application/json' } });
        }) as typeof fetch,
    });
}

describe('sidik feature switch client', () => {
    it('reads with GET and replaces the whole list with PUT', async () => {
        const panggilan: Array<{ metode: string; path: string; isi: unknown }> = [];
        const c = klien((metode) => (metode === 'GET'
            ? { status: 200, body: { data: daftar(['ocr_cloud']) } }
            : { status: 200, body: { message: 'Pengaturan fitur disimpan.', perubahan: { dimatikan: ['pindai_lembar'], dinyalakan: [] }, data: daftar(['pindai_lembar', 'ocr_cloud']) } }), panggilan);

        const awal = await c.daftarFitur();
        expect(awal.fitur_nonaktif).toEqual(['ocr_cloud']);
        const rencana = rencanaKirimFitur({ fitur: awal.fitur, nonaktifAwal: nonaktifServer(awal), nonaktifKini: terapkanSaklar(awal.fitur, nonaktifServer(awal), 'pindai_lembar', false), alasan: 'OCR salah baca' });
        if (rencana.jenis !== 'kirim') {
            throw new Error('harus kirim');
        }
        const hasil = await c.simpanFitur(rencana.isi);
        expect(hasil.dimatikan).toEqual(['pindai_lembar']);
        expect(hasil.daftar.fitur_nonaktif).toEqual(['pindai_lembar', 'ocr_cloud']);
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual(['GET /api/studio/fitur', 'PUT /api/studio/fitur']);
        expect(panggilan[1].isi).toEqual({ fitur_nonaktif: ['pindai_lembar', 'ocr_cloud'], alasan: 'OCR salah baca' });
        expect(KODE).toContain('pindai_lembar');
    });

    it('turns a 422 on the reason into a sentence under the reason field, and a 422 on a code into a banner sentence', async () => {
        const panggilan: Array<{ metode: string; path: string; isi: unknown }> = [];
        const c = klien(() => ({ status: 422, body: { message: 'x', errors: { alasan: ['Alasan minimal 5 karakter.'], fitur_nonaktif: ['Fitur inti tidak bisa dimatikan.'] } } }), panggilan);
        const hasil = await cobaKirim(async () => {
            await c.simpanFitur({ fitur_nonaktif: ['pengisian'], alasan: 'abc' });
        }, () => false, ['alasan', 'fitur_nonaktif']);
        expect(hasil?.galat).toEqual({ alasan: 'Alasan minimal 5 karakter.', fitur_nonaktif: 'Fitur inti tidak bisa dimatikan.' });
        expect(hasil?.pesan).toBeUndefined();
    });

    it('says plain words for 403 and 429, never a stack', () => {
        const e403 = apiErrorFromResponse(403, { message: 'Forbidden' });
        expect(e403).toBeInstanceOf(ApiError);
        expect(jelaskanGalatAkun(e403).pesan).toContain('Akses ditolak');
        expect(jelaskanGalatAkun(apiErrorFromResponse(429, {}, '12')).pesan).toContain('12 detik');
    });
});
