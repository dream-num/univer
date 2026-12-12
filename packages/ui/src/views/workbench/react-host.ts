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
import type { ReactElement, ReactPortal } from 'react';
import { toDisposable } from '@univerjs/core';
import { render, unmount } from '@univerjs/design';
import { createElement, Fragment } from 'react';
import { createPortal } from 'react-dom';
import { BehaviorSubject } from 'rxjs';
import { useObservable } from '../../utils/di';

export type ReactHostRenderer = (workbench: ReactElement, container: HTMLElement) => IDisposable;

/**
 * Create once per host tree (for example with useState(createReactHost)).
 * Render ReactHost under the desired providers and pass reactHost to the UI plugin or preset.
 */
export function createReactHost() {
    const portals$ = new BehaviorSubject<ReactPortal[]>([]);
    let nextId = 0;

    function ReactHost(): ReactElement {
        const portals = useObservable(portals$, [], true);
        return createElement(Fragment, null, portals);
    }

    const reactHost: ReactHostRenderer = (workbench, container) => {
        const portal = createPortal(workbench, container, String(nextId++));
        portals$.next([...portals$.value, portal]);
        return toDisposable(() => {
            portals$.next(portals$.value.filter((entry) => entry !== portal));
        });
    };

    return { ReactHost, reactHost };
}

export function mountWorkbench(workbench: ReactElement, container: HTMLElement, reactHost?: ReactHostRenderer): IDisposable {
    if (reactHost) {
        return reactHost(workbench, container);
    }

    render(workbench, container);
    return toDisposable(() => unmount(container));
}
