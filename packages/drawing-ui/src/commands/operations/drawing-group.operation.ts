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

import type { IDrawingParam, IOperation, Nullable } from '@univerjs/core';
import type { IDrawingGroupUpdateParam } from '@univerjs/drawing';
import { CommandType, DrawingTypeEnum, generateRandomId } from '@univerjs/core';
import {
    canGroupDrawing,
    DRAWING_GROUPABLE_TYPES,
    getDrawingShapeKeyByDrawingSearch,
    IDrawingManagerService,
    isDrawingTransformLocked,
} from '@univerjs/drawing';
import { getDrawingGroupState, transformObjectOutOfGroup } from '@univerjs/engine-render';

/**
 * Now only support grouping images, shapes, charts, and groups.
 */
export const DRAWING_GROUP_TYPES = DRAWING_GROUPABLE_TYPES;

export interface IDrawingGroupOperationParams {
    drawings?: IDrawingParam[];
}

/**
 * Group the selected drawings into a new group. The selected drawings must be
 * of type image, shape, chart, or group, and there must be at least 2 drawings
 * selected.
 */
export const SetDrawingGroupOperation: IOperation<IDrawingGroupOperationParams> = {
    id: 'drawing.operation.set-drawing-group',
    type: CommandType.OPERATION,
    handler: (accessor, params) => {
        const drawingManagerService = accessor.get(IDrawingManagerService);
        const drawings = params?.drawings || drawingManagerService.getFocusDrawings();

        if (!drawingManagerService.canExecuteCommand({ id: SetDrawingGroupOperation.id, params: { ...params, drawings } })) {
            return false;
        }
        if (drawings.length < 2) return false;
        if (!drawings.every((drawing) => canGroupDrawing(drawing))) return false;

        const { unitId, subUnitId } = drawings[0];

        const groupId = generateRandomId(10);
        const groupTransform = getDrawingGroupState(0, 0, drawings.map((o) => o.transform || {}));
        const groupParam = {
            unitId,
            subUnitId,
            drawingId: groupId,
            drawingType: DrawingTypeEnum.DRAWING_GROUP,
            transform: groupTransform,
            groupBaseBound: {
                left: groupTransform.left,
                top: groupTransform.top,
                width: groupTransform.width,
                height: groupTransform.height,
            },
        } as IDrawingParam;

        const children = drawings.map((drawing) => {
            const transform = drawing.transform || { left: 0, top: 0 };
            const { unitId, subUnitId, drawingId, drawingType } = drawing;
            return {
                unitId,
                subUnitId,
                drawingId,
                drawingType,
                transform: {
                    ...transform,
                    // left: transform.left! - groupTransform.left,
                    // top: transform.top! - groupTransform.top,
                },
                groupId,
            };
        }) as IDrawingParam[];

        drawingManagerService.featurePluginGroupUpdateNotification([{
            parent: groupParam,
            children,
        }]);

        return true;
    },
};

export interface ICancelDrawingGroupOperationParams {
    drawings?: IDrawingParam[];
}

function hasLockedDrawingInGroup(
    group: IDrawingParam,
    drawingManagerService: IDrawingManagerService,
    visited = new Set<string>()
): boolean {
    const key = getDrawingShapeKeyByDrawingSearch(group);
    if (visited.has(key)) {
        return false;
    }
    visited.add(key);

    if (isDrawingTransformLocked(group)) {
        return true;
    }

    const storedGroup = drawingManagerService.getDrawingByParam({
        unitId: group.unitId,
        subUnitId: group.subUnitId,
        drawingId: group.drawingId,
    });
    if (storedGroup != null && isDrawingTransformLocked(storedGroup)) {
        return true;
    }

    const children = drawingManagerService.getDrawingsByGroup({
        unitId: group.unitId,
        subUnitId: group.subUnitId,
        drawingId: group.drawingId,
    });
    for (const child of children) {
        if (isDrawingTransformLocked(child)) {
            return true;
        }
        if (child.drawingType === DrawingTypeEnum.DRAWING_GROUP && hasLockedDrawingInGroup(child, drawingManagerService, visited)) {
            return true;
        }
    }

    return false;
}

export function canUngroupDrawing(
    drawing: Nullable<IDrawingParam>,
    drawingManagerService: IDrawingManagerService
): drawing is IDrawingParam {
    if (drawing == null || drawing.drawingType !== DrawingTypeEnum.DRAWING_GROUP || drawing.transform === null) {
        return false;
    }

    const objects = drawingManagerService.getDrawingsByGroup({
        unitId: drawing.unitId,
        subUnitId: drawing.subUnitId,
        drawingId: drawing.drawingId,
    });
    if (objects.length === 0) {
        return false;
    }

    return !hasLockedDrawingInGroup(drawing, drawingManagerService);
}

export function canUngroupSelectedDrawings(
    drawings: readonly Nullable<IDrawingParam>[],
    drawingManagerService: IDrawingManagerService
): boolean {
    const selectedGroups = drawings.filter(
        (drawing): drawing is IDrawingParam => drawing?.drawingType === DrawingTypeEnum.DRAWING_GROUP
    );
    return selectedGroups.length > 0 && selectedGroups.every((group) => canUngroupDrawing(group, drawingManagerService));
}

/**
 * Ungroup the selected groups. The selected drawings must include at least 1 group,
 * and every selected group and its descendants must be editable.
 */
export const CancelDrawingGroupOperation: IOperation<ICancelDrawingGroupOperationParams> = {
    id: 'drawing.operation.cancel-drawing-group',
    type: CommandType.OPERATION,
    handler: (accessor, params) => {
        const drawingManagerService = accessor.get(IDrawingManagerService);
        const drawings = params.drawings || drawingManagerService.getFocusDrawings();
        const selectedGroups = drawings.filter((drawing) => drawing.drawingType === DrawingTypeEnum.DRAWING_GROUP);

        if (selectedGroups.length === 0) return false;

        const groupParams: IDrawingGroupUpdateParam[] = [];
        for (const drawing of selectedGroups) {
            if (!canUngroupDrawing(drawing, drawingManagerService)) {
                return false;
            }

            const { unitId, subUnitId, drawingId, groupBaseBound } = drawing;
            const groupTransform = drawing.transform ?? { width: 0, height: 0 };

            const objects = drawingManagerService.getDrawingsByGroup({ unitId, subUnitId, drawingId });
            const children = objects.map((object) => {
                const { transform } = object;
                const { unitId, subUnitId, drawingId } = object;
                const newTransform = transformObjectOutOfGroup(transform || {}, groupTransform, groupTransform.width || 0, groupTransform.height || 0, groupBaseBound);
                return {
                    unitId,
                    subUnitId,
                    drawingId,
                    transform: {
                        ...transform,
                        ...newTransform,
                    },
                    groupId: undefined,
                };
            });

            groupParams.push({
                parent: drawing,
                children,
            } as IDrawingGroupUpdateParam);
        }

        drawingManagerService.featurePluginUngroupUpdateNotification(groupParams);

        return true;
    },
};
