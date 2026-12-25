import { describe, expect, it } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import type { IGridData } from '../sidik/data-grid';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import {
    ambilMasukan,
    bacaMasukan,
    bolehUbahData,
    JUDUL_KOLOM,
    kirimRencana,
    KOLOM,
    labelCakupan,
    labelStatusPenetapan,
    lapisanSesudahKirim,
    penetapanTerakhir,
    rencanaKirim,
    ringkasHasil,
    selBisaDiedit,
    susunanUtuh,
    susunGrid,
    TEKS_MASUKAN_TIDAK_LENGKAP,
    TEKS_TIDAK_DIKIRIM,
    teksPenetapan,
    teksSel,
} from '../sidik/data-grid';
import { bangunBuku, GAYA, ID_LEMBAR_DATA, LEBAR_KOLOM } from '../sidik/data-lembar';

// The shape follows the final contract of the server (`GET` and `POST /api/studio/parameter-metode`).
// Every request goes to a mock fetch. The real API is never called.

const PILIHAN = [
    { kode: 'semua_titik', label: 'Semua titik', keterangan: 'a', setara_master: 'tidak', bukti_singkat: 'kode' },
    { kode: 'tanpa_titik_pertama', label: 'Tanpa titik pertama', keterangan: 'b', setara_master: 'ya', bukti_singkat: 'workbook' },
];

function penetapan(nomor: number, nilai: string, status: string, mulai: string, id: number | null = nomor + 10) {
    return {
        id,
        nomor,
        nilai,
        berlaku_mulai: mulai,
        dicatat_pada: '2026-11-25T09:12:03+00:00',
        status,
        keputusan_oleh: status === 'disetujui' ? 'Nama TM' : null,
        tanggal_keputusan: status === 'disetujui' ? '2026-11-25' : null,
        catatan: null,
        sumber: 'db',
        jejak: [],
    };
}

function parameter(kunci: string, lingkup: string, daftar: unknown[], aktif = 'semua_titik') {
    return {
        kunci,
        alat: kunci.split('.')[0],
        nama: `Parameter ${kunci}`,
        keterangan: 'Pertanyaan',
        lingkup,
        butir_tm: ['butir#1'],
        dampak: 'Dampak',
        pilihan: PILIHAN,
        bawaan: 'semua_titik',
        aktif_sekarang: aktif,
        penetapan: daftar,
    };
}

const DAFTAR = {
    data: [
        parameter('spektro.max_stdev', 'hitung', [
            penetapan(1, 'tanpa_titik_pertama', 'disetujui', '2026-12-01'),
            penetapan(2, 'semua_titik', 'ditarik', '2026-12-05'),
            penetapan(3, 'tanpa_titik_pertama', 'menunggu_tm', '2026-12-10'),
        ], 'tanpa_titik_pertama'),
        parameter('refrak.beda_suhu', 'cetak', []),
        parameter('termo.titik', 'hitung', [penetapan(1, 'semua_titik', 'disetujui', '2026-11-01', null)]),
    ],
};

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

interface ICall {
    url: string;
    method: string;
    body: unknown;
}

function setup(handler: (call: ICall) => Response | Promise<Response>) {
    const calls: ICall[] = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const call: ICall = {
            url: String(input),
            method: init?.method ?? 'GET',
            body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        };
        calls.push(call);
        return handler(call);
    }) as typeof fetch;
    const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl });
    return { client, calls };
}

function catatBerhasil(call: ICall): Response {
    const isi = call.body as { nilai: string; berlaku_mulai: string; catatan?: string };
    return json({
        message: 'Penetapan dicatat, menunggu keputusan TM. Belum memengaruhi angka.',
        data: { ...penetapan(4, isi.nilai, 'menunggu_tm', isi.berlaku_mulai), catatan: isi.catatan ?? null },
    }, 201);
}

async function muatDaftar() {
    const { client } = setup(() => json(DAFTAR));
    return client.parameterMetode();
}

describe('client: registri parameter metode', () => {
    it('reads every parameter with its decisions from the list route', async () => {
        const { client, calls } = setup(() => json(DAFTAR));
        const daftar = await client.parameterMetode();
        expect(calls).toHaveLength(1);
        expect(calls[0].method).toBe('GET');
        expect(new URL(calls[0].url).pathname).toBe('/api/studio/parameter-metode');
        expect(daftar.map((p) => p.kunci)).toEqual(['spektro.max_stdev', 'refrak.beda_suhu', 'termo.titik']);
        expect(daftar[0].penetapan.map((p) => p.status)).toEqual(['disetujui', 'ditarik', 'menunggu_tm']);
        expect(daftar[0].pilihan[1].kode).toBe('tanpa_titik_pertama');
        // An entry of the registry file has no id.
        expect(daftar[2].penetapan[0].id).toBeNull();
    });

    it('refuses an answer that is not a list', async () => {
        const { client } = setup(() => json({ data: { kunci: 'x' } }));
        await expect(client.parameterMetode()).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('refuses a parameter without its choices', async () => {
        const rusak = { ...DAFTAR.data[0], pilihan: 'bukan daftar' };
        const { client } = setup(() => json({ data: [rusak] }));
        await expect(client.parameterMetode()).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('posts a decision to the route of the key and leaves an empty note out', async () => {
        const { client, calls } = setup(catatBerhasil);
        const hasil = await client.catatPenetapan('spektro.max_stdev', { nilai: 'semua_titik', berlaku_mulai: '2026-12-20', catatan: '  ' });
        expect(calls[0].method).toBe('POST');
        expect(new URL(calls[0].url).pathname).toBe('/api/studio/parameter-metode/spektro.max_stdev/penetapan');
        expect(calls[0].body).toEqual({ nilai: 'semua_titik', berlaku_mulai: '2026-12-20' });
        expect(hasil.penetapan.status).toBe('menunggu_tm');
        expect(hasil.pesan).toContain('Belum memengaruhi angka');
    });

    it('sends the note when there is one', async () => {
        const { client, calls } = setup(catatBerhasil);
        await client.catatPenetapan('termo.titik', { nilai: 'semua_titik', berlaku_mulai: '2026-12-20', catatan: 'Jawaban TM' });
        expect(calls[0].body).toEqual({ nilai: 'semua_titik', berlaku_mulai: '2026-12-20', catatan: 'Jawaban TM' });
    });
});

describe('susunGrid: data ke grid', () => {
    it('makes one row per parameter with the header width', async () => {
        const grid = susunGrid(await muatDaftar());
        expect(grid.judul).toBe(JUDUL_KOLOM);
        expect(grid.baris).toHaveLength(3);
        expect(grid.kunci).toEqual(['spektro.max_stdev', 'refrak.beda_suhu', 'termo.titik']);
        for (const baris of grid.baris) {
            expect(baris).toHaveLength(JUDUL_KOLOM.length);
        }
    });

    it('fills the server columns and leaves the input columns empty', async () => {
        const [baris] = susunGrid(await muatDaftar()).baris;
        expect(baris[KOLOM.kunci]).toBe('spektro.max_stdev');
        expect(baris[KOLOM.nama]).toBe('Parameter spektro.max_stdev');
        expect(baris[KOLOM.cakupan]).toBe('Menggeser angka');
        expect(baris[KOLOM.pilihan]).toBe('semua_titik, tanpa_titik_pertama');
        expect(baris[KOLOM.aktif]).toBe('tanpa_titik_pertama');
        expect(baris[KOLOM.terakhir]).toBe('#3 tanpa_titik_pertama · Menunggu TM · mulai 2026-12-10');
        expect([baris[KOLOM.nilaiBaru], baris[KOLOM.mulaiBaru], baris[KOLOM.catatanBaru], baris[KOLOM.hasil]]).toEqual(['', '', '', '']);
    });

    it('shows that a parameter has no decision yet', async () => {
        const baris = susunGrid(await muatDaftar()).baris[1];
        expect(baris[KOLOM.terakhir]).toBe('Belum ada');
        expect(baris[KOLOM.cakupan]).toBe('Hanya tanggal di sertifikat');
    });

    it('takes the decision with the highest number, not the last one in the list', async () => {
        const daftar = await muatDaftar();
        const terbalik = { ...daftar[0], penetapan: [...daftar[0].penetapan].reverse() };
        expect(penetapanTerakhir(terbalik)?.nomor).toBe(3);
        expect(penetapanTerakhir(daftar[1])).toBeNull();
    });

    it('is the same for the same list', async () => {
        const daftar = await muatDaftar();
        expect(susunGrid(daftar)).toEqual(susunGrid(daftar));
    });

    it('puts kept input and a result text back in the row of its key', async () => {
        const grid = susunGrid(await muatDaftar(), {
            masukan: new Map([['termo.titik', { nilai: 'semua_titik', berlakuMulai: '2026-12-20', catatan: 'n' }]]),
            hasil: new Map([['termo.titik', 'Ditolak: x'], ['refrak.beda_suhu', 'Tercatat']]),
        });
        const diisi = (i: number) => [KOLOM.nilaiBaru, KOLOM.mulaiBaru, KOLOM.catatanBaru, KOLOM.hasil].map((k) => grid.baris[i][k]);
        expect(diisi(2)).toEqual(['semua_titik', '2026-12-20', 'n', 'Ditolak: x']);
        expect(diisi(1)).toEqual(['', '', '', 'Tercatat']);
        expect(diisi(0)).toEqual(['', '', '', '']);
    });

    it('shows a status or a scope the contract does not know as the server sent it', () => {
        expect(labelStatusPenetapan('menunggu_tm')).toBe('Menunggu TM');
        expect(labelStatusPenetapan('disetujui')).toBe('Disetujui');
        expect(labelStatusPenetapan('ditarik')).toBe('Ditarik');
        expect(labelStatusPenetapan('baru_dari_server')).toBe('baru_dari_server');
        expect(labelCakupan('lain')).toBe('lain');
        expect(teksPenetapan(null)).toBe('Belum ada');
    });
});

describe('bacaMasukan dan rencanaKirim: grid ke data', () => {
    function baris(nilai: unknown, mulai: unknown, catatan: unknown): unknown[] {
        const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => 'dari server');
        sel[KOLOM.nilaiBaru] = nilai;
        sel[KOLOM.mulaiBaru] = mulai;
        sel[KOLOM.catatanBaru] = catatan;
        return sel;
    }

    it('reads only the three input cells', () => {
        expect(bacaMasukan(baris(' semua_titik ', '2026-12-20', ' catatan '))).toEqual({
            nilai: 'semua_titik',
            berlakuMulai: '2026-12-20',
            catatan: 'catatan',
        });
    });

    it('turns an empty, missing or odd cell into empty text and a number into its digits', () => {
        expect(teksSel(null)).toBe('');
        expect(teksSel(undefined)).toBe('');
        expect(teksSel(true)).toBe('');
        expect(teksSel(Number.NaN)).toBe('');
        expect(teksSel(46000)).toBe('46000');
        expect(teksSel('   ')).toBe('');
    });

    it('skips rows without input', () => {
        const rencana = rencanaKirim(['a', 'b'], [baris(null, null, null), baris('', '  ', '')]);
        expect(rencana).toEqual([]);
    });

    it('plans a send for a complete row and leaves the empty note out', () => {
        const [satu, dua] = rencanaKirim(['a', 'b'], [baris('semua_titik', '2026-12-20', ''), baris('semua_titik', '2026-12-21', 'Jawaban TM')]);
        expect(satu).toMatchObject({ kunci: 'a', jenis: 'kirim', isi: { nilai: 'semua_titik', berlaku_mulai: '2026-12-20' } });
        expect(satu.jenis === 'kirim' && 'catatan' in satu.isi).toBe(false);
        expect(dua).toMatchObject({ kunci: 'b', jenis: 'kirim', isi: { catatan: 'Jawaban TM' } });
    });

    it('refuses a row that has input but no value or no start date', () => {
        const rencana = rencanaKirim(['a', 'b', 'c'], [baris('semua_titik', '', ''), baris('', '2026-12-20', ''), baris('', '', 'hanya catatan')]);
        expect(rencana.map((r) => r.jenis)).toEqual(['tolak', 'tolak', 'tolak']);
        expect(rencana[0]).toMatchObject({ pesan: TEKS_MASUKAN_TIDAK_LENGKAP });
    });

    it('ties each input to the key of its own row', () => {
        const rencana = rencanaKirim(['a', 'b', 'c'], [baris(null, null, null), baris('semua_titik', '2026-12-20', ''), baris(null, null, null)]);
        expect(rencana.map((r) => r.kunci)).toEqual(['b']);
    });

    it('does not judge the value or the date: the server does', () => {
        const [satu] = rencanaKirim(['a'], [baris('bukan_pilihan', 'kemarin', '')]);
        expect(satu.jenis).toBe('kirim');
    });

    it('does not read past the shorter of the two lists', () => {
        expect(rencanaKirim(['a'], [baris('x', 'y', ''), baris('x', 'y', '')])).toHaveLength(1);
        expect(rencanaKirim(['a', 'b'], [baris('x', 'y', '')])).toHaveLength(1);
    });
});

describe('kirimRencana: kirim lewat endpoint nyata', () => {
    function rencana(kunci: string[]) {
        return rencanaKirim(kunci, kunci.map(() => {
            const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
            sel[KOLOM.nilaiBaru] = 'semua_titik';
            sel[KOLOM.mulaiBaru] = '2026-12-20';
            return sel;
        }));
    }

    it('sends one request per planned row, to the route of that row', async () => {
        const { client, calls } = setup(catatBerhasil);
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua']));
        expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
            '/api/studio/parameter-metode/a.satu/penetapan',
            '/api/studio/parameter-metode/b.dua/penetapan',
        ]);
        expect(hasil.baris.map((b) => b.status)).toEqual(['terkirim', 'terkirim']);
        expect(hasil.baris[0].pesan).toContain('Tercatat sebagai #4');
        expect(hasil.dihentikan).toBe(false);
    });

    it('sends nothing for a refused row', async () => {
        const { client, calls } = setup(catatBerhasil);
        const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        sel[KOLOM.catatanBaru] = 'hanya catatan';
        const hasil = await kirimRencana(client, rencanaKirim(['a.satu'], [sel]));
        expect(calls).toHaveLength(0);
        expect(hasil.baris).toEqual([{ kunci: 'a.satu', status: 'ditolak', pesan: TEKS_MASUKAN_TIDAK_LENGKAP }]);
    });

    it('shows the 422 sentence of the server as it came and goes on with the next row', async () => {
        const { client, calls } = setup((call) => {
            if (call.url.includes('/a.satu/')) {
                return json({
                    message: 'Tanggal mulai berlaku tidak boleh sebelum tanggal server.',
                    kode: 'berlaku_surut',
                    errors: { berlaku_mulai: ['Tanggal mulai berlaku tidak boleh sebelum tanggal server (2026-11-26).'] },
                    rincian: { tanggal_server: '2026-11-26' },
                }, 422);
            }
            return catatBerhasil(call);
        });
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua']));
        expect(calls).toHaveLength(2);
        expect(hasil.baris[0].status).toBe('galat');
        expect(hasil.baris[0].pesan).toBe('Ditolak: Tanggal mulai berlaku tidak boleh sebelum tanggal server (2026-11-26).');
        expect(hasil.baris[1].status).toBe('terkirim');
        expect(hasil.dihentikan).toBe(false);
    });

    it('goes on after a 409 conflict of the number and a 404 of the key', async () => {
        const { client, calls } = setup((call) => {
            if (call.url.includes('/a.satu/')) {
                return json({ message: 'Nomor penetapan bentrok. Muat ulang lalu ulangi.', kode: 'konflik_nomor' }, 409);
            }
            if (call.url.includes('/b.dua/')) {
                return json({ message: 'Not found' }, 404);
            }
            return catatBerhasil(call);
        });
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua', 'c.tiga']));
        expect(calls).toHaveLength(3);
        expect(hasil.baris.map((b) => b.status)).toEqual(['galat', 'galat', 'terkirim']);
        expect(hasil.dihentikan).toBe(false);
    });

    it.each([
        [401, { message: 'Unauthenticated.' }],
        [403, { message: 'Bukan akun Studio.', kode: 'bukan_akun_studio' }],
        [429, { message: 'Kebanyakan percobaan. Tunggu sebentar, terus coba lagi.' }],
        [426, { message: 'Perbarui Studio.', kode: 'klien_kedaluwarsa', versi_minimum: '9.9.9' }],
    ])('stops at status %i and does not send the rest', async (status, badan) => {
        const { client, calls } = setup(() => json(badan, status));
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua', 'c.tiga']));
        expect(calls).toHaveLength(1);
        expect(hasil.dihentikan).toBe(true);
        expect(hasil.baris.map((b) => b.status)).toEqual(['galat', 'tidak_dikirim', 'tidak_dikirim']);
        expect(hasil.baris[1].pesan).toBe(TEKS_TIDAK_DIKIRIM);
        expect(hasil.sesiHabis).toBe(status === 401);
    });

    it('stops when the server cannot be reached and warns that the decision may be recorded', async () => {
        const { client, calls } = setup(() => {
            throw new TypeError('Failed to fetch');
        });
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua']));
        expect(calls).toHaveLength(1);
        expect(hasil.dihentikan).toBe(true);
        expect(hasil.baris[0].pesan).toContain('Belum pasti tersimpan');
        expect(hasil.baris[1].status).toBe('tidak_dikirim');
    });

    it('stops on a success answer of the wrong shape and warns that the decision may be recorded', async () => {
        const { client, calls } = setup(() => json({ data: { nomor: 'bukan angka' } }, 201));
        const hasil = await kirimRencana(client, rencana(['a.satu', 'b.dua']));
        expect(calls).toHaveLength(1);
        expect(hasil.baris[0].status).toBe('galat');
        expect(hasil.baris[0].pesan).toContain('Belum pasti tersimpan');
        expect(hasil.dihentikan).toBe(true);
    });

    it('does not warn about a double record after a plain refusal', async () => {
        const { client } = setup(() => json({ message: 'Nilai bukan pilihan.', kode: 'nilai_bukan_pilihan' }, 422));
        const hasil = await kirimRencana(client, rencana(['a.satu']));
        expect(hasil.baris[0].pesan).not.toContain('Belum pasti tersimpan');
    });
});

describe('lapisanSesudahKirim dan ringkasHasil', () => {
    it('clears the input of a recorded row and keeps the rest so the user can fix it', async () => {
        const { client } = setup((call) => (call.url.includes('/b.dua/') ? json({ message: 'Nilai bukan pilihan.', kode: 'nilai_bukan_pilihan' }, 422) : catatBerhasil(call)));
        const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        sel[KOLOM.nilaiBaru] = 'semua_titik';
        sel[KOLOM.mulaiBaru] = '2026-12-20';
        const kosongSel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        const rencana = rencanaKirim(['a.satu', 'b.dua', 'c.tiga'], [sel, sel, kosongSel]);
        const hasil = await kirimRencana(client, rencana);
        const lapisan = lapisanSesudahKirim(rencana, hasil);
        expect([...lapisan.masukan.keys()]).toEqual(['b.dua']);
        expect(lapisan.masukan.get('b.dua')).toEqual({ nilai: 'semua_titik', berlakuMulai: '2026-12-20', catatan: '' });
        expect([...lapisan.hasil.keys()]).toEqual(['a.satu', 'b.dua']);
        expect(lapisan.hasil.get('b.dua')).toBe('Ditolak: Nilai bukan pilihan.');
        expect(ringkasHasil(hasil)).toBe('1 tercatat, 1 ditolak, 0 belum dikirim.');
    });

    it('keeps the input of a row that was not sent', async () => {
        const { client } = setup(() => json({ message: 'x' }, 429));
        const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        sel[KOLOM.nilaiBaru] = 'semua_titik';
        sel[KOLOM.mulaiBaru] = '2026-12-20';
        const rencana = rencanaKirim(['a.satu', 'b.dua'], [sel, sel]);
        const hasil = await kirimRencana(client, rencana);
        const lapisan = lapisanSesudahKirim(rencana, hasil);
        expect([...lapisan.masukan.keys()]).toEqual(['a.satu', 'b.dua']);
        expect(ringkasHasil(hasil)).toBe('0 tercatat, 1 ditolak, 1 belum dikirim.');
    });
});

describe('bolehUbahData: gerbang tampilan', () => {
    it('opens the input columns only to the accounts of Studio', () => {
        expect(bolehUbahData({ role: 'super_admin', boleh: [], batasan: {} })).toBe(true);
        expect(bolehUbahData({ role: 'studio', boleh: [], batasan: {} })).toBe(true);
    });

    it('fails closed for any other role and for no session', () => {
        expect(bolehUbahData({ role: 'admin', boleh: ['workbook.lihat'], batasan: {} })).toBe(false);
        expect(bolehUbahData({ role: 'viewer', boleh: [], batasan: {} })).toBe(false);
        expect(bolehUbahData({ role: '', boleh: [], batasan: {} })).toBe(false);
        expect(bolehUbahData(null)).toBe(false);
        expect(bolehUbahData(undefined)).toBe(false);
    });
});

describe('ambilMasukan: input yang dipertahankan saat muat ulang', () => {
    function baris(nilai: string, mulai: string, catatan: string): unknown[] {
        const sel: unknown[] = Array.from({ length: JUDUL_KOLOM.length }, () => '');
        sel[KOLOM.nilaiBaru] = nilai;
        sel[KOLOM.mulaiBaru] = mulai;
        sel[KOLOM.catatanBaru] = catatan;
        return sel;
    }

    it('keeps the input of every row that has some, by key, even an incomplete one', () => {
        const peta = ambilMasukan(['a', 'b', 'c'], [baris('semua_titik', '2026-12-20', ''), baris('', '', ''), baris('', '', 'catatan')]);
        expect([...peta.keys()]).toEqual(['a', 'c']);
        expect(peta.get('c')).toEqual({ nilai: '', berlakuMulai: '', catatan: 'catatan' });
    });

    it('gives the grid back what it kept', async () => {
        const daftar = await muatDaftar();
        const kunci = daftar.map((p) => p.kunci);
        const dulu = susunGrid(daftar, { masukan: new Map([[kunci[2], { nilai: 'semua_titik', berlakuMulai: '2026-12-20', catatan: '' }]]) });
        const kembali = ambilMasukan(dulu.kunci, dulu.baris);
        expect(susunGrid(daftar, { masukan: kembali })).toEqual(dulu);
    });
});

describe('selBisaDiedit: yang boleh diketik', () => {
    it('allows only the three input columns of a parameter row', () => {
        expect(selBisaDiedit(1, KOLOM.nilaiBaru, 3, true)).toBe(true);
        expect(selBisaDiedit(3, KOLOM.catatanBaru, 3, true)).toBe(true);
        expect(selBisaDiedit(0, KOLOM.nilaiBaru, 3, true)).toBe(false);
        expect(selBisaDiedit(4, KOLOM.nilaiBaru, 3, true)).toBe(false);
        expect(selBisaDiedit(1, KOLOM.terakhir, 3, true)).toBe(false);
        expect(selBisaDiedit(1, KOLOM.hasil, 3, true)).toBe(false);
        expect(selBisaDiedit(1, KOLOM.kunci, 3, true)).toBe(false);
    });

    it('allows nothing when the account may not change data', () => {
        expect(selBisaDiedit(1, KOLOM.nilaiBaru, 3, false)).toBe(false);
        expect(selBisaDiedit(2, KOLOM.catatanBaru, 3, false)).toBe(false);
    });
});

describe('bangunBuku: grid ke lembar Univer', () => {
    it('writes the titles on row 0 and one parameter per row below it', async () => {
        const grid = susunGrid(await muatDaftar());
        const buku = bangunBuku(grid, true);
        const lembar = buku.sheets[ID_LEMBAR_DATA];
        const sel = lembar.cellData as Record<number, Record<number, { v?: string; s?: string; t?: number }>>;
        expect(buku.sheetOrder).toEqual([ID_LEMBAR_DATA]);
        expect(JUDUL_KOLOM.map((_, k) => sel[0][k].v)).toEqual([...JUDUL_KOLOM]);
        expect(sel[1][KOLOM.kunci].v).toBe('spektro.max_stdev');
        expect(sel[3][KOLOM.kunci].v).toBe('termo.titik');
        expect(sel[3][KOLOM.terakhir].v).toBe('#1 semua_titik · Disetujui · mulai 2026-11-01');
        expect(sel[4]).toBeUndefined();
    });

    it('writes every filled cell as text, never as a number', async () => {
        const grid = susunGrid(await muatDaftar(), {
            masukan: new Map([['termo.titik', { nilai: 'semua_titik', berlakuMulai: '2026-12-20', catatan: '' }]]),
        });
        const lembar = bangunBuku(grid, true).sheets[ID_LEMBAR_DATA];
        const sel = lembar.cellData as Record<number, Record<number, { v?: unknown; t?: number }>>;
        for (const baris of Object.values(sel)) {
            for (const isi of Object.values(baris)) {
                if (isi.v !== undefined) {
                    expect(typeof isi.v).toBe('string');
                    expect(isi.t).toBe(1);
                }
            }
        }
        expect(sel[3][KOLOM.mulaiBaru].v).toBe('2026-12-20');
    });

    it('gives the input cells the text format and keeps empty ones styled', async () => {
        const buku = bangunBuku(susunGrid(await muatDaftar()), true);
        const sel = buku.sheets[ID_LEMBAR_DATA].cellData as Record<number, Record<number, { v?: string; s?: string }>>;
        expect(sel[1][KOLOM.mulaiBaru]).toEqual({ s: GAYA.masukan });
        expect(buku.styles?.[GAYA.masukan]?.n).toEqual({ pattern: '@' });
        expect(sel[1][KOLOM.nilaiBaru].s).toBe(GAYA.masukan);
        expect(sel[1][KOLOM.kunci].s).toBe(GAYA.server);
        expect(sel[1][KOLOM.hasil].s).toBe(GAYA.hasil);
    });

    it('draws the input columns like the server columns when the account may not change data', async () => {
        const buku = bangunBuku(susunGrid(await muatDaftar()), false);
        const sel = buku.sheets[ID_LEMBAR_DATA].cellData as Record<number, Record<number, { s?: string }>>;
        expect(sel[1][KOLOM.nilaiBaru].s).toBe(GAYA.server);
        expect(sel[1][KOLOM.catatanBaru].s).toBe(GAYA.server);
    });

    it('has a width for every column and freezes the row of titles', async () => {
        const lembar = bangunBuku(susunGrid(await muatDaftar()), true).sheets[ID_LEMBAR_DATA];
        expect(LEBAR_KOLOM).toHaveLength(JUDUL_KOLOM.length);
        expect(Object.keys(lembar.columnData ?? {})).toHaveLength(JUDUL_KOLOM.length);
        expect(lembar.freeze?.ySplit).toBe(1);
        expect(lembar.rowCount).toBeGreaterThan(4);
    });

    it('opens an empty registry as titles only', () => {
        const buku = bangunBuku(susunGrid([]), true);
        const sel = buku.sheets[ID_LEMBAR_DATA].cellData as Record<number, unknown>;
        expect(Object.keys(sel)).toEqual(['0']);
    });
});

describe('susunanUtuh: tabel masih seperti yang dimuat', () => {
    async function sheetUtuh(): Promise<{ seluruh: unknown[][]; grid: IGridData }> {
        const grid = susunGrid(await muatDaftar());
        return { seluruh: [[...JUDUL_KOLOM], ...grid.baris.map((b) => [...b])], grid };
    }

    it('accepts the sheet as it was loaded, with what the user typed in the input and result columns', async () => {
        const { seluruh, grid } = await sheetUtuh();
        seluruh[2][KOLOM.nilaiBaru] = 'semua_titik';
        seluruh[2][KOLOM.mulaiBaru] = '2026-12-20';
        seluruh[2][KOLOM.catatanBaru] = 'alasan';
        seluruh[3][KOLOM.hasil] = 'teks apa saja';
        expect(susunanUtuh(seluruh, grid)).toBe(true);
    });

    it('accepts an empty registry with its titles', () => {
        expect(susunanUtuh([[...JUDUL_KOLOM]], susunGrid([]))).toBe(true);
    });

    it('refuses a sheet with a row less or more', async () => {
        const { seluruh, grid } = await sheetUtuh();
        expect(susunanUtuh(seluruh.slice(0, -1), grid)).toBe(false);
        expect(susunanUtuh([...seluruh, Array.from({ length: JUDUL_KOLOM.length }, () => '')], grid)).toBe(false);
    });

    it('refuses rows that were swapped, as a sort does', async () => {
        const { seluruh, grid } = await sheetUtuh();
        [seluruh[1], seluruh[2]] = [seluruh[2], seluruh[1]];
        expect(susunanUtuh(seluruh, grid)).toBe(false);
    });

    it('refuses a cleared or changed cell in any column that comes from the server', async () => {
        for (const kolom of [KOLOM.kunci, KOLOM.alat, KOLOM.nama, KOLOM.cakupan, KOLOM.pilihan, KOLOM.aktif, KOLOM.terakhir]) {
            const { seluruh, grid } = await sheetUtuh();
            seluruh[1][kolom] = '';
            expect(susunanUtuh(seluruh, grid), `kolom ${kolom} dikosongkan`).toBe(false);
            seluruh[1][kolom] = 'diganti';
            expect(susunanUtuh(seluruh, grid), `kolom ${kolom} diganti`).toBe(false);
        }
    });

    it('refuses a title row that moved by one column', async () => {
        const { seluruh, grid } = await sheetUtuh();
        seluruh[0] = ['', ...seluruh[0].slice(0, -1)];
        expect(susunanUtuh(seluruh, grid)).toBe(false);
    });
});
