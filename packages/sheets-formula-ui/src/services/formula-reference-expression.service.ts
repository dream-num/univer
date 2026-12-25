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

import type { IDisposable, IRange } from '@univerjs/core';
import { Disposable, Inject, Rectangle, toDisposable } from '@univerjs/core';
import { IExclusiveRangeService } from '@univerjs/sheets';
import { Subject } from 'rxjs';

/** The formula being edited and the selection that may supply its next reference. */
export interface IFormulaReferenceExpressionContext {
    /** Workbook containing the formula editor’s source cell. */
    readonly sourceUnitId: string;
    /** Sheet containing the formula being edited. */
    readonly sourceSheetId: string;
    /** Workbook containing the selected range. */
    readonly unitId: string;
    /** Sheet containing the selected range. */
    readonly sheetId: string;
    /** Selection in zero-based sheet coordinates. */
    readonly range: Readonly<IRange>;
    /** Enclosing function, when the selection supplies a function argument. */
    readonly functionName?: string;
    /** Zero-based index of the argument being edited, when known. */
    readonly argumentIndex?: number;
}

/** A single-line expression without a leading equals sign, or an explicit refusal to generate one. */
export type FormulaReferenceExpressionResult =
    | { readonly status: 'generated'; readonly expression: string }
    | { readonly status: 'unavailable' };

/** Resolve a feature group synchronously or asynchronously. Return undefined to use the ordinary reference. */
export type FormulaReferenceExpressionProvider = (
    context: IFormulaReferenceExpressionContext,
    groupId: string
) => FormulaReferenceExpressionResult | undefined | Promise<FormulaReferenceExpressionResult | undefined>;

/** Optional expression producers share the existing feature ranges, not a second range registry. */
export class FormulaReferenceExpressionService extends Disposable {
    private readonly _providers = new Map<string, { provide: FormulaReferenceExpressionProvider }>();
    private readonly _invalidated$ = new Subject<void>();
    /** Signals that pending expressions must be discarded after a provider or the service is disposed. */
    readonly invalidated$ = this._invalidated$.asObservable();

    constructor(@Inject(IExclusiveRangeService) private readonly _ranges: IExclusiveRangeService) {
        super();
    }

    /** Whether any feature has registered a reference provider. */
    get hasProviders(): boolean {
        return this._providers.size > 0;
    }

    /** Register one provider per feature. Dispose the registration to remove it and invalidate pending results. */
    register(feature: string, provider: FormulaReferenceExpressionProvider): IDisposable {
        this.ensureNotDisposed();
        if (this._providers.has(feature)) {
            throw new Error(`Formula reference expression provider already registered: ${feature}`);
        }
        const registration = { provide: provider };
        this._providers.set(feature, registration);
        return toDisposable(() => {
            if (this._providers.get(feature) === registration) {
                this._providers.delete(feature);
                this._invalidated$.next();
            }
        });
    }

    /** Ask the first matching feature about a single cell. Ambiguous groups and provider failures yield unavailable. */
    resolve(context: IFormulaReferenceExpressionContext): ReturnType<FormulaReferenceExpressionProvider> {
        if (context.range.startRow !== context.range.endRow || context.range.startColumn !== context.range.endColumn) return;
        for (const [feature, registration] of this._providers) {
            const matches = this._ranges.getExclusiveRanges(context.unitId, context.sheetId, feature)
                ?.filter(({ range }) => Rectangle.contains(range, context.range));
            if (!matches?.length) continue;
            const groups = new Set(matches.map(({ groupId }) => groupId));
            if (groups.size !== 1) return { status: 'unavailable' };
            let result: ReturnType<FormulaReferenceExpressionProvider>;
            try {
                result = registration.provide({ ...context, range: { ...context.range } }, matches[0].groupId);
            } catch {
                return { status: 'unavailable' };
            }
            const accept = (value: FormulaReferenceExpressionResult | undefined): FormulaReferenceExpressionResult | undefined => {
                if (this._providers.get(feature) !== registration) return { status: 'unavailable' };
                if (value?.status === 'generated' && (!value.expression || value.expression.startsWith('=') || /[\r\n]/.test(value.expression))) {
                    return { status: 'unavailable' };
                }
                return value;
            };
            if (result && 'then' in result) return Promise.resolve(result).then(accept, () => ({ status: 'unavailable' }));
            return accept(result);
        }
    }

    override dispose(): void {
        this._providers.clear();
        this._invalidated$.next();
        this._invalidated$.complete();
        super.dispose();
    }
}
