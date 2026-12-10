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

import type { BaseDataModel, ICommandInfo, IUnitRange, Workbook } from '@univerjs/core';
import { Disposable, Inject, IUniverInstanceService, toDisposable, UniverInstanceType } from '@univerjs/core';
import type {
    ISetHostExternalReferenceMutationParams,
} from '../commands/mutations/set-host-external-reference.mutation';
import { SetHostExternalReferenceMutation } from '../commands/mutations/set-host-external-reference.mutation';
import { IActiveDirtyManagerService } from '../services/active-dirty-manager.service';
import { RegisterOtherFormulaService } from '../services/register-other-formula.service';

export class HostExternalReferenceActiveDirtyController extends Disposable {
    constructor(
        @IActiveDirtyManagerService activeDirtyManagerService: IActiveDirtyManagerService,
        @IUniverInstanceService univerInstanceService: IUniverInstanceService,
        @Inject(RegisterOtherFormulaService) registerOtherFormulaService: RegisterOtherFormulaService
    ) {
        super();
        activeDirtyManagerService.register(SetHostExternalReferenceMutation.id, {
            commandId: SetHostExternalReferenceMutation.id,
            getDirtyData: (command: ICommandInfo) => {
                const { unitId } = command.params as ISetHostExternalReferenceMutationParams;
                const dirtyRanges = getHostGridRanges(unitId, univerInstanceService);
                const dirtyUnitOtherFormulaMap = registerOtherFormulaService.getFormulaDirtyMap(unitId);
                const clearDependencyTreeCache = Object.fromEntries(
                    Array.from(new Set([
                        ...dirtyRanges.map(({ sheetId }) => sheetId),
                        ...Object.keys(dirtyUnitOtherFormulaMap),
                    ]), (subUnitId) => [subUnitId, '1'])
                );
                return {
                    dirtyRanges,
                    dirtyUnitOtherFormulaMap: Object.keys(dirtyUnitOtherFormulaMap).length > 0
                        ? { [unitId]: dirtyUnitOtherFormulaMap }
                        : undefined,
                    clearDependencyTreeCache: Object.keys(clearDependencyTreeCache).length > 0
                        ? { [unitId]: clearDependencyTreeCache }
                        : undefined,
                };
            },
        });
        this.disposeWithMe(toDisposable(() => {
            activeDirtyManagerService.remove(SetHostExternalReferenceMutation.id);
        }));
    }
}

function getHostGridRanges(
    unitId: string,
    univerInstanceService: IUniverInstanceService
): IUnitRange[] {
    const workbook = univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
    if (workbook) {
        return workbook.getSheets().map((sheet) => ({
            unitId,
            sheetId: sheet.getSheetId(),
            range: {
                startRow: 0,
                startColumn: 0,
                endRow: Math.max(0, sheet.getRowCount() - 1),
                endColumn: Math.max(0, sheet.getColumnCount() - 1),
            },
        }));
    }

    const base = univerInstanceService.getUnit<BaseDataModel>(unitId, UniverInstanceType.UNIVER_BASE);
    if (!base) return [];
    return Object.values(base.getSnapshot().tables).map((table) => ({
        unitId,
        sheetId: table.id,
        range: {
            startRow: 0,
            startColumn: 0,
            endRow: Math.max(0, (table.recordOrder?.length ?? 0) - 1),
            endColumn: Math.max(0, table.fieldOrder.length - 1),
        },
    }));
}
