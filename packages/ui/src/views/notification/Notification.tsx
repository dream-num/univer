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

import type { IToasterProps } from '@univerjs/design';
import { generateRandomId, LocaleService, ThemeService, toDisposable } from '@univerjs/core';
import { toast, Toaster } from '@univerjs/design';
import { useDependency, useObservable } from '../../utils/di';

export function Notification({ toasterId }: { toasterId: string }) {
    const localeService = useDependency(LocaleService);
    const themeService = useDependency(ThemeService);

    const darkMode = useObservable(themeService.darkMode$);
    const direction = useObservable(localeService.direction$);

    return <Toaster id={toasterId} theme={darkMode ? 'dark' : 'light'} dir={direction} />;
}

export interface INotificationOptions {
    /** The title of the notification */
    title: Parameters<typeof toast>[0];

    /** The description of the notification */
    content?: string;

    /** The type of the notification */
    type?: 'success' | 'info' | 'warning' | 'error' | 'message' | 'loading';

    /** The placement of the notification */
    position?: IToasterProps['position'];

    /** The duration of the notification */
    duration?: number;

    expand?: boolean;

    /** The icon of the notification */
    icon?: React.ReactNode;

    closable?: boolean;

    /** Whether the notification can be dismissed by user interaction */
    dismissible?: boolean;

    /** An action rendered inside the notification */
    action?: NonNullable<Parameters<typeof toast>[1]>['action'];

    /** Classes applied to parts of this notification */
    classNames?: NonNullable<Parameters<typeof toast>[1]>['classNames'];
}

export function createNotifications() {
    const toasterId = `univer-notification-${generateRandomId()}`;

    function show(options: INotificationOptions) {
        const {
            type = 'message',
            title,
            content,
            duration,
            closable = true,
            dismissible = true,
            position = 'top-right',
            action,
            classNames,
        } = options;

        const id = toast[type](title, {
            toasterId,
            position,
            description: content,
            duration,
            closeButton: closable,
            dismissible,
            action,
            ...(classNames ? { classNames } : {}),
        });
        return toDisposable(() => toast.dismiss(id));
    }

    function dismissAll() {
        for (const item of toast.getToasts()) {
            if (item.toasterId === toasterId) {
                toast.dismiss(item.id);
            }
        }
    }

    return { toasterId, show, dismissAll };
}
