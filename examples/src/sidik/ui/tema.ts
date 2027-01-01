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

export type ModeTema = 'terang' | 'gelap';

const KUNCI_TEMA = 'sidik.studio.tema';

/**
 * The light or dark choice of this browser. Only a per-viewer convenience: when the storage is blocked
 * or empty the Studio opens light, and nothing else depends on it.
 */
export function bacaTema(): ModeTema {
    try {
        return localStorage.getItem(KUNCI_TEMA) === 'gelap' ? 'gelap' : 'terang';
    } catch {
        return 'terang';
    }
}

export function simpanTema(mode: ModeTema): void {
    try {
        localStorage.setItem(KUNCI_TEMA, mode);
    } catch {
        // Blocked storage only means the choice is not remembered.
    }
}

/** Puts the mode on the Studio root and on `<html>`, where Univer's own dark styles listen. */
export function terapkanTema(root: HTMLElement, mode: ModeTema): void {
    root.dataset.tema = mode;
    document.documentElement.classList.toggle('univer-dark', mode === 'gelap');
}
