import { describe, expect, it } from 'vitest';
import type { MatriksLembar } from '../sidik/acuan-lembar';
import type { IKolomAcuan, ILembarAcuan } from '../sidik/api/tipe';
import { bacaVersi, kunciSel, petaSel, susunRencana } from '../sidik/acuan-grid';
import {
    bacaPerubahan,
    bangunBukuAcuan,
    daftarPerubahan,
    gabungEdits,
    kodeLembarDariKunci,
    kunciDiPosisi,
    nilaiAsliDiPosisi,
    nilaiAwalSel,
    perbaikiRumusKoma,
    perintahDitolak,
    selBisaDieditLembar,
    selPulih,
    statusSemuaSel,
    strukturUtuh,
    tanggalDariSerial,
    teksDesimal,
} from '../sidik/acuan-lembar';
import { parseJsonAngkaTeks } from '../sidik/api/angka-teks';

function kolom(kode: string, tipe = 'desimal', sebagian: Partial<IKolomAcuan> = {}): IKolomAcuan {
    return { kode, label: kode, tipe, satuan: null, asal: null, perlu_konfirmasi: false, ...sebagian };
}

function lembar(sebagian: Partial<ILembarAcuan> & { kode: string; jenis: string; kolom: IKolomAcuan[] }): ILembarAcuan {
    return { label: sebagian.kode, jalur: '', kunci: null, boleh_tambah_baris: false, ...sebagian };
}

const KONSTANTA = lembar({ kode: 'konstanta', jenis: 'objek', jalur: 'konstanta', kolom: [kolom('wringing_um'), kolom('catatan', 'teks_kosong'), kolom('aktif', 'boolean')] });
const SATUAN = lembar({ kode: 'satuan', jenis: 'baris', jalur: 'satuan', kunci: 'satuan', kolom: [kolom('satuan', 'teks'), kolom('faktor', 'desimal', { perlu_konfirmasi: true }), kolom('tgl', 'tanggal')] });

const ISI = parseJsonAngkaTeks(`{
  "konstanta": {"wringing_um": 0.50, "catatan": null, "aktif": true},
  "satuan": {"m3/h": {"faktor": 1.0, "tgl": "2026-12-01"}, "l/min": {"faktor": 0.1234567890123456789, "tgl": "2026-01-02"}}
}`);

function terbaca() {
    return bacaVersi([KONSTANTA, SATUAN], ISI);
}

function buku(bisaUbah = true, edits = new Map<string, string>(), galat = new Map<string, string>()) {
    return bangunBukuAcuan(terbaca(), bisaUbah, { edits, galat });
}

/** The matrix of a sheet as the file built it, optionally with changes: `[baris, kolom, nilai]`. */
function matriksDari(b: ReturnType<typeof buku>, idLembar: string, ubah: Array<[number, number, unknown]> = []): MatriksLembar {
    const l = b.lembar.find((x) => x.idLembar === idLembar)!;
    const m: unknown[][] = [];
    for (let r = 0; r < l.jumlahBaris; r += 1) {
        const baris: unknown[] = [];
        for (let c = 0; c < l.jumlahKolom; c += 1) {
            baris.push(nilaiAsliDiPosisi(b, idLembar, r, c));
        }
        m.push(baris);
    }
    for (const [r, c, v] of ubah) {
        m[r][c] = v;
    }
    return m;
}

function semua(b: ReturnType<typeof buku>, ubah: Record<string, Array<[number, number, unknown]>> = {}): Map<string, MatriksLembar> {
    return new Map(b.lembar.map((l) => [l.idLembar, matriksDari(b, l.idLembar, ubah[l.idLembar] ?? [])]));
}

describe('sidik acuan lembar: workbook data', () => {
    it('makes one sheet per reference sheet, titles in row 0 and the row key in column 0', () => {
        const b = buku();
        expect(b.data.sheetOrder).toEqual(['acuan-0', 'acuan-1']);
        const s = b.data.sheets['acuan-1'];
        expect(s.cellData?.[0]?.[0]?.v).toBe('Baris');
        expect(s.cellData?.[0]?.[2]?.v).toBe('faktor *');
        expect(s.cellData?.[1]?.[0]?.v).toBe('l/min');
        expect(s.cellData?.[2]?.[0]?.v).toBe('m3/h');
    });

    it('writes an exact number as a number and a literal longer than a double as the text of the file', () => {
        const b = buku();
        const s = b.data.sheets['acuan-1'];
        // l/min row (1): 0.1234567890123456789 does not survive a double
        expect(s.cellData?.[1]?.[2]?.v).toBe('0.1234567890123456789');
        // m3/h row (2): 1.0 is exactly the number 1
        expect(s.cellData?.[2]?.[2]?.v).toBe(1);
        expect(b.data.sheets['acuan-0'].cellData?.[1]?.[1]?.v).toBe(0.5);
    });

    it('maps a place to the cell key and back', () => {
        const b = buku();
        expect(kunciDiPosisi(b, 'acuan-1', 2, 2)).toBe(kunciSel('satuan', 'm3/h', 'faktor'));
        expect(b.posisi.get(kunciSel('satuan', 'l/min', 'tgl'))).toEqual({ idLembar: 'acuan-1', baris: 1, kolom: 3 });
        expect(kunciDiPosisi(b, 'acuan-1', 0, 2)).toBeUndefined();
        expect(kunciDiPosisi(b, 'acuan-1', 9, 2)).toBeUndefined();
        expect(kodeLembarDariKunci(kunciSel('satuan', 'm3/h', 'faktor'))).toBe('satuan');
        expect(kodeLembarDariKunci('bukan json')).toBeUndefined();
    });

    it('locks the titles, the row key, the key column and every cell of a version that is not a draft', () => {
        const b = buku();
        expect(selBisaDieditLembar(b, 'acuan-1', 0, 1)).toBe(false);
        expect(selBisaDieditLembar(b, 'acuan-1', 1, 0)).toBe(false);
        // the `satuan` column is the key column of this sheet
        expect(selBisaDieditLembar(b, 'acuan-1', 1, 1)).toBe(false);
        expect(selBisaDieditLembar(b, 'acuan-1', 1, 2)).toBe(true);
        const baca = buku(false);
        expect(selBisaDieditLembar(baca, 'acuan-1', 1, 2)).toBe(false);
        expect(baca.bisaUbah).toBe(false);
    });

    it('keeps a typed value in the sheet when the workbook is built again', () => {
        const kunci = kunciSel('konstanta', '0', 'wringing_um');
        const b = buku(true, new Map([[kunci, '0,0004']]));
        expect(b.data.sheets['acuan-0'].cellData?.[1]?.[1]?.v).toBe(0.0004);
        const salah = buku(true, new Map([[kunci, 'abc']]), new Map([[kunci, 'x']]));
        expect(salah.data.sheets['acuan-0'].cellData?.[1]?.[1]?.v).toBe('abc');
    });

    it('colours: locked grey, typed amber, changed from the base blue, refused red', () => {
        const b = buku();
        const kWring = kunciSel('konstanta', '0', 'wringing_um');
        const kCat = kunciSel('konstanta', '0', 'catatan');
        const dasar = new Map(petaSel(terbaca()));
        dasar.set(kunciSel('konstanta', '0', 'aktif'), { jenis: 'bool', nilai: false });
        const status = statusSemuaSel(b, {
            edits: new Map([[kWring, '0.7'], [kCat, 'x']]),
            galat: new Map([[kCat, 'salah']]),
            dasar,
        });
        expect(status.get(kWring)).toBe('belum');
        expect(status.get(kCat)).toBe('salah');
        expect(status.get(kunciSel('konstanta', '0', 'aktif'))).toBe('dasar');
        expect(status.get(kunciSel('satuan', 'm3/h', 'satuan'))).toBe('terkunci');
        expect(status.get(kunciSel('satuan', 'm3/h', 'faktor'))).toBe('normal');
    });

    it('makes the cells of a date or text column text cells so a date never becomes a serial number', () => {
        const b = buku();
        const gaya = b.data.styles as Record<string, { n?: { pattern: string } }>;
        const s = b.data.sheets['acuan-1'];
        expect(gaya[String(s.cellData?.[1]?.[3]?.s)].n?.pattern).toBe('@');
        expect(gaya[String(s.cellData?.[1]?.[2]?.s)].n).toBeUndefined();
    });

    it('turns the value of the file into a sheet value', () => {
        expect(nilaiAwalSel(undefined)).toBeNull();
        expect(nilaiAwalSel({ jenis: 'kosong' })).toBeNull();
        expect(nilaiAwalSel({ jenis: 'bool', nilai: true })).toBe('Ya');
        expect(nilaiAwalSel({ jenis: 'angka', teks: '20.0' })).toBe(20);
        expect(nilaiAwalSel({ jenis: 'angka', teks: '1e-7' })).toBe('1e-7');
    });
});

describe('sidik acuan lembar: reading the sheet back', () => {
    it('reads no edit from a sheet nobody touched', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b));
        expect(hasil.edits.size).toBe(0);
        expect(hasil.terkunci).toEqual([]);
        expect(hasil.diLuar).toBe(0);
    });

    it('reads a typed number, as plain text and without rounding', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, 0.0004]], 'acuan-1': [[2, 2, 1.0002]] }));
        expect(hasil.edits.get(kunciSel('konstanta', '0', 'wringing_um'))).toBe('0.0004');
        expect(hasil.edits.get(kunciSel('satuan', 'm3/h', 'faktor'))).toBe('1.0002');
        const rencana = susunRencana(terbaca(), hasil.edits);
        expect(rencana.galat.size).toBe(0);
        expect(rencana.langkah.map((l) => l.nilai)).toEqual([0.0004, 1.0002]);
    });

    it('writes a small or big number without an exponent', () => {
        expect(teksDesimal(1e-7)).toBe('0.0000001');
        expect(teksDesimal(1.5e-9)).toBe('0.0000000015');
        expect(teksDesimal(1.25e21)).toBe('1250000000000000000000');
        expect(teksDesimal(-2.5e-8)).toBe('-0.000000025');
        expect(teksDesimal(0.30000000000000004)).toBe('0.30000000000000004');
        expect(teksDesimal(-0)).toBe('0');
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, 1e-7]] }));
        const rencana = susunRencana(terbaca(), hasil.edits);
        expect(rencana.galat.size).toBe(0);
        expect(rencana.langkah[0].nilai).toBe(1e-7);
    });

    it('keeps the result of a formula, not its text, and notes that it came from a formula', () => {
        const b = buku();
        const m = semua(b, { 'acuan-0': [[1, 1, 1.0002]] });
        const rumus = new Map<string, MatriksLembar>([['acuan-0', [[], ['', '=1.0001+0.0001']]]]);
        const hasil = bacaPerubahan(b, m, rumus);
        const kunci = kunciSel('konstanta', '0', 'wringing_um');
        expect(hasil.edits.get(kunci)).toBe('1.0002');
        expect(hasil.rumus.has(kunci)).toBe(true);
        expect(JSON.stringify([...hasil.edits])).not.toContain('=');
    });

    it('refuses a formula result that is not a finite number: marked red and the save plan refuses it', () => {
        const b = buku();
        for (const buruk of ['#DIV/0!', '#VALUE!', '#NAME?', Number.NaN, Number.POSITIVE_INFINITY]) {
            const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, buruk]] }));
            const kunci = kunciSel('konstanta', '0', 'wringing_um');
            expect(hasil.galat.has(kunci), String(buruk)).toBe(true);
            expect(hasil.edits.has(kunci)).toBe(true);
            const rencana = susunRencana(terbaca(), hasil.edits);
            expect(rencana.galat.has(kunci)).toBe(true);
            expect(rencana.langkah).toEqual([]);
        }
    });

    it('does not take an unchanged number written differently (0.5 for 0.50)', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, 0.5]] }));
        expect(hasil.edits.size).toBe(0);
    });

    it('reads a text, a boolean and a cleared cell', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 2, 'catatan baru'], [1, 3, 'tidak']], 'acuan-1': [[2, 3, '']] }));
        expect(hasil.edits.get(kunciSel('konstanta', '0', 'catatan'))).toBe('catatan baru');
        expect(hasil.edits.get(kunciSel('konstanta', '0', 'aktif'))).toBe('false');
        expect(hasil.edits.get(kunciSel('satuan', 'm3/h', 'tgl'))).toBe('');
        // a date column cannot be empty: the plan refuses it like the table mode does
        expect(susunRencana(terbaca(), hasil.edits).galat.has(kunciSel('satuan', 'm3/h', 'tgl'))).toBe(true);
        const benar = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 3, true]] }));
        expect(benar.edits.size).toBe(0);
    });

    it('reads many pasted cells at once, across sheets', () => {
        const b = buku();
        const hasil = bacaPerubahan(
            b,
            semua(b, {
                'acuan-0': [[1, 1, 0.75], [1, 2, 'a']],
                'acuan-1': [[1, 2, 0.5], [2, 2, 2], [1, 3, '2027-01-31'], [2, 3, '2027-02-30']],
            })
        );
        expect(hasil.edits.size).toBe(6);
        const rencana = susunRencana(terbaca(), hasil.edits);
        // the impossible date is refused, nothing else is
        expect([...rencana.galat.keys()]).toEqual([kunciSel('satuan', 'm3/h', 'tgl')]);
        expect(rencana.langkah.length).toBe(5);
        expect(rencana.langkah.find((l) => l.kolom === 'faktor' && l.kunciBaris === 'm3/h')?.konfirmasiKolom).toBe(true);
    });

    it('notes a change of a locked data cell and does not make an edit of it; a changed title or row key breaks the structure', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-1': [[1, 1, 'lain']] }));
        expect(hasil.edits.size).toBe(0);
        expect(hasil.terkunci).toEqual([{ idLembar: 'acuan-1', baris: 1, kolom: 1 }]);
        expect(bacaPerubahan(b, semua(b, { 'acuan-1': [[0, 2, 'judul lain']] })).strukturRusak).toEqual(['satuan']);
        expect(bacaPerubahan(b, semua(b, { 'acuan-1': [[2, 0, 'kunci lain']] })).strukturRusak).toEqual(['satuan']);
    });

    it('treats every cell as locked when the version is not a draft', () => {
        const b = buku(false);
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, 9]] }));
        expect(hasil.edits.size).toBe(0);
        expect(hasil.terkunci).toEqual([{ idLembar: 'acuan-0', baris: 1, kolom: 1 }]);
    });

    it('counts what is outside the table and ignores it', () => {
        const b = buku();
        const m = semua(b) as Map<string, unknown[][]>;
        const dalam = m.get('acuan-0')!;
        dalam[6][1] = 5;
        dalam[1][4] = 'x';
        const hasil = bacaPerubahan(b, m);
        expect(hasil.diLuar).toBe(2);
        expect(hasil.edits.size).toBe(0);
    });

    it('counts a formula that has no result yet', () => {
        const b = buku();
        const m = semua(b, { 'acuan-0': [[1, 1, null]] });
        const rumus = new Map<string, MatriksLembar>([['acuan-0', [[], ['', '=1+1']]]]);
        expect(bacaPerubahan(b, m, rumus).belumHitung).toBe(1);
    });

    it('lists the old value beside the one that would be sent', () => {
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 1, 0.75]], 'acuan-1': [[1, 2, 7]] }));
        const daftar = daftarPerubahan(b, hasil.edits, hasil.galat, hasil.rumus);
        expect(daftar.map((d) => [d.label, d.lama, d.baru])).toEqual([
            ['konstanta · baris 0 · wringing_um', '0.50', '0.75'],
            ['satuan · baris l/min · faktor', '0.1234567890123456789', '7'],
        ]);
    });
});

describe('sidik acuan lembar: one edit map for both modes', () => {
    it('replaces the edits of the sheets that were read and keeps the others', () => {
        const kA = kunciSel('konstanta', '0', 'wringing_um');
        const kB = kunciSel('satuan', 'm3/h', 'faktor');
        const lama = new Map([[kA, '9'], [kB, '8']]);
        const b = buku();
        const hasil = bacaPerubahan(b, new Map([['acuan-0', matriksDari(b, 'acuan-0')]]));
        const baru = gabungEdits(lama, hasil);
        expect(baru.has(kA)).toBe(false);
        expect(baru.get(kB)).toBe('8');
    });

    it('round trips: what the table mode typed, shown in the sheet and read back, is the same text', () => {
        const kunci = kunciSel('konstanta', '0', 'wringing_um');
        const b = buku(true, new Map([[kunci, '0,0004']]));
        const m = new Map<string, MatriksLembar>(b.lembar.map((l) => {
            const s = b.data.sheets[l.idLembar];
            const rows: unknown[][] = [];
            for (let r = 0; r < l.jumlahBaris; r += 1) {
                const row: unknown[] = [];
                for (let c = 0; c < l.jumlahKolom; c += 1) {
                    row.push(s.cellData?.[r]?.[c]?.v ?? null);
                }
                rows.push(row);
            }
            return [l.idLembar, rows];
        }));
        const hasil = bacaPerubahan(b, m);
        expect(hasil.edits.get(kunci)).toBe('0.0004');
        expect(hasil.edits.size).toBe(1);
    });
});

describe('sidik acuan lembar: formula with a decimal comma', () => {
    it('rewrites plain arithmetic only', () => {
        expect(perbaikiRumusKoma('=1,0001+0,0001')).toBe('=1.0001+0.0001');
        expect(perbaikiRumusKoma('=(2,5*4)/3,2')).toBe('=(2.5*4)/3.2');
        expect(perbaikiRumusKoma('=1.0001+0.0001')).toBeNull();
        // a function: the comma may be an argument separator, so the sheet decides
        expect(perbaikiRumusKoma('=SUM(1,2)')).toBeNull();
        expect(perbaikiRumusKoma('=A1+0,5')).toBeNull();
        expect(perbaikiRumusKoma('0,5')).toBeNull();
    });
});

describe('sidik acuan lembar: putting a locked cell back', () => {
    it('keeps the type of the file: a key `1.0` is text, a number stays a number, an empty cell is empty', () => {
        const b = buku();
        // row key of `l/min` (sheet row 1), the title, a number of the file
        expect(selPulih(b, 'acuan-1', 1, 0)).toMatchObject({ v: 'l/min', t: 1 });
        expect(selPulih(b, 'acuan-1', 0, 2)).toMatchObject({ v: 'faktor *', t: 1 });
        expect(selPulih(b, 'acuan-0', 1, 1)).toMatchObject({ v: 0.5, t: 2 });
        expect(selPulih(b, 'acuan-0', 1, 2)).toMatchObject({ v: '', t: 1 });
        expect(selPulih(b, 'acuan-1', 1, 0).s).toBe('kunci');
        expect(selPulih(b, 'acuan-1', 0, 2).s).toBe('judul');
    });
});

describe('sidik acuan lembar: what a paste from Excel brings', () => {
    it('reads a date that arrived as a day number back as a date, and no edit when it is the same date', () => {
        expect(tanggalDariSerial(46418)).toBe('2027-01-31');
        expect(tanggalDariSerial(45315)).toBe('2024-01-24');
        expect(tanggalDariSerial(1.5)).toBeNull();
        expect(tanggalDariSerial(0)).toBeNull();
        const b = buku();
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-1': [[1, 3, 46419], [2, 3, 46023]] }));
        expect(hasil.edits.get(kunciSel('satuan', 'l/min', 'tgl'))).toBe('2027-02-01');
        expect(hasil.edits.get(kunciSel('satuan', 'm3/h', 'tgl'))).toBe('2026-01-01');
        // the same day number as text (a text cell keeps it as typed text)
        const teksSerial = bacaPerubahan(b, semua(b, { 'acuan-1': [[1, 3, '46419']] }));
        expect(teksSerial.edits.get(kunciSel('satuan', 'l/min', 'tgl'))).toBe('2027-02-01');
        // the sheet is asked to show the date, not the day number
        expect(teksSerial.tulisUlang).toEqual([{ pos: { idLembar: 'acuan-1', baris: 1, kolom: 3 }, sel: expect.objectContaining({ v: '2027-02-01', t: 1 }) }]);
        // the file has 2026-01-02 for l/min: the same date as a day number is no edit
        const sama = bacaPerubahan(b, semua(b, { 'acuan-1': [[1, 3, 46024]] }));
        expect(sama.edits.size).toBe(0);
        expect(sama.galat.size).toBe(0);
    });

    it('refuses a number that landed in a text column, because a leading zero may be gone', () => {
        const b = bangunBukuAcuan(terbaca(), true, { edits: new Map(), galat: new Map() });
        const hasil = bacaPerubahan(b, semua(b, { 'acuan-0': [[1, 2, 123]] }));
        expect(hasil.galat.get(kunciSel('konstanta', '0', 'catatan'))).toMatch(/ketik ulang/i);
        expect(susunRencana(terbaca(), hasil.edits).langkah.length).toBe(1);
        // the page blocks the save on `galat`, which the plan alone does not know
        expect(hasil.galat.size).toBe(1);
    });
});

describe('sidik acuan lembar: the structure of the sheet is guarded', () => {
    function geser(m: MatriksLembar, ubah: (baris: unknown[][]) => void): MatriksLembar {
        const salin = m.map((r) => [...r]);
        ubah(salin);
        return salin;
    }

    it('reads an untouched sheet', () => {
        const b = buku();
        expect(strukturUtuh(b, 'acuan-1', matriksDari(b, 'acuan-1'))).toBe(true);
        expect(bacaPerubahan(b, semua(b)).strukturRusak).toEqual([]);
    });

    it.each([
        ['an inserted row', (m: unknown[][]) => m.splice(1, 0, new Array(m[0].length).fill(null))],
        ['a removed row', (m: unknown[][]) => m.splice(1, 1)],
        ['a removed last row', (m: unknown[][]) => m.splice(2, 1, new Array(m[0].length).fill(null))],
        ['a moved row', (m: unknown[][]) => m.splice(1, 2, m[2], m[1])],
        ['an inserted column', (m: unknown[][]) => m.forEach((r) => r.splice(1, 0, null))],
        ['a removed column', (m: unknown[][]) => m.forEach((r) => r.splice(2, 1))],
    ])('does not read a sheet with %s: no stray edit, save blocked', (_nama, ubah) => {
        const b = buku();
        const m = semua(b);
        m.set('acuan-1', geser(m.get('acuan-1')!, ubah as (baris: unknown[][]) => void));
        const hasil = bacaPerubahan(b, m);
        expect(hasil.strukturRusak).toEqual(['satuan']);
        expect(hasil.edits.size).toBe(0);
        expect(hasil.terkunci).toEqual([]);
        expect(hasil.dibaca.has('satuan')).toBe(false);
        // the other sheet is still read, and the edits of the broken one are kept by the merge
        expect(hasil.dibaca.has('konstanta')).toBe(true);
        const lama = new Map([[kunciSel('satuan', 'm3/h', 'faktor'), '5']]);
        expect(gabungEdits(lama, hasil).get(kunciSel('satuan', 'm3/h', 'faktor'))).toBe('5');
    });

    it('refuses the commands that change the structure, and the value commands only while locked', () => {
        for (const id of ['sheet.command.insert-row-before', 'sheet.command.insert-col-after', 'sheet.command.remove-row-by-range', 'sheet.command.remove-col-by-range', 'sheet.command.move-rows', 'sheet.command.move-cols', 'sheet.command.set-worksheet-name', 'sheet.command.remove-sheet', 'sheet.command.insert-sheet', 'sheet.command.set-col-hidden']) {
            expect(perintahDitolak(id, false), id).toBeDefined();
        }
        expect(perintahDitolak('sheet.command.set-range-values', false)).toBeUndefined();
        expect(perintahDitolak('sheet.command.paste', false)).toBeUndefined();
        expect(perintahDitolak('sheet.command.set-range-values', true)).toBeDefined();
        expect(perintahDitolak('sheet.command.paste', true)).toBeDefined();
        expect(perintahDitolak('sheet.command.auto-fill', true)).toBeDefined();
        expect(perintahDitolak('sheet.operation.set-selections', true)).toBeUndefined();
        expect(perintahDitolak('sheet.command.set-worksheet-activate', true)).toBeUndefined();
    });
});

describe('sidik acuan lembar: formulas without a result and number-or-text columns', () => {
    it('does not read a formula without a result as an empty edit, and keeps the edit it had', () => {
        const b = buku();
        const kunci = kunciSel('konstanta', '0', 'wringing_um');
        const m = semua(b, { 'acuan-0': [[1, 1, null]] });
        const rumus = new Map<string, MatriksLembar>([['acuan-0', [[], ['', '=1+1']]]]);
        const hasil = bacaPerubahan(b, m, rumus);
        expect(hasil.edits.has(kunci)).toBe(false);
        expect(hasil.tertunda.has(kunci)).toBe(true);
        expect(gabungEdits(new Map([[kunci, '2']]), hasil).get(kunci)).toBe('2');
        expect(gabungEdits(new Map(), hasil).has(kunci)).toBe(false);
    });

    const AT = lembar({ kode: 'at', jenis: 'objek', jalur: 'at', kolom: [kolom('a', 'angka_atau_teks'), kolom('b', 'angka_atau_teks')] });
    const isiAt = parseJsonAngkaTeks('{"at": {"a": 5, "b": "abc"}}');
    const bAt = bangunBukuAcuan(bacaVersi([AT], isiAt), true, { edits: new Map(), galat: new Map() });
    const kirim = (r: number, c: number, v: unknown) => bacaPerubahan(bAt, new Map([['acuan-0', matriksDari(bAt, 'acuan-0', [[r, c, v]])]]));

    it('makes the cells of that column text cells, so the sheet does not turn 007 into 7', () => {
        const gaya = bAt.data.styles as Record<string, { n?: { pattern: string } }>;
        expect(gaya[String(bAt.data.sheets['acuan-0'].cellData?.[1]?.[1]?.s)].n?.pattern).toBe('@');
    });

    it('refuses leading zeros where the cell holds a number, and allows them where it holds a text', () => {
        const a = kirim(1, 1, '007');
        expect(a.galat.get(kunciSel('at', '0', 'a'))).toMatch(/nol di depan/);
        const b2 = kirim(1, 2, '007');
        expect(b2.galat.size).toBe(0);
        expect(b2.edits.get(kunciSel('at', '0', 'b'))).toBe('007');
        expect(kirim(1, 1, '1.5').edits.get(kunciSel('at', '0', 'a'))).toBe('1.5');
        expect(kirim(1, 1, '1.5').galat.size).toBe(0);
    });
});
