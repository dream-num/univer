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

import './global.css';

export { SetDrawingAlignOperation } from './commands/operations/drawing-align.operation';
export { SetDrawingArrangeOperation } from './commands/operations/drawing-arrange.operation';
export type {
    IDrawingArrangeOperationParams,
} from './commands/operations/drawing-arrange.operation';
export {
    CancelDrawingGroupOperation,
    DRAWING_GROUP_TYPES,
    SetDrawingGroupOperation,
} from './commands/operations/drawing-group.operation';
export type {
    ICancelDrawingGroupOperationParams,
    IDrawingGroupOperationParams,
} from './commands/operations/drawing-group.operation';
export {
    AutoImageCropOperation,
    CloseImageCropOperation,
    OpenImageCropOperation,
} from './commands/operations/image-crop.operation';
export { ImageResetSizeOperation } from './commands/operations/image-reset-size.operation';
export { setDrawingDefaultKeepRatio, syncDrawingKeepRatio } from './common/drawing-keep-ratio';
export type { IUniverDrawingUIConfig } from './config/config';
export {
    disposeDrawingRenderObject,
    getCurrentUnitInfo,
    getDrawingRenderObject,
    insertGroupObject,
} from './controllers/utils';
export { menuSchema as DrawingUIMenuSchema } from './menu/schema';
export { UniverDrawingMobileUIPlugin } from './mobile-plugin';
export { UniverDrawingUIPlugin } from './plugin';
export { DrawingImageClipService, IMAGE_CLIP_SHAPE_PICKER_COMPONENT } from './services/drawing-image-clip.service';
export type { ImageShapeClipDelegate } from './services/drawing-image-clip.service';
export { DrawingRenderService } from './services/drawing-render.service';
export type {
    DrawingImageDoubleClickInterceptor,
    DrawingImageEffectProcessor,
} from './services/drawing-render.service';
export { createOlePreviewViewer, registerOlePreviewRenderer } from './services/ole-preview-viewer';
export type { IOlePreviewContext } from './services/ole-preview-viewer';
export { OleUIService } from './services/ole-ui.service';
export {
    extractClipboardHtmlImageFiles,
    extractClipboardImageFiles,
    extractClipboardTextImageFile,
    isClipboardTextImage,
    isImageOnlyClipboardHtml,
    normalizeClipboardImageFile,
    svgImageFileToDataUrl,
    writeImageSourceToClipboard,
} from './utils/clipboard-image';
export { getUpdateParams } from './utils/get-update-params';
export { getImageCropRect } from './utils/image-crop-transform';
export { ImageCropperObject } from './views/crop/image-cropper-object';
export {
    COMPONENT_IMAGE_POPUP_MENU,
    COMPONENT_MOBILE_IMAGE_POPUP_MENU,
} from './views/image-popup-menu/component-name';
export type { IImagePopupMenuItem, IImagePopupMenuProps } from './views/image-popup-menu/ImagePopupMenu';
export { MobileObjectListPanel } from './views/object-list-panel/MobileObjectListPanel';
export {
    getObjectListPanelSectionIdForDrawingType,
    isFloatingObjectListDrawingType,
    OBJECT_LIST_CANVAS_SECTION_ID,
    OBJECT_LIST_FLOATING_SECTION_ID,
} from './views/object-list-panel/object-list-panel-layer';
export type { ObjectListPanelSectionId } from './views/object-list-panel/object-list-panel-layer';
export { ObjectListPanel } from './views/object-list-panel/ObjectListPanel';
export {
    ObjectListPanelBase,
} from './views/object-list-panel/ObjectListPanelBase';
export type {
    IObjectListPanelBaseProps,
    IObjectListPanelItem,
    IObjectListPanelLabels,
    ObjectListPanelTypeNameKey,
} from './views/object-list-panel/ObjectListPanelBase';
export { OleObject } from './views/ole/ole-object';
export { DrawingCommonPanel } from './views/panel/DrawingCommonPanel';
