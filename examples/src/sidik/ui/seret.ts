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

export const TIPE_BERKAS_EXCEL = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ISeretOpsi {
    /** Files that were dropped on the target. */
    onBerkas: (berkas: File[]) => void;
    /** True while a file is dragged over the target, false when it leaves or drops. */
    onAktif?: (aktif: boolean) => void;
}

function adaBerkas(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

/** Lets files be dropped on one element. Returns the function that removes the listeners again. */
export function pasangSeret(target: HTMLElement, opsi: ISeretOpsi): () => void {
    let kedalaman = 0;
    const aktifkan = (aktif: boolean): void => opsi.onAktif?.(aktif);

    const masuk = (event: DragEvent): void => {
        if (!adaBerkas(event)) {
            return;
        }
        event.preventDefault();
        kedalaman += 1;
        aktifkan(true);
    };
    const atas = (event: DragEvent): void => {
        if (!adaBerkas(event)) {
            return;
        }
        // Without preventDefault on dragover the browser would open the file instead of dropping it.
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'copy';
        }
    };
    const keluar = (event: DragEvent): void => {
        if (!adaBerkas(event)) {
            return;
        }
        kedalaman = Math.max(0, kedalaman - 1);
        if (kedalaman === 0) {
            aktifkan(false);
        }
    };
    const lepas = (event: DragEvent): void => {
        if (!adaBerkas(event)) {
            return;
        }
        event.preventDefault();
        kedalaman = 0;
        aktifkan(false);
        const berkas = Array.from(event.dataTransfer?.files ?? []);
        if (berkas.length > 0) {
            opsi.onBerkas(berkas);
        }
    };

    target.addEventListener('dragenter', masuk);
    target.addEventListener('dragover', atas);
    target.addEventListener('dragleave', keluar);
    target.addEventListener('drop', lepas);
    return () => {
        target.removeEventListener('dragenter', masuk);
        target.removeEventListener('dragover', atas);
        target.removeEventListener('dragleave', keluar);
        target.removeEventListener('drop', lepas);
    };
}

/** A hidden file input that calls `onBerkas` with the chosen files. `buka()` shows the system picker. */
export function buatPemilihBerkas(onBerkas: (berkas: File[]) => void): { input: HTMLInputElement; buka: () => void } {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = TIPE_BERKAS_EXCEL;
    input.hidden = true;
    input.setAttribute('aria-label', 'Pilih berkas Excel');
    input.addEventListener('change', () => {
        const berkas = Array.from(input.files ?? []);
        // Allow picking the same file again later.
        input.value = '';
        if (berkas.length > 0) {
            onBerkas(berkas);
        }
    });
    return { input, buka: () => input.click() };
}
