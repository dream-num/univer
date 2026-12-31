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

import type { IAccessor } from '@univerjs/core';
import {
    BooleanNumber,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    Styles,
    Worksheet,
    WorksheetHiddenState,
} from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { SetWorksheetColumnCountMutation } from '../../mutations/set-worksheet-column-count.mutation';
import { SetWorksheetHideMutation } from '../../mutations/set-worksheet-hide.mutation';
import { SetWorksheetPermissionPointsMutation } from '../../mutations/set-worksheet-permission-points.mutation';
import { SetWorksheetRowCountMutation } from '../../mutations/set-worksheet-row-count.mutation';
import { SetWorksheetActiveOperation } from '../../operations/set-worksheet-active.operation';
import { SetWorksheetColumnCountCommand } from '../set-worksheet-column-count.command';
import { SetWorksheetPermissionPointsCommand } from '../set-worksheet-permission-points.command';
import { SetWorksheetRowCountCommand } from '../set-worksheet-row-count.command';
import { SetWorksheetShowCommand } from '../set-worksheet-show.command';

function createAccessor(records: Map<unknown, unknown>): IAccessor {
    return {
        get: (token: unknown) => records.get(token) as never,
        has: (token: unknown) => records.has(token),
    } as IAccessor;
}

function createCommandService(results: Record<string, boolean> = {}) {
    const calls: Array<{ id: string; params: unknown; async: boolean }> = [];
    return {
        calls,
        executeCommand: async (id: string, params: unknown) => {
            calls.push({ id, params, async: true });
            return results[id] ?? true;
        },
        syncExecuteCommand: (id: string, params: unknown) => {
            calls.push({ id, params, async: false });
            return results[id] ?? true;
        },
    };
}

function createUndoRedoService() {
    const records: unknown[] = [];
    return {
        records,
        pushUndoRedo: (record: unknown) => records.push(record),
    };
}

function createWorkbookTarget() {
    const worksheet = new Worksheet('unit-1', {
        id: 'sheet-1',
        rowCount: 100,
        columnCount: 20,
        hidden: WorksheetHiddenState.HIDDEN,
        rightToLeft: BooleanNumber.FALSE,
    }, new Styles());
    const workbook = {
        getUnitId: () => 'unit-1',
        getSheetBySheetId: (subUnitId: string) => subUnitId === 'sheet-1' ? worksheet : null,
        getActiveSheet: () => worksheet,
    };
    const univerInstanceService = {
        getUnit: (unitId: string) => unitId === 'unit-1' ? workbook : null,
        getCurrentUnitOfType: () => workbook,
    };
    return { worksheet, workbook, univerInstanceService };
}

describe('worksheet protection commands', () => {
    it('sets worksheet point permissions with the target unit and sheet ids', async () => {
        const commandService = createCommandService();
        const accessor = createAccessor(new Map<unknown, unknown>([[ICommandService, commandService]]));
        const rule = { unitId: 'unit-1', subUnitId: 'sheet-1', permissionId: 'permission-point-1' };

        await expect(SetWorksheetPermissionPointsCommand.handler(accessor, { rule })).resolves.toBe(true);
        expect(commandService.calls).toEqual([{ id: SetWorksheetPermissionPointsMutation.id, params: { rule, unitId: 'unit-1', subUnitId: 'sheet-1' }, async: true }]);
        await expect(SetWorksheetPermissionPointsCommand.handler(accessor, undefined as never)).resolves.toBe(false);
    });
});

describe('worksheet row, column and show commands', () => {
    it('sets row and column counts and records previous dimensions for undo', () => {
        const commandService = createCommandService();
        const undoRedoService = createUndoRedoService();
        const { univerInstanceService } = createWorkbookTarget();
        const accessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, commandService],
            [IUndoRedoService, undoRedoService],
            [IUniverInstanceService, univerInstanceService],
        ]));

        expect(SetWorksheetRowCountCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1', rowCount: 120 })).toBe(true);
        expect(SetWorksheetColumnCountCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1', columnCount: 40 })).toBe(true);
        expect(commandService.calls).toEqual([
            { id: SetWorksheetRowCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', rowCount: 120 }, async: false },
            { id: SetWorksheetColumnCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', columnCount: 40 }, async: false },
        ]);
        expect(undoRedoService.records).toMatchObject([
            {
                unitID: 'unit-1',
                undoMutations: [{ id: SetWorksheetRowCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', rowCount: 100 } }],
                redoMutations: [{ id: SetWorksheetRowCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', rowCount: 120 } }],
            },
            {
                unitID: 'unit-1',
                undoMutations: [{ id: SetWorksheetColumnCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', columnCount: 20 } }],
                redoMutations: [{ id: SetWorksheetColumnCountMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', columnCount: 40 } }],
            },
        ]);
    });

    it('returns false when worksheet count mutations cannot target or apply the sheet', () => {
        const { univerInstanceService } = createWorkbookTarget();
        const falseCommandService = createCommandService({
            [SetWorksheetRowCountMutation.id]: false,
            [SetWorksheetColumnCountMutation.id]: false,
        });
        const accessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, falseCommandService],
            [IUndoRedoService, createUndoRedoService()],
            [IUniverInstanceService, univerInstanceService],
        ]));

        expect(SetWorksheetRowCountCommand.handler(accessor, { unitId: 'missing', subUnitId: 'sheet-1', rowCount: 120 })).toBe(false);
        expect(SetWorksheetColumnCountCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'missing', columnCount: 40 })).toBe(false);
        expect(SetWorksheetRowCountCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1', rowCount: 120 })).toBe(false);
        expect(SetWorksheetColumnCountCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1', columnCount: 40 })).toBe(false);
    });

    it('shows a hidden worksheet, activates it, and records undo for the hide state', () => {
        const commandService = createCommandService();
        const undoRedoService = createUndoRedoService();
        const { univerInstanceService, worksheet } = createWorkbookTarget();
        const accessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, commandService],
            [IUndoRedoService, undoRedoService],
            [IUniverInstanceService, univerInstanceService],
        ]));

        expect(SetWorksheetShowCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1' })).toBe(true);
        expect(commandService.calls).toEqual([
            { id: SetWorksheetHideMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', hidden: BooleanNumber.FALSE }, async: false },
            { id: SetWorksheetActiveOperation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1' }, async: false },
        ]);
        expect(undoRedoService.records[0]).toMatchObject({
            unitID: 'unit-1',
            undoMutations: [{ id: SetWorksheetHideMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', hidden: BooleanNumber.TRUE } }],
            redoMutations: [{ id: SetWorksheetHideMutation.id, params: { unitId: 'unit-1', subUnitId: 'sheet-1', hidden: BooleanNumber.FALSE } }],
        });

        worksheet.getConfig().hidden = WorksheetHiddenState.VISIBLE;
        expect(SetWorksheetShowCommand.handler(accessor, { unitId: 'unit-1', subUnitId: 'sheet-1' })).toBe(false);
    });

    it('does not show a worksheet when targeting, hide mutation, or activation fails', () => {
        const { univerInstanceService } = createWorkbookTarget();
        const noTargetAccessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, createCommandService()],
            [IUndoRedoService, createUndoRedoService()],
            [IUniverInstanceService, { ...univerInstanceService, getUnit: () => null }],
        ]));
        expect(SetWorksheetShowCommand.handler(noTargetAccessor, { unitId: 'missing', subUnitId: 'sheet-1' })).toBe(false);

        const failedHideAccessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, createCommandService({ [SetWorksheetHideMutation.id]: false })],
            [IUndoRedoService, createUndoRedoService()],
            [IUniverInstanceService, univerInstanceService],
        ]));
        expect(SetWorksheetShowCommand.handler(failedHideAccessor, { unitId: 'unit-1', subUnitId: 'sheet-1' })).toBe(false);

        const failedActiveAccessor = createAccessor(new Map<unknown, unknown>([
            [ICommandService, createCommandService({ [SetWorksheetActiveOperation.id]: false })],
            [IUndoRedoService, createUndoRedoService()],
            [IUniverInstanceService, univerInstanceService],
        ]));
        expect(SetWorksheetShowCommand.handler(failedActiveAccessor, { unitId: 'unit-1', subUnitId: 'sheet-1' })).toBe(false);
    });
});
