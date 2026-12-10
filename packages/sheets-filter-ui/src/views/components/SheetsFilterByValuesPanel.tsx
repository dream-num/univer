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

import { LocaleService } from '@univerjs/core';
import { borderClassName, Button, clsx, Input, Tree } from '@univerjs/design';
import { useDependency, useObservable } from '@univerjs/ui';
import { useCallback } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { ByValuesModel, IFilterByValueWithTreeItem } from '../../services/sheets-filter-panel.service';
import { FilterValueSelectionActions } from './FilterValueSelectionActions';

/**
 * Filter by values.
 */
export function FilterByValue(props: { model: ByValuesModel }) {
    const { model } = props;

    const localeService = useDependency(LocaleService);

    const searchText = useObservable(model.searchString$, '', true);
    const items = useObservable(model.filterItems$, undefined, true);
    const filterOnly = localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-only');

    const countClassName = 'univer-shrink-0 univer-tabular-nums univer-text-gray-500 dark:!univer-text-gray-300';
    const treeMap = model.treeMapCache;

    const onSearchValueChange = useCallback((str: string) => {
        model.setSearchString(str);
    }, [model]);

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

    return (
        <div
            data-u-comp="sheets-filter-panel-values-container"
            className="univer-flex univer-flex-col"
        >
            <Input
                autoFocus
                value={searchText}
                placeholder={localeService.t<LocaleKey>('sheets-filter-ui.panel.search-placeholder')}
                onChange={onSearchValueChange}
            />
            <div className="univer-mt-2">
                <FilterValueSelectionActions model={model} items={items} />
            </div>
            {items.length > 0 && (
                <div
                    data-u-comp="sheets-filter-panel-values-virtual"
                    className={clsx('univer-mt-1 univer-rounded-md univer-p-2', borderClassName)}
                >
                    <Tree
                        data={items}
                        defaultExpandAll={false}
                        valueGroup={extractCheckedKeys(items)}
                        fitContentHeight
                        onChange={(node) => {
                            model.onFilterCheckToggled(node as IFilterByValueWithTreeItem);
                        }}
                        defaultCache={treeMap}
                        itemHeight={28}
                        treeNodeClassName="univer-group/filter-row univer-h-7"
                        attachRender={(item) => (
                            <div
                                className="
                                  univer-flex univer-flex-1 univer-items-center univer-justify-end univer-gap-1
                                "
                            >
                                <Button
                                    variant="link"
                                    size="small"
                                    className="
                                      univer-invisible
                                      group-focus-within/filter-row:univer-visible
                                      group-hover/filter-row:univer-visible
                                    "
                                    onClick={() => {
                                        const filterValues = [];
                                        if (item.children) {
                                            item.children.forEach((child) => {
                                                if (child.children) {
                                                    child.children.forEach((subChild) => {
                                                        filterValues.push(subChild.key);
                                                    });
                                                } else {
                                                    filterValues.push(child.key);
                                                }
                                            });
                                        } else {
                                            filterValues.push(item.key);
                                        }
                                        model.onFilterOnly(filterValues);
                                    }}
                                >
                                    {filterOnly}
                                </Button>
                                <span data-u-comp="sheets-filter-panel-values-item-count" className={countClassName}>
                                    {`(${item.count})`}
                                </span>
                            </div>
                        )}
                    />
                </div>
            )}
        </div>
    );
}
