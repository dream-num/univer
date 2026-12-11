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
 * Pure list logic for the "Workbook alat" section. One tool kind (`grup`) = one row: its main workbook
 * (`utama`, set by the server) and the other workbooks of the same kind ("versi lain"). No DOM here; the
 * tests run in node.
 */

/** One row of the list: the main workbook of a tool kind, plus its other versions (newest first). */
export interface IBarisJenis {
    /** The tool kind, as the server sends it (`micrometer`, `anak_timbangan`). */
    jenis: string;
    utama: IWorkbookRingkas;
    lain: IWorkbookRingkas[];
}

/** "anak_timbangan" to "Anak timbangan". */
export function labelJenis(jenis: string): string {
    const teks = jenis.replace(/[_-]+/g, ' ').trim();
    return teks === '' ? jenis : teks.charAt(0).toUpperCase() + teks.slice(1);
}

/** Newest first: the later import, then the larger id. The server decides what is `utama`; this order only sorts the rest. */
function urutTerbaru(a: IWorkbookRingkas, b: IWorkbookRingkas): number {
    const waktuA = a.diimpor_pada === null ? 0 : Date.parse(a.diimpor_pada) || 0;
    const waktuB = b.diimpor_pada === null ? 0 : Date.parse(b.diimpor_pada) || 0;
    return waktuB - waktuA || b.id - a.id;
}

/**
 * One row per tool kind, sorted by kind. The main workbook is the one the server marked `utama`; when
 * none is marked (an older server) the newest one stands in, so a kind never shows two rows.
 */
export function barisPerJenis(daftar: IWorkbookRingkas[]): IBarisJenis[] {
    const peta = new Map<string, IWorkbookRingkas[]>();
    for (const workbook of daftar) {
        peta.set(workbook.grup, [...(peta.get(workbook.grup) ?? []), workbook]);
    }
    const hasil: IBarisJenis[] = [];
    for (const [jenis, anggota] of peta) {
        const urut = [...anggota].sort(urutTerbaru);
        const utama = urut.find((w) => w.utama) ?? urut[0];
        hasil.push({ jenis, utama, lain: urut.filter((w) => w !== utama) });
    }
    return hasil.sort((a, b) => a.jenis.toLowerCase().localeCompare(b.jenis.toLowerCase()));
}

/** Numbers of the Beranda card, from the list of active masters. */
export interface IRingkasanBeranda {
    jumlah: number;
    /** Tool kinds (one main workbook each). */
    jenis: number;
    /** Workbooks that are not the main one of their kind. */
    versiLain: number;
    /** Count per source (`xlsm`, `csv`, ...), in the order first seen. */
    perSumber: Array<{ sumber: string; jumlah: number }>;
}

export function ringkasanBeranda(daftar: IWorkbookRingkas[]): IRingkasanBeranda {
    const perSumber = new Map<string, number>();
    for (const workbook of daftar) {
        perSumber.set(workbook.sumber, (perSumber.get(workbook.sumber) ?? 0) + 1);
    }
    const jenis = new Set(daftar.map((w) => w.grup)).size;
    return {
        jumlah: daftar.length,
        jenis,
        versiLain: daftar.length - jenis,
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
    return adalahRiwayat(workbook) ? 'Lama' : 'Aktif';
}

export function labelSumber(workbook: IWorkbookRingkas): string {
    return workbook.sumber === 'csv' ? 'CSV' : workbook.sumber === 'xlsm' ? 'Excel asli' : workbook.sumber.toUpperCase();
}

/** "Impor ke-3": the order of import in this kind of workbook, not a "latest version" marker. Null when the server sent no number. */
export function labelImpor(workbook: IWorkbookRingkas): string | null {
    return workbook.versi === null ? null : `Impor ke-${workbook.versi}`;
}
