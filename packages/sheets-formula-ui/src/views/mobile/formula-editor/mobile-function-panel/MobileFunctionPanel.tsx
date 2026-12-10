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

import type { IFunctionInfo, ISearchItem } from '@univerjs/engine-formula';
import { LocaleService } from '@univerjs/core';
import { Button, clsx, Input, MobileDialog, scrollbarClassName } from '@univerjs/design';
import { IDescriptionService } from '@univerjs/engine-formula';
import { useDependency, useObservable } from '@univerjs/ui';
import { useEffect, useMemo, useState } from 'react';
import { map, startWith } from 'rxjs';
import type { LocaleKey } from '../../../../locale/types';
import { getFunctionCategories } from '../../../../services/utils';

const RECENT_FUNCTIONS_KEY = 'univer-mobile-recent-formula-functions';
const RECOMMENDED_FUNCTIONS = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF', 'XLOOKUP', 'ROUND'];

type MobileFunctionCategory = 'recommended' | 'recent' | 'all' | number;

function readRecentFunctions(): string[] {
    try {
        return JSON.parse(globalThis.localStorage?.getItem(RECENT_FUNCTIONS_KEY) ?? '[]');
    } catch {
        return [];
    }
}
function rememberFunction(name: string): void {
    try {
        const recent = [name, ...readRecentFunctions().filter((item) => item !== name)].slice(0, 8);
        globalThis.localStorage?.setItem(RECENT_FUNCTIONS_KEY, JSON.stringify(recent));
    } catch {
        // Storage is optional in embedded webviews.
    }
}

export function MobileFunctionPanel(props: {
    open: boolean;
    onClose: () => void;
    onInsert: (name: string) => void;
}) {
    const { open, onClose, onInsert } = props;
    const descriptionService = useDependency(IDescriptionService);
    const localeService = useDependency(LocaleService);
    const copy = {
        title: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.title'),
        search: localeService.t<LocaleKey>('sheets-formula-ui.moreFunctions.searchFunctionPlaceholder'),
        recommended: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.recommended'),
        recent: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.recent'),
        all: localeService.t<LocaleKey>('sheets-formula-ui.moreFunctions.allFunctions'),
        details: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.details'),
        back: localeService.t<LocaleKey>('sheets-formula-ui.moreFunctions.prev'),
        insert: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.insert'),
        empty: localeService.t<LocaleKey>('sheets-formula-ui.mobileFunction.empty'),
        syntax: localeService.t<LocaleKey>('sheets-formula-ui.moreFunctions.syntax'),
    };
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<MobileFunctionCategory>('recommended');
    const [detailName, setDetailName] = useState<string | null>(null);
    const details = detailName ? descriptionService.getFunctionInfo(detailName) : undefined;
    const [recentVersion, setRecentVersion] = useState(0);

    useEffect(() => {
        if (!open) return;
        setQuery('');
        setCategory('recommended');
        setDetailName(null);
    }, [open]);

    const availableCategories = useMemo(() => open
        ? getFunctionCategories(false).filter(({ id }) => descriptionService.getSearchListByType(id).length > 0)
        : [], [descriptionService, open]);
    const categories = [
        { label: copy.recommended, value: 'recommended' as const },
        { label: copy.recent, value: 'recent' as const },
        { label: copy.all, value: 'all' as const },
        ...availableCategories.map(({ id, labelKey }) => ({ label: localeService.t<LocaleKey>(labelKey), value: id })),
    ];

    const functions = useObservable(() => localeService.localeChanged$.pipe(
        startWith(localeService.getCurrentLocale()),
        map((): ISearchItem[] => {
            if (!open) return [];
            if (query.trim()) return descriptionService.getSearchListByName(query).slice(0, 60);

            if (category === 'recommended') {
                return RECOMMENDED_FUNCTIONS
                    .map((name) => descriptionService.getFunctionInfo(name))
                    .filter((item): item is IFunctionInfo => Boolean(item))
                    .map((item) => ({ name: item.functionName, desc: item.abstract }));
            }

            if (category === 'recent') {
                return readRecentFunctions()
                    .map((name) => descriptionService.getFunctionInfo(name))
                    .filter((item): item is IFunctionInfo => Boolean(item))
                    .map((item) => ({ name: item.functionName, desc: item.abstract }));
            }

            return descriptionService.getSearchListByType(category === 'all' ? -1 : category).slice(0, 100);
        })
    ), [], false, [category, descriptionService, localeService, open, query, recentVersion]);

    const handleInsert = (name: string) => {
        rememberFunction(name);
        setRecentVersion((value) => value + 1);
        onInsert(name);
    };

    if (!open) return null;

    return (
        <MobileDialog
            open={open}
            title={details?.functionName ?? copy.title}
            onClose={onClose}
            maskClosable={false}
        >
            <div
                data-u-comp="mobile-formula-function-panel"
                className="univer-flex univer-h-[60vh] univer-min-h-0 univer-flex-col"
                onPointerDown={(event) => event.stopPropagation()}
            >
                {details && (
                    <Button variant="text" size="extra-large" className="univer-self-start" onClick={() => setDetailName(null)}>
                        {copy.back}
                    </Button>
                )}
                {details
                    ? (
                        <div className={clsx('univer-flex-1 univer-overflow-y-auto univer-px-4 univer-pb-4', scrollbarClassName)}>
                            <div
                                className="
                                  univer-rounded-xl univer-bg-gray-50 univer-p-4
                                  dark:!univer-bg-gray-800
                                "
                            >
                                <p
                                    className="
                                      univer-m-0 univer-text-sm univer-leading-6 univer-text-gray-700
                                      dark:!univer-text-gray-200
                                    "
                                >
                                    {details.description}
                                </p>
                                <div
                                    className="
                                      univer-mt-4 univer-text-xs univer-text-gray-500
                                      dark:!univer-text-gray-300
                                    "
                                >
                                    {copy.syntax}
                                </div>
                                <code
                                    className="
                                      univer-mt-2 univer-block univer-break-words univer-rounded-lg univer-bg-gray-0
                                      univer-p-3 univer-text-sm
                                      dark:!univer-bg-gray-900
                                    "
                                >
                                    {`${details.functionName}(${details.functionParameter.map((item) => item.name).join(', ')})`}
                                </code>
                            </div>
                            <Button
                                variant="primary"
                                size="extra-large"
                                data-u-comp="mobile-formula-insert"
                                className="univer-mt-4 univer-w-full"
                                onClick={() => handleInsert(details.functionName)}
                            >
                                {copy.insert}
                            </Button>
                        </div>
                    )
                    : (
                        <>
                            <div className="univer-px-4 univer-pb-3">
                                <Input
                                    value={query}
                                    aria-label={copy.search}
                                    placeholder={copy.search}
                                    onChange={setQuery}
                                    size="middle"
                                />
                            </div>
                            {!query && (
                                <div
                                    className="
                                      univer-flex univer-shrink-0 univer-gap-2 univer-overflow-x-auto univer-px-4
                                      univer-pb-3
                                    "
                                    style={{ scrollbarWidth: 'none' }}
                                >
                                    {categories.map((item) => (
                                        <Button
                                            variant="text"
                                            size="extra-large"
                                            aria-pressed={category === item.value}
                                            key={String(item.value)}
                                            type="button"
                                            className={clsx('univer-shrink-0 univer-px-4 univer-text-sm', {
                                                'univer-bg-primary-100 univer-text-primary-700 dark:!univer-bg-primary-900 dark:!univer-text-primary-200': category === item.value,
                                                'univer-bg-gray-100 univer-text-gray-700 dark:!univer-bg-gray-800 dark:!univer-text-gray-200': category !== item.value,
                                            })}
                                            onClick={() => setCategory(item.value)}
                                        >
                                            {item.label}
                                        </Button>
                                    ))}
                                </div>
                            )}
                            <div className={clsx('univer-flex-1 univer-overflow-y-auto univer-px-4 univer-pb-4', scrollbarClassName)}>
                                {functions.length === 0 && (
                                    <div
                                        className="
                                          univer-py-12 univer-text-center univer-text-sm univer-text-gray-500
                                          dark:!univer-text-gray-300
                                        "
                                    >
                                        {copy.empty}
                                    </div>
                                )}
                                {functions.map((item) => (
                                    <div
                                        key={item.name}
                                        className="
                                          univer-mb-2 univer-flex univer-min-h-14 univer-items-center univer-rounded-xl
                                          univer-bg-gray-50 univer-ps-4
                                          dark:!univer-bg-gray-800
                                        "
                                    >
                                        <button
                                            type="button"
                                            className="
                                              univer-min-w-0 univer-flex-1 univer-appearance-none univer-border-0
                                              univer-bg-transparent univer-py-3 univer-text-start
                                              focus-visible:univer-outline focus-visible:univer-outline-2
                                              focus-visible:univer-outline-primary-600
                                              active:univer-opacity-60
                                              dark:focus-visible:!univer-outline-primary-300
                                            "
                                            onClick={() => handleInsert(item.name)}
                                        >
                                            <span
                                                className="
                                                  univer-block univer-text-sm univer-font-medium univer-text-gray-900
                                                  dark:!univer-text-gray-0
                                                "
                                            >
                                                {item.name}
                                            </span>
                                            <span
                                                className="
                                                  univer-mt-1 univer-block univer-truncate univer-text-xs
                                                  univer-text-gray-500
                                                  dark:!univer-text-gray-300
                                                "
                                            >
                                                {item.desc}
                                            </span>
                                        </button>
                                        <Button
                                            variant="text"
                                            size="extra-large"
                                            className="univer-shrink-0 univer-text-sm"
                                            onClick={() => setDetailName(item.name)}
                                        >
                                            {copy.details}
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
            </div>
        </MobileDialog>
    );
}
