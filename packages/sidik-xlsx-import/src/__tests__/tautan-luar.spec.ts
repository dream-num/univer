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

import type { ICellData } from '@univerjs/core';
import { CellValueType, WorksheetHiddenState } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { ImporBerhasil } from '../index';
import { bacaInfoPaket, bacaTautanLuarXml, imporBytes } from '../index';
import { bangunTautanLuar, tulisUlangRujukanLuar } from '../luar';

// ---------------------------------------------------------------------------------------------
// Fixture: xlsx kecil buatan tangan (ZIP tanpa kompresi). ExcelJS tidak bisa menulis external link,
// jadi paketnya dirakit dari XML mentah.
// ---------------------------------------------------------------------------------------------

const TABEL_CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(b: Uint8Array): number {
    let c = 0xFFFFFFFF;
    for (const x of b) c = TABEL_CRC[(c ^ x) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function zipTanpaKompresi(entri: Record<string, string>): Uint8Array {
    const enc = new TextEncoder();
    const bagian: Uint8Array[] = [];
    const pusat: Uint8Array[] = [];
    let offset = 0;
    for (const [nama, isi] of Object.entries(entri)) {
        const n = enc.encode(nama);
        const d = enc.encode(isi);
        const crc = crc32(d);
        const lokal = new Uint8Array(30 + n.length);
        const lv = new DataView(lokal.buffer);
        lv.setUint32(0, 0x04034B50, true);
        lv.setUint16(4, 20, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, d.length, true);
        lv.setUint32(22, d.length, true);
        lv.setUint16(26, n.length, true);
        lokal.set(n, 30);
        const dir = new Uint8Array(46 + n.length);
        const dv = new DataView(dir.buffer);
        dv.setUint32(0, 0x02014B50, true);
        dv.setUint16(4, 20, true);
        dv.setUint16(6, 20, true);
        dv.setUint32(16, crc, true);
        dv.setUint32(20, d.length, true);
        dv.setUint32(24, d.length, true);
        dv.setUint16(28, n.length, true);
        dv.setUint32(42, offset, true);
        dir.set(n, 46);
        bagian.push(lokal, d);
        pusat.push(dir);
        offset += lokal.length + d.length;
    }
    const ukuranPusat = pusat.reduce((s, p) => s + p.length, 0);
    const akhir = new Uint8Array(22);
    const av = new DataView(akhir.buffer);
    av.setUint32(0, 0x06054B50, true);
    av.setUint16(8, pusat.length, true);
    av.setUint16(10, pusat.length, true);
    av.setUint32(12, ukuranPusat, true);
    av.setUint32(16, offset, true);
    const semua = [...bagian, ...pusat, akhir];
    const out = new Uint8Array(semua.reduce((s, p) => s + p.length, 0));
    let p = 0;
    for (const s of semua) {
        out.set(s, p);
        p += s.length;
    }
    return out;
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Cache lembar luar: DATABASE (K32 angka, L32 teks, K33 galat, L33 boolean, M33 kosong, N33 string bersama = dilewati). */
const LINK_DATABASE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<externalLink xmlns="${NS}"><externalBook xmlns:r="${NS_R}" r:id="rId1">
<sheetNames><sheetName val="Kosong"/><sheetName val="DATABASE"/></sheetNames>
<sheetDataSet>
<sheetData sheetId="0"/>
<sheetData sheetId="1">
<row r="32"><cell r="K32"><v>931</v></cell><cell r="L32" t="str"><v>a &amp; b</v></cell></row>
<row r="33"><cell r="K33" t="e"><v>#N/A</v></cell><cell r="L33" t="b"><v>1</v></cell><cell r="M33"/><cell r="N33" t="s"><v>5</v></cell></row>
</sheetData>
</sheetDataSet></externalBook></externalLink>`;

const LINK_ALAT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<externalLink xmlns="${NS}"><externalBook xmlns:r="${NS_R}" r:id="rId1">
<sheetNames><sheetName val="Data Alat"/></sheetNames>
<sheetDataSet><sheetData sheetId="0"><row r="1"><cell r="A1" t="str"><v>alat-1</v></cell></row></sheetData></sheetDataSet>
</externalBook></externalLink>`;

/**
 * Urutan <externalReferences> sengaja dibalik terhadap nomor berkas: `[1]` = externalLink2.xml (DATABASE),
 * `[2]` = externalLink1.xml (Data Alat). Pemetaan harus mengikuti urutan itu, bukan nomor berkas.
 */
function buatXlsxTautanLuar(): Uint8Array {
    return zipTanpaKompresi({
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}" xmlns:r="${NS_R}"><sheets><sheet name="HITUNG" sheetId="1" r:id="rId1"/></sheets>`
            + '<externalReferences><externalReference r:id="rId3"/><externalReference r:id="rId2"/></externalReferences>'
            + '<definedNames>'
            + '<definedName name="Barometer_Tekanan">[1]DATABASE!$K$32:$K$40</definedName>'
            + '<definedName name="Ref_Alat">\'[2]Data Alat\'!$A$1</definedName>'
            + '<definedName name="Tanpa_Cache">[2]Lain!$A$1</definedName>'
            + '<definedName name="Lokal">HITUNG!$A$1</definedName>'
            + '</definedNames></workbook>',
        'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="${NS_R}/worksheet" Target="worksheets/sheet1.xml"/>`
            + `<Relationship Id="rId2" Type="${NS_R}/externalLink" Target="externalLinks/externalLink1.xml"/>`
            + `<Relationship Id="rId3" Type="${NS_R}/externalLink" Target="externalLinks/externalLink2.xml"/></Relationships>`,
        'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${NS}"><sheetData>`
            + '<row r="1"><c r="A1"><f>SUM([1]DATABASE!K32:K33)+1</f><v>932</v></c></row>'
            + '<row r="2"><c r="A2" t="str"><f>"[1]DATABASE!A1 di dalam teks"&amp;\'[2]Data Alat\'!A1</f><v>x</v></c></row>'
            + '<row r="3"><c r="A3"><f>[2]Lain!A1</f><v>0</v></c></row>'
            + '<row r="4"><c r="A4"><f>Barometer_Tekanan</f><v>931</v></c></row>'
            + '</sheetData></worksheet>',
        'xl/externalLinks/externalLink1.xml': LINK_ALAT,
        'xl/externalLinks/externalLink2.xml': LINK_DATABASE,
    });
}

async function imporOk(bytes: Uint8Array): Promise<ImporBerhasil> {
    const hasil = await imporBytes({ nama: 'tautan.xlsx', bytes });
    if (hasil.status !== 'ok') throw new Error(`import gagal: ${hasil.status} ${'pesan' in hasil ? hasil.pesan : ''}`);
    return hasil;
}

function namaTerdefinisi(h: ImporBerhasil): Record<string, { name: string; formulaOrRefString: string }> {
    const sumber = h.data.resources?.find((r) => r.name === 'SHEET_DEFINED_NAME_PLUGIN');
    return sumber ? JSON.parse(sumber.data as string) : {};
}

// ---------------------------------------------------------------------------------------------

describe('read external link cache', () => {
    it('reads every cell type as stored, skips empty cells, empty sheets and unreadable types', () => {
        const t = bacaTautanLuarXml(LINK_DATABASE, 7);
        expect(t.nomor).toBe(7);
        expect(t.lembar.map((l) => l.nama)).toEqual(['DATABASE']);
        expect(t.lembar[0].sel).toEqual([
            { baris: 31, kolom: 10, nilai: { jenis: 'angka', nilai: 931 } },
            { baris: 31, kolom: 11, nilai: { jenis: 'teks', nilai: 'a & b' } },
            { baris: 32, kolom: 10, nilai: { jenis: 'galat', nilai: '#N/A' } },
            { baris: 32, kolom: 11, nilai: { jenis: 'boolean', nilai: true } },
        ]);
        // N33 (t="s") has no shared string table to resolve against: counted, never invented.
        expect(t.selDilewati).toBe(1);
    });

    it('maps [N] by the order of <externalReferences>, not by the file number', async () => {
        const paket = await bacaInfoPaket(buatXlsxTautanLuar());
        expect(paket?.tautanLuar.map((t) => [t.nomor, t.lembar.map((l) => l.nama)])).toEqual([
            [1, ['DATABASE']],
            [2, ['Data Alat']],
        ]);
    });

    it('a workbook without external links gets an empty list', async () => {
        const paket = await bacaInfoPaket(zipTanpaKompresi({ 'xl/workbook.xml': `<workbook xmlns="${NS}"><sheets/></workbook>` }));
        expect(paket?.tautanLuar).toEqual([]);
    });
});

describe('rewrite external references', () => {
    const peta = new Map([
        ['1|database', '_LUAR1_DATABASE'],
        ['2|data alat', '_LUAR2_Data Alat'],
        ['1|o\'brien', '_LUAR1_O_brien'],
    ]);

    it('rewrites quoted and unquoted prefixes and keeps the cell part untouched', () => {
        expect(tulisUlangRujukanLuar('[1]DATABASE!$K$32:$K$40', peta)).toEqual({ teks: '\'_LUAR1_DATABASE\'!$K$32:$K$40', jumlah: 1, sisa: false });
        expect(tulisUlangRujukanLuar('\'[2]Data Alat\'!A1+[1]database!B2', peta).teks).toBe('\'_LUAR2_Data Alat\'!A1+\'_LUAR1_DATABASE\'!B2');
        expect(tulisUlangRujukanLuar('\'[1]O\'\'Brien\'!A1', peta).teks).toBe('\'_LUAR1_O_brien\'!A1');
    });

    it('leaves string literals alone', () => {
        const r = tulisUlangRujukanLuar('"[1]DATABASE!A1"&[1]DATABASE!A1', peta);
        expect(r.teks).toBe('"[1]DATABASE!A1"&\'_LUAR1_DATABASE\'!A1');
        expect(r).toMatchObject({ jumlah: 1, sisa: false });
        expect(tulisUlangRujukanLuar('"[1]DATABASE!A1"', peta)).toEqual({ teks: '"[1]DATABASE!A1"', jumlah: 0, sisa: false });
    });

    it('reports what it could not map instead of guessing', () => {
        expect(tulisUlangRujukanLuar('[2]Lain!A1', peta)).toEqual({ teks: '[2]Lain!A1', jumlah: 0, sisa: true });
        expect(tulisUlangRujukanLuar('[1]DATABASE!A1+[3]X!A1', peta)).toMatchObject({ jumlah: 1, sisa: true });
        expect(tulisUlangRujukanLuar('SUM(A1:A3)', peta)).toEqual({ teks: 'SUM(A1:A3)', jumlah: 0, sisa: false });
    });
});

describe('build hidden cache sheets', () => {
    const tautan = (nama: string, nomor = 1) => ({
        nomor,
        lembar: [{ nama, sel: [{ baris: 0, kolom: 0, nilai: { jenis: 'angka' as const, nilai: 1 } }] }],
        selDilewati: 0,
    });

    it('sanitises forbidden characters, honours the 31 character limit and avoids name clashes', () => {
        const panjang = 'Lembar dengan nama yang sangat panjang sekali';
        const r = bangunTautanLuar([tautan('A/B:C?*[x]'), tautan(`${panjang} 1`, 2), tautan(`${panjang} 2`, 2)], {
            idBuku: 'b',
            namaAda: ['_luar1_a_b_c___x_'],
            date1904: false,
        });
        const nama = r.lembar.map((l) => l.nama);
        expect(nama[0]).toBe('_LUAR1_A_B_C___x_~2'); // existing sheet (case-insensitive) already has the plain name
        expect(nama.every((n) => n.length <= 31)).toBe(true);
        expect(new Set(nama.map((n) => n.toLowerCase())).size).toBe(3);
        expect(nama.join('')).not.toMatch(/[\\/?*[\]:]/);
        expect(r.lembar.every((l) => l.data.hidden === WorksheetHiddenState.HIDDEN)).toBe(true);
    });

    it('converts ISO dates to a serial number and counts cells it cannot convert', () => {
        const r = bangunTautanLuar(
            [{
                nomor: 1,
                lembar: [{
                    nama: 'T',
                    sel: [
                        { baris: 0, kolom: 0, nilai: { jenis: 'tanggal', nilai: '2025-01-02T00:00:00' } },
                        { baris: 1, kolom: 0, nilai: { jenis: 'tanggal', nilai: 'bukan tanggal' } },
                    ],
                }],
                selDilewati: 2,
            }],
            { idBuku: 'b', namaAda: [], date1904: false }
        );
        expect(r.lembar[0].data.cellData?.[0]?.[0]).toEqual({ v: 45659, t: CellValueType.NUMBER });
        expect(r.lembar[0].data.cellData?.[1]).toBeUndefined();
        expect(r.selCache).toBe(1);
        expect(r.selDilewati).toBe(3);
    });
});

describe('import with external links', () => {
    it('adds hidden cache sheets with the cached values as they are in the file', async () => {
        const h = await imporOk(buatXlsxTautanLuar());
        const { sheets, sheetOrder } = h.data;
        expect(sheetOrder).toHaveLength(3);
        const [asli, luar1, luar2] = sheetOrder.map((id) => sheets[id]);
        expect(asli.name).toBe('HITUNG');
        expect(luar1.name).toBe('_LUAR1_DATABASE');
        expect(luar2.name).toBe('_LUAR2_Data Alat');
        expect(luar1.hidden).toBe(WorksheetHiddenState.HIDDEN);
        expect(luar2.hidden).toBe(WorksheetHiddenState.HIDDEN);

        expect(luar1.cellData?.[31]?.[10]).toEqual({ v: 931, t: CellValueType.NUMBER });
        expect(luar1.cellData?.[31]?.[11]).toEqual({ v: 'a & b', t: CellValueType.STRING });
        expect(luar1.cellData?.[32]?.[10]).toEqual({ v: '#N/A', t: CellValueType.STRING });
        expect(luar1.cellData?.[32]?.[11]).toEqual({ v: 1, t: CellValueType.BOOLEAN });
        expect(luar1.cellData?.[32]?.[12]).toBeUndefined(); // empty cell in the cache stays empty
        expect(luar1.cellData?.[32]?.[13]).toBeUndefined(); // shared string: never invented
        const sel = Object.values(luar1.cellData ?? {}).reduce((n, baris) => n + Object.keys(baris).length, 0);
        expect(sel).toBe(4);
        expect(luar2.cellData?.[0]?.[0]).toEqual({ v: 'alat-1', t: CellValueType.STRING });
        // cache sheets contain values only, never formulas
        for (const l of [luar1, luar2]) {
            const semua = Object.values(l.cellData ?? {}).flatMap((b) => Object.values(b) as ICellData[]);
            expect(semua.some((c) => c.f !== undefined)).toBe(false);
        }
    });

    it('rewrites defined names and cell formulas; what has no cache is left as it was', async () => {
        const h = await imporOk(buatXlsxTautanLuar());
        const nama = Object.values(namaTerdefinisi(h)).map((d) => [d.name, d.formulaOrRefString]);
        expect(nama).toEqual([
            ['Barometer_Tekanan', '\'_LUAR1_DATABASE\'!$K$32:$K$40'],
            ['Ref_Alat', '\'_LUAR2_Data Alat\'!$A$1'],
            ['Lokal', 'HITUNG!$A$1'],
        ]);
        const asli = h.data.sheets[h.data.sheetOrder[0]];
        expect(asli.cellData?.[0]?.[0]?.f).toBe('=SUM(\'_LUAR1_DATABASE\'!K32:K33)+1');
        expect(asli.cellData?.[1]?.[0]?.f).toBe('="[1]DATABASE!A1 di dalam teks"&\'_LUAR2_Data Alat\'!A1');
        expect(asli.cellData?.[2]?.[0]?.f).toBe('=[2]Lain!A1');
        expect(asli.cellData?.[3]?.[0]?.f).toBe('=Barometer_Tekanan');
        // cached results of the original formulas are untouched
        expect(asli.cellData?.[0]?.[0]?.v).toBe(932);
    });

    it('reports the counts in the summary without counting cache sheets as workbook sheets', async () => {
        const h = await imporOk(buatXlsxTautanLuar());
        expect(h.ringkasan.jumlahLembar).toBe(1);
        expect(h.ringkasan.lembarTersembunyi).toBe(0);
        expect(h.ringkasan.namaTerdefinisi).toBe(3);
        // 2 names + 2 cell prefixes (A1 and A2; the literal inside A2 is not counted) = 4
        expect(h.ringkasan.tautanLuar).toEqual({ lembarCache: 2, selCache: 5, rujukanDitulis: 4, rumusTersisa: 1 });
        const kode = (daftar: { kode: string; jumlah: number }[]) => Object.fromEntries(daftar.map((f) => [f.kode, f.jumlah]));
        expect(kode(h.ringkasan.disederhanakan)['tautan-luar-cache']).toBe(4);
        expect(kode(h.ringkasan.tidakTerbawa)['tautan-luar-tersisa']).toBe(1);
        expect(kode(h.ringkasan.tidakTerbawa)['nama-dilewati']).toBe(1); // Tanpa_Cache
        expect(kode(h.ringkasan.tidakTerbawa)['tautan-luar']).toBe(2);
    });
});
