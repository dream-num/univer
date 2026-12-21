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

import type { LocaleService } from '@univerjs/core';
import type { SheetPermissionCheckController } from '@univerjs/sheets';
import { WorkbookEditablePermission, WorksheetEditExtraObjectPermission, WorksheetEditPermission } from '@univerjs/sheets';
import type { LocaleKey } from '../locale/types';

export function canEditDrawing(permissions: SheetPermissionCheckController, unitId: string, subUnitId: string): boolean {
    return permissions.permissionCheckWithoutRange({
        workbookTypes: [WorkbookEditablePermission],
        worksheetTypes: [WorksheetEditPermission, WorksheetEditExtraObjectPermission],
    }, unitId, subUnitId);
}

export function blockDrawingEdit(permissions: SheetPermissionCheckController, locale: LocaleService): void {
    permissions.blockExecuteWithoutPermission(locale.t<LocaleKey>('sheets-drawing.permission.editErr'));
}
