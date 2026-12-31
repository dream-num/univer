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

import type {
    IActionInfo,
    IAllowedRequest,
    IBatchAllowedResponse,
    ICollaborator,
    ICreateRequest,
    ICreateRequestSelectRangeObject,
    IListPermPointRequest,
    IPermissionPoint,
    IPutCollaboratorsRequest,
    IUnitRoleKV,
    IUpdatePermPointRequest,
} from '@univerjs/protocol';
import { ObjectScope, UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import type { IAuthzIoService } from './type';
import { Inject } from '../../common/di';
import { UniverInstanceType } from '../../common/unit';
import { generateRandomId } from '../../shared/random-id';
import { IResourceManagerService } from '../resource-manager/type';
import { createDefaultUser, isDevRole } from '../user-manager/const';
import { UserManagerService } from '../user-manager/user-manager.service';

const defaultStrategies = [
    UnitAction.Copy,
    UnitAction.InsertHyperlink,
    UnitAction.Sort,
    UnitAction.Filter,
    UnitAction.PivotTable,
    UnitAction.SetCellStyle,
    UnitAction.SetCellValue,
    UnitAction.SetRowStyle,
    UnitAction.SetColumnStyle,
    UnitAction.InsertRow,
    UnitAction.InsertColumn,
    UnitAction.DeleteRow,
    UnitAction.DeleteColumn,
    UnitAction.EditExtraObject,
].map((action) => ({ action, role: UnitRole.Owner }));

/**
 * Do not use the mock implementation in a production environment as it is a minimal version.
 */
interface IPermissionData {
    objectType: UnitObject;
    name: string;
    unitID: string;
    strategies: Array<{ action: UnitAction; role: UnitRole }>;
    selectRangeObject?: ICreateRequestSelectRangeObject;
}

/**
 * Do not use the mock implementation in a production environment as it is a minimal version.
 */
export class AuthzIoLocalService implements IAuthzIoService {
    private readonly _permissionsByUnit = new Map<string, Map<string, IPermissionData>>();
    private readonly _permissionOverrides = new Map<IPermissionData | string, Map<number, boolean>>();
    /**
     * Whether the document owner inherits permissions for all protected ranges.
     * If true, the document owner cannot be selected when specifying user edits for a protected range, and the document owner will have edit permissions for all protected ranges by default.
     */
    private _cfgEnableObjInherit: boolean = false;

    constructor(
        @IResourceManagerService private _resourceManagerService: IResourceManagerService,
        @Inject(UserManagerService) private _userManagerService: UserManagerService
    ) {
        this._initSnapshot();
        this._initDefaultUser();
    }

    private _initDefaultUser() {
        const currentUser = this._userManagerService.getCurrentUser();
        const currentUserIsValid = currentUser && currentUser.userID;
        if (!currentUserIsValid) {
            this._userManagerService.setCurrentUser(createDefaultUser(UnitRole.Owner));
        }
    }

    private _getRole(type: UnitRole) {
        const user = this._userManagerService.getCurrentUser();
        if (!user) {
            return false;
        }
        return isDevRole(user.userID, type);
    }

    private _isActionAllowed(objectID: string, action: UnitAction, data?: IPermissionData, strategies = data?.strategies) {
        const override = this._permissionOverrides.get(data ?? objectID)?.get(action);
        if (override !== undefined) return override;

        const strategy = strategies?.find((s) => s.action === action);
        if (!strategy) {
            return this._getRole(UnitRole.Owner) || this._getRole(UnitRole.Editor);
        }

        const objectType = data?.objectType;
        if (strategy.role === UnitRole.Editor && this._getRole(UnitRole.Owner)) {
            return true;
        }
        // Whole-sheet protection grants View to readers as well as editors and owners.
        if (objectType === UnitObject.Worksheet && action === UnitAction.View && strategy.role === UnitRole.Reader) {
            return this._getRole(UnitRole.Owner) || this._getRole(UnitRole.Editor) || this._getRole(UnitRole.Reader);
        }
        return this._getRole(strategy.role);
    }

    private _initSnapshot() {
        this._resourceManagerService.registerPluginResource<Record<string, IPermissionData>>({
            toJson: (unitId) => JSON.stringify(Object.fromEntries(this._permissionsByUnit.get(unitId) ?? [])),
            parseJson: (json: string) => {
                return JSON.parse(json);
            },
            pluginName: 'SHEET_AuthzIoMockService_PLUGIN',
            businesses: [
                UniverInstanceType.UNIVER_SHEET,
                UniverInstanceType.UNIVER_DOC,
                UniverInstanceType.UNIVER_SLIDE,
                UniverInstanceType.UNIVER_BOARD,
                UniverInstanceType.UNIVER_BASE,
            ],
            onLoad: (unitId, resource) => {
                const policies = new Map<string, IPermissionData>();
                for (const [id, policy] of Object.entries(resource)) {
                    // Older snapshots could contain policies from other open workbooks.
                    if (policy.unitID && policy.unitID !== unitId) continue;
                    policies.set(id, { ...policy, unitID: unitId });
                }
                this._permissionsByUnit.set(unitId, policies);
            },
            onUnLoad: (unitId) => {
                for (const policy of this._permissionsByUnit.get(unitId)?.values() ?? []) {
                    this._permissionOverrides.delete(policy);
                }
                this._permissionOverrides.delete(unitId);
                this._permissionsByUnit.delete(unitId);
            },
        });
    }

    async create(config: ICreateRequest): Promise<string> {
        const objectID = generateRandomId(8);
        const { objectType, selectRangeObject } = config;
        const policy = config.worksheetObject ?? config.documentObject ?? config.slideObject
            ?? config.baseObject ?? config.boardObject;
        const permissionObject = selectRangeObject ?? policy;

        const permissionData: IPermissionData = {
            objectType,
            unitID: permissionObject?.unitID ?? '',
            name: permissionObject?.name ?? '',
            strategies: policy?.strategies?.length
                ? policy.strategies.map(({ action, role }) => ({ action, role }))
                : defaultStrategies,
            selectRangeObject,
        };

        const policies = this._permissionsByUnit.get(permissionData.unitID) ?? new Map<string, IPermissionData>();
        policies.set(objectID, permissionData);
        this._permissionsByUnit.set(permissionData.unitID, policies);
        return objectID;
    }

    async allowed(config: IAllowedRequest): Promise<IActionInfo[]> {
        const { objectID, actions } = config;
        const permissionData = this._permissionsByUnit.get(config.unitID)?.get(objectID);

        return actions.map((action) => ({
            action,
            allowed: this._isActionAllowed(objectID, action, permissionData),
        }));
    }

    async batchAllowed(configs: IAllowedRequest[]): Promise<IBatchAllowedResponse['objectActions']> {
        const results = await Promise.all(configs.map((config) => this.allowed(config)));
        const result = configs.map((config, index) => ({
            unitID: config.unitID,
            objectID: config.objectID,
            actions: results[index],
        }));
        return result;
    }

    async list(config: IListPermPointRequest): Promise<IPermissionPoint[]> {
        const result: IPermissionPoint[] = [];

        config.objectIDs.forEach((objectID) => {
            const rule = this._permissionsByUnit.get(config.unitID)?.get(objectID);
            const strategies = rule?.strategies || defaultStrategies;
            const item = {
                objectID,
                unitID: config.unitID,
                objectType: rule?.objectType ?? UnitObject.SelectRange,
                name: rule?.name || '',
                shareOn: false,
                shareRole: UnitRole.Owner,
                shareScope: -1,
                scope: {
                    read: ObjectScope.AllCollaborator,
                    edit: ObjectScope.AllCollaborator,
                },
                creator: createDefaultUser(UnitRole.Owner),
                strategies: strategies.map((s) => ({ action: s.action, role: s.role })),
                actions: config.actions.map((action) => ({
                    action,
                    allowed: this._isActionAllowed(objectID, action, rule, strategies),
                })),
            };
            result.push(item);
        });

        return result;
    }

    async listCollaborators(): Promise<ICollaborator[]> {
        const result: ICollaborator[] = [];
        return result;
    }

    async listRoles(): Promise<{ roles: IUnitRoleKV[]; actions: UnitAction[] }> {
        const result = {
            roles: [] as IUnitRoleKV[],
            actions: [] as UnitAction[],
        };
        return result;
    }

    async deleteCollaborator(): Promise<void> {
        return undefined;
    }

    async update(config: IUpdatePermPointRequest): Promise<void> {
        const { objectID, strategies } = config;
        const permissionData = this._permissionsByUnit.get(config.unitID)?.get(objectID);

        // Collaborator and scope updates send an empty array to leave action roles unchanged.
        if (permissionData && strategies?.length) {
            permissionData.strategies = strategies.map((s) => ({
                action: s.action,
                role: s.role,
            }));

            strategies.forEach((s) => {
                // A worksheet update carries the existing View grant even when only Edit changed.
                const worksheetView = permissionData.objectType === UnitObject.Worksheet && s.action === UnitAction.View;
                if (s.role === UnitRole.Reader && !worksheetView) {
                    this._setOverride(permissionData, s.action, false);
                } else if (worksheetView || s.role === UnitRole.Owner || s.role === UnitRole.Editor) {
                    this._permissionOverrides.get(permissionData)?.delete(s.action);
                }
            });
        }
    }

    // The local override API accepts only an object ID. Workbook overrides have no policy record.
    private _overrideTarget(objectID: string) {
        for (const policies of this._permissionsByUnit.values()) {
            const policy = policies.get(objectID);
            if (policy) return policy;
        }
        return objectID;
    }

    private _setOverride(target: IPermissionData | string, action: number, allowed: boolean) {
        const overrides = this._permissionOverrides.get(target) ?? new Map<number, boolean>();
        overrides.set(action, allowed);
        this._permissionOverrides.set(target, overrides);
    }

    /**
     * Set an explicit permission override for a specific action on an object.
     * This override takes precedence over strategies.
     * @param objectID - The permission object ID
     * @param action - The action number
     * @param allowed - Whether the action is allowed
     */
    setPermissionOverride(objectID: string, action: number, allowed: boolean): void {
        this._setOverride(this._overrideTarget(objectID), action, allowed);
    }

    /**
     * Clear a specific permission override.
     * @param objectID - The permission object ID
     * @param action - The action number
     */
    clearPermissionOverride(objectID: string, action: number): void {
        this._permissionOverrides.get(this._overrideTarget(objectID))?.delete(action);
    }

    /**
     * Clear all permission overrides for an object.
     * @param objectID - The permission object ID
     */
    clearAllOverrides(objectID: string): void {
        this._permissionOverrides.delete(this._overrideTarget(objectID));
    }

    async updateCollaborator(): Promise<void> {
        return undefined;
    }

    async createCollaborator(): Promise<void> {
        return undefined;
    }

    async putCollaborators(_config: IPutCollaboratorsRequest): Promise<void> {
        return undefined;
    }

    setCfgEnableObjInherit(enabled: boolean): void {
        this._cfgEnableObjInherit = enabled;
    }

    getCfgEnableObjInherit(): boolean {
        return this._cfgEnableObjInherit;
    }
}
