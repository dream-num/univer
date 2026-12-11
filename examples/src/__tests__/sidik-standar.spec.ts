import { describe, expect, it } from 'vitest';
import type { IStandar } from '../sidik/api/tipe';
import {
    nilaiAwalStandar,
    periksaFormStandar,
    saringStandar,
    teksBerlakuStandar,
    teksKonfirmasiHapusStandar,
} from '../sidik/akun-logika';
import { createStudioClient, parseStandar } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';

function standar(sebagian: Partial<IStandar> = {}): IStandar {
    return {
        id: 3,
        nama: 'Gauge Block Set',
        merk: 'Mitutoyo',
        model: null,
        serial_number: 'GB-001',
        no_sertifikat: 'CAL/2026/01',
        tertelusur_ke: 'NMIJ',
        berlaku_sampai: '2027-03-31',
        masih_berlaku: true,
        status_kalibrasi: 'valid',
        hari_menuju_kadaluarsa: 100,
        ketidakpastian: '0.0004',
        satuan_ketidakpastian: 'mm',
        faktor_cakupan: '2',
        drift: null,
        punya_kurva_suhu: false,
        ...sebagian,
    };
}

function form(s: IStandar, ubah: Record<string, string> = {}): Record<string, string> {
    return { ...nilaiAwalStandar(s), ...ubah };
}

describe('sidik standard form', () => {
    it('sends only the changed column on update', () => {
        const s = standar();
        const hasil = periksaFormStandar(form(s, { no_sertifikat: 'CAL/2026/02' }), s);
        expect(hasil.isi).toEqual({ no_sertifikat: 'CAL/2026/02' });
        expect(hasil.tanpaPerubahan).toBe(false);
    });

    it('treats a comma and a point as one number, so it is not a change', () => {
        const s = standar();
        const hasil = periksaFormStandar(form(s, { ketidakpastian: '0,0004', faktor_cakupan: '2.0' }), s);
        expect(hasil.tanpaPerubahan).toBe(true);
    });

    it('needs a name, and a new standard sends only what was typed', () => {
        expect(periksaFormStandar({ nama: ' ' }, null).galat).toEqual({ nama: 'Wajib diisi.' });
        const hasil = periksaFormStandar({ nama: 'Baru', merk: '', ketidakpastian: '0,5', faktor_cakupan: '2' }, null);
        expect(hasil.isi).toEqual({ nama: 'Baru', ketidakpastian: 0.5, faktor_cakupan: 2 });
    });

    it('clears an emptied optional column with null, and leaves the coverage factor out when empty', () => {
        const s = standar({ drift: '0.01' });
        const hasil = periksaFormStandar(form(s, { merk: '', drift: '', faktor_cakupan: '' }), s);
        expect(hasil.isi).toEqual({ merk: null, drift: null });
    });

    it('refuses a bad date and a bad number', () => {
        const s = standar();
        const hasil = periksaFormStandar(form(s, { berlaku_sampai: '31-03-2027', ketidakpastian: 'abc', faktor_cakupan: 'dua' }), s);
        expect(Object.keys(hasil.galat).sort()).toEqual(['berlaku_sampai', 'faktor_cakupan', 'ketidakpastian']);
    });
});

describe('sidik standard texts and search', () => {
    it('names the validity without deciding it', () => {
        expect(teksBerlakuStandar(standar())).toBe('Sampai 2027-03-31');
        expect(teksBerlakuStandar(standar({ masih_berlaku: false }))).toBe('Kedaluwarsa 2027-03-31');
        expect(teksBerlakuStandar(standar({ berlaku_sampai: null }))).toBe('Tanpa tanggal');
    });

    it('says old sheets and certificates stay as they are, and that it can be restored', () => {
        const teks = teksKonfirmasiHapusStandar('Gauge Block Set');
        expect(teks).toContain('Gauge Block Set');
        expect(teks).toContain('tidak berubah');
        expect(teks).toContain('dipulihkan');
    });

    it('searches name, brand, model, serial and certificate number, ignoring case', () => {
        const a = standar();
        const b = standar({ id: 4, nama: 'Termometer', merk: 'Fluke', serial_number: 'T-9', no_sertifikat: null });
        expect(saringStandar([a, b], '').map((s) => s.id)).toEqual([3, 4]);
        expect(saringStandar([a, b], 'fluke').map((s) => s.id)).toEqual([4]);
        expect(saringStandar([a, b], 'gb-001').map((s) => s.id)).toEqual([3]);
        expect(saringStandar([a, b], 'xyz')).toEqual([]);
    });
});

describe('sidik standard client', () => {
    it('keeps numbers as text and refuses a non numeric column', () => {
        const s = parseStandar({ id: 1, nama: 'X', ketidakpastian: 0.5, faktor_cakupan: '2', drift: null }, 'data');
        expect(s.ketidakpastian).toBe('0.5');
        expect(s.faktor_cakupan).toBe('2');
        expect(s.drift).toBeNull();
        expect(() => parseStandar({ id: 1, nama: 'X', drift: 'abc' }, 'data')).toThrow();
    });

    it('lists, edits and deletes through /studio/standards', async () => {
        const panggilan: Array<{ metode: string; path: string; isi: unknown }> = [];
        const simpan = new Map<string, string>();
        const tokenStore = createTokenStore({
            getItem: (k: string) => simpan.get(k) ?? null,
            setItem: (k: string, v: string) => void simpan.set(k, v),
            removeItem: (k: string) => void simpan.delete(k),
        } as Storage);
        tokenStore.set('token-uji');
        const client = createStudioClient({
            baseUrl: 'http://localhost:8000',
            tokenStore,
            fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
                panggilan.push({ metode: init?.method ?? 'GET', path: new URL(String(input)).pathname, isi: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
                const isi = init?.method === 'DELETE'
                    ? { message: 'Standar acuan dihapus.' }
                    : init?.method === 'PUT' || init?.method === 'POST'
                        ? { data: { id: 3, nama: 'Gauge Block Set' } }
                        : { data: [{ id: 3, nama: 'Gauge Block Set' }] };
                return new Response(JSON.stringify(isi), { status: 200, headers: { 'content-type': 'application/json' } });
            }) as typeof fetch,
        });

        const halaman = await client.standar();
        expect(halaman.data.map((s) => s.id)).toEqual([3]);
        expect(halaman.adaBerikut).toBe(false);
        await client.ubahStandar(3, { no_sertifikat: 'X' });
        expect(await client.hapusStandar(3)).toBe('Standar acuan dihapus.');
        await client.pulihkanStandar(3);

        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual([
            'GET /api/studio/standards',
            'PUT /api/studio/standards/3',
            'DELETE /api/studio/standards/3',
            'POST /api/studio/standards/3/pulihkan',
        ]);
        expect(panggilan[1].isi).toEqual({ no_sertifikat: 'X' });
    });
});

describe('sidik replace standard', () => {
    it('posts the new fields with the reason to /studio/standards/{id}/ganti and reads the moved instruments', async () => {
        const panggilan: Array<{ metode: string; path: string; isi: unknown }> = [];
        const simpan = new Map<string, string>();
        const tokenStore = createTokenStore({
            getItem: (k: string) => simpan.get(k) ?? null,
            setItem: (k: string, v: string) => void simpan.set(k, v),
            removeItem: (k: string) => void simpan.delete(k),
        } as Storage);
        tokenStore.set('token-uji');
        const client = createStudioClient({
            baseUrl: 'http://localhost:8000',
            tokenStore,
            fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
                panggilan.push({ metode: init?.method ?? 'GET', path: new URL(String(input)).pathname, isi: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
                return new Response(JSON.stringify({ data: { baru: { id: 9, nama: 'Gauge Block Set', no_sertifikat: 'BARU/1' }, lama_id: 3, lama_dipensiunkan: true, profil_dipindah: ['micrometer', 'dial_gauge'] } }), {
                    status: 201,
                    headers: { 'content-type': 'application/json' },
                });
            }) as typeof fetch,
        });

        const hasil = await client.gantiStandar(3, { nama: 'Gauge Block Set', no_sertifikat: 'BARU/1' }, '  kalibrasi ulang 2026  ');

        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual(['POST /api/studio/standards/3/ganti']);
        expect(panggilan[0].isi).toEqual({ nama: 'Gauge Block Set', no_sertifikat: 'BARU/1', alasan: 'kalibrasi ulang 2026' });
        expect(hasil.baru.id).toBe(9);
        expect(hasil.lama_id).toBe(3);
        expect(hasil.lama_dipensiunkan).toBe(true);
        expect(hasil.profil_dipindah).toEqual(['micrometer', 'dial_gauge']);
    });
});

describe('sidik standard number precision', () => {
    it('refuses digits a double cannot hold, so nothing is rounded away', () => {
        const s = standar();
        const hasil = periksaFormStandar(form(s, { ketidakpastian: '0,12345678901234567890' }), s);
        expect(Object.keys(hasil.galat)).toEqual(['ketidakpastian']);
        expect(hasil.galat.ketidakpastian).toContain('tidak membulatkan');
    });

    it('still accepts a normal number with a comma', () => {
        const s = standar();
        expect(periksaFormStandar(form(s, { ketidakpastian: '0,0005' }), s).isi).toEqual({ ketidakpastian: 0.0005 });
    });
});
