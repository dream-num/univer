import { describe, expect, it, vi } from 'vitest';
import type { IGridAlat, RencanaAlat } from '../sidik/alat-grid';
import type { IMinimalStorage } from '../sidik/api/sesi';
import type { IAlat, IHalamanAlat } from '../sidik/api/tipe';
import {
    ambilMasukanAlat,
    barisDariAlat,
    bolehKelolaAlat,
    jelaskanGalat,
    JENIS_ALAT,
    JUDUL_ALAT,
    JUMLAH_BARIS_BARU,
    kirimRencanaAlat,
    KOLOM_ALAT,
    labelAlat,
    lapisanSesudahKirimAlat,
    rencanaAlat,
    ringkasHalaman,
    ringkasHasilAlat,
    selBisaDieditAlat,
    susunanUtuhAlat,
    susunGridAlat,
    TEKS_BELUM_PASTI_ALAT,
    TEKS_HAPUS_ATAU_UBAH,
    TEKS_HAPUS_BARU,
    TEKS_HAPUS_KATA,
    TEKS_JSON_BUKAN_DAFTAR,
    TEKS_JSON_RUSAK,
    teksKonfirmasiHapus,
} from '../sidik/alat-grid';
import { bangunBukuAlat, ID_LEMBAR_ALAT } from '../sidik/alat-lembar';
import { createStudioClient, parseAlat } from '../sidik/api/client';
import { ApiError, apiErrorFromResponse } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';

// The equipment grid logic against a mock. The real API is never called.

function alatServer(id: number, ubah: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id,
        nama_alat: `Alat uji ${id}`,
        serial_number: `SN-${id}`,
        kategori: 'SUHU',
        merk: 'Merek Uji',
        pelanggan: { id: 7, nama: 'PT Contoh Uji', alamat: 'Jalan Uji 1' },
        tanggal_kalibrasi_terakhir: '2026-10-01',
        tanggal_jatuh_tempo: '2027-10-01',
        status: 'aktif',
        model: 'M-1',
        no_identifikasi: 'ID-1',
        range_min: '0.00000000',
        range_max: 100,
        satuan: 'C',
        rentang_ukur: '0 - 100 C',
        resolusi: '0.10000000',
        resolusi_rentang: [{ maks: 100, resolusi: 0.1, satuan: 'C' }],
        toleransi: 0.5,
        lokasi: 'Ruang A',
        nama_alat_kemampuan: null,
        ...ubah,
    };
}

function alat(id: number, ubah: Record<string, unknown> = {}): IAlat {
    return parseAlat(alatServer(id, ubah));
}

function halaman(data: IAlat[], ubah: Partial<IHalamanAlat> = {}): IHalamanAlat {
    return { data, halaman: 1, terakhir: 1, total: data.length, perHalaman: 50, adaBerikut: false, ...ubah };
}

/** The rows of the grid as the sheet would hold them after the user typed: a copy to change. */
function salin(grid: IGridAlat): string[][] {
    return grid.baris.map((baris) => [...baris]);
}

function isi(baris: string[], kolom: keyof typeof KOLOM_ALAT, teks: string): void {
    baris[KOLOM_ALAT[kolom]] = teks;
}

function galatHttp(status: number, body: unknown, retryAfter?: string): ApiError {
    return apiErrorFromResponse(status, body, retryAfter);
}

function galatJaringan(): ApiError {
    return new ApiError({ status: 0, kind: 'jaringan', message: 'fetch gagal' });
}

describe('Equipment grid: who may open it and edit it', () => {
    it('opens only for the role Super Admin', () => {
        expect(bolehKelolaAlat({ role: 'super_admin', boleh: [], batasan: {} })).toBe(true);
        expect(bolehKelolaAlat({ role: 'admin', boleh: ['workbook.lihat'], batasan: {} })).toBe(false);
        expect(bolehKelolaAlat({ role: 'teknisi', boleh: [], batasan: {} })).toBe(false);
    });

    it('fails closed without a session', () => {
        expect(bolehKelolaAlat(null)).toBe(false);
        expect(bolehKelolaAlat(undefined)).toBe(false);
    });

    it('lets the user type in the input columns of a data row and nowhere else', () => {
        const jumlahBaris = JUMLAH_BARIS_BARU + 2;
        // Row 0 is the titles.
        expect(selBisaDieditAlat(0, KOLOM_ALAT.nama, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(1, KOLOM_ALAT.nama, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(true);
        // The ID, the answer of the server and the "Hasil kirim" columns are not input.
        expect(selBisaDieditAlat(1, KOLOM_ALAT.id, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(1, KOLOM_ALAT.hasil, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(1, KOLOM_ALAT.pelanggan, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(1, KOLOM_ALAT.rentangUkur, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        // A row under the list is not a row of the grid.
        expect(selBisaDieditAlat(1 + jumlahBaris, KOLOM_ALAT.nama, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
    });

    it('allows the Hapus column only on a row that exists on the server', () => {
        const jumlahBaris = JUMLAH_BARIS_BARU + 2;
        expect(selBisaDieditAlat(1, KOLOM_ALAT.hapus, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(JUMLAH_BARIS_BARU, KOLOM_ALAT.hapus, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(false);
        expect(selBisaDieditAlat(1 + JUMLAH_BARIS_BARU, KOLOM_ALAT.hapus, jumlahBaris, JUMLAH_BARIS_BARU, true)).toBe(true);
    });

    it('allows nothing when the account cannot change data', () => {
        expect(selBisaDieditAlat(1, KOLOM_ALAT.nama, 7, JUMLAH_BARIS_BARU, false)).toBe(false);
        expect(selBisaDieditAlat(JUMLAH_BARIS_BARU + 1, KOLOM_ALAT.hapus, 7, JUMLAH_BARIS_BARU, false)).toBe(false);
    });
});

describe('Equipment grid: building the rows', () => {
    it('puts the empty rows for new equipment first, then the equipment of the page', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        expect(grid.baris).toHaveLength(JUMLAH_BARIS_BARU + 2);
        expect(grid.jumlahBaru).toBe(JUMLAH_BARIS_BARU);
        expect(grid.kunci.slice(0, 2)).toEqual(['baru-0', 'baru-1']);
        expect(grid.kunci.slice(JUMLAH_BARIS_BARU)).toEqual(['10', '11']);
        expect(grid.id.slice(0, JUMLAH_BARIS_BARU).every((nilai) => nilai === null)).toBe(true);
        expect(grid.id.slice(JUMLAH_BARIS_BARU)).toEqual([10, 11]);
        expect(grid.baris[0][KOLOM_ALAT.id]).toBe('baru');
    });

    it('shows only the empty rows when the list is empty', () => {
        const grid = susunGridAlat([]);
        expect(grid.baris).toHaveLength(JUMLAH_BARIS_BARU);
        expect(grid.id.every((nilai) => nilai === null)).toBe(true);
        expect(rencanaAlat(grid, salin(grid))).toEqual([]);
    });

    it('takes the number of empty rows from the caller', () => {
        const grid = susunGridAlat([alat(10)], {}, 10);
        expect(grid.jumlahBaru).toBe(10);
        expect(grid.baris).toHaveLength(11);
        expect(grid.kunci[10]).toBe('10');
    });

    it('shows the columns of the contract from the server answer', () => {
        const baris = barisDariAlat(alat(10, { nama_alat_kemampuan: 'Termometer', toleransi: null }));
        expect(baris[KOLOM_ALAT.id]).toBe('10');
        expect(baris[KOLOM_ALAT.nama]).toBe('Alat uji 10');
        expect(baris[KOLOM_ALAT.serial]).toBe('SN-10');
        expect(baris[KOLOM_ALAT.kategori]).toBe('SUHU');
        expect(baris[KOLOM_ALAT.pelangganId]).toBe('7');
        expect(baris[KOLOM_ALAT.pelanggan]).toBe('PT Contoh Uji');
        expect(baris[KOLOM_ALAT.rentangUkur]).toBe('0 - 100 C');
        expect(baris[KOLOM_ALAT.status]).toBe('aktif');
        expect(baris[KOLOM_ALAT.namaKemampuan]).toBe('Termometer');
        expect(baris[KOLOM_ALAT.toleransi]).toBe('');
        expect(JSON.parse(baris[KOLOM_ALAT.resolusiRentang])).toEqual([{ maks: 100, resolusi: 0.1, satuan: 'C' }]);
        // The server does not send the notes back.
        expect(baris[KOLOM_ALAT.catatan]).toBe('');
        expect(baris[KOLOM_ALAT.hasil]).toBe('');
        expect(baris[KOLOM_ALAT.hapus]).toBe('');
        expect(baris).toHaveLength(JUDUL_ALAT.length);
    });

    it('has one kind of column per title', () => {
        expect(JENIS_ALAT).toHaveLength(JUDUL_ALAT.length);
        expect(JUDUL_ALAT[KOLOM_ALAT.hapus]).toBe('Hapus');
    });

    it('puts back what the user typed, the answer of the last send and the wrong columns, by row key', () => {
        const typed = new Map([['10', Array.from({ length: JUDUL_ALAT.length }, (_, i) => `x${i}`)]]);
        const hasil = new Map([['10', 'Ditolak: contoh'], ['baru-1', 'Ditolak: kosong']]);
        const kolomGalat = new Map([['10', [KOLOM_ALAT.nama, KOLOM_ALAT.serial]]]);
        const grid = susunGridAlat([alat(10)], { masukan: typed, hasil, kolomGalat });
        const baris = JUMLAH_BARIS_BARU;
        expect(grid.baris[baris][KOLOM_ALAT.nama]).toBe(`x${KOLOM_ALAT.nama}`);
        // A server column is never taken from the typed text.
        expect(grid.baris[baris][KOLOM_ALAT.pelanggan]).toBe('PT Contoh Uji');
        expect(grid.baris[baris][KOLOM_ALAT.hasil]).toBe('Ditolak: contoh');
        expect(grid.baris[1][KOLOM_ALAT.hasil]).toBe('Ditolak: kosong');
        expect([...(grid.galat.get(baris) ?? [])].sort()).toEqual([KOLOM_ALAT.nama, KOLOM_ALAT.serial].sort());
    });
});

describe('Equipment grid: the sheet keeps its shape', () => {
    function lembarSeluruh(grid: IGridAlat): string[][] {
        return [[...JUDUL_ALAT], ...salin(grid)];
    }

    it('accepts the sheet as the grid made it, also after the user typed in an input column', () => {
        const grid = susunGridAlat([alat(10)]);
        const seluruh = lembarSeluruh(grid);
        expect(susunanUtuhAlat(seluruh, grid)).toBe(true);
        isi(seluruh[1], 'nama', 'Alat baru');
        isi(seluruh[1 + JUMLAH_BARIS_BARU], 'merk', 'Merek lain');
        expect(susunanUtuhAlat(seluruh, grid)).toBe(true);
    });

    it('refuses a sheet whose title, row count or grey column changed', () => {
        const grid = susunGridAlat([alat(10)]);
        const judulBerubah = lembarSeluruh(grid);
        judulBerubah[0][KOLOM_ALAT.nama] = 'Lain';
        expect(susunanUtuhAlat(judulBerubah, grid)).toBe(false);

        const kurang = lembarSeluruh(grid).slice(0, -1);
        expect(susunanUtuhAlat(kurang, grid)).toBe(false);

        const idBerubah = lembarSeluruh(grid);
        idBerubah[1 + JUMLAH_BARIS_BARU][KOLOM_ALAT.id] = '99';
        expect(susunanUtuhAlat(idBerubah, grid)).toBe(false);

        const pelangganBerubah = lembarSeluruh(grid);
        isi(pelangganBerubah[1 + JUMLAH_BARIS_BARU], 'pelanggan', 'PT Lain');
        expect(susunanUtuhAlat(pelangganBerubah, grid)).toBe(false);
    });

    it('collects what the user typed, by row key, and leaves untouched rows out', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        const data = salin(grid);
        isi(data[0], 'nama', 'Alat baru');
        isi(data[JUMLAH_BARIS_BARU + 1], 'lokasi', 'Ruang B');
        const masukan = ambilMasukanAlat(grid, data);
        expect([...masukan.keys()]).toEqual(['baru-0', '11']);
        expect(masukan.get('baru-0')?.[KOLOM_ALAT.nama]).toBe('Alat baru');
    });
});

describe('Equipment grid: the plan to send', () => {
    it('plans nothing when the user changed nothing', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        expect(rencanaAlat(grid, salin(grid))).toEqual([]);
    });

    it('plans a create for a new row with the required columns, as the types the server wants', () => {
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[0], 'nama', 'Termometer baru');
        isi(data[0], 'serial', 'SN-900');
        isi(data[0], 'kategori', 'SUHU');
        isi(data[0], 'pelangganId', '7');
        isi(data[0], 'rangeMax', '150,5');
        const rencana = rencanaAlat(grid, data);
        expect(rencana).toHaveLength(1);
        expect(rencana[0]).toMatchObject({
            jenis: 'tambah',
            kunci: 'baru-0',
            isi: { nama_alat: 'Termometer baru', serial_number: 'SN-900', kategori: 'SUHU', pelanggan_id: 7, range_max: 150.5 },
        });
        // Only the columns with text are sent.
        const tambah = rencana[0] as Extract<RencanaAlat, { jenis: 'tambah' }>;
        expect(Object.keys(tambah.isi).sort()).toEqual(['kategori', 'nama_alat', 'pelanggan_id', 'range_max', 'serial_number']);
    });

    it('refuses a new row that misses a required column and names the columns', () => {
        const grid = susunGridAlat([]);
        const data = salin(grid);
        isi(data[2], 'nama', 'Tanpa seri');
        const rencana = rencanaAlat(grid, data);
        expect(rencana).toHaveLength(1);
        expect(rencana[0].jenis).toBe('tolak');
        const tolak = rencana[0] as Extract<RencanaAlat, { jenis: 'tolak' }>;
        expect(tolak.kolom).toEqual([KOLOM_ALAT.serial, KOLOM_ALAT.kategori, KOLOM_ALAT.pelangganId]);
        expect(tolak.pesan).toContain('Nomor seri');
        expect(tolak.pesan).toContain('ID pelanggan');
    });

    it('sends the text of a number the user mistyped as it is, so the server answers in its own words', () => {
        const grid = susunGridAlat([]);
        const data = salin(grid);
        isi(data[0], 'nama', 'A');
        isi(data[0], 'serial', 'S');
        isi(data[0], 'kategori', 'SUHU');
        isi(data[0], 'pelangganId', 'tujuh');
        const tambah = rencanaAlat(grid, data)[0] as Extract<RencanaAlat, { jenis: 'tambah' }>;
        expect(tambah.isi.pelanggan_id).toBe('tujuh');
    });

    it('refuses a Hapus mark on a new row', () => {
        const grid = susunGridAlat([]);
        const data = salin(grid);
        isi(data[0], 'hapus', 'hapus');
        const rencana = rencanaAlat(grid, data);
        expect(rencana[0]).toMatchObject({ jenis: 'tolak', pesan: TEKS_HAPUS_BARU, kolom: [KOLOM_ALAT.hapus] });
    });

    it('plans an update with only the columns that changed', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'lokasi', 'Ruang C');
        isi(data[JUMLAH_BARIS_BARU], 'status', 'nonaktif');
        const rencana = rencanaAlat(grid, data);
        expect(rencana).toHaveLength(1);
        expect(rencana[0]).toMatchObject({ jenis: 'ubah', kunci: '10', id: 10, isi: { lokasi: 'Ruang C', status: 'nonaktif' } });
        expect(Object.keys((rencana[0] as Extract<RencanaAlat, { jenis: 'ubah' }>).isi)).toHaveLength(2);
    });

    it('sends null for an optional column the user emptied, and an empty list for the range list', () => {
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'merk', '');
        isi(data[JUMLAH_BARIS_BARU], 'resolusiRentang', '');
        const ubah = rencanaAlat(grid, data)[0] as Extract<RencanaAlat, { jenis: 'ubah' }>;
        expect(ubah.isi).toEqual({ merk: null, resolusi_rentang: [] });
    });

    it('refuses to empty a required column', () => {
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'nama', '');
        const tolak = rencanaAlat(grid, data)[0] as Extract<RencanaAlat, { jenis: 'tolak' }>;
        expect(tolak.jenis).toBe('tolak');
        expect(tolak.kolom).toEqual([KOLOM_ALAT.nama]);
    });

    it('reads the range list as JSON and refuses text that is not JSON or not a list', () => {
        const grid = susunGridAlat([alat(10)]);
        const baik = salin(grid);
        isi(baik[JUMLAH_BARIS_BARU], 'resolusiRentang', '[{"maks": 50, "resolusi": 0.05, "satuan": "C"}]');
        const ubah = rencanaAlat(grid, baik)[0] as Extract<RencanaAlat, { jenis: 'ubah' }>;
        expect(ubah.isi.resolusi_rentang).toEqual([{ maks: 50, resolusi: 0.05, satuan: 'C' }]);

        const rusak = salin(grid);
        isi(rusak[JUMLAH_BARIS_BARU], 'resolusiRentang', '[{"maks": ');
        expect(rencanaAlat(grid, rusak)[0]).toMatchObject({ jenis: 'tolak', pesan: TEKS_JSON_RUSAK });

        const bukanDaftar = salin(grid);
        isi(bukanDaftar[JUMLAH_BARIS_BARU], 'resolusiRentang', '{"maks": 50}');
        expect(rencanaAlat(grid, bukanDaftar)[0]).toMatchObject({ jenis: 'tolak', pesan: TEKS_JSON_BUKAN_DAFTAR });
    });

    it('plans a delete only for the exact word "hapus" and names the equipment', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU + 1], 'hapus', 'Hapus');
        const rencana = rencanaAlat(grid, data);
        expect(rencana).toEqual([
            expect.objectContaining({ jenis: 'hapus', kunci: '11', id: 11, label: 'Alat uji 11 (SN-11)' }),
        ]);
    });

    it('refuses another word in the Hapus column', () => {
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'hapus', 'ya');
        expect(rencanaAlat(grid, data)[0]).toMatchObject({ jenis: 'tolak', pesan: TEKS_HAPUS_KATA, kolom: [KOLOM_ALAT.hapus] });
    });

    it('refuses a row that is both deleted and changed', () => {
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'hapus', 'hapus');
        isi(data[JUMLAH_BARIS_BARU], 'lokasi', 'Ruang Z');
        const tolak = rencanaAlat(grid, data)[0] as Extract<RencanaAlat, { jenis: 'tolak' }>;
        expect(tolak.jenis).toBe('tolak');
        expect(tolak.pesan).toBe(TEKS_HAPUS_ATAU_UBAH);
        expect(tolak.kolom).toContain(KOLOM_ALAT.hapus);
        expect(tolak.kolom).toContain(KOLOM_ALAT.lokasi);
    });

    it('keeps the order of the grid when it plans several rows', () => {
        const grid = susunGridAlat([alat(10), alat(11)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU + 1], 'lokasi', 'B');
        isi(data[JUMLAH_BARIS_BARU], 'hapus', 'hapus');
        isi(data[0], 'nama', 'N');
        isi(data[0], 'serial', 'S');
        isi(data[0], 'kategori', 'SUHU');
        isi(data[0], 'pelangganId', '7');
        expect(rencanaAlat(grid, data).map((butir) => butir.jenis)).toEqual(['tambah', 'hapus', 'ubah']);
    });

    it('names a row by name and serial number', () => {
        expect(labelAlat(['', '', '', 'Nama', 'SN'])).toBe('Nama (SN)');
        expect(labelAlat(['', '', '', '', 'SN'])).toBe('SN');
        expect(labelAlat(['', '', '', 'Nama', ''])).toBe('Nama');
    });
});

describe('Equipment grid: errors in plain Indonesian', () => {
    it('says the session ended on a 401', () => {
        expect(jelaskanGalat(galatHttp(401, { message: 'Unauthenticated.' })).pesan).toBe('Sesi berakhir. Masuk lagi untuk melanjutkan.');
    });

    it('tells the three 403 codes of the Studio gate apart from the role gate', () => {
        expect(jelaskanGalat(galatHttp(403, { message: 'x', kode: 'bukan_token_studio' })).pesan).toContain('bukan token Studio');
        expect(jelaskanGalat(galatHttp(403, { message: 'x', kode: 'bukan_akun_studio' })).pesan).toContain('tidak boleh memakai Studio');
        expect(jelaskanGalat(galatHttp(403, { message: 'x', kode: 'studio_tertutup' })).pesan).toContain('Studio sedang ditutup');
        expect(jelaskanGalat(galatHttp(403, { message: 'Kamu nggak punya akses ke sini.' })).pesan).toBe('Hanya Super Admin yang boleh mengelola alat.');
    });

    it('says the equipment is gone on a 404, with no column painted', () => {
        const jelas = jelaskanGalat(galatHttp(404, { message: 'Not found.' }));
        expect(jelas.pesan).toContain('tidak ditemukan atau sudah dihapus');
        expect(jelas.kolom).toEqual([]);
    });

    it('turns a 422 into one sentence per column, in the words of the server, and paints those columns', () => {
        const jelas = jelaskanGalat(galatHttp(422, {
            message: 'The given data was invalid.',
            errors: {
                serial_number: ['Nomor seri sudah dipakai.'],
                pelanggan_id: ['Pelanggan tidak ditemukan.'],
                'resolusi_rentang.0.resolusi': ['Resolusi harus lebih dari 0.'],
            },
        }));
        expect(jelas.pesan).toContain('Nomor seri: Nomor seri sudah dipakai.');
        expect(jelas.pesan).toContain('ID pelanggan: Pelanggan tidak ditemukan.');
        expect(jelas.pesan).toContain('Resolusi rentang (JSON): Resolusi harus lebih dari 0.');
        expect([...jelas.kolom].sort()).toEqual([KOLOM_ALAT.serial, KOLOM_ALAT.pelangganId, KOLOM_ALAT.resolusiRentang].sort());
    });

    it('keeps a 422 message of a field the grid has no column for, with no column painted', () => {
        const jelas = jelaskanGalat(galatHttp(422, { message: 'x', errors: { lain: ['Isian lain salah.'] } }));
        expect(jelas.pesan).toBe('Isian lain salah.');
        expect(jelas.kolom).toEqual([]);
    });

    it('uses the message of the server for a 422 that has no field errors', () => {
        expect(jelaskanGalat(galatHttp(422, { message: 'Isian tidak sah.' })).pesan).toBe('Isian tidak sah.');
    });

    it('tells the wait of a 429 in seconds, or says "sebentar" when the browser hid the header', () => {
        expect(jelaskanGalat(galatHttp(429, { message: 'Too Many Attempts.' }, '30')).pesan).toBe('Terlalu banyak permintaan. Tunggu 30 detik, lalu kirim lagi.');
        expect(jelaskanGalat(galatHttp(429, { message: 'Too Many Attempts.' })).pesan).toBe('Terlalu banyak permintaan. Tunggu sebentar, lalu kirim lagi.');
    });

    it('does not make up a reason for a network failure or a server fault', () => {
        expect(jelaskanGalat(galatJaringan()).kolom).toEqual([]);
        expect(jelaskanGalat(galatHttp(500, { message: 'Server Error' })).kolom).toEqual([]);
        expect(jelaskanGalat(galatHttp(500, { message: 'Server Error' })).pesan).not.toBe('');
    });
});

function klienPalsu(ubah: Partial<Parameters<typeof kirimRencanaAlat>[0]> = {}) {
    return {
        tambahAlat: vi.fn(async () => alat(900)),
        ubahAlat: vi.fn(async (id: number) => alat(id)),
        hapusAlat: vi.fn(async () => 'Alat dihapus.'),
        ...ubah,
    } as unknown as Parameters<typeof kirimRencanaAlat>[0] & {
        tambahAlat: ReturnType<typeof vi.fn>;
        ubahAlat: ReturnType<typeof vi.fn>;
        hapusAlat: ReturnType<typeof vi.fn>;
    };
}

/** A plan of one create, one update and one delete on a grid of two equipment. */
function rencanaCampur(): RencanaAlat[] {
    const grid = susunGridAlat([alat(10), alat(11)]);
    const data = salin(grid);
    isi(data[0], 'nama', 'N');
    isi(data[0], 'serial', 'S');
    isi(data[0], 'kategori', 'SUHU');
    isi(data[0], 'pelangganId', '7');
    isi(data[JUMLAH_BARIS_BARU], 'lokasi', 'Ruang C');
    isi(data[JUMLAH_BARIS_BARU + 1], 'hapus', 'hapus');
    return rencanaAlat(grid, data);
}

describe('Equipment grid: sending the plan', () => {
    it('sends each row once with the call of its kind and reports each row', async () => {
        const klien = klienPalsu();
        const rencana = rencanaCampur();
        const hasil = await kirimRencanaAlat(klien, rencana);
        expect(klien.tambahAlat).toHaveBeenCalledTimes(1);
        expect(klien.ubahAlat).toHaveBeenCalledWith(10, { lokasi: 'Ruang C' });
        expect(klien.hapusAlat).toHaveBeenCalledWith(11);
        expect(hasil.baris.map((b) => b.status)).toEqual(['terkirim', 'terkirim', 'terkirim']);
        expect(hasil.baris[0].pesan).toBe('Alat ditambahkan dengan ID 900.');
        expect(hasil.baris[2].pesan).toContain('Alat dihapus.');
        expect(hasil.baris[2].pesan).toContain('Belum ada cara memulihkan alat.');
        expect(hasil.dihentikan).toBe(false);
        expect(hasil.sesiHabis).toBe(false);
        expect(hasil.penghenti).toBeNull();
        expect(ringkasHasilAlat(hasil)).toBe('3 berhasil, 0 ditolak, 0 belum dikirim.');
    });

    it('does not send a row the grid refused', async () => {
        const klien = klienPalsu();
        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[0], 'nama', 'Tanpa seri');
        const hasil = await kirimRencanaAlat(klien, rencanaAlat(grid, data));
        expect(klien.tambahAlat).not.toHaveBeenCalled();
        expect(hasil.baris[0].status).toBe('ditolak');
        expect(hasil.baris[0].kolom.length).toBeGreaterThan(0);
        expect(hasil.dihentikan).toBe(false);
    });

    it('shows a 422 on its row and goes on with the next row', async () => {
        const klien = klienPalsu({
            ubahAlat: vi.fn(async () => {
                throw galatHttp(422, { message: 'x', errors: { lokasi: ['Lokasi terlalu panjang.'] } });
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.baris.map((b) => b.status)).toEqual(['terkirim', 'galat', 'terkirim']);
        expect(hasil.baris[1].pesan).toBe('Ditolak: Lokasi: Lokasi terlalu panjang.');
        expect(hasil.baris[1].kolom).toEqual([KOLOM_ALAT.lokasi]);
        expect(hasil.dihentikan).toBe(false);
        expect(ringkasHasilAlat(hasil)).toBe('2 berhasil, 1 ditolak, 0 belum dikirim.');
    });

    it('goes on after a 404 on one row, because another row can still succeed', async () => {
        const klien = klienPalsu({
            hapusAlat: vi.fn(async () => {
                throw galatHttp(404, { message: 'Not found.' });
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.baris.map((b) => b.status)).toEqual(['terkirim', 'terkirim', 'galat']);
        expect(hasil.dihentikan).toBe(false);
    });

    it('stops at a 429 and says the rest was not sent', async () => {
        const klien = klienPalsu({
            tambahAlat: vi.fn(async () => {
                throw galatHttp(429, { message: 'Too Many Attempts.' }, '12');
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.baris.map((b) => b.status)).toEqual(['galat', 'tidak_dikirim', 'tidak_dikirim']);
        expect(hasil.baris[0].pesan).toContain('Tunggu 12 detik');
        expect(hasil.dihentikan).toBe(true);
        expect(klien.ubahAlat).not.toHaveBeenCalled();
        expect(klien.hapusAlat).not.toHaveBeenCalled();
        expect(hasil.penghenti).toBeInstanceOf(ApiError);
        expect(ringkasHasilAlat(hasil)).toBe('0 berhasil, 1 ditolak, 2 belum dikirim.');
    });

    it('stops at a 401 and flags the lost session', async () => {
        const klien = klienPalsu({
            ubahAlat: vi.fn(async () => {
                throw galatHttp(401, { message: 'Unauthenticated.' });
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.sesiHabis).toBe(true);
        expect(hasil.dihentikan).toBe(true);
        expect(hasil.baris.map((b) => b.status)).toEqual(['terkirim', 'galat', 'tidak_dikirim']);
        expect(klien.hapusAlat).not.toHaveBeenCalled();
    });

    it('stops at a 403 because every next row would be refused the same way', async () => {
        const klien = klienPalsu({
            tambahAlat: vi.fn(async () => {
                throw galatHttp(403, { message: 'Kamu nggak punya akses ke sini.' });
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.dihentikan).toBe(true);
        expect(hasil.baris[0].pesan).toContain('Hanya Super Admin');
        expect(hasil.baris.slice(1).every((b) => b.status === 'tidak_dikirim')).toBe(true);
    });

    it('warns that a save may have happened when the answer never came', async () => {
        const klien = klienPalsu({
            tambahAlat: vi.fn(async () => {
                throw galatJaringan();
            }),
        } as never);
        const hasil = await kirimRencanaAlat(klien, rencanaCampur());
        expect(hasil.baris[0].pesan).toContain(TEKS_BELUM_PASTI_ALAT);
        expect(hasil.dihentikan).toBe(true);
    });

    it('warns the same way for a 5xx answer, and does not for a clean 422', async () => {
        const lima = klienPalsu({
            ubahAlat: vi.fn(async () => {
                throw galatHttp(500, { message: 'Server Error' });
            }),
        } as never);
        const hasilLima = await kirimRencanaAlat(lima, rencanaCampur());
        expect(hasilLima.baris[1].pesan).toContain(TEKS_BELUM_PASTI_ALAT);

        const dua = klienPalsu({
            ubahAlat: vi.fn(async () => {
                throw galatHttp(422, { message: 'x', errors: { lokasi: ['Salah.'] } });
            }),
        } as never);
        const hasilDua = await kirimRencanaAlat(dua, rencanaCampur());
        expect(hasilDua.baris[1].pesan).not.toContain(TEKS_BELUM_PASTI_ALAT);
    });

    it('sends nothing for an empty plan', async () => {
        const klien = klienPalsu();
        const hasil = await kirimRencanaAlat(klien, []);
        expect(hasil.baris).toEqual([]);
        expect(klien.tambahAlat).not.toHaveBeenCalled();
        expect(klien.ubahAlat).not.toHaveBeenCalled();
        expect(klien.hapusAlat).not.toHaveBeenCalled();
    });
});

describe('Equipment grid: what stays after a send', () => {
    it('keeps the input of every row that was not recorded, and the answer of every row', async () => {
        const klien = klienPalsu({
            ubahAlat: vi.fn(async () => {
                throw galatHttp(422, { message: 'x', errors: { lokasi: ['Salah.'] } });
            }),
        } as never);
        const rencana = rencanaCampur();
        const hasil = await kirimRencanaAlat(klien, rencana);
        const lapisan = lapisanSesudahKirimAlat(rencana, hasil);
        // Only the row with the 422 keeps its text.
        expect([...lapisan.masukan.keys()]).toEqual(['10']);
        expect([...lapisan.hasil.keys()].sort()).toEqual(['10', '11', 'baru-0'].sort());
        expect(lapisan.kolomGalat.get('10')).toEqual([KOLOM_ALAT.lokasi]);
        expect(lapisan.kolomGalat.has('11')).toBe(false);
    });

    it('keeps the text of rows that were not sent after a stop', async () => {
        const klien = klienPalsu({
            tambahAlat: vi.fn(async () => {
                throw galatHttp(429, { message: 'x' }, '5');
            }),
        } as never);
        const rencana = rencanaCampur();
        const hasil = await kirimRencanaAlat(klien, rencana);
        const lapisan = lapisanSesudahKirimAlat(rencana, hasil);
        expect([...lapisan.masukan.keys()].sort()).toEqual(['10', '11', 'baru-0'].sort());
    });
});

describe('Equipment grid: the delete flow through the real client', () => {
    function memoryStorage(): IMinimalStorage {
        const data = new Map<string, string>();
        return {
            getItem: (k) => data.get(k) ?? null,
            setItem: (k, v) => void data.set(k, v),
            removeItem: (k) => void data.delete(k),
        };
    }

    function json(body: unknown, status = 200): Response {
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    }

    it('sends a DELETE to the id of the row and shows the message of the server', async () => {
        const dipanggil: Array<{ url: string; method: string }> = [];
        const tokenStore = createTokenStore(memoryStorage());
        tokenStore.set('token-uji');
        const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
            dipanggil.push({ url: String(input), method: init?.method ?? 'GET' });
            return json({ message: 'Alat dihapus.' });
        }) as typeof fetch;
        const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl });

        const grid = susunGridAlat([alat(10)]);
        const data = salin(grid);
        isi(data[JUMLAH_BARIS_BARU], 'hapus', 'hapus');
        const rencana = rencanaAlat(grid, data);
        expect(rencana.map((butir) => butir.jenis)).toEqual(['hapus']);

        const hasil = await kirimRencanaAlat(client, rencana);
        expect(dipanggil).toHaveLength(1);
        expect(dipanggil[0].method).toBe('DELETE');
        expect(dipanggil[0].url).toBe('http://localhost:8000/api/studio/equipments/10');
        expect(hasil.baris[0].status).toBe('terkirim');
        expect(hasil.baris[0].pesan.startsWith('Alat dihapus.')).toBe(true);
    });

    it('does not call the server at all when the plan has no delete, create or update', async () => {
        const fetchImpl = vi.fn();
        const tokenStore = createTokenStore(memoryStorage());
        const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl: fetchImpl as unknown as typeof fetch });
        const grid = susunGridAlat([alat(10)]);
        await kirimRencanaAlat(client, rencanaAlat(grid, salin(grid)));
        expect(fetchImpl).not.toHaveBeenCalled();
    });
});

describe('Equipment grid: text for the screen', () => {
    it('says the page and the total, and what is known when the server leaves the numbers out', () => {
        expect(ringkasHalaman(halaman([alat(10)], { halaman: 2, terakhir: 5, total: 230 }))).toBe('Halaman 2 dari 5, 230 alat');
        expect(ringkasHalaman(halaman([alat(10), alat(11)], { terakhir: null, total: null }))).toBe('Halaman 1, 2 alat di halaman ini');
    });

    it('says an empty list plainly', () => {
        expect(ringkasHalaman(halaman([], { total: 0 }))).toBe('Halaman 1 dari 1, 0 alat');
    });

    it('asks the delete question for one or many, says the delete is soft and offers no restore', () => {
        const satu = teksKonfirmasiHapus(['Alat uji 10 (SN-10)']);
        expect(satu.startsWith('Hapus alat ini?')).toBe(true);
        const banyak = teksKonfirmasiHapus(['A', 'B', 'C']);
        expect(banyak.startsWith('Hapus 3 alat ini?')).toBe(true);
        expect(satu).toContain('Riwayat kalibrasi dan sertifikat lama tetap ada');
        expect(satu).toContain('belum ada cara memulihkan');
        expect(satu.toLowerCase()).not.toContain('tombol pulihkan');
    });
});

describe('Equipment workbook', () => {
    it('writes the titles in row 0, one row per grid row, and freezes the titles and the ID column', () => {
        const grid = susunGridAlat([alat(10)]);
        const buku = bangunBukuAlat(grid, true);
        const lembar = (buku.sheets as Record<string, any>)[ID_LEMBAR_ALAT];
        expect(buku.sheetOrder).toEqual([ID_LEMBAR_ALAT]);
        expect(lembar.cellData[0][KOLOM_ALAT.nama].v).toBe('Nama alat');
        expect(lembar.cellData[1 + JUMLAH_BARIS_BARU][KOLOM_ALAT.nama].v).toBe('Alat uji 10');
        expect(lembar.cellData[1][KOLOM_ALAT.id].v).toBe('baru');
        expect(lembar.freeze).toMatchObject({ xSplit: 1, ySplit: 1 });
        expect(lembar.rowCount).toBeGreaterThan(1 + grid.baris.length);
    });

    it('gives an empty cell a style only, so no empty text is stored', () => {
        const buku = bangunBukuAlat(susunGridAlat([]), true);
        const lembar = (buku.sheets as Record<string, any>)[ID_LEMBAR_ALAT];
        expect(lembar.cellData[1][KOLOM_ALAT.nama].v).toBeUndefined();
        expect(lembar.cellData[1][KOLOM_ALAT.nama].s).toBeDefined();
    });

    it('paints a wrong column in another style than a good one, and an input column in another style than a server column', () => {
        const hasil = new Map([['baru-0', 'Ditolak: contoh']]);
        const kolomGalat = new Map([['baru-0', [KOLOM_ALAT.serial]]]);
        const grid = susunGridAlat([alat(10)], { hasil, kolomGalat });
        const lembar = (bangunBukuAlat(grid, true).sheets as Record<string, any>)[ID_LEMBAR_ALAT];
        const gayaSalah = lembar.cellData[1][KOLOM_ALAT.serial].s;
        const gayaBiasa = lembar.cellData[1][KOLOM_ALAT.nama].s;
        const gayaServer = lembar.cellData[1 + JUMLAH_BARIS_BARU][KOLOM_ALAT.pelanggan].s;
        expect(gayaSalah).not.toBe(gayaBiasa);
        expect(gayaBiasa).not.toBe(gayaServer);
    });

    it('draws no input style when the account cannot change data', () => {
        const grid = susunGridAlat([alat(10)]);
        const baca = (bangunBukuAlat(grid, false).sheets as Record<string, any>)[ID_LEMBAR_ALAT];
        const ubah = (bangunBukuAlat(grid, true).sheets as Record<string, any>)[ID_LEMBAR_ALAT];
        expect(baca.cellData[1][KOLOM_ALAT.nama].s).not.toBe(ubah.cellData[1][KOLOM_ALAT.nama].s);
    });
});
