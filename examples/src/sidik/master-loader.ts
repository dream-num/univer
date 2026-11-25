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
import type { SelPerLembar } from './adapter';
import type { IStudioClient } from './api/client';
import type { ISelKanonik } from './api/tipe';
import { masterKeHasil } from './adapter';
import { ApiError } from './api/galat';

/** Rows asked per request. The server clips a longer range to this limit (`MAKS_BARIS_HALAMAN`). */
export const BARIS_PER_PERMINTAAN = 500;

/**
 * Read one master from the server, every page of every sheet, and return it in the same shape as a
 * local import. The server holds the official values; this only moves them. A sheet the server
 * excluded (old format) has no cells and is not requested.
 */
export async function muatMaster(client: IStudioClient, id: number): Promise<ImporBerhasil> {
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

    return masterKeHasil(detail, sel as SelPerLembar);
}
