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
import { Univer } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { ComponentManager } from '@univerjs/ui';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
    createApp,
    defineComponent,
    h,
    inject,
    nextTick,
    onUnmounted,
    provide,
    ref,
    resolveComponent,
    resolveDirective,
    withDirectives,
} from 'vue';
import type { IUniverVue3AdapterConfig } from '../config/config';
import { UniverVue3AdapterPlugin } from '../plugin';
import { createVueHost } from '../vue-host';
import '@univerjs/ui/facade';

function createOutlet(component: Component, config?: IUniverVue3AdapterConfig) {
    const univer = new Univer();
    univer.__getInjector().add([ComponentManager]);
    univer.registerPlugin(UniverVue3AdapterPlugin, config);
    const api = FUniver.newAPI(univer);
    api.registerComponent('panel', component, { framework: 'vue3' });
    const container = document.createElement('div');
    const root = createRoot(container);
    onTestFinished(async () => {
        await act(() => root.unmount());
        api.dispose();
        univer.dispose();
    });

    return {
        container,
        univer,
        async render(labels: Record<string, string>) {
            const Panel = api.getComponentManager().get('panel');
            const children = Object.entries(labels).map(([key, label]) => createElement(Panel, { key, label }));
            await act(() => root.render(children));
            await nextTick();
        },
    };
}

describe('UniverVue3AdapterPlugin', () => {
    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        onTestFinished(() => {
            vi.unstubAllGlobals();
        });
    });

    it('resolves global components, directives and ancestor injections from the selected Vue tree', async () => {
        const panel = defineComponent({
            setup() {
                const source = inject<string>('source');
                return () => withDirectives(h('section', [h(resolveComponent('HostLabel')), source]), [
                    [resolveDirective('stamp')],
                ]);
            },
        });

        async function mount(name: string) {
            const { VueHost, host } = createVueHost();
            const outlet = createOutlet(panel, { host });
            await outlet.render({ panel: 'panel' });
            const app = createApp({
                setup() {
                    provide('source', ` from ${name}`);
                    return () => h(VueHost);
                },
            });
            app.component('HostLabel', () => h('b', name));
            app.directive('stamp', { mounted: (element) => element.setAttribute('data-source', name) });
            app.mount(document.createElement('div'));
            onTestFinished(() => app.unmount());
            return outlet;
        }

        const a = await mount('A');
        const b = await mount('B');
        await nextTick();
        expect(a.container.textContent).toBe('A from A');
        expect(a.container.querySelector('section')?.dataset.source).toBe('A');
        expect(b.container.textContent).toBe('B from B');
        expect(b.container.querySelector('section')?.dataset.source).toBe('B');

        a.univer.dispose();
        await nextTick();
        expect(a.container.textContent).toBe('');
        expect(b.container.textContent).toBe('B from B');
    });

    it.each([true, false])('keeps local state on prop updates and tears down removed outlets (hosted: %s)', async (hosted) => {
        const { VueHost, host } = createVueHost();
        if (hosted) {
            const app = createApp(VueHost);
            app.mount(document.createElement('div'));
            onTestFinished(() => app.unmount());
        }
        const removed: string[] = [];
        const panel = defineComponent({
            props: { label: { type: String, required: true } },
            setup(props) {
                const count = ref(0);
                onUnmounted(() => removed.push(props.label));
                return () => h('button', { onClick: () => count.value++ }, `${props.label} ${count.value}`);
            },
        });
        const outlet = createOutlet(panel, hosted ? { host } : undefined);
        await outlet.render({ left: 'first', right: 'second' });
        outlet.container.querySelector('button')!.click();
        await outlet.render({ left: 'updated', right: 'second' });
        expect(Array.from(outlet.container.querySelectorAll('button'), (button) => button.textContent))
            .toEqual(['updated 1', 'second 0']);

        await outlet.render({ left: 'updated' });
        expect(removed).toEqual(['second']);
        expect(outlet.container.textContent).toBe('updated 1');
        await outlet.render({});
        expect(removed).toEqual(['second', 'updated']);
    });
});
