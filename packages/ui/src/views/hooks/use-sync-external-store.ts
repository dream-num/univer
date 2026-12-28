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

import React, { useEffect, useLayoutEffect, useReducer, useRef } from 'react';

type Subscribe = (onChange: () => void) => () => void;

const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
const useCommitEffect = isBrowser ? useLayoutEffect : useEffect;

function useLegacyExternalStore<T>(subscribe: Subscribe, getSnapshot: () => T, getServerSnapshot?: () => T): T {
    const value = !isBrowser && getServerSnapshot ? getServerSnapshot() : getSnapshot();
    const snapshotRef = useRef({ value, getSnapshot });
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);

    function checkForChanges() {
        const current = snapshotRef.current;
        try {
            if (Object.is(current.value, current.getSnapshot())) {
                return;
            }
        } catch {
            // Retry during render so the component's error boundary can handle the error.
        }
        refresh();
    }

    useCommitEffect(() => {
        snapshotRef.current = { value, getSnapshot };
        checkForChanges();
    }, [value, getSnapshot]);

    useCommitEffect(() => {
        const unsubscribe = subscribe(checkForChanges);
        // The store may have changed between rendering and subscribing.
        checkForChanges();
        return unsubscribe;
    }, [subscribe]);

    return value;
}

type UseExternalStore = <T>(subscribe: Subscribe, getSnapshot: () => T, getServerSnapshot?: () => T) => T;

export const useSyncExternalStore: UseExternalStore = React.useSyncExternalStore ?? useLegacyExternalStore;
