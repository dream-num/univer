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

import type { ICommand, IRange, IWorkbookData, Workbook } from '@univerjs/core';
import {
    CommandType,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { AUTO_FILL_APPLY_TYPE, AutoFillCommand, SheetInterceptorService, UniverSheetsPlugin } from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { ISetSheetTableMutationParams } from '../../commands/mutations/set-sheet-table.mutation';
import type { ITableRangeEditBatch } from '../table-range.service';
import { SetSheetTableCommand } from '../../commands/commands/set-sheet-table.command';
import { SetSheetTableMutation } from '../../commands/mutations/set-sheet-table.mutation';
import enUS from '../../locale/en-US';
import { TableManager } from '../../models/table-manager';
import { UniverSheetsTablePlugin } from '../../plugin';
import { TABLE_RANGE_EDIT_INTERCEPT_ID, TableRangeService } from '../table-range.service';

const r = (startRow: number, endRow: number, startColumn: number, endColumn: number): IRange => ({
    startRow,
    endRow,
    startColumn,
    endColumn,
});

describe('TableRangeService', () => {
    function setup() {
        const univer = new Univer();
        onTestFinished(() => univer.dispose());
        univer.registerPlugin(UniverSheetsPlugin);
        univer.registerPlugin(UniverSheetsTablePlugin);
        univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'u1',
            name: 'Test',
            appVersion: 'test',
            locale: LocaleType.EN_US,
            styles: {},
            sheetOrder: ['s1', 's2'],
            sheets: {
                s1: {
                    id: 's1',
                    name: 'Data',
                    rowCount: 10,
                    columnCount: 10,
                    cellData: {
                        0: { 0: { v: 'Month' }, 1: { v: 'Sales' } },
                        1: { 0: { v: 'Jan' }, 1: { v: 10 } },
                        2: { 0: { v: 'Feb' }, 1: { v: 20 } },
                    },
                },
                s2: { id: 's2', name: 'Other', rowCount: 10, columnCount: 10, cellData: {} },
            },
        });
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit('u1');
        const locale = injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        return {
            manager: injector.get(TableManager),
            service: injector.get(TableRangeService),
            interceptors: injector.get(SheetInterceptorService),
            commands: injector.get(ICommandService),
            history: injector.get(IUndoRedoService),
        };
    }

    it('tracks table moves, deletions, and nested move exclusions while skipping tables without data rows', () => {
        const { manager, service } = setup();
        const range = r(0, 2, 0, 1);
        const moved = r(2, 4, 1, 2);
        manager.addTable('u1', 's1', 'Orders', range, ['Month', 'Sales'], 't1');
        manager.addTable('u1', 's1', 'LegacyEmpty', r(5, 5, 0, 1), ['A', 'B'], 't-bad');

        expect(service.getTableRange('u1', 's1', range)).toEqual({
            tableId: 't1',
            subUnitId: 's1',
            range,
            hasHeader: true,
            headerVisible: true,
            dataEndRow: range.endRow,
            isFullWidth: true,
        });
        expect(service.getTableRange('u1', 's1', r(5, 5, 0, 1))).toBeUndefined();
        expect(service.projectTableEdits('u1', 's1', r(5, 5, 0, 1), {
            tableId: 't-bad',
            edits: [{ kind: 'resize', newRange: r(5, 6, 0, 1) }],
        })).toBeUndefined();

        manager.moveTable('u1', 't1', 's1', moved);
        expect(service.getTableRange('u1', 's1', moved)?.range).toEqual(moved);

        manager.deleteTable('u1', 't1');
        expect(service.getTableRange('u1', 's1', moved)).toBeUndefined();

        expect(service.isExcludedFromMove('t1')).toBe(false);
        service.withExcludedMoveTable('t1', () => {
            expect(service.isExcludedFromMove('t1')).toBe(true);
            service.withExcludedMoveTable('t1', () => {
                expect(service.isExcludedFromMove('t1')).toBe(true);
            });
            expect(service.isExcludedFromMove('t1')).toBe(true);
        });
        expect(service.isExcludedFromMove('t1')).toBe(false);

        expect(() => service.withExcludedMoveTable('t1', () => {
            throw new Error('boom');
        })).toThrow('boom');
        expect(service.isExcludedFromMove('t1')).toBe(false);
    });

    it('reports range edits before SetSheetTableCommand changes the table layout', async () => {
        const { manager, service, interceptors, commands } = setup();
        const range = r(1, 3, 0, 2);
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');

        const projections: unknown[] = [];
        const disposable = interceptors.interceptAfterCommand({
            getMutations(command) {
                if (command.id === TABLE_RANGE_EDIT_INTERCEPT_ID) {
                    const batch = command.params as ITableRangeEditBatch;
                    // Interceptors can still read the original table bounds.
                    expect(manager.getTableById('u1', 't1')!.isShowHeader()).toBe(true);
                    expect(batch.events).toHaveLength(1);
                    expect(batch.events[0].editId).toBeTruthy();
                    expect(batch.events[0].undoEditId).toBeTruthy();
                    expect(batch.events[0].editId).not.toBe(batch.events[0].undoEditId);
                    projections.push(service.projectTableEdits(batch.unitId, batch.subUnitId, range, batch.events[0]));
                }
                return { redos: [], undos: [] };
            },
        });
        onTestFinished(() => disposable.dispose());

        expect(await commands.executeCommand(SetSheetTableCommand.id, {
            unitId: 'u1',
            tableId: 't1',
            options: { showHeader: false },
        })).toBe(true);
        expect(manager.getTableById('u1', 't1')!.isShowHeader()).toBe(false);
        expect(projections).toEqual([
            expect.objectContaining({
                before: range,
                after: range,
                change: expect.objectContaining({ previousHasHeader: true, hasHeader: false }),
            }),
        ]);
    });

    it('projects multi-table and sequential same-table batches via projectBatchSteps and checks excluded move ranges', () => {
        const { manager, service } = setup();
        manager.addTable('u1', 's1', 'SingleCol', r(0, 2, 0, 0), ['Month'], 't1');
        manager.addTable('u1', 's1', 'Second', r(0, 2, 3, 4), ['X', 'Y'], 't2');

        // Single-step multi-table move matches both tables while leaving ordinary/cross-sheet targets undefined.
        const multiSteps = service.projectBatchSteps(
            [
                { unitId: 'u1', subUnitId: 's1', range: r(1, 2, 0, 0) },
                { unitId: 'u1', subUnitId: 's2', range: r(1, 2, 0, 0) },
                { unitId: 'u1', subUnitId: 's1', range: r(1, 2, 4, 4) },
            ],
            {
                unitId: 'u1',
                subUnitId: 's1',
                events: [
                    { tableId: 't1', editId: 'e1', edits: [{ kind: 'move', toSubUnitId: 's2', toRange: r(0, 2, 0, 0) }] },
                    { tableId: 't2', editId: 'e2', edits: [{ kind: 'move', toSubUnitId: 's2', toRange: r(0, 2, 3, 4) }] },
                ],
            }
        );
        expect(multiSteps).toHaveLength(1);
        expect(multiSteps[0].matches[0]?.event.tableId).toBe('t1');
        expect(multiSteps[0].matches[0]?.projection.subUnitId).toBe('s2');
        expect(multiSteps[0].matches[1]).toBeUndefined();
        expect(multiSteps[0].matches[2]?.event.tableId).toBe('t2');
        expect(multiSteps[0].matches[2]?.projection.subUnitId).toBe('s2');

        // Sequential same-table expansion on a 1-column table A1:A3: default widens to A1:C3, while
        // mapNextReference lets a vector consumer keep A2:A3 single-column before step 2.
        const sequentialBatch: ITableRangeEditBatch = {
            unitId: 'u1',
            subUnitId: 's1',
            events: [
                { tableId: 't1', editId: 'c1', edits: [{ kind: 'insert', axis: 'column', index: 1, count: 1 }] },
                { tableId: 't1', editId: 'c2', edits: [{ kind: 'insert', axis: 'column', index: 2, count: 1 }] },
            ],
        };
        const defaultSteps = service.projectBatchSteps([{ unitId: 'u1', subUnitId: 's1', range: r(0, 2, 0, 0) }], sequentialBatch);
        expect(defaultSteps).toHaveLength(2);
        expect(defaultSteps[0].matches[0]?.projection.after).toEqual(r(0, 2, 0, 1));
        expect(defaultSteps[1].matches[0]?.projection.after).toEqual(r(0, 2, 0, 2));

        const clippedSteps = service.projectBatchSteps(
            [{ unitId: 'u1', subUnitId: 's1', range: r(1, 2, 0, 0) }],
            sequentialBatch,
            (_index, current, match) => ({
                ...current,
                range: {
                    ...match.projection.after!,
                    startRow: current.range.startRow,
                    endColumn: current.range.startColumn,
                },
            })
        );
        expect(clippedSteps).toHaveLength(2);
        expect(clippedSteps[0].matches[0]?.projection.change.isFullWidth).toBe(true);
        // After keeping step 1 single-column on expanded A1:B3, step 2 treats A2:A3 as a subset unaffected by col C.
        expect(clippedSteps[1].matches[0]).toBeUndefined();

        // isAnyRangeExcludedFromMove detects excluded tables and ignores invalid/unrelated targets.
        const targets = [
            { unitId: 'u1', subUnitId: 's1', range: r(-1, 0, -1, 0) },
            { unitId: 'u1', subUnitId: 's1', range: r(1, 2, 4, 4) },
        ];
        expect(service.isAnyRangeExcludedFromMove(targets)).toBe(false);
        service.withExcludedMoveTable('t1', () => {
            expect(service.isAnyRangeExcludedFromMove(targets)).toBe(false);
        });
        service.withExcludedMoveTable('t2', () => {
            expect(service.isAnyRangeExcludedFromMove(targets)).toBe(true);
        });
    });

    it('interleaves multi-step AutoFill collectGroup mutations per editId in Redo and reverse step order in Undo without overwriting same editId', async () => {
        const { manager, interceptors, commands, history } = setup();
        manager.addTable('u1', 's1', 'Orders', r(0, 2, 0, 1), ['Month', 'Sales'], 't1');

        const noopMutation: ICommand<{ tag: string }> = {
            id: 'test.table-range.group-noop',
            type: CommandType.MUTATION,
            handler: () => true,
        };
        commands.registerCommand(noopMutation);

        const d1 = interceptors.interceptAfterCommand({
            getMutations(cmd) {
                if (cmd.id !== TABLE_RANGE_EDIT_INTERCEPT_ID) return { redos: [], undos: [] };
                const batch = cmd.params as ITableRangeEditBatch;
                if (batch.collectGroup) {
                    batch.events.forEach((event, idx) => {
                        batch.collectGroup!({
                            editId: event.editId,
                            redos: [{ id: noopMutation.id, params: { tag: `chartA-redo-${idx}` } }],
                            undos: [{ id: noopMutation.id, params: { tag: `chartA-undo-${idx}` } }],
                        });
                        batch.collectGroup!({
                            editId: event.editId,
                            redos: [{ id: noopMutation.id, params: { tag: `chartB-redo-${idx}` } }],
                            undos: [{ id: noopMutation.id, params: { tag: `chartB-undo-${idx}` } }],
                        });
                    });
                    return { redos: [], undos: [] };
                }
                return { redos: [], undos: [] };
            },
        });
        const d2 = interceptors.interceptAfterCommand({
            getMutations(cmd) {
                if (cmd.id !== TABLE_RANGE_EDIT_INTERCEPT_ID) return { redos: [], undos: [] };
                return {
                    redos: [{ id: noopMutation.id, params: { tag: 'ungrouped-redo' } }],
                    undos: [{ id: noopMutation.id, params: { tag: 'ungrouped-undo' } }],
                };
            },
        });
        onTestFinished(() => {
            d1.dispose();
            d2.dispose();
        });

        expect(await commands.executeCommand(AutoFillCommand.id, {
            unitId: 'u1',
            subUnitId: 's1',
            sourceRange: r(1, 2, 1, 1),
            targetRange: r(1, 2, 1, 3),
            applyType: AUTO_FILL_APPLY_TYPE.COPY,
        })).toBe(true);

        const topUndo = history.pitchTopUndoElement()!;
        const summarize = (list: typeof topUndo.redoMutations) => list
            .filter((m) => m.id === SetSheetTableMutation.id || m.id === noopMutation.id)
            .map((m) => m.id === SetSheetTableMutation.id
                ? `table-${(m.params as ISetSheetTableMutationParams).config.rowColOperation?.index}`
                : (m.params as { tag: string }).tag);

        expect(summarize(topUndo.redoMutations)).toEqual([
            'table-2',
            'chartA-redo-0',
            'chartB-redo-0',
            'table-3',
            'chartA-redo-1',
            'chartB-redo-1',
            'ungrouped-redo',
        ]);
        expect(summarize(topUndo.undoMutations)).toEqual([
            'table-3',
            'chartA-undo-1',
            'chartB-undo-1',
            'table-2',
            'chartA-undo-0',
            'chartB-undo-0',
            'ungrouped-undo',
        ]);
    });
});
