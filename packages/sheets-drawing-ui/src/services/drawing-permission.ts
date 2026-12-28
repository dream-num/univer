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

import type { IAccessor } from '@univerjs/core';
import type { ISheetDiscreteRangeLocation } from '@univerjs/sheets-ui';
import { CustomCommandExecutionError, IPermissionService, IUniverInstanceService, SheetTypes } from '@univerjs/core';
import {
    SheetPermissionCheckController,
    WorkbookCopyPermission,
    WorkbookEditablePermission,
    WorksheetCopyPermission,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import { canEditDrawing } from '@univerjs/sheets-drawing';
import { deriveStateFromActiveSheet$, getCurrentRangeDisable$, SheetPasteCommand } from '@univerjs/sheets-ui';
import { distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

export function getDrawingMenuDisabled$(accessor: IAccessor) {
    const checks = accessor.get(SheetPermissionCheckController);
    const permissions = accessor.get(IPermissionService);
    return deriveStateFromActiveSheet$(accessor.get(IUniverInstanceService), true, ({ workbook, worksheet }) => {
        const type = worksheet.getConfig().type ?? SheetTypes.GRID;
        if (type !== SheetTypes.GRID && type !== SheetTypes.CHART) return of(true);

        const unitId = workbook.getUnitId();
        const subUnitId = worksheet.getSheetId();
        // Keep the picker disabled until the host's edit permissions have been initialized.
        const workbookEdit = new WorkbookEditablePermission(unitId);
        const worksheetEdit = new WorksheetEditPermission(unitId, subUnitId);
        const permissionDisabled$ = permissions.permissionPointUpdate$.pipe(
            startWith(null),
            map(() => !permissions.getPermissionPoint(workbookEdit.id)
                || !permissions.getPermissionPoint(worksheetEdit.id)
                || !canEditDrawing(checks, unitId, subUnitId)),
            distinctUntilChanged()
        );
        if (type === SheetTypes.CHART) return permissionDisabled$;

        return permissionDisabled$.pipe(
            switchMap((disabled) => disabled ? of(true) : getCurrentRangeDisable$(accessor)),
            distinctUntilChanged()
        );
    });
}

type DrawingLocation = Pick<ISheetDiscreteRangeLocation, 'unitId' | 'subUnitId'>;

export function canCopyDrawing(permissions: SheetPermissionCheckController, source: DrawingLocation): boolean {
    return permissions.permissionCheckWithoutRange({
        workbookTypes: [WorkbookCopyPermission],
        worksheetTypes: [WorksheetCopyPermission],
    }, source.unitId, source.subUnitId);
}

// Clipboard hooks contribute mutations directly. Reject the whole paste before any hook's writes run.
export function assertDrawingPastePermission(
    permissions: SheetPermissionCheckController,
    source: DrawingLocation,
    target: DrawingLocation,
    isCut: boolean
): void {
    if (!canCopyDrawing(permissions, source) || (isCut && !canEditDrawing(permissions, source.unitId, source.subUnitId))
        || !canEditDrawing(permissions, target.unitId, target.subUnitId)) {
        throw new CustomCommandExecutionError(SheetPasteCommand.id);
    }
}
