/**
 * Dekripsi berkas OOXML bersandi (MS-OFFCRYPTO, enkripsi "Agile" Excel 2010+) sepenuhnya di memori.
 *
 * Aturan keras: sandi hanya dibaca dari `process.env.SIDIK_MASTER_SANDI` oleh pemanggil, tidak pernah dicetak, dicatat,
 * atau masuk ke pesan galat; isi terdekripsi tidak ditulis ke disk. Hanya untuk alat pemeriksa lokal (Node), bukan bundel Studio.
 */

import { Buffer } from 'node:buffer';
import { createDecipheriv, createHash } from 'node:crypto';

export const PESAN_SANDI_KOSONG = 'SIDIK_MASTER_SANDI tidak ada';

export type HasilDekripsi = { ok: true; bytes: Uint8Array } | { ok: false; pesan: string };

const SEKTOR_AKHIR = 0xFFFFFFFE;

/** Pembaca minimal Compound File Binary (OLE): hanya untuk mengambil aliran bernama. */
function bacaAliran(bytes: Uint8Array, nama: string): Uint8Array | null {
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ukSektor = 1 << b.readUInt16LE(30);
    const ukMini = 1 << b.readUInt16LE(32);
    const batasMini = b.readUInt32LE(56);
    const sektor = (n: number) => b.subarray((n + 1) * ukSektor, (n + 2) * ukSektor);

    const difat: number[] = [];
    for (let i = 0; i < 109; i++) {
        const v = b.readUInt32LE(76 + i * 4);
        if (v < SEKTOR_AKHIR) difat.push(v);
    }
    let sd = b.readUInt32LE(68);
    for (let n = b.readUInt32LE(72); n > 0 && sd < SEKTOR_AKHIR; n--) {
        const s = sektor(sd);
        for (let i = 0; i < ukSektor / 4 - 1; i++) {
            const v = s.readUInt32LE(i * 4);
            if (v < SEKTOR_AKHIR) difat.push(v);
        }
        sd = s.readUInt32LE(ukSektor - 4);
    }
    const fat: number[] = [];
    for (const d of difat) {
        const s = sektor(d);
        for (let i = 0; i < ukSektor / 4; i++) fat.push(s.readUInt32LE(i * 4));
    }
    const rantai = (awal: number, tabel: number[]) => {
        const hasil: number[] = [];
        for (let s = awal; s < SEKTOR_AKHIR && hasil.length <= tabel.length; s = tabel[s]) hasil.push(s);
        return hasil;
    };
    const bacaFat = (awal: number) => Buffer.concat(rantai(awal, fat).map(sektor));

    const dir = bacaFat(b.readUInt32LE(48));
    const entri = [] as Array<{ nama: string; tipe: number; awal: number; ukuran: number }>;
    for (let o = 0; o + 128 <= dir.length; o += 128) {
        const panjang = dir.readUInt16LE(o + 64);
        entri.push({
            nama: dir.subarray(o, o + Math.max(0, panjang - 2)).toString('utf16le'),
            tipe: dir[o + 66],
            awal: dir.readUInt32LE(o + 116),
            ukuran: Number(dir.readBigUInt64LE(o + 120)),
        });
    }
    const akar = entri[0];
    const target = entri.find((e) => e.tipe === 2 && e.nama === nama);
    if (!akar || !target) return null;
    if (target.ukuran >= batasMini) return bacaFat(target.awal).subarray(0, target.ukuran);

    const miniFat: number[] = [];
    const tabelMini = bacaFat(b.readUInt32LE(60));
    for (let i = 0; i + 4 <= tabelMini.length; i += 4) miniFat.push(tabelMini.readUInt32LE(i));
    const aliranMini = bacaFat(akar.awal);
    const potong = rantai(target.awal, miniFat).map((s) => aliranMini.subarray(s * ukMini, (s + 1) * ukMini));
    return Buffer.concat(potong).subarray(0, target.ukuran);
}

function hash(algo: string, ...bagian: Uint8Array[]): Buffer {
    const h = createHash(algo.toLowerCase().replace('sha-', 'sha'));
    for (const p of bagian) h.update(p);
    return h.digest();
}

function atribut(xml: string, tag: string, nama: string): string | null {
    const el = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>`, 'i').exec(xml);
    if (!el) return null;
    const a = new RegExp(`\\b${nama}="([^"]*)"`).exec(el[0]);
    return a ? a[1] : null;
}

function aesCbcTanpaPadding(kunci: Buffer, iv: Buffer, data: Buffer): Buffer {
    const d = createDecipheriv(`aes-${kunci.length * 8}-cbc`, kunci, iv);
    d.setAutoPadding(false);
    return Buffer.concat([d.update(data), d.final()]);
}

function sesuaikan(b: Buffer, panjang: number, isi = 0x36): Buffer {
    return b.length >= panjang ? b.subarray(0, panjang) : Buffer.concat([b, Buffer.alloc(panjang - b.length, isi)]);
}

const BLOK_VERIFIER_INPUT = Buffer.from('fea7d2763b4b9e79', 'hex');
const BLOK_VERIFIER_HASH = Buffer.from('d7aa0f6d3061344e', 'hex');
const BLOK_KUNCI = Buffer.from('146e0be7abacd0d6', 'hex');

/** `sandi` hanya dipakai di sini; tidak dikembalikan, dicatat, atau dimasukkan ke pesan. */
export function dekripsiOoxml(bytes: Uint8Array, sandi: string): HasilDekripsi {
    try {
        if (sandi.length === 0) return { ok: false, pesan: PESAN_SANDI_KOSONG };
        const info = bacaAliran(bytes, 'EncryptionInfo');
        const paket = bacaAliran(bytes, 'EncryptedPackage');
        if (!info || !paket) return { ok: false, pesan: 'aliran enkripsi tidak ditemukan' };
        const versiMayor = info.readUInt16LE(0);
        const versiMinor = info.readUInt16LE(2);
        if (!(versiMayor === 4 && versiMinor === 4)) return { ok: false, pesan: `enkripsi versi ${versiMayor}.${versiMinor} belum didukung (hanya Agile 4.4)` };
        const xml = Buffer.from(info.subarray(8)).toString('utf8');
        const dataKunci = {
            garam: Buffer.from(atribut(xml, 'keyData', 'saltValue') ?? '', 'base64'),
            blok: Number(atribut(xml, 'keyData', 'blockSize')),
            algoHash: atribut(xml, 'keyData', 'hashAlgorithm') ?? 'SHA512',
        };
        const pw = {
            garam: Buffer.from(atribut(xml, 'p:encryptedKey', 'saltValue') ?? '', 'base64'),
            spin: Number(atribut(xml, 'p:encryptedKey', 'spinCount')),
            bitKunci: Number(atribut(xml, 'p:encryptedKey', 'keyBits')),
            algoHash: atribut(xml, 'p:encryptedKey', 'hashAlgorithm') ?? 'SHA512',
            ukHash: Number(atribut(xml, 'p:encryptedKey', 'hashSize')),
            blok: Number(atribut(xml, 'p:encryptedKey', 'blockSize')),
            verInput: Buffer.from(atribut(xml, 'p:encryptedKey', 'encryptedVerifierHashInput') ?? '', 'base64'),
            verHash: Buffer.from(atribut(xml, 'p:encryptedKey', 'encryptedVerifierHashValue') ?? '', 'base64'),
            kunci: Buffer.from(atribut(xml, 'p:encryptedKey', 'encryptedKeyValue') ?? '', 'base64'),
        };
        if (!pw.garam.length || !pw.spin || !pw.verInput.length || !dataKunci.garam.length) return { ok: false, pesan: 'EncryptionInfo tidak terbaca' };

        let h = hash(pw.algoHash, pw.garam, Buffer.from(sandi, 'utf16le'));
        for (let i = 0; i < pw.spin; i++) {
            const n = Buffer.alloc(4);
            n.writeUInt32LE(i);
            h = hash(pw.algoHash, n, h);
        }
        const turunan = (blok: Buffer) => sesuaikan(hash(pw.algoHash, h, blok), pw.bitKunci / 8);
        const iv = sesuaikan(pw.garam, pw.blok);
        const hashInput = hash(pw.algoHash, aesCbcTanpaPadding(turunan(BLOK_VERIFIER_INPUT), iv, pw.verInput));
        const hashBenar = aesCbcTanpaPadding(turunan(BLOK_VERIFIER_HASH), iv, pw.verHash).subarray(0, pw.ukHash);
        if (!hashInput.subarray(0, pw.ukHash).equals(hashBenar)) return { ok: false, pesan: 'sandi tidak cocok dengan berkas' };
        const kunciPaket = aesCbcTanpaPadding(turunan(BLOK_KUNCI), iv, pw.kunci).subarray(0, pw.bitKunci / 8);

        const ukuran = Number(paket.readBigUInt64LE(0));
        const data = Buffer.from(paket.subarray(8));
        const keluar: Buffer[] = [];
        for (let i = 0, o = 0; o < data.length; i++, o += 4096) {
            const n = Buffer.alloc(4);
            n.writeUInt32LE(i);
            const ivSeg = sesuaikan(hash(dataKunci.algoHash, dataKunci.garam, n), dataKunci.blok, 0);
            const potong = data.subarray(o, o + 4096);
            const rata = potong.length % 16 === 0 ? potong : Buffer.concat([potong, Buffer.alloc(16 - (potong.length % 16))]);
            keluar.push(aesCbcTanpaPadding(kunciPaket, ivSeg, rata));
        }
        return { ok: true, bytes: new Uint8Array(Buffer.concat(keluar).subarray(0, ukuran)) };
    } catch {
        return { ok: false, pesan: 'dekripsi gagal (format tidak didukung)' };
    }
}
