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

import { deflateRawSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import type { ImporBerhasil } from '../impor';
import { imporBytes } from '../impor';
import { bacaFiturKaya, bacaRentang, BATAS_JUMLAH_GAMBAR, urlAman } from '../kaya';
import { bacaPaletTema } from '../warna';
import { crc32 } from '../zip-tulis';

vi.setConfig({ testTimeout: 60_000 });

const enc = new TextEncoder();

/** Zip sederhana (tanpa kompresi) untuk bahan uji. */
/** `deflate`: simpan terkompresi (metode 8). `ukuranPalsu`: ukuran asli yang ditulis di header (bisa dipalsukan, seperti bom ZIP). */
interface OpsiEntri { deflate?: boolean; ukuranPalsu?: number }

function buatZip(entri: Array<[string, Uint8Array | string, OpsiEntri?]>): Uint8Array {
    const bagian: Uint8Array[] = [];
    const pusat: Uint8Array[] = [];
    let pos = 0;
    for (const [nama, isi, opsi] of entri) {
        const mentah = typeof isi === 'string' ? enc.encode(isi) : isi;
        const data = opsi?.deflate ? new Uint8Array(deflateRawSync(mentah)) : mentah;
        const ukuranAsli = opsi?.ukuranPalsu ?? mentah.length;
        const n = enc.encode(nama);
        const h = new Uint8Array(30 + n.length);
        const v = new DataView(h.buffer);
        v.setUint32(0, 0x04034B50, true);
        v.setUint16(4, 20, true);
        v.setUint16(8, opsi?.deflate ? 8 : 0, true);
        v.setUint32(14, crc32(mentah), true);
        v.setUint32(18, data.length, true);
        v.setUint32(22, ukuranAsli, true);
        v.setUint16(26, n.length, true);
        h.set(n, 30);
        const c = new Uint8Array(46 + n.length);
        const w = new DataView(c.buffer);
        w.setUint32(0, 0x02014B50, true);
        w.setUint16(4, 20, true);
        w.setUint16(6, 20, true);
        w.setUint16(10, opsi?.deflate ? 8 : 0, true);
        w.setUint32(16, crc32(mentah), true);
        w.setUint32(20, data.length, true);
        w.setUint32(24, ukuranAsli, true);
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
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
<dxfs count="2">
<dxf><font><b/><color rgb="FF9C0006"/></font><fill><patternFill><bgColor rgb="FFFFC7CE"/></patternFill></fill></dxf>
<dxf><font><i/><color rgb="FF006100"/></font><fill><patternFill patternType="solid"><fgColor rgb="FF000000"/><bgColor rgb="FFC6EFCE"/></patternFill></fill></dxf>
</dxfs>
</styleSheet>`;

const TIPE_KONTEN = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Default Extension="emf" ContentType="image/x-emf"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
<Override PartName="/xl/comments1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>
</Types>`;

interface OpsiBerkas {
    /** Isi <sheet1>: elemen sesudah sheetData, mis. conditionalFormatting, dataValidations, hyperlinks, drawing. */
    sesudahData?: string;
    data?: string;
    rels?: string;
    drawing?: string;
    drawingRels?: string;
    komentar?: string;
    tambahan?: Array<[string, Uint8Array | string, OpsiEntri?]>;
    namaLembar1?: string;
    /** Ganti isi lembar 1 seluruhnya (untuk bahan uji yang sengaja dirusak). */
    lembar1?: string;
}

function buatXlsx(o: OpsiBerkas): Uint8Array {
    const data = o.data ?? '<row r="1"><c r="A1" t="inlineStr"><is><t>teks</t></is></c><c r="B1"><v>5</v></c></row><row r="2"><c r="A2"><v>10</v></c></row>';
    const entri: Array<[string, Uint8Array | string, OpsiEntri?]> = [
        ['[Content_Types].xml', TIPE_KONTEN],
        ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
        ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook ${NS}><sheets><sheet name="${o.namaLembar1 ?? 'Data'}" sheetId="1" r:id="rId1"/><sheet name="Lain" sheetId="2" r:id="rId2"/></sheets></workbook>`],
        ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
        ['xl/styles.xml', STYLES],
        ['xl/worksheets/sheet1.xml', o.lembar1 ?? `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData>${data}</sheetData>${o.sesudahData ?? ''}</worksheet>`],
        ['xl/worksheets/sheet2.xml', `<?xml version="1.0" encoding="UTF-8"?><worksheet ${NS}><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`],
    ];
    if (o.rels) entri.push(['xl/worksheets/_rels/sheet1.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${o.rels}</Relationships>`]);
    if (o.drawing) entri.push(['xl/drawings/drawing1.xml', `<?xml version="1.0" encoding="UTF-8"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}">${o.drawing}</xdr:wsDr>`]);
    if (o.drawingRels) entri.push(['xl/drawings/_rels/drawing1.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${o.drawingRels}</Relationships>`]);
    if (o.komentar) entri.push(['xl/comments1.xml', o.komentar]);
    entri.push(...(o.tambahan ?? []));
    return buatZip(entri);
}

async function impor(o: OpsiBerkas): Promise<ImporBerhasil> {
    const h = await imporBytes({ nama: 'uji.xlsx', bytes: buatXlsx(o) });
    if (h.status !== 'ok') throw new Error(`impor gagal: ${h.status === 'galat' ? h.pesan : h.status}`);
    return h;
}

function sumber<T>(h: ImporBerhasil, nama: string): Record<string, T> | undefined {
    const r = h.data.resources?.find((x) => x.name === nama);
    return r ? JSON.parse(r.data as string) as Record<string, T> : undefined;
}

const SID = (h: ImporBerhasil, urut = 1) => `${h.data.id}-sheet-${urut}`;

interface Aturan { cfId: string; ranges: unknown[]; stopIfTrue: boolean; rule: Record<string, unknown> }

async function kondisional(xml: string): Promise<{ h: ImporBerhasil; aturan: Aturan[] }> {
    const h = await impor({ sesudahData: xml });
    const peta = sumber<Aturan[]>(h, 'SHEET_CONDITIONAL_FORMATTING_PLUGIN');
    return { h, aturan: peta?.[SID(h)] ?? [] };
}

describe('format bersyarat dari XML', () => {
    it('memetakan cellIs angka dan teks, expression, dan gaya dxf', async () => {
        const { aturan } = await kondisional(
            '<conditionalFormatting sqref="B1:B9"><cfRule type="cellIs" dxfId="0" priority="2" operator="greaterThan"><formula>5</formula></cfRule>'
            + '<cfRule type="cellIs" dxfId="1" priority="1" operator="between"><formula>1</formula><formula>3</formula></cfRule></conditionalFormatting>'
            + '<conditionalFormatting sqref="A1"><cfRule type="cellIs" dxfId="0" priority="3" operator="equal"><formula>"SAYA ""X"""</formula></cfRule>'
            + '<cfRule type="expression" dxfId="1" priority="4" stopIfTrue="1"><formula>$B1&gt;_xlfn.IFS(1,2)</formula></cfRule></conditionalFormatting>'
        );
        // Urut menurut prioritas Excel (1, 2, 3, 4).
        expect(aturan.map((a) => a.rule.subType)).toEqual(['number', 'number', 'text', 'formula']);
        expect(aturan[0].rule).toMatchObject({ operator: 'between', value: [1, 3], style: { it: 1, cl: { rgb: '#006100' }, bg: { rgb: '#C6EFCE' } } });
        expect(aturan[1].rule).toMatchObject({ operator: 'greaterThan', value: 5, style: { bl: 1, cl: { rgb: '#9C0006' }, bg: { rgb: '#FFC7CE' } } });
        expect(aturan[2].rule).toMatchObject({ operator: 'equal', value: 'SAYA "X"' });
        expect(aturan[3].rule.value).toBe('=$B1>IFS(1,2)');
        expect(aturan[3].stopIfTrue).toBe(true);
        expect(aturan[1].ranges).toEqual([{ startRow: 0, endRow: 8, startColumn: 1, endColumn: 1 }]);
    });

    it('cellIs dengan rujukan sel menjadi rumus relatif ke sudut kiri-atas rentang', async () => {
        const { aturan } = await kondisional('<conditionalFormatting sqref="C3:D5"><cfRule type="cellIs" dxfId="0" priority="1" operator="lessThanOrEqual"><formula>$A$1</formula></cfRule></conditionalFormatting>');
        expect(aturan[0].rule).toMatchObject({ subType: 'formula', value: '=C3<=$A$1' });
    });

    it('memetakan colorScale, dataBar, ikon, top/bottom, duplikat/unik, teks, dan rata-rata', async () => {
        const { h, aturan } = await kondisional(
            '<conditionalFormatting sqref="A1:A9">'
            + '<cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/><color rgb="FFF8696B"/><color rgb="FFFFEB84"/><color rgb="FF63BE7B"/></colorScale></cfRule>'
            + '<cfRule type="dataBar" priority="2"><dataBar showValue="0"><cfvo type="min"/><cfvo type="num" val="100"/><color rgb="FF638EC6"/></dataBar></cfRule>'
            + '<cfRule type="iconSet" priority="3"><iconSet iconSet="3Arrows"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet></cfRule>'
            + '<cfRule type="top10" dxfId="0" priority="4" rank="3" bottom="1" percent="1"/>'
            + '<cfRule type="duplicateValues" dxfId="0" priority="5"/>'
            + '<cfRule type="uniqueValues" dxfId="1" priority="6"/>'
            + '<cfRule type="containsText" dxfId="0" priority="7" operator="containsText" text="lulus"><formula>NOT(ISERROR(SEARCH("lulus",A1)))</formula></cfRule>'
            + '<cfRule type="beginsWith" dxfId="0" priority="8" operator="beginsWith" text="PT"><formula>LEFT(A1,2)="PT"</formula></cfRule>'
            + '<cfRule type="aboveAverage" dxfId="0" priority="9" aboveAverage="0" equalAverage="1"/>'
            + '<cfRule type="aboveAverage" dxfId="0" priority="10" stdDev="2"/>'
            + '<cfRule type="timePeriod" dxfId="0" priority="11" timePeriod="last7Days"><formula>AND(TODAY()-A1&lt;=6,A1&lt;=TODAY())</formula></cfRule>'
            + '</conditionalFormatting>'
        );
        const r = aturan.map((a) => a.rule);
        expect(r[0]).toEqual({
            type: 'colorScale',
            config: [
                { index: 0, color: '#F8696B', value: { type: 'min' } },
                { index: 1, color: '#FFEB84', value: { type: 'percentile', value: 50 } },
                { index: 2, color: '#63BE7B', value: { type: 'max' } },
            ],
        });
        expect(r[1]).toMatchObject({ type: 'dataBar', isShowValue: false, config: { min: { type: 'min' }, max: { type: 'num', value: 100 }, positiveColor: '#638EC6' } });
        // Ikon: butir pertama Univer = ikon terbaik = ambang tertinggi Excel (67).
        expect(r[2]).toMatchObject({ type: 'iconSet', isShowValue: true });
        expect((r[2].config as Array<{ iconId: string; value: { value: number }; operator: string }>).map((c) => [c.iconId, c.value.value, c.operator]))
            .toEqual([['0', 67, 'greaterThanOrEqual'], ['1', 33, 'greaterThanOrEqual'], ['2', 0, 'lessThanOrEqual']]);
        expect(r[3]).toMatchObject({ subType: 'rank', isBottom: true, isPercent: true, value: 3 });
        expect(r[4].subType).toBe('duplicateValues');
        expect(r[5].subType).toBe('uniqueValues');
        expect(r[6]).toMatchObject({ subType: 'text', operator: 'containsText', value: 'lulus' });
        expect(r[7]).toMatchObject({ subType: 'text', operator: 'beginsWith', value: 'PT' });
        expect(r[8]).toMatchObject({ subType: 'average', operator: 'lessThanOrEqual' });
        expect(r[9]).toMatchObject({ subType: 'timePeriod', operator: 'last7Days' });
        // stdDev tidak didukung: dilewati dan dihitung.
        expect(aturan).toHaveLength(10);
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'kondisional')?.jumlah).toBe(10);
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'kondisional')?.jumlah).toBe(1);
    });

    it('containsText tanpa atribut text (ExcelJS) dipakai lewat rumusnya', async () => {
        const { aturan } = await kondisional('<conditionalFormatting sqref="E2:E9"><cfRule type="containsText" dxfId="1" priority="1"><formula>NOT(ISERROR(SEARCH(&quot;WARN&quot;,E2)))</formula></cfRule></conditionalFormatting>');
        expect(aturan[0].rule).toMatchObject({ subType: 'formula', value: '=NOT(ISERROR(SEARCH("WARN",E2)))' });
    });

    it('aturan di blok x14 tidak dibaca tetapi dihitung sebagai belum didukung', async () => {
        const { h, aturan } = await kondisional('<extLst><ext uri="x"><x14:conditionalFormattings><x14:conditionalFormatting><x14:cfRule type="cellIs" id="{1}" operator="equal"><xm:f>1</xm:f></x14:cfRule><x14:cfRule type="dataBar" id="{2}"/></x14:conditionalFormatting></x14:conditionalFormattings></ext></extLst>');
        expect(aturan).toEqual([]);
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'kondisional')?.jumlah).toBe(1);
    });
});

type Validasi = Record<string, unknown>;

async function validasi(xml: string, tambahan?: Partial<OpsiBerkas>): Promise<{ h: ImporBerhasil; aturan: Validasi[] }> {
    const h = await impor({ sesudahData: xml, ...tambahan });
    return { h, aturan: sumber<Validasi[]>(h, 'SHEET_DATA_VALIDATION_PLUGIN')?.[SID(h)] ?? [] };
}

describe('validasi data dari XML', () => {
    it('memetakan list literal, list rujukan, whole, decimal, date, textLength, custom beserta pesan', async () => {
        const { aturan, h } = await validasi(
            '<dataValidations count="7">'
            + '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Salah" error="Pilih dari daftar" promptTitle="Info" prompt="Pilih satu" sqref="A1:A3"><formula1>"Ya,Tidak,&lt;b&gt;"</formula1></dataValidation>'
            + '<dataValidation type="list" showDropDown="1" sqref="B1"><formula1>$D$1:$D$4</formula1></dataValidation>'
            + '<dataValidation type="whole" operator="between" errorStyle="warning" sqref="C1"><formula1>1</formula1><formula2>10</formula2></dataValidation>'
            + '<dataValidation type="decimal" operator="greaterThan" sqref="C2"><formula1>0.5</formula1></dataValidation>'
            + '<dataValidation type="date" operator="greaterThanOrEqual" errorStyle="information" sqref="C3"><formula1>45000</formula1></dataValidation>'
            + '<dataValidation type="textLength" operator="lessThanOrEqual" sqref="C4"><formula1>$E$1</formula1></dataValidation>'
            + '<dataValidation type="custom" sqref="C5"><formula1>ISNUMBER(C5)</formula1></dataValidation>'
            + '</dataValidations>'
        );
        expect(aturan).toHaveLength(7);
        expect(aturan[0]).toMatchObject({
            type: 'list',
            formula1: 'Ya,Tidak,<b>',
            allowBlank: true,
            showErrorMessage: true,
            showInputMessage: true,
            errorTitle: 'Salah',
            error: 'Pilih dari daftar',
            promptTitle: 'Info',
            prompt: 'Pilih satu',
            showDropDown: true,
            ranges: [{ startRow: 0, endRow: 2, startColumn: 0, endColumn: 0 }],
        });
        // Teks pesan dibawa apa adanya; yang merender wajib memakai textContent, bukan innerHTML.
        expect(aturan[1]).toMatchObject({ type: 'list', formula1: '=$D$1:$D$4', showDropDown: false });
        expect(aturan[2]).toMatchObject({ type: 'whole', operator: 'between', formula1: '1', formula2: '10', errorStyle: 2 });
        expect(aturan[3]).toMatchObject({ type: 'decimal', operator: 'greaterThan', formula1: '0.5' });
        expect(aturan[4]).toMatchObject({ type: 'date', operator: 'greaterThanOrEqual', formula1: '45000', errorStyle: 0 });
        expect(aturan[5]).toMatchObject({ type: 'textLength', operator: 'lessThanOrEqual', formula1: '=$E$1' });
        expect(aturan[6]).toMatchObject({ type: 'custom', formula1: '=ISNUMBER(C5)' });
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'validasi')?.jumlah).toBe(7);
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'validasi')).toBeUndefined();
    });

    it('membaca daftar yang merujuk lembar lain dari blok x14 dan melewati tipe tak dikenal', async () => {
        const { aturan, h } = await validasi(
            '<dataValidations count="1"><dataValidation type="time" operator="between" sqref="A1"><formula1>0.1</formula1><formula2>0.2</formula2></dataValidation></dataValidations>'
            + '<extLst><ext uri="{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}"><x14:dataValidations count="1"><x14:dataValidation type="list" allowBlank="1" showErrorMessage="1">'
            + '<x14:formula1><xm:f>Lain!$A$1:$A$5</xm:f></x14:formula1><xm:sqref>E1:E4</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst>'
        );
        expect(aturan).toHaveLength(1);
        expect(aturan[0]).toMatchObject({ type: 'list', formula1: '=Lain!$A$1:$A$5', ranges: [{ startRow: 0, endRow: 3, startColumn: 4, endColumn: 4 }] });
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'validasi')?.jumlah).toBe(1);
    });
});

interface Sel { v?: unknown; t?: number; p?: { body: { dataStream: string; customRanges: Array<{ startIndex: number; endIndex: number; rangeType: number; properties: { url: string } }> } } }

const REL_LUAR = (id: string, target: string) => `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${target}" TargetMode="External"/>`;

describe('hyperlink dari XML', () => {
    it('membawa tautan luar dan internal sebagai rentang hyperlink di sel teks', async () => {
        const h = await impor({
            sesudahData: '<hyperlinks><hyperlink ref="A1" r:id="rId1" tooltip="Buka"/><hyperlink ref="A2" location="\'Lain\'!A1" display="ke Lain"/></hyperlinks>',
            rels: REL_LUAR('rId1', 'https://contoh.id/a?x=1&amp;y=2'),
            data: '<row r="1"><c r="A1" t="inlineStr"><is><t>situs</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>lembar</t></is></c></row>',
        });
        const sel = h.data.sheets[SID(h)].cellData as unknown as Record<number, Record<number, Sel>>;
        expect(sel[0][0].v).toBe('situs');
        expect(sel[0][0].p?.body.dataStream).toBe('situs\r\n');
        expect(sel[0][0].p?.body.customRanges[0]).toMatchObject({ startIndex: 0, endIndex: 4, rangeType: 0, properties: { url: 'https://contoh.id/a?x=1&y=2' } });
        expect(sel[1][0].p?.body.customRanges[0].properties.url).toBe(`#gid=${SID(h, 2)}&range=A1`);
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'tautan')?.jumlah).toBe(2);
    });

    it('tujuan dalam lembar yang ditulis sebagai target luar "#Lembar!A1" tetap jadi tautan internal', async () => {
        const h = await impor({
            sesudahData: '<hyperlinks><hyperlink ref="A1" r:id="rId1" location="#Lain!A2"/><hyperlink ref="A2" r:id="rId2"/></hyperlinks>',
            rels: REL_LUAR('rId1', '#Lain!A2') + REL_LUAR('rId2', '#Lain!B1'),
            data: '<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>b</t></is></c></row>',
        });
        const sel = h.data.sheets[SID(h)].cellData as unknown as Record<number, Record<number, Sel>>;
        expect(sel[0][0].p?.body.customRanges[0].properties.url).toBe(`#gid=${SID(h, 2)}&range=A2`);
        expect(sel[1][0].p?.body.customRanges[0].properties.url).toBe(`#gid=${SID(h, 2)}&range=B1`);
    });

    it('menolak javascript:, data:, file:, jalur lokal, tujuan yang tidak ada, dan sel kosong', async () => {
        const h = await impor({
            sesudahData: '<hyperlinks><hyperlink ref="A1" r:id="rId1"/><hyperlink ref="A2" r:id="rId2"/><hyperlink ref="A3" r:id="rId3"/><hyperlink ref="A4" r:id="rId4"/><hyperlink ref="C9" r:id="rId5"/><hyperlink ref="A5" location="TidakAda!A1"/></hyperlinks>',
            rels: [
                REL_LUAR('rId1', 'javascript:alert(1)'),
                REL_LUAR('rId2', 'data:text/html;base64,AAAA'),
                REL_LUAR('rId3', 'file:///C:/rahasia.xlsx'),
                REL_LUAR('rId4', '..\\\\lain.xlsx'),
                REL_LUAR('rId5', 'https://aman.id'),
            ].join(''),
            data: ['A1', 'A2', 'A3', 'A4', 'A5'].map((a, i) => `<row r="${i + 1}"><c r="${a}" t="inlineStr"><is><t>x${i}</t></is></c>${i === 0 ? '<c r="B1"><v>5</v></c>' : ''}</row>`).join(''),
        });
        const sel = h.data.sheets[SID(h)].cellData as unknown as Record<number, Record<number, Sel>>;
        for (const r of [0, 1, 2, 3, 4]) expect(sel[r][0].p).toBeUndefined();
        // C9 punya URL aman tetapi selnya kosong: tidak ada teks untuk dijadikan tautan.
        expect(sel[8]?.[2]).toBeUndefined();
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'tautan')).toBeUndefined();
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'tautan')?.jumlah).toBe(6);
    });

    it('urlAman hanya meloloskan http, https, mailto', () => {
        expect(urlAman('https://a.id')).toBe(true);
        expect(urlAman('HTTP://a.id/x?y=1#z')).toBe(true);
        expect(urlAman('mailto:a@b.id')).toBe(true);
        for (const buruk of ['javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'file:///c:/a', 'vbscript:x', '//evil.id', 'a.xlsx', 'https://a b', 'https://a\u0000b', '']) {
            expect(urlAman(buruk)).toBe(false);
        }
    });
});

describe('catatan sel dari XML', () => {
    const KOMENTAR = '<?xml version="1.0"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Budi</author><author>Sari</author></authors><commentList>'
        + '<comment ref="B1" authorId="0"><text><r><rPr><b/></rPr><t>Budi:</t></r><r><t xml:space="preserve">\nCek ulang &lt;script&gt;</t></r></text></comment>'
        + '<comment ref="A2" authorId="1"><text><t>Satu baris</t></text></comment></commentList></comments>';

    it('membawa teks dan penulis, sebagai teks polos', async () => {
        const h = await impor({
            sesudahData: '<legacyDrawing r:id="rId9"/>',
            rels: `<Relationship Id="rId1" Type="${REL}/comments" Target="../comments1.xml"/>`,
            komentar: KOMENTAR,
        });
        const catatan = sumber<Record<number, Record<number, { note: string; row: number; col: number; show: boolean }>>>(h, 'SHEET_NOTE_PLUGIN')?.[SID(h)];
        expect(catatan?.[0][1]).toMatchObject({ row: 0, col: 1, show: false, note: 'Budi:\nCek ulang <script>' });
        // Penulis belum ada di teks: ditambahkan di depan.
        expect(catatan?.[1][0].note).toBe('Sari:\nSatu baris');
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'catatan')?.jumlah).toBe(2);
    });
});

describe('gambar dari XML', () => {
    const JANGKAR_DUA = '<xdr:twoCellAnchor><xdr:from><xdr:col>2</xdr:col><xdr:colOff>95250</xdr:colOff><xdr:row>3</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>4</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>6</xdr:row><xdr:rowOff>9525</xdr:rowOff></xdr:to>'
        + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
    const JANGKAR_SATU = '<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>10</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="952500" cy="476250"/>'
        + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="3" name="Cap"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId2"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>';
    const JANGKAR_EMF = '<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>'
        + '<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="4" name="Vektor"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId3"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
    const BENTUK = '<xdr:twoCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:sp><xdr:nvSpPr><xdr:cNvPr id="5" name="Kotak"/></xdr:nvSpPr></xdr:sp><xdr:clientData/></xdr:twoCellAnchor>';

    it('membawa png dua-sel dan satu-sel; emf dan bentuk dilewati dan dihitung', async () => {
        const h = await impor({
            sesudahData: '<drawing r:id="rId1"/>',
            rels: `<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`,
            drawing: JANGKAR_DUA + JANGKAR_SATU + JANGKAR_EMF + BENTUK,
            drawingRels: `<Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/><Relationship Id="rId2" Type="${REL}/image" Target="../media/image2.png"/><Relationship Id="rId3" Type="${REL}/image" Target="../media/image3.emf"/>`,
            tambahan: [['xl/media/image1.png', PNG], ['xl/media/image2.png', PNG], ['xl/media/image3.emf', new Uint8Array([1, 0, 0, 0])]],
        });
        const peta = sumber<{ data: Record<string, Record<string, unknown>>; order: string[] }>(h, 'SHEET_DRAWING_PLUGIN')?.[SID(h)];
        expect(peta?.order).toHaveLength(2);
        const [a, b] = peta!.order.map((id) => peta!.data[id]);
        expect(a).toMatchObject({
            drawingType: 0,
            imageSourceType: 'BASE64',
            anchorType: '1',
            name: 'Logo',
            unitId: h.data.id,
            subUnitId: SID(h),
            sheetTransform: { from: { column: 2, columnOffset: 10, row: 3, rowOffset: 0 }, to: { column: 4, columnOffset: 0, row: 6, rowOffset: 1 } },
        });
        expect(String(a.source).startsWith('data:image/png;base64,')).toBe(true);
        // Satu-sel: ukuran 100 x 50 px dari A11; kolom bawaan 64 px dan baris 20 px -> berakhir di kolom B (indeks 1), baris 12 (indeks 12).
        expect(b).toMatchObject({ anchorType: '0', name: 'Cap', transform: { left: 0, top: 0, width: 0, height: 0 } });
        const akhir = (b.sheetTransform as { to: { column: number; row: number } }).to;
        expect(akhir.column).toBeGreaterThanOrEqual(1);
        expect(akhir.row).toBeGreaterThanOrEqual(11);
        expect(h.ringkasan.tampil?.find((f) => f.kode === 'gambar')?.jumlah).toBe(2);
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'gambar')?.jumlah).toBe(1);
        expect(h.ringkasan.tidakTerbawa.find((f) => f.kode === 'objek')?.jumlah).toBe(1);
    });
});

describe('bacaRentang', () => {
    it('membaca sel, rentang, kolom penuh, dan baris penuh', () => {
        expect(bacaRentang('B2')).toEqual({ startRow: 1, endRow: 1, startColumn: 1, endColumn: 1 });
        expect(bacaRentang('$A$1:C3')).toEqual({ startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 });
        expect(bacaRentang('C:D')).toMatchObject({ startColumn: 2, endColumn: 3, startRow: 0 });
        expect(bacaRentang('2:3')).toMatchObject({ startRow: 1, endRow: 2, startColumn: 0 });
        expect(bacaRentang('bukan alamat')).toBeNull();
    });
});

describe('pengaman berkas yang sengaja dirusak', () => {
    const bacaLangsung = (o: OpsiBerkas) => bacaFiturKaya({ bytes: buatXlsx(o), tema: bacaPaletTema(null), gayaXml: STYLES });
    const ruangKosong = `<worksheet ${NS}><dimension ref="A1:C10"/><sheetData/>`;

    it('20 ribu elemen tanpa penutup dipindai linear (< 300 ms), bukan kuadratik', async () => {
        const lembar1 = `<?xml version="1.0"?>${ruangKosong}<dataValidations>${'<dataValidation type="list" sqref="A1">'.repeat(20000)}</dataValidations></worksheet>`;
        const mulai = performance.now();
        const hasil = await bacaLangsung({ lembar1 });
        const ms = performance.now() - mulai;
        expect(hasil).not.toBeNull();
        expect(ms).toBeLessThan(300);
        const lembar2 = `<?xml version="1.0"?>${ruangKosong}${'<conditionalFormatting sqref="A1"><cfRule type="cellIs" priority="1" operator="equal">'.repeat(20000)}</worksheet>`;
        const m2 = performance.now();
        await bacaLangsung({ lembar1: lembar2 });
        expect(performance.now() - m2).toBeLessThan(300);
        const lembar3 = `<?xml version="1.0"?>${ruangKosong.replace('<sheetData/>', '')}<sheetData>${'<sheetData>'.repeat(20000)}`;
        const m3 = performance.now();
        await bacaLangsung({ lembar1: lembar3 });
        expect(performance.now() - m3).toBeLessThan(300);
    });

    it('entri XML yang mengembang melewati batas (header dipalsukan) dilewati dan dicatat; impor nilai tetap jalan', async () => {
        // 25 MB nol terkompresi jadi ~25 KB; header mengaku hanya 100 byte.
        const bom = enc.encode(`<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>a</author></authors><commentList>${' '.repeat(25 * 1024 * 1024)}</commentList></comments>`);
        const bytes = buatXlsx({ tambahan: [['xl/comments1.xml', bom, { deflate: true, ukuranPalsu: 100 }]], rels: `<Relationship Id="rId4" Type="${REL}/comments" Target="../comments1.xml"/>` });
        expect(bytes.length).toBeLessThan(200_000);
        const hasil = await bacaFiturKaya({ bytes, tema: bacaPaletTema(null), gayaXml: STYLES });
        expect(hasil?.hitungan.batasDilewati).toBeGreaterThan(0);
        expect(hasil?.lembar.Data.catatan).toEqual([]);
        // Jalur impor penuh: ExcelJS menolak header yang dipalsukan, jadi di sini header jujur; batas tetap bekerja dari ukuran nyata.
        const jujur = buatXlsx({ tambahan: [['xl/comments1.xml', bom, { deflate: true }]], rels: `<Relationship Id="rId4" Type="${REL}/comments" Target="../comments1.xml"/>` });
        const h = await imporBytes({ nama: 'uji.xlsx', bytes: jujur });
        expect(h.status).toBe('ok');
        if (h.status === 'ok') expect(h.ringkasan.tidakTerbawa.some((f) => f.kode === 'batas')).toBe(true);
    });

    it('satu gambar dirujuk 5000 jangkar: dipotong di batas jumlah, base64 satu sumber bersama', async () => {
        const satu = (n: number) => `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${n}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="9525" cy="9525"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${n + 2}" name="g${n}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
        const mulai = performance.now();
        const hasil = await bacaLangsung({
            sesudahData: '<drawing r:id="rId1"/>',
            rels: `<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`,
            drawing: Array.from({ length: 5000 }, (_, i) => satu(i)).join(''),
            drawingRels: `<Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/>`,
            tambahan: [['xl/media/image1.png', PNG]],
        });
        expect(performance.now() - mulai).toBeLessThan(3000);
        expect(hasil?.lembar.Data.gambar).toHaveLength(BATAS_JUMLAH_GAMBAR);
        expect(hasil?.hitungan.batasDilewati).toBeGreaterThan(0);
        const g = hasil!.lembar.Data.gambar;
        expect(g[0].sumber).toBe(g[199].sumber);
    });

    it('sqref penuh dipotong ke area terpakai; baris atau kolom di luar batas Excel ditolak', async () => {
        const hasil = await bacaLangsung({
            lembar1: `<?xml version="1.0"?><worksheet ${NS}><dimension ref="A1:C10"/><sheetData/>`
                + '<conditionalFormatting sqref="A1:XFD1048576"><cfRule type="duplicateValues" dxfId="0" priority="1"/></conditionalFormatting>'
                + '<conditionalFormatting sqref="B:XFD"><cfRule type="duplicateValues" dxfId="0" priority="2"/></conditionalFormatting>'
                + '<conditionalFormatting sqref="A99999999"><cfRule type="duplicateValues" dxfId="0" priority="3"/></conditionalFormatting>'
                + '<conditionalFormatting sqref="XFE1"><cfRule type="duplicateValues" dxfId="0" priority="4"/></conditionalFormatting>'
                + '<conditionalFormatting sqref="5:2000000"><cfRule type="duplicateValues" dxfId="0" priority="5"/></conditionalFormatting>'
                + '</worksheet>',
        });
        const r = hasil!.lembar.Data.kondisional.map((a) => a.ranges);
        expect(r).toEqual([[{ startRow: 0, endRow: 9, startColumn: 0, endColumn: 2 }], [{ startRow: 0, endRow: 9, startColumn: 1, endColumn: 2 }]]);
        expect(hasil!.hitungan.kondisionalDilewati).toBe(3);
        expect(bacaRentang('A1048577')).toBeNull();
        expect(bacaRentang('A1:A1048576')).not.toBeNull();
        expect(bacaRentang('XFD1')).not.toBeNull();
        expect(bacaRentang('XFE1')).toBeNull();
        expect(bacaRentang('1:1048577')).toBeNull();
    });

    it('ekstensi gambar "constructor"/"__proto__" tidak dianggap tipe gambar', async () => {
        const jangkar = '<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="9525" cy="9525"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="x"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>';
        for (const ekstensi of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
            const hasil = await bacaLangsung({
                sesudahData: '<drawing r:id="rId1"/>',
                rels: `<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`,
                drawing: jangkar,
                drawingRels: `<Relationship Id="rId1" Type="${REL}/image" Target="../media/x.${ekstensi}"/>`,
                tambahan: [[`xl/media/x.${ekstensi}`, PNG]],
            });
            expect(hasil?.lembar.Data.gambar).toEqual([]);
            expect(hasil?.hitungan.gambarDilewati).toBe(1);
        }
    });

    it('lembar bernama "__proto__" atau "constructor" tetap ada sebagai kunci biasa', async () => {
        const hasil = await bacaLangsung({ namaLembar1: '__proto__', sesudahData: '<conditionalFormatting sqref="A1"><cfRule type="duplicateValues" dxfId="0" priority="1"/></conditionalFormatting>' });
        expect(Object.keys(hasil!.lembar)).toContain('__proto__');
        expect(Object.getPrototypeOf(hasil!.lembar)).toBeNull();
        expect(Object.getOwnPropertyDescriptor(hasil!.lembar, '__proto__')?.value.kondisional).toHaveLength(1);
        const h2 = await bacaLangsung({ namaLembar1: 'constructor' });
        expect(Object.keys(h2!.lembar)).toContain('constructor');
    });

    it('penanda gambar di luar batas dijepit ke dalam dimensi Excel', async () => {
        const jangkar = '<xdr:twoCellAnchor><xdr:from><xdr:col>-5</xdr:col><xdr:colOff>-9525</xdr:colOff><xdr:row>-1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>99999999</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>99999999</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="x"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>';
        const hasil = await bacaLangsung({
            sesudahData: '<drawing r:id="rId1"/>',
            rels: `<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing1.xml"/>`,
            drawing: jangkar,
            drawingRels: `<Relationship Id="rId1" Type="${REL}/image" Target="../media/image1.png"/>`,
            tambahan: [['xl/media/image1.png', PNG]],
        });
        const g = hasil!.lembar.Data.gambar[0];
        expect(g.dari).toMatchObject({ kolom: 0, barisSel: 0, kolomOffset: 0 });
        expect(g.ke).toMatchObject({ kolom: 16383, barisSel: 1048575 });
    });
});
