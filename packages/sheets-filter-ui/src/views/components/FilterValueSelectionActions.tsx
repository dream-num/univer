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

import { getIntlLocaleTag, LocaleService } from '@univerjs/core';
import { Button } from '@univerjs/design';
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../../locale/types';
import type { ByValuesModel, IFilterByValueWithTreeItem } from '../../services/sheets-filter-panel.service';
import { statisticFilterByValueItems } from '../../models/utils';

interface IFilterValueSelectionActionsProps {
    model: ByValuesModel;
    items: IFilterByValueWithTreeItem[];
}

export function FilterValueSelectionActions({ model, items }: IFilterValueSelectionActionsProps) {
    const localeService = useDependency(LocaleService);
    const localeTag = getIntlLocaleTag(localeService.getCurrentLocale());
    const { checked, unchecked } = statisticFilterByValueItems(items);
    const searchText = useObservable(model.searchString$, '', true);

    return (
        <div
            className="
              univer-flex univer-min-w-0 univer-flex-1 univer-flex-wrap univer-items-center univer-justify-between
              univer-gap-x-2
            "
        >
            <div className="univer-flex univer-flex-wrap univer-items-center univer-gap-x-1">
                <Button variant="text" size="small" disabled={!items.length} onClick={() => model.onCheckAllToggled(true)}>
                    {localeService.t<LocaleKey>('sheets-filter-ui.panel.select-all')}
                </Button>
                <Button variant="text" size="small" disabled={!items.length || model.isDateGroupReadOnly} onClick={() => model.onCheckAllToggled(false)}>
                    {localeService.t<LocaleKey>('sheets-filter-ui.panel.clear-selection')}
                </Button>
            </div>
            <span
                role="status"
                dir="auto"
                className="
                  univer-text-xs univer-tabular-nums univer-text-gray-500
                  dark:!univer-text-gray-300
                "
            >
                {localeService.t<LocaleKey>(
                    'sheets-filter-ui.panel.selection-count',
                    checked.toLocaleString(localeTag),
                    (checked + unchecked).toLocaleString(localeTag)
                )}
            </span>
            {searchText && !model.isDateGroupReadOnly && (
                <div className="univer-flex univer-w-full univer-flex-wrap univer-items-center univer-gap-1">
                    <span
                        dir="auto"
                        className="
                          univer-w-full univer-text-xs univer-text-gray-500
                          dark:!univer-text-gray-300
                        "
                    >
                        {localeService.t<LocaleKey>('sheets-filter-ui.panel.search-replace-description')}
                    </span>
                    <Button variant="text" size="small" onClick={() => model.applySearchSelection(false)}>
                        {localeService.t<LocaleKey>('sheets-filter-ui.panel.replace-search-selection')}
                    </Button>
                    <Button variant="text" size="small" onClick={() => model.applySearchSelection(true)}>
                        {localeService.t<LocaleKey>('sheets-filter-ui.panel.append-search-selection')}
                    </Button>
                </div>
            )}
        </div>
    );
}
