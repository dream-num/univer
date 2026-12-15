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

import type { IWorkbookData } from '@univerjs/core';
import type { IDrawingJsonUndo1 } from '@univerjs/drawing';
import type { Group, IRender, Scene } from '@univerjs/engine-render';
import type { ISheetFloatDom } from '@univerjs/sheets-drawing';
import type { IFloatDom, IFloatDomLayout } from '@univerjs/ui';
import {
    BooleanNumber,
    Disposable,
    DrawingTypeEnum,
    EventSubject,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    LocaleType,
    RedoCommand,
    SheetTypes,
    UndoCommand,
    UniverInstanceType,
} from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch } from '@univerjs/drawing';
import {
    DeviceType,
    IRenderManagerService,
    PointerInput,
    Rect,
    SHEET_VIEWPORT_KEY,
    SpreadsheetSkeleton,
    Vector2,
} from '@univerjs/engine-render';
import {
    applySheetDrawingPlacement,
    DrawingApplyType,
    InsertSheetDrawingCommand,
    ISheetDrawingService,
    RemoveSheetDrawingCommand,
    SetDrawingApplyMutation,
    SetSheetDrawingCommand,
    SheetDrawingAnchorType,
} from '@univerjs/sheets-drawing';
import { ISheetSelectionRenderService, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { CanvasFloatDomService } from '@univerjs/ui';
import { resolveFloatDomLayout } from '@univerjs/ui/views/components/dom/float-dom-layout.ts';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type {
    ICanvasFloatDomInfo,
    ISheetFloatDomRenderObjectFactoryContext,
} from '../canvas-float-dom-manager.service';
import { createAbsoluteChart, createChartDrawingTestBed } from '../../__tests__/chart-drawing-test-bed';
import { createSheetsDrawingUiTestBed } from '../../__tests__/create-sheets-drawing-ui-test-bed';
import {
    applyFloatDomTransformerConfig,
    applySheetChartTransformerConfig,
    calcSheetFloatDomPosition,
    createFloatDomHostClickIntent,
    createFloatDomMoveDragState,
    EMBED_FLOAT_DRAG_HANDLE_POINTER_DOWN_EVENT,
    isCanvasFloatDomDrawingType,
    resolveFloatDomMoveDragTransform,
    SheetCanvasFloatDomManagerService,
    shouldActivateStage2FromHostClickIntent,
    shouldActivateStage2FromHostPointer,
    shouldAutoMountFloatDomRuntime,
    shouldForwardSheetHostedEmbedFloatDomEvent,
    shouldPassThroughFloatDomActivationEvent,
    shouldPassThroughFloatDomRuntimeEvents,
    shouldPreserveFloatDomOnFocusChange,
    shouldStartFloatDomMoveFromHandle,
    shouldUpdateFloatDomLayerOnRuntimeStageChange,
    shouldUseFloatDomPreviewObject,
    syncFloatDomHostSelectionOnStageEnter,
    transformBound2DOMBound,
} from '../canvas-float-dom-manager.service';

const BASE_WORKBOOK_DATA: IWorkbookData = {
    id: 'test',
    appVersion: '3.0.0-alpha',
    locale: LocaleType.EN_US,
    name: '',
    sheetOrder: ['sheet1'],
    styles: {},
    sheets: {
        sheet1: {
            id: 'sheet1',
            name: 'Sheet1',
            rowCount: 20,
            columnCount: 20,
            defaultColumnWidth: 72,
            defaultRowHeight: 24,
            rowHeader: { width: 46 },
            columnHeader: { height: 28 },
            cellData: {},
            hidden: BooleanNumber.FALSE,
        },
    },
};

const TWO_SHEET_WORKBOOK_DATA: IWorkbookData = {
    ...BASE_WORKBOOK_DATA,
    sheetOrder: ['sheet1', 'sheet2'],
    sheets: {
        ...BASE_WORKBOOK_DATA.sheets,
        sheet2: {
            id: 'sheet2',
            name: 'Sheet2',
            rowCount: 20,
            columnCount: 20,
            defaultColumnWidth: 72,
            defaultRowHeight: 24,
            rowHeader: { width: 46 },
            columnHeader: { height: 28 },
            cellData: {},
            hidden: BooleanNumber.FALSE,
        },
    },
};

function createWorkbookDataWithFreeze(): IWorkbookData {
    return {
        ...BASE_WORKBOOK_DATA,
        sheets: {
            sheet1: {
                ...BASE_WORKBOOK_DATA.sheets.sheet1,
                freeze: {
                    startRow: 1,
                    startColumn: 1,
                    xSplit: 1,
                    ySplit: 1,
                },
            },
        },
    };
}

function setup(workbookData: IWorkbookData = BASE_WORKBOOK_DATA) {
    const testBed = createSheetsDrawingUiTestBed(workbookData, [
        [IRenderManagerService, { useClass: TestRenderManagerService }],
        [CanvasFloatDomService],
        [SheetCanvasFloatDomManagerService],
    ]);
    const injector = testBed.injector;
    const worksheet = testBed.workbook.getActiveSheet();
    const skeleton = injector.createInstance(
        SpreadsheetSkeleton,
        worksheet,
        testBed.workbook.getStyles()
    ).calculate() as SpreadsheetSkeleton;
    const scene = createScene({
        left: 0,
        top: 0,
        right: 360,
        bottom: 220,
        viewportScrollX: 30,
        viewportScrollY: 18,
    });
    const renderManager = testBed.get(IRenderManagerService) as unknown as TestRenderManagerService;
    renderManager.configure(createRender(skeleton, scene));

    return {
        ...testBed,
        manager: testBed.get(SheetCanvasFloatDomManagerService),
        worksheet,
        skeleton,
        scene,
    };
}

class TestRenderManagerService extends Disposable implements Partial<IRenderManagerService> {
    private _render: IRender | null = null;
    readonly created$ = new Subject<IRender>();
    readonly disposed$ = new Subject<string>();

    configure(render: IRender): void {
        this._render = render;
    }

    getRenderUnitById(): IRender | null {
        return this._render;
    }

    has(): boolean {
        return this._render != null;
    }

    getRenderAll(): Map<string, IRender> {
        const renderMap = new Map<string, IRender>();
        if (this._render) {
            renderMap.set(this._render.unitId, this._render);
        }
        return renderMap;
    }
}

class TestSheetSkeletonManager {
    readonly currentSkeleton$: BehaviorSubject<{ sheetId: string } | null>;

    constructor(private readonly _skeleton: SpreadsheetSkeleton) {
        this.currentSkeleton$ = new BehaviorSubject<{ sheetId: string } | null>({ sheetId: 'sheet1' });
    }

    getSkeletonParam() {
        return {
            sheetId: 'sheet1',
            skeleton: this._skeleton,
        };
    }
}

class TestSheetSelectionRenderService {
    getCellWithCoordByOffset(x: number, y: number) {
        const column = Math.max(0, Math.floor(x / 72));
        const row = Math.max(0, Math.floor(y / 24));
        return {
            actualColumn: column,
            actualRow: row,
            startColumn: column,
            endColumn: column,
            startRow: row,
            endRow: row,
            startX: column * 72,
            endX: (column + 1) * 72,
            startY: row * 24,
            endY: (row + 1) * 24,
            isMerged: false,
            isMergedMainCell: false,
        };
    }
}

class TestRenderScene {
    private readonly _objects = new Map<string, Rect>();
    readonly canvasEvents: string[] = [];
    readonly onScrollAfter$ = new EventSubject();
    private readonly _transformer = {
        clearControlByIds: vi.fn(),
        clearSelectedObjects: vi.fn(),
    };

    constructor(private readonly _viewport: {
        left: number;
        top: number;
        right: number;
        bottom: number;
        viewportScrollX: number;
        viewportScrollY: number;
        onScrollAfter$?: EventSubject<unknown>;
    }) {
        this._viewport.onScrollAfter$ = this.onScrollAfter$;
    }

    getAncestorScale() {
        return { scaleX: 1, scaleY: 1 };
    }

    getViewport(key: string) {
        return key === SHEET_VIEWPORT_KEY.VIEW_MAIN ? this._viewport : null;
    }

    getMainViewport() {
        return this._viewport;
    }

    getTransformerByCreate() {
        return this._transformer;
    }

    getTransformer() {
        return this._transformer;
    }

    addObject(object: Rect): this {
        object.parent = this as never;
        this._objects.set(object.oKey, object);
        return this;
    }

    removeObject(object: Rect | string) {
        this._objects.delete(typeof object === 'string' ? object : object.oKey);
    }

    getObject(key: string) {
        const object = this._objects.get(key);
        return object && !object.isInGroup ? object : undefined;
    }

    getObjectIncludeInGroup(key: string) {
        for (const item of this._objects.values()) {
            const child = findChildObject(item, key);
            if (child) {
                return child;
            }
        }

        return this._objects.get(key);
    }

    attachTransformerTo() { }

    detachTransformerFrom() { }

    scrollTo(viewportScrollX: number, viewportScrollY: number): void {
        this._viewport.viewportScrollX = viewportScrollX;
        this._viewport.viewportScrollY = viewportScrollY;
        this.onScrollAfter$.emitEvent({} as never);
    }
}

function findChildObject(object: unknown, key: string): Rect | undefined {
    const getObjects = (object as { getObjects?: () => Rect[] } | undefined)?.getObjects;
    if (!getObjects) {
        return;
    }

    for (const child of getObjects.call(object)) {
        if (child.oKey === key) {
            return child;
        }
        const nested = findChildObject(child, key);
        if (nested) {
            return nested;
        }
    }
}

function createRender(skeleton: SpreadsheetSkeleton, scene: Scene): IRender {
    const sheetSkeletonManager = new TestSheetSkeletonManager(skeleton);
    const sheetSelectionRenderService = new TestSheetSelectionRenderService();
    const canvasElement = document.createElement('canvas');
    const testScene = scene as unknown as TestRenderScene;
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) {
        canvasElement.addEventListener(type, (event) => testScene.canvasEvents.push(event.type));
    }
    const activated$ = new BehaviorSubject(true);

    return {
        unitId: 'test',
        type: UniverInstanceType.UNIVER_SHEET,
        engine: {
            clientRect$: new BehaviorSubject({ width: 360, height: 220 }),
            getCanvasElement: () => canvasElement,
        } as unknown as IRender['engine'],
        scene,
        mainComponent: null,
        components: new Map(),
        isMainScene: true,
        render: { scene },
        activated$,
        with: (dependency: unknown) => {
            if (dependency === SheetSkeletonManagerService) {
                return sheetSkeletonManager;
            }
            if (dependency === ISheetSelectionRenderService) {
                return sheetSelectionRenderService;
            }
            return null;
        },
        deactivate: () => activated$.next(false),
        activate: () => activated$.next(true),
        isDisposed: () => false,
    } as unknown as IRender;
}

function createScene(viewport: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    viewportScrollX: number;
    viewportScrollY: number;
}): Scene {
    return new TestRenderScene(viewport) as unknown as Scene;
}

function expectLayout(layout: IFloatDomLayout, expected: IFloatDomLayout): void {
    expect(layout).toEqual(expected);
}

describe('SheetCanvasFloatDomManagerService', () => {
    const disposables: Array<ReturnType<typeof setup>> = [];

    it('treats embed block drawings as canvas float dom drawings', () => {
        expect(isCanvasFloatDomDrawingType(DrawingTypeEnum.DRAWING_BLOCK)).toBe(true);
        expect(isCanvasFloatDomDrawingType(DrawingTypeEnum.DRAWING_DOM)).toBe(true);
        expect(isCanvasFloatDomDrawingType(DrawingTypeEnum.DRAWING_CHART)).toBe(true);
        expect(isCanvasFloatDomDrawingType(DrawingTypeEnum.DRAWING_IMAGE)).toBe(false);
    });

    it('only defers auto mounting for same-sheet embed float doms that opt into stage2 runtime mounting', () => {
        expect(shouldAutoMountFloatDomRuntime({
            data: {
                version: 1,
                embedId: 'embed-sheet',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SHEET,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(false);
        expect(shouldAutoMountFloatDomRuntime({
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(true);
    });

    it('keeps existing float doms auto mounted by default', () => {
        expect(shouldAutoMountFloatDomRuntime({
            data: {
                version: 1,
                embedId: 'embed-doc',
            },
        } as any)).toBe(true);
        expect(shouldAutoMountFloatDomRuntime({
            data: {
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(true);
    });

    it('keeps embed float dom layers rendered when focus moves into child units', () => {
        expect(shouldPreserveFloatDomOnFocusChange({
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(true);
        expect(shouldPreserveFloatDomOnFocusChange({
            data: { label: 'plain sheet float dom' },
        } as any)).toBe(false);
    });

    it('uses host scene preview image objects only for same-sheet stage2-only embed float doms', () => {
        expect(shouldUseFloatDomPreviewObject({
            data: {
                version: 1,
                embedId: 'embed-sheet',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SHEET,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(true);
        expect(shouldUseFloatDomPreviewObject({
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(false);
        expect(shouldUseFloatDomPreviewObject({
            data: {
                version: 1,
                embedId: 'embed-legacy',
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(false);
    });

    it('allows host event pass-through before stage2 so sheet-hosted embed blocks can be selected', () => {
        const floatDomParam = {
            data: {
                version: 1,
                embedId: 'embed-base',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_BASE,
                runtimeMountMode: 'stage2',
            },
        };

        expect(shouldPassThroughFloatDomRuntimeEvents(floatDomParam as any, 'inactive')).toBe(true);
        expect(shouldPassThroughFloatDomRuntimeEvents(floatDomParam as any, 'stage1')).toBe(true);
    });

    it('disables host event pass-through for every sheet-hosted stage2 embed runtime', () => {
        expect(shouldPassThroughFloatDomRuntimeEvents({
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SHEET,
                runtimeMountMode: 'stage2',
            },
        } as any, 'stage2')).toBe(false);
        expect(shouldPassThroughFloatDomRuntimeEvents({
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'stage2',
            },
        } as any, 'stage2')).toBe(false);
        expect(shouldPassThroughFloatDomRuntimeEvents({
            data: {
                version: 1,
                embedId: 'embed-base',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_BASE,
                runtimeMountMode: 'stage2',
            },
        } as any, 'stage2')).toBe(false);
        expect(shouldPassThroughFloatDomRuntimeEvents({
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SLIDE,
                runtimeMountMode: 'stage2',
            },
        } as any, 'stage2')).toBe(false);
        expect(shouldPassThroughFloatDomRuntimeEvents({
            data: {
                label: 'plain sheet float dom',
            },
        } as any, 'stage2')).toBe(true);
    });

    it('keeps auto-mounted sheet embed runtimes stable across stage changes', () => {
        expect(shouldUpdateFloatDomLayerOnRuntimeStageChange({
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SLIDE,
                runtimeMountMode: 'auto',
            },
        } as any)).toBe(false);
        expect(shouldUpdateFloatDomLayerOnRuntimeStageChange({
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'auto',
            },
        } as any)).toBe(false);
        expect(shouldUpdateFloatDomLayerOnRuntimeStageChange({
            data: {
                version: 1,
                embedId: 'embed-sheet',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SHEET,
                runtimeMountMode: 'stage2',
            },
        } as any)).toBe(true);
    });

    it('blocks sheet-host event forwarding from active stage2 embed runtimes', () => {
        const runtime = document.createElement('div');
        runtime.dataset.embedFloatDom = 'true';
        runtime.dataset.embedFloatStage = 'stage2';
        const target = document.createElement('button');
        runtime.appendChild(target);

        expect(shouldForwardSheetHostedEmbedFloatDomEvent({
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SLIDE,
            },
        } as any, { target } as any)).toBe(false);

        runtime.dataset.embedFloatStage = 'stage1';
        expect(shouldForwardSheetHostedEmbedFloatDomEvent({
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SLIDE,
            },
        } as any, { target } as any)).toBe(true);
    });

    it('applies embed transformer config with visual padding and aspect-ratio locking', () => {
        const rect = {};

        applyFloatDomTransformerConfig(rect as any, {
            data: {
                version: 1,
                embedId: 'embed-slide',
                resizeBehavior: 'aspect-ratio',
            },
        } as any);

        expect((rect as any).transformerConfig).toEqual(expect.objectContaining({
            borderEnabled: true,
            borderSpacing: 2,
            keepRatio: true,
            rotateEnabled: false,
            resizeEnabled: true,
        }));
    });

    it('preserves host move and resize restrictions when chart defaults are reapplied', () => {
        const rect = new Rect('locked-chart');
        rect.transformerConfig = { moveEnabled: false, resizeEnabled: false };
        applySheetChartTransformerConfig(rect);
        applySheetChartTransformerConfig(rect);
        expect(rect.transformerConfig.moveEnabled).toBe(false);
        expect(rect.transformerConfig.resizeEnabled).toBe(false);
        expect(rect.transformerConfig.rotateEnabled).toBe(false);
    });

    it('keeps the chart transformer outside the chart frame', () => {
        const rect = {};

        applySheetChartTransformerConfig(rect as any);

        expect((rect as any).transformerConfig).toEqual(expect.objectContaining({
            borderEnabled: true,
            borderStroke: '#4086f4',
            borderSpacing: 2,
            anchorStyle: 'canva',
            rotateEnabled: false,
        }));
    });

    it('mounts and unmounts lazy float dom runtime from stored runtime config', () => {
        const addFloatDom = vi.fn();
        const removeFloatDom = vi.fn();
        const updateFloatDom = vi.fn();
        const service = Object.create(SheetCanvasFloatDomManagerService.prototype) as any;
        const floatDomConfig = {
            id: 'float-dom-1',
            componentKey: 'Component',
            unitId: 'unit-1',
            data: {
                version: 1,
                embedId: 'embed-slide',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_SHEET,
                runtimeMountMode: 'stage2',
            },
        };
        service._canvasFloatDomService = {
            addFloatDom,
            removeFloatDom,
            updateFloatDom,
            domLayers: [['float-dom-1', floatDomConfig]],
        };
        service._domLayerInfoMap = new Map([
            ['float-dom-1', {
                id: 'float-dom-1',
                unitId: 'unit-1',
                subUnitId: 'sheet-1',
                floatDomConfig,
                runtimeMounted: false,
            }],
        ]);

        expect(service.isFloatDomRuntimeMounted('float-dom-1')).toBe(false);
        expect(service.mountFloatDomRuntime('float-dom-1')).toBe(true);
        expect(service.isFloatDomRuntimeMounted('float-dom-1')).toBe(true);
        expect(addFloatDom).not.toHaveBeenCalled();
        expect(updateFloatDom).toHaveBeenCalledWith('float-dom-1', expect.objectContaining({
            eventPassThrough: false,
            props: expect.objectContaining({ initialStage: 'stage2' }),
        }));

        expect(service.mountFloatDomRuntime('float-dom-1')).toBe(true);
        expect(updateFloatDom).toHaveBeenCalledTimes(1);

        service.unmountFloatDomRuntime('float-dom-1');
        expect(removeFloatDom).not.toHaveBeenCalled();
        expect(updateFloatDom).toHaveBeenLastCalledWith('float-dom-1', {
            eventPassThrough: true,
            props: undefined,
        });
        expect(service.isFloatDomRuntimeMounted('float-dom-1')).toBe(false);
    });

    it('promotes lazy float dom runtime from inactive to stage2 on the second activation', () => {
        const addFloatDom = vi.fn();
        const updateFloatDom = vi.fn();
        const service = Object.create(SheetCanvasFloatDomManagerService.prototype) as any;
        const floatDomConfig = {
            id: 'float-dom-1',
            componentKey: 'Component',
            unitId: 'unit-1',
            data: {
                version: 1,
                embedId: 'embed-slide',
                runtimeMountMode: 'stage2',
            },
        };
        service._canvasFloatDomService = {
            addFloatDom,
            updateFloatDom,
            removeFloatDom: vi.fn(),
            domLayers: [['float-dom-1', floatDomConfig]],
        };
        service._domLayerInfoMap = new Map([
            ['float-dom-1', {
                id: 'float-dom-1',
                unitId: 'unit-1',
                subUnitId: 'sheet-1',
                floatDomConfig,
                runtimeMounted: false,
            }],
        ]);

        expect(service.promoteFloatDomRuntimeStage('float-dom-1')).toBe('stage1');
        expect(addFloatDom).not.toHaveBeenCalled();
        expect(service.promoteFloatDomRuntimeStage('float-dom-1')).toBe('stage2');
        expect(addFloatDom).not.toHaveBeenCalled();
        expect(updateFloatDom).toHaveBeenCalledWith('float-dom-1', expect.objectContaining({
            eventPassThrough: false,
            props: expect.objectContaining({ initialStage: 'stage2' }),
        }));
    });

    it('keeps auto-mounted sheet-hosted embed runtime stage changes inside the runtime layer', () => {
        const updateFloatDom = vi.fn();
        const service = Object.create(SheetCanvasFloatDomManagerService.prototype) as any;
        const floatDomConfig = {
            id: 'float-dom-1',
            componentKey: 'Component',
            unitId: 'unit-1',
            data: {
                version: 1,
                embedId: 'embed-base',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_BASE,
                runtimeMountMode: 'stage2',
            },
        };
        service._canvasFloatDomService = {
            updateFloatDom,
        };
        service._domLayerInfoMap = new Map([
            ['float-dom-1', {
                id: 'float-dom-1',
                unitId: 'unit-1',
                subUnitId: 'sheet-1',
                floatDomConfig,
                runtimeMounted: true,
                runtimeStage: 'inactive',
            }],
        ]);

        expect(service.promoteFloatDomRuntimeStage('float-dom-1')).toBe('stage1');
        expect(updateFloatDom).not.toHaveBeenCalled();

        expect(service.promoteFloatDomRuntimeStage('float-dom-1')).toBe('stage2');
        expect(updateFloatDom).not.toHaveBeenCalled();
    });

    it('lets stage1 activation continue to host selection but stops stage2 activation', () => {
        expect(shouldPassThroughFloatDomActivationEvent('stage1')).toBe(true);
        expect(shouldPassThroughFloatDomActivationEvent('stage2')).toBe(false);
        expect(shouldPassThroughFloatDomActivationEvent(undefined)).toBe(true);
    });

    it('syncs host transformer when a lazy float dom enters stage1 or stage2', () => {
        const attachTransformerTo = vi.fn();
        const clearControlByIds = vi.fn();
        const clearSelectedObjects = vi.fn();
        const transformer = {
            cleared: false,
            clearSelectedObjects() {
                this.cleared = true;
                clearSelectedObjects();
            },
        };
        const renderObject = {
            transformer: { clearControlByIds },
            scene: {
                attachTransformerTo,
                getTransformer: () => transformer,
            },
        };
        const rect = { oKey: 'rect-key-1' };

        syncFloatDomHostSelectionOnStageEnter('stage1', renderObject as any, rect as any);
        expect(attachTransformerTo).toHaveBeenCalledWith(rect);

        syncFloatDomHostSelectionOnStageEnter('stage2', renderObject as any, rect as any);
        expect(clearControlByIds).toHaveBeenCalledWith(['rect-key-1']);
        expect(clearSelectedObjects).toHaveBeenCalled();
        expect(transformer.cleared).toBe(true);
    });

    it('allows host-level block body clicks to activate stage2 after stage1 selection', () => {
        const info = {
            runtimeMounted: false,
            runtimeStage: 'stage1',
            position$: {
                getValue: () => ({
                    startX: 100,
                    endX: 420,
                    startY: 80,
                    endY: 260,
                }),
            },
            rect: {
                left: 1000,
                top: 800,
                width: 320,
                height: 180,
            },
        };

        expect(shouldActivateStage2FromHostPointer(info as any, { offsetX: 120, offsetY: 100 } as any)).toBe(true);
        expect(shouldActivateStage2FromHostPointer(info as any, { offsetX: 20, offsetY: 100 } as any)).toBe(false);
        expect(shouldActivateStage2FromHostPointer({ ...info, runtimeStage: 'inactive' } as any, { offsetX: 120, offsetY: 100 } as any)).toBe(false);
    });

    it('activates stage2 from host only on pointerup click intent', () => {
        const info = createStage1FloatDomInfo();
        const intent = createFloatDomHostClickIntent(info as any, {
            type: 'pointerdown',
            pointerId: 1,
            offsetX: 120,
            offsetY: 100,
        } as any);

        expect(intent).toEqual(expect.objectContaining({
            pointerId: 1,
            startOffsetX: 120,
            startOffsetY: 100,
        }));
        expect(shouldActivateStage2FromHostClickIntent(info as any, intent, {
            type: 'pointerdown',
            pointerId: 1,
            offsetX: 120,
            offsetY: 100,
        } as any)).toBe(false);
        expect(shouldActivateStage2FromHostClickIntent(info as any, intent, {
            type: 'pointerup',
            pointerId: 1,
            offsetX: 121,
            offsetY: 101,
        } as any)).toBe(true);
    });

    it('does not activate stage2 from host after drag intent', () => {
        const info = createStage1FloatDomInfo();
        const intent = createFloatDomHostClickIntent(info as any, {
            type: 'pointerdown',
            pointerId: 1,
            offsetX: 120,
            offsetY: 100,
        } as any);

        expect(shouldActivateStage2FromHostClickIntent(info as any, intent, {
            type: 'pointerup',
            pointerId: 1,
            offsetX: 140,
            offsetY: 100,
        } as any)).toBe(false);
    });

    it('starts host float dom moving only from the matching drag handle event', () => {
        const info = {
            id: 'anchor-1',
            unitId: 'host-1',
            rect: {
                left: 100,
                top: 40,
            },
        };

        expect(shouldStartFloatDomMoveFromHandle(info as any, {
            hostAnchorId: 'anchor-1',
            hostUnitId: 'host-1',
            clientX: 20,
            clientY: 30,
            button: 0,
        })).toBe(true);
        expect(shouldStartFloatDomMoveFromHandle(info as any, {
            hostAnchorId: 'other-anchor',
            hostUnitId: 'host-1',
            clientX: 20,
            clientY: 30,
            button: 0,
        })).toBe(false);
        expect(shouldStartFloatDomMoveFromHandle(info as any, {
            hostAnchorId: 'anchor-1',
            hostUnitId: 'other-host',
            clientX: 20,
            clientY: 30,
            button: 0,
        })).toBe(false);
        expect(shouldStartFloatDomMoveFromHandle(info as any, {
            hostAnchorId: 'anchor-1',
            hostUnitId: 'host-1',
            clientX: 20,
            clientY: 30,
            button: 2,
        })).toBe(false);
    });

    it('resolves host float dom drag deltas through the scene scale', () => {
        const dragState = createFloatDomMoveDragState({
            rect: {
                left: 100,
                top: 40,
            },
        } as any, {
            pointerId: 1,
            clientX: 20,
            clientY: 30,
        });

        expect(dragState).toEqual(expect.objectContaining({
            pointerId: 1,
            startLeft: 100,
            startTop: 40,
        }));
        expect(resolveFloatDomMoveDragTransform(dragState!, {
            clientX: 40,
            clientY: 42,
        } as any, {
            getAncestorScale: () => ({ scaleX: 2, scaleY: 3 }),
        } as any)).toEqual({
            left: 110,
            top: 44,
        });
    });

    it('removes drawing-backed float doms from both stores and the real scene', () => {
        const bed = createChartDrawingTestBed(undefined, createAbsoluteChart());
        const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
        bed.manager.removeFloatDom('child');
        expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
        expect(bed.drawings.getDrawingByParam(search)).toBeUndefined();
        expect(bed.drawingManager.getDrawingByParam(search)).toBeUndefined();
        expect(bed.render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))).toBeUndefined();
    });

    it('detaches only the runtime when requested and preserves the real drawing', () => {
        const bed = createChartDrawingTestBed(undefined, createAbsoluteChart());
        const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
        const before = bed.drawings.getDrawingByParam(search)!;
        bed.manager.removeFloatDom('child', false);
        expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
        expect(bed.drawings.getDrawingByParam(search)).toEqual(before);
        expect(bed.drawingManager.getDrawingByParam(search)).toEqual(before);
        expect(bed.render.scene.getObject(getDrawingShapeKeyByDrawingSearch(search))).toBeUndefined();
    });

    afterEach(() => {
        while (disposables.length > 0) {
            const current = disposables.pop()!;
            current.univer.dispose();
        }
    });

    it('keeps a normal float dom inside the visible sheet area while the sheet scrolls', () => {
        const fixture = setup();
        disposables.push(fixture);
        const rect = new Rect('float-dom', {
            left: 80,
            top: 50,
            width: 100,
            height: 40,
        });

        expectLayout(calcSheetFloatDomPosition(rect, fixture.scene, fixture.skeleton, fixture.worksheet), {
            rotate: 0,
            startX: 50,
            startY: 32,
            endX: 150,
            endY: 72,
            width: 100,
            height: 40,
            absolute: {
                left: false,
                top: false,
            },
        });
    });

    it('does not scroll a float dom that belongs to the frozen first row and column', () => {
        const fixture = setup(createWorkbookDataWithFreeze());
        disposables.push(fixture);
        const rect = new Rect('frozen-float-dom', {
            left: 60,
            top: 34,
            width: 40,
            height: 12,
        });

        expectLayout(calcSheetFloatDomPosition(rect, fixture.scene, fixture.skeleton, fixture.worksheet), {
            rotate: 0,
            startX: 60,
            startY: 34,
            endX: 100,
            endY: 46,
            width: 40,
            height: 12,
            absolute: {
                left: true,
                top: true,
            },
        });
    });

    it('clips a partially hidden float dom to the sheet headers instead of letting it cover them', () => {
        const fixture = setup();
        disposables.push(fixture);

        expect(transformBound2DOMBound({
            left: 12,
            right: 70,
            top: 10,
            bottom: 64,
        }, fixture.scene, fixture.skeleton, fixture.worksheet)).toEqual({
            left: 46,
            right: 46,
            top: 28,
            bottom: 46,
            absolute: {
                left: false,
                top: false,
            },
        });
    });

    it.each([0.5, 1, 2])('clips float DOM content to scaled sheet headers at zoom %s', (scale) => {
        const fixture = setup();
        disposables.push(fixture);
        vi.spyOn(fixture.scene, 'getAncestorScale').mockReturnValue({ scaleX: scale, scaleY: scale });

        const bounds = { left: 12, right: 230, top: 10, bottom: 180 };
        expect(transformBound2DOMBound(bounds, fixture.scene, fixture.skeleton, fixture.worksheet)).toEqual({
            left: 46 * scale,
            right: 200 * scale,
            top: 28 * scale,
            bottom: 162 * scale,
            absolute: { left: false, top: false },
        });
    });

    it('updates drawing header clipping after zoom changes without recreating the drawing', () => {
        const fixture = setup();
        disposables.push(fixture);
        fixture.manager.addFloatDomToRange({ startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 }, {
            componentKey: 'RangeCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
        }, { width: 160, height: 100 }, 'zoom-card');
        const info = fixture.manager.getFloatDomInfo('zoom-card')!;
        vi.spyOn(fixture.scene, 'getAncestorScale').mockReturnValue({ scaleX: 0.5, scaleY: 0.5 });

        const layout = calcSheetFloatDomPosition(info.rect, fixture.scene, fixture.skeleton, fixture.worksheet, info);

        expect(layout.startX).toBe(23);
        expect(layout.startY).toBe(14);
    });

    it('keeps float dom bounds stable when the main viewport is unavailable', () => {
        const fixture = setup();
        disposables.push(fixture);
        const scene = createScene({
            left: 0,
            top: 0,
            right: 360,
            bottom: 220,
            viewportScrollX: 30,
            viewportScrollY: 18,
        });
        scene.getViewport = () => undefined;

        expect(transformBound2DOMBound({
            left: 20,
            right: 120,
            top: 30,
            bottom: 90,
        }, scene, fixture.skeleton, fixture.worksheet)).toEqual({
            left: 20,
            right: 120,
            top: 30,
            bottom: 90,
            absolute: {
                left: true,
                top: true,
            },
        });
    });

    it('handles frozen panes when float doms cross or move past the frozen boundary', () => {
        const fixture = setup(createWorkbookDataWithFreeze());
        disposables.push(fixture);

        expect(transformBound2DOMBound({
            left: 100,
            right: 150,
            top: 44,
            bottom: 80,
        }, fixture.scene, fixture.skeleton, fixture.worksheet)).toEqual({
            left: 100,
            right: 120,
            top: 44,
            bottom: 62,
            absolute: {
                left: true,
                top: true,
            },
        });

        expect(transformBound2DOMBound({
            left: 140,
            right: 200,
            top: 70,
            bottom: 110,
        }, fixture.scene, fixture.skeleton, fixture.worksheet)).toEqual({
            left: 110,
            right: 170,
            top: 52,
            bottom: 92,
            absolute: {
                left: false,
                top: false,
            },
        });
    });

    it('can keep horizontal sheet coordinates fixed for vertically responsive float doms', () => {
        const fixture = setup();
        disposables.push(fixture);
        const floatDomInfo = {
            scrollDirectionResponse: 'VERTICAL',
        } as ICanvasFloatDomInfo;

        expect(transformBound2DOMBound({
            left: 100,
            right: 160,
            top: 90,
            bottom: 130,
        }, fixture.scene, fixture.skeleton, fixture.worksheet, floatDomInfo, true)).toEqual({
            left: 100,
            right: 160,
            top: 72,
            bottom: 112,
            absolute: {
                left: false,
                top: false,
            },
        });
    });

    it.each(['drawing', 'range', 'column'] as const)('relays canvas wheel cancellation for a %s float DOM', async (kind) => {
        const fixture = setup();
        disposables.push(fixture);
        const canvas = fixture.get(IRenderManagerService).getRenderUnitById('test')!.engine.getCanvasElement();
        const options = {
            componentKey: 'WheelCard',
            initPosition: { startX: 80, startY: 30, endX: 180, endY: 70 },
        };
        if (kind === 'drawing') {
            fixture.manager.addFloatDomToPosition(options, 'wheel-card');
            await Promise.resolve();
        } else if (kind === 'range') {
            fixture.manager.addFloatDomToRange({ startRow: 1, endRow: 2, startColumn: 1, endColumn: 2 }, options, {}, 'wheel-card');
        } else {
            fixture.manager.addFloatDomToColumnHeader(1, options, { width: 100, height: 40 }, 'wheel-card');
        }
        const layer = findFloatDom(fixture.get(CanvasFloatDomService), 'wheel-card')!;
        expect(layer.preventBrowserZoom).toBe(true);
        const unconsumed = new WheelEvent('wheel', { deltaY: 1.25, cancelable: true });
        layer.onWheel(unconsumed);
        expect(unconsumed.defaultPrevented).toBe(false);
        const received: WheelEvent[] = [];
        canvas.addEventListener('wheel', (event) => {
            received.push(event);
            event.preventDefault();
        });
        const consumed = new WheelEvent('wheel', { deltaY: 1.25, cancelable: true });
        layer.onWheel(consumed);
        expect(consumed.defaultPrevented).toBe(true);
        expect(received).toHaveLength(1);
        expect(received[0]).not.toBe(consumed);
        expect(received[0].deltaY).toBe(1.25);
    });

    it('adds range and column header float doms to the canvas layer and removes them through their disposables', () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);

        const rangeDom = fixture.manager.addFloatDomToRange({
            startRow: 1,
            endRow: 2,
            startColumn: 1,
            endColumn: 2,
        }, {
            componentKey: 'RangeCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Range order' },
            allowTransform: true,
            eventPassThrough: true,
        }, {
            width: 80,
            height: 24,
            horizonOffsetAlign: 'right',
            verticalOffsetAlign: 'bottom',
            marginX: 4,
            marginY: 2,
        }, 'range-card')!;
        const headerDom = fixture.manager.addFloatDomToColumnHeader(2, {
            componentKey: 'ColumnHeaderCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Column action' },
            allowTransform: false,
            eventPassThrough: true,
        }, {
            width: 96,
            height: 28,
            marginX: 0,
            marginY: 0,
        }, 'header-card')!;
        const chartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Revenue', backgroundColor: '#ffffff', border: '#111111' },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
            marginX: 0,
            marginY: 0,
        }, 'chart-card')!;

        expect(fixture.manager.getFloatDomsBySubUnitId('test', 'sheet1').length).toBe(3);
        expect(findFloatDom(canvasFloatDomService, 'range-card')).toEqual(expect.objectContaining({
            componentKey: 'RangeCard',
            data: { label: 'Range order' },
            unitId: 'test',
        }));
        expect(findFloatDom(canvasFloatDomService, 'header-card')).toEqual(expect.objectContaining({
            componentKey: 'ColumnHeaderCard',
            data: { label: 'Column action' },
            unitId: 'test',
        }));
        expect(findFloatDom(canvasFloatDomService, 'chart-card')).toEqual(expect.objectContaining({
            componentKey: 'ChartCard',
            data: { label: 'Revenue', backgroundColor: '#ffffff', border: '#111111' },
            unitId: 'test',
        }));
        expect(fixture.manager.getFloatDomInfo('chart-card')?.rect.toJson()).toEqual(expect.objectContaining({
            fill: '#ffffff',
            stroke: '#111111',
            paintFirst: 'stroke',
            radius: 8,
        }));
        findFloatDom(canvasFloatDomService, 'range-card')?.onPointerDown(new MouseEvent('pointerdown'));
        findFloatDom(canvasFloatDomService, 'range-card')?.onPointerMove(new MouseEvent('pointermove'));
        findFloatDom(canvasFloatDomService, 'range-card')?.onPointerUp(new MouseEvent('pointerup'));
        findFloatDom(canvasFloatDomService, 'range-card')?.onWheel(new WheelEvent('wheel'));
        findFloatDom(canvasFloatDomService, 'header-card')?.onPointerDown(new MouseEvent('pointerdown'));
        findFloatDom(canvasFloatDomService, 'header-card')?.onPointerMove(new MouseEvent('pointermove'));
        findFloatDom(canvasFloatDomService, 'header-card')?.onPointerUp(new MouseEvent('pointerup'));
        findFloatDom(canvasFloatDomService, 'header-card')?.onWheel(new WheelEvent('wheel'));
        expect((fixture.scene as unknown as TestRenderScene).canvasEvents).toEqual([
            'pointerdown',
            'pointermove',
            'pointerup',
            'wheel',
            'pointerdown',
            'pointermove',
            'pointerup',
            'wheel',
        ]);

        fixture.manager.updateFloatDomProps('test', 'sheet1', 'range-card', { fill: '#ff0000' });
        expect(fixture.manager.getFloatDomInfo('range-card')?.rect.toJson().fill).toBe('#ff0000');

        rangeDom.dispose();
        expect(findFloatDom(canvasFloatDomService, 'range-card')).toBeUndefined();
        expect(findFloatDom(canvasFloatDomService, 'header-card')).toBeDefined();

        chartDom.dispose();
        expect(findFloatDom(canvasFloatDomService, 'chart-card')).toBeUndefined();

        headerDom.dispose();
        expect(fixture.manager.getFloatDomsBySubUnitId('test', 'sheet1')).toEqual([]);
        expect(findFloatDom(canvasFloatDomService, 'header-card')).toBeUndefined();
    });

    it('removes and restores float dom layers when the drawing hidden state changes', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);

        const drawing: ISheetFloatDom = {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'range-card',
            drawingType: DrawingTypeEnum.DRAWING_DOM,
            componentKey: 'RangeCard',
            data: { label: 'Range order' },
            allowTransform: true,
            transform: { left: 88, top: 34, width: 80, height: 24 },
            sheetTransform: {
                from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
                to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 },
            },
            axisAlignSheetTransform: {
                from: { row: 1, column: 1, rowOffset: 0, columnOffset: 0 },
                to: { row: 2, column: 2, rowOffset: 0, columnOffset: 0 },
            },
        };
        const addOp = fixture.get(ISheetDrawingService).getBatchAddOp([drawing]) as IDrawingJsonUndo1;

        expect(fixture.commandService.syncExecuteCommand(SetDrawingApplyMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            op: addOp.redo,
            objects: addOp.objects,
            type: DrawingApplyType.INSERT,
        })).toBe(true);

        expect(findFloatDom(canvasFloatDomService, 'range-card')).toBeDefined();
        const rangeDrawing = fixture.get(ISheetDrawingService).getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'range-card',
        })!;
        const hiddenOp = fixture.get(ISheetDrawingService).getBatchUpdateOp([{ ...rangeDrawing, hidden: true }]) as IDrawingJsonUndo1;
        expect(hiddenOp.redo).not.toEqual([]);
        expect(hiddenOp.redo).not.toBeNull();

        expect(fixture.commandService.syncExecuteCommand(SetDrawingApplyMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            op: hiddenOp.redo,
            objects: hiddenOp.objects,
            type: DrawingApplyType.UPDATE,
        })).toBe(true);

        expect(fixture.get(ISheetDrawingService).getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'range-card',
        })?.hidden).toBe(true);
        expect(findFloatDom(canvasFloatDomService, 'range-card')).toBeUndefined();

        const visibleDrawing = fixture.get(ISheetDrawingService).getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'range-card',
        })!;
        const visibleOp = fixture.get(ISheetDrawingService).getBatchUpdateOp([{ ...visibleDrawing, hidden: false }]) as IDrawingJsonUndo1;

        fixture.commandService.syncExecuteCommand(SetDrawingApplyMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            op: visibleOp.redo,
            objects: visibleOp.objects,
            type: DrawingApplyType.UPDATE,
        });

        expect(findFloatDom(canvasFloatDomService, 'range-card')).toBeDefined();
    });

    describe('late chart render object factories', () => {
        class ChartRect extends Rect { }
        const createChartRect = ({ key, config }: ISheetFloatDomRenderObjectFactoryContext) => new ChartRect(key, config);

        it.each(['drag', 'resize', 'cancel', 'multi-select'])('waits for an active %s before replacing the chart', (action) => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA, createAbsoluteChart('a', 'sheet1'));
            const { scene } = bed.render;
            const transformer = scene.getTransformerByCreate();
            const rect = bed.manager.getFloatDomInfo('a')!.rect;
            transformer.setSelectedControl(rect);
            if (action === 'multi-select') {
                bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
                    unitId: 'test',
                    drawings: [{ ...createAbsoluteChart('b', 'sheet1'), drawingType: DrawingTypeEnum.DRAWING_DOM }],
                });
                transformer.setSelectedControl(bed.manager.getFloatDomInfo('b')!.rect);
            }
            // Drain the initial layout before starting a user gesture.
            vi.advanceTimersToNextFrame();
            const control = scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
            const target = action === 'resize' ? control.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))! : rect;
            const x = action === 'resize' ? rect.left + rect.width : rect.left;
            const y = action === 'resize' ? rect.top + rect.height : rect.top;
            target.onPointerDown$.emitEvent(makeAnchorEvent('pointerdown', x, y));
            scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', x + 40, y));
            const factory = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            vi.advanceTimersToNextFrame();
            expect(factory).not.toHaveBeenCalled();
            expect(bed.manager.getFloatDomInfo('a')!.rect).toBe(rect);
            if (action !== 'resize') {
                expect(rect.left).toBe(190);
            }
            scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', x + 80, y));
            if (action === 'cancel') {
                scene.onPointerCancel$.emitEvent(makeAnchorEvent('pointercancel', x + 80, y));
            } else {
                scene.onPointerUp$.emitEvent(makeAnchorEvent('pointerup', x + 80, y));
            }
            const saved = bed.save();
            vi.advanceTimersToNextFrame();
            const current = bed.manager.getFloatDomInfo('a')!.rect;
            expect(current).toBeInstanceOf(ChartRect);
            const stored = bed.drawings.getDrawingByParam({ unitId: 'test', subUnitId: 'sheet1', drawingId: 'a' })!;
            expect(current.left).toBe(stored.transform!.left);
            expect(current.width).toBe(stored.transform!.width);
            if (action === 'resize') {
                expect(current.width).toBeGreaterThan(200);
            } else if (action !== 'cancel') {
                expect(current.left).toBe(230);
            }
            if (action === 'multi-select') {
                expect(bed.manager.getFloatDomInfo('b')!.rect.left).toBe(current.left);
            }
            expect(bed.save()).toEqual(saved);
        });

        it('respects worksheet edit revocation between registration and the next frame', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA, createAbsoluteChart('a', 'sheet1'));
            const { scene } = bed.render;
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, createChartRect);
            bed.drawings.setDrawingEditable(false);
            scene.detachTransformerFrom(bed.manager.getFloatDomInfo('a')!.rect);
            scene.getTransformerByCreate().clearSelectedObjects();
            vi.advanceTimersToNextFrame();
            const rect = bed.manager.getFloatDomInfo('a')!.rect;
            expect(rect).toBeInstanceOf(ChartRect);
            const before = bed.save();
            rect.onPointerDown$.emitEvent(makeAnchorEvent('pointerdown', 150, 120));
            scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', 210, 120));
            scene.onPointerUp$.emitEvent(makeAnchorEvent('pointerup', 210, 120));
            expect(scene.getTransformerByCreate().getSelectedObjectMap().size).toBe(0);
            expect(rect.left).toBe(150);
            expect(bed.save()).toEqual(before);
        });

        it('retains the immediate parent of a chart in two nested groups without stale layer entries', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA);
            const group = {
                unitId: 'test',
                subUnitId: 'sheet1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 150, top: 120, width: 200, height: 140 },
                groupBaseBound: { left: 150, top: 120, width: 200, height: 140 },
            };
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
                unitId: 'test',
                drawings: [
                    { ...group, drawingId: 'outer' },
                    { ...group, drawingId: 'inner', groupId: 'outer' },
                    { ...createAbsoluteChart('a', 'sheet1'), groupId: 'inner' },
                ],
            });
            const old = bed.manager.getFloatDomInfo('a')!.rect;
            const inner = old.parent as Group;
            const outer = inner.parent as Group;
            expect(outer.getObjects()).toContain(inner);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, createChartRect);
            vi.advanceTimersToNextFrame();
            const next = bed.manager.getFloatDomInfo('a')!.rect;
            expect(inner.getObjects()).toHaveLength(1);
            expect(inner.getObjects()[0]).toBe(next);
            expect(next).toBeInstanceOf(ChartRect);
            expect(next.parent).toBe(inner);
            expect(inner.parent).toBe(outer);
            const entries = bed.render.scene.getAllObjects().filter((obj) => obj.oKey === old.oKey);
            expect(entries).toHaveLength(1);
            expect(entries[0]).toBe(next);
        });

        it.each(['grid', 'chart'])('keeps the active %s chart binding and delivers subsequent resizes', (sheet) => {
            const bed = createChartDrawingTestBed(sheet === 'grid' ? BASE_WORKBOOK_DATA : undefined, createAbsoluteChart('a', sheet === 'grid' ? 'sheet1' : 'chart'));
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, createChartRect);
            const binding = bed.manager.getFloatDomInfo('a')!;
            const old = binding.rect;
            const widths: number[] = [];
            const sub = old.onTransformChange$.subscribeEvent(() => widths.push(old.width));
            onTestFinished(() => sub.unsubscribe());
            const host = binding.domId;
            const before = binding.position$.value.width;
            vi.advanceTimersToNextFrame();
            const current = bed.manager.getFloatDomInfo('a')!;
            expect(current === binding).toBe(true);
            expect(current.domId).toBe(host);
            expect(current.rect).toBeInstanceOf(ChartRect);
            current.rect.resize(280, 160);
            expect(widths).toContain(280);
            expect(current.position$.value.width).toBeGreaterThan(before);
            const dispose = vi.spyOn(old, 'dispose');
            bed.manager.removeFloatDom('a', false);
            expect(dispose).toHaveBeenCalledTimes(1);
        });

        it('keeps a failed placeholder retryable without holding back other charts', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA, createAbsoluteChart('a', 'sheet1'));
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
                unitId: 'test',
                drawings: [createAbsoluteChart('b', 'sheet1')],
            });
            const placeholder = bed.manager.getFloatDomInfo('a')!.rect;
            const factory = vi.fn((ctx: ISheetFloatDomRenderObjectFactoryContext) => {
                if (ctx.drawingId === 'a') {
                    throw new Error('Renderer unavailable');
                }
                return createChartRect(ctx);
            });
            const registration = bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            vi.advanceTimersByTime(64);
            expect(factory).toHaveBeenCalledTimes(2);
            expect(bed.manager.getFloatDomInfo('a')?.rect).toBe(placeholder);
            expect(bed.render.scene.getObjectIncludeInGroup(placeholder.oKey)).toBe(placeholder);
            expect(bed.manager.getFloatDomInfo('b')?.rect).toBeInstanceOf(ChartRect);
            registration.dispose();
            const healthy = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, healthy);
            vi.advanceTimersToNextFrame();
            expect(bed.manager.getFloatDomInfo('a')?.rect).toBeInstanceOf(ChartRect);
            expect(healthy).toHaveBeenCalledTimes(1);
        });

        it('upgrades restored chart placeholders when the renderer registers after the first sheet is visible', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA, createAbsoluteChart('late-chart', 'sheet1'));
            const placeholder = bed.manager.getFloatDomInfo('late-chart')!.rect;
            const snapshot = bed.save();
            const selected = bed.render.scene.getTransformerByCreate();
            selected.setSelectedControl(placeholder);
            const commands: string[] = [];
            const subscription = bed.commandService.onCommandExecuted((command) => commands.push(command.id));
            onTestFinished(() => subscription.dispose());
            const rebound: Array<ICanvasFloatDomInfo['rect'] | undefined> = [];
            const renderSubscription = bed.manager.add$.subscribe(({ id }) => rebound.push(bed.manager.getFloatDomInfo(id)?.rect));
            onTestFinished(() => renderSubscription.unsubscribe());

            const factory = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);

            // The plugin must finish constructing before it is asked to render an existing chart.
            expect(factory).not.toHaveBeenCalled();
            vi.advanceTimersToNextFrame();

            const upgraded = bed.manager.getFloatDomInfo('late-chart')!.rect;
            expect(upgraded).toBeInstanceOf(ChartRect);
            expect(upgraded).not.toBe(placeholder);
            expect(rebound).toEqual([upgraded]);
            expect(selected.getSelectedObjectMap().get(upgraded.oKey)).toBe(upgraded);
            expect(bed.render.scene.getObjectIncludeInGroup(upgraded.oKey)).toBe(upgraded);
            expect(bed.save()).toEqual(snapshot);
            expect(commands).toEqual([]);
            expect(factory).toHaveBeenCalledTimes(1);

            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            vi.advanceTimersToNextFrame();
            expect(bed.manager.getFloatDomInfo('late-chart')!.rect).toBe(upgraded);
            expect(factory).toHaveBeenCalledTimes(1);
        });

        it('preserves chart grouping, order and other selections during late renderer registration', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA);
            const drawing = { ...createAbsoluteChart('grouped-chart', 'sheet1'), groupId: 'chart-group' };
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
                unitId: 'test',
                drawings: [
                    {
                        unitId: 'test',
                        subUnitId: 'sheet1',
                        drawingId: 'chart-group',
                        drawingType: DrawingTypeEnum.DRAWING_GROUP,
                        transform: { left: 150, top: 120, width: 200, height: 140 },
                        groupBaseBound: { left: 150, top: 120, width: 200, height: 140 },
                    },
                    drawing,
                    { ...createAbsoluteChart('ordinary-dom', 'sheet1'), drawingType: DrawingTypeEnum.DRAWING_DOM },
                ],
            });
            const rect = bed.manager.getFloatDomInfo('grouped-chart')!.rect;
            const geometry = rect.toJson();
            const zIndex = rect.zIndex;
            const group = rect.parent;
            const ordinary = bed.manager.getFloatDomInfo('ordinary-dom')!.rect;
            const transformer = bed.render.scene.getTransformerByCreate();
            transformer.setSelectedControl(rect);
            transformer.setSelectedControl(ordinary);
            const snapshot = bed.save();

            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, createChartRect);
            vi.advanceTimersToNextFrame();
            const next = bed.manager.getFloatDomInfo('grouped-chart')!.rect;
            expect(next).toBeInstanceOf(ChartRect);
            expect(next.parent).toBe(group);
            expect(next.zIndex).toBe(zIndex);
            expect(next.isInGroup).toBe(true);
            expect(next.toJson()).toEqual(geometry);
            expect(bed.manager.getFloatDomInfo('ordinary-dom')!.rect).toBe(ordinary);
            expect([...transformer.getSelectedObjectMap().values()]).toEqual([group, ordinary]);
            expect(bed.save()).toEqual(snapshot);
        });

        it('uses the latest drawing locks and active factory when replacing a chart placeholder', () => {
            const bed = createChartDrawingTestBed(undefined, createAbsoluteChart());
            const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
            const first = vi.fn(({ key, config }: ISheetFloatDomRenderObjectFactoryContext) => new Rect(key, config));
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, first);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, ({ key, config }) => {
                const rect = new ChartRect(key, config);
                rect.transformerConfig = { ...rect.transformerConfig, moveEnabled: false, resizeEnabled: false };
                return rect;
            });
            bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
                unitId: 'test',
                drawings: [{ ...search, locks: { noChangeAspect: true } }],
            });
            vi.advanceTimersToNextFrame();
            const rect = bed.manager.getFloatDomInfo('child')!.rect;
            expect(first).not.toHaveBeenCalled();
            expect(rect).toBeInstanceOf(ChartRect);
            expect(rect.transformerConfig).toMatchObject({ keepRatio: true, moveEnabled: false, resizeEnabled: false, rotateEnabled: false });
        });

        it.each(['removed', 'hidden', 'switched', 'disposed'] as const)('does not resurrect a %s chart while renderer registration is pending', (action) => {
            const bed = createChartDrawingTestBed(TWO_SHEET_WORKBOOK_DATA);
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, { unitId: 'test', drawings: [createAbsoluteChart('late-chart', 'sheet1')] });
            const factory = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            if (action === 'removed') {
                bed.manager.removeFloatDom('late-chart');
            } else if (action === 'hidden') {
                bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
                    unitId: 'test',
                    drawings: [{ unitId: 'test', subUnitId: 'sheet1', drawingId: 'late-chart', hidden: true }],
                });
            } else if (action === 'switched') {
                bed.activate('sheet2');
            } else {
                bed.manager.dispose();
            }
            vi.advanceTimersToNextFrame();
            expect(factory).not.toHaveBeenCalled();
            expect(bed.manager.getFloatDomInfo('late-chart')).toBeUndefined();
            if (action === 'switched') {
                bed.activate('sheet1');
                expect(bed.manager.getFloatDomInfo('late-chart')?.rect).toBeInstanceOf(ChartRect);
                expect(factory).toHaveBeenCalledTimes(1);
            }
        });

        it('keeps pending charts when a factory is unregistered before its scheduled frame', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA);
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, { unitId: 'test', drawings: [createAbsoluteChart('late-chart', 'sheet1')] });
            const placeholder = bed.manager.getFloatDomInfo('late-chart')!.rect;
            const factory = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory).dispose();
            vi.advanceTimersToNextFrame();
            expect(factory).not.toHaveBeenCalled();
            expect(bed.manager.getFloatDomInfo('late-chart')!.rect).toBe(placeholder);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            vi.advanceTimersToNextFrame();
            expect(bed.manager.getFloatDomInfo('late-chart')!.rect).toBeInstanceOf(ChartRect);
        });

        it('leaves range overlays without a backing drawing alone', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA);
            bed.manager.addFloatDomToRange(
                { startRow: 1, endRow: 2, startColumn: 1, endColumn: 2 },
                {
                    componentKey: 'ChartCard',
                    initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
                    type: DrawingTypeEnum.DRAWING_CHART,
                },
                { width: 120, height: 72 },
                'chart-overlay'
            );
            const overlay = bed.manager.getFloatDomInfo('chart-overlay')!.rect;
            const factory = vi.fn(createChartRect);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, factory);
            vi.advanceTimersToNextFrame();
            expect(bed.manager.getFloatDomInfo('chart-overlay')!.rect).toBe(overlay);
            expect(factory).not.toHaveBeenCalled();
        });

        it('does not replace a Rect intentionally returned by a chart factory', () => {
            const bed = createChartDrawingTestBed(BASE_WORKBOOK_DATA);
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, ({ key, config }) => new Rect(key, config));
            bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, { unitId: 'test', drawings: [createAbsoluteChart('dom-chart', 'sheet1')] });
            const rect = bed.manager.getFloatDomInfo('dom-chart')!.rect;
            const nextFactory = vi.fn(({ key, config }: ISheetFloatDomRenderObjectFactoryContext) => new Rect(key, config));
            bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, nextFactory);
            vi.advanceTimersToNextFrame();
            expect(bed.manager.getFloatDomInfo('dom-chart')!.rect).toBe(rect);
            expect(nextFactory).not.toHaveBeenCalled();
        });
    });

    it('uses the registered render object factory for chart float dom rects without affecting normal float doms', () => {
        const fixture = setup();
        disposables.push(fixture);
        const contexts: ISheetFloatDomRenderObjectFactoryContext[] = [];

        class TestChartRect extends Rect {
            readonly createdByChartFactory = true;
        }

        const disposable = fixture.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, (context) => {
            contexts.push(context);
            return new TestChartRect(context.key, context.config);
        });

        fixture.manager.addFloatDomToRange({
            startRow: 1,
            endRow: 2,
            startColumn: 1,
            endColumn: 2,
        }, {
            componentKey: 'RegularCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
        }, {
            width: 80,
            height: 24,
        }, 'regular-card')!;

        const chartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Revenue', backgroundColor: '#ffffff', border: '#111111' },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card')!;

        const regularRect = fixture.manager.getFloatDomInfo('regular-card')?.rect;
        const chartRect = fixture.manager.getFloatDomInfo('chart-card')?.rect as { fill?: string; stroke?: string } | undefined;

        expect(regularRect).toBeInstanceOf(Rect);
        expect(regularRect).not.toBeInstanceOf(TestChartRect);
        expect(chartRect).toBeInstanceOf(TestChartRect);
        expect((chartRect as TestChartRect).createdByChartFactory).toBe(true);
        expect(contexts).toEqual([
            expect.objectContaining({
                key: 'test#-#sheet1#-#chart-card',
                unitId: 'test',
                subUnitId: 'sheet1',
                drawingId: 'chart-card',
                drawingType: DrawingTypeEnum.DRAWING_CHART,
                data: { label: 'Revenue', backgroundColor: '#ffffff', border: '#111111' },
                config: expect.objectContaining({
                    fill: '#ffffff',
                    stroke: '#111111',
                    radius: 8,
                }),
            }),
        ]);

        disposable.dispose();
        chartDom.dispose();
        fixture.manager.removeFloatDom('regular-card');
    });

    it('uses chart data background as the canvas rect fill', () => {
        const fixture = setup();
        disposables.push(fixture);

        const chartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Revenue', background: '#f5ead7', border: '#111111' },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card')!;

        const chartRect = fixture.manager.getFloatDomInfo('chart-card')?.rect as unknown as { fill?: string; stroke?: string } | undefined;

        expect(chartRect?.fill).toBe('#f5ead7');
        expect(chartRect?.stroke).toBe('#111111');

        chartDom.dispose();
    });

    it('initializes overlapping chart render object z-indexes from drawing order', async () => {
        const fixture = setup();
        disposables.push(fixture);

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-a',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    transform: { left: 120, top: 72, width: 240, height: 144 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-b',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    transform: { left: 120, top: 72, width: 240, height: 144 },
                },
            ],
        });

        expect(fixture.get(ISheetDrawingService).getDrawingOrder('test', 'sheet1')).toEqual(['chart-b', 'chart-a']);
        expect(fixture.manager.getFloatDomInfo('chart-b')?.rect.zIndex).toBe(0);
        expect(fixture.manager.getFloatDomInfo('chart-a')?.rect.zIndex).toBe(1);
    });

    it('falls back to the default rect after a chart render object factory is disposed', () => {
        const fixture = setup();
        disposables.push(fixture);

        class TestChartRect extends Rect { }

        const disposable = fixture.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, ({ key, config }) => new TestChartRect(key, config));
        disposable.dispose();

        const chartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card')!;

        expect(fixture.manager.getFloatDomInfo('chart-card')?.rect).toBeInstanceOf(Rect);
        expect(fixture.manager.getFloatDomInfo('chart-card')?.rect).not.toBeInstanceOf(TestChartRect);

        chartDom.dispose();
    });

    it('uses the latest registered render object factory and restores previous factories after dispose', () => {
        const fixture = setup();
        disposables.push(fixture);

        class FirstChartRect extends Rect { }
        class SecondChartRect extends Rect { }

        const firstDisposable = fixture.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, ({ key, config }) => new FirstChartRect(key, config));
        const secondDisposable = fixture.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_CHART, ({ key, config }) => new SecondChartRect(key, config));

        const firstChartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card-second')!;

        expect(fixture.manager.getFloatDomInfo('chart-card-second')?.rect).toBeInstanceOf(SecondChartRect);
        firstChartDom.dispose();

        secondDisposable.dispose();
        const secondChartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card-first')!;

        expect(fixture.manager.getFloatDomInfo('chart-card-first')?.rect).toBeInstanceOf(FirstChartRect);
        secondChartDom.dispose();

        firstDisposable.dispose();
        const fallbackChartDom = fixture.manager.addFloatDomToRange({
            startRow: 3,
            endRow: 4,
            startColumn: 3,
            endColumn: 4,
        }, {
            componentKey: 'ChartCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            allowTransform: true,
            type: DrawingTypeEnum.DRAWING_CHART,
        }, {
            width: 120,
            height: 72,
        }, 'chart-card-fallback')!;

        expect(fixture.manager.getFloatDomInfo('chart-card-fallback')?.rect).toBeInstanceOf(Rect);
        expect(fixture.manager.getFloatDomInfo('chart-card-fallback')?.rect).not.toBeInstanceOf(FirstChartRect);
        fallbackChartDom.dispose();
    });

    it('inserts grouped chart float dom render objects into the sheet group hierarchy', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const sheetDrawingService = fixture.get(ISheetDrawingService);

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'group-1',
                    drawingType: DrawingTypeEnum.DRAWING_GROUP,
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                    groupBaseBound: { left: 120, top: 72, width: 120, height: 72 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                },
            ],
        });

        expect(sheetDrawingService.getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'chart-in-group',
        })?.groupId).toBe('group-1');

        const chartRect = fixture.manager.getFloatDomInfo('chart-in-group')?.rect;
        const groupObject = (fixture.scene as unknown as TestRenderScene).getObject('test#-#sheet1#-#group-1') as { getObjects?: () => Array<{ oKey: string }> } | undefined;

        expect(chartRect?.oKey).toBe('test#-#sheet1#-#chart-in-group');
        expect((fixture.scene as unknown as TestRenderScene).getObject('test#-#sheet1#-#chart-in-group')).toBeUndefined();
        expect((fixture.scene as unknown as TestRenderScene).getObjectIncludeInGroup('test#-#sheet1#-#chart-in-group')).toBe(chartRect);
        expect(groupObject?.getObjects?.().map((object) => object.oKey)).toContain('test#-#sheet1#-#chart-in-group');
    });

    it('removes grouped active chart float dom runtime state and render object', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);
        const scene = fixture.scene as unknown as TestRenderScene;

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'group-1',
                    drawingType: DrawingTypeEnum.DRAWING_GROUP,
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                    groupBaseBound: { left: 120, top: 72, width: 120, height: 72 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                },
            ],
        });

        const chartKey = 'test#-#sheet1#-#chart-in-group';
        const groupObject = scene.getObject('test#-#sheet1#-#group-1') as { getObjects?: () => Array<{ oKey: string }> } | undefined;

        expect(fixture.manager.getFloatDomInfo('chart-in-group')).toBeDefined();
        expect(findFloatDom(canvasFloatDomService, 'chart-in-group')).toBeDefined();
        expect(scene.getObjectIncludeInGroup(chartKey)).toBeDefined();

        fixture.manager.removeFloatDom('chart-in-group');

        expect(fixture.manager.getFloatDomInfo('chart-in-group')).toBeUndefined();
        expect(findFloatDom(canvasFloatDomService, 'chart-in-group')).toBeUndefined();
        expect(scene.getObjectIncludeInGroup(chartKey)).toBeUndefined();
        expect(scene.getObject(chartKey)).toBeUndefined();
        expect(groupObject?.getObjects?.().map((object) => object.oKey)).not.toContain(chartKey);
        expect(scene.getTransformer().clearControlByIds).toHaveBeenCalledWith([chartKey]);
        expect(scene.getTransformer().clearSelectedObjects).toHaveBeenCalled();
    });

    it('updates a grouped chart fill through float dom props for old drawings without a background seed', async () => {
        const fixture = setup();
        disposables.push(fixture);

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'group-1',
                    drawingType: DrawingTypeEnum.DRAWING_GROUP,
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                    groupBaseBound: { left: 120, top: 72, width: 120, height: 72 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Old grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                },
            ],
        });

        const chartRect = fixture.manager.getFloatDomInfo('chart-in-group')?.rect as Rect | undefined;
        const makeDirty = vi.spyOn(chartRect!, 'makeDirty');

        fixture.manager.updateFloatDomProps('test', 'sheet1', 'chart-in-group', { fill: '#fff' });

        expect(chartRect?.fill).toBe('#fff');
        expect(makeDirty).toHaveBeenCalledWith(true);
        expect((fixture.scene as unknown as TestRenderScene).getObject('test#-#sheet1#-#chart-in-group')).toBeUndefined();
    });

    it('prefers an existing grouped chart child over a top-level runtime duplicate when updating props', async () => {
        const fixture = setup();
        disposables.push(fixture);

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'group-1',
                    drawingType: DrawingTypeEnum.DRAWING_GROUP,
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                    groupBaseBound: { left: 120, top: 72, width: 120, height: 72 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                },
            ],
        });

        const scene = fixture.scene as unknown as TestRenderScene;
        const chartKey = 'test#-#sheet1#-#chart-in-group';
        const groupedChartRect = fixture.manager.getFloatDomInfo('chart-in-group')?.rect as Rect;
        const duplicate = new Rect(chartKey, {
            left: 144,
            top: 96,
            width: 120,
            height: 72,
            fill: '#badbad',
        });
        scene.addObject(duplicate);

        expect(scene.getObject(chartKey)).toBe(duplicate);

        fixture.manager.updateFloatDomProps('test', 'sheet1', 'chart-in-group', { fill: '#fff' });

        expect(groupedChartRect.fill).toBe('#fff');
        expect(duplicate.fill).toBe('#badbad');
        expect(scene.getObject(chartKey)).toBeUndefined();
        expect(scene.getObjectIncludeInGroup(chartKey)).toBe(groupedChartRect);
    });

    it('does not create a top-level duplicate when a grouped chart float dom is added again', async () => {
        const fixture = setup();
        disposables.push(fixture);

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'group-1',
                    drawingType: DrawingTypeEnum.DRAWING_GROUP,
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                    groupBaseBound: { left: 120, top: 72, width: 120, height: 72 },
                },
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 120, top: 72, width: 120, height: 72 },
                },
            ],
        });

        await fixture.commandService.executeCommand(InsertSheetDrawingCommand.id, {
            unitId: 'test',
            drawings: [
                {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    drawingId: 'chart-in-group',
                    drawingType: DrawingTypeEnum.DRAWING_CHART,
                    componentKey: 'ChartCard',
                    data: { label: 'Grouped chart' },
                    groupId: 'group-1',
                    transform: { left: 144, top: 96, width: 120, height: 72 },
                },
            ],
        });

        const scene = fixture.scene as unknown as TestRenderScene;
        const chartKey = 'test#-#sheet1#-#chart-in-group';
        const groupObject = scene.getObject('test#-#sheet1#-#group-1') as { getObjects?: () => Array<{ oKey: string }> } | undefined;
        const groupedChildren = groupObject?.getObjects?.().filter((object) => object.oKey === chartKey) ?? [];

        expect(scene.getObject(chartKey)).toBeUndefined();
        expect(scene.getObjectIncludeInGroup(chartKey)?.isInGroup).toBe(true);
        expect(groupedChildren).toHaveLength(1);
    });

    it('adds a position anchored float dom through the sheet drawing pipeline', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);
        const sheetDrawingService = fixture.get(ISheetDrawingService);
        const addedIds: string[] = [];
        const disposable = fixture.manager.add$.subscribe((event) => {
            addedIds.push(event.id);
        });

        fixture.manager.addFloatDomToPosition({
            componentKey: 'PositionCard',
            initPosition: {
                startX: 76,
                startY: 30,
                endX: 176,
                endY: 70,
            },
            data: { label: 'Pinned note' },
            allowTransform: true,
        }, 'position-card')!;
        await Promise.resolve();

        const drawing = sheetDrawingService.getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'position-card',
        });
        if (!drawing) {
            throw new Error('position-card drawing should be created');
        }
        expect(addedIds).toEqual(['position-card']);
        expect(drawing).toEqual(expect.objectContaining({
            componentKey: 'PositionCard',
            data: { label: 'Pinned note' },
            transform: {
                left: 76,
                top: 30,
                width: 100,
                height: 40,
            },
            axisAlignSheetTransform: {
                from: {
                    column: 1,
                    columnOffset: 4,
                    row: 1,
                    rowOffset: 6,
                },
                to: {
                    column: 2,
                    columnOffset: 32,
                    row: 2,
                    rowOffset: 22,
                },
            },
        }));
        expect(findFloatDom(canvasFloatDomService, 'position-card')).toEqual(expect.objectContaining({
            componentKey: 'PositionCard',
            data: { label: 'Pinned note' },
            preserveOnFocusChange: false,
            unitId: 'test',
        }));
        findFloatDom(canvasFloatDomService, 'position-card')?.onPointerDown(new MouseEvent('pointerdown'));
        findFloatDom(canvasFloatDomService, 'position-card')?.onPointerMove(new MouseEvent('pointermove'));
        findFloatDom(canvasFloatDomService, 'position-card')?.onPointerUp(new MouseEvent('pointerup'));
        findFloatDom(canvasFloatDomService, 'position-card')?.onWheel(new WheelEvent('wheel'));
        expect((fixture.scene as unknown as TestRenderScene).canvasEvents).toEqual([
            'pointerdown',
            'pointermove',
            'pointerup',
            'wheel',
        ]);

        const transformChanges: unknown[] = [];
        const transformDisposable = fixture.manager.transformChange$.subscribe((event) => {
            transformChanges.push(event);
        });
        const positions: IFloatDomLayout[] = [];
        const positionSubscription = findFloatDom(canvasFloatDomService, 'position-card')!.position$.subscribe((position) => {
            positions.push(position);
        });

        fixture.manager.getFloatDomInfo('position-card')!.rect.transformByState({
            left: 88,
            top: 36,
            width: 104,
            height: 44,
        });
        expect(positions[positions.length - 1]).toEqual(expect.objectContaining({
            startX: 58,
            startY: 28,
            endX: 162,
            endY: 62,
            width: 104,
            height: 44,
        }));

        await fixture.commandService.executeCommand(SetSheetDrawingCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawings: [{
                ...drawing,
                allowTransform: false,
                data: { label: 'Pinned note updated' },
                transform: {
                    left: 96,
                    top: 40,
                    width: 120,
                    height: 48,
                },
            }],
        });
        expect(transformChanges).toEqual([{
            id: 'position-card',
            value: {
                left: 96,
                top: 40,
                width: 120,
                height: 48,
            },
        }]);
        expect(findFloatDom(canvasFloatDomService, 'position-card')).toEqual(expect.objectContaining({
            data: { label: 'Pinned note updated' },
        }));

        await fixture.commandService.executeCommand(RemoveSheetDrawingCommand.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            drawings: [{
                unitId: 'test',
                subUnitId: 'sheet1',
                drawingId: 'position-card',
                drawingType: drawing.drawingType,
            }],
        });
        expect(sheetDrawingService.getDrawingByParam({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId: 'position-card',
        })).toBeUndefined();
        expect(findFloatDom(canvasFloatDomService, 'position-card')).toBeUndefined();

        transformDisposable.unsubscribe();
        positionSubscription.unsubscribe();
        disposable.unsubscribe();
    });

    it('creates the dom binding when the host rect already exists in the scene', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);
        const drawingId = 'existing-rect-card';
        const rectShapeKey = getDrawingShapeKeyByDrawingSearch({
            unitId: 'test',
            subUnitId: 'sheet1',
            drawingId,
        });

        fixture.scene.addObject(new Rect(rectShapeKey, {
            left: 76,
            top: 30,
            width: 100,
            height: 40,
        }));

        fixture.manager.addFloatDomToPosition({
            componentKey: 'ExistingRectCard',
            initPosition: {
                startX: 76,
                startY: 30,
                endX: 176,
                endY: 70,
            },
            data: { label: 'Existing rect' },
            allowTransform: true,
        }, drawingId)!;
        await Promise.resolve();

        expect(findFloatDom(canvasFloatDomService, drawingId)).toEqual(expect.objectContaining({
            componentKey: 'ExistingRectCard',
            data: { label: 'Existing rect' },
            unitId: 'test',
        }));
        expect(fixture.manager.getFloatDomInfo(drawingId)?.rect).toBe(fixture.scene.getObject(rectShapeKey));
    });

    it('preserves embed float dom layers while child units own focus', async () => {
        const fixture = setup();
        disposables.push(fixture);
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);

        fixture.manager.addFloatDomToPosition({
            componentKey: 'EmbedCard',
            initPosition: {
                startX: 76,
                startY: 30,
                endX: 176,
                endY: 70,
            },
            data: {
                version: 1,
                embedId: 'embed-doc',
                hostType: UniverInstanceType.UNIVER_SHEET,
                childType: UniverInstanceType.UNIVER_DOC,
                runtimeMountMode: 'stage2',
            },
            allowTransform: true,
        }, 'embed-card')!;
        await Promise.resolve();

        expect(findFloatDom(canvasFloatDomService, 'embed-card')).toEqual(expect.objectContaining({
            componentKey: 'EmbedCard',
            preserveOnFocusChange: true,
        }));
    });

    it('refreshes float dom position when a non-current sheet renderer scrolls', () => {
        const fixture = setup();
        disposables.push(fixture);
        vi.spyOn(fixture.get(IUniverInstanceService), 'getCurrentTypeOfUnit$').mockReturnValue(of(null));
        fixture.get(LifecycleService).stage = LifecycleStages.Rendered;
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);

        fixture.manager.addFloatDomToRange({
            startRow: 5,
            endRow: 5,
            startColumn: 5,
            endColumn: 5,
        }, {
            componentKey: 'ScrollAwareCard',
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            data: { label: 'Scroll aware' },
            allowTransform: true,
        }, {
            width: 80,
            height: 24,
            marginX: 0,
            marginY: 0,
        }, 'scroll-card')!;

        const positions: IFloatDomLayout[] = [];
        const floatDom = findFloatDom(canvasFloatDomService, 'scroll-card')!;
        const subscription = floatDom.position$.subscribe((position) => {
            positions.push(position);
        });
        const before = positions[positions.length - 1];

        (fixture.scene as unknown as TestRenderScene).scrollTo(60, 42);
        const after = positions[positions.length - 1];

        expect(after).toEqual({
            ...before,
            startX: before.startX - 30,
            endX: before.endX - 30,
            startY: before.startY - 24,
            endY: before.endY - 24,
        });

        subscription.unsubscribe();
    });

    it('hides worksheet-scoped float doms when another sheet tab becomes active', async () => {
        const fixture = setup(TWO_SHEET_WORKBOOK_DATA);
        disposables.push(fixture);
        fixture.get(LifecycleService).stage = LifecycleStages.Rendered;
        const canvasFloatDomService = fixture.get(CanvasFloatDomService);

        fixture.manager.addFloatDomToPosition({
            componentKey: 'SheetScopedCard',
            initPosition: {
                startX: 76,
                startY: 30,
                endX: 176,
                endY: 70,
            },
            data: { label: 'Sheet scoped' },
            allowTransform: true,
        }, 'sheet-scoped-card')!;
        await Promise.resolve();

        expect(findFloatDom(canvasFloatDomService, 'sheet-scoped-card')).toBeDefined();

        (fixture.manager as unknown as {
            _syncFloatDomVisibilityForActiveSheet: (unitId: string, activeSubUnitId: string) => void;
        })._syncFloatDomVisibilityForActiveSheet('test', 'sheet2');

        expect(findFloatDom(canvasFloatDomService, 'sheet-scoped-card')).toBeUndefined();

        (fixture.manager as unknown as {
            _syncFloatDomVisibilityForActiveSheet: (unitId: string, activeSubUnitId: string) => void;
        })._syncFloatDomVisibilityForActiveSheet('test', 'sheet1');

        expect(findFloatDom(canvasFloatDomService, 'sheet-scoped-card')).toBeDefined();
    });
});

function findFloatDom(canvasFloatDomService: CanvasFloatDomService, id: string): IFloatDom | undefined {
    for (const [domId, floatDom] of canvasFloatDomService.domLayers) {
        if (domId === id) {
            return floatDom;
        }
    }
}

function createStage1FloatDomInfo() {
    return {
        runtimeMounted: false,
        runtimeStage: 'stage1',
        position$: {
            getValue: () => ({
                startX: 100,
                endX: 420,
                startY: 80,
                endY: 260,
            }),
        },
        rect: {
            left: 1000,
            top: 800,
            width: 320,
            height: 180,
        },
    };
}

describe('absolute chart consumers with a real no-grid render', () => {
    it('mounts initialized and late charts, keeps one real picked rect, and follows viewport geometry', () => {
        const drawing = createAbsoluteChart();
        drawing.transform = { ...drawing.transform, skewX: 0, skewY: 0, flipX: false };
        const bed = createChartDrawingTestBed(undefined, drawing);
        expect(bed.skeletons.getSkeleton('test', 'chart')).toBeUndefined();
        const info = bed.manager.getFloatDomInfo('child');
        expect(info).toBeDefined();
        const viewport = bed.render.scene.getMainViewport();
        const assertAligned = () => {
            const point = viewport.getAbsoluteVector(Vector2.FromArray([info!.rect.left, info!.rect.top]));
            const position = info!.position$.getValue();
            expect(position.startX).toBeCloseTo(point.x);
            expect(position.startY).toBeCloseTo(point.y);
            expect(bed.render.scene.pick(viewport.getAbsoluteVector(Vector2.FromArray([230, 190]))) === info!.rect).toBe(true);
        };
        assertAligned();
        bed.render.scene.transformByState({ scaleX: 1.5, scaleY: 1.5 });
        viewport.scrollToViewportPos({ viewportScrollX: 20, viewportScrollY: 30 });
        assertAligned();
        bed.drawingManager.addNotification([drawing]);
        expect(bed.manager.getFloatDomInfo('child')!.rect).toBe(info!.rect);
        expect(bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, { unitId: 'test', drawings: [createAbsoluteChart('late')] })).toBe(true);
        expect(bed.manager.getFloatDomInfo('late')).toBeDefined();
        expect(bed.skeletons.ensureSkeleton('test', 'chart')).toBeUndefined();
    });

    it('detaches and recreates chart runtimes across frozen GRID and back, then disposes the host', () => {
        const bed = createChartDrawingTestBed(undefined, createAbsoluteChart());
        const old = bed.manager.getFloatDomInfo('child');
        expect(old).toBeDefined();
        bed.activate('grid');
        expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
        expect(Boolean(findFloatDom(bed.get(CanvasFloatDomService), 'child'))).toBe(false);
        expect(bed.skeletons.getSkeleton('test', 'grid')).toBeDefined();
        expect(bed.workbook.getActiveSheet().getSheetId()).toBe('grid');
        expect(bed.workbook.getActiveSheet().getFreeze()).toEqual({ startRow: 4, startColumn: 4, xSplit: 2, ySplit: 2 });
        expect(bed.render.with(SheetSkeletonManagerService).getCurrentSkeleton()?.worksheet.getSheetId()).toBe('grid');
        expect(bed.render.scene.getViewport(SHEET_VIEWPORT_KEY.VIEW_MAIN_LEFT_TOP)!.isActive).toBe(true);
        expect(bed.render.scene.getMainViewport().left).toBeGreaterThan(0);
        bed.activate('chart');
        expect(bed.render.scene.getViewport(SHEET_VIEWPORT_KEY.VIEW_MAIN_LEFT_TOP)!.isActive).toBe(false);
        expect(bed.render.scene.getMainViewport().left).toBe(0);
        expect(bed.manager.getFloatDomInfo('child')!.rect).not.toBe(old!.rect);
        expect(Boolean(findFloatDom(bed.get(CanvasFloatDomService), 'child'))).toBe(true);
        expect(bed.skeletons.getSkeleton('test', 'chart')).toBeUndefined();
        bed.renders.removeRender('test');
        expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
        expect(Boolean(findFloatDom(bed.get(CanvasFloatDomService), 'child'))).toBe(false);
    });
});

it.each([
    { label: 'chart', drawingType: DrawingTypeEnum.DRAWING_CHART, resizeBehavior: 'free', defaultKeepRatio: false },
    { label: 'free-resize embed', drawingType: DrawingTypeEnum.DRAWING_DOM, resizeBehavior: 'free', defaultKeepRatio: false },
    { label: 'aspect-ratio embed', drawingType: DrawingTypeEnum.DRAWING_BLOCK, resizeBehavior: 'aspect-ratio', defaultKeepRatio: true },
])('keeps the $label resize lock after switching sheets and restores the host default on undo', ({ drawingType, resizeBehavior, defaultKeepRatio }) => {
    const chart = createAbsoluteChart('floating-object', 'grid');
    const drawing: ISheetFloatDom = {
        ...chart,
        drawingType,
        data: drawingType === DrawingTypeEnum.DRAWING_CHART ? chart.data : { version: 1, embedId: 'card', resizeBehavior },
    };
    const bed = createChartDrawingTestBed(undefined, drawing);
    bed.activate('grid');
    const rect = bed.manager.getFloatDomInfo(drawing.drawingId)!.rect;
    expect(rect.transformerConfig.keepRatio).toBe(defaultKeepRatio);

    const search = { unitId: drawing.unitId, subUnitId: drawing.subUnitId, drawingId: drawing.drawingId };
    bed.drawingManager.updateNotification([search]);
    expect(rect.transformerConfig.keepRatio).toBe(defaultKeepRatio);
    bed.drawingManager.refreshTransformNotification([bed.drawingManager.getDrawingByParam(search)!]);
    expect(rect.transformerConfig.keepRatio).toBe(defaultKeepRatio);

    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: drawing.unitId,
        drawings: [{ ...search, locks: { noChangeAspect: !defaultKeepRatio } }],
    })).toBe(true);
    expect(rect.transformerConfig.keepRatio).toBe(!defaultKeepRatio);

    bed.activate('chart');
    expect(bed.manager.getFloatDomInfo(search.drawingId)).toBeUndefined();
    bed.activate('grid');
    expect(bed.manager.getFloatDomInfo(search.drawingId)?.rect.transformerConfig.keepRatio).toBe(!defaultKeepRatio);

    expect(bed.commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
    expect(bed.manager.getFloatDomInfo(search.drawingId)?.rect.transformerConfig.keepRatio).toBe(defaultKeepRatio);
    expect(bed.commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
    expect(bed.manager.getFloatDomInfo(search.drawingId)?.rect.transformerConfig.keepRatio).toBe(!defaultKeepRatio);
});

it.each<{ label: string; drawingType: ISheetFloatDom['drawingType']; data: ISheetFloatDom['data'] }>([
    { label: 'chart', drawingType: DrawingTypeEnum.DRAWING_CHART, data: {} },
    { label: 'embedded FloatDOM', drawingType: DrawingTypeEnum.DRAWING_DOM, data: { version: 1, embedId: 'embed', resizeBehavior: 'free' } },
    { label: 'ordinary FloatDOM', drawingType: DrawingTypeEnum.DRAWING_BLOCK, data: {} },
])('applies a stored lock when creating and reusing a $label', ({ drawingType, data }) => {
    const drawing: ISheetFloatDom = {
        ...createAbsoluteChart('floating-object', 'grid'),
        drawingType,
        data,
        locks: { noChangeAspect: true },
    };
    const bed = createChartDrawingTestBed(undefined, drawing);
    bed.activate('grid');
    const getKeepRatio = () => bed.manager.getFloatDomInfo(drawing.drawingId)?.rect.transformerConfig?.keepRatio;
    expect(getKeepRatio()).toBe(true);
    bed.drawingManager.addNotification([drawing]);
    expect(getKeepRatio()).toBe(true);

    const addToRange = () => bed.manager.addFloatDomToRange(
        { startRow: 0, endRow: 1, startColumn: 0, endColumn: 1 },
        {
            componentKey: drawing.componentKey,
            initPosition: { startX: 0, startY: 0, endX: 0, endY: 0 },
            type: drawingType,
            data,
        },
        {},
        drawing.drawingId
    );
    addToRange();
    expect(getKeepRatio()).toBe(true);

    bed.manager.removeFloatDom(drawing.drawingId, false);
    expect(bed.manager.getFloatDomInfo(drawing.drawingId)).toBeUndefined();
    addToRange();
    expect(getKeepRatio()).toBe(true);
});

function makeAnchorEvent(type: string, offsetX: number, offsetY: number) {
    const evt = Object.assign(new PointerEvent(type, {
        bubbles: true,
        button: 0,
        clientX: offsetX,
        clientY: offsetY,
        pointerId: 1,
    }), {
        currentState: null,
        deviceType: DeviceType.Mouse,
        inputIndex: PointerInput.LeftClick,
        previousState: null,
    });
    Object.defineProperties(evt, {
        offsetX: { value: offsetX },
        offsetY: { value: offsetY },
    });
    return evt;
}

it('preserves aspect ratio locks across hide/show, retains chart move/resize flags, and enforces per-object Transformer corner resize', () => {
    const embed: ISheetFloatDom = {
        ...createAbsoluteChart('embed-aspect', 'grid'),
        drawingType: DrawingTypeEnum.DRAWING_BLOCK,
        data: { version: 1, embedId: 'card', resizeBehavior: 'aspect-ratio' },
        locks: { noChangeAspect: false },
    };
    const chart = createAbsoluteChart('chart-locked', 'grid');
    const bed = createChartDrawingTestBed(undefined, embed);
    expect(bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: 'test',
        drawings: [chart],
    })).toBe(true);
    bed.activate('grid');

    const embedSearch = { unitId: embed.unitId, subUnitId: embed.subUnitId, drawingId: embed.drawingId };
    const chartSearch = { unitId: chart.unitId, subUnitId: chart.subUnitId, drawingId: chart.drawingId };

    expect(bed.manager.getFloatDomInfo(embed.drawingId)!.rect.transformerConfig.keepRatio).toBe(false);

    // Hide then show rebuilds the FloatDOM rect and must preserve locks.noChangeAspect = false.
    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: embed.unitId,
        drawings: [{ ...embedSearch, hidden: true }],
    })).toBe(true);
    expect(bed.manager.getFloatDomInfo(embed.drawingId)).toBeUndefined();

    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: embed.unitId,
        drawings: [{ ...embedSearch, hidden: false }],
    })).toBe(true);
    const rebuiltEmbedRect = bed.manager.getFloatDomInfo(embed.drawingId)!.rect;
    expect(rebuiltEmbedRect.transformerConfig.keepRatio).toBe(false);

    // Chart preserves moveEnabled/resizeEnabled/rotateEnabled when locking aspect ratio.
    const chartRect = bed.manager.getFloatDomInfo(chart.drawingId)!.rect;
    chartRect.transformerConfig = { ...chartRect.transformerConfig, moveEnabled: false, resizeEnabled: false };
    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: chart.unitId,
        drawings: [{ ...chartSearch, locks: { noChangeAspect: true } }],
    })).toBe(true);
    expect(chartRect.transformerConfig.keepRatio).toBe(true);
    expect(chartRect.transformerConfig.moveEnabled).toBe(false);
    expect(chartRect.transformerConfig.resizeEnabled).toBe(false);
    expect(chartRect.transformerConfig.rotateEnabled).toBe(false);

    // Real engine-render Transformer corner resize enforces per-object keepRatio without touching shared transformer.keepRatio.
    chartRect.transformerConfig = { ...chartRect.transformerConfig, resizeEnabled: true };
    const transformer = bed.render.scene.getTransformerByCreate();
    expect(transformer.keepRatio).toBe(true);

    const dragRbAnchor = (rect: Rect, dx: number, dy: number) => {
        const controlGroup = bed.render.scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
        const rbAnchor = controlGroup.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))!;
        const startX = rect.left + rect.width;
        const startY = rect.top + rect.height;
        rbAnchor.onPointerDown$.emitEvent(makeAnchorEvent('pointerdown', startX, startY));
        bed.render.scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', startX + dx / 2, startY + dy / 2));
        bed.render.scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', startX + dx, startY + dy));
        bed.render.scene.onPointerUp$.emitEvent(makeAnchorEvent('pointerup', startX + dx, startY + dy));
    };

    const chartW0 = chartRect.width;
    const chartH0 = chartRect.height;
    transformer.clearControls();
    transformer.setSelectedControl(chartRect);
    dragRbAnchor(chartRect as Rect, 100, 10);
    expect(chartRect.width / chartRect.height).toBeCloseTo(chartW0 / chartH0, 2);

    const embedW0 = rebuiltEmbedRect.width;
    const embedH0 = rebuiltEmbedRect.height;
    transformer.clearControls();
    transformer.setSelectedControl(rebuiltEmbedRect);
    dragRbAnchor(rebuiltEmbedRect as Rect, 100, 10);
    expect(rebuiltEmbedRect.width / rebuiltEmbedRect.height).not.toBeCloseTo(embedW0 / embedH0, 1);
    expect(transformer.keepRatio).toBe(true);

    // Clearing lock on rebuilt aspect-ratio embed restores host default (true).
    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: embed.unitId,
        drawings: [{ ...embedSearch, locks: undefined }],
    })).toBe(true);
    expect(rebuiltEmbedRect.transformerConfig.keepRatio).toBe(true);
});

it('commits a real pointer move in viewport coordinates and cancels pending work on object or host removal', async () => {
    const drawing = createAbsoluteChart();
    drawing.transform = { ...drawing.transform, angle: 35 };
    const bed = createChartDrawingTestBed(undefined, drawing);
    const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
    const original = bed.drawings.getDrawingByParam(search)!;
    bed.render.scene.transformByState({ scaleX: 1.5, scaleY: 1.5 });
    const viewport = bed.render.scene.getMainViewport();
    viewport.scrollToViewportPos({ viewportScrollX: 20, viewportScrollY: 30 });
    const start = viewport.getAbsoluteVector(Vector2.FromArray([180, 160]));
    const begin = () => document.dispatchEvent(new CustomEvent(EMBED_FLOAT_DRAG_HANDLE_POINTER_DOWN_EVENT, { detail: {
        hostUnitId: 'test',
        hostAnchorId: 'child',
        pointerId: 1,
        clientX: start.x,
        clientY: start.y,
        button: 0,
    } }));
    const move = (type: string) => window.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: start.x + 60, clientY: start.y + 45 }));
    begin();
    move('pointermove');
    const info = bed.manager.getFloatDomInfo('child')!;
    expect(info.rect.left).toBeCloseTo(190);
    expect(info.rect.top).toBeCloseTo(150);
    move('pointerup');
    const changed = bed.drawings.getDrawingByParam(search)!;
    expect(changed.transform).toMatchObject({ ...original.transform, left: 190, top: 150 });
    expect(bed.drawingManager.getDrawingByParam(search)).toEqual(changed);
    expect(await bed.commandService.executeCommand(UndoCommand.id)).toBe(true);
    expect(bed.drawings.getDrawingByParam(search)).toEqual(original);
    expect(await bed.commandService.executeCommand(RedoCommand.id)).toBe(true);
    expect(bed.drawings.getDrawingByParam(search)).toEqual(changed);
    const saved = bed.save();
    begin();
    bed.activate('grid');
    move('pointermove');
    move('pointerup');
    expect(bed.drawings.getDrawingByParam(search)).toEqual(changed);
    const position = info.position$.getValue();
    viewport.scrollToViewportPos({ viewportScrollX: 40, viewportScrollY: 50 });
    bed.render.engine.resizeBySize(700, 500);
    expect(info.position$.getValue()).toEqual(position);
    bed.activate('chart');
    begin();
    expect(await bed.commandService.executeCommand(RemoveSheetDrawingCommand.id, { unitId: 'test', drawings: [search] })).toBe(true);
    move('pointermove');
    move('pointerup');
    expect(bed.drawings.getDrawingByParam(search)).toBeUndefined();
    expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
    bed.univer.dispose();
    const reopened = createChartDrawingTestBed(saved);
    expect(reopened.drawings.getDrawingByParam(search)).toEqual(changed);
});

it.each(['manager', 'render', 'unit'])('cancels pending pointer callbacks when the %s is disposed', (owner) => {
    const bed = createChartDrawingTestBed(undefined, createAbsoluteChart());
    const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
    const initial = bed.drawings.getDrawingByParam(search)!;
    const info = bed.manager.getFloatDomInfo('child')!;
    const position = info.position$.getValue();
    document.dispatchEvent(new CustomEvent(EMBED_FLOAT_DRAG_HANDLE_POINTER_DOWN_EVENT, { detail: {
        hostUnitId: 'test',
        hostAnchorId: 'child',
        pointerId: 1,
        clientX: 180,
        clientY: 160,
        button: 0,
    } }));
    if (owner === 'manager') {
        bed.manager.dispose();
    } else if (owner === 'render') {
        bed.renders.removeRender('test');
    } else {
        bed.get(IUniverInstanceService).disposeUnit('test');
    }
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 300, clientY: 250 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 300, clientY: 250 }));
    vi.advanceTimersByTime(1);
    expect(bed.manager.getFloatDomInfo('child')).toBeUndefined();
    expect(Boolean(findFloatDom(bed.get(CanvasFloatDomService), 'child'))).toBe(false);
    expect(info.position$.getValue()).toEqual(position);
    if (owner !== 'unit') {
        expect(bed.drawings.getDrawingByParam(search)).toEqual(initial);
    }
});

it.each([90, 30])('keeps the actual DOM wrapper and pointer commit aligned under Scene rotation %s', (sceneAngle) => {
    const drawing = createAbsoluteChart();
    drawing.transform = { ...drawing.transform, angle: 20, skewX: 0, skewY: 0, flipX: false };
    const bed = createChartDrawingTestBed(undefined, drawing);
    const scene = bed.render.scene;
    scene.transformByState({ scaleX: 1.5, scaleY: 1.5 });
    scene.transform = scene.transform.clone().translate(250, 40).rotate(sceneAngle);
    const viewport = scene.getMainViewport();
    viewport.scrollToViewportPos({ viewportScrollX: 20, viewportScrollY: 30 });
    const info = bed.manager.getFloatDomInfo('child')!;
    const assertWrapper = (centerX: number, centerY: number) => {
        const position = info.position$.getValue();
        // The actual chart host uses zero insets; FloatDom rotates this wrapper around its center.
        const layout = resolveFloatDomLayout(position, { wrapperInset: 0, contentInset: 0 });
        expect(layout.wrapper.width).toBeCloseTo(300);
        expect(layout.wrapper.height).toBeCloseTo(210);
        expect(position.endX - position.startX).toBeCloseTo(300);
        expect(position.endY - position.startY).toBeCloseTo(210);
        const center = viewport.getAbsoluteVector(Vector2.FromArray([centerX, centerY]));
        expect(layout.wrapper.left + layout.wrapper.width / 2).toBeCloseTo(center.x);
        expect(layout.wrapper.top + layout.wrapper.height / 2).toBeCloseTo(center.y);
        expect(position.rotate).toBeCloseTo(sceneAngle + 20);
        expect(scene.pick(center) === info.rect).toBe(true);
    };
    assertWrapper(250, 190);
    const start = viewport.getAbsoluteVector(Vector2.FromArray([250, 190]));
    const finish = viewport.getAbsoluteVector(Vector2.FromArray([290, 220]));
    document.dispatchEvent(new CustomEvent(EMBED_FLOAT_DRAG_HANDLE_POINTER_DOWN_EVENT, { detail: {
        hostUnitId: 'test',
        hostAnchorId: 'child',
        pointerId: 1,
        clientX: start.x,
        clientY: start.y,
        button: 0,
    } }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: finish.x, clientY: finish.y }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: finish.x, clientY: finish.y }));
    const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
    const committed = bed.drawings.getDrawingByParam(search)!.transform!;
    expect(committed).toMatchObject({ width: 200, height: 140, angle: 20 });
    expect(committed.left).toBeCloseTo(190);
    expect(committed.top).toBeCloseTo(150);
    expect(bed.drawingManager.getDrawingByParam(search)).toEqual(bed.drawings.getDrawingByParam(search));
    assertWrapper(290, 220);
    expect(bed.skeletons.ensureSkeleton('test', 'chart')).toBeUndefined();
});

it('applies an owner move constraint before pointerup and commits preview bounds with symmetric history', async () => {
    const parent = applySheetDrawingPlacement(createAbsoluteChart('parent'), {
        kind: SheetDrawingAnchorType.None,
        left: 100,
        top: 200,
        width: 300,
        height: 200,
    });
    const child = {
        ...applySheetDrawingPlacement(createAbsoluteChart('child'), {
            kind: SheetDrawingAnchorType.None,
            left: 140,
            top: 240,
            width: 100,
            height: 80,
        }),
        drawingType: DrawingTypeEnum.DRAWING_DOM,
    };
    child.transform = { ...child.transform, angle: 35 };
    const bed = createChartDrawingTestBed(undefined, parent);
    expect(await bed.commandService.executeCommand(InsertSheetDrawingCommand.id, { unitId: 'test', drawings: [child] })).toBe(true);
    const registration = bed.manager.registerMoveTransformConstraint((drawing, transform) => ({
        ...transform,
        left: Math.max(100, Math.min(transform.left!, 400 - drawing.transform!.width!)),
        top: Math.max(200, Math.min(transform.top!, 400 - drawing.transform!.height!)),
    }));
    onTestFinished(() => registration.dispose());
    const search = { unitId: 'test', subUnitId: 'chart', drawingId: 'child' };
    const original = bed.drawings.getDrawingByParam(search)!;
    bed.render.scene.transformByState({ scaleX: 1.5, scaleY: 1.5 });
    const viewport = bed.render.scene.getMainViewport();
    const start = viewport.getAbsoluteVector(Vector2.FromArray([160, 260]));
    const finish = viewport.getAbsoluteVector(Vector2.FromArray([470, 470]));
    document.dispatchEvent(new CustomEvent(EMBED_FLOAT_DRAG_HANDLE_POINTER_DOWN_EVENT, { detail: {
        hostUnitId: 'test',
        hostAnchorId: 'child',
        pointerId: 1,
        clientX: start.x,
        clientY: start.y,
        button: 0,
    } }));

    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: finish.x, clientY: finish.y }));

    const rect = bed.manager.getFloatDomInfo('child')!.rect;
    expect(rect.left).toBeCloseTo(300);
    expect(rect.top).toBeCloseTo(320);
    expect(rect.width).toBe(100);
    expect(rect.height).toBe(80);
    expect(bed.drawings.getDrawingByParam(search)).toEqual(original);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: finish.x, clientY: finish.y }));
    const changed = bed.drawings.getDrawingByParam(search)!;
    expect(changed.transform).toMatchObject({ left: 300, top: 320, width: 100, height: 80, angle: 35 });
    expect(await bed.commandService.executeCommand(UndoCommand.id)).toBe(true);
    expect(bed.drawings.getDrawingByParam(search)).toEqual(original);
    expect(await bed.commandService.executeCommand(RedoCommand.id)).toBe(true);
    expect(bed.drawings.getDrawingByParam(search)).toEqual(changed);
});

it.each([
    { grabbed: 'unlocked', handle: 'RB', remote: 'none', locked: true },
    { grabbed: 'locked', handle: 'RB', remote: 'none', locked: true },
    { grabbed: 'locked', handle: 'RB', remote: 'unlock midway', locked: false },
    { grabbed: 'locked', handle: 'RB', remote: 'unlock before release', locked: false },
    { grabbed: 'locked', handle: 'RB', remote: 'unlock then undo', locked: true },
    { grabbed: 'locked', handle: 'RM', remote: 'unlock midway', locked: false },
    { grabbed: 'locked', handle: 'RM', remote: 'unlock before release', locked: false },
    { grabbed: 'unlocked', handle: 'RB', remote: 'move midway', locked: true },
])('persists a mixed resize from $grabbed $handle with remote edit "$remote"', ({ grabbed, handle, remote, locked }) => {
    const drawingA: ISheetFloatDom = {
        ...applySheetDrawingPlacement(createAbsoluteChart('drawing-a', 'grid'), {
            kind: SheetDrawingAnchorType.None,
            left: 50,
            top: 50,
            width: 200,
            height: 140,
        }),
        locks: { noChangeAspect: true },
    };
    const drawingB: ISheetFloatDom = {
        ...applySheetDrawingPlacement(createAbsoluteChart('drawing-b', 'grid'), {
            kind: SheetDrawingAnchorType.None,
            left: 320,
            top: 50,
            width: 200,
            height: 140,
        }),
        locks: { noChangeAspect: false },
    };
    const bed = createChartDrawingTestBed({
        id: 'test',
        name: 'Mixed lock multi-select',
        appVersion: 'test',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['grid'],
        sheets: {
            grid: { id: 'grid', name: 'Grid', type: SheetTypes.GRID, rowCount: 50, columnCount: 20, zoomRatio: 1 },
        },
    }, drawingA);
    expect(bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: 'test',
        drawings: [drawingB],
    })).toBe(true);
    bed.activate('grid');

    const rectA = bed.manager.getFloatDomInfo('drawing-a')!.rect as Rect;
    const rectB = bed.manager.getFloatDomInfo('drawing-b')!.rect as Rect;
    const transformer = bed.render.scene.getTransformerByCreate();
    transformer.clearControls();
    transformer.setSelectedControl(rectA);
    transformer.setSelectedControl(rectB);

    const grabbedRect = grabbed === 'locked' ? rectA : rectB;
    const controlGroup = bed.render.scene.getObject(`__SpreadsheetTransformer___${grabbedRect.oKey}`) as Group;
    const anchor = controlGroup.getObjects().find((o) => o.oKey.includes(`__SpreadsheetTransformerResize${handle}__`))!;
    const startX = grabbedRect.left + grabbedRect.width;
    const startY = grabbedRect.top + grabbedRect.height * (handle === 'RM' ? 0.5 : 1);
    const applyRemote = (op: IDrawingJsonUndo1, undo = false) => {
        expect(bed.commandService.syncExecuteCommand(SetDrawingApplyMutation.id, {
            unitId: drawingA.unitId,
            subUnitId: drawingA.subUnitId,
            op: undo ? op.undo : op.redo,
            objects: op.objects,
            type: DrawingApplyType.UPDATE,
        }, { fromCollab: true })).toBe(true);
    };
    const unlock = bed.drawings.getBatchUpdateOp([{ ...drawingA, locks: { noChangeAspect: false } }]);
    anchor.onPointerDown$.emitEvent(makeAnchorEvent('pointerdown', startX, startY));
    bed.render.scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', startX + 40, startY + 4));
    if (remote === 'unlock midway') {
        applyRemote(unlock);
    } else if (remote === 'move midway') {
        const moved = applySheetDrawingPlacement(drawingB, {
            kind: SheetDrawingAnchorType.None,
            left: 350,
            top: 50,
            width: 200,
            height: 140,
        });
        applyRemote(bed.drawings.getBatchUpdateOp([moved]));
    }
    bed.render.scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', startX + 80, startY + 8));
    if (remote === 'unlock before release' || remote === 'unlock then undo') {
        applyRemote(unlock);
        if (remote === 'unlock then undo') {
            applyRemote(unlock, true);
        }
    }
    bed.render.scene.onPointerUp$.emitEvent(makeAnchorEvent('pointerup', startX + 80, startY + 8));

    const saved = bed.save();
    const savedResource = JSON.parse(saved.resources!.find((item) => item.name === 'SHEET_DRAWING_PLUGIN')!.data) as Record<string, { data: Record<string, ISheetFloatDom> }>;
    const a = savedResource.grid.data['drawing-a'];
    const b = savedResource.grid.data['drawing-b'];
    expect(a.locks?.noChangeAspect).toBe(locked);
    expect(b.locks?.noChangeAspect).toBe(false);
    expect(a.transform!.width).toBeCloseTo(280, 1);
    expect(b.transform!.width).toBeCloseTo(280, 1);
    expect(b.transform!.left).toBeCloseTo(remote === 'move midway' ? 350 : 320, 1);
    const freeHeight = handle === 'RM' ? 140 : 148;
    expect(a.transform!.height).toBeCloseTo(locked ? 196 : freeHeight, 1);
    expect(b.transform!.height).toBeCloseTo(freeHeight, 1);
});

it('preserves a custom Sheet FloatDOM render object factory keepRatio=false default across drag and lock undo', async () => {
    const bed = createChartDrawingTestBed({
        id: 'test',
        name: 'Custom FloatDOM factory',
        appVersion: 'test',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['grid'],
        sheets: {
            grid: { id: 'grid', name: 'Grid', type: SheetTypes.GRID, rowCount: 50, columnCount: 20, zoomRatio: 1 },
        },
    });
    const factoryDisposable = bed.manager.registerRenderObjectFactory(DrawingTypeEnum.DRAWING_DOM, ({ key, config }) => {
        const rect = new Rect(key, config);
        rect.transformerConfig = { ...rect.transformerConfig, keepRatio: false };
        return rect;
    });
    onTestFinished(() => factoryDisposable.dispose());

    const customDom: ISheetFloatDom = {
        ...applySheetDrawingPlacement(createAbsoluteChart('custom-dom', 'grid'), {
            kind: SheetDrawingAnchorType.None,
            left: 50,
            top: 50,
            width: 200,
            height: 140,
        }),
        drawingType: DrawingTypeEnum.DRAWING_DOM,
        data: { kind: 'custom-widget' },
    };
    expect(bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: 'test',
        drawings: [customDom],
    })).toBe(true);
    bed.activate('grid');

    const rect = bed.manager.getFloatDomInfo('custom-dom')!.rect as Rect;
    expect(rect.transformerConfig?.keepRatio).toBe(false);

    const transformer = bed.render.scene.getTransformerByCreate();
    transformer.clearControls();
    transformer.setSelectedControl(rect);
    const controlGroup = bed.render.scene.getObject(`__SpreadsheetTransformer___${rect.oKey}`) as Group;
    const rbAnchor = controlGroup.getObjects().find((o) => o.oKey.includes('__SpreadsheetTransformerResizeRB__'))!;
    const startX = rect.left + rect.width;
    const startY = rect.top + rect.height;
    rbAnchor.onPointerDown$.emitEvent(makeAnchorEvent('pointerdown', startX, startY));
    bed.render.scene.onPointerMove$.emitEvent(makeAnchorEvent('pointermove', startX + 80, startY + 8));
    bed.render.scene.onPointerUp$.emitEvent(makeAnchorEvent('pointerup', startX + 80, startY + 8));

    const search = { unitId: 'test', subUnitId: 'grid', drawingId: 'custom-dom' };
    expect(bed.drawings.getDrawingByParam(search)!.transform!.width).toBeCloseTo(280, 1);
    expect(bed.drawings.getDrawingByParam(search)!.transform!.height).toBeCloseTo(148, 1);

    expect(bed.commandService.syncExecuteCommand(SetSheetDrawingCommand.id, {
        unitId: 'test',
        drawings: [{ ...search, locks: { noChangeAspect: true } }],
    })).toBe(true);
    expect(rect.transformerConfig?.keepRatio).toBe(true);

    expect(await bed.commandService.executeCommand(UndoCommand.id)).toBe(true);
    expect(rect.transformerConfig?.keepRatio).toBe(false);
});
