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
    CommandType,
    ICommandService,
    ILogService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { CanvasColorService, ICanvasColorService, IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { FindReplaceService, IFindReplaceService } from '@univerjs/find-replace';
import { SetRangeValuesCommand, SheetsSelectionsService, UniverSheetsPlugin } from '@univerjs/sheets';
import { ScrollToCellCommand, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import enUS from '@univerjs/sheets/locale/en-US';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { SheetsFindReplaceController } from '../../controllers/sheet-find-replace.controller';
import { FTextFinder } from '../f-text-finder';

describe('FTextFinder', () => {
    it('should return matches after ensureCompleteAsync and navigate next/previous', async () => {
        const matches = [
            { provider: 'p', unitId: 'u1', range: { subUnitId: 's1', range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 } }, replaceable: true },
            { provider: 'p', unitId: 'u1', range: { subUnitId: 's1', range: { startRow: 1, startColumn: 0, endRow: 1, endColumn: 0 } }, replaceable: true },
        ];

        const model = {
            currentMatch$: new BehaviorSubject<any>(matches[0]),
            start: vi.fn(async () => ({ results: matches })),
            moveToNextMatch: vi.fn(() => matches[1]),
            moveToPreviousMatch: vi.fn(() => matches[0]),
            replaceAll: vi.fn(async () => ({ success: 2, failure: 0 })),
            replace: vi.fn(async () => true),
        };

        const workbook = {
            getSheetBySheetId: vi.fn(() => ({})),
        };

        const injector = {
            createInstance: vi.fn((cls: any, ...args: any[]) => {
                if (cls.name === 'FindReplaceModel') return model;
                // FRange
                return { cls, args };
            }),
        };

        const univerInstanceService = {
            getUnit: vi.fn(() => workbook),
        };

        const findReplaceService = {
            getProviders: vi.fn(() => new Set()),
        };

        const finder = new FTextFinder({ findString: 'a' }, injector as any, univerInstanceService as any, findReplaceService as any);
        await finder.ensureCompleteAsync();

        // ensure internal state is marked completed
        (finder as any)._state.changeState({ findCompleted: true });

        expect(finder.findAll()).toHaveLength(2);
        expect(finder.findNext()).toBeTruthy();
        expect(finder.findPrevious()).toBeTruthy();
        expect(finder.getCurrentMatch()).toBeTruthy();

        const count = await finder.replaceAllWithAsync('b');
        expect(count).toBe(2);

        const ok = await finder.replaceWithAsync('c');
        expect(ok).toBe(true);

        const p1 = finder.matchCaseAsync(true);
        (finder as any)._state.changeState({ findCompleted: true });
        await p1;

        const p2 = finder.matchEntireCellAsync(true);
        (finder as any)._state.changeState({ findCompleted: true });
        await p2;

        const p3 = finder.matchFormulaTextAsync(true);
        (finder as any)._state.changeState({ findCompleted: true });
        await p3;
    });

    it('returns false from replaceWithAsync when a DI-managed finder encounters a stale match', async () => {
        const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
            return {
                canvas: this,
                setTransform: vi.fn(),
                clearRect: vi.fn(),
                measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
            } as unknown as CanvasRenderingContext2D;
        });
        const univer = new Univer();
        let finder: FTextFinder | undefined;
        onTestFinished(() => {
            finder?.dispose();
            univer.dispose();
            canvas.mockRestore();
        });

        const injector = univer.__getInjector();
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([IFindReplaceService, { useClass: FindReplaceService }]);
        injector.add([SheetsFindReplaceController]);
        injector.get(ILogService).setLogLevel(LogLevel.SILENT);

        const localeService = injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);

        univer.registerPlugin(UniverSheetsPlugin);
        injector.get(SheetsFindReplaceController);

        const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
            id: 'f-text-finder-workbook',
            locale: LocaleType.EN_US,
            sheetOrder: ['sheet-1'],
            styles: {},
            sheets: {
                'sheet-1': {
                    id: 'sheet-1',
                    rowCount: 4,
                    columnCount: 4,
                    cellData: {
                        0: {
                            0: { v: 'alpha' },
                            1: { v: 'alpha' },
                        },
                    },
                },
            },
        });
        const unitId = workbook.getUnitId();
        const worksheet = workbook.getActiveSheet()!;
        const subUnitId = worksheet.getSheetId();
        injector.get(IUniverInstanceService).focusUnit(unitId);
        injector.get(SheetsSelectionsService).setSelections(unitId, subUnitId, [{
            range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            primary: null,
            style: null,
        }]);
        const renderManager = injector.get(IRenderManagerService);
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [SheetSkeletonManagerService]);
        renderManager.createRender(unitId);

        const commandService = injector.get(ICommandService);
        commandService.registerCommand({
            id: ScrollToCellCommand.id,
            type: CommandType.COMMAND,
            handler: () => true,
        });

        finder = injector.createInstance(FTextFinder, { findString: 'alpha' });
        await finder.ensureCompleteAsync();
        expect(finder.findAll()).toHaveLength(2);
        expect(finder.getCurrentMatch()?.getA1Notation()).toBe('A1');

        await expect(commandService.executeCommand(SetRangeValuesCommand.id, {
            unitId,
            subUnitId,
            value: { 0: { 0: { v: 'changed' } } },
        })).resolves.toBe(true);

        await expect(finder.replaceWithAsync('omega')).resolves.toBe(false);
        expect(worksheet.getCellRaw(0, 0)?.v).toBe('changed');

        expect(finder.findNext()?.getA1Notation()).toBe('B1');
        await expect(finder.replaceWithAsync('omega')).resolves.toBe(true);
        expect(worksheet.getCellRaw(0, 1)?.v).toBe('omega');
    });
});
