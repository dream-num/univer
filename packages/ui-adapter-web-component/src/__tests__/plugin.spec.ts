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
import { FUniver } from '@univerjs/core/facade';
import { ComponentManager } from '@univerjs/ui';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { UniverWebComponentAdapterPlugin } from '../plugin';
import '@univerjs/ui/facade';

function createPanel(name: string, component: CustomElementConstructor) {
    const univer = new Univer();
    univer.__getInjector().add([ComponentManager]);
    univer.registerPlugin(UniverWebComponentAdapterPlugin);
    const api = FUniver.newAPI(univer);
    api.registerComponent(name, component, { framework: 'web-component' });
    const container = document.body.appendChild(document.createElement('div'));
    const root = createRoot(container);
    onTestFinished(async () => {
        await act(() => root.unmount());
        api.dispose();
        univer.dispose();
        container.remove();
    });

    return {
        container,
        async disposeAndRerender(props: Record<string, unknown>) {
            const Panel = api.getComponentManager().get(name);
            univer.dispose();
            await act(() => root.render(createElement(Panel, props)));
        },
        async render(props: Record<string, unknown>) {
            const Panel = api.getComponentManager().get(name);
            await act(() => root.render(createElement(Panel, props)));
        },
        async close() {
            await act(() => root.render(null));
        },
    };
}

describe('UniverWebComponentAdapterPlugin', () => {
    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        onTestFinished(() => {
            vi.unstubAllGlobals();
        });
    });

    it('keeps the page definition and renders each registered constructor under the same component key', async () => {
        class FirstPanel extends HTMLElement {
            connectedCallback() {
                this.textContent = 'First';
            }
        }
        class SecondPanel extends HTMLElement {
            connectedCallback() {
                this.textContent = 'Second';
            }
        }
        const name = 'shared-univer-panel';
        const first = createPanel(name, FirstPanel);
        const second = createPanel(name, SecondPanel);
        await first.render({});
        await second.render({});
        expect(first.container.querySelector(name)).toBeInstanceOf(FirstPanel);
        expect(second.container.textContent).toBe('Second');
        await second.close();
        await second.render({});
        expect(second.container.textContent).toBe('Second');
        expect(document.createElement(name)).toBeInstanceOf(FirstPanel);
        expect(first.container.textContent).toBe('First');
    });

    it('uses a constructor already registered by the application under a different tag', async () => {
        class AppPanel extends HTMLElement {
            connectedCallback() {
                this.textContent = 'Existing panel';
            }
        }

        customElements.define('application-panel', AppPanel);
        const panel = createPanel('univer-panel-alias', AppPanel);
        await panel.render({});
        expect(panel.container.textContent).toBe('Existing panel');
    });

    it('applies changed and removed properties without reconnecting the element or resetting input', async () => {
        class Editor extends HTMLElement {
            readonly input = document.createElement('input');
            readonly status = document.createElement('span');

            get data() {
                return { draft: this.input.value };
            }

            set data(value: { draft: string }) {
                this.input.value = value.draft;
            }

            get extraProps() {
                return this.status.textContent ? { label: this.status.textContent } : undefined;
            }

            set extraProps(value: { label: string } | undefined) {
                this.status.textContent = value?.label ?? '';
            }

            connectedCallback() {
                this.append(this.input, this.status);
                this.input.defaultValue = this.input.value;
            }
        }

        const panel = createPanel('order-editor', Editor);
        const data = { draft: 'Initial' };
        await panel.render({ data, extraProps: { label: 'Pending' } });
        const input = panel.container.querySelector('input')!;
        expect(input.defaultValue).toBe('Initial');
        input.focus();
        input.value = 'Unsaved';

        await panel.render({ data, extraProps: { label: 'Approved' } });
        expect(panel.container.textContent).toBe('Approved');
        expect(document.activeElement).toBe(input);
        expect(input.value).toBe('Unsaved');

        await panel.render({ data: { draft: 'New order' } });
        expect(input.value).toBe('New order');
        expect(panel.container.textContent).toBe('');
        await panel.disposeAndRerender({ data });
        expect(panel.container.querySelector('input')).toBeNull();
    });
});
