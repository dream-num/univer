import type { IMinimalStorage } from '../sidik/api/sesi';
import { createStudioClient } from '../sidik/api/client';
import { createTokenStore } from '../sidik/api/sesi';
import fixture from './fixtures/api-studio.json';

// Shared by the Sidik specs. Every request goes to a mock fetch built from the fixture; the real API is never called.

export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function memoryStorage(): IMinimalStorage {
    const data = new Map<string, string>();
    return {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
    };
}

export interface IMockCall {
    method: string;
    path: string;
    search: string;
}

export type MockHandler = (call: IMockCall) => Response | Promise<Response>;

/** Routes of the fixture master 9001: detail, per-sheet cells, history. Anything else is 404. */
export function fixtureHandler(call: IMockCall): Response {
    if (call.path === '/api/studio/workbook/9001') {
        return json(fixture.detail);
    }
    if (call.path === '/api/studio/workbook/9001/riwayat') {
        return json(fixture.riwayat);
    }
    const sheet = /^\/api\/studio\/workbook\/9001\/lembar\/(\d+)$/.exec(call.path);
    const body = sheet ? (fixture.lembar as Record<string, unknown>)[sheet[1]] : undefined;
    return body === undefined ? json({ message: 'Not found' }, 404) : json(body);
}

export function mockClient(handler: MockHandler = fixtureHandler) {
    const calls: IMockCall[] = [];
    const tokenStore = createTokenStore(memoryStorage());
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const call: IMockCall = { method: init?.method ?? 'GET', path: url.pathname, search: url.search };
        calls.push(call);
        return handler(call);
    }) as typeof fetch;
    const client = createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl });
    return { client, calls };
}
