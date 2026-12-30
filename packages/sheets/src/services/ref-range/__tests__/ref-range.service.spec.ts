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

import type {
    Dependency,
    ICommand,
    IDisposable,
    IRange,
    IWorkbookData,
    Nullable,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import {
    ICommandService,
    ILogService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleType,
    LogLevel,
    Plugin,
    Rectangle,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IInsertColMutationParams } from '../../../basics';
import type { IMoveRangeCommandParams } from '../../../commands/commands/move-range.command';
import type { ITableRangeChange, ITableRangeProvider } from '../ref-range.service';
import { createTestBase, TEST_WORKBOOK_DATA_DEMO } from '../../__tests__/util';
import { MoveRangeCommand } from '../../../commands/commands/move-range.command';
import { ReorderRangeCommand } from '../../../commands/commands/reorder-range.command';
import { InsertColMutation, InsertRowMutation } from '../../../commands/mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../../commands/mutations/move-range.mutation';
import { SetSelectionsOperation } from '../../../commands/operations/selection.operation';
import { SheetsSelectionsService } from '../../selections/selection.service';
import { SheetInterceptorService } from '../../sheet-interceptor/sheet-interceptor.service';
import { RefRangeService } from '../ref-range.service';
import { adjustRangeOnMutation } from '../util';

const TEST_WORKBOOK_DATA: IWorkbookData = {
    id: 'test',
    appVersion: '3.0.0-alpha',
    sheets: {
        sheet1: {
            id: 'sheet1',
            cellData: {
                0: {
                    0: {
                        v: 'A1',
                    },
                    1: {
                        v: 'A2',
                    },
                },
            },
            rowCount: 10,
            columnCount: 10,
        },
        sheet2: {
            id: 'sheet2',
        },
    },
    locale: LocaleType.ZH_CN,
    name: '',
    sheetOrder: [],
    styles: {},
};

export function createRefRangeTestBed() {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    class TestPlugin extends Plugin {
        static override pluginName = 'test-plugin';
        static override type = UniverInstanceType.UNIVER_SHEET;

        constructor(
            _config: undefined,
            @Inject(Injector) override readonly _injector: Injector
        ) {
            super();
        }
    }

    ([
        [RefRangeService],
        [SheetsSelectionsService],
        [SheetInterceptorService],
    ] as Dependency[]).forEach((d) => injector.add(d));

    const commandService = get(ICommandService);

    ([
        InsertColMutation,
        InsertRowMutation,
    ] as ICommand[]).forEach((command) => commandService.registerCommand(command));

    univer.registerPlugin(TestPlugin);
    const sheet = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, TEST_WORKBOOK_DATA);

    const univerInstanceService = get(IUniverInstanceService);
    univerInstanceService.focusUnit('test');

    const logService = get(ILogService);
    logService.setLogLevel(LogLevel.SILENT);

    return {
        univer,
        get,
        sheet,
    };
}

describe('test "RefRangeService"', () => {
    it('dispatches a background sort to ranges on the worksheet in the command', () => {
        const bed = createRefRangeTestBed();
        try {
            const service = bed.get(RefRangeService);
            const range = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 };
            for (const subUnitId of ['sheet1', 'sheet2']) {
                service.registerRefRange(range, () => ({ redos: [{ id: subUnitId, params: {} }], undos: [] }), 'test', subUnitId);
            }
            const result = bed.get(SheetInterceptorService).onCommandExecute({
                id: ReorderRangeCommand.id,
                params: { unitId: 'test', subUnitId: 'sheet2', range, order: { 0: 1, 1: 0 } },
            });
            expect(result.redos).toEqual([{ id: 'sheet2', params: {} }]);
        } finally {
            bed.univer.dispose();
        }
    });

    it('emits one business mutation when one registration observes both sheets of a cut', () => {
        const bed = createRefRangeTestBed();
        try {
            const ref = bed.get(RefRangeService);
            const range = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
            const update = () => ({ redos: [{ id: 'update-rule', params: {} }], undos: [{ id: 'restore-rule', params: {} }] });
            ref.registerRefRange(range, update, 'test', 'sheet1');
            ref.registerRefRange(range, update, 'test', 'sheet2');
            const result = bed.get(SheetInterceptorService).onCommandExecute({
                id: MoveRangeCommand.id,
                params: { fromUnitId: 'test', fromSubUnitId: 'sheet1', fromRange: range, toSubUnitId: 'sheet2', toRange: range },
            });
            expect(result.redos).toEqual([{ id: 'update-rule', params: {} }]);
            expect(result.undos).toEqual([{ id: 'restore-rule', params: {} }]);
        } finally {
            bed.univer.dispose();
        }
    });
    let univer: Univer;
    let refRangeService: RefRangeService;
    let commandService: ICommandService;

    describe('test "watchRange"', () => {
        beforeEach(() => {
            const bed = createRefRangeTestBed();

            univer = bed.univer;
            refRangeService = bed.get(RefRangeService);
            commandService = bed.get(ICommandService);
        });

        afterEach(() => {
            univer.dispose();
        });

        it('forwards the Table row position and avoids counting the same worksheet insertion twice', async () => {
            const before = { startRow: 1, endRow: 4, startColumn: 1, endColumn: 3 };
            const after = { ...before, endRow: 5 };
            const change = { before, after, subUnitId: 'sheet1', rowIndex: 3 };
            const changed = vi.fn();
            let pushTableChange: (event: ITableRangeChange) => void;
            let current: Nullable<IRange> = null;
            let sheetId = '';
            let notify: Parameters<ITableRangeProvider['createSession']>[3]['onNotify'] | undefined;
            let pendingTable: ITableRangeChange | undefined;
            let pendingSheet: Nullable<IRange> | undefined;

            const provider = refRangeService.registerTableRangeProvider({
                getTableRange: (_unitId, _sheetId, range) => ({ range, hasHeader: true, headerVisible: true, dataEndRow: range.endRow }),
                createSession: (_unitId, initialSheetId, initialRange, hooks) => {
                    sheetId = initialSheetId;
                    current = { ...initialRange };
                    notify = hooks.onNotify;
                    pushTableChange = (event) => {
                        pendingTable = event;
                        hooks.onPendingChange();
                    };
                    return {
                        getSnapshot: () => ({ subUnitId: sheetId, range: current }),
                        getInitialNotification: () => undefined,
                        dispose: vi.fn(),
                    };
                },
                onSheetMutation(_unitId, mutation) {
                    if (!current) return false;
                    const next = adjustRangeOnMutation(current, mutation);
                    if (next && !Rectangle.equals(next, current)) {
                        pendingSheet = next;
                    }
                    return true;
                },
                flush() {
                    if (!current || !notify) return;
                    if (pendingTable) {
                        const event = pendingTable;
                        pendingTable = undefined;
                        pendingSheet = undefined;
                        current = event.after;
                        notify({ before: event.before, after: event.after, subUnitId: event.subUnitId, change: event });
                        return;
                    }
                    if (pendingSheet !== undefined) {
                        const prev = current;
                        const next = pendingSheet;
                        pendingSheet = undefined;
                        current = next;
                        notify({ before: prev, after: next, subUnitId: sheetId });
                    }
                },
            });
            const watcher = refRangeService.watchTableRange('test', 'sheet1', before, changed);
            const insert = () => commandService.syncExecuteCommand(InsertRowMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 3, endRow: 3, startColumn: 0, endColumn: 9 },
            });
            pushTableChange!(change);
            expect(insert()).toBe(true);
            await Promise.resolve();
            expect(changed).toHaveBeenCalledExactlyOnceWith(before, after, change);
            expect(insert()).toBe(true);
            await Promise.resolve();
            expect(changed).toHaveBeenLastCalledWith(after, { ...after, endRow: 6 });
            watcher.dispose();
            provider.dispose();
        });

        it('keeps ordinary reference tracking active while a Table provider loads and unloads', () => {
            const range = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 2 };
            const changed = vi.fn();
            const ordinary = vi.fn();
            const insert = () => commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            });
            const watcher = refRangeService.watchTableRange('test', 'sheet1', range, changed);
            refRangeService.watchRange('test', 'sheet1', range, ordinary);
            expect(insert()).toBeTruthy();
            const expanded = { ...range, endColumn: 4 };
            const dispose = vi.fn();
            let snapshot: () => { subUnitId: string; range: Nullable<IRange> };
            let current: Nullable<IRange> = null;
            let activeSheet = '';
            let notify: Parameters<ITableRangeProvider['createSession']>[3]['onNotify'] | undefined;
            const pending: Array<{ before: IRange; after: Nullable<IRange>; subUnitId: string }> = [];
            const createSession = vi.fn<ITableRangeProvider['createSession']>((_unitId, sheetId, initialRange, hooks) => {
                activeSheet = sheetId;
                current = { ...initialRange };
                notify = hooks.onNotify;
                snapshot = () => ({ subUnitId: activeSheet, range: current });
                return {
                    getSnapshot: snapshot,
                    getInitialNotification: () => undefined,
                    dispose,
                };
            });
            const provider = refRangeService.registerTableRangeProvider({
                getTableRange: () => undefined,
                createSession,
                onSheetMutation(_unitId, mutation) {
                    if (!current) return false;
                    const next = adjustRangeOnMutation(current, mutation);
                    if (next && Rectangle.equals(next, current)) return false;
                    pending.push({ before: current, after: next, subUnitId: activeSheet });
                    current = next;
                    return false;
                },
                flush() {
                    if (!notify) return;
                    for (const item of pending.splice(0)) {
                        notify(item);
                    }
                },
            });
            expect(createSession).toHaveBeenCalledWith('test', 'sheet1', expanded, expect.any(Object));
            expect(snapshot!().range).toEqual(expanded);
            expect(insert()).toBeTruthy();
            const wider = { ...expanded, endColumn: 5 };
            expect(snapshot!().range).toEqual(wider);
            expect(changed).toHaveBeenLastCalledWith(expanded, wider);
            expect(ordinary).toHaveBeenCalledTimes(2);
            provider.dispose();
            expect(dispose).toHaveBeenCalledTimes(1);
            expect(insert()).toBeTruthy();
            expect(changed).toHaveBeenLastCalledWith(wider, { ...wider, endColumn: 6 });
            watcher.dispose();
            expect(insert()).toBeTruthy();
            expect(changed).toHaveBeenCalledTimes(3);
            expect(ordinary).toHaveBeenCalledTimes(4);
        });

        it('delivers each structural mutation once to the Table provider regardless of watcher count', async () => {
            const onSheetMutation = vi.fn(() => true);
            const flush = vi.fn();
            const provider = refRangeService.registerTableRangeProvider({
                getTableRange: () => undefined,
                createSession: (_unitId, sheetId, initialRange) => ({
                    getSnapshot: () => ({ subUnitId: sheetId, range: initialRange }),
                    getInitialNotification: () => undefined,
                    dispose: () => {},
                }),
                onSheetMutation,
                flush,
            });

            const w1 = refRangeService.watchTableRange('test', 'sheet1', { startRow: 0, endRow: 2, startColumn: 1, endColumn: 2 }, vi.fn());
            const w2 = refRangeService.watchTableRange('test', 'sheet1', { startRow: 4, endRow: 6, startColumn: 1, endColumn: 2 }, vi.fn());
            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            }, { fromCollab: true })).toBeTruthy();
            expect(onSheetMutation).toHaveBeenCalledTimes(1);
            await Promise.resolve();
            expect(flush).toHaveBeenCalledExactlyOnceWith('test');

            w1.dispose();
            w2.dispose();
            provider.dispose();
        });

        it('keeps TableRangeWatcher alive on emptyBody null notifications and disposes only on terminal invalidation', () => {
            const before = { startRow: 2, endRow: 3, startColumn: 1, endColumn: 1 };
            const restored = { startRow: 2, endRow: 4, startColumn: 1, endColumn: 1 };
            const changed = vi.fn();
            const sessionDispose = vi.fn();
            let notify: Parameters<ITableRangeProvider['createSession']>[3]['onNotify'] | undefined;

            const provider = refRangeService.registerTableRangeProvider({
                getTableRange: () => undefined,
                createSession: (_unitId, sheetId, initialRange, hooks) => {
                    notify = hooks.onNotify;
                    return {
                        getSnapshot: () => ({ subUnitId: sheetId, range: initialRange }),
                        getInitialNotification: () => undefined,
                        dispose: sessionDispose,
                    };
                },
                onSheetMutation: () => false,
                flush: () => {},
            });

            const watcher = refRangeService.watchTableRange('test', 'sheet1', before, changed);
            const emptyChange: ITableRangeChange = { before, after: null, subUnitId: 'sheet1', hasHeader: false, previousHasHeader: false, emptyBody: true };
            notify!({ before, after: null, subUnitId: 'sheet1', change: emptyChange });
            expect(sessionDispose).not.toHaveBeenCalled();
            expect(changed).toHaveBeenCalledExactlyOnceWith(before, null, emptyChange);

            const recoverChange: ITableRangeChange = { before: null, after: restored, subUnitId: 'sheet1', hasHeader: false, previousHasHeader: false };
            notify!({ before: null, after: restored, subUnitId: 'sheet1', change: recoverChange });
            expect(sessionDispose).not.toHaveBeenCalled();
            expect(changed).toHaveBeenLastCalledWith(null, restored, recoverChange);

            // Terminal invalidation (after: null without emptyBody) disposes the watcher and ignores subsequent events.
            notify!({ before: restored, after: null, subUnitId: 'sheet1' });
            expect(sessionDispose).toHaveBeenCalledTimes(1);
            expect(changed).toHaveBeenLastCalledWith(restored, null);
            notify!({ before: null, after: restored, subUnitId: 'sheet1', change: recoverChange });
            expect(changed).toHaveBeenCalledTimes(3);

            watcher.dispose();
            provider.dispose();
        });

        it('should emit updated range when a mutation happens', () => {
            let beforeRange: Nullable<IRange> = null;
            let afterRange: Nullable<IRange> = null;

            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };
            refRangeService.watchRange('test', 'sheet1', watchedRange, (before, after) => {
                beforeRange = before;
                afterRange = after;
            });

            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            } as IInsertColMutationParams)).toBeTruthy();
            expect(beforeRange).toEqual(watchedRange);
            expect(afterRange).toEqual({ startRow: 0, startColumn: 1, endColumn: 4, endRow: 0 });
        });

        it('should not emit when mutation not related to the watched range', () => {
            let beforeRange: Nullable<IRange> = null;
            let afterRange: Nullable<IRange> = null;

            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };
            refRangeService.watchRange('test', 'sheet1', watchedRange, (before, after) => {
                beforeRange = before;
                afterRange = after;
            });

            // On another sheet.
            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet2',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            } as IInsertColMutationParams)).toBeTruthy();
            expect(beforeRange).toBeNull();
            expect(afterRange).toBeNull();

            // On a not relevant range.
            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 5, endColumn: 5 },
            } as IInsertColMutationParams)).toBeTruthy();
            expect(beforeRange).toBeNull();
            expect(afterRange).toBeNull();
        });

        it('should keep one command listener after watchers are disposed out of registration order', () => {
            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };

            for (let i = 0; i < 3; i++) {
                const first = refRangeService.watchRange('test', 'sheet1', watchedRange, () => {});
                const second = refRangeService.watchRange('test', 'sheet1', watchedRange, () => {});
                first.dispose();
                second.dispose();
            }

            const callback = vi.fn();
            refRangeService.watchRange('test', 'sheet1', watchedRange, callback);

            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            })).toBeTruthy();
            expect(callback).toHaveBeenCalledOnce();
            expect(callback).toHaveBeenCalledWith(watchedRange, {
                startRow: 0,
                startColumn: 1,
                endColumn: 4,
                endRow: 0,
            });
        });

        it('should not notify a replacement watcher for the mutation that registered it', () => {
            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };
            const replacementCallback = vi.fn();
            let primaryDisposable: IDisposable;
            let replacementDisposable: IDisposable | undefined;
            const primaryCallback = vi.fn((_before: IRange, after: Nullable<IRange>) => {
                if (!after) {
                    throw new Error('Expected the watched range to survive column insertion');
                }
                replacementDisposable = refRangeService.watchRange('test', 'sheet1', after, replacementCallback);
                primaryDisposable.dispose();
            });
            primaryDisposable = refRangeService.watchRange('test', 'sheet1', watchedRange, primaryCallback);
            const insertParams = {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            };

            expect(commandService.syncExecuteCommand(InsertColMutation.id, insertParams)).toBeTruthy();
            expect(primaryCallback).toHaveBeenCalledOnce();
            expect(replacementCallback).not.toHaveBeenCalled();

            expect(commandService.syncExecuteCommand(InsertColMutation.id, insertParams)).toBeTruthy();
            expect(primaryCallback).toHaveBeenCalledOnce();
            expect(replacementCallback).toHaveBeenCalledOnce();
            replacementDisposable?.dispose();
        });

        it('should not notify a pending watcher after another callback disposes it', () => {
            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };
            let pendingDisposable: IDisposable;
            const firstCallback = vi.fn(() => pendingDisposable.dispose());
            const pendingCallback = vi.fn();
            refRangeService.watchRange('test', 'sheet1', watchedRange, firstCallback);
            pendingDisposable = refRangeService.watchRange('test', 'sheet1', watchedRange, pendingCallback);

            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            })).toBeTruthy();
            expect(firstCallback).toHaveBeenCalledOnce();
            expect(pendingCallback).not.toHaveBeenCalled();
        });

        it('should keep chart-like rebinders and stable float watchers bounded during structural churn', () => {
            const rebindWatcherCount = 64;
            const stableWatcherCount = 64;
            const mutationCount = 200;
            const watchedRange: IRange = { startRow: 0, startColumn: 1, endColumn: 3, endRow: 0 };
            const activeRebinders: IDisposable[] = [];
            const stableWatchers: IDisposable[] = [];
            let rebindCallbackCount = 0;
            let rebindCallbacksInCurrentMutation = 0;
            let stableCallbackCount = 0;

            const bindRebindingWatcher = (index: number, range: IRange): IDisposable => {
                const currentDisposable = refRangeService.watchRange('test', 'sheet1', range, (_before, after) => {
                    if (!after) {
                        throw new Error('Expected the watched range to survive column insertion');
                    }
                    rebindCallbackCount++;
                    rebindCallbacksInCurrentMutation++;
                    if (rebindCallbacksInCurrentMutation > rebindWatcherCount) {
                        throw new Error('A structural mutation notified replacement watchers registered during the same mutation');
                    }
                    const replacement = bindRebindingWatcher(index, after);
                    currentDisposable.dispose();
                    activeRebinders[index] = replacement;
                });
                return currentDisposable;
            };

            for (let i = 0; i < rebindWatcherCount; i++) {
                activeRebinders.push(bindRebindingWatcher(i, watchedRange));
            }
            for (let i = 0; i < stableWatcherCount; i++) {
                stableWatchers.push(refRangeService.watchRange('test', 'sheet1', watchedRange, () => {
                    stableCallbackCount++;
                }));
            }

            const insertParams = {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: { startRow: 0, endRow: 9, startColumn: 2, endColumn: 2 },
            };
            for (let i = 0; i < mutationCount; i++) {
                rebindCallbacksInCurrentMutation = 0;
                expect(commandService.syncExecuteCommand(InsertColMutation.id, insertParams)).toBeTruthy();
            }

            expect(rebindCallbackCount).toBe(rebindWatcherCount * mutationCount);
            expect(stableCallbackCount).toBe(stableWatcherCount * mutationCount);

            activeRebinders.forEach((disposable) => disposable.dispose());
            stableWatchers.forEach((disposable) => disposable.dispose());
            expect(commandService.syncExecuteCommand(InsertColMutation.id, insertParams)).toBeTruthy();
            expect(rebindCallbackCount).toBe(rebindWatcherCount * mutationCount);
            expect(stableCallbackCount).toBe(stableWatcherCount * mutationCount);
        });
    });
});

const originRange: IRange = {
    startRow: 2,
    endRow: 2,
    startColumn: 2,
    endColumn: 2,
};
const getRangeByCell = (row: number, col: number): IRange => ({
    startRow: row,
    endRow: row,
    startColumn: col,
    endColumn: col,
});
describe('Test ref-range.service', () => {
    let univer: Univer;
    let commandService: ICommandService;
    let get: Injector['get'];
    let sheetInterceptorService: SheetInterceptorService;
    let refRangeService: RefRangeService;
    let workbook: Workbook;
    let worksheet: Worksheet;

    beforeEach(() => {
        const testBed = createTestBase(TEST_WORKBOOK_DATA_DEMO, [
            [SheetsSelectionsService],
            [RefRangeService],
            [SheetInterceptorService],
        ]);
        get = testBed.get;
        univer = testBed.univer;
        sheetInterceptorService = get(SheetInterceptorService);
        refRangeService = get(RefRangeService);
        commandService = testBed.get(ICommandService);
        [MoveRangeCommand, MoveRangeMutation, SetSelectionsOperation].forEach((item) =>
            commandService.registerCommand(item)
        );

        const univerInstanceService = get(IUniverInstanceService);
        workbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        worksheet = workbook.getActiveSheet()!;
    });
    afterEach(() => {
        univer.dispose();
    });

    it('test registerRefRange', async () => {
        const mockFn = vi.fn(() => ({ redos: [], undos: [] }));
        refRangeService.registerRefRange(originRange, mockFn);
        const params: IMoveRangeCommandParams = {
            fromRange: { ...originRange },
            toRange: { startRow: 4, endRow: 4, startColumn: 4, endColumn: 4 },
        };
        await commandService.executeCommand(MoveRangeCommand.id, params);
        expect(mockFn.mock.calls.length).toBe(1);
        const callParams = (mockFn.mock.calls as any)[0][0];
        expect(callParams?.id).toBe('sheet.command.move-range');
    });

    it('test registerRefRange 3', async () => {
        const redoMutationId = 'test-redo-mutation';
        const undoMutationId = 'test-undo-mutation';

        const mockFn1 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params: {} }],
            undos: [{ id: undoMutationId, params: {} }],
        }));
        const mockFn2 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params }],
            undos: [{ id: undoMutationId, params: {} }],
        }));
        const mockFn3 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params }],
            undos: [{ id: undoMutationId, params: {} }],
        }));
        const mockFn4 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params }],
            undos: [{ id: undoMutationId, params: {} }],
        }));

        refRangeService.registerRefRange(getRangeByCell(2, 2), mockFn1);
        refRangeService.registerRefRange(getRangeByCell(3, 2), mockFn2);
        refRangeService.registerRefRange(getRangeByCell(4, 2), mockFn3);
        refRangeService.registerRefRange(getRangeByCell(1, 1), mockFn4);

        const params: IMoveRangeCommandParams = {
            fromRange: { startRow: 2, endRow: 4, startColumn: 2, endColumn: 2 },
            toRange: { startRow: 3, endRow: 5, startColumn: 2, endColumn: 2 },
        };
        await commandService.executeCommand(MoveRangeCommand.id, params);

        expect(mockFn1.mock.calls.length).toBe(1);
        expect(mockFn2.mock.calls.length).toBe(1);
        expect(mockFn3.mock.calls.length).toBe(1);
        expect(mockFn4.mock.calls.length).toBe(0);
        const result = sheetInterceptorService.onCommandExecute({ id: MoveRangeCommand.id, params });
        expect(result.redos.length).toBe(3);
    });

    it('test merge mutation', async () => {
        const redoMutationId = 'test-redo-mutation';
        const undoMutationId = 'test-undo-mutation';

        const mockFn1 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params: { values: [1, 2, 3] } }],
            undos: [{ id: undoMutationId, params: {} }],
        }));
        const mockFn2 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params: { values: [1, 2, 3] } }],
            undos: [{ id: undoMutationId, params: {} }],
        }));
        const mockFn3 = vi.fn(() => ({
            redos: [{ id: redoMutationId, params: { values: [1, 2, 3] } }],
            undos: [{ id: undoMutationId, params: {} }],
        }));

        refRangeService.registerRefRange(getRangeByCell(2, 2), mockFn1);
        refRangeService.registerRefRange(getRangeByCell(3, 2), mockFn2);
        refRangeService.registerRefRange(getRangeByCell(4, 2), mockFn3);
        // will squash mutations to one.
        // [1,2,3],[1,2,3],[1,2,3]
        // after squash to be
        // [1,2,3,1,2,3,1,2,3]
        const disposeIntercept = refRangeService.interceptor.intercept(
            refRangeService.interceptor.getInterceptPoints().MERGE_REDO,
            {
                handler: (list, _c, next) => {
                    const redo = list?.filter((item) => item.id === redoMutationId) || [];
                    const result = list?.filter((item) => item.id !== redoMutationId) || [];
                    if (redo.length) {
                        result.push(
                            redo.reduce(
                                (_result, current) => {
                                    const params = current.params as any;
                                    _result.params.values.push(...params.values);
                                    return _result;
                                },
                                {
                                    id: redoMutationId,
                                    params: { values: [] },
                                } as { id: string; params: { values: any[] } }
                            )
                        );
                    }
                    return next(result);
                },
            }
        );

        const params: IMoveRangeCommandParams = {
            fromRange: { startRow: 2, endRow: 4, startColumn: 2, endColumn: 2 },
            toRange: { startRow: 3, endRow: 5, startColumn: 2, endColumn: 2 },
        };
        await commandService.executeCommand(MoveRangeCommand.id, params);
        const result = sheetInterceptorService.onCommandExecute({ id: MoveRangeCommand.id, params });
        expect((result as any).redos.length).toBe(1);
        expect((result as any).redos[0].params.values.length).toBe(9);

        // if dispose, the mutations will not be squash.
        disposeIntercept();
        await commandService.executeCommand(MoveRangeCommand.id, params);
        const resultWithoutInterceptor = sheetInterceptorService.onCommandExecute({ id: MoveRangeCommand.id, params });
        expect((resultWithoutInterceptor as any).redos.length).toBe(3);
        expect((resultWithoutInterceptor as any).redos[0].params.values.length).toBe(3);
    });
});
