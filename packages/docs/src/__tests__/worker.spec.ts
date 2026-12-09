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

import { Univer } from '@univerjs/core';
import { ChannelService, toModule } from '@univerjs/rpc';
import { Subject } from 'rxjs';
import { expect, it, onTestFinished, vi } from 'vitest';
import type { IDocsLayoutWorkerRuntime } from '../layout-worker/protocol';
import { DOCS_LAYOUT_WORKER_CHANNEL } from '../layout-worker/protocol';
import { IDocsWorkerReferenceLayout, UniverDocsWorkerPlugin } from '../worker';

const referenceLayout: IDocsWorkerReferenceLayout = {
    id: 'reference-addon',
    registerBody: () => ({ dispose() {} }),
    registerHeaderFooter: () => ({ dispose() {} }),
};

it.each([
    {
        name: 'discovers a provider registered after the Worker plugin',
        configured: undefined,
        provider: referenceLayout,
        expected: referenceLayout.id,
    },
    {
        name: 'prefers the explicitly configured provider',
        configured: { ...referenceLayout, id: 'explicit' },
        provider: referenceLayout,
        expected: 'explicit',
    },
    {
        name: 'starts without a provider',
        configured: undefined,
        provider: undefined,
        expected: undefined,
    },
])('$name on the first capability handshake', async ({ configured, provider, expected }) => {
    const univer = new Univer();
    const responses = new Subject<unknown>();
    const postMessage = vi.spyOn(globalThis, 'postMessage').mockImplementation((message) => responses.next(message));
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const injector = univer.__getInjector();
    const channel = injector.createInstance(ChannelService, {
        onMessage: responses,
        send: (data: unknown) => queueMicrotask(() => globalThis.dispatchEvent(new MessageEvent('message', { data }))),
    });
    onTestFinished(() => {
        channel.dispose();
        univer.dispose();
        postMessage.mockRestore();
        canvas.mockRestore();
    });

    univer.registerPlugin(UniverDocsWorkerPlugin, { referenceLayout: configured });
    if (provider) {
        injector.add([IDocsWorkerReferenceLayout, { useValue: provider }]);
    }

    const runtime = toModule<IDocsLayoutWorkerRuntime>(channel.requestChannel(DOCS_LAYOUT_WORKER_CHANNEL));
    await runtime.initialize();
    expect((await runtime.getCapabilities()).referenceLayoutId).toBe(expected);
});
