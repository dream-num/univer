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
import type { IIzinStudio, IPenggunaStudio, ISesiStudio, IWorkbookRingkas } from './api/tipe';
import { createStudioClient, PESAN_PERBARUI_STUDIO } from './api/client';
import { isApiError } from './api/galat';

/**
 * State of the Studio session. DOM free on purpose: the shell only renders this state, and the tests
 * drive it with a mock fetch. Nothing in Studio opens before the account has signed in.
 */
export type ServerState =
    | { kind: 'memeriksa' }
    | { kind: 'keluar'; sibuk: boolean; galat?: string }
    /** The server refused this client with 426: Studio itself must be updated. */
    | { kind: 'kedaluwarsa' }
    | {
        kind: 'masuk';
        pengguna: IPenggunaStudio;
        /** Role and permissions from the server. They only decide what the shell shows. */
        izin: IIzinStudio;
        daftar: IWorkbookRingkas[];
        cari: string;
        /** The list is being (re)loaded. */
        memuat: boolean;
        /** Id of the master being opened. */
        membukaId?: number;
        galat?: string;
        /** Set after a 401. The screen stays as it is; the shell asks for the password again on top of it. */
        sesiBerakhir?: { sibuk: boolean; galat?: string };
    };

export interface IServerControllerOptions {
    baseUrl: string;
    tokenStore: ITokenStore;
    /** Injected in tests; the global fetch by default. */
    fetchImpl?: typeof fetch;
    versiKlien?: string;
    /** Called with true while a read waits for a sleeping server, false when the wait ends. */
    onMenyalakan?: (aktif: boolean) => void;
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
    /** Signs in again after a 401, for the same account only. */
    masukUlang: (password: string) => Promise<void>;
    muatUlang: (cari?: string) => Promise<void>;
    buka: (id: number) => Promise<void>;
    /**
     * For a request the screens make on their own (such as the history of a master). When the error is a 426
     * the controller moves to the "update Studio" screen and returns true; any other error is left alone.
     */
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export const PESAN_SESI_BERAKHIR = 'Sesi berakhir. Masuk lagi untuk melanjutkan.';
export const PESAN_AKUN_BERBEDA = 'Server mengembalikan akun lain. Keluar, lalu masuk dengan akun yang benar.';
export const PESAN_ISI_KATA_SANDI = 'Isi password.';

function klienKedaluwarsa(error: unknown): boolean {
    return isApiError(error) && error.klienKedaluwarsa;
}

export const PESAN_JARINGAN = 'Tidak bisa terhubung ke server. Coba lagi.';
/** The server answered, but not in the shape Studio knows. The raw detail is for developers, not for the user. */
export const PESAN_KONTRAK = 'Server mengirim data yang tidak dikenali. Muat ulang halaman, lalu coba lagi. Jika terus terjadi, hubungi admin.';

/**
 * Text for the user. The server's own message is kept; 426, a network failure and a contract mismatch get fixed texts.
 * The address of the server is never part of the text.
 */
export function pesanGalat(error: unknown): string {
    if (isApiError(error)) {
        if (error.klienKedaluwarsa) {
            return PESAN_PERBARUI_STUDIO;
        }
        if (error.kind === 'jaringan') {
            return PESAN_JARINGAN;
        }
        if (error.kind === 'kontrak') {
            return PESAN_KONTRAK;
        }
        const perKolom = error.fieldMessages().map(([, pesan]) => pesan);
        return perKolom.length > 0 ? perKolom.join(' ') : error.message;
    }
    return error instanceof Error ? error.message : String(error);
}

/**
 * Text for a failed sign in. What the server answered is shown as it is (wrong password, an account
 * that Studio does not accept). Anything that did not come from a server answer or a network failure is
 * a problem on this device or in this build, and the text says so.
 */
export function pesanMasuk(error: unknown): string {
    if (isApiError(error) && error.kind !== 'kontrak') {
        return pesanGalat(error);
    }
    return `Masuk gagal di perangkat ini: ${error instanceof Error ? error.message : String(error)}`;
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
        tungguServer: opts.onMenyalakan === undefined ? undefined : { onMenyalakan: opts.onMenyalakan },
        onUnauthorized: () => {
            generasi += 1;
            if (state.kind === 'masuk') {
                // Keep the screen and whatever is open on it; the shell asks for the password on top.
                set({ ...state, memuat: false, membukaId: undefined, sesiBerakhir: { sibuk: false } });
                return;
            }
            set({ kind: 'keluar', sibuk: false, galat: PESAN_SESI_BERAKHIR });
        },
    });

    /** Moves to the "update Studio" screen when the error is a 426. Returns true when it did. */
    function kalauKedaluwarsa(error: unknown): boolean {
        if (!klienKedaluwarsa(error)) {
            return false;
        }
        generasi += 1;
        opts.tokenStore.clear();
        set({ kind: 'kedaluwarsa' });
        return true;
    }

    async function muatDaftarUntuk(sesi: ISesiStudio, cari: string): Promise<void> {
        generasi += 1;
        const saya = generasi;
        set({
            kind: 'masuk',
            pengguna: sesi.user,
            izin: sesi.izin,
            daftar: state.kind === 'masuk' ? state.daftar : [],
            cari,
            memuat: true,
        });
        try {
            const daftar = await client.daftarWorkbook({ cari });
            if (saya === generasi) {
                set({ kind: 'masuk', pengguna: sesi.user, izin: sesi.izin, daftar, cari, memuat: false });
            }
        } catch (error) {
            // A 401 already moved the state to the "sesi berakhir" dialog through onUnauthorized.
            if (saya === generasi && !kalauKedaluwarsa(error) && state.kind === 'masuk') {
                set({ ...state, memuat: false, galat: pesanGalat(error) });
            }
        }
    }

    return {
        client,
        bisaMembuka: opts.onBukaMaster !== undefined,
        getState: () => state,
        tanganiKedaluwarsa: kalauKedaluwarsa,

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
                await muatDaftarUntuk(sesi, '');
            } catch (error) {
                if (state.kind === 'memeriksa' && !kalauKedaluwarsa(error)) {
                    // A network or server failure (a 401 was handled by onUnauthorized above).
                    set({ kind: 'keluar', sibuk: false, galat: pesanGalat(error) });
                }
            }
        },

        async login(identifier, password) {
            if (identifier.trim() === '' || password === '') {
                set({ kind: 'keluar', sibuk: false, galat: 'Isi email atau ID pegawai dan password.' });
                return;
            }
            set({ kind: 'keluar', sibuk: true });
            try {
                const hasil = await client.login(identifier.trim(), password);
                opts.tokenStore.set(hasil.token);
                // The login answer has no permissions; the shell needs them to decide what it shows.
                await muatDaftarUntuk(await client.me(), '');
            } catch (error) {
                opts.tokenStore.clear();
                if (!kalauKedaluwarsa(error)) {
                    set({ kind: 'keluar', sibuk: false, galat: pesanMasuk(error) });
                }
            }
        },

        async masukUlang(password) {
            if (state.kind !== 'masuk' || state.sesiBerakhir === undefined) {
                return;
            }
            const saya = state;
            const identitas = saya.pengguna.idPegawai ?? saya.pengguna.email ?? '';
            if (password === '') {
                set({ ...saya, sesiBerakhir: { sibuk: false, galat: PESAN_ISI_KATA_SANDI } });
                return;
            }
            set({ ...saya, sesiBerakhir: { sibuk: true } });
            try {
                const hasil = await client.login(identitas, password);
                if (hasil.user.id !== saya.pengguna.id) {
                    // Another account answered. Do not keep its token; the sheet on screen is not its to see.
                    opts.tokenStore.clear();
                    set({ ...saya, sesiBerakhir: { sibuk: false, galat: PESAN_AKUN_BERBEDA } });
                    return;
                }
                opts.tokenStore.set(hasil.token);
                await muatDaftarUntuk(await client.me(), saya.cari);
            } catch (error) {
                if (kalauKedaluwarsa(error)) {
                    return;
                }
                opts.tokenStore.clear();
                if (state.kind === 'masuk') {
                    set({ ...state, sesiBerakhir: { sibuk: false, galat: pesanGalat(error) } });
                }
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
            await muatDaftarUntuk({ user: state.pengguna, izin: state.izin }, cari ?? state.cari);
        },

        async buka(id) {
            if (
                state.kind !== 'masuk'
                || opts.onBukaMaster === undefined
                || state.membukaId !== undefined
                || state.sesiBerakhir !== undefined
            ) {
                return;
            }
            set({ ...state, membukaId: id, galat: undefined });
            try {
                await opts.onBukaMaster(id, client);
                if (state.kind === 'masuk') {
                    set({ ...state, membukaId: undefined });
                }
            } catch (error) {
                // After a 401 the "sesi berakhir" dialog already says what happened.
                if (state.kind === 'masuk' && state.sesiBerakhir === undefined && !kalauKedaluwarsa(error)) {
                    set({ ...state, membukaId: undefined, galat: pesanGalat(error) });
                }
            }
        },
    };
}
