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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

const groups = {
    Clipboard: {
        DuplicatePastePlugin: {
            code: 'U11401',
            action: 'fail',
            summary: 'Paste plugin already loaded.',
            format: (name: string) => `Univer paste plugin ${name} already added`,
        },
    },
    UI: {
        DuplicateMenuHandler: {
            code: 'U11402',
            action: 'fail',
            summary: 'Sheet menu handler already registered.',
            format: () => 'There is already a context menu handler!',
        },
        DuplicateComponentOverride: {
            code: 'U11403',
            action: 'fail',
            summary: 'Duplicate component override.',
            format: (name: string) => `[ComponentManager] Component ${name} already has an override.`,
        },
        DuplicateContainer: {
            code: 'U11404',
            action: 'fail',
            summary: 'Layout container already registered.',
            format: (container: 'content' | 'root' | 'layout') =>
                container === 'layout' ? '[LayoutService]: container already registered!' : `[DesktopLayoutService]: ${container} container already registered!`,
        },
        DuplicateFocusHandler: {
            code: 'U11405',
            action: 'fail',
            summary: 'Duplicate focus handler type.',
            format: (type: number) => `[DesktopLayoutService]: handler of type ${type} has been registered!`,
        },
        DuplicateFont: {
            code: 'U11406',
            action: 'fail',
            summary: 'Font value already registered.',
            format: (value: string) => `[FontService]: Font with value "${value}" already exists.`,
        },
        DuplicatePresenceAdapter: {
            code: 'U11407',
            action: 'fail',
            summary: 'Duplicate presence UI adapter.',
            format: (unitType: number) =>
                `A unit presence adapter is already registered for UniverInstanceType "${unitType}".`,
        },
        FontNotFound: {
            code: 'U11408',
            action: 'fail',
            summary: 'Font to update was not found.',
            format: (value: string) => `Font with value "${value}" not found.`,
        },
        FrameworkHandlerMissing: {
            code: 'U11409',
            action: 'fail',
            summary: 'Missing framework handler.',
            format: (framework: string) => `[ComponentManager] No handler found for framework: ${framework}`,
        },
        MenuTitleMissing: {
            code: 'U11410',
            action: 'fail',
            summary: 'Menu item title is missing.',
            format: () => 'Menu item title is required',
        },
        ShortcutGroupTitleMissing: {
            code: 'U11411',
            action: 'fail',
            summary: 'Shortcut group title is missing.',
            format: (group: string) => `[ShortcutPanel]: Shortcut group "${group}" must provide a groupTitle!`,
        },
        VueAdapterRequired: {
            code: 'U11412',
            action: 'fail',
            summary: 'Vue 3 adapter is missing.',
            format: () =>
                '[ComponentManager] Vue3 support is no longer built-in since v0.9.0, please install @univerjs/ui-adapter-vue3 plugin.',
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
