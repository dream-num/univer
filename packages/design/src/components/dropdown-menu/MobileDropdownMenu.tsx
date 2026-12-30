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

import type { ReactNode } from 'react';
import { diagnose, UniverError } from '@univerjs/core';
import { CheckMarkIcon } from '@univerjs/icons';
import { useState } from 'react';
import type { DropdownMenuType, IDropdownMenuProps } from './DropdownMenu';
import { clsx } from '../../helper/clsx';
import { MobileDropdownSurface } from '../dropdown/MobileDropdownSurface';
import { MobileActionRow } from '../mobile-action-row/MobileActionRow';
import '../../error/diagnostics';

export type IMobileDropdownMenuProps = IDropdownMenuProps;

export function MobileDropdownMenu(props: IMobileDropdownMenuProps) {
    const { children, items, disabled, open: controlledOpen, onOpenChange: controlledOnOpenChange } = props;
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const isControlled = controlledOpen !== undefined;
    const open = isControlled ? controlledOpen : uncontrolledOpen;

    function handleChangeOpen(newOpen: boolean) {
        if (disabled) {
            return;
        }

        if (!isControlled) {
            setUncontrolledOpen(newOpen);
        }

        controlledOnOpenChange?.(newOpen);
    }

    function renderMenuItem(item: DropdownMenuType, index: number): ReactNode {
        if (item.type === 'separator') {
            return (
                <div
                    key={index}
                    className="
                      univer-my-1 univer-h-px univer-bg-gray-200
                      dark:!univer-bg-gray-700
                    "
                />
            );
        }
        if (item.type === 'custom') {
            return <div key={index} className={item.className}>{item.children}</div>;
        }
        if (item.type === 'radio') {
            return item.options.map((option, optionIndex) => {
                if ('type' in option) {
                    return renderMenuItem(option, optionIndex);
                }

                const { value } = option;
                if (value === undefined) {
                    diagnose(UniverError.Fail.Design.RadioOptionValueRequired);
                }

                return (
                    <MobileActionRow
                        key={value}
                        title={option.label}
                        disabled={option.disabled}
                        aria-pressed={value === item.value}
                        trailing={!item.hideIndicator && value === item.value && <CheckMarkIcon aria-hidden="true" />}
                        className="univer-h-auto univer-min-h-12 univer-text-base"
                        onClick={() => {
                            item.onSelect?.(value);
                            handleChangeOpen(false);
                        }}
                    />
                );
            });
        }
        if (item.type === 'checkbox') {
            return (
                <MobileActionRow
                    key={index}
                    title={item.label}
                    disabled={item.disabled}
                    aria-pressed={Boolean(item.checked)}
                    trailing={item.checked && <CheckMarkIcon aria-hidden="true" />}
                    className={clsx('univer-h-auto univer-min-h-12 univer-text-base', item.className)}
                    onClick={() => {
                        item.onSelect?.(item.value);
                        handleChangeOpen(false);
                    }}
                />
            );
        }
        if (item.type === 'item') {
            return (
                <MobileActionRow
                    key={index}
                    title={item.children}
                    disabled={item.disabled}
                    className={clsx('univer-h-auto univer-min-h-12 univer-text-base', item.className, {
                        '!univer-text-red-600 dark:!univer-text-red-400': item.variant === 'destructive',
                    })}
                    onClick={() => {
                        item.onSelect?.(item);
                        handleChangeOpen(false);
                    }}
                />
            );
        }
        return (
            <div key={index} className="univer-flex univer-flex-col univer-gap-2">
                <div
                    className="
                      univer-px-4 univer-py-2 univer-text-sm univer-font-medium univer-text-gray-500
                      dark:!univer-text-gray-300
                    "
                >
                    {item.children}
                </div>
                {item.options?.map(renderMenuItem)}
            </div>
        );
    }

    return (
        <MobileDropdownSurface
            open={open}
            disabled={disabled}
            onOpenChange={handleChangeOpen}
            content={<div className="univer-flex univer-flex-col univer-gap-2">{items.map(renderMenuItem)}</div>}
        >
            {children}
        </MobileDropdownSurface>
    );
}
