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

import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Nullable } from '../../../shared/types';
import type { IWorkbookData } from '../../../sheets/typedef';
import type { IDocumentData } from '../../../types/interfaces/i-document-data';
import { Injector } from '../../../common/di';
import { UnitModel, UniverInstanceType } from '../../../common/unit';
import { DocumentDataModel } from '../../../docs/data-model/document-data-model';
import { Workbook } from '../../../sheets/workbook';
import { FOCUSING_BOARD, FOCUSING_DOC, FOCUSING_SHEET, FOCUSING_SLIDE, FOCUSING_UNIT } from '../../context/context';
import { ContextService, IContextService } from '../../context/context.service';
import { DesktopLogService, ILogService, LogLevel } from '../../log/log.service';
import { IUniverInstanceService, UniverInstanceService } from '../instance.service';

function createWorkbookData(id = 'sheet-unit'): Partial<IWorkbookData> {
    return {
        id,
        name: 'Workbook',
        styles: {},
        sheetOrder: ['sheet-1'],
        sheets: {
            'sheet-1': {
                id: 'sheet-1',
                name: 'Sheet1',
                cellData: {},
                rowCount: 5,
                columnCount: 5,
            },
        },
    };
}

function createDocData(id = 'doc-unit'): Partial<IDocumentData> {
    return {
        id,
        body: { dataStream: 'Hello\r\n' },
        documentStyle: {
            pageSize: { width: 100, height: 100 },
            marginTop: 0,
            marginBottom: 0,
            marginLeft: 0,
            marginRight: 0,
        },
    };
}

class MockSlideUnit extends UnitModel {
    override type = UniverInstanceType.UNIVER_SLIDE;
    override name$ = new BehaviorSubject('');
    override setName() {}
    override getSnapshot() { return {}; }
    override getUnitId() { return 'slide-unit'; }
    override getRev() { return 1; }
    override incrementRev() {}
    override setRev() {}
}

class MockBoardUnit extends UnitModel {
    override type = UniverInstanceType.UNIVER_BOARD;
    override name$ = new BehaviorSubject('');
    override setName() {}
    override getSnapshot() { return {}; }
    override getUnitId() { return 'board-unit'; }
    override getRev() { return 1; }
    override incrementRev() {}
    override setRev() {}
}

describe('UniverInstanceService', () => {
    let injector: Injector;
    let service: UniverInstanceService;
    let contextService: ContextService;
    let logService: DesktopLogService;

    beforeEach(() => {
        injector = new Injector();
        injector.add([IContextService, { useClass: ContextService }]);
        injector.add([ILogService, { useClass: DesktopLogService }]);
        injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
        contextService = injector.get(IContextService) as ContextService;
        logService = injector.get(ILogService) as DesktopLogService;
        logService.setLogLevel(LogLevel.SILENT);
        service = injector.get(IUniverInstanceService) as UniverInstanceService;

        service.registerCtorForType(UniverInstanceType.UNIVER_SHEET, Workbook as never);
        service.registerCtorForType(UniverInstanceType.UNIVER_DOC, DocumentDataModel as never);
        service.registerCtorForType(UniverInstanceType.UNIVER_SLIDE, MockSlideUnit as never);
        service.registerCtorForType(UniverInstanceType.UNIVER_BOARD, MockBoardUnit as never);
        service.__setCreateHandler((type, data, _ctor, options) => {
            let unit: UnitModel;
            if (type === UniverInstanceType.UNIVER_SHEET) {
                unit = injector.createInstance(Workbook as never, data as Partial<IWorkbookData>, logService) as UnitModel;
            } else if (type === UniverInstanceType.UNIVER_DOC) {
                unit = injector.createInstance(DocumentDataModel as never, data as Partial<IDocumentData>) as UnitModel;
            } else if (type === UniverInstanceType.UNIVER_BOARD) {
                unit = new MockBoardUnit();
            } else {
                unit = injector.createInstance(MockSlideUnit);
            }

            service.__addUnit(unit, options);
            return unit;
        });
    });

    afterEach(() => {
        service.dispose();
        contextService.dispose();
        logService.dispose();
    });

    it('should create units, set current unit and expose lookup APIs', () => {
        const added: string[] = [];
        service.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((event) => {
            added.push(event.unit.getUnitId());
        });

        const workbook = service.createUnit<Partial<IWorkbookData>, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
        const doc = service.createUnit<Partial<IDocumentData>, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData(), { makeCurrent: false });

        expect(added).toEqual(['sheet-unit']);
        expect(workbook.getUnitId()).toBe('sheet-unit');
        expect(service.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getUnitId()).toBe('sheet-unit');
        expect(service.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)).toBeUndefined();
        expect(service.getUnit<Workbook>('sheet-unit', UniverInstanceType.UNIVER_SHEET)?.getUnitId()).toBe('sheet-unit');
        expect(service.getUnit('sheet-unit', UniverInstanceType.UNIVER_DOC)).toBeNull();
        expect(service.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)).toHaveLength(1);
        expect(service.getUnitType(doc.getUnitId())).toBe(UniverInstanceType.UNIVER_DOC);
        expect(service.getUnitType('missing')).toBe(UniverInstanceType.UNRECOGNIZED);
    });

    it('should focus sheet, doc, slide, board and reset contexts on null focus', () => {
        const workbook = service.createUnit<Partial<IWorkbookData>, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
        const doc = service.createUnit<Partial<IDocumentData>, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData());
        const slide = service.createUnit<object, MockSlideUnit>(UniverInstanceType.UNIVER_SLIDE, {});
        const board = service.createUnit<object, MockBoardUnit>(UniverInstanceType.UNIVER_BOARD, {});

        service.focusUnit(workbook.getUnitId());
        expect(contextService.getContextValue(FOCUSING_UNIT)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_SHEET)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_BOARD)).toBe(false);

        service.focusUnit(doc.getUnitId());
        expect(service.getFocusedUnit()?.getUnitId()).toBe(doc.getUnitId());
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_SHEET)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_BOARD)).toBe(false);

        service.focusUnit(slide.getUnitId());
        expect(contextService.getContextValue(FOCUSING_SLIDE)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_BOARD)).toBe(false);

        service.focusUnit(board.getUnitId());
        expect(contextService.getContextValue(FOCUSING_UNIT)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_BOARD)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_SHEET)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_SLIDE)).toBe(false);

        service.focusUnit(null);
        expect(service.getFocusedUnit()).toBeNull();
        expect(contextService.getContextValue(FOCUSING_UNIT)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_SHEET)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_SLIDE)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_BOARD)).toBe(false);
    });

    it('should dispose units while resetting focus and current', () => {
        const subject = injector.get(IUniverInstanceService);
        const focusedIds: Array<Nullable<string>> = [];
        const disposed: string[] = [];
        subject.focused$.subscribe((unitId) => focusedIds.push(unitId));
        subject.getTypeOfUnitDisposed$<DocumentDataModel>(UniverInstanceType.UNIVER_DOC).subscribe((unit) => {
            disposed.push(unit.getUnitId());
        });

        const doc = subject.createUnit<Partial<IDocumentData>, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData());
        subject.focusUnit(doc.getUnitId());

        expect(subject.disposeUnit('doc-unit')).toBe(true);
        expect(disposed).toEqual(['doc-unit']);
        expect(subject.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)).toBeNull();
        expect(focusedIds).toEqual([null, 'doc-unit', null]);
        expect(subject.getFocusedUnit()).toBeNull();
        expect(contextService.getContextValue(FOCUSING_DOC)).toBe(false);
        expect(subject.disposeUnit('missing')).toBe(false);

        const replacement = subject.createUnit<Partial<IDocumentData>, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocData('replacement-doc')
        );
        subject.focusUnit(replacement.getUnitId());
        const background = subject.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData(),
            { makeCurrent: false }
        );
        expect(subject.disposeUnit(background.getUnitId())).toBe(true);
        expect(subject.getFocusedUnit()).toBe(replacement);
        expect(focusedIds).toEqual([null, 'doc-unit', null, 'replacement-doc']);
    });

    it('should throw on duplicate unit id and support current type stream', () => {
        const currentIds: Array<string | null> = [];
        service.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
            currentIds.push(unit?.getUnitId() ?? null);
        });

        service.createUnit<Partial<IWorkbookData>, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
        service.createUnit<Partial<IWorkbookData>, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData('sheet-unit-2'));
        service.setCurrentUnitForType('sheet-unit-2');

        expect(() => service.__addUnit(new Workbook(createWorkbookData('sheet-unit-2'), logService))).toThrow(/same unit id/);
        expect(() => service.setCurrentUnitForType('missing')).toThrow(/no document with unitId missing/);
        expect(currentIds).toContain('sheet-unit');
        expect(currentIds).toContain('sheet-unit-2');
    });

    it('should create board units as an independent unit type', () => {
        const board = service.createUnit<object, MockBoardUnit>(UniverInstanceType.UNIVER_BOARD, {});

        expect(UniverInstanceType.UNIVER_BOARD).toBe(6);
        expect(board.getUnitId()).toBe('board-unit');
        expect(service.getCurrentUnitOfType<MockBoardUnit>(UniverInstanceType.UNIVER_BOARD)?.getUnitId()).toBe('board-unit');
        expect(service.getUnit<MockBoardUnit>('board-unit', UniverInstanceType.UNIVER_BOARD)).toBe(board);
        expect(service.getAllUnitsForType<MockBoardUnit>(UniverInstanceType.UNIVER_BOARD)).toEqual([board]);
        expect(service.getUnitType('board-unit')).toBe(UniverInstanceType.UNIVER_BOARD);
    });

    it('does not rebroadcast unchanged current or focused units', () => {
        const workbook = service.createUnit<Partial<IWorkbookData>, Workbook>(UniverInstanceType.UNIVER_SHEET, createWorkbookData());
        const currentIds: Array<string | null> = [];
        const focusedIds: Array<Nullable<string>> = [];
        service.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((unit) => {
            currentIds.push(unit?.getUnitId() ?? null);
        });
        service.focused$.subscribe((unitId) => {
            focusedIds.push(unitId);
        });

        service.setCurrentUnitForType(workbook.getUnitId());
        service.focusUnit(workbook.getUnitId());
        service.focusUnit(workbook.getUnitId());

        expect(currentIds).toEqual([workbook.getUnitId()]);
        expect(focusedIds).toEqual([null, workbook.getUnitId()]);
    });

    it('should emit unitDisposed$, dispose every registered unit, and complete unitDisposed$ on service dispose', () => {
        const explicitlyDisposed = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('sheet-already-disposed')
        );
        const firstWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('sheet-1')
        );
        const secondWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('sheet-2')
        );
        const backgroundDoc = service.createUnit<Partial<IDocumentData>, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocData('background-doc'),
            { makeCurrent: false }
        );

        const explicitDisposeSpy = vi.spyOn(explicitlyDisposed, 'dispose');
        const firstDisposeSpy = vi.spyOn(firstWorkbook, 'dispose');
        const secondDisposeSpy = vi.spyOn(secondWorkbook, 'dispose');
        const backgroundDisposeSpy = vi.spyOn(backgroundDoc, 'dispose');

        const disposeCallCounts = new Map<string, () => number>([
            ['sheet-already-disposed', () => explicitDisposeSpy.mock.calls.length],
            ['sheet-1', () => firstDisposeSpy.mock.calls.length],
            ['sheet-2', () => secondDisposeSpy.mock.calls.length],
            ['background-doc', () => backgroundDisposeSpy.mock.calls.length],
        ]);

        const allDisposed: string[] = [];
        const sheetDisposed: string[] = [];
        const disposeCallCountsDuringEvent: Record<string, number> = {};
        const observedRegistryEmptyDuringDispose: Record<string, boolean> = {};
        let backgroundCreateOptionsDuringEvent: ReturnType<UniverInstanceService['getUnitCreateOptions']> = null;
        let unitDisposedCompleted = false;
        let sheetDisposedCompleted = false;
        let inServiceDispose = false;

        service.unitDisposed$.subscribe({
            next: (unit) => {
                const unitId = unit.getUnitId();
                allDisposed.push(unitId);
                disposeCallCountsDuringEvent[unitId] = disposeCallCounts.get(unitId)?.() ?? -1;
                if (inServiceDispose) {
                    observedRegistryEmptyDuringDispose[unitId] =
                        service.getUnit(unitId) == null
                        && service.getCurrentUnitOfType(unit.type) == null
                        && service.getAllUnitsForType(unit.type).length === 0;
                }
                if (unitId === 'background-doc') {
                    backgroundCreateOptionsDuringEvent = service.getUnitCreateOptions(unitId);
                }
            },
            complete: () => {
                unitDisposedCompleted = true;
            },
        });

        service.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe({
            next: (unit) => {
                sheetDisposed.push(unit.getUnitId());
            },
            complete: () => {
                sheetDisposedCompleted = true;
            },
        });

        expect(service.disposeUnit('sheet-already-disposed')).toBe(true);
        expect(explicitDisposeSpy).toHaveBeenCalledTimes(1);
        expect(service.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)).toBe(secondWorkbook);
        expect(service.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)).toBeUndefined();

        inServiceDispose = true;
        service.dispose();
        service.dispose();

        expect(firstDisposeSpy).toHaveBeenCalledTimes(1);
        expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
        expect(backgroundDisposeSpy).toHaveBeenCalledTimes(1);
        expect(explicitDisposeSpy).toHaveBeenCalledTimes(1);

        expect(allDisposed).toEqual(['sheet-already-disposed', 'sheet-1', 'sheet-2', 'background-doc']);
        expect(sheetDisposed).toEqual(['sheet-already-disposed', 'sheet-1', 'sheet-2']);
        expect(disposeCallCountsDuringEvent).toEqual({
            'sheet-already-disposed': 0,
            'sheet-1': 0,
            'sheet-2': 0,
            'background-doc': 0,
        });
        expect(observedRegistryEmptyDuringDispose).toEqual({
            'sheet-1': true,
            'sheet-2': true,
            'background-doc': true,
        });
        expect(backgroundCreateOptionsDuringEvent).toEqual({ makeCurrent: false });
        expect(service.getUnitCreateOptions('background-doc')).toBeNull();
        expect(service.getAllUnitsForType(UniverInstanceType.UNIVER_SHEET)).toEqual([]);
        expect(service.getAllUnitsForType(UniverInstanceType.UNIVER_DOC)).toEqual([]);
        expect(unitDisposedCompleted).toBe(true);
        expect(sheetDisposedCompleted).toBe(true);
    });

    it('should ignore re-entrant disposeUnit calls from unitDisposed$ listeners during service dispose', () => {
        const firstWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('reentrant-sheet-1')
        );
        const secondWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('reentrant-sheet-2')
        );

        const firstDisposeSpy = vi.spyOn(firstWorkbook, 'dispose');
        const secondDisposeSpy = vi.spyOn(secondWorkbook, 'dispose');
        const disposedIds: string[] = [];

        service.unitDisposed$.subscribe((unit) => {
            disposedIds.push(unit.getUnitId());
            expect(service.disposeUnit(unit.getUnitId())).toBe(false);
            expect(service.disposeUnit('reentrant-sheet-2')).toBe(false);
        });

        service.dispose();

        expect(disposedIds).toEqual(['reentrant-sheet-1', 'reentrant-sheet-2']);
        expect(firstDisposeSpy).toHaveBeenCalledTimes(1);
        expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
    });

    it('should reject unit creation and registration once disposal begins', () => {
        service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('teardown-sheet')
        );
        const lateWorkbook = new Workbook(createWorkbookData('late-sheet'), logService);
        let listenerRan = false;

        try {
            service.unitDisposed$.subscribe(() => {
                listenerRan = true;
                expect(() => service.createUnit<Partial<IWorkbookData>, Workbook>(
                    UniverInstanceType.UNIVER_SHEET,
                    createWorkbookData('created-during-dispose')
                )).toThrow(/disposed/);
                expect(() => service.__addUnit(lateWorkbook)).toThrow(/disposed/);
            });

            service.dispose();

            expect(listenerRan).toBe(true);
            expect(() => service.createUnit<Partial<IWorkbookData>, Workbook>(
                UniverInstanceType.UNIVER_SHEET,
                createWorkbookData('created-after-dispose')
            )).toThrow(/disposed/);
            expect(() => service.__addUnit(lateWorkbook)).toThrow(/disposed/);
            expect(service.getAllUnitsForType(UniverInstanceType.UNIVER_SHEET)).toEqual([]);
            expect(service.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET)).toBeUndefined();
            expect(service.getUnit('created-during-dispose')).toBeUndefined();
            expect(service.getUnit('late-sheet')).toBeUndefined();
        } finally {
            lateWorkbook.dispose();
        }
    });

    it('should continue disposing remaining units and rethrow when a unit disposer throws', () => {
        const firstWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('throw-sheet-1')
        );
        const secondWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('throw-sheet-2')
        );
        const backgroundDoc = service.createUnit<Partial<IDocumentData>, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            createDocData('throw-background-doc'),
            { makeCurrent: false }
        );

        const firstError = new Error('first dispose failed');
        const firstDisposeSpy = vi.spyOn(firstWorkbook, 'dispose').mockImplementationOnce(() => {
            throw firstError;
        });
        const secondDisposeSpy = vi.spyOn(secondWorkbook, 'dispose');
        const backgroundDisposeSpy = vi.spyOn(backgroundDoc, 'dispose');
        const disposedIds: string[] = [];
        let unitDisposedCompleted = false;

        service.unitDisposed$.subscribe({
            next: (unit) => {
                disposedIds.push(unit.getUnitId());
            },
            complete: () => {
                unitDisposedCompleted = true;
            },
        });

        expect(() => service.dispose()).toThrow(firstError);
        expect(disposedIds).toEqual(['throw-sheet-1', 'throw-sheet-2', 'throw-background-doc']);
        expect(firstDisposeSpy).toHaveBeenCalledTimes(1);
        expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
        expect(backgroundDisposeSpy).toHaveBeenCalledTimes(1);
        expect(unitDisposedCompleted).toBe(true);
        expect(service.getUnitCreateOptions('throw-background-doc')).toBeNull();
        expect(service.getAllUnitsForType(UniverInstanceType.UNIVER_SHEET)).toEqual([]);
        expect(service.getAllUnitsForType(UniverInstanceType.UNIVER_DOC)).toEqual([]);
    });

    it('should aggregate errors when multiple unit disposers throw during service dispose', () => {
        const firstWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('multi-throw-sheet-1')
        );
        const secondWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('multi-throw-sheet-2')
        );
        const thirdWorkbook = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('multi-throw-sheet-3')
        );

        const firstError = new Error('first dispose failed');
        const thirdError = new Error('third dispose failed');
        vi.spyOn(firstWorkbook, 'dispose').mockImplementationOnce(() => {
            throw firstError;
        });
        const secondDisposeSpy = vi.spyOn(secondWorkbook, 'dispose');
        vi.spyOn(thirdWorkbook, 'dispose').mockImplementationOnce(() => {
            throw thirdError;
        });

        const disposedIds: string[] = [];
        let unitDisposedCompleted = false;
        service.unitDisposed$.subscribe({
            next: (unit) => {
                disposedIds.push(unit.getUnitId());
            },
            complete: () => {
                unitDisposedCompleted = true;
            },
        });

        let caughtError: unknown;
        try {
            service.dispose();
        } catch (error) {
            caughtError = error;
        }

        expect(caughtError).toBeInstanceOf(AggregateError);
        expect((caughtError as AggregateError).errors).toEqual([firstError, thirdError]);
        expect(disposedIds).toEqual(['multi-throw-sheet-1', 'multi-throw-sheet-2', 'multi-throw-sheet-3']);
        expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
        expect(unitDisposedCompleted).toBe(true);
    });

    it('should preserve positional constructor arguments when instantiated directly', () => {
        const directService = new UniverInstanceService(injector, contextService, logService);
        const doc = new DocumentDataModel(createDocData('direct-doc'));

        try {
            directService.__addUnit(doc);
            directService.focusUnit(doc.getUnitId());

            expect(directService.getFocusedUnit()).toBe(doc);
            expect(contextService.getContextValue(FOCUSING_DOC)).toBe(true);
        } finally {
            directService.dispose();
        }
    });
});
