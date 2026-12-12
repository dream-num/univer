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

/**
 * @vitest-environment jsdom
 */

import type { IDisposable } from '@univerjs/core';
import type { ComponentType } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import {
    ContextService,
    DesktopLogService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    LocaleService,
    LocaleType,
    ThemeService,
    UniverInstanceService,
} from '@univerjs/core';
import designEnUS from '@univerjs/design/locale/en-US';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../../locale/en-US';
import { BuiltInUIPart, IUIPartsService, UIPartsService } from '../../../services/parts/parts.service';
import { ISidebarService } from '../../../services/sidebar/sidebar.service';
import { ThemeSwitcherService } from '../../../services/theme-switcher/theme-switcher.service';
import { IWorkbenchService, WorkbenchService } from '../../../services/workbench/workbench.service';
import { connectInjector } from '../../../utils/di';
import { DesktopWorkbenchContent } from '../Workbench';

function FloatingMenuItem() {
    return <button type="button" autoFocus>Menu action</button>;
}

describe('DesktopWorkbenchContent lifecycle', () => {
    afterEach(cleanup);

    it('commits startup parts before reporting Ready without unmounting content for later skeletons', async () => {
        const lifecycle$ = new BehaviorSubject(LifecycleStages.Starting);
        const lifecycleService = {
            lifecycle$: lifecycle$.asObservable(),
            stage: LifecycleStages.Starting,
        };
        const injector = new Injector([
            [LifecycleService, { useValue: lifecycleService }],
            [LocaleService],
            [ThemeService, {
                useValue: {
                    currentTheme$: of({}),
                    darkMode$: of(false),
                    darkMode: false,
                },
            }],
            [ThemeSwitcherService, { useValue: { injectThemeToHead: () => {} } }],
            [IConfigService, { useValue: { getConfig: () => ({ popupRootId: 'test-popup-root' }) } }],
            [IContextService, { useClass: ContextService }],
            [ILogService, { useClass: DesktopLogService }],
            [IUniverInstanceService, { useClass: UniverInstanceService }],
            [IUIPartsService, { useClass: UIPartsService }],
            [IWorkbenchService, { useClass: WorkbenchService }],
            [ISidebarService, {
                useValue: {
                    sidebarOptions$: of(null),
                    scrollEvent$: new Subject<Event>(),
                    visible: false,
                    close: () => {},
                    setContainer: () => {},
                    setWidth: () => {},
                },
            }],
        ]);
        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: { ...designEnUS, ...enUS } });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        injector.get(IUIPartsService).registerComponent(BuiltInUIPart.FLOATING, () => FloatingMenuItem);
        const ConnectedWorkbench = connectInjector(DesktopWorkbenchContent, injector) as ComponentType<{
            mountContainer: HTMLElement;
            contextMenu: boolean;
            onRendered: (containerElement: HTMLElement) => void;
        }>;
        const mountContainer = document.createElement('div');
        const initialHeaderValues: Array<string | undefined> = [];
        const onRendered = vi.fn(() => {
            initialHeaderValues.push(document.querySelector<HTMLInputElement>('[data-testid="startup-name-box"]')?.value);
        });
        const result = render(
            <ConnectedWorkbench
                mountContainer={mountContainer}
                contextMenu={false}
                onRendered={onRendered}
            />
        );

        expect(document.activeElement).toBe(result.getByRole('button', { name: 'Menu action' }));
        expect(result.container.querySelector('[aria-busy="true"]')).not.toBeNull();
        expect(result.container.querySelector('[data-u-comp="workbench-layout"]')).not.toBeNull();
        expect(onRendered).not.toHaveBeenCalled();

        await act(async () => {
            injector.get(IUIPartsService).registerComponent(BuiltInUIPart.HEADER, () =>
                () => <input data-testid="startup-name-box" value="C12" readOnly />);
            lifecycleService.stage = LifecycleStages.Ready;
            lifecycle$.next(LifecycleStages.Ready);
            await Promise.resolve();
        });

        expect(result.container.querySelector('[aria-busy="true"]')).toBeNull();
        expect(result.container.querySelector('[data-u-comp="workbench-layout"]')).not.toBeNull();
        expect(onRendered).toHaveBeenCalledTimes(1);
        expect(initialHeaderValues).toEqual(['C12']);

        lifecycleService.stage = LifecycleStages.Rendered;
        act(() => lifecycle$.next(LifecycleStages.Rendered));

        expect(onRendered).toHaveBeenCalledTimes(1);

        const workbenchService = injector.get(IWorkbenchService);
        let loadingToken!: IDisposable;
        act(() => {
            loadingToken = workbenchService.acquireSkeleton();
        });

        expect(result.container.querySelector('[aria-busy="true"]')).not.toBeNull();
        expect(result.container.querySelector('[data-u-comp="workbench-layout"]')).not.toBeNull();

        act(() => loadingToken.dispose());

        expect(result.container.querySelector('[aria-busy="true"]')).toBeNull();
        expect(result.container.querySelector('[data-u-comp="workbench-layout"]')).not.toBeNull();
        result.unmount();
        injector.dispose();
    });
});
