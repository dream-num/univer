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

import type { ImporBerhasil } from '@sidik/xlsx-import';
import { deteksiBerkas, imporBytes } from '@sidik/xlsx-import';
import type { SelPerLembar } from './adapter';
import type { IStudioClient } from './api/client';
import type { ISelKanonik, IWorkbookDetail } from './api/tipe';
import { masterKeHasil } from './adapter';
import { ApiError } from './api/galat';

/** Rows asked per request. The server clips a longer range to this limit (`MAKS_BARIS_HALAMAN`). */
export const BARIS_PER_PERMINTAAN = 500;

/** A master read from the server: the workbook in the local import shape, and the detail the server sent with it. */
export interface IMasterTermuat {
    hasil: ImporBerhasil;
    detail: IWorkbookDetail;
}

/**
 * Read one master from the server, every page of every sheet, and return it in the same shape as a
 * local import. The server holds the official values; this only moves them. A sheet the server
 * excluded (old format) has no cells and is not requested.
 */
export async function muatMaster(client: IStudioClient, id: number): Promise<ImporBerhasil> {
    return (await muatMasterLengkap(client, id)).hasil;
}

/** Same as `muatMaster`, and also hands back the detail, so the screen can tell an old version from the active master. */
export async function muatMasterLengkap(client: IStudioClient, id: number): Promise<IMasterTermuat> {
    const detail = await client.detailWorkbook(id);
    const sel: Record<number, ISelKanonik[]> = {};

    for (const meta of detail.lembar) {
        const cells: ISelKanonik[] = [];
        sel[meta.id] = cells;
        if (meta.dikecualikan) {
            continue;
        }
        let dari = 1;
        for (;;) {
            const halaman = await client.halamanSel(id, meta.id, dari, dari + BARIS_PER_PERMINTAAN - 1);
            cells.push(...halaman.sel);
            if (halaman.baris_sampai >= halaman.jumlah_baris) {
                break;
            }
            if (halaman.baris_sampai < dari) {
                // The server did not move forward. Stop instead of asking the same page forever.
                throw new ApiError({
                    status: 0,
                    kind: 'kontrak',
                    message: `Jawaban API tidak sesuai kontrak: halaman lembar "${meta.nama}" tidak maju.`,
                });
            }
            dari = halaman.baris_sampai + 1;
        }
    }

    return { hasil: masterKeHasil(detail, sel as SelPerLembar), detail };
}

/** Why an active master opened as a view only. Short sentences for the notice. */
export const CATATAN_TANPA_BERKAS = 'Berkas asli tidak ada; hanya lihat.';
export const CATATAN_BERSANDI = 'Berkas bersandi; hanya lihat.';
export const CATATAN_BERKAS_RUSAK = 'Berkas asli tidak terbaca; hanya lihat.';

/** A master opened for editing (its original file) or, when that cannot be done, as the read-only snapshot. */
export interface IMasterSunting extends IMasterTermuat {
    /** The original file, when the master is open for editing. Undefined for a view only. */
    bytes?: Uint8Array;
    /** Name of the original file (with its extension). */
    namaBerkas?: string;
    /** Short notice when the master fell back to a view only. */
    catatan?: string;
    /** The sandi the user typed for an encrypted original. Memory only: the caller keeps it on the tab and clears it. */
    sandi?: string;
}

/** Result of one try of the sandi dialog: `salah` keeps the dialog open. */
export type HasilCobaSandi = 'ok' | 'salah';

/**
 * Asks the user for the sandi. It calls `coba` with what was typed (as many times as the user retries) and returns when the
 * dialog is closed: after an `ok`, or when the user chose to look only.
 */
export type PenyediaSandi = (coba: (sandi: string) => Promise<HasilCobaSandi>) => Promise<void>;

/**
 * Opens a master. An ACTIVE master tries its original file first (`GET .../berkas`) and reads it with the same importer
 * as a local file, so it can be edited and saved again without losing anything the file holds (names, validation,
 * macros). When that is not possible (no original file, password protected, network failure, unreadable file) it falls
 * back to the snapshot from the API, read only, with a short notice. An old version is always the snapshot.
 */
export async function muatMasterSunting(
    client: IStudioClient,
    id: number,
    riwayat: (d: IWorkbookDetail) => boolean,
    tanyaSandi?: PenyediaSandi
): Promise<IMasterSunting> {
    const detail = await client.detailWorkbook(id);
    if (!riwayat(detail)) {
        let catatan: string;
        try {
            const asli = await client.berkasAsli(id);
            if (asli.perluSandi || deteksiBerkas(asli.bytes) === 'terenkripsi') {
                const terbuka = tanyaSandi === undefined ? undefined : await bukaDenganSandi(client, id, detail, asli.nama ?? namaBawaan(detail), tanyaSandi);
                if (terbuka !== undefined) {
                    return terbuka;
                }
                catatan = CATATAN_BERSANDI;
            } else {
                const nama = asli.nama ?? namaBawaan(detail);
                const hasil = await imporBytes({ nama, bytes: asli.bytes });
                if (hasil.status === 'ok') {
                    return { hasil, detail, bytes: asli.bytes, namaBerkas: nama };
                }
                catatan = CATATAN_BERKAS_RUSAK;
            }
        } catch (error) {
            // A missing original (409/404) or a network failure is not an error of opening: show the snapshot.
            if (error instanceof ApiError && error.kind === 'http' && (error.status === 401 || error.status === 426)) {
                throw error;
            }
            catatan = CATATAN_TANPA_BERKAS;
        }
        const snapshot = await muatMasterLengkap(client, id);
        return { ...snapshot, catatan };
    }
    return muatMasterLengkap(client, id);
}

/** The nama of the original file when the server did not send one. */
function namaBawaan(detail: IWorkbookDetail): string {
    return `${detail.nama}.${detail.sumber === 'xlsm' ? 'xlsm' : 'xlsx'}`;
}

/** Opens an encrypted original through the sandi dialog. Undefined when the user chose "Lihat saja". */
async function bukaDenganSandi(client: IStudioClient, id: number, detail: IWorkbookDetail, nama: string, tanyaSandi: PenyediaSandi): Promise<IMasterSunting | undefined> {
    let hasil: IMasterSunting | undefined;
    await tanyaSandi(async (sandi) => {
        let bytes: Uint8Array;
        try {
            bytes = await client.berkasTerbuka(id, sandi);
        } catch (error) {
            if (error instanceof ApiError && error.kode === 'sandi_workbook_salah') {
                return 'salah';
            }
            throw error;
        }
        const baca = await imporBytes({ nama, bytes });
        if (baca.status !== 'ok') {
            throw new Error(CATATAN_BERKAS_RUSAK);
        }
        hasil = { hasil: baca, detail, bytes, namaBerkas: nama, sandi };
        return 'ok';
    });
    return hasil;
}
