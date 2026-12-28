import { describe, expect, it, vi } from 'vitest';
import type { IStudioClient } from '../sidik/api/client';
import type { IKemampuan, IParameterMetode, IStandar } from '../sidik/api/tipe';
import type { IBaris, IHasilBaris, ISpekTab, ITimer } from '../sidik/kelola-inti';
import { ApiError, apiErrorFromResponse } from '../sidik/api/galat';
import {
    AntreanBaris,
    bacaSemuaHalaman,
    barisTeks,
    hasilDariGalat,
    jalankanRencana,
    kolomWajibKosong,
    nilaiKirim,
    perintahHapusBaris,
    perintahStruktur,
    pilihLembarSasaran,
    rencanaBaris,
    ringkasan,
    sasaranDariMutasi,
    tandaDariHasil,
    tanggalDariSerial,
    TEKS_DIBATALKAN,
    teksRingkasan,
    teksSelKelola,
} from '../sidik/kelola-inti';
import { aturanValidasi, bangunBukuKelola, BARIS_KOSONG_BAWAH, GAYA, lebarPas } from '../sidik/kelola-lembar';
import {
    ALASAN_LEMBAR,
    barisKemampuan,
    barisParameter,
    barisStandar,
    bolehUbahTab,
    GALAT_KODE_KEMAMPUAN,
    rencanaParameter,
    SEMUA_TAB,
    SPEK_ALAT,
    SPEK_KEMAMPUAN,
    SPEK_PARAMETER,
    SPEK_STANDAR,
    tabUntukPeran,
    TEKS_ISI_BERLAKU_MULAI,
    TEKS_MENUNGGU_PERSETUJUAN,
    TEKS_UBAH_PILIHAN_DULU,
} from '../sidik/kelola-spek';

// The pure logic of the Kelola Data workbook. No Univer and no server: a fake client records the calls.

function standar(ubah: Partial<IStandar> = {}): IStandar {
    return {
        id: 12,
        nama: 'Termometer standar',
        merk: 'Fluke',
        model: null,
        serial_number: 'SN-1',
        no_sertifikat: null,
        tertelusur_ke: null,
        berlaku_sampai: '2027-03-01T00:00:00Z',
        masih_berlaku: true,
        status_kalibrasi: 'berlaku',
        hari_menuju_kadaluarsa: 200,
        ketidakpastian: '0.0004',
        satuan_ketidakpastian: 'C',
        faktor_cakupan: '2',
        drift: null,
        punya_kurva_suhu: false,
        ...ubah,
    };
}

function parameter(ubah: Partial<IParameterMetode> = {}): IParameterMetode {
    return {
        kunci: 'conductivity.titik',
        alat: 'conductivity',
        nama: 'Titik pertama',
        keterangan: '',
        lingkup: 'hitung',
        butir_tm: [],
        dampak: '',
        pilihan: [
            { kode: 'dengan_titik_pertama', label: 'A', keterangan: '', setara_master: '', bukti_singkat: '' },
            { kode: 'tanpa_titik_pertama', label: 'B', keterangan: '', setara_master: '', bukti_singkat: '' },
        ],
        bawaan: 'dengan_titik_pertama',
        aktif_sekarang: 'dengan_titik_pertama',
        penetapan: [],
        ...ubah,
    };
}

function kemampuan(ubah: Partial<IKemampuan> = {}): IKemampuan {
    return {
        id: 5,
        kategori_kode: 'SUHU',
        kategori_nama: 'Suhu',
        nama_alat: 'Termometer',
        parameter: null,
        range_min: '0',
        range_max: '100',
        range_note: null,
        satuan: 'C',
        ketidakpastian_terbaik: '0.5',
        satuan_ketidakpastian: 'C',
        faktor_cakupan: '2',
        metode: null,
        keterangan: null,
        sumber: 'master',
        tanpa_cmc: false,
        dari_akreditasi: false,
        ...ubah,
    };
}

/** A call of the client that fails with this error. */
function gagal(error: unknown): never {
    return (async () => Promise.reject(error)) as never;
}

const KOLOM_STANDAR = Object.fromEntries(SPEK_STANDAR.kolom.map((k, i) => [k.kunci, i])) as Record<string, number>;

/** The row of a sheet as the user would have it: the baseline with some cells changed. */
function selUbah(baris: IBaris, ubah: Record<number, string>): string[] {
    const sel = [...baris.sel];
    for (const [c, teks] of Object.entries(ubah)) {
        sel[Number(c)] = teks;
    }
    return sel;
}

describe('teks dan nilai sebuah sel', () => {
    it('mengubah angka sel menjadi teks tanpa pembulatan, dan nomor hari tanggal menjadi tanggal', () => {
        const kolomAngka = SPEK_STANDAR.kolom[KOLOM_STANDAR.u];
        const kolomTanggal = SPEK_STANDAR.kolom[KOLOM_STANDAR.berlaku];
        expect(teksSelKelola(0.0004, kolomAngka)).toBe('0.0004');
        expect(teksSelKelola('  0,5 ', kolomAngka)).toBe('0,5');
        expect(teksSelKelola(null, kolomAngka)).toBe('');
        expect(teksSelKelola(46357, kolomTanggal)).toBe(tanggalDariSerial(46357));
        expect(tanggalDariSerial(46357)).toBe('2026-12-01');
        expect(tanggalDariSerial(1.5)).toBeNull();
    });

    it('angka: koma diterima, digit berlebih ditolak (tidak dibulatkan diam-diam)', () => {
        const kolom = SPEK_STANDAR.kolom[KOLOM_STANDAR.u];
        expect(nilaiKirim(kolom, '0,0004', undefined)).toEqual({ ok: true, nilai: 0.0004 });
        expect(nilaiKirim(kolom, 'abc', undefined).ok).toBe(false);
        const panjang = nilaiKirim(kolom, '0.1234567890123456789', undefined);
        expect(panjang.ok).toBe(false);
        expect(nilaiKirim(kolom, '', undefined)).toEqual({ ok: true, nilai: null });
    });

    it('kolom wajib dan kolom yang tak boleh kosong menolak teks kosong', () => {
        expect(nilaiKirim(SPEK_STANDAR.kolom[KOLOM_STANDAR.nama], '', undefined).ok).toBe(false);
        expect(nilaiKirim(SPEK_STANDAR.kolom[KOLOM_STANDAR.k], '', undefined).ok).toBe(false);
    });

    it('tanggal harus TTTT-BB-HH, pilihan harus dari daftar, JSON harus daftar', () => {
        expect(nilaiKirim(SPEK_STANDAR.kolom[KOLOM_STANDAR.berlaku], '01/12/2026', undefined).ok).toBe(false);
        expect(nilaiKirim(SPEK_STANDAR.kolom[KOLOM_STANDAR.berlaku], '2026-12-01', undefined)).toEqual({ ok: true, nilai: '2026-12-01' });
        const status = SPEK_ALAT.kolom.find((k) => k.kunci === 'status');
        expect(status !== undefined && nilaiKirim(status, 'rusak', undefined).ok).toBe(false);
        expect(status !== undefined && nilaiKirim(status, 'nonaktif', undefined).ok).toBe(true);
        const json = SPEK_ALAT.kolom.find((k) => k.kunci === 'resolusiRentang');
        expect(json !== undefined && nilaiKirim(json, '{"a":1}', undefined).ok).toBe(false);
        expect(json !== undefined && nilaiKirim(json, '[{"maks":10}]', undefined)).toEqual({ ok: true, nilai: [{ maks: 10 }] });
    });
});

describe('rencana perubahan baris', () => {
    const dasar = barisStandar(standar());

    it('baris yang sama dengan server tidak mengirim apa pun', () => {
        expect(rencanaBaris(SPEK_STANDAR, barisTeks(SPEK_STANDAR, dasar.sel), dasar)).toEqual({ jenis: 'diam' });
        // "0,0004" dan "0.0004" satu angka yang sama, bukan perubahan.
        expect(rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.u]: '0,0004' }), dasar)).toEqual({ jenis: 'diam' });
    });

    it('hanya kolom yang berubah dikirim', () => {
        const rencana = rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.merk]: 'Hart', [KOLOM_STANDAR.u]: '0,001' }), dasar);
        expect(rencana).toEqual({ jenis: 'ubah', kolom: [KOLOM_STANDAR.merk, KOLOM_STANDAR.u], isi: { merk: 'Hart', ketidakpastian: 0.001 } });
    });

    it('mengosongkan kolom yang boleh kosong mengirim null, kolom wajib ditolak', () => {
        expect(rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.merk]: '' }), dasar)).toMatchObject({ jenis: 'ubah', isi: { merk: null } });
        const rencana = rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.nama]: '' }), dasar);
        expect(rencana).toMatchObject({ jenis: 'tolak', kolom: [KOLOM_STANDAR.nama] });
    });

    it('nilai yang tak bisa dikirim ditolak di sel itu, tanpa permintaan', () => {
        const rencana = rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.berlaku]: 'besok' }), dasar);
        expect(rencana).toMatchObject({ jenis: 'tolak', kolom: [KOLOM_STANDAR.berlaku] });
    });

    it('tab tanpa operasi ubah hanya-baca: perubahan ditolak dengan alasannya', () => {
        const k = barisKemampuan(kemampuan());
        const hanyaBaca: ISpekTab = { ...SPEK_KEMAMPUAN, ubah: undefined };
        expect(rencanaBaris(hanyaBaca, selUbah(k, { 5: '1' }), k)).toMatchObject({ jenis: 'tolak' });
    });

    it('baris baru menunggu kolom wajib lalu dikirim sebagai POST', () => {
        const kosong = SPEK_STANDAR.kolom.map(() => '');
        expect(rencanaBaris(SPEK_STANDAR, kosong, undefined)).toEqual({ jenis: 'diam' });
        const sebagian = [...kosong];
        sebagian[KOLOM_STANDAR.merk] = 'Fluke';
        const tunda = rencanaBaris(SPEK_STANDAR, sebagian, undefined);
        expect(tunda).toMatchObject({ jenis: 'tunda', kolom: [KOLOM_STANDAR.nama] });
        sebagian[KOLOM_STANDAR.nama] = 'Standar baru';
        expect(rencanaBaris(SPEK_STANDAR, sebagian, undefined)).toEqual({
            jenis: 'tambah',
            kolom: [KOLOM_STANDAR.nama, KOLOM_STANDAR.merk],
            isi: { nama: 'Standar baru', merk: 'Fluke' },
        });
    });

    it('tab tanpa rute POST menolak baris baru', () => {
        const sel = SPEK_KEMAMPUAN.kolom.map(() => '');
        sel[4] = '10';
        expect(rencanaBaris(SPEK_KEMAMPUAN, sel, undefined)).toMatchObject({ jenis: 'tolak' });
    });
});

describe('Parameter Metode', () => {
    const p = parameter();
    const dasar = barisParameter(p);
    const K = { pilihan: 5, mulai: 6, catatan: 7 };

    it('baris menampilkan nilai berlaku dan "Menunggu persetujuan" bila ada penetapan yang menunggu', () => {
        expect(dasar.sel[K.pilihan]).toBe('dengan_titik_pertama');
        expect(dasar.sel[8]).toBe('');
        const menunggu = barisParameter(parameter({
            penetapan: [{
                id: 3,
                nomor: 1,
                nilai: 'tanpa_titik_pertama',
                berlaku_mulai: '2026-12-10',
                dicatat_pada: null,
                status: 'menunggu_tm',
                keputusan_oleh: null,
                tanggal_keputusan: null,
                catatan: 'uji',
                pengaju: 'x',
                sumber: 'db',
            }],
        }));
        expect(menunggu.sel[K.pilihan]).toBe('tanpa_titik_pertama');
        expect(menunggu.sel[K.mulai]).toBe('2026-12-10');
        expect(menunggu.sel[8]).toBe(TEKS_MENUNGGU_PERSETUJUAN);
    });

    it('mengubah Pilihan tanpa tanggal menunggu tanggal (tidak menebak), dengan tanggal mengirim penetapan', () => {
        const tanpaTanggal = selUbah(dasar, { [K.pilihan]: 'tanpa_titik_pertama' });
        expect(rencanaBaris(SPEK_PARAMETER, tanpaTanggal, dasar)).toEqual({ jenis: 'tunda', kolom: [K.mulai], pesan: TEKS_ISI_BERLAKU_MULAI });
        const lengkap = selUbah(dasar, { [K.pilihan]: 'tanpa_titik_pertama', [K.mulai]: '2026-12-10' });
        expect(rencanaBaris(SPEK_PARAMETER, lengkap, dasar)).toMatchObject({
            jenis: 'ubah',
            isi: { nilai: 'tanpa_titik_pertama', berlaku_mulai: '2026-12-10' },
        });
    });

    it('tanggal atau catatan tanpa mengubah Pilihan tidak mengirim penetapan identik dengan yang berlaku', () => {
        expect(rencanaBaris(SPEK_PARAMETER, selUbah(dasar, { [K.mulai]: '2026-12-10' }), dasar)).toEqual({
            jenis: 'tunda',
            kolom: [K.mulai],
            pesan: TEKS_UBAH_PILIHAN_DULU,
        });
    });

    it('pilihan di luar daftar parameter dan tanggal yang rusak ditolak', () => {
        expect(rencanaParameter(selUbah(dasar, { [K.pilihan]: 'ngawur', [K.mulai]: '2026-12-10' }), dasar, [K.pilihan, K.mulai])).toMatchObject({ jenis: 'tolak', kolom: [K.pilihan] });
        expect(rencanaParameter(selUbah(dasar, { [K.pilihan]: 'tanpa_titik_pertama', [K.mulai]: '10-12-2026' }), dasar, [K.pilihan, K.mulai])).toMatchObject({ jenis: 'tolak', kolom: [K.mulai] });
    });

    it('mengirim lewat catatPenetapan dan baris baru memuat penetapan yang menunggu; tak ada hapus atau POST baris', async () => {
        const catatPenetapan = vi.fn(async () => ({
            pesan: 'Tercatat.',
            penetapan: {
                id: 9,
                nomor: 1,
                nilai: 'tanpa_titik_pertama',
                berlaku_mulai: '2026-12-10',
                dicatat_pada: null,
                status: 'menunggu_tm',
                keputusan_oleh: null,
                tanggal_keputusan: null,
                catatan: 'uji',
                pengaju: 'x',
                sumber: 'db',
            },
        }));
        const client = { catatPenetapan } as unknown as IStudioClient;
        const sel = selUbah(dasar, { [K.pilihan]: 'tanpa_titik_pertama', [K.mulai]: '2026-12-10', [K.catatan]: 'uji' });
        const rencana = rencanaBaris(SPEK_PARAMETER, sel, dasar);
        const hasil = await jalankanRencana(SPEK_PARAMETER, client, rencana, dasar);
        expect(catatPenetapan).toHaveBeenCalledWith('conductivity.titik', { nilai: 'tanpa_titik_pertama', berlaku_mulai: '2026-12-10', catatan: 'uji' });
        expect(hasil.status).toBe('ok');
        expect(hasil.baris?.sel[8]).toBe(TEKS_MENUNGGU_PERSETUJUAN);
        expect(SPEK_PARAMETER.tambah).toBeUndefined();
        expect(SPEK_PARAMETER.hapus).toBeUndefined();
    });
});

describe('mengirim rencana dan membaca jawabannya', () => {
    const dasar = barisStandar(standar());
    const rencanaUbah = rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.merk]: 'Hart' }), dasar);

    function klien(isi: Partial<Record<'ubahStandar' | 'tambahStandar', (...a: never[]) => Promise<unknown>>>): IStudioClient {
        return isi as unknown as IStudioClient;
    }

    it('sukses: baris dari server menjadi baris baru, sel yang dikirim ditandai hijau', async () => {
        const ubahStandar = vi.fn(async (_id: number, _isi: unknown) => standar({ merk: 'Hart' }));
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar: ubahStandar as never }), rencanaUbah, dasar);
        expect(ubahStandar).toHaveBeenCalledWith(12, { merk: 'Hart' });
        expect(hasil.status).toBe('ok');
        expect(hasil.baris?.sel[KOLOM_STANDAR.merk]).toBe('Hart');
        expect(tandaDariHasil(hasil)).toEqual([{ kolom: KOLOM_STANDAR.merk, gaya: 'ok', catatan: '' }]);
    });

    it('422: pesan server tampil di sel yang disebut, sel lain memakai pesan umum', async () => {
        const error = apiErrorFromResponse(422, { message: 'Data tidak valid.', errors: { merk: ['Merk terlalu panjang.'] } });
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar: gagal(error) }), rencanaUbah, dasar);
        expect(hasil.status).toBe('ditolak');
        expect(hasil.muatUlang).toBe(false);
        expect(tandaDariHasil(hasil)).toEqual([{ kolom: KOLOM_STANDAR.merk, gaya: 'galat', catatan: 'Merk terlalu panjang.' }]);
    });

    it('403: ditolak dengan kalimat server dan tidak menghentikan baris lain', async () => {
        const error = apiErrorFromResponse(403, { message: 'Tidak boleh.' });
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar: gagal(error) }), rencanaUbah, dasar);
        expect(hasil.status).toBe('ditolak');
        expect(hasil.pesan).toBe('Tidak boleh.');
        expect(hasil.penghenti).not.toBeNull();
    });

    it('409 dan 404: baris dibaca ulang dan sel ditandai', async () => {
        for (const status of [409, 404]) {
            const error = apiErrorFromResponse(status, { message: 'Berubah.' });
            const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar: gagal(error) }), rencanaUbah, dasar);
            expect(hasil.muatUlang).toBe(true);
            expect(hasil.status).toBe(status === 409 ? 'konflik' : 'hilang');
            expect(hasil.penghenti).toBeNull();
            expect(tandaDariHasil(hasil)[0].gaya).toBe('galat');
        }
    });

    it('429: menunggu, dicoba lagi otomatis, tanda kuning', async () => {
        const error = new ApiError({ status: 429, kind: 'http', message: 'Terlalu cepat', retryAfterDetik: 7 });
        const hasil = hasilDariGalat(SPEK_STANDAR, rencanaUbah as never, error);
        expect(hasil.status).toBe('tunggu');
        expect(hasil.tungguDetik).toBe(7);
        expect(tandaDariHasil(hasil)[0].gaya).toBe('tunda');
    });

    it('jawaban yang tak sampai: baris dibaca ulang supaya tidak dikirim dua kali', async () => {
        const error = new ApiError({ status: 0, kind: 'jaringan', message: 'Putus' });
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar: gagal(error) }), rencanaUbah, dasar);
        expect(hasil.status).toBe('galat');
        expect(hasil.muatUlang).toBe(true);
        expect(hasil.pesan).toContain('Belum pasti tersimpan');
    });

    it('baris baru: POST, dan baris dari server membawa ID', async () => {
        const tambahStandar = vi.fn(async (_isi: unknown) => standar({ id: 99, nama: 'Baru' }));
        const sel = SPEK_STANDAR.kolom.map(() => '');
        sel[KOLOM_STANDAR.nama] = 'Baru';
        const rencana = rencanaBaris(SPEK_STANDAR, sel, undefined);
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ tambahStandar: tambahStandar as never }), rencana, undefined);
        expect(tambahStandar).toHaveBeenCalledWith({ nama: 'Baru' });
        expect(hasil.baris?.id).toBe('99');
    });

    it('rencana yang tak sah tidak pernah memanggil server', async () => {
        const ubahStandar = vi.fn();
        const sel = selUbah(dasar, { [KOLOM_STANDAR.berlaku]: 'besok' });
        const hasil = await jalankanRencana(SPEK_STANDAR, klien({ ubahStandar }), rencanaBaris(SPEK_STANDAR, sel, dasar), dasar);
        expect(ubahStandar).not.toHaveBeenCalled();
        expect(hasil.status).toBe('ditolak');
    });
});

describe('kemampuan (CMC)', () => {
    it('mengubah angka mengirim alasan otomatis; salinan lampiran akreditasi minta konfirmasi dan membawa konfirmasi_lampiran', async () => {
        const k = kemampuan({ dari_akreditasi: true });
        const dasar = barisKemampuan(k);
        const ubahKemampuan = vi.fn(async (_id: number, _isi: unknown) => ({ pesan: 'ok', kemampuan: kemampuan({ dari_akreditasi: true, ketidakpastian_terbaik: '0.6' }), dampak: null }));
        const client = { ubahKemampuan } as unknown as IStudioClient;
        const sel = selUbah(dasar, { 8: '0,6' });
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, sel, dasar);
        expect(rencana).toMatchObject({ jenis: 'ubah', isi: { ketidakpastian_terbaik: 0.6 } });

        const tanya = vi.fn(async () => false);
        const batal = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar, tanya);
        expect(tanya).toHaveBeenCalledTimes(1);
        expect(batal.status).toBe('dibatalkan');
        expect(batal.pesan).toBe(TEKS_DIBATALKAN);
        expect(ubahKemampuan).not.toHaveBeenCalled();
        expect(tandaDariHasil(batal)).toEqual([]);

        const hasil = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar, async () => true);
        expect(hasil.status).toBe('ok');
        expect(ubahKemampuan).toHaveBeenCalledWith(5, expect.objectContaining({
            ketidakpastian_terbaik: 0.6,
            konfirmasi_lampiran: true,
            alasan: expect.stringContaining(ALASAN_LEMBAR),
        }));
    });
});

describe('kemampuan (CMC): identitas', () => {
    const k = kemampuan();
    const dasar = barisKemampuan(k);
    const kolomNama = SPEK_KEMAMPUAN.kolom.findIndex((x) => x.field === 'nama_alat');
    const kolomKategori = SPEK_KEMAMPUAN.kolom.findIndex((x) => x.field === 'kategori_kode');

    it('ganti nama alat lewat PUT yang sama dengan alasan otomatis, lalu catatan "N alat ikut diganti"', async () => {
        const ubahKemampuan = vi.fn(async (_id: number, _isi: unknown) => ({ pesan: 'ok', kemampuan: kemampuan({ nama_alat: 'Nama Baru' }), dampak: null, alat_ikut_diganti: 3 }));
        const client = { ubahKemampuan } as unknown as IStudioClient;
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, selUbah(dasar, { [kolomNama]: 'Nama Baru' }), dasar);
        expect(rencana).toMatchObject({ jenis: 'ubah', isi: { nama_alat: 'Nama Baru' } });
        const hasil = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar);
        expect(hasil.status).toBe('ok');
        expect(ubahKemampuan).toHaveBeenCalledWith(k.id, expect.objectContaining({ nama_alat: 'Nama Baru', alasan: expect.stringContaining(ALASAN_LEMBAR) }));
        expect(hasil.catatanOk).toBe('3 alat ikut diganti');
    });

    it('tanpa alat ikut diganti, tidak ada catatan', async () => {
        const ubahKemampuan = vi.fn(async () => ({ pesan: 'ok', kemampuan: kemampuan({ parameter: 'P' }), dampak: null, alat_ikut_diganti: 0 }));
        const client = { ubahKemampuan } as unknown as IStudioClient;
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, selUbah(dasar, { [SPEK_KEMAMPUAN.kolom.findIndex((x) => x.field === 'parameter')]: 'P' }), dasar);
        const hasil = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar);
        expect(hasil.status).toBe('ok');
        expect(hasil.catatanOk).toBeUndefined();
    });

    it('nama dan kategori tidak boleh dikosongkan', () => {
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, selUbah(dasar, { [kolomNama]: '' }), dasar);
        expect(rencana.jenis).toBe('tolak');
    });

    const kasus: Array<[string, number, string]> = [
        ['kemampuan_nama_dipakai_baris_lain', kolomNama, 'nama_alat'],
        ['kemampuan_nama_ganti_profil', kolomNama, 'nama_alat'],
        ['kemampuan_kategori_dipakai_alat', kolomKategori, 'kategori_kode'],
        ['kemampuan_nama_kanonik', kolomNama, 'nama_alat'],
        ['kategori_nonaktif', kolomKategori, 'kategori_kode'],
    ];
    it.each(kasus)('422 %s jadi kalimat pendek di sel yang diubah', async (kode, kolom, field) => {
        const galat = apiErrorFromResponse(422, { message: 'x', kode, errors: {} });
        const client = { ubahKemampuan: vi.fn(async () => Promise.reject(galat)) } as unknown as IStudioClient;
        const isi = field === 'nama_alat' ? 'Baru' : 'suhu';
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, selUbah(dasar, { [kolom]: isi }), dasar);
        const hasil = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar);
        expect(hasil.status).toBe('ditolak');
        expect(hasil.pesanKolom.get(kolom)).toBe(GALAT_KODE_KEMAMPUAN[kode].pesan);
        expect(GALAT_KODE_KEMAMPUAN[kode].pesan.length).toBeLessThan(60);
        expect(tandaDariHasil(hasil)).toEqual([{ kolom, gaya: 'galat', catatan: GALAT_KODE_KEMAMPUAN[kode].pesan }]);
    });

    it('nama kanonik ditandai di sel kategori bila kategori yang diubah', async () => {
        const galat = apiErrorFromResponse(422, { message: 'x', kode: 'kemampuan_nama_kanonik' });
        const client = { ubahKemampuan: vi.fn(async () => Promise.reject(galat)) } as unknown as IStudioClient;
        const rencana = rencanaBaris(SPEK_KEMAMPUAN, selUbah(dasar, { [kolomKategori]: 'suhu' }), dasar);
        const hasil = await jalankanRencana(SPEK_KEMAMPUAN, client, rencana, dasar);
        expect([...hasil.pesanKolom.keys()]).toEqual([kolomKategori]);
    });
});

describe('ringkasan hasil', () => {
    it('menghitung tersimpan, ditolak, konflik, menunggu', () => {
        const dasar = barisStandar(standar());
        const ok: IHasilBaris = { status: 'ok', kolom: [1], pesan: '', pesanKolom: new Map(), muatUlang: false, sesiHabis: false, penghenti: null, tungguDetik: null };
        const daftar = [
            ok,
            ok,
            { ...ok, status: 'ditolak' as const },
            { ...ok, status: 'konflik' as const },
            { ...ok, status: 'tunda' as const },
            { ...ok, status: 'diam' as const },
        ];
        expect(ringkasan(daftar)).toEqual({ ok: 2, ditolak: 1, konflik: 1, tunda: 1 });
        expect(teksRingkasan(ringkasan(daftar))).toBe('2 baris tersimpan, 1 ditolak, 1 konflik (dimuat ulang), 1 menunggu.');
        expect(teksRingkasan(ringkasan([]))).toBeUndefined();
        expect(dasar.id).toBe('12');
    });
});

describe('antrean per baris', () => {
    /** A clock the test moves by hand. */
    function jamPalsu() {
        let sekarang = 0;
        let nomor = 0;
        const tugas = new Map<number, { saat: number; fn: () => void }>();
        const timer: ITimer = {
            set: (fn, ms) => {
                nomor += 1;
                tugas.set(nomor, { saat: sekarang + ms, fn });
                return nomor;
            },
            clear: (h) => void tugas.delete(h as number),
        };
        const maju = (ms: number): void => {
            sekarang += ms;
            for (const [h, t] of [...tugas]) {
                if (t.saat <= sekarang) {
                    tugas.delete(h);
                    t.fn();
                }
            }
        };
        return { timer, maju };
    }

    it('banyak perubahan pada satu baris dalam jeda debounce dikirim sekali', async () => {
        const { timer, maju } = jamPalsu();
        const jalan = vi.fn(async (_k: string) => undefined);
        const antrean = new AntreanBaris(250, jalan, 2, timer);
        antrean.minta('standar|12');
        maju(100);
        antrean.minta('standar|12');
        maju(100);
        antrean.minta('standar|12');
        maju(249);
        expect(jalan).not.toHaveBeenCalled();
        maju(1);
        await antrean.tunggu();
        expect(jalan).toHaveBeenCalledTimes(1);
        expect(jalan).toHaveBeenCalledWith('standar|12');
    });

    it('satu baris tidak pernah berjalan dua kali bersamaan; permintaan saat berjalan menjalankannya sekali lagi', async () => {
        const { timer, maju } = jamPalsu();
        let aktif = 0;
        let puncak = 0;
        const selesai: Array<() => void> = [];
        const jalan = vi.fn(() => new Promise<void>((resolve) => {
            aktif += 1;
            puncak = Math.max(puncak, aktif);
            selesai.push(() => {
                aktif -= 1;
                resolve();
            });
        }));
        const antrean = new AntreanBaris(10, jalan, 3, timer);
        antrean.minta('a|1');
        maju(10);
        expect(jalan).toHaveBeenCalledTimes(1);
        antrean.minta('a|1');
        maju(10);
        expect(jalan).toHaveBeenCalledTimes(1);
        selesai[0]();
        await Promise.resolve();
        await Promise.resolve();
        expect(jalan).toHaveBeenCalledTimes(2);
        selesai[1]();
        await antrean.tunggu();
        expect(puncak).toBe(1);
    });

    it('membatasi baris yang berjalan bersamaan', async () => {
        const { timer, maju } = jamPalsu();
        let aktif = 0;
        let puncak = 0;
        const jalan = vi.fn(async () => {
            aktif += 1;
            puncak = Math.max(puncak, aktif);
            await new Promise((r) => setTimeout(r, 5));
            aktif -= 1;
        });
        const antrean = new AntreanBaris(10, jalan, 2, timer);
        for (let i = 0; i < 6; i += 1) {
            antrean.minta(`a|${i}`);
        }
        maju(10);
        await antrean.tunggu();
        expect(jalan).toHaveBeenCalledTimes(6);
        expect(puncak).toBe(2);
    });

    it('hentikan membuang yang menunggu', async () => {
        const { timer, maju } = jamPalsu();
        const jalan = vi.fn(async () => undefined);
        const antrean = new AntreanBaris(10, jalan, 2, timer);
        antrean.minta('a|1');
        antrean.hentikan();
        maju(50);
        await antrean.tunggu();
        expect(jalan).not.toHaveBeenCalled();
        antrean.minta('a|2');
        maju(50);
        expect(jalan).not.toHaveBeenCalled();
    });
});

describe('membaca perubahan dari sheet', () => {
    it('hanya sel yang nilainya berubah; sel yang hanya bergaya diabaikan', () => {
        const peta = sasaranDariMutasi({
            3: { 1: { v: 'a' }, 2: { s: 'ok' }, 4: null },
            5: { 0: { v: 1, t: 2 } },
            6: { 1: { s: 'galat' } },
        });
        expect([...peta.keys()]).toEqual([3, 5]);
        expect([...(peta.get(3) ?? [])]).toEqual([1, 4]);
        expect(sasaranDariMutasi(undefined).size).toBe(0);
    });

    it('perintah struktur ditolak, hapus baris dijawab sendiri, urut dan saring dibiarkan', () => {
        for (const id of ['sheet.command.insert-row-before', 'sheet.command.insert-col-after', 'sheet.command.remove-col', 'sheet.command.move-rows', 'sheet.command.set-worksheet-name', 'sheet.command.set-rows-hidden', 'sheet.command.add-worksheet']) {
            expect(perintahStruktur(id)).toBe(true);
        }
        for (const id of ['sheet.command.remove-row', 'sheet.command.remove-row-confirm', 'sheet.command.remove-row-by-range']) {
            expect(perintahHapusBaris(id)).toBe(true);
            expect(perintahStruktur(id)).toBe(false);
        }
        for (const id of ['sheet.command.set-range-values', 'sheet.command.sort-range', 'sheet.command.set-worksheet-col-width', 'sheet.command.smart-toggle-filter']) {
            expect(perintahStruktur(id)).toBe(false);
            expect(perintahHapusBaris(id)).toBe(false);
        }
    });
});

describe('membaca semua halaman', () => {
    it('mengikuti halaman berikut dan berhenti di batas', async () => {
        const hasil = await bacaSemuaHalaman(async (h) => ({ data: [h], adaBerikut: h < 3 }));
        expect(hasil).toEqual({ data: [1, 2, 3], terpotong: false });
        const terpotong = await bacaSemuaHalaman(async (h) => ({ data: [h], adaBerikut: true }));
        expect(terpotong.terpotong).toBe(true);
    });
});

describe('tab per peran', () => {
    it('Parameter Metode untuk semua peran yang membuka Kelola Data, sisanya Super Admin saja', () => {
        expect(tabUntukPeran('studio').map((t) => t.kunci)).toEqual(['parameter']);
        expect(tabUntukPeran('teknisi').map((t) => t.kunci)).toEqual(['parameter']);
        expect(tabUntukPeran('super_admin').map((t) => t.kunci)).toEqual(SEMUA_TAB.map((t) => t.kunci));
        expect(tabUntukPeran(undefined).map((t) => t.kunci)).toEqual(['parameter']);
    });

    it('izin ubah gagal tertutup', () => {
        expect(bolehUbahTab(SPEK_PARAMETER, 'studio')).toBe(true);
        expect(bolehUbahTab(SPEK_PARAMETER, 'viewer')).toBe(false);
        expect(bolehUbahTab(SPEK_STANDAR, 'studio')).toBe(false);
        expect(bolehUbahTab(SPEK_STANDAR, 'super_admin')).toBe(true);
        expect(bolehUbahTab(SPEK_STANDAR, null)).toBe(false);
    });

    it('rute yang dimiliki tiap tab sesuai server', () => {
        expect(SPEK_STANDAR.tambah && SPEK_STANDAR.ubah && SPEK_STANDAR.hapus).toBeTruthy();
        expect(SPEK_ALAT.tambah && SPEK_ALAT.ubah && SPEK_ALAT.hapus).toBeTruthy();
        expect(SPEK_KEMAMPUAN.tambah).toBeUndefined();
        expect(SPEK_KEMAMPUAN.ubah && SPEK_KEMAMPUAN.hapus).toBeTruthy();
    });

    it('setiap kolom masukan punya field API, kolom pertama adalah ID yang terkunci', () => {
        for (const tab of SEMUA_TAB) {
            expect(tab.kolom[0].peran).toBe('id');
            for (const k of tab.kolom.filter((x) => x.peran === 'masukan')) {
                expect(k.field, `${tab.kunci}.${k.kunci}`).toBeDefined();
            }
        }
    });
});

describe('buku kerja', () => {
    const baris = [barisStandar(standar()), barisStandar(standar({ id: 13, nama: 'Nama yang jauh lebih panjang dari judul kolomnya sendiri' }))];
    const buku = bangunBukuKelola([
        { spek: SPEK_STANDAR, baris, bisaUbah: true },
        { spek: SPEK_PARAMETER, baris: [barisParameter(parameter())], bisaUbah: true },
        { spek: SPEK_KEMAMPUAN, baris: [barisKemampuan(kemampuan())], bisaUbah: false },
    ]);
    const lembar = buku.sheets['kelola-standar'];

    it('satu lembar per tab, baris 1 judul dan dibekukan', () => {
        expect(buku.sheetOrder).toEqual(['kelola-standar', 'kelola-parameter', 'kelola-kemampuan']);
        expect(lembar.cellData?.[0]?.[1]?.v).toBe('Nama');
        expect(lembar.freeze).toMatchObject({ xSplit: 0, ySplit: 1, startRow: 1 });
        expect(lembar.cellData?.[1]?.[0]?.v).toBe('12');
    });

    it('kolom server abu-abu, kolom masukan putih, angka rata kanan', () => {
        const sel = (r: number, k: string): unknown => lembar.cellData?.[r]?.[KOLOM_STANDAR[k]]?.s;
        expect(sel(1, 'id')).toBe(GAYA.serverKanan);
        expect(sel(1, 'statusKal')).toBe(GAYA.server);
        expect(sel(1, 'nama')).toBe(GAYA.masukan);
        expect(sel(1, 'u')).toBe(GAYA.masukanKanan);
        expect(sel(1, 'hari')).toBe(GAYA.serverKanan);
        // Baris kosong di bawah data sudah punya warna kolomnya.
        expect(lembar.cellData?.[1 + baris.length]?.[KOLOM_STANDAR.statusKal]?.s).toBe(GAYA.server);
        expect(lembar.cellData?.[baris.length + BARIS_KOSONG_BAWAH]?.[KOLOM_STANDAR.nama]?.s).toBe(GAYA.masukan);
    });

    it('lebar kolom mengikuti isi, dalam batas', () => {
        const kolomNama = SPEK_STANDAR.kolom[KOLOM_STANDAR.nama];
        const kolomId = SPEK_STANDAR.kolom[0];
        expect(lebarPas(kolomNama, baris, KOLOM_STANDAR.nama)).toBeGreaterThan(lebarPas(kolomNama, [baris[0]], KOLOM_STANDAR.nama));
        expect(lebarPas(kolomId, baris, 0)).toBeGreaterThanOrEqual(60);
        expect(lebarPas(kolomNama, [{ id: 'x', sel: ['', 'x'.repeat(500)] }], 1)).toBe(420);
    });

    it('tab tanpa izin ubah tidak punya baris kosong dan tidak punya dropdown', () => {
        const baca = buku.sheets['kelola-kemampuan'];
        expect(baca.rowCount).toBeLessThan(lembar.rowCount ?? 0);
        expect(baca.cellData?.[2]).toBeUndefined();
        expect(aturanValidasi({ spek: SPEK_ALAT, baris: [], bisaUbah: false })).toEqual([]);
    });

    it('dropdown: daftar tetap per kolom, daftar per baris untuk Pilihan parameter', () => {
        const alat = aturanValidasi({ spek: SPEK_ALAT, baris: [], bisaUbah: true });
        expect(alat).toHaveLength(1);
        expect(alat[0]).toMatchObject({ type: 'list', formula1: 'aktif,nonaktif', showErrorMessage: true });
        const param = aturanValidasi({ spek: SPEK_PARAMETER, baris: [barisParameter(parameter())], bisaUbah: true });
        expect(param).toHaveLength(1);
        expect(param[0]).toMatchObject({ formula1: 'dengan_titik_pertama,tanpa_titik_pertama', ranges: [{ startRow: 1, endRow: 1, startColumn: 5, endColumn: 5 }] });
        const sumber = buku.resources?.find((r) => r.name === 'SHEET_DATA_VALIDATION_PLUGIN');
        expect(Object.keys(JSON.parse(sumber?.data ?? '{}') as object)).toEqual(['kelola-parameter']);
    });

    it('filter menutup judul dan semua baris data tiap lembar', () => {
        const sumber = buku.resources?.find((r) => r.name === 'SHEET_FILTER_PLUGIN');
        const filter = JSON.parse(sumber?.data ?? '{}') as Record<string, { ref: { startRow: number; endRow: number; endColumn: number } }>;
        expect(filter['kelola-standar'].ref).toMatchObject({ startRow: 0, endRow: 2, endColumn: SPEK_STANDAR.kolom.length - 1 });
    });
});

describe('Kelola: sheet shown after a reload', () => {
    const semua = (): boolean => true;

    it('shows the sheet a menu item asked for, not the one the user was on', () => {
        expect(pilihLembarSasaran('alat', 'kelola-pelanggan', semua)).toBe('kelola-alat');
    });

    it('keeps the sheet the user was on when nothing was asked (Muat ulang)', () => {
        expect(pilihLembarSasaran(undefined, 'kelola-pelanggan', semua)).toBe('kelola-pelanggan');
    });

    it('falls back when the asked sheet is not in the workbook', () => {
        expect(pilihLembarSasaran('alat', 'kelola-pelanggan', (id) => id === 'kelola-pelanggan')).toBe('kelola-pelanggan');
        expect(pilihLembarSasaran('alat', undefined, () => false)).toBeUndefined();
    });
});

describe('Kelola: large lists load 100 rows per call (server maximum), not the default 15', () => {
    it('asks CMC and customers for per_page 100 and stops at the last page', async () => {
        const halaman = (_n: number, ada: boolean) => ({ data: [], adaBerikut: ada });
        const kemampuan = vi.fn(async (q: { page?: number }) => halaman(q.page ?? 1, (q.page ?? 1) < 2));
        const pelanggan = vi.fn(async (q: { page?: number }) => halaman(q.page ?? 1, false));
        const c = { kemampuan, pelanggan } as unknown as IStudioClient;
        await SPEK_KEMAMPUAN.muat(c);
        const spekPelanggan = SEMUA_TAB.find((t) => t.kunci === 'pelanggan')!;
        await spekPelanggan.muat(c);
        expect(kemampuan.mock.calls.map(([q]) => q)).toEqual([{ page: 1, per_page: 100 }, { page: 2, per_page: 100 }]);
        expect(pelanggan.mock.calls.map(([q]) => q)).toEqual([{ page: 1, per_page: 100 }]);
    });
});

describe('lembar Excel-like: satu sel salah tidak menahan sel lain', () => {
    const dasar = barisStandar(standar());

    it('sel yang benar tetap dikirim, sel yang salah tetap merah', () => {
        const rencana = rencanaBaris(
            SPEK_STANDAR,
            selUbah(dasar, { [KOLOM_STANDAR.merk]: 'Hart', [KOLOM_STANDAR.u]: 'abc' }),
            dasar
        );
        expect(rencana).toMatchObject({
            jenis: 'ubah',
            kolom: [KOLOM_STANDAR.merk],
            isi: { merk: 'Hart' },
            tolak: [{ kolom: KOLOM_STANDAR.u }],
        });
        expect((rencana as { isi: Record<string, unknown> }).isi).not.toHaveProperty('ketidakpastian');
    });

    it('semua sel salah: ditolak seperti biasa, tanpa permintaan', () => {
        expect(rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.u]: 'abc' }), dasar)).toMatchObject({ jenis: 'tolak', kolom: [KOLOM_STANDAR.u] });
    });

    it('hasil kirim membawa sel yang ditolak supaya sel itu merah', async () => {
        const rencana = rencanaBaris(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.merk]: 'Hart', [KOLOM_STANDAR.u]: 'abc' }), dasar);
        const ubah = vi.fn(async (_c: IStudioClient, b: IBaris, _isi: Record<string, unknown>) => b);
        const hasil = await jalankanRencana({ ...SPEK_STANDAR, ubah }, {} as IStudioClient, rencana, dasar);
        expect(hasil.status).toBe('ok');
        expect(hasil.kolom).toEqual([KOLOM_STANDAR.merk]);
        expect(hasil.tolak?.map((t) => t.kolom)).toEqual([KOLOM_STANDAR.u]);
        expect(ubah.mock.calls[0][2]).toEqual({ merk: 'Hart' });
    });
});

describe('lembar Excel-like: kolom wajib yang dikosongkan (Delete, Ctrl+Z)', () => {
    const dasar = barisStandar(standar());

    it('mengenali kolom wajib kosong di baris yang sudah ada', () => {
        expect(kolomWajibKosong(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.nama]: '' }), dasar)).toEqual([KOLOM_STANDAR.nama]);
        expect(kolomWajibKosong(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.k]: '' }), dasar)).toEqual([KOLOM_STANDAR.k]);
    });

    it('kolom opsional yang dikosongkan bukan urusan ini (itu null di server)', () => {
        expect(kolomWajibKosong(SPEK_STANDAR, selUbah(dasar, { [KOLOM_STANDAR.merk]: '' }), dasar)).toEqual([]);
    });

    it('server memang kosong di kolom itu: tidak ada yang dipulihkan', () => {
        const kosongDiServer = { ...dasar, sel: dasar.sel.map((t, i) => (i === KOLOM_STANDAR.k ? '' : t)) };
        expect(kolomWajibKosong(SPEK_STANDAR, selUbah(kosongDiServer, { [KOLOM_STANDAR.k]: '' }), kosongDiServer)).toEqual([]);
    });
});

describe('lembar Excel-like: kolom terkunci', () => {
    it('identitas CMC (kategori, nama alat, parameter) kini sel isian, bukan kolom server', () => {
        const identitas = SPEK_KEMAMPUAN.kolom.filter((k) => ['kategori', 'namaAlat', 'parameter'].includes(k.kunci));
        expect(identitas.map((k) => [k.peran, k.field])).toEqual([['masukan', 'kategori_kode'], ['masukan', 'nama_alat'], ['masukan', 'parameter']]);
        expect(SPEK_KEMAMPUAN.kolom.filter((k) => k.peran === 'server' && k.catatanKunci !== undefined)).toEqual([]);
    });

    it('catatan hanya untuk kolom server: kolom isian tidak membawa catatan kunci', () => {
        for (const spek of SEMUA_TAB) {
            for (const k of spek.kolom) {
                if (k.catatanKunci !== undefined) {
                    expect(k.peran).toBe('server');
                }
            }
        }
    });
});
