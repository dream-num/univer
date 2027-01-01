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
    ICellData,
    ICellDataForSheetInterceptor,
    ICommandInfo,
    IObjectMatrixPrimitiveType,
    IPermissionPoint,
    IPermissionTypes,
    IRange,
    Nullable,
    Workbook,
    WorkbookPermissionPointConstructor,
} from '@univerjs/core';
import type { ISetDefinedNameMutationParam } from '@univerjs/engine-formula';
import type { UnitAction } from '@univerjs/protocol';
import {
    CustomCommandExecutionError,
    Direction,
    Disposable,
    DisposableCollection,
    ICommandService,
    Inject,
    IPermissionService,
    isICellData,
    IUniverInstanceService,
    LocaleService,
    MAX_COLUMN_COUNT,
    MAX_ROW_COUNT,
    moveRangeByOffset,
    ObjectMatrix,
    PermissionStatus,
    Range,
    RANGE_TYPE,
    Rectangle,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import {
    deserializeRangeWithSheetWithCache,
    FormulaDataModel,
    handleRefStringInfo,
    IDefinedNamesService,
    IFunctionService,
    LexerTreeBuilder,
    matchToken,
    normalizeFormulaUnitName,
    operatorToken,
    sequenceNodeType,
} from '@univerjs/engine-formula';
import { UnitObject } from '@univerjs/protocol';
import { Subject } from 'rxjs';
import type { IAddRangeProtectionCommandParams } from '../../commands/commands/add-range-protection.command';
import type { IAddMergeCommandParams } from '../../commands/commands/add-worksheet-merge.command';
import type { IAddWorksheetProtectionParams } from '../../commands/commands/add-worksheet-protection.command';
import type { IAutoFillCommandParams } from '../../commands/commands/auto-fill.command';
import type { IClearSelectionAllCommandParams } from '../../commands/commands/clear-selection-all.command';
import type { IClearSelectionContentCommandParams } from '../../commands/commands/clear-selection-content.command';
import type { IClearSelectionFormatCommandParams } from '../../commands/commands/clear-selection-format.command';
import type { ICopySheetCommandParams } from '../../commands/commands/copy-worksheet.command';
import type { IDeleteRangeMoveLeftCommandParams } from '../../commands/commands/delete-range-move-left.command';
import type { IDeleteRangeMoveUpCommandParams } from '../../commands/commands/delete-range-move-up.command';
import type { DeleteRangeProtectionParams } from '../../commands/commands/delete-range-protection.command';
import type { IDeleteWorksheetProtectionParams } from '../../commands/commands/delete-worksheet-protection.command';
import type { IInsertRangeMoveDownCommandParams } from '../../commands/commands/insert-range-move-down.command';
import type { IInsertRangeMoveRightCommandParams } from '../../commands/commands/insert-range-move-right.command';
import type { IInsertColCommandParams, IInsertRowCommandParams } from '../../commands/commands/insert-row-col.command';
import type { IInsertSheetCommandParams } from '../../commands/commands/insert-sheet.command';
import type { IMoveRangeCommandParams } from '../../commands/commands/move-range.command';
import type { IMoveColsCommandParams, IMoveRowsCommandParams } from '../../commands/commands/move-rows-cols.command';
import type {
    IRemoveColByRangeCommandParams,
    IRemoveRowByRangeCommandParams,
} from '../../commands/commands/remove-row-col.command';
import type { IRemoveSheetCommandParams } from '../../commands/commands/remove-sheet.command';
import type { IRemoveWorksheetMergeCommandParams } from '../../commands/commands/remove-worksheet-merge.command';
import type { IReorderRangeCommandParams } from '../../commands/commands/reorder-range.command';
import type { ISetBorderCommandParams } from '../../commands/commands/set-border.command';
import type {
    ISetColHiddenCommandParams,
    ISetSpecificColsVisibleCommandParams,
} from '../../commands/commands/set-col-visible.command';
import type { ICancelFrozenCommandParams, ISetFrozenCommandParams } from '../../commands/commands/set-frozen.command';
import type { ISetGridlinesColorCommandParams } from '../../commands/commands/set-gridlines-color.command';
import type { ISetProtectionParams } from '../../commands/commands/set-protection.command';
import type { ISetRangeCustomMetadataCommandParams } from '../../commands/commands/set-range-custom-metadata.command';
import type { ISetRangePermissionPointParams } from '../../commands/commands/set-range-permission-point.command';
import type { ISetRangeValuesCommandParams } from '../../commands/commands/set-range-values.command';
import type {
    ISetRowHiddenCommandParams,
    ISetSpecificRowsVisibleCommandParams,
} from '../../commands/commands/set-row-visible.command';
import type { ISetStyleCommandParams } from '../../commands/commands/set-style.command';
import type { ISetTabColorCommandParams } from '../../commands/commands/set-tab-color.command';
import type { ISetWorkbookNameCommandParams } from '../../commands/commands/set-workbook-name.command';
import type { ISetColWidthCommandParams } from '../../commands/commands/set-worksheet-col-width.command';
import type { ISetWorksheetHiddenCommandParams } from '../../commands/commands/set-worksheet-hide.command';
import type { ISetWorksheetNameCommandParams } from '../../commands/commands/set-worksheet-name.command';
import type { ISetWorksheetOrderCommandParams } from '../../commands/commands/set-worksheet-order.command';
import type { ISetWorksheetPermissionPointsCommandParams } from '../../commands/commands/set-worksheet-permission-points.command';
import type {
    ISetRowHeightCommandParams,
    ISetWorksheetRowIsAutoHeightCommandParams,
} from '../../commands/commands/set-worksheet-row-height.command';
import type { ISetWorksheetShowCommandParams } from '../../commands/commands/set-worksheet-show.command';
import type { ISplitTextToColumnsCommandParams } from '../../commands/commands/split-text-to-columns.command';
import type { ITextToNumberCommandParams } from '../../commands/commands/text-to-number.command';
import type { IToggleCellCheckboxCommandParams } from '../../commands/commands/toggle-checkbox.command';
import type { IToggleGridlinesCommandParams } from '../../commands/commands/toggle-gridlines.command';
import type { ISetWorkbookCalculationSettingsMutationParams } from '../../commands/mutations/set-workbook-calculation-settings.mutation';
import type { ISetWorksheetColumnCountMutationParams } from '../../commands/mutations/set-worksheet-column-count.mutation';
import type { ISetWorksheetDefaultStyleMutationParams } from '../../commands/mutations/set-worksheet-default-style.mutation';
import type { ISetWorksheetRowCountMutationParams } from '../../commands/mutations/set-worksheet-row-count.mutation';
import type { LocaleKey } from '../../locale/types';
import { splitRangeText } from '../../basics/split-range-text';
import { AddRangeProtectionCommand } from '../../commands/commands/add-range-protection.command';
import { AddWorksheetMergeCommand } from '../../commands/commands/add-worksheet-merge.command';
import { AddWorksheetProtectionCommand } from '../../commands/commands/add-worksheet-protection.command';
import { AutoFillCommand } from '../../commands/commands/auto-fill.command';
import { ClearSelectionAllCommand } from '../../commands/commands/clear-selection-all.command';
import { ClearSelectionContentCommand } from '../../commands/commands/clear-selection-content.command';
import { ClearSelectionFormatCommand } from '../../commands/commands/clear-selection-format.command';
import { CopySheetCommand } from '../../commands/commands/copy-worksheet.command';
import { DeleteRangeMoveLeftCommand } from '../../commands/commands/delete-range-move-left.command';
import { DeleteRangeMoveUpCommand } from '../../commands/commands/delete-range-move-up.command';
import {
    DeleteRangeProtectionCommand,
    getRangeRulesToDelete,
} from '../../commands/commands/delete-range-protection.command';
import { DeleteWorksheetProtectionCommand } from '../../commands/commands/delete-worksheet-protection.command';
import { InsertDefinedNameCommand } from '../../commands/commands/insert-defined-name.command';
import { InsertRangeMoveDownCommand } from '../../commands/commands/insert-range-move-down.command';
import { InsertRangeMoveRightCommand } from '../../commands/commands/insert-range-move-right.command';
import { InsertColByRangeCommand, InsertRowByRangeCommand } from '../../commands/commands/insert-row-col.command';
import { InsertSheetCommand } from '../../commands/commands/insert-sheet.command';
import { MoveRangeCommand } from '../../commands/commands/move-range.command';
import { MoveColsCommand, MoveRowsCommand } from '../../commands/commands/move-rows-cols.command';
import { RemoveDefinedNameCommand } from '../../commands/commands/remove-defined-name.command';
import { RemoveColByRangeCommand, RemoveRowByRangeCommand } from '../../commands/commands/remove-row-col.command';
import { RemoveSheetCommand } from '../../commands/commands/remove-sheet.command';
import { RemoveWorksheetMergeCommand } from '../../commands/commands/remove-worksheet-merge.command';
import { ReorderRangeCommand } from '../../commands/commands/reorder-range.command';
import { SetBorderCommand } from '../../commands/commands/set-border.command';
import {
    SetColHiddenCommand,
    SetSelectedColsVisibleCommand,
    SetSpecificColsVisibleCommand,
} from '../../commands/commands/set-col-visible.command';
import { SetDefinedNameCommand } from '../../commands/commands/set-defined-name.command';
import { CancelFrozenCommand, SetFrozenCommand } from '../../commands/commands/set-frozen.command';
import { SetGridlinesColorCommand } from '../../commands/commands/set-gridlines-color.command';
import { SetProtectionCommand } from '../../commands/commands/set-protection.command';
import { SetRangeCustomMetadataCommand } from '../../commands/commands/set-range-custom-metadata.command';
import { SetRangePermissionPointCommand } from '../../commands/commands/set-range-permission-point.command';
import { SetRangeValuesCommand } from '../../commands/commands/set-range-values.command';
import {
    SetRowHiddenCommand,
    SetSelectedRowsVisibleCommand,
    SetSpecificRowsVisibleCommand,
} from '../../commands/commands/set-row-visible.command';
import { SetStyleCommand } from '../../commands/commands/set-style.command';
import { SetTabColorCommand } from '../../commands/commands/set-tab-color.command';
import { SetWorkbookCalculationSettingsCommand } from '../../commands/commands/set-workbook-calculation-settings.command';
import { SetWorkbookNameCommand } from '../../commands/commands/set-workbook-name.command';
import { DeltaColumnWidthCommand, SetColWidthCommand } from '../../commands/commands/set-worksheet-col-width.command';
import { SetWorksheetColumnCountCommand } from '../../commands/commands/set-worksheet-column-count.command';
import { SetWorksheetDefaultStyleCommand } from '../../commands/commands/set-worksheet-default-style.command';
import { SetWorksheetHideCommand } from '../../commands/commands/set-worksheet-hide.command';
import { SetWorksheetNameCommand } from '../../commands/commands/set-worksheet-name.command';
import { SetWorksheetOrderCommand } from '../../commands/commands/set-worksheet-order.command';
import {
    isWorksheetProtectionChange,
    SetWorksheetPermissionPointsCommand,
} from '../../commands/commands/set-worksheet-permission-points.command';
import { SetWorksheetRowCountCommand } from '../../commands/commands/set-worksheet-row-count.command';
import {
    DeltaRowHeightCommand,
    SetRowHeightCommand,
    SetWorksheetRowIsAutoHeightCommand,
} from '../../commands/commands/set-worksheet-row-height.command';
import { SetWorksheetShowCommand } from '../../commands/commands/set-worksheet-show.command';
import { SplitTextToColumnsCommand } from '../../commands/commands/split-text-to-columns.command';
import { TextToNumberCommand } from '../../commands/commands/text-to-number.command';
import { ToggleCellCheckboxCommand } from '../../commands/commands/toggle-checkbox.command';
import { ToggleGridlinesCommand } from '../../commands/commands/toggle-gridlines.command';
import { getSheetCommandTarget } from '../../commands/commands/utils/target-util';
import { SetWorksheetNameMutation } from '../../commands/mutations/set-worksheet-name.mutation';
import { RangeProtectionRuleModel } from '../../models/range-protection-rule.model';
import { IAutoFillService } from '../../services/auto-fill/auto-fill.service';
import { AUTO_FILL_APPLY_TYPE } from '../../services/auto-fill/type';
import { RangeProtectionPermissionDeleteProtectionPoint } from '../../services/permission/permission-point/range/delete-protection';
import { RangeProtectionPermissionEditPoint } from '../../services/permission/permission-point/range/edit';
import { RangeProtectionPermissionManageCollaPoint } from '../../services/permission/permission-point/range/manage-collaborator';
import { RangeProtectionPermissionViewPoint } from '../../services/permission/permission-point/range/view';
import { WorkbookCopySheetPermission } from '../../services/permission/permission-point/workbook/copy-sheet';
import { WorkbookCreateProtectPermission } from '../../services/permission/permission-point/workbook/create-permission';
import { WorkbookCreateSheetPermission } from '../../services/permission/permission-point/workbook/create-sheet';
import { WorkbookDeleteColumnPermission } from '../../services/permission/permission-point/workbook/delete-column';
import { WorkbookDeleteRowPermission } from '../../services/permission/permission-point/workbook/delete-row';
import { WorkbookDeleteSheetPermission } from '../../services/permission/permission-point/workbook/delete-sheet';
import { WorkbookEditablePermission } from '../../services/permission/permission-point/workbook/editable';
import { WorkbookHideSheetPermission } from '../../services/permission/permission-point/workbook/hide-sheet';
import { WorkbookInsertColumnPermission } from '../../services/permission/permission-point/workbook/insert-column';
import { WorkbookInsertRowPermission } from '../../services/permission/permission-point/workbook/insert-row';
import {
    WorkbookManageCollaboratorPermission,
} from '../../services/permission/permission-point/workbook/manage-collaborator';
import { WorkbookMoveSheetPermission } from '../../services/permission/permission-point/workbook/move-sheet';
import { WorkbookRenameSheetPermission } from '../../services/permission/permission-point/workbook/rename-sheet';
import { WorksheetDeleteColumnPermission } from '../../services/permission/permission-point/worksheet/delete-column';
import { WorksheetDeleteProtectionPermission } from '../../services/permission/permission-point/worksheet/delete-protection';
import { WorksheetDeleteRowPermission } from '../../services/permission/permission-point/worksheet/delete-row';
import { WorksheetEditPermission } from '../../services/permission/permission-point/worksheet/edit';
import { WorksheetInsertColumnPermission } from '../../services/permission/permission-point/worksheet/insert-column';
import { WorksheetInsertRowPermission } from '../../services/permission/permission-point/worksheet/insert-row';
import { WorksheetManageCollaboratorPermission } from '../../services/permission/permission-point/worksheet/manage-collaborator';
import { WorksheetSetCellStylePermission } from '../../services/permission/permission-point/worksheet/set-cell-style';
import { WorksheetSetCellValuePermission } from '../../services/permission/permission-point/worksheet/set-cell-value';
import {
    WorksheetSetColumnStylePermission,
} from '../../services/permission/permission-point/worksheet/set-column-style';
import { WorksheetSetRowStylePermission } from '../../services/permission/permission-point/worksheet/set-row-style';
import { WorksheetSortPermission } from '../../services/permission/permission-point/worksheet/sort';
import { WorksheetViewPermission } from '../../services/permission/permission-point/worksheet/view';
import {
    WorksheetProtectionRuleModel,
} from '../../services/permission/worksheet-permission/worksheet-permission-rule.model';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { SCOPE_WORKBOOK_VALUE_DEFINED_NAME } from '../defined-name-data.controller';

/* eslint-disable complexity */
/* eslint-disable max-lines-per-function */

type ICellPermission = Record<UnitAction, boolean> & { ruleId?: string; ranges?: IRange[] };

interface IFormulaPermissionContext {
    unitId: string;
    subUnitId: string;
    row: number;
    column: number;
}

export class SheetPermissionCheckController extends Disposable {
    disposableCollection = new DisposableCollection();

    private _triggerPermissionUIEvent$ = new Subject<string>();
    public triggerPermissionUIEvent$ = this._triggerPermissionUIEvent$.asObservable();

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @IPermissionService private readonly _permissionService: IPermissionService,
        @Inject(SheetsSelectionsService) private readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(RangeProtectionRuleModel) private _rangeProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(WorksheetProtectionRuleModel) private _worksheetProtectionRuleModel: WorksheetProtectionRuleModel,
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @Inject(LexerTreeBuilder) private readonly _lexerTreeBuilder: LexerTreeBuilder,
        @IDefinedNamesService private readonly _definedNamesService: IDefinedNamesService,
        @IAutoFillService private readonly _autoFillService: IAutoFillService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @IFunctionService private readonly _functionService: IFunctionService
    ) {
        super();
        this._initialize();
    }

    private _initialize(): void {
        this._commandExecutedListener();
        this.disposeWithMe(this._autoFillService.addHook({
            id: 'permission-check',
            onValidateFillData: ({ unitId, subUnitId }, _direction, applyType, cellValue) => {
                if (applyType === AUTO_FILL_APPLY_TYPE.ONLY_FORMAT) {
                    return;
                }

                // Resolve shared followers from the proposed data without updating the formula model.
                const formulas = new ObjectMatrix(this._formulaDataModel.updateFormulaData(unitId, subUnitId, cellValue));
                new ObjectMatrix(cellValue).forValue((row, column) => {
                    const formula = formulas.getValue(row, column);
                    if (!formula?.f) {
                        return;
                    }

                    const formulaString = this._lexerTreeBuilder.moveFormulaRefOffset(
                        formula.f,
                        formula.x ?? 0,
                        formula.y ?? 0
                    );
                    if (!this._permissionCheckWithFormula({
                        unitId,
                        subUnitId,
                        range: { startRow: row, endRow: row, startColumn: column, endColumn: column },
                        value: { f: formulaString },
                    })) {
                        this.blockExecuteWithoutPermission(this._localeService.t<LocaleKey>('sheets.permission.dialog.formulaErr'));
                    }
                });
            },
        }));
    }

    private _commandExecutedListener() {
        this.disposeWithMe(
            this._commandService.beforeCommandExecuted((commandInfo: ICommandInfo) => {
                this._getPermissionCheck(commandInfo);
            })
        );
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo) => {
                if (command.id === SetWorksheetNameMutation.id) {
                    const target = getSheetCommandTarget(this._univerInstanceService, command.params);
                    if (!target) return;

                    const { unitId, subUnitId } = target;

                    const worksheetRule = this._worksheetProtectionRuleModel.getRule(unitId, subUnitId);
                    if (worksheetRule) {
                        this._worksheetProtectionRuleModel.ruleRefresh(worksheetRule.permissionId);
                    }

                    const selectionRuleList = this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
                    if (selectionRuleList.length) {
                        this._rangeProtectionRuleModel.ruleRefresh(subUnitId);
                    }
                }
            })
        );
    }

    public blockExecuteWithoutPermission(errorMsg: string) {
        this._triggerPermissionUIEvent$.next(errorMsg);
        throw new CustomCommandExecutionError('have no permission');
    }

    private _getPermissionCheck(commandInfo: ICommandInfo) {
        const { id } = commandInfo;

        let permission = true;
        let errorMsg = '';
        let params;

        switch (id) {
            // set cell value
            case SetRangeValuesCommand.id:
                params = commandInfo.params as ISetRangeValuesCommandParams;

                if (isICellData(params.value) && params.value.f) {
                    permission = this._permissionCheckWithFormula(params);
                    errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.formulaErr');
                } else {
                    permission = this._permissionCheckBySetRangeValue(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        params
                    );
                    errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                }
                break;

            // set cell style
            case SetStyleCommand.id:
                params = commandInfo.params as ISetStyleCommandParams<unknown>;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellStylePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params.range ? [params.range] : undefined,
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setStyleErr');
                break;
            case SetBorderCommand.id:
                params = commandInfo.params as ISetBorderCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellStylePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setStyleErr');
                break;

            // clear all/content/format
            case ClearSelectionAllCommand.id:
                params = commandInfo.params as IClearSelectionAllCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellValuePermission, WorksheetSetCellStylePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;
            case ClearSelectionContentCommand.id:
                params = commandInfo.params as IClearSelectionContentCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;
            case ClearSelectionFormatCommand.id:
                params = commandInfo.params as IClearSelectionFormatCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellStylePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setStyleErr');
                break;

            // merge and unmerge cells
            case AddWorksheetMergeCommand.id:
                params = commandInfo.params as IAddMergeCommandParams | undefined;

                // Merge variants expand each selection into per-row/per-column rectangles that cover
                // the same cells, so the original selections are enough to resolve protected ranges.
                permission = params
                    ? this.permissionCheckWithRanges(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission, WorksheetSetCellValuePermission, WorksheetSetCellStylePermission],
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        params.selections,
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;
            case RemoveWorksheetMergeCommand.id:
                params = commandInfo.params as IRemoveWorksheetMergeCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetSetCellValuePermission, WorksheetSetCellStylePermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // sort
            case ReorderRangeCommand.id:
                params = commandInfo.params as IReorderRangeCommandParams | undefined;

                // SortRangeCommand and every sort entry point funnel into ReorderRangeCommand.
                permission = params
                    ? this.permissionCheckWithRanges(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetSortPermission, WorksheetEditPermission],
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        [params.range],
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // set column width
            case DeltaColumnWidthCommand.id:
                permission = this.permissionCheckWithoutRange(
                    {
                        worksheetTypes: [WorksheetSetColumnStylePermission],
                    }
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetColWidthCommand.id:
                params = commandInfo.params as ISetColWidthCommandParams;

                permission = this.permissionCheckWithoutRange(
                    {
                        worksheetTypes: [WorksheetSetColumnStylePermission],
                    },
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;

            // set row height
            case DeltaRowHeightCommand.id:
                permission = this.permissionCheckWithoutRange(
                    {
                        worksheetTypes: [WorksheetSetRowStylePermission],
                    }
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetRowHeightCommand.id:
            case SetWorksheetRowIsAutoHeightCommand.id:
                params = commandInfo.params as ISetRowHeightCommandParams | ISetWorksheetRowIsAutoHeightCommandParams;

                permission = this.permissionCheckWithoutRange(
                    {
                        worksheetTypes: [WorksheetSetRowStylePermission],
                    },
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;

            // move rows/columns/ranges
            case MoveRowsCommand.id:
            case MoveColsCommand.id:
                params = commandInfo.params as IMoveRowsCommandParams | IMoveColsCommandParams;

                permission = this._permissionCheckByMoveRowsColsCommand(params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.moveRowColErr');
                break;
            case MoveRangeCommand.id:
                params = commandInfo.params as IMoveRangeCommandParams;

                permission = this._permissionCheckByMoveRangeCommand(params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.moveRangeErr');
                break;

            // insert row/column
            case InsertRowByRangeCommand.id:
            case InsertColByRangeCommand.id:
                params = commandInfo.params as IInsertRowCommandParams | IInsertColCommandParams;

                permission = this._permissionCheckByInsertRowColCommand(params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.insertRowColErr');
                break;

            // remove row/column
            case RemoveRowByRangeCommand.id:
                params = commandInfo.params as IRemoveRowByRangeCommandParams;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission, WorkbookDeleteRowPermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetDeleteRowPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    [params.range],
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.removeRowColErr');
                break;
            case RemoveColByRangeCommand.id:
                params = commandInfo.params as IRemoveRowByRangeCommandParams | IRemoveColByRangeCommandParams;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission, WorkbookDeleteColumnPermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetDeleteColumnPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    [params.range],
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.removeRowColErr');
                break;

            // workbook operations
            case SetWorkbookNameCommand.id:
                params = commandInfo.params as ISetWorkbookNameCommandParams | undefined;

                // There is no workbook-rename permission point in the protocol; the server enforces
                // Unit Edit for this changeset, so mirror it with the workbook edit point.
                permission = params
                    ? this.permissionCheckByPoints([new WorkbookEditablePermission(params.unitId)])
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.workbookEditErr');
                break;

            // worksheet operations
            case SetWorksheetOrderCommand.id:
                params = commandInfo.params as ISetWorksheetOrderCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookMoveSheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case SetWorksheetNameCommand.id:
                params = commandInfo.params as ISetWorksheetNameCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookRenameSheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case SetWorksheetShowCommand.id:
            case SetWorksheetHideCommand.id:
                params = commandInfo.params as ISetWorksheetShowCommandParams | ISetWorksheetHiddenCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookHideSheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case SetTabColorCommand.id:
                params = commandInfo.params as ISetTabColorCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case InsertSheetCommand.id:
                params = commandInfo.params as IInsertSheetCommandParams | undefined;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookCreateSheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case RemoveSheetCommand.id:
                params = commandInfo.params as IRemoveSheetCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookDeleteSheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;
            case CopySheetCommand.id:
                params = commandInfo.params as ICopySheetCommandParams;

                permission = this._permissionCheckByWorksheetCommand([WorkbookEditablePermission, WorkbookCopySheetPermission], params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;

            // set row/column style
            case SetSpecificColsVisibleCommand.id:
                params = commandInfo.params as ISetSpecificColsVisibleCommandParams;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetSetColumnStylePermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params.ranges,
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetSpecificRowsVisibleCommand.id:
                params = commandInfo.params as ISetSpecificRowsVisibleCommandParams;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetSetRowStylePermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params.ranges,
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetSelectedColsVisibleCommand.id:
                permission = this.permissionCheckWithRanges({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetEditPermission, WorksheetSetColumnStylePermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetSelectedRowsVisibleCommand.id:
                permission = this.permissionCheckWithRanges({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetEditPermission, WorksheetSetRowStylePermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;

            // hide rows/columns
            case SetColHiddenCommand.id:
                params = commandInfo.params as ISetColHiddenCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetSetColumnStylePermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    this._getRangesForHideCommand(params, RANGE_TYPE.COLUMN),
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;
            case SetRowHiddenCommand.id:
                params = commandInfo.params as ISetRowHiddenCommandParams | undefined;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission, WorksheetSetRowStylePermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    this._getRangesForHideCommand(params, RANGE_TYPE.ROW),
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setRowColStyleErr');
                break;

            // freeze pane
            case SetFrozenCommand.id:
            case CancelFrozenCommand.id:
                params = commandInfo.params as ISetFrozenCommandParams | ICancelFrozenCommandParams | undefined;

                permission = this.permissionCheckWithoutRange(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission],
                    },
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // toggle gridlines
            case ToggleGridlinesCommand.id:
                params = commandInfo.params as IToggleGridlinesCommandParams | undefined;

                permission = this.permissionCheckWithoutRange(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission],
                    },
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // set gridlines color
            case SetGridlinesColorCommand.id:
                params = commandInfo.params as ISetGridlinesColorCommandParams | undefined;

                permission = this.permissionCheckWithoutRange(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetEditPermission],
                    },
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // insert/delete with move range
            case InsertRangeMoveRightCommand.id:
                params = commandInfo.params as IInsertRangeMoveRightCommandParams | undefined;

                permission = this._permissionCheckWithInsertOrDeleteMoveRange('right', params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.insertOrDeleteMoveRangeErr');
                break;
            case InsertRangeMoveDownCommand.id:
                params = commandInfo.params as IInsertRangeMoveDownCommandParams | undefined;

                permission = this._permissionCheckWithInsertOrDeleteMoveRange('down', params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.insertOrDeleteMoveRangeErr');
                break;
            case DeleteRangeMoveLeftCommand.id:
                params = commandInfo.params as IDeleteRangeMoveLeftCommandParams | undefined;

                permission = this._permissionCheckWithInsertOrDeleteMoveRange('left', params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.insertOrDeleteMoveRangeErr');
                break;
            case DeleteRangeMoveUpCommand.id:
                params = commandInfo.params as IDeleteRangeMoveUpCommandParams | undefined;

                permission = this._permissionCheckWithInsertOrDeleteMoveRange('up', params);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.insertOrDeleteMoveRangeErr');
                break;

            // auto fill
            case AutoFillCommand.id:
                params = commandInfo.params as IAutoFillCommandParams;

                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    [params.targetRange],
                    params.unitId,
                    params.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.autoFillErr');
                break;

            // defined name
            case InsertDefinedNameCommand.id:
            case SetDefinedNameCommand.id:
            case RemoveDefinedNameCommand.id:
                params = commandInfo.params as ISetDefinedNameMutationParam;

                if (!params.localSheetId || params.localSheetId === SCOPE_WORKBOOK_VALUE_DEFINED_NAME) {
                    permission = this.permissionCheckWithoutRange(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                        },
                        params.unitId
                    );
                } else {
                    permission = this.permissionCheckWithoutRange(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission],
                        },
                        params.unitId,
                        params.localSheetId
                    );
                }
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            // worksheet and range protection
            case AddWorksheetProtectionCommand.id:
            case AddRangeProtectionCommand.id: {
                const target = commandInfo.params as IAddRangeProtectionCommandParams | Pick<IAddWorksheetProtectionParams, 'unitId'> | undefined;
                const unitId = target && ('unitId' in target ? target.unitId : target.rule?.unitId);
                permission = !!unitId && this.permissionCheckByPoints([new WorkbookCreateProtectPermission(unitId)]);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;
            }
            case SetRangePermissionPointCommand.id: {
                const target = commandInfo.params as ISetRangePermissionPointParams | undefined;
                const rule = target && this._rangeProtectionRuleModel.getRule(target.unitId, target.subUnitId, target.ruleId);
                const manage = target && rule && new RangeProtectionPermissionManageCollaPoint(
                    target.unitId,
                    target.subUnitId,
                    rule.permissionId
                );
                const point = manage && this._permissionService.getPermissionPoint(manage.id);
                // The command must obtain an explicit grant for a point that is still loading.
                permission = !!point && rule?.permissionId === target?.permissionId
                    && (point.status !== PermissionStatus.DONE || point.value === true);
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;
            }
            case SetProtectionCommand.id:
                params = commandInfo.params as ISetProtectionParams | undefined;

                permission = params ? this._permissionCheckSetProtection(params) : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;
            case DeleteWorksheetProtectionCommand.id:
                params = commandInfo.params as IDeleteWorksheetProtectionParams | undefined;

                permission = params
                    ? this.permissionCheckByPoints([new WorksheetDeleteProtectionPermission(params.unitId, params.subUnitId)])
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;
            case DeleteRangeProtectionCommand.id: {
                const targets = commandInfo.params as DeleteRangeProtectionParams | undefined;
                const rules = targets && getRangeRulesToDelete(this._rangeProtectionRuleModel, targets);
                permission = !!targets && !!rules && this.permissionCheckByPoints(rules.map((rule) =>
                    new RangeProtectionPermissionDeleteProtectionPoint(targets.unitId, targets.subUnitId, rule.permissionId)));
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;
            }

            // text to number
            case TextToNumberCommand.id:
                params = commandInfo.params as ITextToNumberCommandParams | undefined;
                permission = this.permissionCheckWithRanges(
                    {
                        workbookTypes: [WorkbookEditablePermission],
                        worksheetTypes: [WorksheetSetCellValuePermission, WorksheetSetCellStylePermission, WorksheetEditPermission],
                        rangeTypes: [RangeProtectionPermissionEditPoint],
                    },
                    params?.ranges,
                    params?.unitId,
                    params?.subUnitId
                );
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            case ToggleCellCheckboxCommand.id:
                params = commandInfo.params as IToggleCellCheckboxCommandParams | undefined;
                permission = params
                    ? this.permissionCheckWithRanges(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission, WorksheetSetCellValuePermission],
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        [{
                            startRow: params.row,
                            endRow: params.row,
                            startColumn: params.col,
                            endColumn: params.col,
                        }],
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            case SplitTextToColumnsCommand.id:
                params = commandInfo.params as ISplitTextToColumnsCommandParams | undefined;
                if (!params) {
                    permission = false;
                    errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                    break;
                }
                {
                    const target = getSheetCommandTarget(this._univerInstanceService, params);
                    if (!target) {
                        permission = false;
                        errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                        break;
                    }
                    const { worksheet } = target;
                    const { startRow, startColumn, endColumn } = Range.transformRange(params.range, worksheet);
                    if (startColumn !== endColumn) {
                        // Let the command reject the invalid range before parsing.
                        return;
                    }
                    const { rs, maxLength } = splitRangeText(
                        worksheet,
                        params.range,
                        params.delimiter,
                        params.customDelimiter,
                        params.treatMultipleDelimitersAsOne
                    );
                    if (maxLength <= 1) {
                        return;
                    }

                    const outputEndColumn = startColumn + maxLength - 1;
                    const writtenRanges: IRange[] = [];
                    for (let i = 0; i < rs.length; i++) {
                        const values = rs[i];
                        if (values === undefined) {
                            continue;
                        }
                        const row = startRow + i;
                        // Single-field rows skip writing the source cell and only clear destination columns.
                        const rowStartColumn = values.length === 1 ? startColumn + 1 : startColumn;
                        const previous = writtenRanges[writtenRanges.length - 1];
                        if (previous && previous.endRow === row - 1 && previous.startColumn === rowStartColumn) {
                            previous.endRow = row;
                        } else {
                            writtenRanges.push({
                                startRow: row,
                                endRow: row,
                                startColumn: rowStartColumn,
                                endColumn: outputEndColumn,
                            });
                        }
                    }

                    const insertColCount = outputEndColumn + 1 - worksheet.getColumnCount();
                    const workbookTypes: IPermissionTypes['workbookTypes'] = [WorkbookEditablePermission];
                    if (insertColCount > 0) {
                        workbookTypes.push(WorkbookInsertColumnPermission);
                    }
                    const worksheetTypes: IPermissionTypes['worksheetTypes'] = [WorksheetEditPermission, WorksheetSetCellValuePermission];
                    if (insertColCount > 0) {
                        worksheetTypes.push(WorksheetInsertColumnPermission);
                    }
                    permission = this.permissionCheckWithRanges(
                        {
                            workbookTypes,
                            worksheetTypes,
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        writtenRanges,
                        params.unitId,
                        params.subUnitId
                    );
                }
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            case SetWorksheetRowCountCommand.id:
            case SetWorksheetColumnCountCommand.id:
                params = commandInfo.params as ISetWorksheetRowCountMutationParams | ISetWorksheetColumnCountMutationParams | undefined;
                // Resizing the grid is an edit action, not an insert/delete-row or column action.
                permission = params
                    ? this.permissionCheckWithoutRange(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission],
                        },
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.operatorSheetErr');
                break;

            case SetWorksheetDefaultStyleCommand.id:
                params = commandInfo.params as ISetWorksheetDefaultStyleMutationParams | undefined;
                permission = params
                    ? this.permissionCheckWithoutRange(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission, WorksheetSetCellStylePermission],
                        },
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.setStyleErr');
                break;

            case SetRangeCustomMetadataCommand.id:
                params = commandInfo.params as ISetRangeCustomMetadataCommandParams | undefined;
                permission = params
                    ? this.permissionCheckWithRanges(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                            worksheetTypes: [WorksheetEditPermission, WorksheetSetCellValuePermission],
                            rangeTypes: [RangeProtectionPermissionEditPoint],
                        },
                        [params.range],
                        params.unitId,
                        params.subUnitId
                    )
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.editErr');
                break;

            case SetWorkbookCalculationSettingsCommand.id:
                params = commandInfo.params as ISetWorkbookCalculationSettingsMutationParams | undefined;
                permission = params
                    ? this.permissionCheckWithoutRange({ workbookTypes: [WorkbookEditablePermission] }, params.unitId)
                    : false;
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.workbookEditErr');
                break;

            case SetWorksheetPermissionPointsCommand.id:
                params = commandInfo.params as ISetWorksheetPermissionPointsCommandParams | undefined;
                if (params && 'changes' in params) {
                    permission = this.permissionCheckByPoints(isWorksheetProtectionChange(params)
                        ? [new WorksheetManageCollaboratorPermission(params.unitId, params.subUnitId)]
                        : [
                            new WorkbookCreateProtectPermission(params.unitId),
                            new WorkbookManageCollaboratorPermission(params.unitId),
                        ]);
                } else {
                    permission = params
                        ? this.permissionCheckByPoints([new WorkbookCreateProtectPermission(params.rule.unitId)])
                        : false;
                }
                errorMsg = this._localeService.t<LocaleKey>('sheets.permission.dialog.manageProtectionErr');
                break;

            default:
                break;
        }

        if (!permission) {
            this.blockExecuteWithoutPermission(errorMsg);
        }
    };

    /**
     * Hide commands act on whole rows or columns. When they receive no ranges, resolve the same
     * row/column selections they would use so an unrelated cell selection cannot block them, and
     * widen explicit ranges to the whole row or column so protected cells are covered.
     */
    private _getRangesForHideCommand(params: { ranges?: IRange[] } | undefined, rangeType: RANGE_TYPE): IRange[] {
        const ranges = params?.ranges?.length
            ? params.ranges
            : (this._selectionManagerService.getCurrentSelections() ?? [])
                .map((selection) => selection.range)
                .filter((range) => range.rangeType === rangeType);

        return ranges.map((range) => (rangeType === RANGE_TYPE.ROW
            ? { ...range, startColumn: 0, endColumn: MAX_COLUMN_COUNT - 1 }
            : { ...range, startRow: 0, endRow: MAX_ROW_COUNT - 1 }));
    }

    /**
     * `SetProtectionCommand` creates a rule, updates the collaborators of an existing rule, or
     * replaces a rule of another unit type. The server authorizes these branches with different
     * points, so mirror that split instead of requiring a point the operation does not own.
     */
    private _permissionCheckSetProtection(params: ISetProtectionParams): boolean {
        const { rule, oldRule } = params;
        const { unitId, subUnitId } = rule;

        if (oldRule && oldRule.unitType === rule.unitType) {
            if (rule.unitType === UnitObject.Worksheet) {
                return this.permissionCheckByPoints([
                    new WorksheetManageCollaboratorPermission(unitId, subUnitId),
                ]);
            }

            return this.permissionCheckByPoints([
                new RangeProtectionPermissionManageCollaPoint(unitId, subUnitId, oldRule.permissionId),
            ]);
        }

        const points: IPermissionPoint[] = [new WorkbookCreateProtectPermission(unitId)];
        if (oldRule?.unitType === UnitObject.Worksheet) {
            points.push(new WorksheetDeleteProtectionPermission(unitId, subUnitId));
        } else if (oldRule?.unitType === UnitObject.SelectRange) {
            points.push(new RangeProtectionPermissionDeleteProtectionPoint(unitId, subUnitId, oldRule.permissionId));
        }

        return this.permissionCheckByPoints(points);
    }

    /**
     * Check explicitly constructed points. Protection manage/delete points are scoped by a rule's
     * `permissionId`, which the range helpers can only resolve from the current selection, so
     * commands that already know the target rule check their points directly.
     */
    public permissionCheckByPoints(points: IPermissionPoint[]): boolean {
        return points.every((point) => this._permissionService.getPermissionPoint(point.id)?.value !== false);
    }

    public permissionCheckWithRanges(permissionTypes: IPermissionTypes, selectionRanges?: IRange[], unitId?: string, subUnitId?: string) {
        const target = getSheetCommandTarget(this._univerInstanceService, { unitId, subUnitId });
        if (!target) return false;

        const { unitId: _unitId, subUnitId: _subUnitId } = target;
        const { workbookTypes, worksheetTypes, rangeTypes } = permissionTypes;

        if (
            workbookTypes &&
            workbookTypes.some((F) => {
                const instance = new F(_unitId);
                const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                return permissionPoint === false;
            })
        ) {
            return false;
        }

        if (
            worksheetTypes &&
            worksheetTypes.some((F) => {
                const instance = new F(_unitId, _subUnitId);
                const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                return permissionPoint === false;
            })
        ) {
            return false;
        }

        if (rangeTypes && rangeTypes.length > 0) {
            const ranges = selectionRanges ?? this._selectionManagerService.getCurrentSelections()?.map((s) => s.range);
            if (!ranges) return false;

            const rules = this._rangeProtectionRuleModel.getSubunitRuleList(_unitId, _subUnitId);
            if (rules.length === 0) return true;

            for (let i = 0; i < rules.length; i++) {
                const rule = rules[i];

                if (
                    ranges.some((range) =>
                        rule.ranges.some((ruleRange) => Rectangle.intersects(ruleRange, range))
                    )
                ) {
                    const permissionId = rule.permissionId;

                    if (
                        rangeTypes.some((F) => {
                            const instance = new F(_unitId, _subUnitId, permissionId);
                            const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                            return permissionPoint === false;
                        })
                    ) {
                        return false;
                    }
                }
            }
        }

        return true;
    }

    public permissionCheckWithoutRange(permissionTypes: IPermissionTypes, unitId?: string, subUnitId?: string) {
        const target = getSheetCommandTarget(this._univerInstanceService, { unitId, subUnitId });
        if (!target) return false;

        const { worksheet, unitId: _unitId, subUnitId: _subUnitId } = target;
        const { workbookTypes, worksheetTypes, rangeTypes } = permissionTypes;

        if (
            workbookTypes &&
            workbookTypes.some((F) => {
                const instance = new F(_unitId);
                const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                return permissionPoint === false;
            })
        ) {
            return false;
        }

        if (
            worksheetTypes &&
            worksheetTypes.some((F) => {
                const instance = new F(_unitId, _subUnitId);
                const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                return permissionPoint === false;
            })
        ) {
            return false;
        }

        if (rangeTypes && rangeTypes.length > 0) {
            const selectionPrimary = this._selectionManagerService.getCurrentLastSelection()?.primary;
            if (!selectionPrimary) {
                return false;
            }

            const { actualRow, actualColumn } = selectionPrimary;
            const cell = worksheet.getCell(actualRow, actualColumn) as Nullable<ICellDataForSheetInterceptor & { selectionProtection: ICellPermission[] }>;
            const permission = cell?.selectionProtection?.[0];
            if (!permission?.ruleId) {
                return true;
            }

            const permissionId = this._rangeProtectionRuleModel.getRule(_unitId, _subUnitId, permission.ruleId)?.permissionId;
            if (!permissionId) {
                return true;
            }

            if (
                rangeTypes.some((F) => {
                    const instance = new F(_unitId, _subUnitId, permissionId);
                    const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                    return permissionPoint === false;
                })
            ) {
                return false;
            }
        }

        return true;
    }

    private _permissionCheckWithFormula(params: ISetRangeValuesCommandParams) {
        const target = getSheetCommandTarget(this._univerInstanceService, params);
        if (!target) return false;

        const { unitId, subUnitId } = target;

        const formulaString = (params.value as ICellData).f;
        if (formulaString) {
            const ranges = params.range
                ? [params.range]
                : this._selectionManagerService.getCurrentSelections()?.map((selection) => selection.range) ?? [];

            // Writing a formula is still writing the target cells, so the same
            // workbook/worksheet/range edit permissions as a plain value apply
            // before the formula's references are checked for readability.
            if (!this.permissionCheckWithRanges(
                {
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                },
                ranges,
                unitId,
                subUnitId
            )) {
                return false;
            }

            for (const range of ranges) {
                for (let row = range.startRow; row <= range.endRow; row++) {
                    for (let column = range.startColumn; column <= range.endColumn; column++) {
                        if (!this._permissionCheckFormulaReferences(formulaString, { unitId, subUnitId, row, column })) {
                            return false;
                        }
                    }
                }
            }

            return true;
        }

        const { range } = params;
        if (range) {
            const rules = this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
            if (rules.length === 0) return true;

            const permissionIds = rules
                .filter((rule) =>
                    rule.ranges.some((ruleRange) => Rectangle.intersects(ruleRange, range))
                )
                .map((rule) => new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id);

            return this._permissionService.composePermission(permissionIds).every((permission) => permission.value);
        }

        return true;
    }

    private _getFormulaReferenceWorkbook(unitId: string, qualifier: string): Nullable<Workbook> {
        const workbook = this._univerInstanceService.getUnit<Workbook>(
            qualifier || unitId,
            UniverInstanceType.UNIVER_SHEET
        );
        if (workbook || !qualifier) {
            return workbook;
        }

        // Match calculation's name resolution against live workbooks without relying on worker-only services.
        const workbooks = this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .filter((item) => item.getSnapshot().name.length > 0);
        const exactMatches = workbooks.filter((item) => item.getSnapshot().name.toLowerCase() === qualifier.toLowerCase());
        const matches = exactMatches.length > 0
            ? exactMatches
            : workbooks.filter((item) => normalizeFormulaUnitName(item.getSnapshot().name) === normalizeFormulaUnitName(qualifier));
        return matches.length === 1 ? matches[0] : null;
    }

    private _permissionCheckFormulaReferences(
        formulaString: string,
        context: IFormulaPermissionContext,
        visitingNames = new Set<string>(),
        referenceOffset?: { x: number; y: number }
    ): boolean {
        const { unitId, subUnitId, row, column } = context;
        const sequenceNodes = this._lexerTreeBuilder.sequenceNodesBuilder(formulaString) ?? [];
        for (let index = 0; index < sequenceNodes.length; index++) {
            const node = sequenceNodes[index];
            if (typeof node === 'string'
                || (node.nodeType !== sequenceNodeType.REFERENCE && node.nodeType !== sequenceNodeType.FUNCTION)) {
                continue;
            }

            const nextNode = sequenceNodes[index + 1];
            if (node.nodeType === sequenceNodeType.FUNCTION
                && typeof nextNode === 'string' && nextNode.trim() === matchToken.OPEN_BRACKET
                && this._functionService.hasExecutor(node.token.trim().toUpperCase())) {
                continue;
            }

            let nameToken = node.token.trim();
            if (node.nodeType === sequenceNodeType.FUNCTION) {
                const parts = nameToken.split('!');
                if (parts.length === 2) {
                    const unqualifiedName = parts[1].trim();
                    const unscopedName = this._definedNamesService.getValueByName(unitId, unqualifiedName);
                    const localSheetId = unscopedName?.localSheetId;
                    const localSheet = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
                        ?.getSheetBySheetId(localSheetId ?? '');
                    // The engine strips any prefix for global names, but requires a matching prefix for local names.
                    if (unscopedName && (localSheetId == null
                        || localSheetId === SCOPE_WORKBOOK_VALUE_DEFINED_NAME
                        || localSheet?.getName() === parts[0])) {
                        nameToken = unqualifiedName;
                    }
                }
            }
            // Expanded names retain the formula's evaluation context.
            const definedName = this._definedNamesService.getValueByName(unitId, nameToken, subUnitId);
            if (definedName) {
                const nameKey = `${unitId}:${definedName.id}`;
                if (visitingNames.has(nameKey)) {
                    continue;
                }

                visitingNames.add(nameKey);
                const definition = definedName.formulaOrRefString;
                const isFormula = definition.startsWith(operatorToken.EQUALS);
                const offset = isFormula
                    ? undefined
                    : {
                        x: column - (definedName.localSheetId === SCOPE_WORKBOOK_VALUE_DEFINED_NAME ? 1 : 0),
                        y: row,
                    };
                const permitted = this._permissionCheckFormulaReferences(
                    isFormula ? definition : `${operatorToken.EQUALS}${definition}`,
                    context,
                    visitingNames,
                    offset
                );
                visitingNames.delete(nameKey);
                if (!permitted) {
                    return false;
                }
                continue;
            }

            if (node.nodeType !== sequenceNodeType.REFERENCE) {
                continue;
            }

            const { unitQualifier, sheetName } = handleRefStringInfo(node.token.trim());
            const referenceWorkbook = this._getFormulaReferenceWorkbook(unitId, unitQualifier);
            const referenceWorksheet = sheetName
                ? referenceWorkbook?.getSheetBySheetName(sheetName)
                : referenceWorkbook?.getSheetBySheetId(subUnitId);
            if (!referenceWorkbook || !referenceWorksheet) {
                // Invalid references are handled by the formula engine.
                continue;
            }

            const referenceUnitId = referenceWorkbook.getUnitId();
            const referenceSheetId = referenceWorksheet.getSheetId();
            const { range } = deserializeRangeWithSheetWithCache(node.token);
            const referenceRange = referenceOffset
                ? moveRangeByOffset({ ...range }, referenceOffset.x, referenceOffset.y)
                : range;
            if (referenceOffset) {
                // Relative names wrap at the sheet limits, matching formula-engine name resolution.
                const wrap = (value: number, limit: number) => ((value % limit) + limit) % limit;
                referenceRange.startRow = wrap(referenceRange.startRow, MAX_ROW_COUNT);
                referenceRange.endRow = wrap(referenceRange.endRow, MAX_ROW_COUNT);
                referenceRange.startColumn = wrap(referenceRange.startColumn, MAX_COLUMN_COUNT);
                referenceRange.endColumn = wrap(referenceRange.endColumn, MAX_COLUMN_COUNT);
            }

            if (!this.permissionCheckWithRanges({
                worksheetTypes: [WorksheetViewPermission],
                rangeTypes: [RangeProtectionPermissionViewPoint],
            }, [referenceRange], referenceUnitId, referenceSheetId)) {
                return false;
            }
        }

        return true;
    }

    private _permissionCheckBySetRangeValue(permissionTypes: IPermissionTypes, params: ISetRangeValuesCommandParams) {
        const { unitId, subUnitId, value, range } = params;

        let ranges: IRange[] = [];

        if ((Tools.isArray(value) || isICellData(value)) && range) {
            ranges = [range];
        } else {
            const matrix = new ObjectMatrix(value as IObjectMatrixPrimitiveType<ICellData>);
            ranges = [matrix.getStartEndScope()];
        }

        return this.permissionCheckWithRanges(permissionTypes, ranges, unitId, subUnitId);
    }

    private _permissionCheckByMoveRowsColsCommand(params: IMoveRowsCommandParams | IMoveColsCommandParams) {
        const target = getSheetCommandTarget(this._univerInstanceService, params);
        if (!target) return false;

        const { worksheet, unitId, subUnitId } = target;
        const { fromRange, toRange } = params;

        const fromRangePermissionCheck = this.permissionCheckWithRanges(
            {
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            },
            [fromRange],
            unitId,
            subUnitId
        );
        if (!fromRangePermissionCheck) return false;

        const _toRange = { ...toRange };
        if (_toRange.endRow === worksheet.getRowCount() - 1) {
            _toRange.endColumn = _toRange.startColumn;
        } else {
            _toRange.endRow = _toRange.startRow;
        }

        const toRangePermissionCheck = this.permissionCheckWithRanges(
            {
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            },
            [_toRange],
            unitId,
            subUnitId
        );

        return toRangePermissionCheck;
    }

    private _permissionCheckByMoveRangeCommand(params: IMoveRangeCommandParams) {
        const { fromUnitId, fromSubUnitId, fromRange, toUnitId, toSubUnitId, toRange } = params;

        const fromTarget = getSheetCommandTarget(this._univerInstanceService, { unitId: fromUnitId, subUnitId: fromSubUnitId });
        if (!fromTarget) return false;

        const toTarget = getSheetCommandTarget(this._univerInstanceService, { unitId: toUnitId, subUnitId: toSubUnitId });
        if (!toTarget) return false;

        const fromRangePermissionCheck = this.permissionCheckWithRanges(
            {
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            },
            [fromRange],
            fromTarget.unitId,
            fromTarget.subUnitId
        );
        if (!fromRangePermissionCheck) return false;

        const toRangePermissionCheck = this.permissionCheckWithRanges(
            {
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            },
            [toRange],
            toTarget.unitId,
            toTarget.subUnitId
        );

        return toRangePermissionCheck;
    }

    private _permissionCheckByInsertRowColCommand(params: IInsertRowCommandParams | IInsertColCommandParams) {
        const target = getSheetCommandTarget(this._univerInstanceService, params);
        if (!target) return false;

        const { worksheet, unitId, subUnitId } = target;
        const { range, direction } = params;

        const _range = { ...range };
        const permissionTypes = {
            workbookTypes: [WorkbookEditablePermission],
            worksheetTypes: [WorksheetEditPermission],
            rangeTypes: [RangeProtectionPermissionEditPoint],
        };

        if (direction === Direction.UP || direction === Direction.DOWN) {
            const anchorRow = direction === Direction.UP ? range.startRow : range.startRow - 1;
            if (anchorRow < 0 || anchorRow > worksheet.getRowCount() - 1) return false;

            _range.startRow = anchorRow;
            _range.endRow = anchorRow;

            permissionTypes.workbookTypes.push(WorkbookInsertRowPermission);
            permissionTypes.worksheetTypes.push(WorksheetInsertRowPermission);
        } else if (direction === Direction.LEFT || direction === Direction.RIGHT) {
            const anchorCol = direction === Direction.LEFT ? range.startColumn : range.startColumn - 1;
            if (anchorCol < 0 || anchorCol > worksheet.getColumnCount() - 1) return false;

            _range.startColumn = anchorCol;
            _range.endColumn = anchorCol;

            permissionTypes.workbookTypes.push(WorkbookInsertColumnPermission);
            permissionTypes.worksheetTypes.push(WorksheetInsertColumnPermission);
        }

        return this.permissionCheckWithRanges(permissionTypes, [_range], unitId, subUnitId);
    }

    private _permissionCheckByWorksheetCommand(
        workbookPermissionTypes: WorkbookPermissionPointConstructor[],
        params?: { unitId?: string; subUnitId?: string }
    ) {
        const target = getSheetCommandTarget(this._univerInstanceService, params);
        if (!target) {
            this._worksheetProtectionRuleModel.resetOrder();
            return false;
        }

        const { unitId } = target;

        if (
            workbookPermissionTypes.some((F) => {
                const instance = new F(unitId);
                const permissionPoint = this._permissionService.getPermissionPoint(instance.id)?.value;
                return permissionPoint === false;
            })
        ) {
            this._worksheetProtectionRuleModel.resetOrder();
            return false;
        }

        return true;
    }

    private _permissionCheckWithInsertOrDeleteMoveRange(
        direction: 'right' | 'down' | 'left' | 'up',
        params?: IInsertRangeMoveRightCommandParams | IInsertRangeMoveDownCommandParams | IDeleteRangeMoveLeftCommandParams | IDeleteRangeMoveUpCommandParams
    ) {
        const target = getSheetCommandTarget(this._univerInstanceService);
        if (!target) return false;

        const { worksheet, unitId, subUnitId } = target;

        const range = params?.range ?? this._selectionManagerService.getCurrentLastSelection()?.range;
        if (!range) return false;

        const permissionCheck = this.permissionCheckWithRanges(
            {
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetEditPermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            },
            [range],
            unitId,
            subUnitId
        );
        if (!permissionCheck) return false;

        const rules = this._rangeProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
        if (rules.length === 0) return true;

        const _range = { ...range };
        if (direction === 'right' || direction === 'left') {
            _range.endColumn = worksheet.getColumnCount() - 1;
        } else if (direction === 'down' || direction === 'up') {
            _range.endRow = worksheet.getRowCount() - 1;
        }

        if (
            rules.some((rule) =>
                rule.ranges.some((range) => Rectangle.intersects(range, _range))
            )
        ) {
            return false;
        }

        return true;
    }
}
