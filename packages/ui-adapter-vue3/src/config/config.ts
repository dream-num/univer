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

import type { VNode } from 'vue';

export const UI_ADAPTER_VUE3_PLUGIN_CONFIG_KEY = 'ui-adapter-vue3.config';

export const configSymbol = Symbol(UI_ADAPTER_VUE3_PLUGIN_CONFIG_KEY);

export type VueRenderer = (vnode: VNode | null, container: HTMLElement) => void;

export interface IUniverVue3AdapterConfig {
    /** Pass the host returned by createVueHost to inherit the enclosing Vue application context. */
    host?: VueRenderer;
}

export const defaultPluginConfig: IUniverVue3AdapterConfig = {};
