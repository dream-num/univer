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

import type { ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DesktopLogService, ILogService, Injector, LocaleService, LocaleType } from '@univerjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { ComponentManager } from '../../../../common/component-manager';
import { IconManager } from '../../../../common/icon-manager';
import enUS from '../../../../locale/en-US';
import zhCN from '../../../../locale/zh-CN';
import {
    ContextMenuHostService,
    IContextMenuHostService,
} from '../../../../services/contextmenu/contextmenu-host.service';
import { DesktopSidebarService } from '../../../../services/sidebar/desktop-sidebar.service';
import { ISidebarService } from '../../../../services/sidebar/sidebar.service';
import { RediProvider } from '../../../../utils/di';
import { Sidebar } from '../Sidebar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderWithDependencies(element: ReactElement) {
    const injector = new Injector();
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([LocaleService]);
    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    injector.add([ComponentManager]);
    injector.add([IconManager]);

    const result = render(
        <RediProvider value={{ injector }}>
            {element}
        </RediProvider>
    );

    return {
        ...result,
        injector,
        dispose: () => {
            result.unmount();
            injector.get(ISidebarService).close();
        },
    };
}

describe('Sidebar', () => {
    afterEach(() => {
        cleanup();
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
    });

    it('closes the active panel through the close button and reports the service state', () => {
        const rendered = renderWithDependencies(<Sidebar />);
        const sidebarService = rendered.injector.get(ISidebarService);
        let closes = 0;

        act(() => {
            sidebarService.open({
                id: 'inspector',
                header: { title: <span>Inspector</span> },
                children: { title: <span>Cell details</span> },
                onClose: () => {
                    closes += 1;
                },
            });
        });

        expect(sidebarService.visible).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Close sidebar' }));

        expect(sidebarService.visible).toBe(false);
        expect(closes).toBe(1);
        expect(screen.queryByText('Cell details')).toBeNull();
        expect(screen.queryByRole('complementary', { name: 'Sidebar panel' })).toBeNull();
        expect(rendered.container.querySelector('[data-u-comp="sidebar"]')?.getAttribute('aria-expanded')).toBe('false');
        rendered.dispose();
    });

    it('updates a translated title and controls without reopening the sidebar or moving focus', () => {
        const rendered = renderWithDependencies(<Sidebar />);
        const sidebarService = rendered.injector.get(ISidebarService);
        const localeService = rendered.injector.get(LocaleService);
        localeService.load({ [LocaleType.ZH_CN]: zhCN });
        act(() => {
            sidebarService.open({
                header: { title: 'ui.sidebar.panel' },
                children: { title: <input aria-label="Reply" /> },
            });
        });

        const reply = screen.getByRole('textbox', { name: 'Reply' });
        reply.focus();
        expect(screen.getByText('Sidebar panel')).toBeTruthy();

        act(() => localeService.setLocale(LocaleType.ZH_CN));
        expect(screen.getByText('侧边栏')).toBeTruthy();
        expect(screen.getByRole('button', { name: '关闭侧边栏' })).toBeTruthy();
        expect(document.activeElement).toBe(reply);

        act(() => localeService.setLocale(LocaleType.EN_US));
        expect(screen.getByText('Sidebar panel')).toBeTruthy();
        expect(document.activeElement).toBe(reply);
        rendered.dispose();
    });

    it('keeps the editor focused throughout a selection-triggered sidebar opening', () => {
        let blurCount = 0;
        const rendered = renderWithDependencies(
            <>
                <input aria-label="Editor" onBlur={() => { blurCount += 1; }} />
                <Sidebar />
            </>
        );
        const sidebarService = rendered.injector.get(ISidebarService);
        const editor = screen.getByRole('textbox', { name: 'Editor' });
        editor.focus();

        act(() => {
            sidebarService.open({
                id: 'inspector',
                autoFocus: false,
                header: { title: <span>Inspector</span> },
                children: { title: <span>Selection details</span> },
            });
        });

        const closeButton = screen.getByRole('button', { name: 'Close sidebar' });
        expect(document.activeElement).toBe(editor);
        expect(blurCount).toBe(0);

        closeButton.focus();
        fireEvent.keyDown(closeButton, { key: 'Escape' });
        expect(sidebarService.visible).toBe(false);
        expect(document.activeElement).toBe(editor);
        rendered.dispose();
    });

    it('restores the opener and removes closed content from keyboard navigation', () => {
        const rendered = renderWithDependencies(
            <>
                <button type="button">Open inspector</button>
                <Sidebar />
            </>
        );
        const sidebarService = rendered.injector.get(ISidebarService);
        const opener = screen.getByRole('button', { name: 'Open inspector' });
        opener.focus();

        act(() => {
            sidebarService.open({
                id: 'inspector',
                header: { title: <span>Inspector</span> },
                children: { title: <button type="button">Focusable content</button> },
            });
        });

        const closeButton = screen.getByRole('button', { name: 'Close sidebar' });
        expect(document.activeElement).toBe(closeButton);

        fireEvent.click(closeButton);

        expect(document.activeElement).toBe(opener);
        expect(screen.queryByRole('complementary', { name: 'Sidebar panel' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Focusable content' })).toBeNull();
        rendered.dispose();
    });

    it('does not restore the opener after another control claims focus', () => {
        const rendered = renderWithDependencies(
            <>
                <button type="button">Open inspector</button>
                <button type="button">Next control</button>
                <Sidebar />
            </>
        );
        const sidebarService = rendered.injector.get(ISidebarService);
        screen.getByRole('button', { name: 'Open inspector' }).focus();

        act(() => {
            sidebarService.open({ id: 'inspector' });
        });

        const nextControl = screen.getByRole('button', { name: 'Next control' });
        nextControl.focus();
        act(() => {
            sidebarService.close('inspector');
        });

        expect(document.activeElement).toBe(nextControl);
        rendered.dispose();
    });

    it('persists the clamped drag width in the sidebar service', () => {
        const rendered = renderWithDependencies(<Sidebar />);
        const sidebarService = rendered.injector.get(ISidebarService);

        act(() => {
            sidebarService.open({
                id: 'formatting',
                header: { title: <span>Formatting</span> },
                width: 384,
            });
        });

        const handle = screen.getByRole('separator', { name: 'Resize sidebar' });
        handle.setPointerCapture = () => undefined;
        handle.hasPointerCapture = () => false;
        const down = new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 0 });
        Object.defineProperty(down, 'isPrimary', { value: true });
        fireEvent(handle, down);
        fireEvent.pointerMove(handle, { pointerId: 1, buttons: 1, clientX: -960 });
        fireEvent.pointerUp(handle, { pointerId: 1, clientX: -960 });

        expect(sidebarService.width).toBe(800);
        fireEvent.keyDown(handle, { key: 'ArrowRight' });
        expect(sidebarService.width).toBe(780);
        expect(handle.getAttribute('aria-valuenow')).toBe('780');
        fireEvent.keyDown(handle, { key: 'Home' });
        expect(sidebarService.width).toBe(280);
        rendered.dispose();
    });
});
