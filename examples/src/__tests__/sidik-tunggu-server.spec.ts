import { describe, expect, it, vi } from 'vitest';
import type { IMinimalStorage } from '../sidik/api/sesi';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import { createServerController, PESAN_SESI_BERAKHIR } from '../sidik/server-controller';

// Cold start of a sleeping host and a stale token, with a mock fetch and a fake clock. No real network.

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function store(token: string | null) {
    const data = new Map<string, string>();
    const storage: IMinimalStorage = {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
    const tokenStore = createTokenStore(storage);
    if (token !== null) {
        tokenStore.set(token);
    }
    return tokenStore;
}

function jam() {
    let t = 0;
    const tidur = vi.fn(async (ms: number) => {
        t += ms;
    });
    return { tidur, sekarang: () => t };
}

describe('Studio client: cold start wait', () => {
    it('retries a read after network errors and 503, shows the wait, then returns the answer', async () => {
        const { tidur, sekarang } = jam();
        const onMenyalakan = vi.fn();
        const fetchImpl = vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValueOnce(json({ message: 'x' }, 503))
            .mockResolvedValueOnce(json({ data: [] }));
        const client = createStudioClient({
            baseUrl: 'http://x',
            tokenStore: store('t'),
            fetchImpl: fetchImpl as unknown as typeof fetch,
            tungguServer: { tidur, sekarang, onMenyalakan },
        });
        await expect(client.daftarWorkbook()).resolves.toEqual([]);
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        expect(tidur.mock.calls.map((c) => c[0])).toEqual([2000, 4000]);
        expect(onMenyalakan.mock.calls).toEqual([[true], [false]]);
    });

    it('gives up after the time limit with the normal network error', async () => {
        const { tidur, sekarang } = jam();
        const onMenyalakan = vi.fn();
        const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
        const client = createStudioClient({
            baseUrl: 'http://x',
            tokenStore: store('t'),
            fetchImpl: fetchImpl as unknown as typeof fetch,
            tungguServer: { tidur, sekarang, onMenyalakan, batasTotalMs: 20_000 },
        });
        await expect(client.daftarWorkbook()).rejects.toMatchObject({ kind: 'jaringan' });
        expect(fetchImpl.mock.calls.length).toBeGreaterThan(1);
        expect(fetchImpl.mock.calls.length).toBeLessThan(8);
        expect(onMenyalakan).toHaveBeenLastCalledWith(false);
    });

    it('never repeats a write', async () => {
        const { tidur, sekarang } = jam();
        const fetchImpl = vi.fn().mockResolvedValue(json({ message: 'x' }, 503));
        const client = createStudioClient({
            baseUrl: 'http://x',
            tokenStore: store('t'),
            fetchImpl: fetchImpl as unknown as typeof fetch,
            tungguServer: { tidur, sekarang },
        });
        await expect(client.logout()).rejects.toMatchObject({ status: 503 });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(tidur).not.toHaveBeenCalled();
    });

    it('does not retry a real answer such as 422 or 401', async () => {
        const { tidur, sekarang } = jam();
        const fetchImpl = vi.fn().mockResolvedValue(json({ message: 'salah' }, 422));
        const client = createStudioClient({
            baseUrl: 'http://x',
            tokenStore: store(null),
            fetchImpl: fetchImpl as unknown as typeof fetch,
            tungguServer: { tidur, sekarang },
        });
        await expect(client.login('a', 'b')).rejects.toMatchObject({ status: 422 });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('does not retry when no wait option is given (old behavior)', async () => {
        const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
        const client = createStudioClient({ baseUrl: 'http://x', tokenStore: store('t'), fetchImpl: fetchImpl as unknown as typeof fetch });
        await expect(client.daftarWorkbook()).rejects.toMatchObject({ kind: 'jaringan' });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
});

describe('Studio controller: stale token', () => {
    it('start with a stale token lands on the sign in screen with the "sesi berakhir" text and clears the token', async () => {
        const tokenStore = store('basi');
        const fetchImpl = vi.fn().mockResolvedValue(json({ message: 'Unauthenticated.' }, 401));
        const controller = createServerController({ baseUrl: 'http://x', tokenStore, fetchImpl: fetchImpl as unknown as typeof fetch });
        await controller.start();
        expect(controller.getState()).toMatchObject({ kind: 'keluar', galat: PESAN_SESI_BERAKHIR });
        expect(tokenStore.get()).toBeNull();
    });
});
