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

import type {
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../basics/i-document-skeleton-cached';
import type { IBoundRectNoAngle, IViewportInfo } from '../../basics/vector2';
import type { UniverRenderingContext } from '../../context';
import type { DOCS_EXTENSION_TYPE } from './doc-extension';
import type { DocumentSkeleton } from './layout/doc-skeleton';
import { RENDER_CLASS_TYPE } from '../../basics/const';
import { PageLayoutType } from '../../basics/i-document-skeleton-cached';
import { transformBoundingCoord } from '../../basics/position';
import { Vector2 } from '../../basics/vector2';
import { RenderComponent } from '../component';

/** Paint-only physical clipping supplied by a host; never used to calculate document layout. */
export interface IDocumentRenderBounds extends IViewportInfo {
    glyphClipBound?: IBoundRectNoAngle;
}

export interface IPageMarginLayout {
    pageMarginLeft: number;
    pageMarginTop: number;
    pageLayoutType?: PageLayoutType;
}

export interface IDocumentsConfig extends IPageMarginLayout {
    /** Page fields inside an embedded document use its host's pagination. Runtime only. */
    pageFieldContext?: Pick<IDocumentSkeletonPage, 'pageNumber' | 'pageNumberFormat'> & { pageCount: number };
    hasEditor?: boolean;
    backgroundFillColor?: string;
    pageFillColor?: string;
    pageStrokeColor?: string;
    marginStrokeColor?: string;
    /** Called after an image used by a text fill finishes loading. */
    onTextFillImageLoaded?: () => void;
}

export abstract class DocComponent extends RenderComponent<
    IDocumentSkeletonGlyph | IDocumentSkeletonLine,
    DOCS_EXTENSION_TYPE,
    IBoundRectNoAngle[]
> {
    pageMarginLeft: number = 0;

    pageMarginTop: number = 0;

    pageAlignmentWidth?: number;

    pageLayoutType: PageLayoutType = PageLayoutType.VERTICAL;

    readonly onTextFillImageLoaded: () => void;

    constructor(
        oKey: string,
        private _skeleton?: DocumentSkeleton,
        config?: IDocumentsConfig
    ) {
        super(oKey);

        this.onTextFillImageLoaded = () => {
            // Picture text fills are unavailable during the first paint; loading must invalidate the document.
            this.makeDirty(true);
            config?.onTextFillImageLoaded?.();
        };
        this._setConfig(config);
    }

    getSkeleton() {
        return this._skeleton;
    }

    setSkeleton(skeleton: DocumentSkeleton) {
        this._skeleton = skeleton;
    }

    private _setConfig(config?: IDocumentsConfig) {
        if (config?.pageMarginLeft != null) {
            this.pageMarginLeft = config?.pageMarginLeft;
        } else {
            this.pageMarginLeft = 17;
        }

        if (config?.pageMarginTop != null) {
            this.pageMarginTop = config?.pageMarginTop;
        } else {
            this.pageMarginTop = 14;
        }

        if (config?.pageLayoutType != null) {
            this.pageLayoutType = config?.pageLayoutType;
        } else {
            this.pageLayoutType = PageLayoutType.VERTICAL;
        }
    }

    override render(mainCtx: UniverRenderingContext, bounds?: Partial<IDocumentRenderBounds>) {
        if (!this.visible) {
            this.makeDirty(false);
            return this;
        }

        if (!this._skeleton) {
            return;
        }

        const m = this.transform.getMatrix();

        mainCtx.save();

        mainCtx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        // Viewport bounds are in scene coordinates; page culling and painting use document coordinates.
        const toLocal = (rect: IBoundRectNoAngle): IBoundRectNoAngle => {
            const { minX, maxX, minY, maxY } = transformBoundingCoord(this, {
                tl: Vector2.create(rect.left, rect.top),
                tr: Vector2.create(rect.right, rect.top),
                bl: Vector2.create(rect.left, rect.bottom),
                br: Vector2.create(rect.right, rect.bottom),
                dx: rect.right - rect.left,
                dy: rect.bottom - rect.top,
            });
            return { left: minX, right: maxX, top: minY, bottom: maxY };
        };
        this._draw(mainCtx, bounds && {
            ...bounds,
            viewBound: bounds.viewBound && toLocal(bounds.viewBound),
            cacheBound: bounds.cacheBound && toLocal(bounds.cacheBound),
            diffBounds: bounds.diffBounds?.map(toLocal),
            diffCacheBounds: bounds.diffCacheBounds?.map(toLocal),
        });
        mainCtx.restore();
    }

    getParentScale() {
        if (!this.parent) {
            return { scaleX: 1, scaleY: 1 };
        }
        let { scaleX = 1, scaleY = 1 } = this.parent;

        if (this.parent.classType === RENDER_CLASS_TYPE.SCENE) {
            scaleX = this.parent.ancestorScaleX || 1;
            scaleY = this.parent.ancestorScaleY || 1;
        }

        return {
            scaleX,
            scaleY,
        };
    }

    isSkipByDiffBounds(page: IDocumentSkeletonPage, pageTop: number, pageLeft: number, bounds?: IViewportInfo) {
        if (bounds === null || bounds === undefined) {
            return false;
        }

        const { pageWidth, pageHeight, marginBottom, marginTop, marginLeft, marginRight } = page;

        const pageRight = pageLeft + pageWidth + marginLeft + marginRight;

        const pageBottom = pageTop + pageHeight + marginBottom + marginTop;

        const { left, top, right, bottom } = bounds.viewBound;

        if (pageRight < left || pageBottom < top) {
            return true;
        }

        if (pageLeft > right && pageWidth !== Number.POSITIVE_INFINITY) {
            return true;
        }

        if (pageTop > bottom && pageHeight !== Number.POSITIVE_INFINITY) {
            return true;
        }

        return false;
    }

    protected abstract _draw(ctx: UniverRenderingContext, bounds?: Partial<IDocumentRenderBounds>): void;
}
