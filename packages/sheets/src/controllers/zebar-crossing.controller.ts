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

import { Disposable, ICommandService, Inject, IUniverInstanceService } from '@univerjs/core';
import type { ISetRowDataMutationParams } from '../commands/mutations/set-row-data.mutation';
import { InsertRowMutation } from '../commands/mutations/insert-row-col.mutation';
import { MoveRowsMutation } from '../commands/mutations/move-rows-cols.mutation';
import { RemoveRowMutation } from '../commands/mutations/remove-row-col.mutation';
import { SetRowDataMutation } from '../commands/mutations/set-row-data.mutation';
import { SetRowHiddenMutation, SetRowVisibleMutation } from '../commands/mutations/set-row-visible.mutation';
import { SetWorksheetRowCountMutation } from '../commands/mutations/set-worksheet-row-count.mutation';
import {
    SetWorksheetRowHeightMutation,
    SetWorksheetRowIsAutoHeightMutation,
} from '../commands/mutations/set-worksheet-row-height.mutation';
import { SheetRangeThemeModel } from '../models/range-theme-model';

export class ZebraCrossingCacheController extends Disposable {
    constructor(
        @Inject(ICommandService) private readonly _commandService: ICommandService,
        @Inject(SheetRangeThemeModel) private readonly _sheetRangeThemeModel: SheetRangeThemeModel,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService
    ) {
        super();
        this._initializeCommandListener();
    }

    /**
     * Invalidate the zebra crossing cache for a specific unit and sub-unit.
     * @param {string} unitId - The ID of the unit.
     * @param {string} subUnitId - The ID of the sub-unit.
     */
    public updateZebraCrossingCache(unitId: string, subUnitId: string) {
        this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId);
    }

    private _hasRowVisibilityChange(rowData: ISetRowDataMutationParams['rowData']): boolean {
        for (const key in rowData) {
            if (!Object.prototype.hasOwnProperty.call(rowData, key)) {
                continue;
            }
            const row = rowData[key];
            if (row == null || 'hd' in row || 'h' in row || 'ia' in row) {
                return true;
            }
        }
        return false;
    }

    private _initializeCommandListener() {
        this.disposeWithMe(this._commandService.onCommandExecuted((commandInfo) => {
            const { id } = commandInfo;
            let unitId: string | undefined;
            let subUnitId: string | undefined;
            switch (id) {
                case InsertRowMutation.id:
                case MoveRowsMutation.id:
                case SetRowVisibleMutation.id:
                case SetRowHiddenMutation.id:
                case RemoveRowMutation.id:
                case SetWorksheetRowHeightMutation.id:
                case SetWorksheetRowIsAutoHeightMutation.id:
                case SetWorksheetRowCountMutation.id:
                    {
                        const params = commandInfo.params as { unitId?: string; subUnitId?: string } | undefined;
                        unitId = params?.unitId;
                        subUnitId = params?.subUnitId;
                    }
                    break;
                case SetRowDataMutation.id:
                    {
                        const params = commandInfo.params as ISetRowDataMutationParams | undefined;
                        if (params?.rowData && this._hasRowVisibilityChange(params.rowData)) {
                            unitId = params.unitId;
                            subUnitId = params.subUnitId;
                        }
                    }
                    break;
                default:
                    break;
            }

            if (unitId && subUnitId) {
                this._sheetRangeThemeModel.markZebraCrossingCacheDirty(unitId, subUnitId);
            }
        }));
    }
}
