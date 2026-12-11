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

import type { ImporBerhasil } from '@sidik/xlsx-import';
import { describe, expect, it } from 'vitest';
import type { IPenggunaStudio, IWorkbookRingkas } from '../sidik/api/tipe';
import { muatMaster, muatMasterLengkap } from '../sidik/master-loader';
import { barisJumlah, barisSumber } from '../sidik/ui/beranda';
import { teksTidakCocok } from '../sidik/ui/daftar-workbook';
import { identitasPengguna, teksSesiBerakhir } from '../sidik/ui/dialog-sesi';
import { barisVersiKlien } from '../sidik/ui/layar-polos';
import { formatUkuran, jelaskanHitungan } from '../sidik/ui/panggung';
import { judulRiwayat, subRiwayat } from '../sidik/ui/riwayat';
import { mockClient } from './sidik-mock';

function pengguna(ubah: Partial<IPenggunaStudio> = {}): IPenggunaStudio {
    return { id: 1, nama: 'Akun Uji', email: 'uji@lab.invalid', idPegawai: null, ...ubah };
}

function workbook(ubah: Partial<IWorkbookRingkas> = {}): IWorkbookRingkas {
    return {
        id: 9001,
        nama: 'Fixture_PoC_Viewer',
        kode_profil: null,
        keluarga: null,
        sumber: 'xlsm',
        sha256: '0'.repeat(64),
        ukuran: 48210,
        jumlah_lembar: 3,
        berkas_asli_tersimpan: true,
        berkas_asli_terenkripsi: false,
        ada_versi_xlsm: false,
        versi_xlsm_id: null,
        kunci_jenis: 'fixture:poc',
        aktif: true,
        utama: true,
        grup: 'fixture',
        status: 'aktif',
        versi: 1,
        digantikan_oleh_id: null,
        jumlah_riwayat: 1,
        diimpor_pada: '2026-11-20T12:00:00+00:00',
        ...ubah,
    };
}

function hasilImpor(rumus: number, rumusTanpaCache: number, modeHitung: ImporBerhasil['modeHitung']): ImporBerhasil {
    return { ringkasan: { rumus, rumusTanpaCache }, modeHitung } as unknown as ImporBerhasil;
}

describe('beranda text', () => {
    it('writes the count line with kinds and other versions', () => {
        expect(barisJumlah(12, 3)).toBe('12 jenis alat · 3 versi lain');
        expect(barisJumlah(0, 0)).toBe('0 jenis alat · 0 versi lain');
    });

    it('counts CSV and .xlsm sources, and zero for a missing source', () => {
        expect(barisSumber([{ sumber: 'csv', jumlah: 9 }, { sumber: 'xlsm', jumlah: 3 }])).toBe('9 dari CSV · 3 dari .xlsm');
        expect(barisSumber([{ sumber: 'xlsm', jumlah: 2 }])).toBe('0 dari CSV · 2 dari .xlsm');
        expect(barisSumber([])).toBe('0 dari CSV · 0 dari .xlsm');
    });
});

describe('list text', () => {
    it('names the search text in the empty answer', () => {
        expect(teksTidakCocok('suhu')).toBe('Tidak ada workbook untuk “suhu”.');
    });
});

describe('history text', () => {
    it('writes the title with the master name', () => {
        expect(judulRiwayat('Thermohygro')).toBe('Riwayat — Thermohygro');
    });

    it('shows the import date for the active master', () => {
        expect(subRiwayat(workbook())).toBe('Diimpor 20 Nov 2026');
    });

    it('adds the replacing version for a history row', () => {
        const lama = workbook({ status: 'riwayat', aktif: false, digantikan_oleh_id: 12 });
        expect(subRiwayat(lama)).toBe('Diimpor 20 Nov 2026 · digantikan #12');
    });

    it('leaves out the date when the server sent none or sent text that is no date', () => {
        expect(subRiwayat(workbook({ diimpor_pada: null }))).toBe('');
        expect(subRiwayat(workbook({ diimpor_pada: 'bukan tanggal' }))).toBe('');
        const lama = workbook({ diimpor_pada: null, status: 'riwayat', aktif: false, digantikan_oleh_id: 7 });
        expect(subRiwayat(lama)).toBe('digantikan #7');
    });
});

describe('summary text on the stage', () => {
    it('formats the file size in B, KB and MB', () => {
        expect(formatUkuran(512)).toBe('512 B');
        expect(formatUkuran(2048)).toBe('2 KB');
        expect(formatUkuran(1024 * 1024 * 3 + 1024 * 512)).toBe('3,5 MB');
    });

    it('says there are no formulas when the file has none', () => {
        expect(jelaskanHitungan(hasilImpor(0, 0, 'NO_CALCULATION'), true)).toBe('Tidak ada rumus di berkas ini.');
        expect(jelaskanHitungan(hasilImpor(0, 0, 'NO_CALCULATION'), false)).toBe('Tidak ada rumus di berkas ini.');
    });

    it('says the server calculates a master that came from the server', () => {
        expect(jelaskanHitungan(hasilImpor(40, 0, 'NO_CALCULATION'), true)).toContain('dihitung oleh server');
        const tanpaCache = jelaskanHitungan(hasilImpor(40, 5, 'NO_CALCULATION'), true);
        expect(tanpaCache).toContain('5 rumus belum punya hasil tersimpan di server');
        expect(tanpaCache).toContain('tidak menghitung ulang');
    });

    it('separates a local file with cached formulas from one without', () => {
        expect(jelaskanHitungan(hasilImpor(10, 0, 'NO_CALCULATION'), false)).toContain('Semua rumus punya hasil tersimpan');
        expect(jelaskanHitungan(hasilImpor(10, 4, 'WHEN_EMPTY'), false)).toContain('4 rumus belum punya hasil tersimpan');
    });
});

describe('session dialog text', () => {
    it('uses the employee ID when the account has one, otherwise the email', () => {
        expect(identitasPengguna(pengguna({ idPegawai: 'P-017' }))).toBe('P-017');
        expect(identitasPengguna(pengguna())).toBe('uji@lab.invalid');
        expect(identitasPengguna(pengguna({ idPegawai: '', email: null }))).toBe('');
    });

    it('names the account in the sentence', () => {
        const teks = teksSesiBerakhir(pengguna({ idPegawai: 'P-017' }));
        expect(teks).toContain('melanjutkan sebagai Akun Uji (P-017).');
        expect(teks).toContain('Layar dan isian Anda tetap di tempatnya.');
    });

    it('leaves out the brackets when the account has no identity', () => {
        const teks = teksSesiBerakhir(pengguna({ idPegawai: null, email: null }));
        expect(teks).toContain('melanjutkan sebagai Akun Uji.');
        expect(teks).not.toContain('(');
    });
});

describe('outdated client text', () => {
    it('shows the host only, never an address', () => {
        expect(barisVersiKlien('0.1.0', 'sidik-calibration-api.onrender.com')).toBe(
            'Studio 0.1.0 · server sidik-calibration-api.onrender.com'
        );
        expect(barisVersiKlien('0.1.0', '')).toBe('Studio 0.1.0');
    });
});

describe('muatMasterLengkap', () => {
    it('hands back the detail beside the loaded master', async () => {
        const { client } = mockClient();
        const { hasil, detail } = await muatMasterLengkap(client, 9001);
        expect(detail.id).toBe(9001);
        expect(detail.status).toBe('aktif');
        expect(detail.lembar).toHaveLength(3);
        expect(hasil.nama).toBe('Fixture_PoC_Viewer');
        expect(hasil.status).toBe('ok');
    });

    it('gives the same master as muatMaster', async () => {
        const satu = await muatMaster(mockClient().client, 9001);
        const dua = (await muatMasterLengkap(mockClient().client, 9001)).hasil;
        expect(dua.nama).toBe(satu.nama);
        expect(dua.status).toBe(satu.status);
    });
});
