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
import { DOC_REVIEW_RIBBON_TAB } from '@univerjs/docs-ui';
import enUS from '@univerjs/docs-ui/locale/en-US';
import zhCN from '@univerjs/docs-ui/locale/zh-CN';
import { MenuManagerPosition } from '@univerjs/ui';
import { expect, it } from 'vitest';
import { StartAddCommentOperation } from '../../commands/operations/show-comment-panel.operation';
import { menuSchema } from '../schema';

it('localizes the Review tab when only the comments menu is installed', () => {
    const injector = new Injector([[LocaleService]]);
    try {
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS, [LocaleType.ZH_CN]: zhCN });
        const tab = menuSchema[MenuManagerPosition.RIBBON][DOC_REVIEW_RIBBON_TAB];
        expect(tab['doc.review.comments'][StartAddCommentOperation.id]).toMatchObject({ menuItemFactory: expect.any(Function) });
        locale.setLocale(LocaleType.EN_US);
        expect(locale.t(tab.title)).toBe('Review');
        locale.setLocale(LocaleType.ZH_CN);
        expect(locale.t(tab.title)).toBe('审阅');
    } finally {
        injector.dispose();
    }
});
