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

import type { ICustomComponentProps } from '@univerjs/ui';
import type { KeyboardEvent } from 'react';
import { LocaleService, TextDecoration } from '@univerjs/core';
import { useDependency } from '@univerjs/ui';
import type { LocaleKey } from '../locale/types';
import './underline-style-picker.css';

interface IUnderlineStyle {
    type: TextDecoration;
    labelKey: LocaleKey;
    path?: string;
    dash?: string;
    thickness?: number;
    double?: boolean;
}

const wave = 'M0 5q3 -4 6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0';

const UNDERLINE_STYLES: IUnderlineStyle[] = [
    { type: TextDecoration.SINGLE, labelKey: 'docs-ui.toolbar.underlineStyle.single' },
    { type: TextDecoration.DOUBLE, labelKey: 'docs-ui.toolbar.underlineStyle.double', double: true },
    { type: TextDecoration.DOTTED, labelKey: 'docs-ui.toolbar.underlineStyle.dotted', dash: '1 2' },
    { type: TextDecoration.DASH, labelKey: 'docs-ui.toolbar.underlineStyle.dashed', dash: '5 3' },
    { type: TextDecoration.DASHED_HEAVY, labelKey: 'docs-ui.toolbar.underlineStyle.heavyDash', dash: '5 3', thickness: 2 },
    { type: TextDecoration.DASH_DOT_HEAVY, labelKey: 'docs-ui.toolbar.underlineStyle.heavyDashDot', dash: '6 2 2 2', thickness: 2 },
    { type: TextDecoration.THICK, labelKey: 'docs-ui.toolbar.underlineStyle.thick', thickness: 2.5 },
    { type: TextDecoration.WAVE, labelKey: 'docs-ui.toolbar.underlineStyle.wave', path: wave },
    { type: TextDecoration.WAVY_DOUBLE, labelKey: 'docs-ui.toolbar.underlineStyle.doubleWave', path: wave, double: true },
];

export function UnderlineStylePicker({ value, onChange }: ICustomComponentProps<TextDecoration | undefined>) {
    const localeService = useDependency(LocaleService);

    function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        const button = event.currentTarget;
        let target: Element | null | undefined;
        switch (event.key) {
            case 'ArrowDown':
                target = button.nextElementSibling;
                break;
            case 'ArrowUp':
                target = button.previousElementSibling;
                break;
            case 'Home':
                target = button.parentElement?.firstElementChild;
                break;
            case 'End':
                target = button.parentElement?.lastElementChild;
                break;
            default:
                return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (target instanceof HTMLButtonElement) {
            target.focus();
        }
    }

    return (
        <div
            role="group"
            aria-label={localeService.t<LocaleKey>('docs-ui.toolbar.underline')}
            className="univer-grid univer-gap-1 univer-p-1.5"
        >
            {UNDERLINE_STYLES.map(({ type, labelKey, path = 'M0 5h48', dash, thickness = 1, double }) => (
                <button
                    key={type}
                    type="button"
                    aria-label={localeService.t<LocaleKey>(labelKey)}
                    aria-pressed={value === type}
                    className="
                      univer-flex univer-w-full univer-cursor-pointer univer-items-center univer-justify-center
                      univer-rounded univer-border-none univer-bg-transparent univer-px-2 univer-py-1.5
                      univer-text-gray-900
                      aria-pressed:univer-bg-gray-200
                      hover:univer-bg-gray-100
                      dark:!univer-text-gray-0
                      dark:aria-pressed:!univer-bg-gray-500
                      dark:hover:!univer-bg-gray-600
                    "
                    onClick={() => onChange(type)}
                    onKeyDown={handleKeyDown}
                >
                    <svg
                        aria-hidden="true"
                        className="univer-h-3 univer-w-12"
                        viewBox="0 0 48 10"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={thickness}
                        strokeDasharray={dash}
                    >
                        <path d={path} transform={double ? 'translate(0 -2)' : undefined} />
                        {double && <path d={path} transform="translate(0 2)" />}
                    </svg>
                </button>
            ))}
        </div>
    );
}

UnderlineStylePicker.componentKey = 'docs.underline-style-picker';
