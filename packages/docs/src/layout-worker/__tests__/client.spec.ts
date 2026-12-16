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

import type { IDocumentData } from '@univerjs/core';
import { Injector, LocaleType } from '@univerjs/core';
import { FontCache } from '@univerjs/engine-render';
import { ChannelService, fromModule } from '@univerjs/rpc';
import { Subject } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDocLayoutStartRequest } from '../../common/doc-layout-executor';
import { DocLayoutSessionStatus } from '../../common/doc-layout-executor';
import { DocsLayoutWorkerClientService } from '../client';
import { DOCS_LAYOUT_WORKER_CHANNEL, DOCS_LAYOUT_WORKER_PROTOCOL_VERSION } from '../protocol';

class FakeWorker {
    readonly terminate = vi.fn();
    private readonly _listeners = new Map<string, Set<(event: unknown) => void>>();
    private _posted = 0;

    get posted(): number {
        return this._posted;
    }

    postMessage(): void {
        this._posted += 1;
    }

    addEventListener(type: string, listener: (event: unknown) => void): void {
        const listeners = this._listeners.get(type) ?? new Set();
        listeners.add(listener);
        this._listeners.set(type, listeners);
    }

    removeEventListener(type: string, listener: (event: unknown) => void): void {
        this._listeners.get(type)?.delete(listener);
    }

    dispatch(type: string, event: unknown): void {
        for (const listener of this._listeners.get(type) ?? []) {
            listener(event);
        }
    }
}

function createService(worker: FakeWorker): DocsLayoutWorkerClientService {
    const injector = new Injector();
    onTestFinished(() => injector.dispose());
    return injector.createInstance(DocsLayoutWorkerClientService, () => worker as unknown as Worker, 15_000);
}

/** The first RPC only leaves once the Worker listeners are attached. */
async function waitForWorkerStart(worker: FakeWorker): Promise<void> {
    for (let attempt = 0; attempt < 50 && worker.posted === 0; attempt++) {
        await Promise.resolve();
    }
    expect(worker.posted).toBeGreaterThan(0);
}

describe('DocsLayoutWorkerClientService reference capabilities', () => {
    it('discovers the reported provider and drops it when a replacement Worker has none', async () => {
        const injector = new Injector();
        const metrics = { width: 12, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 };
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue(metrics);
        let provider: string | undefined = 'references';
        const client = injector.createInstance(DocsLayoutWorkerClientService, () => {
            const worker = new FakeWorker();
            const requests = new Subject<unknown>();
            const channel = injector.createInstance(ChannelService, {
                onMessage: requests,
                send: (data: unknown) => queueMicrotask(() => worker.dispatch('message', { data })),
            });
            vi.spyOn(worker, 'postMessage').mockImplementation((message?: unknown) => {
                queueMicrotask(() => requests.next(message));
            });
            worker.terminate.mockImplementation(() => channel.dispose());
            channel.registerChannel(DOCS_LAYOUT_WORKER_CHANNEL, fromModule({
                initialize: async () => {},
                getCapabilities: async () => ({
                    protocolVersion: DOCS_LAYOUT_WORKER_PROTOCOL_VERSION,
                    referenceLayoutId: provider,
                    offscreenCanvas: true,
                    structuredClone: true,
                    fontProbe: { ...metrics, content: 'text', font: '16px Arial' },
                }),
            }));
            return worker as unknown as Worker;
        });
        onTestFinished(() => {
            client.dispose();
            injector.dispose();
            measure.mockRestore();
        });
        expect(client.referenceLayoutId).toBeNull();
        await client.initialize();
        expect(client.referenceLayoutId).toBe('references');

        provider = undefined;
        const recovery = client.recover();
        expect(client.referenceLayoutId).toBeNull();
        await recovery;
        expect(client.referenceLayoutId).toBeUndefined();
    });
});

describe('DocsLayoutWorkerClientService worker failures', () => {
    it('rejects initialization as soon as the Worker reports a load failure', { timeout: 3000 }, async () => {
        const worker = new FakeWorker();
        const service = createService(worker);
        const initialization = service.initialize();
        await waitForWorkerStart(worker);

        worker.dispatch('error', {
            message: 'Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html".',
            filename: 'http://localhost:3010/src/docs/worker.ts',
            lineno: 1,
            colno: 1,
        });

        await expect(initialization).rejects.toThrow(
            'Document layout Worker error at http://localhost:3010/src/docs/worker.ts:1:1: Failed to load module script'
        );
        expect(worker.terminate).toHaveBeenCalled();
    });

    it('rejects initialization when Worker messages cannot be deserialized', { timeout: 3000 }, async () => {
        const worker = new FakeWorker();
        const service = createService(worker);
        const initialization = service.initialize();
        await waitForWorkerStart(worker);

        worker.dispatch('messageerror', {});

        await expect(initialization).rejects.toThrow(
            'Document layout Worker sent a message that could not be deserialized.'
        );
        expect(worker.terminate).toHaveBeenCalled();
    });

    it('ignores a late failure from a Worker that has already been replaced', { timeout: 3000 }, async () => {
        const first = new FakeWorker();
        const second = new FakeWorker();
        let created = 0;
        const injector = new Injector();
        onTestFinished(() => injector.dispose());
        const service = injector.createInstance(DocsLayoutWorkerClientService, () => (created++ === 0 ? first : second) as unknown as Worker, 15_000);

        const initialization = service.initialize();
        await waitForWorkerStart(first);
        first.dispatch('error', { message: 'Failed to load module script.', filename: 'worker.js', lineno: 1, colno: 1 });
        await expect(initialization).rejects.toThrow('Document layout Worker error');

        const recovery = service.recover();
        const recoverySettled = recovery.then(
            () => 'resolved',
            (error: Error) => `rejected: ${error.message}`
        );
        await waitForWorkerStart(second);

        // The replaced Worker must not abort the runtime that is starting now.
        first.dispatch('error', { message: 'late failure', filename: 'worker.js', lineno: 2, colno: 1 });
        await new Promise((resolve) => setTimeout(resolve, 0));

        await expect(Promise.race([recoverySettled, Promise.resolve('pending')])).resolves.toBe('pending');
        expect(second.terminate).not.toHaveBeenCalled();
    });

    it('preserves session font metrics across recover races and ignores stale disposeSession epochs', async () => {
        const injector = new Injector();
        const metrics = { width: 12, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 };
        const measure = vi.spyOn(FontCache, 'getMeasureText').mockReturnValue(metrics);
        const lineHeights = vi.spyOn(FontCache, 'getNormalLineHeightCache').mockReturnValue({ Arial: 1.2 });
        const releaseInitialize: Array<() => void> = [];
        const startedRequests: IDocLayoutStartRequest[] = [];
        const snapshot: IDocumentData = {
            id: 'font-race-doc',
            body: { dataStream: 'Hello\r\n' },
            documentStyle: { textStyle: { ff: 'Arial', fs: 11 } },
        };

        const client = injector.createInstance(DocsLayoutWorkerClientService, () => {
            const worker = new FakeWorker();
            const requests = new Subject<unknown>();
            const channel = injector.createInstance(ChannelService, {
                onMessage: requests,
                send: (data: unknown) => queueMicrotask(() => worker.dispatch('message', { data })),
            });
            vi.spyOn(worker, 'postMessage').mockImplementation((message?: unknown) => {
                queueMicrotask(() => requests.next(message));
            });
            worker.terminate.mockImplementation(() => channel.dispose());
            channel.registerChannel(DOCS_LAYOUT_WORKER_CHANNEL, fromModule({
                initialize: () => new Promise<void>((resolve) => {
                    releaseInitialize.push(resolve);
                }),
                getCapabilities: async () => ({
                    protocolVersion: DOCS_LAYOUT_WORKER_PROTOCOL_VERSION,
                    offscreenCanvas: true,
                    structuredClone: true,
                    fontProbe: { ...metrics, content: 'text', font: '16px Arial' },
                }),
                createSession: async () => {},
                disposeSession: async () => {},
                startLayout: async (request: IDocLayoutStartRequest) => {
                    startedRequests.push(request);
                    return { status: DocLayoutSessionStatus.NOT_FOUND };
                },
            }));
            return worker as unknown as Worker;
        });
        onTestFinished(() => {
            client.dispose();
            injector.dispose();
            lineHeights.mockRestore();
            measure.mockRestore();
        });

        await vi.waitFor(() => expect(releaseInitialize).toHaveLength(1));
        // Create session before the first runtime finishes initializing, then trigger recover().
        const staleCreate = client.createSession({
            unitId: 'font-race-doc',
            sessionEpoch: 1,
            snapshot,
            modelRevision: 0,
            locale: LocaleType.EN_US,
            direction: 'ltr',
        });
        const recovery = client.recover();
        releaseInitialize[0]();
        await expect(staleCreate).rejects.toThrow();

        await vi.waitFor(() => expect(releaseInitialize).toHaveLength(2));
        // Create a new session while recovery is still initializing, then complete initialization.
        const freshCreate = client.createSession({
            unitId: 'font-race-doc',
            sessionEpoch: 2,
            snapshot,
            modelRevision: 0,
            locale: LocaleType.EN_US,
            direction: 'ltr',
        });
        releaseInitialize[1]();
        await Promise.all([recovery, freshCreate]);

        // Stale disposeSession for epoch 1 must not drop epoch 2's font cache.
        await client.disposeSession({ unitId: 'font-race-doc', sessionEpoch: 1 });
        await client.startLayout({
            unitId: 'font-race-doc',
            mountId: 'view',
            mountEpoch: 1,
            viewportEpoch: 1,
            metricsRevision: 0,
            baseRevision: 0,
            modelRevision: 0,
            mutations: [],
            reason: 'initial',
            budgetMs: 32,
        });
        expect(startedRequests).toHaveLength(1);
        expect(startedRequests[0].normalFontLineHeights).toEqual({ Arial: 1.2 });
    });
});
