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

export interface EntriZip {
    nama: string;
    metode: number;
    ukuranTermampat: number;
    ukuran: number;
    offsetHeader: number;
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

/** Daftar entri dari direktori pusat. null bila bukan ZIP yang bisa dibaca (mis. ZIP64 atau rusak). */
export function bacaDaftarZip(bytes: Uint8Array): EntriZip[] | null {
    if (bytes.length < 22) return null;
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
        if (u32(d, i) === 0x06054B50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) return null;
    const jumlah = u16(d, eocd + 10);
    const ukuranDir = u32(d, eocd + 12);
    const offsetDir = u32(d, eocd + 16);
    if (jumlah === 0xFFFF || ukuranDir === 0xFFFFFFFF || offsetDir === 0xFFFFFFFF) return null; // ZIP64: tidak didukung
    const dec = new TextDecoder('utf-8');
    const out: EntriZip[] = [];
    let p = offsetDir;
    for (let n = 0; n < jumlah; n++) {
        if (p + 46 > bytes.length || u32(d, p) !== 0x02014B50) return null;
        const panjangNama = u16(d, p + 28);
        const panjangExtra = u16(d, p + 30);
        const panjangKomentar = u16(d, p + 32);
        out.push({
            metode: u16(d, p + 10),
            ukuranTermampat: u32(d, p + 20),
            ukuran: u32(d, p + 24),
            offsetHeader: u32(d, p + 42),
            nama: dec.decode(bytes.subarray(p + 46, p + 46 + panjangNama)),
        });
        p += 46 + panjangNama + panjangExtra + panjangKomentar;
    }
    return out;
}

async function inflateMentah(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Isi satu entri sebagai byte. null bila metode kompresi tidak dikenal atau header rusak. */
export async function bacaEntriZip(bytes: Uint8Array, e: EntriZip): Promise<Uint8Array | null> {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const o = e.offsetHeader;
    if (o + 30 > bytes.length || u32(d, o) !== 0x04034B50) return null;
    const mulai = o + 30 + u16(d, o + 26) + u16(d, o + 28);
    const data = bytes.subarray(mulai, mulai + e.ukuranTermampat);
    if (e.metode === 0) return data;
    if (e.metode === 8) return inflateMentah(data);
    return null;
}

/** Isi satu entri sebagai teks UTF-8 (null bila entri tidak ada atau tidak terbaca). */
export async function bacaEntriTeks(bytes: Uint8Array, daftar: EntriZip[], nama: string): Promise<string | null> {
    const e = daftar.find((x) => x.nama === nama);
    if (!e) return null;
    const isi = await bacaEntriZip(bytes, e);
    return isi ? new TextDecoder('utf-8').decode(isi) : null;
}
