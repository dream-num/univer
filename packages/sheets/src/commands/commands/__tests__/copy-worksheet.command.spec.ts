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

import type { Injector, Univer, Workbook, Worksheet } from '@univerjs/core';
import {
    BooleanNumber,
    ICommandService,
    IConfigService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    SheetTypes,
    UndoCommand,
    UniverInstanceType,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IInsertSheetMutationParams } from '../../../basics/interfaces/mutation-interface';
import type { ICopySheetCommandInterceptorParams } from '../copy-worksheet.command';
import { SHEETS_PLUGIN_CONFIG_KEY } from '../../../config/config';
import enUS from '../../../locale/en-US';
import zhCN from '../../../locale/zh-CN';
import { SheetLazyExecuteScheduleService } from '../../../services/lazy-execute-schedule.service';
import { SheetInterceptorService } from '../../../services/sheet-interceptor/sheet-interceptor.service';
import { CopyWorksheetEndMutation } from '../../mutations/copy-worksheet-end.mutation';
import { InsertSheetMutation } from '../../mutations/insert-sheet.mutation';
import { RemoveSheetMutation } from '../../mutations/remove-sheet.mutation';
import { SetRangeValuesMutation } from '../../mutations/set-range-values.mutation';
import { SetWorksheetActiveOperation } from '../../operations/set-worksheet-active.operation';
import { CopySheetCommand, getCopyUniqueSheetName } from '../copy-worksheet.command';
import { RemoveSheetCommand } from '../remove-sheet.command';
import { SetWorksheetActivateCommand } from '../set-worksheet-activate.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('Test copy worksheet commands', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    beforeEach(() => {
        const testBed = createCommandTestBed(undefined);
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(CopySheetCommand);
        commandService.registerCommand(InsertSheetMutation);
        commandService.registerCommand(SetRangeValuesMutation);
        commandService.registerCommand(SetWorksheetActiveOperation);
        commandService.registerCommand(CopyWorksheetEndMutation);
        commandService.registerCommand(SetWorksheetActivateCommand);
        commandService.registerCommand(RemoveSheetCommand);
        commandService.registerCommand(RemoveSheetMutation);

        get(LocaleService).load({ 'zh-CN': zhCN, 'en-US': enUS });
    });

    afterEach(() => {
        univer.dispose();
    });

    it.each([undefined, BooleanNumber.FALSE, BooleanNumber.TRUE])('retains optional worksheet fit metadata %s through the real copy command and history', async (zoomToFit) => {
        const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
        workbook.addWorksheet('fit-field', 1, {
            id: 'fit-field',
            name: 'Fit field',
            type: SheetTypes.CHART,
            zoomRatio: 0.75,
            ...(zoomToFit === undefined ? {} : { zoomToFit }),
        });
        const beforeIds = new Set(workbook.getSheetOrders());
        expect(await commandService.executeCommand(CopySheetCommand.id, { unitId: workbook.getUnitId(), subUnitId: 'fit-field' })).toBe(true);
        const copiedId = workbook.getSheetOrders().find((id) => !beforeIds.has(id))!;
        const assertCopy = () => {
            const snapshot = workbook.getSheetBySheetId(copiedId)!.getSnapshot();
            expect(snapshot.zoomRatio).toBe(0.75);
            if (zoomToFit === undefined) {
                expect(snapshot).not.toHaveProperty('zoomToFit');
            } else {
                expect(snapshot.zoomToFit).toBe(zoomToFit);
            }
        };
        assertCopy();
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(workbook.getSheetBySheetId(copiedId)).toBeUndefined();
        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        assertCopy();
    });

    it('replays copied style references on an independent workbook without rebinding them locally on redo', async () => {
        const workbook = get(IUniverInstanceService).getUnit<Workbook>('test')!;
        const data = { n: { pattern: '0%' }, bl: BooleanNumber.TRUE };
        workbook.addStyles({ data, alias: data, row: { fs: 14 }, column: { it: 1 }, constructor: { fs: 10 }, unused: { fs: 8 } });
        workbook.addWorksheet('source', 1, {
            id: 'source',
            name: 'Source',
            defaultStyle: 'constructor',
            rowData: { 0: { s: 'row' } },
            columnData: { 0: { s: 'column' } },
            cellData: { 0: { 0: { v: 1, s: 'data' }, 1: { s: { fs: 20 } } } },
        });
        let insert: IInsertSheetMutationParams | undefined;
        const listener = commandService.onCommandExecuted(({ id, params }) => {
            if (id === InsertSheetMutation.id) insert = JSON.parse(JSON.stringify(params));
        });
        const replica = createCommandTestBed();
        try {
            expect(await commandService.executeCommand(CopySheetCommand.id, { unitId: 'test', subUnitId: 'source' })).toBe(true);
            expect(insert?.styles).toEqual({ data, row: { fs: 14 }, column: { it: 1 }, constructor: { fs: 10 } });
            const commands = replica.get(ICommandService);
            commands.registerCommand(InsertSheetMutation);
            const remote = replica.get(IUniverInstanceService).getUnit<Workbook>('test')!;
            remote.addStyles({ data: { fs: 11 }, row: { fs: 11 } });
            expect(commands.syncExecuteCommand(InsertSheetMutation.id, insert!, { fromCollab: true })).toBe(true);
            const copied = remote.getSheetBySheetId(insert!.sheet.id)!;
            expect(remote.getStyles().getStyleByCell(copied.getCellRaw(0, 0))).toEqual(data);
            expect(remote.getStyles().get('row')).toEqual({ fs: 14 });
            expect(remote.getStyles().get(copied.getConfig().defaultStyle)).toEqual({ fs: 10 });
            expect(copied.getCellRaw(0, 1)?.s).toEqual({ fs: 20 });
            expect(workbook.getStyles().setValue(data)).toBe('alias');
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            // A peer insertion can transform the redo stack into independent data.
            const history = get(IUndoRedoService).pitchTopRedoElement()!;
            history.redoMutations = JSON.parse(JSON.stringify(history.redoMutations));
            workbook.addStyles({ data: { fs: 18 } });
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(workbook.getStyles().get('data')).toEqual({ fs: 18 });
            expect(insert?.styles?.data).toEqual({ fs: 18 });
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            workbook.addStyles({ data: { fs: 22 } });
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(insert?.styles?.data).toEqual({ fs: 22 });
        } finally {
            listener.dispose();
            replica.univer.dispose();
        }
    });

    describe('copy sheet', () => {
        describe('copy the only sheet', async () => {
            it('correct situation', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                if (!workbook) throw new Error('This is an error');
                function getSheetCopyPart(sheet: Worksheet) {
                    const config = sheet.getConfig();
                    const { id, name, cellData, ...rest } = config;
                    return rest;
                }

                function getCellDataWithoutType(sheet: Worksheet) {
                    const config = sheet.getConfig();
                    const result: Record<number, Record<number, { v: unknown }>> = {};
                    for (const [rowKey, row] of Object.entries(config.cellData)) {
                        result[Number(rowKey)] = {};
                        for (const [colKey, cell] of Object.entries(row as Record<string, { v?: unknown }>)) {
                            result[Number(rowKey)][Number(colKey)] = { v: cell?.v };
                        }
                    }
                    return result;
                }

                expect(
                    await commandService.executeCommand(SetWorksheetActivateCommand.id, { subUnitId: 'sheet1' })
                ).toBeTruthy();
                expect(
                    await commandService.executeCommand(CopySheetCommand.id, {
                        unitId: 'test',
                        subUnitId: 'sheet1',
                    })
                ).toBeTruthy();

                const [oldSheet, newSheet] = workbook.getSheets();

                expect(getSheetCopyPart(newSheet)).toEqual(getSheetCopyPart(oldSheet));
                expect(getCellDataWithoutType(newSheet)).toEqual(getCellDataWithoutType(oldSheet));

                // undo;
                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(workbook.getSheetSize()).toBe(1);
                // redo
                expect(await commandService.executeCommand(RedoCommand.id)).toBeTruthy();
                expect(workbook.getSheetSize()).toBe(2);
                const [oldSheet2, newSheet2] = workbook.getSheets();

                expect(getSheetCopyPart(newSheet2)).toEqual(getSheetCopyPart(oldSheet2));
                expect(getCellDataWithoutType(newSheet2)).toEqual(getCellDataWithoutType(oldSheet2));
            });

            it('Function getCopyUniqueSheetName', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                if (!workbook) throw new Error('This is an error');

                const localeService = get(LocaleService);
                localeService.setLocale(LocaleType.EN_US);
                const name = 'Sheet1';

                expect(getCopyUniqueSheetName(workbook, localeService, name)).toBe('Sheet1 (Copy)');

                workbook.addWorksheet('sheet1-copy', 0, { name: 'Sheet1 (Copy)' });

                expect(getCopyUniqueSheetName(workbook, localeService, name)).toBe('Sheet1 (Copy2)');
            });

            it('provides the generated sheet id and name to copy interceptors', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                const interceptedParams: ICopySheetCommandInterceptorParams[] = [];
                get(SheetInterceptorService).interceptCommand({
                    getMutations: (commandInfo) => {
                        if (commandInfo.id === CopySheetCommand.id) {
                            interceptedParams.push(commandInfo.params as ICopySheetCommandInterceptorParams);
                        }
                        return { redos: [], undos: [] };
                    },
                });

                expect(commandService.syncExecuteCommand(CopySheetCommand.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                })).toBeTruthy();

                const copiedSheet = workbook.getSheets()[1];
                expect(interceptedParams).toHaveLength(1);
                expect(interceptedParams[0]).toMatchObject({
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    targetSubUnitId: copiedSheet.getSheetId(),
                    targetSubUnitName: copiedSheet.getName(),
                });
            });

            it('split large sheet copy should schedule remaining mutations and disable redo', async () => {
                const sourceWorkbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                const sourceSheet = sourceWorkbook.getActiveSheet();
                sourceWorkbook.addStyles({ later: { fs: 18 } });
                sourceSheet.getCellMatrix().setValue(1, 0, { v: 'B1', s: 'later' });
                expect(sourceSheet.getConfig().cellData[1]).toBeDefined();

                const configService = get(IConfigService);
                configService.setConfig(SHEETS_PLUGIN_CONFIG_KEY, {
                    largeSheetOperation: {
                        largeSheetCellCountThreshold: 1,
                        batchSize: 2,
                    },
                });

                const scheduleService = get(SheetLazyExecuteScheduleService);
                const scheduleSpy = vi.spyOn(scheduleService, 'scheduleMutations');
                const syncSpy = vi.spyOn(commandService, 'syncExecuteCommand');

                expect(
                    await commandService.executeCommand(CopySheetCommand.id, {
                        unitId: 'test',
                        subUnitId: 'sheet1',
                    })
                ).toBeTruthy();

                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                expect(workbook.getSheetSize()).toBe(2);
                expect(scheduleSpy).toHaveBeenCalledTimes(1);

                const [, copiedSheetId, scheduledMutations] = scheduleSpy.mock.calls[0] as unknown as [string, string, Array<{ id: string }>];
                expect(copiedSheetId).toBeTruthy();
                expect(scheduledMutations.length).toBeGreaterThan(0);
                const insert = syncSpy.mock.calls.find(([id]) => id === InsertSheetMutation.id)?.[1] as IInsertSheetMutationParams;
                expect(insert.sheet.cellData[1]).toBeUndefined();
                expect(insert.styles?.later).toEqual({ fs: 18 });

                const syncOnlyCalls = syncSpy.mock.calls.filter(([, , options]) => Boolean(options?.syncOnly));
                expect(syncOnlyCalls.length).toBeGreaterThan(0);
                expect(syncOnlyCalls.some(([id]) => id === CopyWorksheetEndMutation.id)).toBeTruthy();

                expect(await commandService.executeCommand(UndoCommand.id)).toBeTruthy();
                expect(workbook.getSheetSize()).toBe(1);
                // split mode writes empty redoMutations
                expect(await commandService.executeCommand(RedoCommand.id)).toBe(false);
                expect(workbook.getSheetSize()).toBe(1);
            });
        });
    });
});
