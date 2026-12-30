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
import { createIdentifier, Disposable, toDisposable } from '@univerjs/core';

type CallbackFunction = (unitId: string, subUnitId: string, row: number, forSubtotal?: boolean) => boolean;

interface ISheetRowFilteredRegistration {
    callback: CallbackFunction;
    rowIndependent: boolean;
}

/**
 * The service that gets the row filter status
 */
export interface ISheetRowFilteredService {
    register(
        callback: CallbackFunction,
        options?: {
            /**
             * Set to `true` only when the callback's result for a row depends solely on that row
             * (or on filter state that explicitly invalidates worksheet visibility), never on
             * another row's visibility or height.
             * @internal
             */
            rowIndependent?: boolean;
        }
    ): IDisposable;

    getRowFiltered(unitId: string, subUnitId: string, row: number, forSubtotal?: boolean): boolean;

    /**
     * Whether every registered callback guarantees row-independent evaluation.
     * @internal
     */
    areRowFiltersIndependent?(): boolean;

    /**
     * Monotonic counter incremented whenever a callback is registered or disposed.
     * @internal
     */
    getVersion?(): number;
}

export class SheetRowFilteredService extends Disposable implements ISheetRowFilteredService {
    private readonly _registrations = new Set<ISheetRowFilteredRegistration>();
    private _version = 0;

    register(callback: CallbackFunction, options?: { rowIndependent?: boolean }) {
        const entry: ISheetRowFilteredRegistration = {
            callback,
            rowIndependent: options?.rowIndependent === true,
        };
        this._registrations.add(entry);
        this._version += 1;
        return toDisposable(() => {
            if (this._registrations.delete(entry)) {
                this._version += 1;
            }
        });
    }

    getRowFiltered(unitId: string, subUnitId: string, row: number, forSubtotal?: boolean): boolean {
        for (const { callback } of this._registrations) {
            if (callback(unitId, subUnitId, row, forSubtotal)) {
                return true;
            }
        }

        return false;
    }

    /** @internal */
    areRowFiltersIndependent(): boolean {
        for (const { rowIndependent } of this._registrations) {
            if (!rowIndependent) {
                return false;
            }
        }

        return true;
    }

    /** @internal */
    getVersion(): number {
        return this._version;
    }

    override dispose(): void {
        if (this._registrations.size > 0) {
            this._registrations.clear();
            this._version += 1;
        }
        super.dispose();
    }
}

export const ISheetRowFilteredService = createIdentifier<ISheetRowFilteredService>(
    'univer.formula.sheet-row-filtered.service'
);
