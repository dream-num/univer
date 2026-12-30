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

import { Disposable, Inject, IPermissionService, IResourceManagerService, UniverInstanceType } from '@univerjs/core';
import type { IObjectModel } from '../../../models/range-protection-rule.model';
import { RangeProtectionRuleModel } from '../../../models/range-protection-rule.model';
import { RangeProtectionCache } from '../../../models/range-protection.cache';
import { getAllRangePermissionPoint } from './util';

const PLUGIN_NAME = 'SHEET_RANGE_PROTECTION_PLUGIN';

export class RangeProtectionService extends Disposable {
    constructor(
        @Inject(RangeProtectionRuleModel) private _selectionProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(IPermissionService) private _permissionService: IPermissionService,
        @Inject(IResourceManagerService) private _resourceManagerService: IResourceManagerService,
        @Inject(RangeProtectionCache) private _selectionProtectionCache: RangeProtectionCache
    ) {
        super();
        this._initSnapshot();
        this._initRuleChange();
    }

    private _initRuleChange(): void {
        this.disposeWithMe(this._selectionProtectionRuleModel.ruleChange$.subscribe(({ type, unitId, subUnitId, rule, oldRule }) => {
            if (type === 'set' && oldRule?.permissionId === rule.permissionId) return;

            const removed = type === 'delete' ? rule : oldRule;
            if (removed) {
                for (const Point of getAllRangePermissionPoint()) {
                    this._permissionService.deletePermissionPoint(new Point(unitId, subUnitId, removed.permissionId).id);
                }
            }
            if (type !== 'delete') this._initializePoints(unitId, subUnitId, rule.permissionId);
        }));
    }

    // Snapshots, undo and remote additions all need explicit grants before a protected range becomes accessible.
    private _initializePoints(unitId: string, subUnitId: string, permissionId: string) {
        for (const Point of getAllRangePermissionPoint()) {
            const point = new Point(unitId, subUnitId, permissionId);
            point.value = false;
            if (this._permissionService.getPermissionPoint(point.id)) {
                this._permissionService.updatePermissionPoint(point.id, false);
            } else {
                this._permissionService.addPermissionPoint(point);
            }
        }
    }

    private _initSnapshot() {
        const toJson = (unitID: string) => {
            const object = this._selectionProtectionRuleModel.toObject();
            const v = object[unitID];
            return v ? JSON.stringify(v) : '';
        };
        const parseJson = (json: string): IObjectModel[keyof IObjectModel] => {
            if (!json) {
                return {};
            }
            try {
                return JSON.parse(json);
            } catch {
                return {};
            }
        };
        this.disposeWithMe(
            this._resourceManagerService.registerPluginResource({
                toJson,
                parseJson,
                pluginName: PLUGIN_NAME,
                businesses: [UniverInstanceType.UNIVER_SHEET],
                onLoad: (unitId, resources) => {
                    const result = this._selectionProtectionRuleModel.toObject();
                    result[unitId] = resources;
                    this._selectionProtectionRuleModel.fromObject(result);
                    for (const [subUnitId, rules] of Object.entries(resources)) {
                        for (const rule of rules) this._initializePoints(unitId, subUnitId, rule.permissionId);
                        this._selectionProtectionCache.reBuildCache(unitId, subUnitId);
                    }
                },
                onUnLoad: (unitId: string) => {
                    this._selectionProtectionCache.deleteUnit(unitId);
                },
            })
        );
    }
}
