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

import type { Component } from 'vue';
import { IConfigService, Inject, Injector, merge, Plugin } from '@univerjs/core';
import { ComponentManager } from '@univerjs/ui';
import { h, render } from 'vue';
import type { IUniverVue3AdapterConfig, VueRenderer } from './config/config';
import pkg from '../package.json';
import { defaultPluginConfig, UI_ADAPTER_VUE3_PLUGIN_CONFIG_KEY } from './config/config';

/**
 * The plugin that allows Univer to use Vue 3 components as UI components.
 */
export class UniverVue3AdapterPlugin extends Plugin {
    static override pluginName = 'UNIVER_UI_ADAPTER_VUE3_PLUGIN';
    static override packageName = pkg.name;
    static override version = pkg.version;

    constructor(
        private readonly _config: Partial<IUniverVue3AdapterConfig> = defaultPluginConfig,
        @Inject(Injector) protected readonly _injector: Injector,
        @IConfigService private readonly _configService: IConfigService,
        @Inject(ComponentManager) protected readonly _componentManager: ComponentManager
    ) {
        super();

        const { ...rest } = merge(
            {},
            defaultPluginConfig,
            this._config
        );
        this._configService.setConfig(UI_ADAPTER_VUE3_PLUGIN_CONFIG_KEY, rest);
    }

    override onStarting(): void {
        const { reactUtils } = this._componentManager;
        let renderer: VueRenderer | undefined = this._config.host ?? render;
        const targets = new Set<HTMLElement>();
        const renderVue: VueRenderer = (vnode, target) => {
            if (!renderer) {
                return;
            }

            if (vnode) {
                targets.add(target);
            } else {
                targets.delete(target);
            }
            renderer(vnode, target);
        };

        this.disposeWithMe(() => {
            // The manager can retain the handler after plugin disposal. Release the host and ignore late effects.
            const unmount = renderer;
            renderer = undefined;
            targets.forEach((target) => unmount?.(null, target));
            targets.clear();
        });

        // ComponentManager.get runs during React renders. Keep the component type stable across lookups.
        const wrap = (component: Component) => (props: Record<string, unknown>) =>
            reactUtils.createElement(VueComponentWrapper, { component, props, reactUtils, renderVue });
        const wrappers = new WeakMap<Component, ReturnType<typeof wrap>>();
        this._componentManager.setHandler('vue3', (component: Component) => {
            let wrapper = wrappers.get(component);
            if (!wrapper) {
                wrapper = wrap(component);
                wrappers.set(component, wrapper);
            }
            return wrapper;
        });
    }
}

function VueComponentWrapper(options: {
    component: Component;
    props: Record<string, unknown>;
    reactUtils: typeof ComponentManager.prototype.reactUtils;
    renderVue: VueRenderer;
}) {
    const { component, props, reactUtils, renderVue } = options;
    const { createElement, useEffect, useRef } = reactUtils;
    const domRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (domRef.current) {
            renderVue(h(component, { ...props }), domRef.current);
        }
    }, [component, props, renderVue]);

    // React clears the ref before passive cleanup. Only unmount Vue when the outlet goes away.
    useEffect(() => {
        const target = domRef.current;
        return () => {
            if (target) {
                renderVue(null, target);
            }
        };
    }, [renderVue]);

    return createElement('div', { ref: domRef });
}
