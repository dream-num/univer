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

export interface WarnaMentah {
    argb?: string;
    theme?: number;
    tint?: number;
    indexed?: number;
}

/** 12 warna tema dalam URUTAN INDEKS EXCEL (0 lt1, 1 dk1, 2 lt2, 3 dk2, 4-9 accent1-6, 10 hlink, 11 folHlink). */
export type PaletTema = string[];

/** Tema "Office" 2013-2022. Dipakai bila berkas tidak membawa xl/theme/theme1.xml. */
export const TEMA_BAWAAN: PaletTema = [
    '#FFFFFF',
    '#000000',
    '#E7E6E6',
    '#44546A',
    '#4472C4',
    '#ED7D31',
    '#A5A5A5',
    '#FFC000',
    '#5B9BD5',
    '#70AD47',
    '#0563C1',
    '#954F72',
];

/** Urutan tag di XML tema (dk1, lt1, dk2, lt2, ...) dipetakan ke indeks Excel (lt1, dk1, lt2, dk2, ...). */
const TAG_TEMA = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];

export function bacaPaletTema(xml: string | null | undefined): PaletTema {
    if (!xml) return TEMA_BAWAAN;
    return TAG_TEMA.map((tag, i) => {
        const m = new RegExp(`<a:${tag}>\\s*<a:(?:srgbClr val="([0-9A-Fa-f]{6})"|sysClr[^>]*lastClr="([0-9A-Fa-f]{6})")`).exec(xml);
        const hex = m?.[1] ?? m?.[2];
        return hex ? `#${hex.toUpperCase()}` : TEMA_BAWAAN[i];
    });
}

/** Palet indexed bawaan ECMA-376 (0-63). Palet kustom di styles.xml tidak dibaca ExcelJS. */
const INDEXED = [
    '000000',
    'FFFFFF',
    'FF0000',
    '00FF00',
    '0000FF',
    'FFFF00',
    'FF00FF',
    '00FFFF',
    '000000',
    'FFFFFF',
    'FF0000',
    '00FF00',
    '0000FF',
    'FFFF00',
    'FF00FF',
    '00FFFF',
    '800000',
    '008000',
    '000080',
    '808000',
    '800080',
    '008080',
    'C0C0C0',
    '808080',
    '9999FF',
    '993366',
    'FFFFCC',
    'CCFFFF',
    '660066',
    'FF8080',
    '0066CC',
    'CCCCFF',
    '000080',
    'FF00FF',
    'FFFF00',
    '00FFFF',
    '800080',
    '800000',
    '008080',
    '0000FF',
    '00CCFF',
    'CCFFFF',
    'CCFFCC',
    'FFFF99',
    '99CCFF',
    'FF99CC',
    'CC99FF',
    'FFCC99',
    '3366FF',
    '33CCCC',
    '99CC00',
    'FFCC00',
    'FF9900',
    'FF6600',
    '666699',
    '969696',
    '003366',
    '339966',
    '003300',
    '333300',
    '993300',
    '993366',
    '333399',
    '333333',
];

type Rgb = [number, number, number];

const hexKeRgb = (hex: string): Rgb => [Number.parseInt(hex.slice(1, 3), 16), Number.parseInt(hex.slice(3, 5), 16), Number.parseInt(hex.slice(5, 7), 16)];
const rgbKeHex = ([r, g, b]: Rgb): string =>
    `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

function rgbKeHls([r8, g8, b8]: Rgb): [number, number, number] {
    const r = r8 / 255;
    const g = g8 / 255;
    const b = b8 / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, l, 0];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h: number;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, l, s];
}

function hlsKeRgb([h, l, s]: [number, number, number]): Rgb {
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t0: number) => {
        let t = t0;
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/** Tint Excel: tint < 0 menggelapkan (L * (1 + tint)); tint > 0 mencerahkan (L * (1 - tint) + tint), dalam ruang HLS. */
export function terapkanTint(hex: string, tint: number): string {
    if (!tint) return hex;
    const [h, l, s] = rgbKeHls(hexKeRgb(hex));
    const l2 = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
    return rgbKeHex(hlsKeRgb([h, Math.max(0, Math.min(1, l2)), s]));
}

export function selesaikanWarna(w: WarnaMentah | null | undefined, tema: PaletTema): string | undefined {
    if (!w) return undefined;
    if (typeof w.argb === 'string' && /^[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/.test(w.argb)) {
        return `#${w.argb.slice(-6).toUpperCase()}`;
    }
    if (typeof w.theme === 'number' && tema[w.theme]) return terapkanTint(tema[w.theme], w.tint ?? 0);
    if (typeof w.indexed === 'number' && INDEXED[w.indexed]) return `#${INDEXED[w.indexed]}`;
    return undefined;
}
