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

import type { IMutationCommonParams, Workbook, Worksheet } from '@univerjs/core';
import type { IAllowedRequest, IAllowedResponse, UnitAction } from '@univerjs/protocol';
import {
    Disposable,
    IAuthzIoService,
    ICommandService,
    IConfigService,
    ILogService,
    Inject,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    RedoCommandId,
    trackRecovery,
    UndoCommandId,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { UnitObject } from '@univerjs/protocol';
import { BehaviorSubject, map, mergeMap, skip, startWith, tap } from 'rxjs';
import type { IAddRangeProtectionMutationParams } from '../../commands/mutations/add-range-protection.mutation';
import type { IUniverSheetsConfig } from '../../config/config';
import type { IRangeProtectionRule } from '../../models/range-protection-rule.model';
import type { IWorksheetProtectionRule } from '../../services/permission/type';
import { DeleteRangeProtectionCommand } from '../../commands/commands/delete-range-protection.command';
import { SetProtectionCommand } from '../../commands/commands/set-protection.command';
import { createRangePermissionReadGuard } from '../../commands/commands/set-range-permission-point.command';
import { getWorksheetPointWriteTokens } from '../../commands/commands/set-worksheet-permission-points.command';
import { AddRangeProtectionMutation } from '../../commands/mutations/add-range-protection.mutation';
import { AddWorksheetProtectionMutation } from '../../commands/mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../commands/mutations/delete-range-protection.mutation';
import { DeleteWorksheetProtectionMutation } from '../../commands/mutations/delete-worksheet-protection.mutation';
import { SetRangeProtectionMutation } from '../../commands/mutations/set-range-protection.mutation';
import { SetWorksheetPermissionPointsMutation } from '../../commands/mutations/set-worksheet-permission-points.mutation';
import { SetWorksheetProtectionMutation } from '../../commands/mutations/set-worksheet-protection.mutation';
import { SHEETS_PLUGIN_CONFIG_KEY } from '../../config/config';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import { baseProtectionActions, getAllRangePermissionPoint } from '../../services/permission/range-permission/util';
import {
    defaultWorkbookPermissionPoints,
    getAllWorkbookPermissionPoint,
} from '../../services/permission/workbook-permission/util';
import { WorkbookPermissionService } from '../../services/permission/workbook-permission/workbook-permission.service';
import {
    defaultWorksheetPermissionPoint,
    getAllWorksheetPermissionPoint,
    getAllWorksheetPermissionPointByPointPanel,
    worksheetProtectionActions,
} from '../../services/permission/worksheet-permission/utils';
import {
    WorksheetProtectionPointModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';

type WorksheetRuleModel = WorksheetProtectionRuleModel | WorksheetProtectionPointModel;
type ProtectionRuleModel = RangeProtectionRuleModel | WorksheetProtectionRuleModel;
type ProtectionRule = IRangeProtectionRule | IWorksheetProtectionRule;

interface IWorksheetPermissionRequest {
    worksheet: Worksheet;
    model: WorksheetRuleModel;
    protection?: IWorksheetProtectionRule;
    request: IAllowedRequest;
    writes?: ReadonlyMap<UnitAction, symbol>;
}

export class SheetPermissionInitController extends Disposable {
    private _protectionInitialized = false;
    private _workbookInitialized = false;
    private readonly _pendingProtectionReads = new WeakMap<ProtectionRule, Promise<void>>();
    private readonly _worksheetRequests = new WeakMap<Worksheet, Map<WorksheetRuleModel, IAllowedRequest>>();
    private readonly _worksheetLoads = new Map<Workbook, symbol>();
    private readonly _rangeLoads = new Map<Workbook, symbol>();

    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @IPermissionService private _permissionService: IPermissionService,
        @IAuthzIoService private _authzIoService: IAuthzIoService,
        @Inject(RangeProtectionRuleModel) private _rangeProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(WorksheetProtectionRuleModel) private _worksheetProtectionRuleModel: WorksheetProtectionRuleModel,
        @Inject(UserManagerService) private _userManagerService: UserManagerService,
        @Inject(WorksheetProtectionPointModel) private _worksheetProtectionPointRuleModel: WorksheetProtectionPointModel,
        @Inject(WorkbookPermissionService) private _workbookPermissionService: WorkbookPermissionService,
        @Inject(IUndoRedoService) private _undoRedoService: IUndoRedoService,
        @Inject(ICommandService) private _commandService: ICommandService,
        @IConfigService private readonly _configService: IConfigService,
        @ILogService private readonly _logService: ILogService
    ) {
        super();
        this._clearHistoryOnProtectionApplied();
    }

    private get _permissionInitDisabled() {
        return this._configService.getConfig<IUniverSheetsConfig>(SHEETS_PLUGIN_CONFIG_KEY)?.disablePermissionInit === true;
    }

    public initPermission() {
        if (this._workbookInitialized || this._disposed || this._permissionInitDisabled) return;
        this._workbookInitialized = true;
        this.initProtection();
        this._initWorkbookPermissionFromSnapshot().catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
    }

    /**
     * Headless hosts can supply their own workbook grants, including prefetched collaboration roles.
     * @internal
     */
    public initProtection() {
        if (this._protectionInitialized || this._disposed || this._permissionInitDisabled) return;
        this._protectionInitialized = true;
        this._initProtectionPermissions();
        this._initRangePermissionChange();
        this._initWorksheetPermissionChange();
        this._initUserChange();
    }

    public refreshRangeProtectPermission() {
        this._initPermissionsFromSnapshot(this._rangeProtectionRuleModel).catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
    }

    private _initProtectionPermissions(workbooks?: Workbook[]) {
        for (const model of [this._rangeProtectionRuleModel, this._worksheetProtectionRuleModel]) {
            this._initPermissionsFromSnapshot(model, workbooks).catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
        }
    }

    private async _loadRangePermissions(workbook: Workbook, load: symbol) {
        const unitID = workbook.getUnitId();
        const targets = workbook.getSheets().flatMap((sheet) =>
            this._rangeProtectionRuleModel.getSubunitRuleList(unitID, sheet.getSheetId())
                .map((rule) => ({
                    sheet,
                    rule,
                    canApply: createRangePermissionReadGuard(this._permissionService, unitID, sheet.getSheetId(), rule.permissionId),
                })));
        if (!targets.length) return;

        const rules = targets.map(({ rule }) => rule);
        const requests = Array.from(new Set(rules.map(({ permissionId }) => permissionId)), (objectID) => ({
            unitID,
            objectID,
            objectType: UnitObject.SelectRange,
            actions: baseProtectionActions,
        }));
        const read = this._authzIoService.batchAllowed(requests).then((result) => {
            if (this._disposed || this._rangeLoads.get(workbook) !== load) return;

            const byId = new Map(result.filter((item) => item.unitID === unitID).map((item) => [item.objectID, item.actions]));
            for (const { sheet, rule, canApply } of targets) {
                const actions = byId.get(rule.permissionId);
                if (actions) this._applyRangeActions(sheet, rule.id, rule.permissionId, actions, canApply);
            }
        });
        return this._trackProtectionRead(rules, read);
    }

    private _applyRangeActions(
        sheet: Worksheet,
        ruleId: string,
        permissionId: string,
        actions: IAllowedResponse['actions'],
        canApply: ReturnType<typeof createRangePermissionReadGuard>
    ) {
        const unitId = sheet.getUnitId();
        const subUnitId = sheet.getSheetId();
        if (this._disposed
            || this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId) !== sheet
            || this._rangeProtectionRuleModel.getRule(unitId, subUnitId, ruleId)?.permissionId !== permissionId) {
            return false;
        }

        for (const Point of getAllRangePermissionPoint()) {
            const point = new Point(unitId, subUnitId, permissionId);
            if (!canApply(point.id)) continue;
            const allowed = actions.find((item) => item.action === point.subType)?.allowed;
            if (typeof allowed === 'boolean') this._permissionService.updatePermissionPoint(point.id, allowed);
        }
        return true;
    }

    // Rules in a snapshot batch share one read until its decisions have been applied.
    private _trackProtectionRead(rules: ProtectionRule[], read: Promise<void>) {
        const pending = read.catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics)).finally(() => {
            for (const rule of rules) {
                if (this._pendingProtectionReads.get(rule) === pending) this._pendingProtectionReads.delete(rule);
            }
        });
        for (const rule of rules) this._pendingProtectionReads.set(rule, pending);
        return pending;
    }

    /**
     * Facade edits can wait for an in-flight read before the command checks the actual grants.
     * @internal
     */
    public getPendingProtectionRead(rules: ProtectionRule[]): Promise<boolean> | undefined {
        const reads = rules.map((rule) => this._pendingProtectionReads.get(rule));
        if (!reads.some(Boolean)) return;

        const user = this._userManagerService.getCurrentUser();
        return Promise.all(reads).then(() => !this._disposed && user === this._userManagerService.getCurrentUser()
            && rules.every((rule) => {
                const { unitId, subUnitId } = rule;
                const current = rule.unitType === UnitObject.SelectRange && 'id' in rule
                    ? this._rangeProtectionRuleModel.getRule(unitId, subUnitId, rule.id)
                    : this._worksheetProtectionRuleModel.getRule(unitId, subUnitId);
                return current === rule;
            }));
    }

    private _initRangePermissionChange() {
        this.disposeWithMe(this._rangeProtectionRuleModel.ruleChange$.subscribe(({ type, rule, oldRule, unitId, subUnitId }) => {
            // Moving or resizing an existing protection keeps its current grants.
            if (type === 'delete' || (type === 'set' && rule.permissionId === oldRule?.permissionId)) return;

            const sheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
            if (!sheet) return;

            const { id, permissionId } = rule;
            const canApply = createRangePermissionReadGuard(this._permissionService, unitId, subUnitId, permissionId);
            const read = this._authzIoService.allowed({
                objectID: permissionId,
                unitID: unitId,
                objectType: UnitObject.SelectRange,
                actions: baseProtectionActions,
            }).then((actions) => {
                if (this._applyRangeActions(sheet, id, permissionId, actions, canApply)) {
                    this._rangeProtectionRuleModel.ruleRefresh(permissionId);
                }
            });
            this._trackProtectionRead([rule], read);
        }));
    }

    public async initWorkbookPermissionChange(_unitId?: string) {
        const unitId = _unitId || this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getUnitId();
        if (!unitId) {
            return;
        }
        const actionList = await this.fetchWorkbookPermissionActions(unitId);
        this.applyWorkbookPermissionActions(unitId, actionList);
    }

    /**
     * Fetch the workbook permission actions without applying them. Collaboration may prefetch
     * this in parallel with loading a document and apply the result once the workbook exists.
     */
    public fetchWorkbookPermissionActions(unitId: string): Promise<IAllowedResponse['actions']> {
        return this._authzIoService.allowed({
            objectID: unitId,
            objectType: UnitObject.Workbook,
            unitID: unitId,
            actions: defaultWorkbookPermissionPoints,
        });
    }

    /**
     * Apply the actions returned by {@link fetchWorkbookPermissionActions} to the workbook
     * permission points. The workbook must already be registered.
     */
    public applyWorkbookPermissionActions(unitId: string, actionList: IAllowedResponse['actions']): void {
        getAllWorkbookPermissionPoint().forEach((F) => {
            const instance = new F(unitId);
            const unitActionName = instance.subType;
            const action = actionList.find((item) => item.action === unitActionName);
            if (action) {
                this._permissionService.updatePermissionPoint(instance.id, action.allowed);
            }
        });
    }

    private async _initWorkbookPermissionFromSnapshot() {
        await Promise.all(this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET).map((workbook) => this.initWorkbookPermissionChange(workbook.getUnitId())));
        this._workbookPermissionService.changeUnitInitState(true);
    }

    private _initWorksheetPermissionChange() {
        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).pipe(
            map(({ unit }) => unit),
            // Resource loading is synchronous. Only the newly opened workbook needs a snapshot read.
            tap((workbook) => this._initProtectionPermissions([workbook])),
            startWith(...this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)),
            mergeMap((workbook) => workbook.sheetCreated$)
        ).subscribe((sheet) => {
            // Undo can recreate a sheet with existing bindings without firing either rule-change event.
            for (const model of [this._worksheetProtectionRuleModel, this._worksheetProtectionPointRuleModel]) {
                this._refreshWorksheetRule(sheet.getUnitId(), sheet.getSheetId(), model, false)
                    .catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
            }
        }));
        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .subscribe((workbook) => {
                this._finishPermissionLoad(workbook, this._rangeProtectionRuleModel);
                this._finishPermissionLoad(workbook, this._worksheetProtectionRuleModel);
            }));
        this.disposeWithMe(this._worksheetProtectionRuleModel.ruleChange$.subscribe(({ type, unitId, subUnitId }) => {
            if (type !== 'delete') {
                this._refreshWorksheetRule(unitId, subUnitId, this._worksheetProtectionRuleModel, false)
                    .catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
            }
        }));
        this.disposeWithMe(this._worksheetProtectionPointRuleModel.pointChange$.subscribe((rule) => {
            const { unitId, subUnitId } = rule;
            if (this._worksheetProtectionPointRuleModel.getRule(unitId, subUnitId) !== rule) return;

            this._refreshWorksheetRule(unitId, subUnitId, this._worksheetProtectionPointRuleModel, false)
                .catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
        }));
    }

    private _worksheetRequest(worksheet: Worksheet, model: WorksheetRuleModel): IWorksheetPermissionRequest | undefined {
        const unitID = worksheet.getUnitId();
        const subUnitId = worksheet.getSheetId();
        const wholeSheet = model === this._worksheetProtectionRuleModel;
        const protection = wholeSheet ? this._worksheetProtectionRuleModel.getRule(unitID, subUnitId) : undefined;
        const rule = wholeSheet ? protection : this._worksheetProtectionPointRuleModel.getRule(unitID, subUnitId);
        if (!rule) return;

        const request: IAllowedRequest = {
            unitID,
            objectID: rule.permissionId,
            objectType: UnitObject.Worksheet,
            actions: wholeSheet ? worksheetProtectionActions : defaultWorksheetPermissionPoint,
        };
        // A newer read supersedes only the same rule family on the same worksheet.
        let latest = this._worksheetRequests.get(worksheet);
        if (!latest) {
            latest = new Map();
            this._worksheetRequests.set(worksheet, latest);
        }
        latest.set(model, request);
        return { worksheet, model, protection, request, writes: getWorksheetPointWriteTokens(worksheet) };
    }

    private _isCurrentWorksheetRequest({ worksheet, model, request }: IWorksheetPermissionRequest): boolean {
        const { unitID, objectID } = request;
        const subUnitId = worksheet.getSheetId();
        return !this._disposed
            && this._univerInstanceService.getUnit<Workbook>(unitID)?.getSheetBySheetId(subUnitId) === worksheet
            && this._worksheetRequests.get(worksheet)?.get(model) === request
            && model.getRule(unitID, subUnitId)?.permissionId === objectID;
    }

    private _applyWorksheetActions(
        target: IWorksheetPermissionRequest,
        actions?: IAllowedResponse['actions'],
        refresh?: { clearHistory: boolean }
    ) {
        if (!this._isCurrentWorksheetRequest(target)) return;

        const { worksheet, model, request } = target;
        const { unitID, objectID } = request;
        const subUnitId = worksheet.getSheetId();
        const wholeSheet = model === this._worksheetProtectionRuleModel;
        const points = wholeSheet ? getAllWorksheetPermissionPoint() : getAllWorksheetPermissionPointByPointPanel();
        const writes = getWorksheetPointWriteTokens(worksheet);
        let changed = false;
        let key = '';
        for (const Point of points) {
            const instance = new Point(unitID, subUnitId);
            // A pending read must not overwrite a Facade write that completed after it started.
            if (target.writes?.get(instance.subType) !== writes?.get(instance.subType)) continue;
            const allowed = actions ? actions.find((item) => item.action === instance.subType)?.allowed : false;
            if (typeof allowed !== 'boolean') continue;

            if (this._permissionService.getPermissionPoint(instance.id)?.value !== allowed) {
                changed = true;
            }
            this._permissionService.updatePermissionPoint(instance.id, allowed);
            key += `${instance.subType}_${allowed}`;
        }
        if (wholeSheet && refresh) {
            this._worksheetProtectionRuleModel.ruleRefresh(refresh.clearHistory ? `${objectID}_${key}` : objectID);
        }
        if (refresh?.clearHistory && changed) {
            this._undoRedoService.clearUndoRedo(unitID);
        }
    }

    private async _refreshWorksheetRule(unitId: string, subUnitId: string, model: WorksheetRuleModel, clearHistory: boolean) {
        const worksheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);
        if (!worksheet) return;
        const target = this._worksheetRequest(worksheet, model);
        if (!target) return;
        if (!clearHistory) this._applyWorksheetActions(target);
        const read = this._authzIoService.allowed(target.request).then((actions) => {
            this._applyWorksheetActions(target, actions, { clearHistory });
        });
        return target.protection ? this._trackProtectionRead([target.protection], read) : read;
    }

    private async _initPermissionsFromSnapshot(
        model: ProtectionRuleModel,
        workbooks = this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)
    ) {
        if (!workbooks.length) {
            model.changeRuleInitState(true);
            return;
        }
        const isRange = model === this._rangeProtectionRuleModel;
        const loads = isRange ? this._rangeLoads : this._worksheetLoads;
        model.changeRuleInitState(false);
        await Promise.all(workbooks.map(async (workbook) => {
            // Each workbook tracks its latest read independently across user changes.
            const load = Symbol(workbook.getUnitId());
            loads.set(workbook, load);
            const pending = isRange ? this._loadRangePermissions(workbook, load) : this._loadWorksheetPermissions(workbook);
            await pending.catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
            if (loads.get(workbook) === load) this._finishPermissionLoad(workbook, model);
        }));
    }

    private _finishPermissionLoad(workbook: Workbook, model: ProtectionRuleModel) {
        const loads = model === this._rangeProtectionRuleModel ? this._rangeLoads : this._worksheetLoads;
        if (loads.delete(workbook) && !loads.size && !this._disposed) {
            model.changeRuleInitState(true);
        }
    }

    private async _loadWorksheetPermissions(workbook: Workbook) {
        const targets: IWorksheetPermissionRequest[] = [];
        for (const sheet of workbook.getSheets()) {
            for (const model of [this._worksheetProtectionRuleModel, this._worksheetProtectionPointRuleModel]) {
                const target = this._worksheetRequest(sheet, model);
                if (!target) continue;
                targets.push(target);
                // Until this user's decisions arrive, never inherit another user's grants or allow missing actions.
                this._applyWorksheetActions(target);
            }
        }
        if (!targets.length) return;

        const rules = targets.flatMap(({ protection }) => protection ? [protection] : []);
        const read = this._authzIoService.batchAllowed(targets.map(({ request }) => request)).then((result) => {
            const byId = new Map<string, IAllowedResponse['actions']>();
            for (const item of result) {
                if (item.unitID !== workbook.getUnitId()) continue;
                const actions = byId.get(item.objectID);
                if (actions) actions.push(...item.actions);
                else byId.set(item.objectID, [...item.actions]);
            }
            for (const target of targets) {
                const actions = byId.get(target.request.objectID);
                if (actions) this._applyWorksheetActions(target, actions);
            }
        });
        return this._trackProtectionRead(rules, read);
    }

    private _initUserChange() {
        this.disposeWithMe(
            // When the user changes, the permission points are updated. The first modification needs to be filtered here because it is a Behavior type, but in fact the user information is ready when this controller is initialized.
            this._userManagerService.currentUser$.pipe(skip(1)).subscribe(() => {
                // This is to minimize the need for access providers to update the reference to permission points when the current user changes, reducing the integration steps required.
                // If not handled this way, the access providers would have to handle the changes in user and the resulting changes in permission point references.
                const _map = this._permissionService.getAllPermissionPoint();

                this._permissionService.clearPermissionMap();

                const workbooks = this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET);
                workbooks.forEach((workbook) => {
                    const unitId = workbook.getUnitId();

                    getAllWorkbookPermissionPoint().forEach((F) => {
                        let instance = new F(unitId);
                        if (_map.has(instance.id)) {
                            instance = _map.get(instance.id) as any;
                        }
                        this._permissionService.addPermissionPoint(instance);
                    });

                    workbook.getSheets().forEach((sheet) => {
                        const subUnitId = sheet.getSheetId();
                        [...getAllWorksheetPermissionPoint(), ...getAllWorksheetPermissionPointByPointPanel()].forEach((F) => {
                            let instance = new F(unitId, subUnitId);
                            if (_map.has(instance.id)) {
                                instance = _map.get(instance.id) as any;
                            }
                            this._permissionService.addPermissionPoint(instance);
                        });

                        for (const rule of this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId)) {
                            for (const Point of getAllRangePermissionPoint()) {
                                const point = new Point(unitId, subUnitId, rule.permissionId);
                                point.value = false;
                                const subject = _map.get(point.id);
                                if (subject instanceof BehaviorSubject) {
                                    subject.next(point);
                                    this._permissionService.addPermissionPoint(subject);
                                } else {
                                    this._permissionService.addPermissionPoint(point);
                                }
                            }
                        }
                    });
                });

                this._initWorkbookPermissionFromSnapshot().catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
                this._initProtectionPermissions(workbooks);
            })
        );
    }

    public refreshPermission(unitId: string, permissionId: string) {
        for (const model of [this._worksheetProtectionRuleModel, this._worksheetProtectionPointRuleModel]) {
            const target = model.getTargetByPermissionId(unitId, permissionId);
            if (target) {
                this._refreshWorksheetRule(unitId, target[1], model, true)
                    .catch(() => trackRecovery({ operation: 'Sheet.refreshPermission', outcome: 'failed' }, this._logService.diagnostics));
            }
        }
        let needClearUndoRedo = false;
        const rangeRuleItem = this._rangeProtectionRuleModel.getTargetByPermissionId(unitId, permissionId);
        if (rangeRuleItem) {
            const [_, subUnitId] = rangeRuleItem;
            const rules = this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId)
                .filter((rule) => rule.permissionId === permissionId);
            const canApply = createRangePermissionReadGuard(this._permissionService, unitId, subUnitId, permissionId);
            const read = this._authzIoService.allowed({
                objectID: permissionId,
                unitID: unitId,
                objectType: UnitObject.SelectRange,
                actions: baseProtectionActions,
            }).then((actionList) => {
                // Re-check if the rule still exists, as it may have been deleted during the async operation
                const currentRangeItem = this._rangeProtectionRuleModel.getTargetByPermissionId(unitId, permissionId);
                if (this._disposed || currentRangeItem?.[1] !== subUnitId) {
                    return;
                }

                let key = '';
                getAllRangePermissionPoint().forEach((F) => {
                    const instance = new F(unitId, subUnitId, permissionId);
                    if (!canApply(instance.id)) return;
                    const unitActionName = instance.subType;
                    const action = actionList.find((item) => item.action === unitActionName);
                    if (typeof action?.allowed === 'boolean') {
                        const originValue = this._permissionService.getPermissionPoint(instance.id)?.value;
                        if (originValue !== action.allowed) {
                            needClearUndoRedo = true;
                        }
                        this._permissionService.updatePermissionPoint(instance.id, action.allowed);
                        key += `${action.action}_${action.allowed}`;
                    }
                });
                this._rangeProtectionRuleModel.ruleRefresh(`${permissionId}_${key}`);
                if (needClearUndoRedo) {
                    this._undoRedoService.clearUndoRedo(unitId);
                }
            });
            this._trackProtectionRead(rules, read);
        }
    }

    private _clearHistoryOnProtectionApplied() {
        // Enabling worksheet protection in Excel discards that sheet's undo and redo entries.
        // Univer clears both stacks for the entire workbook and also resets them on manual rule updates and removals.
        const protectionMutations = new Set([
            AddRangeProtectionMutation.id,
            AddWorksheetProtectionMutation.id,
            DeleteRangeProtectionMutation.id,
            DeleteWorksheetProtectionMutation.id,
            SetRangeProtectionMutation.id,
            SetWorksheetProtectionMutation.id,
            SetWorksheetPermissionPointsMutation.id,
        ]);
        this.disposeWithMe(this._commandService.onCommandExecuted(({ id, params }, options) => {
            if (!protectionMutations.has(id)) return;
            const { trigger, unitId } = params as IMutationCommonParams & { unitId: string };
            // Structural edits own their range changes, including restoration of the worksheet points.
            if (trigger === UndoCommandId || trigger === RedoCommandId) return;
            if ((id === SetRangeProtectionMutation.id || id === DeleteRangeProtectionMutation.id)
                && trigger && trigger !== SetProtectionCommand.id && trigger !== DeleteRangeProtectionCommand.id) {
                return;
            }
            // A local conversion clears history once, after the whole sequence succeeds.
            if (trigger === SetProtectionCommand.id && !options?.fromCollab && !options?.fromChangeset) return;
            if (id === AddRangeProtectionMutation.id && !(params as IAddRangeProtectionMutationParams).rules.length) return;

            this._undoRedoService.clearUndoRedo(unitId);
        }));
    }
}
