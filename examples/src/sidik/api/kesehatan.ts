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

import { normalizeBaseUrl } from './client';

/**
 * What the status bar needs from the public `GET /api/health` route. The route needs no sign in, so no
 * token and no Studio headers are sent: a Studio that is too old can still see that the server is up.
 */
export interface IKesehatanServer {
    /** `ok`, or `degraded` when the database or the storage has a problem. */
    status: string;
    /** `deploy.lingkungan`, for example `production` or `staging`. */
    lingkungan: string | null;
    /** `deploy.versi`: the version of the API that is running. */
    versi: string | null;
    /** `realtime.nyala`. Null when the answer has no realtime block. */
    realtimeNyala: boolean | null;
}

function isRec(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseKesehatan(raw: unknown): IKesehatanServer {
    if (!isRec(raw) || typeof raw.status !== 'string') {
        throw new Error('Jawaban health tidak punya status.');
    }
    const deploy = isRec(raw.deploy) ? raw.deploy : {};
    const realtime = isRec(raw.realtime) ? raw.realtime : {};
    return {
        status: raw.status,
        lingkungan: typeof deploy.lingkungan === 'string' ? deploy.lingkungan : null,
        versi: typeof deploy.versi === 'string' && deploy.versi !== '' ? deploy.versi : null,
        realtimeNyala: typeof realtime.nyala === 'boolean' ? realtime.nyala : null,
    };
}

/**
 * Reads the health of the server. A 503 with a JSON body is a real answer (`degraded`), so the status is
 * not checked. Throws when the server cannot be reached or does not answer with the expected JSON.
 */
export async function bacaKesehatan(baseUrl: string, fetchImpl: typeof fetch = fetch): Promise<IKesehatanServer> {
    const res = await fetchImpl(`${normalizeBaseUrl(baseUrl)}/api/health`, { headers: { Accept: 'application/json' } });
    return parseKesehatan(await res.json());
}

/** A version that is a commit hash is cut to 7 characters; a readable version stays as it is. */
export function ringkasVersiApi(versi: string | null): string | null {
    if (versi === null) {
        return null;
    }
    return /^[0-9a-f]{12,}$/i.test(versi) ? versi.slice(0, 7) : versi;
}

/** A block of the health answer that reports on or off. Null when the answer has no such block. */
function bacaBool(blok: Record<string, unknown>, kunci: string): boolean | null {
    return typeof blok[kunci] === 'boolean' ? blok[kunci] : null;
}

function bacaTeks(blok: Record<string, unknown>, kunci: string): string | null {
    const nilai = blok[kunci];
    return typeof nilai === 'string' && nilai !== '' ? nilai : null;
}

function bacaAngka(blok: Record<string, unknown>, kunci: string): number | null {
    return typeof blok[kunci] === 'number' && Number.isFinite(blok[kunci]) ? blok[kunci] : null;
}

/** The full read of `GET /api/health` for the Pengaturan screen. Every field is optional: an older server omits blocks. */
export interface IKesehatanLengkap extends IKesehatanServer {
    namaApp: string | null;
    waktuServer: string | null;
    phpVersi: string | null;
    db: string | null;
    penyimpanan: string | null;
    antreanMenunggu: number | null;
    antreanGagal: number | null;
    sertifikatTertunda: number | null;
    /** Reasons the server gives when the status is `degraded`. */
    alasan: string[];
    pushSiap: boolean | null;
    surelSiap: boolean | null;
    pelangganNyala: boolean | null;
    pelangganPemeliharaan: boolean | null;
    sumberAcuan: string | null;
    /** `acuan_dry_run.ada`; null when the block is missing. */
    acuanDryRunAda: boolean | null;
    acuanDryRunKode: string | null;
    pindaiHariIni: number | null;
    pindaiTerakhir: string | null;
}

export function parseKesehatanLengkap(raw: unknown): IKesehatanLengkap {
    const dasar = parseKesehatan(raw);
    const akar = raw as Record<string, unknown>;
    const blok = (kunci: string): Record<string, unknown> => (isRec(akar[kunci]) ? (akar[kunci]) : {});
    const sehat = blok('kesehatan');
    const antrean = isRec(sehat.antrean) ? sehat.antrean : {};
    const pindai = blok('pindai');
    const hariIni = isRec(pindai.hari_ini) ? pindai.hari_ini : {};
    const dryRun = blok('acuan_dry_run');
    return {
        ...dasar,
        namaApp: bacaTeks(akar, 'app'),
        waktuServer: bacaTeks(akar, 'time'),
        phpVersi: bacaTeks(akar, 'php_versi'),
        db: bacaTeks(sehat, 'db'),
        penyimpanan: bacaTeks(sehat, 'penyimpanan'),
        antreanMenunggu: bacaAngka(antrean, 'menunggu'),
        antreanGagal: bacaAngka(antrean, 'gagal'),
        sertifikatTertunda: bacaAngka(sehat, 'sertifikat_tertunda'),
        alasan: Array.isArray(sehat.alasan) ? sehat.alasan.filter((a): a is string => typeof a === 'string') : [],
        pushSiap: bacaBool(blok('push'), 'siap'),
        surelSiap: bacaBool(blok('surel'), 'siap'),
        pelangganNyala: bacaBool(blok('pelanggan'), 'fitur'),
        pelangganPemeliharaan: bacaBool(blok('pelanggan'), 'maintenance'),
        sumberAcuan: bacaTeks(blok('data_acuan'), 'sumber'),
        acuanDryRunAda: bacaBool(dryRun, 'ada'),
        acuanDryRunKode: bacaTeks(dryRun, 'kode'),
        pindaiHariIni: bacaAngka(hariIni, 'total'),
        pindaiTerakhir: bacaTeks(pindai, 'terakhir_pada'),
    };
}

/** Same call as `bacaKesehatan`, with every block the Pengaturan screen shows. */
export async function bacaKesehatanLengkap(baseUrl: string, fetchImpl: typeof fetch = fetch): Promise<IKesehatanLengkap> {
    const res = await fetchImpl(`${normalizeBaseUrl(baseUrl)}/api/health`, { headers: { Accept: 'application/json' } });
    return parseKesehatanLengkap(await res.json());
}
