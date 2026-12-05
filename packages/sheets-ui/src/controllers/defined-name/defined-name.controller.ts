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
import type { ISelectionWithStyle, ISetWorksheetActivateCommandParams } from '@univerjs/sheets';
import { Disposable, ICommandService, Inject, IUniverInstanceService, ThemeService, UniverInstanceType } from '@univerjs/core';
import { getRangeWithRefsString, IDefinedNamesService, operatorToken } from '@univerjs/engine-formula';
import { getPrimaryForRange, ScrollToCellOperation, SetWorksheetActivateCommand, SheetsSelectionsService } from '@univerjs/sheets';
import { filter, merge } from 'rxjs';
import { genNormalSelectionStyle } from '../../services/selection/const';

export class SheetsDefinedNameController extends Disposable {
    constructor(
        @Inject(SheetsSelectionsService) private readonly _selectionManagerService: SheetsSelectionsService,
        @Inject(ThemeService) private readonly _themeService: ThemeService,
        @IUniverInstanceService private readonly _instanceSrv: IUniverInstanceService,
        @ICommandService private readonly _cmdSrv: ICommandService,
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

        this.disposeWithMe(this._definedNamesService.focusRange$.subscribe(async (item) => {
            if (item == null) return;

            const { unitId } = item;
            let { formulaOrRefString } = item;

            if (formulaOrRefString.substring(0, 1) === operatorToken.EQUALS) {
                formulaOrRefString = formulaOrRefString.substring(1);
            }

            const workbook = this._instanceSrv.getUnit<Workbook>(unitId);
            if (!workbook) {
                return;
            }
            const selections = await this._getSelections(workbook, unitId, formulaOrRefString);
            if (!selections.length) {
                return;
            }

            this._selectionManagerService.setSelections(selections);

            await this._cmdSrv.executeCommand(ScrollToCellOperation.id, {
                unitId,
                range: selections[0].range,
            });
        }));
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

    private async _getSelections(workbook: Workbook, unitId: string, formulaOrRefString: string) {
        const activeSheet = workbook.getActiveSheet();
        if (!activeSheet) {
            return [];
        }
        let sheetIdsByName: Map<string, string> | undefined;
        const areas = getRangeWithRefsString(formulaOrRefString, (name) => {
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
            return [];
        }

        const worksheet = workbook.getSheetBySheetId(areas[0].sheetId) ?? activeSheet;
        const sheetId = worksheet.getSheetId();
        if (sheetId !== activeSheet.getSheetId()) {
            await this._cmdSrv.executeCommand<ISetWorksheetActivateCommandParams>(SetWorksheetActivateCommand.id, {
                subUnitId: sheetId,
                unitId,
            });
        }

        const sheetAreas = areas.filter((area) => area.sheetId === sheetId);
        return sheetAreas.map(({ range }, index) => ({
            range,
            style: genNormalSelectionStyle(this._themeService),
            primary: index === sheetAreas.length - 1 ? getPrimaryForRange(range, worksheet) : null,
        }));
    }
}
