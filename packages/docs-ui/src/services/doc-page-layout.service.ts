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

import type { DocumentDataModel } from '@univerjs/core';
import type { IRenderContext, IRenderModule } from '@univerjs/engine-render';
import { Disposable, DocumentFlavor, Inject } from '@univerjs/core';
import { PageLayoutType } from '@univerjs/engine-render';
import { neoGetDocObject } from '../basics/component-tools';
import { VIEWPORT_KEY } from '../basics/docs-view-key';
import { DocViewScaleService, resolveDocFitPaddingX } from './doc-view-scale';

export const DOC_OFFSCREEN_POSITION = -10000;

export class DocPageLayoutService extends Disposable implements IRenderModule {
    private _bottomReserve = 0;

    constructor(
        private _context: IRenderContext<DocumentDataModel>,
        @Inject(DocViewScaleService) private readonly _docViewScaleService: DocViewScaleService
    ) {
        super();
    }

    setBottomReserve(height: number): void {
        const bottomReserve = Math.max(0, height);
        if (bottomReserve === this._bottomReserve) {
            return;
        }
        this._bottomReserve = bottomReserve;
        this.calculatePagePosition();
    }

    resolveSceneHeight(contentHeight: number): number {
        return contentHeight + this._bottomReserve / Math.max(this._docViewScaleService.getViewScale(), 0.01);
    }

    calculatePagePosition() {
        if (this._disposed) return;

        const docObject = neoGetDocObject(this._context);
        const viewScale = this._docViewScaleService.getViewScale();
        const fitOptions = this._docViewScaleService.getOptions();
        const isStartAlignedFit = fitOptions.mode === 'fit-width' && fitOptions.align === 'start';
        const { document: docsComponent, scene, docBackground } = docObject;
        if (scene.scaleX !== viewScale || scene.scaleY !== viewScale) {
            scene.scale(viewScale, viewScale);
        }

        const parent = scene?.getParent();

        const { width: docsWidth, height: docsHeight, pageMarginLeft, pageMarginTop } = docsComponent;
        const horizontalMargin = isStartAlignedFit
            ? resolveDocFitPaddingX(this._docViewScaleService.getAvailableWidth(), fitOptions.paddingX) / viewScale
            : pageMarginLeft;

        if (parent == null || docsWidth === Number.POSITIVE_INFINITY || docsHeight === Number.POSITIVE_INFINITY) {
            return;
        }
        const { width: engineWidth, height: engineHeight } = parent;
        const centerPages = docsComponent.pageLayoutType === PageLayoutType.VERTICAL && !isStartAlignedFit &&
            this._context.unit.documentStyle.documentFlavor === DocumentFlavor.TRADITIONAL;
        const alignmentWidth = centerPages
            ? Math.min(docsWidth, Math.max(0, engineWidth / viewScale - horizontalMargin * 2))
            : undefined;
        const documentAlignmentChanged = docsComponent.pageAlignmentWidth !== alignmentWidth;
        const backgroundAlignmentChanged = docBackground.pageAlignmentWidth !== alignmentWidth;
        docsComponent.pageAlignmentWidth = alignmentWidth;
        docBackground.pageAlignmentWidth = alignmentWidth;
        let docsLeft = 0;
        let docsTop = pageMarginTop;

        let sceneWidth = 0;

        let sceneHeight = 0;

        let scrollToX = Number.POSITIVE_INFINITY;

        if (engineWidth > (docsWidth + horizontalMargin * 2) * viewScale) {
            docsLeft = isStartAlignedFit ? horizontalMargin : (engineWidth / 2 - (docsWidth * viewScale) / 2) / viewScale;
            sceneWidth = (engineWidth - horizontalMargin * 2) / viewScale;

            scrollToX = 0;
        } else {
            docsLeft = horizontalMargin;
            sceneWidth = docsWidth + horizontalMargin * 2;

            scrollToX = 0;
        }

        if (engineHeight > (docsHeight + pageMarginTop * 2) * viewScale) {
            sceneHeight = (engineHeight - pageMarginTop * 2) / viewScale;
        } else {
            sceneHeight = docsHeight + pageMarginTop * 2;
        }
        sceneHeight = this.resolveSceneHeight(sceneHeight);

        if (scene.width !== sceneWidth || scene.height !== sceneHeight) {
            scene.transformByState({ width: sceneWidth, height: sceneHeight });
        }

        // the engine width is 1, when engine has no container.
        // Use to fix flickering issues into the page.
        if (engineWidth <= 1) {
            docsLeft = DOC_OFFSCREEN_POSITION;
            docsTop = DOC_OFFSCREEN_POSITION;
        }

        if (docsComponent.left !== docsLeft || docsComponent.top !== docsTop) {
            docsComponent.translate(docsLeft, docsTop);
        } else if (documentAlignmentChanged) {
            docsComponent.makeDirty();
        }
        if (docBackground.left !== docsLeft || docBackground.top !== docsTop) {
            docBackground.translate(docsLeft, docsTop);
        } else if (backgroundAlignmentChanged) {
            docBackground.makeDirty();
        }

        const viewport = scene.getViewport(VIEWPORT_KEY.VIEW_MAIN);
        if (scrollToX !== Number.POSITIVE_INFINITY && viewport != null && viewport.viewportScrollX !== scrollToX) {
            viewport.scrollToViewportPos({
                viewportScrollX: scrollToX,
            });
        }

        return this;
    }
}
