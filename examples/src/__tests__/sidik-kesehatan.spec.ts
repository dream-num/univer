import { describe, expect, it } from 'vitest';
import { bacaKesehatan, parseKesehatan, ringkasVersiApi } from '../sidik/api/kesehatan';

// A mock fetch only. The real health route is never called.

const SEHAT = {
    status: 'ok',
    app: 'Sidik',
    deploy: { lingkungan: 'production', versi: '3f2a9c1d5e7b8a0912ab34cd56ef7890abcd1234' },
    realtime: { driver: 'null', nyala: false, paket_terpasang: false },
};

describe('server health', () => {
    it('reads status, environment, version and realtime', () => {
        expect(parseKesehatan(SEHAT)).toEqual({
            status: 'ok',
            lingkungan: 'production',
            versi: '3f2a9c1d5e7b8a0912ab34cd56ef7890abcd1234',
            realtimeNyala: false,
        });
    });

    it('leaves out what the answer does not carry', () => {
        expect(parseKesehatan({ status: 'ok' })).toEqual({
            status: 'ok',
            lingkungan: null,
            versi: null,
            realtimeNyala: null,
        });
        expect(parseKesehatan({ status: 'ok', deploy: { versi: '' } }).versi).toBeNull();
    });

    it('rejects an answer without a status', () => {
        expect(() => parseKesehatan({})).toThrow();
        expect(() => parseKesehatan('ok')).toThrow();
    });

    it('calls only the public route, without a token and without Studio headers', async () => {
        const seen: Array<{ url: string; headers: unknown }> = [];
        const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
            seen.push({ url: String(input), headers: init?.headers });
            return new Response(JSON.stringify(SEHAT), { status: 200 });
        }) as typeof fetch;
        await bacaKesehatan('http://localhost:8000/', fetchImpl);
        expect(seen).toEqual([{ url: 'http://localhost:8000/api/health', headers: { Accept: 'application/json' } }]);
    });

    it('treats a 503 with JSON as an answer (degraded)', async () => {
        const fetchImpl = (async () =>
            new Response(JSON.stringify({ ...SEHAT, status: 'degraded' }), { status: 503 })) as typeof fetch;
        expect((await bacaKesehatan('http://localhost:8000', fetchImpl)).status).toBe('degraded');
    });

    it('throws when the server cannot be reached', async () => {
        const fetchImpl = (async () => {
            throw new TypeError('Failed to fetch');
        }) as typeof fetch;
        await expect(bacaKesehatan('http://localhost:8000', fetchImpl)).rejects.toThrow('Failed to fetch');
    });
});

describe('API version in the status bar', () => {
    it('cuts a commit hash to 7 characters', () => {
        expect(ringkasVersiApi('3f2a9c1d5e7b8a0912ab34cd56ef7890abcd1234')).toBe('3f2a9c1');
    });

    it('keeps a readable version and a short hex text', () => {
        expect(ringkasVersiApi('1.4.2')).toBe('1.4.2');
        expect(ringkasVersiApi('abc123')).toBe('abc123');
        expect(ringkasVersiApi(null)).toBeNull();
    });
});
