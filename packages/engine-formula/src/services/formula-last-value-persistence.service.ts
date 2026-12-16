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

import type { IDisposable, IMutationInfo } from '@univerjs/core';
import { Disposable, toDisposable } from '@univerjs/core';

/**
 * A Formula host contributes compare-and-set mutations for successful scalar results.
 *
 * Providers omit unavailable, failed, non-scalar, and volatile results. Every returned
 * mutation revalidates its captured Formula source before writing, so a late result cannot
 * overwrite a newer edit.
 */
export interface IFormulaLastValuePersistenceProvider {
    collectMutations(sessionId: number): readonly IMutationInfo[];
}

export class FormulaLastValuePersistenceService extends Disposable {
    private readonly _providers = new Set<IFormulaLastValuePersistenceProvider>();

    registerProvider(provider: IFormulaLastValuePersistenceProvider): IDisposable {
        this._providers.add(provider);
        return toDisposable(() => this._providers.delete(provider));
    }

    collectMutations(sessionId: number): IMutationInfo[] {
        return Array.from(
            this._providers,
            (provider) => provider.collectMutations(sessionId)
        ).flat();
    }

    override dispose(): void {
        this._providers.clear();
        super.dispose();
    }
}
