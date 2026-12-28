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

export { transformSheetDrawingReference } from './basics/drawing-reference';
export {
    drawingPositionToTransform,
    transformToAxisAlignPosition,
    transformToDrawingPosition,
} from './basics/transform-position';
export { GroupSheetDrawingCommand } from './commands/commands/group-sheet-drawing.command';
export { InsertSheetDrawingCommand } from './commands/commands/insert-sheet-drawing.command';
export type { IInsertSheetDrawingCommandParams } from './commands/commands/insert-sheet-drawing.command';
export { RemoveSheetDrawingCommand } from './commands/commands/remove-sheet-drawing.command';
export type { IRemoveSheetDrawingCommandParam, IRemoveSheetDrawingCommandParams } from './commands/commands/remove-sheet-drawing.command';
export { SetDrawingArrangeCommand } from './commands/commands/set-drawing-arrange.command';
export type { ISetDrawingArrangeCommandParams } from './commands/commands/set-drawing-arrange.command';
export { SetSheetDrawingPlacementCommand } from './commands/commands/set-sheet-drawing-placement.command';
export type { ISetSheetDrawingPlacementCommandParams } from './commands/commands/set-sheet-drawing-placement.command';
export { SetSheetDrawingCommand } from './commands/commands/set-sheet-drawing.command';
export type { ISetDrawingCommandParams } from './commands/commands/set-sheet-drawing.command';
export { SetWorksheetBackgroundImageCommand } from './commands/commands/set-worksheet-background-image.command';
export type { ISetWorksheetBackgroundImageCommandParams } from './commands/commands/set-worksheet-background-image.command';
export { UngroupSheetDrawingCommand } from './commands/commands/ungroup-sheet-drawing.command';
export { DrawingApplyType, SetDrawingApplyMutation } from './commands/mutations/set-drawing-apply.mutation';
export type { ISetDrawingApplyMutationParams } from './commands/mutations/set-drawing-apply.mutation';
export { SetWorksheetBackgroundImageMutation } from './commands/mutations/set-worksheet-background-image.mutation';
export type { ISetWorksheetBackgroundImageMutationParams } from './commands/mutations/set-worksheet-background-image.mutation';
export { ClearSheetDrawingTransformerOperation } from './commands/operations/clear-drawing-transformer.operation';
export { isKnownSheetNonRotatableDrawingType, resolveSheetDrawingRotateEnabled } from './common/rotate-enabled';
export type { IUniverSheetsDrawingConfig } from './config/config';
export { SHEET_DRAWING_PLUGIN } from './controllers/sheet-drawing.controller';
export { UniverSheetsDrawingPlugin } from './plugin';
export { blockDrawingEdit, canEditDrawing } from './services/drawing-permission';
export { assertCurrentSheetDrawingEdit } from './services/sheet-drawing-changeset';
export {
    applySheetDrawingPlacement,
    getLegacySheetDrawingPosition,
    getSheetDrawingPlacement,
    isCellAnchoredSheetDrawing,
    normalizeSheetDrawingPlacement,
    refreshSheetDrawingPlacement,
    transformDrawingsToChartSheet,
} from './services/sheet-drawing-placement';
export type {
    ISheetDrawingAbsolutePlacement,
    ISheetDrawingOneCellPlacement,
    ISheetDrawingPlacement,
    ISheetDrawingPlacementByBounds,
    ISheetDrawingPlacementInput,
    ISheetDrawingTwoCellPlacement,
} from './services/sheet-drawing-placement';
export { SheetDrawingTransformPlanService } from './services/sheet-drawing-transform-plan.service';
export type {
    ISheetDrawingTransformExtension,
    ISheetDrawingTransformExtensionResult,
    ISheetDrawingTransformPlan,
} from './services/sheet-drawing-transform-plan.service';
export { ISheetDrawingService, SheetDrawingAnchorType, SheetDrawingService } from './services/sheet-drawing.service';
export type {
    IFloatDomData,
    ISheetDrawing,
    ISheetDrawingPosition,
    ISheetFloatDom,
    ISheetImage,
    ISheetShape,
    ISheetSlicerDrawing,
} from './services/sheet-drawing.service';
