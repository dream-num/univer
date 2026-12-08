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
import type { IParameterMetode, IPenetapanParameter } from '../sidik/api/tipe';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import {
    aksiBaris,
    jelaskanGalatPenetapan,
    jumlahMenunggu,
    periksaFormSetuju,
    periksaFormTarik,
    susunBaris,
    tanggalHariIni,
    TEKS_PERLU_AKUN_KEDUA,
    teksBerlaku,
    teksSetelahSetuju,
} from '../sidik/penetapan-logika';

function p(nomor: number, status: string, over: Partial<IPenetapanParameter> = {}): IPenetapanParameter {
    return {
        id: nomor + 10,
        nomor,
        nilai: 'semua_titik',
        berlaku_mulai: '2026-12-20',
        dicatat_pada: '2026-12-08T09:00:00+00:00',
        status,
        keputusan_oleh: null,
        tanggal_keputusan: null,
        catatan: null,
        pengaju: 'studio@contoh.id',
        sumber: 'db',
        ...over,
    };
}

function param(kunci: string, penetapan: IPenetapanParameter[]): IParameterMetode {
    return { kunci, alat: 'x', nama: `P ${kunci}`, keterangan: '', lingkup: 'hitung', butir_tm: [], dampak: '', pilihan: [], bawaan: 'a', aktif_sekarang: 'a', penetapan };
}

function apiError(status: number, message: string, over: { kode?: string; errors?: Record<string, string[]> } = {}): ApiError {
    return new ApiError({ status, kind: 'http', message, kode: over.kode ?? null, errors: over.errors });
}

describe('penetapan: tombol menurut status', () => {
    it('menunggu_tm gets approve and withdraw', () => {
        expect(aksiBaris(p(1, 'menunggu_tm'), true)).toEqual({ setujui: true, tarik: true });
    });
    it('disetujui gets only withdraw', () => {
        expect(aksiBaris(p(1, 'disetujui'), true)).toEqual({ setujui: false, tarik: true });
    });
    it('ditarik, a row of the registry file and a read only role get nothing', () => {
        expect(aksiBaris(p(1, 'ditarik'), true)).toEqual({ setujui: false, tarik: false });
        expect(aksiBaris(p(1, 'disetujui', { id: null, sumber: 'berkas' }), true)).toEqual({ setujui: false, tarik: false });
        expect(aksiBaris(p(1, 'menunggu_tm'), false)).toEqual({ setujui: false, tarik: false });
    });
    it('an unknown status gets nothing', () => {
        expect(aksiBaris(p(1, 'aneh'), true)).toEqual({ setujui: false, tarik: false });
    });
});

describe('penetapan: daftar dan kata', () => {
    const daftar = [
        param('b.k', [p(1, 'disetujui'), p(2, 'menunggu_tm')]),
        param('a.k', [p(1, 'ditarik'), p(2, 'menunggu_tm'), p(3, 'menunggu_tm')]),
    ];
    it('puts waiting first, then approved, then withdrawn', () => {
        expect(susunBaris(daftar).map((b) => `${b.kunci}#${b.penetapan.nomor}`)).toEqual(['a.k#3', 'a.k#2', 'b.k#2', 'b.k#1', 'a.k#1']);
        expect(jumlahMenunggu(daftar)).toBe(3);
    });
    it('says when a decision counts', () => {
        expect(teksBerlaku(p(1, 'disetujui', { berlaku_mulai: '2026-12-20' }))).toBe('Berlaku untuk sesi mulai 2026-12-20');
        expect(teksBerlaku(p(1, 'menunggu_tm'))).toContain('Belum berlaku');
        expect(teksBerlaku(p(1, 'ditarik'))).toContain('tidak berlaku');
        expect(teksSetelahSetuju(p(1, 'disetujui'), 'Penetapan disetujui.')).toBe('Penetapan disetujui. Berlaku untuk sesi mulai 2026-12-20.');
        expect(teksSetelahSetuju(p(1, 'disetujui'), '')).toBe('Berlaku untuk sesi mulai 2026-12-20.');
    });
    it('formats the local date as Y-m-d', () => {
        expect(tanggalHariIni(new Date(Date.UTC(2026, 0, 5, 12)))).toBe('2026-01-05');
        // 03:00 WIB on 6 Jan is still 5 Jan in UTC: the default must not be ahead of the server.
        expect(tanggalHariIni(new Date('2026-01-06T03:00:00+07:00'))).toBe('2026-01-05');
    });
});

describe('penetapan: formulir', () => {
    it('approve needs a name of 3+ characters and a Y-m-d date', () => {
        expect(periksaFormSetuju({ keputusan_oleh: 'Bu', tanggal_keputusan: '2026-12-08' })).toEqual({
            ok: false,
            galat: { keputusan_oleh: expect.any(String) },
        });
        expect(periksaFormSetuju({ keputusan_oleh: 'Nama TM', tanggal_keputusan: '8/12/2026' })).toMatchObject({ ok: false, galat: { tanggal_keputusan: expect.any(String) } });
        expect(periksaFormSetuju({ keputusan_oleh: '  Nama TM ', tanggal_keputusan: '2026-12-08' })).toEqual({
            ok: true,
            isi: { keputusan_oleh: 'Nama TM', tanggal_keputusan: '2026-12-08' },
        });
    });
    it('withdraw needs a reason of 10+ characters', () => {
        expect(periksaFormTarik({ alasan: 'pendek' })).toMatchObject({ ok: false });
        expect(periksaFormTarik({ alasan: ' Salah ketik tanggal ' })).toEqual({ ok: true, isi: { alasan: 'Salah ketik tanggal' } });
    });
});

describe('penetapan: galat server', () => {
    it('keeps the sentence of a 403 as it is', () => {
        expect(jelaskanGalatPenetapan(apiError(403, 'Hanya akun Studio.', { kode: 'bukan_akun_studio' }))).toEqual({ pesan: 'Hanya akun Studio.', perField: {} });
    });
    it('adds the second account sentence when a 403 is about the proposer approving alone', () => {
        const hasil = jelaskanGalatPenetapan(apiError(403, 'Pengaju tidak boleh menyetujui sendiri.', { kode: 'pemisahan_wewenang' }));
        expect(hasil.pesan).toBe(`Pengaju tidak boleh menyetujui sendiri. ${TEKS_PERLU_AKUN_KEDUA}`);
    });
    it('keeps the sentence and the field sentences of a 422', () => {
        const hasil = jelaskanGalatPenetapan(apiError(422, 'Tanggal keputusan di depan.', { kode: 'tanggal_keputusan_di_depan', errors: { tanggal_keputusan: ['tanggal_keputusan (2027-01-01) tidak boleh sesudah tanggal server (2026-12-08).'] } }));
        expect(hasil.pesan).toBe('Tanggal keputusan di depan.');
        expect(hasil.perField.tanggal_keputusan).toContain('tidak boleh sesudah');
    });
    it('keeps a 422 without field as one sentence', () => {
        expect(jelaskanGalatPenetapan(apiError(422, 'Hanya penetapan berstatus menunggu_tm yang bisa disetujui. Status sekarang: ditarik.', { kode: 'status_tidak_sesuai' }))).toEqual({
            pesan: 'Hanya penetapan berstatus menunggu_tm yang bisa disetujui. Status sekarang: ditarik.',
            perField: {},
        });
    });
    it('tells to reload on 404 and 409, and passes a network error through', () => {
        expect(jelaskanGalatPenetapan(apiError(404, 'x')).pesan).toContain('Muat ulang');
        expect(jelaskanGalatPenetapan(apiError(409, 'Penetapan lain baru dicatat.')).pesan).toContain('Muat ulang');
        expect(jelaskanGalatPenetapan(new Error('boom')).pesan).toBe('boom');
    });
});

// ---------- client ----------

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

function setup(handler: (url: string, body: unknown) => Response) {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined;
        calls.push({ url: String(input), method: init?.method ?? 'GET', body });
        return handler(String(input), body);
    }) as typeof fetch;
    return { client: createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl }), calls };
}

const BARIS_DB = {
    id: 12,
    nomor: 1,
    nilai: 'semua_titik',
    berlaku_mulai: '2026-12-20',
    dicatat_pada: '2026-12-08T09:00:00+00:00',
    status: 'disetujui',
    keputusan_oleh: 'Nama TM',
    tanggal_keputusan: '2026-12-08',
    catatan: null,
    sumber: 'db',
    jejak: [
        { dari_status: null, ke_status: 'menunggu_tm', oleh: 'studio@contoh.id', pada: '2026-12-08T09:00:00+00:00', catatan: null },
        { dari_status: 'menunggu_tm', ke_status: 'disetujui', oleh: 'studio@contoh.id', pada: '2026-12-08T09:05:00+00:00', catatan: 'x' },
    ],
};

describe('client: setujui dan tarik', () => {
    it('posts the decider and the date to the approve route and reads the new row', async () => {
        const { client, calls } = setup(() => json({ message: 'Penetapan disetujui. Sesi BARU ...', data: BARIS_DB }));
        const hasil = await client.setujuiPenetapan(12, { keputusan_oleh: 'Nama TM', tanggal_keputusan: '2026-12-08' });
        expect(calls[0].method).toBe('POST');
        expect(new URL(calls[0].url).pathname).toBe('/api/studio/parameter-metode/penetapan/12/setujui');
        expect(calls[0].body).toEqual({ keputusan_oleh: 'Nama TM', tanggal_keputusan: '2026-12-08' });
        expect(hasil.penetapan.status).toBe('disetujui');
        expect(hasil.penetapan.pengaju).toBe('studio@contoh.id');
        expect(hasil.pesan).toContain('disetujui');
        expect(hasil.peringatan).toBeNull();
    });

    it('posts the reason to the withdraw route and keeps the warning', async () => {
        const { client, calls } = setup(() => json({ message: 'Penetapan ditarik.', peringatan: 'Sudah berlaku sejak 2026-12-01.', data: { ...BARIS_DB, status: 'ditarik' } }));
        const hasil = await client.tarikPenetapan(12, 'Salah ketik tanggal berlaku.');
        expect(new URL(calls[0].url).pathname).toBe('/api/studio/parameter-metode/penetapan/12/tarik');
        expect(calls[0].body).toEqual({ alasan: 'Salah ketik tanggal berlaku.' });
        expect(hasil.peringatan).toBe('Sudah berlaku sejak 2026-12-01.');
        expect(hasil.penetapan.status).toBe('ditarik');
    });

    it('refuses an answer without a row', async () => {
        const { client } = setup(() => json({ message: 'ok' }));
        await expect(client.tarikPenetapan(12, 'alasan cukup panjang')).rejects.toMatchObject({ kind: 'kontrak' });
    });

    it('keeps the 422 and 403 sentences of the server', async () => {
        const dua = setup(() => json({ message: 'Hanya penetapan berstatus menunggu_tm yang bisa disetujui. Status sekarang: ditarik.', kode: 'status_tidak_sesuai' }, 422));
        await expect(dua.client.setujuiPenetapan(12, { keputusan_oleh: 'Nama TM', tanggal_keputusan: '2026-12-08' })).rejects.toMatchObject({ status: 422, kode: 'status_tidak_sesuai' });
        const tiga = setup(() => json({ message: 'Akun ini tidak boleh memakai Studio.', kode: 'bukan_akun_studio' }, 403));
        await expect(tiga.client.tarikPenetapan(12, 'alasan cukup panjang')).rejects.toMatchObject({ status: 403, message: 'Akun ini tidak boleh memakai Studio.' });
    });

    it('reads the proposer from the first trail entry and leaves it null without a trail', async () => {
        const { client } = setup(() => json({ data: [{ kunci: 'k', nama: 'K', lingkup: 'hitung', pilihan: [], bawaan: 'a', aktif_sekarang: 'a', penetapan: [BARIS_DB, { ...BARIS_DB, id: null, jejak: [], sumber: 'berkas' }] }] }));
        const [satu] = await client.parameterMetode();
        expect(satu.penetapan[0].pengaju).toBe('studio@contoh.id');
        expect(satu.penetapan[1].pengaju).toBeNull();
    });
});
