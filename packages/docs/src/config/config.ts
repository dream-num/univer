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

import type { DocumentDataModel, IDisposable, LocaleService } from '@univerjs/core';
import { createIdentifier } from '@univerjs/core';

export const DOCS_PLUGIN_CONFIG_KEY = 'docs.config';

export const configSymbol = Symbol(DOCS_PLUGIN_CONFIG_KEY);

export interface IUniverDocsConfig {
    hasScroll?: boolean;
}

export const defaultPluginConfig: IUniverDocsConfig = {};

export const DOCS_WORKER_PLUGIN_CONFIG_KEY = 'docs.worker.config';

export const IDocsWorkerReferenceLayout = createIdentifier<IDocsWorkerReferenceLayout>('docs.worker.reference-layout');

export interface IDocsWorkerReferenceLayout {
    id: string;
    registerBody(model: DocumentDataModel, locale: LocaleService): IDisposable;
    registerHeaderFooter(model: DocumentDataModel, locale: LocaleService): IDisposable;
}

export interface IUniverDocsWorkerConfig {
    /** An explicitly configured provider for Worker entries without a provider plugin. */
    referenceLayout?: IDocsWorkerReferenceLayout;
}

export const defaultPluginWorkerConfig: IUniverDocsWorkerConfig = {};
