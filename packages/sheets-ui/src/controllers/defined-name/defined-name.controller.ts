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

import type { Workbook } from '@univerjs/core';
import type {
    ISelectionWithStyle,
    ISetSelectionsOperationParams,
    ISetWorksheetActivateCommandParams,
} from '@univerjs/sheets';
import {
    Disposable,
    ICommandService,
    ILogService,
    Inject,
    IUniverInstanceService,
    ThemeService,
    trackRecovery,
    UniverInstanceType,
} from '@univerjs/core';
import { getRangeWithRefsString, IDefinedNamesService, operatorToken } from '@univerjs/engine-formula';
import {
    getPrimaryForRange,
    ScrollToCellOperation,
    SetSelectionsOperation,
    SetWorksheetActivateCommand,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { concatMap, filter, merge } from 'rxjs';
import { genNormalSelectionStyle } from '../../services/selection/const';

export class SheetsDefinedNameController extends Disposable {
    constructor(
        @Inject(SheetsSelectionsService) private readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(ThemeService) private readonly _themeService: ThemeService,
        @IUniverInstanceService private readonly _instanceSrv: IUniverInstanceService,
        @ICommandService private readonly _cmdSrv: ICommandService,
        @ILogService private readonly _logService: ILogService,
        @IDefinedNamesService private readonly _definedNamesService: IDefinedNamesService
    ) {
        super();

        this._init();
    }

    private _init(): void {
        this.disposeWithMe(merge(
            this._selectionManagerService.selectionMoveStart$,
            this._selectionManagerService.selectionMoving$,
            this._selectionManagerService.selectionMoveEnd$,
            this._selectionManagerService.selectionSet$
        )
            .pipe(filter((params) => !!params))
            .subscribe((params) => {
                this._syncDefinedNameRange(params as ISelectionWithStyle[]);
            }));

        this.disposeWithMe(this._definedNamesService.focusRange$.pipe(
            // A sheet switch is asynchronous. Apply consecutive navigation requests in click order.
            concatMap(({ unitId, formulaOrRefString }) => this._focusRange(unitId, formulaOrRefString)
                .catch(() => trackRecovery({ operation: 'Sheet.focusDefinedName', outcome: 'failed' }, this._logService.diagnostics)))
        ).subscribe());
    }

    private _syncDefinedNameRange(params: ISelectionWithStyle[]) {
        if (params.length === 0) {
            return;
        }

        const lastSelection = params[params.length - 1];
        const workbook = this._instanceSrv.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const worksheet = workbook?.getActiveSheet();
        if (!worksheet) {
            return;
        }

        this._definedNamesService.setCurrentRange({
            range: lastSelection.range,
            unitId: workbook!.getUnitId(),
            sheetId: worksheet.getSheetId(),
        });
    }

    private async _focusRange(unitId: string, formulaOrRefString: string): Promise<void> {
        const workbook = this._instanceSrv.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        if (!workbook || workbook.getUnitId() !== unitId) {
            return;
        }
        const activeSheet = workbook.getActiveSheet(true);
        if (!activeSheet) {
            return;
        }

        const ref = formulaOrRefString.startsWith(operatorToken.EQUALS) ? formulaOrRefString.slice(1) : formulaOrRefString;
        let sheetIdsByName: Map<string, string> | undefined;
        const areas = getRangeWithRefsString(ref, (name) => {
            if (!name || name === activeSheet.getName()) {
                return activeSheet.getSheetId();
            }
            if (!sheetIdsByName) {
                sheetIdsByName = new Map();
                for (const [id, sheet] of workbook.getWorksheets()) {
                    sheetIdsByName.set(sheet.getName(), id);
                }
            }
            return sheetIdsByName.get(name) ?? '';
        });
        if (!areas.length) {
            return;
        }

        const worksheet = workbook.getSheetBySheetId(areas[0].sheetId) ?? activeSheet;
        const sheetId = worksheet.getSheetId();
        if (sheetId !== activeSheet.getSheetId()) {
            const activated = await this._cmdSrv.executeCommand<ISetWorksheetActivateCommandParams>(SetWorksheetActivateCommand.id, {
                subUnitId: sheetId,
                unitId,
            });
            if (
                !activated ||
                this._disposed ||
                this._instanceSrv.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET) !== workbook ||
                workbook.getActiveSheet(true) !== worksheet
            ) {
                return;
            }
        }

        const sheetAreas = areas.filter((area) => area.sheetId === sheetId);
        if (!sheetAreas.length) {
            return;
        }
        const selections = sheetAreas.map(({ range }, index) => ({
            range,
            style: genNormalSelectionStyle(this._themeService),
            primary: index === sheetAreas.length - 1 ? getPrimaryForRange(range, worksheet) : null,
        }));
        this._cmdSrv.syncExecuteCommand<ISetSelectionsOperationParams>(SetSelectionsOperation.id, {
            unitId,
            subUnitId: sheetId,
            selections,
            fromCurrentSelection: true,
        });
        this._cmdSrv.syncExecuteCommand(ScrollToCellOperation.id, { unitId, range: selections[0].range });
    }
}
