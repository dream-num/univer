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
import type { IDrawingGroupUpdateParam } from '@univerjs/drawing';
import { Disposable, ICommandService, Inject, LocaleService } from '@univerjs/core';
import { SheetPermissionCheckController } from '@univerjs/sheets';
import type { IInsertSheetDrawingCommandParams } from '../commands/commands/insert-sheet-drawing.command';
import type { IRemoveSheetDrawingCommandParams } from '../commands/commands/remove-sheet-drawing.command';
import type { ISetDrawingArrangeCommandParams } from '../commands/commands/set-drawing-arrange.command';
import type { ISetSheetDrawingPlacementCommandParams } from '../commands/commands/set-sheet-drawing-placement.command';
import type { ISetDrawingCommandParams } from '../commands/commands/set-sheet-drawing.command';
import { GroupSheetDrawingCommand } from '../commands/commands/group-sheet-drawing.command';
import { InsertSheetDrawingCommand } from '../commands/commands/insert-sheet-drawing.command';
import { RemoveSheetDrawingCommand } from '../commands/commands/remove-sheet-drawing.command';
import { SetDrawingArrangeCommand } from '../commands/commands/set-drawing-arrange.command';
import { SetSheetDrawingPlacementCommand } from '../commands/commands/set-sheet-drawing-placement.command';
import { SetSheetDrawingCommand } from '../commands/commands/set-sheet-drawing.command';
import { UngroupSheetDrawingCommand } from '../commands/commands/ungroup-sheet-drawing.command';
import { blockDrawingEdit, canEditDrawing } from '../services/drawing-permission';

/**
 * Runs in the base package so drawing commands are checked in headless/Facade usage. Commands
 * that only exist in `sheets-drawing-ui` remain guarded by the UI controller.
 */
export class SheetDrawingPermissionController extends Disposable {
    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @Inject(SheetPermissionCheckController) private readonly _sheetPermissionCheckController: SheetPermissionCheckController
    ) {
        super();

        this._commandExecutedListener();
    }

    private _commandExecutedListener(): void {
        this.disposeWithMe(
            this._commandService.beforeCommandExecuted((command: ICommandInfo) => {
                if (command.id === InsertSheetDrawingCommand.id || command.id === RemoveSheetDrawingCommand.id || command.id === SetSheetDrawingCommand.id) {
                    const params = command.params as IInsertSheetDrawingCommandParams | IRemoveSheetDrawingCommandParams | ISetDrawingCommandParams | undefined;
                    for (const drawing of params?.drawings ?? []) {
                        this._checkEdit(drawing.unitId, drawing.subUnitId);
                    }
                } else if (command.id === GroupSheetDrawingCommand.id || command.id === UngroupSheetDrawingCommand.id) {
                    for (const { parent, children } of (command.params as IDrawingGroupUpdateParam[] | undefined) ?? []) {
                        this._checkEdit(parent.unitId, parent.subUnitId);
                        for (const child of children) {
                            this._checkEdit(child.unitId, child.subUnitId);
                        }
                    }
                } else if (command.id === SetSheetDrawingPlacementCommand.id || command.id === SetDrawingArrangeCommand.id) {
                    const params = command.params as ISetSheetDrawingPlacementCommandParams | ISetDrawingArrangeCommandParams | undefined;
                    if (params) this._checkEdit(params.unitId, params.subUnitId);
                }
            })
        );
    }

    private _checkEdit(unitId: string | undefined, subUnitId: string | undefined): void {
        if (!unitId || !subUnitId || !canEditDrawing(this._sheetPermissionCheckController, unitId, subUnitId)) {
            blockDrawingEdit(this._sheetPermissionCheckController, this._localeService);
        }
    }
}
