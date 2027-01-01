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

import type { IWorkbookData } from '@univerjs/core';
import { button } from '../dom';
import { bangunXlsx, namaBerkasAman, TIPE_XLSM, TIPE_XLSX } from '../ekspor-xlsx';
import { pesanGalat } from '../server-controller';

export const LABEL_UNDUH = 'Unduh .xlsx';
export { TIPE_XLSX };

/** The DOM part of the export: hands the bytes to the browser as a download. The file name is cleaned first. */
export function simpanBerkas(bytes: Uint8Array, nama: string, tipe: string = TIPE_XLSX): void {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipe }));
    const a = document.createElement('a');
    a.href = url;
    a.download = namaBerkasAman(nama, 'workbook', tipe === TIPE_XLSM ? 'xlsm' : 'xlsx');
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface IUnduhOpsi {
    /** The workbook as it is now, or undefined when none is open. */
    ambil: () => IWorkbookData | undefined;
    nama: () => string;
    /** Reports the result to the status line of the screen. */
    lapor: (teks: string) => void;
    className?: string;
}

/** A "Unduh .xlsx" button. It reads the open workbook only when pressed, so it always gives what the sheet shows now. */
export function buatTombolUnduh(opsi: IUnduhOpsi): HTMLButtonElement {
    const tombol = button(LABEL_UNDUH, opsi.className ?? 'sidik-tombol-garis sidik-kecil-tombol');
    tombol.addEventListener('click', () => {
        const data = opsi.ambil();
        if (data === undefined) {
            opsi.lapor('Tidak ada lembar yang bisa di-download.');
            return;
        }
        tombol.disabled = true;
        bangunXlsx(data)
            .then((bytes) => {
                simpanBerkas(bytes, opsi.nama());
                opsi.lapor(`${namaBerkasAman(opsi.nama())} downloaded.`);
            })
            .catch((error: unknown) => {
                opsi.lapor(`Unduh gagal: ${pesanGalat(error)}`);
            })
            .finally(() => {
                tombol.disabled = false;
            });
    });
    return tombol;
}
