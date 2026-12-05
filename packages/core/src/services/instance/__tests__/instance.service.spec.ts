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

    it('should dispose every registered unit and emit unitDisposed$ on service disposal', () => {
        const disposed: string[] = [];
        let completed = false;
        service.unitDisposed$.subscribe({
            next: (unit) => disposed.push(unit.getUnitId()),
            complete: () => {
                completed = true;
            },
        });

        const first = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('sheet-unit-1')
        );
        const second = service.createUnit<Partial<IWorkbookData>, Workbook>(
            UniverInstanceType.UNIVER_SHEET,
            createWorkbookData('sheet-unit-2')
        );
        const firstDispose = vi.spyOn(first, 'dispose');
        const secondDispose = vi.spyOn(second, 'dispose');

        expect(service.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)).toBe(second);

        service.dispose();

        expect(firstDispose).toHaveBeenCalledTimes(1);
        expect(secondDispose).toHaveBeenCalledTimes(1);
        expect(disposed).toEqual(['sheet-unit-1', 'sheet-unit-2']);
        expect(completed).toBe(true);
        expect(service.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)).toEqual([]);
        expect(service.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)).toBeUndefined();
    });
});
