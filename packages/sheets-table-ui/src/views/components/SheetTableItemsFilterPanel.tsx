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

import type { ITableFilterItem } from '@univerjs/sheets-table';
import type { Dispatch, SetStateAction } from 'react';
import { LocaleService } from '@univerjs/core';
import { borderClassName, Checkbox, clsx, Input, scrollbarClassName } from '@univerjs/design';
import { isRecordTableFilter } from '@univerjs/sheets-table';
import { useDependency } from '@univerjs/ui';
import { useMemo, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import { SheetsTableUiService } from '../../services/sheets-table-ui.service';

interface ISheetTableItemsFilterPanelProps {
    unitId: string;
    subUnitId: string;
    tableFilter: ITableFilterItem | undefined;
    tableId: string;
    columnIndex: number;
    checkedItemSet: Set<string>;
    setCheckedItemSet: Dispatch<SetStateAction<Set<string>>>;
    onSelectAllChange?: (selected: boolean) => void;
    onItemChange?: () => void;
}

export function SheetTableItemsFilterPanel(props: ISheetTableItemsFilterPanelProps) {
    function getCheckedItemCount(map: Map<string, number>, checkedItemSet: Set<string>) {
        let count = 0;
        checkedItemSet.forEach((item) => {
            count += map.get(item) ?? 0;
        });
        return count;
    }

    const {
        unitId,
        tableId,
        subUnitId,
        columnIndex,
        checkedItemSet,
        setCheckedItemSet,
        tableFilter,
        onSelectAllChange,
        onItemChange,
    } = props;
    const localeService = useDependency(LocaleService);
    const tableService = useDependency(SheetsTableUiService);

    const { data: items, itemsCountMap, allItemsCount } = tableService.getTableFilterItems(unitId, subUnitId, tableId, columnIndex);

    // const allChecked = tableFilter === undefined ? true : checkedItemSet.size === itemsCountMap.size;
    const [allChecked, setAllChecked] = useState<boolean>(tableFilter === undefined ? true : checkedItemSet.size === itemsCountMap.size);

    const [checkedCount, setCheckedCount] = useState<number>(() => allChecked ? allItemsCount : getCheckedItemCount(itemsCountMap, checkedItemSet));

    const indeterminate = !allChecked && checkedItemSet.size > 0;
    const [searchText, setSearchText] = useState('');

    const displayItems = useMemo(() => {
        return searchText
            ? items.filter((item) => {
                return String(item.title).toLowerCase().includes(searchText.toLowerCase());
            })
            : items;
    }, [searchText, items]);
    const recordFilter = isRecordTableFilter(tableFilter);
    const allDisplayedChecked = displayItems.length > 0 && displayItems.every((item) => (
        checkedItemSet.has(item.valueKey ?? item.title)
    ));
    const someDisplayedChecked = displayItems.some((item) => checkedItemSet.has(item.valueKey ?? item.title));
    const displayedAllChecked = recordFilter ? allDisplayedChecked : allChecked;
    const displayedIndeterminate = recordFilter ? !allDisplayedChecked && someDisplayedChecked : indeterminate;

    const onCheckAllToggled = () => {
        if (recordFilter) {
            const next = new Set(checkedItemSet);
            displayItems.forEach((item) => {
                const itemKey = item.valueKey ?? item.title;
                if (allDisplayedChecked) {
                    next.delete(itemKey);
                } else {
                    next.add(itemKey);
                }
            });
            setCheckedItemSet(next);
            setCheckedCount(getCheckedItemCount(itemsCountMap, next));
            onSelectAllChange?.(!allDisplayedChecked && searchText === '');
            return;
        }
        if (allChecked) {
            checkedItemSet.clear();
            setCheckedItemSet(new Set(checkedItemSet));
            setAllChecked(false);
            onSelectAllChange?.(false);
        } else {
            displayItems.forEach((item) => {
                checkedItemSet.add(item.valueKey ?? item.title);
            });
            setCheckedItemSet(new Set(checkedItemSet));
            setAllChecked(true);
            onSelectAllChange?.(items.every((item) => checkedItemSet.has(item.valueKey ?? item.title)));
        }
    };

    const onSearchValueChange = (str: string) => {
        if (recordFilter) {
            setSearchText(str);
            return;
        }
        if (str === '') {
            setAllChecked(true);
            items.forEach((item) => {
                checkedItemSet.add(item.valueKey ?? item.title);
            });
            setCheckedCount(allItemsCount);
            onSelectAllChange?.(true);
        } else {
            checkedItemSet.clear();
            setAllChecked(false);
            setCheckedCount(0);
            onSelectAllChange?.(false);
        }
        setSearchText(str);
    };

    const onCheckItemToggled = (key: string) => {
        onItemChange?.();
        if (recordFilter) {
            const next = new Set(checkedItemSet);
            if (next.has(key)) {
                next.delete(key);
            } else {
                next.add(key);
            }
            setCheckedCount(getCheckedItemCount(itemsCountMap, next));
            setCheckedItemSet(next);
            return;
        }
        if (allChecked) {
            setAllChecked(false);
            const newSet = new Set<string>();
            for (const item of items) {
                const itemKey = item.valueKey ?? item.title;
                if (key !== itemKey) {
                    newSet.add(itemKey);
                }
            }
            setCheckedCount(allItemsCount - itemsCountMap.get(key)!);
            setCheckedItemSet(newSet);
        } else {
            if (checkedItemSet.has(key)) {
                checkedItemSet.delete(key);
                setCheckedCount(checkedCount - itemsCountMap.get(key)!);
            } else {
                checkedItemSet.add(key);
                setCheckedCount(checkedCount + itemsCountMap.get(key)!);
            }
            setCheckedItemSet(new Set(checkedItemSet));
        }
    };

    return (
        <div className="univer-flex univer-h-full univer-flex-col">
            <Input
                autoFocus
                value={searchText}
                aria-label={localeService.t<LocaleKey>('sheets-table-ui.filter.search-values')}
                placeholder={localeService.t<LocaleKey>('sheets-table-ui.filter.search-placeholder')}
                onChange={onSearchValueChange}
            />
            <div
                className={clsx(`
                  univer-mt-2 univer-box-border univer-flex univer-h-[180px] univer-max-h-[180px] univer-flex-grow
                  univer-flex-col univer-overflow-hidden univer-rounded-md univer-py-1.5 univer-ps-2
                `, borderClassName)}
            >
                <div
                    className={clsx('univer-h-40 univer-min-w-0 univer-overflow-y-auto univer-py-1 univer-ps-2', scrollbarClassName)}
                >
                    <div className="univer-h-full">
                        <div className="univer-flex univer-items-center univer-px-2 univer-py-1">
                            <Checkbox
                                className="univer-min-w-0 univer-flex-1"
                                contentClassName="univer-flex-1 univer-min-w-0"
                                indeterminate={displayedIndeterminate}
                                disabled={items.length === 0}
                                checked={displayedAllChecked}
                                onChange={onCheckAllToggled}
                            >
                                <div className="univer-flex univer-h-5 univer-flex-1 univer-items-center univer-text-sm">
                                    <span className="univer-flex-1 univer-truncate">{`${localeService.t<LocaleKey>('sheets-table-ui.filter.select-all')}`}</span>
                                    <span className="univer-ms-1 univer-text-gray-400">{`(${checkedCount}/${searchText ? displayItems.length : allItemsCount})`}</span>
                                </div>
                            </Checkbox>
                        </div>
                        {displayItems.map((item) => {
                            const itemKey = item.valueKey ?? item.title;
                            return (
                                <div
                                    key={item.key}
                                    className="univer-flex univer-items-center univer-px-2 univer-py-1"
                                >
                                    <Checkbox
                                        className="univer-min-w-0 univer-flex-1"
                                        contentClassName="univer-flex-1 univer-min-w-0"
                                        checked={displayedAllChecked || checkedItemSet.has(itemKey)}
                                        onChange={() => { onCheckItemToggled(itemKey); }}
                                    >
                                        <span
                                            className={`
                                              univer-flex univer-h-5 univer-flex-1 univer-items-center univer-text-sm
                                            `}
                                        >
                                            <span className="univer-flex-1 univer-truncate">
                                                {item.title}
                                            </span>
                                            <span
                                                className={`
                                                  univer-ms-1 univer-inline-flex univer-h-full univer-items-center
                                                  univer-text-gray-400
                                                `}
                                            >
                                                {`(${itemsCountMap.get(itemKey) || 0})`}
                                            </span>
                                        </span>
                                    </Checkbox>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
