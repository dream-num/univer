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

import { describe, expect, it } from 'vitest';
import type { IBukuSnapshot, ISelSnapshot } from '../sidik/telusur-sel';
import { buatPeta, geserRumus, hurufKolom, rujukanDariTeks, TEKS_DINAMIS, TEKS_RUMUS_BELUM_ADA_HASIL, TEKS_SUMBER_DINAMIS, TEKS_SUMBER_KOSONG_RUMUS, teksNilai, teksSumber, teksSumberKosong, telusuriSel } from '../sidik/telusur-sel';

type Isi = Record<string, ISelSnapshot>;

/** cells: "A1" -> cell, per sheet. */
function lembar(id: string, name: string, sel: Isi, tambah: { rowCount?: number; columnCount?: number } = {}) {
    const cellData: Record<string, Record<string, ISelSnapshot>> = {};
    for (const [a, isi] of Object.entries(sel)) {
        const m = /^([A-Z]+)(\d+)$/.exec(a) as RegExpExecArray;
        let kolom = 0;
        for (const ch of m[1]) {
            kolom = kolom * 26 + ch.charCodeAt(0) - 64;
        }
        (cellData[String(Number(m[2]) - 1)] ??= {})[String(kolom - 1)] = isi;
    }
    return { id, name, cellData, ...tambah };
}

function buku(lembarList: ReturnType<typeof lembar>[], nama: Record<string, { name: string; formulaOrRefString: string; localSheetId?: string }> = {}): IBukuSnapshot {
    return {
        sheetOrder: lembarList.map((l) => l.id),
        sheets: Object.fromEntries(lembarList.map((l) => [l.id, l])),
        resources: Object.keys(nama).length > 0 ? [{ name: 'SHEET_DEFINED_NAME_PLUGIN', data: JSON.stringify(nama) }] : [],
    };
}

const A = (lembarNama: string, a: string) => {
    const m = /^([A-Z]+)(\d+)$/.exec(a) as RegExpExecArray;
    let kolom = 0;
    for (const ch of m[1]) {
        kolom = kolom * 26 + ch.charCodeAt(0) - 64;
    }
    return { lembar: lembarNama, baris: Number(m[2]) - 1, kolom: kolom - 1 };
};

describe('hurufKolom', () => {
    it('turns an index into letters', () => {
        expect(hurufKolom(0)).toBe('A');
        expect(hurufKolom(25)).toBe('Z');
        expect(hurufKolom(26)).toBe('AA');
        expect(hurufKolom(701)).toBe('ZZ');
    });
});

describe('references in a formula', () => {
    const peta = buatPeta(buku([lembar('s1', 'Data', { A1: { v: 1 } }, { rowCount: 100, columnCount: 5 })]));
    const baca = (rumus: string) => rujukanDariTeks(peta, rumus, 'Data').rujukan.map((r) => teksSumber(r));

    it('reads A1, $A$1 and A1:B5', () => {
        expect(baca('=A1+$B$2+C3:D5')).toEqual(['Data!A1', 'Data!B2', 'Data!C3:D5']);
    });
    it('reads whole columns and rows', () => {
        expect(baca('=SUM(A:A)+SUM(2:2)')).toEqual(['Data!A1:A100', 'Data!A2:E2']);
    });
    it('does not read a string "A1" as a reference', () => {
        expect(baca('=IF(B1="A1","C2:C3",D4)')).toEqual(['Data!B1', 'Data!D4']);
    });
    it('does not read function names such as LOG10( as a cell', () => {
        expect(baca('=LOG10(B2)')).toEqual(['Data!B2']);
    });
    it('reads a quoted sheet name with a space and a doubled quote', () => {
        const p = buatPeta(buku([lembar('s1', 'Data', {}), lembar('s2', 'Lembar Spasi', { C3: { v: 7 } }), lembar('s3', 'It\'s', { A1: { v: 3 } })]));
        const hasil = rujukanDariTeks(p, '=\'Lembar Spasi\'!C3+\'It\'\'s\'!A1', 'Data').rujukan;
        expect(hasil.map((r) => [r.lembar, r.nilai])).toEqual([['Lembar Spasi', '7'], ['It\'s', '3']]);
    });
    it('flags a sheet that the workbook does not have', () => {
        const hasil = rujukanDariTeks(peta, '=Hilang!A1', 'Data');
        expect(hasil.rujukan[0].lembarAda).toBe(false);
        expect(hasil.tidakDitemukan).toEqual(['Lembar "Hilang"']);
    });
});

describe('telusuriSel', () => {
    const data = lembar('s1', 'Hitung', {
        A1: { v: 2 },
        A2: { v: 3.123456789 },
        A3: { v: 'teks' },
        B1: { v: 5.123456789, f: '=A1+A2' },
        B2: { v: 10, f: '=SUM(A1:A2)*Acuan!B1' },
        C1: { v: 0, f: '=B1+B2' },
        D1: { v: '#DIV/0!', f: '=1/0' },
    });
    const acuan = lembar('s2', 'Data Acuan', { B1: { v: 2 } });
    const peta = buatPeta(buku([data, acuan]));

    it('says input for a typed number, kosong for an empty cell, galat for an error result', () => {
        expect(telusuriSel(peta, A('Hitung', 'A1'))?.jenis).toBe('input');
        expect(telusuriSel(peta, A('Hitung', 'A3'))?.jenis).toBe('input');
        expect(telusuriSel(peta, A('Hitung', 'Z9'))?.jenis).toBe('kosong');
        const g = telusuriSel(peta, A('Hitung', 'D1'));
        expect(g?.jenis).toBe('galat');
        expect(g?.rumus).toBe('=1/0');
    });

    it('lists sources with values that are not rounded, and flags the data sheet', () => {
        const h = telusuriSel(peta, A('Hitung', 'B2'));
        expect(h?.jenis).toBe('rumus');
        expect(h?.rumus).toBe('=SUM(A1:A2)*Acuan!B1'.replace('Acuan!', '\'Data Acuan\'!').replace(/'Data Acuan'!B1/, 'Acuan!B1'));
        // Acuan! is not a sheet of this workbook: it is reported, not invented.
        expect(h?.tidakDitemukan).toEqual(['Lembar "Acuan"']);
        const rentang = h?.sumber.find((s) => s.ukuran === 2);
        expect(rentang?.contoh).toEqual([{ alamat: 'A1', nilai: '2' }, { alamat: 'A2', nilai: '3.123456789' }]);
    });

    it('marks a source on a sheet whose name says acuan / master', () => {
        const p = buatPeta(buku([lembar('s1', 'Hitung', { A1: { v: 1, f: '=\'Data Acuan\'!B1*2' } }), acuan]));
        const h = telusuriSel(p, A('Hitung', 'A1'));
        expect(h?.sumber[0]).toMatchObject({ lembar: 'Data Acuan', nilai: '2', dariAcuan: true });
        const q = buatPeta(buku([lembar('s1', 'Hitung', { A1: { v: 1, f: '=B1' } })]), ['master']);
        expect(telusuriSel(q, A('Hitung', 'A1'))?.sumber[0].dariAcuan).toBe(false);
    });

    it('lists dependents, direct only, with their values', () => {
        const h = telusuriSel(peta, A('Hitung', 'B1'));
        expect(h?.pemakai.map((p) => p.label)).toEqual(['Hitung!C1']);
        expect(h?.pemakai[0].nilai).toBe('0');
        const a1 = telusuriSel(peta, A('Hitung', 'A1'));
        expect(a1?.pemakai.map((p) => p.label)).toEqual(['Hitung!B1', 'Hitung!B2']);
        expect(a1?.sumber).toEqual([]);
    });

    it('summarises a big range without listing it', () => {
        const besar = lembar('s1', 'Besar', { A1: { v: 1, f: '=SUM(A2:Z1000)' }, B5: { v: 9 }, A2: { v: 4 } });
        const h = telusuriSel(buatPeta(buku([besar])), A('Besar', 'A1'));
        expect(h?.sumber[0].ukuran).toBe(26 * 999);
        expect(h?.sumber[0].ringkas).toBe(true);
        expect(h?.sumber[0].contoh.map((c) => c.alamat)).toEqual(['A2', 'B5']);
    });

    it('returns undefined for a sheet that does not exist', () => {
        expect(telusuriSel(peta, A('Tidak Ada', 'A1'))).toBeUndefined();
    });
});

describe('defined names', () => {
    const p = buatPeta(buku(
        [
            lembar('s1', 'Hitung', { A1: { v: 8, f: '=Faktor*2+Total' }, A2: { v: 1, f: '=Konstan' } }),
            lembar('s2', 'Master', { B2: { v: 4 }, C1: { v: 1 }, C2: { v: 2 } }),
        ],
        {
            n1: { name: 'Faktor', formulaOrRefString: '=Master!$B$2' },
            n2: { name: 'Total', formulaOrRefString: 'Master!$C$1:$C$2', localSheetId: 's1' },
            n3: { name: 'Konstan', formulaOrRefString: '=3.5' },
        }
    ));

    it('follows a global and a sheet-local name to what they point at', () => {
        const h = telusuriSel(p, A('Hitung', 'A1'));
        expect(h?.sumber.map((s) => [s.nama, teksSumber(s), s.dariAcuan])).toEqual([
            ['Faktor', 'Faktor → Master!B2', true],
            ['Total', 'Total → Master!C1:C2', true],
        ]);
        expect(h?.sumber[0].nilai).toBe('4');
    });
    it('shows a name that holds a constant', () => {
        const h = telusuriSel(p, A('Hitung', 'A2'));
        expect(h?.sumber[0]).toMatchObject({ nama: 'Konstan', ukuran: 0, nilai: '=3.5' });
    });
    it('makes the cell behind a name a dependent through that name', () => {
        expect(telusuriSel(p, A('Master', 'B2'))?.pemakai.map((x) => x.label)).toEqual(['Hitung!A1']);
        expect(telusuriSel(p, A('Master', 'C2'))?.pemakai.map((x) => x.label)).toEqual(['Hitung!A1']);
    });
    it('ignores a word that is not a defined name', () => {
        const q = buatPeta(buku([lembar('s1', 'X', { A1: { v: 1, f: '=Bukan*2' } })]));
        expect(telusuriSel(q, A('X', 'A1'))?.sumber).toEqual([]);
    });
});

describe('dynamic functions', () => {
    it('flags INDIRECT and OFFSET', () => {
        const p = buatPeta(buku([lembar('s1', 'X', {
            A1: { v: 1, f: '=INDIRECT("B"&C1)' },
            A2: { v: 1, f: '=SUM(OFFSET(B1,1,1))' },
            A3: { v: 1, f: '=SUM(B1:B2)' },
        })]));
        const a = telusuriSel(p, A('X', 'A1'));
        expect(a?.dinamis).toEqual(['INDIRECT']);
        expect(a?.sumber.map((s) => s.teks)).toEqual(['C1']);
        expect(telusuriSel(p, A('X', 'A2'))?.dinamis).toEqual(['OFFSET']);
        expect(telusuriSel(p, A('X', 'A3'))?.dinamis).toEqual([]);
        expect(TEKS_DINAMIS).toContain('tidak bisa ditelusur pasti');
    });
});

describe('cycles', () => {
    it('finds a cycle and a self reference, and not a plain chain', () => {
        const p = buatPeta(buku([lembar('s1', 'X', {
            A1: { v: 0, f: '=B1+1' },
            B1: { v: 0, f: '=C1+1' },
            C1: { v: 0, f: '=A1+1' },
            D1: { v: 0, f: '=D1+1' },
            E1: { v: 0, f: '=F1' },
            F1: { v: 1, f: '=G1' },
            G1: { v: 1 },
            H1: { v: 0, f: '=SUM(H1:H3)' },
        })]));
        expect(telusuriSel(p, A('X', 'A1'))?.siklus).toBe(true);
        expect(telusuriSel(p, A('X', 'B1'))?.siklus).toBe(true);
        expect(telusuriSel(p, A('X', 'D1'))?.siklus).toBe(true);
        expect(telusuriSel(p, A('X', 'H1'))?.siklus).toBe(true);
        expect(telusuriSel(p, A('X', 'E1'))?.siklus).toBe(false);
    });
});

describe('shared formulas', () => {
    it('moves the relative parts and keeps the $ parts', () => {
        expect(geserRumus('=A1+$B$1+C$1+$D1', 2, 1)).toBe('=B3+$B$1+D$1+$D3');
    });
    it('writes out a shared formula for the cells that only hold the id', () => {
        const p = buatPeta(buku([lembar('s1', 'X', {
            B1: { v: 1, f: '=A1*2', si: 'k1' },
            B2: { v: 2, si: 'k1' },
            B3: { v: 3, si: 'k1' },
            A1: { v: 1 },
            A2: { v: 1 },
            A3: { v: 1 },
        })]));
        const h = telusuriSel(p, A('X', 'B3'));
        expect(h?.jenis).toBe('rumus');
        expect(h?.rumus).toBe('=A3*2');
        expect(telusuriSel(p, A('X', 'A2'))?.pemakai.map((x) => x.label)).toEqual(['X!B2']);
    });
});

describe('teks yang menyesatkan', () => {
    it('rumus dinamis (INDIRECT/OFFSET) tidak ditulis "tidak membaca sel lain"', () => {
        const p = buatPeta(buku([lembar('s1', 'Data', { A1: { v: 1 }, B1: { f: '=INDIRECT("A"&1)', v: 1 }, C1: { f: '=OFFSET(A1,0,0)', v: 1 }, D1: { f: '=1+2', v: 3 } })]));
        const indirect = telusuriSel(p, A('Data', 'B1'))!;
        expect(indirect.dinamis).toEqual(['INDIRECT']);
        expect(teksSumberKosong(indirect)).toBe(TEKS_SUMBER_DINAMIS);
        expect(TEKS_SUMBER_DINAMIS).toBe('Rujukan dihitung saat jalan; tidak bisa ditelusur pasti.');
        expect(teksSumberKosong(telusuriSel(p, A('Data', 'C1'))!)).toBe(TEKS_SUMBER_DINAMIS);
        // Rumus tanpa rujukan sel dan tanpa fungsi dinamis tetap memakai kalimat lama.
        expect(teksSumberKosong(telusuriSel(p, A('Data', 'D1'))!)).toBe(TEKS_SUMBER_KOSONG_RUMUS);
        expect(teksSumberKosong(telusuriSel(p, A('Data', 'A1'))!)).toBe('Sel ini bukan rumus, jadi tidak punya sumber.');
    });

    it('nilai rumus: angka 0 tetap 0, tanpa hasil tersimpan dikatakan begitu, boolean TRUE/FALSE', () => {
        expect(teksNilai({ f: '=A1', v: 0 })).toBe('0');
        expect(teksNilai({ f: '=A1' })).toBe(TEKS_RUMUS_BELUM_ADA_HASIL);
        expect(teksNilai({ f: '=A1', v: null })).toBe(TEKS_RUMUS_BELUM_ADA_HASIL);
        expect(teksNilai({ f: '=A1', v: '' })).toBe('(kosong)');
        expect(teksNilai({ v: undefined })).toBe('(kosong)');
        expect(teksNilai({ f: '=A1>0', v: 1, t: 3 })).toBe('TRUE');
        expect(teksNilai({ f: '=A1>0', v: 0, t: 3 })).toBe('FALSE');
        expect(teksNilai({ v: 1, t: 2 })).toBe('1');
    });
});
