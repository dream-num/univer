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
import ikonUrl from '../ikon-studio.png';
import { NAMA_STUDIO } from '../nama';

export const SLOGAN_STUDIO = 'Pusat kendali data & olah data';

/**
 * The Studio mark: the launcher icon and, beside it, the name and the slogan. It sits on the dark side
 * colour (sidebar, drawer, brand panel of the sign in screen), so its text uses the side text colours.
 */
export function buatMerek(ukuranIkon: number, denganNama = true): HTMLElement {
    const baris = el('div', 'sidik-merek-baris');
    const gambar = el('img');
    gambar.src = ikonUrl;
    gambar.width = ukuranIkon;
    gambar.height = ukuranIkon;
    gambar.alt = denganNama ? '' : NAMA_STUDIO;
    gambar.style.borderRadius = `${Math.round(ukuranIkon / 4)}px`;
    baris.append(gambar);

    if (denganNama) {
        const teks = el('div', 'sidik-merek-teks');
        teks.append(el('div', 'sidik-merek-nama', NAMA_STUDIO), el('div', 'sidik-merek-slogan', SLOGAN_STUDIO));
        baris.append(teks);
    }
    return baris;
}
