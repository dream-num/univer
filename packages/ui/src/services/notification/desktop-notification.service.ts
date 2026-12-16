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

import type { IDisposable } from '@univerjs/core';
import { Disposable, Inject, Injector } from '@univerjs/core';
import { createElement } from 'react';
import type { INotificationOptions } from '../../views/notification/Notification';
import type { INotificationService } from './notification.service';
import { connectInjector } from '../../utils/di';
import { createNotifications, Notification } from '../../views/notification/Notification';
import { BuiltInUIPart, IUIPartsService } from '../parts/parts.service';

export class DesktopNotificationService extends Disposable implements INotificationService {
    private readonly _notifications = createNotifications();

    constructor(
        @Inject(Injector) private readonly _injector: Injector,
        @IUIPartsService private readonly _uiPartsService: IUIPartsService
    ) {
        super();

        this._initUIPart();
    }

    show(params: INotificationOptions): IDisposable {
        return this._notifications.show(params);
    }

    override dispose(): void {
        this._notifications.dismissAll();
        super.dispose();
    }

    protected _initUIPart(): void {
        this.disposeWithMe(
            this._uiPartsService.registerComponent(BuiltInUIPart.GLOBAL, () => connectInjector(
                () => createElement(Notification, { toasterId: this._notifications.toasterId }),
                this._injector
            ))
        );
    }
}
