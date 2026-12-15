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

import type { IDisposable } from '@univerjs/core';
import { IConfigService, Inject, Injector, merge, Plugin, UniverError, UniverErrorCode } from '@univerjs/core';
import { ComponentManager } from '@univerjs/ui';
import type { IUniverWebComponentAdapterConfig } from './config/config';
import pkg from '../package.json';
import { defaultPluginConfig, UI_ADAPTER_WEB_COMPONENT_PLUGIN_CONFIG_KEY } from './config/config';

/**
 * The plugin that allows Univer to use web components as UI components.
 */

export class UniverWebComponentAdapterPlugin extends Plugin {
    static override pluginName = 'UNIVER_UI_ADAPTER_WEB_COMPONENT_PLUGIN';
    static override packageName = pkg.name;
    static override version = pkg.version;

    constructor(
        private readonly _config: Partial<IUniverWebComponentAdapterConfig> = defaultPluginConfig,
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
        this._configService.setConfig(UI_ADAPTER_WEB_COMPONENT_PLUGIN_CONFIG_KEY, rest);
    }

    override onStarting(): void {
        const { reactUtils } = this._componentManager;
        const track = (cleanup: () => void) => this._disposed ? undefined : this.disposeWithMe(cleanup);
        const wrap = (component: CustomElementConstructor, name: string) => (props: Record<string, unknown>) =>
            reactUtils.createElement(WebComponentWrapper, { component, name, props, reactUtils, track });

        // React uses the returned component type to decide whether to keep the mounted element.
        const wrappers = new WeakMap<CustomElementConstructor, Map<string, ReturnType<typeof wrap>>>();
        this._componentManager.setHandler('web-component', (component: CustomElementConstructor, name) => {
            if (!name) {
                throw new UniverError(UniverErrorCode.PLUGIN_OPTION_REQUIRED, 'A web component must have a name.');
            }

            let byName = wrappers.get(component);
            if (!byName) {
                byName = new Map();
                wrappers.set(component, byName);
            }
            let wrapper = byName.get(name);
            if (!wrapper) {
                wrapper = wrap(component, name);
                byName.set(name, wrapper);
            }
            return wrapper;
        });
    }
}

function createWebComponent(name: string, Component: CustomElementConstructor): HTMLElement {
    // The document registry outlives every Univer instance. Leave existing definitions in place.
    let tag = name;
    let suffix = 0;
    let registered = customElements.get(tag);
    while (registered && registered !== Component) {
        tag = `${name}-univer-${++suffix}`;
        registered = customElements.get(tag);
    }

    if (!registered) {
        try {
            customElements.define(tag, Component);
        } catch (error) {
            // A constructor already registered under another tag cannot be defined twice.
            if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') {
                throw error;
            }
            return new Component();
        }
    }
    return document.createElement(tag);
}

function WebComponentWrapper(options: {
    component: CustomElementConstructor;
    name: string;
    props: Record<string, unknown>;
    reactUtils: typeof ComponentManager.prototype.reactUtils;
    track: (cleanup: () => void) => IDisposable | undefined;
}) {
    const { component, name, props, reactUtils, track } = options;
    const { createElement, useEffect, useRef } = reactUtils;
    const containerRef = useRef<HTMLDivElement>(null);
    const elementRef = useRef<HTMLElement | null>(null);
    const previousRef = useRef<Record<string, unknown>>({});

    useEffect(() => {
        const element = createWebComponent(name, component);
        const registration = track(() => {
            elementRef.current = null;
            previousRef.current = {};
            element.remove();
        });
        if (registration) {
            elementRef.current = element;
            return () => registration.dispose();
        }
    }, [component, name, track]);

    useEffect(() => {
        const element = elementRef.current as (HTMLElement & Record<string, unknown>) | null;
        if (!element || !containerRef.current) {
            return;
        }

        for (const key of Object.keys(previousRef.current)) {
            if (!Object.prototype.hasOwnProperty.call(props, key)) {
                element[key] = undefined;
            }
        }
        for (const [key, value] of Object.entries(props)) {
            if (!Object.prototype.hasOwnProperty.call(previousRef.current, key) || !Object.is(previousRef.current[key], value)) {
                element[key] = value;
            }
        }
        previousRef.current = props;

        // The first connectedCallback must see the initial properties.
        if (!element.parentNode) {
            containerRef.current.appendChild(element);
        }
    }, [component, name, props]);

    return createElement('div', { ref: containerRef });
}
