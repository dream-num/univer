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

import type { IPermissionPoint, Workbook, Worksheet } from '@univerjs/core';
import {
    ILogService,
    Inject,
    Injector,
    IPermissionService,
    IResourceManagerService,
    IUniverInstanceService,
    RxDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { takeUntil } from 'rxjs/operators';
import type { IObjectModel, IObjectPointModel } from '../type';
import { RangeProtectionRuleModel } from '../../../models/range-protection-rule.model';
import { getAllRangePermissionPoint } from '../range-permission/util';
import { getAllWorkbookPermissionPoint } from '../workbook-permission/util';
import { getAllWorksheetPermissionPoint, getAllWorksheetPermissionPointByPointPanel } from './utils';
import { WorksheetProtectionPointModel } from './worksheet-permission-point.model';
import { WorksheetProtectionRuleModel } from './worksheet-permission-rule.model';

export const RULE_MODEL_PLUGIN_NAME = 'SHEET_WORKSHEET_PROTECTION_PLUGIN';
export const POINT_MODEL_PLUGIN_NAME = 'SHEET_WORKSHEET_PROTECTION_POINT_PLUGIN';

export class WorksheetPermissionService extends RxDisposable {
    constructor(
        @Inject(IPermissionService) private _permissionService: IPermissionService,
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService,
        @Inject(Injector) readonly _injector: Injector,
        @Inject(WorksheetProtectionRuleModel) private _worksheetProtectionRuleModel: WorksheetProtectionRuleModel,
        @Inject(WorksheetProtectionPointModel) private _worksheetProtectionPointRuleModel: WorksheetProtectionPointModel,
        @Inject(IResourceManagerService) private _resourceManagerService: IResourceManagerService,
        @Inject(RangeProtectionRuleModel) private _rangeProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(ILogService) private _logService: ILogService
    ) {
        super();
        this._init();
        this._initRuleChange();
        this._initRuleSnapshot();
        this._initPointSnapshot();
    }

    private _init() {
        const handleWorkbook = (workbook: Workbook) => {
            const unitId = workbook.getUnitId();
            const handleWorksheet = (worksheet: Worksheet) => {
                const subUnitId = worksheet.getSheetId();
                // A restored sheet can still have both bindings. Do not publish grants before authorization.
                for (const [model, points] of [
                    [this._worksheetProtectionRuleModel, getAllWorksheetPermissionPoint()],
                    [this._worksheetProtectionPointRuleModel, getAllWorksheetPermissionPointByPointPanel()],
                ] as const) {
                    const rule = model.getRule(unitId, subUnitId);
                    for (const Point of points) {
                        const instance = new Point(unitId, subUnitId);
                        if (this._permissionService.getPermissionPoint(instance.id)) continue;
                        if (rule) instance.value = false;
                        this._permissionService.addPermissionPoint(instance);
                    }
                }
                this._logService.debug('[WorksheetPermissionService]', 'Initialization completed', unitId, subUnitId);
            };
            workbook.getSheets().forEach((worksheet) => {
                handleWorksheet(worksheet);
            });
            workbook.sheetCreated$.subscribe((worksheet) => {
                handleWorksheet(worksheet);
            });
            workbook.sheetDisposed$.subscribe((worksheet) => {
                const subUnitId = worksheet.getSheetId();

                const rangeRuleList = this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
                rangeRuleList.forEach((rule) => {
                    [...getAllRangePermissionPoint()].forEach((F) => {
                        const instance = new F(unitId, subUnitId, rule.permissionId);
                        this._permissionService.deletePermissionPoint(instance.id);
                    });
                });

                [...getAllWorksheetPermissionPoint(), ...getAllWorksheetPermissionPointByPointPanel()].forEach((F) => {
                    const instance = new F(unitId, subUnitId);
                    this._permissionService.deletePermissionPoint(instance.id);
                });
            });
        };

        this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET).forEach((workbook) => handleWorkbook(workbook));

        this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).pipe(takeUntil(this.dispose$)).subscribe((event) => handleWorkbook(event.unit));

        this._univerInstanceService.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET).pipe(takeUntil(this.dispose$)).subscribe((workbook) => {
            workbook.getSheets().forEach((worksheet) => {
                const unitId = workbook.getUnitId();
                const subUnitId = worksheet.getSheetId();
                [...getAllWorksheetPermissionPoint(), ...getAllWorksheetPermissionPointByPointPanel()].forEach((F) => {
                    const instance = new F(unitId, subUnitId);
                    this._permissionService.deletePermissionPoint(instance.id);
                });
            });
        });
    }

    private _initRuleChange() {
        this.disposeWithMe(this._worksheetProtectionRuleModel.ruleChange$.subscribe(({ type, unitId, subUnitId, rule, oldRule }) => {
            if (type === 'delete' || (type === 'set' && rule.permissionId !== oldRule?.permissionId)) {
                for (const Point of getAllWorksheetPermissionPoint()) {
                    const point = new Point(unitId, subUnitId);
                    this._permissionService.updatePermissionPoint(point.id, type === 'delete' ? point.value : false);
                }
            }
            if (type === 'delete') this._resetUnboundPoints(unitId, subUnitId);
        }));
        this.disposeWithMe(this._rangeProtectionRuleModel.ruleChange$.subscribe(({ type, unitId, subUnitId }) => {
            if (type === 'delete') this._resetUnboundPoints(unitId, subUnitId);
        }));
        this.disposeWithMe(this._worksheetProtectionPointRuleModel.pointChange$.subscribe(({ unitId, subUnitId }) => {
            if (!this._worksheetProtectionPointRuleModel.getRule(unitId, subUnitId)) {
                this._resetWorksheetPoints(unitId, subUnitId);
            }
        }));
    }

    // Older Facade settings may exist only as effective values, without a point rule to emit a deletion.
    private _resetUnboundPoints(unitId: string, subUnitId: string) {
        if (this._worksheetProtectionRuleModel.getRule(unitId, subUnitId)
            || this._rangeProtectionRuleModel.getSubunitRuleListLength(unitId, subUnitId)
            || this._worksheetProtectionPointRuleModel.getRule(unitId, subUnitId)) {
            return;
        }

        this._resetWorksheetPoints(unitId, subUnitId);
    }

    private _resetWorksheetPoints(unitId: string, subUnitId: string) {
        for (const Point of getAllWorksheetPermissionPointByPointPanel()) {
            const point = new Point(unitId, subUnitId);
            this._permissionService.updatePermissionPoint(point.id, point.value);
        }
    }

    private _initRuleSnapshot() {
        const toJson = (unitId: string) => {
            const rules = this._worksheetProtectionRuleModel.toObject()[unitId];
            return JSON.stringify({ [unitId]: rules });
        };
        const parseJson = (json: string): IObjectModel => {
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
                pluginName: RULE_MODEL_PLUGIN_NAME,
                businesses: [UniverInstanceType.UNIVER_SHEET],
                onLoad: (unitId, resources) => {
                    const rules = resources[unitId] ?? [];
                    this._worksheetProtectionRuleModel.fromObject({ ...this._worksheetProtectionRuleModel.toObject(), [unitId]: rules });
                    rules.forEach(({ subUnitId }) => {
                        getAllWorksheetPermissionPoint().forEach((F) => {
                            const instance = new F(unitId, subUnitId);
                            instance.value = false;
                            this._addOrUpdatePermissionPoint(instance);
                        });
                    });
                },
                onUnLoad: (unitId: string) => {
                    const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
                    if (workbook) {
                        workbook.getSheets().forEach((worksheet) => {
                            const subUnitId = worksheet.getSheetId();

                            [...getAllWorksheetPermissionPoint(), ...getAllWorksheetPermissionPointByPointPanel()].forEach((F) => {
                                const instance = new F(unitId, subUnitId);
                                this._permissionService.deletePermissionPoint(instance.id);
                            });
                        });
                        getAllWorkbookPermissionPoint().forEach((F) => {
                            const instance = new F(unitId);
                            this._permissionService.deletePermissionPoint(instance.id);
                        });
                    }

                    this._worksheetProtectionRuleModel.deleteUnitModel(unitId);
                },
            })
        );
    }

    private _initPointSnapshot() {
        const toJson = (unitId: string) => {
            const rules = this._worksheetProtectionPointRuleModel.toObject()[unitId];
            return JSON.stringify({ [unitId]: rules });
        };
        const parseJson = (json: string): IObjectPointModel => {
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
                pluginName: POINT_MODEL_PLUGIN_NAME,
                businesses: [UniverInstanceType.UNIVER_SHEET],
                onLoad: (unitId, resources) => {
                    const rules = resources[unitId] ?? [];
                    this._worksheetProtectionPointRuleModel.fromObject({ ...this._worksheetProtectionPointRuleModel.toObject(), [unitId]: rules });
                    rules.forEach(({ subUnitId }) => {
                        getAllWorksheetPermissionPointByPointPanel().forEach((F) => {
                            const instance = new F(unitId, subUnitId);
                            instance.value = false;
                            this._addOrUpdatePermissionPoint(instance);
                        });
                    });
                },
                onUnLoad: (unitId: string) => {
                    this._worksheetProtectionPointRuleModel.deleteUnitModel(unitId);
                },
            })
        );
    }

    private _addOrUpdatePermissionPoint(instance: IPermissionPoint) {
        if (this._permissionService.getPermissionPoint(instance.id)) {
            this._permissionService.updatePermissionPoint(instance.id, instance.value);
            return;
        }

        this._permissionService.addPermissionPoint(instance);
    }
}
