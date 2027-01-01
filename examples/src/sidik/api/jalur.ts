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
 * Every path and fixed value of the Super Admin account screens (Pengguna, Akun menunggu, Pelanggan), in ONE place.
 * The `/studio` wrapper routes mirror the lab routes; when the contract moves a path or renames an action, only
 * this file changes. Paths have no `/api` prefix: the client adds it.
 */

/** The word after `/{id}/` of a user route. */
export const AKSI_PENGGUNA = {
    nonaktifkan: 'nonaktifkan',
    aktifkan: 'aktifkan',
    setujui: 'approve',
    tolak: 'reject',
    resetSandi: 'reset-password',
} as const;

export type AksiPengguna = keyof typeof AKSI_PENGGUNA;

/** The word after `/{id}/` of a pending account route. */
export const AKSI_AKUN_MENUNGGU = {
    setujui: 'setujui',
    tolak: 'tolak',
} as const;

export type AksiAkunMenunggu = keyof typeof AKSI_AKUN_MENUNGGU;

export const JALUR_AKUN = {
    pengguna: '/studio/users',
    penggunaSatu: (id: number): string => `/studio/users/${id}`,
    penggunaAksi: (id: number, aksi: AksiPengguna): string => `/studio/users/${id}/${AKSI_PENGGUNA[aksi]}`,
    akunMenunggu: '/studio/akun-menunggu',
    akunMenungguAksi: (id: number, aksi: AksiAkunMenunggu): string => `/studio/akun-menunggu/${id}/${AKSI_AKUN_MENUNGGU[aksi]}`,
    pengajuanAkun: '/studio/admin/pengajuan-akun',
    pengajuanAkunAksi: (id: number, aksi: 'setujui' | 'tolak'): string => `/studio/admin/pengajuan-akun/${id}/${aksi}`,
    pelanggan: '/studio/customers',
    /** Generic data editor (`config/studio_data.php` on the server): one path per whitelisted table. */
    dataTabel: (tabel: string): string => `/studio/data/${tabel}`,
    dataBaris: (tabel: string, id: number): string => `/studio/data/${tabel}/${id}`,
    pelangganSatu: (id: number): string => `/studio/customers/${id}`,
    pelangganPulihkan: (id: number): string => `/studio/customers/${id}/pulihkan`,
    standar: '/studio/standards',
    standarSatu: (id: number): string => `/studio/standards/${id}`,
    standarPulihkan: (id: number): string => `/studio/standards/${id}/pulihkan`,
    standarGanti: (id: number): string => `/studio/standards/${id}/ganti`,
    kemampuan: '/studio/kemampuan',
    kemampuanSatu: (id: number): string => `/studio/kemampuan/${id}`,
} as const;

/** Roles of a lab account (`User::roles()`). The server checks the value again. */
export const PERAN_PENGGUNA: readonly string[] = ['admin', 'teknisi', 'viewer'];

/** Roles a pending lab account may be approved as (`User::rolesAkunBaru()`: no viewer). */
export const PERAN_AKUN_BARU: readonly string[] = ['admin', 'teknisi'];

/** Status filter of the user list: the value of `?status=` and its label. */
export const STATUS_PENGGUNA: ReadonlyArray<{ nilai: string; label: string }> = [
    { nilai: 'aktif', label: 'Aktif' },
    { nilai: 'pending', label: 'Menunggu' },
    { nilai: 'nonaktif', label: 'Nonaktif' },
];

/** Status filter of the request list: the value of `?status=` and its label. The server default is `menunggu`. */
export const STATUS_PENGAJUAN: ReadonlyArray<{ nilai: string; label: string }> = [
    { nilai: 'menunggu', label: 'Menunggu' },
    { nilai: 'disetujui', label: 'Disetujui' },
    { nilai: 'ditolak', label: 'Ditolak' },
];

/** Reason of a rejection: `TolakPengajuanRequest` asks for 10 to 500 characters. */
export const MIN_ALASAN_TOLAK_PENGAJUAN = 10;
export const MAKS_ALASAN_TOLAK_PENGAJUAN = 500;

/** Kind filter of the pending list: the value of `?jenis=` and its label. */
export const JENIS_AKUN: ReadonlyArray<{ nilai: string; label: string }> = [
    { nilai: 'pelanggan', label: 'Pelanggan' },
    { nilai: 'lab', label: 'Lab' },
];

/**
 * Paths of the Data Acuan screen. Reading uses the lab routes that accept a Studio token (`/data-acuan/*`); the three
 * writes and the hash live under `/studio/data-acuan/*`. The approval flow (submit, simulate, reject, activate) is in
 * `JALUR_ALUR_ACUAN_TULIS`; a test guards that this object stays free of it.
 */
export const JALUR_ACUAN = {
    paket: '/data-acuan/paket',
    paketSatu: (kode: string): string => `/data-acuan/paket/${encodeURIComponent(kode)}`,
    paketVersi: (kode: string): string => `/data-acuan/paket/${encodeURIComponent(kode)}/versi`,
    versi: (id: number): string => `/data-acuan/versi/${id}`,
    /** Every part is encoded: a row key may hold `/` (`m3/h`), which must travel as `%2F`. */
    riwayatSel: (id: number, lembar: string, kunci: string, kolom: string): string =>
        `/data-acuan/versi/${id}/sel/${encodeURIComponent(lembar)}/${encodeURIComponent(kunci)}/${encodeURIComponent(kolom)}/riwayat`,
    buatDraf: (kode: string): string => `/studio/data-acuan/paket/${encodeURIComponent(kode)}/draf`,
    suntingSel: (id: number): string => `/studio/data-acuan/versi/${id}/sel`,
    buangDraf: (id: number): string => `/studio/data-acuan/versi/${id}`,
    hash: (id: number): string => `/studio/data-acuan/versi/${id}/hash`,
} as const;

/**
 * READ side of the Data Acuan version flow (draft, submitted, last simulation), for the Pengesahan screen. Both are GET
 * routes a Studio token may read.
 */
export const JALUR_ALUR_ACUAN = {
    paketAlur: (kode: string): string => `/data-acuan/paket/${encodeURIComponent(kode)}/alur`,
    laporanSimulasi: (id: number): string => `/data-acuan/versi/${id}/simulasi`,
} as const;

/**
 * WRITE side of the Data Acuan approval flow (contract `docs/perintah-frontend-studio-acuan.md`, 9 Dec 2026): submit,
 * simulate, reject and activate a version, all `super_admin` on a Studio token. The server keeps the two person rule
 * (`pengesah_ikut_menyunting`) and the Studio only shows its answer.
 */
export const JALUR_ALUR_ACUAN_TULIS = {
    ajukan: (id: number): string => `/studio/data-acuan/versi/${id}/ajukan`,
    simulasi: (id: number): string => `/studio/data-acuan/versi/${id}/simulasi`,
    tolak: (id: number): string => `/studio/data-acuan/versi/${id}/tolak`,
    aktifkan: (id: number): string => `/studio/data-acuan/versi/${id}/aktifkan`,
} as const;

/** The own account and the organisation of the Studio token (contract `docs/perintah-frontend-studio-organisasi.md`). */
export const JALUR_PROFIL = {
    gantiSandi: '/studio/me/ganti-sandi',
    organisasi: '/studio/organisasi',
    logoOrganisasi: '/studio/organisasi/logo',
} as const;

/** Standards per instrument (contract of API PR 371): the list, one instrument, and the linked standards of one instrument. */
export const JALUR_ALAT_STANDAR = {
    daftar: '/studio/alat-standar',
    satu: (kode: string): string => `/studio/alat-standar/${encodeURIComponent(kode)}`,
    standar: (kode: string): string => `/studio/alat-standar/${encodeURIComponent(kode)}/standar`,
} as const;

/** Save a Data Acuan draft straight into force after a fresh simulation (one person). */
export const JALUR_SIMPAN_LANGSUNG = {
    simulasi: (id: number): string => `/studio/data-acuan/versi/${id}/simulasi`,
    simpan: (id: number): string => `/studio/data-acuan/versi/${id}/simpan-langsung`,
} as const;

/** The feature switches of the lab (`GET` and `PUT`; the server reads and changes the lab of the token only). */
export const JALUR_FITUR = '/studio/fitur';

/** Full flow test per instrument profile (contract `docs/perintah-frontend-studio-uji-alur.md`, 10 Dec 2026). */
export const JALUR_UJI_ALUR = '/studio/uji/alur';

/** The certificate PDF through the Studio gate (the lab route rejects Studio tokens with 403 bukan_aplikasi_ini). */
export const JALUR_SERTIFIKAT_UNDUH = (id: number): string => `/studio/sertifikat/${encodeURIComponent(String(id))}/unduh`;

/** Worksheet form revisions (contract `docs/perintah-frontend-studio-formulir.md`, 11 Dec 2026). */
export const JALUR_FORMULIR = {
    daftar: '/studio/formulir',
    detail: (dasar: string): string => `/studio/formulir/${encodeURIComponent(dasar)}`,
    draf: (dasar: string): string => `/studio/formulir/${encodeURIComponent(dasar)}/draf`,
    revisiBaru: '/studio/formulir/revisi-baru',
    versi: (id: number): string => `/studio/formulir/versi/${encodeURIComponent(String(id))}`,
    aksi: (id: number, aksi: 'jalur' | 'isi' | 'validasi' | 'ajukan' | 'simulasi' | 'aktifkan' | 'tolak' | 'tarik' | 'riwayat'): string =>
        `/studio/formulir/versi/${encodeURIComponent(String(id))}/${aksi}`,
};

/** Worksheet shape of each instrument as the lab app shows it, editable in place (16 Dec 2026). */
export const JALUR_LEMBAR_KERJA = {
    daftar: '/studio/lembar-kerja',
    detail: (profil: string): string => `/studio/lembar-kerja/${encodeURIComponent(profil)}`,
    riwayat: (profil: string): string => `/studio/lembar-kerja/${encodeURIComponent(profil)}/riwayat`,
    kembalikan: (profil: string): string => `/studio/lembar-kerja/${encodeURIComponent(profil)}/kembalikan`,
};

/** Sessions and certificates through the Studio gate (API PR 419, 11 Dec 2026). The server runs the same rules as the lab routes. */
export const JALUR_SESI = {
    daftar: '/studio/sesi',
    satu: (id: number): string => `/studio/sesi/${encodeURIComponent(String(id))}`,
    aksi: (id: number, aksi: 'approve' | 'admin' | 'validasi'): string => `/studio/sesi/${encodeURIComponent(String(id))}/${aksi}`,
    payload: (id: number): string => `/studio/sesi/${encodeURIComponent(String(id))}/payload`,
    sertifikat: (id: number): string => `/studio/sertifikat/${encodeURIComponent(String(id))}`,
    sertifikatAksi: (id: number, aksi: 'tarik' | 'batalkan' | 'revisi' | 'retry' | 'nomor' | 'cetak-ulang' | 'edit'): string =>
        `/studio/sertifikat/${encodeURIComponent(String(id))}/${aksi}`,
} as const;

/** Status filter of the session list (`CalibrationSession::STATUS_*`). */
export const STATUS_SESI: ReadonlyArray<{ nilai: string; label: string }> = [
    { nilai: 'draft', label: 'Draft' },
    { nilai: 'menunggu_approval', label: 'Menunggu approval' },
    { nilai: 'perlu_revisi', label: 'Perlu revisi' },
    { nilai: 'disetujui', label: 'Disetujui' },
];
