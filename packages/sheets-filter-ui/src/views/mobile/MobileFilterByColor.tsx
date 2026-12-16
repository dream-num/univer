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
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../../locale/types';
import type { ByColorsModel } from '../../services/sheets-filter-panel.service';
import { FilterColorOption } from '../components/FilterColorOption';

export function MobileFilterByColor(props: { model: ByColorsModel }) {
    const { model } = props;
    const localeService = useDependency(LocaleService);
    const cellFillColors = useObservable(model.cellFillColors$, [], true);
    const cellTextColors = useObservable(model.cellTextColors$, [], true);
    const fillLabel = localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-cell-fill-color');
    const textLabel = localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-cell-text-color');
    const hasMultipleColors = cellFillColors.length > 1 || cellTextColors.length > 1;

    return (
        <div
            data-u-comp="mobile-sheets-filter-by-colors"
            className="univer-flex univer-min-h-full univer-flex-col univer-gap-6"
        >
            {cellFillColors.length > 1 && (
                <section>
                    <h3 className="univer-m-0 univer-mb-4 univer-text-base univer-font-medium">{fillLabel}</h3>
                    <div className="univer-flex univer-flex-wrap univer-gap-4">
                        {cellFillColors.map((item) => (
                            <FilterColorOption
                                mobile
                                key={item.color ?? 'none'}
                                item={item}
                                label={fillLabel}
                                onSelect={() => model.onFilterCheckToggled(item)}
                            />
                        ))}
                    </div>
                </section>
            )}
            {cellTextColors.length > 1 && (
                <section>
                    <h3 className="univer-m-0 univer-mb-4 univer-text-base univer-font-medium">{textLabel}</h3>
                    <div className="univer-flex univer-flex-wrap univer-gap-4">
                        {cellTextColors.map((item) => (
                            <FilterColorOption
                                mobile
                                key={item.color ?? 'none'}
                                item={item}
                                label={textLabel}
                                textColor
                                onSelect={() => model.onFilterCheckToggled(item, false)}
                            />
                        ))}
                    </div>
                </section>
            )}
            {!hasMultipleColors && (
                <div
                    className="univer-flex univer-flex-1 univer-items-center univer-justify-center univer-text-gray-500"
                >
                    {localeService.t<LocaleKey>('sheets-filter-ui.panel.filter-by-color-none')}
                </div>
            )}
        </div>
    );
}
