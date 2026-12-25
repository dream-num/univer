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

import { dateKit, isFormulaString, LocaleService } from '@univerjs/core';
import { Button, DatePicker, FormLayout, Input } from '@univerjs/design';
import { CalendarIcon, FxIcon } from '@univerjs/icons';
import { useDependency } from '@univerjs/ui';
import { useState } from 'react';
import type { LocaleKey } from '../../../locale/types';
import type { IFormulaInputProps } from './interface';

interface IDateFormulaFieldProps {
    value?: string;
    normalizedValue?: string;
    showTime?: boolean;
    onChange: (value: string) => void;
}

function DateFormulaField(props: IDateFormulaFieldProps) {
    const { value, normalizedValue, showTime, onChange } = props;
    const localeService = useDependency(LocaleService);
    const date = normalizedValue && !isFormulaString(normalizedValue) ? dateKit(normalizedValue) : undefined;
    const [editingText, setEditingText] = useState(() => Boolean(value && !date?.isValid()));
    const dateLabel = showTime
        ? localeService.t<LocaleKey>('sheets-data-validation-ui.ribbon.dateTime')
        : localeService.t<LocaleKey>('sheets-data-validation-ui.date.title');
    const formulaLabel = localeService.t<LocaleKey>('sheets-data-validation-ui.panel.formulaPlaceholder');
    const toggleLabel = editingText ? dateLabel : formulaLabel;

    return (
        <div className="univer-flex univer-items-center univer-gap-1">
            {editingText
                ? (
                    <Input
                        className="univer-min-w-0 univer-flex-1"
                        aria-label={formulaLabel}
                        placeholder={formulaLabel}
                        value={value ?? ''}
                        onChange={onChange}
                    />
                )
                : (
                    <DatePicker
                        className="univer-min-w-0 univer-flex-1"
                        value={date?.isValid() ? date.toDate() : undefined}
                        placeholder={value || dateLabel}
                        showTime={showTime}
                        onValueChange={(next) => onChange(dateKit(next).format(showTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD'))}
                    />
                )}
            <Button
                type="button"
                size="icon"
                variant="text"
                className="univer-shrink-0"
                title={toggleLabel}
                aria-label={toggleLabel}
                onClick={() => setEditingText((current) => !current)}
            >
                {editingText ? <CalendarIcon aria-hidden="true" /> : <FxIcon aria-hidden="true" />}
            </Button>
        </div>
    );
}

export function DateFormulaInput(props: IFormulaInputProps) {
    const { value, normalizedValue, showTime, isTwoFormula, onChange, showError, validResult } = props;
    const localeService = useDependency(LocaleService);

    function renderField(key: 'formula1' | 'formula2') {
        return (
            <FormLayout error={showError ? validResult?.[key] : undefined}>
                <DateFormulaField
                    value={value?.[key]}
                    normalizedValue={normalizedValue?.[key]}
                    showTime={showTime}
                    onChange={(next) => onChange?.({ ...value, [key]: next })}
                />
            </FormLayout>
        );
    }

    return (
        <>
            {renderField('formula1')}
            {isTwoFormula && (
                <>
                    <div
                        className="
                          -univer-mt-2 univer-mb-1 univer-text-sm univer-text-gray-500
                          dark:!univer-text-gray-300
                        "
                    >
                        {localeService.t<LocaleKey>('sheets-data-validation-ui.panel.formulaAnd')}
                    </div>
                    {renderField('formula2')}
                </>
            )}
        </>
    );
}

DateFormulaInput.componentKey = 'sheets-data-validation.date-formula-input';
