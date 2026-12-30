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

import { UnitAction } from '@univerjs/protocol';
import { WorksheetCopyPermission } from '../permission-point/worksheet/copy';
import { WorksheetDeleteColumnPermission } from '../permission-point/worksheet/delete-column';
import { WorksheetDeleteProtectionPermission } from '../permission-point/worksheet/delete-protection';
import { WorksheetDeleteRowPermission } from '../permission-point/worksheet/delete-row';
import { WorksheetEditPermission } from '../permission-point/worksheet/edit';
import { WorksheetEditExtraObjectPermission } from '../permission-point/worksheet/edit-extra-object';
import { WorksheetFilterPermission } from '../permission-point/worksheet/filter';
import { WorksheetInsertColumnPermission } from '../permission-point/worksheet/insert-column';
import { WorksheetInsertHyperlinkPermission } from '../permission-point/worksheet/insert-hyperlink';
import { WorksheetInsertRowPermission } from '../permission-point/worksheet/insert-row';
import { WorksheetManageCollaboratorPermission } from '../permission-point/worksheet/manage-collaborator';
import { WorksheetPivotTablePermission } from '../permission-point/worksheet/pivot-table';
import { WorksheetSelectProtectedCellsPermission } from '../permission-point/worksheet/select-protected-cells';
import { WorksheetSelectUnProtectedCellsPermission } from '../permission-point/worksheet/select-un-protected-cells';
import { WorksheetSetCellStylePermission } from '../permission-point/worksheet/set-cell-style';
import { WorksheetSetCellValuePermission } from '../permission-point/worksheet/set-cell-value';
import { WorksheetSetColumnStylePermission } from '../permission-point/worksheet/set-column-style';
import { WorksheetSetRowStylePermission } from '../permission-point/worksheet/set-row-style';
import { WorksheetSortPermission } from '../permission-point/worksheet/sort';
import { WorksheetViewPermission } from '../permission-point/worksheet/view';
import { baseProtectionActions } from '../range-permission/util';

export const worksheetProtectionActions = [...baseProtectionActions, UnitAction.SelectProtectedCells, UnitAction.SelectUnProtectedCells];

export const getAllWorksheetPermissionPoint = () => [
    WorksheetEditPermission,
    WorksheetViewPermission,
    WorksheetManageCollaboratorPermission,
    WorksheetDeleteProtectionPermission,
    WorksheetSelectProtectedCellsPermission,
    WorksheetSelectUnProtectedCellsPermission,
];

// Changes require synchronization of the following arrays
export const getAllWorksheetPermissionPointByPointPanel = () => [
    WorksheetCopyPermission,
    WorksheetDeleteColumnPermission,
    WorksheetDeleteRowPermission,
    WorksheetEditExtraObjectPermission,
    WorksheetFilterPermission,
    WorksheetInsertColumnPermission,
    WorksheetInsertRowPermission,
    WorksheetInsertHyperlinkPermission,
    WorksheetPivotTablePermission,
    WorksheetSetCellStylePermission,
    WorksheetSetCellValuePermission,
    WorksheetSetColumnStylePermission,
    WorksheetSetRowStylePermission,
    WorksheetSortPermission,
];

export const defaultWorksheetPermissionPoint = [
    UnitAction.Copy,
    UnitAction.DeleteColumn,
    UnitAction.DeleteRow,
    UnitAction.EditExtraObject,
    UnitAction.Filter,
    UnitAction.InsertColumn,
    UnitAction.InsertRow,
    UnitAction.InsertHyperlink,
    UnitAction.PivotTable,
    UnitAction.SetCellStyle,
    UnitAction.SetCellValue,
    UnitAction.SetColumnStyle,
    UnitAction.SetRowStyle,
    UnitAction.Sort,
];
