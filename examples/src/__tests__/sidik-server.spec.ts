import { describe, expect, it, vi } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import type { ServerState } from '../sidik/server-controller';
import { PESAN_PERBARUI_STUDIO } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import { createServerController, PESAN_SESI_BERAKHIR } from '../sidik/server-controller';
import fixture from './fixtures/api-studio.json';

// The panel logic is driven with a mock fetch built from the fixture. The real API is never called.

const TOKEN = fixture.login.data.token;

interface IMockOptions {
    /** Status to answer for every login, when set. */
    loginStatus?: number;
    /** Make the list answer 401. */
    listUnauthorized?: boolean;
    /** Make `me` answer 401. */
    meUnauthorized?: boolean;
    /** Make logout fail. */
    logoutFails?: boolean;
    networkDown?: boolean;
    /** Per-call delay of the list, to test stale answers. */
    listDelay?: (cari: string) => Promise<void>;
}

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

function setup(mock: IMockOptions = {}, token: string | null = null, onBukaMaster?: Parameters<typeof createServerController>[0]['onBukaMaster']) {
    const calls: Array<{ method: string; path: string; search: string; authorization: string | undefined; body: string | undefined }> = [];
    const storage = memoryStorage();
    const tokenStore = createTokenStore(storage);
    if (token !== null) {
        tokenStore.set(token);
    }
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const headers = init?.headers as Record<string, string> | undefined;
        calls.push({
            method: init?.method ?? 'GET',
            path: url.pathname,
            search: url.search,
            authorization: headers?.Authorization,
            body: typeof init?.body === 'string' ? init.body : undefined,
        });
        if (mock.networkDown) {
            throw new TypeError('Failed to fetch');
        }
        if (url.pathname === '/api/login') {
            const sent = JSON.parse(String(init?.body)) as { password: string };
            if (mock.loginStatus === 426) {
                return json(fixture.klien_kedaluwarsa, 426);
            }
            if (mock.loginStatus !== undefined || sent.password !== 'kata-sandi-uji') {
                return json({ message: 'Email atau kata sandi salah.', errors: { identifier: ['Email atau kata sandi salah.'] } }, mock.loginStatus ?? 422);
            }
            return json(fixture.login);
        }
        if (url.pathname === '/api/studio/me') {
            return mock.meUnauthorized || headers?.Authorization !== `Bearer ${TOKEN}`
                ? json({ message: 'Unauthenticated.' }, 401)
                : json(fixture.me);
        }
        if (url.pathname === '/api/studio/workbook') {
            if (mock.listUnauthorized) {
                return json({ message: 'Unauthenticated.' }, 401);
            }
            const cari = url.searchParams.get('cari') ?? '';
            await mock.listDelay?.(cari);
            const data = fixture.daftar.data.filter((m) => m.nama.toLowerCase().includes(cari.toLowerCase()));
            return json({ ...fixture.daftar, data });
        }
        if (url.pathname === '/api/studio/logout') {
            return mock.logoutFails ? json({ message: 'Server error' }, 500) : json({});
        }
        return json({ message: 'Not found' }, 404);
    }) as typeof fetch;
    const controller = createServerController({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl, onBukaMaster });
    const states: ServerState[] = [];
    controller.subscribe((s) => states.push(s));
    return { controller, calls, storage, tokenStore, states };
}

function masuk(state: ServerState) {
    if (state.kind !== 'masuk') {
        throw new Error(`expected masuk, got ${state.kind}`);
    }
    return state;
}

describe('server panel: signed out', () => {
    it('starts signed out and makes no request when there is no stored token', async () => {
        const { controller, calls } = setup();
        await controller.start();
        expect(controller.getState()).toEqual({ kind: 'keluar', sibuk: false });
        expect(calls).toHaveLength(0);
    });

    it('does not call the server when a field is empty', async () => {
        const { controller, calls } = setup();
        await controller.login('  ', 'x');
        expect(calls).toHaveLength(0);
        expect(controller.getState()).toMatchObject({ kind: 'keluar', galat: 'Isi email atau ID pegawai dan kata sandi.' });
    });

    it('signs in, stores the token, and loads the master list', async () => {
        const { controller, calls, tokenStore, storage, states } = setup();
        await controller.login(' penguji@example.test ', 'kata-sandi-uji');
        expect(tokenStore.get()).toBe(TOKEN);
        expect(storage.data.get('studio.token')).toBe(TOKEN);
        const state = masuk(controller.getState());
        expect(state.pengguna.nama).toBe('Penguji Studio');
        expect(state.daftar.map((m) => m.nama)).toEqual(fixture.daftar.data.map((m) => m.nama));
        expect(state.memuat).toBe(false);
        // Order: busy login, then loading, then the list.
        expect(states.map((s) => (s.kind === 'keluar' ? (s.sibuk ? 'keluar-sibuk' : 'keluar') : s.kind === 'masuk' && s.memuat ? 'memuat' : s.kind))).toEqual([
            'keluar',
            'keluar-sibuk',
            'memuat',
            'masuk',
        ]);
        expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /api/login', 'GET /api/studio/workbook']);
        // The identifier is trimmed; the password is sent only to the login route.
        expect(JSON.parse(calls[0].body ?? '{}')).toEqual({ identifier: 'penguji@example.test', password: 'kata-sandi-uji' });
        expect(calls[1].authorization).toBe(`Bearer ${TOKEN}`);
    });

    it('shows the server message on a wrong password and keeps no token', async () => {
        const { controller, tokenStore, storage } = setup();
        await controller.login('penguji@example.test', 'salah');
        expect(controller.getState()).toEqual({ kind: 'keluar', sibuk: false, galat: 'Email atau kata sandi salah.' });
        expect(tokenStore.get()).toBeNull();
        expect(storage.data.size).toBe(0);
    });

    it('shows the "update Studio" message on 426', async () => {
        const { controller } = setup({ loginStatus: 426 });
        await controller.login('penguji@example.test', 'kata-sandi-uji');
        expect(controller.getState()).toEqual({ kind: 'keluar', sibuk: false, galat: PESAN_PERBARUI_STUDIO });
    });

    it('explains a network failure instead of throwing', async () => {
        const { controller } = setup({ networkDown: true });
        await controller.login('penguji@example.test', 'kata-sandi-uji');
        const state = controller.getState();
        expect(state.kind).toBe('keluar');
        expect(state.kind === 'keluar' && state.galat).toContain('Tidak dapat menghubungi API');
    });
});

describe('server panel: stored session', () => {
    it('restores the session from a stored token', async () => {
        const { controller, calls } = setup({}, TOKEN);
        await controller.start();
        expect(masuk(controller.getState()).daftar).toHaveLength(fixture.daftar.data.length);
        expect(calls.map((c) => c.path)).toEqual(['/api/studio/me', '/api/studio/workbook']);
    });

    it('goes back to the login screen when the stored token is no longer valid', async () => {
        const { controller, tokenStore } = setup({ meUnauthorized: true }, TOKEN);
        await controller.start();
        expect(controller.getState()).toEqual({ kind: 'keluar', sibuk: false, galat: PESAN_SESI_BERAKHIR });
        expect(tokenStore.get()).toBeNull();
    });

    it('goes back to the login screen when a later request answers 401', async () => {
        const { controller, tokenStore } = setup({ listUnauthorized: true }, TOKEN);
        await controller.start();
        expect(controller.getState()).toEqual({ kind: 'keluar', sibuk: false, galat: PESAN_SESI_BERAKHIR });
        expect(tokenStore.get()).toBeNull();
    });
});

describe('server panel: master list', () => {
    it('sends the search text and shows only the matches', async () => {
        const { controller, calls } = setup({}, TOKEN);
        await controller.start();
        await controller.muatUlang('timbangan');
        const state = masuk(controller.getState());
        expect(state.cari).toBe('timbangan');
        expect(state.daftar.map((m) => m.nama)).toEqual(['Timbangan_Analitik']);
        expect(calls.at(-1)?.search).toBe('?cari=timbangan');
    });

    it('drops an older list answer that arrives after a newer one', async () => {
        let releaseFirst: () => void = () => {};
        const first = new Promise<void>((resolve) => {
            releaseFirst = resolve;
        });
        const { controller } = setup({ listDelay: (cari) => (cari === 'timbangan' ? first : Promise.resolve()) }, TOKEN);
        await controller.start();
        const slow = controller.muatUlang('timbangan');
        await controller.muatUlang('termohigro');
        releaseFirst();
        await slow;
        const state = masuk(controller.getState());
        expect(state.cari).toBe('termohigro');
        expect(state.daftar.map((m) => m.nama)).toEqual(['Termohigro_0525']);
    });

    it('signs out: tells the server, clears the token, and also clears it when the server fails', async () => {
        const ok = setup({}, TOKEN);
        await ok.controller.start();
        await ok.controller.logout();
        expect(ok.controller.getState()).toEqual({ kind: 'keluar', sibuk: false });
        expect(ok.tokenStore.get()).toBeNull();
        expect(ok.calls.some((c) => c.method === 'POST' && c.path === '/api/studio/logout')).toBe(true);

        const failing = setup({ logoutFails: true }, TOKEN);
        await failing.controller.start();
        await failing.controller.logout();
        expect(failing.controller.getState()).toEqual({ kind: 'keluar', sibuk: false });
        expect(failing.tokenStore.get()).toBeNull();
    });
});

describe('server panel: opening a master', () => {
    it('is read-only when there is no open handler', async () => {
        const { controller } = setup({}, TOKEN);
        await controller.start();
        expect(controller.bisaMembuka).toBe(false);
        await controller.buka(9001);
        expect(masuk(controller.getState()).membukaId).toBeUndefined();
    });

    it('marks the master as opening, then clears it', async () => {
        const open = vi.fn(async () => {});
        const { controller, states } = setup({}, TOKEN, open);
        await controller.start();
        await controller.buka(9001);
        expect(open).toHaveBeenCalledWith(9001, controller.client);
        expect(states.some((s) => s.kind === 'masuk' && s.membukaId === 9001)).toBe(true);
        expect(masuk(controller.getState()).membukaId).toBeUndefined();
    });

    it('shows the error and stays signed in when opening fails', async () => {
        const { controller } = setup({}, TOKEN, async () => {
            throw new Error('Master tidak bisa dibuka.');
        });
        await controller.start();
        await controller.buka(9001);
        expect(masuk(controller.getState())).toMatchObject({ galat: 'Master tidak bisa dibuka.', membukaId: undefined });
    });

    it('ignores a second open while one is running', async () => {
        let release: () => void = () => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        const open = vi.fn(() => gate);
        const { controller } = setup({}, TOKEN, open);
        await controller.start();
        const running = controller.buka(9001);
        await controller.buka(9002);
        release();
        await running;
        expect(open).toHaveBeenCalledTimes(1);
    });
});
