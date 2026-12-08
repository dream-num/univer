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
 * Menulis ulang ZIP tanpa menyentuh bagian yang tidak diganti: entri tak berubah disalin byte-per-byte
 * (header lokal + data termampat apa adanya), hanya entri yang diganti yang dimampatkan ulang.
 * Tanpa dependensi: pemampat memakai CompressionStream bawaan browser/Node.
 */

export interface EntriPenuh {
    nama: string;
    /** Byte nama persis seperti di direktori pusat (dipakai ulang apa adanya, tidak di-encode ulang). */
    namaMentah: Uint8Array;
    /** Nama adalah UTF-8 yang sah, jadi `nama` aman dipakai sebagai kunci. */
    namaValid: boolean;
    flag: number;
    metode: number;
    waktu: number;
    tanggal: number;
    crc: number;
    ukuranTermampat: number;
    ukuran: number;
    offsetHeader: number;
    versiBuat: number;
    versiButuh: number;
    atributDalam: number;
    atributLuar: number;
    extra: Uint8Array;
    komentar: Uint8Array;
}

export interface ZipPenuh {
    bytes: Uint8Array;
    entri: EntriPenuh[];
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);

/** null bila bukan ZIP yang aman ditulis ulang (ZIP64, terenkripsi, rusak). */
export function bacaZipPenuh(bytes: Uint8Array): ZipPenuh | null {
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
    const offsetDir = u32(d, eocd + 16);
    if (jumlah === 0xFFFF || offsetDir === 0xFFFFFFFF || u32(d, eocd + 12) === 0xFFFFFFFF) return null;
    const dec = new TextDecoder('utf-8');
    const decKetat = new TextDecoder('utf-8', { fatal: true });
    const entri: EntriPenuh[] = [];
    const terlihat = new Set<string>();
    let p = offsetDir;
    for (let n = 0; n < jumlah; n++) {
        if (p + 46 > bytes.length || u32(d, p) !== 0x02014B50) return null;
        const pn = u16(d, p + 28);
        const pe = u16(d, p + 30);
        const pk = u16(d, p + 32);
        const flag = u16(d, p + 8);
        if ((flag & 1) !== 0) return null; // entri terenkripsi
        const e: EntriPenuh = {
            versiBuat: u16(d, p + 4),
            versiButuh: u16(d, p + 6),
            flag,
            metode: u16(d, p + 10),
            waktu: u16(d, p + 12),
            tanggal: u16(d, p + 14),
            crc: u32(d, p + 16),
            ukuranTermampat: u32(d, p + 20),
            ukuran: u32(d, p + 24),
            atributDalam: u16(d, p + 36),
            atributLuar: u32(d, p + 38),
            offsetHeader: u32(d, p + 42),
            nama: dec.decode(bytes.subarray(p + 46, p + 46 + pn)),
            namaMentah: bytes.slice(p + 46, p + 46 + pn),
            namaValid: (() => {
                try {
                    decKetat.decode(bytes.subarray(p + 46, p + 46 + pn));
                    return true;
                } catch {
                    return false;
                }
            })(),
            extra: bytes.slice(p + 46 + pn, p + 46 + pn + pe),
            komentar: bytes.slice(p + 46 + pn + pe, p + 46 + pn + pe + pk),
        };
        if (e.ukuranTermampat === 0xFFFFFFFF || e.ukuran === 0xFFFFFFFF || e.offsetHeader === 0xFFFFFFFF) return null;
        const kunci = e.nama.toLowerCase();
        if (terlihat.has(kunci)) return null; // nama kembar: tidak aman ditulis ulang
        terlihat.add(kunci);
        entri.push(e);
        p += 46 + pn + pe + pk;
    }
    return { bytes, entri };
}

let tabelCrc: Uint32Array | undefined;

export function crc32(data: Uint8Array): number {
    if (!tabelCrc) {
        tabelCrc = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            tabelCrc[n] = c >>> 0;
        }
    }
    let c = 0xFFFFFFFF;
    for (let i = 0; i < data.length; i++) c = tabelCrc[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

async function mampatkan(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data.slice()]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function mampatkanKe(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Isi (tidak termampat) satu entri; null bila metode tak dikenal. */
export async function isiEntri(zip: ZipPenuh, e: EntriPenuh): Promise<Uint8Array | null> {
    const d = new DataView(zip.bytes.buffer, zip.bytes.byteOffset, zip.bytes.byteLength);
    const o = e.offsetHeader;
    if (o + 30 > zip.bytes.length || u32(d, o) !== 0x04034B50) return null;
    const mulai = o + 30 + u16(d, o + 26) + u16(d, o + 28);
    const data = zip.bytes.subarray(mulai, mulai + e.ukuranTermampat);
    if (e.metode === 0) return data;
    if (e.metode === 8) return mampatkanKe(data);
    return null;
}

export interface PerubahanZip {
    /** Nama entri -> isi baru (teks UTF-8 atau byte). */
    ganti: Map<string, Uint8Array>;
    hapus: Set<string>;
}

/** Zip baru: urutan entri sama, entri tak disentuh disalin persis. */
export async function tulisZip(zip: ZipPenuh, perubahan: PerubahanZip): Promise<Uint8Array> {
    const bagian: Uint8Array[] = [];
    const pusat: Uint8Array[] = [];
    let posisi = 0;
    const d = new DataView(zip.bytes.buffer, zip.bytes.byteOffset, zip.bytes.byteLength);

    for (const e of zip.entri) {
        const baru = perubahan.ganti.get(e.nama);
        const nama = e.namaMentah;
        if ((baru !== undefined || perubahan.hapus.has(e.nama)) && !e.namaValid) {
            throw new Error(`nama entri bukan UTF-8 yang sah: ${e.nama}`);
        }
        if (perubahan.hapus.has(e.nama)) continue;
        let header: Uint8Array;
        let data: Uint8Array;
        let flag = e.flag;
        let metode = e.metode;
        let crc = e.crc;
        let ukuran = e.ukuran;
        let ukuranTermampat = e.ukuranTermampat;
        const o = e.offsetHeader;
        if (baru === undefined) {
            if (u32(d, o) !== 0x04034B50) throw new Error(`header lokal rusak: ${e.nama}`);
            const panjangHeader = 30 + u16(d, o + 26) + u16(d, o + 28);
            header = zip.bytes.slice(o, o + panjangHeader);
            data = zip.bytes.subarray(o + panjangHeader, o + panjangHeader + e.ukuranTermampat);
            if ((flag & 0x8) !== 0) {
                // Data descriptor dibuang; ukuran dan CRC dari direktori pusat ditulis di header lokal.
                flag &= ~0x8;
                const h = new DataView(header.buffer);
                h.setUint16(6, flag, true);
                h.setUint32(14, e.crc, true);
                h.setUint32(18, e.ukuranTermampat, true);
                h.setUint32(22, e.ukuran, true);
            }
        } else {
            flag &= ~0x8;
            metode = 8;
            crc = crc32(baru);
            ukuran = baru.length;
            data = await mampatkan(baru);
            ukuranTermampat = data.length;
            const extraLokal = u32(d, o) === 0x04034B50 ? zip.bytes.slice(o + 30 + u16(d, o + 26), o + 30 + u16(d, o + 26) + u16(d, o + 28)) : new Uint8Array(0);
            header = new Uint8Array(30 + nama.length + extraLokal.length);
            const h = new DataView(header.buffer);
            h.setUint32(0, 0x04034B50, true);
            h.setUint16(4, e.versiButuh < 20 ? 20 : e.versiButuh, true);
            h.setUint16(6, flag, true);
            h.setUint16(8, metode, true);
            h.setUint16(10, e.waktu, true);
            h.setUint16(12, e.tanggal, true);
            h.setUint32(14, crc, true);
            h.setUint32(18, ukuranTermampat, true);
            h.setUint32(22, ukuran, true);
            h.setUint16(26, nama.length, true);
            h.setUint16(28, extraLokal.length, true);
            header.set(nama, 30);
            header.set(extraLokal, 30 + nama.length);
        }
        const offset = posisi;
        bagian.push(header, data);
        posisi += header.length + data.length;

        const c = new Uint8Array(46 + nama.length + e.extra.length + e.komentar.length);
        const v = new DataView(c.buffer);
        v.setUint32(0, 0x02014B50, true);
        v.setUint16(4, e.versiBuat, true);
        v.setUint16(6, baru === undefined ? e.versiButuh : (e.versiButuh < 20 ? 20 : e.versiButuh), true);
        v.setUint16(8, flag, true);
        v.setUint16(10, metode, true);
        v.setUint16(12, e.waktu, true);
        v.setUint16(14, e.tanggal, true);
        v.setUint32(16, crc, true);
        v.setUint32(20, ukuranTermampat, true);
        v.setUint32(24, ukuran, true);
        v.setUint16(28, nama.length, true);
        v.setUint16(30, e.extra.length, true);
        v.setUint16(32, e.komentar.length, true);
        v.setUint16(36, e.atributDalam, true);
        v.setUint32(38, e.atributLuar, true);
        v.setUint32(42, offset, true);
        c.set(nama, 46);
        c.set(e.extra, 46 + nama.length);
        c.set(e.komentar, 46 + nama.length + e.extra.length);
        pusat.push(c);
    }

    const ukuranPusat = pusat.reduce((n, x) => n + x.length, 0);
    const akhir = new Uint8Array(22);
    const a = new DataView(akhir.buffer);
    a.setUint32(0, 0x06054B50, true);
    a.setUint16(8, pusat.length, true);
    a.setUint16(10, pusat.length, true);
    a.setUint32(12, ukuranPusat, true);
    a.setUint32(16, posisi, true);
    if (posisi > 0xFFFFFFFF - ukuranPusat || pusat.length >= 0xFFFF) throw new Error('berkas terlalu besar untuk ZIP biasa');

    const total = posisi + ukuranPusat + 22;
    const out = new Uint8Array(total);
    let p = 0;
    for (const b of [...bagian, ...pusat, akhir]) {
        out.set(b, p);
        p += b.length;
    }
    return out;
}
