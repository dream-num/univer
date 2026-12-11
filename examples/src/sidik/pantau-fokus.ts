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

/** Minimum gap between two refetches caused by focus (debounce), so tab flicker does not spam the server. */
export const JEDA_MIN_FOKUS_MS = 5_000;
/** Poll period of the data-heavy screens. */
export const JEDA_POLL_MS = 45_000;

export interface IOpsiPantauFokus {
    /** Refetches the current screen's data. The screen should join a running load (single flight). */
    segarkan: () => void;
    /** Whether the current screen may be refetched on focus (read-mostly screens only). Default: always. */
    bolehSegarkan?: () => boolean;
    /** Whether the current screen is polled (data-heavy screens). Default: never. */
    bolehPoll?: () => boolean;
    jedaMinMs?: number;
    jedaPollMs?: number;
    /** For tests. */
    sekarang?: () => number;
    target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
    dokumen?: Pick<Document, 'addEventListener' | 'removeEventListener'> & { readonly visibilityState: DocumentVisibilityState };
}

export interface IPantauFokus {
    dispose: () => void;
}

/** Refetches when the tab/window regains focus (focus, visibilitychange to visible) and polls while the tab is visible. */
export function mulaiPantauFokus(opsi: IOpsiPantauFokus): IPantauFokus {
    const sekarang = opsi.sekarang ?? Date.now;
    const target = opsi.target ?? window;
    const dokumen = opsi.dokumen ?? document;
    const jedaMin = opsi.jedaMinMs ?? JEDA_MIN_FOKUS_MS;
    let terakhir = Number.NEGATIVE_INFINITY;

    const picu = (): void => {
        if (dokumen.visibilityState !== 'visible' || opsi.bolehSegarkan?.() === false) {
            return;
        }
        const t = sekarang();
        if (t - terakhir < jedaMin) {
            return;
        }
        terakhir = t;
        opsi.segarkan();
    };
    const saatFokus = (): void => picu();
    const saatTampak = (): void => {
        if (dokumen.visibilityState === 'visible') {
            picu();
        }
    };
    const saatPoll = (): void => {
        if (opsi.bolehPoll?.() === true) {
            picu();
        }
    };

    target.addEventListener('focus', saatFokus);
    dokumen.addEventListener('visibilitychange', saatTampak);
    const pewaktu = setInterval(saatPoll, opsi.jedaPollMs ?? JEDA_POLL_MS);

    return {
        dispose() {
            clearInterval(pewaktu);
            target.removeEventListener('focus', saatFokus);
            dokumen.removeEventListener('visibilitychange', saatTampak);
        },
    };
}
