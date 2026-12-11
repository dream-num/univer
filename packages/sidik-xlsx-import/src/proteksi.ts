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

export interface RentangProteksi {
    startRow: number;
    endRow: number;
    startColumn: number;
    endColumn: number;
}

/** Data proteksi satu lembar di resource `SIDIK_PROTEKSI_LEMBAR`. */
export interface ProteksiLembar {
    /** Seluruh lembar terkunci (tidak ada sel yang dibuka kuncinya). */
    semua: boolean;
    /** Rentang sel terkunci; kosong bila `semua`. */
    rentang: RentangProteksi[];
    /** Jumlah sel yang dibuka kuncinya (bisa diisi). */
    takTerkunci: number;
}

export const NAMA_RESOURCE_PROTEKSI = 'SIDIK_PROTEKSI_LEMBAR';

/** Di atas ini rentang terlalu banyak untuk dipasang satu per satu; lembar dikunci penuh dan sel terbuka dilaporkan lewat `takTerkunci`. */
export const BATAS_RENTANG_PROTEKSI = 2000;

/**
 * @param takTerkunci sel yang dibuka kuncinya, `[baris, kolom]` berbasis nol.
 * @param baris jumlah baris yang dipakai (area terpakai), @param kolom jumlah kolom yang dipakai.
 * @param barisMaks jumlah baris lembar, @param kolomMaks jumlah kolom lembar.
 */
export function hitungProteksi(
    takTerkunci: ReadonlyArray<readonly [number, number]>,
    baris: number,
    kolom: number,
    barisMaks: number,
    kolomMaks: number
): ProteksiLembar {
    if (takTerkunci.length === 0 || baris <= 0 || kolom <= 0) {
        return { semua: true, rentang: [], takTerkunci: takTerkunci.length };
    }
    const terbuka = new Map<number, number[]>();
    for (const [r, c] of takTerkunci) {
        if (r < 0 || c < 0 || r >= baris || c >= kolom) continue;
        const daftar = terbuka.get(r);
        if (daftar) daftar.push(c);
        else terbuka.set(r, [c]);
    }

    const rentang: RentangProteksi[] = [];
    let jumlahTerbuka = 0;
    // Baris terkunci per baris -> gabung baris berurutan yang polanya sama.
    let sebelumnya: { kunci: string; mulai: number; potongan: Array<[number, number]> } | null = null;
    const tutup = (akhir: number) => {
        if (!sebelumnya) return;
        for (const [a, b] of sebelumnya.potongan) {
            rentang.push({ startRow: sebelumnya.mulai, endRow: akhir, startColumn: a, endColumn: b });
        }
        sebelumnya = null;
    };
    for (let r = 0; r < baris; r++) {
        const cols = [...new Set(terbuka.get(r) ?? [])].sort((a, b) => a - b);
        jumlahTerbuka += cols.length;
        const potongan: Array<[number, number]> = [];
        let awal = 0;
        for (const c of cols) {
            if (c > awal) potongan.push([awal, c - 1]);
            awal = c + 1;
        }
        if (awal <= kolom - 1) potongan.push([awal, kolom - 1]);
        const kunci = potongan.map((p) => p.join('-')).join(',');
        if (sebelumnya && sebelumnya.kunci === kunci) continue;
        tutup(r - 1);
        if (potongan.length > 0) sebelumnya = { kunci, mulai: r, potongan };
    }
    tutup(baris - 1);

    // Di luar area terpakai tetap terkunci seperti Excel: di kanan area terpakai dan di bawahnya.
    if (kolomMaks > kolom) rentang.push({ startRow: 0, endRow: Math.max(barisMaks - 1, baris - 1), startColumn: kolom, endColumn: kolomMaks - 1 });
    if (barisMaks > baris) rentang.push({ startRow: baris, endRow: barisMaks - 1, startColumn: 0, endColumn: kolom - 1 });

    if (rentang.length > BATAS_RENTANG_PROTEKSI) return { semua: true, rentang: [], takTerkunci: jumlahTerbuka };
    return { semua: false, rentang, takTerkunci: jumlahTerbuka };
}
