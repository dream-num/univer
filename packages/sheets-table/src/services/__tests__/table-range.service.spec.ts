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

import type { IRange, IWorkbookData, Workbook } from '@univerjs/core';
import {
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { SheetInterceptorService } from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { ITableRangeEditEvent } from '../table-range.service';
import { SetSheetTableCommand } from '../../commands/commands/set-sheet-table.command';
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
        return {
            manager: injector.get(TableManager),
            service: injector.get(TableRangeService),
            interceptors: injector.get(SheetInterceptorService),
            commands: injector.get(ICommandService),
        };
    }

    it('resolves valid tables across move/delete, ignores historical 0-data-row bad snapshots, and tracks nested move exclusions', () => {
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
            unitId: 'u1',
            subUnitId: 's1',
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

    it('emits plan-time table range edit events on SetSheetTableCommand before TableManager mutates', async () => {
        const { manager, service, interceptors, commands } = setup();
        const range = r(1, 3, 0, 2);
        manager.addTable('u1', 's1', 'Orders', range, ['A', 'B', 'C'], 't1');

        const projections: unknown[] = [];
        const disposable = interceptors.interceptAfterCommand({
            getMutations(command) {
                if (command.id === TABLE_RANGE_EDIT_INTERCEPT_ID) {
                    const event = command.params as ITableRangeEditEvent;
                    // Plan-time invariant: TableManager still holds the pre-edit layout.
                    expect(manager.getTableById('u1', 't1')!.isShowHeader()).toBe(true);
                    projections.push(service.projectTableEdits('u1', 's1', range, event));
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
});
