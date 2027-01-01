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

import type { IRange, Workbook } from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    createIdentifier,
    Disposable,
    IUniverInstanceService,
    Optional,
    Rectangle,
    UniverInstanceType,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type { ISelectionWithStyle } from '../../basics/selection';

interface IFeatureRange {
    groupId: string;
    range: IRange;
    /** Feature output that does not support ordinary cell writes or sorting. */
    readOnly?: boolean;
}

export interface IExclusiveRangeService {
    exclusiveRangesChange$: Observable<{ unitId: string; subUnitId: string; ranges: IRange[] }>;
    /** Stage one feature's complete protection state for a joint, synchronous publication. */
    prepareExclusiveRanges(unitId: string, sheetId: string, feature: string, ranges: readonly IFeatureRange[]): {
        publish(): void;
        rollback(): void;
        notify(): void;
    };

    /**
     * @description Add an exclusive range to the service
     * @param {string} unitId The unitId of the exclusive range
     * @param {string} sheetId The sheetId of the exclusive range
     * @param {string} feature The feature of the exclusive range
     * @param {IFeatureRange} range The exclusive range
     */
    addExclusiveRange(unitId: string, sheetId: string, feature: string, ranges: IFeatureRange[]): void;
    /**
     * @description Get the exclusive ranges
     * @param {string} unitId The unitId of the exclusive range
     * @param {string} sheetId The sheetId of the exclusive range
     * @param {string} feature The feature of the exclusive range
     * @returns {undefined | IFeatureRange[]} The exclusive ranges
     */
    getExclusiveRanges(unitId: string, sheetId: string, feature: string): undefined | IFeatureRange[];
    /**
     * @description Clear the exclusive ranges
     * @param {string} unitId The unitId of the exclusive range
     * @param {string} sheetId The sheetId of the exclusive range
     * @param {string} feature The feature of the exclusive range
     */
    clearExclusiveRanges(unitId: string, sheetId: string, feature: string): void;

    /**
     * @description Clear the exclusive ranges by groupId
     * @param {string} unitId  The unitId of the exclusive range
     * @param {string} sheetId The sheetId of the exclusive range
     * @param {string} feature The feature of the exclusive range
     * @param {string} groupId The groupId of the exclusive range
     */
    clearExclusiveRangesByGroupId(unitId: string, sheetId: string, feature: string, groupId: string): void;
    /**
     * Check the interest group id of the giving selection
     * @param {ISelectionWithStyle[]} selections The selections to check
     * @param {boolean} [readOnly] Only include ranges marked as read-only output.
     */
    getInterestGroupId(selections: ISelectionWithStyle[], readOnly?: boolean): string[];
}
export const IExclusiveRangeService = createIdentifier<IExclusiveRangeService>('univer.exclusive-range.service');

export class ExclusiveRangeService extends Disposable implements IExclusiveRangeService {
    constructor(@Optional(IUniverInstanceService) private readonly _instances?: IUniverInstanceService) {
        super();
    }

    /**
     * Exclusive range data structure is as follows: unitId -> sheetId -> feature -> range
     */
    private _exclusiveRanges: Map<string, Map<string, Map<string, IFeatureRange[]>>> = new Map();

    private _exclusiveRangesChange$ = new Subject<{ unitId: string; subUnitId: string; ranges: IRange[] }>();
    public exclusiveRangesChange$ = this._exclusiveRangesChange$.asObservable();

    private _ensureUnitMap(unitId: string) {
        if (!this._exclusiveRanges.has(unitId)) {
            this._exclusiveRanges.set(unitId, new Map());
        }
        return this._exclusiveRanges.get(unitId)!;
    }

    private _ensureSubunitMap(unitId: string, sheetId: string) {
        const unitMap = this._ensureUnitMap(unitId);
        if (!unitMap.has(sheetId)) {
            unitMap.set(sheetId, new Map());
        }
        return unitMap.get(sheetId)!;
    }

    private _ensureFeature(unitId: string, sheetId: string, feature: string) {
        const subunitMap = this._ensureSubunitMap(unitId, sheetId);
        if (!subunitMap.has(feature)) {
            subunitMap.set(feature, []);
        }
        return subunitMap.get(feature)!;
    }

    public addExclusiveRange(unitId: string, sheetId: string, feature: string, ranges: IFeatureRange[]) {
        const featureMap = this._ensureFeature(unitId, sheetId, feature);
        featureMap.push(...ranges);
        this._exclusiveRangesChange$.next({ unitId, subUnitId: sheetId, ranges: featureMap.map((item) => item.range) });
    }

    public getExclusiveRanges(unitId: string, sheetId: string, feature: string): undefined | IFeatureRange[] {
        return this._exclusiveRanges.get(unitId)?.get(sheetId)?.get(feature);
    }

    prepareExclusiveRanges(unitId: string, sheetId: string, feature: string, ranges: readonly IFeatureRange[]) {
        const previous = this.getExclusiveRanges(unitId, sheetId, feature);
        const current = ranges.map((item) => ({ ...item, range: { ...item.range } }));
        let published = false;
        return {
            publish: () => {
                if (this.getExclusiveRanges(unitId, sheetId, feature) !== previous) throw new Error('Stale exclusive range preparation');
                this._ensureSubunitMap(unitId, sheetId).set(feature, current);
                published = true;
            },
            rollback: () => {
                if (!published) return;
                const unit = this._exclusiveRanges.get(unitId);
                const sheet = unit?.get(sheetId);
                if (previous) sheet?.set(feature, previous);
                else sheet?.delete(feature);
                if (sheet?.size === 0) unit?.delete(sheetId);
                if (unit?.size === 0) this._exclusiveRanges.delete(unitId);
                published = false;
            },
            notify: () => {
                if (published) this._exclusiveRangesChange$.next({ unitId, subUnitId: sheetId, ranges: [...previous ?? [], ...current].map((item) => item.range) });
            },
        };
    }

    public clearExclusiveRanges(unitId: string, sheetId: string, feature: string) {
        const ranges = this.getExclusiveRanges(unitId, sheetId, feature);
        this._ensureFeature(unitId, sheetId, feature);
        this._exclusiveRanges.get(unitId)!.get(sheetId)!.set(feature, []);
        this._exclusiveRangesChange$.next({ unitId, subUnitId: sheetId, ranges: ranges?.map((item) => item.range) || [] });
    }

    public clearExclusiveRangesByGroupId(unitId: string, sheetId: string, feature: string, groupId: string) {
        const ranges = this.getExclusiveRanges(unitId, sheetId, feature);
        const featureMap = this.getExclusiveRanges(unitId, sheetId, feature);
        if (featureMap) {
            const newFeatureMap = featureMap.filter((item) => item.groupId !== groupId);
            this._exclusiveRanges.get(unitId)!.get(sheetId)!.set(feature, newFeatureMap);
        }
        this._exclusiveRangesChange$.next({ unitId, subUnitId: sheetId, ranges: ranges?.map((item) => item.range) || [] });
    }

    public getInterestGroupId(selections: ISelectionWithStyle[], readOnly = false): string[] {
        const interestGroupId: string[] = [];
        selections.forEach((selection) => {
            const range = selection.range;
            const { unitId, sheetId } = range;
            if (!unitId || !sheetId) return;
            const worksheet = this._instances?.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)?.getSheetBySheetId(sheetId);
            if (worksheet?.getSpanModel().hasRuntimeSpansInRange(range)) {
                interestGroupId.push('runtime-span');
            }
            const featureMap = this._exclusiveRanges.get(unitId)?.get(sheetId);
            if (!featureMap) return;
            for (const feature of featureMap.keys()) {
                const featureMapRanges = featureMap.get(feature);
                if (featureMapRanges) {
                    for (const featureMapRange of featureMapRanges) {
                        if (readOnly && !featureMapRange.readOnly) continue;
                        if (Rectangle.intersects(range, featureMapRange.range)) {
                            interestGroupId.push(feature);
                            break;
                        }
                    }
                }
            }
        });

        return interestGroupId;
    }
}
