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

import { button, el } from './dom';

/** The build writes `versi.json` next to `index.html` and bakes the same value into the app. */
export const BERKAS_VERSI = '/versi.json';
export const JEDA_CEK_VERSI_MS = 5 * 60 * 1000;
/** Value of `__SIDIK_VERSI__` outside a production build. A page with it never asks for an update. */
export const VERSI_PENGEMBANGAN = 'dev';
export const TEKS_VERSI_BARU = 'Versi baru tersedia';
export const TEKS_MUAT_ULANG = 'Muat ulang';

export type PutusanPembaruan = 'abaikan' | 'tampilkan-bar' | 'muat-ulang';

/** True when the server reports a version that is not the one this page was built with. */
export function versiBerbeda(terpasang: string, terbaru: unknown): boolean {
    if (terpasang === VERSI_PENGEMBANGAN || typeof terbaru !== 'string') {
        return false;
    }
    const bersih = terbaru.trim();
    return bersih !== '' && bersih !== terpasang;
}

/** Same version: nothing. New version: reload at once when nothing is pending, otherwise ask. Edits are never dropped. */
export function putusanPembaruan(berbeda: boolean, adaPerubahan: boolean): PutusanPembaruan {
    if (!berbeda) {
        return 'abaikan';
    }
    return adaPerubahan ? 'tampilkan-bar' : 'muat-ulang';
}

/** `{"versi": "..."}` to the value, or undefined when the body is not that. */
export function bacaVersi(isi: unknown): string | undefined {
    if (typeof isi !== 'object' || isi === null) {
        return undefined;
    }
    const nilai: unknown = (isi as { versi?: unknown }).versi;
    return typeof nilai === 'string' && nilai.trim() !== '' ? nilai.trim() : undefined;
}

type Penjaga = () => boolean;
let penjaga: Penjaga | undefined;

/** The workspace says whether it holds an edit that has not been saved. Returns the way to withdraw. */
export function daftarkanPenjagaPerubahan(fn: Penjaga): () => void {
    penjaga = fn;
    return () => {
        if (penjaga === fn) {
            penjaga = undefined;
        }
    };
}

function sedangMengetik(): boolean {
    const aktif = document.activeElement;
    return aktif instanceof HTMLInputElement || aktif instanceof HTMLTextAreaElement
        || (aktif instanceof HTMLElement && aktif.isContentEditable);
}

/** Any doubt counts as pending. */
export function adaPerubahanTertunda(): boolean {
    if (sedangMengetik()) {
        return true;
    }
    try {
        return penjaga?.() ?? false;
    } catch {
        return true;
    }
}

export interface IPemantauVersi {
    dispose: () => void;
}

export interface IOpsiPemantau {
    terpasang: string;
    jeda?: number;
    ambil?: (url: string) => Promise<unknown>;
    muatUlang?: () => void;
    /** Whether an edit is waiting to be saved. Default: the workspace guard and the focused field. */
    adaPerubahan?: () => boolean;
    /** Shows the bar. Returns the way to remove it. Default: a small bar on the page. */
    tampilkan?: (muatUlang: () => void) => () => void;
}

async function ambilJson(url: string): Promise<unknown> {
    const respons = await fetch(url, { cache: 'no-store' });
    return respons.ok ? await respons.json() : undefined;
}

function tampilkanBarDiHalaman(muatUlang: () => void): () => void {
    const tombol = button(TEKS_MUAT_ULANG, 'sidik-tombol-versi');
    tombol.addEventListener('click', muatUlang);
    const bar = el('div', 'sidik-bar-versi');
    bar.setAttribute('role', 'status');
    bar.append(el('span', undefined, TEKS_VERSI_BARU), tombol);
    document.body.append(bar);
    return () => bar.remove();
}

/** Checks `versi.json` every 5 minutes and when the window gets focus. */
export function mulaiPantauVersi(opsi: IOpsiPemantau): IPemantauVersi {
    const { terpasang } = opsi;
    if (terpasang === VERSI_PENGEMBANGAN) {
        return { dispose: () => undefined };
    }
    const ambil = opsi.ambil ?? ambilJson;
    const muatUlang = opsi.muatUlang ?? (() => location.reload());
    const adaPerubahan = opsi.adaPerubahan ?? adaPerubahanTertunda;
    const tampilkan = opsi.tampilkan ?? tampilkanBarDiHalaman;
    let lepasBar: (() => void) | undefined;
    let berhenti = false;
    let sibuk = false;

    async function cek(): Promise<void> {
        if (berhenti || sibuk) {
            return;
        }
        sibuk = true;
        try {
            const isi = await ambil(`${BERKAS_VERSI}?t=${Date.now()}`);
            const putusan = putusanPembaruan(versiBerbeda(terpasang, bacaVersi(isi)), adaPerubahan());
            if (putusan === 'muat-ulang') {
                muatUlang();
            } else if (putusan === 'tampilkan-bar' && lepasBar === undefined) {
                lepasBar = tampilkan(muatUlang);
            }
        } catch {
            // Offline or a bad reply: try again at the next turn.
        } finally {
            sibuk = false;
        }
    }

    const pewaktu = setInterval(() => void cek(), opsi.jeda ?? JEDA_CEK_VERSI_MS);
    const saatFokus = (): void => void cek();
    window.addEventListener('focus', saatFokus);

    return {
        dispose() {
            berhenti = true;
            clearInterval(pewaktu);
            window.removeEventListener('focus', saatFokus);
            lepasBar?.();
            lepasBar = undefined;
        },
    };
}
