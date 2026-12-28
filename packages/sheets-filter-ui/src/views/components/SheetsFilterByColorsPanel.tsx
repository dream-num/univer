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
import { borderClassName, clsx } from '@univerjs/design';
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../../locale/types';
import type { ByColorsModel } from '../../services/sheets-filter-panel.service';
import { FilterColorOption } from './FilterColorOption';

/**
 * Filter by colors.
 */
export function FilterByColor(props: { model: ByColorsModel }) {
    const { model } = props;
    const localeService = useDependency(LocaleService);
    const cellFillColors = useObservable(model.cellFillColors$, [], true);
    const cellTextColors = useObservable(model.cellTextColors$, [], true);

    return (
        <div
            data-u-comp="sheets-filter-panel-colors-container"
            className="univer-flex univer-h-full univer-min-h-[300px] univer-flex-col"
        >
            <div
                data-u-comp="sheets-filter-panel"
                className={clsx(`
                  univer-mt-2 univer-box-border univer-flex univer-h-[300px] univer-flex-grow univer-flex-col
                  univer-gap-4 univer-overflow-auto univer-rounded-md univer-px-2 univer-py-2.5
                `, borderClassName)}
            >
                {cellFillColors.length > 1 && (
                    <div>
                        <div
                            className={`
                              univer-mb-2 univer-text-sm univer-text-gray-900
                              dark:!univer-text-gray-0
                            `}
                        >
                            {localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-cell-fill-color')}
                        </div>
                        <div
                            className={`
                              univer-grid univer-grid-cols-8 univer-items-center univer-justify-start univer-gap-2
                            `}
                        >
                            {cellFillColors.map((item) => (
                                <FilterColorOption
                                    key={item.color ?? ''}
                                    item={item}
                                    label={localeService.t<LocaleKey>('sheets-filter-ui.conditions.none')}
                                    onSelect={() => model.onFilterCheckToggled(item)}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {cellTextColors.length > 1 && (
                    <div>
                        <div
                            className={`
                              univer-mb-2 univer-text-sm univer-text-gray-900
                              dark:!univer-text-gray-0
                            `}
                        >
                            {localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-cell-text-color')}
                        </div>
                        <div
                            className={`
                              univer-grid univer-grid-cols-8 univer-items-center univer-justify-start univer-gap-2
                            `}
                        >
                            {cellTextColors.map((item) => (
                                <FilterColorOption
                                    key={item.color ?? ''}
                                    item={item}
                                    label={localeService.t<LocaleKey>('sheets-filter-ui.conditions.none')}
                                    textColor
                                    onSelect={() => model.onFilterCheckToggled(item, false)}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {cellFillColors.length <= 1 && cellTextColors.length <= 1 && (
                    <div
                        className={`
                          univer-flex univer-size-full univer-items-center univer-justify-center univer-text-sm
                          univer-text-gray-900
                          dark:!univer-text-gray-200
                        `}
                    >
                        {localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-color-none')}
                    </div>
                )}
            </div>
        </div>
    );
}
