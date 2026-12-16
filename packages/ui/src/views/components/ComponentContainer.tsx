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

import type { Injector } from '@univerjs/core';
import type { ComponentType, ReactNode } from 'react';
import { createElement, useMemo, useRef } from 'react';
import { asapScheduler, auditTime, filter, map, startWith } from 'rxjs';
import type { ComponentRenderer } from '../../services/parts/parts.service';
import { IUIPartsService } from '../../services/parts/parts.service';
import { useDependency, useObservable } from '../../utils/di';

export interface IComponentContainerProps {
    components?: Set<ComponentType>;
    fallback?: ReactNode;
    sharedProps?: Record<string, unknown>;
}

export function ComponentContainer(props: IComponentContainerProps): ReactNode {
    const { components, fallback, sharedProps } = props;
    if (!components || components.size === 0) return fallback ?? null;

    return Array.from(components.values()).map((component, index) => {
        return createElement(component, { key: `${component.displayName ?? index}`, ...sharedProps });
    });
}

/**
 * Get a set of render functions to render components of a part.
 *
 * @param part The part name.
 * @param injector The injector to get the service. It is optional. However, you should not change this prop in a given
 * component.
 */

export function useComponentsOfPart(part: string, injector?: Injector): Set<ComponentRenderer> {
    const injectedUIPartsService = useDependency(IUIPartsService);
    const uiPartsService = injector?.get(IUIPartsService) ?? injectedUIPartsService;
    const uiVisibleChange$ = useMemo(() => uiPartsService.uiVisibleChange$.pipe(filter((ui) => ui.ui === part)), [part, uiPartsService]);
    const changeInfo = useObservable(uiVisibleChange$);

    const updateCounterRef = useRef<number>(0);
    const componentPartUpdateCount = useObservable(
        () => uiPartsService.componentRegistered$.pipe(
            filter((key) => key === part),
            // Batch registration bursts without delaying startup UI by 200ms.
            auditTime(0, asapScheduler),
            map(() => updateCounterRef.current += 1),
            startWith(updateCounterRef.current += 1) // trigger update when subscribe
        ),
        undefined,
        undefined,
        [uiPartsService, part, changeInfo]
    );

    // eslint-disable-next-line react/exhaustive-deps -- The counter invalidates the mutable service snapshot.
    return useMemo(() => uiPartsService.isUIVisible(part) ? uiPartsService.getComponents(part) : new Set(), [componentPartUpdateCount, part, uiPartsService]);
}
