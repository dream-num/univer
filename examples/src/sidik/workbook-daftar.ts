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

import type { IWorkbookRingkas } from './api/tipe';

/**
 * Pure list logic for the "Workbook Alat" section: grouping, pairing and version status. It follows
 * the old Flutter Studio (`daftar_workbook_screen.dart`, `riwayat_workbook_screen.dart`) so both
 * clients show the same list. No DOM here; the tests run in node.
 */

/** One row of the list: the master shown, plus other sources of the same tool (hidden under "Sumber lain"). */
export interface IBarisWorkbook {
    utama: IWorkbookRingkas;
    lain: IWorkbookRingkas[];
}

/** One group of rows. `judul` is `null` for the "Belum dipetakan" group. */
export interface IKelompokWorkbook {
    judul: string | null;
    baris: IBarisWorkbook[];
}

/** A master is mapped to a tool when it has a calibration profile. The family alone does not count. */
export function dipetakan(workbook: IWorkbookRingkas): boolean {
    return workbook.kode_profil !== null && workbook.kode_profil !== '';
}

/**
 * Same normal form as the server's `PetaProfilWorkbook::normalkan`: no `.xlsm`/`.xlsx`, lower case,
 * anything but letters, digits and dots becomes a space. The CSV export `Master_Olah_Data_X` and
 * the file `Master Olah Data X.xlsm` end up with the same name.
 */
export function normalkanNamaWorkbook(nama: string): string {
    return nama
        .toLowerCase()
        .trim()
        .replace(/\.(?:xlsm|xlsx)$/, '')
        .replace(/[^a-z0-9.]+/g, ' ')
        .trim();
}

/**
 * When one tool has an `.xlsm` AND other sources (CSV export), the `.xlsm` is shown (formulas and
 * layout) and the others move under it. A tool without `.xlsm` shows every master as its own row.
 * Row order follows the order of the input.
 */
export function pasangkanSumber(isi: IWorkbookRingkas[]): IBarisWorkbook[] {
    const perNama = new Map<string, IWorkbookRingkas[]>();
    for (const workbook of isi) {
        const kunci = normalkanNamaWorkbook(workbook.nama);
        perNama.set(kunci, [...(perNama.get(kunci) ?? []), workbook]);
    }

    const hasil: IBarisWorkbook[] = [];
    const sudah = new Set<string>();
    for (const workbook of isi) {
        const kunci = normalkanNamaWorkbook(workbook.nama);
        const anggota = perNama.get(kunci) ?? [workbook];
        const utama = anggota.find((a) => a.sumber === 'xlsm');
        if (utama === undefined) {
            hasil.push({ utama: workbook, lain: [] });
            continue;
        }
        if (sudah.has(kunci)) {
            continue;
        }
        sudah.add(kunci);
        hasil.push({ utama, lain: anggota.filter((a) => a !== utama) });
    }
    return hasil;
}

function urutNama(a: IWorkbookRingkas, b: IWorkbookRingkas): number {
    return a.nama.toLowerCase().localeCompare(b.nama.toLowerCase());
}

/**
 * Group by tool family (fallback: profile code), groups sorted by title, masters by name. Masters
 * without a profile go to one "Belum dipetakan" group at the very bottom, even when they have a family.
 */
export function kelompokkanWorkbook(daftar: IWorkbookRingkas[]): IKelompokWorkbook[] {
    const peta = new Map<string, IWorkbookRingkas[]>();
    const belum: IWorkbookRingkas[] = [];
    for (const workbook of daftar) {
        if (!dipetakan(workbook)) {
            belum.push(workbook);
            continue;
        }
        // `dipetakan` guarantees a profile code, so the fallback is never empty.
        const kunci = workbook.keluarga ?? workbook.kode_profil ?? '';
        peta.set(kunci, [...(peta.get(kunci) ?? []), workbook]);
    }

    const judul = [...peta.keys()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    const hasil: IKelompokWorkbook[] = judul.map((j) => ({
        judul: j,
        baris: pasangkanSumber([...(peta.get(j) ?? [])].sort(urutNama)),
    }));
    if (belum.length > 0) {
        hasil.push({ judul: null, baris: pasangkanSumber([...belum].sort(urutNama)) });
    }
    return hasil;
}

/** Number of masters the groups show, counting the ones under "Sumber lain". */
export function hitungWorkbook(kelompok: IKelompokWorkbook[]): number {
    return kelompok.reduce((total, k) => total + k.baris.reduce((n, b) => n + 1 + b.lain.length, 0), 0);
}

/** Numbers of the Beranda card, from the list of active masters. */
export interface IRingkasanBeranda {
    jumlah: number;
    belumDipetakan: number;
    /** Count per source (`xlsm`, `csv`, ...), in the order first seen. */
    perSumber: Array<{ sumber: string; jumlah: number }>;
}

export function ringkasanBeranda(daftar: IWorkbookRingkas[]): IRingkasanBeranda {
    const perSumber = new Map<string, number>();
    for (const workbook of daftar) {
        perSumber.set(workbook.sumber, (perSumber.get(workbook.sumber) ?? 0) + 1);
    }
    return {
        jumlah: daftar.length,
        belumDipetakan: daftar.filter((w) => !dipetakan(w)).length,
        perSumber: [...perSumber].map(([sumber, jumlah]) => ({ sumber, jumlah })),
    };
}

/** A version that is not the active master: read only. Read from `status` and `digantikan_oleh_id`, never from `versi`. */
export function adalahRiwayat(workbook: IWorkbookRingkas): boolean {
    if (workbook.status === 'riwayat') {
        return true;
    }
    if (workbook.status === 'aktif') {
        return false;
    }
    // An unknown status: fall back to the other two fields the server sends.
    return workbook.digantikan_oleh_id !== null || workbook.aktif === false;
}

/** Id of the version that replaced this one. Only a history row has one. */
export function digantikanOleh(workbook: IWorkbookRingkas): number | null {
    return adalahRiwayat(workbook) ? workbook.digantikan_oleh_id : null;
}

export function labelStatus(workbook: IWorkbookRingkas): string {
    return adalahRiwayat(workbook) ? 'Riwayat' : 'Master aktif';
}

export function labelSumber(workbook: IWorkbookRingkas): string {
    return workbook.sumber === 'csv' ? 'CSV' : workbook.sumber === 'xlsm' ? 'Excel asli' : workbook.sumber.toUpperCase();
}

/** "Impor #3": the order of import in this kind of master, not a "latest version" marker. Null when the server sent no number. */
export function labelImpor(workbook: IWorkbookRingkas): string | null {
    return workbook.versi === null ? null : `Impor #${workbook.versi}`;
}
