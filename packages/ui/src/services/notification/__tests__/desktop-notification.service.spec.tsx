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
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { Injector, LocaleService, LocaleType, ThemeService } from '@univerjs/core';
import { toast, Toaster } from '@univerjs/design';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { ComponentContainer } from '../../../views/components/ComponentContainer';
import { BuiltInUIPart, IUIPartsService, UIPartsService } from '../../parts/parts.service';
import { DesktopNotificationService } from '../desktop-notification.service';
import { INotificationService } from '../notification.service';

function mountEditor() {
    const injector = new Injector([
        [LocaleService],
        [ThemeService],
        [IUIPartsService, { useClass: UIPartsService }],
        [INotificationService, { useClass: DesktopNotificationService }],
    ]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: {} });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');

    const service = injector.get(INotificationService);
    const parts = injector.get(IUIPartsService).getComponents(BuiltInUIPart.GLOBAL);
    const view = render(<ComponentContainer components={parts} />);
    onTestFinished(() => injector.dispose());

    return { service, view: within(view.container), injector };
}

describe('DesktopNotificationService', () => {
    afterEach(() => {
        cleanup();
        toast.dismiss();
    });

    it('isolates active host toasts and notifications from each editor', () => {
        const host = within(render(<Toaster />).container);
        act(() => {
            toast('Host toast');
        });

        const first = mountEditor();
        const second = mountEditor();
        act(() => {
            first.service.show({ title: 'First editor', duration: Infinity });
            second.service.show({ title: 'Second editor', duration: Infinity });
        });

        expect(host.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Host toast']);
        expect(first.view.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['First editor']);
        expect(second.view.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Second editor']);

        act(() => first.injector.dispose());
        expect(first.view.queryByText('First editor')).toBeNull();
        expect(host.getByText('Host toast')).toBeTruthy();
        expect(second.view.getByText('Second editor')).toBeTruthy();
    });

    it('renders the notification action and closes the requested notification', () => {
        const { service, view } = mountEditor();
        const onClick = vi.fn((event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault());
        let conflict: IDisposable;
        act(() => {
            conflict = service.show({
                title: 'Conflict',
                content: 'Reload the page',
                type: 'error',
                duration: Infinity,
                closable: false,
                dismissible: false,
                action: { label: 'Reload', onClick },
                classNames: { actionButton: 'reload-action' },
            });
        });
        const action = view.getByRole('button', { name: 'Reload' });
        expect(view.getByText('Reload the page')).toBeTruthy();
        expect(action.classList.contains('reload-action')).toBe(true);
        fireEvent.click(action);
        expect(onClick).toHaveBeenCalledOnce();

        act(() => {
            service.show({ title: 'Other notification' });
        });
        act(() => conflict.dispose());
        expect(view.queryByText('Conflict')).toBeNull();
        expect(view.getByText('Other notification')).toBeTruthy();
    });
});
