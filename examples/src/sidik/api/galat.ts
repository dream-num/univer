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
 * API errors. The server message is kept as is (422 and others); the client never rewrites the
 * reason the server gave. Adapted from the retired studio-web client.
 */

export type ApiErrorKind =
    /** The server answered with an error status (4xx/5xx). */
    | 'http'
    /** fetch failed before any answer (server down, CORS, offline). */
    | 'jaringan'
    /** A success answer whose shape does not match the contract. */
    | 'kontrak';

/** Machine code the server sends with HTTP 426 when this Studio build is too old. */
export const KODE_KLIEN_KEDALUWARSA = 'klien_kedaluwarsa';

export class ApiError extends Error {
    readonly status: number;
    readonly kind: ApiErrorKind;
    /** Machine code from the server when present (for example `bukan_akun_studio`); branch on this, not on `message`. */
    readonly kode: string | null;
    /** Laravel style per-field errors: `{ field: [message, ...] }`. */
    readonly errors: Record<string, string[]>;
    /** Minimum Studio version the server asks for (only on 426). */
    readonly versiMinimum: string | null;
    /** Seconds from the `Retry-After` header (429), when the browser lets the page read it. */
    readonly retryAfterDetik: number | null;

    constructor(init: {
        status: number;
        kind: ApiErrorKind;
        message: string;
        kode?: string | null;
        errors?: Record<string, string[]>;
        versiMinimum?: string | null;
        retryAfterDetik?: number | null;
    }) {
        super(init.message);
        this.name = 'ApiError';
        this.status = init.status;
        this.kind = init.kind;
        this.kode = init.kode ?? null;
        this.errors = init.errors ?? {};
        this.versiMinimum = init.versiMinimum ?? null;
        this.retryAfterDetik = init.retryAfterDetik ?? null;
    }

    /** True for 426 `klien_kedaluwarsa`: the user must update Studio, retrying does not help. */
    get klienKedaluwarsa(): boolean {
        return this.status === 426 && this.kode === KODE_KLIEN_KEDALUWARSA;
    }

    /** Every per-field message as a flat `[field, message]` list, in server order. */
    fieldMessages(): Array<[string, string]> {
        const out: Array<[string, string]> = [];
        for (const [field, messages] of Object.entries(this.errors)) {
            for (const message of messages) {
                out.push([field, message]);
            }
        }
        return out;
    }
}

export function isApiError(error: unknown): error is ApiError {
    return error instanceof ApiError;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeErrors(raw: unknown): Record<string, string[]> {
    if (!isRecord(raw)) {
        return {};
    }
    const out: Record<string, string[]> = {};
    for (const [field, value] of Object.entries(raw)) {
        if (Array.isArray(value)) {
            out[field] = value.filter((item): item is string => typeof item === 'string');
        } else if (typeof value === 'string') {
            out[field] = [value];
        }
    }
    return out;
}

/** Seconds out of a `Retry-After` header value; HTTP dates and junk give null. */
export function bacaRetryAfter(nilai: string | null | undefined): number | null {
    if (nilai === null || nilai === undefined || !/^\d{1,6}$/.test(nilai.trim())) {
        return null;
    }
    return Number(nilai.trim());
}

/**
 * Build an ApiError from an error answer. `body` is the parsed JSON, or undefined when it was not JSON.
 * `retryAfter` is the raw `Retry-After` header, when there is one.
 */
export function apiErrorFromResponse(status: number, body: unknown, retryAfter?: string | null): ApiError {
    const retryAfterDetik = bacaRetryAfter(retryAfter);
    if (isRecord(body)) {
        const message = typeof body.message === 'string' && body.message.trim() !== ''
            ? body.message
            : `Galat ${status} dari server.`;
        return new ApiError({
            status,
            kind: 'http',
            message,
            kode: typeof body.kode === 'string' ? body.kode : null,
            errors: normalizeErrors(body.errors),
            versiMinimum: typeof body.versi_minimum === 'string' ? body.versi_minimum : null,
            retryAfterDetik,
        });
    }
    return new ApiError({
        status,
        kind: 'http',
        message: `Galat ${status} dari server (jawaban bukan JSON).`,
        retryAfterDetik,
    });
}
