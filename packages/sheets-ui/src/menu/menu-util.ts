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
    IAccessor,
    IPermissionTypes,
    IRange,
    Nullable,
    Workbook,
    WorkbookPermissionPointConstructor,
    Worksheet,
} from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    EDITOR_ACTIVATED,
    FOCUSING_COMMON_DRAWINGS,
    FOCUSING_FX_BAR_EDITOR,
    FOCUSING_SHAPE_TEXT_EDITOR,
    IContextService,
    IPermissionService,
    IUniverInstanceService,
    Rectangle,
    SheetTypes,
    Tools,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import {
    IExclusiveRangeService,
    RangeProtectionPermissionEditPoint,
    RangeProtectionRuleModel,
    SheetsSelectionsService,
    WorkbookEditablePermission,
    WorksheetEditPermission,
    WorksheetProtectionRuleModel,
} from '@univerjs/sheets';
import { combineLatest, merge, of } from 'rxjs';
import { debounceTime, map, shareReplay, startWith, switchMap } from 'rxjs/operators';
import type { IEditorBridgeServiceVisibleParam } from '../services/editor-bridge.service';
import { IEditorBridgeService } from '../services/editor-bridge.service';

interface IActive {
    workbook: Workbook;
    worksheet: Worksheet;
}

/**
 * Emits the active worksheet only while it is still part of the workbook.
 *
 * `Workbook.removeSheet` clears neither the active sheet nor its permission points; the next active sheet is set by
 * a separate operation, and `deletePermissionPoint` does not notify subscribers. Menu permission chains therefore
 * have to observe sheet disposal themselves and drop a worksheet that has been removed instead of querying
 * permissions for it.
 */
function getAliveActiveSheet$(workbook: Workbook): Observable<Nullable<Worksheet>> {
    return merge(
        workbook.activeSheet$,
        workbook.sheetDisposed$.pipe(map(() => workbook.getActiveSheet(true)))
    ).pipe(
        map((worksheet) => {
            if (!worksheet || !workbook.getSheetBySheetId(worksheet.getSheetId())) {
                return null;
            }
            return worksheet;
        })
    );
}

function getActiveSheet$(univerInstanceService: IUniverInstanceService): Observable<Nullable<IActive>> {
    return univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET).pipe(switchMap((workbook) =>
        workbook
            ? getAliveActiveSheet$(workbook).pipe(map((worksheet) => {
                if (!worksheet) {
                    return null;
                }
                return { workbook, worksheet };
            }))
            : of(null)));
}

export function deriveStateFromActiveSheet$<T>(univerInstanceService: IUniverInstanceService, defaultValue: T, callback: (active: IActive) => Observable<T>) {
    return getActiveSheet$(univerInstanceService).pipe(switchMap((active) => {
        if (!active) {
            return of(defaultValue);
        }
        return callback(active);
    }));
}

/**
 * @description Get the current exclusive range disable status
 * @param accessor The accessor
 * @param {Set<string>} [disableGroupSet] The disable group set, if provided, check if the interestGroupIds contains any of the disableGroupSet, otherwise check if the interestGroupIds is not empty
 * @param {boolean} [readOnly] Only include ranges marked as read-only output.
 * @returns {Observable<boolean>} The current exclusive range disable status
 */
export function getCurrentExclusiveRangeInterest$(accessor: IAccessor, disableGroupSet?: Set<string>, readOnly = false) {
    const univerInstanceService = accessor.get(IUniverInstanceService);
    const exclusiveRangeService = accessor.get(IExclusiveRangeService);
    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const workbook$ = univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);

    return workbook$.pipe(
        switchMap((workbook) => {
            if (!workbook) {
                return of(false);
            }
            return workbook.activeSheet$.pipe(
                switchMap((worksheet) => {
                    if (!worksheet) {
                        return of(false);
                    }

                    return selectionManagerService.selectionMoveEnd$.pipe(
                        map(() => selectionManagerService.getCurrentSelections()),
                        startWith(selectionManagerService.getCurrentSelections()),
                        map((selections) => {
                            if (selections.length === 0) {
                                return false;
                            }

                            const interestGroupIds = exclusiveRangeService.getInterestGroupId([...selections], readOnly);
                            // if disableGroupSet is provided, check if the interestGroupIds contains any of the disableGroupSet
                            if (disableGroupSet) {
                                return interestGroupIds.some((groupId) => disableGroupSet.has(groupId));
                            }

                            return interestGroupIds.length > 0;
                        })
                    );
                })
            );
        })
    );
}

/**
 * Get the observable combine with exclusive range
 * @param accessor The accessor
 * @param {Observable<boolean>} observable$
 * @param {Set<string>} [disableGroupSet] The disable group set, if provided, check if the interestGroupIds contains any of the disableGroupSet, otherwise check if the interestGroupIds is not empty
 * @param {boolean} [readOnly] Only include ranges marked as read-only output.
 * @returns {Observable<boolean>} The observable combine with exclusive range
 */
export function getObservableWithExclusiveRange$(accessor: IAccessor, observable$: Observable<boolean>, disableGroupSet?: Set<string>, readOnly = false): Observable<boolean> {
    return combineLatest([observable$, getCurrentExclusiveRangeInterest$(accessor, disableGroupSet, readOnly)]).pipe(
        map(([observable, exclusiveRangeDisable]) => observable || exclusiveRangeDisable)
    );
}

// eslint-disable-next-line max-lines-per-function
export function getCurrentRangeDisable$(accessor: IAccessor, permissionTypes: IPermissionTypes = {}, supportCellEdit = false, supportShapeText = false) {
    const univerInstanceService = accessor.get(IUniverInstanceService);
    const workbook$ = univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);
    const userManagerService = accessor.get(UserManagerService);
    const editorBridgeService = accessor.has(IEditorBridgeService) ? accessor.get(IEditorBridgeService) : null;
    const contextService = accessor.get(IContextService);
    const _editorVisible$ = editorBridgeService?.visible$ ?? of<Nullable<IEditorBridgeServiceVisibleParam>>(null);

    const editorVisible$ = _editorVisible$.pipe(
        startWith(null),
        shareReplay({ bufferSize: 1, refCount: true })
    );

    const formulaEditorFocus$ = contextService.subscribeContextValue$(FOCUSING_FX_BAR_EDITOR).pipe(
        startWith(false),
        shareReplay({ bufferSize: 1, refCount: true })
    );

    const focusingShapeTextEditor$ = contextService.subscribeContextValue$(FOCUSING_SHAPE_TEXT_EDITOR).pipe(
        startWith(false),
        shareReplay({ bufferSize: 1, refCount: true })
    );

    const editorActivated$ = contextService.subscribeContextValue$(EDITOR_ACTIVATED).pipe(startWith(false));
    const observable = combineLatest([userManagerService.currentUser$, workbook$, editorVisible$, formulaEditorFocus$, focusingShapeTextEditor$, editorActivated$]).pipe(
        switchMap(([_, workbook, visible, formulaEditorFocus, focusingShapeTextEditor, editorActivated]) => {
            if (
                !workbook ||
                (visible?.visible && visible.unitId === workbook.getUnitId() && !supportCellEdit) ||
                (formulaEditorFocus && !supportCellEdit)
            ) {
                return of(true);
            }

            return getAliveActiveSheet$(workbook).pipe(
                switchMap((worksheet) => {
                    if (!worksheet || (worksheet.getConfig().type === SheetTypes.CHART &&
                        !(supportShapeText && focusingShapeTextEditor && editorActivated))) {
                        return of(true);
                    }

                    const unitId = workbook.getUnitId();
                    const subUnitId = worksheet.getSheetId();

                    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
                    const worksheetRuleModel = accessor.get(WorksheetProtectionRuleModel);

                    const selectionManagerService = accessor.get(SheetsSelectionsService);
                    const selectionChanged$ = selectionManagerService.selectionChanged$.pipe(
                        startWith(selectionManagerService.getWorkbookSelections(unitId).getSelectionsOfWorksheet(subUnitId))
                    );

                    const contextService = accessor.get(IContextService);
                    const focusedOnDrawing$ = contextService.subscribeContextValue$(FOCUSING_COMMON_DRAWINGS).pipe(startWith(false));

                    const permissionService = accessor.get(IPermissionService);
                    const permissionPointUpdate$ = permissionService.permissionPointUpdate$.pipe(
                        debounceTime(100),
                        startWith(null)
                    );

                    return combineLatest([selectionChanged$, focusedOnDrawing$, permissionPointUpdate$]).pipe(
                        switchMap(([selection, focusOnDrawings]) => {
                            if (focusOnDrawings && !focusingShapeTextEditor) {
                                return of(true);
                            }

                            const { workbookTypes = [WorkbookEditablePermission], worksheetTypes, rangeTypes } = permissionTypes;

                            const permissionIds: string[] = [];

                            workbookTypes?.forEach((F) => {
                                permissionIds.push(new F(unitId).id);
                            });

                            worksheetTypes?.forEach((F) => {
                                permissionIds.push(new F(unitId, subUnitId).id);
                            });

                            const worksheetRule = worksheetRuleModel.getRule(unitId, subUnitId);

                            if (worksheetRule) {
                                return permissionService.composePermission$(permissionIds).pipe(map((list) => {
                                    return list.some((item) => item.value === false);
                                }));
                            }

                            const selectionRanges = selection?.map((selection) => selection.range);
                            const rules = rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                                return selectionRanges?.some((range) => {
                                    return rule.ranges.some((ruleRange) => Rectangle.intersects(range, ruleRange));
                                });
                            });

                            rangeTypes?.forEach((F) => {
                                rules.forEach((rule) => {
                                    permissionIds.push(new F(unitId, subUnitId, rule.permissionId).id);
                                });
                            });

                            return permissionService.composePermission$(permissionIds).pipe(map((list) => {
                                return list.some((item) => item.value === false);
                            }));
                        })
                    );
                })
            );
        })
    );

    return observable;
}

export function getBaseRangeMenuHidden$(accessor: IAccessor) {
    const univerInstanceService = accessor.get(IUniverInstanceService);

    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
    const permissionService = accessor.get(IPermissionService);

    return combineLatest([
        getActiveSheet$(univerInstanceService),
        merge(selectionManagerService.selectionMoveEnd$, permissionService.permissionPointUpdate$.pipe(debounceTime(100))).pipe(startWith(null)),
    ]).pipe(
        map(([active]) => {
            const range = selectionManagerService.getCurrentLastSelection()?.range;
            if (!active || !range) return true;

            const { workbook, worksheet } = active;
            if (worksheet.getConfig().type === SheetTypes.CHART) {
                return true;
            }

            const unitId = workbook.getUnitId();
            const subUnitId = worksheet.getSheetId();

            const permissionIds: string[] = [new WorkbookEditablePermission(unitId).id, new WorksheetEditPermission(unitId, subUnitId).id];

            rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                return rule.ranges.some((ruleRange) => Rectangle.intersects(range, ruleRange));
            }).forEach((rule) => {
                permissionIds.push(new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);
            });

            return permissionService.composePermission(permissionIds).some((item) => item.value === false);
        })
    );
}

export function getInsertAfterMenuHidden$(accessor: IAccessor, type: 'row' | 'col') {
    const univerInstanceService = accessor.get(IUniverInstanceService);

    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
    const permissionService = accessor.get(IPermissionService);

    return combineLatest([
        getActiveSheet$(univerInstanceService),
        merge(selectionManagerService.selectionMoveEnd$, permissionService.permissionPointUpdate$.pipe(debounceTime(100))).pipe(startWith(null)),
    ]).pipe(
        map(([active]) => {
            const range = selectionManagerService.getCurrentLastSelection()?.range;
            if (!active || !range) return true;

            const { workbook, worksheet } = active;
            if (worksheet.getConfig().type === SheetTypes.CHART) {
                return true;
            }

            const unitId = workbook.getUnitId();
            const subUnitId = worksheet.getSheetId();

            const permissionIds: string[] = [new WorkbookEditablePermission(unitId).id, new WorksheetEditPermission(unitId, subUnitId).id];

            rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                if (type === 'row') {
                    return rule.ranges.some((ruleRange) => {
                        return range.endRow > ruleRange.startRow && range.endRow <= ruleRange.endRow;
                    });
                } else {
                    return rule.ranges.some((ruleRange) => {
                        return range.endColumn > ruleRange.startColumn && range.endColumn <= ruleRange.endColumn;
                    });
                }
            }).forEach((rule) => {
                permissionIds.push(new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);
            });

            return permissionService.composePermission(permissionIds).some((item) => item.value === false);
        })
    );
}

export function getInsertBeforeMenuHidden$(accessor: IAccessor, type: 'row' | 'col') {
    const univerInstanceService = accessor.get(IUniverInstanceService);

    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
    const permissionService = accessor.get(IPermissionService);

    return combineLatest([
        getActiveSheet$(univerInstanceService),
        merge(selectionManagerService.selectionMoveEnd$, permissionService.permissionPointUpdate$.pipe(debounceTime(100))).pipe(startWith(null)),
    ]).pipe(
        map(([active]) => {
            const range = selectionManagerService.getCurrentLastSelection()?.range;
            if (!active || !range) return true;

            const { workbook, worksheet } = active;
            if (worksheet.getConfig().type === SheetTypes.CHART) {
                return true;
            }

            const unitId = workbook.getUnitId();
            const subUnitId = worksheet.getSheetId();

            const permissionIds: string[] = [new WorkbookEditablePermission(unitId).id, new WorksheetEditPermission(unitId, subUnitId).id];

            rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                if (type === 'row') {
                    return rule.ranges.some((ruleRange) => {
                        return range.startRow > ruleRange.startRow && range.startRow <= ruleRange.endRow;
                    });
                } else {
                    return rule.ranges.some((ruleRange) => {
                        return range.startColumn > ruleRange.startColumn && range.startColumn <= ruleRange.endColumn;
                    });
                }
            }).forEach((rule) => {
                permissionIds.push(new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);
            });

            return permissionService.composePermission(permissionIds).some((item) => item.value === false);
        })
    );
}

export function getDeleteMenuHidden$(accessor: IAccessor, type: 'row' | 'col') {
    const univerInstanceService = accessor.get(IUniverInstanceService);

    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);

    const permissionService = accessor.get(IPermissionService);

    return combineLatest([
        getActiveSheet$(univerInstanceService),
        merge(selectionManagerService.selectionMoveEnd$, permissionService.permissionPointUpdate$.pipe(debounceTime(100))).pipe(startWith(null)),
    ]).pipe(
        map(([active]) => {
            const range = selectionManagerService.getCurrentLastSelection()?.range;
            if (!active || !range) return true;

            const { workbook, worksheet } = active;
            if (worksheet.getConfig().type === SheetTypes.CHART) {
                return true;
            }

            const unitId = workbook.getUnitId();
            const subUnitId = worksheet.getSheetId();

            const permissionIds: string[] = [new WorkbookEditablePermission(unitId).id, new WorksheetEditPermission(unitId, subUnitId).id];

            const rowColRangeExpand = Tools.deepClone(range) as IRange;

            if (type === 'row') {
                rowColRangeExpand.startColumn = 0;
                rowColRangeExpand.endColumn = worksheet.getColumnCount() - 1;
            } else {
                rowColRangeExpand.startRow = 0;
                rowColRangeExpand.endRow = worksheet.getRowCount() - 1;
            }

            rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                return rule.ranges.some((ruleRange) => Rectangle.intersects(rowColRangeExpand, ruleRange));
            }).forEach((rule) => {
                permissionIds.push(new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);
            });

            return permissionService.composePermission(permissionIds).some((item) => item.value === false);
        })
    );
}

export function getCellMenuHidden$(accessor: IAccessor, type: 'row' | 'col') {
    const univerInstanceService = accessor.get(IUniverInstanceService);

    const selectionManagerService = accessor.get(SheetsSelectionsService);
    const rangeProtectionRuleModel = accessor.get(RangeProtectionRuleModel);

    const permissionService = accessor.get(IPermissionService);

    return combineLatest([
        getActiveSheet$(univerInstanceService),
        merge(selectionManagerService.selectionMoveEnd$, permissionService.permissionPointUpdate$.pipe(debounceTime(100))).pipe(startWith(null)),
    ]).pipe(
        map(([active]) => {
            const range = selectionManagerService.getCurrentLastSelection()?.range;
            if (!active || !range) return true;

            const { workbook, worksheet } = active;
            if (worksheet.getConfig().type === SheetTypes.CHART) {
                return true;
            }

            const unitId = workbook.getUnitId();
            const subUnitId = worksheet.getSheetId();

            const permissionIds: string[] = [new WorkbookEditablePermission(unitId).id, new WorksheetEditPermission(unitId, subUnitId).id];

            const rowColRangeExpand = Tools.deepClone(range) as IRange;
            if (type === 'row') {
                rowColRangeExpand.endRow = worksheet.getRowCount() - 1;
            } else {
                rowColRangeExpand.endColumn = worksheet.getColumnCount() - 1;
            }

            rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId).filter((rule) => {
                return rule.ranges.some((ruleRange) => Rectangle.intersects(rowColRangeExpand, ruleRange));
            }).forEach((rule) => {
                permissionIds.push(new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);
            });

            return permissionService.composePermission(permissionIds).some((item) => item.value === false);
        })
    );
}

export function getWorkbookPermissionDisable$(accessor: IAccessor, workbookPermissionTypes: WorkbookPermissionPointConstructor[]) {
    const univerInstanceService = accessor.get(IUniverInstanceService);
    const workbook$ = univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
    const permissionService = accessor.get(IPermissionService);
    const userManagerService = accessor.get(UserManagerService);

    return combineLatest([userManagerService.currentUser$, workbook$]).pipe(
        switchMap(([_user, workbook]) => {
            if (!workbook) {
                return of(true);
            }

            return workbook.activeSheet$.pipe(
                switchMap((worksheet) => {
                    if (!worksheet) {
                        return of(true);
                    }

                    const unitId = workbook.getUnitId();
                    const subUnitId = worksheet.getSheetId();

                    const selectionProtectionRuleModel = accessor.get(RangeProtectionRuleModel);
                    const worksheetProtectionRuleModel = accessor.get(WorksheetProtectionRuleModel);

                    const workbookPermissionIds: string[] = [];
                    workbookPermissionTypes.forEach((F) => workbookPermissionIds.push(new F(unitId).id));

                    const permission$ = permissionService.composePermission$(workbookPermissionIds).pipe(
                        map((list) => list.every((item) => item.value === true))
                    ) ?? of(false);

                    const ruleChange$ = merge(
                        selectionProtectionRuleModel.ruleChange$,
                        worksheetProtectionRuleModel.ruleChange$
                    ).pipe(
                        startWith(null)
                    );

                    return combineLatest([permission$, ruleChange$]).pipe(
                        map(([permission, _]) => {
                            if (!permission) return true;

                            const worksheetRule = worksheetProtectionRuleModel.getRule(unitId, subUnitId);
                            if (worksheetRule?.permissionId) return true;

                            const subUnitRuleList = selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId)?.filter((item) => item?.permissionId);
                            return subUnitRuleList.length > 0;
                        })
                    );
                })
            );
        })
    );
}
