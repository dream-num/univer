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

import { DARK_MODE_SURFACE_RGB } from '@univerjs/engine-render';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Tes ini membaca studio.css langsung. Menjaga dua hal: permukaan sheet gelap di engine sama dengan
// --permukaan mode gelap, dan pasangan warna status/teks yang disentuh tetap terbaca (kontras WCAG AA).
const css = readFileSync(new URL('../sidik/studio.css', import.meta.url), 'utf8');

function token(selector: string): Record<string, string> {
    const mulai = css.indexOf(`${selector} {`);
    if (mulai < 0) throw new Error(`selector tidak ditemukan: ${selector}`);
    const akhir = css.indexOf('}', mulai);
    const hasil: Record<string, string> = {};
    for (const m of css.slice(mulai, akhir).matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
        hasil[m[1]] = m[2].trim().toLowerCase();
    }
    return hasil;
}

function luminansi(hex: string): number {
    const h = hex.replace('#', '');
    const penuh = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const [r, g, b] = [0, 2, 4]
        .map((i) => Number.parseInt(penuh.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function kontras(a: string, b: string): number {
    const [terang, gelap] = [luminansi(a), luminansi(b)].sort((x, y) => y - x);
    return (terang + 0.05) / (gelap + 0.05);
}

const PASANGAN: Array<[string, string]> = [
    ['teks', 'latar'],
    ['teks', 'permukaan'],
    ['teks2', 'permukaan'],
    ['di-atas-primer', 'primer'],
    ['di-atas-aksen', 'aksen'],
    ['di-atas-gagal', 'gagal'],
];

describe('studio.css token mode gelap', () => {
    const gelap = token(".sidik-app[data-tema='gelap']");
    const terang = token('.sidik-app');

    it('permukaan sheet gelap di engine sama dengan --permukaan mode gelap', () => {
        const hexEngine = `#${DARK_MODE_SURFACE_RGB.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
        expect(gelap.permukaan).toBe(hexEngine);
    });

    for (const [depan, belakang] of PASANGAN) {
        it(`kontras ${depan} di atas ${belakang} minimal 4.5 (mode gelap)`, () => {
            expect(kontras(gelap[depan], gelap[belakang])).toBeGreaterThanOrEqual(4.5);
        });
        it(`kontras ${depan} di atas ${belakang} minimal 4.5 (mode terang)`, () => {
            expect(kontras(terang[depan], terang[belakang])).toBeGreaterThanOrEqual(4.5);
        });
    }

    it('token baru punya nilai di kedua mode', () => {
        for (const nama of ['di-atas-aksen', 'di-atas-gagal', 'sorot-ubah', 'sorot-ubah-garis', 'garis-isian']) {
            expect(terang[nama], nama).toBeTruthy();
            expect(gelap[nama], nama).toBeTruthy();
        }
    });
});
