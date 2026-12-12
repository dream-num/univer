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

import type { IPermissionService } from '@univerjs/core';
import { PermissionStatus } from '@univerjs/core';
import { UnitAction, UnitObject } from '@univerjs/protocol';
import { DocumentCommentPermission } from './permission-point/document/comment';
import { DocumentCopyPermission } from './permission-point/document/copy';
import { DocumentEditablePermission } from './permission-point/document/editable';
import { DocumentExportPermission } from './permission-point/document/export';
import { DocumentPrintPermission } from './permission-point/document/print';
import { DocumentEntityEditPermission } from './permission-point/entity/edit';
import { DocumentParagraphEditPermission } from './permission-point/paragraph/edit';
import { DocumentSectionEditPermission } from './permission-point/section/edit';

export const DOCUMENT_UNIT_PERMISSION_ACTIONS = [
    UnitAction.Edit,
    UnitAction.Copy,
    UnitAction.Print,
    UnitAction.Export,
    UnitAction.Comment,
    UnitAction.SuggestChanges,
    UnitAction.ReviewChanges,
] as const;

export type DocumentUnitPermissionAction = typeof DOCUMENT_UNIT_PERMISSION_ACTIONS[number];

const DOCUMENT_PERMISSION_OBJECT_TYPES = new Set([
    UnitObject.Document,
    UnitObject.DocumentSection,
    UnitObject.DocumentParagraph,
    UnitObject.DocumentEntity,
]);
const DOCUMENT_SECTION_PERMISSION_OBJECT_PREFIX = 'section/';
const DOCUMENT_PARAGRAPH_PERMISSION_OBJECT_PREFIX = 'paragraph/';
const DOCUMENT_ENTITY_PERMISSION_OBJECT_PREFIX = 'entity/';

export function getDocumentSectionPermissionObjectId(segmentId: string, sectionId: string): string {
    return `${DOCUMENT_SECTION_PERMISSION_OBJECT_PREFIX}${encodeURIComponent(segmentId)}/${encodeURIComponent(sectionId)}`;
}

export function getDocumentParagraphPermissionObjectId(segmentId: string, paragraphId: string): string {
    return `${DOCUMENT_PARAGRAPH_PERMISSION_OBJECT_PREFIX}${encodeURIComponent(segmentId)}/${encodeURIComponent(paragraphId)}`;
}

export function getDocumentEntityPermissionObjectId(
    segmentId: string,
    entityType: string,
    entityId: string
): string {
    return `${DOCUMENT_ENTITY_PERMISSION_OBJECT_PREFIX}${encodeURIComponent(segmentId)}/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`;
}

export function createDocumentPermissionPoint(
    unitId: string,
    objectId: string,
    action: UnitAction
) {
    if (objectId === unitId) {
        switch (action) {
            case UnitAction.Edit:
                return new DocumentEditablePermission(unitId);
            case UnitAction.Copy:
                return new DocumentCopyPermission(unitId);
            case UnitAction.Print:
                return new DocumentPrintPermission(unitId);
            case UnitAction.Export:
                return new DocumentExportPermission(unitId);
            case UnitAction.Comment:
                return new DocumentCommentPermission(unitId);
            case UnitAction.SuggestChanges:
            case UnitAction.ReviewChanges:
                return {
                    unitId,
                    type: UnitObject.Document,
                    subType: action,
                    status: PermissionStatus.INIT,
                    id: `${UnitObject.Document}.${action}_${unitId}`,
                    value: false,
                };
            default:
                throw new Error(`Unsupported Document permission action: ${action}`);
        }
    }

    if (action !== UnitAction.Edit) {
        throw new Error(`Document object permissions only support Edit: ${objectId}`);
    }
    if (objectId.startsWith(DOCUMENT_SECTION_PERMISSION_OBJECT_PREFIX)) {
        return new DocumentSectionEditPermission(unitId, objectId);
    }
    if (objectId.startsWith(DOCUMENT_PARAGRAPH_PERMISSION_OBJECT_PREFIX)) {
        return new DocumentParagraphEditPermission(unitId, objectId);
    }
    if (objectId.startsWith(DOCUMENT_ENTITY_PERMISSION_OBJECT_PREFIX)) {
        return new DocumentEntityEditPermission(unitId, objectId);
    }
    throw new Error(`Unsupported Document permission object: ${objectId}`);
}

export function getDocumentPermissionValue(
    permissionService: IPermissionService,
    unitId: string,
    objectId: string,
    action: UnitAction
): boolean {
    const point = createDocumentPermissionPoint(unitId, objectId, action);
    return permissionService.getPermissionPoint(point.id)?.value ?? point.value;
}

/**
 * Whether comments can be written in the document. Reads are not restricted by
 * this point; a user who can open the document can also read its comments.
 */
export function getDocumentCommentPermission(permissionService: IPermissionService, unitId: string): boolean {
    return getDocumentPermissionValue(permissionService, unitId, unitId, UnitAction.Comment);
}

export function setDocumentPermissionValue(
    permissionService: IPermissionService,
    unitId: string,
    objectId: string,
    action: UnitAction,
    value: boolean
): void {
    const point = createDocumentPermissionPoint(unitId, objectId, action);
    if (!permissionService.getPermissionPoint(point.id)) {
        permissionService.addPermissionPoint(point);
    }
    permissionService.updatePermissionPoint(point.id, value);
}

export function clearDocumentPermissionValuesForUnit(
    permissionService: IPermissionService,
    unitId: string
): void {
    permissionService.getAllPermissionPoint().forEach((point$, id) => {
        const subscription = point$.subscribe((point) => {
            if (DOCUMENT_PERMISSION_OBJECT_TYPES.has(point.type) && 'unitId' in point && point.unitId === unitId) {
                permissionService.deletePermissionPoint(id);
            }
        });
        subscription.unsubscribe();
    });
}

// Object IDs are derived from document ranges and may span thousands of
// paragraphs. Resolve them only when a registered object edit point can deny.
export function hasDocumentObjectEditPoints(permissions: IPermissionService, unitId: string): boolean {
    if (permissions.hasPermissionPointForUnit) {
        return permissions.hasPermissionPointForUnit(unitId, UnitObject.DocumentSection, UnitAction.Edit) ||
            permissions.hasPermissionPointForUnit(unitId, UnitObject.DocumentParagraph, UnitAction.Edit) ||
            permissions.hasPermissionPointForUnit(unitId, UnitObject.DocumentEntity, UnitAction.Edit);
    }
    const points = permissions.getAllPermissionPoint?.();
    if (!points) {
        return true;
    }
    for (const id of points.keys()) {
        if (id.startsWith(`${UnitObject.DocumentSection}.${UnitAction.Edit}_`) ||
            id.startsWith(`${UnitObject.DocumentParagraph}.${UnitAction.Edit}_`) ||
            id.startsWith(`${UnitObject.DocumentEntity}.${UnitAction.Edit}_`)) {
            return true;
        }
    }
    return false;
}

export function canEditDocumentTargets(
    permissionService: IPermissionService,
    unitId: string,
    objectIds: Iterable<string> | (() => Iterable<string>),
    unitAction: DocumentUnitPermissionAction = UnitAction.Edit
): boolean {
    if (!getDocumentPermissionValue(permissionService, unitId, unitId, unitAction)) {
        return false;
    }
    if (typeof objectIds === 'function' && !hasDocumentObjectEditPoints(permissionService, unitId)) {
        return true;
    }
    for (const objectId of typeof objectIds === 'function' ? objectIds() : objectIds) {
        if (!getDocumentPermissionValue(permissionService, unitId, objectId, UnitAction.Edit)) {
            return false;
        }
    }
    return true;
}
