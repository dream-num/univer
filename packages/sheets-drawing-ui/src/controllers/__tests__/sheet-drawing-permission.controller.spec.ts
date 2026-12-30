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

import type { IDrawingGroupUpdateParam } from '@univerjs/drawing';
import { DrawingTypeEnum, IPermissionService, LocaleType, SheetTypes } from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch } from '@univerjs/drawing';
import { CanvasColorService, ICanvasColorService, IRenderManagerService, ObjectType, Rect } from '@univerjs/engine-render';
import { WorksheetEditExtraObjectPermission, WorksheetEditPermission } from '@univerjs/sheets';
import { GroupSheetDrawingCommand, InsertSheetDrawingCommand, ISheetDrawingService, UngroupSheetDrawingCommand } from '@univerjs/sheets-drawing';
import { expect, it, onTestFinished, vi } from 'vitest';
import { createAbsoluteChart } from '../../__tests__/chart-drawing-test-bed';
import { createSheetsDrawingUiTestBed } from '../../__tests__/create-sheets-drawing-ui-test-bed';
import { FlipSheetDrawingCommand } from '../../commands/commands/flip-drawings.command';
import { SheetDrawingPermissionController } from '../sheet-drawing-permission.controller';

function createPermissionRuntime(type?: SheetTypes) {
    const runtime = createSheetsDrawingUiTestBed({
        id: 'test',
        appVersion: 'test',
        locale: LocaleType.EN_US,
        name: 'Chart',
        styles: {},
        sheetOrder: ['sheet1'],
        sheets: { sheet1: { id: 'sheet1', name: 'Chart', ...(type === undefined ? {} : { type }) } },
    }, [[ICanvasColorService, { useClass: CanvasColorService }]]);
    onTestFinished(() => runtime.univer.dispose());
    runtime.injector.add([SheetDrawingPermissionController]);
    runtime.injector.get(SheetDrawingPermissionController);
    return runtime;
}

it.each([
    [SheetTypes.CHART, WorksheetEditPermission],
    [SheetTypes.GRID, WorksheetEditExtraObjectPermission],
] as const)('cancels group and flip commands on sheet type %s without %s', (type, Permission) => {
    const runtime = createPermissionRuntime(type);
    runtime.commandService.registerCommand(FlipSheetDrawingCommand);

    const executed: string[] = [];
    const listener = runtime.commandService.onCommandExecuted((command) => executed.push(command.id));
    onTestFinished(() => listener.dispose());
    const drawing = { unitId: runtime.unitId, subUnitId: runtime.subUnitId, drawingId: 'image-1', drawingType: DrawingTypeEnum.DRAWING_IMAGE };
    const group: IDrawingGroupUpdateParam[] = [{
        parent: { ...drawing, drawingId: 'group-1', drawingType: DrawingTypeEnum.DRAWING_GROUP },
        children: [drawing],
    }];
    const permissions = runtime.injector.get(IPermissionService);
    permissions.updatePermissionPoint(new Permission(runtime.unitId, runtime.subUnitId).id, false);

    expect(runtime.commandService.syncExecuteCommand(GroupSheetDrawingCommand.id, group)).toBe(false);
    expect(runtime.commandService.syncExecuteCommand(UngroupSheetDrawingCommand.id, group)).toBe(false);
    expect(runtime.commandService.syncExecuteCommand(FlipSheetDrawingCommand.id, {
        unitId: runtime.unitId,
        drawings: [drawing],
        flipH: true,
    })).toBe(false);
    expect(executed).toEqual([]);
    expect(runtime.get(ISheetDrawingService).getDrawingEditable()).toBe(false);

    permissions.updatePermissionPoint(new Permission(runtime.unitId, runtime.subUnitId).id, true);
    expect(runtime.commandService.syncExecuteCommand(FlipSheetDrawingCommand.id, { unitId: runtime.unitId, drawings: [] })).toBe(false);
    expect(executed).toEqual([FlipSheetDrawingCommand.id]);
    expect(runtime.get(ISheetDrawingService).getDrawingEditable()).toBe(true);
});

it.each([undefined, SheetTypes.CHART])('uses existing permission defaults for Drawing insertion and rejects explicit denial on sheet type %s', (type) => {
    const runtime = createPermissionRuntime(type);
    const permissions = runtime.injector.get(IPermissionService);
    const point = new WorksheetEditPermission(runtime.unitId, runtime.subUnitId);
    const drawing = createAbsoluteChart('allowed', runtime.subUnitId);
    permissions.deletePermissionPoint(point.id);
    expect(runtime.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: runtime.unitId,
        drawings: [drawing],
    })).toBe(true);
    const drawings = runtime.injector.get(ISheetDrawingService);
    expect(drawings.getDrawingByParam(drawing)).toEqual(drawing);

    point.value = false;
    expect(permissions.addPermissionPoint(point)).toBe(true);
    const denied = createAbsoluteChart('denied', runtime.subUnitId);
    expect(runtime.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: runtime.unitId,
        drawings: [denied],
    })).toBe(false);
    expect(drawings.getDrawingByParam(denied)).toBeUndefined();
    expect(drawings.getDrawingByParam(drawing)).toEqual(drawing);
});

it('keeps a chart rendered after protection without a drag handler until edit permission returns', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        return { canvas: this, setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D;
    });
    onTestFinished(() => canvas.mockRestore());
    const runtime = createPermissionRuntime();
    const drawing = createAbsoluteChart('chart', runtime.subUnitId);
    expect(runtime.commandService.syncExecuteCommand(InsertSheetDrawingCommand.id, {
        unitId: runtime.unitId,
        drawings: [drawing],
    })).toBe(true);
    const permissions = runtime.get(IPermissionService);
    const point = new WorksheetEditExtraObjectPermission(runtime.unitId, runtime.subUnitId);
    permissions.updatePermissionPoint(point.id, false);

    const { scene } = runtime.get(IRenderManagerService).createRender(runtime.unitId);
    const chart = new Rect(getDrawingShapeKeyByDrawingSearch(drawing));
    chart.objectType = ObjectType.CHART;
    scene.addObject(chart);
    scene.attachTransformerTo(chart);
    await Promise.resolve();

    expect(scene.getObject(chart.oKey)).toBe(chart);
    expect(chart.onPointerDown$.observed).toBe(false);
    permissions.updatePermissionPoint(point.id, true);
    expect(chart.onPointerDown$.observed).toBe(true);
    permissions.updatePermissionPoint(point.id, false);
    expect(chart.onPointerDown$.observed).toBe(false);
});
