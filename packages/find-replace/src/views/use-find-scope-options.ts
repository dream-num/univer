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

import { IContextService, LocaleService } from '@univerjs/core';
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../locale/types';
import { FindScope } from '../services/find-replace.service';

export function useFindScopeOptions() {
    const locale = useDependency(LocaleService);
    const context = useDependency(IContextService);
    const inSelection = useObservable(
        () => context.subscribeContextValue$('FIND_REPLACE_IN_SELECTION'),
        false,
        false,
        [context]
    );

    return [
        {
            value: FindScope.SUBUNIT,
            label: locale.t<LocaleKey>(inSelection
                ? 'find-replace.dialog.find-scope.selection'
                : 'find-replace.dialog.find-scope.current-sheet'),
        },
        { value: FindScope.UNIT, label: locale.t<LocaleKey>('find-replace.dialog.find-scope.workbook') },
    ];
}
