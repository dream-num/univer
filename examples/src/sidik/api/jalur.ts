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
    pelangganSatu: (id: number): string => `/studio/customers/${id}`,
    pelangganPulihkan: (id: number): string => `/studio/customers/${id}/pulihkan`,
    standar: '/studio/standards',
    standarSatu: (id: number): string => `/studio/standards/${id}`,
    standarPulihkan: (id: number): string => `/studio/standards/${id}/pulihkan`,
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
 * writes and the hash live under `/studio/data-acuan/*`. There is NO path here for submit, simulate, reject or
 * activate: those need a second person and the server refuses a Studio token for them.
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
 * routes a Studio token may read. Kept apart from `JALUR_ACUAN` on purpose: that object has no path for submit, simulate,
 * reject or activate (a test guards it), and these two only read what another account already did.
 */
export const JALUR_ALUR_ACUAN = {
    paketAlur: (kode: string): string => `/data-acuan/paket/${encodeURIComponent(kode)}/alur`,
    laporanSimulasi: (id: number): string => `/data-acuan/versi/${id}/simulasi`,
} as const;

/** The feature switches of the lab (`GET` and `PUT`; the server reads and changes the lab of the token only). */
export const JALUR_FITUR = '/studio/fitur';
