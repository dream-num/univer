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

import { LifecycleService, Univer } from '@univerjs/core';
import * as design from '@univerjs/design';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { onTestFinished, vi } from 'vitest';
import { DesktopLayoutService, ILayoutService } from '../../../services/layout/layout.service';
import { IMenuManagerService, MenuManagerService } from '../../../services/menu/menu-manager.service';
import { IUIPartsService, UIPartsService } from '../../../services/parts/parts.service';

export const workbenchContainers = [
    {
        name: 'an existing container ID',
        prepare: () => {
            const element = document.createElement('div');
            element.id = 'existing-workbench';
            document.body.append(element);
            onTestFinished(() => element.remove());
            return { options: { container: element.id }, expected: element };
        },
    },
    { name: 'a missing container ID', prepare: () => ({ options: { container: 'new-workbench' }, expected: 'new-workbench' }) },
    {
        name: 'a supplied element',
        prepare: () => {
            const element = document.createElement('section');
            return { options: { container: element }, expected: element };
        },
    },
    { name: 'the default container', prepare: () => ({ options: {}, expected: 'univer' }) },
];

export function createWorkbenchControllerTestBed() {
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([IMenuManagerService, { useClass: MenuManagerService }]);
    injector.add([IUIPartsService, { useClass: UIPartsService }]);

    const mountedContent = new WeakMap<Element | DocumentFragment, HTMLElement>();
    vi.spyOn(design, 'render').mockImplementation((element, host) => {
        const content = document.createElement('div');
        host.appendChild(content);
        mountedContent.set(host, content);
        const props = element.props as { onRendered: (contentElement: HTMLElement) => void };
        props.onRendered(content);
    });
    const unmount = vi.spyOn(design, 'unmount').mockImplementation((host) => {
        mountedContent.get(host)?.remove();
        mountedContent.delete(host);
    });

    onTestFinished(() => {
        univer.dispose();
        vi.restoreAllMocks();
    });

    return {
        injector,
        layout: injector.get(ILayoutService),
        lifecycle: injector.get(LifecycleService),
        parts: injector.get(IUIPartsService),
        unmount,
    };
}
