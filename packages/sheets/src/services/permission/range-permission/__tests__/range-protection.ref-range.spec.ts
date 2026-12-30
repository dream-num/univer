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

import type { Injector, Univer, Workbook } from '@univerjs/core';
import {
    createDefaultUser,
    Direction,
    IAuthzIoService,
    ICommandService,
    IPermissionService,
    IUniverInstanceService,
    RANGE_TYPE,
    RedoCommand,
    Tools,
    UndoCommand,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IRangeProtectionRule } from '../../../../models/range-protection-rule.model';
import { createTestBase, TEST_WORKBOOK_DATA_DEMO } from '../../../__tests__/util';
import { InsertColCommandId, InsertRowCommandId } from '../../../../commands/commands/insert-row-col.command';
import {
    MoveColsCommand,
    MoveColsCommandId,
    MoveRowsCommand,
    MoveRowsCommandId,
} from '../../../../commands/commands/move-rows-cols.command';
import {
    RemoveColByRangeCommand,
    RemoveColCommand,
    RemoveColCommandId,
    RemoveRowByRangeCommand,
    RemoveRowCommand,
    RemoveRowCommandId,
} from '../../../../commands/commands/remove-row-col.command';
import { RemoveSheetCommand } from '../../../../commands/commands/remove-sheet.command';
import { ReorderRangeCommandId } from '../../../../commands/commands/reorder-range.command';
import { AddRangeProtectionMutation } from '../../../../commands/mutations/add-range-protection.mutation';
import { AddWorksheetProtectionMutation } from '../../../../commands/mutations/add-worksheet-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../../../commands/mutations/delete-range-protection.mutation';
import { InsertColMutation, InsertRowMutation } from '../../../../commands/mutations/insert-row-col.mutation';
import { InsertSheetMutation } from '../../../../commands/mutations/insert-sheet.mutation';
import { MoveColsMutation, MoveRowsMutation } from '../../../../commands/mutations/move-rows-cols.mutation';
import { RemoveColMutation, RemoveRowMutation } from '../../../../commands/mutations/remove-row-col.mutation';
import { RemoveSheetMutation } from '../../../../commands/mutations/remove-sheet.mutation';
import { SetRangeProtectionMutation } from '../../../../commands/mutations/set-range-protection.mutation';
import { SetRangeValuesMutation } from '../../../../commands/mutations/set-range-values.mutation';
import {
    SetWorksheetPermissionPointsMutation,
} from '../../../../commands/mutations/set-worksheet-permission-points.mutation';
import { SetSelectionsOperation } from '../../../../commands/operations/selection.operation';
import { SheetPermissionInitController } from '../../../../controllers/permission/sheet-permission-init.controller';
import { RangeProtectionRenderModel } from '../../../../models/range-protection-render.model';
import { EditStateEnum, RangeProtectionRuleModel, ViewStateEnum } from '../../../../models/range-protection-rule.model';
import { RangeProtectionCache } from '../../../../models/range-protection.cache';
import { RefRangeService } from '../../../ref-range/ref-range.service';
import { SheetsSelectionsService } from '../../../selections/selection.service';
import { SheetInterceptorService } from '../../../sheet-interceptor/sheet-interceptor.service';
import { WorksheetCopyPermission } from '../../permission-point/worksheet/copy';
import { WorksheetInsertRowPermission } from '../../permission-point/worksheet/insert-row';
import { WorkbookPermissionService } from '../../workbook-permission/workbook-permission.service';
import { WorksheetProtectionPointModel } from '../../worksheet-permission/worksheet-permission-point.model';
import { WorksheetProtectionRuleModel } from '../../worksheet-permission/worksheet-permission-rule.model';
import { WorksheetPermissionService } from '../../worksheet-permission/worksheet-permission.service';
import { RangeProtectionRefRangeService } from '../range-protection.ref-range';

describe('RangeProtectionRefRangeService', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let service: RangeProtectionRefRangeService;
    let ruleModel: RangeProtectionRuleModel;
    let rangeProtectionCache: RangeProtectionCache;
    let sheetInterceptorService: SheetInterceptorService;
    let unitId: string;
    let subUnitId: string;
    let seed = 0;

    const createRule = (overrides?: Partial<IRangeProtectionRule>): IRangeProtectionRule => {
        seed += 1;
        return {
            id: `rule-${seed}`,
            permissionId: `permission-${seed}`,
            unitId,
            subUnitId,
            unitType: UnitObject.SelectRange,
            viewState: ViewStateEnum.OthersCanView,
            editState: EditStateEnum.DesignedUserCanEdit,
            ranges: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 3 }],
            ...overrides,
        };
    };

    beforeEach(() => {
        const data = Tools.deepClone(TEST_WORKBOOK_DATA_DEMO);
        data.sheetOrder = Object.keys(data.sheets);
        const testBed = createTestBase(data, [
            [SheetsSelectionsService],
            [RefRangeService],
            [SheetInterceptorService],
            [RangeProtectionRuleModel],
            [WorksheetProtectionRuleModel],
            [WorksheetProtectionPointModel],
            [WorkbookPermissionService],
            [WorksheetPermissionService],
            [SheetPermissionInitController],
            [RangeProtectionRenderModel],
            [RangeProtectionCache],
            [RangeProtectionRefRangeService],
        ]);

        univer = testBed.univer;
        get = testBed.get;
        commandService = get(ICommandService);
        rangeProtectionCache = get(RangeProtectionCache);
        ruleModel = get(RangeProtectionRuleModel);
        sheetInterceptorService = get(SheetInterceptorService);

        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        unitId = workbook.getUnitId();
        subUnitId = workbook.getActiveSheet()!.getSheetId();

        [
            AddRangeProtectionMutation,
            SetRangeProtectionMutation,
            InsertColMutation,
            InsertRowMutation,
            RemoveColMutation,
            RemoveRowMutation,
            MoveRowsMutation,
            MoveColsMutation,
        ].forEach((command) => commandService.registerCommand(command));

        service = get(RangeProtectionRefRangeService);
    });

    afterEach(() => {
        univer.dispose();
    });

    describe('worksheet permission history', () => {
        beforeEach(() => {
            for (const command of [
                MoveRowsCommand,
                MoveColsCommand,
                RemoveColByRangeCommand,
                RemoveRowByRangeCommand,
                RemoveSheetCommand,
                RemoveSheetMutation,
                InsertSheetMutation,
                SetRangeValuesMutation,
                SetSelectionsOperation,
                AddWorksheetProtectionMutation,
                DeleteRangeProtectionMutation,
                SetWorksheetPermissionPointsMutation,
            ]) {
                commandService.registerCommand(command);
            }
        });

        function removeColumn(endColumn = 1) {
            const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
            return commandService.syncExecuteCommand(RemoveColByRangeCommand.id, {
                unitId,
                subUnitId,
                range: { startRow: 0, endRow: sheet.getRowCount() - 1, startColumn: 1, endColumn },
            });
        }

        it.each([RemoveColByRangeCommand.id, RemoveSheetCommand.id])('restores the original policy once on undo of %s', async (id) => {
            const target = { unitId, subUnitId };
            const rules = [1, 5].map((row) => createRule({
                ranges: [{ startRow: row, endRow: row + 2, startColumn: 1, endColumn: 1 }],
            }));
            const points = get(WorksheetProtectionPointModel);
            const permissions = get(IPermissionService);
            const insert = new WorksheetInsertRowPermission(unitId, subUnitId);
            const copy = new WorksheetCopyPermission(unitId, subUnitId);
            const permissionId = await get(IAuthzIoService).create({
                objectType: UnitObject.Worksheet,
                worksheetObject: {
                    unitID: unitId,
                    name: '',
                    collaborators: [],
                    scope: undefined,
                    strategies: [
                        { action: UnitAction.InsertRow, role: UnitRole.Owner },
                        { action: UnitAction.Copy, role: UnitRole.Editor },
                    ],
                },
            });
            const rule = { ...target, permissionId };
            get(UserManagerService).setCurrentUser(createDefaultUser(UnitRole.Editor));
            get(WorksheetPermissionService);
            get(SheetPermissionInitController).initPermission();
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules });
            commandService.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { ...target, rule });
            await vi.waitFor(() => expect(permissions.getPermissionPoint(copy.id)?.value).toBe(true));
            expect(permissions.getPermissionPoint(insert.id)?.value).toBe(false);

            const removed = id === RemoveSheetCommand.id ? commandService.syncExecuteCommand(id, target) : removeColumn();
            expect(removed).toBe(true);
            expect(ruleModel.getSubunitRuleList(unitId, subUnitId)).toEqual([]);
            expect(points.getRule(unitId, subUnitId)).toBeUndefined();

            const restored: string[] = [];
            const subscription = points.pointChange$.subscribe((point) => restored.push(point.permissionId));
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            subscription.unsubscribe();
            expect(ruleModel.getSubunitRuleList(unitId, subUnitId)).toEqual(rules);
            expect(points.getRule(unitId, subUnitId)).toEqual(rule);
            expect(restored).toEqual([permissionId]);
            await vi.waitFor(() => expect(permissions.getPermissionPoint(copy.id)?.value).toBe(true));
            expect(permissions.getPermissionPoint(insert.id)?.value).toBe(false);

            expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
            expect(ruleModel.getSubunitRuleList(unitId, subUnitId)).toEqual([]);
            expect(points.getRule(unitId, subUnitId)).toBeUndefined();
        });

        describe.each([MoveRowsCommandId, MoveColsCommandId])('%s', (id) => {
            it.each([
                { from: 1, count: 1, to: 6, before: [[4, 7], [2, 3]], after: [[3, 7], [1, 2]] },
                { from: 1, count: 2, to: 7, before: [[5, 8], [3, 4]], after: [[3, 8], [1, 2]] },
                { from: 8, count: 2, to: 4, before: [[2, 4], [5, 6]], after: [[2, 6], [7, 8]] },
                { from: 2, count: 1, to: 5, before: [[1, 5]], after: [[1, 5]] },
                { from: 5, count: 2, to: 1, before: [[5, 6], [2, 3]], after: [[1, 2], [4, 5]] },
            ])('moves all areas together from $from to $to and keeps history stable', ({ from, count, to, before, after }) => {
                const rows = id === MoveRowsCommandId;
                const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
                const axis = (start: number, end: number) => rows
                    ? { startRow: start, endRow: end, startColumn: 0, endColumn: sheet.getColumnCount() - 1, rangeType: RANGE_TYPE.ROW }
                    : { startRow: 0, endRow: sheet.getRowCount() - 1, startColumn: start, endColumn: end, rangeType: RANGE_TYPE.COLUMN };
                const ranges = (parts: number[][]) => parts.map(([start, end], i) => rows
                    ? { startRow: start, endRow: end, startColumn: 1 + 2 * i, endColumn: 1 + 2 * i }
                    : { startRow: 1 + 2 * i, endRow: 1 + 2 * i, startColumn: start, endColumn: end });
                const rule = createRule({ ranges: ranges(before) });
                commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { unitId, subUnitId, rules: [rule] });
                const current = () => ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges;
                const range = axis(from, from + count - 1);
                expect(commandService.syncExecuteCommand(id, {
                    unitId,
                    subUnitId,
                    range,
                    fromRange: range,
                    toRange: axis(to, to),
                })).toBe(true);
                expect(current()).toEqual(ranges(after));
                expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
                expect(current()).toEqual(ranges(before));
                expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
                expect(current()).toEqual(ranges(after));
            });
        });

        it('keeps the original policies when moving part of one protection into another', () => {
            const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
            const area = (startRow: number, endRow: number) => ({ startRow, endRow, startColumn: 3, endColumn: 3 });
            const column = { startRow: 0, endRow: sheet.getRowCount() - 1, startColumn: 4, endColumn: 4, rangeType: RANGE_TYPE.COLUMN };
            const source = createRule({ ranges: [area(1, 3), column] });
            const target = createRule({ ranges: [area(4, 7)] });
            const rules = [source, target];
            const before = Tools.deepClone(rules);
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { unitId, subUnitId, rules });
            const current = () => rules.map((rule) => ruleModel.getRule(unitId, subUnitId, rule.id));
            const range = { startRow: 1, endRow: 1, startColumn: 0, endColumn: sheet.getColumnCount() - 1, rangeType: RANGE_TYPE.ROW };
            expect(commandService.syncExecuteCommand(MoveRowsCommandId, {
                unitId,
                subUnitId,
                range,
                fromRange: range,
                toRange: { ...range, startRow: 6, endRow: 6 },
            })).toBe(true);
            const after = [
                { ...source, ranges: [area(1, 2), area(5, 5), column] },
                { ...target, ranges: [area(3, 4), area(6, 7)] },
            ];
            expect(current()).toEqual(after);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            expect(current()).toEqual(before);
            expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
            expect(current()).toEqual(after);
        });

        it('shifts later areas of the same rule on row deletion and restores the original areas on undo', () => {
            const target = { unitId, subUnitId };
            const first = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 1 };
            const later = { startRow: 6, endRow: 8, startColumn: 3, endColumn: 3 };
            const rule = createRule({ ranges: Tools.deepClone([first, later]) });
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules: [rule] });
            const ranges = () => ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges;
            const after = [{ ...first, endRow: 2 }, { ...later, startRow: 5, endRow: 7 }];
            const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
            expect(commandService.syncExecuteCommand(RemoveRowByRangeCommand.id, {
                ...target,
                range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: sheet.getColumnCount() - 1 },
            })).toBe(true);
            expect(ranges()).toEqual(after);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            expect(ranges()).toEqual([first, later]);
            expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
            expect(ranges()).toEqual(after);
        });

        it('keeps whole rows and clips surviving areas on both sides of a multi-column deletion', () => {
            const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
            const row = { startRow: 0, endRow: 0, startColumn: 0, endColumn: sheet.getColumnCount() - 1, rangeType: RANGE_TYPE.ROW };
            const left = { startRow: 1, endRow: 3, startColumn: 0, endColumn: 1 };
            const right = { startRow: 4, endRow: 6, startColumn: 2, endColumn: 4 };
            const rule = createRule({ ranges: Tools.deepClone([row, left, right]) });
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { unitId, subUnitId, rules: [rule] });
            expect(removeColumn(2)).toBe(true);
            expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges).toEqual([
                { ...row, endColumn: row.endColumn - 2 },
                { ...left, endColumn: 0 },
                { ...right, startColumn: 1, endColumn: 2 },
            ]);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges).toEqual([row, left, right]);
        });

        it.each([
            { before: [[1, 1], [3, 3]], after: [[2, 2]] },
            { before: [[0, 0], [1, 1]], after: [[0, 0]] },
            { before: [[1, 2], [4, 4]], after: [[1, 1], [3, 3]] },
        ])('preserves the remaining areas of one rule across column deletion and replay: $before', ({ before, after }) => {
            const target = { unitId, subUnitId };
            const ranges = (columns: number[][]) => columns.map(([startColumn, endColumn]) => ({
                startRow: 1,
                endRow: 3,
                startColumn,
                endColumn,
            }));
            const rule = createRule({ ranges: ranges(before) });
            const policy = { ...target, permissionId: 'points' };
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules: [rule] });
            commandService.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { ...target, rule: policy });
            const check = (columns: number[][]) => {
                expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges).toEqual(ranges(columns));
                expect(get(WorksheetProtectionPointModel).getRule(unitId, subUnitId)).toEqual(policy);
            };

            expect(removeColumn()).toBe(true);
            check(after);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            check(before);
            expect(commandService.syncExecuteCommand(RedoCommand.id)).toBe(true);
            check(after);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            check(before);
        });

        it.each([
            { remaining: 'worksheet protection', range: undefined },
            { remaining: 'a separate range', range: { startRow: 1, endRow: 3, startColumn: 0, endColumn: 0 } },
            { remaining: 'a shortened range', range: { startRow: 5, endRow: 7, startColumn: 1, endColumn: 3 } },
        ])('keeps the policy bound when $remaining survives column deletion', ({ range }) => {
            const target = { unitId, subUnitId };
            const rule = { ...target, permissionId: 'points' };
            const rules = [createRule({ ranges: [{ startRow: 1, endRow: 3, startColumn: 1, endColumn: 1 }] })];
            if (range) {
                rules.push(createRule({ ranges: [range] }));
            } else {
                commandService.syncExecuteCommand(AddWorksheetProtectionMutation.id, {
                    ...target,
                    rule: {
                        ...target,
                        permissionId: 'sheet',
                        unitType: UnitObject.Worksheet,
                        viewState: ViewStateEnum.OthersCanView,
                        editState: EditStateEnum.OnlyMe,
                    },
                });
            }
            commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules });
            commandService.syncExecuteCommand(SetWorksheetPermissionPointsMutation.id, { ...target, rule });
            const points = get(WorksheetProtectionPointModel);
            const changes: string[] = [];
            const subscription = points.pointChange$.subscribe((point) => changes.push(point.permissionId));
            expect(removeColumn()).toBe(true);
            expect(ruleModel.getRule(unitId, subUnitId, rules[0].id)).toBeUndefined();
            expect(points.getRule(unitId, subUnitId)).toEqual(rule);
            expect(commandService.syncExecuteCommand(UndoCommand.id)).toBe(true);
            subscription.unsubscribe();
            expect(ruleModel.getRule(unitId, subUnitId, rules[0].id)).toEqual(rules[0]);
            expect(changes).toEqual([]);
        });
    });

    it('deletes rows crossing multiple protected ranges and restores cells and rules on undo', async () => {
        for (const command of [RemoveRowCommand, RemoveRowByRangeCommand, SetRangeValuesMutation, SetSelectionsOperation]) {
            commandService.registerCommand(command);
        }
        const target = { unitId, subUnitId };
        const sheet = get(IUniverInstanceService).getUnit<Workbook>(unitId)!.getSheetBySheetId(subUnitId)!;
        commandService.syncExecuteCommand(SetRangeValuesMutation.id, {
            ...target,
            cellValue: { 1: { 0: { v: 'A' } }, 2: { 0: { v: 'B' } }, 3: { 0: { v: 'C' } } },
        });
        const rules = [1, 2].map((column) => createRule({
            ranges: [{ startRow: 1, endRow: 3, startColumn: column, endColumn: column }],
        }));
        expect(commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules })).toBe(true);
        const readRanges = () => rules.map((rule) => ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges);
        const before = readRanges();
        expect(await commandService.executeCommand(RemoveRowCommand.id, {
            ...target,
            range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: sheet.getColumnCount() - 1 },
        })).toBe(true);
        expect(sheet.getCellRaw(2, 0)?.v).toBe('C');
        expect(readRanges().map((ranges) => ranges?.[0].endRow)).toEqual([2, 2]);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(sheet.getCellRaw(2, 0)?.v).toBe('B');
        expect(readRanges()).toEqual(before);
        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        expect(sheet.getCellRaw(2, 0)?.v).toBe('C');
        expect(readRanges().map((ranges) => ranges?.[0].endRow)).toEqual([2, 2]);
    });

    it('keeps protections in place when cells are reordered inside a range', () => {
        expect(service.refRangeHandle({ id: ReorderRangeCommandId }, unitId, subUnitId)).toEqual({ redos: [], undos: [] });
    });

    it('should generate set and delete mutations for delete-cols', () => {
        const partialRule = createRule({
            ranges: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 3 }],
        });
        ruleModel.addRule(unitId, subUnitId, partialRule);

        const partialResult = service.refRangeHandle({
            id: RemoveColCommandId,
            params: { range: { startRow: 0, endRow: 0, startColumn: 2, endColumn: 2 } },
        }, unitId, subUnitId);
        expect(partialResult.redos[0]).toMatchObject({
            id: SetRangeProtectionMutation.id,
            params: { rule: { ranges: [{ startRow: 0, endRow: 0, startColumn: 1, endColumn: 2 }] } },
        });

        const fullRule = createRule({
            ranges: [{ startRow: 1, endRow: 1, startColumn: 4, endColumn: 5 }],
        });
        ruleModel.addRule(unitId, subUnitId, fullRule);

        const fullResult = service.refRangeHandle({
            id: RemoveColCommandId,
            params: { range: { startRow: 1, endRow: 1, startColumn: 4, endColumn: 5 } },
        }, unitId, subUnitId);
        expect(fullResult.redos).toContainEqual({
            id: DeleteRangeProtectionMutation.id,
            params: { unitId, subUnitId, ruleIds: [fullRule.id] },
        });
    });

    it('shrinks protected ranges when protected rows are removed', () => {
        const rule = createRule({
            ranges: [{ startRow: 1, endRow: 5, startColumn: 2, endColumn: 4 }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        const result = service.refRangeHandle({
            id: RemoveRowCommandId,
            params: { range: { startRow: 3, endRow: 4, startColumn: 0, endColumn: 10 } },
        }, unitId, subUnitId);

        expect(result.redos).toEqual([{
            id: SetRangeProtectionMutation.id,
            params: {
                unitId,
                subUnitId,
                ruleId: rule.id,
                rule: expect.objectContaining({
                    ranges: [{ startRow: 1, endRow: 3, startColumn: 2, endColumn: 4 }],
                }),
            },
        }]);
        expect(result.undos[0]).toEqual({
            id: SetRangeProtectionMutation.id,
            params: { unitId, subUnitId, rule, ruleId: rule.id },
        });
    });

    it('should generate insert and move mutations for overlap rules', () => {
        const rule = createRule({
            ranges: [{ startRow: 5, endRow: 8, startColumn: 5, endColumn: 8 }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        const insertRows = service.refRangeHandle({
            id: InsertRowCommandId,
            params: { unitId, subUnitId, direction: Direction.UP, range: { startRow: 6, endRow: 7, startColumn: 0, endColumn: 9 } },
        }, unitId, subUnitId);
        expect(insertRows.redos[0]).toMatchObject({ params: { rule: { ranges: [{ startRow: 5, endRow: 10 }] } } });

        const insertCols = service.refRangeHandle({
            id: InsertColCommandId,
            params: { unitId, subUnitId, direction: Direction.LEFT, range: { startRow: 0, endRow: 9, startColumn: 6, endColumn: 7 } },
        }, unitId, subUnitId);
        expect(insertCols.redos[0]).toMatchObject({ params: { rule: { ranges: [{ startColumn: 5, endColumn: 10 }] } } });

        const moveRows = service.refRangeHandle({
            id: MoveRowsCommandId,
            params: {
                fromRange: { startRow: 2, endRow: 3, startColumn: 0, endColumn: 0 },
                toRange: { startRow: 6, endRow: 7, startColumn: 0, endColumn: 0 },
            },
        }, unitId, subUnitId);
        expect(moveRows.redos[0]).toMatchObject({ params: { rule: { ranges: [{ startRow: 3, endRow: 8 }] } } });

        const moveCols = service.refRangeHandle({
            id: MoveColsCommandId,
            params: {
                fromRange: { startRow: 0, endRow: 0, startColumn: 2, endColumn: 3 },
                toRange: { startRow: 0, endRow: 0, startColumn: 6, endColumn: 7 },
            },
        }, unitId, subUnitId);
        expect(moveCols.redos[0]).toMatchObject({ params: { rule: { ranges: [{ startColumn: 3, endColumn: 8 }] } } });
    });

    it('should rebuild cache when move mutation executes', async () => {
        const rebuildSpy = vi.spyOn(rangeProtectionCache, 'reBuildCache');

        await commandService.executeCommand(MoveRowsMutation.id, {
            unitId,
            subUnitId,
            sourceRange: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 },
            targetRange: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 1 },
        });

        expect(rebuildSpy).toHaveBeenCalledWith(unitId, subUnitId);
    });

    it('keeps range protection aligned when rows and columns are inserted or removed before it', async () => {
        const rule = createRule({
            ranges: [{ startRow: 5, endRow: 6, startColumn: 5, endColumn: 6 }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        await commandService.executeCommand(InsertRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 3, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 7, endRow: 8 });

        await commandService.executeCommand(RemoveRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 1, endRow: 1, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 6, endRow: 7 });

        await commandService.executeCommand(InsertColMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 10, startColumn: 2, endColumn: 3 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startColumn: 7, endColumn: 8 });

        await commandService.executeCommand(RemoveColMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 10, startColumn: 1, endColumn: 1 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startColumn: 6, endColumn: 7 });
    });

    it('keeps non-intersecting protected ranges aligned after row and column moves', async () => {
        const rowRule = createRule({
            ranges: [{ startRow: 5, endRow: 6, startColumn: 1, endColumn: 2 }],
        });
        const colRule = createRule({
            ranges: [{ startRow: 1, endRow: 2, startColumn: 5, endColumn: 6 }],
        });
        ruleModel.addRule(unitId, subUnitId, rowRule);
        ruleModel.addRule(unitId, subUnitId, colRule);

        await commandService.executeCommand(MoveRowsMutation.id, {
            unitId,
            subUnitId,
            sourceRange: { startRow: 1, endRow: 2, startColumn: 0, endColumn: 10 },
            targetRange: { startRow: 8, endRow: 9, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rowRule.id)?.ranges[0]).toMatchObject({ startRow: 3, endRow: 4 });

        await commandService.executeCommand(MoveColsMutation.id, {
            unitId,
            subUnitId,
            sourceRange: { startRow: 0, endRow: 10, startColumn: 1, endColumn: 2 },
            targetRange: { startRow: 0, endRow: 10, startColumn: 8, endColumn: 9 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, colRule.id)?.ranges[0]).toMatchObject({ startColumn: 3, endColumn: 4 });
    });

    it('keeps a whole column protected range whole through row edits', async () => {
        const rule = createRule({
            ranges: [{ startRow: 0, endRow: 9, startColumn: 1, endColumn: 1, rangeType: RANGE_TYPE.COLUMN }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        await commandService.executeCommand(InsertRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 0, endRow: 10, rangeType: RANGE_TYPE.COLUMN });

        await commandService.executeCommand(RemoveRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 3, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 0, endRow: 8, rangeType: RANGE_TYPE.COLUMN });

        // moving rows along the covered axis leaves a whole column protection range untouched
        await commandService.executeCommand(MoveRowsMutation.id, {
            unitId,
            subUnitId,
            sourceRange: { startRow: 1, endRow: 2, startColumn: 0, endColumn: 10 },
            targetRange: { startRow: 8, endRow: 9, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 0, endRow: 8, rangeType: RANGE_TYPE.COLUMN });
    });

    it('round trips a whole column protected range through an inserted row and its removal', async () => {
        const rule = createRule({
            ranges: [{ startRow: 0, endRow: 9, startColumn: 1, endColumn: 1, rangeType: RANGE_TYPE.COLUMN }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        await commandService.executeCommand(InsertRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 0, endRow: 10, rangeType: RANGE_TYPE.COLUMN });

        // undoing an insertion replays the inverse mutation, which has to shrink the range back
        await commandService.executeCommand(RemoveRowMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 2, endRow: 2, startColumn: 0, endColumn: 10 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startRow: 0, endRow: 9, rangeType: RANGE_TYPE.COLUMN });
    });

    it('keeps a whole row protected range whole through column edits', async () => {
        const rule = createRule({
            ranges: [{ startRow: 1, endRow: 1, startColumn: 0, endColumn: 9, rangeType: RANGE_TYPE.ROW }],
        });
        ruleModel.addRule(unitId, subUnitId, rule);

        await commandService.executeCommand(InsertColMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 10, startColumn: 0, endColumn: 0 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startColumn: 0, endColumn: 10, rangeType: RANGE_TYPE.ROW });

        await commandService.executeCommand(RemoveColMutation.id, {
            unitId,
            subUnitId,
            range: { startRow: 0, endRow: 10, startColumn: 2, endColumn: 3 },
        });
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)?.ranges[0]).toMatchObject({ startColumn: 0, endColumn: 8, rangeType: RANGE_TYPE.ROW });
    });

    it('keeps the original workbook subscribed after updating and disposing a workbook with the same sheet ID', () => {
        const range = { startRow: 1, endRow: 3, startColumn: 1, endColumn: 1 };
        const rule = createRule({ ranges: [range] });
        const target = { unitId, subUnitId };
        commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...target, rules: [rule] });
        const second = { unitId: 'other', subUnitId };
        univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
            id: second.unitId,
            sheetOrder: [subUnitId],
            sheets: { [subUnitId]: { id: subUnitId, rowCount: 10, columnCount: 10 } },
        });
        const other = createRule({ ...second, ranges: [{ ...range }] });
        commandService.syncExecuteCommand(AddRangeProtectionMutation.id, { ...second, rules: [other] });
        const remove = (unitId: string) => sheetInterceptorService.onCommandExecute({
            id: RemoveColCommand.id,
            params: { unitId, subUnitId, range: { ...range, startRow: 0, endRow: 9 } },
        });
        expect(remove(second.unitId).redos).toContainEqual({
            id: DeleteRangeProtectionMutation.id,
            params: { ...second, ruleIds: [other.id] },
        });
        commandService.registerCommand(DeleteRangeProtectionMutation);
        const { redos, undos } = remove(unitId);
        for (const step of [...redos, ...undos]) {
            expect(commandService.syncExecuteCommand(step.id, JSON.parse(JSON.stringify(step.params)))).toBe(true);
        }
        expect(ruleModel.getRule(unitId, subUnitId, rule.id)).toEqual(rule);
        expect(ruleModel.getRule(second.unitId, subUnitId, other.id)).toEqual(other);
        expect(get(IUniverInstanceService).disposeUnit(second.unitId)).toBe(true);
        expect(remove(unitId).redos).toEqual([{
            id: DeleteRangeProtectionMutation.id,
            params: { ...target, ruleIds: [rule.id] },
        }]);
    });

    it('should inject pre-redo and undo mutations when removing sheet', () => {
        const ruleA = createRule({ id: 'rule-a', permissionId: 'permission-a' });
        const ruleB = createRule({ id: 'rule-b', permissionId: 'permission-b' });
        ruleModel.addRule(unitId, subUnitId, ruleA);
        ruleModel.addRule(unitId, subUnitId, ruleB);

        const interceptorResult = sheetInterceptorService.onCommandExecute({
            id: RemoveSheetCommand.id,
            params: {
                unitId,
                subUnitId,
            },
        });

        expect(interceptorResult.preRedos).toEqual([
            {
                id: DeleteRangeProtectionMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    ruleIds: ['rule-a', 'rule-b'],
                },
            },
        ]);
        expect(interceptorResult.undos).toEqual([
            {
                id: AddRangeProtectionMutation.id,
                params: {
                    unitId,
                    subUnitId,
                    name: '',
                    rules: [ruleA, ruleB],
                },
            },
        ]);
    });
});
