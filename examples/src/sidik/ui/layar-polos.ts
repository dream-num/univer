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

import { el } from '../dom';

export const JUDUL_KLIEN_LAMA = 'Versi Studio ini terlalu lama untuk server.';
export const TEKS_KLIEN_LAMA = 'Pasang versi terbaru Sidik Studio, lalu buka lagi.';
export const TEKS_MEMERIKSA = 'Memeriksa server…';

/** "Studio 0.1.0 · server sidik-calibration-api.onrender.com". Only the host, never the full address. */
export function barisVersiKlien(versi: string, host: string): string {
    return host === '' ? `Studio ${versi}` : `Studio ${versi} · server ${host}`;
}

/** The screen while the saved session is checked. */
export function buatLayarMemeriksa(): HTMLElement {
    const akar = el('div', 'sidik-tengah');
    const putar = el('span', 'sidik-putar sidik-putar-besar');
    putar.setAttribute('role', 'status');
    putar.setAttribute('aria-label', TEKS_MEMERIKSA);
    akar.append(putar, el('p', undefined, TEKS_MEMERIKSA));
    return akar;
}

/** The screen when the server refuses this Studio version (HTTP 426). */
export function buatLayarKlienLama(versi: string, host: string): HTMLElement {
    const akar = el('div', 'sidik-tengah');
    akar.append(
        el('h1', undefined, JUDUL_KLIEN_LAMA),
        el('p', undefined, TEKS_KLIEN_LAMA),
        el('p', 'sidik-kecil sidik-redup sidik-mono', barisVersiKlien(versi, host))
    );
    return akar;
}
