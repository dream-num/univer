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

import type { UnitAction } from '@univerjs/protocol';
import type {
    IAddRangeProtectionBatchParams,
    IAddWorksheetProtectionConfigParams,
    IRangeProtectionRule,
} from '@univerjs/sheets';
import {
    cellToRange,
    diagnose,
    IAuthzIoService,
    ICommandService,
    Inject,
    Injector,
    IPermissionService,
    Rectangle,
    UniverError,
} from '@univerjs/core';
import { FBase } from '@univerjs/core/facade';
import {
    AddRangeProtectionCommand,
    AddWorksheetProtectionCommand,
    defaultWorksheetPermissionPoint,
    DeleteRangeProtectionCommand,
    DeleteWorksheetProtectionCommand,
    EditStateEnum,
    RangeProtectionPermissionEditPoint,
    RangeProtectionPermissionViewPoint,
    RangeProtectionRuleModel,
    SetWorksheetPermissionPointsCommand,
    SheetPermissionInitController,
    ViewStateEnum,
    WorkbookCreateProtectPermission,
    WorksheetManageCollaboratorPermission,
    WorksheetProtectionRuleModel,
} from '@univerjs/sheets';
import type { FRange } from '../f-range';
import type { FWorksheet } from '../f-worksheet';
import type {
    IRangeProtectionOptions,
    IWorksheetPermissionConfig,
    IWorksheetProtectionOptions,
    WorksheetMode,
    WorksheetPermissionSnapshot,
} from './permission-types';
import { FRangeProtectionRule, getProtectionRanges } from './f-range-protection-rule';
import { WORKSHEET_PERMISSION_POINT_MAP } from './permission-point-map';
import { WorksheetPermissionPoint } from './permission-types';
import { determineEditState, determineViewState, getListRangeProtectionRules } from './util';

/**
 * Implementation class for WorksheetPermission
 * Provides worksheet-level permission control
 *
 * @hideconstructor
 */
export class FWorksheetPermission extends FBase {
    private readonly _unitId: string;
    private readonly _subUnitId: string;

    constructor(
        private readonly _worksheet: FWorksheet,
        @Inject(Injector) private readonly _injector: Injector,
        @IPermissionService private readonly _permissionService: IPermissionService,
        @IAuthzIoService private readonly _authzIoService: IAuthzIoService,
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(RangeProtectionRuleModel) private readonly _rangeProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(WorksheetProtectionRuleModel) private readonly _worksheetProtectionRuleModel: WorksheetProtectionRuleModel,
        @Inject(SheetPermissionInitController) private readonly _permissionInit: SheetPermissionInitController
    ) {
        super();

        // Get unitId and subUnitId from worksheet
        this._unitId = this._worksheet.getWorkbook().getUnitId();
        this._subUnitId = this._worksheet.getSheetId();
    }

    /**
     * Check if worksheet is currently protected.
     * @returns {boolean} true if protected, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * if (fWorksheet.getWorksheetPermission().isProtected()) {
     *   console.log('Worksheet is protected');
     * }
     * ```
     */
    isProtected(): boolean {
        const rule = this._worksheetProtectionRuleModel.getRule(this._unitId, this._subUnitId);
        return !!rule;
    }

    /**
     * Create worksheet protection with collaborators support.
     * This must be called before setting permission points for collaboration to work.
     * @param {IWorksheetProtectionOptions} [options] Protection options including allowed users.
     * @returns {Promise<string>} The permissionId for the created protection.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const permission = fWorksheet.getWorksheetPermission();
     *
     * // Create worksheet protection with collaborators
     * const permissionId = await permission.protect({
     *   allowedUsers: ['user1', 'user2'],
     *   name: 'My Worksheet Protection'
     * });
     *
     * // Now set permission points
     * await permission?.setMode('readOnly');
     * ```
     */
    async protect(options?: IWorksheetProtectionOptions): Promise<string> {
        // Check if already protected
        if (this.isProtected()) {
            throw new Error('Worksheet is already protected. Call unprotect() first.');
        }

        const permissionId = await this._commandService.executeCommand<IAddWorksheetProtectionConfigParams, string | false>(
            AddWorksheetProtectionCommand.id,
            {
                unitId: this._unitId,
                subUnitId: this._subUnitId,
                config: {
                    name: options?.name,
                    editState: determineEditState(options?.allowedUsers),
                    viewState: determineViewState(options?.allowViewByOthers),
                    allowedUsers: options?.allowedUsers,
                },
            }
        );
        if (!permissionId) throw new Error('Failed to create worksheet protection');
        return permissionId;
    }

    /**
     * Remove worksheet protection.
     * Worksheet permission settings remain active while a protected range exists.
     * @returns {Promise<boolean>} A promise resolving to whether protection was removed; also resolves to `true` if already unprotected.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * await fWorksheet.getWorksheetPermission().unprotect();
     * ```
     */
    async unprotect(): Promise<boolean> {
        const rule = this._worksheetProtectionRuleModel.getRule(this._unitId, this._subUnitId);
        if (!rule) {
            return true; // Already unprotected
        }

        const pending = this._permissionInit.getPendingProtectionRead([rule]);
        if (pending && !await pending) return false;
        return this._commandService.syncExecuteCommand(DeleteWorksheetProtectionCommand.id, {
            unitId: this._unitId,
            subUnitId: this._subUnitId,
            rule,
        });
    }

    /**
     * Set the content permissions of a protected worksheet.
     * Modes preserve the permissions to manage collaborators and delete protection.
     * @param {WorksheetMode} mode The permission mode to set ('editable' | 'readOnly' | 'filterOnly').
     * @returns {Promise<void>} A promise that resolves when the mode is set.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * await fWorksheet.getWorksheetPermission().setMode('readOnly');
     * ```
     */
    async setMode(mode: WorksheetMode): Promise<void> {
        await this._setPoints(this._getModePermissions(mode));
    }

    private _getModePermissions(mode: WorksheetMode): Partial<WorksheetPermissionSnapshot> {
        const points: Partial<WorksheetPermissionSnapshot> = {};
        for (const point of Object.values(WorksheetPermissionPoint)) {
            if (point === WorksheetPermissionPoint.ManageCollaborator || point === WorksheetPermissionPoint.DeleteProtection) {
                continue;
            }
            points[point] = mode === 'editable';
        }

        if (mode === 'readOnly' || mode === 'filterOnly') {
            points[WorksheetPermissionPoint.View] = true;
        }
        if (mode === 'filterOnly') {
            points[WorksheetPermissionPoint.Sort] = true;
            points[WorksheetPermissionPoint.Filter] = true;
        }
        return points;
    }

    /**
     * Set the worksheet to read-only mode.
     * @returns {Promise<void>} A promise that resolves when the mode is set.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * await fWorksheet.getWorksheetPermission().setReadOnly();
     * ```
     */
    async setReadOnly(): Promise<void> {
        await this.setMode('readOnly');
    }

    /**
     * Set the worksheet to editable mode.
     * @returns {Promise<void>} A promise that resolves when the mode is set.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * await fWorksheet.getWorksheetPermission().setEditable();
     * ```
     */
    async setEditable(): Promise<void> {
        await this.setMode('editable');
    }

    /**
     * Set a specific permission point for the worksheet.
     * Requires worksheet protection.
     * @param {WorksheetPermissionPoint} point The permission point to set.
     * @param {boolean} value The value to set (true = allowed, false = denied).
     * @returns {Promise<void>} A promise that resolves when the point is set.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const permission = fWorksheet.getWorksheetPermission();
     * await permission.setPoint(univerAPI.Enum.WorksheetPermissionPoint.InsertRow, false);
     * ```
     */
    async setPoint(point: WorksheetPermissionPoint, value: boolean): Promise<void> {
        await this._setPoints({ [point]: value });
    }

    private async _setPoints(points: Partial<WorksheetPermissionSnapshot>): Promise<void> {
        const unitId = this._unitId;
        const subUnitId = this._subUnitId;
        const rule = this._worksheetProtectionRuleModel.getRule(unitId, subUnitId);
        if (!rule) {
            throw new Error('Cannot set permission points because worksheet protection does not exist. Call protect() first.');
        }

        const panelChanges: Array<{ action: UnitAction; allowed: boolean }> = [];
        const worksheetChanges: Array<{ action: UnitAction; allowed: boolean }> = [];
        for (const [key, value] of Object.entries(points)) {
            if (typeof value !== 'boolean') continue;
            const Point = WORKSHEET_PERMISSION_POINT_MAP[key as WorksheetPermissionPoint];
            if (!Point) diagnose(UniverError.Fail.SheetsPermission.UnknownWorksheetPoint, key);
            const action = new Point(unitId, subUnitId).subType;
            const changes = defaultWorksheetPermissionPoint.includes(action) ? panelChanges : worksheetChanges;
            changes.push({ action, allowed: value });
        }

        if (worksheetChanges.length) {
            const pending = this._permissionInit.getPendingProtectionRead([rule]);
            if (pending && !await pending) {
                throw new Error('Worksheet protection changed while setting permission points');
            }

            // Modes write the panel first. Check the second command's grant before changing either policy.
            const manage = new WorksheetManageCollaboratorPermission(unitId, subUnitId);
            if (panelChanges.length && !this._permissionService.getPermissionPoint(manage.id)?.value) {
                throw new Error('Failed to set worksheet permission points');
            }
        }

        for (const changes of [panelChanges, worksheetChanges]) {
            if (!changes.length) continue;
            if (this._worksheetProtectionRuleModel.getRule(unitId, subUnitId) !== rule) {
                throw new Error('Worksheet protection changed while setting permission points');
            }
            const saved = await this._commandService.executeCommand(SetWorksheetPermissionPointsCommand.id, {
                unitId,
                subUnitId,
                changes,
            });
            if (!saved) throw new Error('Failed to set worksheet permission points');
        }
    }

    /**
     * Check if the worksheet is editable.
     * @returns {boolean} true if the worksheet can be edited, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * if (fWorksheet.getWorksheetPermission().canEdit()) {
     *   console.log('Worksheet is editable');
     * }
     * ```
     */
    canEdit(): boolean {
        return this.getPoint(WorksheetPermissionPoint.Edit);
    }

    /**
     * Check if a specific cell can be edited.
     * @param {number} row Row index.
     * @param {number} col Column index.
     * @returns {boolean} true if the cell can be edited, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Check if cell C3 can be edited
     * const fRange = fWorksheet.getRange('C3');
     * const canEdit = fWorksheet.getWorksheetPermission().canEditCell(fRange.getRow(), fRange.getColumn());
     * console.log(canEdit);
     * ```
     */
    canEditCell(row: number, col: number): boolean {
        // First check worksheet-level permission
        if (!this.canEdit()) {
            return false;
        }

        // Check if there are range protection rules covering this cell
        const rules = this._rangeProtectionRuleModel.getSubunitRuleList(this._unitId, this._subUnitId);
        for (const rule of rules) {
            for (const range of rule.ranges) {
                if (
                    row >= range.startRow &&
                    row <= range.endRow &&
                    col >= range.startColumn &&
                    col <= range.endColumn
                ) {
                    // Cell is within protected range, check the rule's edit permission
                    const permissionPoint = new RangeProtectionPermissionEditPoint(
                        this._unitId,
                        this._subUnitId,
                        rule.permissionId
                    );
                    const permission = this._permissionService.getPermissionPoint(permissionPoint.id);
                    return permission?.value ?? false;
                }
            }
        }

        return true;
    }

    /**
     * Check if the worksheet is viewable.
     * @returns {boolean} true if the worksheet can be viewed, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * if (fWorksheet.getWorksheetPermission().canView()) {
     *   console.log('Worksheet is viewable');
     * }
     * ```
     */
    canView(): boolean {
        return this.getPoint(WorksheetPermissionPoint.View);
    }

    /**
     * Check if a specific cell can be viewed.
     * @param {number} row Row index.
     * @param {number} col Column index.
     * @returns {boolean} true if the cell can be viewed, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Check if cell C3 can be viewed
     * const fRange = fWorksheet.getRange('C3');
     * const canView = fWorksheet.getWorksheetPermission().canViewCell(fRange.getRow(), fRange.getColumn());
     * console.log(canView);
     * ```
     */
    canViewCell(row: number, col: number): boolean {
        // First check worksheet-level view permission
        if (!this.canView()) {
            return false;
        }

        // Check if there are range protection rules covering this cell that deny view permission
        const rules = this._rangeProtectionRuleModel.getSubunitRuleList(this._unitId, this._subUnitId);
        for (const rule of rules) {
            for (const range of rule.ranges) {
                if (
                    row >= range.startRow &&
                    row <= range.endRow &&
                    col >= range.startColumn &&
                    col <= range.endColumn
                ) {
                    // Cell is within protected range, check the rule's view permission
                    const permissionPoint = new RangeProtectionPermissionViewPoint(
                        this._unitId,
                        this._subUnitId,
                        rule.permissionId
                    );
                    const permission = this._permissionService.getPermissionPoint(permissionPoint.id);
                    return permission?.value ?? false;
                }
            }
        }

        return true;
    }

    /**
     * Get the value of a specific permission point.
     * @param {WorksheetPermissionPoint} point The permission point to query.
     * @returns {boolean} true if allowed, false if denied.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const permission = fWorksheet.getWorksheetPermission();
     * const canInsertRow = permission.getPoint(univerAPI.Enum.WorksheetPermissionPoint.InsertRow);
     * console.log(canInsertRow);
     * ```
     */
    getPoint(point: WorksheetPermissionPoint): boolean {
        const PointClass = WORKSHEET_PERMISSION_POINT_MAP[point];
        if (!PointClass) {
            diagnose(UniverError.Fail.SheetsPermission.UnknownWorksheetPoint, point);
        }

        const instance = new PointClass(this._unitId, this._subUnitId);
        const permissionPoint = this._permissionService.getPermissionPoint(instance.id);

        return permissionPoint?.value ?? true; // Default to true (allowed)
    }

    /**
     * Get a snapshot of all permission points.
     * @returns {WorksheetPermissionSnapshot} An object containing all permission point values.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const snapshot = fWorksheet.getWorksheetPermission().getSnapshot();
     * console.log(snapshot);
     * ```
     */
    getSnapshot(): WorksheetPermissionSnapshot {
        const snapshot = {} as WorksheetPermissionSnapshot;
        for (const point in WorksheetPermissionPoint) {
            const pointKey = WorksheetPermissionPoint[point as keyof typeof WorksheetPermissionPoint];
            snapshot[pointKey] = this.getPoint(pointKey);
        }
        return snapshot;
    }

    /**
     * Apply a permission configuration to the worksheet.
     * @param {IWorksheetPermissionConfig} config The configuration to apply.
     * @returns {Promise<void>} A promise that resolves when the configuration is applied.
     * @example
     * ```ts
     * const worksheet = univerAPI.getActiveWorkbook()?.getSheetByName('Sheet1');
     * if (!worksheet) return;
     * const permission = worksheet?.getWorksheetPermission();
     * await permission?.applyConfig({
     *   mode: 'readOnly',
     *   points: {
     *     [univerAPI.Enum.WorksheetPermissionPoint.View]: true,
     *     [univerAPI.Enum.WorksheetPermissionPoint.Edit]: false
     *   }
     * });
     * ```
     */
    async applyConfig(config: IWorksheetPermissionConfig): Promise<void> {
        const points: Partial<WorksheetPermissionSnapshot> = config.mode ? this._getModePermissions(config.mode) : {};
        if (config.points) {
            for (const [point, value] of Object.entries(config.points)) {
                if (typeof value === 'boolean') {
                    points[point as WorksheetPermissionPoint] = value;
                }
            }
        }
        // Validate qualified references before changing any worksheet points.
        const configs = config.rangeProtections?.map(({ rangeRefs, options }) => ({
            ranges: rangeRefs.map((ref) => this._worksheet.getRange(ref)),
            options,
        }));
        const rules = configs?.length ? this._prepareRangeRules(configs) : undefined;
        if (rules) {
            const create = new WorkbookCreateProtectPermission(this._unitId);
            if (this._permissionService.getPermissionPoint(create.id)?.value === false) {
                throw new Error('Failed to create range protection rules');
            }
        }
        if (Object.keys(points).length) await this._setPoints(points);
        if (rules) await this._createRangeRules(rules);
    }

    private _prepareRangeRules(
        configs: Array<{ ranges: FRange[]; options?: IRangeProtectionOptions }>
    ): IAddRangeProtectionBatchParams['rules'] {
        const rules = configs.map(({ ranges, options }) => ({
            ranges: getProtectionRanges(ranges, this._unitId, this._subUnitId),
            name: options?.name,
            editState: determineEditState(options?.allowedUsers),
            viewState: determineViewState(options?.allowViewByOthers),
            allowedUsers: options?.allowedUsers,
        }));
        const conflict = this._rangeProtectionRuleModel.findConflictingRule(this._unitId, this._subUnitId, rules);
        if (conflict !== -1) {
            const refs = configs[conflict].ranges.map((range) => range.getA1Notation()).join(', ');
            throw new Error(`The specified ranges overlap with existing protected ranges: ${refs}`);
        }
        return rules;
    }

    private async _createRangeRules(rules: IAddRangeProtectionBatchParams['rules']): Promise<IRangeProtectionRule[]> {
        const created = await this._commandService.executeCommand<IAddRangeProtectionBatchParams, IRangeProtectionRule[] | false>(
            AddRangeProtectionCommand.id,
            {
                unitId: this._unitId,
                subUnitId: this._subUnitId,
                rules,
            }
        );
        if (!created) throw new Error('Failed to create range protection rules');
        return created;
    }

    /**
     * Protect multiple ranges at once (batch operation).
     * @param {Array<{ ranges: FRange[]; options?: IRangeProtectionOptions }>} configs Array of protection configurations.
     * @returns {Promise<FRangeProtectionRule[]>} Array of created protection rules.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const rules = await fWorksheet.getWorksheetPermission().protectRanges([
     *   {
     *     ranges: [fWorksheet.getRange('A1:B2')],
     *     options: { name: 'Protected Area 1', allowedUsers: ['user1', 'user2'], allowViewByOthers: true }
     *   },
     *   {
     *     ranges: [fWorksheet.getRange('C3:D4')],
     *     options: { name: 'Protected Area 2', allowViewByOthers: false }
     *   }
     * ]);
     * console.log(rules);
     * ```
     */
    async protectRanges(
        configs: Array<{
            ranges: FRange[];
            options?: IRangeProtectionOptions;
        }>
    ): Promise<FRangeProtectionRule[]> {
        if (!configs || configs.length === 0) {
            diagnose(UniverError.Fail.SheetsPermission.EmptyConfiguration);
        }

        const created = await this._createRangeRules(this._prepareRangeRules(configs));
        return created.map((rule, i) => this._injector.createInstance(
            FRangeProtectionRule,
            this._unitId,
            this._subUnitId,
            rule.id,
            rule.permissionId,
            this._worksheet,
            configs[i].options ?? {}
        ));
    }

    /**
     * Remove multiple protection rules at once.
     * @param {string[]} ruleIds Array of rule IDs to remove.
     * @returns {Promise<boolean>} A promise resolving to whether the rules were removed; also resolves to `true` for an empty ID list.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const worksheetPermission = fWorksheet.getWorksheetPermission();
     * const rules = await worksheetPermission.listRangeProtectionRules();
     * // Unprotect the first rule as an example
     * if (rules.length > 0) {
     *   const result = await worksheetPermission.unprotectRules([rules[0].id]);
     *   console.log(result);
     * }
     * ```
     */
    async unprotectRules(ruleIds: string[]): Promise<boolean> {
        if (!ruleIds || ruleIds.length === 0) {
            return true;
        }

        const rules: IRangeProtectionRule[] = [];
        for (const id of ruleIds) {
            const rule = this._rangeProtectionRuleModel.getRule(this._unitId, this._subUnitId, id);
            if (!rule) return false;
            rules.push(rule);
        }
        const pending = this._permissionInit.getPendingProtectionRead(rules);
        if (pending && !await pending) return false;
        return this._commandService.syncExecuteCommand(DeleteRangeProtectionCommand.id, {
            unitId: this._unitId,
            subUnitId: this._subUnitId,
            ruleIds: rules.map((rule) => rule.id),
        });
    }

    /**
     * List all range protection rules for the worksheet.
     * @param {object} [options] Options for listing range protection rules.
     * @param {boolean} [options.ignoreCollaborators] Whether to skip fetching collaborators for performance.
     * @returns {Promise<FRangeProtectionRule[]>} Array of protection rules.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const rules = await fWorksheet.getWorksheetPermission().listRangeProtectionRules();
     * console.log(rules);
     * ```
     */
    async listRangeProtectionRules(
        options?: {
            ignoreCollaborators?: boolean; // Option to ignore fetching collaborators for performance
        }
    ): Promise<FRangeProtectionRule[]> {
        return getListRangeProtectionRules(
            this._injector,
            this._unitId,
            this._subUnitId,
            {
                worksheet: this._worksheet,
                ignoreCollaborators: options?.ignoreCollaborators,
            }
        );
    }

    /**
     * Debug cell permission information.
     * @param {number} row Row index.
     * @param {number} col Column index.
     * @returns {Promise<FRangeProtectionRule | undefined>} A promise resolving to the protection rule affecting this cell, or `undefined` if no range protection rule applies.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * // Get debug info for cell C3
     * const fRange = fWorksheet.getRange('C3');
     * const debugInfo = await fWorksheet.getWorksheetPermission().debugCellPermission(fRange.getRow(), fRange.getColumn());
     * console.log(debugInfo);
     * ```
     */
    async debugCellPermission(row: number, col: number): Promise<FRangeProtectionRule | undefined> {
        const rules = this._rangeProtectionRuleModel.getSubunitRuleList(this._unitId, this._subUnitId);
        const cellRange = cellToRange(row, col);
        const rule = rules.find((rule) =>
            rule.ranges.some((range) => Rectangle.intersects(cellRange, range))
        );

        if (!rule) {
            return;
        }

        const options: IRangeProtectionOptions = {
            name: rule.description || '',
            allowViewByOthers: rule.viewState !== ViewStateEnum.NoOneElseCanView,
        };

        if (rule.editState === EditStateEnum.DesignedUserCanEdit) {
            options.allowedUsers = [];

            try {
                // Fetch collaborators for this rule
                const collaborators = await this._authzIoService.listCollaborators({
                    objectID: rule.permissionId,
                    unitID: this._unitId,
                });
                options.allowedUsers = collaborators.map((c) => c.subject?.userID || c.id);
            } catch {
                console.warn('Unable to inspect range collaborators.');
            }
        }

        return this._injector.createInstance(
            FRangeProtectionRule,
            this._unitId,
            this._subUnitId,
            rule.id,
            rule.permissionId,
            this._worksheet,
            options
        );
    }
}
