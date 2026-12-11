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

import { describe, expect, it, vi } from 'vitest';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import { BAGIAN_STUDIO } from '../sidik/bagian';
import {
    aksiTersedia,
    bacaJalur,
    bacaNilai,
    barisRingkasanSimulasi,
    barisTabel,
    bolehFormulir,
    cariTabel,
    hariIni,
    jalurSel,
    labelStatusVersi,
    saringDaftar,
    teksGalatValidasi,
    versiAwal,
} from '../sidik/formulir-logika';

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function klien(fetchImpl: ReturnType<typeof vi.fn>) {
    const data = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    });
    tokenStore.set('t');
    return createStudioClient({ baseUrl: 'http://x', tokenStore, fetchImpl: fetchImpl as unknown as typeof fetch });
}

const VERSI = { id: 7, nomor: 2, status: 'draf', isi_sha256: null, berlaku_mulai: null, berlaku_sampai: null, alasan: 'revisi', dasar_versi_id: 3, disahkan_pada: null };
const ISI = {
    peta: { template_id: 'ph_meter', kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4', sel: [{ kunci: 'a|1|1|b', x: 0.25, y: 0.5 }, { kunci: 'a|2|1|b', x: 0.3, y: 0.5, sumber_kotak: 'isian' }], isian: [], centang: [] },
    draf: { kode_dokumen: 'SIDIK-FM-CAL-0509', sumber: { ukuran_pt: { w: 792, h: 612 } }, sel: [{ id: 's0', jenis: 'calon_isian', x: 0.1, y: 0.1, w: 0.1, h: 0.1 }] },
};
const DATA_VERSI = { ...VERSI, dasar: 'ph_meter-0509', isi_sha256_sekarang: 'a'.repeat(64), simulasi: { status: 'belum_ada', id: null, ringkasan: null, wajib_diakui: [] }, isi: ISI, galat_validasi: [] };

describe('sidik formulir client', () => {
    it('reads the list with the version read now', async () => {
        const f = vi.fn().mockResolvedValue(json({
            data: [
                { dasar: 'ph_meter-0509', template_id: 'ph_meter', kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4', revisi: '4', terverifikasi: false, ada_berkas: true, sumber_dibaca: 'db', versi_berlaku: VERSI, jumlah_draf: 1, jumlah_diajukan: 0 },
                { dasar: 'timbangan-0508', template_id: 'timbangan', kode_dokumen: null, revisi: null, terverifikasi: true, ada_berkas: true, sumber_dibaca: 'berkas', versi_berlaku: null, jumlah_draf: 0, jumlah_diajukan: 0 },
            ],
        }));
        const r = await klien(f).daftarFormulir();
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/formulir');
        expect(r[0]?.versi_berlaku?.nomor).toBe(2);
        expect(r[1]?.versi_berlaku).toBeNull();
        expect(r[0]?.revisi).toBe('4');
    });

    it('reads a version with its content and sends an edit by path', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: DATA_VERSI }));
        const c = klien(f);
        const v = await c.suntingJalurFormulir(7, { jalur: 'peta/sel/0/x', aksi: 'ubah', nilai: 0.26, alasan: 'geser', base_isi_sha256: 'a'.repeat(64) });
        const init = f.mock.calls[0]?.[1] as RequestInit;
        expect(String(f.mock.calls[0]?.[0])).toBe('http://x/api/studio/formulir/versi/7/jalur');
        expect(init.method).toBe('PUT');
        expect(JSON.parse(init.body as string)).toEqual({ jalur: 'peta/sel/0/x', aksi: 'ubah', nilai: 0.26, alasan: 'geser', base_isi_sha256: 'a'.repeat(64) });
        expect(v.isi?.peta.template_id).toBe('ph_meter');
        expect(v.simulasi.status).toBe('belum_ada');
    });

    it('keeps the server sentence of a rejected edit', async () => {
        const f = vi.fn().mockResolvedValue(json({ message: 'Isi formulir tidak sah: peta.sel[0].x: wajib angka antara 0 dan 1 (titik tengah ternormal).', kode: 'isi_tidak_sah' }, 422));
        const galat = await klien(f)
            .suntingJalurFormulir(7, { jalur: 'peta/sel/0/x', aksi: 'ubah', nilai: 1.5, alasan: 'x y z', base_isi_sha256: 'a'.repeat(64) })
            .catch((e: unknown) => e);
        expect(galat).toBeInstanceOf(ApiError);
        expect((galat as ApiError).kode).toBe('isi_tidak_sah');
        expect((galat as ApiError).message).toContain('antara 0 dan 1');
    });

    it('reads a simulation, posts the activation and reads the history', async () => {
        const f = vi
            .fn()
            .mockResolvedValueOnce(json({ data: { id: 5, isi_sha256: 'b'.repeat(64), ringkasan: { sel_dihapus: 1, siap_pindai_dasar: 1, siap_pindai_baru: 0 }, wajib_diakui: ['sel_dihapus'], laporan: { selisih: { sel_dihapus: ['a|1|1|b'] } } } }, 201))
            .mockResolvedValueOnce(json({ data: { ...DATA_VERSI, status: 'aktif', isi: undefined } }))
            .mockResolvedValueOnce(json({ data: { log: [{ id: 1, aksi: 'dibuat', dari: null, ke: 'draf', alasan: 'x y', waktu: '2026-12-11T01:00:00+00:00' }], suntingan: [{ id: 2, jalur: 'peta/sel/0/x', lama: '0.25', baru: '0.26', alasan: 'geser', waktu: null }] } }));
        const c = klien(f);
        const sim = await c.simulasiFormulir(7);
        expect(sim.ringkasan.sel_dihapus).toBe(1);
        expect(sim.wajib_diakui).toEqual(['sel_dihapus']);
        expect(sim.selisih.sel_dihapus).toEqual(['a|1|1|b']);

        const akt = await c.aktifkanFormulir(7, { berlaku_mulai: '2026-12-11', simulasi_id: 5, alasan: 'revisi', pengakuan: { sel_dihapus: 'kolom sudah tidak dicetak' } });
        expect(JSON.parse((f.mock.calls[1]?.[1] as RequestInit).body as string)).toMatchObject({ simulasi_id: 5, pengakuan: { sel_dihapus: 'kolom sudah tidak dicetak' } });
        expect(String(f.mock.calls[1]?.[0])).toBe('http://x/api/studio/formulir/versi/7/aktifkan');
        expect(akt.status).toBe('aktif');
        expect(akt.isi).toBeNull();

        const r = await c.riwayatFormulir(7);
        expect(r.log[0]?.aksi).toBe('dibuat');
        expect(r.suntingan[0]?.baru).toBe('0.26');
    });

    it('refuses an answer that is not in the contract', async () => {
        const f = vi.fn().mockResolvedValue(json({ data: { dasar: 'x' } }));
        await expect(klien(f).detailFormulir('x')).rejects.toBeInstanceOf(ApiError);
    });
});

describe('sidik formulir rules', () => {
    it('lets only the Super Admin in and registers the section', () => {
        expect(bolehFormulir('super_admin')).toBe(true);
        expect(bolehFormulir('admin')).toBe(false);
        expect(bolehFormulir(undefined)).toBe(false);
        const b = BAGIAN_STUDIO.find((x) => x.kunci === 'formulir');
        expect(b).toMatchObject({ siap: true, peran: 'super_admin', label: 'Formulir lembar kerja' });
    });

    it('reads a coordinate as a number from 0 to 1 and refuses the rest, with comma decimals', () => {
        expect(bacaNilai('koordinat', '0,25')).toEqual({ ok: true, nilai: 0.25 });
        expect(bacaNilai('koordinat', ' 1 ')).toEqual({ ok: true, nilai: 1 });
        expect(bacaNilai('koordinat', '1.5').ok).toBe(false);
        expect(bacaNilai('koordinat', '-0.1').ok).toBe(false);
        expect(bacaNilai('koordinat', 'abc').ok).toBe(false);
        expect(bacaNilai('koordinat', '').ok).toBe(false);
        expect(bacaNilai('ukuran', '0').ok).toBe(false);
        expect(bacaNilai('ukuran', '0.05')).toEqual({ ok: true, nilai: 0.05 });
        expect(bacaNilai('bulat', '2')).toEqual({ ok: true, nilai: 2 });
        expect(bacaNilai('bulat', '2.5').ok).toBe(false);
        expect(bacaNilai('baca', 'x').ok).toBe(false);
    });

    it('does not round what is typed', () => {
        expect(bacaNilai('koordinat', '0.123456789').nilai).toBe(0.123456789);
    });

    it('treats an empty optional text as removal and an empty required one as an error', () => {
        expect(bacaNilai('pilih', '', false)).toEqual({ ok: true, nilai: undefined });
        expect(bacaNilai('teks', '', true).ok).toBe(false);
        expect(bacaNilai('bool', 'true').nilai).toBe(true);
        expect(bacaNilai('bool', 'false').nilai).toBe(false);
    });

    it('builds rows and paths from the content', () => {
        const t = cariTabel('sel')!;
        const iso = { peta: ISI.peta, draf: ISI.draf };
        expect(barisTabel(iso, t)).toHaveLength(2);
        expect(jalurSel(t, 1, 'y')).toBe('peta/sel/1/y');
        expect(bacaJalur(iso, jalurSel(t, 1, 'sumber_kotak'))).toBe('isian');
        expect(bacaJalur(iso, 'draf/sumber/ukuran_pt/w')).toBe(792);
        expect(bacaJalur(iso, 'peta/tidak/ada')).toBeUndefined();
        expect(barisTabel(null, t)).toEqual([]);
        expect(jalurSel(cariTabel('kotakSel')!, 0, 'w')).toBe('draf/sel/0/w');
    });

    it('offers the buttons by status', () => {
        expect(aksiTersedia('draf', true)).toEqual(['sunting', 'ajukan', 'simulasi', 'aktifkan', 'tolak']);
        expect(aksiTersedia('diajukan', true)).toEqual(['simulasi', 'aktifkan', 'tolak']);
        expect(aksiTersedia('aktif', false)).toEqual(['buatDraf', 'tarik']);
        expect(aksiTersedia('aktif', true)).toEqual(['tarik']);
        expect(aksiTersedia('pensiun', false)).toEqual(['buatDraf']);
        expect(aksiTersedia('pensiun', true)).toEqual([]);
    });

    it('opens a draft first, then the version read now, then the newest', () => {
        const a = { ...VERSI, id: 1, nomor: 1, status: 'aktif' };
        const b = { ...VERSI, id: 2, nomor: 2, status: 'draf' };
        expect(versiAwal([a, b], 1)?.id).toBe(2);
        expect(versiAwal([a], 1)?.id).toBe(1);
        expect(versiAwal([], null)).toBeUndefined();
    });

    it('filters the list by form, instrument or document code', () => {
        const d = [
            { dasar: 'ph_meter-0509', template_id: 'ph_meter', kode_dokumen: 'SIDIK-FM-CAL-0509_Rev.4', revisi: '4', terverifikasi: false, ada_berkas: true, sumber_dibaca: 'db', versi_berlaku: null, jumlah_draf: 0, jumlah_diajukan: 0 },
            { dasar: 'buret-0514', template_id: 'buret', kode_dokumen: 'SIDIK-FM-CAL-0514_Rev.4', revisi: '4', terverifikasi: false, ada_berkas: true, sumber_dibaca: 'berkas', versi_berlaku: null, jumlah_draf: 0, jumlah_diajukan: 0 },
        ];
        expect(saringDaftar(d, '').length).toBe(2);
        expect(saringDaftar(d, 'ph').map((x) => x.dasar)).toEqual(['ph_meter-0509']);
        expect(saringDaftar(d, '0514').map((x) => x.dasar)).toEqual(['buret-0514']);
        expect(saringDaftar(d, 'nope')).toEqual([]);
    });

    it('words the simulation and the validation errors', () => {
        expect(barisRingkasanSimulasi(null)).toEqual([]);
        const baris = barisRingkasanSimulasi({ sel_dihapus: 2, titik_bergeser: 0, siap_pindai_dasar: 1, siap_pindai_baru: 0, kode_dokumen_berubah: 1 });
        expect(baris).toContain('2 sel dihapus');
        expect(baris).toContain('kode dokumen berubah');
        expect(baris.some((b) => b.includes('titik bergeser'))).toBe(false);
        expect(baris[baris.length - 1]).toBe('Versi berlaku sekarang: siap dipindai; versi ini: belum siap dipindai.');
        expect(teksGalatValidasi([])).toBe('');
        expect(teksGalatValidasi(['a', 'b', 'c', 'd', 'e'])).toBe('a b c (+2 lagi)');
        expect(labelStatusVersi('aktif').nada).toBe('lulus');
        expect(labelStatusVersi('ditarik').label).toBe('Ditarik');
    });

    it('writes today in the local time as YYYY-MM-DD', () => {
        expect(hariIni(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01');
        expect(hariIni(new Date(2027, 0, 9))).toBe('2027-01-09');
    });
});
