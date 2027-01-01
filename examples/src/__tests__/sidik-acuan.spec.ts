import { describe, expect, it } from 'vitest';
import type { IKolomAcuan, ILembarAcuan, ISuntinganSel } from '../sidik/api/tipe';
import {
    angkaTepat,
    bacaLembar,
    bacaVersi,
    bisaDiedit,
    bisaDisunting,
    jelaskanGalatAcuan,
    kirimRencana,
    kunciSel,
    periksaAlasanAcuan,
    periksaNilaiSel,
    pilihVersiAwal,
    ringkasHasilKirim,
    selBerbeda,
    susunRencana,
    TEKS_PENGESAHAN_ACUAN,
    teksSel,
    teksSunting,
    urutkanBarisTampil,
    versiData,
} from '../sidik/acuan-grid';
import { AngkaTeks, keNilaiSel, kePolos, keTeksJson, parseJsonAngkaTeks } from '../sidik/api/angka-teks';
import { ApiError, apiErrorFromResponse } from '../sidik/api/galat';
import { JALUR_ACUAN } from '../sidik/api/jalur';
import { json, mockClient } from './sidik-mock';

function kolom(kode: string, tipe = 'desimal', sebagian: Partial<IKolomAcuan> = {}): IKolomAcuan {
    return { kode, label: kode, tipe, satuan: null, asal: null, perlu_konfirmasi: false, ...sebagian };
}

function lembar(sebagian: Partial<ILembarAcuan> & { kode: string; jenis: string; kolom: IKolomAcuan[] }): ILembarAcuan {
    return { label: sebagian.kode, jalur: '', kunci: null, boleh_tambah_baris: false, ...sebagian };
}

const baca = (teks: string) => parseJsonAngkaTeks(teks);

const KONSTANTA = lembar({ kode: 'konstanta', jenis: 'objek', jalur: 'konstanta', kolom: [kolom('wringing_um'), kolom('catatan', 'teks_kosong')] });
const SATUAN = lembar({ kode: 'satuan', jenis: 'baris', jalur: 'satuan', kunci: 'satuan', kolom: [kolom('satuan', 'teks'), kolom('faktor')] });
const TITIK = lembar({ kode: 'titik', jenis: 'daftar', jalur: 'titik', kunci: 'nominal', kolom: [kolom('nominal'), kolom('koreksi'), kolom('aktif', 'boolean')] });

const ISI = baca(`{
  "konstanta": {"wringing_um": 0.50, "catatan": null},
  "satuan": {"m3/h": {"faktor": 1.0}, "l/min": {"faktor": 0.06}},
  "titik": [{"nominal": 1.0, "koreksi": 0.001, "aktif": true}, {"nominal": 25.4, "koreksi": -0.0020, "aktif": false}]
}`);

describe('sidik number-preserving JSON reader', () => {
    it('keeps every number as the text the server wrote', () => {
        const pohon = baca('{"a":20.0,"b":[1,2.50,-0.0,1e-7],"c":"x"}');
        expect(keTeksJson(pohon)).toBe('{"a":20.0,"b":[1,2.50,-0.0,1e-7],"c":"x"}');
        expect(kePolos(pohon)).toEqual({ a: 20, b: [1, 2.5, -0, 1e-7], c: 'x' });
    });

    it('does not round a literal longer than a double holds', () => {
        const pohon = baca('{"n":0.1234567890123456789012345}');
        expect(keNilaiSel((pohon as Map<string, never>).get('n'))).toEqual({ jenis: 'angka', teks: '0.1234567890123456789012345' });
    });

    it('reads strings with escapes, empty containers, and keeps key order', () => {
        const pohon = baca('{"z":"a\\"b\\u00e9","m":{},"l":[],"1":true,"0":null}');
        expect([...(pohon as Map<string, unknown>).keys()]).toEqual(['z', 'm', 'l', '1', '0']);
        expect((pohon as Map<string, unknown>).get('z')).toBe('a"bé');
    });

    it('refuses what is not JSON', () => {
        for (const salah of ['', '{', '[1,]', '{"a":1,}', '01', '{"a" 1}', '[1] x', 'nul']) {
            expect(() => parseJsonAngkaTeks(salah), salah).toThrow(SyntaxError);
        }
    });

    it('describes a value for a cell', () => {
        expect(keNilaiSel(null)).toEqual({ jenis: 'kosong' });
        expect(keNilaiSel(true)).toEqual({ jenis: 'bool', nilai: true });
        expect(keNilaiSel('ab')).toEqual({ jenis: 'teks', teks: 'ab' });
        expect(keNilaiSel(new AngkaTeks('200.0'))).toEqual({ jenis: 'angka', teks: '200.0' });
        expect(keNilaiSel(baca('[1.0,2]'))).toEqual({ jenis: 'struktur', teks: '[1.0,2]' });
    });
});

describe('sidik reading the cells of a version', () => {
    it('reads an `objek` sheet as one row with key 0, and keeps the number text', () => {
        const baris = bacaLembar(KONSTANTA, ISI);
        expect(baris.map((b) => b.kunci)).toEqual(['0']);
        expect(teksSel(baris[0].sel.get('wringing_um'))).toBe('0.50');
        expect(baris[0].sel.get('catatan')).toEqual({ jenis: 'kosong' });
    });

    it('reads a `baris` sheet with the map keys as row keys, including a slash', () => {
        const baris = bacaLembar(SATUAN, ISI);
        expect(baris.map((b) => b.kunci)).toEqual(['m3/h', 'l/min']);
        expect(teksSel(baris[0].sel.get('satuan'))).toBe('m3/h');
        expect(teksSel(baris[0].sel.get('faktor'))).toBe('1.0');
    });

    it('reads a `daftar` sheet by the key column, a float key without its trailing zero (as PHP prints it)', () => {
        const baris = bacaLembar(TITIK, ISI);
        expect(baris.map((b) => b.kunci)).toEqual(['1', '25.4']);
        expect(teksSel(baris[1].sel.get('koreksi'))).toBe('-0.0020');
        expect(baris[1].sel.get('aktif')).toEqual({ jenis: 'bool', nilai: false });
    });

    it('uses the position when a list has no key column', () => {
        const tanpa = lembar({ kode: 'p', jenis: 'daftar', jalur: 'titik', kolom: [kolom('koreksi')] });
        expect(bacaLembar(tanpa, ISI).map((b) => b.kunci)).toEqual(['0', '1']);
    });

    it('prefixes the parent for a path with a star', () => {
        const isi = baca('{"varian":[{"titik":[{"x":1},{"x":2}]},{"titik":[{"x":3}]}]}');
        const l = lembar({ kode: 'v', jenis: 'daftar', jalur: 'varian/*/titik', kolom: [kolom('x')] });
        expect(bacaLembar(l, isi).map((b) => b.kunci)).toEqual(['0:0', '0:1', '1:0']);
        const o = lembar({ kode: 'o', jenis: 'objek', jalur: 'varian/*', kolom: [kolom('titik', 'daftar_angka')] });
        expect(bacaLembar(o, isi).map((b) => b.kunci)).toEqual(['0:0', '1:0']);
    });

    it('reads a root path and a map of plain values', () => {
        const akar = lembar({ kode: 'a', jenis: 'objek', jalur: '', kolom: [kolom('k')] });
        expect(teksSel(bacaLembar(akar, baca('{"k": 3}'))[0].sel.get('k'))).toBe('3');
        const peta = lembar({ kode: 'm', jenis: 'baris', jalur: 'm', kunci: 'kunci', kolom: [kolom('kunci', 'teks'), kolom('nilai')] });
        const baris = bacaLembar(peta, baca('{"m":{"101.6":2.0,"200":3}}'));
        expect(baris.map((b) => [b.kunci, teksSel(b.sel.get('nilai'))])).toEqual([['101.6', '2.0'], ['200', '3']]);
    });

    it('leaves a column that is not in the file out of the row', () => {
        const baris = bacaLembar(lembar({ kode: 'k', jenis: 'objek', jalur: 'konstanta', kolom: [kolom('wringing_um'), kolom('tidak_ada')] }), ISI);
        expect(baris[0].sel.has('tidak_ada')).toBe(false);
    });

    it('reads every sheet of a schema', () => {
        expect(bacaVersi([KONSTANTA, SATUAN, TITIK], ISI).map((t) => t.baris.length)).toEqual([1, 2, 2]);
    });
});

describe('sidik what a cell may become', () => {
    it('refuses the key column, lists, absent cells and structures', () => {
        expect(bisaDiedit(SATUAN, kolom('satuan', 'teks'), { jenis: 'teks', teks: 'x' }).bisa).toBe(false);
        expect(bisaDiedit(KONSTANTA, kolom('l', 'daftar_angka'), { jenis: 'struktur', teks: '[]' }).bisa).toBe(false);
        expect(bisaDiedit(KONSTANTA, kolom('x'), undefined).bisa).toBe(false);
        expect(bisaDiedit(KONSTANTA, kolom('x'), { jenis: 'struktur', teks: '{}' }).bisa).toBe(false);
        expect(bisaDiedit(KONSTANTA, kolom('x', 'tipe_baru'), { jenis: 'angka', teks: '1' }).bisa).toBe(false);
        expect(bisaDiedit(KONSTANTA, kolom('x'), { jenis: 'angka', teks: '1' }).bisa).toBe(true);
    });

    it('sends a number as a number, a comma as a point', () => {
        expect(periksaNilaiSel(kolom('x'), '0,123', undefined)).toEqual({ nilai: 0.123 });
        expect(periksaNilaiSel(kolom('x'), ' -5 ', undefined)).toEqual({ nilai: -5 });
        expect(periksaNilaiSel(kolom('x'), '', undefined)).toEqual({ galat: 'Wajib diisi.' });
        expect(periksaNilaiSel(kolom('x'), 'abc', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'desimal_kosong'), '', undefined)).toEqual({ nilai: null });
    });

    it('never rounds: a literal a double cannot hold exactly is refused', () => {
        expect(angkaTepat('0.1')).toEqual({ nilai: 0.1 });
        expect(angkaTepat('0.30000000000000004')).toEqual({ nilai: 0.30000000000000004 });
        expect(angkaTepat('0.1000000000000000055511151231257827')).toHaveProperty('galat');
        expect(angkaTepat('12345678901234567890')).toHaveProperty('galat');
        expect(angkaTepat('0.0000001')).toEqual({ nilai: 1e-7 });
        expect(angkaTepat('-0.0')).toEqual({ nilai: -0 });
    });

    it('checks each column type', () => {
        expect(periksaNilaiSel(kolom('x', 'bulat'), '12', undefined)).toEqual({ nilai: 12 });
        expect(periksaNilaiSel(kolom('x', 'bulat'), '1.5', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'bulat'), '9007199254740993', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'teks'), 'Mitutoyo', undefined)).toEqual({ nilai: 'Mitutoyo' });
        expect(periksaNilaiSel(kolom('x', 'teks'), '', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'teks'), 'a'.repeat(256), undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'teks'), 'a\u0007b', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'teks_kosong'), '', undefined)).toEqual({ nilai: null });
        expect(periksaNilaiSel(kolom('x', 'tanggal'), '2027-03-31', undefined)).toEqual({ nilai: '2027-03-31' });
        expect(periksaNilaiSel(kolom('x', 'tanggal'), '2027-02-30', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'boolean'), 'false', undefined)).toEqual({ nilai: false });
        expect(periksaNilaiSel(kolom('x', 'boolean'), 'ya', undefined)).toHaveProperty('galat');
        expect(periksaNilaiSel(kolom('x', 'daftar_angka'), '1', undefined)).toHaveProperty('galat');
    });

    it('keeps a text cell text, and lets a number cell of the either-kind column be a number', () => {
        expect(periksaNilaiSel(kolom('x', 'angka_atau_teks'), '200', { jenis: 'teks', teks: 'A' })).toEqual({ nilai: '200' });
        expect(periksaNilaiSel(kolom('x', 'angka_atau_teks'), '200', { jenis: 'angka', teks: '100' })).toEqual({ nilai: 200 });
        expect(periksaNilaiSel(kolom('x', 'angka_atau_teks'), 'penuh', { jenis: 'angka', teks: '100' })).toEqual({ nilai: 'penuh' });
    });

    it('checks the reason', () => {
        expect(periksaAlasanAcuan('ab')).toContain('minimal 3');
        expect(periksaAlasanAcuan('  abc ')).toBeNull();
        expect(periksaAlasanAcuan('a'.repeat(501))).toContain('maksimal 500');
    });
});

describe('sidik which cells changed', () => {
    const terbaca = bacaVersi([KONSTANTA, SATUAN, TITIK], ISI);

    it('compares strictly between versions: 200 and 200.0 differ, absent differs from empty', () => {
        expect(selBerbeda({ jenis: 'angka', teks: '200' }, { jenis: 'angka', teks: '200.0' })).toBe(true);
        expect(selBerbeda({ jenis: 'angka', teks: '0.5' }, { jenis: 'angka', teks: '0.5' })).toBe(false);
        expect(selBerbeda({ jenis: 'kosong' }, undefined)).toBe(true);
        expect(selBerbeda(undefined, undefined)).toBe(false);
        expect(selBerbeda({ jenis: 'teks', teks: '1' }, { jenis: 'angka', teks: '1' })).toBe(true);
    });

    it('plans only the cells that are a real change, in sheet order, with the number as a number', () => {
        const edits = new Map([
            [kunciSel('titik', '25.4', 'koreksi'), '0,003'],
            [kunciSel('konstanta', '0', 'wringing_um'), '0.5'],
            [kunciSel('konstanta', '0', 'catatan'), 'baru'],
            [kunciSel('satuan', 'm3/h', 'faktor'), '1.5'],
        ]);
        const rencana = susunRencana(terbaca, edits);
        expect(rencana.galat.size).toBe(0);
        expect(rencana.tanpaPerubahan).toEqual([kunciSel('konstanta', '0', 'wringing_um')]);
        expect(rencana.langkah.map((l) => [l.lembar, l.kunciBaris, l.kolom, l.nilai])).toEqual([
            ['konstanta', '0', 'catatan', 'baru'],
            ['satuan', 'm3/h', 'faktor', 1.5],
            ['titik', '25.4', 'koreksi', 0.003],
        ]);
    });

    it('sends nothing when one typed cell is wrong, and says which', () => {
        const salah = kunciSel('konstanta', '0', 'wringing_um');
        const rencana = susunRencana(terbaca, new Map([[salah, 'abc'], [kunciSel('titik', '1', 'koreksi'), '0.002']]));
        expect([...rencana.galat.keys()]).toEqual([salah]);
    });

    it('flags an edit whose cell is gone after a reload, and a cell that cannot be edited', () => {
        const hilang = kunciSel('titik', '99', 'koreksi');
        const kunci = kunciSel('satuan', 'm3/h', 'satuan');
        const rencana = susunRencana(terbaca, new Map([[hilang, '1'], [kunci, 'x']]));
        expect(rencana.galat.get(hilang)).toContain('tidak ada di draf');
        expect(rencana.galat.get(kunci)).toContain('kunci baris');
    });

    it('asks for the confirmation of a column that needs it', () => {
        const peka = lembar({ kode: 'p', jenis: 'objek', jalur: 'konstanta', kolom: [kolom('wringing_um', 'desimal', { perlu_konfirmasi: true })] });
        const rencana = susunRencana(bacaVersi([peka], ISI), new Map([[kunciSel('p', '0', 'wringing_um'), '0.6']]));
        expect(rencana.langkah[0].konfirmasiKolom).toBe(true);
    });

    it('treats a comma and a point as one number, and the same text as no change', () => {
        const rencana = susunRencana(terbaca, new Map([[kunciSel('titik', '25.4', 'koreksi'), '-0,0020'], [kunciSel('titik', '1', 'aktif'), 'true']]));
        expect(rencana.langkah).toEqual([]);
        expect(rencana.tanpaPerubahan).toHaveLength(2);
    });
});

describe('sidik the sentence of an error', () => {
    function http(status: number, body: unknown): ApiError {
        return apiErrorFromResponse(status, body);
    }

    it('says "draf berubah, muat ulang" for a 409 draf_berubah and stops the save', () => {
        const p = jelaskanGalatAcuan(http(409, { kode: 'draf_berubah', hash_terbaru: 'a'.repeat(64) }));
        expect(p.jenis).toBe('draf_berubah');
        expect(p.muatUlang).toBe(true);
        expect(p.hanyaSatuSel).toBe(false);
        expect(p.pesan).toContain('Muat ulang');
    });

    it('knows a version that is no longer a draft, and a second draft', () => {
        expect(jelaskanGalatAcuan(http(409, { kode: 'bukan_draf', rincian: { status: 'diajukan' } })).jenis).toBe('bukan_draf');
        const dua = jelaskanGalatAcuan(http(409, { kode: 'draf_sudah_ada', message: 'Paket ini sudah punya draf v2.' }));
        expect(dua.jenis).toBe('draf_sudah_ada');
        expect(dua.pesan).toContain('draf v2');
    });

    it('lets the save go on after a refusal that belongs to one cell', () => {
        for (const kode of ['sel_tidak_ada', 'presisi_hilang', 'konfirmasi_kolom_wajib', 'nilai_tidak_valid', 'kunci_ambigu']) {
            const p = jelaskanGalatAcuan(http(422, { kode, message: 'x' }));
            expect(p.hanyaSatuSel, kode).toBe(true);
            expect(p.pesan, kode).not.toBe('x');
        }
        expect(jelaskanGalatAcuan(http(422, { kode: 'nilai_sama' })).jenis).toBe('nilai_sama');
        expect(jelaskanGalatAcuan(http(422, { kode: 'skema_versi_beda' })).hanyaSatuSel).toBe(false);
    });

    it('stops for a validation error of the reason (it belongs to every cell)', () => {
        const p = jelaskanGalatAcuan(http(422, { message: 'x', errors: { alasan: ['Alasan minimal 3 karakter.'] } }));
        expect(p.hanyaSatuSel).toBe(false);
        expect(p.pesan).toContain('Alasan minimal 3');
    });

    it('says a Studio token is refused, waits on 429, and marks an unseen answer as maybe stored', () => {
        expect(jelaskanGalatAcuan(http(403, { message: 'Forbidden' })).pesan).toContain('Akses ditolak');
        expect(jelaskanGalatAcuan(apiErrorFromResponse(429, {}, '12')).pesan).toContain('12 detik');
        expect(jelaskanGalatAcuan(http(500, {})).mungkinTersimpan).toBe(true);
        expect(jelaskanGalatAcuan(new ApiError({ status: 0, kind: 'jaringan', message: 'x' })).mungkinTersimpan).toBe(true);
        expect(jelaskanGalatAcuan(http(404, {})).mungkinTersimpan).toBe(false);
    });
});

describe('sidik the one cell at a time save', () => {
    const terbaca = bacaVersi([KONSTANTA, SATUAN, TITIK], ISI);
    const edits = new Map([
        [kunciSel('konstanta', '0', 'catatan'), 'baru'],
        [kunciSel('satuan', 'm3/h', 'faktor'), '1.5'],
        [kunciSel('titik', '25.4', 'koreksi'), '0.003'],
    ]);
    const langkah = susunRencana(terbaca, edits).langkah;
    const h = (n: number) => String(n).repeat(64);

    function jawab(isi: { lembar: string; kunci_baris: string | null; kolom: string }, hash: string) {
        return { versi_id: 5, isi_sha256: hash, lembar: isi.lembar, kunci_baris: isi.kunci_baris ?? '0', kolom: isi.kolom };
    }

    it('carries the hash of each answer into the next request, with one reason', async () => {
        const dikirim: Array<{ base: string; alasan: string; nilai: unknown }> = [];
        let n = 0;
        const hasil = await kirimRencana(langkah, '  Rekalibrasi  ', h(0), async (isi) => {
            dikirim.push({ base: isi.base_isi_sha256, alasan: isi.alasan, nilai: isi.nilai });
            n += 1;
            return jawab(isi, h(n));
        });
        expect(dikirim.map((d) => d.base)).toEqual([h(0), h(1), h(2)]);
        expect(new Set(dikirim.map((d) => d.alasan))).toEqual(new Set(['Rekalibrasi']));
        expect(dikirim.map((d) => d.nilai)).toEqual(['baru', 1.5, 0.003]);
        expect(hasil.disimpan).toHaveLength(3);
        expect(hasil.hash).toBe(h(3));
        expect(ringkasHasilKirim(hasil)).toBe('3 sel disimpan.');
    });

    it('goes on after a refused cell and after a value that was already there', async () => {
        const kode = ['sel_tidak_ada', 'nilai_sama'];
        let i = 0;
        const hasil = await kirimRencana(langkah, 'alasan', h(0), async (isi) => {
            if (i < 2) {
                throw apiErrorFromResponse(422, { kode: kode[i++] });
            }
            return jawab(isi, h(7));
        });
        expect(hasil.ditolak).toHaveLength(1);
        expect(hasil.sudahSama).toHaveLength(1);
        expect(hasil.disimpan).toHaveLength(1);
        expect(hasil.berhenti).toBeUndefined();
        expect(hasil.hash).toBe(h(7));
    });

    it('stops at a 409 draf_berubah and leaves the rest unsent', async () => {
        let i = 0;
        const hasil = await kirimRencana(langkah, 'alasan', h(0), async (isi) => {
            i += 1;
            if (i === 2) {
                throw apiErrorFromResponse(409, { kode: 'draf_berubah', hash_terbaru: h(9) });
            }
            return jawab(isi, h(i));
        });
        expect(i).toBe(2);
        expect(hasil.disimpan).toHaveLength(1);
        expect(hasil.berhenti?.penjelasan.jenis).toBe('draf_berubah');
        expect(hasil.belumDikirim.map((l) => l.kolom)).toEqual(['faktor', 'koreksi']);
        expect(ringkasHasilKirim(hasil)).toContain('berhenti');
    });

    it('stops on a lost connection and says that cell may be stored', async () => {
        const hasil = await kirimRencana(langkah, 'alasan', h(0), async () => {
            throw new ApiError({ status: 0, kind: 'jaringan', message: 'putus' });
        });
        expect(hasil.berhenti?.penjelasan.mungkinTersimpan).toBe(true);
        expect(hasil.belumDikirim).toHaveLength(2);
        expect(ringkasHasilKirim(hasil)).toContain('mungkin sudah tersimpan');
    });
});

describe('sidik versions and words', () => {
    const v = (id: number, nomor: number, status: string, jenis = 'data') => ({
        id,
        paket: 'p',
        jenis,
        nomor,
        status,
        skema_versi: '1',
        dasar_versi_id: null,
        berlaku_mulai: null,
        berlaku_sampai: null,
        isi_sha256: null,
        alasan: null,
        isi: null,
    });

    it('opens the draft first, then the version in force, then the newest', () => {
        const daftar = [v(1, 1, 'pensiun'), v(2, 2, 'aktif'), v(3, 3, 'draf'), v(9, 4, 'draf', 'bentuk')];
        const aktif = { id: 2, nomor: 2, status: 'aktif', berlaku_mulai: null, berlaku_sampai: null, sha256: null };
        expect(pilihVersiAwal({ versi_aktif: aktif }, daftar)).toBe(3);
        expect(pilihVersiAwal({ versi_aktif: aktif }, daftar.filter((x) => x.status !== 'draf'))).toBe(2);
        expect(pilihVersiAwal({ versi_aktif: null }, [v(1, 1, 'pensiun'), v(2, 2, 'ditolak')])).toBe(2);
        expect(pilihVersiAwal({ versi_aktif: null }, [])).toBeNull();
        expect(versiData(daftar).map((x) => x.id)).toEqual([3, 2, 1]);
    });

    it('edits only a draft of the data kind', () => {
        expect(bisaDisunting({ status: 'draf', jenis: 'data' })).toBe(true);
        for (const status of ['aktif', 'diajukan', 'terjadwal', 'pensiun', 'dibuang', 'ditolak']) {
            expect(bisaDisunting({ status, jenis: 'data' }), status).toBe(false);
        }
        expect(bisaDisunting({ status: 'draf', jenis: 'bentuk' })).toBe(false);
    });

    it('shows old and new values of an edit as the server wrote them, and repeats the rule of two people', () => {
        const s: ISuntinganSel = { id: 1, nomor_versi: 2, nilai_lama: '0.5', nilai_baru: null, sumber: 'ketik', alasan: 'x', pengguna: 'A', created_at: null };
        expect(teksSunting(s)).toBe('0.5 → (kosong)');
        expect(TEKS_PENGESAHAN_ACUAN).toBe('Draft yang sudah benar diajukan dari sini; simulasi dan pengesahan ada di menu Pengesahan (aturan dua orang: yang menyunting tidak boleh mengaktifkan). Sertifikat yang sudah terbit tidak berubah.');
    });
});

describe('sidik Data Acuan client', () => {
    const HASH_A = 'a'.repeat(64);
    const HASH_B = 'b'.repeat(64);

    it('has no path for submit, simulate, reject or activate', () => {
        const nama = Object.keys(JALUR_ACUAN).join(' ');
        expect(nama).not.toMatch(/ajukan|simulasi|aktifkan|tolak|sahkan/i);
        for (const jalur of [JALUR_ACUAN.buatDraf('x'), JALUR_ACUAN.suntingSel(1), JALUR_ACUAN.buangDraf(1), JALUR_ACUAN.hash(1), JALUR_ACUAN.versi(1)]) {
            expect(jalur).not.toMatch(/ajukan|simulasi|aktifkan|tolak|sahkan/);
        }
    });

    it('reads packages, one package with its schema, and the version list without touching a number', async () => {
        const { client, calls } = mockClient((c) => {
            if (c.path === '/api/data-acuan/paket') {
                return json({ data: [{ kode: 'micrometer', nama: 'Micrometer', skema_versi: 1, diimpor: true, versi_aktif: { id: 17, nomor: 1, status: 'aktif', berlaku_mulai: '2026-01-01', berlaku_sampai: null, sha256: HASH_A }, jumlah_draf: 0 }] });
            }
            if (c.path === '/api/data-acuan/paket/micrometer') {
                return json({
                    data: {
                        kode: 'micrometer',
                        nama: 'Micrometer',
                        skema_versi: 1,
                        diimpor: true,
                        versi_aktif: null,
                        versi_terjadwal: [],
                        jumlah_draf: 1,
                        jumlah_diajukan: 0,
                        skema: { skema_versi: 1, lembar: [{ kode: 'konstanta', label: 'Konstanta', jalur: 'konstanta', jenis: 'objek', kunci: null, boleh_tambah_baris: false, kolom: [{ kode: 'wringing_um', label: 'Wringing', tipe: 'desimal', satuan: 'um', asal: null, perlu_konfirmasi: true }] }] },
                    },
                });
            }
            if (c.path === '/api/data-acuan/paket/micrometer/versi') {
                return json({ data: [{ id: 42, paket: 'micrometer', jenis: 'data', nomor: 2, status: 'draf', skema_versi: 1, dasar_versi_id: 17, berlaku_mulai: null, berlaku_sampai: null, isi_sha256: null, alasan: 'a' }] });
            }
            return json({ message: 'x' }, 404);
        });
        const daftar = await client.paketAcuan();
        expect(daftar[0]).toMatchObject({ kode: 'micrometer', jumlah_draf: 0, skema: null });
        expect(daftar[0].versi_aktif?.id).toBe(17);
        const paket = await client.detailPaketAcuan('micrometer');
        expect(paket.skema?.lembar[0].kolom[0]).toMatchObject({ kode: 'wringing_um', satuan: 'um', perlu_konfirmasi: true });
        const versi = await client.versiPaketAcuan('micrometer');
        expect(versi[0]).toMatchObject({ id: 42, status: 'draf', dasar_versi_id: 17, isi: null });
        expect(calls.every((c) => c.method === 'GET')).toBe(true);
    });

    it('keeps `20.0` and a long literal of `isi` as text, and the other fields as numbers', async () => {
        const { client } = mockClient(() => new Response(
            '{"data":{"id":42,"paket":"micrometer","jenis":"data","nomor":2,"status":"draf","skema_versi":1,"dasar_versi_id":17,"isi_sha256":null,"alasan":"a","isi":{"konstanta":{"wringing_um":20.0,"x":0.1234567890123456789}}}}',
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        ));
        const v = await client.isiVersiAcuan(42);
        expect(v.id).toBe(42);
        expect(v.nomor).toBe(2);
        expect(v.dasar_versi_id).toBe(17);
        const baris = bacaLembar(lembar({ kode: 'k', jenis: 'objek', jalur: 'konstanta', kolom: [kolom('wringing_um'), kolom('x')] }), v.isi as never);
        expect(teksSel(baris[0].sel.get('wringing_um'))).toBe('20.0');
        expect(teksSel(baris[0].sel.get('x'))).toBe('0.1234567890123456789');
    });

    it('refuses a version answer without `isi`, and a hash that is not 64 hex', async () => {
        const { client } = mockClient((c) => (c.path.endsWith('/hash') ? json({ data: { versi_id: 1, status: 'draf', isi_sha256: 'xyz' } }) : json({ data: { id: 1, jenis: 'data', nomor: 1, status: 'aktif' } })));
        await expect(client.isiVersiAcuan(1)).rejects.toMatchObject({ kind: 'kontrak' });
        await expect(client.hashDrafAcuan(1)).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('encodes a row key with a slash in the history path and reads the values as text', async () => {
        const { client, calls } = mockClient(() => new Response(
            '{"data":{"paket":"flowmeter","versi":{"id":42,"nomor":2,"status":"draf","berlaku_mulai":null,"berlaku_sampai":null,"sha256":null},"lembar":"satuan","kunci":"m3/h","kolom":{"kode":"faktor"},"ada":true,"nilai":1.0,'
            + `"riwayat":[{"versi":{"id":17,"nomor":1,"status":"aktif","berlaku_mulai":"2026-01-01","berlaku_sampai":null,"sha256":"${HASH_A}"},"ada":true,"nilai":0.50}],`
            + '"suntingan":[{"id":9,"paket_acuan_versi_id":42,"nomor_versi":2,"nilai_lama":"0.5","nilai_baru":"1.0","sumber":"ketik","alasan":"cek","user":{"id":3,"nama":"Budi"},"created_at":"2026-12-07T01:00:00+00:00"}]}}',
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        ));
        const r = await client.riwayatSelAcuan(42, 'satuan', 'm3/h', 'faktor');
        expect(calls[0].path).toBe('/api/data-acuan/versi/42/sel/satuan/m3%2Fh/faktor/riwayat');
        expect(teksSel(r.nilai)).toBe('1.0');
        expect(teksSel(r.riwayat[0].nilai)).toBe('0.50');
        expect(r.riwayat[0].versi?.nomor).toBe(1);
        expect(r.suntingan[0]).toMatchObject({ nilai_lama: '0.5', nilai_baru: '1.0', pengguna: 'Budi', nomor_versi: 2 });
    });

    it('reads the answers of the hash, the new draft, an edit and a discard', async () => {
        const { client } = mockClient((c) => {
            if (c.method === 'POST') {
                return json({ data: { versi_id: 42, paket: 'micrometer', nomor: 2, status: 'draf', dasar_versi_id: 17, isi_sha256: HASH_A } }, 201);
            }
            if (c.method === 'PUT') {
                return json({ data: { versi_id: 42, isi_sha256: HASH_B, sel: { lembar: 'konstanta', kunci_baris: '0', kolom: 'wringing_um', nilai_lama: 0.5, nilai_baru: 0.123 } } });
            }
            if (c.method === 'DELETE') {
                return json({ data: { versi_id: 42, status: 'dibuang' } });
            }
            return json({ data: { versi_id: 42, status: 'draf', isi_sha256: HASH_A } });
        });
        expect(await client.hashDrafAcuan(42)).toBe(HASH_A);
        const draf = await client.buatDrafAcuan('micrometer', 'Rekalibrasi');
        expect(draf).toMatchObject({ versi_id: 42, nomor: 2, status: 'draf', dasar_versi_id: 17, isi_sha256: HASH_A });
        const hasil = await client.suntingSelAcuan(42, { lembar: 'konstanta', kunci_baris: '0', kolom: 'wringing_um', nilai: 0.123, alasan: 'Rekalibrasi', base_isi_sha256: HASH_A, konfirmasi_kolom: false });
        expect(hasil.isi_sha256).toBe(HASH_B);
        await expect(client.buangDrafAcuan(42, 'salah paket')).resolves.toBeUndefined();
    });

    it('sends the exact paths and bodies of the three writes', async () => {
        const panggilan: Array<{ metode: string; path: string; badan: string | undefined }> = [];
        const { createStudioClient } = await import('../sidik/api/client');
        const { createTokenStore } = await import('../sidik/api/sesi');
        const simpan = new Map<string, string>();
        const tokenStore = createTokenStore({
            getItem: (k: string) => simpan.get(k) ?? null,
            setItem: (k: string, v: string) => void simpan.set(k, v),
            removeItem: (k: string) => void simpan.delete(k),
        } as Storage);
        tokenStore.set('token-uji');
        const client = createStudioClient({
            baseUrl: 'http://localhost:8000',
            tokenStore,
            fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
                panggilan.push({ metode: init?.method ?? 'GET', path: new URL(String(input)).pathname, badan: typeof init?.body === 'string' ? init.body : undefined });
                if (init?.method === 'PUT') {
                    return json({ data: { versi_id: 42, isi_sha256: HASH_B, sel: { lembar: 'konstanta', kunci_baris: '0', kolom: 'wringing_um', nilai_lama: 0.5, nilai_baru: 0.123 } } });
                }
                if (init?.method === 'POST') {
                    return json({ data: { versi_id: 42, nomor: 2, status: 'draf', dasar_versi_id: 17, isi_sha256: HASH_A } }, 201);
                }
                return json({ data: { versi_id: 42, status: 'dibuang' } });
            }) as typeof fetch,
        });
        await client.buatDrafAcuan('micrometer', 'Rekalibrasi standar');
        await client.suntingSelAcuan(42, { lembar: 'konstanta', kunci_baris: null, kolom: 'wringing_um', nilai: 0.123, alasan: 'Rekalibrasi standar', base_isi_sha256: HASH_A, konfirmasi_kolom: false });
        await client.suntingSelAcuan(42, { lembar: 'k', kunci_baris: '0', kolom: 'n', nilai: 3, alasan: 'abc', base_isi_sha256: HASH_B, konfirmasi_kolom: true });
        await client.buangDrafAcuan(42, 'salah paket');
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual([
            'POST /api/studio/data-acuan/paket/micrometer/draf',
            'PUT /api/studio/data-acuan/versi/42/sel',
            'PUT /api/studio/data-acuan/versi/42/sel',
            'DELETE /api/studio/data-acuan/versi/42',
        ]);
        expect(JSON.parse(panggilan[0].badan ?? '')).toEqual({ alasan: 'Rekalibrasi standar' });
        // The number is a JSON number, not text, and `null` stays `null`.
        expect(panggilan[1].badan).toContain('"nilai":0.123,');
        expect(panggilan[1].badan).toContain('"kunci_baris":null');
        expect(panggilan[2].badan).toContain('"nilai":3,');
        expect(panggilan[2].badan).toContain('"konfirmasi_kolom":true');
        expect(JSON.parse(panggilan[3].badan ?? '')).toEqual({ alasan: 'salah paket' });
    });

    it('turns a 409 draf_berubah into an ApiError that carries the code', async () => {
        const { client } = mockClient(() => json({ message: 'Draf sudah berubah.', kode: 'draf_berubah', hash_terbaru: HASH_B }, 409));
        const galat = await client.suntingSelAcuan(42, { lembar: 'k', kunci_baris: '0', kolom: 'n', nilai: 1, alasan: 'abc', base_isi_sha256: HASH_A, konfirmasi_kolom: false }).catch((e: unknown) => e);
        expect(galat).toBeInstanceOf(ApiError);
        expect(jelaskanGalatAcuan(galat).jenis).toBe('draf_berubah');
    });

    it('refuses an edit answer whose hash is not 64 hex (the next edit would carry it)', async () => {
        const { client } = mockClient(() => json({ data: { versi_id: 42, isi_sha256: 'pendek', sel: { lembar: 'k', kunci_baris: '0', kolom: 'n' } } }));
        await expect(client.suntingSelAcuan(42, { lembar: 'k', kunci_baris: '0', kolom: 'n', nilai: 1, alasan: 'abc', base_isi_sha256: HASH_A, konfirmasi_kolom: false })).rejects.toMatchObject({ kind: 'kontrak' });
    });
});

describe('ringkasHasilKirim sentence ending', () => {
    it('never ends a summary with two dots', () => {
        const langkah = { kunci: 'k', label: 'Sel A' } as never;
        const hasil = {
            disimpan: [],
            sudahSama: [],
            ditolak: [],
            belumDikirim: [],
            berhenti: { langkah, error: new Error('x'), penjelasan: { pesan: 'Draf berubah sejak dimuat.', muatUlang: true, mungkinTersimpan: false } },
        } as never;
        expect(ringkasHasilKirim(hasil).endsWith('..')).toBe(false);
        expect(ringkasHasilKirim(hasil).endsWith('.')).toBe(true);
    });
});

describe('urutkanBarisTampil', () => {
    const baris = (...kunci: string[]) => kunci.map((k) => ({ kunci: k, sel: new Map<string, never>() }));
    const kunciDari = (b: { kunci: string }[]) => b.map((x) => x.kunci);

    it('orders a map sheet by number, not by text', () => {
        const asal = baris('1.9', '100.0', '11.0', '2.5', '200.0', '1.25');
        expect(kunciDari(urutkanBarisTampil({ jenis: 'baris' }, asal))).toEqual(['1.25', '1.9', '2.5', '11.0', '100.0', '200.0']);
    });

    it('compares the key of the row, not the parent prefix, and leaves the input as it was', () => {
        const asal = baris('b:10', 'b:9', 'a:2', 'b:1');
        const hasil = urutkanBarisTampil({ jenis: 'baris' }, asal);
        expect(kunciDari(hasil)).toEqual(['a:2', 'b:1', 'b:9', 'b:10']);
        expect(kunciDari(asal)).toEqual(['b:10', 'b:9', 'a:2', 'b:1']);
        expect(hasil[0]).toBe(asal[2]);
    });

    it('uses natural text order when a key is not a number', () => {
        expect(kunciDari(urutkanBarisTampil({ jenis: 'baris' }, baris('M10', 'M2', 'M1')))).toEqual(['M1', 'M2', 'M10']);
    });

    it('keeps the file order of a list or object sheet', () => {
        expect(kunciDari(urutkanBarisTampil({ jenis: 'daftar' }, baris('10', '9', '1')))).toEqual(['10', '9', '1']);
        expect(kunciDari(urutkanBarisTampil({ jenis: 'objek' }, baris('0')))).toEqual(['0']);
    });
});
