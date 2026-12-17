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
import { Disposable, toDisposable } from '@univerjs/core';
import { Subject } from 'rxjs';
import type { ISidebarMethodOptions } from '../../views/components/sidebar/Sidebar';
import type { ISidebarService } from './sidebar.service';
import { IContextMenuHostService } from '../contextmenu/contextmenu-host.service';

export class DesktopSidebarService extends Disposable implements ISidebarService {
    private _sidebarOptions: Readonly<ISidebarMethodOptions> = Object.freeze({});
    private readonly _sidebarOptions$ = new Subject<Readonly<ISidebarMethodOptions>>();
    readonly sidebarOptions$ = this._sidebarOptions$.asObservable();

    readonly scrollEvent$ = new Subject<Event>();

    private _container?: HTMLElement;
    private _activeHandle?: IDisposable;
    private _openAnimationFrameId: number | null = null;
    private _width?: number;

    constructor(@IContextMenuHostService private readonly _menuHostService: IContextMenuHostService) {
        super();
    }

    get visible(): boolean {
        return this._sidebarOptions.visible || false;
    }

    get options() {
        return this._sidebarOptions;
    }

    get width(): number | undefined {
        return this._width;
    }

    setWidth(value: number): void {
        this._width = value;
    }

    override dispose(): void {
        super.dispose();
        this.close();
        this._sidebarOptions$.complete();
        this.scrollEvent$.complete();
    }

    private _clearPendingOpenFrame() {
        if (this._openAnimationFrameId !== null) {
            cancelAnimationFrame(this._openAnimationFrameId);
            this._openAnimationFrameId = null;
        }
    }

    // Keep retained handles independent of the panel content captured by the open frame.
    private _createHandle(): IDisposable {
        const handle = toDisposable(() => {
            if (this._activeHandle === handle) {
                this.close();
            }
        });
        return handle;
    }

    open(params: ISidebarMethodOptions): IDisposable {
        this._menuHostService.closeAll();
        this._clearPendingOpenFrame();
        const options = Object.freeze({
            ...params,
            header: params.header && Object.freeze({ ...params.header }),
            children: params.children && Object.freeze({ ...params.children }),
            footer: params.footer && Object.freeze({ ...params.footer }),
            visible: true,
        });

        const handle = this._createHandle();
        this._activeHandle = handle;
        this._sidebarOptions = options;
        this._openAnimationFrameId = requestAnimationFrame(() => {
            this._openAnimationFrameId = null;
            options.onOpen?.();
        });
        this._sidebarOptions$.next(options);

        return handle;
    }

    close(id?: string) {
        const current = this._sidebarOptions;
        if (!current.visible || (id !== undefined && current.id !== id)) {
            return;
        }

        this._clearPendingOpenFrame();
        this._activeHandle = undefined;
        // Release the panel content while retaining its id for close observers.
        this._sidebarOptions = Object.freeze({ id: current.id, visible: false });
        this._sidebarOptions$.next(this._sidebarOptions);
        current.onClose?.();
    }

    getContainer() {
        return this._container;
    }

    setContainer(element: HTMLElement) {
        this._container = element;
    }
}
