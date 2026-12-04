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

import type { Injector, IRange, IStyleData, Univer, Workbook } from '@univerjs/core';
import type { ISelectionWithCoord, ISetRangeValuesMutationParams } from '@univerjs/sheets';
import {
    BooleanNumber,
    Disposable,
    ICommandService,
    IUniverInstanceService,
    LocaleType,
    ObjectMatrix,
    RedoCommand,
    set,
    ThemeService,
    UndoCommand,
    UniverInstanceType,
    WrapStrategy,
} from '@univerjs/core';
import { CanvasColorService, FontCache, ICanvasColorService, IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import {
    AddWorksheetMergeMutation,
    RemoveWorksheetMergeMutation,
    SetRangeValuesCommand,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetWorksheetRowAutoHeightMutation,
    SheetSkeletonService,
    SheetsSelectionsService,
    WorkbookPermissionService,
    WorksheetPermissionService,
} from '@univerjs/sheets';
import { FormatPainterSessionService } from '@univerjs/ui';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoHeightController } from '../../../controllers/auto-height.controller';
import { FormatPainterController } from '../../../controllers/format-painter/format-painter.controller';
import {
    FormatPainterService,
    FormatPainterStatus,
    IFormatPainterService,
} from '../../../services/format-painter/format-painter.service';
import { IMarkSelectionService } from '../../../services/mark-selection/mark-selection.service';
import { ISheetSelectionRenderService } from '../../../services/selection/base-selection-render.service';
import { SheetSkeletonManagerService } from '../../../services/sheet-skeleton-manager.service';
import { SetFormatPainterOperation } from '../../operations/set-format-painter.operation';
import {
    ApplyFormatPainterCommand,
    SetInfiniteFormatPainterCommand,
    SetOnceFormatPainterCommand,
} from '../set-format-painter.command';
import { createCommandTestBed } from './create-command-test-bed';

const TEST_WORKBOOK_DATA = {
    id: 'workbook-01',
    sheetOrder: ['sheet-0011'],
    name: 'UniverSheet Demo',
    appVersion: '3.0.0-alpha',
    styles: {
        yifA1t: {
            bl: 1,
            it: 1,
            ul: {
                s: 1,
            },
            st: {
                s: 1,
            },
        },
        M5JbP2: {
            bg: {
                rgb: '#409f11',
            },
            cl: {
                rgb: '#E30909',
            },
            ff: 'Microsoft YaHei',
        },
    },
    sheets: {
        'sheet-0011': {
            type: 0,
            id: 'sheet-0011',
            name: 'sheet11',
            columnData: {
                1: {
                    hd: 0,
                },
            },
            mergeData: [
                {
                    startRow: 1,
                    endRow: 1,
                    startColumn: 0,
                    endColumn: 1,
                },
            ],
            status: 1,
            cellData: {
                0: {
                    0: {
                        v: 1,
                        t: 2,
                        s: 'yifA1t',
                    },
                    1: {
                        v: 2,
                        t: 2,
                        s: 'M5JbP2',
                    },
                    2: {
                        v: 3,
                    },
                    3: {
                        v: 1,
                        f: '=SUM(A1)',
                        si: '3e4r5t',
                        t: 2,
                    },
                },
                1: {
                    0: {
                        v: 4,
                    },
                    2: {
                        v: 1,
                        t: 2,
                    },
                    3: {
                        v: 1,
                        t: 2,
                    },
                },
                2: {
                    0: {
                        v: 44,
                    },
                    2: {
                        v: 1,
                        t: 2,
                    },
                    3: {
                        v: 1,
                        t: 2,
                    },
                },
                3: {
                    0: {
                        v: 444,
                    },
                    2: {
                        v: 1,
                        t: 2,
                    },
                    3: {
                        v: 1,
                        t: 2,
                    },
                },
                4: {
                    2: {
                        v: 1,
                        t: 2,
                    },
                },
            },
        },
    },
    createdTime: '',
    creator: '',
    lastModifiedBy: '',
    locale: LocaleType.EN_US,
    modifiedTime: '',
    timeZone: '',
};

class MarkSelectionService extends Disposable implements IMarkSelectionService {
    addShape(): string | null {
        return null;
    }

    addShapeWithNoFresh(): string | null {
        return null;
    }

    refreshShapes() { /* TODO document why this method 'refreshShapes' is empty */ }

    removeShape(id: string): void { /* TODO document why this method 'removeShape' is empty */ }

    removeAllShapes(): void { /* TODO document why this method 'removeAllShapes' is empty */ }

    getShapeMap(): Map<string, any> {
        return new Map();
    }
}

describe('Test format painter rules in controller', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let themeService: ThemeService;

    beforeEach(() => {
        class SheetSelectionRenderService {
            private readonly _selectionMoveEnd$ = new BehaviorSubject<ISelectionWithCoord[]>([]);
            readonly selectionMoveEnd$ = this._selectionMoveEnd$.asObservable();
        }

        const testBed = createCommandTestBed(TEST_WORKBOOK_DATA, [
            [IMarkSelectionService, { useClass: MarkSelectionService }],
            [IFormatPainterService, { useClass: FormatPainterService }],
            [ISheetSelectionRenderService, { useClass: SheetSelectionRenderService }],
            [IRenderManagerService, { useClass: RenderManagerService }],
            [FormatPainterController],
            [FormatPainterSessionService],
        ]);

        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        themeService = get(ThemeService);
        const theme = themeService.getCurrentTheme();
        const newTheme = set(theme, 'gray.1000', '#35322b');
        themeService.setTheme(newTheme);

        get(WorkbookPermissionService);
        get(WorksheetPermissionService);
        get(FormatPainterController);
        commandService.registerCommand(SetFormatPainterOperation);
        commandService.registerCommand(SetInfiniteFormatPainterCommand);
        commandService.registerCommand(SetOnceFormatPainterCommand);
        commandService.registerCommand(ApplyFormatPainterCommand);
        commandService.registerCommand(SetSelectionsOperation);
        commandService.registerCommand(SetRangeValuesCommand);
        commandService.registerCommand(SetRangeValuesMutation);
        commandService.registerCommand(RemoveWorksheetMergeMutation);
        commandService.registerCommand(AddWorksheetMergeMutation);
    });

    afterEach(() => univer?.dispose());

    describe('automatic row height', () => {
        beforeEach(() => {
            // Keep the real formatting and layout pipeline with deterministic canvas metrics in jsdom.
            vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
                return { canvas: this, setTransform: vi.fn(), clearRect: vi.fn() } as unknown as CanvasRenderingContext2D;
            });
            vi.spyOn(FontCache, 'getMeasureText').mockImplementation((text, font) => {
                const size = Number(/([\d.]+)(?:pt|px)/.exec(font)?.[1] ?? 11);
                return {
                    width: text.length * size,
                    fontBoundingBoxAscent: size,
                    fontBoundingBoxDescent: size / 4,
                    actualBoundingBoxAscent: size,
                    actualBoundingBoxDescent: size / 4,
                };
            });
            const injector = univer.__getInjector();
            injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
            injector.add([SheetSkeletonService]);
            injector.add([AutoHeightController]);
            get(SheetSkeletonService);
            const renders = get(IRenderManagerService);
            renders.registerRenderModule(UniverInstanceType.UNIVER_SHEET, [SheetSkeletonManagerService]);
            renders.createRender('workbook-01').with(SheetSkeletonManagerService).setCurrent({ sheetId: 'sheet-0011' });
            commandService.registerCommand(SetWorksheetRowAutoHeightMutation);
            get(AutoHeightController);
            get(IUniverInstanceService).focusUnit('workbook-01');
        });

        afterEach(() => vi.restoreAllMocks());

        async function paint(source: IRange, target: IRange) {
            get(SheetsSelectionsService).setSelections('workbook-01', 'sheet-0011', [{ range: source, primary: null }]);
            expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBe(true);
            expect(await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                unitId: 'workbook-01',
                subUnitId: 'sheet-0011',
                range: target,
            })).toBe(true);
        }

        it.each([
            { name: 'a larger font without wrapping', style: { fs: 36, tb: WrapStrategy.CLIP }, value: 'Target' },
            { name: 'wrapping without a font size change', style: { fs: 11, tb: WrapStrategy.WRAP }, value: 'Wrapped target text '.repeat(10) },
        ])('resizes automatic rows for $name and restores style and height together on undo/redo', async ({ style, value }) => {
            const workbook = get(IUniverInstanceService).getUnit<Workbook>('workbook-01')!;
            const worksheet = workbook.getActiveSheet()!;
            const originalStyle: IStyleData = { fs: 11, tb: WrapStrategy.CLIP };
            worksheet.getCellMatrix().setValue(0, 0, { v: 'Source', s: style });
            worksheet.getCellMatrix().setValue(2, 2, { v: value, s: originalStyle });
            worksheet.getCellMatrix().setValue(3, 2, { v: value, s: originalStyle });
            const fixedRow = worksheet.getRowManager().getRowOrCreate(3);
            fixedRow.h = 31;
            fixedRow.ia = BooleanNumber.FALSE;
            const originalHeight = worksheet.getRowHeight(2);

            await paint(
                { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
                { startRow: 2, endRow: 3, startColumn: 2, endColumn: 2 }
            );

            const paintedHeight = worksheet.getRowHeight(2);
            expect(workbook.getStyles().getStyleByCell(worksheet.getCell(2, 2))).toMatchObject(style);
            expect(worksheet.getCell(2, 2)?.v).toBe(value);
            expect(paintedHeight).toBeGreaterThan(originalHeight);
            expect(worksheet.getRowHeight(3)).toBe(31);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect(workbook.getStyles().getStyleByCell(worksheet.getCell(2, 2))).toMatchObject(originalStyle);
            expect(worksheet.getRowHeight(2)).toBe(originalHeight);
            expect(worksheet.getRowHeight(3)).toBe(31);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(workbook.getStyles().getStyleByCell(worksheet.getCell(2, 2))).toMatchObject(style);
            expect(worksheet.getRowHeight(2)).toBe(paintedHeight);
            expect(worksheet.getRowHeight(3)).toBe(31);
        });

        it('preserves the row height when only colors change and when a taller neighboring cell owns the height', async () => {
            const workbook = get(IUniverInstanceService).getUnit<Workbook>('workbook-01')!;
            const worksheet = workbook.getActiveSheet()!;
            worksheet.getCellMatrix().setValue(0, 0, { s: { fs: 11, bg: { rgb: '#ff0000' } } });
            worksheet.getCellMatrix().setValue(2, 2, { v: 'Target', s: { fs: 11 } });
            const originalHeight = worksheet.getRowHeight(2);
            const source = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 };
            const target = { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 };
            await paint(source, target);
            expect(worksheet.getRowHeight(2)).toBe(originalHeight);

            get(IFormatPainterService).setStatus(FormatPainterStatus.OFF);
            worksheet.getCellMatrix().setValue(0, 0, { s: { fs: 36 } });
            worksheet.getCellMatrix().setValue(2, 3, { v: 'Taller neighbor', s: { fs: 72 } });
            const render = get(IRenderManagerService).getRenderUnitById('workbook-01')!;
            const skeleton = render.with(SheetSkeletonManagerService).getCurrentSkeleton()!;
            const neighborHeight = skeleton.calculateAutoHeightForCell(2, 3)!;
            worksheet.getRowManager().getRowOrCreate(2).ah = neighborHeight;
            await paint(source, target);
            expect(worksheet.getRowHeight(2)).toBe(neighborHeight);
        });

        it('resizes every painted row when a single-cell target expands to the source format range', async () => {
            const workbook = get(IUniverInstanceService).getUnit<Workbook>('workbook-01')!;
            const worksheet = workbook.getActiveSheet()!;
            for (let row = 0; row < 2; row++) {
                for (let column = 0; column < 2; column++) {
                    worksheet.getCellMatrix().setValue(row + 5, column, { s: { fs: 36, tb: WrapStrategy.CLIP } });
                    worksheet.getCellMatrix().setValue(row + 2, column + 2, { v: 'Target', s: { fs: 11 } });
                }
            }
            const heights = [worksheet.getRowHeight(2), worksheet.getRowHeight(3)];
            await paint(
                { startRow: 5, endRow: 6, startColumn: 0, endColumn: 1 },
                { startRow: 2, endRow: 2, startColumn: 2, endColumn: 2 }
            );
            expect(workbook.getStyles().getStyleByCell(worksheet.getCell(3, 3))).toMatchObject({ fs: 36 });
            expect(worksheet.getRowHeight(2)).toBeGreaterThan(heights[0]);
            expect(worksheet.getRowHeight(3)).toBeGreaterThan(heights[1]);
            expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
            expect([worksheet.getRowHeight(2), worksheet.getRowHeight(3)]).toEqual(heights);
            expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
            expect(worksheet.getRowHeight(3)).toBeGreaterThan(heights[1]);
        });
    });

    describe('format painter', () => {
        it('toggles toolbar commands between active mode and off', async () => {
            const formatPainterService = get(IFormatPainterService);

            expect(formatPainterService.getStatus()).toBe(FormatPainterStatus.OFF);

            expect(await commandService.executeCommand(SetInfiniteFormatPainterCommand.id)).toBeTruthy();
            expect(formatPainterService.getStatus()).toBe(FormatPainterStatus.INFINITE);

            expect(await commandService.executeCommand(SetInfiniteFormatPainterCommand.id)).toBeTruthy();
            expect(formatPainterService.getStatus()).toBe(FormatPainterStatus.OFF);

            expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBeTruthy();
            expect(formatPainterService.getStatus()).toBe(FormatPainterStatus.ONCE);

            expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBeTruthy();
            expect(formatPainterService.getStatus()).toBe(FormatPainterStatus.OFF);
        });

        it('upgrades a single-use legacy brush when the ribbon double-click arrives', async () => {
            const service = get(IFormatPainterService);
            await commandService.executeCommand(SetOnceFormatPainterCommand.id);
            await commandService.executeCommand(SetInfiniteFormatPainterCommand.id);
            expect(service.getStatus()).toBe(FormatPainterStatus.INFINITE);
        });

        describe('format painter the numbers', async () => {
            it('correct situation', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                if (!workbook) throw new Error('This is an error');
                await commandService.executeCommand(SetSelectionsOperation.id, {
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',

                    selections: [
                        {
                            range: {
                                startRow: 0,
                                endRow: 1,
                                startColumn: 0,
                                endColumn: 1,
                            },
                        },
                    ],
                });
                await commandService.executeCommand(SetOnceFormatPainterCommand.id);
                await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                    range: {
                        startRow: 0,
                        endRow: 4,
                        startColumn: 2,
                        endColumn: 3,
                    },
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',
                });
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 2)?.s).toBe('yifA1t');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData().length).toBe(3);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[0].startRow).toBe(1);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[1].startRow).toBe(1);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[2].startRow).toBe(3);

                get(IUniverInstanceService).focusUnit('workbook-01');
                // undo
                await commandService.executeCommand(UndoCommand.id);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 2)?.s).toBe(undefined);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 3)?.s).toBe(undefined);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe(undefined);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe(undefined);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData().length).toBe(1);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[0].startRow).toBe(1);
                //redo
                await commandService.executeCommand(RedoCommand.id);

                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(2, 3)?.s).toBe('M5JbP2');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData().length).toBe(3);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[0].startRow).toBe(1);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[1].startRow).toBe(1);
                expect(workbook.getSheetBySheetId('sheet-0011')?.getMergeData()[2].startRow).toBe(3);

                await commandService.executeCommand(SetSelectionsOperation.id, {
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',

                    selections: [
                        {
                            range: {
                                startRow: 0,
                                endRow: 1,
                                startColumn: 0,
                                endColumn: 1,
                            },
                        },
                    ],
                });

                await commandService.executeCommand(SetOnceFormatPainterCommand.id);
                await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                    range: {
                        startRow: 10,
                        endRow: 13,
                        startColumn: 12,
                        endColumn: 13,
                    },
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',
                });
                const mergeData = workbook.getSheetBySheetId('sheet-0011')?.getMergeData();
                expect(mergeData?.length).toBe(5);
                expect(mergeData?.[3].startRow).toBe(11);
                expect(mergeData?.[4].startRow).toBe(13);
            });
        });

        describe('format painter to single cell', () => {
            it('changes only styles and preserves target formulas through undo and redo', async () => {
                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                const worksheet = workbook.getSheetBySheetId('sheet-0011')!;
                const originalCell = { ...worksheet.getCell(0, 3)! };
                get(IUniverInstanceService).focusUnit(workbook.getUnitId());
                expect(await commandService.executeCommand(SetSelectionsOperation.id, {
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',

                    selections: [
                        {
                            range: {
                                startRow: 0,
                                endRow: 0,
                                startColumn: 0,
                                endColumn: 0,
                            },
                        },
                    ],
                })).toBeTruthy();

                expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBeTruthy();

                const setRangeValuesParams: ISetRangeValuesMutationParams[] = [];
                const disposable = commandService.onCommandExecuted((command) => {
                    if (command.id === SetRangeValuesMutation.id) {
                        setRangeValuesParams.push(command.params as ISetRangeValuesMutationParams);
                    }
                });

                expect(await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                    range: {
                        startRow: 0,
                        endRow: 0,
                        startColumn: 3,
                        endColumn: 3,
                    },
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',
                })).toBeTruthy();

                disposable.dispose();

                expect(setRangeValuesParams.length).toBeGreaterThan(0);
                for (const params of setRangeValuesParams) {
                    expect(params.trigger).toBe(ApplyFormatPainterCommand.id);
                    new ObjectMatrix(params.cellValue).forValue((_row, _column, cell) => {
                        expect(Object.keys(cell!)).toEqual(['s']);
                    });
                }
                expect(worksheet.getCell(0, 3)).toMatchObject({ ...originalCell, s: 'yifA1t' });

                expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
                expect(worksheet.getCell(0, 3)).toMatchObject(originalCell);
                expect(worksheet.getCell(0, 3)?.s).toBeUndefined();

                expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
                expect(worksheet.getCell(0, 3)).toMatchObject({ ...originalCell, s: 'yifA1t' });
            });
            it('will copy whole original styles', async () => {
                expect(await commandService.executeCommand(SetSelectionsOperation.id, {
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',

                    selections: [
                        {
                            range: {
                                startRow: 0,
                                endRow: 0,
                                startColumn: 0,
                                endColumn: 3,
                            },
                        },
                    ],
                })).toBeTruthy();

                expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBeTruthy();
                expect(await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                    range: {
                        startRow: 5,
                        endRow: 5,
                        startColumn: 0,
                        endColumn: 0,
                    },
                    unitId: 'workbook-01',
                    subUnitId: 'sheet-0011',
                })).toBeTruthy();

                const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                if (!workbook) throw new Error('This is an error');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(5, 0)?.s).toBe('yifA1t');
                expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(5, 1)?.s).toBe('M5JbP2');
            });

            describe('format painter from non-style cell to styled cell', () => {
                it('will clear styles', async () => {
                    expect(await commandService.executeCommand(SetSelectionsOperation.id, {
                        unitId: 'workbook-01',
                        subUnitId: 'sheet-0011',

                        selections: [
                            {
                                range: {
                                    startRow: 6,
                                    endRow: 6,
                                    startColumn: 0,
                                    endColumn: 0,
                                },
                            },
                        ],
                    })).toBeTruthy();

                    expect(await commandService.executeCommand(SetOnceFormatPainterCommand.id)).toBeTruthy();
                    expect(await commandService.executeCommand(ApplyFormatPainterCommand.id, {
                        range: {
                            startRow: 0,
                            endRow: 0,
                            startColumn: 0,
                            endColumn: 0,
                        },
                        unitId: 'workbook-01',
                        subUnitId: 'sheet-0011',
                    })).toBeTruthy();

                    const workbook = get(IUniverInstanceService).getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
                    if (!workbook) throw new Error('This is an error');
                    expect(workbook.getSheetBySheetId('sheet-0011')?.getCell(0, 0)?.s).toBe(undefined);
                });
            });
        });
    });
});
