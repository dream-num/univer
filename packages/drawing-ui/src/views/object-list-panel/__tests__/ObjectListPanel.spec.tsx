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

import { Injector, LocaleService, LocaleType } from '@univerjs/core';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { IObjectListPanelBaseProps } from '../ObjectListPanelBase';
import enUS from '../../../locale/en-US';
import zhCN from '../../../locale/zh-CN';
import { ObjectListPanel } from '../ObjectListPanel';

function CustomPanel({ labels }: IObjectListPanelBaseProps) {
    return <input aria-label={labels.search} placeholder={labels.descriptionPlaceholder} />;
}

it('supplies the active locale to a custom object list without remounting its input', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const injector = new Injector([[LocaleService]]);
    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS, [LocaleType.ZH_CN]: zhCN });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
        await act(async () => root.render(
            <RediContext.Provider value={{ injector }}>
                <ObjectListPanel
                    PanelComponent={CustomPanel}
                    items={[]}
                    selectedIds={[]}
                    onSelect={() => {}}
                    onSetVisible={() => {}}
                    onCommitName={() => {}}
                    onCommitDescription={() => {}}
                />
            </RediContext.Provider>
        ));
        const input = container.querySelector('input')!;
        expect(input.getAttribute('aria-label')).toBe(enUS['drawing-ui'].objectListPanel.search);
        input.value = 'Rectangle';
        await act(async () => localeService.setLocale(LocaleType.ZH_CN));
        expect(container.querySelector('input')).toBe(input);
        expect(input.value).toBe('Rectangle');
        expect(input.getAttribute('aria-label')).toBe(zhCN['drawing-ui'].objectListPanel.search);
        expect(input.placeholder).toBe(zhCN['drawing-ui'].objectListPanel.descriptionPlaceholder);
    } finally {
        await act(async () => root.unmount());
        injector.dispose();
        vi.unstubAllGlobals();
    }
});
