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

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ConfigProvider, MobileDropdown } from '@univerjs/design';
import enUS from '@univerjs/design/locale/en-US';
import { createElement, useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MobileDrawerOpenMode } from '../MobileDrawer';
import { MobileDrawer, resolveMobileDrawerRelease } from '../MobileDrawer';
import { MobileDrawerCoordinatorProvider } from '../MobileDrawerCoordinator';

function DrawerLayer(props: {
    label: string;
    mode?: MobileDrawerOpenMode;
    onClose: () => void;
}) {
    const layerRef = useRef<HTMLDivElement>(null);

    return createElement('div', { ref: layerRef }, createElement(MobileDrawer, {
        layerRef,
        role: 'dialog',
        ariaLabel: props.label,
        snap: 'compact',
        expandLabel: props.label,
        collapseLabel: props.label,
        onSnapChange: vi.fn(),
        onClose: props.onClose,
        openMode: props.mode,
    }, props.label));
}

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('mobile drawer snap behavior', () => {
    it.each([false, true])('fits dialog content with a viewport height limit (dynamic viewport: %s)', (dynamicViewport) => {
        vi.stubGlobal('CSS', { supports: () => dynamicViewport });
        const onConfirm = vi.fn();
        const { container } = render(
            <MobileDrawer
                autoHeight
                snap="expanded"
                expandLabel="Expand drawer"
                collapseLabel="Collapse drawer"
                onSnapChange={vi.fn()}
                onClose={vi.fn()}
                header={<h2>Permission required</h2>}
                footer={<button type="button" onClick={onConfirm}>OK</button>}
            >
                <p>This range is protected.</p>
            </MobileDrawer>
        );
        expect(container.querySelector('section')?.style.height).toBe('auto');
        expect(container.querySelector('section')?.style.maxHeight).toBe(dynamicViewport ? '60dvh' : '60vh');
        expect(screen.queryByRole('button', { name: 'Collapse drawer' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(onConfirm).toHaveBeenCalledOnce();
    });

    it.each(['canvas', 'modal'] as const)('coordinates nested %s menus without changing the other layout', (layout) => {
        vi.stubGlobal('CSS', { supports: () => false });
        const app = (open: boolean) => (
            <ConfigProvider locale={enUS.design} mountContainer={document.body}>
                <MobileDrawer
                    snap="compact"
                    expandLabel="Expand"
                    collapseLabel="Collapse"
                    onSnapChange={vi.fn()}
                    onClose={vi.fn()}
                    layout={layout}
                >
                    <button type="button">Canvas action</button>
                    <MobileDropdown open={open} overlay={<input aria-label="Option" />}>
                        <button type="button">Trigger</button>
                    </MobileDropdown>
                </MobileDrawer>
            </ConfigProvider>
        );
        const view = render(app(false));
        const action = screen.getByRole('button', { name: 'Canvas action' });
        action.focus();
        view.rerender(app(true));
        const dialog = screen.getByRole('dialog');
        if (layout === 'canvas') {
            expect(dialog.style.height).toBe('40vh');
            expect(document.activeElement).toBe(action);
            expect(document.body.style.pointerEvents).not.toBe('none');
        } else {
            expect(dialog.style.height).toBe('');
            expect(dialog.style.maxHeight).toBe('80vh');
            expect(dialog.contains(document.activeElement)).toBe(true);
        }
        view.rerender(app(false));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.body.style.pointerEvents).not.toBe('none');
        if (layout === 'canvas') {
            expect(document.activeElement).toBe(action);
        }
    });

    it('falls back to viewport height units when dynamic viewport units are unavailable', () => {
        vi.stubGlobal('CSS', { supports: () => false });
        const { container } = render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange: vi.fn(),
            onClose: vi.fn(),
        }, 'Drawer content'));

        expect(container.querySelector('section')?.style.height).toBe('40vh');
    });

    it('keeps the drawer anchored and adds keyboard space only to its scroll area', () => {
        vi.stubGlobal('CSS', { supports: () => false });
        vi.stubGlobal('innerHeight', 768);
        vi.stubGlobal('visualViewport', {
            height: 448,
            offsetTop: 0,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
        const { container, rerender } = render(
            <ConfigProvider
                mountContainer={document.body}
                mobileKeyboardViewport={{ top: 0, bottom: 448, height: 448, stableHeight: 768 }}
            >
                <MobileDrawer
                    snap="compact"
                    expandLabel="Expand drawer"
                    collapseLabel="Collapse drawer"
                    onSnapChange={vi.fn()}
                    onClose={vi.fn()}
                    floatingActions={<button type="button">Floating action</button>}
                >
                    Drawer content
                </MobileDrawer>
            </ConfigProvider>
        );

        const drawer = container.querySelector('section');
        expect(drawer?.style.bottom).toBe('');
        expect(drawer?.style.height).toBe('40vh');
        expect(drawer?.style.maxHeight).toBe('');
        expect(screen.getByText('Drawer content').style.paddingBottom).toContain('320px');
        expect(screen.getByRole('button', { name: 'Floating action' }).parentElement?.style.bottom)
            .toBe('calc(12px + 40vh)');

        rerender(
            <ConfigProvider mountContainer={document.body} mobileKeyboardViewport={{ top: 0, bottom: 448, height: 448, stableHeight: 768 }}>
                <MobileDrawer
                    snap="expanded"
                    expandLabel="Expand drawer"
                    collapseLabel="Collapse drawer"
                    onSnapChange={vi.fn()}
                    onClose={vi.fn()}
                    footer={<button type="button">Confirm</button>}
                >
                    Drawer content
                </MobileDrawer>
            </ConfigProvider>
        );
        expect(screen.getByRole('button', { name: 'Confirm' }).closest('section')?.style.bottom).toBe('320px');
        expect(drawer?.style.maxHeight).toBe('448px');
    });

    it('supports expand, collapse, restore, and close gestures', () => {
        expect(resolveMobileDrawerRelease({ snap: 'compact', deltaY: -40, durationMs: 300, percent: 45 })).toBe('expanded');
        expect(resolveMobileDrawerRelease({ snap: 'expanded', deltaY: 40, durationMs: 300, percent: 75 })).toBe('compact');
        expect(resolveMobileDrawerRelease({ snap: 'compact', deltaY: 8, durationMs: 300, percent: 39 })).toBe('compact');
        expect(resolveMobileDrawerRelease({ snap: 'compact', deltaY: 80, durationMs: 500, percent: 31 })).toBe('closed');
        expect(resolveMobileDrawerRelease({ snap: 'compact', deltaY: 120, durationMs: 150, percent: 25 })).toBe('closed');
    });

    it('expands when the handle is dragged upward', () => {
        const onSnapChange = vi.fn();
        const onClose = vi.fn();
        const { container } = render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange,
            onClose,
        }, 'Drawer content'));
        const handle = screen.getByRole('button', { name: 'Expand drawer' });

        fireEvent.pointerDown(handle, { pointerId: 1, clientY: 600 });
        fireEvent.pointerMove(handle, { pointerId: 1, clientY: 500 });
        expect(container.querySelector('section')?.style.height).not.toBe('40dvh');
        fireEvent.pointerUp(handle, { pointerId: 1, clientY: 500 });

        expect(onSnapChange).toHaveBeenCalledWith('expanded');
        expect(onClose).not.toHaveBeenCalled();
    });

    it('cancels without changing the drawer when the pointer has not moved', () => {
        const onSnapChange = vi.fn();
        const onClose = vi.fn();
        render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange,
            onClose,
        }, 'Drawer content'));
        const handle = screen.getByRole('button', { name: 'Expand drawer' });

        expect(handle.classList.contains('univer-touch-none')).toBe(true);
        expect(handle.style.touchAction).toBe('none');
        fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
        fireEvent.pointerCancel(handle, { pointerId: 1, clientY: 0 });

        expect(onSnapChange).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('settles an active drag at the last pointer position when the pointer is cancelled', () => {
        const onSnapChange = vi.fn();
        const onClose = vi.fn();
        render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange,
            onClose,
        }, 'Drawer content'));
        const handle = screen.getByRole('button', { name: 'Expand drawer' });

        fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
        fireEvent.pointerMove(handle, { pointerId: 1, clientY: 650 });
        fireEvent.pointerCancel(handle, { pointerId: 1, clientY: 0 });

        expect(onClose).toHaveBeenCalledOnce();
        expect(onSnapChange).not.toHaveBeenCalled();
    });

    it('closes when the compact handle is flicked downward', () => {
        const onSnapChange = vi.fn();
        const onClose = vi.fn();
        render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange,
            onClose,
        }, 'Drawer content'));
        const handle = screen.getByRole('button', { name: 'Expand drawer' });

        fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
        fireEvent.pointerMove(handle, { pointerId: 1, clientY: 650 });
        fireEvent.pointerUp(handle, { pointerId: 1, clientY: 650 });

        expect(onClose).toHaveBeenCalledOnce();
        expect(onSnapChange).not.toHaveBeenCalled();
    });

    it('closes from a touch gesture without relying on pointer events', () => {
        const onSnapChange = vi.fn();
        const onClose = vi.fn();
        render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange,
            onClose,
        }, 'Drawer content'));
        const handle = screen.getByRole('button', { name: 'Expand drawer' });

        fireEvent.touchStart(handle, { touches: [{ clientY: 500 }] });
        fireEvent.touchMove(handle, { touches: [{ clientY: 570 }] });
        fireEvent.touchEnd(handle, { changedTouches: [{ clientY: 570 }] });

        expect(onClose).toHaveBeenCalledOnce();
        expect(onSnapChange).not.toHaveBeenCalled();
    });

    it('closes the active drawer and suspended parents when another root drawer opens', () => {
        const closeParent = vi.fn();
        const closeChild = vi.fn();

        render(createElement(MobileDrawerCoordinatorProvider, null, createElement(DrawerLayer, { label: 'Parent drawer', onClose: closeParent }), createElement(DrawerLayer, {
            label: 'Child drawer',
            mode: 'push',
            onClose: closeChild,
        }), createElement(DrawerLayer, { label: 'Replacement drawer', onClose: vi.fn() })));

        expect(closeParent).toHaveBeenCalledOnce();
        expect(closeChild).toHaveBeenCalledOnce();
        expect(screen.queryByRole('dialog', { name: 'Parent drawer' })).toBeNull();
        expect(screen.queryByRole('dialog', { name: 'Child drawer' })).toBeNull();
        expect(screen.queryByRole('dialog', { name: 'Replacement drawer' })).not.toBeNull();
    });

    it('restores a parent drawer after a pushed drawer closes', () => {
        const closeParent = vi.fn();
        const closeChild = vi.fn();

        render(createElement(MobileDrawerCoordinatorProvider, null, createElement(DrawerLayer, { label: 'Parent drawer', onClose: closeParent }), createElement(DrawerLayer, {
            label: 'Child drawer',
            mode: 'push',
            onClose: closeChild,
        })));

        expect(closeParent).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog', { name: 'Parent drawer' })).toBeNull();
        expect(screen.queryByRole('dialog', { name: 'Child drawer' })).not.toBeNull();

        const childHandle = screen.getByRole('button', { name: 'Child drawer' });
        fireEvent.pointerDown(childHandle, { pointerId: 1, clientY: 500 });
        fireEvent.pointerMove(childHandle, { pointerId: 1, clientY: 650 });
        fireEvent.pointerUp(childHandle, { pointerId: 1, clientY: 650 });

        expect(closeChild).toHaveBeenCalledOnce();
        expect(screen.queryByRole('dialog', { name: 'Parent drawer' })).not.toBeNull();
        expect(screen.queryByRole('dialog', { name: 'Child drawer' })).toBeNull();
    });

    it('dismisses a non-dialog drawer with Escape only when it opts in', () => {
        const onClose = vi.fn();
        const renderDrawer = (closeOnEscape?: boolean) => render(createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange: vi.fn(),
            onClose,
            closeOnEscape,
        }, createElement('button', { type: 'button' }, 'Drawer action')));

        const first = renderDrawer();
        fireEvent.keyDown(screen.getByRole('button', { name: 'Drawer action' }), { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
        first.unmount();

        renderDrawer(true);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Drawer action' }), { key: 'Escape' });
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('ignores Escape from outside an opted-in drawer and from prevented events', () => {
        const onClose = vi.fn();
        render(createElement('div', null, createElement('button', { type: 'button' }, 'Outside action'), createElement(MobileDrawer, {
            snap: 'compact',
            expandLabel: 'Expand drawer',
            collapseLabel: 'Collapse drawer',
            onSnapChange: vi.fn(),
            onClose,
            closeOnEscape: true,
        }, createElement('button', { type: 'button' }, 'Drawer action'))));

        fireEvent.keyDown(screen.getByRole('button', { name: 'Outside action' }), { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();

        const action = screen.getByRole('button', { name: 'Drawer action' });
        action.addEventListener('keydown', (event) => event.preventDefault());
        fireEvent.keyDown(action, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
    });
});
