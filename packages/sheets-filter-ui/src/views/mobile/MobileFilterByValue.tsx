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
import { Input, resetButtonClassName, Tree } from '@univerjs/design';
import { CloseIcon, SearchIcon } from '@univerjs/icons';
import { useDependency, useObservable } from '@univerjs/ui';
import { useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { ByValuesModel, IFilterByValueWithTreeItem } from '../../services/sheets-filter-panel.service';
import { FilterValueSelectionActions } from '../components/FilterValueSelectionActions';

function extractCheckedKeys(items: IFilterByValueWithTreeItem[]): string[] {
    let checkedKeys: string[] = [];
    items.forEach((item) => {
        if (item.checked) {
            checkedKeys.push(item.key);
        }
        if (item.children) {
            checkedKeys = checkedKeys.concat(extractCheckedKeys(item.children));
        }
    });
    return checkedKeys;
}

export function MobileFilterByValue(props: { model: ByValuesModel }) {
    const { model } = props;
    const localeService = useDependency(LocaleService);
    const localeTag = getIntlLocaleTag(localeService.getCurrentLocale());
    const [searching, setSearching] = useState(false);
    const searchText = useObservable(model.searchString$, '', true);
    const items = useObservable(model.filterItems$, [], true);
    const searchLabel = localeService.t<LocaleKey>('sheets-filter-ui.panel.search-placeholder');

    return (
        <div data-u-comp="mobile-sheets-filter-by-values" className="univer-flex univer-min-h-full univer-flex-col">
            <div
                className="
                  univer-flex univer-min-h-14 univer-flex-wrap univer-items-center univer-border-0 univer-border-b
                  univer-border-solid univer-border-gray-200
                  dark:!univer-border-gray-700
                  [&_button]:univer-min-h-12 [&_button]:univer-border-0 [&_button]:univer-px-2
                "
            >
                {searching && (
                    <div className="univer-flex univer-w-full univer-items-center univer-gap-2 univer-ps-2">
                        <Input
                            autoFocus
                            className="univer-flex-1"
                            value={searchText}
                            aria-label={searchLabel}
                            placeholder={searchLabel}
                            onChange={(value) => model.setSearchString(value)}
                            size="small"
                        />
                        <button
                            type="button"
                            aria-label={localeService.t<LocaleKey>('sheets-filter-ui.panel.cancel')}
                            className={`
                              ${resetButtonClassName}
                              univer-flex univer-size-12 univer-items-center univer-justify-center
                            `}
                            onClick={() => {
                                model.setSearchString('');
                                setSearching(false);
                            }}
                        >
                            <CloseIcon className="univer-size-5" />
                        </button>
                    </div>
                )}
                <FilterValueSelectionActions model={model} items={items} />
                {!searching && (
                    <button
                        type="button"
                        aria-label={searchLabel}
                        className={`
                          ${resetButtonClassName}
                          univer-flex univer-size-12 univer-items-center univer-justify-center
                        `}
                        onClick={() => setSearching(true)}
                    >
                        <SearchIcon className="univer-size-6" />
                    </button>
                )}
            </div>
            {model.isDateGroupReadOnly && <p dir="auto" role="note">{localeService.t<LocaleKey>('sheets-filter-ui.panel.unsupported-calendar')}</p>}
            <div className="univer-min-h-0 univer-flex-1 univer-px-1 univer-py-2">
                <Tree
                    data={items}
                    defaultExpandAll={false}
                    valueGroup={extractCheckedKeys(items)}
                    onChange={(node) => model.onFilterCheckToggled(node as IFilterByValueWithTreeItem)}
                    defaultCache={model.treeMapCache}
                    itemHeight={48}
                    treeNodeClassName="univer-h-12 univer-text-base univer-text-gray-900 dark:!univer-text-gray-0"
                    attachRender={(item) => (
                        <span
                            dir="auto"
                            className="
                              univer-flex univer-flex-1 univer-justify-end univer-px-1 univer-text-sm
                              univer-tabular-nums univer-text-gray-500
                              dark:!univer-text-gray-300
                            "
                        >
                            {`(${(item.count ?? 0).toLocaleString(localeTag)})`}
                        </span>
                    )}
                />
            </div>
        </div>
    );
}
