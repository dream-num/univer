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

import type { IDialogIsian, IHasilKirimDialog, IOpsiDialogIsian } from './dialog-isian';
import type { IDialogKonfirmasi, IOpsiKonfirmasi } from './dialog-konfirmasi';
import { jelaskanGalatAkun } from '../akun-logika';
import { bukaDialogIsian } from './dialog-isian';
import { tanyaKonfirmasi } from './dialog-konfirmasi';

/** Keeps the dialogs a screen opened, so a screen that is torn down while one is open closes it. */
export interface IPenampungDialog {
    tanya: (induk: HTMLElement, opsi: IOpsiKonfirmasi) => Promise<boolean>;
    isian: (induk: HTMLElement, opsi: IOpsiDialogIsian) => Promise<boolean>;
    batalkanSemua: () => void;
}

export function createPenampungDialog(): IPenampungDialog {
    const terbuka = new Set<IDialogKonfirmasi | IDialogIsian>();
    return {
        async tanya(induk, opsi) {
            const { dialog, jawaban } = tanyaKonfirmasi(induk, opsi);
            terbuka.add(dialog);
            const ya = await jawaban;
            terbuka.delete(dialog);
            return ya;
        },
        async isian(induk, opsi) {
            const { dialog, selesai } = bukaDialogIsian(induk, opsi);
            terbuka.add(dialog);
            const ok = await selesai;
            terbuka.delete(dialog);
            return ok;
        },
        batalkanSemua() {
            for (const dialog of [...terbuka]) {
                dialog.batalkan();
            }
            terbuka.clear();
        },
    };
}

/**
 * Runs the call of a dialog and turns its error into what the dialog shows: the field sentences of a 422 under their
 * fields, anything else as one sentence. A 401 or a 426 closes the dialog (the shell takes over). The request values
 * (a password) are never part of the sentence.
 */
export async function cobaKirim(
    kerja: () => Promise<void>,
    tanganiKedaluwarsa: (error: unknown) => boolean,
    namaField: readonly string[]
): Promise<IHasilKirimDialog | undefined> {
    try {
        await kerja();
        return undefined;
    } catch (error) {
        if (tanganiKedaluwarsa(error)) {
            return undefined;
        }
        const jelas = jelaskanGalatAkun(error);
        const galat: Record<string, string> = {};
        let semuaDikenal = Object.keys(jelas.perField).length > 0;
        for (const [field, daftar] of Object.entries(jelas.perField)) {
            if (namaField.includes(field) && daftar.length > 0) {
                galat[field] = daftar.join(' ');
            } else {
                semuaDikenal = false;
            }
        }
        return semuaDikenal ? { galat } : { galat, pesan: jelas.pesan };
    }
}
