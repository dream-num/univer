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

import { LocaleService, LocaleType, Univer } from '@univerjs/core';
import { ContextMenuHostService, DesktopSidebarService, IContextMenuHostService, ISidebarService } from '@univerjs/ui';
import { expect, it, vi } from 'vitest';
import enUS from '../../locale/en-US';
import { ConditionalFormattingPanelController } from '../cf.panel.controller';

it('keeps the replacement panel visible when conditional formatting closes', () => {
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([ConditionalFormattingPanelController]);
    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    const controller = injector.get(ConditionalFormattingPanelController);
    const sidebar = injector.get(ISidebarService);
    let visiblePanel: string | undefined;
    const subscription = sidebar.sidebarOptions$.subscribe((options) => {
        visiblePanel = options.visible ? options.id : undefined;
    });

    vi.useFakeTimers();
    try {
        controller.openPanel();
        sidebar.close();
        sidebar.open({ id: 'inspector' });
        vi.runOnlyPendingTimers();

        expect(visiblePanel).toBe('inspector');
        expect(sidebar.visible).toBe(true);
    } finally {
        subscription.unsubscribe();
        univer.dispose();
        vi.useRealTimers();
    }
});
