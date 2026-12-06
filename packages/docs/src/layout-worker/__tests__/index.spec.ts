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

import { describe, expect, it, vi } from 'vitest';
import { DocsLayoutWorkerClientService } from '../index';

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
    return new DocsLayoutWorkerClientService(() => worker as unknown as Worker, 15_000);
}

/** The first RPC only leaves once the Worker listeners are attached. */
async function waitForWorkerStart(worker: FakeWorker): Promise<void> {
    for (let attempt = 0; attempt < 50 && worker.posted === 0; attempt++) {
        await Promise.resolve();
    }
    expect(worker.posted).toBeGreaterThan(0);
}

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
        const service = new DocsLayoutWorkerClientService(
            () => (created++ === 0 ? first : second) as unknown as Worker,
            15_000
        );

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
});
