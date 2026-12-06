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

/**
 * The rules of the three Super Admin account screens (Pengguna, Akun menunggu, Pelanggan), without DOM and without
 * Univer so the tests run in node: who may open them, what a form may send, what an error says, and the words of the
 * screens. The server decides every rule (unique email, role, company, password length). This module only refuses
 * what cannot be sent at all (an empty required field) and never keeps, shows or logs a password.
 */

import type { IHalamanServer, IIsiPelanggan, IIsiPengguna, IIsiSetujuiAkun, IIzinStudio, IPelanggan, IPengguna } from './api/tipe';
import type { NadaBadge } from './dom';
import { isApiError } from './api/galat';
import { pesanGalat } from './server-controller';

const PERAN_KELOLA_AKUN = 'super_admin';

/** Only Super Admin manages accounts and customers. The server is the real gate; this hides the way in. Fails closed. */
export function bolehKelolaAkun(izin: IIzinStudio | null | undefined): boolean {
    return izin !== null && izin !== undefined && izin.role === PERAN_KELOLA_AKUN;
}

export const TEKS_AKUN_TERTUTUP = 'Hanya Super Admin yang boleh mengelola akun dan pelanggan.';

// ---------- errors ----------

export interface IPenjelasanAkun {
    /** The sentence for the banner or the dialog, in the words of the server where it spoke. */
    pesan: string;
    /** Per field messages of a 422, by the API field name. */
    perField: Record<string, string[]>;
}

/**
 * A sentence for the user about an error of the account calls. Nothing of the request (a password) is put into it:
 * only the answer of the server and fixed words.
 */
export function jelaskanGalatAkun(error: unknown): IPenjelasanAkun {
    if (!isApiError(error) || error.kind !== 'http' || error.klienKedaluwarsa) {
        return { pesan: pesanGalat(error), perField: {} };
    }
    switch (error.status) {
        case 401:
            return { pesan: 'Sesi berakhir. Masuk lagi untuk melanjutkan.', perField: {} };
        case 403:
            if (error.kode === 'bukan_token_studio') {
                return { pesan: 'Token ini bukan token Studio. Masuk lagi lewat Studio.', perField: {} };
            }
            if (error.kode === 'bukan_akun_studio' || error.kode === 'studio_tertutup') {
                return { pesan: 'Akun ini tidak boleh memakai Studio, atau Studio sedang ditutup.', perField: {} };
            }
            return { pesan: TEKS_AKUN_TERTUTUP, perField: {} };
        case 404:
            return { pesan: 'Data tidak ditemukan, sudah berubah, atau bukan milik organisasi ini. Muat ulang daftar.', perField: {} };
        case 429: {
            const tunggu = error.retryAfterDetik === null ? 'sebentar' : `${error.retryAfterDetik} detik`;
            return { pesan: `Terlalu banyak permintaan. Tunggu ${tunggu}, lalu coba lagi.`, perField: {} };
        }
        case 422:
            return { pesan: error.fieldMessages().length > 0 ? error.fieldMessages().map(([, m]) => m).join(' ') : error.message, perField: error.errors };
        default:
            return { pesan: pesanGalat(error), perField: {} };
    }
}

export function pesanGalatAkun(error: unknown): string {
    return jelaskanGalatAkun(error).pesan;
}

// ---------- words ----------

export function labelStatusAkun(status: string): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'aktif':
            return { label: 'Aktif', nada: 'lulus' };
        case 'pending':
            return { label: 'Menunggu', nada: 'awas' };
        case 'nonaktif':
            return { label: 'Nonaktif', nada: 'redup' };
        default:
            return { label: status, nada: 'netral' };
    }
}

export function labelJenisAkun(jenis: string): { label: string; nada: NadaBadge } {
    switch (jenis) {
        case 'pelanggan':
            return { label: 'Pelanggan', nada: 'info' };
        case 'lab':
            return { label: 'Lab', nada: 'aksen' };
        default:
            return { label: jenis, nada: 'netral' };
    }
}

/** What a cell shows for an empty value. */
export const TEKS_KOSONG = '-';

export function teksAtauStrip(nilai: string | null | undefined): string {
    const t = nilai?.trim() ?? '';
    return t === '' ? TEKS_KOSONG : t;
}

/** "Halaman 2 dari 5, 70 pengguna". The server may leave out the numbers; then only what is known is said. */
export function ringkasHalamanAkun(halaman: IHalamanServer<unknown>, satuan: string): string {
    const dari = halaman.terakhir === null ? '' : ` dari ${halaman.terakhir}`;
    const jumlah = halaman.total === null ? `${halaman.data.length} ${satuan} di halaman ini` : `${halaman.total} ${satuan}`;
    return `Halaman ${halaman.halaman}${dari}, ${jumlah}`;
}

export function teksCariKosong(cari: string): string {
    return `Tidak ada yang cocok dengan “${cari}”.`;
}

// ---------- who may do what to a user row ----------

/** An account that waits for approval (`pending`) is approved or rejected, never switched on or off. */
export function bisaPutuskanPengguna(p: Pick<IPengguna, 'status'>): boolean {
    return p.status === 'pending';
}

export function bisaNonaktifkanPengguna(p: Pick<IPengguna, 'status'>): boolean {
    return p.status === 'aktif';
}

export function bisaAktifkanPengguna(p: Pick<IPengguna, 'status'>): boolean {
    return p.status === 'nonaktif';
}

// ---------- forms ----------

/** The values of a form by field name, as the user typed them. */
export type NilaiForm = Readonly<Record<string, string>>;

export interface IHasilForm<T> {
    /** The body to send. Present only when `galat` is empty. */
    isi?: T;
    /** A sentence per field name that cannot be sent. */
    galat: Record<string, string>;
    /** True when an update changes nothing. */
    tanpaPerubahan?: boolean;
}

const TEKS_WAJIB = 'Wajib diisi.';

function teks(nilai: NilaiForm, kunci: string): string {
    return (nilai[kunci] ?? '').trim();
}

/** The fields of the user form, in the order of the screen. */
export const FIELD_PENGGUNA = ['nama', 'email', 'employee_id', 'department', 'role'] as const;

/** The form values of an existing user. */
export function nilaiAwalPengguna(p: IPengguna): Record<string, string> {
    return {
        nama: p.nama,
        email: p.email ?? '',
        employee_id: p.employee_id ?? '',
        department: p.department ?? '',
        role: p.role,
    };
}

/**
 * The body for a new user: every required field, and the starting password. An update sends only the columns that
 * differ from `asli`, and an emptied department is sent as null. The password is never part of an update.
 */
export function periksaFormPengguna(nilai: NilaiForm, asli: IPengguna | null): IHasilForm<IIsiPengguna> {
    const galat: Record<string, string> = {};
    const wajib = ['nama', 'email', 'employee_id', 'role'];
    for (const kunci of wajib) {
        if (teks(nilai, kunci) === '') {
            galat[kunci] = TEKS_WAJIB;
        }
    }
    if (asli === null && (nilai.password ?? '') === '') {
        galat.password = TEKS_WAJIB;
    }
    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    const isi: IIsiPengguna = {};
    const awal = asli === null ? null : nilaiAwalPengguna(asli);
    for (const kunci of FIELD_PENGGUNA) {
        const baru = teks(nilai, kunci);
        if (awal !== null ? baru === awal[kunci] : baru === '') {
            // An update skips what did not change. A new user skips an empty optional column.
            continue;
        }
        if (kunci === 'department') {
            isi.department = baru === '' ? null : baru;
        } else {
            isi[kunci] = baru;
        }
    }
    if (asli === null) {
        // Not trimmed: a password is exactly what was typed.
        isi.password = nilai.password;
    }
    return { galat, isi, tanpaPerubahan: asli !== null && Object.keys(isi).length === 0 };
}

/** The reset password form: only an empty password cannot be sent. The length rule is the server's. */
export function periksaSandiBaru(nilai: NilaiForm): IHasilForm<{ sandi: string }> {
    const sandi = nilai.password ?? '';
    return sandi === '' ? { galat: { password: TEKS_WAJIB } } : { galat: {}, isi: { sandi } };
}

export const FIELD_PELANGGAN = ['nama', 'alamat', 'contact_person', 'telepon', 'email'] as const;

export function nilaiAwalPelanggan(p: IPelanggan): Record<string, string> {
    return {
        nama: p.nama,
        alamat: p.alamat ?? '',
        contact_person: p.contact_person ?? '',
        telepon: p.telepon ?? '',
        email: p.email ?? '',
    };
}

/** The body for a customer. An update sends only the changed columns, and an emptied optional column is sent as null. */
export function periksaFormPelanggan(nilai: NilaiForm, asli: IPelanggan | null): IHasilForm<IIsiPelanggan> {
    if (teks(nilai, 'nama') === '') {
        return { galat: { nama: TEKS_WAJIB } };
    }
    const isi: IIsiPelanggan = {};
    const awal = asli === null ? null : nilaiAwalPelanggan(asli);
    for (const kunci of FIELD_PELANGGAN) {
        const baru = teks(nilai, kunci);
        if (awal !== null ? baru === awal[kunci] : baru === '' && kunci !== 'nama') {
            continue;
        }
        if (kunci === 'nama') {
            isi.nama = baru;
        } else {
            isi[kunci] = baru === '' ? null : baru;
        }
    }
    return { galat: {}, isi, tanpaPerubahan: asli !== null && Object.keys(isi).length === 0 };
}

/**
 * The body of an approval: a customer account needs the company it belongs to, a lab account needs a role. The
 * choice list of roles is the server's too; an unknown value comes back as a 422.
 */
export function periksaSetujuiAkun(jenis: string, nilai: NilaiForm): IHasilForm<IIsiSetujuiAkun> {
    if (jenis === 'pelanggan') {
        const id = teks(nilai, 'customer_id');
        if (!/^\d+$/.test(id)) {
            return { galat: { customer_id: 'Pilih perusahaan lebih dulu.' } };
        }
        return { galat: {}, isi: { customer_id: Number(id) } };
    }
    const role = teks(nilai, 'role');
    return role === '' ? { galat: { role: 'Pilih peran lebih dulu.' } } : { galat: {}, isi: { role } };
}

// ---------- questions before a change that is hard to undo ----------

export function teksKonfirmasiNonaktif(nama: string): string {
    return `Nonaktifkan akun ${nama}? Akun ini langsung keluar dari semua perangkat dan tidak bisa masuk lagi sampai diaktifkan kembali.`;
}

export function teksKonfirmasiTolakPengguna(nama: string): string {
    return `Tolak pendaftaran ${nama}? Akun menjadi nonaktif dan semua sesinya dicabut.`;
}

export const TEKS_TOLAK_AKUN = 'Akun menjadi nonaktif dan tidak bisa masuk. Alasan boleh dikosongkan; bila diisi, alasan masuk ke catatan audit.';

export function teksKonfirmasiHapusPelanggan(nama: string): string {
    return `Hapus pelanggan ${nama}? Pelanggan hilang dari daftar. Pelanggan yang masih punya alat ditolak server. Setelah dihapus, tombol Pulihkan muncul sampai layar ini ditutup.`;
}

export const TEKS_SANDI_BERHASIL = 'Sandi disetel ulang. Semua sesi akun itu dicabut. Sampaikan sandi baru langsung ke orangnya.';
