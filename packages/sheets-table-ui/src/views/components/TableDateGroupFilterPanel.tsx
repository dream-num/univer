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

import type { RecordValue } from '@univerjs/core';
import type { ITreeNodeProps } from '@univerjs/design';
import type { IDateGroupCandidate, IDateGroupSelectionAction } from '@univerjs/sheets-filter-ui';
import type { ReactNode } from 'react';
import { getIntlLocaleTag, LocaleService, RecordValueType } from '@univerjs/core';
import { Button, Input, Tree } from '@univerjs/design';
import { applyDateGroupSelectionAction, getDateGroupSelectionState } from '@univerjs/sheets-filter-ui';
import { TABLE_FILTER_EMPTY_VALUE } from '@univerjs/sheets-table';
import { useDependency } from '@univerjs/ui';
import { useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { ITableDateGroupDraft } from '../../services/sheets-table-ui.service';
import { SheetsTableUiService } from '../../services/sheets-table-ui.service';

interface ITableDateGroupFilterPanelProps {
    draft: ITableDateGroupDraft;
    onChange: (draft: ITableDateGroupDraft) => void;
    children?: ReactNode;
    mobile?: boolean;
}

/** Desktop and mobile edit the same panel-owned draft; search never changes the saved rule. */
export function TableDateGroupFilterPanel(props: ITableDateGroupFilterPanelProps) {
    const { draft, onChange, children, mobile } = props;
    const localeService = useDependency(LocaleService);
    const service = useDependency(SheetsTableUiService);
    const [search, setSearch] = useState('');
    const locale = getIntlLocaleTag(localeService.getCurrentLocale());
    const monthFormatter = new Intl.DateTimeFormat(locale, { month: 'long', calendar: 'gregory', timeZone: 'UTC' });
    const selection = draft.selection;
    const calendar = selection.value.calendarType;
    const readOnly = !!selection.value.dateGroupItems?.length && !!calendar && calendar !== 'none' && calendar !== 'gregorian';
    const checked: string[] = [];
    const searchKeys: string[] = [];
    let selectedCount = 0;
    let totalCount = 0;
    for (const node of selection.index.values()) {
        if (!node.children?.length) {
            totalCount += node.count;
            if (getDateGroupSelectionState(selection, node.key) === 'checked') {
                selectedCount += node.count;
            }
        }
    }
    const paths = new Map<string, string[]>();
    const domains = new Map<string, string[]>();
    const keywords = search.toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);

    function dispatch(action: IDateGroupSelectionAction): void {
        onChange({ ...draft, selection: applyDateGroupSelectionAction(selection, action) });
    }

    function project(nodes: readonly IDateGroupCandidate<string | RecordValue>[], path: string[] = [], matched = false): ITreeNodeProps[] {
        return nodes.flatMap((node) => {
            const state = getDateGroupSelectionState(selection, node.key);
            if (!node.hasData && state === 'unchecked') {
                return [];
            }
            let title = '';
            if (typeof node.literal === 'string') {
                title = node.literal;
            } else if (node.literal?.type === RecordValueType.Blank) {
                title = localeService.t<LocaleKey>('sheets-table-ui.condition.empty');
            } else if (node.literal) {
                title = String(node.literal.value);
            }
            if (node.group) {
                const group = node.group;
                switch (group.dateTimeGrouping) {
                    case 'year': title = group.year.toLocaleString(locale, { useGrouping: false });
                        break;
                    case 'month': title = monthFormatter.format(new Date(Date.UTC(2000, group.month! - 1, 1)));
                        break;
                    case 'day': title = group.day!.toLocaleString(locale);
                        break;
                    case 'hour': title = localeService.t<LocaleKey>('sheets-table-ui.filter.date-hour', group.hour!.toLocaleString(locale));
                        break;
                    case 'minute': title = localeService.t<LocaleKey>('sheets-table-ui.filter.date-minute', group.minute!.toLocaleString(locale));
                        break;
                    case 'second': title = localeService.t<LocaleKey>('sheets-table-ui.filter.date-second', group.second!.toLocaleString(locale));
                        break;
                }
            }
            if (title === TABLE_FILTER_EMPTY_VALUE) {
                title = localeService.t<LocaleKey>('sheets-table-ui.condition.empty');
            }
            const matches = matched || !keywords.length || keywords.some((keyword) => title.toLocaleLowerCase(locale).includes(keyword));
            const nextPath = [...path, node.key];
            const childNodes = project(node.children ?? [], nextPath, matches);
            if (!matches && !childNodes.length) {
                return [];
            }
            paths.set(node.key, nextPath);
            if (state === 'checked') {
                checked.push(node.key);
                if (matches) {
                    searchKeys.push(node.key);
                }
            }
            domains.set(node.key, matches ? [node.key] : childNodes.flatMap((child) => domains.get(child.key) ?? []));
            return [{ key: node.key, title, ...(childNodes.length ? { children: childNodes } : {}) }];
        });
    }

    if (draft.legacyExclude) {
        return (
            <div className="univer-flex univer-h-full univer-flex-col univer-gap-1">
                <Button size="small" onClick={() => onChange(service.reselectDateGroups(draft))}>
                    {localeService.t<LocaleKey>('sheets-table-ui.filter.reselect-date-groups')}
                </Button>
                <p
                    dir="auto"
                    className="
                      univer-my-0 univer-text-xs univer-text-gray-500
                      dark:univer-text-gray-300
                    "
                >
                    {localeService.t<LocaleKey>('sheets-table-ui.filter.reselect-date-groups-description')}
                </p>
                {children}
            </div>
        );
    }
    const data = project(selection.candidates);
    const searchDomainKeys = data.flatMap((node) => domains.get(node.key) ?? []);
    return (
        <div className="univer-flex univer-h-full univer-flex-col univer-gap-1">
            <Input
                value={search}
                onChange={setSearch}
                aria-label={localeService.t<LocaleKey>('sheets-table-ui.filter.search-values')}
                placeholder={localeService.t<LocaleKey>('sheets-table-ui.filter.search-placeholder')}
            />
            <div className="univer-flex univer-flex-wrap univer-gap-x-2">
                <Button
                    variant="text"
                    size="small"
                    disabled={readOnly && !!search}
                    onClick={() => dispatch(search ? { kind: 'set', keys: searchDomainKeys, checked: true } : { kind: 'all' })}
                >
                    {localeService.t<LocaleKey>('sheets-table-ui.filter.select-all')}
                    <span dir="auto" className="univer-ms-1 univer-tabular-nums">{`(${selectedCount.toLocaleString(locale)}/${totalCount.toLocaleString(locale)})`}</span>
                </Button>
                <Button
                    variant="text"
                    size="small"
                    disabled={readOnly}
                    onClick={() => dispatch(search ? { kind: 'set', keys: searchDomainKeys, checked: false } : { kind: 'clear' })}
                >
                    {localeService.t<LocaleKey>('sheets-table-ui.filter.clear-selection')}
                </Button>
                {search && (
                    <>
                        <Button variant="text" size="small" disabled={readOnly} onClick={() => dispatch({ kind: 'replaceSearch', keys: searchKeys })}>{localeService.t<LocaleKey>('sheets-table-ui.filter.replace-search-selection')}</Button>
                        <Button variant="text" size="small" disabled={readOnly} onClick={() => dispatch({ kind: 'appendSearch', keys: searchKeys })}>{localeService.t<LocaleKey>('sheets-table-ui.filter.append-search-selection')}</Button>
                    </>
                )}
            </div>
            {search && <p dir="auto" className="univer-my-0 univer-text-xs">{localeService.t<LocaleKey>('sheets-table-ui.filter.search-replace-description')}</p>}
            {readOnly && <p dir="auto" role="note">{localeService.t<LocaleKey>('sheets-table-ui.filter.unsupported-calendar')}</p>}
            <div className="univer-min-h-0 univer-flex-1 univer-overflow-hidden">
                <Tree
                    data={data}
                    valueGroup={checked}
                    defaultExpandAll={false}
                    defaultCache={paths}
                    height={mobile ? 320 : 160}
                    itemHeight={28}
                    onChange={(node) => {
                        if (readOnly) {
                            return;
                        }
                        dispatch(search
                            ? {
                                kind: 'set',
                                keys: domains.get(node.key) ?? [],
                                checked: !(domains.get(node.key) ?? []).every((key) => getDateGroupSelectionState(selection, key) === 'checked'),
                            }
                            : { kind: 'toggle', key: node.key });
                    }}
                />
            </div>
        </div>
    );
}
