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

import type { IAccessor, IDrawingParam, Nullable, Workbook } from '@univerjs/core';
import { IUniverInstanceService, SheetTypes, UniverInstanceType } from '@univerjs/core';
import { SheetSkeletonService } from '@univerjs/sheets';
import type { ISheetDrawing } from '../../services/sheet-drawing.service';
import { transformToAxisAlignPosition } from '../../basics/transform-position';
import { applySheetDrawingPlacement, getSheetDrawingPlacement } from '../../services/sheet-drawing-placement';
import { ISheetDrawingService, SheetDrawingAnchorType } from '../../services/sheet-drawing.service';

/**
 * Derives the cell markers of a drawing that is top-level after the command.
 * Absolute drawings, and every drawing on a Chart Sheet, keep None placement.
 * Returns null when a grid worksheet cannot be laid out.
 */
export function anchorTopLevelDrawing(accessor: IAccessor, drawing: IDrawingParam): Nullable<IDrawingParam> {
    const { unitId, subUnitId } = drawing;
    const worksheet = accessor.get(IUniverInstanceService)
        .getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
        ?.getSheetBySheetId(subUnitId);
    if (!worksheet) return null;

    // Group update params may carry a partial transform or omit the anchor
    // type; both fall back to the stored drawing.
    const stored = accessor.get(ISheetDrawingService).getDrawingByParam(drawing);
    const transform = { ...stored?.transform, ...drawing.transform };
    const anchorType = (drawing as Partial<ISheetDrawing>).anchorType ?? stored?.anchorType;

    if (worksheet.getConfig().type === SheetTypes.CHART || anchorType === SheetDrawingAnchorType.None) {
        const absolute = { ...drawing, transform, anchorType: SheetDrawingAnchorType.None } as ISheetDrawing;
        return applySheetDrawingPlacement(absolute, getSheetDrawingPlacement(absolute));
    }

    const skeleton = accessor.get(SheetSkeletonService).ensureSkeleton(unitId, subUnitId);
    if (!skeleton) return null;

    return { ...drawing, transform, axisAlignSheetTransform: transformToAxisAlignPosition(transform, skeleton) } as IDrawingParam;
}

/**
 * Builds a lightweight render-notification payload for group/ungroup undo
 * mutations without copying heavy drawing content (e.g. image sources or chart
 * payloads), while explicitly defaulting omitted rotation/flip fields so scene
 * objects reset cleanly.
 */
export function buildDrawingGroupUndoParam(drawing: IDrawingParam): IDrawingParam {
    const param: IDrawingParam = {
        unitId: drawing.unitId,
        subUnitId: drawing.subUnitId,
        drawingId: drawing.drawingId,
        drawingType: drawing.drawingType,
    };

    if (drawing.groupId !== undefined) {
        param.groupId = drawing.groupId;
    }

    if (drawing.allowTransform !== undefined) {
        param.allowTransform = drawing.allowTransform;
    }

    if (drawing.groupBaseBound) {
        param.groupBaseBound = { ...drawing.groupBaseBound };
    }

    if (drawing.transform) {
        param.transform = {
            ...drawing.transform,
            left: drawing.transform.left ?? 0,
            top: drawing.transform.top ?? 0,
            width: drawing.transform.width ?? 0,
            height: drawing.transform.height ?? 0,
            angle: drawing.transform.angle ?? 0,
            flipX: drawing.transform.flipX ?? false,
            flipY: drawing.transform.flipY ?? false,
            skewX: drawing.transform.skewX ?? 0,
            skewY: drawing.transform.skewY ?? 0,
        };
    }

    return param;
}
