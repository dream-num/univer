import { describe, expect, it } from 'vitest';
import type { IOrganisasi } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import { SEMUA_TAB, tabUntukLingkup } from '../sidik/kelola-spek';
import { nilaiAwalOrganisasi, periksaFormGantiSandi, periksaFormOrganisasi } from '../sidik/pengaturan-logika';
import { AWALAN_FIELD_AKUI, bolehAktifkan, periksaAlasanAlur, periksaFormAktifkan, tanggalSah } from '../sidik/pengesahan-logika';
import { json } from './sidik-mock';

interface IPanggilan {
    metode: string;
    path: string;
    badan: unknown;
}

function klien(jawab: (p: IPanggilan) => Response) {
    const panggilan: IPanggilan[] = [];
    const simpan = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => simpan.get(k) ?? null,
        setItem: (k, v) => void simpan.set(k, v),
        removeItem: (k) => void simpan.delete(k),
    });
    tokenStore.set('token-uji');
    const client = createStudioClient({
        baseUrl: 'http://localhost:8000',
        tokenStore,
        fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const p: IPanggilan = {
                metode: init?.method ?? 'GET',
                path: new URL(String(input)).pathname,
                badan: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
            };
            panggilan.push(p);
            return jawab(p);
        }) as typeof fetch,
    });
    return { client, panggilan };
}

const ORG: IOrganisasi = {
    nama: 'PT SIDIK',
    alamat: 'Jl. Uji 1',
    telepon: null,
    email: null,
    no_akreditasi: null,
    standar_akreditasi: null,
    akreditasi_mulai: null,
    akreditasi_berakhir: null,
    akreditasi_masih_berlaku: null,
    logo_url: null,
    settings: {},
};

describe('Data Acuan approval flow: client', () => {
    it('sends the exact path and body of submit, simulate, reject and activate', async () => {
        const { client, panggilan } = klien(() => json({ message: 'ok', data: {} }));
        await client.ajukanVersiAcuan(42, 'Rekalibrasi standar acuan');
        await client.jalankanSimulasiAcuan(42);
        await client.tolakVersiAcuan(42, 'Sertifikat standar belum ada');
        await client.aktifkanVersiAcuan(42, { berlaku_mulai: '2026-12-10', password: 'rahasia-uji', pengakuan: { sesi_gagal: 'Sesi lama, tidak terpakai' }, catatan: '  ' });
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual([
            'POST /api/studio/data-acuan/versi/42/ajukan',
            'POST /api/studio/data-acuan/versi/42/simulasi',
            'POST /api/studio/data-acuan/versi/42/tolak',
            'POST /api/studio/data-acuan/versi/42/aktifkan',
        ]);
        expect(panggilan[0].badan).toEqual({ alasan: 'Rekalibrasi standar acuan' });
        expect(panggilan[1].badan).toBeUndefined();
        expect(panggilan[2].badan).toEqual({ alasan: 'Sertifikat standar belum ada' });
        // A blank note is not sent; the password goes as typed.
        expect(panggilan[3].badan).toEqual({ berlaku_mulai: '2026-12-10', password: 'rahasia-uji', pengakuan: { sesi_gagal: 'Sesi lama, tidak terpakai' } });
    });

    it('shows the refusal of the server (two person rule) as it is', async () => {
        const { client } = klien(() => json({ message: 'Akun yang menyunting tidak boleh mengaktifkan.', kode: 'pengesah_ikut_menyunting' }, 422));
        const galat = await client.aktifkanVersiAcuan(7, { berlaku_mulai: '2026-12-10', password: 'x', pengakuan: {} }).catch((e: unknown) => e);
        expect(galat).toMatchObject({ status: 422, kode: 'pengesah_ikut_menyunting' });
    });
});

describe('Data Acuan approval flow: forms', () => {
    it('checks the reason of submit and reject: 10 to 2000 characters', () => {
        expect(periksaAlasanAlur('pendek')).not.toBeNull();
        expect(periksaAlasanAlur('   sembilan  ')).not.toBeNull();
        expect(periksaAlasanAlur('alasan yang cukup panjang')).toBeNull();
        expect(periksaAlasanAlur('x'.repeat(2001))).not.toBeNull();
    });

    it('accepts only a real date', () => {
        expect(tanggalSah('2026-12-10')).toBe(true);
        expect(tanggalSah('2026-02-30')).toBe(false);
        expect(tanggalSah('10-12-2026')).toBe(false);
        expect(tanggalSah('')).toBe(false);
    });

    it('asks a reason for every item the simulation lists, plus the date and the password', () => {
        const kosong = periksaFormAktifkan({}, ['sesi_gagal', 'terbit_cetak_berubah']);
        expect(kosong.isi).toBeUndefined();
        expect(Object.keys(kosong.galat).sort()).toEqual(['akui_sesi_gagal', 'akui_terbit_cetak_berubah', 'berlaku_mulai', 'password']);
        const ok = periksaFormAktifkan(
            { berlaku_mulai: ' 2026-12-10 ', [`${AWALAN_FIELD_AKUI}sesi_gagal`]: ' Sesi lama tidak dipakai ', password: ' sandi dengan spasi ', catatan: ' ' },
            ['sesi_gagal']
        );
        expect(ok.isi).toEqual({ berlaku_mulai: '2026-12-10', password: ' sandi dengan spasi ', pengakuan: { sesi_gagal: 'Sesi lama tidak dipakai' } });
    });

    it('activates any old submitted version; the simulation is info only (15 Dec 2026)', () => {
        const sim = (status: string) => ({ status, id: 1, dijalankan_oleh: null, selesai: null, ringkasan: null, wajib_diakui: [] });
        expect(bolehAktifkan({ status: 'diajukan', simulasi: sim('terbaru') })).toBe(true);
        expect(bolehAktifkan({ status: 'diajukan', simulasi: sim('kedaluwarsa') })).toBe(true);
        expect(bolehAktifkan({ status: 'diajukan', simulasi: sim('belum_ada') })).toBe(true);
        expect(bolehAktifkan({ status: 'draf', simulasi: sim('terbaru') })).toBe(false);
    });
});

describe('own password and organisation: client and forms', () => {
    it('sends the own password change and reads and writes the organisation', async () => {
        const { client, panggilan } = klien((p) => {
            if (p.path === '/api/studio/me/ganti-sandi') {
                return json({ message: 'Sandi berhasil diganti.', data: { sesi_dicabut: 1 } });
            }
            return json({ data: { ...ORG, ...(p.metode === 'PUT' ? { telepon: '021-123' } : {}) } });
        });
        expect(await client.gantiSandi({ sandi_lama: 'lama-lama-1', sandi: 'baru-baru-22', sandi_confirmation: 'baru-baru-22' })).toBe('Sandi berhasil diganti.');
        expect((await client.organisasi()).nama).toBe('PT SIDIK');
        expect((await client.simpanOrganisasi({ telepon: '021-123' })).telepon).toBe('021-123');
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual([
            'POST /api/studio/me/ganti-sandi',
            'GET /api/studio/organisasi',
            'PUT /api/studio/organisasi',
        ]);
        expect(panggilan[2].badan).toEqual({ telepon: '021-123' });
    });

    it('refuses an organisation answer without a name', async () => {
        const { client } = klien(() => json({ data: { alamat: 'x' } }));
        await expect(client.organisasi()).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('checks the password form before the round trip', () => {
        expect(periksaFormGantiSandi({ sandi_lama: '', sandi: 'pendek', sandi_confirmation: 'pendek' }).galat).toMatchObject({ sandi_lama: expect.any(String), sandi: expect.any(String) });
        expect(periksaFormGantiSandi({ sandi_lama: 'sama-sama-12', sandi: 'sama-sama-12', sandi_confirmation: 'sama-sama-12' }).galat.sandi).toContain('berbeda');
        expect(periksaFormGantiSandi({ sandi_lama: 'lama-lama-1', sandi: 'baru-baru-22', sandi_confirmation: 'beda-beda-22' }).galat.sandi_confirmation).toBeDefined();
        expect(periksaFormGantiSandi({ sandi_lama: 'lama-lama-1', sandi: 'baru-baru-22', sandi_confirmation: 'baru-baru-22' }).isi).toEqual({ sandi_lama: 'lama-lama-1', sandi: 'baru-baru-22', sandi_confirmation: 'baru-baru-22' });
    });

    it('sends only the organisation fields that changed; an emptied one goes as null', () => {
        const awal = nilaiAwalOrganisasi(ORG);
        expect(awal.telepon).toBe('');
        const tanpa = periksaFormOrganisasi({ ...awal }, ORG);
        expect(tanpa.tanpaPerubahan).toBe(true);
        const ubah = periksaFormOrganisasi({ ...awal, telepon: ' 021-123 ', alamat: '' }, ORG);
        expect(ubah.isi).toEqual({ telepon: '021-123', alamat: null });
        expect(periksaFormOrganisasi({ ...awal, nama: ' ' }, ORG).galat.nama).toBeDefined();
        expect(periksaFormOrganisasi({ ...awal, akreditasi_mulai: '31-12-2026' }, ORG).galat.akreditasi_mulai).toBeDefined();
    });
});

describe('one menu, one list', () => {
    it('a menu item shows one tab and Pengguna is not a tab', () => {
        expect(tabUntukLingkup('super_admin', 'alat').map((t) => t.kunci)).toEqual(['alat']);
        expect(tabUntukLingkup('super_admin', 'pengguna')).toEqual([]);
        expect(tabUntukLingkup('studio', 'standar')).toEqual([]);
        expect(tabUntukLingkup('studio', 'parameter').map((t) => t.kunci)).toEqual(['parameter']);
        expect(SEMUA_TAB.map((t) => t.kunci)).toEqual(['parameter', 'standar', 'alat', 'pelanggan', 'kemampuan', 'kategori', 'ruangan', 'metode']);
    });
});
