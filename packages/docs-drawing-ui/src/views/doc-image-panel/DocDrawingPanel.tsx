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

import { DrawingTypeEnum } from '@univerjs/core';
import { IDrawingManagerService, isDrawingTransformLocked } from '@univerjs/drawing';
import { DrawingCommonPanel } from '@univerjs/drawing-ui';
import { ISidebarService, useDependency, useObservable } from '@univerjs/ui';
import { useEffect } from 'react';
import { DocDrawingPosition } from './DocDrawingPosition';
import { DocDrawingTextWrap } from './DocDrawingTextWrap';

const SUPPORTED_DOC_DRAWING_PANEL_TYPES = new Set<number>([
    DrawingTypeEnum.DRAWING_IMAGE,
    DrawingTypeEnum.DRAWING_CHART,
    DrawingTypeEnum.DRAWING_TABLE,
    DrawingTypeEnum.DRAWING_GROUP,
]);

export const DocDrawingPanel = () => {
    const drawingManagerService = useDependency(IDrawingManagerService);
    const sidebarService = useDependency(ISidebarService);
    const drawings = useObservable(
        () => drawingManagerService.focus$,
        drawingManagerService.getFocusDrawings(),
        false,
        [drawingManagerService]
    );

    const unsupported = !!drawings?.some((drawing) =>
        !SUPPORTED_DOC_DRAWING_PANEL_TYPES.has(drawing.drawingType) || isDrawingTransformLocked(drawing)
    );
    useEffect(() => {
        if (unsupported) {
            sidebarService.close();
        }
    }, [sidebarService, unsupported]);

    if (!drawings?.length || unsupported) {
        return null;
    }

    const hasCropper = drawings.every((drawing) => drawing.drawingType === DrawingTypeEnum.DRAWING_IMAGE);

    return (
        <div className="univer-text-sm">
            <DrawingCommonPanel drawings={drawings} hasAlign={false} hasCropper={hasCropper} hasGroup={false} hasTransform={false} />
            <DocDrawingTextWrap drawings={drawings} />
            <DocDrawingPosition drawings={drawings} />
        </div>
    );
};
