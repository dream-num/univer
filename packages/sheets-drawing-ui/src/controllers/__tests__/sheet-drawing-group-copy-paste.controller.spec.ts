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

import type { IDrawingGroupNestedParam, IDrawingParam, IWorkbookData } from '@univerjs/core';
import type { ISheetClipboardHook } from '@univerjs/sheets-ui';
import {
    BooleanNumber,
    CustomCommandExecutionError,
    DrawingTypeEnum,
    ImageSourceType,
    Injector,
    IPermissionService,
    IUndoRedoService,
    LocaleType,
    ObjectMatrix,
    SheetTypes,
} from '@univerjs/core';
import { IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import {
    SheetPermissionCheckController,
    SheetSkeletonService,
    SheetsSelectionsService,
    WorksheetEditExtraObjectPermission,
    WorksheetEditPermission,
} from '@univerjs/sheets';
import {
    GroupSheetDrawingCommand,
    InsertSheetDrawingCommand,
    ISheetDrawingService,
    SetDrawingApplyMutation,
    SheetDrawingAnchorType,
} from '@univerjs/sheets-drawing';
import {
    COPY_TYPE,
    IMarkSelectionService,
    ISheetClipboardService,
    MarkSelectionService,
    PREDEFINED_HOOK_NAME_PASTE,
    SheetClipboardService,
} from '@univerjs/sheets-ui';
import {
    DesktopNotificationService,
    IClipboardInterfaceService,
    INotificationService,
    IPlatformService,
    IUIPartsService,
    PlatformService,
    UIPartsService,
} from '@univerjs/ui';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createSheetsDrawingUiTestBed } from '../../__tests__/create-sheets-drawing-ui-test-bed';
import { SheetsDrawingGroupCopyPasteController } from '../sheet-drawing-group-copy-paste.controller';

interface ITestClipboardHook extends ISheetClipboardHook {
    onBeforeCopyFocusedObject: NonNullable<ISheetClipboardHook['onBeforeCopyFocusedObject']>;
    onPasteCells: NonNullable<ISheetClipboardHook['onPasteCells']>;
}

describe('SheetsDrawingGroupCopyPasteController', () => {
    it('runs dependency hooks before the drawing batch and preserves post-drawing hook order', () => {
        let clipboardHook: ISheetClipboardHook | undefined;
        const nested = createNestedGroup();
        const getBatchAddOp = vi.fn((objects: IDrawingParam[]) => ({ redo: 'add', undo: 'remove', objects }));
        const injector = new Injector([
            [ISheetClipboardService, { useValue: {
                addClipboardHook: vi.fn((hook: ISheetClipboardHook) => {
                    clipboardHook = hook;
                    return { dispose: vi.fn() };
                }),
            } }],
            [IRenderManagerService, { useValue: {} }],
            [SheetSkeletonService, { useValue: { getSkeleton: vi.fn(() => createSkeleton()) } }],
            [ISheetDrawingService, { useValue: {
                getFocusDrawings: vi.fn(() => [nested.groups[0]]),
                getBatchAddOp,
            } }],
            [IDrawingManagerService, { useValue: { getDrawingsByGroupNested: vi.fn(() => nested) } }],
            [SheetPermissionCheckController, { useValue: { permissionCheckWithoutRange: vi.fn(() => true) } }],
            [SheetsDrawingGroupCopyPasteController],
        ]);
        const controller = injector.get(SheetsDrawingGroupCopyPasteController);
        const beforeRegistration = controller.registerFeaturePasteHook(({ cloned }) => {
            const child = cloned.flatChildren![0] as IDrawingParam & { slicerViewId: string };
            child.slicerViewId = 'new-view';
            return { redos: [{ id: 'before-redo', params: {} }], undos: [{ id: 'before-undo', params: {} }] };
        }, { beforeDrawing: true });
        controller.registerFeaturePasteHook(() => ({
            redos: [{ id: 'after-redo', params: {} }],
            undos: [{ id: 'after-undo', params: {} }],
        }));
        const hook = clipboardHook as ITestClipboardHook;
        expect(hook.onBeforeCopyFocusedObject('unit', 'sheet', COPY_TYPE.COPY)).toBe(true);

        const mutations = hook.onPasteCells(
            { unitId: 'unit', subUnitId: 'sheet', range: { rows: [0], cols: [0] } },
            { unitId: 'unit', subUnitId: 'sheet-2', range: { rows: [1], cols: [1] } },
            new ObjectMatrix(),
            { copyId: 'copy', copyType: COPY_TYPE.COPY, pasteType: PREDEFINED_HOOK_NAME_PASTE.DEFAULT_PASTE }
        );

        expect(mutations.redos.map(({ id }) => id)).toEqual([
            'before-redo',
            SetDrawingApplyMutation.id,
            'after-redo',
        ]);
        expect(mutations.undos.map(({ id }) => id)).toEqual([
            SetDrawingApplyMutation.id,
            'before-undo',
            'after-undo',
        ]);
        expect(getBatchAddOp.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([
            expect.objectContaining({ drawingType: DrawingTypeEnum.DRAWING_SLICER, slicerViewId: 'new-view' }),
        ]));

        beforeRegistration.dispose();
        controller.dispose();
        injector.dispose();
    });

    it('rejects grouped drawing paste before running feature hooks when WorksheetEditExtraObjectPermission is false while edit stays allowed', async () => {
        const workbookData: IWorkbookData = {
            id: 'unit-group-perm',
            name: 'Book',
            appVersion: '1.0.0',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['sheet-1'],
            sheets: {
                'sheet-1': {
                    id: 'sheet-1',
                    type: SheetTypes.GRID,
                    name: 'Sheet1',
                    rowCount: 20,
                    columnCount: 20,
                    defaultRowHeight: 20,
                    defaultColumnWidth: 80,
                    rowHeader: { width: 0, hidden: BooleanNumber.TRUE },
                    columnHeader: { height: 0, hidden: BooleanNumber.TRUE },
                    cellData: {},
                },
            },
        };
        const clipboardBoundary: IClipboardInterfaceService = {
            supportClipboard: true,
            write: vi.fn(async () => {}),
            writeText: vi.fn(async () => {}),
            read: vi.fn(async () => []),
            readText: vi.fn(async () => ''),
        };
        const bed = createSheetsDrawingUiTestBed(workbookData, [
            [ISheetClipboardService, { useClass: SheetClipboardService }],
            [IMarkSelectionService, { useClass: MarkSelectionService }],
            [IClipboardInterfaceService, { useValue: clipboardBoundary }],
            [INotificationService, { useClass: DesktopNotificationService }],
            [IPlatformService, { useClass: PlatformService }],
            [IUIPartsService, { useClass: UIPartsService }],
            [SheetsDrawingGroupCopyPasteController],
        ]);
        onTestFinished(() => bed.univer.dispose());

        const unitId = 'unit-group-perm';
        const subUnitId = 'sheet-1';
        bed.get(SheetSkeletonService).ensureSkeleton(unitId, subUnitId);
        const groupController = bed.get(SheetsDrawingGroupCopyPasteController);
        const beforeHook = vi.fn(() => ({ redos: [], undos: [] }));
        const afterHook = vi.fn(() => ({ redos: [], undos: [] }));
        groupController.registerFeaturePasteHook(beforeHook, { beforeDrawing: true });
        groupController.registerFeaturePasteHook(afterHook);

        const makeImage = (drawingId: string, left: number) => ({
            unitId,
            subUnitId,
            drawingId,
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            imageSourceType: ImageSourceType.BASE64,
            source: 'data:image/png;base64,AA==',
            anchorType: SheetDrawingAnchorType.Position,
            transform: { left, top: 20, width: 40, height: 30 },
            sheetTransform: {
                from: { row: 1, column: 0, rowOffset: 0, columnOffset: left },
                to: { row: 2, column: 1, rowOffset: 10, columnOffset: left + 40 },
            },
            axisAlignSheetTransform: {
                from: { row: 1, column: 0, rowOffset: 0, columnOffset: left },
                to: { row: 2, column: 1, rowOffset: 10, columnOffset: left + 40 },
            },
        });
        const first = makeImage('img-1', 10);
        const second = makeImage('img-2', 60);
        expect(bed.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
            unitId,
            drawings: [first, second],
        })).toBe(true);
        expect(bed.commandService.syncExecuteCommand(GroupSheetDrawingCommand.id, [{
            parent: {
                unitId,
                subUnitId,
                drawingId: 'group-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                transform: { left: 10, top: 20, width: 90, height: 30 },
            },
            children: [
                { ...first, groupId: 'group-1' },
                { ...second, groupId: 'group-1' },
            ],
        }])).toBe(true);

        const sheetDrawings = bed.get(ISheetDrawingService);
        expect(Object.keys(sheetDrawings.getDrawingData(unitId, subUnitId))).toHaveLength(3);
        bed.get(IUndoRedoService).clearUndoRedo(unitId);

        const selections = bed.get(SheetsSelectionsService);
        selections.setSelections(unitId, subUnitId, [{
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            primary: null,
            style: null,
        }]);
        sheetDrawings.focusDrawing([{ unitId, subUnitId, drawingId: 'group-1' }]);
        bed.get(IDrawingManagerService).focusDrawing([{ unitId, subUnitId, drawingId: 'group-1' }]);

        const clipboard = bed.get(ISheetClipboardService);
        expect(await clipboard.copy()).toBe(true);
        const copyId = clipboard.copyContentCache().getLastCopyId()!;

        const permissions = bed.get(IPermissionService);
        const editPoint = new WorksheetEditPermission(unitId, subUnitId);
        const extraPoint = new WorksheetEditExtraObjectPermission(unitId, subUnitId);
        if (!permissions.getPermissionPoint(editPoint.id)) {
            permissions.addPermissionPoint(editPoint);
        }
        if (!permissions.getPermissionPoint(extraPoint.id)) {
            permissions.addPermissionPoint(extraPoint);
        }
        permissions.updatePermissionPoint(editPoint.id, true);
        permissions.updatePermissionPoint(extraPoint.id, false);

        selections.setSelections(unitId, subUnitId, [{
            range: { startRow: 5, endRow: 5, startColumn: 2, endColumn: 2 },
            primary: null,
            style: null,
        }]);
        await expect(clipboard.pasteByCopyId(copyId)).rejects.toThrow(CustomCommandExecutionError);
        expect(beforeHook).not.toHaveBeenCalled();
        expect(afterHook).not.toHaveBeenCalled();
        expect(Object.keys(sheetDrawings.getDrawingData(unitId, subUnitId))).toHaveLength(3);
        expect(bed.get(IUndoRedoService).getUndoRedoStatus(unitId)).toEqual({ undos: 0, redos: 0 });

        permissions.updatePermissionPoint(extraPoint.id, true);
        expect(await clipboard.pasteByCopyId(copyId)).toBe(true);
        expect(beforeHook).toHaveBeenCalledTimes(1);
        expect(afterHook).toHaveBeenCalledTimes(1);
        expect(Object.keys(sheetDrawings.getDrawingData(unitId, subUnitId))).toHaveLength(6);
    });
});

function createSkeleton() {
    return {
        getNoMergeCellWithCoordByIndex: vi.fn((row: number, column: number) => ({
            startX: column * 10,
            endX: column * 10 + 10,
            startY: row * 20,
            endY: row * 20 + 20,
        })),
        getCellIndexAndOffsetByPosition: vi.fn((left: number, top: number) => ({
            column: Math.floor(left / 10),
            row: Math.floor(top / 20),
            columnOffset: left % 10,
            rowOffset: top % 20,
        })),
    };
}

function createNestedGroup(): IDrawingGroupNestedParam {
    const sheetTransform = {
        from: { row: 0, column: 0, rowOffset: 0, columnOffset: 0 },
        to: { row: 5, column: 5, rowOffset: 0, columnOffset: 0 },
    };
    const child = {
        unitId: 'unit',
        subUnitId: 'sheet',
        drawingId: 'slicer',
        drawingType: DrawingTypeEnum.DRAWING_SLICER,
        slicerViewId: 'view',
        groupId: 'group',
        transform: { left: 0, top: 0, width: 100, height: 100 },
        sheetTransform,
        axisAlignSheetTransform: sheetTransform,
    };
    const group = {
        unitId: 'unit',
        subUnitId: 'sheet',
        drawingId: 'group',
        drawingType: DrawingTypeEnum.DRAWING_GROUP,
        transform: { left: 10, top: 20, width: 100, height: 100 },
        sheetTransform,
        axisAlignSheetTransform: sheetTransform,
    };
    return {
        nestedIdRecord: { group: { drawingId: 'group', children: ['slicer'] } },
        flatChildren: [child],
        groups: [group],
    };
}
