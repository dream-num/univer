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
import type { IMinimalStorage } from '../sidik/api/sesi';
import type { ILaporanSimulasiAcuan, IPaketAcuan, IParameterMetode, IPenetapanParameter, IVersiAlurAcuan } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import {
    angkaRingkasan,
    antreanAcuan,
    antreanPenetapan,
    catatanSumber,
    diajukanOlehSaya,
    jumlahAntrean,
    labelButirDiakui,
    labelStatusAcuan,
    parameterMenunggu,
    petakanBerbatas,
    sesiTerdampak,
    teksDampakSimulasi,
} from '../sidik/pengesahan-logika';

function pen(nomor: number, status: string, over: Partial<IPenetapanParameter> = {}): IPenetapanParameter {
    return { id: nomor + 10, nomor, nilai: 'b', berlaku_mulai: '2026-12-20', dicatat_pada: `2026-12-0${nomor}T09:00:00+00:00`, status, keputusan_oleh: null, tanggal_keputusan: null, catatan: null, pengaju: 'studio@contoh.id', sumber: 'db', ...over };
}

function param(kunci: string, penetapan: IPenetapanParameter[]): IParameterMetode {
    return {
        kunci,
        alat: 'x',
        nama: `P ${kunci}`,
        keterangan: '',
        lingkup: 'hitung',
        butir_tm: [],
        dampak: '',
        pilihan: [{ kode: 'a', label: 'Opsi A', keterangan: '', setara_master: 'tidak', bukti_singkat: '' }, { kode: 'b', label: 'Opsi B', keterangan: '', setara_master: 'ya', bukti_singkat: '' }],
        bawaan: 'a',
        aktif_sekarang: 'a',
        penetapan,
    };
}

function versi(id: number, nomor: number, status: string, simulasi: Partial<IVersiAlurAcuan['simulasi']> = {}): IVersiAlurAcuan {
    return { id, paket: 'p', nomor, status, berlaku_mulai: null, alasan: null, dibuat_oleh: '1', diajukan_oleh: null, diajukan_pada: null, simulasi: { status: 'belum_ada', id: null, dijalankan_oleh: null, selesai: null, ringkasan: null, wajib_diakui: [], ...simulasi }, log: [] };
}

function paketAcuan(kode: string, draf: number, diajukan: number): IPaketAcuan {
    return { kode, nama: `Paket ${kode}`, skema_versi: '1', diimpor: true, versi_aktif: null, versi_terjadwal: [], jumlah_draf: draf, jumlah_diajukan: diajukan, skema: null };
}

describe('pengesahan: antrean penetapan', () => {
    const daftar = [
        param('b.k', [pen(1, 'disetujui'), pen(3, 'menunggu_tm')]),
        param('a.k', [pen(2, 'menunggu_tm'), pen(1, 'ditarik'), pen(4, 'menunggu_tm', { id: null, sumber: 'berkas' })]),
    ];
    it('keeps only waiting decisions that have an id, oldest first, with option labels', () => {
        const antrean = antreanPenetapan(daftar);
        expect(antrean.map((b) => `${b.kunci}#${b.penetapan.nomor}`)).toEqual(['a.k#2', 'b.k#3']);
        expect(antrean[0]).toMatchObject({ labelPilihan: 'Opsi B', labelBerlaku: 'Opsi A' });
    });
    it('reduces the registry to parameters with a waiting decision', () => {
        const kurang = parameterMenunggu(daftar);
        expect(kurang.map((p) => p.kunci)).toEqual(['b.k', 'a.k']);
        expect(kurang[0].penetapan.map((x) => x.nomor)).toEqual([3]);
        expect(kurang[1].penetapan.map((x) => x.nomor)).toEqual([2]);
        // The source is not changed.
        expect(daftar[0].penetapan).toHaveLength(2);
    });
    it('knows the proposer account, ignoring case', () => {
        expect(diajukanOlehSaya(pen(1, 'menunggu_tm'), 'Studio@Contoh.id')).toBe(true);
        expect(diajukanOlehSaya(pen(1, 'menunggu_tm'), 'lain@contoh.id')).toBe(false);
        expect(diajukanOlehSaya(pen(1, 'menunggu_tm', { pengaju: null }), 'studio@contoh.id')).toBe(false);
        expect(diajukanOlehSaya(pen(1, 'menunggu_tm'), null)).toBe(false);
    });
});

describe('pengesahan: antrean Data Acuan', () => {
    const paket = [paketAcuan('a', 1, 1), paketAcuan('b', 0, 0), paketAcuan('c', 1, 0)];
    const alur = {
        a: [versi(1, 3, 'draf'), versi(2, 2, 'diajukan'), versi(3, 1, 'aktif')],
        c: [versi(4, 5, 'draf'), versi(5, 4, 'ditolak')],
    };
    it('maps with a limited number of calls at once, keeps the order, and isolates a failure', async () => {
        let aktif = 0;
        let puncak = 0;
        const hasil = await petakanBerbatas([1, 2, 3, 4, 5, 6], 2, async (n) => {
            aktif += 1;
            puncak = Math.max(puncak, aktif);
            await new Promise((r) => setTimeout(r, 5));
            aktif -= 1;
            if (n === 4) {
                throw new Error('gagal');
            }
            return n * 10;
        });
        expect(puncak).toBeLessThanOrEqual(2);
        expect(hasil.map((h) => ('nilai' in h ? h.nilai : 'x'))).toEqual([10, 20, 30, 'x', 50, 60]);
        expect(await petakanBerbatas([], 4, async (n: number) => n)).toEqual([]);
    });
    it('lists submitted first, then drafts, and leaves out finished versions', () => {
        expect(antreanAcuan(paket, alur).map((b) => `${b.paket}v${b.versi.nomor}:${b.versi.status}`)).toEqual(['av2:diajukan', 'av3:draf', 'cv5:draf']);
    });
    it('counts what waits for a second person: all waiting decisions plus submitted versions (drafts are not yet waiting)', () => {
        const j = jumlahAntrean(antreanPenetapan([param('k', [pen(1, 'menunggu_tm')])]), antreanAcuan(paket, alur));
        expect(j).toEqual({ penetapan: 1, acuan: 1, total: 2 });
    });
    it('words statuses and acknowledgements, and shows an unknown word as it came', () => {
        expect(labelStatusAcuan('diajukan')).toBe('Diajukan (belum aktif)');
        expect(labelStatusAcuan('aneh')).toBe('aneh');
        expect(labelButirDiakui('terbit_cetak_berubah')).toContain('sertifikat terbit');
        expect(labelButirDiakui('baru')).toBe('baru');
    });
});

describe('pengesahan: dampak simulasi', () => {
    const ringkasan = { sesi_total: 12, sesi_berubah: 4, cetak_berubah: 3, terbit_cetak_berubah: 2, vonis_berubah: 0, sesi_gagal: 1 };
    it('says nothing is known before a simulation', () => {
        expect(teksDampakSimulasi(versi(1, 1, 'diajukan').simulasi)).toContain('Belum disimulasikan');
    });
    it('states the counters the server sent, without recalculating', () => {
        const teks = teksDampakSimulasi(versi(1, 1, 'diajukan', { status: 'terbaru', ringkasan }).simulasi);
        expect(teks).toBe('4 dari 12 sesi berubah angkanya, 3 cetakan sesi berubah, 2 di antaranya sudah terbit sebagai sertifikat, 1 sesi gagal dihitung.');
    });
    it('reads a missing or non-numeric counter as 0', () => {
        expect(angkaRingkasan(null, 'sesi_total')).toBe(0);
        expect(angkaRingkasan({ sesi_total: '7' }, 'sesi_total')).toBe(0);
        expect(angkaRingkasan(ringkasan, 'sesi_total')).toBe(12);
    });
    it('passes on the server warning about the data source, and nothing when there is none', () => {
        expect(catatanSumber({ catatan_sumber: 'DATA_ACUAN_SUMBER bukan db' })).toBe('DATA_ACUAN_SUMBER bukan db');
        expect(catatanSumber({ catatan_sumber: null })).toBeNull();
        expect(catatanSumber(null)).toBeNull();
    });
    it('lists only affected sessions, printed certificates first', () => {
        const dasar = { nomor_sesi: null, status_sesi: null, tanggal_kalibrasi: null, nomor_sertifikat_terbit: [], vonis_berubah: false, jumlah_selisih: 0, jumlah_cetak: 0, galat: null };
        const laporan: ILaporanSimulasiAcuan = {
            ...versi(1, 1, 'diajukan').simulasi,
            sesi: [
                { ...dasar, sesi_id: 1, sudah_terbit: false, berubah: false, cetak_berubah: false },
                { ...dasar, sesi_id: 2, sudah_terbit: false, berubah: true, cetak_berubah: false },
                { ...dasar, sesi_id: 3, sudah_terbit: true, berubah: true, cetak_berubah: true },
                { ...dasar, sesi_id: 4, sudah_terbit: false, berubah: false, cetak_berubah: false, galat: 'x' },
            ],
        };
        expect(sesiTerdampak(laporan).map((s) => s.sesi_id)).toEqual([3, 2, 4]);
    });
});

// ---------- client (read side of the version flow) ----------

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

function setup(handler: (url: string) => Response) {
    const calls: Array<{ url: string; method: string }> = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), method: init?.method ?? 'GET' });
        return handler(String(input));
    }) as typeof fetch;
    return { client: createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl }), calls };
}

const SIM = { status: 'terbaru', id: 9, isi_sha256: 'x', dijalankan_oleh: 3, selesai: '2026-12-09T01:00:00+00:00', ringkasan: { sesi_total: 2, sesi_berubah: 1 }, wajib_diakui: ['terbit_cetak_berubah'] };

describe('client: alur dan simulasi Data Acuan', () => {
    it('reads the flow list of a package with GET only', async () => {
        const { client, calls } = setup(() => json({ data: [{ id: 42, paket: 'micrometer', jenis: 'data', nomor: 2, status: 'diajukan', berlaku_mulai: null, alasan: 'koreksi', dibuat_oleh: 1, diajukan_oleh: 1, diajukan_pada: '2026-12-08T10:00:00+00:00', simulasi: SIM, log: [{ aksi: 'ajukan', status_dari: 'draf', status_ke: 'diajukan', alasan: 'koreksi', pada: '2026-12-08T10:00:00+00:00' }] }] }));
        const hasil = await client.alurPaketAcuan('micrometer');
        expect(calls).toEqual([{ url: 'http://localhost:8000/api/data-acuan/paket/micrometer/alur', method: 'GET' }]);
        expect(hasil[0]).toMatchObject({ id: 42, status: 'diajukan', diajukan_oleh: '1', simulasi: { status: 'terbaru', wajib_diakui: ['terbit_cetak_berubah'] } });
        expect(hasil[0].log[0].aksi).toBe('ajukan');
    });
    it('reads a simulation report and only counts the lines of a session', async () => {
        const { client, calls } = setup(() => json({ data: { ...SIM, laporan: { ringkasan: SIM.ringkasan, sesi: [{ sesi_id: 5, nomor_sesi: 'S-5', status_sesi: 'selesai', tanggal_kalibrasi: '2026-11-01', sudah_terbit: true, nomor_sertifikat_terbit: ['C-1'], versi_pembanding: null, berubah: true, cetak_berubah: true, vonis_berubah: false, selisih: [{ titik: 1 }, { titik: 2 }], cetak: [{ x: 1 }], titik_tidak_terhitung: [], galat: null }] } } }));
        const hasil = await client.simulasiVersiAcuan(42);
        expect(calls[0].url).toBe('http://localhost:8000/api/data-acuan/versi/42/simulasi');
        expect(hasil.sesi[0]).toMatchObject({ sesi_id: 5, sudah_terbit: true, nomor_sertifikat_terbit: ['C-1'], jumlah_selisih: 2, jumlah_cetak: 1, galat: null });
    });
    it('reads a version with no simulation yet (laporan null)', async () => {
        const { client } = setup(() => json({ data: { status: 'belum_ada', id: null, isi_sha256: null, dijalankan_oleh: null, selesai: null, ringkasan: null, wajib_diakui: [], laporan: null } }));
        const hasil = await client.simulasiVersiAcuan(1);
        expect(hasil).toMatchObject({ status: 'belum_ada', ringkasan: null, sesi: [] });
    });
    it('rejects an answer without the data wrapper', async () => {
        const { client } = setup(() => json({ versi: [] }));
        await expect(client.alurPaketAcuan('x')).rejects.toMatchObject({ kind: 'kontrak' });
    });
});
