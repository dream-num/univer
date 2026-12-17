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
import { Injector } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextMenuHostService, IContextMenuHostService } from '../../contextmenu/contextmenu-host.service';
import { DesktopSidebarService } from '../desktop-sidebar.service';
import { ISidebarService } from '../sidebar.service';

const injectors: Injector[] = [];

function createInjector(): Injector {
    const injector = new Injector();
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injectors.push(injector);
    return injector;
}

describe('DesktopSidebarService', () => {
    afterEach(() => {
        injectors.splice(0).forEach((injector) => injector.dispose());
        vi.unstubAllGlobals();
    });

    it('opens and closes the requested sidebar panel', () => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(1);
            return 1;
        });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const injector = createInjector();
        const service = injector.get(ISidebarService);
        const snapshots: unknown[] = [];
        const opened: string[] = [];
        const closed: string[] = [];
        const sub = service.sidebarOptions$.subscribe((value) => snapshots.push(value));

        service.open({ id: 'inspector', onOpen: () => opened.push('inspector'), onClose: (id) => closed.push(id ?? '') });
        service.close('inspector');

        expect(service.visible).toBe(false);
        expect(opened).toEqual(['inspector']);
        expect(closed).toEqual(['']);
        expect(snapshots).toMatchObject([{ id: 'inspector', visible: true }, { id: 'inspector', visible: false }]);
        sub.unsubscribe();
    });

    it('keeps the published panel state independent of caller mutations', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const service = createInjector().get(ISidebarService);
        const children = { label: 'Inspector' };
        service.open({ id: 'inspector', children });
        const opened = service.options;

        children.label = 'Other';
        expect(Reflect.set(opened, 'visible', false)).toBe(false);
        expect(service.visible).toBe(true);
        expect(service.options.children?.label).toBe('Inspector');

        service.close();
        expect(opened.visible).toBe(true);
        expect(service.visible).toBe(false);
    });

    it('keeps a replacement panel open when the previous handle is disposed, even for the same id', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const service = createInjector().get(ISidebarService);
        const first = service.open({ id: 'inspector' });
        const closed: string[] = [];
        const second = service.open({ id: 'inspector', onClose: () => closed.push('second') });

        first.dispose();
        expect(service.visible).toBe(true);
        expect(closed).toEqual([]);

        service.close();
        second.dispose();
        expect(closed).toEqual(['second']);
    });

    it('keeps a panel opened by a close observer dismissible through its own handle', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const service = createInjector().get(ISidebarService);
        const first = service.open({ id: 'inspector' });
        let replacement: IDisposable | undefined;
        const sub = service.sidebarOptions$.subscribe(({ visible }) => {
            if (!visible) {
                replacement = service.open({ id: 'inspector' });
            }
        });

        first.dispose();
        sub.unsubscribe();
        expect(service.visible).toBe(true);

        replacement?.dispose();
        expect(service.visible).toBe(false);
    });

    it('dismisses menus before publishing an opened panel, but preserves them when the panel closes', () => {
        vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const injector = createInjector();
        const service = injector.get(ISidebarService);
        const menuHost = injector.get(IContextMenuHostService);
        const hide = vi.fn();
        menuHost.registerMenu('format', hide);
        const activeMenus: Array<string | null> = [];
        service.sidebarOptions$.subscribe(() => activeMenus.push(menuHost.activeMenuId));

        menuHost.activateMenu('format');
        service.open({ id: 'format-panel' });
        expect(hide).toHaveBeenCalledExactlyOnceWith(false);
        expect(activeMenus).toEqual([null]);

        menuHost.activateMenu('format');
        service.close();
        expect(hide).toHaveBeenCalledTimes(1);
        expect(menuHost.activeMenuId).toBe('format');
    });

    it('ignores close requests for a different sidebar id', () => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(1);
            return 1;
        });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const injector = createInjector();
        const service = injector.get(ISidebarService);

        service.open({ id: 'inspector' });
        service.close('other');

        expect(service.visible).toBe(true);
    });
});
