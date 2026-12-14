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

import type { IRange, Workbook } from '@univerjs/core';
import { Disposable, ICommandService, Inject, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { map, mergeMap, startWith } from 'rxjs';
import type { ISetRowDataMutationParams } from '../commands/mutations/set-row-data.mutation';
import type { ISetWorksheetRowAutoHeightMutationParams } from '../commands/mutations/set-worksheet-row-height.mutation';
import type { ISheetCommandSharedParams } from '../commands/utils/interface';
import { InsertRowMutation } from '../commands/mutations/insert-row-col.mutation';
import { MoveRowsMutation } from '../commands/mutations/move-rows-cols.mutation';
import { RemoveRowMutation } from '../commands/mutations/remove-row-col.mutation';
import { SetRowDataMutation } from '../commands/mutations/set-row-data.mutation';
import { SetRowHiddenMutation, SetRowVisibleMutation } from '../commands/mutations/set-row-visible.mutation';
import { SetWorksheetRowCountMutation } from '../commands/mutations/set-worksheet-row-count.mutation';
import {
    SetWorksheetRowAutoHeightMutation,
    SetWorksheetRowHeightMutation,
    SetWorksheetRowIsAutoHeightMutation,
} from '../commands/mutations/set-worksheet-row-height.mutation';
import { SheetRangeThemeModel } from '../models/range-theme-model';

// Extract row indices lazily so writes on sheets without a visibility cache stay cheap.
function* getRowsWithVisibilityChanges({ rowData }: ISetRowDataMutationParams) {
    for (const key in rowData) {
        if (!Object.prototype.hasOwnProperty.call(rowData, key)) {
            continue;
        }
        // Undo can remove the entire row record, including a previous hidden state.
        const row = rowData[key];
        if (row == null || 'hd' in row || 'h' in row || 'ia' in row || 'ah' in row) {
            yield Number(key);
        }
    }
}

function* getMeasuredRows({ rowsAutoHeightInfo }: ISetWorksheetRowAutoHeightMutationParams) {
    for (const { row } of rowsAutoHeightInfo) {
        yield row;
    }
}

export class ZebraCrossingCacheController extends Disposable {
    constructor(
        @Inject(ICommandService) private readonly _commandService: ICommandService,
        @Inject(SheetRangeThemeModel) private readonly _sheetRangeThemeModel: SheetRangeThemeModel,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService
    ) {
        super();
        this._initializeCommandListener();
        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).pipe(
            map(({ unit }) => unit),
            startWith(...this._univerInstanceService.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)),
            mergeMap((workbook) => workbook.sheetDisposed$)
        ).subscribe((sheet) => this.updateZebraCrossingCache(sheet.getUnitId(), sheet.getSheetId())));
    }

    /**
     * Invalidate the zebra crossing cache for a specific unit and sub-unit.
     * @param {string} unitId - The ID of the unit.
     * @param {string} subUnitId - The ID of the sub-unit.
     */
    public updateZebraCrossingCache(unitId: string, subUnitId: string) {
        this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId);
    }

    private _initializeCommandListener() {
        this.disposeWithMe(this._commandService.onCommandExecuted(({ id, params }) => {
            const target = params as ISheetCommandSharedParams | undefined;
            if (!target?.unitId || !target.subUnitId) {
                return;
            }
            const { unitId, subUnitId } = target;
            switch (id) {
                case InsertRowMutation.id:
                case MoveRowsMutation.id:
                case RemoveRowMutation.id:
                case SetWorksheetRowCountMutation.id:
                    this.updateZebraCrossingCache(unitId, subUnitId);
                    break;
                case SetRowVisibleMutation.id:
                case SetRowHiddenMutation.id:
                case SetWorksheetRowHeightMutation.id:
                case SetWorksheetRowIsAutoHeightMutation.id: {
                    const { ranges } = params as { ranges: IRange[] };
                    this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId, ranges);
                    break;
                }
                case SetWorksheetRowAutoHeightMutation.id: {
                    const rows = getMeasuredRows(params as ISetWorksheetRowAutoHeightMutationParams);
                    this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId, rows);
                    break;
                }
                case SetRowDataMutation.id: {
                    const rows = getRowsWithVisibilityChanges(params as ISetRowDataMutationParams);
                    this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId, rows);
                    break;
                }
            }
        }));
    }
}
