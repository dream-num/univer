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

import type { ICommandInfo } from '@univerjs/core';
import type { IInsertTextCommandParams } from '@univerjs/docs';
import type { IIMEInputCommandParams } from '@univerjs/docs-ui';
import {
    Disposable,
    DisposableCollection,
    FOCUSING_COMMENT_EDITOR,
    FOCUSING_EDITOR_STANDALONE,
    ICommandService,
    IContextService,
    Inject,
    IPermissionService,
    LocaleService,
    SHEET_EDITOR_UNITS,
} from '@univerjs/core';
import { InsertTextCommand } from '@univerjs/docs';
import { IMEInputCommand } from '@univerjs/docs-ui';
import {
    RangeProtectionPermissionEditPoint,
    RangeProtectionRuleModel,
    SheetPermissionCheckController,
    WorkbookDeleteSheetPermission,
    WorkbookEditablePermission,
    WorkbookHideSheetPermission,
    WorkbookRenameSheetPermission,
    WorksheetEditPermission,
    WorksheetSetCellStylePermission,
    WorksheetSetCellValuePermission,
    WorksheetSetColumnStylePermission,
} from '@univerjs/sheets';
import { IDialogService } from '@univerjs/ui';
import type { ISetWorksheetColIsAutoWidthCommandParams } from '../../commands/commands/set-worksheet-auto-col-width.command';
import type { LocaleKey } from '../../locale/types';
import type { IEditorBridgeServiceVisibleParam } from '../../services/editor-bridge.service';
import { RemoveSheetConfirmCommand } from '../../commands/commands/remove-sheet-confirm.command';
import { ApplyFormatPainterCommand } from '../../commands/commands/set-format-painter.command';
import {
    SetColumnFrozenCommand,
    SetFirstColumnFrozenCommand,
    SetFirstRowFrozenCommand,
    SetRowFrozenCommand,
    SetSelectionFrozenCommand,
} from '../../commands/commands/set-frozen.command';
import { SetWorksheetColAutoWidthCommand } from '../../commands/commands/set-worksheet-auto-col-width.command';
import { ShowMenuListCommand } from '../../commands/commands/unhide.command';
import { SetCellEditVisibleOperation } from '../../commands/operations/cell-edit.operation';
import { RenameSheetOperation } from '../../commands/operations/rename-sheet.operation';
import {
    UNIVER_SHEET_PERMISSION_ALERT_DIALOG,
    UNIVER_SHEET_PERMISSION_ALERT_DIALOG_ID,
} from '../../views/permission/error-msg-dialog/interface';

export class SheetPermissionCheckUIController extends Disposable {
    disposableCollection = new DisposableCollection();

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IPermissionService private readonly _permissionService: IPermissionService,
        @IDialogService private readonly _dialogService: IDialogService,
        @Inject(RangeProtectionRuleModel) private _rangeProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @IContextService private readonly _contextService: IContextService,

        @Inject(SheetPermissionCheckController) private readonly _sheetPermissionCheckController: SheetPermissionCheckController
    ) {
        super();
        this._initialize();

        this._initUIEvent();
    }

    private _initUIEvent() {
        this.disposeWithMe(
            this._sheetPermissionCheckController.triggerPermissionUIEvent$.subscribe((errorMsg) => {
                this._haveNotPermissionHandle(errorMsg);
            })
        );
    }

    private _haveNotPermissionHandle(errorMsg: string) {
        const dialogProps = {
            id: UNIVER_SHEET_PERMISSION_ALERT_DIALOG_ID,
            title: { title: 'sheets-ui.permission.dialog.alert' },
            children: {
                label: UNIVER_SHEET_PERMISSION_ALERT_DIALOG,
                errorMsg,
            },
            width: 320,
            showOk: true,
            onClose: () => {
                this._dialogService.close(UNIVER_SHEET_PERMISSION_ALERT_DIALOG_ID);
            },
            onOk: () => {
                this._dialogService.close(UNIVER_SHEET_PERMISSION_ALERT_DIALOG_ID);
            },
            className: 'sheet-permission-user-dialog',
        };
        if (this._permissionService.getShowComponents()) {
            this._dialogService.open(dialogProps);
        }
    }

    private _getPermissionCheck(commandInfo: ICommandInfo) {
        const { id } = commandInfo;

        let permission = true;
        let errorMsg = '';
        let params;

        switch (id) {
            case InsertTextCommand.id:
            case IMEInputCommand.id:
                params = commandInfo.params as IInsertTextCommandParams | IIMEInputCommandParams;

                if (!params || !SHEET_EDITOR_UNITS.includes(params.unitId)) {
                    break;
                }

                if (this._contextService.getContextValue(FOCUSING_EDITOR_STANDALONE) === true || this._contextService.getContextValue(FOCUSING_COMMENT_EDITOR) === true) {
                    break;
                }

                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.editErr');
                break;
            case SetCellEditVisibleOperation.id:
                params = commandInfo.params as IEditorBridgeServiceVisibleParam;

                if (params.visible === false) {
                    break;
                }

                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetSetCellValuePermission, WorksheetEditPermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                }, SHEET_EDITOR_UNITS.includes(params.unitId) ? undefined : params.unitId);
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.editErr');
                break;
            case ApplyFormatPainterCommand.id:
                permission = this._sheetPermissionCheckController.permissionCheckWithRanges({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetEditPermission, WorksheetSetCellValuePermission, WorksheetSetCellStylePermission],
                    rangeTypes: [RangeProtectionPermissionEditPoint],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.commonErr');
                break;
            case SetWorksheetColAutoWidthCommand.id:
                params = commandInfo.params as ISetWorksheetColIsAutoWidthCommandParams | undefined;

                // Column width follows the column style permission only, so read-only workbooks can still fit columns.
                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    worksheetTypes: [WorksheetSetColumnStylePermission],
                }, params?.unitId, params?.subUnitId);
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.setRowColStyleErr');
                break;
            case RemoveSheetConfirmCommand.id:
                params = commandInfo.params as { subUnitId?: string } | undefined;

                // Check before the confirmation dialog opens so users without delete
                // permission or edit access to a protected sheet are blocked up front.
                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission, WorkbookDeleteSheetPermission],
                    worksheetTypes: [WorksheetEditPermission],
                }, undefined, params?.subUnitId);
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.operatorSheetErr');
                break;
            case RenameSheetOperation.id:
                params = commandInfo.params as { subUnitId?: string } | undefined;

                // Check before the inline rename editor opens.
                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission, WorkbookRenameSheetPermission],
                    worksheetTypes: [WorksheetEditPermission],
                }, undefined, params?.subUnitId);
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.operatorSheetErr');
                break;
            case ShowMenuListCommand.id:
                // Check before the unhide menu opens.
                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission, WorkbookHideSheetPermission],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.operatorSheetErr');
                break;
            case SetSelectionFrozenCommand.id:
            case SetRowFrozenCommand.id:
            case SetColumnFrozenCommand.id:
            case SetFirstRowFrozenCommand.id:
            case SetFirstColumnFrozenCommand.id:
                permission = this._sheetPermissionCheckController.permissionCheckWithoutRange({
                    workbookTypes: [WorkbookEditablePermission],
                    worksheetTypes: [WorksheetEditPermission],
                });
                errorMsg = this._localeService.t<LocaleKey>('sheets-ui.permission.dialog.editErr');
                break;
            default:
                break;
        }

        if (!permission) {
            this._sheetPermissionCheckController.blockExecuteWithoutPermission(errorMsg);
        }
    };

    private _initialize(): void {
        this._commandExecutedListener();
    }

    private _commandExecutedListener() {
        this.disposeWithMe(
            this._commandService.beforeCommandExecuted((commandInfo: ICommandInfo) => {
                this._getPermissionCheck(commandInfo);
            })
        );
    }
}
