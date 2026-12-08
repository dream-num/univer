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
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imporBytes, muatExcelJs } from '../impor';
import { tambalXlsx } from '../tambal';
import { bacaZipPenuh, isiEntri } from '../zip-tulis';

/**
 * Uji pada workbook asli. Berkas pelanggan tidak ada di repo: arahkan SIDIK_UJI_BERKAS ke folder berisi .xlsx/.xlsm
 * yang TIDAK terenkripsi (berkas terenkripsi dilewati). Tanpa variabel itu, uji ini dilewati. SIDIK_UJI_KELUAR (opsional)
 * = folder untuk menyimpan hasil unduhan.
 */
const DIR = process.env.SIDIK_UJI_BERKAS;
const KELUAR = process.env.SIDIK_UJI_KELUAR;
const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const bolehBerubah = new Set(['xl/workbook.xml', '[Content_Types].xml', 'xl/_rels/workbook.xml.rels', 'xl/calcChain.xml']);

describe.skipIf(!DIR || !existsSync(DIR))('tambal pada workbook asli', () => {
    const berkas = DIR && existsSync(DIR) ? readdirSync(DIR).filter((f) => /\.(xlsx|xlsm)$/i.test(f)) : [];
    for (const f of berkas) {
        it(`${f}: ubah satu nilai dan satu rumus, bagian lain identik`, async () => {
            const asli = new Uint8Array(readFileSync(join(DIR!, f)));
            const hasil = await imporBytes({ nama: f, bytes: asli });
            if (hasil.status !== 'ok') return; // terenkripsi atau bukan xlsx: dilewati
            const kini = structuredClone(hasil.data);
            let nilaiSel: [string, number, number] | undefined;
            let rumusSel: [string, number, number] | undefined;
            for (const [id, lembar] of Object.entries(kini.sheets)) {
                if ((lembar?.name ?? '').startsWith('_LUAR')) continue;
                for (const [r, baris] of Object.entries(lembar?.cellData ?? {})) {
                    for (const [c, sel] of Object.entries(baris ?? {}) as Array<[string, ICellData | undefined]>) {
                        if (!sel) continue;
                        if (!nilaiSel && sel.f === undefined && typeof sel.v === 'number') nilaiSel = [id, Number(r), Number(c)];
                        if (!rumusSel && typeof sel.f === 'string' && !sel.ft && !/[[\]]|@/.test(sel.f)) rumusSel = [id, Number(r), Number(c)];
                    }
                }
            }
            const diedit: Array<[string, number, number]> = [];
            if (nilaiSel) {
                kini.sheets[nilaiSel[0]]!.cellData![nilaiSel[1]]![nilaiSel[2]] = { v: 123456.789012345, t: 2 };
                diedit.push(nilaiSel);
            }
            if (rumusSel) {
                kini.sheets[rumusSel[0]]!.cellData![rumusSel[1]]![rumusSel[2]] = { f: '=1+2', v: 3, t: 2 };
                diedit.push(rumusSel);
            }
            if (diedit.length === 0) return;

            const h = await tambalXlsx(asli, hasil.data, kini);
            expect(h.status).toBe('ok');
            if (h.status !== 'ok') return;
            expect(h.selBerubah).toBe(diedit.length);
            if (KELUAR) writeFileSync(join(KELUAR, `tambal-${f}`), h.bytes);

            const za = bacaZipPenuh(asli)!;
            const zb = bacaZipPenuh(h.bytes)!;
            const raw = (z: NonNullable<typeof za>, nama: string) => {
                const e = z.entri.find((x) => x.nama === nama)!;
                const dv = new DataView(z.bytes.buffer, z.bytes.byteOffset, z.bytes.byteLength);
                const n = 30 + dv.getUint16(e.offsetHeader + 26, true) + dv.getUint16(e.offsetHeader + 28, true);
                return z.bytes.subarray(e.offsetHeader + n, e.offsetHeader + n + e.ukuranTermampat);
            };
            const sheetBerubah = new Set(h.bagianBerubah.filter((x) => /^xl\/worksheets\/sheet\d+\.xml$/.test(x)));
            expect(sheetBerubah.size).toBeGreaterThan(0);
            for (const e of za.entri) {
                const b = zb.entri.find((x) => x.nama === e.nama);
                if (!b) {
                    expect(e.nama).toBe('xl/calcChain.xml');
                    continue;
                }
                if (bolehBerubah.has(e.nama) || sheetBerubah.has(e.nama)) continue;
                // Byte termampat sama persis, dan isi tak termampat sama.
                expect(hash(raw(zb, e.nama)), e.nama).toBe(hash(raw(za, e.nama)));
                expect(b.crc, e.nama).toBe(e.crc);
            }
            expect(zb.entri.length).toBe(za.entri.length - (zb.entri.some((x) => x.nama === 'xl/calcChain.xml') ? 0 : za.entri.some((x) => x.nama === 'xl/calcChain.xml') ? 1 : 0));
            for (const nama of sheetBerubah) {
                expect(await isiEntri(zb, zb.entri.find((x) => x.nama === nama)!)).not.toBeNull();
            }

            // Buka ulang: nilai baru terbaca, makro (bila ada) tetap ada.
            const ExcelJS = await muatExcelJs();
            const buku = new ExcelJS.Workbook();
            await buku.xlsx.load(h.bytes.buffer.slice(h.bytes.byteOffset, h.bytes.byteOffset + h.bytes.byteLength));
            const ulang = await imporBytes({ nama: f, bytes: h.bytes });
            expect(ulang.status).toBe('ok');
            if (ulang.status === 'ok' && nilaiSel) {
                const nama = kini.sheets[nilaiSel[0]]!.name!;
                const lembar = Object.values(ulang.data.sheets).find((s) => s?.name === nama)!;
                expect(lembar.cellData![nilaiSel[1]]![nilaiSel[2]]!.v).toBe(123456.789012345);
            }
            if (ulang.status === 'ok' && rumusSel) {
                const nama = kini.sheets[rumusSel[0]]!.name!;
                const lembar = Object.values(ulang.data.sheets).find((s) => s?.name === nama)!;
                const sel = lembar.cellData![rumusSel[1]]![rumusSel[2]]!;
                expect(sel.f).toBe('=1+2');
                expect(sel.v).toBe(3); // nilai terhitung ikut ditulis
            }
            expect(za.entri.some((x) => x.nama === 'xl/vbaProject.bin')).toBe(zb.entri.some((x) => x.nama === 'xl/vbaProject.bin'));
        }, 300_000);
    }
});
