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

import { currencySymbols, excelDateTimeSerial, getNumfmtLocaleTag, getRegionLocale, numfmt } from '@univerjs/core';
import { getDateFormatLocale, getDateFormatPatterns } from '../base/const/date-format';
import { CURRENCYFORMAT, DATEFMTLISG, NUMBERFORMAT } from '../base/const/formatdetail';

export const getCurrencyOptions = () => currencySymbols.map((item) => ({ label: item, value: item }));

export const getCurrencyFormatOptions = (suffix: string) =>
    CURRENCYFORMAT.map((item) => ({
        label: item.label(suffix),
        value: item.suffix(suffix),
        color: item.color,
    }));

const DATE_FORMAT_PREVIEW_VALUE = excelDateTimeSerial(new Date(Date.UTC(1930, 7, 5, 13, 30, 30)));

export const getDateFormatOptions = (locale?: string, currentPattern?: string, region?: string) => {
    if (locale === undefined) {
        return DATEFMTLISG.map((item) => ({ label: item.label, value: item.suffix }));
    }

    const effectiveRegion = region ?? locale;
    // When the workbook falls back to English, carry the locale in presets that use names or day periods.
    const embedLocale = region !== undefined || (!getDateFormatLocale(locale) && !numfmt.getLocale(locale));
    const regionTag = embedLocale && getRegionLocale(effectiveRegion)?.baseName;
    const patterns = getDateFormatPatterns(effectiveRegion, region !== undefined || !getDateFormatLocale(effectiveRegion)).map((pattern) =>
        regionTag && /mmm|ddd|am\/pm/i.test(pattern) ? `[$-${regionTag}]${pattern}` : pattern);
    if (currentPattern && !patterns.includes(currentPattern)) {
        patterns.unshift(currentPattern);
    }

    const previewLocale = getNumfmtLocaleTag(locale);
    return patterns.map((pattern) => ({
        label: numfmt.format(pattern, DATE_FORMAT_PREVIEW_VALUE, { locale: previewLocale }),
        value: pattern,
    }));
};

export const getNumberFormatOptions = () =>
    NUMBERFORMAT.map((item) => ({ label: item.label, value: item.suffix, color: item.color }));
