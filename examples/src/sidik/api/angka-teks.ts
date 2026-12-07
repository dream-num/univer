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

/**
 * A JSON reader that keeps every number as the TEXT the server wrote. `JSON.parse` turns `20.0` into `20` and rounds a
 * long literal; reference data (`isi` of a Data Acuan version) distinguishes `200` from `200.0` and must never lose a
 * digit on its way to the screen. Objects become `Map`s (insertion order kept, no prototype keys).
 */

export class AngkaTeks {
    constructor(readonly teks: string) {}
}

export type NodeJson = null | boolean | string | AngkaTeks | NodeJson[] | Map<string, NodeJson>;

const POLA_ANGKA = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const SPASI = new Set([' ', '\t', '\n', '\r']);

/** Reads JSON text. Throws `SyntaxError` on anything that is not valid JSON. */
export function parseJsonAngkaTeks(teks: string): NodeJson {
    let i = 0;

    function galat(pesan: string): never {
        throw new SyntaxError(`${pesan} (posisi ${i})`);
    }

    function lewatiSpasi(): void {
        while (i < teks.length && SPASI.has(teks[i])) {
            i += 1;
        }
    }

    function bacaString(): string {
        const awal = i;
        i += 1;
        while (i < teks.length && teks[i] !== '"') {
            i += teks[i] === '\\' ? 2 : 1;
        }
        if (i >= teks.length) {
            galat('String tidak ditutup');
        }
        i += 1;
        // The literal is valid JSON text on its own, so the platform decodes the escapes.
        return JSON.parse(teks.slice(awal, i)) as string;
    }

    function bacaNilai(): NodeJson {
        lewatiSpasi();
        const c = teks[i];
        if (c === '{') {
            i += 1;
            const peta = new Map<string, NodeJson>();
            lewatiSpasi();
            if (teks[i] === '}') {
                i += 1;
                return peta;
            }
            for (;;) {
                lewatiSpasi();
                if (teks[i] !== '"') {
                    galat('Kunci objek harus string');
                }
                const kunci = bacaString();
                lewatiSpasi();
                if (teks[i] !== ':') {
                    galat('Titik dua diharapkan');
                }
                i += 1;
                peta.set(kunci, bacaNilai());
                lewatiSpasi();
                if (teks[i] === ',') {
                    i += 1;
                } else if (teks[i] === '}') {
                    i += 1;
                    return peta;
                } else {
                    galat('Koma atau } diharapkan');
                }
            }
        }
        if (c === '[') {
            i += 1;
            const daftar: NodeJson[] = [];
            lewatiSpasi();
            if (teks[i] === ']') {
                i += 1;
                return daftar;
            }
            for (;;) {
                daftar.push(bacaNilai());
                lewatiSpasi();
                if (teks[i] === ',') {
                    i += 1;
                } else if (teks[i] === ']') {
                    i += 1;
                    return daftar;
                } else {
                    galat('Koma atau ] diharapkan');
                }
            }
        }
        if (c === '"') {
            return bacaString();
        }
        for (const [kata, nilai] of [['true', true], ['false', false], ['null', null]] as const) {
            if (teks.startsWith(kata, i)) {
                i += kata.length;
                return nilai;
            }
        }
        POLA_ANGKA.lastIndex = i;
        const cocok = POLA_ANGKA.exec(teks);
        if (cocok === null) {
            return galat('Nilai JSON tidak dikenal');
        }
        i += cocok[0].length;
        return new AngkaTeks(cocok[0]);
    }

    const hasil = bacaNilai();
    lewatiSpasi();
    if (i < teks.length) {
        galat('Sisa teks setelah JSON');
    }
    return hasil;
}

/** A plain JS value (numbers as `number`) for the parts of an answer that are not reference data. */
export function kePolos(node: NodeJson): unknown {
    if (node instanceof AngkaTeks) {
        return Number(node.teks);
    }
    if (node instanceof Map) {
        return Object.fromEntries([...node].map(([k, v]) => [k, kePolos(v)]));
    }
    if (Array.isArray(node)) {
        return node.map(kePolos);
    }
    return node;
}

/** Back to JSON text, numbers exactly as read. For showing a list or an object in a cell. */
export function keTeksJson(node: NodeJson): string {
    if (node instanceof AngkaTeks) {
        return node.teks;
    }
    if (node instanceof Map) {
        return `{${[...node].map(([k, v]) => `${JSON.stringify(k)}:${keTeksJson(v)}`).join(',')}}`;
    }
    if (Array.isArray(node)) {
        return `[${node.map(keTeksJson).join(',')}]`;
    }
    return JSON.stringify(node);
}

/** The value of one cell of a reference version. */
export type NilaiSel =
    | { jenis: 'angka'; teks: string }
    | { jenis: 'teks'; teks: string }
    | { jenis: 'bool'; nilai: boolean }
    | { jenis: 'kosong' }
    /** A list or an object: shown, never edited here. `teks` is its JSON. */
    | { jenis: 'struktur'; teks: string };

export function keNilaiSel(node: NodeJson | undefined): NilaiSel {
    if (node === undefined || node === null) {
        return { jenis: 'kosong' };
    }
    if (node instanceof AngkaTeks) {
        return { jenis: 'angka', teks: node.teks };
    }
    if (typeof node === 'string') {
        return { jenis: 'teks', teks: node };
    }
    if (typeof node === 'boolean') {
        return { jenis: 'bool', nilai: node };
    }
    return { jenis: 'struktur', teks: keTeksJson(node) };
}
