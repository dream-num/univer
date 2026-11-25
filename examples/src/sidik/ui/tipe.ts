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

import type { ServerState } from '../server-controller';

/** The controller state while the user is signed in. The views redraw from it. */
export type StateMasuk = Extract<ServerState, { kind: 'masuk' }>;

/** A page of the shell: it draws itself from the state and can be redrawn with a newer one. */
export interface IHalaman {
    readonly el: HTMLElement;
    perbarui: (state: StateMasuk) => void;
    /** Removes the timers and listeners the page holds. */
    dispose?: () => void;
}
