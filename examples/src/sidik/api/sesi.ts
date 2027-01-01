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

/**
 * Studio session token. Rule: memory and sessionStorage only (gone when the tab closes).
 * NEVER localStorage. The token never goes into a URL, a log, or a VITE_* variable.
 */

const KEY = 'studio.token';

/** The subset of Storage that is used; lets tests run without a DOM. */
export interface IMinimalStorage {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
}

export interface ITokenStore {
    get: () => string | null;
    set: (token: string) => void;
    clear: () => void;
}

function browserSessionStorage(): IMinimalStorage | null {
    try {
        return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    } catch {
        // Storage access can throw (private mode, blocked site data); fall back to memory only.
        return null;
    }
}

export function createTokenStore(storage: IMinimalStorage | null = browserSessionStorage()): ITokenStore {
    let memory: string | null = null;
    try {
        memory = storage?.getItem(KEY) ?? null;
    } catch {
        memory = null;
    }
    return {
        get: () => memory,
        set(token) {
            memory = token;
            try {
                storage?.setItem(KEY, token);
            } catch {
                // Keep it in memory.
            }
        },
        clear() {
            memory = null;
            try {
                storage?.removeItem(KEY);
            } catch {
                // Already gone from memory.
            }
        },
    };
}
