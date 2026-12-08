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

import type { ReactElement, ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DesktopLogService, ILogService, Injector, LocaleService, LocaleType } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComponentManager } from '../../../../common/component-manager';
import { IconManager } from '../../../../common/icon-manager';
import enUS from '../../../../locale/en-US';
import {
    ContextMenuHostService,
    IContextMenuHostService,
} from '../../../../services/contextmenu/contextmenu-host.service';
import { DesktopSidebarService } from '../../../../services/sidebar/desktop-sidebar.service';
import { ISidebarService } from '../../../../services/sidebar/sidebar.service';
import { RediProvider } from '../../../../utils/di';
import { MobileSidebar } from '../MobileSidebar';
import { Sidebar } from '../Sidebar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function SidebarContentProbe({ onRender }: { onRender: () => void }) {
    onRender();
    return <input aria-label="Registered sidebar draft" defaultValue="Initial draft" />;
}

function renderWithDependencies(element: ReactElement) {
    const injector = new Injector();
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([LocaleService]);
    injector.get(LocaleService).load({ [LocaleType.EN_US]: enUS });
    injector.get(LocaleService).setLocale(LocaleType.EN_US);
    injector.add([ComponentManager]);
    injector.add([IconManager]);

    const dependencies = { injector };
    const result = render(element, {
        wrapper: ({ children }: { children: ReactNode }) => (
            <RediProvider value={dependencies}>{children}</RediProvider>
        ),
    });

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

    it.each([
        { name: 'desktop', Component: Sidebar },
        { name: 'mobile', Component: MobileSidebar },
    ])('keeps registered $name content stable on parent renders and refreshes translated labels', ({ Component }) => {
        const rendered = renderWithDependencies(<Component />);
        try {
            const locale = rendered.injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: { test: { title: 'Review' } }, [LocaleType.ZH_CN]: { test: { title: '审阅' } } });
            const onRender = vi.fn();
            rendered.injector.get(ComponentManager).register('sidebar-content-probe', SidebarContentProbe);
            act(() => rendered.injector.get(ISidebarService).open({
                header: { title: 'test.title' },
                children: { label: { name: 'sidebar-content-probe', props: { onRender } } },
            }));
            const input = screen.getByRole('textbox', { name: 'Registered sidebar draft' });
            fireEvent.change(input, { target: { value: 'Unsaved draft' } });
            const renderCount = onRender.mock.calls.length;
            expect(renderCount).toBeGreaterThan(0);
            rendered.rerender(<Component />);
            expect(onRender).toHaveBeenCalledTimes(renderCount);

            act(() => locale.setLocale(LocaleType.ZH_CN));
            expect(screen.queryByText('Review')).toBeNull();
            expect(screen.getByText('审阅')).toBeTruthy();
            expect(screen.getByRole('textbox', { name: 'Registered sidebar draft' })).toBe(input);
            expect((input as HTMLInputElement).value).toBe('Unsaved draft');
        } finally {
            rendered.dispose();
        }
    });

    it('translates an open title on locale changes without remounting its content', () => {
        const rendered = renderWithDependencies(<Sidebar />);
        try {
            const locale = rendered.injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: { test: { title: 'Review' } }, [LocaleType.ZH_CN]: { test: { title: '审阅' } } });
            act(() => rendered.injector.get(ISidebarService).open({ header: { title: 'test.title' }, children: { title: <input aria-label="Draft" defaultValue="Unsaved text" /> } }));
            const input = screen.getByRole('textbox', { name: 'Draft' });
            expect(screen.getByText('Review')).toBeTruthy();
            act(() => locale.setLocale(LocaleType.ZH_CN));
            expect(screen.queryByText('Review')).toBeNull();
            expect(screen.getByText('审阅')).toBeTruthy();
            expect(screen.getByRole('textbox', { name: 'Draft' })).toBe(input);
            expect((input as HTMLInputElement).value).toBe('Unsaved text');
        } finally {
            rendered.dispose();
        }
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
        expect(screen.queryByRole('complementary', { name: 'Sidebar panel' })).toBeNull();
        expect(rendered.container.querySelector('[data-u-comp="sidebar"]')?.getAttribute('aria-expanded')).toBe('false');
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
