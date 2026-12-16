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
 * The sections of Studio, in the order of the old Flutter Studio sidebar (`seksi_studio.dart`).
 * Pure data and rules, no DOM, so the tests run in node. A section the web Studio has not built yet
 * stays in the list, dimmed, with an honest label; it never opens an empty screen.
 */

export type KunciBagian =
    | 'beranda'
    | 'lembarKerjaAlat'
    | 'kelolaData'
    | 'kelolaAlat'
    | 'kelolaPengguna'
    | 'akunMenunggu'
    | 'pengajuanAkun'
    | 'kelolaPelanggan'
    | 'kelolaKemampuan'
    | 'kelolaDataLain'
    | 'standarAlat'
    | 'saklarFitur'
    | 'ujiAlur'
    | 'sesiSertifikat'
    | 'formulir'
    | 'rumus'
    | 'workbookAlat'
    | 'lembarHitung'
    | 'pengesahan'
    | 'impor'
    | 'pengaturan';

/** Group heading of the sidebar. `null` = no heading (Beranda only). */
export type KelompokBagian = 'LEMBAR KERJA' | 'DATA LAB' | 'AKUN' | 'LAINNYA';

export interface IBagian {
    kunci: KunciBagian;
    label: string;
    /** Group of the sidebar the item sits under. Absent: no group heading (Beranda). */
    kelompok?: KelompokBagian;
    /** True when this web Studio has the section built. */
    siap: boolean;
    /** Stage of the Studio plan that builds the section ("S2"). Absent when no stage is planned yet. */
    tahap?: string;
    /** Permission the server must grant. Absent: every signed-in account may open it. */
    izin?: string;
    /** Role the account must hold. Absent: any role. The server gates the equipment API by role, not by a permission string. */
    peran?: string;
    /** True: the section is kept in code but is not listed in the sidebar and cannot be opened. */
    sembunyi?: boolean;
}

export const BAGIAN_STUDIO: readonly IBagian[] = [
    { kunci: 'beranda', label: 'Beranda', siap: true },
    { kunci: 'lembarKerjaAlat', label: 'Lembar kerja alat', kelompok: 'LEMBAR KERJA', siap: true, peran: 'super_admin', sembunyi: true },
    { kunci: 'lembarHitung', label: 'Calculation', kelompok: 'LEMBAR KERJA', siap: true },
    { kunci: 'workbookAlat', label: 'Master Excel', kelompok: 'LEMBAR KERJA', siap: true, izin: 'workbook.lihat' },
    { kunci: 'formulir', label: 'Peta foto kamera', kelompok: 'LEMBAR KERJA', siap: true, peran: 'super_admin' },
    { kunci: 'kelolaData', label: 'Kelola Data', kelompok: 'DATA LAB', siap: true },
    { kunci: 'kelolaAlat', label: 'Alat', kelompok: 'DATA LAB', siap: true, peran: 'super_admin' },
    { kunci: 'standarAlat', label: 'Standar & acuan per alat', kelompok: 'DATA LAB', siap: true, peran: 'super_admin' },
    { kunci: 'kelolaKemampuan', label: 'Kemampuan (CMC)', kelompok: 'DATA LAB', siap: true, peran: 'super_admin' },
    { kunci: 'kelolaPelanggan', label: 'Pelanggan', kelompok: 'DATA LAB', siap: true, peran: 'super_admin' },
    { kunci: 'kelolaDataLain', label: 'Data lain', kelompok: 'DATA LAB', siap: true, peran: 'super_admin' },
    { kunci: 'kelolaPengguna', label: 'Pengguna', kelompok: 'AKUN', siap: true, peran: 'super_admin' },
    { kunci: 'akunMenunggu', label: 'Akun menunggu', kelompok: 'AKUN', siap: true, peran: 'super_admin' },
    { kunci: 'pengajuanAkun', label: 'Pengajuan akun', kelompok: 'AKUN', siap: true, peran: 'super_admin' },
    { kunci: 'sesiSertifikat', label: 'Sesi & sertifikat', kelompok: 'LAINNYA', siap: true, peran: 'super_admin' },
    { kunci: 'rumus', label: 'Rumus', kelompok: 'LAINNYA', siap: true, peran: 'super_admin', sembunyi: true },
    { kunci: 'pengesahan', label: 'Pengesahan', kelompok: 'LAINNYA', siap: true },
    { kunci: 'impor', label: 'Import Excel', kelompok: 'LAINNYA', siap: true, izin: 'workbook.impor' },
    { kunci: 'saklarFitur', label: 'Saklar fitur', kelompok: 'LAINNYA', siap: true, peran: 'super_admin' },
    { kunci: 'ujiAlur', label: 'Uji alur', kelompok: 'LAINNYA', siap: true, peran: 'super_admin' },
    { kunci: 'pengaturan', label: 'Settings', kelompok: 'LAINNYA', siap: true },
];

export const LABEL_BELUM_DIBANGUN = 'Belum dibangun';

/** The section with this key. Throws on an unknown key, which is a programming error, not user input. */
export function cariBagian(kunci: KunciBagian): IBagian {
    const bagian = BAGIAN_STUDIO.find((b) => b.kunci === kunci);
    if (bagian === undefined) {
        throw new Error(`Bagian tidak dikenal: ${kunci}`);
    }
    return bagian;
}

/** Text of the badge on a dimmed section: its stage, or "Belum" when no stage is planned. */
export function labelLencana(bagian: IBagian): string | null {
    if (bagian.siap) {
        return null;
    }
    return bagian.tahap ?? 'Belum';
}

/** The honest tooltip of a dimmed section. */
export function petunjukBelumSiap(bagian: IBagian): string {
    return bagian.tahap === undefined
        ? 'Belum tersedia. Bagian ini belum dijadwalkan di Studio web.'
        : `Belum tersedia. Dibangun di Tahap ${bagian.tahap.replace(/^S/, '')}.`;
}

/**
 * Whether the account may open the section. Fail closed: a section that needs a permission opens only
 * when the server's list names that permission, and a section that needs a role opens only for that role.
 * Without a session nothing opens. `peran` is the role of the account; a caller that leaves it out never
 * opens a section that needs a role.
 */
export function bolehBagian(bagian: IBagian, boleh: readonly string[] | null, peran?: string | null): boolean {
    if (boleh === null) {
        return false;
    }
    if (bagian.peran !== undefined && bagian.peran !== peran) {
        return false;
    }
    return bagian.izin === undefined || boleh.includes(bagian.izin);
}

/** A section the user can click: built and allowed. */
export function bisaDibuka(bagian: IBagian, boleh: readonly string[] | null, peran?: string | null): boolean {
    return bagian.siap && bagian.sembunyi !== true && bolehBagian(bagian, boleh, peran);
}

/** Text for a built section the account has no permission for. */
export const PETUNJUK_TANPA_IZIN = 'Bagian ini tidak tersedia.';

const LABEL_PERAN: Readonly<Record<string, string>> = {
    super_admin: 'Full',
    // The lab calls the holder of master data "Master Data", not "Admin" as the field app does.
    admin: 'Master Data',
    teknisi: 'Teknisi',
    viewer: 'Viewer',
};

/** Studio's name for a server role. An unknown role is shown as the server sent it. */
export function labelPeran(peran: string): string {
    return LABEL_PERAN[peran] ?? peran;
}

/** The opening line of the account footer: "1234 · STAGING". No role is shown; the environment shows only outside production. */
export function barisAkun(opts: { peran?: string; idPegawai?: string | null; lingkungan?: string | null }): string {
    const bagian: string[] = [];
    if (opts.idPegawai) {
        bagian.push(opts.idPegawai);
    }
    const lingkungan = opts.lingkungan?.trim();
    if (lingkungan && !['production', 'prod'].includes(lingkungan.toLowerCase())) {
        bagian.push(lingkungan.toUpperCase());
    }
    return bagian.join(' · ');
}

/** Host of a server address without scheme and path ("sidik-calibration-api.onrender.com"). Empty when it is no URL. */
export function hostServer(alamat: string): string {
    try {
        return new URL(alamat).host;
    } catch {
        return '';
    }
}
