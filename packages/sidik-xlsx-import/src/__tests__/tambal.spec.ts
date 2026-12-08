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

import type { IWorkbookData } from '@univerjs/core';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { imporBytes, muatExcelJs } from '../impor';
import { tambalXlsx } from '../tambal';
import { bacaZipPenuh, crc32, isiEntri, tulisZip } from '../zip-tulis';

vi.setConfig({ testTimeout: 60_000 });

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Zip sederhana (tanpa kompresi) untuk bahan uji. */
function buatZip(entri: Array<[string, Uint8Array | string]>): Uint8Array {
    const bagian: Uint8Array[] = [];
    const pusat: Uint8Array[] = [];
    let pos = 0;
    for (const [nama, isi] of entri) {
        const data = typeof isi === 'string' ? enc.encode(isi) : isi;
        const n = enc.encode(nama);
        const h = new Uint8Array(30 + n.length);
        const v = new DataView(h.buffer);
        v.setUint32(0, 0x04034B50, true);
        v.setUint16(4, 20, true);
        v.setUint32(14, crc32(data), true);
        v.setUint32(18, data.length, true);
        v.setUint32(22, data.length, true);
        v.setUint16(26, n.length, true);
        h.set(n, 30);
        const c = new Uint8Array(46 + n.length);
        const w = new DataView(c.buffer);
        w.setUint32(0, 0x02014B50, true);
        w.setUint16(4, 20, true);
        w.setUint16(6, 20, true);
        w.setUint32(16, crc32(data), true);
        w.setUint32(20, data.length, true);
        w.setUint32(24, data.length, true);
        w.setUint16(28, n.length, true);
        w.setUint32(42, pos, true);
        c.set(n, 46);
        bagian.push(h, data);
        pusat.push(c);
        pos += h.length + data.length;
    }
    const ukPusat = pusat.reduce((s, x) => s + x.length, 0);
    const akhir = new Uint8Array(22);
    const a = new DataView(akhir.buffer);
    a.setUint32(0, 0x06054B50, true);
    a.setUint16(8, entri.length, true);
    a.setUint16(10, entri.length, true);
    a.setUint32(12, ukPusat, true);
    a.setUint32(16, pos, true);
    const out = new Uint8Array(pos + ukPusat + 22);
    let p = 0;
    for (const b of [...bagian, ...pusat, akhir]) {
        out.set(b, p);
        p += b.length;
    }
    return out;
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const SHEET1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet ${NS}><dimension ref="A1:C3"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><sheetData><row r="1" spans="1:3"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>10</v></c><c r="C1"><f>B1*2</f><v>20</v></c></row><row r="2" spans="1:3"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>5</v></c><c r="C2"><f t="shared" ref="C2:C3" si="0">B2*3</f><v>15</v></c></row><row r="3" spans="1:3"><c r="B3"><v>7</v></c><c r="C3"><f t="shared" si="0"/><v>21</v></c></row></sheetData><sheetProtection sheet="1" objects="1"/><conditionalFormatting sqref="B1:B3"><cfRule type="cellIs" dxfId="0" priority="1" operator="greaterThan"><formula>6</formula></cfRule></conditionalFormatting><dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="A1"><formula1>"x,y"</formula1></dataValidation></dataValidations><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><drawing r:id="rId1"/></worksheet>`;
const SHEET2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`;

const PART_BIASA: Array<[string, Uint8Array | string]> = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/><Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/></Types>'],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${NS}><sheets><sheet name="Data" sheetId="1" r:id="rId1"/><sheet name="Kedua" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="Total">Data!$C$1</definedName></definedNames><calcPr calcId="191029"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId4" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId5" Type="${REL}/calcChain" Target="calcChain.xml"/><Relationship Id="rId6" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><dxfs count="1"><dxf><font><b/></font></dxf></dxfs></styleSheet>'],
    ['xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="2" uniqueCount="2"><si><t>Judul</t></si><si><t>Baris dua</t></si></sst>'],
    ['xl/calcChain.xml', '<?xml version="1.0" encoding="UTF-8"?><calcChain xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><c r="C1" i="1"/><c r="C2" i="1"/><c r="C3" i="1"/></calcChain>'],
    ['xl/vbaProject.bin', Uint8Array.from({ length: 300 }, (_, i) => (i * 37 + 11) % 256)],
    ['xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/><Relationship Id="rId2" Type="${REL}/comments" Target="../comments1.xml"/></Relationships>`],
    ['xl/drawings/drawing1.xml', '<?xml version="1.0"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"></xdr:wsDr>'],
    ['xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/></Relationships>`],
    ['xl/media/image1.png', Uint8Array.from({ length: 120 }, (_, i) => (i * 91 + 3) % 256)],
    ['xl/comments1.xml', '<?xml version="1.0"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Budi</author></authors><commentList><comment ref="B1" authorId="0"><text><r><t>Catatan penting</t></r></text></comment></commentList></comments>'],
];

function berkasContoh(sheet1 = SHEET1): Uint8Array {
    return buatZip([
        ...PART_BIASA.slice(0, 7),
        ...PART_BIASA.slice(7),
        ['xl/worksheets/sheet1.xml', sheet1],
        ['xl/worksheets/sheet2.xml', SHEET2],
    ]);
}

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function bagian(bytes: Uint8Array): Promise<Map<string, string>> {
    const zip = bacaZipPenuh(bytes)!;
    const out = new Map<string, string>();
    for (const e of zip.entri) out.set(e.nama, hash((await isiEntri(zip, e))!));
    return out;
}

async function teks(bytes: Uint8Array, nama: string): Promise<string> {
    const zip = bacaZipPenuh(bytes)!;
    return dec.decode((await isiEntri(zip, zip.entri.find((e) => e.nama === nama)!))!);
}

async function bukaImpor(sheet1?: string): Promise<{ asli: Uint8Array; awal: IWorkbookData }> {
    const asli = berkasContoh(sheet1);
    const hasil = await imporBytes({ nama: 'contoh.xlsm', bytes: asli });
    if (hasil.status !== 'ok') throw new Error(`impor gagal: ${JSON.stringify(hasil)}`);
    return { asli, awal: hasil.data };
}

describe('tambalXlsx: sel yang berubah ditambal langsung di XML', () => {
    it('berkas contoh terbaca impor', async () => {
        const { awal } = await bukaImpor();
        const lembar = Object.values(awal.sheets)[0];
        expect(lembar.cellData?.[0]?.[1]?.v).toBe(10);
        expect(lembar.cellData?.[0]?.[2]?.f).toBe('=B1*2');
    });

    it('ubah satu nilai dan satu rumus: bagian lain identik byte, hanya lembar, workbook, calcChain yang berubah', async () => {
        const { asli, awal } = await bukaImpor();
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        const sel = kini.sheets[id].cellData!;
        sel[0][1] = { v: 99.125, t: 2 };
        sel[0][2] = { f: '=B1*5', v: 495, t: 2 };

        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status !== 'ok') return;
        expect(h.selBerubah).toBe(2);

        const sebelum = await bagian(asli);
        const sesudah = await bagian(h.bytes);
        const berubah = [...sebelum.keys()].filter((k) => sesudah.get(k) !== sebelum.get(k)).sort();
        expect(berubah).toEqual(['[Content_Types].xml', 'xl/_rels/workbook.xml.rels', 'xl/calcChain.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort());
        // Tidak ada bagian baru.
        expect([...sesudah.keys()].filter((k) => !sebelum.has(k))).toEqual([]);
        // Bagian penting disalin persis.
        for (const k of ['xl/vbaProject.bin', 'xl/media/image1.png', 'xl/drawings/drawing1.xml', 'xl/comments1.xml', 'xl/styles.xml', 'xl/sharedStrings.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/_rels/sheet1.xml.rels']) {
            expect(sesudah.get(k), k).toBe(sebelum.get(k));
        }

        const xml = await teks(h.bytes, 'xl/worksheets/sheet1.xml');
        expect(xml).toContain('<c r="B1"><v>99.125</v></c>');
        expect(xml).toContain('<c r="C1"><f>B1*5</f><v>495</v></c>');
        expect(xml).not.toContain('<v>20</v>'); // cache lama dibuang
        // CF, DV, proteksi, drawing tetap di XML lembar.
        for (const s of ['<conditionalFormatting', '<dataValidation ', '<sheetProtection', '<drawing r:id="rId1"/>']) expect(xml).toContain(s);

        const wb = await teks(h.bytes, 'xl/workbook.xml');
        expect(wb).toContain('fullCalcOnLoad="1"');
        expect(wb).toContain('<definedName name="Total">');
        expect(await teks(h.bytes, '[Content_Types].xml')).not.toContain('calcChain');
        expect(await teks(h.bytes, 'xl/_rels/workbook.xml.rels')).not.toContain('calcChain');

        // Dibaca exceljs: nilai baru terbaca, rumus berubah tanpa cache.
        const ExcelJS = await muatExcelJs();
        const buku = new ExcelJS.Workbook();
        await buku.xlsx.load(h.bytes.buffer.slice(h.bytes.byteOffset, h.bytes.byteOffset + h.bytes.byteLength));
        const ws = buku.getWorksheet('Data');
        expect(ws.getCell('B1').value).toBe(99.125);
        expect(ws.getCell('C1').value.formula).toBe('B1*5');
        expect(ws.getCell('C1').value.result).toBe(495);
        expect(ws.getCell('A1').value).toBe('Judul');
    });

    it('tanpa perubahan: berkas asli dikembalikan apa adanya', async () => {
        const { asli, awal } = await bukaImpor();
        const h = await tambalXlsx(asli, awal, structuredClone(awal));
        expect(h.status).toBe('ok');
        if (h.status === 'ok') expect(hash(h.bytes)).toBe(hash(asli));
    });

    it('teks baru jadi inlineStr, sel dan baris baru disisipkan berurutan, rumus anak bersama diperluas', async () => {
        const { asli, awal } = await bukaImpor();
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        const sel = kini.sheets[id].cellData!;
        sel[1][0] = { v: 'Baris <dua> & "tiga"', t: 1 };
        sel[1][2] = { v: 1000, t: 2 }; // master rumus bersama C2 jadi nilai
        sel[1][3] = { v: true, t: 3 }; // sel baru di ujung baris
        sel[4] = { 1: { v: 'baru', t: 1 }, 0: { v: 3.5, t: 2 } }; // baris baru

        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status !== 'ok') return;
        const xml = await teks(h.bytes, 'xl/worksheets/sheet1.xml');
        expect(xml).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Baris &lt;dua&gt; &amp; "tiga"</t></is></c>');
        expect(xml).toContain('<c r="C2"><v>1000</v></c><c r="D2" t="b"><v>1</v></c>');
        expect(xml).toContain('<c r="C3"><f>B3*3</f><v>21</v></c>'); // anak jadi rumus eksplisit, cache lama dipertahankan
        expect(xml).toMatch(/<\/row><row r="5"><c r="A5"><v>3.5<\/v><\/c><c r="B5" t="inlineStr">/);
        expect(xml).not.toContain('spans="1:3"><c r="A2"'); // spans baris yang diubah dibuang

        const ExcelJS = await muatExcelJs();
        const buku = new ExcelJS.Workbook();
        await buku.xlsx.load(h.bytes.buffer.slice(h.bytes.byteOffset, h.bytes.byteOffset + h.bytes.byteLength));
        const ws = buku.getWorksheet('Data');
        expect(ws.getCell('A2').value).toBe('Baris <dua> & "tiga"');
        expect(ws.getCell('D2').value).toBe(true);
        expect(ws.getCell('C3').value.formula).toBe('B3*3');
        expect(ws.getCell('B5').value).toBe('baru');
    });

    it('baris ditambah, lembar dihapus, atau merge berubah: jatuh ke "struktur" dengan alasan', async () => {
        const { asli, awal } = await bukaImpor();
        const a = structuredClone(awal);
        const [id] = Object.keys(a.sheets);
        a.sheets[id]!.rowCount = 9999;
        const h1 = await tambalXlsx(asli, awal, a);
        expect(h1).toMatchObject({ status: 'struktur' });

        const b = structuredClone(awal);
        delete b.sheets[Object.keys(b.sheets)[1]];
        expect(await tambalXlsx(asli, awal, b)).toMatchObject({ status: 'struktur' });

        const c = structuredClone(awal);
        c.sheets[id].mergeData = [{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 }];
        expect(await tambalXlsx(asli, awal, c)).toMatchObject({ status: 'struktur' });
    });

    it('perubahan format dilaporkan sebagai peringatan, bukan diam-diam', async () => {
        const { asli, awal } = await bukaImpor();
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        kini.sheets[id].cellData![1][1] = { ...kini.sheets[id].cellData![1][1], s: { bl: 1 } as never };
        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status === 'ok') {
            expect(h.selBerubah).toBe(0);
            expect(h.peringatan.join(' ')).toMatch(/format/);
        }
    });
});

describe('tambalXlsx: perbaikan tinjauan', () => {
    const SHEET_GAYA = SHEET1
        .replace('<sheetData>', '<cols><col min="4" max="4" width="9" style="3" customWidth="1"/></cols><sheetData>')
        .replace('<row r="3" spans="1:3">', '<row r="3" s="2" customFormat="1">');

    it('sel baru mewarisi gaya baris (customFormat) lalu gaya kolom', async () => {
        const { asli, awal } = await bukaImpor(SHEET_GAYA);
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        const sel = kini.sheets[id].cellData!;
        sel[1][3] = { v: 1, t: 2 }; // D2: baris 2 tanpa gaya baris -> gaya kolom D = 3
        sel[2][4] = { v: 2, t: 2 }; // E3: baris 3 bergaya baris = 2
        sel[5] = { 3: { v: 3, t: 2 }, 0: { v: 4, t: 2 } }; // baris baru: D6 gaya kolom 3, A6 tanpa gaya
        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status !== 'ok') return;
        const xml = await teks(h.bytes, 'xl/worksheets/sheet1.xml');
        expect(xml).toContain('<c r="D2" s="3"><v>1</v></c>');
        expect(xml).toContain('<c r="E3" s="2"><v>2</v></c>');
        expect(xml).toContain('<c r="A6"><v>4</v></c><c r="D6" s="3"><v>3</v></c>');
    });

    it('rumus tambalan menulis nilai terhitung (angka, teks, bool, galat) dan memakai tanda $& apa adanya', async () => {
        const { asli, awal } = await bukaImpor();
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        const sel = kini.sheets[id].cellData!;
        sel[0][3] = { f: '=IF(B1="$&","$\'x",1)', v: 1.0000000000000002, t: 2 };
        sel[0][4] = { f: '=A1&"!"', v: 'Judul!', t: 1 };
        sel[0][5] = { f: '=1=1', v: 1, t: 3 };
        sel[0][6] = { f: '=1/0', v: '#DIV/0!', t: 1 };
        sel[0][7] = { f: '=SUM(B1)' }; // tanpa nilai terhitung
        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status !== 'ok') return;
        const xml = await teks(h.bytes, 'xl/worksheets/sheet1.xml');
        expect(xml).toContain('<f>IF(B1="$&amp;","$\'x",1)</f><v>1.0000000000000002</v>');
        expect(xml).toContain('t="str"><f>A1&amp;"!"</f><v>Judul!</v>');
        expect(xml).toContain('t="b"><f>1=1</f><v>1</v>');
        expect(xml).toContain('t="e"><f>1/0</f><v>#DIV/0!</v>');
        expect(xml).toContain('<c r="H1"><f>SUM(B1)</f></c>');
        expect(h.peringatan.join(' ')).toMatch(/1 rumus diubah tanpa nilai terhitung/);
        const ExcelJS = await muatExcelJs();
        const buku = new ExcelJS.Workbook();
        await buku.xlsx.load(h.bytes.buffer.slice(h.bytes.byteOffset, h.bytes.byteOffset + h.bytes.byteLength));
        const ws = buku.getWorksheet('Data');
        expect(ws.getCell('D1').value.result).toBe(1.0000000000000002);
        expect(ws.getCell('E1').value.result).toBe('Judul!');
    });

    it('teks dengan \\r, urutan _x0041_, karakter kontrol dan surrogate yatim: diloloskan atau dibuang dengan peringatan', async () => {
        const { asli, awal } = await bukaImpor();
        const kini = structuredClone(awal);
        const [id] = Object.keys(kini.sheets);
        kini.sheets[id].cellData![1][0] = { v: 'a\r\nb_x0041_c\u0001d\uD800e', t: 1 };
        const h = await tambalXlsx(asli, awal, kini);
        expect(h.status).toBe('ok');
        if (h.status !== 'ok') return;
        const xml = await teks(h.bytes, 'xl/worksheets/sheet1.xml');
        expect(xml).toContain('a_x000D_\nb_x005F_x0041_cde</t>');
        expect(h.peringatan.join(' ')).toMatch(/karakter kontrol/);
    });
});

describe('zip-tulis: nama dan descriptor', () => {
    const isi = (n: string) => enc.encode(n.repeat(50));

    it('nama non-UTF-8 (CP437, tanpa bit 11) pada entri tak berubah dipertahankan byte-per-byte', async () => {
        const zip = buatZip([['a.txt', isi('a')], ['x.txt', isi('x')]]);
        // ganti nama 'x.txt' menjadi byte 0x82 di lokal dan pusat (CP437 e-akut)
        const kopi = zip.slice();
        let ganti = 0;
        for (let i = 0; i + 5 < kopi.length; i++) {
            if (kopi[i] === 0x78 && kopi[i + 1] === 0x2E && kopi[i + 2] === 0x74) {
                kopi[i] = 0x82;
                ganti++;
            }
        }
        expect(ganti).toBe(2);
        const z = bacaZipPenuh(kopi)!;
        expect(z.entri[1].namaValid).toBe(false);
        const baru = await tulisZip(z, { ganti: new Map([['a.txt', enc.encode('baru')]]), hapus: new Set() });
        const z2 = bacaZipPenuh(baru)!;
        expect([...z2.entri[1].namaMentah]).toEqual([...z.entri[1].namaMentah]);
        expect(dec.decode((await isiEntri(z2, z2.entri[0]))!)).toBe('baru');
        expect(dec.decode((await isiEntri(z2, z2.entri[1]))!)).toBe(dec.decode(isi('x')));
        // mengganti entri yang namanya tidak sah ditolak
        await expect(tulisZip(z, { ganti: new Map(), hapus: new Set([z.entri[1].nama]) })).rejects.toThrow(/UTF-8/);
    });

    it('nama kembar: tidak aman, bacaZipPenuh mengembalikan null', () => {
        expect(bacaZipPenuh(buatZip([['a.txt', 'satu'], ['a.txt', 'dua']]))).toBeNull();
    });

    it('entri berdata-descriptor (bit 3) disalin dengan header lokal yang lengkap', async () => {
        const asli = buatZip([['d.txt', isi('d')], ['e.txt', 'e']]);
        // ubah entri pertama menjadi bit 3: header lokal tanpa crc/ukuran, descriptor di belakang data
        const z = bacaZipPenuh(asli)!;
        const e = z.entri[0];
        const dv = new DataView(asli.buffer, asli.byteOffset);
        const panjangHeader = 30 + dv.getUint16(e.offsetHeader + 26, true);
        const mulaiData = e.offsetHeader + panjangHeader;
        const susunan = [asli.slice(0, e.offsetHeader), asli.slice(e.offsetHeader, mulaiData), asli.slice(mulaiData, mulaiData + e.ukuranTermampat)];
        const header = susunan[1];
        const hv = new DataView(header.buffer);
        hv.setUint16(6, 0x8, true);
        hv.setUint32(14, 0, true);
        hv.setUint32(18, 0, true);
        hv.setUint32(22, 0, true);
        const desc = new Uint8Array(16);
        const d2 = new DataView(desc.buffer);
        d2.setUint32(0, 0x08074B50, true);
        d2.setUint32(4, e.crc, true);
        d2.setUint32(8, e.ukuranTermampat, true);
        d2.setUint32(12, e.ukuran, true);
        const sisa = asli.slice(mulaiData + e.ukuranTermampat);
        const tambahan = 16;
        const gabung = new Uint8Array(asli.length + tambahan);
        gabung.set(susunan[0], 0);
        gabung.set(header, e.offsetHeader);
        gabung.set(susunan[2], mulaiData);
        gabung.set(desc, mulaiData + e.ukuranTermampat);
        gabung.set(sisa, mulaiData + e.ukuranTermampat + tambahan);
        // geser offset di direktori pusat (entri kedua) dan EOCD
        const g = new DataView(gabung.buffer);
        const pusat = g.getUint32(gabung.length - 22 + 16, true);
        g.setUint32(gabung.length - 22 + 16, pusat + tambahan, true);
        let p = pusat + tambahan;
        g.setUint16(p + 8, 0x8, true); // flag di pusat entri pertama
        p += 46 + e.namaMentah.length;
        g.setUint32(p + 42, g.getUint32(p + 42, true) + tambahan, true);
        const z2 = bacaZipPenuh(gabung)!;
        expect(z2.entri[0].flag & 0x8).toBe(0x8);
        const baru = await tulisZip(z2, { ganti: new Map([['e.txt', enc.encode('EE')]]), hapus: new Set() });
        const z3 = bacaZipPenuh(baru)!;
        expect(z3.entri[0].flag & 0x8).toBe(0);
        expect(dec.decode((await isiEntri(z3, z3.entri[0]))!)).toBe(dec.decode(isi('d')));
        const dv3 = new DataView(baru.buffer, baru.byteOffset);
        expect(dv3.getUint32(14, true)).toBe(e.crc); // crc lengkap di header lokal
        expect(dec.decode((await isiEntri(z3, z3.entri[1]))!)).toBe('EE');
    });
});
