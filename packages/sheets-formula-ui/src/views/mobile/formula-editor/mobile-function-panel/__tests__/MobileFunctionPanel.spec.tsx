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
import { UniverFormulaEnginePlugin } from '@univerjs/engine-formula';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MobileFunctionPanel } from '../MobileFunctionPanel';

it('keeps the category selection and refreshes function summaries and open details on a locale change', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const univer = new Univer();
    univer.registerPlugin(UniverFormulaEnginePlugin);
    const injector = univer.__getInjector();
    const localeService = injector.get(LocaleService);
    localeService.load({
        [LocaleType.EN_US]: {
            'sheets-formula-ui': { functionType: { math: 'Math & trig' }, mobileFunction: { details: 'Details' } },
            'engine-formula': { functionList: { ABS: { abstract: 'Absolute value', description: 'Return an absolute value.' } } },
        },
        [LocaleType.ZH_CN]: {
            'sheets-formula-ui': { functionType: { math: '数学与三角函数' }, mobileFunction: { details: 'Details' } },
            'engine-formula': { functionList: { ABS: { abstract: '绝对值', description: '返回数字的绝对值。' } } },
        },
    });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    const root = createRoot(document.createElement('div'));
    try {
        await act(async () => root.render(
            <RediContext.Provider value={{ injector }}>
                <MobileFunctionPanel open onClose={() => {}} onInsert={() => {}} />
            </RediContext.Provider>
        ));
        const math = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'Math & trig')!;
        await act(async () => math.click());
        expect(math.getAttribute('aria-pressed')).toBe('true');
        await act(async () => localeService.setLocale(LocaleType.ZH_CN));
        expect(math.textContent).toBe('数学与三角函数');
        expect(math.getAttribute('aria-pressed')).toBe('true');
        const row = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'ABS绝对值')!;
        const detailsButton = row.parentElement!.querySelectorAll('button')[1];
        await act(async () => detailsButton.click());
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain('返回数字的绝对值。');
        await act(async () => localeService.setLocale(LocaleType.EN_US));
        const dialog = document.querySelector('[role="dialog"]')!;
        expect(dialog.textContent).toContain('ABS');
        expect(dialog.textContent).toContain('Return an absolute value.');
    } finally {
        await act(async () => root.unmount());
        univer.dispose();
        vi.unstubAllGlobals();
    }
});
