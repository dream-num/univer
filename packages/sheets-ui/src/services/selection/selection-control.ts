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

import type { ICellWithCoord, IRangeWithCoord, Nullable, ThemeService } from '@univerjs/core';
import type { IObjectFullState, IRectProps, Scene, SpreadsheetSkeleton } from '@univerjs/engine-render';
import type { ISelectionStyle, ISelectionWidgetConfig, ISelectionWithCoord } from '@univerjs/sheets';
import { ColorKit, Disposable, RANGE_TYPE, Rectangle, toDisposable, Tools } from '@univerjs/core';
import { cancelRequestFrame, DashedRect, FIX_ONE_PIXEL_BLUR_OFFSET, Group, Rect, requestNewFrame, TRANSFORM_CHANGE_OBSERVABLE_TYPE } from '@univerjs/engine-render';
import {
    SELECTION_CONTROL_BORDER_BUFFER_COLOR,
    SELECTION_CONTROL_BORDER_BUFFER_WIDTH,
} from '@univerjs/sheets';
import { BehaviorSubject, Subject } from 'rxjs';
import type { ISelectionShapeExtensionOption } from './selection-shape-extension';
import { SHEET_COMPONENT_HEADER_SELECTION_LAYER_INDEX, SHEET_COMPONENT_SELECTION_LAYER_INDEX } from '../../common/keys';
import { genNormalSelectionStyle } from './const';
import { SelectionRenderModel } from './selection-render-model';
import { SelectionShapeExtension } from './selection-shape-extension';

export enum SELECTION_MANAGER_KEY {
    Selection = '__SpreadsheetSelectionShape__',
    top = '__SpreadsheetSelectionTopControl__',
    bottom = '__SpreadsheetSelectionBottomControl__',
    left = '__SpreadsheetSelectionShapeLeftControl__',
    right = '__SpreadsheetSelectionShapeRightControl__',
    backgroundTop = '__SpreadsheetSelectionBackgroundControlTop__',
    backgroundMiddleLeft = '__SpreadsheetSelectionBackgroundControlMiddleLeft__',
    backgroundMiddleRight = '__SpreadsheetSelectionBackgroundControlMiddleRight__',
    backgroundBottom = '__SpreadsheetSelectionBackgroundControlBottom__',
    fill = '__SpreadsheetSelectionFillControl__',

    expandTopLeft = '__SpreadsheetSelectionExpandControlTopLeft__',
    expandBottomRight = '__SpreadsheetSelectionExpandControlBottomRight__',

    lineMain = '__SpreadsheetDragLineMainControl__',
    lineContent = '__SpreadsheetDragLineContentControl__',
    line = '__SpreadsheetDragLineControl__',

    dash = '__SpreadsheetDragDashControl__',

    rowHeaderBackground = '__SpreadSheetSelectionRowHeaderBackground__',
    rowHeaderBorder = '__SpreadSheetSelectionRowHeaderBorder__',
    rowHeaderGroup = '__SpreadSheetSelectionRowHeaderGroup__',
    columnHeaderBackground = '__SpreadSheetSelectionColumnHeaderBackground__',
    columnHeaderBorder = '__SpreadSheetSelectionColumnHeaderBorder__',
    columnHeaderGroup = '__SpreadSheetSelectionColumnHeaderGroup__',

    topLeftWidget = '__SpreadSheetSelectionTopLeftWidget__',
    topCenterWidget = '__SpreadSheetSelectionTopCenterWidget__',
    topRightWidget = '__SpreadSheetSelectionTopRightWidget__',
    middleLeftWidget = '__SpreadSheetSelectionMiddleLeftWidget__',
    middleRightWidget = '__SpreadSheetSelectionMiddleRightWidget__',
    bottomLeftWidget = '__SpreadSheetSelectionBottomLeftWidget__',
    bottomCenterWidget = '__SpreadSheetSelectionBottomCenterWidget__',
    bottomRightWidget = '__SpreadSheetSelectionBottomRightWidget__',
}

const SELECTION_TITLE_HIGHLIGHT_ALPHA = 0.3;
const SELECTION_MOVE_DURATION = 120;

/**
 * The main selection canvas component, includes leftControl,rightControl,topControl,bottomControl,backgroundControlTop,backgroundControlMiddleLeft,backgroundControlMiddleRight,backgroundControlBottom,fillControl
 */
export class SelectionControl extends Disposable {
    private _moveAnimationFrame = -1;
    private _animatedRange: IRangeWithCoord | null = null;
    private _restoreMoveEvents: (() => void) | null = null;

    private _isHelperSelection: boolean = true;

    /**
     * For ref selections, there is no auto fill.
     */
    protected _enableAutoFill: boolean = true;
    /**
     * Only normal selections with primary cell has auto fill.
     * This works for multiple normal selections. Only last selection has primary cell and auto fill.
     */
    private _showAutoFill: boolean = false;

    /**
     * If rowHeader & col Header would be highlighted with selection.
     */
    protected _highlightHeader: boolean = true;

    protected _selectionRenderModel!: SelectionRenderModel;

    private _leftBorder!: Rect;
    private _rightBorder!: Rect;
    private _topBorder!: Rect;
    private _bottomBorder!: Rect;
    private _backgroundControlTop!: Rect;
    private _backgroundControlBottom!: Rect;
    private _backgroundControlMiddleLeft!: Rect;
    private _backgroundControlMiddleRight!: Rect;
    private _autoFillControl: Rect;
    private _selectionShapeGroup!: Group;
    private _rowHeaderBackground!: Rect;
    private _rowHeaderBorder!: Rect;
    private _rowHeaderGroup!: Group;
    private _columnHeaderBackground!: Rect;
    private _columnHeaderBorder!: Rect;
    private _columnHeaderGroup!: Group;
    private _dashedRect!: Rect;

    // for ref selection
    private _topLeftWidget!: Rect;
    private _topCenterWidget!: Rect;
    private _topRightWidget!: Rect;
    private _middleLeftWidget!: Rect;
    private _middleRightWidget!: Rect;
    private _bottomLeftWidget!: Rect;
    private _bottomCenterWidget!: Rect;
    private _bottomRightWidget!: Rect;

    // why three style prop? what's diff between _selectionStyle & _currentStyle?
    // protected _selectionStyle: Nullable<ISelectionStyle>;
    private _defaultStyle!: ISelectionStyle;
    private _currentStyle: ISelectionStyle;
    protected _rowHeaderWidth: number = 0;
    protected _columnHeaderHeight: number = 0;
    protected _rowHeaderOffsetX: number = 0;
    protected _columnHeaderOffsetY: number = 0;

    protected _widgetRects: Rect[] = [];
    protected _controlExtension: Nullable<SelectionShapeExtension>;

    private _dispose$ = new BehaviorSubject<SelectionControl>(this);
    readonly dispose$ = this._dispose$.asObservable();

    /**
     * eventSource: selectionShapeExtension selectionMoving$.next,
     * Observer: prompt.controller
     */
    readonly selectionMoving$ = new Subject<IRangeWithCoord>();
    readonly selectionMoveEnd$ = new Subject<IRangeWithCoord>();
    readonly selectionScaling$ = new Subject<IRangeWithCoord>();
    readonly selectionScaled$ = new Subject<Nullable<IRangeWithCoord>>();
    readonly selectionFilling$ = new Subject<Nullable<IRangeWithCoord>>();

    private readonly _selectionFilled$ = new Subject<Nullable<IRangeWithCoord>>();
    readonly selectionFilled$ = this._selectionFilled$.asObservable();

    constructor(
        protected _scene: Scene,
        protected _zIndex: number,
        protected readonly _themeService: ThemeService,
        options?: {
            highlightHeader?: boolean;
            enableAutoFill?: boolean;
            rowHeaderWidth: number;
            columnHeaderHeight: number;
            rowHeaderOffsetX?: number;
            columnHeaderOffsetY?: number;
            rangeType?: RANGE_TYPE;
        }
    ) {
        super();
        this._enableAutoFill = options?.enableAutoFill ?? true;
        this._highlightHeader = options?.highlightHeader ?? true;
        this._rowHeaderWidth = options?.rowHeaderWidth ?? 0;
        this._columnHeaderHeight = options?.columnHeaderHeight ?? 0;
        this._rowHeaderOffsetX = options?.rowHeaderOffsetX ?? 0;
        this._columnHeaderOffsetY = options?.columnHeaderOffsetY ?? 0;
        this._initializeSheetBody();
        this._initialHeader();
    }

    private _initializeSheetBody(): void {
        this._defaultStyle = genNormalSelectionStyle(this._themeService);
        this._currentStyle = genNormalSelectionStyle(this._themeService);

        this._selectionRenderModel = new SelectionRenderModel();
        const zIndex = this._zIndex;
        this._leftBorder = new Rect(SELECTION_MANAGER_KEY.left + zIndex, {
            zIndex,
        });

        this._rightBorder = new Rect(SELECTION_MANAGER_KEY.right + zIndex, {
            zIndex,
        });

        this._topBorder = new Rect(SELECTION_MANAGER_KEY.top + zIndex, {
            zIndex,
        });

        this._bottomBorder = new Rect(SELECTION_MANAGER_KEY.bottom + zIndex, {
            zIndex,
        });

        this._backgroundControlTop = new Rect(SELECTION_MANAGER_KEY.backgroundTop + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._backgroundControlBottom = new Rect(SELECTION_MANAGER_KEY.backgroundBottom + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._backgroundControlMiddleLeft = new Rect(SELECTION_MANAGER_KEY.backgroundMiddleLeft + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });
        this._backgroundControlMiddleRight = new Rect(SELECTION_MANAGER_KEY.backgroundMiddleRight + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        // size of fillControl is set in _updateControlStyleAndLayout(), because control size(visual size) stays same when zoom change.
        // The size of control is not a const value, so it was handled by _updateWidgets() & _updateControlStyleAndLayout()
        this._autoFillControl = new Rect(SELECTION_MANAGER_KEY.fill + zIndex, {
            zIndex: zIndex + 1,
        });
        this._autoFillControl.hide();

        // That weird, new Dashed rect should called when strokeDash. not every selectionControl need dashedRect.
        // strokeDash === null || strokeDash === undefined ---> _dashRect.hide()
        this._dashedRect = new DashedRect(SELECTION_MANAGER_KEY.dash + zIndex, {
            zIndex: zIndex + 2,
            evented: false,
            stroke: '#fff',
        });

        const shapes = [
            this._autoFillControl,
            this._leftBorder,
            this._rightBorder,
            this._topBorder,
            this._bottomBorder,
            this._backgroundControlTop,
            this._backgroundControlMiddleLeft,
            this._backgroundControlMiddleRight,
            this._backgroundControlBottom,
            this._dashedRect,
        ];

        this._widgetRects = this._initialWidget();
        this._selectionShapeGroup = new Group(SELECTION_MANAGER_KEY.Selection + zIndex, ...shapes, ...this._widgetRects);
        this._selectionShapeGroup.combineLargeTranslations = true;
        this._selectionShapeGroup.hide();
        this._selectionShapeGroup.evented = false;
        this._selectionShapeGroup.zIndex = zIndex;

        const scene = this.getScene();
        scene.addObject(this._selectionShapeGroup, SHEET_COMPONENT_SELECTION_LAYER_INDEX);

        this.disposeWithMe(
            toDisposable(
                scene.onTransformChange$.subscribeEvent((state) => {
                    if (state.type !== TRANSFORM_CHANGE_OBSERVABLE_TYPE.scale) {
                        return;
                    }

                    this._stopMoveAnimation();
                    this._updateLayoutOfSelectionControl(this._currentStyle);
                    this._updateControlCoord();
                })
            )
        );
    }

    private _initialHeader(): void {
        const zIndex = this._zIndex;
        this._rowHeaderBackground = new Rect(SELECTION_MANAGER_KEY.rowHeaderBackground + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._rowHeaderBorder = new Rect(SELECTION_MANAGER_KEY.rowHeaderBorder + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._rowHeaderGroup = new Group(
            SELECTION_MANAGER_KEY.rowHeaderGroup + zIndex,
            this._rowHeaderBackground,
            this._rowHeaderBorder
        );

        this._rowHeaderGroup.hide();
        this._rowHeaderGroup.combineLargeTranslations = true;
        this._rowHeaderGroup.evented = false;
        this._rowHeaderGroup.zIndex = zIndex;

        this._columnHeaderBackground = new Rect(SELECTION_MANAGER_KEY.columnHeaderBackground + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._columnHeaderBorder = new Rect(SELECTION_MANAGER_KEY.columnHeaderBorder + zIndex, {
            zIndex: zIndex - 1,
            evented: false,
        });

        this._columnHeaderGroup = new Group(
            SELECTION_MANAGER_KEY.columnHeaderGroup + zIndex,
            this._columnHeaderBackground,
            this._columnHeaderBorder
        );

        this._columnHeaderGroup.hide();
        this._columnHeaderGroup.combineLargeTranslations = true;
        this._columnHeaderGroup.evented = false;
        this._columnHeaderGroup.zIndex = zIndex;

        const scene = this.getScene();
        scene.addObjects([this._rowHeaderGroup, this._columnHeaderGroup], SHEET_COMPONENT_HEADER_SELECTION_LAYER_INDEX);
    }

    private _initialWidget(): Rect[] {
        const zIndex = this._zIndex;
        this._topLeftWidget = new Rect(SELECTION_MANAGER_KEY.topLeftWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._topCenterWidget = new Rect(SELECTION_MANAGER_KEY.topCenterWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._topRightWidget = new Rect(SELECTION_MANAGER_KEY.topRightWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._middleLeftWidget = new Rect(SELECTION_MANAGER_KEY.middleLeftWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._middleRightWidget = new Rect(SELECTION_MANAGER_KEY.middleRightWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._bottomLeftWidget = new Rect(SELECTION_MANAGER_KEY.bottomLeftWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._bottomCenterWidget = new Rect(SELECTION_MANAGER_KEY.bottomCenterWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        this._bottomRightWidget = new Rect(SELECTION_MANAGER_KEY.bottomRightWidget + zIndex, {
            zIndex: zIndex + 1,
        });

        return [
            this._topLeftWidget,
            this._topCenterWidget,
            this._topRightWidget,
            this._middleLeftWidget,
            this._middleRightWidget,
            this._bottomLeftWidget,
            this._bottomCenterWidget,
            this._bottomRightWidget,
        ];
    }

    get zIndex(): number {
        return this._zIndex;
    }

    get leftControl(): Rect {
        return this._leftBorder;
    }

    get rightControl(): Rect {
        return this._rightBorder;
    }

    get topControl(): Rect {
        return this._topBorder;
    }

    get bottomControl(): Rect {
        return this._bottomBorder;
    }

    get fillControl(): Rect {
        return this._autoFillControl;
    }

    get backgroundControlTop(): Rect {
        return this._backgroundControlTop;
    }

    get backgroundControlBottom(): Rect {
        return this._backgroundControlBottom;
    }

    get backgroundControlMiddleLeft(): Rect {
        return this._backgroundControlMiddleLeft;
    }

    get backgroundControlMiddleRight(): Rect {
        return this._backgroundControlMiddleRight;
    }

    get selectionShape(): Group {
        return this._selectionShapeGroup;
    }

    get columnHeaderGroup(): Group {
        return this._columnHeaderGroup;
    }

    get rowHeaderGroup(): Group {
        return this._rowHeaderGroup;
    }

    get selectionShapeGroup(): Group {
        return this._selectionShapeGroup;
    }

    // That's so bad! _selectionModel is protected! But I don't want to expose it to the outside world
    get model(): SelectionRenderModel {
        return this._selectionRenderModel;
    }

    get topLeftWidget(): Rect {
        return this._topLeftWidget;
    }

    get topCenterWidget(): Rect {
        return this._topCenterWidget;
    }

    get topRightWidget(): Rect {
        return this._topRightWidget;
    }

    get middleLeftWidget(): Rect {
        return this._middleLeftWidget;
    }

    get middleRightWidget(): Rect {
        return this._middleRightWidget;
    }

    get bottomLeftWidget(): Rect {
        return this._bottomLeftWidget;
    }

    get bottomCenterWidget(): Rect {
        return this._bottomCenterWidget;
    }

    get bottomRightWidget(): Rect {
        return this._bottomRightWidget;
    }

    get themeService(): ThemeService {
        return this._themeService;
    }

    get selectionModel(): SelectionRenderModel {
        return this._selectionRenderModel;
    }

    set selectionModel(model: SelectionRenderModel) {
        this._selectionRenderModel = model;
    }

    // get defaultStyle(): ISelectionStyle {
    //     return this._defaultStyle;
    // }

    // set defaultStyle(style: ISelectionStyle) {
    //     this._defaultStyle = style;
    // }

    get currentStyle(): ISelectionStyle {
        return this._currentStyle;
    }

    set currentStyle(style: ISelectionStyle) {
        this._currentStyle = style;
    }

    get dashedRect(): Rect {
        return this._dashedRect;
    }

    get isHelperSelection(): boolean {
        return this._isHelperSelection;
    }

    get rowHeaderWidth(): number {
        return this._rowHeaderWidth;
    }

    set rowHeaderWidth(width: number) {
        this._rowHeaderWidth = width;
    }

    get columnHeaderHeight(): number {
        return this._columnHeaderHeight;
    }

    set columnHeaderHeight(height: number) {
        this._columnHeaderHeight = height;
    }

    setControlExtension(options: ISelectionShapeExtensionOption) {
        this._controlExtension = new SelectionShapeExtension(this, options);
    }

    setControlExtensionDisable(disable: boolean) {
        if (this._controlExtension) {
            this._controlExtension.setDisabled(disable);
        }
    }

    setEvent(state: boolean): void {
        if (this._animatedRange) {
            this._stopMoveAnimation();
            this._updateLayoutOfSelectionControl();
            this._updateControlCoord();
        }
        this.leftControl.evented = state;
        this.rightControl.evented = state;
        this.topControl.evented = state;
        this.bottomControl.evented = state;
    }

    refreshSelectionFilled(val: IRangeWithCoord): void {
        this._selectionFilled$.next(val);
    }

    /**
     * Update Control Style And Position of SelectionControl
     * @param selectionStyle
     */
    protected _updateLayoutOfSelectionControl(selectionStyle?: Nullable<Partial<ISelectionStyle>>): void {
        if (selectionStyle) {
            this.currentStyle = Object.assign({}, this._defaultStyle, selectionStyle);
        }
        const currentStyle = this.currentStyle as Required<ISelectionStyle>;

        const {
            stroke,
            widgets,
            autofillStroke: AutofillStroke,
            strokeDash,
            isAnimationDash,
        } = currentStyle;
        let autofillSize = currentStyle.autofillSize;
        let strokeWidth = currentStyle.strokeWidth;
        let autofillStrokeWidth = currentStyle.autofillStrokeWidth;
        const scale = this._getScale();
        const leftAdjustWidth = (strokeWidth + SELECTION_CONTROL_BORDER_BUFFER_WIDTH) / 2 / scale;
        strokeWidth /= scale;
        autofillSize /= scale;
        autofillStrokeWidth /= scale < 1 ? 1 : scale;
        // const selectBorderOffsetFix = SELECTION_BORDER_OFFSET_FIX / scale;
        const borderBuffer = SELECTION_CONTROL_BORDER_BUFFER_WIDTH / scale;
        const fixOnePixelBlurOffset = FIX_ONE_PIXEL_BLUR_OFFSET / scale;

        // startX startY shares same coordinate with viewport.(include row & col header)
        const { startX, startY, endX, endY } = this._animatedRange ?? this._selectionRenderModel;
        this.leftControl.transformByState({
            height: endY - startY,
            left: -leftAdjustWidth + fixOnePixelBlurOffset,
            width: strokeWidth,
            strokeWidth: borderBuffer,
            top: -borderBuffer / 2 + fixOnePixelBlurOffset,
        });

        this.leftControl.setProps({
            fill: stroke,
            stroke: SELECTION_CONTROL_BORDER_BUFFER_COLOR,
        });

        this.rightControl.transformByState({
            height: endY - startY,
            left: endX - startX - leftAdjustWidth + fixOnePixelBlurOffset,
            width: strokeWidth,
            strokeWidth: borderBuffer,
            top: -borderBuffer / 2 + fixOnePixelBlurOffset,
        });

        this.rightControl.setProps({
            fill: stroke,
            stroke: SELECTION_CONTROL_BORDER_BUFFER_COLOR,
        });

        this.topControl.transformByState({
            width: endX - startX + strokeWidth,
            top: -leftAdjustWidth + fixOnePixelBlurOffset,
            left: -leftAdjustWidth + fixOnePixelBlurOffset,
            height: strokeWidth,
            strokeWidth: borderBuffer,
        });

        this.topControl.setProps({
            fill: stroke,
            stroke: SELECTION_CONTROL_BORDER_BUFFER_COLOR,
        });

        this.bottomControl.transformByState({
            width: endX - startX + strokeWidth,
            top: endY - startY - leftAdjustWidth + fixOnePixelBlurOffset,
            height: strokeWidth,
            left: -leftAdjustWidth + fixOnePixelBlurOffset,
            strokeWidth: borderBuffer,
        });

        this.bottomControl.setProps({
            fill: stroke,
            stroke: SELECTION_CONTROL_BORDER_BUFFER_COLOR,
        });

        if (strokeDash === null || strokeDash === undefined) {
            this.dashedRect.hide();
            this._stopAntLineAnimation();
        } else {
            const dashRectBorderWidth = currentStyle.strokeWidth * 2 / scale;
            this.dashedRect.transformByState({
                height: endY - startY,
                width: endX - startX,
                strokeWidth: dashRectBorderWidth,
                left: -dashRectBorderWidth / 2 + fixOnePixelBlurOffset,
                top: -dashRectBorderWidth / 2 + fixOnePixelBlurOffset,
            });

            this.dashedRect.setProps({
                strokeDashArray: [0, strokeDash / scale],
            });

            this._stopAntLineAnimation();

            if (isAnimationDash !== false) {
                this._startAntLineAnimation();
            }

            this.dashedRect.show();
        }
        this._showAutoFill = this._showAutoFill && this._enableAutoFill;
        if (this._showAutoFill && !this._hasWidgets(widgets)) {
            const fillProps: IRectProps = {
                fill: stroke,
                stroke: AutofillStroke,
                strokeScaleEnabled: false,
            };
            const sizeState: IObjectFullState = {
                width: autofillSize - autofillStrokeWidth,
                height: autofillSize - autofillStrokeWidth,
                left: endX - startX - autofillSize / 2 + autofillStrokeWidth / 2 - fixOnePixelBlurOffset,
                top: endY - startY - autofillSize / 2 + autofillStrokeWidth / 2 - fixOnePixelBlurOffset,
                strokeWidth: autofillStrokeWidth,
            };
            this._autoFillControl.setProps(fillProps);
            this._autoFillControl.transformByState(sizeState);
            this._autoFillControl.show();
        } else {
            this._autoFillControl.hide();
        }

        this._updateBackgroundControl(currentStyle);
        if (!this._animatedRange) {
            this._updateHeaderBackground(currentStyle);
        }
        this._updateWidgets(currentStyle);
    }

    /**
     * update selection control coordination by curr selection model
     */
    protected _updateControlCoord(): void {
        const { startX, startY } = this._animatedRange ?? this._selectionRenderModel;
        this.selectionShapeGroup.show();
        this.selectionShapeGroup.translate(startX, startY);
        this.selectionShapeGroup.makeDirtyNoDebounce(true);
    }

    updateStyle(style: Partial<ISelectionStyle>): void {
        this._stopMoveAnimation();
        this._updateLayoutOfSelectionControl(style);
        this._updateControlCoord();
    }

    /**
     * Update range and primary range.
     *
     * highlight cell would update if primaryWithCoord has value.
     * highlight cell would be cleared if primaryWithCoord is null.
     * highlight would keep prev value if primaryWithCoord is undefined.
     * @param rangeWithCoord
     * @param primaryWithCoord
     */
    updateRange(rangeWithCoord: IRangeWithCoord, primaryWithCoord: Nullable<ICellWithCoord>): void {
        this._stopMoveAnimation();
        this._selectionRenderModel.setValue(rangeWithCoord, primaryWithCoord);
        this._showAutoFill = primaryWithCoord !== null;
        this._updateLayoutOfSelectionControl();
        this._updateControlCoord();
    }

    /**
     * Update range and primary range and style.
     * @param selectionWthCoord
     */
    updateRangeBySelectionWithCoord(selectionWthCoord: ISelectionWithCoord, sk?: SpreadsheetSkeleton, animate = false) {
        const previousRange = this._animatedRange ?? this.getRange();
        const targetRange = selectionWthCoord.rangeWithCoord;
        const rangeChanged = !Rectangle.equals(this.model, targetRange) ||
            this.model.startX !== targetRange.startX || this.model.startY !== targetRange.startY ||
            this.model.endX !== targetRange.endX || this.model.endY !== targetRange.endY;
        if (animate || rangeChanged || selectionWthCoord.primaryWithCoord === null) {
            this._stopMoveAnimation();
        }
        if (sk) {
            // do not get header size from workbook, that is default value.
            // if row is over one million, row header width would be bigger than default value.
            this._rowHeaderWidth = sk.rowHeaderWidth;
            this._columnHeaderHeight = sk.columnHeaderHeight;
            this._rowHeaderOffsetX = Math.max(0, sk.rowHeaderWidthAndMarginLeft - sk.rowHeaderWidth);
            this._columnHeaderOffsetY = Math.max(0, sk.columnHeaderHeightAndMarginTop - sk.columnHeaderHeight);
        }
        this._selectionRenderModel.setValue(selectionWthCoord.rangeWithCoord, selectionWthCoord.primaryWithCoord);
        // if primaryWithCoord is undefined, that means keeps the previous value.
        this._showAutoFill = selectionWthCoord.primaryWithCoord !== null;
        this._updateLayoutOfSelectionControl(selectionWthCoord.style);
        this._updateControlCoord();

        if (animate && rangeChanged && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            this._animateMove(previousRange);
        }
    }

    private _animateMove(from: IRangeWithCoord): void {
        const target = this.getRange();
        const startedAt = Tools.now();
        // A moving border must not intercept the next click as a range move or autofill gesture.
        const eventedShapes = this.selectionShapeGroup.getObjects().filter((shape) => shape.evented);
        eventedShapes.forEach((shape) => {
            shape.evented = false;
        });
        this._restoreMoveEvents = () => eventedShapes.forEach((shape) => {
            shape.evented = true;
        });
        this._animatedRange = from;
        this._updateLayoutOfSelectionControl();
        this._updateControlCoord();

        const frame = () => {
            const progress = Math.min(1, (Tools.now() - startedAt) / SELECTION_MOVE_DURATION);
            const eased = 1 - (1 - progress) ** 3;
            if (progress === 1) {
                this._stopMoveAnimation();
            }
            // Only interpolate the selection geometry; the model and worksheet caches stay at the destination.
            this._animatedRange = progress < 1
                ? {
                    ...target,
                    startX: from.startX + (target.startX - from.startX) * eased,
                    startY: from.startY + (target.startY - from.startY) * eased,
                    endX: from.endX + (target.endX - from.endX) * eased,
                    endY: from.endY + (target.endY - from.endY) * eased,
                }
                : null;
            this._updateLayoutOfSelectionControl();
            this._updateControlCoord();
            this._moveAnimationFrame = progress < 1 ? requestNewFrame(frame) : -1;
        };
        this._moveAnimationFrame = requestNewFrame(frame);
    }

    private _stopMoveAnimation(): void {
        if (this._moveAnimationFrame !== -1) {
            cancelRequestFrame(this._moveAnimationFrame);
            this._moveAnimationFrame = -1;
        }
        this._animatedRange = null;
        this._restoreMoveEvents?.();
        this._restoreMoveEvents = null;
    }

    /**
     * Update primary range.
     * highlight cell would update if primary cell has value.
     * highlight cell would be cleared if primary cell is null.
     * highlight would keep prev value if primary cell is undefined.
     *
     * @param primaryCell model.current (aka: highlight)
     */
    // @TODO lumixraku there are 3 concepts for same thing, primary and current and highlight
    // highlight is best. primary sometimes means the actual cell(actual means ignore merge)
    updateCurrCell(primaryCell: Nullable<ICellWithCoord>): void {
        // in multiple selection shape, only shape with highlight has auto fill.
        this._showAutoFill = primaryCell !== null;
        this._selectionRenderModel.setCurrentCell(primaryCell);
    }

    clearHighlight(): void {
        this._stopMoveAnimation();
        // in multiple selection shape, only shape with highlight has auto fill.
        this._showAutoFill = false;
        this._selectionRenderModel.clearCurrentCell();
        this._updateLayoutOfSelectionControl(this._currentStyle);
        this._updateControlCoord();
    }

    getScene(): Scene {
        return this._scene;
    }

    override dispose(): void {
        this._stopMoveAnimation();
        this._stopAntLineAnimation();
        this._selectionShapeGroup.dispose();
        this._rowHeaderGroup.dispose();
        this._columnHeaderGroup.dispose();
        this._controlExtension?.dispose();

        super.dispose();

        this._dispose$.next(this);
        this._dispose$.complete();
    }

    /**
     * Get the cell information of the current selection, considering the case of merging cells
     */
    getCurrentCellInfo(): Nullable<IRangeWithCoord> {
        const currentCell = this.model.currentCell;

        if (currentCell) {
            let currentRangeData: IRangeWithCoord;

            if (currentCell.isMerged) {
                const mergeInfo = currentCell.mergeInfo;

                currentRangeData = {
                    startRow: mergeInfo.startRow,
                    endRow: mergeInfo.endRow,
                    startColumn: mergeInfo.startColumn,
                    endColumn: mergeInfo.endColumn,
                    startX: mergeInfo.startX,
                    endX: mergeInfo.endX,
                    startY: mergeInfo.startY,
                    endY: mergeInfo.endY,
                };
            } else {
                const { actualRow, actualColumn, startX, endX, startY, endY } = currentCell;
                currentRangeData = {
                    startRow: actualRow,
                    endRow: actualRow,
                    startColumn: actualColumn,
                    endColumn: actualColumn,
                    startX,
                    endX,
                    startY,
                    endY,
                };
            }

            return currentRangeData;
        }
    }

    getValue(): ISelectionWithCoord {
        return {
            ...this._selectionRenderModel.getValue(),
            style: this._currentStyle,
        };
    }

    getRange(): IRangeWithCoord {
        return this._selectionRenderModel.getValue().rangeWithCoord;
    }

    enableHelperSelection(): void {
        this._isHelperSelection = true;
    }

    disableHelperSelection(): void {
        this._isHelperSelection = false;
    }

    private _updateHeaderBackground(style: ISelectionStyle): void {
        const { startX, startY, endX, endY, rangeType } = this._selectionRenderModel;
        const defaultStyle = this._currentStyle;
        const scale = this._getScale();

        const {
            stroke,
            rowHeaderFill = defaultStyle.rowHeaderFill!,
            rowHeaderStroke = defaultStyle.rowHeaderStroke!,
            columnHeaderFill = defaultStyle.columnHeaderFill!,
            columnHeaderStroke = defaultStyle.columnHeaderStroke!,
        } = style;

        let {
            rowHeaderStrokeWidth = defaultStyle.rowHeaderStrokeWidth!,

            columnHeaderStrokeWidth = defaultStyle.columnHeaderStrokeWidth!,
        } = style;

        rowHeaderStrokeWidth /= scale;
        columnHeaderStrokeWidth /= scale;
        const rowHeaderWidth = this._rowHeaderWidth;
        const columnHeaderHeight = this._columnHeaderHeight;
        const rowHeaderOffsetX = this._rowHeaderOffsetX;
        const columnHeaderOffsetY = this._columnHeaderOffsetY;

        if (this._highlightHeader && columnHeaderHeight > 0) {
            let highlightTitleColor = columnHeaderFill;
            if (rangeType === RANGE_TYPE.COLUMN) {
                highlightTitleColor = new ColorKit(stroke).setAlpha(SELECTION_TITLE_HIGHLIGHT_ALPHA).toString();
            }
            this._columnHeaderBackground.setProps({
                fill: highlightTitleColor,
            });
            this._columnHeaderBackground.resize(endX - startX, columnHeaderHeight);

            this._columnHeaderBorder.setProps({
                fill: columnHeaderStroke,
            });
            this._columnHeaderBorder.transformByState({
                width: endX - startX,
                height: columnHeaderStrokeWidth,
                top: columnHeaderHeight - columnHeaderStrokeWidth + 1 / scale, // + 1 / scale: Avoid appearing thicker due to the adjacency of the first row cells.
            });

            this._columnHeaderGroup.show();
            this._columnHeaderGroup.translate(startX, columnHeaderOffsetY);
        } else {
            this._columnHeaderGroup.hide();
        }

        this._columnHeaderGroup.makeDirty(true);

        if (this._highlightHeader && rowHeaderWidth > 0) {
            let highlightTitleColor = rowHeaderFill;
            if (rangeType === RANGE_TYPE.ROW) {
                highlightTitleColor = new ColorKit(stroke).setAlpha(SELECTION_TITLE_HIGHLIGHT_ALPHA).toString();
            }
            this._rowHeaderBackground.setProps({
                fill: highlightTitleColor,
            });
            this._rowHeaderBackground.resize(rowHeaderWidth, endY - startY);

            this._rowHeaderBorder.setProps({
                fill: rowHeaderStroke,
            });
            this._rowHeaderBorder.transformByState({
                width: rowHeaderStrokeWidth,
                height: endY - startY,
                left: rowHeaderWidth - rowHeaderStrokeWidth + 1 / scale,
            });

            this._rowHeaderGroup.show();
            this._rowHeaderGroup.translate(rowHeaderOffsetX, startY);
        } else {
            this._rowHeaderGroup.hide();
        }

        this._rowHeaderGroup.makeDirty(true);
    }

    private _updateBackgroundControl(style: ISelectionStyle): void {
        const { startX, startY, endX, endY } = this._animatedRange ?? this._selectionRenderModel;

        const scale = this._getScale();
        const { fill = style.fill! } = style;
        let { strokeWidth } = style;
        strokeWidth /= scale;
        const highlightSelection = this._animatedRange ?? this._selectionRenderModel.highlightToSelection();

        if (!highlightSelection) {
            this._backgroundControlTop.resize(endX - startX, endY - startY);
            this._backgroundControlTop.setProps({ fill });
            this._backgroundControlBottom.resize(0, 0);
            this._backgroundControlMiddleLeft.resize(0, 0);
            this._backgroundControlMiddleRight.resize(0, 0);
            return;
        }

        const { startX: h_startX, startY: h_startY, endX: h_endX, endY: h_endY } = highlightSelection;
        const strokeOffset = strokeWidth / 2;

        const topConfig = {
            left: -strokeOffset,
            top: -strokeOffset,
            width: endX - startX + strokeOffset * 2,
            height: h_startY - startY + strokeOffset,
        };
        if (topConfig.height < 0) {
            topConfig.width = 0;
            topConfig.height = 0;
        }
        this._backgroundControlTop.transformByState(topConfig);

        const middleLeftConfig = {
            left: -strokeOffset,
            top: h_startY - startY,
            width: h_startX - startX + strokeOffset,
            height: h_endY - h_startY,
        };
        if (middleLeftConfig.width < 0) {
            middleLeftConfig.width = 0;
            middleLeftConfig.height = 0;
        }
        this._backgroundControlMiddleLeft.transformByState(middleLeftConfig);

        const middleRightConfig = {
            left: h_endX - startX - strokeOffset,
            top: h_startY - startY,
            width: endX - h_endX + strokeOffset * 2,
            height: h_endY - h_startY,
        };
        if (middleRightConfig.width < 0) {
            middleRightConfig.width = 0;
            middleRightConfig.height = 0;
        }
        this._backgroundControlMiddleRight.transformByState(middleRightConfig);

        const middleBottomConfig = {
            left: -strokeOffset,
            top: h_endY - startY,
            width: endX - startX + strokeOffset * 2,
            height: endY - h_endY + strokeOffset,
        };
        if (middleBottomConfig.height < 0) {
            middleBottomConfig.width = 0;
            middleBottomConfig.height = 0;
        }
        this._backgroundControlBottom.transformByState(middleBottomConfig);

        this._backgroundControlTop.setProps({ fill });
        this._backgroundControlMiddleLeft.setProps({ fill });
        this._backgroundControlMiddleRight.setProps({ fill });
        this._backgroundControlBottom.setProps({ fill });
    }

    private _updateWidgets(style: Required<ISelectionStyle>): void {
        const { startX, startY, endX, endY } = this._animatedRange ?? this._selectionRenderModel;

        const { stroke = style.stroke!, widgets = style.widgets!, widgetStroke = style.widgetStroke! } = style;
        const scale = this._getScale();
        let { widgetSize, widgetStrokeWidth } = style;

        widgetSize /= scale;
        widgetStrokeWidth /= scale;

        const position = { left: -widgetSize / 2 + widgetStrokeWidth / 2, center: (endX - startX) / 2 - widgetSize / 2 + widgetStrokeWidth / 2, right: endX - startX - widgetSize / 2 + widgetStrokeWidth / 2, top: -widgetSize / 2, middle: (endY - startY) / 2 - widgetSize / 2, bottom: endY - startY - widgetSize / 2 + widgetStrokeWidth / 2 };
        const size = widgetSize - widgetStrokeWidth;

        this._widgetRects.forEach((widget) => {
            widget.setProps({ fill: stroke, stroke: widgetStroke });
        });

        if (widgets.tl === true) {
            this._topLeftWidget.transformByState({ height: size, width: size, left: position.left, top: position.top, strokeWidth: widgetStrokeWidth });
            this._topLeftWidget.show();
        } else {
            this._topLeftWidget.hide();
        }

        if (widgets.tc === true) {
            this._topCenterWidget.transformByState({ height: size, width: size, left: position.center, top: position.top, strokeWidth: widgetStrokeWidth });
            this._topCenterWidget.show();
        } else {
            this._topCenterWidget.hide();
        }

        if (widgets.tr === true) {
            this._topRightWidget.transformByState({ height: size, width: size, left: position.right, top: position.top, strokeWidth: widgetStrokeWidth });
            this._topRightWidget.show();
        } else {
            this._topRightWidget.hide();
        }

        if (widgets.ml === true) {
            this._middleLeftWidget.transformByState({ height: size, width: size, left: position.left, top: position.middle, strokeWidth: widgetStrokeWidth });
            this._middleLeftWidget.show();
        } else {
            this._middleLeftWidget.hide();
        }

        if (widgets.mr === true) {
            this._middleRightWidget.transformByState({ height: size, width: size, left: position.right, top: position.middle, strokeWidth: widgetStrokeWidth });
            this._middleRightWidget.show();
        } else {
            this._middleRightWidget.hide();
        }

        if (widgets.bl === true) {
            this._bottomLeftWidget.transformByState({ height: size, width: size, left: position.left, top: position.bottom, strokeWidth: widgetStrokeWidth });
            this._bottomLeftWidget.show();
        } else {
            this._bottomLeftWidget.hide();
        }

        if (widgets.bc === true) {
            this._bottomCenterWidget.transformByState({ height: size, width: size, left: position.center, top: position.bottom, strokeWidth: widgetStrokeWidth });
            this._bottomCenterWidget.show();
        } else {
            this._bottomCenterWidget.hide();
        }

        if (widgets.br === true) {
            this._bottomRightWidget.transformByState({ height: size, width: size, left: position.right, top: position.bottom, strokeWidth: widgetStrokeWidth });
            this._bottomRightWidget.show();
        } else {
            this._bottomRightWidget.hide();
        }
    }

    protected _hasWidgets(widgets: ISelectionWidgetConfig): boolean {
        if (widgets == null) {
            return false;
        }

        const keys = Object.keys(widgets);

        if (keys.length === 0) {
            return false;
        }

        for (const key of keys) {
            if (widgets[key as keyof ISelectionWidgetConfig] === true) {
                return true;
            }
        }

        return false;
    }

    private _getScale(): number {
        const { scaleX, scaleY } = this._scene.getAncestorScale();
        return Math.max(scaleX, scaleY);
    }

    private _antLineOffset = 0;
    private _antRequestNewFrame: number = -1;

    private _stopAntLineAnimation(): void {
        this._antLineOffset = 0;
        cancelRequestFrame(this._antRequestNewFrame);
    }

    private _startAntLineAnimation(): void {
        const scale = this._getScale();
        this._antLineOffset += 0.6 / scale;
        if (this._antLineOffset > 160 / scale) {
            this._antLineOffset = 0;
        }
        this.dashedRect.setProps({
            strokeDashOffset: -this._antLineOffset,
        });
        this._antRequestNewFrame = requestNewFrame(() => {
            this._startAntLineAnimation();
        });
    }
}
