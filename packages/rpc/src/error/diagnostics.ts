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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

const CHANNEL_CLIENT_DISPOSED_ERROR_MESSAGE = '[ChannelClient]: client is disposed!';

export class ChannelClientDisposedError extends Error {
    constructor(message = CHANNEL_CLIENT_DISPOSED_ERROR_MESSAGE) {
        super(message);
        this.name = 'ChannelClientDisposedError';
    }
}

const groups = {
    RPC: {
        MethodNotFound: {
            code: 'U11701',
            action: 'fail',
            summary: 'Unknown RPC method.',
            format: (method: string) => `[RPC]: method not found for ${method}!`,
        },
        ObservableMethodNotFound: {
            code: 'U11702',
            action: 'fail',
            summary: 'Unknown RPC subscription.',
            format: (eventMethod: string) => `[RPC]: observable method not found for ${eventMethod}!`,
        },
        ChannelClientDisposed: {
            code: 'U11703',
            action: 'fail',
            summary: 'RPC client has been disposed.',
            format: () => '[ChannelClient]: client is disposed!',
            createError: (message: string) => new ChannelClientDisposedError(message),
        },
        ChannelNotFound: {
            code: 'U11704',
            action: 'fail',
            summary: 'Unknown RPC channel.',
            format: (channelName: string) => `[ChannelServer]: Channel ${channelName} not found!`,
        },
        WorkerUrlMissing: {
            code: 'U11705',
            action: 'fail',
            summary: 'RPC worker URL is missing.',
            format: () => '[UniverRPCMainThreadPlugin]: The workerURL is required for the RPC main thread plugin.',
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
