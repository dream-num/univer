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

import { PESAN_SERVER_MENYALA } from './api/client';
import { el } from './dom';

/** A small status bar on the page while the free host wakes up. Standalone, like the "new version" bar. */
export function aturBarMenyalakan(aktif: boolean): void {
    const ada = document.querySelector('.sidik-bar-menyala');
    if (!aktif) {
        ada?.remove();
        return;
    }
    if (ada !== null) {
        return;
    }
    const bar = el('div', 'sidik-bar-versi sidik-bar-menyala');
    bar.setAttribute('role', 'status');
    bar.append(el('span', undefined, PESAN_SERVER_MENYALA));
    document.body.append(bar);
}
