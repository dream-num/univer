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

import { clsx, resetButtonClassName } from '@univerjs/design';
import { AIcon, BanIcon, CheckMarkIcon } from '@univerjs/icons';
import type { IFilterByColorItem } from '../../services/sheets-filter-panel.service';

export function FilterColorOption(props: {
    item: IFilterByColorItem;
    label: string;
    textColor?: boolean;
    mobile?: boolean;
    onSelect: () => void;
}) {
    const { item, label, textColor = false, mobile = false, onSelect } = props;

    return (
        <button
            type="button"
            aria-label={item.color ?? label}
            aria-pressed={!!item.checked}
            className={clsx(resetButtonClassName, mobile ? 'univer-size-12' : 'univer-size-6', `
              univer-relative univer-flex univer-items-center univer-justify-center univer-rounded-full univer-border
              univer-border-solid univer-border-gray-200 univer-bg-gray-0
              focus-visible:univer-ring-2 focus-visible:univer-ring-primary-600
              dark:!univer-border-gray-600 dark:!univer-bg-gray-800
              dark:focus-visible:!univer-ring-primary-300
            `)}
            style={!textColor && item.color ? { backgroundColor: item.color } : undefined}
            onClick={onSelect}
        >
            {!item.color && <BanIcon className={mobile ? 'univer-size-7' : 'univer-size-4'} />}
            {textColor && item.color && <AIcon className={mobile ? 'univer-size-7' : 'univer-size-4'} style={{ color: item.color }} />}
            {item.checked && (
                <span
                    className={clsx(mobile ? 'univer-size-5' : 'univer-size-3', `
                      univer-absolute -univer-bottom-1 -univer-end-1 univer-flex univer-items-center
                      univer-justify-center univer-rounded-full univer-bg-primary-600 univer-text-gray-0
                    `)}
                >
                    <CheckMarkIcon className={mobile ? 'univer-size-3' : 'univer-size-2.5'} />
                </span>
            )}
        </button>
    );
}
