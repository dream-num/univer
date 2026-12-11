import { describe, expect, it } from 'vitest';
import type { IPelanggan, IPengguna } from '../sidik/api/tipe';
import {
    bisaAktifkanPengguna,
    bisaNonaktifkanPengguna,
    bisaPutuskanPengguna,
    bolehKelolaAkun,
    jelaskanGalatAkun,
    labelJenisAkun,
    labelStatusAkun,
    nilaiAwalPelanggan,
    nilaiAwalPengguna,
    periksaFormPelanggan,
    periksaFormPengguna,
    periksaSandiBaru,
    periksaSetujuiAkun,
    ringkasHalamanAkun,
    TEKS_AKUN_TERTUTUP,
    teksAtauStrip,
    teksCariKosong,
    teksKonfirmasiHapusPelanggan,
    teksKonfirmasiNonaktif,
} from '../sidik/akun-logika';
import { ApiError, apiErrorFromResponse } from '../sidik/api/galat';
import { BAGIAN_STUDIO, bisaDibuka } from '../sidik/bagian';
import { cobaKirim } from '../sidik/ui/aksi-akun';

// The rules of the account screens, without DOM. No call to a server.

function pengguna(ubah: Partial<IPengguna> = {}): IPengguna {
    return {
        id: 4,
        nama: 'Siti Uji',
        email: 'siti@lab.invalid',
        employee_id: 'E-4',
        kode_teknisi: 'SU',
        role: 'teknisi',
        status: 'aktif',
        department: 'Suhu',
        ...ubah,
    };
}

function pelanggan(ubah: Partial<IPelanggan> = {}): IPelanggan {
    return { id: 2, nama: 'PT Uji', alamat: 'Jalan Uji 1', contact_person: 'Budi', telepon: '021-1', email: 'pt@uji.invalid', jumlah_alat: 0, ...ubah };
}

describe('who may open the account screens', () => {
    it('opens only for a Super Admin and fails closed', () => {
        expect(bolehKelolaAkun({ role: 'super_admin', boleh: [], batasan: {} })).toBe(true);
        expect(bolehKelolaAkun({ role: 'admin', boleh: [], batasan: {} })).toBe(false);
        expect(bolehKelolaAkun({ role: 'teknisi', boleh: [], batasan: {} })).toBe(false);
        expect(bolehKelolaAkun(null)).toBe(false);
        expect(bolehKelolaAkun(undefined)).toBe(false);
    });

    it('puts the Super Admin account sections in the sidebar, built, after Alat', () => {
        const kunci = BAGIAN_STUDIO.map((b) => b.kunci);
        expect(kunci.slice(kunci.indexOf('kelolaAlat'), kunci.indexOf('kelolaAlat') + 7)).toEqual(['kelolaAlat', 'kelolaPengguna', 'akunMenunggu', 'pengajuanAkun', 'kelolaPelanggan', 'kelolaKemampuan', 'kelolaDataLain']);
        for (const k of ['kelolaPengguna', 'akunMenunggu', 'pengajuanAkun', 'kelolaPelanggan', 'kelolaKemampuan', 'standarAlat', 'saklarFitur', 'ujiAlur', 'formulir'] as const) {
            const bagian = BAGIAN_STUDIO.find((b) => b.kunci === k)!;
            expect(bagian.siap).toBe(true);
            expect(bisaDibuka(bagian, [], 'super_admin')).toBe(true);
            expect(bisaDibuka(bagian, [], 'admin')).toBe(false);
            expect(bisaDibuka(bagian, null, 'super_admin')).toBe(false);
        }
    });
});

describe('the sentence of an error', () => {
    function http(status: number, body: unknown, retryAfter?: string): ApiError {
        return apiErrorFromResponse(status, body, retryAfter);
    }

    it('says the Super Admin rule on a plain 403 and the Studio words on a coded one', () => {
        expect(jelaskanGalatAkun(http(403, { message: 'Forbidden' })).pesan).toBe(TEKS_AKUN_TERTUTUP);
        expect(jelaskanGalatAkun(http(403, { kode: 'bukan_token_studio' })).pesan).toContain('bukan token Studio');
        expect(jelaskanGalatAkun(http(403, { kode: 'studio_tertutup' })).pesan).toContain('Studio sedang ditutup');
    });

    it('names the wait on a 429, with or without Retry-After', () => {
        expect(jelaskanGalatAkun(http(429, {}, '45')).pesan).toBe('Terlalu banyak permintaan. Tunggu 45 detik, lalu coba lagi.');
        expect(jelaskanGalatAkun(http(429, {})).pesan).toContain('Tunggu sebentar');
    });

    it('keeps the words of the server and the fields of a 422', () => {
        const jelas = jelaskanGalatAkun(http(422, { message: 'x', errors: { email: ['Email ini sudah terdaftar.'], role: ['Role tidak valid.'] } }));
        expect(jelas.perField).toEqual({ email: ['Email ini sudah terdaftar.'], role: ['Role tidak valid.'] });
        expect(jelas.pesan).toBe('Email ini sudah terdaftar. Role tidak valid.');
        expect(jelaskanGalatAkun(http(422, { message: 'Pelanggan ini masih punya alat.' })).pesan).toBe('Pelanggan ini masih punya alat.');
    });

    it('says what a 404 and a 401 mean', () => {
        expect(jelaskanGalatAkun(http(404, {})).pesan).toContain('Muat ulang daftar');
        expect(jelaskanGalatAkun(http(401, {})).pesan).toContain('Sesi berakhir');
    });

    it('never puts a password in the sentence', () => {
        const sandi = 'Sandi-Rahasia-Uji-9137';
        const galat = new ApiError({ status: 422, kind: 'http', message: 'Password minimal 8 karakter.', errors: { password: ['Password minimal 8 karakter.'] } });
        const jelas = jelaskanGalatAkun(galat);
        expect(jelas.pesan).not.toContain(sandi);
        expect(JSON.stringify(jelas)).not.toContain(sandi);
    });
});

describe('words of the screens', () => {
    it('labels a status and a kind, and shows an unknown one as sent', () => {
        expect(labelStatusAkun('aktif')).toEqual({ label: 'Aktif', nada: 'lulus' });
        expect(labelStatusAkun('pending')).toEqual({ label: 'Menunggu', nada: 'awas' });
        expect(labelStatusAkun('nonaktif')).toEqual({ label: 'Nonaktif', nada: 'redup' });
        expect(labelStatusAkun('baru')).toEqual({ label: 'baru', nada: 'netral' });
        expect(labelJenisAkun('pelanggan').label).toBe('Pelanggan');
        expect(labelJenisAkun('lab').label).toBe('Lab');
        expect(labelJenisAkun('x').label).toBe('x');
    });

    it('shows a dash for an empty cell', () => {
        expect(teksAtauStrip(null)).toBe('-');
        expect(teksAtauStrip('  ')).toBe('-');
        expect(teksAtauStrip(' Suhu ')).toBe('Suhu');
    });

    it('says the page and the count, with whatever the server gave', () => {
        const dasar = { data: [1, 2], halaman: 2, terakhir: 5, total: 70, perHalaman: 15, adaBerikut: true };
        expect(ringkasHalamanAkun(dasar, 'pengguna')).toBe('Halaman 2 dari 5, 70 pengguna');
        expect(ringkasHalamanAkun({ ...dasar, terakhir: null, total: null }, 'akun')).toBe('Halaman 2, 2 akun di halaman ini');
        expect(teksCariKosong('budi')).toBe('Tidak ada yang cocok dengan “budi”.');
    });

    it('asks before a hard to undo change, naming who it touches', () => {
        expect(teksKonfirmasiNonaktif('Siti')).toContain('Siti');
        expect(teksKonfirmasiNonaktif('Siti')).toContain('tidak bisa masuk');
        expect(teksKonfirmasiHapusPelanggan('PT Uji')).toContain('PT Uji');
        expect(teksKonfirmasiHapusPelanggan('PT Uji')).toContain('Pulihkan');
    });
});

describe('which row action is offered', () => {
    it('offers approve and reject only on a pending account', () => {
        expect(bisaPutuskanPengguna(pengguna({ status: 'pending' }))).toBe(true);
        expect(bisaPutuskanPengguna(pengguna({ status: 'aktif' }))).toBe(false);
        expect(bisaPutuskanPengguna(pengguna({ status: 'nonaktif' }))).toBe(false);
    });

    it('offers switch off on an active account and switch on on an inactive one', () => {
        expect(bisaNonaktifkanPengguna(pengguna({ status: 'aktif' }))).toBe(true);
        expect(bisaNonaktifkanPengguna(pengguna({ status: 'nonaktif' }))).toBe(false);
        expect(bisaNonaktifkanPengguna(pengguna({ status: 'pending' }))).toBe(false);
        expect(bisaAktifkanPengguna(pengguna({ status: 'nonaktif' }))).toBe(true);
        expect(bisaAktifkanPengguna(pengguna({ status: 'aktif' }))).toBe(false);
    });
});

describe('the user form', () => {
    const lengkap = { nama: 'Baru', email: 'b@lab.invalid', employee_id: 'E-9', department: '', role: 'teknisi', password: 'abc 12345 ' };

    it('refuses a new user without the required fields, and names each one', () => {
        const hasil = periksaFormPengguna({ nama: ' ', email: '', employee_id: 'E-1', role: '', password: '' }, null);
        expect(hasil.isi).toBeUndefined();
        expect(Object.keys(hasil.galat).sort()).toEqual(['email', 'nama', 'password', 'role']);
    });

    it('sends a new user with the password exactly as typed, and no empty department', () => {
        const hasil = periksaFormPengguna(lengkap, null);
        expect(hasil.galat).toEqual({});
        expect(hasil.isi).toEqual({ nama: 'Baru', email: 'b@lab.invalid', employee_id: 'E-9', role: 'teknisi', password: 'abc 12345 ' });
        expect(hasil.isi).not.toHaveProperty('department');
    });

    it('sends only the changed columns of an update and never a password', () => {
        const awal = pengguna();
        const hasil = periksaFormPengguna({ ...nilaiAwalPengguna(awal), role: 'admin', password: 'ignored' }, awal);
        expect(hasil.isi).toEqual({ role: 'admin' });
        expect(hasil.tanpaPerubahan).toBe(false);
    });

    it('sends null for an emptied department and trims the text', () => {
        const awal = pengguna();
        const hasil = periksaFormPengguna({ ...nilaiAwalPengguna(awal), department: '  ', nama: '  Siti Baru ' }, awal);
        expect(hasil.isi).toEqual({ nama: 'Siti Baru', department: null });
    });

    it('says nothing changed when nothing did', () => {
        const awal = pengguna();
        const hasil = periksaFormPengguna(nilaiAwalPengguna(awal), awal);
        expect(hasil.isi).toEqual({});
        expect(hasil.tanpaPerubahan).toBe(true);
    });

    it('needs only a non empty new password to reset, and leaves the length rule to the server', () => {
        expect(periksaSandiBaru({ password: '' }).galat.password).toBeDefined();
        expect(periksaSandiBaru({}).isi).toBeUndefined();
        expect(periksaSandiBaru({ password: 'pendek' }).isi).toEqual({ sandi: 'pendek' });
        expect(periksaSandiBaru({ password: ' dengan spasi ' }).isi).toEqual({ sandi: ' dengan spasi ' });
    });
});

describe('the customer form', () => {
    it('needs a name and sends only the columns with text for a new one', () => {
        expect(periksaFormPelanggan({ nama: '  ' }, null).galat.nama).toBeDefined();
        const hasil = periksaFormPelanggan({ nama: ' PT Baru ', alamat: '', contact_person: 'Ani', telepon: '', email: '' }, null);
        expect(hasil.isi).toEqual({ nama: 'PT Baru', contact_person: 'Ani' });
    });

    it('sends only what changed on an update, and null for an emptied optional column', () => {
        const awal = pelanggan();
        const hasil = periksaFormPelanggan({ ...nilaiAwalPelanggan(awal), alamat: '', telepon: '021-2' }, awal);
        expect(hasil.isi).toEqual({ alamat: null, telepon: '021-2' });
        expect(periksaFormPelanggan(nilaiAwalPelanggan(awal), awal).tanpaPerubahan).toBe(true);
    });

    it('does not let an update empty the name', () => {
        const awal = pelanggan();
        expect(periksaFormPelanggan({ ...nilaiAwalPelanggan(awal), nama: '' }, awal).isi).toBeUndefined();
    });
});

describe('the approval form', () => {
    it('needs a company id for a customer account', () => {
        expect(periksaSetujuiAkun('pelanggan', { customer_id: '' }).galat.customer_id).toBeDefined();
        expect(periksaSetujuiAkun('pelanggan', { customer_id: 'abc' }).isi).toBeUndefined();
        expect(periksaSetujuiAkun('pelanggan', { customer_id: '12' }).isi).toEqual({ customer_id: 12 });
    });

    it('needs a role for a lab account and sends no company', () => {
        expect(periksaSetujuiAkun('lab', { role: '' }).galat.role).toBeDefined();
        expect(periksaSetujuiAkun('lab', { role: 'teknisi', customer_id: '5' }).isi).toEqual({ role: 'teknisi' });
    });
});

describe('what a dialog shows after a failed send', () => {
    const tidakDitangani = (): boolean => false;
    const ditangani = (): boolean => true;
    const kolom = ['nama', 'email', 'password'];

    it('closes when the work succeeds', async () => {
        expect(await cobaKirim(async () => undefined, tidakDitangani, kolom)).toBeUndefined();
    });

    it('puts the 422 sentences under their fields and adds no general sentence when every field is known', async () => {
        const galat = apiErrorFromResponse(422, { message: 'x', errors: { email: ['Email ini sudah terdaftar.'] } });
        const hasil = await cobaKirim(() => Promise.reject(galat), tidakDitangani, kolom);
        expect(hasil).toEqual({ galat: { email: 'Email ini sudah terdaftar.' } });
    });

    it('adds the general sentence when the server names a field the form does not have', async () => {
        const galat = apiErrorFromResponse(422, { message: 'x', errors: { customer_id: ['Perusahaan tidak ditemukan.'] } });
        const hasil = await cobaKirim(() => Promise.reject(galat), tidakDitangani, kolom);
        expect(hasil?.pesan).toBe('Perusahaan tidak ditemukan.');
    });

    it('shows a plain error as one sentence', async () => {
        const hasil = await cobaKirim(() => Promise.reject(apiErrorFromResponse(403, {})), tidakDitangani, kolom);
        expect(hasil?.pesan).toBe(TEKS_AKUN_TERTUTUP);
    });

    it('closes the dialog when the shell takes over (401 or 426)', async () => {
        const hasil = await cobaKirim(() => Promise.reject(apiErrorFromResponse(426, { kode: 'klien_kedaluwarsa' })), ditangani, kolom);
        expect(hasil).toBeUndefined();
    });
});
