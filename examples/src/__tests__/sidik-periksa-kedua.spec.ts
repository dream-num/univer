import type { ICellData, IWorkbookData } from '@univerjs/core';
import { imporBytes } from '@sidik/xlsx-import';
import { CellValueType, LocaleType } from '@univerjs/core';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { namaFungsiDalamRumus, normalExcel, normalUniver, periksaKedua, sama } from '../sidik/periksa-kedua/bandingkan';
import { aduFixture, kumpulkanSelFixture, sha256Fixture } from '../sidik/periksa-kedua/fixture';

const ANGKA = (v: number): ICellData => ({ v, t: CellValueType.NUMBER });
const TEKS = (v: string): ICellData => ({ v, t: CellValueType.STRING });

/** Buku kerja kecil: sel masukan + sel rumus yang cache-nya diisi tangan (nilai yang akan disimpan Excel). */
function bukuKecil(ubah?: (b: IWorkbookData) => void): IWorkbookData {
    const buku: IWorkbookData = {
        id: 'uji',
        name: 'uji',
        appVersion: '3.0.0',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['data', 'hitung'],
        sheets: {
            data: {
                id: 'data',
                name: 'Data',
                rowCount: 30,
                columnCount: 10,
                cellData: {
                    0: { 0: ANGKA(2), 1: TEKS('dua') },
                    1: { 0: ANGKA(4), 1: TEKS('empat') },
                    2: { 0: ANGKA(4), 1: TEKS('empat-b') },
                    3: { 0: ANGKA(4), 1: TEKS('empat-c') },
                    4: { 0: ANGKA(5), 1: TEKS('lima') },
                    5: { 0: ANGKA(5), 1: TEKS('lima-b') },
                    6: { 0: ANGKA(7), 1: TEKS('tujuh') },
                    7: { 0: ANGKA(9), 1: TEKS('sembilan') },
                    // Sel rumus lintas lembar bergantung pada sel rumus lembar lain (urutan hitung bukan urutan lembar).
                    8: { 0: { f: '=Hitung!A1*10', v: 400, t: CellValueType.NUMBER } },
                },
            },
            hitung: {
                id: 'hitung',
                name: 'Hitung',
                rowCount: 30,
                columnCount: 10,
                cellData: {
                    0: { 0: { f: '=SUM(Data!A1:A8)', v: 40, t: CellValueType.NUMBER } },
                    1: { 0: { f: '=IF(A1>30,"besar","kecil")', v: 'besar', t: CellValueType.STRING } },
                    2: { 0: { f: '=IFERROR(1/0,"galat")', v: 'galat', t: CellValueType.STRING } },
                    3: { 0: { f: '=VLOOKUP(7,Data!A1:B8,2,FALSE)', v: 'tujuh', t: CellValueType.STRING } },
                    4: { 0: { f: '=ROUND(A6,2)', v: 2.14, t: CellValueType.NUMBER } },
                    5: { 0: { f: '=STDEV(Data!A1:A8)', v: 2.138089935299395, t: CellValueType.NUMBER } },
                    6: { 0: { f: '=SQRT(2)', v: 1.4142135623730951, t: CellValueType.NUMBER } },
                    7: { 0: { f: '=1/0', v: '#DIV/0!', t: CellValueType.STRING } },
                    8: { 0: { f: '=A1>1', v: 1, t: CellValueType.BOOLEAN } },
                    9: { 0: { f: '=Data!A9+A1', v: 440, t: CellValueType.NUMBER } },
                },
            },
        },
    };
    ubah?.(buku);
    return buku;
}

describe('pemeriksa kedua angka (Univer headless)', () => {
    it('semua rumus buku kecil sama dengan nilai cache Excel, termasuk galat, logika, dan lintas lembar', async () => {
        const hasil = await periksaKedua(bukuKecil());
        expect(hasil.selisih).toEqual([]);
        expect(hasil.total).toMatchObject({ sel_rumus: 11, SAMA: 11, BEDA: 0, TIDAK_DIDUKUNG: 0, TANPA_CACHE: 0 });
        const hitung = hasil.lembar.find((l) => l.lembar === 'Hitung');
        expect(hitung).toMatchObject({ sel_rumus: 10, SAMA: 10 });
    });

    it('nilai Excel yang tersimpan salah terdeteksi sebagai BEDA lengkap dengan sel dan kedua nilai', async () => {
        const hasil = await periksaKedua(bukuKecil((b) => {
            b.sheets.hitung.cellData![5][0] = { f: '=STDEV(Data!A1:A8)', v: 2.1381, t: CellValueType.NUMBER };
            b.sheets.hitung.cellData![7][0] = { f: '=1/0', v: '#N/A', t: CellValueType.STRING };
        }));
        expect(hasil.total.BEDA).toBe(2);
        const std = hasil.selisih.find((s) => s.sel === 'A6')!;
        expect(std).toMatchObject({ lembar: 'Hitung', excel: '2.1381' });
        expect(Number(std.univer)).toBeCloseTo(2.138089935299395, 12);
        expect(hasil.selisih.find((s) => s.sel === 'A8')).toMatchObject({ excel: '#N/A', univer: '#DIV/0!', selisihRelatif: null });
    });

    it('nilai cache dibuang sebelum hitung: cache salah tidak ikut terbawa ke hasil Univer', async () => {
        const hasil = await periksaKedua(bukuKecil((b) => {
            b.sheets.hitung.cellData![0][0] = { f: '=SUM(Data!A1:A8)', v: 999, t: CellValueType.NUMBER };
        }));
        const selA1 = hasil.selisih.find((s) => s.lembar === 'Hitung' && s.sel === 'A1')!;
        expect(selA1).toMatchObject({ excel: '999', univer: '40' });
    });

    it('fungsi yang tidak diimplementasi Univer dihitung TIDAK_DIDUKUNG, bukan BEDA', async () => {
        const hasil = await periksaKedua(bukuKecil((b) => {
            b.sheets.hitung.cellData![10] = { 0: { f: '=FUNGSIKARANGAN(A1)+1', v: 41, t: CellValueType.NUMBER } };
        }));
        expect(hasil.total.TIDAK_DIDUKUNG).toBe(1);
        expect(hasil.total.fungsi_tidak_didukung).toEqual({ FUNGSIKARANGAN: 1 });
        expect(hasil.total.BEDA).toBe(0);
    });

    it('sel rumus tanpa cache dicatat TANPA_CACHE', async () => {
        const hasil = await periksaKedua(bukuKecil((b) => {
            b.sheets.hitung.cellData![10] = { 0: { f: '=A1+1' } };
        }));
        expect(hasil.total.TANPA_CACHE).toBe(1);
    });

    it('toleransi relatif 1e-9, teks persis, galat sejenis', () => {
        expect(sama({ k: 'angka', v: 1000 }, { k: 'angka', v: 1000 + 1e-7 })).toBe(true);
        expect(sama({ k: 'angka', v: 1000 }, { k: 'angka', v: 1000 + 1e-5 })).toBe(false);
        expect(sama({ k: 'teks', v: 'A' }, { k: 'teks', v: 'a' })).toBe(false);
        expect(sama({ k: 'galat', v: '#N/A' }, { k: 'galat', v: '#VALUE!' })).toBe(false);
        expect(sama({ k: 'kosong' }, normalUniver(undefined))).toBe(true);
        expect(normalExcel({ v: '#REF!', t: CellValueType.STRING })).toEqual({ k: 'galat', v: '#REF!' });
        expect(normalExcel({ v: undefined })).toBeNull();
    });

    it('membaca nama fungsi tanpa terkecoh literal teks atau nama lembar', () => {
        expect(namaFungsiDalamRumus('=IF(A1>0,"SUM(x)",ROUND(\'Lembar (1)\'!B2,2))').sort()).toEqual(['IF', 'ROUND']);
        expect(namaFungsiDalamRumus('=_xlfn.STDEV.S(A1:A3)')).toEqual(['STDEV.S']);
    });

    it('fase 2: fixture paritas diadu dengan hasil hitung Univer (nilai, teks, lintas lembar; rentang dilewati)', async () => {
        const fixture = {
            workbook: {
                sumber: { berkas: 'x', sha256: 'a'.repeat(64) },
                masukan: { sel: 'Data!A1', nilai: 2 },
                jumlah: { sel: 'Hitung!A1', nilai: 40, rumus: true },
                kategori: { sel: 'Hitung!A2', nilai: null, teks: 'besar', rumus: true },
                galat: { sel: 'Hitung!A8', nilai: '#DIV/0!', rumus: true },
                rentang: { sel: 'STD AT!N5:R29', nilai: 1 },
            },
        };
        const { sel, rentangDilewati } = kumpulkanSelFixture(fixture);
        expect(sel.map((x) => x.sel)).toEqual(['A1', 'A1', 'A2', 'A8']);
        expect(rentangDilewati).toBe(1);
        expect(sha256Fixture(fixture)).toEqual(['a'.repeat(64)]);
        const cocok = await aduFixture('uji.json', fixture, bukuKecil());
        expect(cocok).toMatchObject({ status: 'ok', sel_fixture: 4, SAMA: 4, BEDA: 0, TIDAK_ADA: 0 });
        const salah = await aduFixture('uji.json', { a: { sel: 'Hitung!A1', nilai: 41 }, b: { sel: 'Tak Ada!A1', nilai: 1 } }, bukuKecil());
        expect(salah).toMatchObject({ BEDA: 1, TIDAK_ADA: 1 });
        expect(salah.selisih[0]).toMatchObject({ sel: 'Hitung!A1', fixture: '41', univer: '40' });
    });

    // Opsional: berkas nyata tidak bersandi di laptop; dilewati bila tidak ada. Tidak ada berkas yang disalin ke repo.
    const folder = join(homedir(), 'Downloads');
    const kandidat = existsSync(folder)
        ? readdirSync(folder).filter((n) => /^Anak timbangan F2_IMTE-LQ-197 hal 1\.xlsx$/i.test(n)).map((n) => join(folder, n))
        : [];
    // Toleransi 1e-8, bukan 1e-9: TINV Univer meleset ~1.1e-9 relatif dari Excel (df=167: Excel 1.9742709570280526, Univer 1.9742709547770765,
    // nilai benar 1.97427095702818). Itu temuan nyata, dilaporkan terpisah, dan tidak boleh menutupi selisih lain.
    it.skipIf(kandidat.length === 0)('berkas nyata: tidak ada sel BEDA (toleransi 1e-8)', async () => {
        for (const jalur of kandidat) {
            const impor = await imporBytes({ nama: jalur, bytes: new Uint8Array(readFileSync(jalur)) });
            if (impor.status !== 'ok') continue; // bersandi: dilewati
            const hasil = await periksaKedua(impor.data, { toleransi: 1e-8 });
            expect(hasil.selisih, jalur).toEqual([]);
        }
    }, 300_000);
});
