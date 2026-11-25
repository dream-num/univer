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

import type { IStudioClient } from './api/client';
import type { ITokenStore } from './api/sesi';
import type { IPenggunaStudio, IWorkbookRingkas } from './api/tipe';
import { createStudioClient, PESAN_PERBARUI_STUDIO } from './api/client';
import { isApiError } from './api/galat';

/**
 * State of the "Server Sidik" panel. DOM free on purpose: the panel only renders this state, and
 * the tests drive it with a mock fetch. Signing in is optional; the local import never waits for it.
 */
export type ServerState =
    | { kind: 'memeriksa' }
    | { kind: 'keluar'; sibuk: boolean; galat?: string }
    | {
        kind: 'masuk';
        pengguna: IPenggunaStudio;
        daftar: IWorkbookRingkas[];
        cari: string;
        /** The list is being (re)loaded. */
        memuat: boolean;
        /** Id of the master being opened. */
        membukaId?: number;
        galat?: string;
    };

export interface IServerControllerOptions {
    baseUrl: string;
    tokenStore: ITokenStore;
    /** Injected in tests; the global fetch by default. */
    fetchImpl?: typeof fetch;
    versiKlien?: string;
    /** Opens one master in the sheet. When absent the list is read-only. */
    onBukaMaster?: (id: number, client: IStudioClient) => Promise<void>;
}

export interface IServerController {
    readonly client: IStudioClient;
    /** True when the list can open a master. */
    readonly bisaMembuka: boolean;
    getState: () => ServerState;
    /** Calls the listener now and on every change. Returns the unsubscribe function. */
    subscribe: (listener: (state: ServerState) => void) => () => void;
    /** Restores a session from the stored token, if there is one. */
    start: () => Promise<void>;
    login: (identifier: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    muatUlang: (cari?: string) => Promise<void>;
    buka: (id: number) => Promise<void>;
}

export const PESAN_SESI_BERAKHIR = 'Sesi berakhir. Masuk lagi untuk melanjutkan.';

/** Text for the user. The server's own message is kept; only 426 gets the fixed "update Studio" text. */
export function pesanGalat(error: unknown): string {
    if (isApiError(error)) {
        if (error.klienKedaluwarsa) {
            return PESAN_PERBARUI_STUDIO;
        }
        const perKolom = error.fieldMessages().map(([, pesan]) => pesan);
        return perKolom.length > 0 ? perKolom.join(' ') : error.message;
    }
    return error instanceof Error ? error.message : String(error);
}

export function createServerController(opts: IServerControllerOptions): IServerController {
    let state: ServerState = { kind: 'keluar', sibuk: false };
    const listeners = new Set<(next: ServerState) => void>();
    // Only the newest list request may change the state; an older answer is dropped.
    let generasi = 0;

    function set(next: ServerState): void {
        state = next;
        for (const listener of listeners) {
            listener(state);
        }
    }

    const client = createStudioClient({
        baseUrl: opts.baseUrl,
        tokenStore: opts.tokenStore,
        fetchImpl: opts.fetchImpl,
        versiKlien: opts.versiKlien,
        onUnauthorized: () => {
            generasi += 1;
            set({ kind: 'keluar', sibuk: false, galat: PESAN_SESI_BERAKHIR });
        },
    });

    async function muatDaftarUntuk(pengguna: IPenggunaStudio, cari: string): Promise<void> {
        generasi += 1;
        const saya = generasi;
        set({ kind: 'masuk', pengguna, daftar: state.kind === 'masuk' ? state.daftar : [], cari, memuat: true });
        try {
            const daftar = await client.daftarWorkbook({ cari });
            if (saya === generasi) {
                set({ kind: 'masuk', pengguna, daftar, cari, memuat: false });
            }
        } catch (error) {
            // A 401 already moved the state to "keluar" through onUnauthorized.
            if (saya === generasi && state.kind === 'masuk') {
                set({ ...state, memuat: false, galat: pesanGalat(error) });
            }
        }
    }

    return {
        client,
        bisaMembuka: opts.onBukaMaster !== undefined,
        getState: () => state,

        subscribe(listener) {
            listeners.add(listener);
            listener(state);
            return () => void listeners.delete(listener);
        },

        async start() {
            if (opts.tokenStore.get() === null) {
                set({ kind: 'keluar', sibuk: false });
                return;
            }
            set({ kind: 'memeriksa' });
            try {
                const sesi = await client.me();
                await muatDaftarUntuk(sesi.user, '');
            } catch (error) {
                if (state.kind === 'memeriksa') {
                    // A network or server failure (a 401 was handled by onUnauthorized above).
                    set({ kind: 'keluar', sibuk: false, galat: pesanGalat(error) });
                }
            }
        },

        async login(identifier, password) {
            if (identifier.trim() === '' || password === '') {
                set({ kind: 'keluar', sibuk: false, galat: 'Isi email atau ID pegawai dan kata sandi.' });
                return;
            }
            set({ kind: 'keluar', sibuk: true });
            try {
                const hasil = await client.login(identifier.trim(), password);
                opts.tokenStore.set(hasil.token);
                await muatDaftarUntuk(hasil.user, '');
            } catch (error) {
                opts.tokenStore.clear();
                set({ kind: 'keluar', sibuk: false, galat: pesanGalat(error) });
            }
        },

        async logout() {
            generasi += 1;
            try {
                await client.logout();
            } catch {
                // The token is dropped below either way; a failed server logout must not trap the user.
            }
            opts.tokenStore.clear();
            set({ kind: 'keluar', sibuk: false });
        },

        async muatUlang(cari) {
            if (state.kind !== 'masuk') {
                return;
            }
            await muatDaftarUntuk(state.pengguna, cari ?? state.cari);
        },

        async buka(id) {
            if (state.kind !== 'masuk' || opts.onBukaMaster === undefined || state.membukaId !== undefined) {
                return;
            }
            set({ ...state, membukaId: id, galat: undefined });
            try {
                await opts.onBukaMaster(id, client);
                if (state.kind === 'masuk') {
                    set({ ...state, membukaId: undefined });
                }
            } catch (error) {
                if (state.kind === 'masuk') {
                    set({ ...state, membukaId: undefined, galat: pesanGalat(error) });
                }
            }
        },
    };
}
