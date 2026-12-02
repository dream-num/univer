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

import type { Observable } from 'rxjs';
import { useMemo } from 'react';
import { distinctUntilChanged, EMPTY, map, merge, of, startWith } from 'rxjs';
import type { IDisplayMenuItem, IMenuItem } from '../../../services/menu/menu';
import { isMenuButtonSelectorItem } from '../../../services/menu/menu';
import { IShortcutService } from '../../../services/shortcut/shortcut.service';
import { useDependency, useObservable } from '../../../utils/di';

export interface IToolbarItemStatus {
    disabled: boolean;
    value: string | number | undefined;
    activated: boolean;
    hidden: boolean;
    selectionsValue: string | number | undefined;
}

/**
 * Subscribe to a menu item's status change and return the latest status.
 * @param menuItem The menu item
 * @returns The menu item's status
 */
export function useToolbarItemStatus(menuItem: IDisplayMenuItem<IMenuItem>): IToolbarItemStatus {
    const { disabled$, hidden$, activated$, value$ } = menuItem;

    let selectionsValue$: Observable<string | number | undefined> | undefined;

    if (isMenuButtonSelectorItem(menuItem)) {
        const { selections } = menuItem;

        if (Array.isArray(selections)) {
            selectionsValue$ = selections?.[0]?.value$;
        }
    }

    // Selection events can repeat the same scalar menu state on every keystroke.
    // Subscribe once per source and wake the button only for a visible change.
    const disabled = useDistinctMenuValue(disabled$, false);
    const activated = useDistinctMenuValue(activated$, false);
    const hidden = useDistinctMenuValue(hidden$, false);
    const valueObservable = useMemo(
        () => merge(value$ ?? EMPTY, selectionsValue$ ?? EMPTY),
        [selectionsValue$, value$]
    );
    const value = useDistinctMenuValue(valueObservable, undefined);
    const selectionsValue = useDistinctMenuValue(selectionsValue$, undefined);

    return { disabled, value, activated, hidden, selectionsValue };
}

function useDistinctMenuValue<T>(source: Observable<T> | undefined, initial: T): T {
    const distinctSource = useMemo(() => source?.pipe(distinctUntilChanged()) ?? null, [source]);
    return useObservable(distinctSource, initial);
}

export function useToolbarShortcutDisplay({
    id,
    commandId,
    shortcut,
}: Pick<IDisplayMenuItem<IMenuItem>, 'id' | 'commandId' | 'shortcut'>): string | null {
    const shortcutService = useDependency(IShortcutService);
    const shortcutCommandId = commandId ?? id;

    const shortcut$ = useMemo(
        () => shortcut
            ? of(shortcut)
            : shortcutService.shortcutChanged$.pipe(
                map(() => shortcutService.getShortcutDisplayOfCommand(shortcutCommandId)),
                startWith(shortcutService.getShortcutDisplayOfCommand(shortcutCommandId))
            ),
        [shortcut, shortcutService, shortcutCommandId]
    );

    return useObservable(shortcut$, null, true) as string | null;
}
