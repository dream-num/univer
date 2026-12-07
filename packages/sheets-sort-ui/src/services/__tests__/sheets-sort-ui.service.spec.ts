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
    ICommand,
} from '@univerjs/core';
import {
    CommandService,
    ConfigService,
    ContextService,
    DesktopLogService,
    Disposable,
    ICommandService,
    IConfigService,
    IConfirmService,
    IContextService,
    ILogService,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RANGE_TYPE,
    TestConfirmService,
    UniverInstanceService,
    Workbook,
} from '@univerjs/core';
import { FormulaDataModel, LexerTreeBuilder } from '@univerjs/engine-formula';
import {
    ExclusiveRangeService,
    IExclusiveRangeService,
    ReorderRangeCommand,
    ReorderRangeMutation,
    SetSelectionsOperation,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { SheetsSortService, SortType } from '@univerjs/sheets-sort';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import zhCN from '../../locale/zh-CN';
import { EXTEND_TYPE, SheetsSortUIService } from '../sheets-sort-ui.service';

class RecordingCommandService {
    readonly commands: Array<{ id: string; params?: unknown }> = [];

    executeCommand(id: string, params?: unknown): Promise<boolean> {
        this.commands.push({ id, params });
        return Promise.resolve(true);
    }

    registerCommand(_command: ICommand): Disposable {
        return new Disposable();
    }
}

class RecordingConfirmService {
    readonly confirmOptions$ = new Subject<unknown[]>();
    readonly confirmations: unknown[] = [];
    result = true;
    extendType = EXTEND_TYPE.KEEP;

    open(params: unknown): Disposable {
        this.confirmations.push(params);
        return new Disposable();
    }

    confirm(params: { children?: { title?: { props?: { onChange?: (value: string) => void } } } }): Promise<boolean> {
        this.confirmations.push(params);
        if (this.extendType === EXTEND_TYPE.EXTEND) {
            params.children?.title?.props?.onChange?.('1');
        }
        return Promise.resolve(this.result);
    }

    close(_id: string): void {}
}

class RecordingSheetsSortService {
    readonly appliedSorts: Array<{ option: unknown; unitId?: string; subUnitId?: string }> = [];
    failedCheck: 'single' | 'merge' | 'formula' | 'empty' | null = null;

    singleCheck(): boolean {
        return this.failedCheck !== 'single';
    }

    mergeCheck(): boolean {
        return this.failedCheck !== 'merge';
    }

    formulaCheck(): boolean {
        return this.failedCheck !== 'formula';
    }

    emptyCheck(): boolean {
        return this.failedCheck !== 'empty';
    }

    applySort(option: unknown, unitId?: string, subUnitId?: string): void {
        this.appliedSorts.push({ option, unitId, subUnitId });
    }
}

function createService(useRecordingServices = false) {
    const injector = new Injector();
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IConfigService, { useClass: ConfigService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([ICommandService, { useClass: (useRecordingServices ? RecordingCommandService : CommandService) as never }]);
    injector.add([IConfirmService, { useClass: (useRecordingServices ? RecordingConfirmService : TestConfirmService) as never }]);
    injector.add([LexerTreeBuilder]);
    injector.add([FormulaDataModel]);
    injector.add([SheetsSelectionsService]);
    injector.add([IExclusiveRangeService, { useClass: ExclusiveRangeService }]);
    if (useRecordingServices) {
        injector.add([SheetsSortService, { useClass: RecordingSheetsSortService as never }]);
    } else {
        injector.add([SheetsSortService]);
    }
    injector.add([LocaleService]);
    injector.add([SheetsSortUIService]);
    injector.get(LocaleService).load({ 'zh-CN': zhCN });
    const univerInstanceService = injector.get(IUniverInstanceService) as UniverInstanceService;
    const workbook = injector.createInstance(Workbook, {
        id: 'unit-1',
        sheets: {
            'sheet-1': {
                id: 'sheet-1',
                cellData: {
                    0: {
                        1: { v: '0:1' },
                        2: { v: '0:2' },
                        3: { v: '0:3' },
                    },
                },
            },
        },
        sheetOrder: ['sheet-1'],
    });
    univerInstanceService.__addUnit(workbook);
    univerInstanceService.focusUnit('unit-1');
    return {
        injector,
        service: injector.get(SheetsSortUIService),
        sortService: injector.get(SheetsSortService) as unknown as RecordingSheetsSortService,
        commandService: injector.get(ICommandService) as unknown as RecordingCommandService,
        confirmService: injector.get(IConfirmService) as unknown as RecordingConfirmService,
        selectionsService: injector.get(SheetsSelectionsService),
    };
}

describe('SheetsSortUIService', () => {
    it.each([
        { name: 'below complete records', reportRow: 3, hasColumnDetails: true, canSort: true },
        { name: 'between ordinary fields in the same column', reportRow: 1, hasColumnDetails: true, canSort: false },
        { name: 'beside records with blank output cells', reportRow: 1, hasColumnDetails: false, canSort: true },
    ])('preserves complete records when output is $name', async ({ reportRow, hasColumnDetails, canSort }) => {
        const { univer, get, sheet } = createCommandTestBed({
            id: 'test',
            name: 'sort records',
            appVersion: '3.0.0-alpha',
            locale: LocaleType.ZH_CN,
            styles: {},
            sheetOrder: ['sheet1'],
            sheets: { sheet1: {
                id: 'sheet1',
                cellData: {
                    0: { 0: { v: 3 }, 1: { v: 'three' }, 2: { v: 'C3' } },
                    1: { 0: { v: 1 }, 1: { v: 'one' }, 2: { v: 'C1' } },
                    2: { 0: { v: 2 }, 1: { v: 'two' }, 2: { v: 'C2' } },
                    3: { 2: { v: 'report' } },
                },
            } },
        }, [[IConfirmService, { useClass: TestConfirmService }]]);
        try {
            const commands = get(ICommandService);
            [SetSelectionsOperation, ReorderRangeCommand, ReorderRangeMutation].forEach((command) => commands.registerCommand(command));
            const worksheet = sheet.getActiveSheet()!;
            if (!hasColumnDetails) {
                [0, 1, 2, 3].forEach((row) => worksheet.getCellMatrix().setValue(row, 2, {}));
                worksheet.getCellMatrix().setValue(reportRow, 2, { v: 'report' });
            }
            const values = () => [0, 1, 2, 3].map((row) => [0, 1, 2].map((col) => worksheet.getCellRaw(row, col)?.v));
            const before = values();
            get(IExclusiveRangeService).addExclusiveRange('test', 'sheet1', 'report', [{
                groupId: 'report',
                readOnly: true,
                range: { startRow: reportRow, endRow: reportRow, startColumn: 2, endColumn: 2 },
            }]);
            const range = { startRow: 0, endRow: 1, startColumn: 0, endColumn: 0 };
            get(SheetsSelectionsService).addSelections([{
                range,
                primary: { ...range, actualRow: 0, actualColumn: 0, endRow: 0, isMerged: false, isMergedMainCell: false },
                style: null,
            }]);
            expect(await get(SheetsSortUIService).triggerSortDirectly(true, true)).toBe(canSort);
            if (!canSort) {
                expect(values()).toEqual(before);
                expect(get(SheetsSelectionsService).getCurrentLastSelection()?.range).toEqual(range);
                vi.spyOn(get(IConfirmService), 'confirm').mockImplementation(async (options) => {
                    const { children } = options as { children: { title: { props: { onChange: (value: string) => void } } } };
                    children.title.props.onChange('1');
                    return true;
                });
                expect(await get(SheetsSortUIService).triggerSortCustomize()).toBe(false);
                expect(get(SheetsSortUIService).customSortState()).toBeNull();
                expect(values()).toEqual(before);
                expect(get(SheetsSelectionsService).getCurrentLastSelection()?.range).toEqual(range);
            } else if (hasColumnDetails) {
                expect(values().slice(0, 3)).toEqual([[1, 'one', 'C1'], [2, 'two', 'C2'], [3, 'three', 'C3']]);
                expect(worksheet.getCellRaw(3, 2)?.v).toBe('report');
            } else {
                expect(values().slice(0, 3)).toEqual([[1, 'one', undefined], [2, 'two', 'report'], [3, 'three', undefined]]);
            }
        } finally {
            univer.dispose();
        }
    });

    it('keeps automatic expansion out of neighboring exclusive output and omits those sort fields', async () => {
        const { injector, service, selectionsService } = createService();
        try {
            const commands = injector.get(ICommandService);
            commands.registerCommand(SetSelectionsOperation);
            const sheet = injector.get(IUniverInstanceService).getUnit<Workbook>('unit-1')!.getActiveSheet()!;
            sheet.getCellMatrix().setValue(1, 1, { v: 2 });
            sheet.getCellMatrix().setValue(2, 1, { v: 1 });
            injector.get(IExclusiveRangeService).addExclusiveRange('unit-1', 'sheet-1', 'test-feature', [{ groupId: 'report', readOnly: true, range: { startRow: 0, endRow: 2, startColumn: 2, endColumn: 3 } }]);
            const range = { startRow: 0, endRow: 2, startColumn: 1, endColumn: 1 };
            selectionsService.addSelections([{ range, primary: { ...range, actualRow: 0, actualColumn: 1, endRow: 0, isMerged: false, isMergedMainCell: false }, style: null }]);
            vi.spyOn(injector.get(IConfirmService), 'confirm').mockImplementation(async (options) => {
                const { children } = options as { children: { title: { props: { onChange: (value: string) => void } } } };
                const title = children.title;
                title.props.onChange('1');
                return true;
            });
            expect(await service.triggerSortCustomize()).toBe(true);
            expect(service.customSortState()?.location?.range).toEqual(range);
            expect(service.getTitles(true)).toEqual([{ index: 1, label: '0:1' }]);
        } finally {
            injector.dispose();
        }
    });

    it('tracks the custom sort panel location and derives column titles from the selected range', () => {
        const { service } = createService();
        const location = {
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            colIndex: 1,
            range: { startRow: 0, endRow: 4, startColumn: 1, endColumn: 3 },
        };

        service.showCustomSortPanel(location);
        expect(service.customSortState()).toEqual({ location, show: true });
        expect(service.getTitles(true)).toEqual([
            { index: 1, label: '0:1' },
            { index: 2, label: '0:2' },
            { index: 3, label: '0:3' },
        ]);

        service.closeCustomSortPanel();
        expect(service.customSortState()).toEqual({ show: false });
    });

    it('sorts the current selection directly with the requested direction', async () => {
        const { service, sortService, selectionsService } = createService(true);

        selectionsService.addSelections([{
            range: { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3, rangeType: RANGE_TYPE.NORMAL },
            primary: {
                actualRow: 0,
                actualColumn: 2,
                startRow: 0,
                endRow: 2,
                startColumn: 1,
                endColumn: 3,
                isMerged: false,
                isMergedMainCell: false,
            },
            style: null,
        }]);

        expect(await service.triggerSortDirectly(false, false)).toBe(true);
        expect(sortService.appliedSorts).toEqual([{
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            option: {
                orderRules: [{ type: SortType.DESC, colIndex: 2 }],
                range: { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3, rangeType: RANGE_TYPE.NORMAL },
            },
        }]);
    });

    it('extends a partial selection before opening custom sort when the user chooses extend', async () => {
        const { service, sortService, commandService, confirmService, selectionsService } = createService(true);
        confirmService.extendType = EXTEND_TYPE.EXTEND;

        selectionsService.addSelections([{
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1, rangeType: RANGE_TYPE.NORMAL },
            primary: {
                actualRow: 0,
                actualColumn: 1,
                startRow: 0,
                endRow: 0,
                startColumn: 1,
                endColumn: 1,
                isMerged: false,
                isMergedMainCell: false,
            },
            style: null,
        }]);

        expect(await service.triggerSortCustomize()).toBe(true);
        expect(commandService.commands[0]).toMatchObject({
            id: 'sheet.operation.set-selections',
            params: {
                selections: [{
                    range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 3 },
                }],
            },
        });
        expect(service.customSortState()?.location?.range).toMatchObject({
            startRow: 0,
            endRow: 0,
            startColumn: 1,
            endColumn: 3,
        });
        expect(sortService.appliedSorts).toEqual([]);
    });

    it('cancels custom sort when the extend prompt is rejected', async () => {
        const { service, confirmService, selectionsService } = createService(true);
        confirmService.result = false;

        selectionsService.addSelections([{
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 1, rangeType: RANGE_TYPE.NORMAL },
            primary: {
                actualRow: 0,
                actualColumn: 1,
                startRow: 0,
                endRow: 0,
                startColumn: 1,
                endColumn: 1,
                isMerged: false,
                isMergedMainCell: false,
            },
            style: null,
        }]);

        expect(await service.triggerSortCustomize()).toBe(false);
        expect(service.customSortState()).toBeNull();
    });

    it('blocks sorting and shows a check error when the selected range is invalid', async () => {
        const { service, sortService, confirmService } = createService(true);
        const location = {
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            colIndex: 1,
            range: { startRow: 0, endRow: 0, startColumn: 1, endColumn: 3 },
        };
        sortService.failedCheck = 'single';

        expect(await service.triggerSortDirectly(true, false, location)).toBe(false);
        expect(sortService.appliedSorts).toEqual([]);
        expect(confirmService.confirmations).toMatchObject([{ id: 'sort-range-check-error' }]);
    });
    it('keeps ordinary worksheet tables sortable', async () => {
        const { injector, service, selectionsService } = createService();
        try {
            const range = { startRow: 0, endRow: 2, startColumn: 1, endColumn: 3 };
            injector.get(IExclusiveRangeService).addExclusiveRange('unit-1', 'sheet-1', 'SHEET_TABLE', [{ groupId: 'table', range }]);
            selectionsService.addSelections([{ range, primary: { ...range, actualRow: 0, actualColumn: 1, endRow: 0, isMerged: false, isMergedMainCell: false }, style: null }]);
            vi.spyOn(injector.get(IConfirmService), 'confirm').mockResolvedValue(true);
            expect(await service.triggerSortCustomize()).toBe(true);
            expect(service.customSortState()?.location?.range).toEqual(range);
        } finally { injector.dispose(); }
    });
});
