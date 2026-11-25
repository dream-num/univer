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

import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { deteksiBerkas, imporBytes, PESAN_JENIS } from '../index';

const OLE_HEADER = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

function utf16(teks: string): number[] {
    return [...teks].flatMap((c) => [c.charCodeAt(0), 0]);
}

function bytesOle(isi: number[]): Uint8Array {
    const out = new Uint8Array(512 + isi.length);
    out.set(OLE_HEADER);
    out.set(isi, 512);
    return out;
}

/** One stored (uncompressed) entry, enough for a ZIP the sniffer can list. */
function zipSatuEntri(nama: string, isi: string): Uint8Array {
    const n = new TextEncoder().encode(nama);
    const d = new TextEncoder().encode(isi);
    const lokal = new Uint8Array(30 + n.length + d.length);
    const vl = new DataView(lokal.buffer);
    vl.setUint32(0, 0x04034B50, true);
    vl.setUint16(4, 20, true);
    vl.setUint32(18, d.length, true);
    vl.setUint32(22, d.length, true);
    vl.setUint16(26, n.length, true);
    lokal.set(n, 30);
    lokal.set(d, 30 + n.length);
    const pusat = new Uint8Array(46 + n.length);
    const vp = new DataView(pusat.buffer);
    vp.setUint32(0, 0x02014B50, true);
    vp.setUint16(4, 20, true);
    vp.setUint16(6, 20, true);
    vp.setUint32(20, d.length, true);
    vp.setUint32(24, d.length, true);
    vp.setUint16(28, n.length, true);
    vp.setUint32(42, 0, true);
    pusat.set(n, 46);
    const akhir = new Uint8Array(22);
    const va = new DataView(akhir.buffer);
    va.setUint32(0, 0x06054B50, true);
    va.setUint16(8, 1, true);
    va.setUint16(10, 1, true);
    va.setUint32(12, pusat.length, true);
    va.setUint32(16, lokal.length, true);
    const out = new Uint8Array(lokal.length + pusat.length + akhir.length);
    out.set(lokal);
    out.set(pusat, lokal.length);
    out.set(akhir, lokal.length + pusat.length);
    return out;
}

describe('deteksiBerkas', () => {
    it('recognises an OLE container with an EncryptedPackage stream as encrypted', () => {
        expect(deteksiBerkas(bytesOle(utf16('EncryptedPackage')))).toBe('terenkripsi');
    });

    it('recognises an OLE container without that stream as a legacy file', () => {
        expect(deteksiBerkas(bytesOle(utf16('Workbook')))).toBe('ole-lama');
    });

    it('recognises an Office lock file (~$name)', () => {
        expect(deteksiBerkas(new Uint8Array([0x04, 0x55, 0x53, 0x45, 0x52, 0x20]))).toBe('kunci-office');
    });

    it('rejects unknown bytes and empty input', () => {
        expect(deteksiBerkas(new TextEncoder().encode('hello, not a workbook'))).toBe('bukan-excel');
        expect(deteksiBerkas(new Uint8Array(0))).toBe('bukan-excel');
    });

    it('accepts a ZIP that holds xl/workbook.xml and rejects one that does not', () => {
        expect(deteksiBerkas(zipSatuEntri('xl/workbook.xml', '<workbook/>'))).toBe('xlsx');
        expect(deteksiBerkas(zipSatuEntri('word/document.xml', '<document/>'))).toBe('bukan-excel');
    });

    it('accepts a real workbook written by ExcelJS', async () => {
        const wb = new ExcelJS.Workbook();
        wb.addWorksheet('A').getCell('A1').value = 1;
        expect(deteksiBerkas(new Uint8Array(await wb.xlsx.writeBuffer()))).toBe('xlsx');
    });
});

describe('imporBytes on files that are not opened', () => {
    it('reports an encrypted file with the local-opener message and does not convert anything', async () => {
        const hasil = await imporBytes({ nama: 'rahasia.xlsx', bytes: bytesOle(utf16('EncryptedPackage')) });
        expect(hasil.status).toBe('ditolak');
        if (hasil.status !== 'ditolak') return;
        expect(hasil.jenis).toBe('terenkripsi');
        expect(hasil.pesan).toBe(PESAN_JENIS.terenkripsi);
        expect(hasil.pesan).toContain('Terenkripsi, butuh pembuka lokal');
        expect(hasil.pesan).toContain('tidak meminta dan tidak membaca sandi');
    });

    it('reports a legacy .xls and a lock file as rejected with their own messages', async () => {
        const xls = await imporBytes({ nama: 'lama.xls', bytes: bytesOle(utf16('Workbook')) });
        const kunci = await imporBytes({ nama: '~$buku.xlsx', bytes: new Uint8Array([0x04, 0x55, 0x53, 0x45, 0x52]) });
        expect(xls).toMatchObject({ status: 'ditolak', jenis: 'ole-lama' });
        expect(kunci).toMatchObject({ status: 'ditolak', jenis: 'kunci-office' });
    });
});
