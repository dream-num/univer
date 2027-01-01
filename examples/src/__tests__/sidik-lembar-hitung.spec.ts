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
import type { IParameterMetode, IPenetapanParameter, IPilihanParameter, IWorkbookRingkas } from '../sidik/api/tipe';
import {
    adaMenunggu,
    bedaDariMaster,
    daftarAlat,
    labelSetaraMaster,
    namaAlat,
    parameterAlat,
    penetapanBerlaku,
    periksaFormAjuan,
    pilihanBerlaku,
    pilihanMaster,
    riwayatPenetapan,
    saringAlat,
    tanggalBesok,
    workbookAlat,
} from '../sidik/lembar-hitung-logika';

function pil(kode: string, setara: string): IPilihanParameter {
    return { kode, label: `Opsi ${kode}`, keterangan: '', setara_master: setara, bukti_singkat: 'bukti' };
}

function pen(nomor: number, status: string, mulai: string, nilai = 'b'): IPenetapanParameter {
    return { id: nomor, nomor, nilai, berlaku_mulai: mulai, dicatat_pada: null, status, keputusan_oleh: null, tanggal_keputusan: null, catatan: null, pengaju: null, sumber: 'db' };
}

function param(kunci: string, alat: string, aktif: string, pilihan: IPilihanParameter[], penetapan: IPenetapanParameter[] = []): IParameterMetode {
    return { kunci, alat, nama: `P ${kunci}`, keterangan: '', lingkup: 'hitung', butir_tm: [], dampak: '', pilihan, bawaan: 'a', aktif_sekarang: aktif, penetapan };
}

const REGISTRI = [
    param('tids.x', 'tids', 'a', [pil('a', 'tidak'), pil('b', 'ya')]),
    param('tids.y', 'tids', 'b', [pil('a', 'sebagian'), pil('b', 'ya')], [pen(1, 'menunggu_tm', '2026-12-20')]),
    param('pressure_gauge.z', 'pressure_gauge', 'a', [pil('a', 'ya'), pil('b', 'tidak')]),
];

describe('lembar hitung: daftar alat dari registri', () => {
    it('groups by the alat of the registry and counts switches, differences from master and waiting decisions', () => {
        expect(daftarAlat(REGISTRI)).toEqual([
            { alat: 'pressure_gauge', jumlahParameter: 1, jumlahBedaMaster: 0, jumlahMenunggu: 0 },
            { alat: 'tids', jumlahParameter: 2, jumlahBedaMaster: 1, jumlahMenunggu: 1 },
        ]);
    });
    it('returns the parameters of one instrument', () => {
        expect(parameterAlat(REGISTRI, 'tids').map((p) => p.kunci)).toEqual(['tids.x', 'tids.y']);
        expect(parameterAlat(REGISTRI, 'nihil')).toEqual([]);
    });
    it('makes a readable name and filters by code or name', () => {
        expect(namaAlat('pressure_gauge')).toBe('Pressure gauge');
        const daftar = daftarAlat(REGISTRI);
        expect(saringAlat(daftar, ' PRESS ').map((a) => a.alat)).toEqual(['pressure_gauge']);
        expect(saringAlat(daftar, '')).toHaveLength(2);
    });
});

describe('lembar hitung: pilihan terhadap master', () => {
    it('finds the master option: "ya" first, "sebagian" as a fallback, else none', () => {
        expect(pilihanMaster(REGISTRI[0])?.kode).toBe('b');
        expect(pilihanMaster(param('k', 'x', 'a', [pil('a', 'tidak'), pil('b', 'sebagian')]))?.kode).toBe('b');
        expect(pilihanMaster(param('k', 'x', 'a', [pil('a', 'tidak')]))).toBeNull();
    });
    it('flags a parameter whose option in force is not "ya", and an unknown option too', () => {
        expect(bedaDariMaster(REGISTRI[0])).toBe(true);
        expect(bedaDariMaster(REGISTRI[1])).toBe(false);
        expect(bedaDariMaster(param('k', 'x', 'hilang', [pil('a', 'ya')]))).toBe(true);
        expect(pilihanBerlaku(REGISTRI[0])?.kode).toBe('a');
    });
    it('words the master equivalence and keeps an unknown word as it came', () => {
        expect(labelSetaraMaster('ya')).toBe('Sama dengan master');
        expect(labelSetaraMaster('tidak')).toBe('Beda dari master');
        expect(labelSetaraMaster('?')).toBe('?');
    });
});

describe('lembar hitung: riwayat dan penetapan berlaku', () => {
    const p = param('k', 'x', 'b', [pil('a', 'tidak'), pil('b', 'ya')], [pen(1, 'disetujui', '2026-10-01', 'a'), pen(2, 'disetujui', '2026-11-01'), pen(3, 'menunggu_tm', '2026-12-20'), pen(4, 'ditarik', '2026-11-15')]);
    it('lists the history newest number first', () => {
        expect(riwayatPenetapan(p).map((x) => x.nomor)).toEqual([4, 3, 2, 1]);
    });
    it('picks the highest approved decision that has started, never a waiting or withdrawn one', () => {
        expect(penetapanBerlaku(p, '2026-12-09')?.nomor).toBe(2);
        expect(penetapanBerlaku(p, '2026-10-15')?.nomor).toBe(1);
        expect(penetapanBerlaku(p, '2026-09-01')).toBeNull();
    });
    it('knows when a proposal is already waiting', () => {
        expect(adaMenunggu(p)).toBe(true);
        expect(adaMenunggu(REGISTRI[0])).toBe(false);
    });
});

describe('lembar hitung: workbook alat', () => {
    const wb = (id: number, profil: string | null, status: string) => ({ id, nama: `wb${id}`, kode_profil: profil, status }) as unknown as IWorkbookRingkas;
    it('prefers the live workbook of the profile, falls back to any, and is null with none', () => {
        const daftar = [wb(1, 'tids', 'riwayat'), wb(2, 'tids', 'aktif'), wb(3, 'ph_meter', 'aktif')];
        expect(workbookAlat(daftar, 'tids')?.id).toBe(2);
        expect(workbookAlat([wb(1, 'tids', 'riwayat')], 'tids')?.id).toBe(1);
        expect(workbookAlat(daftar, 'oven')).toBeNull();
    });
});

describe('lembar hitung: formulir pengajuan', () => {
    const p = REGISTRI[0];
    it('accepts a listed option and a Y-m-d date, and trims the note', () => {
        expect(periksaFormAjuan(p, { nilai: 'b', berlaku_mulai: '2026-12-20', catatan: '  ikut master ' })).toEqual({ ok: true, isi: { nilai: 'b', berlaku_mulai: '2026-12-20', catatan: 'ikut master' } });
        expect(periksaFormAjuan(p, { nilai: 'b', berlaku_mulai: '2026-12-20', catatan: '' })).toMatchObject({ ok: true, isi: { catatan: null } });
    });
    it('refuses an option that is not listed, a bad date and a note over 2000 characters', () => {
        expect(periksaFormAjuan(p, { nilai: 'z', berlaku_mulai: '2026-12-20' })).toMatchObject({ ok: false, galat: { nilai: expect.any(String) } });
        expect(periksaFormAjuan(p, { nilai: 'a', berlaku_mulai: '20/12/2026' })).toMatchObject({ ok: false, galat: { berlaku_mulai: expect.any(String) } });
        expect(periksaFormAjuan(p, { nilai: 'a', berlaku_mulai: '2026-13-45' })).toMatchObject({ ok: false });
        expect(periksaFormAjuan(p, { nilai: 'a', berlaku_mulai: '2026-12-20', catatan: 'x'.repeat(2001) })).toMatchObject({ ok: false, galat: { catatan: expect.any(String) } });
    });
    it('defaults the start date to tomorrow in UTC so it never counts as back-dated', () => {
        expect(tanggalBesok(new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
    });
});
