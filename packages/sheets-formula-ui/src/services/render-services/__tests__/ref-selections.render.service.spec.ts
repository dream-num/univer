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

import type { IDisposable, IWorkbookData, Workbook } from '@univerjs/core';
import type { IPointerEvent, IRenderContext } from '@univerjs/engine-render';
import type { ISelectionWithStyle } from '@univerjs/sheets';
import {
    IContextService,
    ILogService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Plugin,
    RANGE_TYPE,
    SheetTypes,
    toDisposable,
    Tools,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    CanvasColorService,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
    SHEET_VIEWPORT_KEY,
    Spreadsheet,
    Viewport,
} from '@univerjs/engine-render';
import {
    IRefSelectionsService,
    REF_SELECTIONS_ENABLED,
    RefSelectionsService,
    SelectionMoveType,
    SELECTIONS_ENABLED,
    SheetInterceptorService,
    SheetSkeletonService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import {
    MOBILE_EXPANDING_SELECTION,
    MobileSelectionControl,
    SHEET_VIEW_KEY,
    SheetSkeletonManagerService,
} from '@univerjs/sheets-ui';
import {
    IPlatformService,
    IShortcutService,
    IUIRuntimeScopeService,
    PlatformService,
    ShortcutService,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { MobileRefSelectionsRenderService } from '../mobile-ref-selections.render.service';
import { RefSelectionsRenderService } from '../ref-selections.render.service';

describe('RefSelectionsRenderService additive modifiers with real render providers', () => {
    let univer: Univer;

    beforeEach(() => {
        vi.useFakeTimers();
        // Only the unavailable canvas backend is substituted.
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return { canvas: this, setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D;
        });
        univer = new Univer();
        const injector = univer.__getInjector();
        injector.get(LocaleService).setLocale(LocaleType.EN_US);
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([SheetSkeletonService]);
        injector.add([SheetInterceptorService]);
        injector.add([SheetsSelectionsService]);
        injector.add([IRefSelectionsService, { useClass: RefSelectionsService }]);
        injector.add([IPlatformService, { useClass: PlatformService }]);
        injector.add([IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }]);
        injector.add([IShortcutService, { useClass: ShortcutService }]);
        injector.get(SheetSkeletonService);
        injector.get(SheetInterceptorService);
        injector.get(IRenderManagerService).registerRenderModule(UniverInstanceType.UNIVER_SHEET, [SheetSkeletonManagerService]);
    });

    afterEach(() => {
        vi.clearAllTimers();
        univer.dispose();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it.each([undefined, 'mouse', 'touch', 'pen'])('preserves ordinary Grid references with pointer %s and restricts expression input to a mouse', (pointerType) => {
        const injector = univer.__getInjector();
        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'chart-refs',
            sheetOrder: ['chart', 'grid'],
            sheets: { chart: { id: 'chart', type: SheetTypes.CHART }, grid: { id: 'grid', rowCount: 20, columnCount: 10 } },
        });
        const renderManager = injector.get(IRenderManagerService);
        const render = renderManager.createRender(workbook.getUnitId());
        render.engine.resizeBySize(800, 600);
        injector.createInstance(Viewport, SHEET_VIEWPORT_KEY.VIEW_MAIN, render.scene, { left: 0, top: 0, right: 0, bottom: 0 });
        const spreadsheet = new Spreadsheet(SHEET_VIEW_KEY.MAIN);
        render.mainComponent = spreadsheet;
        render.components.set(SHEET_VIEW_KEY.MAIN, spreadsheet);
        render.scene.addObject(spreadsheet);
        const manager = render.with(SheetSkeletonManagerService);
        manager.setCurrent({ sheetId: 'chart' });
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [RefSelectionsRenderService]);
        const service = render.with(RefSelectionsRenderService);
        injector.get(IContextService).setContextValue(SELECTIONS_ENABLED, true);
        injector.get(IContextService).setContextValue(REF_SELECTIONS_ENABLED, true);
        service.enableSelectionChanging();
        let expressionPointer: ReturnType<RefSelectionsRenderService['getPointerSelectionModifiers']>;
        const subscription = service.selectionMoveStart$.subscribe(() => {
            expressionPointer = service.getPointerSelectionModifiers();
        });
        onTestFinished(() => subscription.unsubscribe());
        const event = { offsetX: 140, offsetY: 100, button: 0, buttons: 1, ...(pointerType ? { pointerType } : {}) } as IPointerEvent;
        spreadsheet.onPointerDown$.emitEvent(event);
        expect(service.getSelectionControls()).toHaveLength(0);
        workbook.setActiveSheet(workbook.getSheetBySheetId('grid')!);
        manager.setCurrent({ sheetId: 'grid' });
        const cell = manager.getCurrentSkeleton()!.getNoMergeCellWithCoordByIndex(2, 2);
        const gridEvent = { ...event, offsetX: (cell.startX + cell.endX) / 2, offsetY: (cell.startY + cell.endY) / 2 };
        spreadsheet.onPointerDown$.emitEvent(gridEvent);
        render.scene.onPointerUp$.emitEvent(gridEvent);
        expect(service.getSelectionControls()).toHaveLength(1);
        expect(injector.get(IRefSelectionsService).getWorkbookSelections(workbook.getUnitId()).getCurrentSelections()[0]?.range).toMatchObject({
            startRow: 2,
            endRow: 2,
            startColumn: 2,
            endColumn: 2,
        });
        expect(Boolean(expressionPointer)).toBe(!pointerType || pointerType === 'mouse');
        expect(service.getPointerSelectionModifiers()).toBeUndefined();
        workbook.setActiveSheet(workbook.getSheetBySheetId('chart')!);
        manager.setCurrent({ sheetId: 'chart' });
        expect(service.getSelectionControls()).toHaveLength(0);
        spreadsheet.onPointerDown$.emitEvent(event);
        expect(service.getSelectionControls()).toHaveLength(0);
    });

    for (const isMac of [false, true]) {
        for (const drag of [false, true]) {
            for (const remainLast of [false, true]) {
                for (const modifier of ['none', 'ctrlKey', 'metaKey'] as const) {
                    it(`keeps reference ownership with ${modifier}, Mac ${isMac}, drag ${drag}, remain-last ${remainLast}`, () => {
                        const injector = univer.__getInjector();
                        vi.spyOn(injector.get(IPlatformService), 'isMac', 'get').mockReturnValue(isMac);
                        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
                            id: 'ref-modifiers',
                            name: 'Reference modifiers',
                            sheetOrder: ['sheet1'],
                            sheets: { sheet1: { id: 'sheet1', name: 'Sheet 1', rowCount: 20, columnCount: 10, cellData: {} } },
                        });
                        const renderManager = injector.get(IRenderManagerService);
                        const render = renderManager.createRender(workbook.getUnitId());
                        render.engine.resizeBySize(800, 600);
                        injector.createInstance(Viewport, SHEET_VIEWPORT_KEY.VIEW_MAIN, render.scene, { left: 0, top: 0, right: 0, bottom: 0 });
                        const spreadsheet = new Spreadsheet(SHEET_VIEW_KEY.MAIN);
                        render.mainComponent = spreadsheet;
                        render.components.set(SHEET_VIEW_KEY.MAIN, spreadsheet);
                        render.scene.addObject(spreadsheet);
                        const skeletonManager = render.with(SheetSkeletonManagerService);
                        skeletonManager.setCurrent({ sheetId: 'sheet1' });
                        renderManager.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [RefSelectionsRenderService]);
                        const service = render.with(RefSelectionsRenderService);
                        service.setRemainLastEnabled(remainLast);
                        injector.get(IContextService).setContextValue(SELECTIONS_ENABLED, true);
                        injector.get(IContextService).setContextValue(REF_SELECTIONS_ENABLED, true);
                        service.enableSelectionChanging();
                        const skeleton = skeletonManager.getCurrentSkeleton()!;
                        const initialSelections = [
                            createSelection(0, 0),
                            createSelection(1, 1),
                        ];
                        service.resetSelectionsByModelData(initialSelections);
                        injector.get(IRefSelectionsService).setSelections(workbook.getUnitId(), 'sheet1', initialSelections);
                        expect(service.getSelectionControls()).toHaveLength(2);

                        const cell = skeleton.getNoMergeCellWithCoordByIndex(2, 2);
                        const event = {
                            offsetX: (cell.startX + cell.endX) / 2,
                            offsetY: (cell.startY + cell.endY) / 2,
                            button: 0,
                            buttons: 1,
                            ...(modifier !== 'none' ? { [modifier]: true } : {}),
                        } as IPointerEvent;
                        spreadsheet.onPointerDown$.emitEvent(event);
                        if (drag) {
                            const endCell = skeleton.getNoMergeCellWithCoordByIndex(3, 3);
                            render.scene.onPointerMove$.emitEvent({
                                ...event,
                                offsetX: (endCell.startX + endCell.endX) / 2,
                                offsetY: (endCell.startY + endCell.endY) / 2,
                            });
                        }
                        render.scene.onPointerUp$.emitEvent(event);

                        const selections = injector.get(IRefSelectionsService)
                            .getWorkbookSelections(workbook.getUnitId())
                            .getCurrentSelections();
                        const ranges = selections.map(({ range }) => ({
                            startRow: range.startRow,
                            startColumn: range.startColumn,
                            endRow: range.endRow,
                            endColumn: range.endColumn,
                        }));
                        const target = { startRow: 2, startColumn: 2, endRow: drag ? 3 : 2, endColumn: drag ? 3 : 2 };
                        if (modifier !== (isMac ? 'metaKey' : 'ctrlKey')) {
                            expect(ranges).toEqual(remainLast
                                ? [
                                    { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 },
                                    target,
                                ]
                                : [target]);
                        } else {
                            expect(ranges).toEqual([
                                { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 },
                                { startRow: 1, startColumn: 1, endRow: 1, endColumn: 1 },
                                target,
                            ]);
                        }
                        expect(service.getSelectionControls()).toHaveLength(ranges.length);
                    });
                }
            }
        }
    }
});

function createTestEvent<TEvent, TState = { stopPropagation: () => void }>() {
    const handlers = new Set<(evt: TEvent, state: TState) => void>();
    return {
        subscribeEvent(handler: (evt: TEvent, state: TState) => void): IDisposable {
            handlers.add(handler);
            const dispose = () => handlers.delete(handler);
            return { dispose, unsubscribe: dispose } as unknown as IDisposable;
        },
        emit(evt: TEvent, state: TState): void {
            for (const handler of handlers) {
                handler(evt, state);
            }
        },
    };
}

function createFakeEngine() {
    return {
        width: 800,
        height: 600,
        beginFrame$: new Subject<void>(),
        endFrame$: new Subject<unknown>(),
        renderFrameTimeMetric$: new Subject<[string, number]>(),
        renderFrameTags$: new Subject<[string, unknown]>(),
        runRenderLoop: (cb: () => void) => cb(),
        stopRenderLoop: () => undefined,
    };
}

function createFakeViewport(viewportKey: string, options: { canvasWidth: number; canvasHeight: number }) {
    return {
        viewportKey,
        viewportScrollX: 0,
        viewportScrollY: 0,
        scrollX: 0,
        scrollY: 0,
        isActive: true,
        left: 0,
        top: 0,
        width: options.canvasWidth,
        height: options.canvasHeight,
        marginLeft: 0,
        marginTop: 0,
        onScrollAfter$: createTestEvent<unknown>(),
        onScrollByBar$: createTestEvent<unknown>(),
        limitedScroll: () => ({ isLimitedX: false, isLimitedY: false }),
        scrollToViewportPos: ({ viewportScrollX, viewportScrollY }: { viewportScrollX: number; viewportScrollY: number }) => {
            return { viewportScrollX, viewportScrollY };
        },
        updateScrollVal: () => undefined,
        scrollByViewportDeltaVal: () => true,
        transViewportScroll2ScrollValue: (x: number, y: number) => ({ x, y }),
        transScroll2ViewportScrollValue: (x: number, y: number) => ({ x, y }),
        enable: () => undefined,
        disable: () => undefined,
        setMargin: () => undefined,
        setViewportSize: () => undefined,
        setPadding: () => undefined,
        resetPadding: () => undefined,
        resizeWhenFreezeChange: () => undefined,
        calcViewportInfo: () => ({ viewBound: null }),
        getScrollBar: () => null,
    };
}

function createFakeScene(viewportMap: Map<unknown, ReturnType<typeof createFakeViewport>>, engine: ReturnType<typeof createFakeEngine>) {
    const layers = new Map<number, unknown>();
    const scene = {
        scaleX: 1,
        scaleY: 1,
        onMouseWheel$: createTestEvent<unknown>(),
        onTransformChange$: createTestEvent<unknown>(),
        onPointerMove$: createTestEvent<unknown>(),
        onPointerUp$: createTestEvent<unknown>(),
        addObjects: (objects: Array<{ parent?: unknown }>) => {
            for (const object of objects) {
                object.parent = scene;
            }
        },
        addObject: (object: { parent?: unknown }) => {
            object.parent = scene;
        },
        removeObject: () => undefined,
        addLayer: (layer: { zIndex?: number }) => {
            if (typeof layer.zIndex === 'number') {
                layers.set(layer.zIndex, layer);
            }
        },
        findLayerByZIndex: (zIndex: number) => layers.get(zIndex) ?? null,
        disableObjectsEvent: () => undefined,
        enableObjectsEvent: () => undefined,
        enableLayerCache: () => undefined,
        makeDirty: () => undefined,
        getViewport: (key: unknown) => viewportMap.get(key) ?? null,
        getMainViewport: () => viewportMap.get(SHEET_VIEWPORT_KEY.VIEW_MAIN)!,
        getViewports: () => Array.from(viewportMap.values()),
        getActiveViewportByCoord: () => viewportMap.get(SHEET_VIEWPORT_KEY.VIEW_MAIN) ?? null,
        findViewportByPosToScene: () => viewportMap.get(SHEET_VIEWPORT_KEY.VIEW_MAIN) ?? null,
        getViewportScrollXY: (viewport: { viewportScrollX: number; viewportScrollY: number }) => ({ x: viewport.viewportScrollX, y: viewport.viewportScrollY }),
        getParent: () => ({ classType: 'SCENE' }),
        getTransformer: () => ({
            clearSelectedObjects: () => undefined,
        }),
        getCoordRelativeToViewport: (vec: { x?: number; y?: number } | number[]) => ({
            x: Array.isArray(vec) ? vec[0] : vec.x ?? 0,
            y: Array.isArray(vec) ? vec[1] : vec.y ?? 0,
        }),
        getScrollXYInfoByViewport: (_coords: unknown, viewport?: { viewportScrollX: number; viewportScrollY: number } | null) => ({ x: viewport?.viewportScrollX ?? 0, y: viewport?.viewportScrollY ?? 0 }),
        getAncestorScale: () => ({ scaleX: scene.scaleX, scaleY: scene.scaleY }),
        setCursor: () => undefined,
        resetCursor: () => undefined,
        getEngine: () => engine,
        transformByState: () => undefined,
        scale: (x: number, y: number) => {
            scene.scaleX = x;
            scene.scaleY = y;
        },
    };
    return scene;
}

function createFakeSkeleton(options?: {
    getLocation?: () => [string, string];
    worksheet?: {
        getFreeze: () => { startRow: number; startColumn: number; xSplit: number; ySplit: number };
        getRowCount: () => number;
        getColumnCount: () => number;
        getSheetId: () => string;
        getCellInfoInMergeData: (row: number, col: number) => {
            startRow: number;
            startColumn: number;
            endRow: number;
            endColumn: number;
            isMerged: boolean;
            isMergedMainCell: boolean;
        };
    };
}) {
    const rowHeight = 20;
    const colWidth = 100;
    return {
        rowHeaderWidth: 46,
        columnHeaderHeight: 20,
        rowHeaderWidthAndMarginLeft: 46,
        columnHeaderHeightAndMarginTop: 20,
        getCellWithCoordByIndex: (row: number, col: number) => ({
            startRow: row,
            endRow: row,
            startColumn: col,
            endColumn: col,
            actualRow: row,
            actualColumn: col,
            isMerged: false,
            isMergedMainCell: false,
            startX: col * colWidth,
            startY: row * rowHeight,
            endX: (col + 1) * colWidth,
            endY: (row + 1) * rowHeight,
            mergeInfo: {
                startRow: row,
                endRow: row,
                startColumn: col,
                endColumn: col,
                startX: col * colWidth,
                startY: row * rowHeight,
                endX: (col + 1) * colWidth,
                endY: (row + 1) * rowHeight,
            },
        }),
        getNoMergeCellWithCoordByIndex: (row: number, col: number) => ({
            startX: col * colWidth,
            startY: row * rowHeight,
            endX: (col + 1) * colWidth,
            endY: (row + 1) * rowHeight,
        }),
        getCellIndexByOffset: (x: number, y: number) => ({
            row: Math.max(0, Math.floor(y / rowHeight)),
            column: Math.max(0, Math.floor(x / colWidth)),
        }),
        getCellByOffset: (x: number, y: number) => {
            const row = Math.max(0, Math.floor(y / rowHeight));
            const column = Math.max(0, Math.floor(x / colWidth));
            return {
                startRow: row,
                endRow: row,
                startColumn: column,
                endColumn: column,
                actualRow: row,
                actualColumn: column,
                isMerged: false,
                isMergedMainCell: false,
            };
        },
        getColumnCount: () => 20,
        getRowCount: () => 20,
        expandRangeByMerge: <TRange>(range: TRange) => range,
        getLocation: options?.getLocation ?? (() => ['test', 'sheet1'] as [string, string]),
        worksheet: options?.worksheet ?? {
            getFreeze: () => ({ startRow: 0, startColumn: 0, xSplit: 0, ySplit: 0 }),
            getRowCount: () => 20,
            getColumnCount: () => 20,
            getSheetId: () => 'sheet1',
            getCellInfoInMergeData: (row: number, col: number) => ({
                startRow: row,
                startColumn: col,
                endRow: row,
                endColumn: col,
                isMerged: false,
                isMergedMainCell: false,
            }),
        },
    };
}

const WORKBOOK_DATA: IWorkbookData = {
    id: 'test',
    appVersion: '3.0.0-alpha',
    locale: LocaleType.EN_US,
    name: '',
    sheetOrder: ['sheet1', 'sheet2'],
    styles: {},
    sheets: {
        sheet1: {
            id: 'sheet1',
            name: 'Sheet1',
            rowCount: 20,
            columnCount: 20,
            cellData: {},
        },
        sheet2: {
            id: 'sheet2',
            name: 'Sheet2',
            rowCount: 20,
            columnCount: 20,
            cellData: {},
        },
    },
};

class TestShortcutService {
    forceEscape(): IDisposable {
        return toDisposable(() => undefined);
    }
}

class TestSheetSkeletonManagerService {
    private readonly _currentSkeleton$ = new BehaviorSubject<unknown>(null);
    readonly currentSkeleton$ = this._currentSkeleton$.asObservable();
    private _currentParam: unknown;

    emitCurrentSkeleton(param: unknown): void {
        this._currentParam = param;
        this._currentSkeleton$.next(param);
    }

    getCurrentParam(): unknown {
        return this._currentParam;
    }

    getCurrentSkeleton() {
        return (this._currentParam as { skeleton?: unknown } | null)?.skeleton ?? null;
    }

    getSkeletonParam() {
        return this._currentParam;
    }
}

function createSelection(startRow: number, startColumn: number): ISelectionWithStyle {
    return {
        range: {
            startRow,
            endRow: startRow,
            startColumn,
            endColumn: startColumn,
            rangeType: RANGE_TYPE.NORMAL,
        },
        primary: {
            startRow,
            endRow: startRow,
            startColumn,
            endColumn: startColumn,
            actualRow: startRow,
            actualColumn: startColumn,
            isMerged: false,
            isMergedMainCell: false,
        },
        style: null,
    };
}

function createRefSelectionTestBed(mobile = false) {
    const univer = new Univer();
    const injector = univer.__getInjector();

    class TestPlugin extends Plugin {
        static override pluginName = 'ref-selection-render-test-plugin';
        static override type = UniverInstanceType.UNIVER_SHEET;

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }

        override onStarting(): void {
            this._injector.add([SheetsSelectionsService]);
            this._injector.add([IRefSelectionsService, { useClass: RefSelectionsService }]);
            this._injector.add([IPlatformService, { useClass: PlatformService }]);
            this._injector.add([IShortcutService, { useClass: TestShortcutService as never }]);
            this._injector.add([SheetSkeletonManagerService, { useClass: TestSheetSkeletonManagerService as never }]);
        }
    }

    univer.registerPlugin(TestPlugin);
    const workbook = univer.createUnit<IWorkbookData, Workbook>(
        UniverInstanceType.UNIVER_SHEET,
        Tools.deepClone(WORKBOOK_DATA)
    );

    injector.get(IUniverInstanceService).focusUnit(workbook.getUnitId());
    const localeService = injector.get(LocaleService);
    localeService.setLocale(LocaleType.EN_US);
    injector.get(ILogService).setLogLevel(LogLevel.SILENT);
    const contextService = injector.get(IContextService);
    contextService.setContextValue(SELECTIONS_ENABLED, true);
    contextService.setContextValue(REF_SELECTIONS_ENABLED, true);

    const engine = createFakeEngine();
    const viewportMap = new Map<unknown, ReturnType<typeof createFakeViewport>>();
    const viewportKeys = [
        SHEET_VIEWPORT_KEY.VIEW_MAIN,
        SHEET_VIEWPORT_KEY.VIEW_MAIN_LEFT_TOP,
        SHEET_VIEWPORT_KEY.VIEW_MAIN_LEFT,
        SHEET_VIEWPORT_KEY.VIEW_MAIN_TOP,
    ];
    for (const viewportKey of viewportKeys) {
        viewportMap.set(viewportKey, createFakeViewport(viewportKey, { canvasWidth: engine.width, canvasHeight: engine.height }));
    }

    const scene = createFakeScene(viewportMap, engine);
    const components = new Map<unknown, unknown>();
    components.set(SHEET_VIEW_KEY.ROW, { zIndex: 2, onPointerDown$: createTestEvent<unknown>(), dispose: () => undefined });
    components.set(SHEET_VIEW_KEY.COLUMN, { zIndex: 2, onPointerDown$: createTestEvent<unknown>(), dispose: () => undefined });
    components.set(SHEET_VIEW_KEY.LEFT_TOP, { onPointerDown$: createTestEvent<unknown>(), dispose: () => undefined });
    const mainComponent = {
        zIndex: 1,
        onPointerDown$: createTestEvent<unknown>(),
        onPointerUp$: createTestEvent<unknown>(),
        makeForceDirty: () => undefined,
    };
    const context = {
        unitId: workbook.getUnitId(),
        unit: workbook,
        type: UniverInstanceType.UNIVER_SHEET,
        engine,
        scene,
        mainComponent,
        components,
        isMainScene: true,
        activated$: new BehaviorSubject(true),
        activate: () => undefined,
        deactivate: () => undefined,
    } as unknown as IRenderContext<Workbook>;
    const skeleton = createFakeSkeleton();
    const skeletonManager = injector.get(SheetSkeletonManagerService) as unknown as TestSheetSkeletonManagerService;
    const service = mobile
        ? injector.createInstance(MobileRefSelectionsRenderService, context)
        : injector.createInstance(RefSelectionsRenderService, context);

    skeletonManager.emitCurrentSkeleton({
        unitId: workbook.getUnitId(),
        sheetId: 'sheet1',
        skeleton,
    });

    return {
        univer,
        injector,
        workbook,
        service,
        scene,
        mainComponent,
        rowHeader: components.get(SHEET_VIEW_KEY.ROW) as { onPointerDown$: ReturnType<typeof createTestEvent<unknown>> },
        columnHeader: components.get(SHEET_VIEW_KEY.COLUMN) as { onPointerDown$: ReturnType<typeof createTestEvent<unknown>> },
        leftTop: components.get(SHEET_VIEW_KEY.LEFT_TOP) as { onPointerDown$: ReturnType<typeof createTestEvent<unknown>> },
        skeleton,
        skeletonManager,
        contextService,
        refSelectionsService: injector.get(IRefSelectionsService),
    };
}

describe('RefSelectionsRenderService', () => {
    const disposables: Array<ReturnType<typeof createRefSelectionTestBed>> = [];

    afterEach(() => {
        while (disposables.length > 0) {
            disposables.pop()!.univer.dispose();
        }
    });

    it('renders formula reference selections from the ref selection model', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service, refSelectionsService, workbook } = testBed;

        refSelectionsService.setSelections(workbook.getUnitId(), 'sheet1', [
            createSelection(1, 1),
            createSelection(2, 2),
        ], SelectionMoveType.ONLY_SET);

        expect(service.getSelectionControls()).toHaveLength(2);
        expect(service.getSelectionDataWithStyle()).toEqual([
            expect.objectContaining({
                rangeWithCoord: expect.objectContaining({
                    unitId: workbook.getUnitId(),
                    sheetId: 'sheet1',
                    startRow: 1,
                    startColumn: 1,
                }),
            }),
            expect.objectContaining({
                rangeWithCoord: expect.objectContaining({
                    unitId: workbook.getUnitId(),
                    sheetId: 'sheet1',
                    startRow: 2,
                    startColumn: 2,
                }),
            }),
        ]);

        service.clearLastSelection();
        expect(service.getSelectionControls()).toHaveLength(1);
    });

    it('syncs user-driven formula selections back to the ref selection model', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service, refSelectionsService, workbook } = testBed;

        service.resetSelectionsByModelData([createSelection(4, 3)]);
        service.refreshSelectionMoveStart();
        service.refreshSelectionMoveEnd();

        const workbookSelections = refSelectionsService.getWorkbookSelections(workbook.getUnitId());
        expect(workbookSelections.getCurrentSelections()).toEqual([
            expect.objectContaining({
                range: expect.objectContaining({
                    startRow: 4,
                    startColumn: 3,
                    rangeType: RANGE_TYPE.NORMAL,
                }),
            }),
        ]);
    });

    it('clears old controls when the active sheet skeleton changes', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service, skeletonManager, workbook } = testBed;

        service.resetSelectionsByModelData([createSelection(1, 1)]);
        expect(service.getSelectionControls()).toHaveLength(1);

        workbook.addWorksheet('sheet2', 1, { id: 'sheet2', rowCount: 20, columnCount: 20 });
        workbook.setActiveSheet(workbook.getSheetBySheetId('sheet2')!);
        const sheet2Skeleton = createFakeSkeleton({
            getLocation: () => [workbook.getUnitId(), 'sheet2'],
            worksheet: {
                getFreeze: () => ({ startRow: 0, startColumn: 0, xSplit: 0, ySplit: 0 }),
                getRowCount: () => 20,
                getColumnCount: () => 20,
                getSheetId: () => 'sheet2',
                getCellInfoInMergeData: (row: number, col: number) => ({
                    startRow: row,
                    startColumn: col,
                    endRow: row,
                    endColumn: col,
                    isMerged: false,
                    isMergedMainCell: false,
                }),
            },
        });

        skeletonManager.emitCurrentSkeleton({
            unitId: workbook.getUnitId(),
            sheetId: 'sheet2',
            skeleton: sheet2Skeleton,
        });

        expect(service.getLocation()).toEqual([workbook.getUnitId(), 'sheet2']);
        expect(service.getSelectionControls()).toHaveLength(0);
    });

    it('enables and disables formula ref-selection interaction mode idempotently', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service } = testBed;

        service.setRemainLastEnabled(false);
        service.setSkipLastEnabled(true);
        const disposable = service.enableSelectionChanging();
        service.disableSelectionChanging();
        disposable.dispose();

        expect(service.getSelectionControls()).toEqual([]);
    });

    it('updates formula reference selections from spreadsheet pointer selection', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service, mainComponent, scene, refSelectionsService, workbook } = testBed;
        const stoppedEvents: string[] = [];

        const selectionChanging = service.enableSelectionChanging();
        mainComponent.onPointerDown$.emit({
            offsetX: 150,
            offsetY: 45,
            button: 0,
            shiftKey: false,
            ctrlKey: false,
        }, {
            stopPropagation: () => stoppedEvents.push('spreadsheet'),
        });

        expect(stoppedEvents).toEqual(['spreadsheet']);
        expect(service.getSelectionControls()).toHaveLength(1);
        expect(service.getSelectionDataWithStyle()[0].rangeWithCoord).toEqual(expect.objectContaining({
            startRow: 2,
            endRow: 2,
            startColumn: 1,
            endColumn: 1,
            rangeType: RANGE_TYPE.NORMAL,
        }));

        scene.onPointerUp$.emit({}, { stopPropagation: () => undefined });
        const workbookSelections = refSelectionsService.getWorkbookSelections(workbook.getUnitId());
        expect(workbookSelections.getCurrentSelections()).toEqual([
            expect.objectContaining({
                range: expect.objectContaining({
                    startRow: 2,
                    endRow: 2,
                    startColumn: 1,
                    endColumn: 1,
                }),
            }),
        ]);

        selectionChanging.dispose();
    });

    it('updates formula reference selections from row, column and sheet header gestures', () => {
        const testBed = createRefSelectionTestBed();
        disposables.push(testBed);
        const { service, rowHeader, columnHeader, leftTop, scene } = testBed;
        const stoppedEvents: string[] = [];
        const selectionChanging = service.enableSelectionChanging();

        rowHeader.onPointerDown$.emit({
            offsetX: 10,
            offsetY: 65,
            button: 0,
            shiftKey: false,
            ctrlKey: false,
        }, {
            stopPropagation: () => stoppedEvents.push('row'),
        });
        expect(service.getSelectionDataWithStyle()[0].rangeWithCoord).toEqual(expect.objectContaining({
            startRow: 3,
            endRow: 3,
            startColumn: 0,
            endColumn: 19,
            rangeType: RANGE_TYPE.ROW,
        }));
        scene.onPointerUp$.emit({}, { stopPropagation: () => undefined });
        service.clearLastSelection();

        columnHeader.onPointerDown$.emit({
            offsetX: 250,
            offsetY: 10,
            button: 0,
            shiftKey: false,
            ctrlKey: false,
        }, {
            stopPropagation: () => stoppedEvents.push('column'),
        });
        expect(service.getSelectionDataWithStyle()[0].rangeWithCoord).toEqual(expect.objectContaining({
            startRow: 0,
            endRow: 19,
            startColumn: 2,
            endColumn: 2,
            rangeType: RANGE_TYPE.COLUMN,
        }));
        scene.onPointerUp$.emit({}, { stopPropagation: () => undefined });

        leftTop.onPointerDown$.emit({
            offsetX: 5,
            offsetY: 5,
            button: 0,
        }, {
            stopPropagation: () => stoppedEvents.push('all'),
        });
        expect(service.getSelectionDataWithStyle()[0].rangeWithCoord).toEqual(expect.objectContaining({
            startRow: 0,
            endRow: 19,
            startColumn: 0,
            endColumn: 19,
        }));
        scene.onPointerUp$.emit({}, { stopPropagation: () => undefined });

        expect(stoppedEvents).toEqual(['row', 'column', 'all']);
        selectionChanging.dispose();
    });
});

describe('MobileRefSelectionsRenderService', () => {
    const disposables: Array<ReturnType<typeof createRefSelectionTestBed>> = [];

    afterEach(() => {
        while (disposables.length > 0) {
            disposables.pop()!.univer.dispose();
        }
    });

    it('renders only the two mobile corner handles and disables dragging the selection border', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service } = testBed;
        const selection = createSelection(1, 1);
        selection.style = {
            stroke: '#00aa00',
            fill: 'rgba(0, 170, 0, 0.05)',
            widgets: { tl: true, tc: true, tr: true, ml: true, mr: true, bl: true, bc: true, br: true },
            widgetSize: 6,
        };

        service.resetSelectionsByModelData([selection]);
        const control = service.getActiveSelectionControl<MobileSelectionControl>()!;

        expect(control).toBeInstanceOf(MobileSelectionControl);
        expect(control.currentStyle.stroke).toBe(selection.style.stroke);
        expect(control.currentStyle.fill).toBe(selection.style.fill);
        expect(control.currentStyle.widgets).toEqual({});
        expect(control.currentStyle.expandCornerSize).toBe(48);
        expect(control.fillControl.visible).toBe(false);
        expect(control.expandControlTopLeft?.visible).toBe(true);
        expect(control.expandControlBottomRight?.visible).toBe(true);
        expect(control.expandControlTopLeft?.width).toBe(48);
        expect(control.expandControlTopLeft?.visualWidth).toBe(12);
        expect(control.expandControlTopLeft?.fill).toBe(selection.style.stroke);
        expect(control.expandControlBottomRight?.width).toBe(48);
        expect(control.expandControlBottomRight?.visualWidth).toBe(12);
        expect(control.expandControlBottomRight?.fill).toBe(selection.style.stroke);
        expect(control.topLeftWidget.visible).toBe(false);
        expect(control.bottomRightWidget.visible).toBe(false);
        expect(control.topCenterWidget.visible).toBe(false);
        expect(control.topRightWidget.visible).toBe(false);
        expect(control.middleLeftWidget.visible).toBe(false);
        expect(control.middleRightWidget.visible).toBe(false);
        expect(control.bottomLeftWidget.visible).toBe(false);
        expect(control.bottomCenterWidget.visible).toBe(false);
        expect(control.leftControl.evented).toBe(false);
        expect(control.rightControl.evented).toBe(false);
        expect(control.topControl.evented).toBe(false);
        expect(control.bottomControl.evented).toBe(false);
    });

    it('expands a formula reference selection only from a mobile corner handle', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service, scene, contextService } = testBed;

        service.resetSelectionsByModelData([createSelection(1, 1)]);
        const control = service.getActiveSelectionControl<MobileSelectionControl>()!;

        control.expandControlBottomRight!.onPointerDown$.emitEvent({ offsetX: 150, offsetY: 30 } as never);
        expect(contextService.getContextValue(MOBILE_EXPANDING_SELECTION)).toBe(true);

        scene.onPointerMove$.emit({ offsetX: 350, offsetY: 90 }, { stopPropagation: () => undefined });
        expect(service.getActiveRange()).toEqual({
            startRow: 1,
            endRow: 4,
            startColumn: 1,
            endColumn: 3,
        });

        scene.onPointerUp$.emit({ offsetX: 350, offsetY: 90 }, { stopPropagation: () => undefined });
        expect(contextService.getContextValue(MOBILE_EXPANDING_SELECTION)).toBe(false);
    });

    it('expands a formula reference selection from the top-left mobile corner handle', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service, scene } = testBed;
        const selection = createSelection(2, 1);
        selection.range.endRow = 4;
        selection.range.endColumn = 3;

        service.resetSelectionsByModelData([selection]);
        const control = service.getActiveSelectionControl<MobileSelectionControl>()!;

        control.expandControlTopLeft!.onPointerDown$.emitEvent({ offsetX: 150, offsetY: 50 } as never);
        scene.onPointerMove$.emit({ offsetX: 50, offsetY: 10 }, { stopPropagation: () => undefined });

        expect(service.getActiveRange()).toEqual({
            startRow: 0,
            endRow: 4,
            startColumn: 0,
            endColumn: 3,
        });

        scene.onPointerUp$.emit({ offsetX: 50, offsetY: 10 }, { stopPropagation: () => undefined });
    });

    it('expands the formula reference whose mobile corner handle is dragged', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service, scene } = testBed;

        service.resetSelectionsByModelData([createSelection(1, 1), createSelection(5, 5)]);
        const [firstControl] = service.getSelectionControls() as MobileSelectionControl[];

        firstControl.expandControlBottomRight!.onPointerDown$.emitEvent({ offsetX: 150, offsetY: 30 } as never);
        scene.onPointerMove$.emit({ offsetX: 350, offsetY: 90 }, { stopPropagation: () => undefined });

        expect(service.getSelectionDataWithStyle().map(({ rangeWithCoord }) => ({
            startRow: rangeWithCoord.startRow,
            endRow: rangeWithCoord.endRow,
            startColumn: rangeWithCoord.startColumn,
            endColumn: rangeWithCoord.endColumn,
        }))).toEqual([
            { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 },
            { startRow: 5, endRow: 5, startColumn: 5, endColumn: 5 },
        ]);

        scene.onPointerUp$.emit({ offsetX: 350, offsetY: 90 }, { stopPropagation: () => undefined });
    });

    it('keeps the formula reference selection unchanged when dragging the spreadsheet', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service, mainComponent, scene } = testBed;
        const state = { stopPropagation: () => undefined };

        service.resetSelectionsByModelData([createSelection(1, 1)]);
        const selectionChanging = service.enableSelectionChanging();
        mainComponent.onPointerDown$.emit({
            offsetX: 150,
            offsetY: 30,
            button: 0,
        }, state);
        scene.onPointerMove$.emit({ offsetX: 350, offsetY: 90 }, state);
        mainComponent.onPointerUp$.emit({
            offsetX: 350,
            offsetY: 90,
            button: 0,
        }, state);

        expect(service.getActiveRange()).toEqual({
            startRow: 1,
            endRow: 1,
            startColumn: 1,
            endColumn: 1,
        });

        selectionChanging.dispose();
    });

    it('updates the formula reference selection when tapping the spreadsheet', () => {
        const testBed = createRefSelectionTestBed(true);
        disposables.push(testBed);
        const { service, mainComponent } = testBed;
        const state = { stopPropagation: () => undefined };

        service.resetSelectionsByModelData([createSelection(1, 1)]);
        const selectionChanging = service.enableSelectionChanging();
        mainComponent.onPointerDown$.emit({
            offsetX: 350,
            offsetY: 90,
            button: 0,
        }, state);
        mainComponent.onPointerUp$.emit({
            offsetX: 350,
            offsetY: 90,
            button: 0,
        }, state);

        expect(service.getActiveRange()).toEqual({
            startRow: 4,
            endRow: 4,
            startColumn: 3,
            endColumn: 3,
        });

        selectionChanging.dispose();
    });
});
