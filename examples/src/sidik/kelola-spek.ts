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
 * The tabs of the "Kelola Data" workbook, one `ISpekTab` per entity: which column is which field of the API, which
 * columns the server computes (locked), and which calls the tab may make. The routes are the ones the server has
 * (`routes/api.php`, group `studio`); a tab does only what its entity has a route for.
 *
 *   Parameter Metode  GET /studio/parameter-metode, POST .../{kunci}/penetapan (a decision that waits for approval)
 *   Standar           GET, POST, PUT, DELETE /studio/standards
 *   Alat              GET, POST, PATCH, DELETE /studio/equipments
 *   Pelanggan         GET, POST, PUT, DELETE /studio/customers
 *   Kemampuan (CMC)   GET, PUT, DELETE /studio/kemampuan (no POST: a new capability is not made from Studio)
 *   Kategori, Ruangan, Metode   GET, POST, PATCH, DELETE /studio/data/{tabel} (generic editor, soft delete, reason sent by Studio)
 *
 * Categories have no Studio route at all, and Data Acuan keeps its own screen (versions, drafts and the approval flow).
 * Accounts (Pengguna) are not a tab: they have their own menu, and a function lives in one menu only.
 */

import type {
    IAlat,
    IBarisData,
    IIsiAlat,
    IIsiKemampuan,
    IIsiPelanggan,
    IIsiStandar,
    IIsiTambahKemampuan,
    IKemampuan,
    IParameterMetode,
    IPelanggan,
    IStandar,
} from './api/tipe';
import type { IBaris, IKolom, ISpekTab, KunciTab, Rencana } from './kelola-inti';
import { angkaDariTeks, teksKonfirmasiHapusKemampuan, teksKonfirmasiLampiran } from './akun-logika';
import { labelCakupan, labelStatusPenetapan, penetapanTerakhir } from './data-grid';
import { bacaSemuaHalaman, nilaiKirim, tanggalHari, teksServer } from './kelola-inti';

const PER_HALAMAN = 100;

function larik(...isi: string[]): string[] {
    return isi;
}

// ---------- Parameter Metode ----------

export const TEKS_MENUNGGU_PERSETUJUAN = 'Menunggu persetujuan';

const K_PARAM = { kunci: 0, nama: 1, alat: 2, cakupan: 3, aktif: 4, pilihan: 5, mulai: 6, catatan: 7, status: 8, terakhir: 9 } as const;

/** The newest decision that still waits for the TM, or null. */
export function penetapanMenunggu(p: IParameterMetode): IParameterMetode['penetapan'][number] | null {
    let terbaru: IParameterMetode['penetapan'][number] | null = null;
    for (const x of p.penetapan) {
        if (x.status === 'menunggu_tm' && (terbaru === null || x.nomor > terbaru.nomor)) {
            terbaru = x;
        }
    }
    return terbaru;
}

export function barisParameter(p: IParameterMetode): IBaris {
    const menunggu = penetapanMenunggu(p);
    const terakhir = penetapanTerakhir(p);
    const teksTerakhir = terakhir === null
        ? 'Belum ada'
        : `#${terakhir.nomor} ${terakhir.nilai} · ${labelStatusPenetapan(terakhir.status)} · mulai ${terakhir.berlaku_mulai}`;
    const status = menunggu !== null
        ? TEKS_MENUNGGU_PERSETUJUAN
        : terakhir === null ? '' : labelStatusPenetapan(terakhir.status);
    return {
        id: p.kunci,
        ref: p,
        sel: larik(
            p.kunci,
            p.nama,
            p.alat,
            labelCakupan(p.lingkup),
            p.aktif_sekarang,
            menunggu !== null ? menunggu.nilai : p.aktif_sekarang,
            menunggu !== null ? tanggalHari(menunggu.berlaku_mulai) : '',
            menunggu?.catatan ?? '',
            status,
            teksTerakhir
        ),
    };
}

const KOLOM_PARAM: readonly IKolom[] = [
    { kunci: 'kunci', judul: 'Kunci', lebar: 250, peran: 'id' },
    { kunci: 'nama', judul: 'Parameter', lebar: 280, peran: 'server' },
    { kunci: 'alat', judul: 'Alat', lebar: 150, peran: 'server' },
    { kunci: 'cakupan', judul: 'Cakupan', lebar: 170, peran: 'server' },
    { kunci: 'aktif', judul: 'Berlaku hari ini', lebar: 190, peran: 'server' },
    {
        kunci: 'pilihan',
        judul: 'Pilihan',
        lebar: 210,
        peran: 'masukan',
        field: 'nilai',
        pilihan: (ref) => (ref as IParameterMetode).pilihan.map((x) => x.kode),
    },
    { kunci: 'mulai', judul: 'Berlaku mulai', lebar: 120, peran: 'masukan', tipe: 'tanggal', field: 'berlaku_mulai' },
    { kunci: 'catatan', judul: 'Catatan', lebar: 220, peran: 'masukan', field: 'catatan' },
    { kunci: 'status', judul: 'Status penetapan', lebar: 180, peran: 'server' },
    { kunci: 'terakhir', judul: 'Penetapan terakhir', lebar: 330, peran: 'server' },
];

export const TEKS_UBAH_PILIHAN_DULU = 'Ubah Pilihan dulu: Berlaku mulai dan Catatan ikut penetapan baru, bukan berdiri sendiri.';
export const TEKS_ISI_BERLAKU_MULAI = 'Isi Berlaku mulai (TTTT-BB-HH). Penetapan dikirim begitu tanggalnya terisi; Studio tidak menebak tanggal.';

/**
 * A decision is one cell ("Pilihan") plus the date it starts. It is sent when the choice differs from the one on the
 * server and the date is there; the server records it as waiting for the TM, so no number moves until it is approved.
 */
export function rencanaParameter(sel: readonly string[], baris: IBaris, berubah: readonly number[]): Rencana {
    const pilihanBerubah = berubah.includes(K_PARAM.pilihan);
    if (!pilihanBerubah) {
        return { jenis: 'tunda', kolom: [...berubah], pesan: TEKS_UBAH_PILIHAN_DULU };
    }
    const hasilPilihan = nilaiKirim(KOLOM_PARAM[K_PARAM.pilihan], sel[K_PARAM.pilihan], baris.ref);
    if (!hasilPilihan.ok) {
        return { jenis: 'tolak', kolom: [K_PARAM.pilihan], pesan: hasilPilihan.pesan };
    }
    if (sel[K_PARAM.mulai] === '') {
        return { jenis: 'tunda', kolom: [K_PARAM.mulai], pesan: TEKS_ISI_BERLAKU_MULAI };
    }
    const hasilTanggal = nilaiKirim(KOLOM_PARAM[K_PARAM.mulai], sel[K_PARAM.mulai], baris.ref);
    if (!hasilTanggal.ok) {
        return { jenis: 'tolak', kolom: [K_PARAM.mulai], pesan: hasilTanggal.pesan };
    }
    const isi: Record<string, unknown> = { nilai: sel[K_PARAM.pilihan], berlaku_mulai: sel[K_PARAM.mulai] };
    if (sel[K_PARAM.catatan] !== '') {
        isi.catatan = sel[K_PARAM.catatan];
    }
    return { jenis: 'ubah', kolom: [K_PARAM.pilihan, K_PARAM.mulai, K_PARAM.catatan].filter((c) => sel[c] !== '' || berubah.includes(c)), isi };
}

export const SPEK_PARAMETER: ISpekTab = {
    kunci: 'parameter',
    judul: 'Parameter Metode',
    kolom: KOLOM_PARAM,
    perluSuperAdmin: false,
    alasanTanpaBaris: 'Parameter Metode tidak punya baris yang dihapus atau ditambah; ubah Pilihan untuk mencatat penetapan.',
    muat: async (c) => (await c.parameterMetode()).map(barisParameter),
    rencanaKhusus: rencanaParameter,
    ubah: async (c, baris, isi) => {
        const p = baris.ref as IParameterMetode;
        const hasil = await c.catatPenetapan(p.kunci, {
            nilai: String(isi.nilai),
            berlaku_mulai: String(isi.berlaku_mulai),
            ...(typeof isi.catatan === 'string' ? { catatan: isi.catatan } : {}),
        });
        return barisParameter({ ...p, penetapan: [...p.penetapan, hasil.penetapan] });
    },
};

// ---------- Standar ----------

export function barisStandar(s: IStandar): IBaris {
    return {
        id: String(s.id),
        ref: s,
        sel: larik(
            String(s.id),
            s.nama,
            s.merk ?? '',
            s.model ?? '',
            s.serial_number ?? '',
            s.no_sertifikat ?? '',
            s.tertelusur_ke ?? '',
            tanggalHari(s.berlaku_sampai),
            s.ketidakpastian ?? '',
            s.satuan_ketidakpastian ?? '',
            s.faktor_cakupan ?? '',
            s.drift ?? '',
            s.status_kalibrasi ?? '',
            s.hari_menuju_kadaluarsa === null ? '' : String(s.hari_menuju_kadaluarsa),
            s.punya_kurva_suhu ? 'Ya' : ''
        ),
    };
}

export const SPEK_STANDAR: ISpekTab = {
    kunci: 'standar',
    judul: 'Standar',
    perluSuperAdmin: true,
    kolom: [
        { kunci: 'id', judul: 'ID', lebar: 60, peran: 'id', tipe: 'bulat' },
        { kunci: 'nama', judul: 'Nama', lebar: 240, peran: 'masukan', field: 'nama', wajib: true },
        { kunci: 'merk', judul: 'Merk', lebar: 130, peran: 'masukan', field: 'merk' },
        { kunci: 'model', judul: 'Model', lebar: 130, peran: 'masukan', field: 'model' },
        { kunci: 'serial', judul: 'Nomor seri', lebar: 150, peran: 'masukan', field: 'serial_number' },
        { kunci: 'sertifikat', judul: 'No. sertifikat', lebar: 150, peran: 'masukan', field: 'no_sertifikat' },
        { kunci: 'tertelusur', judul: 'Tertelusur ke', lebar: 160, peran: 'masukan', field: 'tertelusur_ke' },
        { kunci: 'berlaku', judul: 'Berlaku sampai', lebar: 130, peran: 'masukan', tipe: 'tanggal', field: 'berlaku_sampai' },
        { kunci: 'u', judul: 'Ketidakpastian', lebar: 120, peran: 'masukan', tipe: 'angka', field: 'ketidakpastian' },
        { kunci: 'satuanU', judul: 'Satuan U', lebar: 90, peran: 'masukan', field: 'satuan_ketidakpastian' },
        { kunci: 'k', judul: 'Faktor cakupan (k)', lebar: 130, peran: 'masukan', tipe: 'angka', field: 'faktor_cakupan', tidakKosong: true },
        { kunci: 'drift', judul: 'Drift', lebar: 90, peran: 'masukan', tipe: 'angka', field: 'drift' },
        { kunci: 'statusKal', judul: 'Status kalibrasi', lebar: 150, peran: 'server' },
        { kunci: 'hari', judul: 'Hari ke kedaluwarsa', lebar: 140, peran: 'server', tipe: 'bulat' },
        { kunci: 'kurva', judul: 'Kurva suhu', lebar: 100, peran: 'server' },
    ],
    muat: async (c) => (await c.standar()).data.map(barisStandar),
    tambah: async (c, isi) => barisStandar(await c.tambahStandar(isi as IIsiStandar)),
    ubah: async (c, baris, isi) => barisStandar(await c.ubahStandar(Number(baris.id), isi as IIsiStandar)),
    hapus: (c, baris) => c.hapusStandar(Number(baris.id)),
};

// ---------- Alat ----------

export function barisAlat(a: IAlat): IBaris {
    return {
        id: String(a.id),
        ref: a,
        sel: larik(
            String(a.id),
            a.nama_alat,
            a.serial_number,
            a.kategori ?? '',
            a.pelanggan?.id === null || a.pelanggan?.id === undefined ? '' : String(a.pelanggan.id),
            a.pelanggan?.nama ?? '',
            a.merk ?? '',
            a.model ?? '',
            a.no_identifikasi ?? '',
            a.satuan ?? '',
            a.lokasi ?? '',
            teksServer(a.range_min),
            teksServer(a.range_max),
            a.rentang_ukur ?? '',
            teksServer(a.resolusi),
            a.resolusi_rentang === null || a.resolusi_rentang.length === 0 ? '' : JSON.stringify(a.resolusi_rentang),
            teksServer(a.toleransi),
            tanggalHari(a.tanggal_kalibrasi_terakhir),
            tanggalHari(a.tanggal_jatuh_tempo),
            a.status ?? '',
            a.nama_alat_kemampuan ?? '',
            ''
        ),
    };
}

export const SPEK_ALAT: ISpekTab = {
    kunci: 'alat',
    judul: 'Alat',
    perluSuperAdmin: true,
    kolom: [
        { kunci: 'id', judul: 'ID', lebar: 60, peran: 'id', tipe: 'bulat' },
        { kunci: 'nama', judul: 'Nama alat', lebar: 220, peran: 'masukan', field: 'nama_alat', wajib: true },
        { kunci: 'serial', judul: 'Nomor seri', lebar: 150, peran: 'masukan', field: 'serial_number', wajib: true },
        { kunci: 'kategori', judul: 'Kategori (kode)', lebar: 130, peran: 'masukan', field: 'kategori', wajib: true },
        { kunci: 'pelangganId', judul: 'ID pelanggan', lebar: 110, peran: 'masukan', tipe: 'bulat', field: 'pelanggan_id', wajib: true },
        { kunci: 'pelanggan', judul: 'Pelanggan', lebar: 220, peran: 'server' },
        { kunci: 'merk', judul: 'Merk', lebar: 130, peran: 'masukan', field: 'merk' },
        { kunci: 'model', judul: 'Model', lebar: 130, peran: 'masukan', field: 'model' },
        { kunci: 'noIdentifikasi', judul: 'No. identifikasi', lebar: 140, peran: 'masukan', field: 'no_identifikasi' },
        { kunci: 'satuan', judul: 'Satuan', lebar: 80, peran: 'masukan', field: 'satuan' },
        { kunci: 'lokasi', judul: 'Lokasi', lebar: 140, peran: 'masukan', field: 'lokasi' },
        { kunci: 'rangeMin', judul: 'Range min', lebar: 100, peran: 'masukan', tipe: 'angka', field: 'range_min' },
        { kunci: 'rangeMax', judul: 'Range maks', lebar: 100, peran: 'masukan', tipe: 'angka', field: 'range_max' },
        { kunci: 'rentang', judul: 'Rentang ukur', lebar: 160, peran: 'server' },
        { kunci: 'resolusi', judul: 'Resolusi', lebar: 90, peran: 'masukan', tipe: 'angka', field: 'resolusi' },
        { kunci: 'resolusiRentang', judul: 'Resolusi rentang (JSON)', lebar: 230, peran: 'masukan', tipe: 'json', field: 'resolusi_rentang' },
        { kunci: 'toleransi', judul: 'Toleransi', lebar: 90, peran: 'masukan', tipe: 'angka', field: 'toleransi' },
        { kunci: 'kalibrasi', judul: 'Kalibrasi terakhir', lebar: 140, peran: 'masukan', tipe: 'tanggal', field: 'tanggal_kalibrasi_terakhir' },
        { kunci: 'jatuhTempo', judul: 'Jatuh tempo', lebar: 120, peran: 'masukan', tipe: 'tanggal', field: 'tanggal_jatuh_tempo' },
        { kunci: 'status', judul: 'Status', lebar: 100, peran: 'masukan', field: 'status', tidakKosong: true, pilihan: ['aktif', 'nonaktif'] },
        { kunci: 'namaKemampuan', judul: 'Nama alat kemampuan', lebar: 190, peran: 'masukan', field: 'nama_alat_kemampuan' },
        { kunci: 'catatan', judul: 'Catatan (tulis saja)', lebar: 210, peran: 'masukan', field: 'catatan' },
    ],
    muat: async (c) => {
        const { data } = await bacaSemuaHalaman((halaman) => c.alat({ page: halaman, per_page: PER_HALAMAN }));
        return data.map(barisAlat);
    },
    tambah: async (c, isi) => barisAlat(await c.tambahAlat(isi as IIsiAlat)),
    ubah: async (c, baris, isi) => barisAlat(await c.ubahAlat(Number(baris.id), isi as IIsiAlat)),
    hapus: (c, baris) => c.hapusAlat(Number(baris.id)),
};

// ---------- Pelanggan ----------

export function barisPelanggan(p: IPelanggan): IBaris {
    return {
        id: String(p.id),
        ref: p,
        sel: larik(String(p.id), p.nama, p.alamat ?? '', p.contact_person ?? '', p.telepon ?? '', p.email ?? '', p.jumlah_alat === null ? '' : String(p.jumlah_alat)),
    };
}

export const SPEK_PELANGGAN: ISpekTab = {
    kunci: 'pelanggan',
    judul: 'Pelanggan',
    perluSuperAdmin: true,
    kolom: [
        { kunci: 'id', judul: 'ID', lebar: 60, peran: 'id', tipe: 'bulat' },
        { kunci: 'nama', judul: 'Nama', lebar: 260, peran: 'masukan', field: 'nama', wajib: true },
        { kunci: 'alamat', judul: 'Alamat', lebar: 280, peran: 'masukan', field: 'alamat' },
        { kunci: 'kontak', judul: 'Contact person', lebar: 170, peran: 'masukan', field: 'contact_person' },
        { kunci: 'telepon', judul: 'Telepon', lebar: 130, peran: 'masukan', field: 'telepon' },
        { kunci: 'email', judul: 'Email', lebar: 210, peran: 'masukan', field: 'email' },
        { kunci: 'jumlahAlat', judul: 'Jumlah alat', lebar: 110, peran: 'server', tipe: 'bulat' },
    ],
    muat: async (c) => {
        const { data } = await bacaSemuaHalaman((halaman) => c.pelanggan({ page: halaman, per_page: PER_HALAMAN }));
        return data.map(barisPelanggan);
    },
    tambah: async (c, isi) => barisPelanggan(await c.tambahPelanggan(isi as IIsiPelanggan)),
    ubah: async (c, baris, isi) => barisPelanggan(await c.ubahPelanggan(Number(baris.id), isi as IIsiPelanggan)),
    hapus: (c, baris) => c.hapusPelanggan(Number(baris.id)),
};

// ---------- Kemampuan (CMC) ----------

/** The sentence of each 422 code of `PUT /studio/kemampuan/{id}` that is about the identity cells. */
export const GALAT_KODE_KEMAMPUAN: NonNullable<ISpekTab['galatKode']> = {
    kemampuan_nama_dipakai_baris_lain: { fields: ['nama_alat'], pesan: 'Nama lama masih dipakai baris lain dan alat.' },
    kemampuan_nama_ganti_profil: { fields: ['nama_alat'], pesan: 'Nama ini sudah dipakai profil hitung lain.' },
    kemampuan_kategori_dipakai_alat: { fields: ['kategori_kode'], pesan: 'Kategori tak bisa pindah: alat masih memakainya.' },
    kemampuan_nama_kanonik: { fields: ['nama_alat', 'kategori_kode'], pesan: 'Dipakai rumus alat, tidak bisa diganti.' },
    kategori_nonaktif: { fields: ['kategori_kode'], pesan: 'Kategori ini nonaktif.' },
};

export function teksAlatIkutDiganti(jumlah: number): string {
    return `${jumlah} alat ikut diganti`;
}

/** What the "Sumber CMC" cell says: where the calculation reads the CMC floor of this tool. Empty when the server does not say. */
export function teksSumberCmc(k: Pick<IKemampuan, 'sumber_cmc' | 'paket_acuan'>): string {
    switch (k.sumber_cmc) {
        case 'kemampuan':
            return 'Tabel ini';
        case 'acuan':
            return k.paket_acuan === undefined || k.paket_acuan === null || k.paket_acuan === '' ? 'Data Acuan' : `Data Acuan (${k.paket_acuan})`;
        case 'tidak_ada':
            return 'Tanpa lantai CMC';
        default:
            return '';
    }
}

/** True when the number of this row is NOT read by the calculation (the floor comes from Data Acuan or there is none). */
export function cmcTidakDibaca(k: Pick<IKemampuan, 'sumber_cmc'>): boolean {
    return k.sumber_cmc === 'acuan' || k.sumber_cmc === 'tidak_ada';
}

export const TEKS_CMC_DARI_ACUAN = 'Baris yang bersumber Data Acuan tidak memakai angka di sini. Ubah CMC-nya di menu Standar & acuan per alat (tab Koreksi) agar berlaku.';
export const TEKS_BUKA_DATA_ACUAN = 'Buka Standar & acuan per alat';

/** Show the Data Acuan notice and button: at least one row takes its floor from Data Acuan. */
export function perluCatatanAcuan(baris: readonly IBaris[]): boolean {
    return baris.some((b) => (b.ref as IKemampuan).sumber_cmc === 'acuan');
}

/** The sentence of the server after a save, trimmed of its last full stop (the status line adds its own). */
export function catatanPeringatan(peringatan: string | null | undefined): string | undefined {
    const bersih = (peringatan ?? '').trim().replace(/\.+$/, '');
    return bersih === '' ? undefined : bersih;
}

export const ALASAN_LEMBAR = 'Sunting dari lembar Kelola Data Studio';

export function barisKemampuan(k: IKemampuan): IBaris {
    return {
        id: String(k.id),
        ref: k,
        sel: larik(
            String(k.id),
            k.kategori_kode ?? '',
            k.nama_alat,
            k.parameter ?? '',
            k.range_min ?? '',
            k.range_max ?? '',
            k.range_note ?? '',
            k.satuan ?? '',
            k.ketidakpastian_terbaik ?? '',
            k.satuan_ketidakpastian ?? '',
            k.faktor_cakupan ?? '',
            k.metode ?? '',
            k.keterangan ?? '',
            k.dari_akreditasi ? 'Lampiran akreditasi' : (k.sumber ?? ''),
            teksSumberCmc(k)
        ),
    };
}

export const SPEK_KEMAMPUAN: ISpekTab = {
    kunci: 'kemampuan',
    judul: 'CMC',
    perluSuperAdmin: true,
    // A new capability needs a category and a reason, so it is made with the "Tambah kemampuan" form, not by typing in an empty row.
    alasanTanpaBaris: 'Kemampuan baru dibuat lewat tombol Tambah kemampuan di atas lembar.',
    kolom: [
        { kunci: 'id', judul: 'ID', lebar: 60, peran: 'id', tipe: 'bulat' },
        { kunci: 'kategori', judul: 'Kategori', lebar: 110, peran: 'masukan', field: 'kategori_kode', tidakKosong: true },
        { kunci: 'namaAlat', judul: 'Nama alat', lebar: 240, peran: 'masukan', field: 'nama_alat', tidakKosong: true },
        { kunci: 'parameter', judul: 'Parameter', lebar: 190, peran: 'masukan', field: 'parameter' },
        { kunci: 'rangeMin', judul: 'Range min', lebar: 100, peran: 'masukan', tipe: 'angka', field: 'range_min' },
        { kunci: 'rangeMax', judul: 'Range maks', lebar: 100, peran: 'masukan', tipe: 'angka', field: 'range_max' },
        { kunci: 'rangeNote', judul: 'Catatan rentang', lebar: 170, peran: 'masukan', field: 'range_note' },
        { kunci: 'satuan', judul: 'Satuan', lebar: 90, peran: 'masukan', field: 'satuan' },
        { kunci: 'u', judul: 'Ketidakpastian terbaik', lebar: 160, peran: 'masukan', tipe: 'angka', field: 'ketidakpastian_terbaik', tidakKosong: true },
        { kunci: 'satuanU', judul: 'Satuan U', lebar: 90, peran: 'masukan', field: 'satuan_ketidakpastian', tidakKosong: true },
        { kunci: 'k', judul: 'Faktor cakupan (k)', lebar: 130, peran: 'masukan', tipe: 'angka', field: 'faktor_cakupan', tidakKosong: true },
        { kunci: 'metode', judul: 'Metode', lebar: 180, peran: 'masukan', field: 'metode' },
        { kunci: 'keterangan', judul: 'Keterangan', lebar: 220, peran: 'masukan', field: 'keterangan' },
        { kunci: 'sumber', judul: 'Sumber', lebar: 170, peran: 'server' },
        { kunci: 'sumberCmc', judul: 'Sumber CMC', lebar: 190, peran: 'server' },
    ],
    muat: async (c) => {
        const { data } = await bacaSemuaHalaman((halaman) => c.kemampuan({ page: halaman, per_page: PER_HALAMAN }));
        return data.map(barisKemampuan);
    },
    ubah: async (c, baris, isi) => {
        const k = baris.ref as IKemampuan;
        const body: IIsiKemampuan = {
            ...(isi as Partial<IIsiKemampuan>),
            alasan: `${ALASAN_LEMBAR}: ${Object.keys(isi).join(', ')}`,
            ...(k.dari_akreditasi ? { konfirmasi_lampiran: true } : {}),
        };
        const hasil = await c.ubahKemampuan(k.id, body);
        const baru = barisKemampuan(hasil.kemampuan);
        const diganti = hasil.alat_ikut_diganti ?? 0;
        // A saved number that the calculation does not read must not pass silently: the sentence of the server goes to the status line.
        const catatan = [diganti > 0 ? teksAlatIkutDiganti(diganti) : undefined, catatanPeringatan(hasil.peringatan)].filter((t): t is string => t !== undefined);
        return catatan.length > 0 ? { ...baru, catatanOk: catatan.join('. ') } : baru;
    },
    galatKode: GALAT_KODE_KEMAMPUAN,
    hapus: (c, baris) => {
        const k = baris.ref as IKemampuan;
        return c.hapusKemampuan(k.id, `${ALASAN_LEMBAR}: hapus baris`, k.dari_akreditasi);
    },
    perluKonfirmasi: (baris) => {
        const k = baris.ref as IKemampuan;
        return k.dari_akreditasi ? teksKonfirmasiLampiran(k.nama_alat) : undefined;
    },
};

export const FIELD_KEMAMPUAN_BARU = ['kategori_kode', 'nama_alat', 'alasan', 'parameter', 'satuan', 'keterangan', 'range_min', 'range_max', 'range_note', 'ketidakpastian_terbaik', 'satuan_ketidakpastian', 'faktor_cakupan', 'metode'] as const;

export interface IHasilFormKemampuanBaru {
    isi?: IIsiTambahKemampuan;
    galat: Record<string, string>;
}

/**
 * The typed values of the "Tambah kemampuan" form. Required: category code, name and a reason of 3 to 500 characters.
 * A number is kept as typed (comma allowed) and sent as a JSON number; an empty optional field is left out. The server
 * checks the rest (U above 0, k from 1 to 10) and its sentences are shown under the field.
 */
export function periksaFormKemampuanBaru(nilai: Readonly<Record<string, string>>): IHasilFormKemampuanBaru {
    const galat: Record<string, string> = {};
    const teks = (k: string): string => (nilai[k] ?? '').trim();
    const isi: Record<string, string | number> = {};
    for (const k of ['kategori_kode', 'nama_alat'] as const) {
        if (teks(k) === '') {
            galat[k] = k === 'nama_alat' ? 'Isi nama alat.' : 'Isi kode kategori.';
        } else {
            isi[k] = teks(k);
        }
    }
    const panjang = [...teks('alasan')].length;
    if (panjang < 3 || panjang > 500) {
        galat.alasan = 'Tulis alasan, 3 sampai 500 huruf.';
    } else {
        isi.alasan = teks('alasan');
    }
    for (const k of ['parameter', 'satuan', 'keterangan', 'range_note', 'satuan_ketidakpastian', 'metode'] as const) {
        if (teks(k) !== '') {
            isi[k] = teks(k);
        }
    }
    for (const k of ['range_min', 'range_max', 'ketidakpastian_terbaik', 'faktor_cakupan'] as const) {
        if (teks(k) === '') {
            continue;
        }
        const n = angkaDariTeks(teks(k));
        if (n === null) {
            galat[k] = 'Tulis angka, mis. 0.0004.';
        } else {
            isi[k] = n;
        }
    }
    return Object.keys(galat).length > 0 ? { galat } : { galat, isi: isi as unknown as IIsiTambahKemampuan };
}

/** The question before a capability row is deleted. */
export function pertanyaanHapusKemampuan(k: IKemampuan): string {
    const dasar = teksKonfirmasiHapusKemampuan(k.nama_alat);
    return k.dari_akreditasi ? `${dasar} ${teksKonfirmasiLampiran(k.nama_alat)}` : dasar;
}

// ---------- Generic data editor (`/studio/data/{tabel}`) ----------

export const ALASAN_DATA = 'Sunting dari lembar Data lain Studio';

const PILIHAN_BOOLEAN = ['true', 'false'] as const;

function teksNilai(v: unknown): string {
    return v === null || v === undefined ? '' : String(v);
}

/** The body of the API from the cells: `aktif` is typed as true/false text, the server wants a boolean (and no null). */
function isiData(isi: Record<string, unknown>): Record<string, unknown> {
    const hasil: Record<string, unknown> = { ...isi };
    if ('aktif' in hasil) {
        if (hasil.aktif === null) {
            delete hasil.aktif;
        } else {
            hasil.aktif = hasil.aktif === 'true';
        }
    }
    return hasil;
}

function spekData(tabel: string, kunci: KunciTab, judul: string, kolom: readonly IKolom[]): ISpekTab {
    const medan = kolom.filter((k) => k.field !== undefined).map((k) => k.field as string);
    const baris = (b: IBarisData): IBaris => ({
        id: String(b.id),
        ref: b,
        sel: [String(b.id), ...medan.map((f) => teksNilai(b.nilai[f]))],
    });
    return {
        kunci,
        judul,
        perluSuperAdmin: true,
        kolom: [{ kunci: 'id', judul: 'ID', lebar: 60, peran: 'id', tipe: 'bulat' }, ...kolom],
        muat: async (c) => {
            const { data } = await bacaSemuaHalaman((halaman) => c.dataTabel(tabel, { page: halaman, per_page: 200 }));
            return data.map(baris);
        },
        tambah: async (c, isi) => baris(await c.tambahData(tabel, isiData(isi), `${ALASAN_DATA}: baris baru`)),
        ubah: async (c, b, isi) => baris(await c.ubahData(tabel, Number(b.id), isiData(isi), `${ALASAN_DATA}: ${Object.keys(isi).join(', ')}`)),
        hapus: (c, b) => c.hapusData(tabel, Number(b.id), `${ALASAN_DATA}: hapus baris`),
    };
}

export const SPEK_KATEGORI: ISpekTab = spekData('equipment_categories', 'kategori', 'Kategori alat', [
    { kunci: 'kode', judul: 'Kode', lebar: 160, peran: 'masukan', field: 'kode', wajib: true },
    { kunci: 'nama', judul: 'Nama', lebar: 260, peran: 'masukan', field: 'nama', wajib: true },
]);

export const SPEK_RUANGAN: ISpekTab = spekData('rooms', 'ruangan', 'Ruangan lab', [
    { kunci: 'kode', judul: 'Kode', lebar: 110, peran: 'masukan', field: 'kode', wajib: true },
    { kunci: 'nama', judul: 'Nama', lebar: 220, peran: 'masukan', field: 'nama', wajib: true },
    { kunci: 'lokasi', judul: 'Lokasi', lebar: 180, peran: 'masukan', field: 'lokasi' },
    { kunci: 'suhuMin', judul: 'Suhu min', lebar: 90, peran: 'masukan', field: 'suhu_min', tipe: 'angka' },
    { kunci: 'suhuMaks', judul: 'Suhu maks', lebar: 90, peran: 'masukan', field: 'suhu_max', tipe: 'angka' },
    { kunci: 'rhMin', judul: 'RH min', lebar: 80, peran: 'masukan', field: 'kelembaban_min', tipe: 'angka' },
    { kunci: 'rhMaks', judul: 'RH maks', lebar: 80, peran: 'masukan', field: 'kelembaban_max', tipe: 'angka' },
    { kunci: 'keterangan', judul: 'Keterangan', lebar: 220, peran: 'masukan', field: 'keterangan' },
    { kunci: 'aktif', judul: 'Aktif', lebar: 80, peran: 'masukan', field: 'aktif', tidakKosong: true, pilihan: PILIHAN_BOOLEAN },
]);

export const SPEK_METODE: ISpekTab = spekData('calibration_methods', 'metode', 'Metode kalibrasi', [
    { kunci: 'kode', judul: 'Kode', lebar: 180, peran: 'masukan', field: 'kode', wajib: true },
    { kunci: 'revisi', judul: 'Revisi', lebar: 80, peran: 'masukan', field: 'revisi' },
    { kunci: 'nama', judul: 'Nama', lebar: 280, peran: 'masukan', field: 'nama' },
    { kunci: 'mulai', judul: 'Berlaku mulai', lebar: 120, peran: 'masukan', field: 'berlaku_mulai', tipe: 'tanggal' },
    { kunci: 'aktif', judul: 'Aktif', lebar: 80, peran: 'masukan', field: 'aktif', tidakKosong: true, pilihan: PILIHAN_BOOLEAN },
    { kunci: 'keterangan', judul: 'Keterangan', lebar: 240, peran: 'masukan', field: 'keterangan' },
]);

/** The tabs that the "Data lain" menu item shows together. */
export const TAB_DATA_LAIN: readonly ISpekTab[] = [SPEK_KATEGORI, SPEK_RUANGAN, SPEK_METODE];

/** Every tab, in the order of the sheet bar. */
export const SEMUA_TAB: readonly ISpekTab[] = [SPEK_PARAMETER, SPEK_STANDAR, SPEK_ALAT, SPEK_PELANGGAN, SPEK_KEMAMPUAN, ...TAB_DATA_LAIN];

export function cariTab(kunci: string): ISpekTab | undefined {
    return SEMUA_TAB.find((t) => t.kunci === kunci);
}

/** Whether this account may type in the tab. The server decides in the end; a read only tab refuses every change. */
export function bolehUbahTab(spek: ISpekTab, peran: string | null | undefined): boolean {
    if (peran === null || peran === undefined) {
        return false;
    }
    return spek.perluSuperAdmin ? peran === 'super_admin' : ['super_admin', 'studio'].includes(peran);
}

/** The one tab a menu item opens. Empty for an account that may not see it. */
export function tabUntukLingkup(peran: string | null | undefined, kunci: string): ISpekTab[] {
    if (kunci === 'data') {
        return tabUntukPeran(peran).filter((t) => TAB_DATA_LAIN.includes(t));
    }
    return tabUntukPeran(peran).filter((t) => t.kunci === kunci);
}

/** The tabs this account sees: Parameter Metode for every role that may open Kelola Data, the rest for Super Admin only. */
export function tabUntukPeran(peran: string | null | undefined): ISpekTab[] {
    return SEMUA_TAB.filter((t) => !t.perluSuperAdmin || peran === 'super_admin');
}
