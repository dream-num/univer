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

import type { Dependency, DependencyIdentifier, ICommand, IDocumentData } from '@univerjs/core';
import {
    DisposableCollection,
    DrawingTypeEnum,
    ICommandService,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocContentInsertService, DocSelectionManagerService, RichTextEditingMutation } from '@univerjs/docs';
import {
    DocDrawingController as CoreDocDrawingController,
    DocDrawingAdapterService,
    DocDrawingService,
    IDocDrawingAdapterService,
    IDocDrawingService,
} from '@univerjs/docs-drawing';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import { createDocUiTestBed } from '../../../__tests__/create-doc-ui-test-bed';
import { DocDrawingAddRemoveController } from '../../../controllers/doc-drawing-notification.controller';
import { DocDrawingGestureService } from '../../../services/doc-drawing-gesture.service';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { ClearDocDrawingTransformerOperation } from '../../operations/clear-drawing-transformer.operation';
import { DeleteDocDrawingsCommand } from '../delete-doc-drawing.command';
import { GroupDocDrawingCommand } from '../group-doc-drawing.command';
import { InsertDocImageCommand } from '../insert-image.command';
import { MoveDocDrawingsCommand } from '../move-drawings.command';
import { UngroupDocDrawingCommand } from '../ungroup-doc-drawing.command';
import {
    IMoveInlineDrawingCommand,
    ITransformNonInlineDrawingCommand,
    UpdateDocDrawingDistanceCommand,
    UpdateDocDrawingWrapTextCommand,
} from '../update-doc-drawing.command';

export function createBaseDocData(): IDocumentData {
    return {
        id: 'test-doc',
        body: {
            dataStream: 'Hello\r\n',
            customBlocks: [],
        },
        drawings: {},
        drawingsOrder: [],
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

export function createDrawingDocData(): IDocumentData {
    return {
        id: 'test-doc',
        body: {
            dataStream: '\b\r\n',
            customBlocks: [{
                startIndex: 0,
                blockId: 'shape-1',
            }],
        },
        drawings: {
            'shape-1': {
                drawingId: 'shape-1',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: {
                    positionH: { posOffset: 1 },
                    positionV: { posOffset: 2 },
                },
            } as never,
        },
        drawingsOrder: ['shape-1'],
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

export function createMultiDrawingDocData(): IDocumentData {
    return {
        id: 'test-doc',
        body: {
            dataStream: '\b\b\b\r\n',
            customBlocks: [
                { startIndex: 0, blockId: 'drawing-a' },
                { startIndex: 1, blockId: 'drawing-b' },
                { startIndex: 2, blockId: 'drawing-c' },
            ],
        },
        drawings: {
            'drawing-a': {
                drawingId: 'drawing-a',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: { positionH: { posOffset: 1 }, positionV: { posOffset: 2 } },
            } as never,
            'drawing-b': {
                drawingId: 'drawing-b',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: { positionH: { posOffset: 3 }, positionV: { posOffset: 4 } },
            } as never,
            'drawing-c': {
                drawingId: 'drawing-c',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                docTransform: { positionH: { posOffset: 5 }, positionV: { posOffset: 6 } },
            } as never,
        },
        drawingsOrder: ['drawing-a', 'drawing-b', 'drawing-c'],
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

export function createInlineMoveDocData(): IDocumentData {
    return {
        id: 'test-doc',
        body: {
            dataStream: 'A\bB\r\n',
            customBlocks: [{
                startIndex: 1,
                blockId: 'shape-1',
            }],
        },
        headers: {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Header\r\n',
                    customBlocks: [],
                },
            },
        },
        drawings: {
            'shape-1': {
                drawingId: 'shape-1',
                unitId: 'test-doc',
                subUnitId: 'test-doc',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.INLINE,
                docTransform: {
                    positionH: { posOffset: 1 },
                    positionV: { posOffset: 2 },
                },
            } as never,
        },
        drawingsOrder: ['shape-1'],
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

export function setupDrawingTestBed(docData: IDocumentData, dependencies: Dependency[] = []) {
    const refreshControls = vi.fn();
    const focusSelection = vi.fn();
    const testBed = createDocUiTestBed(docData, [
        [IRenderManagerService, { useClass: RenderManagerService }],
        ...dependencies,
    ]);
    const { univer, get } = testBed;
    const injector = testBed.injector;

    const scene = new DisposableCollection() as any;
    const transformer = {
        refreshControls,
        debounceRefreshControls: refreshControls,
    };
    scene.getTransformerByCreate = () => transformer;
    scene.getTransformer = () => transformer;
    let currentSegment = '';
    let currentSegmentPage = 0;
    get(IRenderManagerService).addRender('test-doc', {
        unitId: 'test-doc',
        type: UniverInstanceType.UNIVER_DOC,
        engine: new DisposableCollection() as any,
        scene,
        mainComponent: null as any,
        components: new Map(),
        isMainScene: true,
        activated$: new BehaviorSubject(true),
        with: <T>(token: DependencyIdentifier<T>) => {
            if (token === DocSelectionRenderService) {
                return {
                    getSegment: () => currentSegment,
                    setSegment: (segmentId: string) => currentSegment = segmentId,
                    getSegmentPage: () => currentSegmentPage,
                    setSegmentPage: (page: number) => currentSegmentPage = page,
                    focus: focusSelection,
                } as T;
            }

            return injector.get(token);
        },
        activate: () => {},
        deactivate: () => {},
        isDisposed: () => false,
    });

    injector.add([DocDrawingService]);
    injector.add([IDocDrawingService, { useClass: DocDrawingService }]);
    injector.add([DocDrawingAdapterService]);
    injector.add([IDocDrawingAdapterService, { useClass: DocDrawingAdapterService }]);
    injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
    injector.add([DocContentInsertService]);
    injector.add([DocDrawingGestureService]);
    injector.add([DocRefreshDrawingsService]);
    injector.add([CoreDocDrawingController]);
    injector.add([DocDrawingAddRemoveController]);

    const commandService = get(ICommandService);
    [
        GroupDocDrawingCommand,
        UngroupDocDrawingCommand,
        DeleteDocDrawingsCommand,
        MoveDocDrawingsCommand,
        ClearDocDrawingTransformerOperation,
        InsertDocImageCommand,
        IMoveInlineDrawingCommand,
        ITransformNonInlineDrawingCommand,
        UpdateDocDrawingDistanceCommand,
        UpdateDocDrawingWrapTextCommand,
        RichTextEditingMutation as unknown as ICommand,
    ].forEach((command) => commandService.registerCommand(command));

    const selectionManager = get(DocSelectionManagerService);
    selectionManager.__TEST_ONLY_setCurrentSelection({
        unitId: 'test-doc',
        subUnitId: 'test-doc',
    });

    const coreDocDrawingController = injector.get(CoreDocDrawingController);
    injector.get(DocDrawingAddRemoveController);
    coreDocDrawingController.loadDrawingDataForUnit('test-doc');

    return {
        univer,
        get,
        injector,
        commandService,
        selectionManager,
        docDrawingService: injector.get(IDocDrawingService),
        drawingManagerService: injector.get(IDrawingManagerService),
        refreshControls,
        focusSelection,
    };
}
