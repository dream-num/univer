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

import { DependentOn, IConfigService, Inject, Injector, merge, Plugin } from '@univerjs/core';
import type { IUniverDocsLayoutWorkerConfig } from './config/config';
import pkg from '../../package.json';
import { UniverDocsPlugin } from '../plugin';
import { DocLayoutExecutorService } from '../services/doc-layout-executor.service';
import { DocsLayoutWorkerClientService } from './client';
import {
    DEFAULT_DOCS_LAYOUT_WORKER_REQUEST_TIMEOUT_MS,
    defaultPluginDocsLayoutWorkerConfig,
    DOCS_LAYOUT_WORKER_PLUGIN_CONFIG_KEY,
} from './config/config';

@DependentOn(UniverDocsPlugin)
export class UniverDocsLayoutWorkerPlugin extends Plugin {
    static override pluginName = 'DOCS_LAYOUT_WORKER_PLUGIN';
    static override packageName = pkg.name;
    static override version = pkg.version;

    constructor(
        private readonly _config: Partial<IUniverDocsLayoutWorkerConfig> = defaultPluginDocsLayoutWorkerConfig,
        @Inject(Injector) override readonly _injector: Injector,
        @Inject(DocLayoutExecutorService) private readonly _layoutExecutorService: DocLayoutExecutorService,
        @IConfigService private readonly _configService: IConfigService
    ) {
        super();

        const { ...rest } = merge(
            {},
            defaultPluginDocsLayoutWorkerConfig,
            this._config
        );
        this._configService.setConfig(DOCS_LAYOUT_WORKER_PLUGIN_CONFIG_KEY, rest);
    }

    override onStarting(): void {
        if (typeof this._config.workerFactory !== 'function') {
            throw new TypeError('[UniverDocsLayoutWorkerPlugin]: workerFactory is required.');
        }
        const requestTimeoutMs = this._config.requestTimeoutMs ?? DEFAULT_DOCS_LAYOUT_WORKER_REQUEST_TIMEOUT_MS;
        if (!Number.isFinite(requestTimeoutMs) || requestTimeoutMs <= 0) {
            throw new RangeError('[UniverDocsLayoutWorkerPlugin]: requestTimeoutMs must be a positive finite number.');
        }

        const client = new DocsLayoutWorkerClientService(this._config.workerFactory, requestTimeoutMs, this._config.fontFaces, this._config.referenceLayoutId);
        this._injector.add([DocsLayoutWorkerClientService, { useValue: client }]);
        this.disposeWithMe(client);
        this.disposeWithMe(this._layoutExecutorService.register(client));
    }
}
