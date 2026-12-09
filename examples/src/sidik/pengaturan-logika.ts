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

/** Pure rows of the Pengaturan screen. No DOM, so the tests run in node. */

import type { IKesehatanLengkap } from './api/kesehatan';
import type { NadaBadge } from './dom';
import { ringkasVersiApi } from './api/kesehatan';

export interface IBarisPengaturan {
    label: string;
    nilai: string;
    nada: NadaBadge;
}

function nyalaMati(nilai: boolean | null, nyala = 'Nyala', mati = 'Mati'): Pick<IBarisPengaturan, 'nilai' | 'nada'> {
    if (nilai === null) {
        return { nilai: 'Tidak dilaporkan', nada: 'redup' };
    }
    return nilai ? { nilai: nyala, nada: 'lulus' } : { nilai: mati, nada: 'redup' };
}

function angka(nilai: number | null): string {
    return nilai === null ? 'Tidak dilaporkan' : String(nilai);
}

export const TEKS_SERVER_TAK_TERJANGKAU = 'Server tidak bisa dijangkau.';

/** Rows about the server itself: status, environment, version, storage and database. */
export function barisServer(h: IKesehatanLengkap): IBarisPengaturan[] {
    const baik = h.status === 'ok';
    const baris: IBarisPengaturan[] = [
        { label: 'Status', nilai: baik ? 'Sehat' : 'Terganggu (degraded)', nada: baik ? 'lulus' : 'awas' },
        { label: 'Lingkungan', nilai: h.lingkungan ?? 'Tidak dilaporkan', nada: 'netral' },
        { label: 'Versi API', nilai: ringkasVersiApi(h.versi) ?? 'Tidak dilaporkan', nada: 'netral' },
        { label: 'Versi PHP', nilai: h.phpVersi ?? 'Tidak dilaporkan', nada: 'netral' },
    ];
    if (h.db !== null) {
        baris.push({ label: 'Database', nilai: h.db === 'ok' ? 'Baik' : h.db, nada: h.db === 'ok' ? 'lulus' : 'awas' });
    }
    if (h.penyimpanan !== null) {
        baris.push({ label: 'Penyimpanan', nilai: h.penyimpanan === 'ok' ? 'Baik' : h.penyimpanan, nada: h.penyimpanan === 'ok' ? 'lulus' : 'awas' });
    }
    baris.push(
        { label: 'Antrean menunggu', nilai: angka(h.antreanMenunggu), nada: 'netral' },
        { label: 'Antrean gagal', nilai: angka(h.antreanGagal), nada: h.antreanGagal !== null && h.antreanGagal > 0 ? 'awas' : 'netral' },
        { label: 'Sertifikat tertunda', nilai: angka(h.sertifikatTertunda), nada: h.sertifikatTertunda !== null && h.sertifikatTertunda > 0 ? 'awas' : 'netral' }
    );
    return baris;
}

/** Rows about the optional services the server reports. */
export function barisLayanan(h: IKesehatanLengkap): IBarisPengaturan[] {
    const baris: IBarisPengaturan[] = [
        { label: 'Realtime', ...nyalaMati(h.realtimeNyala) },
        { label: 'Notifikasi push', ...nyalaMati(h.pushSiap, 'Siap', 'Belum siap') },
        { label: 'Surel', ...nyalaMati(h.surelSiap, 'Siap', 'Belum siap') },
        { label: 'Modul pelanggan', ...nyalaMati(h.pelangganNyala) },
    ];
    if (h.pelangganPemeliharaan === true) {
        baris.push({ label: 'Pemeliharaan pelanggan', nilai: 'Aktif', nada: 'awas' });
    }
    baris.push(
        { label: 'Sumber data acuan', nilai: h.sumberAcuan ?? 'Tidak dilaporkan', nada: 'netral' },
        {
            label: 'Cek dry-run acuan',
            nilai: h.acuanDryRunAda === null ? 'Tidak dilaporkan' : h.acuanDryRunAda ? `Ada${h.acuanDryRunKode === null ? '' : ` (${h.acuanDryRunKode})`}` : 'Belum ada hasil',
            nada: 'netral',
        },
        { label: 'Pindai lembar hari ini', nilai: angka(h.pindaiHariIni), nada: 'netral' }
    );
    return baris;
}

/** Notes for what the API does not offer to the Studio token yet. Shown honestly instead of a dead button. */
export const CATATAN_BELUM_ADA_API: readonly string[] = [
    'Ganti sandi sendiri: rute /me/ganti-sandi hanya untuk aplikasi lab. Studio belum punya rute sendiri.',
    'Profil dan setelan organisasi: belum ada rute baca atau ubah untuk token Studio.',
];
