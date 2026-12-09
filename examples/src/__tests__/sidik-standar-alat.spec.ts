import { describe, expect, it } from 'vitest';
import type { IStandar, IStandarTertaut } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { JALUR_ALAT_STANDAR, JALUR_SIMPAN_LANGSUNG } from '../sidik/api/jalur';
import { createTokenStore } from '../sidik/api/sesi';
import { nilaiAwalSettings, periksaBerkasLogo, periksaFormSettings, SETTINGS_ORGANISASI, tampilSetting } from '../sidik/pengaturan-logika';
import { bangunBukuStandar, ID_LEMBAR_STANDAR, selStandarBisaDiedit } from '../sidik/standar-alat-lembar';
import {
    barisDariMatriks,
    barisDariStandar,
    barisDariTertaut,
    bodyTautan,
    geserBaris,
    matriksStandar,
    periksaAlasanStandar,
    pesanSimpanLangsung,
    pesanTautan,
    standarBisaDitautkan,
    susunRencanaStandar,
    teksBarisTakTerdaftar,
    teksSumberStandar,
} from '../sidik/standar-alat-logika';

function tertaut(sebagian: Partial<IStandarTertaut> = {}): IStandarTertaut {
    return {
        standard_id: 1,
        nama: 'Anak Timbang E2',
        merk: 'Mettler',
        model: null,
        serial_number: 'AT-001',
        no_sertifikat: 'CAL/01',
        tertelusur_ke: 'NMIJ',
        berlaku_sampai: '2027-03-31',
        masih_berlaku: true,
        label: null,
        label_cetak: null,
        urutan: 1,
        dihapus: false,
        ...sebagian,
    };
}

const DUA = [tertaut(), tertaut({ standard_id: 2, nama: 'Termometer', serial_number: 'TH-9', urutan: 2 })];

function standarLab(id: number, nama: string): IStandar {
    return {
        id,
        nama,
        merk: null,
        model: null,
        serial_number: null,
        no_sertifikat: null,
        tertelusur_ke: null,
        berlaku_sampai: null,
        masih_berlaku: true,
        status_kalibrasi: null,
        hari_menuju_kadaluarsa: null,
        ketidakpastian: null,
        satuan_ketidakpastian: null,
        faktor_cakupan: null,
        drift: null,
        punya_kurva_suhu: false,
    };
}

describe('Standar sheet of an instrument', () => {
    it('writes a header row, one row per standard in print order and a status column', () => {
        const m = matriksStandar(DUA.map(barisDariTertaut));
        expect(m[0]).toEqual(['Nama', 'Merk', 'Model', 'No. seri', 'No. sertifikat', 'Tertelusur ke', 'Berlaku sampai', 'Label cetak', 'Status']);
        expect(m[1]).toEqual(['Anak Timbang E2', 'Mettler', '', 'AT-001', 'CAL/01', 'NMIJ', '2027-03-31', '', 'Berlaku']);
        expect(m).toHaveLength(3);
    });

    it('names the status of an expired, a deleted and an undated standard', () => {
        const m = matriksStandar([
            barisDariTertaut(tertaut({ masih_berlaku: false })),
            barisDariTertaut(tertaut({ dihapus: true })),
            barisDariTertaut(tertaut({ berlaku_sampai: null })),
        ]);
        expect(m.slice(1).map((b) => b[8])).toEqual(['Kedaluwarsa', 'Dihapus', 'Tanpa tanggal']);
    });

    it('builds a workbook with one sheet named Standar, text cells and the status column locked', () => {
        const baris = DUA.map(barisDariTertaut);
        const buku = bangunBukuStandar(baris, true, matriksStandar(baris));
        const sheet = (buku.data.sheets as Record<string, { name: string; cellData: Record<number, Record<number, { v: string; s: string }>> }>)[ID_LEMBAR_STANDAR];
        expect(sheet.name).toBe('Standar');
        expect(buku.data.sheetOrder).toEqual([ID_LEMBAR_STANDAR]);
        expect(sheet.cellData[1][0]).toMatchObject({ v: 'Anak Timbang E2', s: 'edit' });
        expect(sheet.cellData[1][8]).toMatchObject({ v: 'Berlaku', s: 'kunci' });
        expect(sheet.cellData[0][0].s).toBe('judul');
        const terkunci = bangunBukuStandar(baris, false, matriksStandar(baris));
        expect((terkunci.data.sheets as Record<string, { cellData: Record<number, Record<number, { s: string }>> }>)[ID_LEMBAR_STANDAR].cellData[1][0].s).toBe('kunci');
    });

    it('lets only the identity and label cells of a data row be typed in', () => {
        expect(selStandarBisaDiedit(1, 0, 2)).toBe(true);
        expect(selStandarBisaDiedit(2, 7, 2)).toBe(true);
        expect(selStandarBisaDiedit(0, 0, 2)).toBe(false);
        expect(selStandarBisaDiedit(3, 0, 2)).toBe(false);
        expect(selStandarBisaDiedit(1, 8, 2)).toBe(false);
    });
});

describe('Standar sheet: what changed', () => {
    it('is no change when the sheet shows what the server sent', () => {
        const kini = DUA.map(barisDariTertaut);
        const r = susunRencanaStandar(DUA, barisDariMatriks(matriksStandar(kini), kini));
        expect(r.identitas).toEqual([]);
        expect(r.tautanBerubah).toBe(false);
        expect(r.ringkasan).toEqual([]);
    });

    it('sends only the changed identity field and says it in plain words', () => {
        const kini = DUA.map(barisDariTertaut);
        const m = matriksStandar(kini);
        m[1][1] = 'Wika';
        m[2][4] = '';
        const r = susunRencanaStandar(DUA, barisDariMatriks(m, kini));
        expect(r.identitas).toHaveLength(2);
        expect(r.identitas[0]).toMatchObject({ standard_id: 1, isi: { merk: 'Wika' } });
        expect(r.identitas[0].baris).toEqual(['Merk: "Mettler" → "Wika"']);
        // An emptied optional field goes as null.
        expect(r.identitas[1]).toMatchObject({ standard_id: 2, isi: { no_sertifikat: null } });
        expect(r.tautanBerubah).toBe(false);
    });

    it('keeps a serial number with leading zeros as text and turns a day number in the date column back into a date', () => {
        const kini = [barisDariTertaut(tertaut({ serial_number: '007' }))];
        const m: unknown[][] = matriksStandar(kini);
        m[1][3] = '007';
        m[1][6] = 46477;
        const baru = barisDariMatriks(m, kini);
        expect(baru[0].serial_number).toBe('007');
        expect(baru[0].berlaku_sampai).toBe('2027-03-31');
        expect(susunRencanaStandar([tertaut({ serial_number: '007' })], baru).identitas).toEqual([]);
    });

    it('refuses an empty name and a date that is not YYYY-MM-DD, naming the row', () => {
        const kini = DUA.map(barisDariTertaut);
        const m = matriksStandar(kini);
        m[1][0] = '  ';
        m[2][6] = '31/03/2027';
        const r = susunRencanaStandar(DUA, barisDariMatriks(m, kini));
        expect([...r.galat.keys()]).toEqual([0, 1]);
        expect(r.galat.get(0)).toBe('Nama standar tidak boleh kosong.');
        expect(r.galat.get(1)).toContain('TTTT-BB-HH');
    });

    it('sees a link added, a link removed, a move and a label change', () => {
        const asli = DUA;
        const kini = asli.map(barisDariTertaut);
        const tambah = susunRencanaStandar(asli, [...kini, barisDariStandar(standarLab(9, 'Gauge'))]);
        expect(tambah.tautanBerubah).toBe(true);
        expect(tambah.ringkasan).toEqual(['Ditautkan: Gauge']);
        const lepas = susunRencanaStandar(asli, kini.slice(1));
        expect(lepas.ringkasan).toEqual(['Dilepas: Anak Timbang E2']);
        const geser = susunRencanaStandar(asli, geserBaris(kini, 0, 1));
        expect(geser.tautanBerubah).toBe(true);
        expect(geser.ringkasan).toEqual(['Urutan standar di lembar kerja berubah.']);
        const label = susunRencanaStandar(asli, [{ ...kini[0], label_cetak: 'Massa' }, kini[1]]);
        expect(label.tautanBerubah).toBe(true);
        expect(label.ringkasan[0]).toContain('Label cetak Anak Timbang E2');
    });

    it('moves a row up or down and stays put at the edge', () => {
        expect(geserBaris([1, 2, 3], 1, -1)).toEqual([2, 1, 3]);
        expect(geserBaris([1, 2, 3], 1, 1)).toEqual([1, 3, 2]);
        expect(geserBaris([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
        expect(geserBaris([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
    });

    it('offers only standards that are not linked yet, sorted by name', () => {
        const semua = [standarLab(2, 'Termometer'), standarLab(7, 'Barometer'), standarLab(1, 'Anak Timbang E2')];
        expect(standarBisaDitautkan(semua, DUA.map(barisDariTertaut)).map((s) => s.nama)).toEqual(['Barometer']);
    });
});

describe('Standar sheet: save body and words', () => {
    it('sends the whole list in print order with the reason; an empty label is left out', () => {
        const kini = DUA.map(barisDariTertaut);
        kini[1].label_cetak = ' Suhu ';
        expect(bodyTautan(geserBaris(kini, 1, -1), '  Urutan sesuai form  ')).toEqual({
            standar: [{ standard_id: 2, label_cetak: 'Suhu', urutan: 1 }, { standard_id: 1, urutan: 2 }],
            alasan: 'Urutan sesuai form',
        });
        // An empty list sends [] so the instrument goes back to its default list.
        expect(bodyTautan([], 'Kembali ke daftar bawaan').standar).toEqual([]);
    });

    it('asks for a reason of at least 10 characters', () => {
        expect(periksaAlasanStandar('pendek')).toContain('minimal 10');
        expect(periksaAlasanStandar('Standar baru dikalibrasi')).toBeNull();
    });

    it('words the refusals of the server in plain Indonesian', () => {
        const galat = (kode: string, status = 422): ApiError => new ApiError({ status, kind: 'http', message: 'x', kode });
        expect(pesanSimpanLangsung(galat('simulasi_belum_ada'))).toContain('Simulasi belum dijalankan');
        expect(pesanSimpanLangsung(galat('simulasi_tidak_cocok'))).toContain('tidak cocok');
        expect(pesanSimpanLangsung(galat('simulasi_kedaluwarsa'))).toContain('berubah sejak simulasi');
        expect(pesanSimpanLangsung(galat('pengakuan_wajib'))).toContain('wajib diakui');
        expect(pesanSimpanLangsung(galat('lain'))).toBeNull();
        expect(pesanSimpanLangsung(new Error('x'))).toBeNull();
        expect(pesanTautan(galat('standar_bukan_acuan'))).toContain('bukan standar acuan');
        expect(pesanTautan(galat('apa saja', 404))).toContain('tidak ditemukan');
    });

    it('says how many standards an instrument has and where they come from', () => {
        expect(teksSumberStandar({ sumber: 'tabel', jumlah_standar: 3 })).toBe('3 standar');
        expect(teksSumberStandar({ sumber: 'bawaan', jumlah_standar: 2 })).toBe('2 standar (daftar bawaan)');
        expect(teksBarisTakTerdaftar({ baris_tidak_terdaftar: { jumlah: 0, daftar: [] } })).toBeNull();
        expect(teksBarisTakTerdaftar({ baris_tidak_terdaftar: { jumlah: 2, daftar: ['A', 'B'] } })).toContain('2 baris');
    });
});

interface IPanggilan {
    metode: string;
    path: string;
    badan: unknown;
    form: FormData | undefined;
}

function klien(jawab: (p: IPanggilan) => Response) {
    const panggilan: IPanggilan[] = [];
    const simpan = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => simpan.get(k) ?? null,
        setItem: (k, v) => void simpan.set(k, v),
        removeItem: (k) => void simpan.delete(k),
    });
    tokenStore.set('token-uji');
    const client = createStudioClient({
        baseUrl: 'http://localhost:8000',
        tokenStore,
        fetchImpl: (async (input: RequestInfo | URL, init?: RequestInit) => {
            const p: IPanggilan = {
                metode: init?.method ?? 'GET',
                path: new URL(String(input)).pathname,
                badan: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
                form: init?.body instanceof FormData ? init.body : undefined,
            };
            panggilan.push(p);
            return jawab(p);
        }) as typeof fetch,
    });
    return { client, panggilan };
}

function json(data: unknown, status = 200): Response {
    return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

const DETAIL = {
    kode: 'timbangan',
    nama: 'Timbangan',
    kode_paket_acuan: 'timbangan',
    paket_acuan: { id: 4, versi_aktif_id: 11, nomor_versi_aktif: 3 },
    sumber: 'tabel',
    standar: [{ ...DUA[0] }],
    baris_tidak_terdaftar: 1,
};

describe('Standar per instrument: client', () => {
    it('reads the list and one instrument from the contract', async () => {
        const { client, panggilan } = klien((p) => (p.path === `/api${JALUR_ALAT_STANDAR.daftar}`
            ? json({ data: [{ kode: 'timbangan', nama: 'Timbangan', kode_paket_acuan: 'timbangan', sumber: 'bawaan', jumlah_standar: 2 }] })
            : json({ data: DETAIL })));
        const daftar = await client.daftarAlatStandar();
        expect(daftar).toEqual([{ kode: 'timbangan', nama: 'Timbangan', kode_paket_acuan: 'timbangan', sumber: 'bawaan', jumlah_standar: 2 }]);
        const detail = await client.detailAlatStandar('timbangan');
        expect(detail.paket_acuan).toEqual({ id: 4, versi_aktif_id: 11, nomor_versi_aktif: 3 });
        expect(detail.standar[0]).toMatchObject({ standard_id: 1, nama: 'Anak Timbang E2', label_cetak: null, dihapus: false });
        expect(detail.baris_tidak_terdaftar).toEqual({ jumlah: 1, daftar: [] });
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual(['GET /api/studio/alat-standar', 'GET /api/studio/alat-standar/timbangan']);
    });

    it('names unmatched default rows by their label, never as raw JSON (contract shape)', async () => {
        const { client } = klien(() => json({ data: { ...DETAIL, baris_tidak_terdaftar: [
            { label: 'Victor 14+/992613877', label_cetak: null },
            { label: 'Termo lama', label_cetak: 'Termometer Std.' },
            { label_cetak: null },
        ] } }));
        const detail = await client.detailAlatStandar('timbangan');
        expect(detail.baris_tidak_terdaftar).toEqual({ jumlah: 3, daftar: ['Victor 14+/992613877', 'Termo lama', '(tanpa nama)'] });
        expect(teksBarisTakTerdaftar(detail)).not.toContain('{');
    });

    it('puts the linked list with the reason, and an empty list goes as []', async () => {
        const { client, panggilan } = klien(() => json({ data: DETAIL }));
        await client.aturStandarAlat('timbangan', { standar: [{ standard_id: 1, urutan: 1 }], alasan: 'Urutan sesuai form' });
        await client.aturStandarAlat('timbangan', { standar: [], alasan: 'Kembali ke daftar bawaan' });
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual(['PUT /api/studio/alat-standar/timbangan/standar', 'PUT /api/studio/alat-standar/timbangan/standar']);
        expect(panggilan[0].badan).toEqual({ standar: [{ standard_id: 1, urutan: 1 }], alasan: 'Urutan sesuai form' });
        expect(panggilan[1].badan).toEqual({ standar: [], alasan: 'Kembali ke daftar bawaan' });
    });

    it('keeps the code of a 422 so the screen can word it', async () => {
        const { client } = klien(() => json({ message: 'Bukan standar acuan', kode: 'standar_bukan_acuan' }, 422));
        const galat = await client.aturStandarAlat('timbangan', { standar: [{ standard_id: 5 }], alasan: 'Tautkan standar baru' }).catch((e: unknown) => e);
        expect(pesanTautan(galat)).toContain('bukan standar acuan');
    });

    it('rejects an instrument answer without the standar list', async () => {
        const { client } = klien(() => json({ data: { kode: 'x', nama: 'X', sumber: 'tabel' } }));
        await expect(client.detailAlatStandar('x')).rejects.toThrow();
    });

    it('simulates, then saves in force with the id of that simulation', async () => {
        const { client, panggilan } = klien((p) => (p.path.endsWith('/simulasi')
            ? json({ data: { status: 'terbaru', id: 77, ringkasan: { sesi_total: 5, sesi_berubah: 2 }, wajib_diakui: ['terbit_cetak_berubah'] } }, 201)
            : json({ data: { versi_id: 12, paket: 'timbangan', nomor: 4, status: 'aktif', berlaku_mulai: '2026-12-09', simulasi_id: 77, jalur: 'langsung' } })));
        const sim = await client.simulasiAcuan(12);
        expect(sim).toMatchObject({ status: 'terbaru', id: 77, wajib_diakui: ['terbit_cetak_berubah'] });
        const hasil = await client.simpanLangsungAcuan(12, { simulasi_id: 77, alasan: 'Koreksi sesuai sertifikat baru', pengakuan: { terbit_cetak_berubah: 'Koreksi sesuai sertifikat baru' } });
        expect(hasil).toMatchObject({ versi_id: 12, nomor: 4, status: 'aktif', simulasi_id: 77 });
        expect(panggilan.map((p) => `${p.metode} ${p.path}`)).toEqual([`POST ${'/api'}${JALUR_SIMPAN_LANGSUNG.simulasi(12)}`, `POST ${'/api'}${JALUR_SIMPAN_LANGSUNG.simpan(12)}`]);
        expect(panggilan[1].badan).toEqual({ simulasi_id: 77, alasan: 'Koreksi sesuai sertifikat baru', pengakuan: { terbit_cetak_berubah: 'Koreksi sesuai sertifikat baru' } });
    });

    it('keeps the code of each refusal of the save in force', async () => {
        for (const kode of ['simulasi_belum_ada', 'simulasi_tidak_cocok', 'simulasi_kedaluwarsa', 'pengakuan_wajib']) {
            const { client } = klien(() => json({ message: 'ditolak', kode }, 422));
            const galat = await client.simpanLangsungAcuan(12, { simulasi_id: 1, alasan: 'Alasan cukup panjang' }).catch((e: unknown) => e);
            expect(pesanSimpanLangsung(galat)).not.toBeNull();
        }
    });
});

describe('Organisation certificate settings and logo', () => {
    const ORG = {
        nama: 'PT SIDIK',
        alamat: null,
        telepon: null,
        email: null,
        no_akreditasi: null,
        standar_akreditasi: null,
        akreditasi_mulai: null,
        akreditasi_berakhir: null,
        akreditasi_masih_berlaku: null,
        logo_url: 'https://x.test/logo.png',
        settings: { prefix_sertifikat: 'SDK', desimal_sertifikat: 3, tampilkan_qr_di_pdf: true, aneh: [1] },
    };

    it('reads settings and the logo address; an empty PHP array is no settings', async () => {
        const { client } = klien(() => json({ data: ORG }));
        const o = await client.organisasi();
        expect(o.logo_url).toBe('https://x.test/logo.png');
        expect(o.settings).toEqual({ prefix_sertifikat: 'SDK', desimal_sertifikat: 3, tampilkan_qr_di_pdf: true });
        const kosong = klien(() => json({ data: { ...ORG, logo_url: null, settings: [] } }));
        expect(await kosong.client.organisasi()).toMatchObject({ logo_url: null, settings: {} });
    });

    it('sends only the changed keys; an emptied set key goes as null, an emptied unset key is skipped', async () => {
        const { client } = klien(() => json({ data: ORG }));
        const awal = await client.organisasi();
        const nilai = { ...nilaiAwalSettings(awal), prefix_sertifikat: '', desimal_sertifikat: '4', faktor_cakupan_default: '2', tampilkan_qr_di_pdf: 'tidak', kode_dokumen_form: '' };
        const hasil = periksaFormSettings(nilai, awal);
        expect(hasil.isi).toEqual({ prefix_sertifikat: null, desimal_sertifikat: 4, faktor_cakupan_default: 2, tampilkan_qr_di_pdf: false });
    });

    it('is no change when a number is typed another way', async () => {
        const { client } = klien(() => json({ data: ORG }));
        const awal = await client.organisasi();
        const hasil = periksaFormSettings({ ...nilaiAwalSettings(awal), desimal_sertifikat: '3.0' }, awal);
        expect(hasil.tanpaPerubahan).toBe(true);
    });

    it('checks ranges, a decimal comma and a too long text before the request', async () => {
        const { client } = klien(() => json({ data: ORG }));
        const awal = await client.organisasi();
        const hasil = periksaFormSettings({
            ...nilaiAwalSettings(awal),
            desimal_sertifikat: '9',
            faktor_cakupan_default: '1,5',
            prefix_sertifikat: 'x'.repeat(21),
            masa_berlaku_sertifikat_bulan: '12.5',
        }, awal);
        expect(hasil.isi).toBeUndefined();
        expect(Object.keys(hasil.galat).sort()).toEqual(['desimal_sertifikat', 'faktor_cakupan_default', 'masa_berlaku_sertifikat_bulan', 'prefix_sertifikat']);
        expect(hasil.galat.faktor_cakupan_default).toContain('titik');
    });

    it('sends a settings patch under `settings` and nothing else', async () => {
        const { client, panggilan } = klien(() => json({ data: ORG }));
        await client.simpanOrganisasi({ settings: { prefix_sertifikat: null, desimal_sertifikat: 4 } });
        expect(panggilan[0]).toMatchObject({ metode: 'PUT', path: '/api/studio/organisasi', badan: { settings: { prefix_sertifikat: null, desimal_sertifikat: 4 } } });
    });

    it('lists exactly the keys the server accepts, each with a label', () => {
        expect(SETTINGS_ORGANISASI.map((d) => d.kunci)).toEqual([
            'prefix_sertifikat',
            'masa_berlaku_sertifikat_bulan',
            'faktor_cakupan_default',
            'tampilkan_qr_di_pdf',
            'tampilkan_keputusan_di_pdf',
            'penandatangan_nama',
            'penandatangan_jabatan',
            'kode_dokumen_form',
            'catatan_ketidakpastian',
            'catatan_penggandaan',
            'reminder_hari_sebelum',
            'desimal_sertifikat',
            'ttd_geser_x_mm',
            'ttd_geser_y_mm',
            'ttd_lebar_mm',
        ]);
        expect(SETTINGS_ORGANISASI.every((d) => d.label !== '')).toBe(true);
        expect(tampilSetting(SETTINGS_ORGANISASI[0], undefined)).toBe('Bawaan server');
        expect(tampilSetting(SETTINGS_ORGANISASI[3], true)).toBe('Ya');
    });

    it('uploads the logo as multipart field `logo` and deletes it', async () => {
        const { client, panggilan } = klien(() => json({ message: 'ok' }));
        await client.unggahLogoOrganisasi(new Blob(['x'], { type: 'image/png' }), 'logo.png');
        await client.hapusLogoOrganisasi();
        expect(panggilan[0]).toMatchObject({ metode: 'POST', path: '/api/studio/organisasi/logo' });
        expect(panggilan[0].form?.get('logo')).toBeInstanceOf(Blob);
        expect(panggilan[1]).toMatchObject({ metode: 'DELETE', path: '/api/studio/organisasi/logo' });
    });

    it('accepts PNG and JPG up to 2 MB only', () => {
        expect(periksaBerkasLogo({ type: 'image/png', size: 1000 })).toBeNull();
        expect(periksaBerkasLogo({ type: 'image/jpeg', size: 2 * 1024 * 1024 })).toBeNull();
        expect(periksaBerkasLogo({ type: 'image/gif', size: 1000 })).toContain('PNG atau JPG');
        expect(periksaBerkasLogo({ type: 'image/png', size: 2 * 1024 * 1024 + 1 })).toContain('2 MB');
        expect(periksaBerkasLogo({ type: 'image/png', size: 0 })).toContain('kosong');
    });
});
