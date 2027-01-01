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

import type { DocumentDataModel, IAccessor, IDrawingSearch, IOperation } from '@univerjs/core';
import {
    CommandType,
    DrawingTypeEnum,
    ICommandService,
    IPermissionService,
    IUniverInstanceService,
    UniverInstanceType,
} from '@univerjs/core';
import {
    canEditDocumentTargets,
    getDocumentDrawingSegmentId,
    getDocumentEntityParentPermissionObjectIds,
    getDocumentEntityPermissionObjectId,
} from '@univerjs/docs';
import { IDocDrawingService } from '@univerjs/docs-drawing';
import { IDrawingManagerService, isDrawingTransformLocked } from '@univerjs/drawing';
import { SidebarDocDrawingOperation } from './open-drawing-panel.operation';

const EDIT_DOC_DRAWING_PANEL_TYPES = new Set<number>([
    DrawingTypeEnum.DRAWING_IMAGE,
    DrawingTypeEnum.DRAWING_CHART,
    DrawingTypeEnum.DRAWING_TABLE,
    DrawingTypeEnum.DRAWING_GROUP,
]);

// Use to open drawing edit panel.
export const EditDocDrawingOperation: IOperation<IDrawingSearch> = {
    id: 'doc.operation.edit-doc-image',
    type: CommandType.OPERATION,
    handler: (accessor: IAccessor, params?: IDrawingSearch) => {
        const drawingManagerService = accessor.get(IDrawingManagerService);
        const commandService = accessor.get(ICommandService);

        if (params == null) {
            return false;
        }
        const docDrawingService = accessor.has?.(IDocDrawingService) ? accessor.get(IDocDrawingService) : undefined;
        const drawing = docDrawingService?.getDrawingByParam(params) ?? drawingManagerService.getDrawingByParam?.(params);
        if (drawing != null && (!EDIT_DOC_DRAWING_PANEL_TYPES.has(drawing.drawingType) || isDrawingTransformLocked(drawing))) {
            return false;
        }
        if (accessor.has?.(IUniverInstanceService) && accessor.has?.(IPermissionService)) {
            const documentDataModel = accessor
                .get(IUniverInstanceService)
                .getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC);
            if (documentDataModel) {
                const segmentId = getDocumentDrawingSegmentId(documentDataModel, params.drawingId);
                const allowed = canEditDocumentTargets(accessor.get(IPermissionService), params.unitId, [
                    ...getDocumentEntityParentPermissionObjectIds(documentDataModel, segmentId, 'drawing', params.drawingId),
                    getDocumentEntityPermissionObjectId(segmentId, 'drawing', params.drawingId),
                ]);
                if (!allowed) {
                    return false;
                }
            }
        }
        drawingManagerService.focusDrawing([params]);
        commandService.executeCommand(SidebarDocDrawingOperation.id, { value: 'open' });
        return true;
    },
};
