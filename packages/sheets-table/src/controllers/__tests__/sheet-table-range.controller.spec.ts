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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import {
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    IExclusiveRangeService,
    InsertColMutation,
    InsertRowMutation,
    MoveColsMutation,
    MoveRowsMutation,
    RefRangeService,
    RemoveColCommand,
    RemoveColMutation,
    RemoveRowMutation,
    RemoveSheetMutation,
} from '@univerjs/sheets';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { FEATURE_TABLE_ID } from '../../const';
import enUS from '../../locale/en-US';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { IRangeOperationTypeEnum, IRowColTypeEnum } from '../../types/type';

describe('SheetTableRangeController', () => {
    function setup() {
        const univer = new Univer();
        onTestFinished(() => univer.dispose());
        univer.registerPlugin(UniverSheetsTablePlugin);
        univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'u1',
            name: 'Test',
            appVersion: 'test',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['s1', 's2'],
            sheets: {
                s1: { id: 's1', name: 'Data', rowCount: 10, columnCount: 10, cellData: {} },
                s2: { id: 's2', name: 'Other', rowCount: 10, columnCount: 10, cellData: {} },
            },
        });
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit('u1');
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        const manager = injector.get(TableManager);
        const refs = injector.get(RefRangeService);
        const exclusive = injector.get(IExclusiveRangeService);
        return { manager, refs, exclusive, commands: injector.get(ICommandService) };
    }

    it('synchronizes exclusive and watched ranges on add, move and delete', () => {
        const { manager, refs, exclusive } = setup();
        const ranges = () => exclusive.getExclusiveRanges('u1', 's1', FEATURE_TABLE_ID);
        const range = { startRow: 1, endRow: 3, startColumn: 0, endColumn: 2 };
        const moved = { startRow: 2, endRow: 4, startColumn: 1, endColumn: 3 };
        const changed = vi.fn();
        const watcher = refs.watchTableRange('u1', 's1', range, changed);
        onTestFinished(() => watcher.dispose());

        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');
        expect(ranges()).toMatchObject([{ range, groupId: 't1' }]);
        expect(refs.getTableRange('u1', 's1', range)).toEqual({ range, hasHeader: true, headerVisible: true, dataEndRow: range.endRow });
        manager.moveTable('u1', 't1', 's1', moved);
        expect(ranges()).toMatchObject([{ range: moved, groupId: 't1' }]);
        expect(changed).toHaveBeenLastCalledWith(range, moved, expect.objectContaining({ subUnitId: 's1', hasHeader: true }));
        manager.deleteTable('u1', 't1');
        expect(ranges()).toEqual([]);
        expect(changed).toHaveBeenLastCalledWith(moved, moved, { before: moved, after: moved, subUnitId: 's1' });
        expect(refs.getTableRange('u1', 's1', moved)).toBeUndefined();
    });

    it.each([
        [MoveRowsMutation, { startRow: 0, endRow: 0, startColumn: 0, endColumn: 9 }, { startRow: 8, endRow: 8, startColumn: 0, endColumn: 9 }],
        [MoveColsMutation, { startRow: 0, endRow: 9, startColumn: 0, endColumn: 0 }, { startRow: 0, endRow: 9, startColumn: 8, endColumn: 8 }],
    ] as const)('uses the same worksheet geometry as watchRange for $0.id', (mutation, sourceRange, targetRange) => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 2, endRow: 5, startColumn: 2, endColumn: 4 };
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');
        const ordinary = vi.fn();
        const changed = vi.fn();
        refs.watchRange('u1', 's1', range, ordinary);
        refs.watchTableRange('u1', 's1', range, changed);
        expect(commands.syncExecuteCommand(mutation.id, { unitId: 'u1', subUnitId: 's1', sourceRange, targetRange })).toBe(true);
        expect(ordinary).toHaveBeenCalledOnce();
        expect(changed.mock.calls).toEqual(ordinary.mock.calls);
    });

    it('rebinds the worksheet watch after a Table move and stops on sheet removal', () => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 2, endRow: 5, startColumn: 2, endColumn: 4 };
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');
        const changed = vi.fn();
        refs.watchTableRange('u1', 's1', range, changed);
        const expanded = { ...range, endRow: 6 };
        manager.moveTable('u1', 't1', 's2', expanded);
        expect(changed).toHaveBeenLastCalledWith(range, expanded, expect.objectContaining({ subUnitId: 's2', hasHeader: true }));
        expect(commands.syncExecuteCommand(RemoveSheetMutation.id, { unitId: 'u1', subUnitId: 's2' })).toBe(true);
        expect(changed).toHaveBeenLastCalledWith(expanded, null);
        manager.updateTableRange('u1', 't1', { newRange: range });
        expect(changed).toHaveBeenCalledTimes(2);
    });

    it('shifts a Table and an ordinary reference exactly once on worksheet insertion and removal', () => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');
        const ordinary = vi.fn();
        const changed = vi.fn();
        refs.watchTableRange('u1', 's1', range, changed);
        refs.watchRange('u1', 's1', range, ordinary);
        const row = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 9 };
        const column = { startRow: 0, endRow: 9, startColumn: 0, endColumn: 0 };
        for (const [mutation, target] of [[InsertRowMutation, row], [InsertColMutation, column], [RemoveRowMutation, row], [RemoveColMutation, column]] as const) {
            expect(commands.syncExecuteCommand(mutation.id, { unitId: 'u1', subUnitId: 's1', range: target })).toBe(true);
            expect(changed.mock.calls).toEqual(ordinary.mock.calls);
        }
        expect(changed).toHaveBeenCalledTimes(4);
        manager.updateTableRange('u1', 't1', { newRange: { ...range, endRow: 5 } });
        expect(changed).toHaveBeenLastCalledWith(range, { ...range, endRow: 5 }, expect.objectContaining({ subUnitId: 's1', hasHeader: true }));
    });

    it('tracks consecutive Table and worksheet changes without waiting between commands', () => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');
        const changed = vi.fn();
        refs.watchTableRange('u1', 's1', range, changed);
        const expanded = { ...range, endRow: 5 };
        manager.updateTableRange('u1', 't1', { newRange: expanded });
        expect(commands.syncExecuteCommand(InsertRowMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 9 },
        })).toBe(true);
        const shifted = { ...expanded, startRow: 2, endRow: 6 };
        const wider = { ...shifted, endColumn: 4 };
        manager.updateTableRange('u1', 't1', { newRange: wider });
        expect(changed.mock.calls).toEqual([
            [range, expanded, expect.objectContaining({ subUnitId: 's1', hasHeader: true })],
            [expanded, shifted],
            [shifted, wider, expect.objectContaining({ subUnitId: 's1', hasHeader: true })],
        ]);
    });

    it('matches a retained data-only reference when the Table grows to contain it again', () => {
        const { manager, refs } = setup();
        const range = { startRow: 1, endRow: 3, startColumn: 0, endColumn: 2 };
        const data = { ...range, startRow: 2 };
        manager.addTable('u1', 's1', 'Orders', { ...range, endColumn: 1 }, ['A', 'B'], 't1');
        const changed = vi.fn();
        refs.watchTableRange('u1', 's1', data, changed);
        manager.updateTableRange('u1', 't1', { newRange: range });
        expect(refs.getTableRange('u1', 's1', data)).toMatchObject({ hasHeader: false, headerVisible: true });
        expect(changed).toHaveBeenLastCalledWith(data, data, expect.objectContaining({ hasHeader: false }));
        const taller = { ...range, endRow: 4 };
        manager.updateTableRange('u1', 't1', { newRange: taller });
        expect(changed).toHaveBeenLastCalledWith(data, taller, expect.objectContaining({ hasHeader: true }));
    });

    it('keeps a selected column in place on left-edge resizes and translates it on a same-sheet move', () => {
        const { manager, refs } = setup();
        const range = { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3 };
        const selected = { ...range, startColumn: 2, endColumn: 2 };
        manager.addTable('u1', 's1', 'Orders', range, ['Sales', 'Cost', 'Profit'], 't1');
        const subset = vi.fn();
        const full = vi.fn();
        refs.watchTableRange('u1', 's1', selected, subset);
        refs.watchTableRange('u1', 's1', range, full);
        for (const startColumn of [0, 1, 2]) {
            const newRange = { ...range, startColumn };
            manager.updateTableRange('u1', 't1', { newRange });
            expect(subset).toHaveBeenLastCalledWith(selected, selected, expect.objectContaining({ isFullWidth: false }));
            expect(full.mock.lastCall?.[1]).toEqual(newRange);
        }
        manager.moveTable('u1', 't1', 's1', { ...range, startColumn: 5, endColumn: 6 });
        expect(subset.mock.lastCall?.[1]).toEqual({ ...selected, startColumn: 5, endColumn: 5 });
    });

    it('tracks excluded cells as ordinary references until the Table covers the shifted cells again', () => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3 };
        const selected = { ...range, endColumn: 1 };
        manager.addTable('u1', 's1', 'Orders', range, ['Sales', 'Cost', 'Profit'], 't1');
        const changed = vi.fn();
        refs.watchTableRange('u1', 's1', selected, changed);
        manager.updateTableRange('u1', 't1', { newRange: { ...range, startColumn: 2, endRow: 3 } });
        expect(changed.mock.lastCall?.[1]).toEqual(selected);
        expect(commands.syncExecuteCommand(InsertColMutation.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 9, startColumn: 0, endColumn: 0 },
        })).toBe(true);
        const shifted = { ...selected, startColumn: 2, endColumn: 2 };
        expect(changed).toHaveBeenLastCalledWith(selected, shifted);
        const restored = { ...range, startColumn: 2, endColumn: 4 };
        manager.updateTableRange('u1', 't1', { newRange: restored });
        manager.updateTableRange('u1', 't1', { newRange: { ...restored, endRow: 4 } });
        expect(changed.mock.lastCall?.[1]).toEqual({ ...shifted, endRow: 4 });
    });

    it.each([0, 1, 2])('restores full width when undo recreates a Table after deleting worksheet column %i', async (column) => {
        const { manager, refs, commands } = setup();
        const range = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 2 };
        manager.addTable('u1', 's1', 'Orders', range, ['Month', 'Sales', 'Cost'], 't1');
        const ordinary = vi.fn();
        const changed = vi.fn();
        refs.watchRange('u1', 's1', range, ordinary);
        refs.watchTableRange('u1', 's1', range, changed);
        const removed = { ...range, endColumn: 1 };
        // Ordinary references do not expand when the restored column is just outside either edge.
        const restored = [{ ...range, startColumn: 1 }, range, removed][column];
        const check = (deleted: boolean) => {
            expect(ordinary.mock.lastCall?.[1]).toEqual(deleted ? removed : restored);
            expect(changed.mock.lastCall?.[1]).toEqual(deleted ? removed : range);
        };
        expect(await commands.executeCommand(RemoveColCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            range: { startRow: 0, endRow: 9, startColumn: column, endColumn: column },
        })).toBe(true);
        check(true);
        expect(changed).toHaveBeenCalledExactlyOnceWith(range, removed, expect.objectContaining({ columnIndex: column }));
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        check(false);
        expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
        check(true);
        expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
        check(false);
        const wider = { ...range, endColumn: 3 };
        manager.updateTableRange('u1', 't1', { newRange: wider });
        expect(changed.mock.lastCall?.[1]).toEqual(wider);
        expect(ordinary.mock.lastCall?.[1]).toEqual(restored);
    });

    it('does not widen subsets or retain a full-width binding after conversion to an ordinary range', async () => {
        const { manager, refs } = setup();
        const range = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 };
        const subset = { ...range, endColumn: 0 };
        const wider = { ...range, endColumn: 2 };
        const full = vi.fn();
        const selected = vi.fn();
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B'], 't1');
        refs.watchTableRange('u1', 's1', range, full);
        refs.watchTableRange('u1', 's1', subset, selected);
        manager.deleteTable('u1', 't1');
        manager.addTable('u1', 's1', 'Orders', wider, ['A', 'B', 'C'], 't1');
        expect(full.mock.lastCall?.[1]).toEqual(wider);
        expect(selected.mock.lastCall?.[1]).toEqual(subset);
        manager.deleteTable('u1', 't1');
        await Promise.resolve();
        manager.addTable('u1', 's1', 'Orders', { ...wider, endColumn: 3 }, ['A', 'B', 'C', 'D'], 't1');
        expect(full.mock.lastCall?.[1]).toEqual(wider);
    });

    it('keeps selected columns through insertion, deletion and cross-sheet movement', () => {
        const { manager, refs } = setup();
        const range = { startRow: 2, endRow: 6, startColumn: 2, endColumn: 5 };
        const selected = { ...range, startColumn: 3, endColumn: 4 };
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C', 'D'], 't1');
        const changed = vi.fn();
        const ignored = vi.fn();
        const watcher = refs.watchTableRange('u1', 's1', selected, changed);
        refs.watchTableRange('u1', 's1', { ...range, endRow: 4 }, ignored);
        refs.watchTableRange('u1', 's2', range, ignored);
        refs.watchTableRange('other', 's1', range, ignored);
        refs.watchRange('u1', 's1', selected, ignored);
        const operate = (index: number, operationType: IRangeOperationTypeEnum) =>
            manager.operationTableRowCol('u1', 't1', { operationType, rowColType: IRowColTypeEnum.Col, index, count: 1 });
        operate(3, IRangeOperationTypeEnum.Insert);
        const shifted = { ...selected, startColumn: 4, endColumn: 5 };
        expect(changed).toHaveBeenLastCalledWith(selected, shifted, expect.objectContaining({ subUnitId: 's1', hasHeader: true }));
        operate(3, IRangeOperationTypeEnum.Delete);
        expect(changed).toHaveBeenLastCalledWith(shifted, selected, expect.objectContaining({ subUnitId: 's1', hasHeader: true }));
        operate(4, IRangeOperationTypeEnum.Insert);
        const widened = { ...selected, endColumn: 5 };
        expect(changed).toHaveBeenLastCalledWith(selected, widened, expect.objectContaining({ columnIndex: 4, isFullWidth: false, hasHeader: true }));
        const moved = { startRow: 0, endRow: 4, startColumn: 0, endColumn: 4 };
        manager.moveTable('u1', 't1', 's2', moved);
        expect(changed).toHaveBeenLastCalledWith(widened, { ...moved, startColumn: 1, endColumn: 3 }, expect.objectContaining({ subUnitId: 's2', hasHeader: true }));
        watcher.dispose();
        manager.moveTable('u1', 't1', 's1', range);
        expect(changed).toHaveBeenCalledTimes(4);
        expect(ignored).not.toHaveBeenCalled();
    });
});
