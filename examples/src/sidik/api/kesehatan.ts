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
