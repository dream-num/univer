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

import type { NodeJson } from './api/angka-teks';
import { AngkaTeks } from './api/angka-teks';

/**
 * Generic editor of the payload of a worksheet (`GET/PUT /studio/sesi/{id}/payload`). Pure, no DOM.
 *
 * The payload tree (numbers kept as the text the server wrote) becomes grouped tables: an array of objects is a table with
 * column headers, an array of numbers is one row, a plain value is a label and a box. Edits are texts by path; applying
 * them gives a new tree whose numbers are exactly what was typed (`50.10` stays `50.10`). The server validates and
 * recalculates; nothing here rounds or decides.
 */

export const MIN_ALASAN_PAYLOAD = 10;

export type Jalur = ReadonlyArray<string | number>;

export type JenisSel = 'angka' | 'teks' | 'bool' | 'kosong';

export interface ISelPayload {
    /** Path in the tree, joined with dots in `kunci`. */
    jalur: Jalur;
    kunci: string;
    jenis: JenisSel;
    /** Text shown in the box (number text exactly as read). */
    teks: string;
}

export interface IBagianPayload {
    judul: string;
    /** Label + box items (plain values of one object). */
    skalar: ISelPayload[];
    /** Table: column headers and rows of cells (`null` = no such cell in this row). */
    kolom: string[];
    baris: Array<Array<ISelPayload | null>>;
}

export function kunciJalur(jalur: Jalur): string {
    return jalur.join('.');
}

function jenisSel(node: NodeJson): JenisSel {
    if (node === null) {
        return 'kosong';
    }
    if (node instanceof AngkaTeks) {
        return 'angka';
    }
    return typeof node === 'boolean' ? 'bool' : 'teks';
}

function teksSel(node: NodeJson): string {
    if (node === null) {
        return '';
    }
    if (node instanceof AngkaTeks) {
        return node.teks;
    }
    return typeof node === 'boolean' ? String(node) : String(node);
}

function sel(jalur: Jalur, node: NodeJson): ISelPayload {
    return { jalur, kunci: kunciJalur(jalur), jenis: jenisSel(node), teks: teksSel(node) };
}

function adalahSkalar(node: NodeJson): boolean {
    return node === null || typeof node !== 'object' || node instanceof AngkaTeks;
}

function adalahObjek(node: NodeJson): node is Map<string, NodeJson> {
    return node instanceof Map;
}

function adalahDaftarSkalar(node: NodeJson): node is NodeJson[] {
    return Array.isArray(node) && node.every(adalahSkalar);
}

function adalahDaftarObjek(node: NodeJson): node is Array<Map<string, NodeJson>> {
    return Array.isArray(node) && node.length > 0 && node.every(adalahObjek);
}

function judulJalur(jalur: Jalur): string {
    return jalur.length === 0 ? 'Umum' : jalur.map((j) => (typeof j === 'number' ? `${j + 1}` : j)).join(' › ');
}

/** The payload tree as sections: plain values, tables, and nested sections in reading order. */
export function bagianPayload(akar: NodeJson): IBagianPayload[] {
    const hasil: IBagianPayload[] = [];

    function objek(peta: Map<string, NodeJson>, jalur: Jalur): void {
        const bagian: IBagianPayload = { judul: judulJalur(jalur), skalar: [], kolom: [], baris: [] };
        hasil.push(bagian);
        const anak: Array<[string, NodeJson]> = [];
        for (const [k, v] of peta) {
            if (adalahSkalar(v)) {
                bagian.skalar.push(sel([...jalur, k], v));
            } else {
                anak.push([k, v]);
            }
        }
        for (const [k, v] of anak) {
            turun([...jalur, k], v);
        }
        if (bagian.skalar.length === 0 && bagian.baris.length === 0) {
            hasil.splice(hasil.indexOf(bagian), 1);
        }
    }

    function turun(jalur: Jalur, node: NodeJson): void {
        if (adalahObjek(node)) {
            objek(node, jalur);
        } else if (adalahDaftarSkalar(node)) {
            if (node.length > 0) {
                hasil.push({
                    judul: judulJalur(jalur),
                    skalar: [],
                    kolom: node.map((_, i) => String(i + 1)),
                    baris: [node.map((n, i) => sel([...jalur, i], n))],
                });
            }
        } else if (adalahDaftarObjek(node)) {
            tabelObjek(jalur, node);
        } else if (Array.isArray(node)) {
            // Mixed list: each item on its own.
            node.forEach((n, i) => turun([...jalur, i], n));
        }
    }

    /** Array of objects: scalar members and lists of numbers become columns; deeper members get their own section. */
    function tabelObjek(jalur: Jalur, daftar: Array<Map<string, NodeJson>>): void {
        const kolom: string[] = [];
        const tambahKolom = (nama: string): void => {
            if (!kolom.includes(nama)) {
                kolom.push(nama);
            }
        };
        for (const baris of daftar) {
            for (const [k, v] of baris) {
                if (adalahSkalar(v)) {
                    tambahKolom(k);
                } else if (adalahDaftarSkalar(v)) {
                    v.forEach((_, i) => tambahKolom(`${k} ${i + 1}`));
                }
            }
        }
        const bagian: IBagianPayload = { judul: judulJalur(jalur), skalar: [], kolom, baris: [] };
        hasil.push(bagian);
        const dalam: Array<[Jalur, NodeJson]> = [];
        daftar.forEach((baris, i) => {
            const sels: Array<ISelPayload | null> = kolom.map(() => null);
            for (const [k, v] of baris) {
                const jalurBaris = [...jalur, i, k];
                if (adalahSkalar(v)) {
                    sels[kolom.indexOf(k)] = sel(jalurBaris, v);
                } else if (adalahDaftarSkalar(v)) {
                    v.forEach((n, j) => {
                        sels[kolom.indexOf(`${k} ${j + 1}`)] = sel([...jalurBaris, j], n);
                    });
                } else {
                    dalam.push([jalurBaris, v]);
                }
            }
            bagian.baris.push(sels);
        });
        for (const [j, v] of dalam) {
            turun(j, v);
        }
    }

    turun([], akar);
    return hasil;
}

/** Value at a path, or `undefined`. */
export function nilaiDi(akar: NodeJson, jalur: Jalur): NodeJson | undefined {
    let node: NodeJson | undefined = akar;
    for (const langkah of jalur) {
        if (node instanceof Map) {
            node = node.get(String(langkah));
        } else if (Array.isArray(node) && typeof langkah === 'number') {
            node = node[langkah];
        } else {
            return undefined;
        }
    }
    return node;
}

const POLA_ANGKA = /^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/;

/** Members that are text even when what is typed looks like a number (a serial number, a note). */
const KUNCI_TEKS = new Set([
    'alat_serial_number',
    'alat_model',
    'alat_merk',
    'nomor_order',
    'catatan_teknisi',
    'pemilik_nama',
    'pemilik_alamat',
    'lokasi_nama',
    'lokasi',
    'mode_kalibrasi',
    'tipe_sensor',
    'alat_bantu',
    'tipe_pencelupan',
    'waktu_awal',
    'waktu_akhir',
    'tanggal_kalibrasi',
    'tanggal_terima',
    'input_method',
    'status',
    'spindle',
    'parameter',
    'satuan',
]);

export interface INilaiDiketik {
    node?: NodeJson;
    galat?: string;
}

/**
 * The typed text of a box to a tree value, by the kind it had. A number keeps the exact text typed (a comma becomes a dot,
 * nothing else changes); empty is `null`; a number box with anything else is an error.
 */
export function bacaNilaiKotak(asli: NodeJson | undefined, diketik: string, kunciAkhir: string | number | undefined): INilaiDiketik {
    const t = diketik.trim();
    if (asli instanceof AngkaTeks) {
        if (t === '') {
            return { node: null };
        }
        const angka = t.replace(',', '.');
        return POLA_ANGKA.test(angka) ? { node: new AngkaTeks(angka) } : { galat: `“${diketik}” bukan angka.` };
    }
    if (typeof asli === 'boolean') {
        return { node: t === 'true' || t === 'ya' };
    }
    if (asli === null || asli === undefined) {
        if (t === '') {
            return { node: null };
        }
        const angka = t.replace(',', '.');
        const teksSaja = typeof kunciAkhir === 'string' && KUNCI_TEKS.has(kunciAkhir);
        return !teksSaja && POLA_ANGKA.test(angka) ? { node: new AngkaTeks(angka) } : { node: diketik };
    }
    // A text value: empty means null only when the server accepts it; keep the typed text as is.
    return { node: diketik };
}

export interface IHasilTerapkan {
    pohon?: NodeJson;
    galat?: string;
    /** Boxes whose value differs from the stored one. */
    berubah: string[];
}

function salin(node: NodeJson): NodeJson {
    if (node instanceof Map) {
        return new Map([...node].map(([k, v]) => [k, salin(v)]));
    }
    return Array.isArray(node) ? node.map(salin) : node;
}

function samaNilai(a: NodeJson | undefined, b: NodeJson | undefined): boolean {
    if (a instanceof AngkaTeks || b instanceof AngkaTeks) {
        return a instanceof AngkaTeks && b instanceof AngkaTeks && a.teks === b.teks;
    }
    return a === b;
}

/** Applies typed texts (by path) to a copy of the tree. A box typed back to its stored text counts as unchanged. */
export function terapkanKetikan(asli: NodeJson, ketikan: ReadonlyMap<string, { jalur: Jalur; teks: string }>): IHasilTerapkan {
    const pohon = salin(asli);
    const berubah: string[] = [];
    for (const [kunci, { jalur, teks }] of ketikan) {
        const lama = nilaiDi(asli, jalur);
        const hasil = bacaNilaiKotak(lama, teks, jalur[jalur.length - 1]);
        if (hasil.galat !== undefined) {
            return { galat: `${judulJalur(jalur.slice(0, -1))} › ${String(jalur[jalur.length - 1])}: ${hasil.galat}`, berubah: [] };
        }
        if (samaNilai(lama, hasil.node)) {
            continue;
        }
        const induk = nilaiDi(pohon, jalur.slice(0, -1));
        const kunciAkhir = jalur[jalur.length - 1];
        if (induk instanceof Map) {
            induk.set(String(kunciAkhir), hasil.node as NodeJson);
        } else if (Array.isArray(induk) && typeof kunciAkhir === 'number') {
            induk[kunciAkhir] = hasil.node as NodeJson;
        } else {
            return { galat: `Isian ${kunci} tidak ada di lembar.`, berubah: [] };
        }
        berubah.push(kunci);
    }
    return { pohon, berubah };
}

export interface IHasilSusunPayload {
    pohon?: NodeJson;
    alasan?: string;
    galat?: string;
    berubah: string[];
}

/** Everything the Save button checks: something changed, every typed number is a number, the reason is long enough. */
export function susunSimpanPayload(asli: NodeJson, ketikan: ReadonlyMap<string, { jalur: Jalur; teks: string }>, alasan: string): IHasilSusunPayload {
    const hasil = terapkanKetikan(asli, ketikan);
    if (hasil.galat !== undefined || hasil.pohon === undefined) {
        return { galat: hasil.galat, berubah: [] };
    }
    if (hasil.berubah.length === 0) {
        return { galat: 'Belum ada isian yang diubah.', berubah: [] };
    }
    const catatan = alasan.trim();
    if (catatan.length < MIN_ALASAN_PAYLOAD) {
        return { galat: `Alasan koreksi wajib, minimal ${MIN_ALASAN_PAYLOAD} huruf. Tulis apa yang salah dan dari mana angka benarnya.`, berubah: hasil.berubah };
    }
    return { pohon: hasil.pohon, alasan: catatan, berubah: hasil.berubah };
}
