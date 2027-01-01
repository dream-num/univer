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

/** Sent as `X-Versi-Klien`. The server rejects with 426 when this is below its minimum. Raise it with the contract. */
export const VERSI_KLIEN = '0.1.0';

/**
 * Production API address, used when `VITE_SIDIK_API` is not set. A public address is not a secret.
 * Local development points `VITE_SIDIK_API` at its own server (for example `http://localhost:8000`).
 */
export const ALAMAT_API_BAWAAN = 'https://sidik-calibration-api.onrender.com';

/** Base URL of the Sidik API (no trailing `/api`). Not a secret; a token must never be put in a `VITE_*` variable. */
export function alamatApi(): string {
    const fromEnv: unknown = import.meta.env.VITE_SIDIK_API;
    return typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv : ALAMAT_API_BAWAAN;
}
