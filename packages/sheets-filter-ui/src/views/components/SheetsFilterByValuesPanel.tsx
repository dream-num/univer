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
import { borderClassName, Button, Checkbox, clsx, Input, Tree } from '@univerjs/design';
import { useDependency, useObservable } from '@univerjs/ui';
import { useCallback } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { ByValuesModel, IFilterByValueWithTreeItem } from '../../services/sheets-filter-panel.service';
import { statisticFilterByValueItems } from '../../models/utils';

/**
 * Filter by values.
 */
export function FilterByValue(props: { model: ByValuesModel }) {
    const { model } = props;

    const localeService = useDependency(LocaleService);

    const searchText = useObservable(model.searchString$, '', true);
    const items = useObservable(model.filterItems$, undefined, true);
    const filterOnly = localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-only');

    const stat = statisticFilterByValueItems(items);
    const allChecked = stat.checked > 0 && stat.unchecked === 0;
    const indeterminate = stat.checked > 0 && stat.unchecked > 0;

    const hasBranches = items.some((item) => item.children?.length);
    const countClassName = 'univer-shrink-0 univer-tabular-nums univer-text-gray-500 dark:!univer-text-gray-300';
    const treeMap = model.treeMapCache;

    const onCheckAllToggled = useCallback(() => {
        model.onCheckAllToggled(!allChecked);
    }, [model, allChecked]);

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
            <div
                data-u-comp="sheets-filter-panel"
                className={clsx('univer-mt-2 univer-box-border univer-flex univer-flex-col univer-rounded-md univer-p-2', borderClassName)}
            >
                <div
                    data-u-comp="sheets-filter-panel-values-item"
                    className="univer-flex univer-h-7 univer-items-center univer-px-1"
                >
                    {hasBranches && <span aria-hidden="true" className="univer-w-6 univer-shrink-0" />}
                    <Checkbox
                        className="univer-w-full univer-min-w-0 univer-gap-1"
                        contentClassName="univer-flex univer-min-w-0 univer-flex-1 univer-items-center univer-justify-between univer-gap-1"
                        indeterminate={indeterminate}
                        disabled={items.length === 0}
                        checked={allChecked}
                        onChange={onCheckAllToggled}
                    >
                        <span data-u-comp="sheets-filter-panel-values-item-text" className="univer-truncate">
                            {localeService.t<LocaleKey>('sheets-filter-ui.panel.select-all')}
                        </span>
                        <span data-u-comp="sheets-filter-panel-values-item-count" className={countClassName}>
                            {`(${stat.checked}/${stat.checked + stat.unchecked})`}
                        </span>
                    </Checkbox>
                </div>
                <div data-u-comp="sheets-filter-panel-values-virtual">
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
            </div>
        </div>
    );
}
