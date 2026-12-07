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

import type {
    IDampakKemampuan,
    IHalamanServer,
    IIsiKemampuan,
    IIsiPelanggan,
    IIsiPengguna,
    IIsiSetujuiAkun,
    IIsiSetujuiPengajuan,
    IIsiStandar,
    IIzinStudio,
    IKemampuan,
    IPelanggan,
    IPengajuanAkun,
    IPengguna,
    IStandar,
} from './api/tipe';
import type { NadaBadge } from './dom';
import { isApiError } from './api/galat';
import { MAKS_ALASAN_TOLAK_PENGAJUAN, MIN_ALASAN_TOLAK_PENGAJUAN } from './api/jalur';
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

// ---------- customer-account requests (the old flow) ----------

export const KOLOM_PELANGGAN_BARU = ['alamat', 'contact_person', 'telepon', 'email'] as const;

/**
 * The body of an approval of a request: an existing customer (`customer_id`) OR a new one (`pelanggan_baru`), never
 * both and never none, as `SetujuiPengajuanRequest` asks. The form names are the API field names so a 422 of the server
 * lands under the right field. Lengths follow the server (255, phone 50); the server still decides the rest (unique name,
 * email format).
 */
export function periksaSetujuiPengajuan(nilai: NilaiForm): IHasilForm<IIsiSetujuiPengajuan> {
    const id = teks(nilai, 'customer_id');
    const nama = teks(nilai, 'pelanggan_baru.nama');
    const lain = KOLOM_PELANGGAN_BARU.filter((k) => teks(nilai, `pelanggan_baru.${k}`) !== '');
    const pilihLama = id !== '';
    const pilihBaru = nama !== '' || lain.length > 0;
    if (pilihLama && pilihBaru) {
        return { galat: { customer_id: 'Pilih pelanggan yang sudah ada ATAU buat baru, jangan dua-duanya. Kosongkan salah satunya.' } };
    }
    if (!pilihLama && !pilihBaru) {
        return { galat: { customer_id: 'Pilih pelanggan yang sudah ada, atau isi data pelanggan baru di bawahnya.' } };
    }
    if (pilihLama) {
        if (!/^\d+$/.test(id)) {
            return { galat: { customer_id: 'Pilih pelanggan lebih dulu.' } };
        }
        return { galat: {}, isi: { customer_id: Number(id) } };
    }
    const galat: Record<string, string> = {};
    if (nama === '') {
        galat['pelanggan_baru.nama'] = 'Nama pelanggan baru wajib diisi.';
    } else if (nama.length > 255) {
        galat['pelanggan_baru.nama'] = 'Nama maksimal 255 karakter.';
    }
    for (const k of KOLOM_PELANGGAN_BARU) {
        const batas = k === 'telepon' ? 50 : 255;
        if (teks(nilai, `pelanggan_baru.${k}`).length > batas) {
            galat[`pelanggan_baru.${k}`] = `Maksimal ${batas} karakter.`;
        }
    }
    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    const baru: NonNullable<IIsiSetujuiPengajuan['pelanggan_baru']> = { nama };
    for (const k of KOLOM_PELANGGAN_BARU) {
        const v = teks(nilai, `pelanggan_baru.${k}`);
        if (v !== '') {
            baru[k] = v;
        }
    }
    return { galat: {}, isi: { pelanggan_baru: baru } };
}

/** A rejection needs a reason of 10 to 500 characters (counted as the server counts: characters, not code units). */
export function periksaTolakPengajuan(nilai: NilaiForm): IHasilForm<{ alasan: string }> {
    const alasan = teks(nilai, 'alasan');
    if (alasan === '') {
        return { galat: { alasan: 'Alasan wajib diisi. Pemohon membacanya apa adanya.' } };
    }
    const panjang = [...alasan].length;
    if (panjang < MIN_ALASAN_TOLAK_PENGAJUAN) {
        return { galat: { alasan: `Alasan minimal ${MIN_ALASAN_TOLAK_PENGAJUAN} karakter.` } };
    }
    if (panjang > MAKS_ALASAN_TOLAK_PENGAJUAN) {
        return { galat: { alasan: `Alasan maksimal ${MAKS_ALASAN_TOLAK_PENGAJUAN} karakter (sekarang ${panjang}).` } };
    }
    return { galat: {}, isi: { alasan } };
}

export function labelStatusPengajuan(status: string): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'menunggu':
            return { label: 'Menunggu', nada: 'awas' };
        case 'disetujui':
            return { label: 'Disetujui', nada: 'lulus' };
        case 'ditolak':
            return { label: 'Ditolak', nada: 'redup' };
        default:
            return { label: status, nada: 'netral' };
    }
}

/** Only a waiting request is decided; a decided one is read-only (the server answers 409 otherwise). */
export function bisaPutuskanPengajuan(p: Pick<IPengajuanAkun, 'status'>): boolean {
    return p.status === 'menunggu';
}

/** The suggestions of a request as one line, the exact match first: "PT Contoh (sama persis), PT Contoh Dua". */
export function teksSaranPelanggan(p: Pick<IPengajuanAkun, 'saran_pelanggan'>): string {
    if (p.saran_pelanggan.length === 0) {
        return TEKS_KOSONG;
    }
    return [...p.saran_pelanggan]
        .sort((a, b) => Number(b.sama_persis) - Number(a.sama_persis))
        .map((s) => (s.sama_persis ? `${s.nama} (sama persis)` : s.nama))
        .join(', ');
}

/** What the "decision" column of a decided request says. */
export function teksKeputusanPengajuan(p: Pick<IPengajuanAkun, 'status' | 'keputusan'>): string {
    const k = p.keputusan;
    if (k === null) {
        return TEKS_KOSONG;
    }
    const oleh = k.oleh === null ? '' : `oleh ${k.oleh}`;
    if (p.status === 'ditolak') {
        return [oleh, k.alasan_tolak === null ? '' : `alasan: ${k.alasan_tolak}`].filter((x) => x !== '').join(' · ') || TEKS_KOSONG;
    }
    return [oleh, k.customer_id === null ? '' : `pelanggan #${k.customer_id}`].filter((x) => x !== '').join(' · ') || TEKS_KOSONG;
}

export const PENGANTAR_PENGAJUAN_AKUN
    = 'Alur pengajuan lama pelanggan, tetap dipertahankan. Pendaftar mandiri (akun baru lewat Google atau daftar lab) ada di “Akun Menunggu”. Setiap keputusan tercatat di audit.';

export const TEKS_TOLAK_PENGAJUAN = 'Pemohon dikabari beserta alasannya dan membacanya apa adanya. Alasan 10 sampai 500 karakter, tercatat di audit.';

// ---------- the count badge of the sidebar ----------

/** The counts shown on the sidebar items. `null` is "not known": the badge stays hidden. */
export type KunciLencanaAngka = 'akunMenunggu' | 'pengajuanAkun';

/** The text of a count badge: hidden (null) for zero, a missing or a broken number; "99+" above 99. */
export function teksLencanaAngka(jumlah: number | null | undefined): string | null {
    if (jumlah === null || jumlah === undefined || !Number.isFinite(jumlah) || jumlah <= 0) {
        return null;
    }
    const bulat = Math.floor(jumlah);
    return bulat > 99 ? '99+' : String(bulat);
}

/** Runs one count call; any failure gives `null` (badge hidden) and never throws, so a menu never waits on a badge. */
export async function bacaTotalLencana(
    baca: () => Promise<IHalamanServer<unknown>>,
    tanganiKedaluwarsa?: (error: unknown) => boolean
): Promise<number | null> {
    try {
        const halaman = await baca();
        return halaman.total;
    } catch (error) {
        tanganiKedaluwarsa?.(error);
        return null;
    }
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

// ---------- calibration capabilities (CMC) ----------

const FIELD_KEMAMPUAN_ANGKA_WAJIB = ['ketidakpastian_terbaik', 'faktor_cakupan'] as const;
const FIELD_KEMAMPUAN_ANGKA_OPSIONAL = ['range_min', 'range_max'] as const;
const FIELD_KEMAMPUAN_TEKS_OPSIONAL = ['satuan', 'range_note', 'metode', 'keterangan'] as const;

/** The editable columns of a capability, in the order of the form. */
export const FIELD_KEMAMPUAN = [
    'ketidakpastian_terbaik',
    'satuan_ketidakpastian',
    'faktor_cakupan',
    'satuan',
    'range_min',
    'range_max',
    'range_note',
    'metode',
    'keterangan',
] as const;

export const MIN_ALASAN_KEMAMPUAN = 3;

export function nilaiAwalKemampuan(k: IKemampuan): Record<string, string> {
    return {
        ketidakpastian_terbaik: k.ketidakpastian_terbaik ?? '',
        satuan_ketidakpastian: k.satuan_ketidakpastian ?? '',
        faktor_cakupan: k.faktor_cakupan ?? '',
        satuan: k.satuan ?? '',
        range_min: k.range_min ?? '',
        range_max: k.range_max ?? '',
        range_note: k.range_note ?? '',
        metode: k.metode ?? '',
        keterangan: k.keterangan ?? '',
    };
}

/** A typed number: digits with an optional sign and a decimal point or comma. No rounding, no thousands separator. */
export function angkaDariTeks(t: string): number | null {
    if (!/^-?\d+([.,]\d+)?$/.test(t)) {
        return null;
    }
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}

/** Plain decimal text without sign, leading zeros of the whole part, or trailing zeros of the fraction. */
export function kanonikDesimal(teks: string): string | null {
    const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(teks);
    if (m === null) {
        return null;
    }
    const [, tanda, bulat, pecahan = '', eksponen = '0'] = m;
    let digit = bulat + pecahan;
    let titik = bulat.length + Number(eksponen);
    if (titik < 0) {
        digit = '0'.repeat(-titik) + digit;
        titik = 0;
    } else if (titik > digit.length) {
        digit += '0'.repeat(titik - digit.length);
    }
    const kiri = digit.slice(0, titik).replace(/^0+/, '');
    const kanan = digit.slice(titik).replace(/0+$/, '');
    if (kiri === '' && kanan === '') {
        return '0';
    }
    return `${tanda}${kiri === '' ? '0' : kiri}${kanan === '' ? '' : `.${kanan}`}`;
}

/** True when the number that would travel (a double) is exactly the number that was typed: nothing is rounded away. */
export function angkaMuatTepat(t: string): boolean {
    const n = angkaDariTeks(t);
    return n !== null && kanonikDesimal(t.replace(',', '.')) === kanonikDesimal(JSON.stringify(n));
}

export const GALAT_PRESISI_STANDAR = 'Angka ini punya lebih banyak digit daripada yang bisa disimpan tepat. Studio tidak membulatkan; persingkat angkanya.';

/** The same number as the form shows it, so "0,0004" and "0.0004" are one value and not a change. */
export function samaAngka(baru: string, awal: string): boolean {
    const a = angkaDariTeks(baru);
    const b = angkaDariTeks(awal);
    return a !== null && b !== null ? a === b : baru === awal;
}

/**
 * The body of a capability edit: only the changed columns, a reason of at least three characters, and numbers that
 * parse. The ranges and the units are the server's to judge (`periksaIsi`); this refuses what cannot be sent at all.
 */
export function periksaFormKemampuan(nilai: NilaiForm, asli: IKemampuan): IHasilForm<IIsiKemampuan> {
    const galat: Record<string, string> = {};
    const awal = nilaiAwalKemampuan(asli);
    const alasan = teks(nilai, 'alasan');
    if (alasan.length < MIN_ALASAN_KEMAMPUAN) {
        galat.alasan = `Tulis alasan perubahan, minimal ${MIN_ALASAN_KEMAMPUAN} huruf.`;
    }
    const isi: IIsiKemampuan = { alasan };
    let berubah = 0;

    for (const kunci of FIELD_KEMAMPUAN_ANGKA_WAJIB) {
        const baru = teks(nilai, kunci);
        if (baru === '') {
            galat[kunci] = TEKS_WAJIB;
        } else if (angkaDariTeks(baru) === null) {
            galat[kunci] = 'Isi dengan angka, mis. 0,0004.';
        } else if (!samaAngka(baru, awal[kunci])) {
            isi[kunci] = angkaDariTeks(baru) as number;
            berubah++;
        }
    }
    const satuanU = teks(nilai, 'satuan_ketidakpastian');
    if (satuanU === '') {
        galat.satuan_ketidakpastian = TEKS_WAJIB;
    } else if (satuanU !== awal.satuan_ketidakpastian) {
        isi.satuan_ketidakpastian = satuanU;
        berubah++;
    }
    for (const kunci of FIELD_KEMAMPUAN_ANGKA_OPSIONAL) {
        const baru = teks(nilai, kunci);
        if (baru !== '' && angkaDariTeks(baru) === null) {
            galat[kunci] = 'Isi dengan angka, atau kosongkan.';
        } else if (!samaAngka(baru, awal[kunci])) {
            isi[kunci] = baru === '' ? null : (angkaDariTeks(baru) as number);
            berubah++;
        }
    }
    for (const kunci of FIELD_KEMAMPUAN_TEKS_OPSIONAL) {
        const baru = teks(nilai, kunci);
        if (baru !== awal[kunci]) {
            isi[kunci] = baru === '' ? null : baru;
            berubah++;
        }
    }

    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    return { galat: {}, isi, tanpaPerubahan: berubah === 0 };
}

/** What an edit did to sessions that are not yet approved. Issued certificates never change, and the text says so. */
export function teksDampakKemampuan(d: IDampakKemampuan | null): string {
    const dasar = 'Sertifikat yang sudah terbit tidak berubah.';
    if (d === null || d.sesi_belum_disetujui === 0) {
        return `Tersimpan. ${dasar}`;
    }
    return `Tersimpan. ${d.sesi_belum_disetujui} lembar kerja belum disetujui memakai kemampuan ini; angkanya baru ikut bila dihitung ulang. ${dasar}`;
}

export function teksKonfirmasiHapusKemampuan(nama: string): string {
    return `Hapus kemampuan ${nama}? Sertifikat yang sudah terbit tidak berubah, tetapi alat dengan nama ini tidak bisa lagi dibuat sampai kemampuannya ada lagi. Server menolak bila masih ada alat yang memakainya.`;
}

export function teksKonfirmasiLampiran(nama: string): string {
    return `${nama} adalah salinan lampiran akreditasi (LK-285-IDN). Mengubah angkanya hanya sah bila lampirannya direvisi. Lanjutkan hanya bila memang itu yang terjadi.`;
}

// ---------- reference standards ----------

const FIELD_STANDAR_TEKS = ['merk', 'model', 'serial_number', 'no_sertifikat', 'tertelusur_ke', 'satuan_ketidakpastian'] as const;
const FIELD_STANDAR_ANGKA = ['ketidakpastian', 'drift'] as const;
const TANGGAL_STANDAR = /^\d{4}-\d{2}-\d{2}$/;

export const FIELD_STANDAR = [
    'nama',
    'merk',
    'model',
    'serial_number',
    'no_sertifikat',
    'tertelusur_ke',
    'berlaku_sampai',
    'ketidakpastian',
    'satuan_ketidakpastian',
    'faktor_cakupan',
    'drift',
] as const;

export function nilaiAwalStandar(s: IStandar): Record<string, string> {
    return {
        nama: s.nama,
        merk: s.merk ?? '',
        model: s.model ?? '',
        serial_number: s.serial_number ?? '',
        no_sertifikat: s.no_sertifikat ?? '',
        tertelusur_ke: s.tertelusur_ke ?? '',
        berlaku_sampai: s.berlaku_sampai ?? '',
        ketidakpastian: s.ketidakpastian ?? '',
        satuan_ketidakpastian: s.satuan_ketidakpastian ?? '',
        faktor_cakupan: s.faktor_cakupan ?? '',
        drift: s.drift ?? '',
    };
}

/**
 * The body of a standard. An update sends only the changed columns; an emptied optional column goes as null. The
 * coverage factor cannot be null on the server, so an empty one is left out. Ranges (k from 1 to 5, no negative
 * uncertainty) and the unique serial are the server's to judge.
 */
export function periksaFormStandar(nilai: NilaiForm, asli: IStandar | null): IHasilForm<IIsiStandar> {
    const galat: Record<string, string> = {};
    const awal = asli === null ? null : nilaiAwalStandar(asli);
    const isi: IIsiStandar = {};

    const nama = teks(nilai, 'nama');
    if (nama === '') {
        galat.nama = TEKS_WAJIB;
    } else if (awal === null || nama !== awal.nama) {
        isi.nama = nama;
    }
    for (const kunci of FIELD_STANDAR_TEKS) {
        const baru = teks(nilai, kunci);
        if (awal !== null ? baru !== awal[kunci] : baru !== '') {
            isi[kunci] = baru === '' ? null : baru;
        }
    }
    const tanggal = teks(nilai, 'berlaku_sampai');
    if (tanggal !== '' && !TANGGAL_STANDAR.test(tanggal)) {
        galat.berlaku_sampai = 'Isi dengan tanggal tahun-bulan-hari, mis. 2027-03-31.';
    } else if (awal !== null ? tanggal !== awal.berlaku_sampai : tanggal !== '') {
        isi.berlaku_sampai = tanggal === '' ? null : tanggal;
    }
    for (const kunci of FIELD_STANDAR_ANGKA) {
        const baru = teks(nilai, kunci);
        if (baru !== '' && angkaDariTeks(baru) === null) {
            galat[kunci] = 'Isi dengan angka, atau kosongkan.';
        } else if (baru !== '' && !angkaMuatTepat(baru)) {
            galat[kunci] = GALAT_PRESISI_STANDAR;
        } else if (awal !== null ? !samaAngka(baru, awal[kunci]) : baru !== '') {
            isi[kunci] = baru === '' ? null : (angkaDariTeks(baru) as number);
        }
    }
    const k = teks(nilai, 'faktor_cakupan');
    if (k !== '' && angkaDariTeks(k) === null) {
        galat.faktor_cakupan = 'Isi dengan angka, mis. 2.';
    } else if (k !== '' && !angkaMuatTepat(k)) {
        galat.faktor_cakupan = GALAT_PRESISI_STANDAR;
    } else if (k !== '' && (awal === null || !samaAngka(k, awal.faktor_cakupan))) {
        isi.faktor_cakupan = angkaDariTeks(k) as number;
    }

    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    return { galat: {}, isi, tanpaPerubahan: asli !== null && Object.keys(isi).length === 0 };
}

/** Words of the validity column: the server decides expired or not, this only names it. */
export function teksBerlakuStandar(s: IStandar): string {
    if (s.berlaku_sampai === null) {
        return 'Tanpa tanggal';
    }
    return s.masih_berlaku ? `Sampai ${s.berlaku_sampai}` : `Kedaluwarsa ${s.berlaku_sampai}`;
}

export function teksKonfirmasiHapusStandar(nama: string): string {
    return `Hapus standar ${nama}? Standar hilang dari pilihan di lembar kerja baru. Lembar kerja dan sertifikat lama tetap menunjuk standar ini dan tidak berubah. Bisa dipulihkan.`;
}

/** Search over the whole list in the client: the server does not page or search standards. */
export function saringStandar(daftar: readonly IStandar[], cari: string): IStandar[] {
    const q = cari.trim().toLowerCase();
    if (q === '') {
        return [...daftar];
    }
    return daftar.filter((s) => [s.nama, s.merk, s.model, s.serial_number, s.no_sertifikat].some((t) => (t ?? '').toLowerCase().includes(q)));
}
