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

/**
 * Counts for Beranda: what waits for a decision and how much data the lab has. Pure rules and one reader of the
 * API; no DOM. Every count is `null` when its call fails, so one broken list never hides the others.
 */

import type { IStudioClient } from './api/client';
import type { KunciBagian } from './bagian';
import { bacaTotalLencana } from './akun-logika';
import { isApiError } from './api/galat';
import { jumlahMenunggu } from './penetapan-logika';

export interface IRingkasanBeranda {
    akunMenunggu: number | null;
    pengajuanAkun: number | null;
    penetapanMenunggu: number | null;
    pengguna: number | null;
    pelanggan: number | null;
    alat: number | null;
    kemampuan: number | null;
}

export type KlienBeranda = Pick<IStudioClient, 'pengguna' | 'akunMenunggu' | 'pengajuanAkun' | 'parameterMetode' | 'pelanggan' | 'alat' | 'kemampuan'>;

/** Reads every count in parallel. A failure gives `null` for that count and hands the error to `tangani` (an ended session needs it). */
export async function bacaRingkasanBeranda(client: KlienBeranda, tangani?: (error: unknown) => boolean): Promise<IRingkasanBeranda> {
    const [akunMenunggu, pengajuanAkun, penetapanMenunggu, pengguna, pelanggan, alat, kemampuan] = await Promise.all([
        bacaTotalLencana(() => client.akunMenunggu({ per_page: 1 }), tangani),
        bacaTotalLencana(() => client.pengajuanAkun({ status: 'menunggu', per_page: 1 }), tangani),
        client.parameterMetode().then(jumlahMenunggu, (error: unknown) => {
            tangani?.(error);
            return null;
        }),
        bacaTotalLencana(() => client.pengguna({ per_page: 1 }), tangani),
        bacaTotalLencana(() => client.pelanggan({ per_page: 1 }), tangani),
        bacaTotalLencana(() => client.alat({ per_page: 1 }), tangani),
        bacaTotalLencana(() => client.kemampuan({ per_page: 1 }), tangani),
    ]);
    return { akunMenunggu, pengajuanAkun, penetapanMenunggu, pengguna, pelanggan, alat, kemampuan };
}

export interface IBarisBeranda {
    kunci: keyof IRingkasanBeranda;
    label: string;
    jumlah: number | null;
    /** Section the row opens. */
    bagian: KunciBagian;
    /** True when the row asks for a decision and the count is above zero. */
    perlu: boolean;
}

/** Text next to a count: the number, "Tidak ada" for zero, "Gagal dimuat" for a count that is unknown. */
export function teksJumlah(jumlah: number | null): string {
    if (jumlah === null) {
        return 'Gagal dimuat';
    }
    return jumlah === 0 ? 'Tidak ada' : String(jumlah);
}

/** The three queues that wait for a person, in the order the owner clears them. */
export function barisPerhatian(r: IRingkasanBeranda): IBarisBeranda[] {
    const baris = (kunci: IBarisBeranda['kunci'], label: string, bagian: KunciBagian): IBarisBeranda => ({
        kunci,
        label,
        jumlah: r[kunci],
        bagian,
        perlu: (r[kunci] ?? 0) > 0,
    });
    return [
        baris('akunMenunggu', 'Akun menunggu persetujuan', 'akunMenunggu'),
        baris('pengajuanAkun', 'Pengajuan akun pelanggan menunggu', 'pengajuanAkun'),
        baris('penetapanMenunggu', 'Penetapan metode menunggu keputusan TM', 'kelolaData'),
    ];
}

/** How much data the lab holds, one row per management screen. */
export function barisData(r: IRingkasanBeranda): IBarisBeranda[] {
    const baris = (kunci: IBarisBeranda['kunci'], label: string, bagian: KunciBagian): IBarisBeranda => ({ kunci, label, jumlah: r[kunci], bagian, perlu: false });
    return [
        baris('pengguna', 'Pengguna', 'kelolaPengguna'),
        baris('pelanggan', 'Pelanggan', 'kelolaPelanggan'),
        baris('alat', 'Alat', 'kelolaAlat'),
        baris('kemampuan', 'Kemampuan (CMC)', 'kelolaKemampuan'),
    ];
}

export interface IRingkasanSertifikat {
    /** Sessions approved (certificate done). */
    selesai: number | null;
    /** Sessions waiting for approval. */
    menunggu: number | null;
}

export type KlienSertifikatBeranda = Pick<IStudioClient, 'sesi'>;

/** Reads the two totals of the dashboard chart. A failed call gives `null` for that count only. */
export async function bacaSertifikatBeranda(client: KlienSertifikatBeranda, tangani?: (error: unknown) => boolean): Promise<IRingkasanSertifikat> {
    const [selesai, menunggu] = await Promise.all([
        bacaTotalLencana(() => client.sesi({ status: 'disetujui', per_page: 1 }), tangani),
        bacaTotalLencana(() => client.sesi({ status: 'menunggu_approval', per_page: 1 }), tangani),
    ]);
    return { selesai, menunggu };
}

/** Share of each part of the bar, in percent (0 to 100). Both zero or unknown: no bar. */
export function bagiBatang(r: IRingkasanSertifikat): { selesai: number; menunggu: number } | null {
    const a = r.selesai ?? 0;
    const b = r.menunggu ?? 0;
    if (a + b === 0) {
        return null;
    }
    const selesai = Math.round((a / (a + b)) * 100);
    return { selesai, menunggu: 100 - selesai };
}

export type KlienRingkasan = KlienBeranda & KlienSertifikatBeranda & Pick<IStudioClient, 'ringkasan'>;

/**
 * The whole dashboard in one call (`GET /studio/ringkasan`). An older server answers 404: then the old parallel
 * reads run instead. Any other failure gives `null` for every count and goes to `tangani` (an ended session needs it).
 */
export async function bacaBeranda(client: KlienRingkasan, tangani?: (error: unknown) => boolean): Promise<{ ringkasan: IRingkasanBeranda; sertifikat: IRingkasanSertifikat }> {
    try {
        const r = await client.ringkasan();
        return {
            ringkasan: {
                akunMenunggu: r.akunMenunggu,
                pengajuanAkun: r.pengajuanAkun,
                penetapanMenunggu: r.penetapanMenunggu,
                pengguna: r.pengguna,
                pelanggan: r.pelanggan,
                alat: r.alat,
                kemampuan: r.kemampuan,
            },
            sertifikat: { selesai: r.sesiDisetujui, menunggu: r.sesiMenungguApproval },
        };
    } catch (error) {
        if (isApiError(error) && error.status === 404) {
            const [ringkasan, sertifikat] = await Promise.all([bacaRingkasanBeranda(client, tangani), bacaSertifikatBeranda(client, tangani)]);
            return { ringkasan, sertifikat };
        }
        tangani?.(error);
        return {
            ringkasan: { akunMenunggu: null, pengajuanAkun: null, penetapanMenunggu: null, pengguna: null, pelanggan: null, alat: null, kemampuan: null },
            sertifikat: { selesai: null, menunggu: null },
        };
    }
}
