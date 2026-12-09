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
import { parseKesehatanLengkap } from '../sidik/api/kesehatan';
import { barisLayanan, barisServer } from '../sidik/pengaturan-logika';

const SEHAT = {
    status: 'ok',
    app: 'Sidik',
    time: '2026-12-09T08:00:00Z',
    deploy: { lingkungan: 'production', versi: '3f2a9c1d5e7b8a0912ab34cd56ef7890abcd1234' },
    realtime: { nyala: true },
    push: { siap: false },
    surel: { siap: true },
    pelanggan: { fitur: true, maintenance: false },
    data_acuan: { sumber: 'db' },
    acuan_dry_run: { ada: true, kode: 'timbangan' },
    php_versi: '8.4.25',
    kesehatan: { db: 'ok', penyimpanan: 'ok', antrean: { menunggu: 2, gagal: 1, tertua_detik: 5 }, sertifikat_tertunda: 0, alasan: [] },
    pindai: { hari_ini: { total: 7 }, terakhir_pada: null },
};

describe('Pengaturan health read', () => {
    it('reads every block the screen shows', () => {
        const h = parseKesehatanLengkap(SEHAT);
        expect(h).toMatchObject({
            status: 'ok',
            phpVersi: '8.4.25',
            db: 'ok',
            antreanMenunggu: 2,
            antreanGagal: 1,
            pushSiap: false,
            surelSiap: true,
            pelangganNyala: true,
            sumberAcuan: 'db',
            acuanDryRunAda: true,
            acuanDryRunKode: 'timbangan',
            pindaiHariIni: 7,
            alasan: [],
        });
    });

    it('turns a missing block into null, never into a made-up value', () => {
        const h = parseKesehatanLengkap({ status: 'ok' });
        expect(h.db).toBeNull();
        expect(h.antreanGagal).toBeNull();
        expect(h.pushSiap).toBeNull();
        expect(h.acuanDryRunAda).toBeNull();
        expect(h.alasan).toEqual([]);
    });

    it('rejects an answer without a status', () => {
        expect(() => parseKesehatanLengkap({})).toThrow();
    });
});

describe('Pengaturan rows', () => {
    it('shows a healthy server and cuts a commit hash to 7 characters', () => {
        const baris = barisServer(parseKesehatanLengkap(SEHAT));
        expect(baris.find((b) => b.label === 'Status')).toMatchObject({ nilai: 'Sehat', nada: 'lulus' });
        expect(baris.find((b) => b.label === 'Versi API')?.nilai).toBe('3f2a9c1');
        expect(baris.find((b) => b.label === 'Antrean gagal')?.nada).toBe('awas');
    });

    it('marks a degraded server', () => {
        const baris = barisServer(parseKesehatanLengkap({ status: 'degraded', kesehatan: { db: 'gagal' } }));
        expect(baris.find((b) => b.label === 'Status')?.nada).toBe('awas');
        expect(baris.find((b) => b.label === 'Database')).toMatchObject({ nilai: 'gagal', nada: 'awas' });
    });

    it('says "Tidak dilaporkan" for services the server does not report', () => {
        const baris = barisLayanan(parseKesehatanLengkap({ status: 'ok' }));
        expect(baris.find((b) => b.label === 'Realtime')?.nilai).toBe('Tidak dilaporkan');
        expect(baris.find((b) => b.label === 'Cek dry-run acuan')?.nilai).toBe('Tidak dilaporkan');
    });
});
